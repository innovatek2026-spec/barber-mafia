import { publicServicesByBarber } from "./barber-services";
import { getBarbers, getBlocks, getServices, publicBarber, publicService, publicSettings } from "./data";
import type { Settings } from "./types";
import { addDays, todayInChile } from "./time";

/** Everything one shop's public pages show, in one go. */
export async function loadPublic(settings: Settings) {
  const today = todayInChile();
  const [barbers, services] = await Promise.all([getBarbers(settings.id, true), getServices(settings.id, true)]);
  const shopBlocks = (await getBlocks(settings.id, today, addDays(today, settings.bookingDays))).filter((b) => b.barberId === null && !b.startTime);
  const closedDays: string[] = [];
  for (const block of shopBlocks) for (let d = block.startDate < today ? today : block.startDate; d <= block.endDate && closedDays.length < 400; d = addDays(d, 1)) closedDays.push(d);
  // Servicios por barbero: barbers with their own approved services offer only those (with their price/duration).
  const barberServices = await publicServicesByBarber(settings.id, barbers.map((b) => b.id));
  return { today, settings: publicSettings(settings), barbers: barbers.map(publicBarber), services: services.map(publicService), barberServices, closedDays };
}
