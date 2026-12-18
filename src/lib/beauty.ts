import { pool, q, ready } from "./db";
import { sendSuperPush } from "./push";
import { publicSite } from "./wallet";

// ——— Beauty Mafia locales in the platform owner's /super (Barber Mafia Admin app) ———
// Beauty Mafia is a separate product (own repo and Vercel project) whose data lives in schema bty_saas of the SAME
// Postgres database as Barber Mafia (its tables keep the bm_* names, e.g. bty_saas.bm_shops). Barber Mafia only
// READS it: every query below runs in its own `begin read only` transaction with a short timeout and names the
// bty_saas schema itself (never through db.ts's qualify, which would point it at bm_saas). Nothing here ever
// writes to bty_saas. What Barber Mafia remembers (which locales already rang) lives in bm_saas.bm_beauty_seen.
// If the schema is missing (local tests without it, or Beauty Mafia moves to another database) everything here
// answers "not available" and /super keeps working for the barbershops.

export const BEAUTY_SCHEMA = "bty_saas";
/** Beauty Mafia's public site (links to a local's page). */
export const beautySite = () => (process.env.BEAUTY_PUBLIC_URL?.trim() || "https://beauty-mafia-saas.vercel.app").replace(/\/+$/, "");

/** Beauty Mafia's business types (its src/lib/business.ts), as its sign-up shows them. */
export const BEAUTY_TYPES: Record<string, string> = {
  salon: "Salón de belleza", nails: "Nail Studio", beauty: "Beauty Studio", estetica: "Centro de estética", brows: "Brow Studio", lash_brow: "Lash & Brow Studio",
};
export const beautyType = (id: unknown) => BEAUTY_TYPES[String(id ?? "")] ?? (String(id ?? "") || "Salón de belleza");
/** Beauty Mafia's plan ids (its src/lib/plans.ts: tier Individual or Salón). */
const BEAUTY_PLANS: Record<string, { label: string; months: number; price: number }> = {
  individual: { label: "Individual Mensual", months: 1, price: 19990 }, individual_semestral: { label: "Individual Semestral", months: 6, price: 99990 },
  individual_anual: { label: "Individual Anual", months: 12, price: 179990 }, mensual: { label: "Salón Mensual", months: 1, price: 39990 },
  semestral: { label: "Salón Semestral", months: 6, price: 149990 }, anual: { label: "Salón Anual", months: 12, price: 269990 },
};

/** A local's picture in bty_saas (alias s = its bm_shops): logo, else the first active professional's photo (its page hero). */
type Row = Record<string, unknown>;

const PHOTO_SQL = `coalesce(s.logo_id, (select b.photo_id from ${BEAUTY_SCHEMA}.bm_barbers b where b.shop_id = s.id and b.active and not b.deleted and b.photo_id is not null order by b.sort, b.id limit 1))`;

/**
 * Runs ONE select on bty_saas inside a READ ONLY transaction (Postgres refuses any write in it), sent as a single
 * simple-protocol message ("begin read only; set local …; <select>; rollback"), so it works through Supabase's
 * transaction pooler and never interleaves with other queries. No bind parameters: callers inline validated
 * integers only. null when bty_saas is not in this database.
 */
export async function beautyRead<T = Row>(select: string, needs: string[] = []): Promise<T[] | null> {
  const client = await pool().connect();
  let open = false;
  try {
    const tables = ["bm_shops", "bm_subscriptions", ...needs.filter((t) => /^bm_[a-z_]+$/.test(t))];
    const { rows } = await client.query(`select ${tables.map((t) => `to_regclass('${BEAUTY_SCHEMA}.${t}') is not null`).join(" and ")} as ok`);
    if (!rows[0]?.ok) return null;
    open = true;
    const results = (await client.query(`begin read only; set local statement_timeout = 8000; ${select}; rollback`)) as unknown as { rows: T[] }[];
    open = false;
    return results[2]?.rows ?? [];
  } finally {
    if (open) await client.query("rollback").catch(() => undefined);
    client.release();
  }
}

const iso = (value: unknown) => (value ? new Date(value as string).toISOString() : null);

