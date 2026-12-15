import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";

// Signed sessions (HMAC with SESSION_SECRET).
//  - Owner ("bm_owner" cookie): the shop they manage (id) and, when they proved to be the platform's
//    super-admin, sa = true.
//  - Barber ("bm_barber" cookie, or "Authorization: Bearer <token>" inside the Android app, where the portal
//    runs in a frame and cookies of the site are not sent): barber id + their shop id.
export type Session = { role: "owner" | "barber"; id: number; s?: number; sa?: boolean; exp: number };
const NAMES = { owner: "bm_owner", barber: "bm_barber" } as const;
const DAYS = 30;

function secret() {
  const value = process.env.SESSION_SECRET || process.env.DATABASE_URL;
  if (!value) throw new Error("Falta SESSION_SECRET");
  return value;
}
const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export function signSession(data: Omit<Session, "exp">) {
  const payload = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + DAYS * 86400_000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySession(raw: string | null | undefined, role: Session["role"]): Session | null {
  if (!raw || raw.length > 600) return null;
  const [payload, sig, extra] = raw.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    if (data.role !== role || !(data.exp > Date.now()) || !Number.isInteger(data.id)) return null;
    if (role === "barber" && !Number.isInteger(data.s)) return null; // pre-platform barber sessions carry no shop
    return data;
  } catch {
    return null;
  }
}

export async function setSession(data: Omit<Session, "exp">) {
  const token = signSession(data);
  (await cookies()).set(NAMES[data.role], token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: DAYS * 86400 });
  return token;
}
export async function clearSession(role: Session["role"]) {
  (await cookies()).delete(NAMES[role]);
}
export async function readSession(role: Session["role"]): Promise<Session | null> {
  const fromCookie = verifySession((await cookies()).get(NAMES[role])?.value, role);
  if (fromCookie || role !== "barber") return fromCookie;
  const auth = (await headers()).get("authorization") ?? "";
  return auth.startsWith("Bearer ") ? verifySession(auth.slice(7).trim(), role) : null;
}

/** The owner's shop id, or null when nobody is signed in. */
export async function ownerShopId() {
  const session = await readSession("owner");
  return session ? session.id : null;
}
