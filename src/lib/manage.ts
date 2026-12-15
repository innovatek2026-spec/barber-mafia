// Changes shared by the owner panel and the barber portal. Every one is scoped to one shop.
import { q } from "./db";
import { int, text } from "./http";
import { isDate, isTime } from "./time";

/** barberId null = a closure of the whole shop. The barber must belong to the shop. */
export async function addBlock(shopId: number, body: Record<string, unknown>, barberId: number | null) {
  const startDate = body.startDate;
  const endDate = body.endDate || body.startDate;
  if (!isDate(startDate) || !isDate(endDate) || endDate < startDate) return "Revisa las fechas.";
  const partial = Boolean(body.startTime || body.endTime);
  if (partial && (!isTime(body.startTime) || !isTime(body.endTime) || body.endTime <= body.startTime)) return "Revisa el horario del bloqueo.";
  if (barberId !== null) {
    const [own] = await q("select 1 from bm_barbers where id = $1 and shop_id = $2 and not deleted", [barberId, shopId]);
    if (!own) return "Ese barbero no existe.";
  }
  await q("insert into bm_blocks (shop_id, barber_id, start_date, end_date, start_time, end_time, reason) values ($1,$2,$3,$4,$5,$6,$7)", [shopId, barberId, startDate, endDate, partial ? body.startTime : null, partial ? body.endTime : null, text(body.reason, 120)]);
  return null;
}

export async function setBookingStatus(shopId: number, id: number, status: unknown, barberId?: number) {
  if (!["confirmada", "realizada", "cancelada"].includes(String(status))) return "Estado no válido.";
  const params: unknown[] = [status, id, shopId];
  let where = "id = $2 and shop_id = $3";
  if (barberId !== undefined) { params.push(barberId); where += " and barber_id = $4"; }
  try {
    const rows = await q(`update bm_bookings set status = $1 where ${where} returning id`, params);
    return rows.length ? null : "No encontramos esa reserva.";
  } catch (error) {
    if ((error as { code?: string }).code === "23P01") return "Esa hora ya está tomada por otra reserva.";
    throw error;
  }
}

/** An image id the shop may use (its own upload), or null. */
export async function ownImage(shopId: number, value: unknown) {
  const id = idOf(value);
  if (!id) return null;
  const [row] = await q("select 1 from bm_images where id = $1 and shop_id = $2", [id, shopId]);
  return row ? id : null;
}

export const idOf = (value: unknown) => { const n = int(value); return Number.isInteger(n) && n > 0 ? n : 0; };
