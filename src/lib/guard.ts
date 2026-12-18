import { readSession } from "./auth";
import { billingTick } from "./billing";
import { scheduleBeautyTick } from "./beauty";
import { superEmail } from "./platform";
import { getBarber } from "./data";
import { getShop, getShopBySlug } from "./shop";

/** The signed-in owner's shop (and session), or null. */
export async function ownerContext() {
  const session = await readSession("owner");
  if (!session) return null;
  void billingTick();
  void scheduleBeautyTick(superEmail());
  const shop = await getShop(session.id);
  return shop ? { session, shop } : null;
}

/** The signed-in barber (still active, with login, in the shop their session names), or null. */
export async function barberContext() {
  const session = await readSession("barber");
  if (!session || !session.s) return null;
  void billingTick();
  void scheduleBeautyTick(superEmail());
  const [shop, barber] = await Promise.all([getShop(session.s), getBarber(session.s, session.id)]);
  if (!shop || !barber || !barber.active || !barber.hasLogin) return null;
  return { session, shop, barber };
}

/** A shop for a public page/API by its slug (runs the billing check first, so a lapsed trial shows as suspended). */
export async function publicShop(slug: unknown) {
  await billingTick();
  // Also a chance to notice a new Beauty Mafia local (throttled; runs after the response).
  void scheduleBeautyTick(superEmail());
  return getShopBySlug(slug);
}
