// Servicios por barbero (schema v11, table bm_barber_services).
// Each barber may define his own services (name, price, duration), optionally starting from one of the shop's
// catalogue (base_service_id: its photo, clip and description are reused). Every new service or change waits
// "pendiente" until the owner approves it in /admin; meanwhile clients keep seeing the last approved version
// (or nothing, for a new one). A barber with at least one approved own service offers ONLY those; a barber with
// none keeps offering the shop's catalogue (so existing shops work exactly as before).
// Row states: approved = there is an approved version (name/price/duration); pending = 'create' | 'update' |
// 'delete' | null with the proposed values in pending_*; rejected_at/review_note = the last answer was "no".
import type { PoolClient } from "pg";
import { effectiveClip } from "./clips";
import { imageUrl } from "./data";
import { q } from "./db";
import { text } from "./http";
import type { PublicService } from "./types";

type Row = Record<string, unknown>;
type Runner = { query: (sql: string, params: unknown[]) => Promise<{ rows: Row[] }> };
const run = async (client: Runner | undefined, sql: string, params: unknown[]) => (client ? (await client.query(sql, params)).rows : await q<Row>(sql, params));
const str = (v: unknown) => (v == null ? "" : String(v));
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v ? String(v) : null);

/** At most this many services per barber (approved + pending, not deleted). */
export const MAX_PER_BARBER = 30;

export type OwnService = {
  id: number; barberId: number; barberName?: string; baseServiceId: number | null; baseName: string | null;
  /** Approved version (only meaningful when approved). */ name: string; price: number; duration: number; approved: boolean;
  pending: "create" | "update" | "delete" | null; pendingName: string | null; pendingPrice: number | null; pendingDuration: number | null; pendingAt: string | null;
  rejectedAt: string | null; reviewNote: string; reviewedAt: string | null;
};
const ownFrom = (r: Row): OwnService => ({
  id: Number(r.id), barberId: Number(r.barber_id), barberName: r.barber_name == null ? undefined : str(r.barber_name),
  baseServiceId: r.base_service_id == null ? null : Number(r.base_service_id), baseName: r.base_name == null ? null : str(r.base_name),
  name: str(r.name), price: Number(r.price) || 0, duration: Number(r.duration) || 0, approved: Boolean(r.approved),
  pending: r.pending === "create" || r.pending === "update" || r.pending === "delete" ? r.pending : null,
  pendingName: r.pending_name == null ? null : str(r.pending_name), pendingPrice: r.pending_price == null ? null : Number(r.pending_price), pendingDuration: r.pending_duration == null ? null : Number(r.pending_duration),
  pendingAt: iso(r.pending_at), rejectedAt: iso(r.rejected_at), reviewNote: str(r.review_note), reviewedAt: iso(r.reviewed_at),
});
const OWN_COLS = `o.id, o.barber_id, o.base_service_id, o.name, o.price, o.duration, o.approved, o.pending, o.pending_name, o.pending_price, o.pending_duration, o.pending_at, o.rejected_at, o.review_note, o.reviewed_at,
  (select s.name from bm_services s where s.id = o.base_service_id and s.shop_id = o.shop_id and not s.deleted) as base_name`;

/** One barber's own services (not deleted), for his app. */
export async function listOwn(shopId: number, barberId: number): Promise<OwnService[]> {
  return (await q<Row>(`select ${OWN_COLS} from bm_barber_services o where o.shop_id = $1 and o.barber_id = $2 and not o.deleted order by o.sort, o.id`, [shopId, barberId])).map(ownFrom);
}
/** Every barber's own services of the shop (not deleted, barber not deleted), for the owner panel. */
export async function listShopOwn(shopId: number): Promise<OwnService[]> {
  return (await q<Row>(`select ${OWN_COLS}, b.name as barber_name from bm_barber_services o join bm_barbers b on b.id = o.barber_id and b.shop_id = o.shop_id and not b.deleted
    where o.shop_id = $1 and not o.deleted order by b.sort, b.id, o.sort, o.id`, [shopId])).map(ownFrom);
}

