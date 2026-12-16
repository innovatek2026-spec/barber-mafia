import type { PoolClient } from "pg";
import { q } from "./db";
import { addDays, nowInChile, toMin, toTime, weekday } from "./time";
import type { Barber, Block } from "./types";

export type Slot = { time: string; available: boolean };
export type DayAvailability = { closed: boolean; slots: Slot[] };
type Range = [number, number];

const overlaps = (a: Range, b: Range) => a[0] < b[1] && b[0] < a[1];

/** Is this day closed for the barber as a whole (day off, a full-day block of theirs or of the shop)? */
export function dayClosed(barber: Barber, blocks: Block[], date: string) {
  const hours = barber.schedule[weekday(date)];
  if (!hours?.open) return true;
  return blocks.some((b) => (b.barberId === null || b.barberId === barber.id) && !b.startTime && b.startDate <= date && b.endDate >= date);
}

/**
 * Every start time of the barber's day (every `step` minutes) and whether a service of `duration` minutes
 * fits there: inside working hours, outside breaks and partial blocks, not over another booking, not past.
 */
export async function availability(opts: { barber: Barber; duration: number; date: string; step: number; bookingDays: number; client?: PoolClient; ignoreBookingId?: number }): Promise<DayAvailability> {
  const { barber, duration, date, step } = opts;
  const now = nowInChile();
  if (date < now.date || date > addDays(now.date, opts.bookingDays)) return { closed: true, slots: [] };
  const run = async <T,>(sql: string, params: unknown[]) => (opts.client ? (await opts.client.query(sql, params)).rows : await q(sql, params)) as T[];
  // Holds waiting for their deposit (abono) more than 15 minutes give the slot back first.
  await run("update bm_bookings set status = 'cancelada', deposit_status = 'expired' where shop_id = $1 and barber_id = $2 and day = $3::date and status = 'pendiente_pago' and hold_until < now() returning id", [barber.shopId, barber.id, date]);
  const blockRows = await run<Record<string, unknown>>(
    "select barber_id, to_char(start_date,'YYYY-MM-DD') s, to_char(end_date,'YYYY-MM-DD') e, start_time, end_time from bm_blocks where start_date <= $1 and end_date >= $1 and shop_id = $3 and (barber_id is null or barber_id = $2)",
    [date, barber.id, barber.shopId],
  );
  const blocks: Block[] = blockRows.map((r, i) => ({ id: i, barberId: r.barber_id == null ? null : Number(r.barber_id), startDate: String(r.s), endDate: String(r.e), startTime: (r.start_time as string) || null, endTime: (r.end_time as string) || null, reason: "" }));
  if (dayClosed(barber, blocks, date)) return { closed: true, slots: [] };
  const hours = barber.schedule[weekday(date)];
  const busy: Range[] = hours.breaks.map((b) => [toMin(b.start), toMin(b.end)] as Range);
  for (const b of blocks) if (b.startTime && b.endTime) busy.push([toMin(b.startTime), toMin(b.endTime)]);
  const bookings = await run<{ start_min: number; end_min: number; id: number }>("select id, start_min, end_min from bm_bookings where barber_id = $1 and day = $2 and shop_id = $3 and status <> 'cancelada'", [barber.id, date, barber.shopId]);
  for (const b of bookings) if (b.id !== opts.ignoreBookingId) busy.push([Number(b.start_min), Number(b.end_min)]);
  const open = toMin(hours.start);
  const close = toMin(hours.end);
  const slots: Slot[] = [];
  for (let start = open; start + duration <= close; start += step) {
    const range: Range = [start, start + duration];
    const past = date === now.date && start <= now.minutes + 10;
    slots.push({ time: toTime(start), available: !past && !busy.some((b) => overlaps(range, b)) });
  }
  return { closed: false, slots };
}
