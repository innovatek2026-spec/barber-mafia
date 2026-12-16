import { availability } from "@/lib/availability";
import { getBarber } from "@/lib/data";
import { tx } from "@/lib/db";
import { publicShop } from "@/lib/guard";
import { bookingPush, sendBarberPush } from "@/lib/push";
import { isSuspended, isUnpublished } from "@/lib/shop";
import { fail, int, ok, text, toMobile } from "@/lib/http";
import { isCode } from "@/lib/codes";
import { q } from "@/lib/db";
import { isDate, isTime, toMin } from "@/lib/time";
import { notifyBookingCreated } from "@/lib/whatsapp";
import { after } from "next/server";

export const dynamic = "force-dynamic";

class Taken extends Error {}

// A client books: checks the hour is still free (inside one transaction) and saves it.
// The database itself refuses two overlapping bookings for one barber (exclusion constraint).
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body) return fail("Solicitud no válida.");
  const shop = await publicShop(body.shop);
  if (!shop) return fail("Barbería no encontrada.", 404);
  if (isUnpublished(shop)) return fail("Esta página de reservas todavía no está publicada.", 403);
  if (isSuspended(shop)) return fail("Esta barbería no está recibiendo reservas en línea.", 403);
  const name = text(body.name, 100);
  const phoneRaw = text(body.phone, 30);
  const email = text(body.email, 160).toLowerCase();
  const date = body.date;
  const time = body.time;
  if (name.length < 2) return fail("Escribe tu nombre.");
  const phone = toMobile(phoneRaw);
  if (!phone) return fail("Escribe tu número de WhatsApp (ej: +56 9 1234 5678).");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Revisa tu correo.");
  if (!isDate(date) || !isTime(time)) return fail("Elige un día y una hora.");
  const barber = await getBarber(shop.id, int(body.barberId));
  if (!barber || !barber.active) return fail("Ese barbero no está disponible.", 404);
  const settings = shop;
  try {
    const saved = await tx(async (client) => {
      const [service] = (await client.query("select id, name, price, duration from bm_services where id = $1 and shop_id = $2 and active and not deleted", [int(body.serviceId), shop.id])).rows;
      if (!service) throw new Error("Ese servicio no está disponible.");
      // One booking at a time per barber and day while we check and save.
      await client.query("select pg_advisory_xact_lock($1, $2)", [barber.id, Number(date.replaceAll("-", "")) % 2147483647]);
      const day = await availability({ barber, duration: Number(service.duration), date, step: settings.slotStep, bookingDays: settings.bookingDays, client });
      if (!day.slots.some((slot) => slot.time === time && slot.available)) throw new Taken();
      const start = toMin(time);
      const [row] = (await client.query(
        "insert into bm_bookings (barber_id, service_id, barber_name, service_name, price, duration, day, start_min, end_min, client_name, client_phone, client_email, shop_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id, code",
        [barber.id, service.id, barber.name, service.name, service.price, service.duration, date, start, start + Number(service.duration), name, phone, email, shop.id],
      )).rows;
      return { id: Number(row.id), code: String(row.code), barber: barber.name, service: String(service.name), price: Number(service.price), duration: Number(service.duration), date, time };
    });
    // WhatsApp bot: "Listo <Nombre>, tu reserva quedó agendada…" when this phone wrote to the bot in the last 24 h.
    after(() => notifyBookingCreated(saved.id));
    // Native push to the barber's phone (only when Firebase is configured).
    after(() => sendBarberPush(shop.id, barber.id, bookingPush({ id: saved.id, clientName: name, service: saved.service, date, time })).then(() => undefined));
    return ok(saved);
  } catch (error) {
    if (error instanceof Taken || (error as { code?: string }).code === "23P01") return fail("Esa hora se acaba de ocupar. Elige otra.", 409);
    if (error instanceof Error && error.message.startsWith("Ese servicio")) return fail(error.message, 404);
    console.error("booking failed", error);
    return fail("No pudimos guardar tu reserva. Inténtalo nuevamente.", 500);
  }
}

// Undo: whoever holds a booking's code can delete it within 15 minutes of making it
// (a wrong tap right after booking). After that, changes go through the barbershop.
export async function DELETE(request: Request) {
  const body = await request.json().catch(() => null);
  if (!isCode(body?.code)) return fail("Reserva no encontrada.", 404);
  const rows = await q("delete from bm_bookings where code = $1 and created_at > now() - interval '15 minutes' returning id", [body.code]);
  return rows.length ? ok() : fail("Esta reserva ya no se puede deshacer en línea. Escríbenos por WhatsApp.", 404);
}
