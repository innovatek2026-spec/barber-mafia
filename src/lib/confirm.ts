import { getSettings } from "./data";
import { q } from "./db";
import { toTime } from "./time";
import { barberConfirmText, confirmWaLink } from "./wa-text";
import { sendBarberConfirmation, siteUrl, waBotEnabled } from "./whatsapp";

/**
 * The barber (or the owner) confirms a booking. The platform sends nothing: the app opens the barber's own
 * WhatsApp on wa.me/<client> with the confirmation text and the card link (returned here as waLink, the same
 * link the app builds in the browser). Only when the legacy central bot is switched on (WA_BOT_ENABLED=1,
 * default off) does it try to send through it first. Returns an error text, or what happened.
 */
export async function confirmBooking(shopId: number, bookingId: number, barberId?: number) {
  const params: unknown[] = [bookingId, shopId];
  if (barberId !== undefined) params.push(barberId);
  const rows = await q<{ id: number; code: string; client_phone: string; client_name: string; barber_name: string; service_name: string; day: string; start_min: number }>(
    `update bm_bookings set barber_confirmed_at = coalesce(barber_confirmed_at, now())
      where id = $1 and shop_id = $2 ${barberId !== undefined ? "and barber_id = $3" : ""} and status = 'confirmada'
      returning id, code, client_phone, client_name, barber_name, service_name, to_char(day,'YYYY-MM-DD') as day, start_min`,
    params,
  );
  const row = rows[0];
  if (!row) return "No encontramos esa reserva (o ya no está activa).";
  const shop = await getSettings(shopId);
  const message = barberConfirmText({ name: String(row.client_name), date: String(row.day), time: toTime(Number(row.start_min)), service: String(row.service_name), barber: String(row.barber_name), address: [shop.address, shop.city].filter(Boolean).join(", ") });
  let delivery = { sent: false, reason: "own_whatsapp" };
  if (waBotEnabled()) {
    try {
      const bot = await sendBarberConfirmation(shopId, bookingId);
      delivery = { sent: bot.sent, reason: bot.reason };
    } catch (error) {
      console.error("barber confirmation send failed", error);
    }
  }
  await q("update bm_bookings set confirm_channel = $1, confirm_sent_at = case when $1 = 'whatsapp' then now() else confirm_sent_at end where id = $2 and shop_id = $3",
    [delivery.sent ? "whatsapp" : "app", bookingId, shopId]);
  const cardUrl = `${siteUrl()}/api/card/${row.code}.png`;
  return { sent: delivery.sent, reason: delivery.reason, message, waLink: confirmWaLink(String(row.client_phone), message, cardUrl), code: String(row.code), phone: String(row.client_phone), name: String(row.client_name) };
}
