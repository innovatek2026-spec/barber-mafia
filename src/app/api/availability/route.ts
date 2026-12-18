import { availability } from "@/lib/availability";
import { getBarber } from "@/lib/data";
import { resolveService } from "@/lib/barber-services";
import { publicShop } from "@/lib/guard";
import { fail, int, ok } from "@/lib/http";
import { isSuspended, isUnpublished } from "@/lib/shop";
import { isDate } from "@/lib/time";

export const dynamic = "force-dynamic";

// GET /api/availability?shop=<slug>&barber=<id>&service=<id>&date=YYYY-MM-DD
export async function GET(request: Request) {
  const url = new URL(request.url);
  const shop = await publicShop(url.searchParams.get("shop"));
  if (!shop) return fail("Barbería no encontrada.", 404);
  if (isUnpublished(shop)) return fail("Esta página de reservas todavía no está publicada.", 403);
  if (isSuspended(shop)) return fail("Esta barbería no está recibiendo reservas en línea.", 403);
  const date = url.searchParams.get("date");
  if (!isDate(date)) return fail("Fecha no válida.");
  const barber = await getBarber(shop.id, int(url.searchParams.get("barber")));
  if (!barber || !barber.active) return fail("Ese barbero no está disponible.", 404);
  // The barber's own approved service (his duration) or, when he has none, the shop's.
  const service = await resolveService(shop.id, barber.id, int(url.searchParams.get("service")));
  if (!service) return fail("Ese servicio no está disponible.", 404);
  return ok(await availability({ barber, duration: Number(service.duration), date, step: shop.slotStep, bookingDays: shop.bookingDays }));
}
