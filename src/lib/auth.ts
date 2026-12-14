import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// Signed cookies (HMAC with SESSION_SECRET). Owner: "bm_owner". Barber: "bm_barber" carries their id.
type Session = { role: "owner" | "barber"; id: number; exp: number };
const NAMES = { owner: "bm_owner", barber: "bm_barber" } as const;
const DAYS = 30;

function secret() {
  const value = process.env.SESSION_SECRET || process.env.DATABASE_URL;
  if (!value) throw new Error("Falta SESSION_SECRET");
  return value;
}
const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export async function setSession(role: Session["role"], id: number) {
  const payload = Buffer.from(JSON.stringify({ role, id, exp: Date.now() + DAYS * 86400_000 })).toString("base64url");
  (await cookies()).set(NAMES[role], `${payload}.${sign(payload)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: DAYS * 86400 });
}
export async function clearSession(role: Session["role"]) {
  (await cookies()).delete(NAMES[role]);
}
export async function readSession(role: Session["role"]): Promise<Session | null> {
  const raw = (await cookies()).get(NAMES[role])?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    return data.role === role && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}
