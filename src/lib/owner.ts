import { createHmac, randomInt } from "node:crypto";
import { q } from "./db";
import { mailReady, sendMail } from "./mail";
import { readSession } from "./auth";

/** How the owner gets in: an emailed code when email works; otherwise a password set on the first visit. */
export async function loginMode() {
  const [row] = await q<{ owner_email: string; has_password: boolean }>("select owner_email, owner_password is not null as has_password from bm_settings where id = 1");
  const email = row?.owner_email ?? "";
  const mail = mailReady() && Boolean(email);
  return { mode: mail ? "code" : row?.has_password ? "password" : "setup", hasPassword: Boolean(row?.has_password), emailHint: maskEmail(email), email };
}

export function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!user || !domain) return "";
  return `${user.slice(0, 2)}${"•".repeat(Math.max(2, user.length - 3))}${user.slice(-1)}@${domain}`;
}

const hashCode = (code: string) => createHmac("sha256", process.env.SESSION_SECRET || process.env.DATABASE_URL || "bm").update(code).digest("hex");

export async function sendOwnerCode(email: string, shopName: string) {
  const [recent] = await q<{ n: number }>("select count(*)::int n from bm_codes where email = $1 and created_at > now() - interval '15 minutes'", [email]);
  if (Number(recent?.n) >= 5) throw new Error("Pediste muchos códigos. Espera unos minutos.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await q("update bm_codes set used = true where email = $1 and not used", [email]);
  await q("insert into bm_codes (email, code_hash, expires_at) values ($1, $2, now() + interval '10 minutes')", [email, hashCode(code)]);
  await sendMail(email, `${code} es tu código para entrar a ${shopName}`, `Tu código para entrar al panel de ${shopName} es:\n\n${code}\n\nVence en 10 minutos. Si no lo pediste, ignora este correo.`);
}

export async function checkOwnerCode(email: string, code: string) {
  const [row] = await q<{ id: number; code_hash: string; attempts: number }>("select id, code_hash, attempts from bm_codes where email = $1 and not used and expires_at > now() order by id desc limit 1", [email]);
  if (!row) return false;
  if (row.attempts >= 5) { await q("update bm_codes set used = true where id = $1", [row.id]); return false; }
  if (row.code_hash !== hashCode(code)) { await q("update bm_codes set attempts = attempts + 1 where id = $1", [row.id]); return false; }
  await q("update bm_codes set used = true where id = $1", [row.id]);
  return true;
}

export const isOwner = async () => Boolean(await readSession("owner"));
