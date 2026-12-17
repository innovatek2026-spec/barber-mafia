// Biblioteca de clips de referencia, against a running LOCAL app (scripts/test/run-local.sh).
// Default matching by service name (pure function, transpiled from src/lib/clips.ts), the static clip files,
// automatic defaults for existing and new shops on the public booking page, and the owner's per-service choice
// (library clip / "none" = use the photo / automatic) persisted through /api/admin, with shop isolation.
//   BASE=… MAIL_OUTBOX=… DATABASE_URL=… node scripts/test/clips-test.mjs
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";
import ts from "typescript";

const BASE = (process.env.BASE || "http://127.0.0.1:3100").replace(/\/$/, "");
const RUN = `cl${Date.now().toString(36)}`;
let passed = 0;
const failures = [];
function check(name, condition, info = "") {
  if (condition) { passed++; console.log(`  ✓ ${name}`); }
  else { failures.push(name); console.log(`  ✗ ${name}${info !== "" ? ` — ${typeof info === "string" ? info : JSON.stringify(info).slice(0, 400)}` : ""}`); }
}
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const sql = (text, params = []) => db.query(text, params).then((r) => r.rows);

// src/lib/clips.ts has no imports: transpile it and load it as a module.
const source = readFileSync(new URL("../../src/lib/clips.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const clips = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);

function mailCode(to, word) {
  const file = process.env.MAIL_OUTBOX;
  if (!file || !existsSync(file)) return "";
  const mails = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.to.toLowerCase() === to.toLowerCase() && m.subject.includes(word));
  return mails.length ? (mails[mails.length - 1].subject.match(/\d{6}/) || [""])[0] : "";
}
class Client {
  constructor() { this.cookies = {}; }
  async req(method, path, body) {
    const headers = { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(Object.keys(this.cookies).length ? { Cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ") } : {}) };
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const raw of res.headers.getSetCookie?.() ?? []) { const [pair] = raw.split(";"); const [k, ...v] = pair.split("="); if (v.join("=")) this.cookies[k.trim()] = v.join("="); }
    const type = res.headers.get("content-type") || "";
    return { status: res.status, type, data: type.includes("json") ? await res.json().catch(() => null) : await res.text() };
  }
  get(p) { return this.req("GET", p); }
  post(p, b) { return this.req("POST", p, b); }
}
async function shop(tag) {
  const owner = new Client();
  const email = `cl-${RUN}-${tag.toLowerCase()}@example.com`;
  const signup = await owner.post("/api/admin/auth", { action: "signup", shopName: `CL ${tag} ${RUN}`, city: "Prueba", email, password: "clave-segura-123", accept: true, whatsapp: tag === "A" ? "+56987650021" : "+56987650022" });
  if (signup.status !== 200) throw new Error(`signup ${tag}: ${JSON.stringify(signup.data)}`);
  await owner.post("/api/admin", { action: "verifyEmail", code: mailCode(email, "verificar") });
  await owner.post("/api/admin", { action: "saveBarber", name: `Barbero ${tag}`, schedule: Array.from({ length: 7 }, () => ({ open: true, start: "10:00", end: "20:00", breaks: [] })), active: true });
  return { tag, owner, slug: signup.data.slug };
}
const services = async (s) => (await s.owner.get("/api/admin")).data.services;
/** The clip each service gets on the public booking page (from the server-rendered payload), by service name. */
async function publicClips(slug) {
  const page = await new Client().get(`/${slug}/reservar`);
  const html = String(page.data).replace(/\\"/g, '"');
  const out = {};
  for (const m of html.matchAll(/\{"id":\d+,"name":"([^"]+)","description":"[^"]*","price":\d+,"duration":\d+,"photo":"[^"]*","caption":"[^"]*","clip":(null|"[^"]*")\}/g)) out[m[1]] = JSON.parse(m[2]);
  return { status: page.status, clips: out };
}
const save = (s, svc, extra) => s.owner.post("/api/admin", { action: "saveService", id: svc.id, name: svc.name, description: svc.description, price: svc.price, duration: svc.duration, photoId: svc.photoId, caption: svc.caption, active: svc.active, ...extra });

async function main() {
  await db.connect();
  console.log("— default clip by service name");
  const cases = { "Corte": "corte-clasico", "CORTE": "corte-clasico", "Corte de pelo": "corte-clasico", "Corte + barba": "corte-barba", "Corte y barba": "corte-barba", "Full mafia": "corte-barba",
    "Barba": "barba", "Perfilado de barba": "barba", "Afeitado clásico": "afeitado-navaja", "Afeitado con navaja": "afeitado-navaja", "Toalla caliente": "afeitado-navaja",
    "Degradado": "degradado", "Fade": "degradado", "Low fade": "degradado", "Corte con tijera": "tijera", "Diseño": "diseno-lineas", "Líneas / diseño": "diseno-lineas",
    "Corte niño": "corte-nino", "Corte niños": "corte-nino", "Corte infantil": "corte-nino", "Rapado a navaja": "rapado", "Bigote": "bigote", "Lavado y peinado": "peinado",
    "Corte texturizado": "corte-moderno", "Mascarilla negra": null, "Cejas": null, "": null };
  for (const [name, want] of Object.entries(cases)) check(`"${name}" → ${want}`, clips.defaultClipFor(name) === want, clips.defaultClipFor(name));
  check("effectiveClip: stored id wins over the name", clips.effectiveClip("degradado", "Barba") === "degradado");
  check("effectiveClip: none → no clip", clips.effectiveClip("none", "Corte") === null);
  check("effectiveClip: unknown stored id → automatic", clips.effectiveClip("borrado", "Corte") === "corte-clasico");
  check("clipChoice keeps none / library ids, drops the rest", clips.clipChoice("none") === "none" && clips.clipChoice("tijera") === "tijera" && clips.clipChoice("../x") === null && clips.clipChoice(3) === null && clips.clipChoice("") === null);
  check("library has ≥ 8 clips with unique ids", clips.CLIPS.length >= 8 && new Set(clips.CLIPS.map((c) => c.id)).size === clips.CLIPS.length);
  for (const id of ["corte-clasico", "degradado", "corte-barba", "barba", "afeitado-navaja", "tijera", "diseno-lineas", "corte-nino"]) check(`required clip ${id} in the library`, Boolean(clips.clipById(id)));

  console.log("— static clip files");
  const manifest = (await new Client().get("/clips/manifest.json")).data;
  const list = typeof manifest === "string" ? JSON.parse(manifest) : manifest;
  check("manifest lists every library clip", clips.CLIPS.every((c) => list.some((m) => m.id === c.id)));
  check("manifest: every clip has a Pexels source and license", list.every((m) => /^https:\/\/www\.pexels\.com\/video\//.test(m.sourceUrl) && /Pexels License/.test(m.license)));
  for (const c of clips.CLIPS) {
    const res = await Promise.all(["mp4", "webm", "jpg"].map((ext) => fetch(`${BASE}/clips/${c.id}.${ext}`)));
    const sizes = await Promise.all(res.map((r) => r.arrayBuffer().then((b) => b.byteLength)));
    check(`${c.id}: mp4/webm/jpg served, mp4 < 1.5 MB`, res.every((r) => r.status === 200) && res[0].headers.get("content-type")?.includes("video/mp4") && sizes[0] > 10_000 && sizes[0] < 1_500_000 && sizes[2] > 2_000, { status: res.map((r) => r.status), sizes });
  }

  console.log("— schema v8");
  const [col] = await sql("select data_type from information_schema.columns where table_schema = 'bm_saas' and table_name = 'bm_services' and column_name = 'clip'");
  check("bm_services.clip exists", col?.data_type === "text", col);
  const [ver] = await sql("select max(version)::int v from bm_saas.bm_meta");
  check("bm_meta version ≥ 8", ver?.v >= 8, ver);

  console.log("— existing shop 1 (copied from the old app) gets defaults");
  const legacyServices = await sql("select name from bm_saas.bm_services where shop_id = 1 and active and not deleted");
  const legacy = await publicClips("barber-mafia");
  check("shop 1 booking page loads", legacy.status === 200, legacy.status);
  check("shop 1: every active service resolved by name", legacyServices.length > 0 && legacyServices.every((r) => legacy.clips[r.name] !== undefined && legacy.clips[r.name] === clips.defaultClipFor(r.name)), { legacy: legacy.clips, names: legacyServices.map((r) => r.name) });

  console.log("— new shop: defaults, then the owner's choice persists");
  const A = await shop("A"), B = await shop("B");
  let list0 = await services(A);
  check("new shop services start automatic (clip null)", list0.length >= 3 && list0.every((s) => s.clip === null), list0.map((s) => [s.name, s.clip]));
  let pub = await publicClips(A.slug);
  check("public page: Corte → corte-clasico", pub.clips["Corte"] === "corte-clasico", pub.clips);
  check("public page: Corte + barba → corte-barba", pub.clips["Corte + barba"] === "corte-barba", pub.clips);
  check("public page: Barba → barba", pub.clips["Barba"] === "barba", pub.clips);
  const corte = list0.find((s) => s.name === "Corte"), barba = list0.find((s) => s.name === "Barba");
  let r = await save(A, corte, { clip: "degradado" });
  check("save Corte with clip degradado", r.status === 200, r.data);
  list0 = await services(A);
  check("admin: Corte stored degradado", list0.find((s) => s.id === corte.id)?.clip === "degradado");
  check("public: Corte plays degradado", (await publicClips(A.slug)).clips["Corte"] === "degradado");
  r = await save(A, barba, { clip: "none" });
  check("save Barba with Sin clip / usar foto", r.status === 200 && (await services(A)).find((s) => s.id === barba.id)?.clip === "none", r.data);
  check("public: Barba has no clip (photo)", (await publicClips(A.slug)).clips["Barba"] === null);
  r = await save(A, barba, { clip: "../../etc/passwd" });
  check("unknown clip value → automatic (null)", r.status === 200 && (await services(A)).find((s) => s.id === barba.id)?.clip === null);
  check("public: Barba back to automatic barba", (await publicClips(A.slug)).clips["Barba"] === "barba");
  r = await save(A, corte, { clip: "" });
  check("empty choice → automatic", (await services(A)).find((s) => s.id === corte.id)?.clip === null && (await publicClips(A.slug)).clips["Corte"] === "corte-clasico");
  r = await save(A, corte, { name: "Corte" }); // a save without the clip field keeps automatic
  check("save without clip field → automatic", r.status === 200 && (await services(A)).find((s) => s.id === corte.id)?.clip === null);

  r = await A.owner.post("/api/admin", { action: "saveService", name: "Afeitado clásico", description: "", price: 8000, duration: 30, active: true });
  check("new service without clip → saved", r.status === 200, r.data);
  r = await A.owner.post("/api/admin", { action: "saveService", name: "Diseño freestyle", description: "", price: 5000, duration: 20, active: true, clip: "tijera" });
  r = await A.owner.post("/api/admin", { action: "saveService", name: "Mascarilla negra", description: "", price: 5000, duration: 20, active: true });
  const after = await services(A);
  check("new service with chosen clip stored", after.find((s) => s.name === "Diseño freestyle")?.clip === "tijera");
  pub = await publicClips(A.slug);
  check("public: Afeitado clásico → afeitado-navaja (auto)", pub.clips["Afeitado clásico"] === "afeitado-navaja", pub.clips);
  check("public: Diseño freestyle → tijera (chosen)", pub.clips["Diseño freestyle"] === "tijera", pub.clips);
  check("public: Mascarilla negra → no clip", pub.clips["Mascarilla negra"] === null, pub.clips);

  console.log("— isolation");
  r = await save(B, { ...corte }, { clip: "bigote" });
  check("shop B cannot change shop A's service clip", r.status !== 200 && (await services(A)).find((s) => s.id === corte.id)?.clip === null, r);
  check("shop B services untouched (automatic)", (await services(B)).every((s) => s.clip === null));
  r = await new Client().post("/api/admin", { action: "saveService", id: corte.id, name: "Corte", price: 1, duration: 30, clip: "bigote" });
  check("signed-out save refused", r.status === 401 || r.status === 403, r.status);

  await db.end();
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) { console.log("FAILED:", failures.join(" | ")); process.exit(1); }
}
main().catch((error) => { console.error(error); process.exit(1); });
