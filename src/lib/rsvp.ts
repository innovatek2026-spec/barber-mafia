// The client's own page for one booking: /cita/<token> (32 hex, random, separate from the card code).
// It shows the appointment, the stamp card, the deposit state, and "Voy" / "Cancelar" until the appointment ends.
import { stampState } from "./caja";
import { q } from "./db";
import { checkDeposit, expireHolds, startDepositCheckout } from "./deposit";
import { sendBarberPush, pushDay } from "./push";
import { getShop, shopLook } from "./shop";
import { nowInChile, toTime } from "./time";
import { walletOffered } from "./wallet";
import { activeStampCode } from "./stamp-code";

export const isRsvpToken = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{32}$/.test(v);

type Row = Record<string, unknown>;

async function rowOf(token: string) {
  const [row] = await q<Row>(
    `select id, shop_id, barber_id, barber_name, service_name, price, to_char(day,'YYYY-MM-DD') as day, start_min, end_min, client_name, client_phone, status, code,
            deposit_amount, deposit_status, hold_until, rsvp, free_reward from bm_bookings where rsvp_token = $1`, [token]);
  return row ?? null;
}

/** Past its end (Chile's clock): the link only shows, it no longer changes anything. */
function isOver(row: Row) {
  const now = nowInChile();
  const day = String(row.day);
  return day < now.date || (day === now.date && now.minutes >= Number(row.end_min));
}

/** Everything the page shows. `checkPayment` asks Mercado Pago first (back from the checkout). */
export async function citaByToken(token: string, checkPayment = false) {
  if (!isRsvpToken(token)) return null;
  let row = await rowOf(token);
  if (!row) return null;
  const shopId = Number(row.shop_id);
  if (row.status === "pendiente_pago") await expireHolds(null, shopId);
  if (checkPayment && Number(row.deposit_amount) > 0 && !["paid", "paid_late"].includes(String(row.deposit_status))) {
    await checkDeposit(shopId, Number(row.id)).catch((error) => console.error("deposit check failed:", error instanceof Error ? error.message : "error"));
  }
  row = (await rowOf(token))!;
  const shop = (await getShop(shopId))!;
  const stamps = row.client_phone ? await stampState(shopId, shop.stampsEvery, String(row.client_phone)).catch(() => null) : null;
  // Sello verificado: the code the barber just sent (this link only reached the person who booked).
  const stampCode = stamps && ["confirmada", "realizada"].includes(String(row.status)) ? await activeStampCode(shopId, Number(row.id)).catch(() => null) : null;
  return {
    id: Number(row.id),
    shop: { name: shop.shopName, slug: shop.slug, whatsapp: shop.whatsapp, address: [shop.address, shop.city].filter(Boolean).join(", "), look: shopLook(shop) },
    barber: String(row.barber_name), service: String(row.service_name), price: Number(row.price),
    date: String(row.day), time: toTime(Number(row.start_min)), endTime: toTime(Number(row.end_min)),
    firstName: String(row.client_name).replace(/^\(.*?\)\s*/, "").trim().split(/\s+/)[0] ?? "",
    status: String(row.status), rsvp: row.rsvp ? String(row.rsvp) : null, code: String(row.code),
    deposit: { amount: Number(row.deposit_amount) || 0, status: String(row.deposit_status ?? "none"), holdUntil: row.hold_until ? new Date(String(row.hold_until)).toISOString() : null },
    freeReward: Boolean(row.free_reward),
    stamps, over: isOver(row), stampCode,
    /** "Guardar en Google Wallet" (shop has stamps on, Wallet configured, the booking has a phone). */
    wallet: Boolean(stamps) && walletOffered(shop),
  };
}

/** "Voy" (marks it confirmed by the client) or "Cancelar" (frees the slot and tells the barber). */
export async function respond(token: unknown, answer: unknown) {
  if (!isRsvpToken(token)) return "Enlace no válido.";
  if (answer !== "voy" && answer !== "cancelar") return "Respuesta no válida.";
  const row = await rowOf(token);
  if (!row) return "Enlace no válido.";
  if (isOver(row)) return "Esta cita ya pasó.";
  if (row.status !== "confirmada") return row.status === "cancelada" ? "Esta cita ya está cancelada." : "Esta cita todavía no está confirmada.";
  const shopId = Number(row.shop_id);
  const first = String(row.client_name).replace(/^\(.*?\)\s*/, "").trim().split(/\s+/)[0] || "Cliente";
  const when = `${pushDay(String(row.day))} ${toTime(Number(row.start_min))}`;
  if (answer === "voy") {
    await q("update bm_bookings set rsvp = 'voy', rsvp_at = now() where id = $1 and shop_id = $2 and status = 'confirmada'", [row.id, shopId]);
    if (row.rsvp !== "voy") await sendBarberPush(shopId, Number(row.barber_id), { title: "Cliente confirmó 👍", body: `${first} va · ${row.service_name} · ${when}`, data: { kind: "rsvp", bookingId: String(row.id) } }).catch(() => undefined);
    return { ok: true, rsvp: "voy" };
  }
  const rows = await q("update bm_bookings set status = 'cancelada', rsvp = 'cancelo', rsvp_at = now() where id = $1 and shop_id = $2 and status = 'confirmada' returning id", [row.id, shopId]);
  if (rows.length) await sendBarberPush(shopId, Number(row.barber_id), { title: "Cita cancelada por el cliente", body: `${first} · ${row.service_name} · ${when} — la hora quedó libre`, data: { kind: "rsvp", bookingId: String(row.id) } }).catch(() => undefined);
  return { ok: true, rsvp: "cancelo" };
}

/** "Pagar el abono" again from the client's page (came back from Mercado Pago without paying): a new checkout. */
export async function payAgain(token: unknown, appUrl: string) {
  if (!isRsvpToken(token)) return "Enlace no válido.";
  const row = await rowOf(token);
  if (!row) return "Enlace no válido.";
  await expireHolds(null, Number(row.shop_id));
  const fresh = (await rowOf(token))!;
  if (fresh.status !== "pendiente_pago" || !fresh.hold_until) return "Esta reserva ya no espera el abono.";
  const shop = (await getShop(Number(fresh.shop_id)))!;
  const [extra] = await q<{ client_email: string }>("select client_email from bm_bookings where id = $1 and shop_id = $2", [fresh.id, fresh.shop_id]);
  const url = await startDepositCheckout(shop, { id: Number(fresh.id), rsvpToken: token, amount: Number(fresh.deposit_amount), holdUntil: new Date(String(fresh.hold_until)), service: String(fresh.service_name), date: String(fresh.day), time: toTime(Number(fresh.start_min)), name: String(fresh.client_name), email: String(extra?.client_email ?? "") }, appUrl);
  return { ok: true, payUrl: url };
}
