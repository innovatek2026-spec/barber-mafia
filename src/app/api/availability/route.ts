import { availability } from "@/lib/availability";
import { getBarber, getSettings } from "@/lib/data";
import { q } from "@/lib/db";
import { fail, int, ok } from "@/lib/http";
import { isDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const date = url.searchParams.get("date");
  const barberId = int(url.searchParams.get("barber"));
  const serviceId = int(url.searchParams.get("service"));
  if (!isDate(date)) return fail("Fecha no válida.");
  const barber = await getBarber(barberId);
  if (!barber || !barber.active) return fail("Ese barbero no está disponible.", 404);
  const [service] = await q<{ duration: number }>("select duration from bm_services where id = $1 and active and not deleted", [serviceId]);
  if (!service) return fail("Ese servicio no está disponible.", 404);
  const settings = await getSettings();
  return ok(await availability({ barber, duration: Number(service.duration), date, step: settings.slotStep, bookingDays: settings.bookingDays }));
}
