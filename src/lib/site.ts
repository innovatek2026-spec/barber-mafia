import { getBarbers, getBlocks, getServices, getSettings, publicBarber, publicService, publicSettings } from "./data";
import { addDays, todayInChile } from "./time";

/** Everything the public pages show, in one go. */
export async function loadPublic() {
  const today = todayInChile();
  const [settings, barbers, services] = await Promise.all([getSettings(), getBarbers(true), getServices(true)]);
  const shopBlocks = (await getBlocks(today, addDays(today, settings.bookingDays))).filter((b) => b.barberId === null && !b.startTime);
  const closedDays: string[] = [];
  for (const block of shopBlocks) for (let d = block.startDate < today ? today : block.startDate; d <= block.endDate && closedDays.length < 400; d = addDays(d, 1)) closedDays.push(d);
  return { today, settings: publicSettings(settings), barbers: barbers.map(publicBarber), services: services.map(publicService), closedDays };
}
