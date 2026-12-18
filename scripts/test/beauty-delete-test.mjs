// "Eliminar local" of a Beauty Mafia local from Barber Mafia's /super, against a running LOCAL app
// (scripts/test/run-local.sh) whose BEAUTY_API_URL points to a fake Beauty Mafia started here. The fake checks the
// Bearer PLATFORM_ADMIN_SECRET and answers like Beauty Mafia's /api/platform/shops (its own logic is tested in the
// beauty-mafia repo: scripts/test/platform-test.mjs). Checks:
//  1. Only a super-admin session can preview/delete; Beauty gets the secret + the super email as actor.
//  2. Demo (id 1) and exempt locales refused by Barber Mafia BEFORE calling Beauty; unknown → 404 without a call.
//  3. Beauty's answers pass through: typed-slug refusal (400), active MP (409 → «Eliminar igual» forceMp), success.
//  4. Beauty down → 502 with a clear message. /super shows Beauty's deletion log (read only) and canDelete.
//  5. bm_saas is untouched and Barber Mafia never writes to bty_saas (checksums).
//   BASE=… DATABASE_URL=… SUPER_EMAIL=… SUPER_PASSWORD=… PLATFORM_ADMIN_SECRET=… BEAUTY_MOCK_PORT=… node scripts/test/beauty-delete-test.mjs
import { createServer } from "node:http";
import pg from "pg";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const SECRET = process.env.PLATFORM_ADMIN_SECRET || "";
const PORT = Number(process.env.BEAUTY_MOCK_PORT || 3994);
const RUN = `bd${Date.now().toString(36)}`;
let passed = 0;
const failures = [];
function check(name, condition, info = "") {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failures.push(name); console.log(`  ✗ ${name}${info !== "" ? ` — ${typeof info === "string" ? info : JSON.stringify(info).slice(0, 400)}` : ""}`); }
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const sql = (text, params = []) => db.query(text, params).then((r) => r.rows);

