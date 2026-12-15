import { clearSession, readSession, setSession } from "@/lib/auth";
import { q } from "@/lib/db";
import { fail, ok, text } from "@/lib/http";
import { checkPassword } from "@/lib/passwords";

export const dynamic = "force-dynamic";

export async function GET() {
  // "portal" lets the Android app check that this address really is the barbers' portal.
  return ok({ loggedIn: Boolean(await readSession("barber")), portal: "barber-mafia-barberos" });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  if (body.action === "logout") { await clearSession("barber"); return ok(); }
  const email = text(body.email, 160).toLowerCase();
  // A barber email is unique on the whole platform, so it also tells us the shop.
  const [row] = await q<{ id: number; shop_id: number; password_hash: string | null }>("select id, shop_id, password_hash from bm_barbers where lower(email)=$1 and not deleted and active", [email]);
  await new Promise((resolve) => setTimeout(resolve, 400));
  if (!row || !checkPassword(text(body.password, 200), row.password_hash)) return fail("Correo o contraseña incorrectos.", 401);
  const token = await setSession({ role: "barber", id: Number(row.id), s: Number(row.shop_id) });
  // The Android app keeps the token (its frame cannot use the site's cookie).
  return ok({ token: body.app ? token : undefined });
}
