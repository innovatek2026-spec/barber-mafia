import { ensureBookingCodes } from "./codes";
import { q } from "./db";
import type { Barber, Block, Booking, DayHours, PublicBarber, PublicService, PublicSettings, Schedule, Service, Settings } from "./types";
import { isTime, toTime } from "./time";

export const imageUrl = (id: unknown) => (id ? `/api/img/${id}` : "");

const DEFAULT_DAY: DayHours = { open: true, start: "10:00", end: "20:00", breaks: [] };
export function cleanSchedule(input: unknown): Schedule {
  const list = Array.isArray(input) ? input : [];
  return Array.from({ length: 7 }, (_, i) => {
    const raw = (list[i] ?? {}) as Partial<DayHours>;
    const start = isTime(raw.start) ? raw.start : DEFAULT_DAY.start;
    const end = isTime(raw.end) && raw.end > start ? raw.end : start < "20:00" ? "20:00" : "23:59";
    const breaks = (Array.isArray(raw.breaks) ? raw.breaks : [])
      .filter((b) => b && isTime(b.start) && isTime(b.end) && b.end > b.start)
      .slice(0, 4)
      .map((b) => ({ start: b.start, end: b.end }));
    return { open: i === 0 && list[i] === undefined ? false : Boolean(raw.open ?? true), start, end, breaks };
  });
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v));

export async function getSettings(): Promise<Settings & { hasPassword: boolean }> {
  const [row] = await q<Row>("select * from bm_settings where id = 1");
  return {
    shopName: str(row?.shop_name) || "Barber Mafia",
    tagline: str(row?.tagline),
    city: str(row?.city),
    address: str(row?.address),
    whatsapp: str(row?.whatsapp),
    instagram: str(row?.instagram),
    ownerEmail: str(row?.owner_email),
    slotStep: Number(row?.slot_step) || 30,
    bookingDays: Number(row?.booking_days) || 30,
    hasPassword: Boolean(row?.owner_password),
  };
}
export const publicSettings = (s: Settings): PublicSettings => ({ shopName: s.shopName, tagline: s.tagline, city: s.city, address: s.address, whatsapp: s.whatsapp, instagram: s.instagram, bookingDays: s.bookingDays });

const barberFrom = (r: Row): Barber => ({
  id: Number(r.id), name: str(r.name), specialty: str(r.specialty), photoId: r.photo_id ? Number(r.photo_id) : null, photo: imageUrl(r.photo_id),
  sort: Number(r.sort), active: Boolean(r.active), schedule: cleanSchedule(r.schedule), email: str(r.email), hasLogin: Boolean(r.email && r.password_hash),
});
export async function getBarbers(onlyActive = false): Promise<Barber[]> {
  return (await q<Row>(`select * from bm_barbers where not deleted ${onlyActive ? "and active" : ""} order by sort, id`)).map(barberFrom);
}
export async function getBarber(id: number): Promise<Barber | null> {
  const [row] = await q<Row>("select * from bm_barbers where id = $1 and not deleted", [id]);
  return row ? barberFrom(row) : null;
}
export const publicBarber = (b: Barber): PublicBarber => ({ id: b.id, name: b.name, specialty: b.specialty, photo: b.photo, workDays: b.schedule.map((d) => d.open) });

const serviceFrom = (r: Row): Service => ({
  id: Number(r.id), name: str(r.name), description: str(r.description), price: Number(r.price), duration: Number(r.duration),
  photoId: r.photo_id ? Number(r.photo_id) : null, photo: imageUrl(r.photo_id), caption: str(r.caption), sort: Number(r.sort), active: Boolean(r.active),
});
export async function getServices(onlyActive = false): Promise<Service[]> {
  return (await q<Row>(`select * from bm_services where not deleted ${onlyActive ? "and active" : ""} order by sort, id`)).map(serviceFrom);
}
export const publicService = (s: Service): PublicService => ({ id: s.id, name: s.name, description: s.description, price: s.price, duration: s.duration, photo: s.photo, caption: s.caption });

const blockFrom = (r: Row): Block => ({
  id: Number(r.id), barberId: r.barber_id == null ? null : Number(r.barber_id), startDate: str(r.start_date), endDate: str(r.end_date),
  startTime: r.start_time ? str(r.start_time) : null, endTime: r.end_time ? str(r.end_time) : null, reason: str(r.reason),
});
/** Blocks touching [from, to], of one barber plus the shop-wide ones (barberId undefined = all). */
export async function getBlocks(from: string, to: string, barberId?: number): Promise<Block[]> {
  const params: unknown[] = [from, to];
  let where = "end_date >= $1 and start_date <= $2";
  if (barberId !== undefined) { params.push(barberId); where += " and (barber_id is null or barber_id = $3)"; }
  return (await q<Row>(`select id, barber_id, to_char(start_date,'YYYY-MM-DD') start_date, to_char(end_date,'YYYY-MM-DD') end_date, start_time, end_time, reason from bm_blocks where ${where} order by start_date, id`, params)).map(blockFrom);
}

export const bookingFrom = (r: Row): Booking => ({
  id: Number(r.id), barberId: Number(r.barber_id), serviceId: r.service_id == null ? null : Number(r.service_id), barberName: str(r.barber_name), serviceName: str(r.service_name),
  price: Number(r.price), duration: Number(r.duration), date: str(r.day), time: toTime(Number(r.start_min)), endTime: toTime(Number(r.end_min)),
  name: str(r.client_name), phone: str(r.client_phone), email: str(r.client_email), status: str(r.status) as Booking["status"], createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : str(r.created_at), code: str(r.code),
  waConfirmed: Boolean(r.wa_confirmed_at),
});
export const BOOKING_COLS = "id, barber_id, service_id, barber_name, service_name, price, duration, to_char(day,'YYYY-MM-DD') as day, start_min, end_min, client_name, client_phone, client_email, status, created_at, code, wa_confirmed_at";
export async function getBookings(from: string, to: string, barberId?: number): Promise<Booking[]> {
  const params: unknown[] = [from, to];
  let where = "day between $1 and $2";
  if (barberId !== undefined) { params.push(barberId); where += " and barber_id = $3"; }
  await ensureBookingCodes();
  return (await q<Row>(`select ${BOOKING_COLS} from bm_bookings where ${where} order by day, start_min, id`, params)).map(bookingFrom);
}