class Client {
  constructor() { this.cookies = {}; }
  headers(extra = {}) { return { ...extra, ...(Object.keys(this.cookies).length ? { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ") } : {}) }; }
  keep(res) { for (const raw of res.headers.getSetCookie?.() ?? []) { const [pair] = raw.split(";"); const [k, ...v] = pair.split("="); if (v.join("=")) this.cookies[k.trim()] = v.join("="); } }
  async req(method, path, body) {
    const res = await fetch(BASE + path, { method, headers: this.headers(body !== undefined ? { "Content-Type": "application/json" } : {}), body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    this.keep(res);
    return { status: res.status, data: (res.headers.get("content-type") || "").includes("json") ? await res.json().catch(() => null) : await res.text() };
  }
  get(p) { return this.req("GET", p); }
  post(p, b) { return this.req("POST", p, b); }
}

// ——— fake Beauty Mafia /api/platform/shops ———
const calls = [];
const deleted = new Set();
let mpActiveId = 0;
const server = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : null;
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  calls.push({ method: req.method, path: url.pathname, query: url.search, auth: req.headers.authorization || "", body });
  const send = (status, data) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
  if (url.pathname !== "/api/platform/shops") return send(404, { error: "no" });
  if (req.headers.authorization !== `Bearer ${SECRET}`) return send(401, { error: "No autorizado." });
  const rows = await sql("select id, slug, shop_name from bty_saas.bm_shops");
  if (req.method === "GET") {
    const id = Number(url.searchParams.get("preview"));
    const shop = rows.find((r) => Number(r.id) === id && !deleted.has(id));
    if (!shop) return send(404, { error: "Ese local ya no existe." });
    return send(200, { preview: { id, slug: shop.slug, name: shop.shop_name, protected: false, mpActive: id === mpActiveId, mpStatus: id === mpActiveId ? "authorized" : null, paidAhead: false, paidUntil: null, plan: null,
      counts: { barbers: 2, services: 5, bookings: 7, clients: 3, notes: 1, walletPasses: 0, payments: 0, products: 0, images: 2 } } });
  }
  const id = Number(body?.shopId);
  const shop = rows.find((r) => Number(r.id) === id && !deleted.has(id));
  if (!shop) return send(404, { error: "Ese local ya no existe." });
  if (String(body.confirm).toLowerCase() !== shop.slug) return send(400, { error: `Para confirmar escribe exactamente el enlace del salón: ${shop.slug}` });
  if (id === mpActiveId && body.forceMp !== true) return send(409, { error: "No se pudo cancelar su suscripción de Mercado Pago.", mpActive: true });
  deleted.add(id);
  return send(200, { mpCancelled: false, log: 77 });
});

async function checksum(schema, tables) {
  const out = [];
  for (const t of tables) {
    const [r] = await sql(`select count(*)::int as n, coalesce(md5(string_agg(md5(x::text), ',' order by x::text)), '') as h from ${schema}.${t} x`);
    out.push(`${t}:${r.n}:${r.h}`);
  }
  return out.join("|");
}

async function main() {
  await db.connect();
  await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
  check("setup: PLATFORM_ADMIN_SECRET given", SECRET.length >= 32);
  // A small copy of Beauty Mafia's schema (same as beauty-super-test.mjs) + its bm_admin_log.
  await sql("drop schema if exists bty_saas cascade");
  await sql("create schema bty_saas");
  await sql(`create table bty_saas.bm_images (id bigserial primary key, shop_id int, mime text not null, data bytea not null)`);
  await sql(`create table bty_saas.bm_shops (id serial primary key, slug text unique not null, shop_name text not null, city text not null default '', whatsapp text not null default '', owner_email text not null,
    plan_status text not null default 'trial', exempt boolean not null default false, created_at timestamptz not null default now(), email_verified_at timestamptz, logo_id bigint, business_type text not null default 'salon')`);
  await sql(`create table bty_saas.bm_barbers (id serial primary key, shop_id int not null, name text not null, photo_id bigint, sort int not null default 0, active boolean not null default true, deleted boolean not null default false)`);
  await sql(`create table bty_saas.bm_services (id serial primary key, shop_id int not null, name text not null, deleted boolean not null default false)`);
  await sql(`create table bty_saas.bm_bookings (id serial primary key, shop_id int not null)`);
  await sql(`create table bty_saas.bm_subscriptions (shop_id int primary key, trial_ends_at timestamptz, paid_until timestamptz, plan text, mp_status text)`);
  await sql(`create table bty_saas.bm_admin_log (id bigserial primary key, at timestamptz not null default now(), actor text not null, action text not null, shop_id int, shop_slug text not null default '', shop_name text not null default '', detail jsonb not null default '{}'::jsonb)`);
  const add = async (slug, exempt = false, id = null) => Number((await sql(`insert into bty_saas.bm_shops (${id ? "id, " : ""}slug, shop_name, owner_email, exempt) values (${id ? `${id}, ` : ""}$1, $2, $3, $4) returning id`, [slug, `Local ${slug}`, `${slug}@example.com`, exempt]))[0].id);
  const demo = await add("beauty-mafia-demo", true, 1);
  await sql("select setval('bty_saas.bm_shops_id_seq', 100)");
  const exemptId = await add(`exento-${RUN}`, true);
  const target = await add(`borrar-${RUN}`);
  const withMp = await add(`conmp-${RUN}`);
  mpActiveId = withMp;
  await sql("insert into bty_saas.bm_admin_log (actor, action, shop_id, shop_slug, shop_name, detail) values ('cristian.chavarria26@gmail.com · Barber Mafia /super', 'delete_shop', 55, 'antiguo', 'Local antiguo', '{\"mpCancelled\": true}')");
  const BM_TABLES = ["bm_shops", "bm_barbers", "bm_services", "bm_bookings", "bm_subscriptions", "bm_admin_log", "bm_payments"];
  const BT_TABLES = ["bm_shops", "bm_barbers", "bm_services", "bm_bookings", "bm_subscriptions", "bm_admin_log", "bm_images"];
  const btBefore = await checksum("bty_saas", BT_TABLES);

  const sup = new Client();
  const login = await sup.post("/api/admin/auth", { action: "password", email: process.env.SUPER_EMAIL, password: process.env.SUPER_PASSWORD });
  check("super-admin signs in", login.status === 200, login.data);

  console.log("— 1. who can");
  const anon = new Client();
  let r = await anon.get(`/api/super?beautyDeletePreview=${target}`);
  check("not signed in: preview refused", r.status === 403, r.status);
  r = await anon.post("/api/super", { action: "deleteBeautyShop", shopId: target, confirm: `borrar-${RUN}` });
  check("not signed in: delete refused", r.status === 403, r.status);
  const owner = new Client();
  const own = await owner.post("/api/admin/auth", { action: "signup", shopName: `Dueño ${RUN}`, city: "Los Ángeles", email: `bd-${RUN}@example.com`, password: "clave-segura-123", accept: true, whatsapp: "+56987650043" });
  r = await owner.post("/api/super", { action: "deleteBeautyShop", shopId: target, confirm: `borrar-${RUN}` });
  check("a barbershop owner cannot delete Beauty locales", own.status === 200 && r.status === 403, { own: own.status, r: r.status });
  check("…and Beauty was never called", calls.length === 0, calls);
  // From here on nothing may change in bm_saas (the sign-up/sign-in above are ordinary Barber Mafia writes).
  const bmBefore = await checksum("bm_saas", BM_TABLES);

  console.log("— 2. /super › Beauty Mafia");
  r = await sup.get("/api/super");
  check("/super says this environment can delete (secret set)", r.data?.beauty?.canDelete === true, r.data?.beauty?.canDelete);
  check("/super shows Beauty's deletion log (read only)", r.data?.beauty?.log?.some((l) => l.slug === "antiguo" && l.detail?.mpCancelled === true), r.data?.beauty?.log);
  r = await sup.get(`/api/super?beautyDeletePreview=${target}`);
  check("preview comes from Beauty Mafia", r.status === 200 && r.data?.preview?.slug === `borrar-${RUN}` && r.data.preview.counts.bookings === 7, r.data);
  const pc = calls.at(-1);
  check("…called with the shared secret", pc?.auth === `Bearer ${SECRET}` && pc.method === "GET" && pc.query === `?preview=${target}`, pc);

  console.log("— 3. protected locales (refused here first)");
  let before = calls.length;
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: demo, confirm: "beauty-mafia-demo" });
  check("demo local (id 1, /beauty-mafia-demo) refused 403", r.status === 403 && /protegido/.test(r.data?.error || ""), r.data);
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: exemptId, confirm: `exento-${RUN}` });
  check("exempt local refused 403", r.status === 403, r.data);
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: 999999, confirm: "x" });
  check("unknown local → 404", r.status === 404, r.data);
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: "abc", confirm: "x" });
  check("invalid id → 400", r.status === 400, r.data);
  check("none of these reached Beauty Mafia", calls.length === before, calls.slice(before));

  console.log("— 4. deleting");
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: target, confirm: "otra-cosa" });
  check("wrong typed slug: Beauty's refusal passes through (400)", r.status === 400 && /escribe/i.test(r.data?.error || ""), r.data);
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: withMp, confirm: `conmp-${RUN}` });
  check("active MP that can't be cancelled → 409 with mpActive", r.status === 409 && r.data?.mpActive === true, r.data);
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: withMp, confirm: `conmp-${RUN}`, forceMp: true });
  check("«Eliminar igual» sends forceMp and deletes", r.status === 200 && calls.at(-1)?.body?.forceMp === true, { r, call: calls.at(-1) });
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: target, confirm: `Borrar-${RUN}` });
  check("deleted through Beauty Mafia (200, its log id)", r.status === 200 && r.data?.log === 77, r.data);
  const dc = calls.at(-1);
  check("…POST with secret, id, typed slug, forceMp false and the super email as actor", dc?.auth === `Bearer ${SECRET}` && dc.method === "POST" && dc.body?.action === "deleteShop" && dc.body.shopId === target && dc.body.confirm === `Borrar-${RUN}` && dc.body.forceMp === false && dc.body.actor === process.env.SUPER_EMAIL, dc);

  console.log("— 5. Beauty Mafia down");
  await new Promise((r2) => server.close(r2));
  before = calls.length;
  r = await sup.post("/api/super", { action: "deleteBeautyShop", shopId: withMp + 0, confirm: `conmp-${RUN}` });
  check("unreachable Beauty → 502 with a clear message", r.status === 502 && /Beauty Mafia/.test(r.data?.error || ""), r.data);
  r = await sup.get("/api/super");
  check("/super still loads with Beauty's API down", r.status === 200 && r.data?.beauty?.available === true, r.status);

  console.log("— 6. no writes where they don't belong");
  check("bm_saas (barbershops) untouched", (await checksum("bm_saas", BM_TABLES)) === bmBefore);
  check("Barber Mafia wrote nothing to bty_saas", (await checksum("bty_saas", BT_TABLES)) === btBefore);

  await sql("delete from bm_saas.bm_shops where owner_email = $1", [`bd-${RUN}@example.com`]).catch(() => undefined);
  await sql("drop schema if exists bty_saas cascade");
  await db.end();
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log("Failed:\n - " + failures.join("\n - ")); process.exit(1); }
}
main().catch(async (e) => { console.error(e); try { server.close(); await db.end(); } catch {} process.exit(1); });
