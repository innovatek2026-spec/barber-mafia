import { createHmac, randomInt } from "node:crypto";
import { q } from "./db";
import { sendMail } from "./mail";
import { PLATFORM } from "./platform";

export function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!user || !domain) return "";
  return `${user.slice(0, 2)}${"•".repeat(Math.max(2, user.length - 3))}${user.slice(-1)}@${domain}`;
}

export const isEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 160;
const hashCode = (code: string) => createHmac("sha256", process.env.SESSION_SECRET || process.env.DATABASE_URL || "bm").update(code).digest("hex");

/** Emails a 6-digit login code (at most 5 every 15 minutes per email). */
export async function sendOwnerCode(email: string, shopName: string, purpose = "owner") {
  const [recent] = await q<{ n: number }>("select count(*)::int n from bm_codes where lower(email) = lower($1) and created_at > now() - interval '15 minutes'", [email]);
  if (Number(recent?.n) >= 5) throw new Error("Pediste muchos códigos. Espera unos minutos.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await q("update bm_codes set used = true where lower(email) = lower($1) and purpose = $2 and not used", [email, purpose]);
  await q("insert into bm_codes (email, purpose, code_hash, expires_at) values (lower($1), $2, $3, now() + interval '10 minutes')", [email, purpose, hashCode(code)]);
  await sendMail(email, `${code} es tu código para entrar a ${shopName}`, `Tu código para entrar al panel de ${shopName} es:\n\n${code}\n\nVence en 10 minutos. Si no lo pediste, ignora este correo.\n\n${PLATFORM.name}`);
}

export async function checkOwnerCode(email: string, code: string, purpose = "owner") {
  const [row] = await q<{ id: number; code_hash: string; attempts: number }>("select id, code_hash, attempts from bm_codes where lower(email) = lower($1) and purpose = $2 and not used and expires_at > now() order by id desc limit 1", [email, purpose]);
  if (!row) return false;
  if (row.attempts >= 5) { await q("update bm_codes set used = true where id = $1", [row.id]); return false; }
  if (row.code_hash !== hashCode(code)) { await q("update bm_codes set attempts = attempts + 1 where id = $1", [row.id]); return false; }
  await q("update bm_codes set used = true where id = $1", [row.id]);
  return true;
}
