// Creates the tables and, when they are empty, the example barbershop (5 barbers, 5 services, photos).
// Usage: DATABASE_URL=... node scripts/setup-db.mjs
import { readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("Falta DATABASE_URL");
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(url);
const client = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
await client.connect();
const dir = new URL("../", import.meta.url);
await client.query(await readFile(new URL("scripts/schema.sql", dir), "utf8"));
await client.query("insert into bm_settings (id) values (1) on conflict do nothing");

const day = (open) => ({ open, start: "10:00", end: "20:00", breaks: [] });
const schedule = [day(false), day(true), day(true), day(true), day(true), day(true), day(true)];
const image = async (file, mime) => (await client.query("insert into bm_images (mime, data) values ($1, $2) returning id", [mime, await readFile(new URL(`public/seed/${file}`, dir))])).rows[0].id;

const barbers = (await client.query("select count(*)::int as n from bm_barbers")).rows[0].n;
if (!barbers) {
  const list = [
    ["Mateo Rojas", "Barbero profesional", "cut_mateo.webp"],
    ["Brayan Muñoz", "Fades y color", "cut_brayan.webp"],
    ["Diego Fuentes", "Barba y navaja", "cut_diego.webp"],
    ["Tomás Herrera", "Diseños y freestyle", "cut_tomas.webp"],
    ["Joaquín Vidal", "Clásicos a tijera", "cut_joaquin.webp"],
  ];
  for (const [i, [name, specialty, file]] of list.entries()) {
    await client.query("insert into bm_barbers (name, specialty, photo_id, sort, schedule) values ($1, $2, $3, $4, $5)", [name, specialty, await image(file, "image/webp"), i, JSON.stringify(schedule)]);
  }
  console.log("Barberos de ejemplo creados");
}
const services = (await client.query("select count(*)::int as n from bm_services")).rows[0].n;
if (!services) {
  const photos = { corte: await image("svc_corte.jpg", "image/jpeg"), barba: await image("svc_barba.jpg", "image/jpeg"), afeitado: await image("svc_afeitado.jpg", "image/jpeg") };
  const list = [
    ["Corte", "Lavado, corte y peinado", 10000, 45, photos.corte, "Degradado a máquina"],
    ["Corte + barba", "Con navaja y toalla caliente", 14000, 60, photos.barba, "Corte y perfilado de barba"],
    ["Barba", "Perfilado, toalla caliente y aceites", 6000, 30, photos.barba, "Perfilado con máquina"],
    ["Afeitado clásico", "Espuma caliente y bálsamo", 8000, 40, photos.afeitado, "Navaja y toalla caliente"],
    ["Full mafia", "Corte, barba, mascarilla y bebida", 18000, 90, photos.corte, "La experiencia completa"],
  ];
  for (const [i, [name, description, price, duration, photo, caption]] of list.entries()) {
    await client.query("insert into bm_services (name, description, price, duration, photo_id, caption, sort) values ($1, $2, $3, $4, $5, $6, $7)", [name, description, price, duration, photo, caption, i]);
  }
  console.log("Servicios de ejemplo creados");
}
console.log((await client.query("select (select count(*) from bm_barbers) barberos, (select count(*) from bm_services) servicios, (select count(*) from bm_images) imagenes")).rows[0]);
await client.end();