/** A bookable service as the booking, the availability and the walk-in use it. own = from bm_barber_services. */
export type Bookable = { id: number; name: string; price: number; duration: number; own: boolean; description: string; photoId: number | null; caption: string; clip: string | null; baseServiceId: number | null };

/** The approved own services of the given barbers (only barbers that have at least one), joined with their base. */
async function approvedOwn(shopId: number, barberIds: number[] | null, client?: Runner): Promise<Map<number, Bookable[]>> {
  const params: unknown[] = [shopId];
  let where = "o.shop_id = $1 and o.approved and not o.deleted";
  if (barberIds) { params.push(barberIds); where += " and o.barber_id = any($2::int[])"; }
  const rows = await run(client, `select o.id, o.barber_id, o.name, o.price, o.duration, o.base_service_id, s.description, s.photo_id, s.caption, s.clip
    from bm_barber_services o left join bm_services s on s.id = o.base_service_id and s.shop_id = o.shop_id and not s.deleted
    where ${where} order by o.barber_id, o.sort, o.id`, params);
  const map = new Map<number, Bookable[]>();
  for (const r of rows) {
    const list = map.get(Number(r.barber_id)) ?? [];
    list.push({ id: Number(r.id), name: str(r.name), price: Number(r.price), duration: Number(r.duration), own: true, description: str(r.description), photoId: r.photo_id ? Number(r.photo_id) : null,
      caption: str(r.caption), clip: r.clip == null || r.clip === "" ? null : str(r.clip), baseServiceId: r.base_service_id == null ? null : Number(r.base_service_id) });
    map.set(Number(r.barber_id), list);
  }
  return map;
}

const publicOwn = (s: Bookable): PublicService => ({ id: s.id, name: s.name, description: s.description, price: s.price, duration: s.duration, photo: imageUrl(s.photoId), caption: s.caption,
  clip: effectiveClip(s.clip, s.name), own: true, baseId: s.baseServiceId });

/** For the public booking page: { barberId: services } only for barbers who offer their own approved services. */
export async function publicServicesByBarber(shopId: number, barberIds: number[]): Promise<Record<number, PublicService[]>> {
  if (!barberIds.length) return {};
  const map = await approvedOwn(shopId, barberIds);
  return Object.fromEntries([...map.entries()].map(([id, list]) => [id, list.map(publicOwn)]));
}

/**
 * What one barber offers: his approved own services when he has any, else the shop's catalogue.
 * activeOnly: the shop's inactive catalogue services are left out (clients); staff walk-ins may use them.
 */
export async function bookableFor(shopId: number, barberId: number, opts: { client?: Runner; activeOnly?: boolean } = {}): Promise<{ own: boolean; services: Bookable[] }> {
  const own = (await approvedOwn(shopId, [barberId], opts.client)).get(barberId);
  if (own?.length) return { own: true, services: own };
  const rows = await run(opts.client, `select id, name, price, duration, description, photo_id, caption, clip from bm_services where shop_id = $1 and not deleted ${opts.activeOnly === false ? "" : "and active"} order by sort, id`, [shopId]);
  return { own: false, services: rows.map((r) => ({ id: Number(r.id), name: str(r.name), price: Number(r.price), duration: Number(r.duration), own: false, description: str(r.description),
    photoId: r.photo_id ? Number(r.photo_id) : null, caption: str(r.caption), clip: r.clip == null || r.clip === "" ? null : str(r.clip), baseServiceId: null })) };
}

