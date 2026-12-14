import { readSession } from "@/lib/auth";
import { cleanSchedule, getBarber, getBlocks, getBookings } from "@/lib/data";
import { q } from "@/lib/db";
import { fail, ok, text } from "@/lib/http";
import { addBlock, idOf, setBookingStatus } from "@/lib/manage";
import { hashPassword } from "@/lib/passwords";
import { addDays, todayInChile } from "@/lib/time";

export const dynamic = "force-dynamic";

async function me() {
  const session = await readSession("barber");
  if (!session) return null;
  const barber = await getBarber(session.id);
  return barber && barber.active && barber.hasLogin ? barber : null;
}

export async function GET() {
  const barber = await me();
  if (!barber) return fail("Inicia sesión.", 401);
  const today = todayInChile();
  const [blocks, bookings, [shop]] = await Promise.all([getBlocks(today, addDays(today, 400), barber.id), getBookings(today, addDays(today, 120), barber.id), q<{ shop_name: string }>("select shop_name from bm_settings where id=1")]);
  const { email, ...rest } = barber;
  return ok({ today, shopName: shop?.shop_name ?? "", barber: { ...rest, email }, blocks, bookings });
}

export async function POST(request: Request) {
  const barber = await me();
  if (!barber) return fail("Inicia sesión.", 401);
  const body = await request.json().catch(() => null);
  if (!body) return fail("Solicitud no válida.");
  let error: string | null = null;
  switch (body.action) {
    case "saveSchedule":
      await q("update bm_barbers set schedule=$1 where id=$2", [JSON.stringify(cleanSchedule(body.schedule)), barber.id]);
      break;
    case "addBlock":
      error = await addBlock(body, barber.id);
      break;
    case "deleteBlock":
      await q("delete from bm_blocks where id=$1 and barber_id=$2", [idOf(body.id), barber.id]);
      break;
    case "setBookingStatus":
      error = await setBookingStatus(idOf(body.id), body.status, barber.id);
      break;
    case "setPassword": {
      const password = text(body.password, 200);
      if (password.length < 6) error = "Usa al menos 6 caracteres.";
      else await q("update bm_barbers set password_hash=$1 where id=$2", [hashPassword(password), barber.id]);
      break;
    }
    default:
      error = "Acción no válida.";
  }
  return error ? fail(error) : ok();
}
