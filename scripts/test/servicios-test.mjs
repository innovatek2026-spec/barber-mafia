// Servicios por barbero (schema v11), against a running LOCAL app (scripts/test/run-local.sh).
// Barber creates/edits/removes his own services from /api/barber; every change waits "pendiente" until the
// owner approves it in /api/admin (stale approvals refused); clients see only approved services of the chosen
// barber with his price and duration (availability uses his duration; booking, card, caja/ganancias, abono use
// his price); barbers without own services keep the shop's catalogue; shop isolation; Plan Individual;
// additive migration (old columns untouched, production-style insert without the new column still works).
//   BASE=… MAIL_OUTBOX=… DATABASE_URL=… MP_MOCK=… node scripts/test/servicios-test.mjs
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const RUN = `os${Date.now().toString(36)}`;
let passed = 0;
const failures = [];
function check(name, condition, info = "") {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failures.push(name); console.log(`  ✗ ${name}${info !== "" ? ` — ${typeof info === "string" ? info : JSON.stringify(info).slice(0, 500)}` : ""}`); }
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const sql = (text, params = []) => db.query(text, params).then((r) => r.rows);

function mailCode(to, word) {
  const file = process.env.MAIL_OUTBOX;
  if (!file || !existsSync(file)) return "";
  const mails = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.to.toLowerCase() === to.toLowerCase() && m.subject.includes(word));
  return mails.length ? (mails[mails.length - 1].subject.match(/\d{6}/) || [""])[0] : "";
}
class Client {
  constructor() { this.cookies = {}; this.bearer = ""; }
  async req(method, path, body) {
    const headers = { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(Object.keys(this.cookies).length ? { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...(this.bearer ? { Authorization: `Bearer ${this.bearer}` } : {}) };
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const raw of res.headers.getSetCookie?.() ?? []) { const [pair] = raw.split(";"); const [k, ...v] = pair.split("="); if (v.join("=")) this.cookies[k.trim()] = v.join("="); }
    const type = res.headers.get("content-type") || "";
    return { status: res.status, type, data: type.includes("json") ? await res.json().catch(() => null) : await res.text() };
  }
  get(p) { return this.req("GET", p); }
  post(p, b) { return this.req("POST", p, b); }
}
const allWeek = Array.from({ length: 7 }, () => ({ open: true, start: "10:00", end: "20:00", breaks: [] }));
function chileDate(offset) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const d = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

async function barberLogin(email) {
  const app = new Client();
  app.bearer = (await new Client().post("/api/barber/auth", { email, password: "barbero-123", app: true })).data?.token ?? "";
  return app;
}
async function shop(tag, barberNames) {
  const owner = new Client();
  const email = `os-${RUN}-${tag.toLowerCase()}@example.com`;
  const signup = await owner.post("/api/admin/auth", { action: "signup", shopName: `OS ${tag} ${RUN}`, city: "Prueba", email, password: "clave-segura-123", accept: true, whatsapp: `+5698765003${tag.charCodeAt(0) % 10}` });
  if (signup.status !== 200) throw new Error(`signup ${tag}: ${JSON.stringify(signup.data)}`);
  await owner.post("/api/admin", { action: "verifyEmail", code: mailCode(email, "verificar") });
  const apps = [];
  for (const [i, name] of barberNames.entries()) {
    const bEmail = `os-b${i}-${RUN}-${tag.toLowerCase()}@example.com`;
    const r = await owner.post("/api/admin", { action: "saveBarber", name, schedule: allWeek, email: bEmail, password: "barbero-123", active: true });
    if (r.status !== 200) throw new Error(`saveBarber ${tag}: ${JSON.stringify(r.data)}`);
    apps.push(await barberLogin(bEmail));
  }
  const admin = (await owner.get("/api/admin")).data;
  const barbers = barberNames.map((n) => admin.barbers.find((b) => b.name === n));
  return { tag, owner, slug: signup.data.slug, shopId: admin.settings.id, barbers, apps, services: admin.services };
}
/** The public booking page's payload: barberServices map (own approved services per barber). */
async function publicOffer(slug) {
  const page = await new Client().get(`/${slug}/reservar`);
  const html = String(page.data).replace(/\\"/g, '"');
  const at = html.indexOf('"barberServices":');
  if (at < 0) return { status: page.status, map: null };
  let depth = 0, i = at + '"barberServices":'.length, start = i;
  for (; i < html.length; i++) { if (html[i] === "{") depth++; else if (html[i] === "}") { depth--; if (depth === 0) break; } }
  return { status: page.status, map: JSON.parse(html.slice(start, i + 1)) };
}
const avail = (s, barberId, serviceId, date) => new Client().get(`/api/availability?shop=${s.slug}&barber=${barberId}&service=${serviceId}&date=${date}`);
let phoneN = 0;
const book = (s, barberId, serviceId, date, time) => new Client().post("/api/bookings", { shop: s.slug, barberId, serviceId, date, time, name: `(Demo) Cliente ${++phoneN}`, phone: `+5690000${String(3000 + phoneN)}` });
const firstFree = (r) => r.data?.slots?.find((x) => x.available)?.time;

async function main() {
  await db.connect();
  console.log("— migración aditiva (v11)");
  const health = (await new Client().get("/api/health")).data;
  check("schema version 11 or later", health?.schemaVersion >= 11, health);
  const cols = (await sql("select column_name from information_schema.columns where table_schema = 'bm_saas' and table_name = 'bm_bookings'")).map((r) => r.column_name);
  check("bm_bookings keeps every old column and only gains barber_service_id", ["service_id", "service_name", "price", "duration", "barber_name", "status", "code"].every((c) => cols.includes(c)) && cols.includes("barber_service_id"));
  const nn = await sql("select is_nullable, column_default from information_schema.columns where table_schema = 'bm_saas' and table_name = 'bm_bookings' and column_name = 'barber_service_id'");
  check("new column is nullable without default (old inserts unaffected)", nn[0]?.is_nullable === "YES" && nn[0]?.column_default === null, nn);
  check("bm_barber_services exists with RLS on", (await sql("select relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'bm_saas' and c.relname = 'bm_barber_services'"))[0]?.relrowsecurity === true);

  const A = await shop("A", ["Mateo Uno", "Diego Dos"]);
  const B = await shop("B", ["Otro Tres"]);
  const [m, d] = A.barbers;
  const [mApp, dApp] = A.apps;
  const corte = A.services.find((s) => /^corte$/i.test(s.name)) ?? A.services[0];
  check("shop A has a catalogue", Boolean(corte), A.services);
  const date = chileDate(3);

  console.log("— sin servicios propios: todo como antes");
  let offer = await publicOffer(A.slug);
  check("public page has an empty barberServices map", offer.status === 200 && offer.map && Object.keys(offer.map).length === 0, offer);
  let me = (await mApp.get("/api/barber")).data;
  check("barber app: uses the shop's services, no own ones, catalogue listed", me.usesOwnServices === false && me.ownServices.length === 0 && me.catalog.some((c) => c.id === corte.id) && me.services.some((x) => x.id === corte.id), { usesOwn: me.usesOwnServices, own: me.ownServices });
  let r = await avail(A, m.id, corte.id, date);
  check("availability with the shop service works", r.status === 200 && r.data.slots.length > 0, r.data);

  console.log("— el barbero crea un servicio (pendiente)");
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "x", price: 1000, duration: 30 });
  check("short name refused", r.status === 400, r.data);
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "Corte Mateo", price: "", duration: 30 });
  check("missing price refused", r.status === 400, r.data);
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "Corte Mateo", price: 1000, duration: 3 });
  check("duration under 5 refused", r.status === 400, r.data);
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "Corte", price: 1000, duration: 30, baseServiceId: 999999999 });
  check("base service of nobody refused", r.status === 400, r.data);
  const otherShopService = B.services[0];
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "Corte", price: 1000, duration: 30, baseServiceId: otherShopService.id });
  check("base service of another shop refused", r.status === 400, r.data);
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "Corte premium", price: 15000, duration: 60, baseServiceId: corte.id });
  const premium = r.data?.id;
  check("created from the catalogue, pending 'create'", r.status === 200 && r.data.pending === "create" && premium >= 5000000, r.data);
  me = (await mApp.get("/api/barber")).data;
  let row = me.ownServices.find((x) => x.id === premium);
  check("his list shows it pending, based on the shop service", row && row.pending === "create" && !row.approved && row.pendingPrice === 15000 && row.pendingDuration === 60 && row.baseName === corte.name && me.usesOwnServices === false, row);
  offer = await publicOffer(A.slug);
  check("clients do not see a pending new service", Object.keys(offer.map).length === 0, offer.map);
  r = await avail(A, m.id, premium, date);
  check("availability refuses a pending service", r.status === 404, r.data);
  r = await book(A, m.id, premium, date, "11:00");
  check("booking refuses a pending service", r.status === 404, r.data);

  console.log("— el dueño ve la solicitud y la rechaza");
  let admin = (await A.owner.get("/api/admin")).data;
  let req = admin.barberServices.find((x) => x.id === premium);
  check("owner panel lists the request with the barber's name", req && req.pending === "create" && req.barberName === m.name, req);
  r = await B.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "approve", seenAt: req.pendingAt });
  check("another shop's owner cannot approve it", r.status === 400, r.data);
  r = await dApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Robado", price: 1, duration: 30 });
  check("another barber cannot edit it", r.status === 400, r.data);
  r = await B.apps[0].post("/api/barber", { action: "deleteOwnService", id: premium });
  check("a barber of another shop cannot delete it", r.status === 400, r.data);
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "maybe" });
  check("unknown decision refused", r.status === 400, r.data);
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "reject", seenAt: req.pendingAt, note: "Muy caro para empezar" });
  check("owner rejects with a note", r.status === 200, r.data);
  row = (await mApp.get("/api/barber")).data.ownServices.find((x) => x.id === premium);
  check("barber sees 'no aprobado' with the note", row && !row.pending && !row.approved && row.rejectedAt && row.reviewNote === "Muy caro para empezar", row);
  check("still nothing public", Object.keys((await publicOffer(A.slug)).map).length === 0);
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "approve" });
  check("nothing to approve after an answer", r.status === 400, r.data);

  console.log("— reenvía, el dueño aprueba (con control de versión)");
  r = await mApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Corte premium", price: 14000, duration: 60 });
  check("resend → pending create again, rejection cleared", r.status === 200 && r.data.pending === "create", r.data);
  admin = (await A.owner.get("/api/admin")).data;
  req = admin.barberServices.find((x) => x.id === premium);
  check("panel badge source: 1 pending", admin.barberServices.filter((x) => x.pending).length === 1 && req.pendingPrice === 14000 && !req.rejectedAt, req);
  await new Promise((res) => setTimeout(res, 20));
  r = await mApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Corte premium", price: 15000, duration: 60 });
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "approve", seenAt: req.pendingAt });
  check("approving what the barber already changed is refused", r.status === 400 && /cambió/.test(r.data?.error || ""), r.data);
  req = (await A.owner.get("/api/admin")).data.barberServices.find((x) => x.id === premium);
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "approve", seenAt: req.pendingAt });
  check("owner approves the current request", r.status === 200, r.data);
  me = (await mApp.get("/api/barber")).data;
  row = me.ownServices.find((x) => x.id === premium);
  check("approved: his price/duration, no pending, he now uses his own services", row.approved && !row.pending && row.price === 15000 && row.duration === 60 && me.usesOwnServices === true && me.services.length === 1 && me.services[0].id === premium, { row, usesOwn: me.usesOwnServices, services: me.services });

  console.log("— reserva del cliente: solo los servicios del barbero elegido, con su precio y duración");
  r = await dApp.post("/api/barber", { action: "saveOwnService", name: "Corte Diego", price: 9000, duration: 30, baseServiceId: corte.id });
  const diegoCut = r.data.id;
  req = (await A.owner.get("/api/admin")).data.barberServices.find((x) => x.id === diegoCut);
  await A.owner.post("/api/admin", { action: "reviewBarberService", id: diegoCut, decision: "approve", seenAt: req.pendingAt });
  // A third barber without own services keeps the catalogue.
  await A.owner.post("/api/admin", { action: "saveBarber", name: "Tomás Tres", schedule: allWeek, active: true });
  const t = (await A.owner.get("/api/admin")).data.barbers.find((b) => b.name === "Tomás Tres");
  offer = await publicOffer(A.slug);
  check("public: Mateo and Diego have their own lists, Tomás none (uses the shop's)", offer.map[m.id]?.length === 1 && offer.map[d.id]?.length === 1 && !offer.map[t.id], offer.map);
  const pm = offer.map[m.id][0];
  check("Mateo's public service: own, his price/duration, base id, clip from the base", pm.id === premium && pm.own === true && pm.price === 15000 && pm.duration === 60 && pm.baseId === corte.id && pm.name === "Corte premium", pm);
  check("Diego's price differs ($9.000 · 30 min)", offer.map[d.id][0].price === 9000 && offer.map[d.id][0].duration === 30, offer.map[d.id]);
  const page = String((await new Client().get(`/${A.slug}`)).data);
  check("shop page says prices may vary by barber", page.includes("pueden variar según el barbero"));
  r = await avail(A, m.id, corte.id, date);
  check("Mateo no longer offers the shop service", r.status === 404, r.data);
  r = await avail(A, d.id, premium, date);
  check("Diego cannot be booked with Mateo's service", r.status === 404, r.data);
  r = await avail(A, t.id, premium, date);
  check("Tomás (no own services) cannot be booked with Mateo's service", r.status === 404, r.data);
  const am = await avail(A, m.id, premium, date);
  const ad = await avail(A, d.id, diegoCut, date);
  const at = await avail(A, t.id, corte.id, date);
  const last = (res) => res.data.slots[res.data.slots.length - 1]?.time;
  check("availability uses the barber's duration (60 min → last start 19:00; 30 min → 19:30)", am.status === 200 && last(am) === "19:00" && last(ad) === "19:30" && at.status === 200, { m: last(am), d: last(ad), t: at.status });
  const slotM = firstFree(am);
  r = await book(A, m.id, premium, date, slotM);
  const bm = r.data;
  check("booking with Mateo: his price and duration", r.status === 200 && bm.price === 15000 && bm.duration === 60 && bm.service === "Corte premium", bm);
  const [dbm] = await sql("select service_id, barber_service_id, price, duration, end_min - start_min as len from bm_saas.bm_bookings where id = $1", [bm.id]);
  check("stored: barber_service_id set, service_id null, 60 minutes", dbm.barber_service_id === premium && dbm.service_id === null && dbm.price === 15000 && dbm.len === 60, dbm);
  r = await avail(A, m.id, premium, date);
  const slotsAfter = r.data.slots.filter((x) => x.available).map((x) => x.time);
  check("the whole hour is taken", !slotsAfter.includes(slotM) && !slotsAfter.includes(`${String(Math.floor((toMin(slotM) + 30) / 60)).padStart(2, "0")}:${String((toMin(slotM) + 30) % 60).padStart(2, "0")}`));
  r = await book(A, d.id, diegoCut, date, firstFree(ad));
  check("booking with Diego: $9.000", r.status === 200 && r.data.price === 9000 && r.data.duration === 30, r.data);
  r = await book(A, t.id, corte.id, date, firstFree(at));
  check("booking with Tomás: shop price", r.status === 200 && r.data.price === corte.price, r.data);
  const card = await fetch(`${BASE}/api/card/${bm.code}.png`);
  check("confirmation card renders", card.status === 200 && (card.headers.get("content-type") || "").includes("png"));
  admin = (await A.owner.get("/api/admin")).data;
  const ab = admin.bookings.find((x) => x.id === bm.id);
  check("owner sees the booking with Mateo's price and barberServiceId", ab && ab.price === 15000 && ab.barberServiceId === premium && ab.serviceId === null, ab);

  console.log("— cambio de precio pendiente: el cliente sigue viendo el aprobado");
  r = await mApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Corte premium", price: 18000, duration: 60 });
  check("change → pending 'update'", r.status === 200 && r.data.pending === "update", r.data);
  offer = await publicOffer(A.slug);
  check("public still $15.000", offer.map[m.id][0].price === 15000, offer.map[m.id]);
  const d2 = chileDate(4);
  r = await book(A, m.id, premium, d2, "10:00");
  check("booking while pending uses the approved $15.000", r.status === 200 && r.data.price === 15000, r.data);
  r = await mApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Corte premium", price: 15000, duration: 60 });
  check("back to the approved values → nothing pending", r.status === 200 && r.data.pending === null, r.data);
  r = await mApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Corte premium", price: 18000, duration: 45 });
  r = await mApp.post("/api/barber", { action: "withdrawOwnService", id: premium });
  row = (await mApp.get("/api/barber")).data.ownServices.find((x) => x.id === premium);
  check("withdraw a change: approved version stays", r.status === 200 && row && !row.pending && row.price === 15000 && row.duration === 60, row);
  await mApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Corte premium", price: 18000, duration: 45 });
  req = (await A.owner.get("/api/admin")).data.barberServices.find((x) => x.id === premium);
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "approve", seenAt: req.pendingAt });
  offer = await publicOffer(A.slug);
  check("approved change: $18.000 · 45 min public", r.status === 200 && offer.map[m.id][0].price === 18000 && offer.map[m.id][0].duration === 45, offer.map[m.id]);
  const old = (await A.owner.get("/api/admin")).data.bookings.find((x) => x.id === bm.id);
  check("existing booking keeps the price it was booked with", old.price === 15000 && old.duration === 60, old);
  r = await mApp.post("/api/barber", { action: "saveOwnService", id: premium, name: "Corte premium", price: 20000, duration: 45 });
  req = (await A.owner.get("/api/admin")).data.barberServices.find((x) => x.id === premium);
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "reject", seenAt: req.pendingAt, note: "" });
  row = (await mApp.get("/api/barber")).data.ownServices.find((x) => x.id === premium);
  check("rejected change: approved $18.000 stays, marked rejected", row.approved && row.price === 18000 && !row.pending && row.rejectedAt, row);

  console.log("— agenda manual (walk-in), caja/ganancias y abono con el precio del barbero");
  const today = chileDate(0);
  r = await A.owner.post("/api/admin", { action: "manualBooking", barberId: m.id, date: today, time: "07:00", serviceId: premium, name: "(Demo) Walk In", phone: "" });
  const w = r.data?.id;
  let [wdb] = await sql("select price, duration, barber_service_id, service_id from bm_saas.bm_bookings where id = $1", [w ?? 0]);
  check("walk-in with Mateo's service: $18.000 · 45 min", r.status === 200 && wdb?.price === 18000 && wdb.duration === 45 && wdb.barber_service_id === premium && wdb.service_id === null, { r: r.data, wdb });
  r = await A.owner.post("/api/admin", { action: "manualBooking", barberId: m.id, date: today, time: "06:00", serviceId: corte.id, name: "(Demo) Walk Local", phone: "" });
  check("walk-in with the shop service is refused for a barber with his own list", r.status === 400, r.data);
  r = await mApp.post("/api/barber", { action: "manualBooking", date: today, time: "08:00", serviceId: premium, name: "(Demo) Walk App", phone: "" });
  check("walk-in from the barber app works with his service", r.status === 200, r.data);
  r = await mApp.post("/api/barber", { action: "completeBooking", id: w, method: "efectivo" });
  check("Realizada (caja) works", r.status === 200, r.data);
  const earn = (await mApp.post("/api/barber", { action: "earnings" })).data;
  check("Ganancias count Mateo's price ($18.000)", earn.day.total === 18000, earn.day);
  const cash = (await A.owner.post("/api/admin", { action: "cashReport", period: "dia" })).data;
  const pb = cash.perBarber?.find((x) => x.barberId === m.id);
  check("Caja: commission on $18.000 at 50 %", pb && pb.commission === 9000, pb);
  const tokenA = `APP_USR-${"c".repeat(24)}-${RUN}`;
  await A.owner.post("/api/admin", { action: "connectMp", token: tokenA });
  r = await A.owner.post("/api/admin", { action: "saveDeposit", mode: "percent", value: 50 });
  check("abono 50 % enabled", r.status === 200, r.data);
  const d3 = chileDate(5);
  r = await book(A, m.id, premium, d3, "12:00");
  check("abono = 50 % of Mateo's price ($9.000)", r.status === 200 && r.data.deposit === 9000 && r.data.price === 18000, r.data);
  r = await book(A, d.id, diegoCut, d3, "12:00");
  check("abono = 50 % of Diego's price ($4.500)", r.status === 200 && r.data.deposit === 4500, r.data);
  await A.owner.post("/api/admin", { action: "saveDeposit", mode: "off", value: 0 });

  console.log("— eliminar: pendiente hasta aprobar; sin servicios propios vuelve al catálogo");
  r = await mApp.post("/api/barber", { action: "deleteOwnService", id: premium });
  check("delete of an approved service → pending 'delete'", r.status === 200 && r.data.deleted === false, r.data);
  check("clients still see it until approved", (await publicOffer(A.slug)).map[m.id]?.length === 1);
  req = (await A.owner.get("/api/admin")).data.barberServices.find((x) => x.id === premium);
  r = await A.owner.post("/api/admin", { action: "reviewBarberService", id: premium, decision: "approve", seenAt: req.pendingAt });
  offer = await publicOffer(A.slug);
  me = (await mApp.get("/api/barber")).data;
  check("approved removal: Mateo back to the shop's services", r.status === 200 && !offer.map[m.id] && me.usesOwnServices === false && me.services.some((x) => x.id === corte.id), { map: offer.map, usesOwn: me.usesOwnServices });
  r = await avail(A, m.id, corte.id, date);
  check("Mateo bookable again with the shop service", r.status === 200, r.data);
  const [kept] = await sql("select price, barber_service_id from bm_saas.bm_bookings where id = $1", [bm.id]);
  check("old booking untouched by the removal", kept.price === 15000 && kept.barber_service_id === premium, kept);
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "Prueba", price: 5000, duration: 20 });
  const tmp = r.data.id;
  r = await mApp.post("/api/barber", { action: "withdrawOwnService", id: tmp });
  check("withdraw a new request removes it", r.status === 200 && !(await mApp.get("/api/barber")).data.ownServices.some((x) => x.id === tmp));
  r = await mApp.post("/api/barber", { action: "saveOwnService", name: "Prueba 2", price: 5000, duration: 20 });
  r = await mApp.post("/api/barber", { action: "deleteOwnService", id: r.data.id });
  check("delete a never-approved one: gone at once", r.status === 200 && r.data.deleted === true, r.data);
  r = await A.owner.post("/api/admin", { action: "removeBarberService", id: diegoCut });
  check("owner can take a barber's service out directly", r.status === 200 && !(await publicOffer(A.slug)).map[d.id]);
  r = await B.owner.post("/api/admin", { action: "removeBarberService", id: diegoCut });
  check("another shop's owner cannot remove anything here", r.status === 400, r.data);

  console.log("— límite y Plan Individual");
  for (let i = 0; i < 30; i++) await dApp.post("/api/barber", { action: "saveOwnService", name: `Servicio ${i}`, price: 1000 + i, duration: 30 });
  r = await dApp.post("/api/barber", { action: "saveOwnService", name: "Uno más", price: 1000, duration: 30 });
  check("at most 30 services per barber", r.status === 400 && /30/.test(r.data?.error || ""), r.data);
  const I = await shop("I", ["Solo Uno"]);
  await sql("update bm_saas.bm_subscriptions set plan = 'individual' where shop_id = $1", [I.shopId]);
  await sql("update bm_saas.bm_shops set plan_status = 'active' where id = $1", [I.shopId]);
  r = await I.owner.post("/api/admin", { action: "saveBarber", name: "Segundo", schedule: allWeek, active: true });
  check("Plan Individual: still 1 active barber", r.status === 400, r.data);
  r = await I.apps[0].post("/api/barber", { action: "saveOwnService", name: "Corte solo", price: 7000, duration: 40 });
  const solo = r.data.id;
  req = (await I.owner.get("/api/admin")).data.barberServices.find((x) => x.id === solo);
  await I.owner.post("/api/admin", { action: "reviewBarberService", id: solo, decision: "approve", seenAt: req.pendingAt });
  const ai = await avail(I, I.barbers[0].id, solo, date);
  r = await book(I, I.barbers[0].id, solo, date, firstFree(ai));
  check("Plan Individual: own service booked at $7.000 · 40 min", ai.status === 200 && r.status === 200 && r.data.price === 7000 && r.data.duration === 40, r.data);

  console.log("— compatibilidad con el código de producción (v10)");
  const [b0] = await sql("select id, name from bm_saas.bm_barbers where shop_id = $1 and not deleted limit 1", [B.shopId]);
  const [s0] = await sql("select id, name, price, duration from bm_saas.bm_services where shop_id = $1 limit 1", [B.shopId]);
  const ins = await sql(`insert into bm_saas.bm_bookings (barber_id, service_id, barber_name, service_name, price, duration, day, start_min, end_min, client_name, client_phone, client_email, shop_id, status, deposit_amount, deposit_status, hold_until)
    values ($1,$2,$3,$4,$5,$6,$7,600,630,'(Demo) Prod','+56900009999','',$8,'confirmada',0,'none',null) returning id, barber_service_id`, [b0.id, s0.id, b0.name, s0.name, s0.price, s0.duration, chileDate(6), B.shopId]);
  check("v10-style booking insert (no new column) still works, barber_service_id null", ins[0]?.id && ins[0].barber_service_id === null, ins);
  const ob = (await B.owner.get("/api/admin")).data.bookings.find((x) => x.id === ins[0].id);
  check("new code reads it as a shop-service booking", ob && ob.serviceId === s0.id && ob.barberServiceId === null, ob);
  const legacy = await publicOffer("barber-mafia");
  check("shop 1 (legacy copy) still renders with no own services", legacy.status === 200 && legacy.map && Object.keys(legacy.map).length === 0, legacy.status);

  await db.end();
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log(failures.map((f) => ` - ${f}`).join("\n")); process.exit(1); }
}
main().catch((error) => { console.error(error); process.exit(1); });
