// Beauty Mafia locales in Barber Mafia's /super + "Nuevo local en Beauty Mafia: <nombre>" push, against a running
// LOCAL app (scripts/test/run-local.sh) with a fake FCM. A small copy of Beauty Mafia's schema (bty_saas, same table
// names as Beauty's own: bm_shops, bm_barbers, bm_images, …) is created here in the local database.
//  1. Without bty_saas: /super still works and says Beauty is not available; /api/beauty/check answers available=false.
//  2. /super › beauty: every local (name, type, created date, plan/trial state, owner, photo, counters), super only.
//  3. Push: a new local rings once (channel nuevas_barberias_moneda, coin sound, its photo as PNG), locales from
//     before the watch started, older than 48 h or exempt never ring, concurrent checks send one push, throttle.
//  4. Pictures: only a local's logo or an active professional's photo is served; ?png=1 and ?thumb=1 sizes.
//  5. Read only: bty_saas is byte-for-byte the same after everything; the code never writes to it.
//   BASE=… DATABASE_URL=… FCM_LOG=… CRON_SECRET=… SUPER_EMAIL=… SUPER_PASSWORD=… node scripts/test/beauty-super-test.mjs
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";
import sharp from "sharp";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const FCM_LOG = process.env.FCM_LOG || "";
const CRON = process.env.CRON_SECRET || "";
const RUN = `bt${Date.now().toString(36)}`;
let passed = 0;
const failures = [];
function check(name, condition, info = "") {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failures.push(name); console.log(`  ✗ ${name}${info !== "" ? ` — ${typeof info === "string" ? info : JSON.stringify(info).slice(0, 500)}` : ""}`); }
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const sql = (text, params = []) => db.query(text, params).then((r) => r.rows);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fcmMessages = () => (FCM_LOG && existsSync(FCM_LOG) ? readFileSync(FCM_LOG, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const beautyMsgs = () => fcmMessages().filter((m) => m.message?.data?.kind === "new_beauty_shop");
async function waitFor(fn, ms = 6000) { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(150); } return fn(); }

class Client {
  constructor() { this.cookies = {}; }
  headers(extra = {}) { return { ...extra, ...(Object.keys(this.cookies).length ? { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ") } : {}) }; }
  keep(res) { for (const raw of res.headers.getSetCookie?.() ?? []) { const [pair] = raw.split(";"); const [k, ...v] = pair.split("="); if (v.join("=")) this.cookies[k.trim()] = v.join("="); } }
  async req(method, path, body, extra = {}) {
    const res = await fetch(BASE + path, { method, headers: this.headers({ ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...extra }), body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    this.keep(res);
    const type = res.headers.get("content-type") || "";
    if (type.startsWith("image/")) return { status: res.status, type, buf: Buffer.from(await res.arrayBuffer()) };
    return { status: res.status, type, data: type.includes("json") ? await res.json().catch(() => null) : await res.text() };
  }
  get(p, extra) { return this.req("GET", p, undefined, extra); }
  post(p, b) { return this.req("POST", p, b); }
}
const cron = (c = new Client()) => c.get("/api/beauty/check", CRON ? { Authorization: `Bearer ${CRON}` } : {});

/** Beauty Mafia's tables as its own schema has them (only the columns Barber Mafia reads, plus a few more). */
async function createBeautySchema() {
  await sql(`create schema bty_saas`);
  await sql(`create table bty_saas.bm_images (id bigserial primary key, shop_id int, mime text not null, data bytea not null, created_at timestamptz not null default now())`);
  await sql(`create table bty_saas.bm_shops (id serial primary key, slug text unique not null, shop_name text not null, tagline text not null default '', city text not null default '', address text not null default '',
    whatsapp text not null default '', instagram text not null default '', owner_email text not null, owner_password text, plan_status text not null default 'trial', exempt boolean not null default false,
    created_at timestamptz not null default now(), updated_at timestamptz not null default now(), email_verified_at timestamptz, logo_id bigint, business_type text not null default 'salon')`);
  await sql(`create table bty_saas.bm_barbers (id serial primary key, shop_id int not null, name text not null, photo_id bigint, sort int not null default 0, active boolean not null default true, deleted boolean not null default false, created_at timestamptz not null default now())`);
  await sql(`create table bty_saas.bm_services (id serial primary key, shop_id int not null, name text not null, price int not null default 0, deleted boolean not null default false)`);
  await sql(`create table bty_saas.bm_bookings (id serial primary key, shop_id int not null, client_name text not null default '', created_at timestamptz not null default now())`);
  await sql(`create table bty_saas.bm_subscriptions (shop_id int primary key, manual_status boolean not null default false, trial_ends_at timestamptz, paid_until timestamptz, plan text, mp_status text, updated_at timestamptz not null default now())`);
}
const png = (color, w = 900, h = 1200) => sharp({ create: { width: w, height: h, channels: 4, background: color } }).webp().toBuffer();
async function addShop({ slug, name, type = "salon", city = "Los Ángeles", created = "now()", exempt = false, status = "trial", logo = null, plan = null, paidDays = null }) {
  const [s] = await sql(`insert into bty_saas.bm_shops (slug, shop_name, city, owner_email, whatsapp, business_type, plan_status, exempt, created_at, email_verified_at, logo_id)
    values ($1,$2,$3,$4,'+56987650099',$5,$6,$7,${created},${created},$8) returning id, created_at`, [slug, name, city, `${slug}@example.com`, type, status, exempt, logo]);
  await sql(`insert into bty_saas.bm_subscriptions (shop_id, trial_ends_at, plan, paid_until, mp_status) values ($1, $2::timestamptz + interval '3 days', $3, ${paidDays ? `now() + interval '${Number(paidDays)} days'` : "null"}, $4)`,
    [s.id, s.created_at, plan, plan ? "authorized" : null]);
  return Number(s.id);
}
async function checksum() {
  const out = [];
  for (const t of ["bm_shops", "bm_barbers", "bm_services", "bm_bookings", "bm_subscriptions", "bm_images"]) {
    const [r] = await sql(`select count(*)::int as n, coalesce(md5(string_agg(md5(x::text), ',' order by x::text)), '') as h from bty_saas.${t} x`);
    out.push(`${t}:${r.n}:${r.h}`);
  }
  return out.join("|");
}

async function main() {
  await db.connect();
  const sup = new Client();
  const login = await sup.post("/api/admin/auth", { action: "password", email: process.env.SUPER_EMAIL, password: process.env.SUPER_PASSWORD });
  check("super-admin signs in", login.status === 200, login.data);
  const TOKEN = `beauty-${RUN}-AAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
  await sup.post("/api/super", { action: "registerDevice", token: TOKEN, platform: "android" });

  console.log("— 1. without Beauty Mafia's schema");
  await sql("drop schema if exists bty_saas cascade");
  let r = await sup.get("/api/super");
  check("/api/super still works without bty_saas", r.status === 200 && Array.isArray(r.data?.shops), r.status);
  check("… and says Beauty Mafia is not available", r.data?.beauty?.available === false && r.data.beauty.shops.length === 0, r.data?.beauty);
  r = await cron();
  check("/api/beauty/check answers available=false, nothing sent", r.status === 200 && r.data?.available === false && r.data.notified === 0, r.data);
  const [watch] = await sql("select started_at from bm_saas.bm_beauty_watch where id = 1");
  check("v12: bm_beauty_watch row exists in bm_saas", Boolean(watch?.started_at));
  const [meta] = await sql("select max(version)::int as v from bm_saas.bm_meta");
  check("bm_saas schema version 12", meta?.v >= 12, meta);

  console.log("— 2. Beauty Mafia's locales in /super");
  await createBeautySchema();
  const [logoImg] = await sql("insert into bty_saas.bm_images (mime, data) values ('image/webp', $1) returning id", [await png("#c2557a")]);
  const [photoImg] = await sql("insert into bty_saas.bm_images (mime, data) values ('image/webp', $1) returning id", [await png("#a87a24")]);
  const [privateImg] = await sql("insert into bty_saas.bm_images (mime, data) values ('image/webp', $1) returning id", [await png("#123456")]);
  const [hiddenImg] = await sql("insert into bty_saas.bm_images (mime, data) values ('image/webp', $1) returning id", [await png("#654321")]);
  // Before the watch started (e.g. the demo salon): listed, never rings.
  const demo = await addShop({ slug: `demo-${RUN}`, name: "Beauty Mafia Studio", exempt: true, status: "active", created: "now() - interval '2 days'", logo: Number(logoImg.id) });
  const old = await addShop({ slug: `old-${RUN}`, name: `Old Nails ${RUN}`, type: "nails", created: "now() - interval '30 days'", status: "active", plan: "mensual", paidDays: 20 });
  await sql("insert into bty_saas.bm_barbers (shop_id, name, photo_id) values ($1,'Valentina',$2), ($1,'Oculta',$3)", [old, Number(photoImg.id), Number(hiddenImg.id)]);
  await sql("update bty_saas.bm_barbers set active = false where photo_id = $1", [Number(hiddenImg.id)]);
  await sql("insert into bty_saas.bm_services (shop_id, name, price) values ($1,'Manicure',12000), ($1,'Pedicure',15000), ($1,'Borrado',1)", [old]);
  await sql("update bty_saas.bm_services set deleted = true where name = 'Borrado' and shop_id = $1", [old]);
  await sql("insert into bty_saas.bm_bookings (shop_id, client_name) values ($1,'A'), ($1,'B'), ($1,'C')", [old]);
  // Ages relative to the watch: "before" = created before started_at.
  await sql(`update bty_saas.bm_shops set created_at = $2::timestamptz - interval '1 hour' where id = $1`, [demo, watch.started_at]);
  r = await sup.get("/api/super");
  const B = r.data?.beauty;
  check("/super › beauty available with both locales", B?.available === true && B.shops.length === 2, B);
  const o = B?.shops?.find((s) => s.id === old);
  check("local row: name, type label, city, owner, WhatsApp", o?.name === `Old Nails ${RUN}` && o.type === "Nail Studio" && o.city === "Los Ángeles" && o.ownerEmail === `old-${RUN}@example.com` && o.whatsapp === "+56987650099", o);
  check("local row: registration date, plan, paid until, status, MRR", Boolean(o?.createdAt) && o.status === "active" && o.planLabel === "Salón Mensual" && Boolean(o.paidUntil) && o.mrr === 39990, o);
  check("local row: counters (active+inactive professionals, services not deleted, bookings)", o?.professionals === 2 && o.services === 2 && o.bookings === 3, o);
  check("local row: photo = first active professional's photo (thumb)", o?.photo === `/api/beauty/img/${photoImg.id}?thumb=1`, o?.photo);
  const d = B?.shops?.find((s) => s.id === demo);
  check("exempt demo: logo first, marked exempt", d?.photo === `/api/beauty/img/${logoImg.id}?thumb=1` && d.exempt === true, d);
  check("counts: all 2, active 1 (exempt apart), exempt 1, week 1", B?.counts?.all === 2 && B.counts.active === 1 && B.counts.exempt === 1 && B.counts.week === 1, B?.counts);
  check("MRR Beauty = paying locales only", B?.mrr === 39990, B?.mrr);
  check("page link points to Beauty Mafia's site", /^https:\/\/.+\/old-/.test(o?.page ?? ""), o?.page);
  const owner = new Client();
  r = await owner.get("/api/super");
  check("not signed in: /api/super refused (no Beauty data)", r.status === 403 && !r.data?.beauty, r.status);

  console.log("— 3. pictures");
  r = await sup.get(`/api/beauty/img/${photoImg.id}?thumb=1`);
  let meta2 = r.buf ? await sharp(r.buf).metadata() : {};
  check("thumb: 128×128 WEBP", r.status === 200 && r.type === "image/webp" && meta2.width === 128 && meta2.height === 128, { status: r.status, type: r.type, w: meta2.width });
  r = await new Client().get(`/api/beauty/img/${logoImg.id}?png=1`);
  meta2 = r.buf ? await sharp(r.buf).metadata() : {};
  check("push picture: public 512×512 PNG", r.status === 200 && r.type === "image/png" && meta2.width === 512 && meta2.format === "png", { status: r.status, type: r.type });
  r = await new Client().get(`/api/beauty/img/${privateImg.id}`);
  check("an image that is no logo/photo is not served", r.status === 404, r.status);
  r = await new Client().get(`/api/beauty/img/${hiddenImg.id}?png=1`);
  check("an inactive professional's photo is not served", r.status === 404, r.status);
  r = await new Client().get(`/api/beauty/img/abc`);
  check("bad id → 404", r.status === 404, r.status);

  console.log("— 4. push for new locales");
  const before = beautyMsgs().length;
  r = await cron();
  check("check: older/pre-watch locales recorded silently", r.status === 200 && r.data?.available === true && r.data.notified === 0, r.data);
  await sleep(300);
  check("no push for the demo / old locales", beautyMsgs().length === before, beautyMsgs().slice(before));
  const seenOld = await sql("select beauty_shop_id, notified from bm_saas.bm_beauty_seen where beauty_shop_id = any($1::int[])", [[demo, old]]);
  check("both recorded in bm_saas.bm_beauty_seen as not notified", seenOld.length <= 2 && seenOld.every((x) => x.notified === false), seenOld);

  const fresh = await addShop({ slug: `rosa-${RUN}`, name: `Rosa Lash & Brow ${RUN}`, type: "lash_brow", city: "Concepción" });
  await sql("insert into bty_saas.bm_barbers (shop_id, name, photo_id) values ($1,'Camila',$2)", [fresh, Number(photoImg.id)]);
  r = await cron();
  const got = await waitFor(() => beautyMsgs().filter((m) => m.message?.data?.shopId === String(fresh)).length >= 1 && beautyMsgs().filter((m) => m.message?.data?.shopId === String(fresh)));
  const m = Array.isArray(got) ? got[got.length - 1]?.message : null;
  check("new local rings: title 'Nuevo local en Beauty Mafia: <nombre>'", m?.notification?.title === `Nuevo local en Beauty Mafia: Rosa Lash & Brow ${RUN}`, m?.notification);
  check("body: type · city · prueba 3 días", m?.notification?.body === "Lash & Brow Studio · Concepción · prueba 3 días", m?.notification?.body);
  check("same channel + coin sound as new barbershops", m?.android?.notification?.channel_id === "nuevas_barberias_moneda" && m.android.notification.sound === "moneda", m?.android);
  check("picture = its photo as PNG from /api/beauty/img", /\/api\/beauty\/img\/\d+\?png=1$/.test(m?.notification?.image ?? "") && m.notification.image.endsWith(`/api/beauty/img/${photoImg.id}?png=1`), m?.notification?.image);
  check("sent to the super-admin's phone", m?.token === TOKEN || beautyMsgs().some((x) => x.message.token === TOKEN), m?.token);
  check("data: product beauty, slug", m?.data?.product === "beauty" && m.data.slug === `rosa-${RUN}`, m?.data);
  const [seen] = await sql("select notified, push_sent, push_devices from bm_saas.bm_beauty_seen where beauty_shop_id = $1", [fresh]);
  check("recorded as notified with the send result", seen?.notified === true && seen.push_sent >= 1 && seen.push_devices >= 1, seen);
  const count1 = beautyMsgs().filter((x) => x.message?.data?.shopId === String(fresh)).length;
  await cron(); await cron(); await sup.get("/api/super"); await sleep(800);
  check("rings only once (later checks, /super opens)", beautyMsgs().filter((x) => x.message?.data?.shopId === String(fresh)).length === count1, count1);

  // No photo yet → no picture (app icon), never a broken one.
  const plain = await addShop({ slug: `sinfoto-${RUN}`, name: `Sin Foto ${RUN}`, type: "estetica", city: "" });
  // Several instances at the same time → one push.
  await Promise.all(Array.from({ length: 6 }, () => cron()));
  const p = await waitFor(() => beautyMsgs().filter((x) => x.message?.data?.shopId === String(plain)));
  await sleep(600);
  const plainMsgs = beautyMsgs().filter((x) => x.message?.data?.shopId === String(plain));
  check("6 concurrent checks → exactly one push per phone", plainMsgs.length >= 1 && new Set(plainMsgs.map((x) => x.message.token)).size === plainMsgs.length, plainMsgs.length);
  check("no photo → no image field", plainMsgs[0] && !plainMsgs[0].message.notification.image, plainMsgs[0]?.message?.notification);
  check("no city → 'Centro de estética · prueba 3 días'", plainMsgs[0]?.message?.notification?.body === "Centro de estética · prueba 3 días", plainMsgs[0]?.message?.notification?.body);

  // Exempt or older than 48 h (e.g. registered during a long outage) → recorded silently.
  const exempt = await addShop({ slug: `exenta-${RUN}`, name: "Exenta", exempt: true });
  const stale = await addShop({ slug: `vieja-${RUN}`, name: "Vieja", created: "now() - interval '3 days'" });
  await cron(); await sleep(400);
  check("exempt / older-than-48 h locales don't ring", !beautyMsgs().some((x) => [String(exempt), String(stale)].includes(x.message?.data?.shopId)));

  // Throttle without the cron secret (public endpoint answers counts only).
  await sql("update bm_saas.bm_beauty_watch set last_check_at = now()");
  r = await new Client().get("/api/beauty/check");
  check("public check right after another → skipped (throttle)", r.status === 200 && r.data?.skipped === true, r.data);
  check("public check answers only counts (no names/emails)", r.data && Object.keys(r.data).every((k) => ["available", "skipped", "checked", "notified", "silent"].includes(k)), r.data);
  r = await new Client().get("/api/beauty/check", { Authorization: "Bearer wrong" });
  check("wrong cron secret → still throttled", r.data?.skipped === true, r.data);

  // Piggyback: a public page visit runs the check after the response (throttled per instance).
  await sql("update bm_saas.bm_beauty_watch set last_check_at = 'epoch'");
  const piggy = await addShop({ slug: `piggy-${RUN}`, name: `Piggy ${RUN}`, type: "brows" });
  await sup.get("/api/super");
  const pg1 = await waitFor(() => beautyMsgs().some((x) => x.message?.data?.shopId === String(piggy)), 8000);
  check("opening /super finds a new local by itself (no cron needed)", Boolean(pg1));

  // Test push from /super.
  r = await sup.post("/api/super", { action: "testBeautyPush" });
  check("'Probar aviso de Beauty' sends to the registered phone", r.status === 200 && r.data?.sent >= 1, r.data);
  r = await owner.post("/api/super", { action: "testBeautyPush" });
  check("… super-admin only", r.status === 403, r.status);

  console.log("— 5. read only");
  const sum1 = await checksum();
  await cron(); await sup.get("/api/super"); await sup.get(`/api/beauty/img/${logoImg.id}?png=1`); await new Client().get("/api/beauty/check");
  await sleep(500);
  const sum2 = await checksum();
  check("bty_saas unchanged by every Barber Mafia call", sum1 === sum2);
  const src = readFileSync(new URL("../../src/lib/beauty.ts", import.meta.url), "utf8");
  const writes = src.split("\n").filter((l) => /\b(insert\s+into|update|delete\s+from|alter|drop|truncate)\b[^;]*\$\{BEAUTY_SCHEMA\}|\b(insert\s+into|update|delete\s+from)\s+bty_saas/i.test(l));
  check("beauty.ts has no write statement on bty_saas", writes.length === 0, writes);
  check("every bty_saas read runs in a READ ONLY transaction", /begin read only/.test(src) && !/q\([^)]*\$\{BEAUTY_SCHEMA\}/.test(src));

  await sup.post("/api/super", { action: "unregisterDevice", token: TOKEN });
  await sql("drop schema if exists bty_saas cascade");
  await db.end();
  console.log(`\nBeauty en /super: ${passed} ok, ${failures.length} fallaron${failures.length ? `:\n - ${failures.join("\n - ")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main().catch(async (e) => { console.error(e); try { await db.end(); } catch {} process.exit(1); });
