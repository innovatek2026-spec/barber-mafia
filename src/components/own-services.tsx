"use client";

// Servicios por barbero. Barber app: "Mis servicios" (create / edit / remove; every change waits for the owner).
// Owner panel: the requests waiting (Aprobar / Rechazar) and each barber's approved services.
import { useState } from "react";
import { Check, Pencil, Plus, Trash2, Undo2, X } from "lucide-react";
import type { Post } from "./staff-tools";

export type OwnService = {
  id: number; barberId: number; barberName?: string; baseServiceId: number | null; baseName: string | null;
  name: string; price: number; duration: number; approved: boolean;
  pending: "create" | "update" | "delete" | null; pendingName: string | null; pendingPrice: number | null; pendingDuration: number | null; pendingAt: string | null;
  rejectedAt: string | null; reviewNote: string; reviewedAt: string | null;
};
export type CatalogService = { id: number; name: string; price: number; duration: number; description?: string };

const price = (v: number) => `$${Math.round(v).toLocaleString("es-CL")}`;
const mins = (m: number) => { const h = Math.floor(m / 60); const r = m % 60; return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`; };
const DURATIONS = [10, 15, 20, 30, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180];
/** The values the barber is asking for (pending) or, without a request, the approved ones. */
const proposed = (s: OwnService) => ({ name: s.pendingName ?? s.name, price: s.pendingPrice ?? s.price, duration: s.pendingDuration ?? s.duration });

function StateTag({ s }: { s: OwnService }) {
  if (s.pending === "create") return <span className="os-tag wait">Pendiente de aprobación</span>;
  if (s.pending === "update") return <span className="os-tag wait">Cambio pendiente</span>;
  if (s.pending === "delete") return <span className="os-tag wait">Eliminación pendiente</span>;
  if (!s.approved && s.rejectedAt) return <span className="os-tag no">No aprobado</span>;
  return <span className="os-tag ok"><Check size={12} aria-hidden="true" /> Aprobado</span>;
}

// ——— Barber app ———

type Form = { id: number; baseServiceId: number | null; name: string; price: string; duration: number };

export function MyServicesView({ own, catalog, usesOwn, post, refresh, say, readOnly }: {
  own: OwnService[]; catalog: CatalogService[]; usesOwn: boolean; post: Post; refresh: () => Promise<void> | void; say: (t: string) => void; readOnly?: boolean;
}) {
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = (s?: OwnService) => {
    setError("");
    if (s) { const p = proposed(s); setForm({ id: s.id, baseServiceId: s.baseServiceId, name: p.name, price: String(p.price), duration: p.duration }); }
    else setForm({ id: 0, baseServiceId: null, name: "", price: "", duration: 30 });
    window.scrollTo({ top: 0 });
  };
  const run = async (body: Record<string, unknown>, done: string) => {
    setBusy(true); setError("");
    try { await post(body); say(done); setForm(null); await refresh(); }
    catch (e) { const msg = e instanceof Error ? e.message : "Algo falló."; if (form) setError(msg); else say(msg); }
    setBusy(false);
  };

  if (form) {
    const durations = [...new Set([...DURATIONS, form.duration])].sort((a, b) => a - b);
    const fromCatalog = (id: number | null) => {
      const c = catalog.find((x) => x.id === id);
      setForm(c ? { ...form, baseServiceId: c.id, name: c.name, price: String(c.price), duration: c.duration } : { ...form, baseServiceId: null });
    };
    return (
      <section className="pk-section">
        <div className="pk-edit-head"><h2>{form.id ? "Editar mi servicio" : "Nuevo servicio"}</h2><button type="button" className="pk-icon" aria-label="Cerrar" onClick={() => setForm(null)}><X size={20} /></button></div>
        <div className="pk-card">
          {!form.id && catalog.length > 0 && (
            <label>Partir de un servicio del local <span className="pk-muted">(opcional)</span>
              <select name="baseService" value={form.baseServiceId ?? ""} onChange={(e) => fromCatalog(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Nuevo desde cero</option>
                {catalog.map((c) => <option key={c.id} value={c.id}>{c.name} · {price(c.price)} · {mins(c.duration)}</option>)}
              </select>
            </label>
          )}
          {form.baseServiceId && !form.id ? <p className="pk-hint">Se copia el nombre, precio y duración del local. Cámbialos a tu gusto: el precio y la duración son tuyos.</p> : null}
          <label>Nombre<input name="ownName" value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej: Corte + barba" /></label>
          <div className="pk-two">
            <label>Mi precio (CLP)<input name="ownPrice" inputMode="numeric" value={form.price ? Number(form.price).toLocaleString("es-CL") : ""} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/\D/g, "").slice(0, 8) })} placeholder="12.000" /></label>
            <label>Mi duración<select name="ownDuration" value={form.duration} onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })}>
              {durations.map((d) => <option key={d} value={d}>{mins(d)}</option>)}
            </select></label>
          </div>
          <p className="pk-hint">El dueño lo revisa antes de que tus clientes lo vean.{form.id ? " Mientras tanto, siguen viendo la versión aprobada." : ""} La duración define las horas que se ofrecen para reservar contigo.</p>
        </div>
        {error && <p className="pk-error">{error}</p>}
        <div className="pk-actions">
          <button type="button" className="pk-btn wide" disabled={busy || form.name.trim().length < 2 || form.price === ""} onClick={() => void run({ action: "saveOwnService", id: form.id || undefined, baseServiceId: form.id ? undefined : form.baseServiceId, name: form.name, price: Number(form.price), duration: form.duration }, "Enviado al dueño para aprobar")}>
            {busy ? "Enviando…" : "Enviar para aprobación"}
          </button>
        </div>
      </section>
    );
  }

  const waiting = own.filter((s) => s.pending).length;
  return (
    <section className="pk-section">
      <div className={`pk-banner os-top ${usesOwn ? "" : "os-info"}`}>
        {usesOwn
          ? <>Tus clientes ven <b>tus servicios aprobados</b>, con tu precio y tu duración.</>
          : <>Ahora tus clientes ven <b>los servicios del local</b>. Cuando el dueño apruebe tu primer servicio, verán solo los tuyos.</>}
        {waiting > 0 && <> · {waiting === 1 ? "1 solicitud espera" : `${waiting} solicitudes esperan`} al dueño.</>}
      </div>
      <h3 className="pk-sub">Mis servicios</h3>
      {own.length === 0 ? <p className="pk-muted os-empty">Aún no tienes servicios propios.</p> : (
        <div className="pk-list">
          {own.map((s) => {
            const p = proposed(s);
            return (
              <article key={s.id} className={`pk-row os-row ${s.pending === "delete" ? "inactive" : ""}`}>
                <div className="pk-row-main">
                  <strong>{s.approved ? s.name : p.name}</strong>
                  <small>{s.approved ? `${price(s.price)} · ${mins(s.duration)}` : `${price(p.price)} · ${mins(p.duration)}`}{s.baseName ? ` · del local: ${s.baseName}` : ""}</small>
                  {s.pending === "update" && <small className="os-diff">Pediste: {p.name !== s.name ? `${p.name} · ` : ""}{price(p.price)} · {mins(p.duration)}</small>}
                  {s.pending === "create" && <small className="os-diff">Tus clientes aún no lo ven.</small>}
                  {!s.pending && s.rejectedAt && <small className="os-no">{s.approved ? "Tu último cambio no fue aprobado" : "El dueño no lo aprobó"}{s.reviewNote ? `: «${s.reviewNote}»` : "."}</small>}
                  <StateTag s={s} />
                </div>
                {!readOnly && (
                  <div className="pk-row-actions">
                    {s.pending && <button type="button" className="pk-btn small ghost" disabled={busy} onClick={() => void run({ action: "withdrawOwnService", id: s.id }, s.approved ? "Solicitud cancelada" : "Servicio quitado")}><Undo2 size={14} aria-hidden="true" /> Cancelar solicitud</button>}
                    {s.pending !== "delete" && <button type="button" className="pk-btn small" disabled={busy} onClick={() => open(s)}><Pencil size={14} aria-hidden="true" /> Editar</button>}
                    {s.pending !== "delete" && <button type="button" className="pk-icon" aria-label={`Eliminar ${s.name || p.name}`} disabled={busy} onClick={() => { if (confirm(s.approved ? `¿Pedir al dueño eliminar «${s.name}»? Tus clientes lo siguen viendo hasta que lo apruebe.` : `¿Eliminar «${p.name}»?`)) void run({ action: "deleteOwnService", id: s.id }, s.approved ? "Eliminación enviada al dueño" : "Servicio eliminado"); }}><Trash2 size={16} /></button>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {!readOnly && <button type="button" className="pk-btn wide" onClick={() => open()}><Plus size={18} /> Agregar servicio</button>}
      {!usesOwn && catalog.length > 0 && (<>
        <h3 className="pk-sub">Servicios del local</h3>
        <div className="pk-list">
          {catalog.map((c) => (
            <article key={c.id} className="pk-row os-row"><div className="pk-row-main"><strong>{c.name}</strong><small>{price(c.price)} · {mins(c.duration)}</small></div></article>
          ))}
        </div>
      </>)}
    </section>
  );
}

// ——— Owner panel ———

export function ServiceRequests({ items, barbers, act, say }: {
  items: OwnService[]; barbers: { id: number; name: string; active: boolean }[];
  act: (b: Record<string, unknown>, done?: string) => Promise<unknown>; say: (t: string) => void;
}) {
  const [busy, setBusy] = useState(0);
  const pending = items.filter((s) => s.pending);
  const answer = async (s: OwnService, decision: "approve" | "reject") => {
    let note = "";
    if (decision === "reject") {
      const typed = window.prompt("¿Por qué no? (opcional, el barbero lo verá)", "");
      if (typed === null) return;
      note = typed;
    }
    setBusy(s.id);
    try { await act({ action: "reviewBarberService", id: s.id, decision, seenAt: s.pendingAt, note }, decision === "approve" ? "Aprobado · ya lo ven sus clientes" : "Rechazado"); }
    catch (e) { say(e instanceof Error ? e.message : "Algo falló."); }
    setBusy(0);
  };
  const byBarber = barbers.map((b) => ({ ...b, list: items.filter((s) => s.barberId === b.id && s.approved) }));
  return (
    <div className="os-owner">
      <h3 className="pk-sub" id="solicitudes">Solicitudes de tus barberos{pending.length ? ` (${pending.length})` : ""}</h3>
      {pending.length === 0 ? <p className="pk-muted os-empty">No hay servicios por aprobar.</p> : (
        <div className="pk-list">
          {pending.map((s) => {
            const p = proposed(s);
            return (
              <article key={s.id} className="pk-row os-row os-request">
                <div className="pk-row-main">
                  <small className="os-who">{s.barberName} · {s.pending === "create" ? "servicio nuevo" : s.pending === "update" ? "quiere cambiar" : "quiere eliminar"}</small>
                  {s.pending === "update" ? (<>
                    <strong>{p.name}</strong>
                    <small>Ahora: {s.name !== p.name ? `${s.name} · ` : ""}{price(s.price)} · {mins(s.duration)}</small>
                    <small className="os-diff">Nuevo: {price(p.price)} · {mins(p.duration)}</small>
                  </>) : s.pending === "delete" ? (<>
                    <strong>{s.name}</strong><small>{price(s.price)} · {mins(s.duration)}</small>
                  </>) : (<>
                    <strong>{p.name}</strong><small className="os-diff">{price(p.price)} · {mins(p.duration)}{s.baseName ? ` · basado en ${s.baseName}` : ""}</small>
                  </>)}
                </div>
                <div className="pk-row-actions">
                  <button type="button" className="pk-btn small os-approve" disabled={busy > 0} onClick={() => void answer(s, "approve")}><Check size={14} aria-hidden="true" /> Aprobar</button>
                  <button type="button" className="pk-btn small ghost danger" disabled={busy > 0} onClick={() => void answer(s, "reject")}><X size={14} aria-hidden="true" /> Rechazar</button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <h3 className="pk-sub">Servicios por barbero</h3>
      <p className="pk-hint">Cada barbero puede tener sus propios servicios, precios y duraciones (los crea en su app). Si no tiene ninguno aprobado, sus clientes ven los servicios del local de abajo.</p>
      <div className="pk-list">
        {byBarber.map((b) => (
          <article key={b.id} className={`pk-row os-row os-barber ${b.active ? "" : "inactive"}`}>
            <div className="pk-row-main">
              <strong>{b.name}</strong>
              {b.list.length === 0 ? <small>Usa los servicios del local</small> : b.list.map((s) => (
                <span key={s.id} className="os-line">
                  <small>{s.name} · {price(s.price)} · {mins(s.duration)}</small>
                  <button type="button" className="pk-link" disabled={busy > 0} onClick={() => { if (confirm(`¿Quitar «${s.name}» de ${b.name}?`)) act({ action: "removeBarberService", id: s.id }, "Servicio quitado").catch((e) => say(e instanceof Error ? e.message : "Algo falló.")); }}>Quitar</button>
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
      <h3 className="pk-sub">Servicios del local</h3>
    </div>
  );
}