export type BeautyShop = {
  id: number; slug: string; name: string; type: string; city: string; ownerEmail: string; whatsapp: string; status: string; exempt: boolean;
  createdAt: string | null; emailVerified: boolean; trialEndsAt: string | null; paidUntil: string | null; plan: string | null; planLabel: string | null; mpStatus: string | null;
  professionals: number; services: number; bookings: number; photo: string; page: string; mrr: number;
};
export type BeautyOverview = { available: boolean; site: string; shops: BeautyShop[]; counts: { all: number; trial: number; active: number; suspended: number; exempt: number; today: number; week: number }; mrr: number; error?: string };

const EMPTY = (available: boolean, error?: string): BeautyOverview => ({ available, site: beautySite(), shops: [], counts: { all: 0, trial: 0, active: 0, suspended: 0, exempt: 0, today: 0, week: 0 }, mrr: 0, ...(error ? { error } : {}) });

/** Every Beauty Mafia local, for /super (read only). Never throws. */
export async function beautyOverview(): Promise<BeautyOverview> {
  try {
    const rows = await beautyRead(
      `select s.id, s.slug, s.shop_name, s.business_type, s.city, s.owner_email, s.whatsapp, s.plan_status, s.exempt, s.created_at, s.email_verified_at, ${PHOTO_SQL} as photo_id,
         b.trial_ends_at, b.paid_until, b.plan, b.mp_status,
         (select count(*)::int from ${BEAUTY_SCHEMA}.bm_barbers x where x.shop_id = s.id and not x.deleted) as professionals,
         (select count(*)::int from ${BEAUTY_SCHEMA}.bm_services x where x.shop_id = s.id and not x.deleted) as services,
         (select count(*)::int from ${BEAUTY_SCHEMA}.bm_bookings x where x.shop_id = s.id) as bookings
       from ${BEAUTY_SCHEMA}.bm_shops s left join ${BEAUTY_SCHEMA}.bm_subscriptions b on b.shop_id = s.id order by s.created_at desc, s.id desc`);
    if (!rows) return EMPTY(false);
    const now = Date.now();
    const site = beautySite();
    let mrr = 0;
    const shops = rows.map((s): BeautyShop => {
      const plan = s.plan ? BEAUTY_PLANS[String(s.plan)] : undefined;
      const paidUntil = s.paid_until ? new Date(s.paid_until as string).getTime() : 0;
      const paying = s.plan_status === "active" && !s.exempt && plan && (paidUntil > now || s.mp_status === "authorized");
      const monthly = paying && plan ? Math.round(plan.price / plan.months) : 0;
      mrr += monthly;
      return {
        id: Number(s.id), slug: String(s.slug), name: String(s.shop_name ?? ""), type: beautyType(s.business_type), city: String(s.city ?? ""), ownerEmail: String(s.owner_email ?? ""),
        whatsapp: String(s.whatsapp ?? ""), status: String(s.plan_status ?? ""), exempt: Boolean(s.exempt), createdAt: iso(s.created_at), emailVerified: Boolean(s.email_verified_at),
        trialEndsAt: iso(s.trial_ends_at), paidUntil: iso(s.paid_until), plan: s.plan ? String(s.plan) : null, planLabel: plan?.label ?? (s.plan ? String(s.plan) : null), mpStatus: s.mp_status ? String(s.mp_status) : null,
        professionals: Number(s.professionals ?? 0), services: Number(s.services ?? 0), bookings: Number(s.bookings ?? 0),
        photo: s.photo_id ? `/api/beauty/img/${Number(s.photo_id)}?thumb=1` : "", page: `${site}/${String(s.slug)}`, mrr: monthly,
      };
    });
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });
    const today = day.format(new Date());
    const count = (st: string) => shops.filter((x) => x.status === st && !x.exempt).length;
    return {
      available: true, site, shops, mrr,
      counts: {
        all: shops.length, trial: count("trial"), active: count("active"), suspended: count("suspended"), exempt: shops.filter((x) => x.exempt).length,
        today: shops.filter((x) => x.createdAt && day.format(new Date(x.createdAt)) === today).length,
        week: shops.filter((x) => x.createdAt && now - new Date(x.createdAt).getTime() < 7 * 86_400_000).length,
      },
    };
  } catch (error) {
    console.error("beauty overview failed:", error instanceof Error ? error.message : error);
    return EMPTY(true, "No pudimos leer Beauty Mafia ahora.");
  }
}