/** The service a booking of this barber uses (null = not one he offers now). */
export async function resolveService(shopId: number, barberId: number, serviceId: unknown, opts: { client?: Runner; activeOnly?: boolean } = {}): Promise<Bookable | null> {
  const id = Number(serviceId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const { services } = await bookableFor(shopId, barberId, opts);
  return services.find((s) => s.id === id) ?? null;
}

/** Number of changes waiting for the owner (for the badge). */
export async function pendingCount(shopId: number) {
  const [row] = await q<{ n: number }>(`select count(*)::int n from bm_barber_services o join bm_barbers b on b.id = o.barber_id and not b.deleted where o.shop_id = $1 and not o.deleted and o.pending is not null`, [shopId]);
  return Number(row?.n) || 0;
}

// ——— Barber side ———

function readValues(body: Record<string, unknown>) {
  const name = text(body.name, 60);
  const price = Math.round(Number(String(body.price ?? "").replace(/[^\d]/g, "")));
  const duration = Math.round(Number(body.duration));
  if (name.length < 2) return "Escribe el nombre del servicio.";
  if (!Number.isFinite(price) || String(body.price ?? "").trim() === "" || price < 0 || price > 10_000_000) return "Revisa el precio.";
  if (!(duration >= 5 && duration <= 600)) return "La duración debe estar entre 5 y 600 minutos.";
  return { name, price, duration };
}

/** Create (body.id empty) or change one of his services. Everything goes "pendiente" until the owner answers. */
export async function saveOwn(shopId: number, barberId: number, body: Record<string, unknown>): Promise<string | { id: number; pending: OwnService["pending"] }> {
  const values = readValues(body);
  if (typeof values === "string") return values;
  const id = Number(body.id) || 0;
  let base: number | null = null;
  if (body.baseServiceId != null && body.baseServiceId !== "" && Number(body.baseServiceId) > 0) {
    const [svc] = await q<{ id: number }>("select id from bm_services where id = $1 and shop_id = $2 and not deleted", [Number(body.baseServiceId), shopId]);
    if (!svc) return "Ese servicio del local ya no existe.";
    base = Number(svc.id);
  }
  if (!id) {
    const [count] = await q<{ n: number }>("select count(*)::int n from bm_barber_services where shop_id = $1 and barber_id = $2 and not deleted", [shopId, barberId]);
    if (Number(count?.n) >= MAX_PER_BARBER) return `Puedes tener hasta ${MAX_PER_BARBER} servicios.`;
    const [row] = await q<{ id: number }>(`insert into bm_barber_services (shop_id, barber_id, base_service_id, name, price, duration, approved, pending, pending_name, pending_price, pending_duration, pending_at, sort)
      values ($1,$2,$3,$4,$5,$6,false,'create',$4,$5,$6,now(),(select coalesce(max(sort),0)+1 from bm_barber_services where shop_id=$1 and barber_id=$2)) returning id`,
      [shopId, barberId, base, values.name, values.price, values.duration]);
    return { id: Number(row.id), pending: "create" };
  }
  const [current] = await q<Row>("select id, approved, name, price, duration from bm_barber_services where id = $1 and shop_id = $2 and barber_id = $3 and not deleted", [id, shopId, barberId]);
  if (!current) return "Ese servicio no existe.";
  const keepBase = body.baseServiceId === undefined;
  if (!current.approved) {
    // Never approved (new, or a new one that was rejected): the proposal is replaced and asked again.
    await q(`update bm_barber_services set name=$1, price=$2, duration=$3, pending='create', pending_name=$1, pending_price=$2, pending_duration=$3, pending_at=now(), rejected_at=null, review_note='',
      base_service_id = case when $6 then base_service_id else $7 end, updated_at=now() where id=$4 and shop_id=$5`, [values.name, values.price, values.duration, id, shopId, keepBase, base]);
    return { id, pending: "create" };
  }
  const same = str(current.name) === values.name && Number(current.price) === values.price && Number(current.duration) === values.duration;
  if (same) {
    // Back to the approved values: nothing to approve any more.
    await q("update bm_barber_services set pending=null, pending_name=null, pending_price=null, pending_duration=null, pending_at=null, updated_at=now() where id=$1 and shop_id=$2", [id, shopId]);
    return { id, pending: null };
  }
  await q(`update bm_barber_services set pending='update', pending_name=$1, pending_price=$2, pending_duration=$3, pending_at=now(), rejected_at=null, review_note='',
    base_service_id = case when $6 then base_service_id else $7 end, updated_at=now() where id=$4 and shop_id=$5`, [values.name, values.price, values.duration, id, shopId, keepBase, base]);
  return { id, pending: "update" };
}

/** He removes one: never approved → gone now; approved → "pendiente de eliminar" (clients keep it until the owner says yes). */
export async function deleteOwn(shopId: number, barberId: number, id: number): Promise<string | { deleted: boolean }> {
  const [current] = await q<Row>("select approved from bm_barber_services where id = $1 and shop_id = $2 and barber_id = $3 and not deleted", [id, shopId, barberId]);
  if (!current) return "Ese servicio no existe.";
  if (!current.approved) {
    await q("update bm_barber_services set deleted=true, pending=null, updated_at=now() where id=$1 and shop_id=$2", [id, shopId]);
    return { deleted: true };
  }
  await q("update bm_barber_services set pending='delete', pending_name=null, pending_price=null, pending_duration=null, pending_at=now(), rejected_at=null, review_note='', updated_at=now() where id=$1 and shop_id=$2", [id, shopId]);
  return { deleted: false };
}

/** He takes back a request still waiting: a new one disappears, a change/removal is dropped (approved version stays). */
export async function withdrawOwn(shopId: number, barberId: number, id: number): Promise<string | null> {
  const [current] = await q<Row>("select approved, pending from bm_barber_services where id = $1 and shop_id = $2 and barber_id = $3 and not deleted", [id, shopId, barberId]);
  if (!current) return "Ese servicio no existe.";
  if (!current.pending) return null;
  if (!current.approved) await q("update bm_barber_services set deleted=true, pending=null, updated_at=now() where id=$1 and shop_id=$2", [id, shopId]);
  else await q("update bm_barber_services set pending=null, pending_name=null, pending_price=null, pending_duration=null, pending_at=null, updated_at=now() where id=$1 and shop_id=$2", [id, shopId]);
  return null;
}

// ——— Owner side ———

/**
 * Approve or reject one request. seenAt = the pending_at the owner was looking at: when the barber changed the
 * request in between, nothing happens and the owner is asked to look again.
 */
export async function reviewOwn(shopId: number, id: number, decision: "approve" | "reject", seenAt?: unknown, note?: unknown, client?: PoolClient): Promise<string | null> {
  const [current] = await run(client, `select o.id, o.approved, o.pending, o.pending_at from bm_barber_services o join bm_barbers b on b.id = o.barber_id and b.shop_id = o.shop_id and not b.deleted
    where o.id = $1 and o.shop_id = $2 and not o.deleted`, [id, shopId]);
  if (!current) return "Esa solicitud ya no existe.";
  if (!current.pending) return "Esa solicitud ya fue respondida.";
  if (seenAt && iso(current.pending_at) && new Date(String(seenAt)).getTime() !== new Date(String(iso(current.pending_at))).getTime()) return "El barbero cambió esta solicitud recién. Revísala de nuevo.";
  const guard = "and pending is not null and abs(extract(epoch from pending_at - $3::timestamptz)) < 0.001";
  const params = [id, shopId, current.pending_at];
  let rows: Row[];
  if (decision === "approve") {
    if (current.pending === "delete") rows = await run(client, `update bm_barber_services set deleted=true, pending=null, reviewed_at=now(), updated_at=now() where id=$1 and shop_id=$2 ${guard} returning id`, params);
    else rows = await run(client, `update bm_barber_services set name=pending_name, price=pending_price, duration=pending_duration, approved=true, pending=null, pending_name=null, pending_price=null, pending_duration=null,
      pending_at=null, rejected_at=null, review_note='', reviewed_at=now(), updated_at=now() where id=$1 and shop_id=$2 ${guard} returning id`, params);
  } else {
    rows = await run(client, `update bm_barber_services set pending=null, pending_name=null, pending_price=null, pending_duration=null, pending_at=null, rejected_at=now(), reviewed_at=now(), review_note=$4, updated_at=now()
      where id=$1 and shop_id=$2 ${guard} returning id`, [...params, text(note, 140)]);
  }
  return rows.length ? null : "El barbero cambió esta solicitud recién. Revísala de nuevo.";
}

/** The owner takes a barber's service out (approved or not), e.g. one he no longer wants offered. */
export async function ownerRemoveOwn(shopId: number, id: number): Promise<string | null> {
  const rows = await q("update bm_barber_services set deleted=true, pending=null, reviewed_at=now(), updated_at=now() where id=$1 and shop_id=$2 and not deleted returning id", [id, shopId]);
  return rows.length ? null : "Ese servicio ya no existe.";
}
