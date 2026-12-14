import { readSession } from "@/lib/auth";
import { cleanSchedule, getBarbers, getBlocks, getBookings, getServices, getSettings } from "@/lib/data";
import { q } from "@/lib/db";
import { fail, int, ok, text, toMobile } from "@/lib/http";
import { addBlock, idOf, setBookingStatus } from "@/lib/manage";
import { mailReady } from "@/lib/mail";
import { hashPassword } from "@/lib/passwords";
import { addDays, todayInChile } from "@/lib/time";
import { DEFAULT_GREETING, ensureWa, waStatus } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await readSession("owner"))) return fail("Inicia sesión.", 401);
  const url = new URL(request.url);
  const today = todayInChile();
  const past = url.searchParams.get("past") === "1";
  const [settings, barbers, services, blocks, bookings, whatsapp] = await Promise.all([
    getSettings(),
    getBarbers(),
    getServices(),
    getBlocks(today, addDays(today, 400)),
    getBookings(past ? addDays(today, -60) : today, past ? addDays(today, -1) : addDays(today, 120)),
    waStatus().catch((error) => { console.error("wa status failed", error); return null; }),
  ]);
  return ok({ today, settings, mailReady: mailReady(), barbers, services, blocks, bookings, whatsapp });
}

export async function POST(request: Request) {
  if (!(await readSession("owner"))) return fail("Inicia sesión.", 401);
  const body = await request.json().catch(() => null);
  if (!body) return fail("Solicitud no válida.");
  const error = await run(body);
  return error ? fail(error) : ok();
}