/** A Beauty Mafia picture, only when it is a local's logo or an active professional's photo (what its public pages show). */
export async function beautyImage(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const rows = await beautyRead<{ mime: string; data: Buffer }>(
    `select i.mime, i.data from ${BEAUTY_SCHEMA}.bm_images i where i.id = ${Number(id)} and (
       exists (select 1 from ${BEAUTY_SCHEMA}.bm_shops s where s.logo_id = i.id)
       or exists (select 1 from ${BEAUTY_SCHEMA}.bm_barbers b where b.photo_id = i.id and b.active and not b.deleted))`);
  return rows?.[0] ?? null;
}

// ——— "Nuevo local en Beauty Mafia" push ———

/** Title/body of the notice, same channel and coin sound as "Nueva barbería 💈". */
export function newBeautyPush(shop: { id: number; name: string; slug: string; type: string; city: string; trialDays: number; image?: string }) {
  const name = shop.name.trim() || shop.slug;
  const body = [shop.type, shop.city.trim(), shop.trialDays > 0 ? `prueba ${shop.trialDays} día${shop.trialDays === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
  return { title: `Nuevo local en Beauty Mafia: ${name}`, body: body || "Beauty Mafia", image: shop.image || "", data: { product: "beauty", shopId: String(shop.id), slug: shop.slug } };
}
/** Only locales this young ring (an older unseen one — e.g. after a long outage — is recorded silently). */
const FRESH_MS = 48 * 3_600_000;
const tickState = globalThis as unknown as { bmBeautyTick?: number; bmBeautyRun?: Promise<unknown> | null };

export type BeautyCheck = { available: boolean; skipped?: boolean; checked: number; notified: number; silent: number };

/**
 * Looks for Beauty Mafia locales not handled yet and sends "Nuevo local en Beauty Mafia: <nombre>" to the platform
 * owner's phones for each new one (with its logo, else its first professional's photo, else no picture = app icon).
 * Throttled for every instance together (bm_beauty_watch.last_check_at, `minGapSeconds`); each local is claimed by
 * inserting it into bm_beauty_seen first, so it rings once even with several instances/deployments. Never throws.
 */
export async function checkNewBeautyShops(superEmail: string, origin = "", minGapSeconds = 20): Promise<BeautyCheck> {
  const result: BeautyCheck = { available: true, checked: 0, notified: 0, silent: 0 };
  try {
    await ready();
    const gap = Math.max(0, Math.floor(minGapSeconds));
    const [claim] = await q<{ started_at: string }>(`update bm_beauty_watch set last_check_at = now() where id = 1 and last_check_at <= now() - make_interval(secs => $1) returning started_at`, [gap]);
    if (!claim) return { ...result, skipped: true };
    const started = new Date(claim.started_at).getTime();
    const recent = await beautyRead(
      `select s.id, s.slug, s.shop_name, s.business_type, s.city, s.exempt, s.created_at, ${PHOTO_SQL} as photo_id, b.trial_ends_at
       from ${BEAUTY_SCHEMA}.bm_shops s left join ${BEAUTY_SCHEMA}.bm_subscriptions b on b.shop_id = s.id
       where s.created_at > now() - interval '7 days' order by s.created_at, s.id limit 200`);
    if (!recent) return { ...result, available: false };
    result.checked = recent.length;
    if (!recent.length) return result;
    const known = new Set((await q<{ id: number }>("select beauty_shop_id as id from bm_beauty_seen where beauty_shop_id = any($1::int[])", [recent.map((r) => Number(r.id))])).map((r) => Number(r.id)));
    const site = (origin || publicSite()).replace(/\/+$/, "");
    for (const s of recent) {
      const id = Number(s.id);
      if (known.has(id)) continue;
      const created = s.created_at ? new Date(s.created_at as string).getTime() : 0;
      const ring = !s.exempt && created >= started && Date.now() - created < FRESH_MS;
      const [mine] = await q<{ id: number }>(
        `insert into bm_beauty_seen (beauty_shop_id, slug, name, shop_created_at, notified) values ($1,$2,$3,$4,$5) on conflict (beauty_shop_id) do nothing returning beauty_shop_id as id`,
        [id, String(s.slug ?? ""), String(s.shop_name ?? "").slice(0, 200), s.created_at ?? null, ring]);
      if (!mine) continue; // another instance got it first
      if (!ring) { result.silent += 1; continue; }
      const trialEnd = s.trial_ends_at ? new Date(s.trial_ends_at as string).getTime() : 0;
      const trialDays = trialEnd && created ? Math.max(0, Math.round((trialEnd - created) / 86_400_000)) : 3;
      const image = s.photo_id && /^https?:\/\/[^/]+$/.test(site) ? `${site}/api/beauty/img/${Number(s.photo_id)}?png=1` : "";
      const sent = await sendSuperPush(superEmail, newBeautyPush({ id, name: String(s.shop_name ?? ""), slug: String(s.slug ?? ""), type: beautyType(s.business_type), city: String(s.city ?? ""), trialDays, image }), "new_beauty_shop");
      await q("update bm_beauty_seen set push_sent = $2, push_devices = $3, push_error = $4 where beauty_shop_id = $1", [id, sent.sent, sent.devices, sent.errors.join(",").slice(0, 200)]);
      result.notified += 1;
    }
    if (result.notified) console.log(`Beauty Mafia: ${result.notified} local(es) nuevo(s) avisado(s)`);
    return result;
  } catch (error) {
    console.error("beauty check failed:", error instanceof Error ? error.message : error);
    return { ...result, available: false };
  }
}

/** Cheap piggyback on Barber Mafia's own traffic: at most once a minute per server instance. Never throws. */
export function beautyTick(superEmail: string, origin = ""): Promise<unknown> {
  if (tickState.bmBeautyRun) return tickState.bmBeautyRun;
  const every = Number(process.env.BEAUTY_CHECK_MS);
  if (Date.now() - (tickState.bmBeautyTick ?? 0) < (Number.isFinite(every) && every >= 0 ? every : 60_000)) return Promise.resolve();
  tickState.bmBeautyTick = Date.now();
  tickState.bmBeautyRun = checkNewBeautyShops(superEmail, origin).finally(() => { tickState.bmBeautyRun = null; });
  return tickState.bmBeautyRun;
}

/** beautyTick after the current response when there is one (next/server `after`), else in the background. Never throws. */
export async function scheduleBeautyTick(superEmail: string, origin = "") {
  try {
    const { after } = await import("next/server");
    after(() => beautyTick(superEmail, origin).then(() => undefined));
  } catch {
    void beautyTick(superEmail, origin).catch(() => undefined);
  }
}

// ——— Deleting a Beauty Mafia local from /super ———
// The deletion runs in Beauty Mafia itself (its /api/platform/shops, same code as its own /super: preview, typed
// confirmation, demo/exempt protection, Mercado Pago cancellation with its own token, its bm_admin_log), called
// server-to-server with "Authorization: Bearer <PLATFORM_ADMIN_SECRET>" (same secret in both Vercel projects).
// Barber Mafia still never writes to bty_saas; it only refuses protected locales before asking (double lock).

/** Beauty Mafia's API: BEAUTY_API_URL, else its production site from production and its preview from everywhere else. */
export const beautyApiBase = () =>
  (process.env.BEAUTY_API_URL?.trim() || (process.env.VERCEL_ENV === "production" ? "https://beauty-mafia.vercel.app" : "https://beauty-mafia-saas.vercel.app")).replace(/\/+$/, "");
const platformSecret = () => process.env.PLATFORM_ADMIN_SECRET?.trim() ?? "";
/** Whether this environment can ask Beauty Mafia to delete a local. */
export const beautyAdminReady = () => platformSecret().length >= 32;

export type BeautyAdminAnswer = { status: number; data: Record<string, unknown> };

async function beautyAdmin(method: "GET" | "POST", query: string, body?: Record<string, unknown>): Promise<BeautyAdminAnswer> {
  if (!beautyAdminReady()) return { status: 503, data: { error: "Falta configurar el acceso a Beauty Mafia en este ambiente (PLATFORM_ADMIN_SECRET)." } };
  try {
    const res = await fetch(`${beautyApiBase()}/api/platform/shops${query}`, {
      method, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(25_000),
      headers: { Authorization: `Bearer ${platformSecret()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || typeof data !== "object") return { status: 502, data: { error: "Beauty Mafia respondió algo inesperado. No se eliminó nada." } };
    return { status: res.status, data };
  } catch (error) {
    console.error("beauty admin call failed:", error instanceof Error ? error.message : error);
    return { status: 502, data: { error: "No pudimos contactar a Beauty Mafia. Inténtalo de nuevo en un momento." } };
  }
}

