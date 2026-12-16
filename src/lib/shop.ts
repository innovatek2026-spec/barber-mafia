import { q } from "./db";
import type { DepositMode, PlanStatus, Settings } from "./types";
import { LEGAL_SLUGS } from "@/lib/legal";

type Row = Record<string, unknown>;
const str = (v: unknown) => (v == null ? "" : String(v));

export const settingsFrom = (row: Row): Settings & { hasPassword: boolean } => ({
  id: Number(row.id),
  slug: str(row.slug),
  shopName: str(row.shop_name) || "Barbería",
  tagline: str(row.tagline),
  city: str(row.city),
  address: str(row.address),
  whatsapp: str(row.whatsapp),
  instagram: str(row.instagram),
  ownerEmail: str(row.owner_email),
  slotStep: Number(row.slot_step) || 30,
  bookingDays: Number(row.booking_days) || 30,
  planStatus: (str(row.plan_status) || "trial") as PlanStatus,
  exempt: Boolean(row.exempt),
  emailVerified: Boolean(row.email_verified_at) || Boolean(row.exempt),
  hasPassword: Boolean(row.owner_password),
  stampsEvery: Number(row.stamps_every) || 0,
  depositMode: (["fixed", "percent"].includes(str(row.deposit_mode)) ? str(row.deposit_mode) : "off") as DepositMode,
  depositValue: Number(row.deposit_value) || 0,
  mpConnected: Boolean(row.mp_token_enc),
  lat: row.lat == null ? null : Number(row.lat),
  lng: row.lng == null ? null : Number(row.lng),
});

export async function getShop(id: number) {
  if (!Number.isInteger(id) || id <= 0) return null;
  const [row] = await q<Row>("select * from bm_shops where id = $1", [id]);
  return row ? settingsFrom(row) : null;
}

export async function getShopBySlug(slug: unknown) {
  if (typeof slug !== "string" || !SLUG_RE.test(slug)) return null;
  const [row] = await q<Row>("select * from bm_shops where slug = $1", [slug]);
  return row ? settingsFrom(row) : null;
}

export async function getShopByOwnerEmail(email: string) {
  const [row] = await q<Row>("select * from bm_shops where lower(owner_email) = lower($1)", [email.trim()]);
  return row ? settingsFrom(row) : null;
}

// ——— slugs ———
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
/** Paths the platform itself uses (a shop can never take them). */
export const RESERVED_SLUGS = new Set([
  "admin", "api", "app", "barbero", "barberos", "super", "registro", "reservar", "privacidad", "terminos", "ingresar", "login", "logout", "precios", "planes",
  "ayuda", "soporte", "blog", "static", "public", "assets", "fonts", "seed", "_next", "favicon.ico", "icon.png", "apple-icon.png", "robots.txt", "sitemap.xml", "og.jpg", "www", "demo",
  ...LEGAL_SLUGS,
]);

export function slugify(name: string) {
  const base = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34).replace(/-+$/, "");
  return base.length >= 3 ? base : `barberia-${base || "nueva"}`.replace(/-+$/, "");
}

/** A free slug based on the shop name ("barberia-don-pepe", then "-2", "-3"…). */
export async function freeSlug(name: string) {
  const base = slugify(name);
  for (let i = 1; i < 50; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    if (RESERVED_SLUGS.has(candidate) || !SLUG_RE.test(candidate)) continue;
    const [taken] = await q("select 1 from bm_shops where slug = $1", [candidate]);
    if (!taken) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** A new shop's page stays unpublished until its owner verifies the email (emailed 6-digit code). */
export const isUnpublished = (shop: Pick<Settings, "emailVerified" | "exempt">) => !shop.exempt && !shop.emailVerified;

export const isSuspended = (shop: Pick<Settings, "planStatus" | "exempt">) => !shop.exempt && shop.planStatus === "suspended";