async function run(body: Record<string, unknown>): Promise<string | null> {
  switch (body.action) {
    case "saveSettings": {
      const shopName = text(body.shopName, 60);
      if (shopName.length < 2) return "Escribe el nombre de la barbería.";
      const whatsapp = toMobile(text(body.whatsapp, 30));
      if (!whatsapp) return "Revisa el número de WhatsApp (ej: +56 9 4426 8291).";
      const ownerEmail = text(body.ownerEmail, 160).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return "Revisa el correo del dueño.";
      const slotStep = [10, 15, 20, 30, 45, 60].includes(int(body.slotStep)) ? int(body.slotStep) : 30;
      const bookingDays = Math.min(120, Math.max(7, int(body.bookingDays) || 30));
      await q("update bm_settings set shop_name=$1, tagline=$2, city=$3, address=$4, whatsapp=$5, instagram=$6, owner_email=$7, slot_step=$8, booking_days=$9, updated_at=now() where id=1",
        [shopName, text(body.tagline, 120), text(body.city, 60), text(body.address, 160), whatsapp, text(body.instagram, 60).replace(/^@/, ""), ownerEmail, slotStep, bookingDays]);
      return null;
    }
    case "saveWhatsapp": {
      await ensureWa();
      const greeting = typeof body.greeting === "string" ? body.greeting.replace(/\r/g, "").trim().slice(0, 900) : "";
      // Saving the default text stores nothing, so future default changes reach it.
      await q("update bm_settings set wa_enabled=$1, wa_greeting=$2, updated_at=now() where id=1", [body.enabled !== false, greeting === DEFAULT_GREETING ? "" : greeting]);
      return null;
    }
    case "setPassword": {
      const password = text(body.password, 200);
      if (password.length < 8) return "Usa al menos 8 caracteres.";
      await q("update bm_settings set owner_password=$1 where id=1", [hashPassword(password)]);
      return null;
    }
    case "saveBarber": {
      const id = idOf(body.id);
      const name = text(body.name, 60);
      if (name.length < 2) return "Escribe el nombre del barbero.";
      const email = text(body.email, 160).toLowerCase();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Revisa el correo del barbero.";
      const password = text(body.password, 200);
      if (password && password.length < 6) return "La contraseña del barbero debe tener al menos 6 caracteres.";
      const photoId = idOf(body.photoId) || null;
      const schedule = JSON.stringify(cleanSchedule(body.schedule));
      try {
        if (id) {
          await q("update bm_barbers set name=$1, specialty=$2, photo_id=$3, active=$4, schedule=$5, email=nullif($6,'') where id=$7 and not deleted", [name, text(body.specialty, 60), photoId, body.active !== false, schedule, email, id]);
          if (password) await q("update bm_barbers set password_hash=$1 where id=$2", [hashPassword(password), id]);
          if (!email) await q("update bm_barbers set password_hash=null where id=$1", [id]);
        } else {
          await q("insert into bm_barbers (name, specialty, photo_id, active, schedule, email, password_hash, sort) values ($1,$2,$3,$4,$5,nullif($6,''),$7,(select coalesce(max(sort),0)+1 from bm_barbers))",
            [name, text(body.specialty, 60), photoId, body.active !== false, schedule, email, email && password ? hashPassword(password) : null]);
        }
      } catch (error) {
        if ((error as { code?: string }).code === "23505") return "Ese correo ya lo usa otro barbero.";
        throw error;
      }
      return null;
    }
    case "deleteBarber": {
      const id = idOf(body.id);
      const [future] = await q<{ n: number }>("select count(*)::int n from bm_bookings where barber_id=$1 and day >= $2 and status='confirmada'", [id, todayInChile()]);
      if (Number(future?.n) > 0 && !body.force) return `Este barbero tiene ${future.n} reserva(s) por venir. Cancélalas primero o márcalo como inactivo.`;
      await q("update bm_barbers set deleted=true, active=false, email=null, password_hash=null where id=$1", [id]);
      return null;
    }
    case "saveService": {
      const id = idOf(body.id);
      const name = text(body.name, 60);
      const price = int(body.price);
      const duration = int(body.duration);
      if (name.length < 2) return "Escribe el nombre del servicio.";
      if (!(price >= 0 && price <= 10_000_000)) return "Revisa el precio.";
      if (!(duration >= 5 && duration <= 600)) return "La duración debe estar entre 5 y 600 minutos.";
      const values = [name, text(body.description, 140), price, duration, idOf(body.photoId) || null, text(body.caption, 60), body.active !== false];
      if (id) await q("update bm_services set name=$1, description=$2, price=$3, duration=$4, photo_id=$5, caption=$6, active=$7 where id=$8 and not deleted", [...values, id]);
      else await q("insert into bm_services (name, description, price, duration, photo_id, caption, active, sort) values ($1,$2,$3,$4,$5,$6,$7,(select coalesce(max(sort),0)+1 from bm_services))", values);
      return null;
    }
    case "deleteService":
      await q("update bm_services set deleted=true, active=false where id=$1", [idOf(body.id)]);
      return null;
    case "move": {
      const table = body.kind === "service" ? "bm_services" : "bm_barbers";
      const rows = await q<{ id: number }>(`select id from ${table} where not deleted order by sort, id`);
      const ids = rows.map((r) => Number(r.id));
      const at = ids.indexOf(idOf(body.id));
      const to = at + (int(body.delta) < 0 ? -1 : 1);
      if (at < 0 || to < 0 || to >= ids.length) return null;
      [ids[at], ids[to]] = [ids[to], ids[at]];
      for (const [i, id] of ids.entries()) await q(`update ${table} set sort=$1 where id=$2`, [i, id]);
      return null;
    }
    case "addBlock":
      return addBlock(body, idOf(body.barberId) || null);
    case "deleteBlock":
      await q("delete from bm_blocks where id=$1", [idOf(body.id)]);
      return null;
    case "setBookingStatus":
      return setBookingStatus(idOf(body.id), body.status);
    case "deleteBooking":
      await q("delete from bm_bookings where id=$1", [idOf(body.id)]);
      return null;
    default:
      return "Acción no válida.";
  }
}