/** The local as Barber Mafia reads it (read only): null when it does not exist. Protected = demo (id 1) or exempt. */
async function beautyLocal(id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const rows = await beautyRead<{ id: number; slug: string; exempt: boolean }>(`select id, slug, exempt from ${BEAUTY_SCHEMA}.bm_shops where id = ${Number(id)}`);
  const row = rows?.[0];
  return row ? { id: Number(row.id), slug: String(row.slug), protected: Boolean(row.exempt) || Number(row.id) === BEAUTY_DEMO_ID } : null;
}
export const BEAUTY_DEMO_ID = 1;

/** What deleting a Beauty Mafia local would remove (Beauty Mafia's own preview). */
export async function beautyDeletionPreview(id: number): Promise<BeautyAdminAnswer> {
  if (!Number.isSafeInteger(id) || id <= 0) return { status: 400, data: { error: "Local no válido." } };
  return beautyAdmin("GET", `?preview=${id}`);
}

/** Deletes a Beauty Mafia local through Beauty Mafia. Protected locales are refused here too, before any call. */
export async function deleteBeautyShop(id: number, input: { confirm: unknown; forceMp?: unknown; actor: string }): Promise<BeautyAdminAnswer> {
  if (!Number.isSafeInteger(id) || id <= 0) return { status: 400, data: { error: "Local no válido." } };
  const local = await beautyLocal(id).catch(() => undefined);
  if (local === null) return { status: 404, data: { error: "Ese local ya no existe." } };
  if (local?.protected) return { status: 403, data: { error: "Este local está protegido y no se puede eliminar." } };
  const answer = await beautyAdmin("POST", "", { action: "deleteShop", shopId: id, confirm: typeof input.confirm === "string" ? input.confirm.slice(0, 200) : "", forceMp: input.forceMp === true, actor: input.actor });
  if (answer.status === 200) console.log(`super: Beauty Mafia local ${id}${local ? ` (${local.slug})` : ""} deleted through Beauty Mafia by ${input.actor}`);
  return answer;
}

export type BeautyLogEntry = { id: number; at: string; actor: string; action: string; shopId: number | null; slug: string; name: string; detail: Record<string, unknown> };
/** Beauty Mafia's deletion log (its bm_admin_log), read only. [] when unavailable. */
export async function beautyAdminLog(limit = 20): Promise<BeautyLogEntry[]> {
  try {
    const rows = await beautyRead(`select id, at, actor, action, shop_id, shop_slug, shop_name, detail from ${BEAUTY_SCHEMA}.bm_admin_log order by at desc, id desc limit ${Math.max(1, Math.min(50, Math.floor(limit)))}`, ["bm_admin_log"]);
    return (rows ?? []).map((r) => ({ id: Number(r.id), at: new Date(String(r.at)).toISOString(), actor: String(r.actor), action: String(r.action), shopId: r.shop_id === null ? null : Number(r.shop_id), slug: String(r.shop_slug), name: String(r.shop_name), detail: (r.detail ?? {}) as Record<string, unknown> }));
  } catch {
    return [];
  }
}
