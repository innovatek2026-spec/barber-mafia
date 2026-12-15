// Fills a fresh local database with the OLD single-shop app (public.bm_*), like production today:
// settings with an owner password, 5 barbers (Mateo with a login), 5 services, one booking.
// The platform then copies it into bm_saas as shop 1 on its first request.
// Usage: DATABASE_URL=postgres://...@127.0.0.1:54329/postgres node scripts/test/seed-legacy.mjs
import { execFileSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import pg from "pg";

const url = process.env.DATABASE_URL;
execFileSync("node", ["scripts/setup-db.mjs"], { stdio: "inherit", env: process.env });
const hash = (password) => { const salt = randomBytes(16); return `s1$${salt.toString("base64")}$${scryptSync(password, salt, 32).toString("base64")}`; };
const client = new pg.Client({ connectionString: url, ssl: false });
await client.connect();
await client.query("update bm_settings set owner_email = 'cristian.chavarria26@gmail.com', owner_password = $1, address = 'Colón 471', whatsapp = '+56944268291' where id = 1", [hash(process.env.SUPER_PASSWORD || "demo-password-123")]);
await client.query("update bm_barbers set email = 'mateo.demo@example.com', password_hash = $1 where name like 'Mateo%'", [hash("barbero123")]);
const { rows: [b] } = await client.query("select id, name from bm_barbers order by id limit 1");
const { rows: [s] } = await client.query("select id, name, price, duration from bm_services order by id limit 1");
await client.query("insert into bm_bookings (barber_id, service_id, barber_name, service_name, price, duration, day, start_min, end_min, client_name, client_phone) values ($1,$2,$3,$4,$5,$6, current_date + 3, 600, 645, 'Cliente Legado', '+56911111111')", [b.id, s.id, b.name, s.name, s.price, s.duration]);
console.log("legacy shop seeded");
await client.end();
