import { clearSession, readSession, setSession } from "@/lib/auth";
import { q } from "@/lib/db";
import { fail, ok, text } from "@/lib/http";
import { checkPassword } from "@/lib/passwords";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok({ loggedIn: Boolean(await readSession("barber")) });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  if (body.action === "logout") { await clearSession("barber"); return ok(); }
  const email = text(body.email, 160).toLowerCase();
  const [row] = await q<{ id: number; password_hash: string | null }>("select id, password_hash from bm_barbers where lower(email)=$1 and not deleted and active", [email]);
  await new Promise((resolve) => setTimeout(resolve, 400));
  if (!row || !checkPassword(text(body.password, 200), row.password_hash)) return fail("Correo o contraseña incorrectos.", 401);
  await setSession("barber", Number(row.id));
  return ok();
}
