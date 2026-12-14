// Changes shared by the owner panel and the barber portal.
import { q } from "./db";
import { int, text } from "./http";
import { isDate, isTime } from "./time";

export async function addBlock(body: Record<string, unknown>, barberId: number | null) {
  const startDate = body.startDate;
  const endDate = body.endDate || body.startDate;
  if (!isDate(startDate) || !isDate(endDate) || endDate < startDate) return "Revisa las fechas.";
  const partial = Boolean(body.startTime || body.endTime);
  if (partial && (!isTime(body.startTime) || !isTime(body.endTime) || body.endTime <= body.startTime)) return "Revisa el horario del bloqueo.";
  await q("insert into bm_blocks (barber_id, start_date, end_date, start_time, end_time, reason) values ($1,$2,$3,$4,$5,$6)", [barberId, startDate, endDate, partial ? body.startTime : null, partial ? body.endTime : null, text(body.reason, 120)]);
  return null;
}

export async function setBookingStatus(id: number, status: unknown, barberId?: number) {
  if (!["confirmada", "realizada", "cancelada"].includes(String(status))) return "Estado no válido.";
  const params: unknown[] = [status, id];
  let where = "id = $2";
  if (barberId !== undefined) { params.push(barberId); where += " and barber_id = $3"; }
  try {
    const rows = await q(`update bm_bookings set status = $1 where ${where} returning id`, params);
    return rows.length ? null : "No encontramos esa reserva.";
  } catch (error) {
    if ((error as { code?: string }).code === "23P01") return "Esa hora ya está tomada por otra reserva.";
    throw error;
  }
}

export const idOf = (value: unknown) => { const n = int(value); return Number.isInteger(n) && n > 0 ? n : 0; };
