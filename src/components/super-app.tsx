"use client";

import "../app/panel.css";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "./panel-kit";
import { formatCLP, PLANS } from "@/lib/plans";

type Shop = {
  id: number; slug: string; name: string; ownerEmail: string; city: string; status: string; exempt: boolean; createdAt: string | null; manual: boolean;
  trialEndsAt: string | null; paidUntil: string | null; plan: string | null; mpStatus: string | null; nextChargeAt: string | null; barbers: number; bookings: number;
  lastPayment: { amount: number; status: string; paid_at: string; source: string; plan: string | null } | null; mrr: number;
};
type Data = { shops: Shop[]; mrr: number; mrrText: string; received30d: number; paymentsReady: boolean };
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "2-digit", timeZone: "America/Santiago" }) : "—");
const STATUS: Record<string, string> = { trial: "Prueba", active: "Activa", suspended: "Suspendida" };

/** /super: every shop, its plan and payments; manual status, trial extension, transfer received. */
export default function SuperApp() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const load = useCallback(() => api<Data>("/api/super").then((d) => { setData(d); setError(""); }).catch((e) => setError(e instanceof Error ? e.message : "No pudimos cargar.")), []);
  useEffect(() => { void load(); }, [load]);
  const act = (body: Record<string, unknown>, done: string) => api("/api/super", body).then(() => { setToast(done); window.setTimeout(() => setToast(""), 2500); return load(); }).catch((e) => setToast(e instanceof Error ? e.message : "Algo falló."));
  if (error) return <main className="pk pk-login"><div className="pk-card"><p className="pk-error">{error}</p><p className="pk-hint">Entra al panel con el correo del administrador de la plataforma (con el código por correo).</p><Link href="/admin" className="pk-btn wide">Ir al panel</Link></div></main>;
  if (!data) return <main className="pk"><p className="pk-loading">Cargando…</p></main>;
  const count = (s: string) => data.shops.filter((x) => x.status === s && !x.exempt).length;
  return (
    <main className="pk pk-super">
      <header className="pk-header"><div><small>Plataforma</small><strong>Super-admin</strong></div><div className="pk-header-actions"><Link href="/admin" className="pk-link">Mi panel</Link></div></header>
      <section className="pk-section">
        <div className="pk-stats">
          <div><strong>{data.shops.length}</strong><small>Barberías</small></div>
          <div><strong>{count("trial")}</strong><small>En prueba</small></div>
          <div><strong>{count("active")}</strong><small>Activas</small></div>
          <div><strong>{count("suspended")}</strong><small>Suspendidas</small></div>
          <div><strong>{data.mrrText}</strong><small>MRR</small></div>
          <div><strong>{formatCLP(data.received30d)}</strong><small>Cobrado 30 días</small></div>
        </div>
        {!data.paymentsReady && <p className="pk-banner">Mercado Pago no está configurado en este ambiente (falta MP_ACCESS_TOKEN).</p>}
        <div className="pk-list">
          {data.shops.map((s) => <ShopRow key={s.id} shop={s} act={act} />)}
        </div>
        <details className="pk-card" style={{ marginTop: 16 }}>
          <summary>Antes de publicar: copiar de nuevo la barbería de demostración desde la app anterior</summary>
          <p className="pk-hint">Trae a la barbería 1 las reservas, barberos, servicios y datos que tiene hoy la app anterior (barber-mafia en producción). Las reservas de prueba hechas aquí para la barbería 1 se reemplazan.</p>
          <button type="button" className="pk-btn" onClick={() => { if (confirm("¿Copiar de nuevo la barbería 1 desde la app anterior?")) void act({ action: "resyncDemo" }, "Barbería 1 copiada de nuevo"); }}>Copiar ahora</button>
        </details>
      </section>
      {toast && <div className="pk-toast" role="status">{toast}</div>}
    </main>
  );
}

function ShopRow({ shop: s, act }: { shop: Shop; act: (body: Record<string, unknown>, done: string) => Promise<unknown> }) {
  const [plan, setPlan] = useState(s.plan || "mensual");
  const [days, setDays] = useState("7");
  return (
    <article className={`pk-card pk-super-row st-${s.status}`}>
      <div className="pk-super-head">
        <div>
          <strong>{s.name}</strong> <small>#{s.id} · <a href={`/${s.slug}`} target="_blank" rel="noopener noreferrer">/{s.slug}</a></small>
          <p className="pk-hint">{s.ownerEmail}{s.city ? ` · ${s.city}` : ""} · creada {fmt(s.createdAt)} · {s.barbers} barbero(s) · {s.bookings} reserva(s)</p>
        </div>
        <span className={`pk-plan-pill st-${s.status}`}>{s.exempt ? "Exenta" : STATUS[s.status] ?? s.status}{s.manual && !s.exempt ? " · manual" : ""}</span>
      </div>
      {!s.exempt && (
        <>
          <p className="pk-hint">Prueba hasta {fmt(s.trialEndsAt)} · pagado hasta {fmt(s.paidUntil)} · plan {s.plan ?? "—"} · MP {s.mpStatus ?? "—"}{s.nextChargeAt ? ` · próximo cobro ${fmt(s.nextChargeAt)}` : ""}
            {s.lastPayment ? ` · último pago ${formatCLP(Number(s.lastPayment.amount))} (${s.lastPayment.status}, ${s.lastPayment.source}, ${fmt(s.lastPayment.paid_at)})` : ""}{s.mrr ? ` · MRR ${formatCLP(s.mrr)}` : ""}</p>
          <div className="pk-super-actions">
            <select defaultValue="" onChange={(e) => { if (e.target.value) void act({ action: "setStatus", shopId: s.id, status: e.target.value }, "Estado cambiado"); e.target.value = ""; }} aria-label="Estado">
              <option value="">Cambiar estado…</option>
              <option value="auto">Automático (según pagos)</option>
              <option value="active">Activa (manual)</option>
              <option value="trial">Prueba (manual)</option>
              <option value="suspended">Suspendida (manual)</option>
            </select>
            <span className="pk-range"><input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} style={{ width: 50 }} aria-label="Días" /> días <button type="button" className="pk-btn small ghost" onClick={() => void act({ action: "extendTrial", shopId: s.id, days: Number(days) }, "Prueba extendida")}>Extender prueba</button></span>
            <span className="pk-range"><select value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan">{PLANS.map((p) => <option key={p.id} value={p.id}>{p.label} {formatCLP(p.price)}</option>)}</select>
              <button type="button" className="pk-btn small" onClick={() => { if (confirm(`¿Registrar transferencia del plan ${plan} para ${s.name}?`)) void act({ action: "markPaid", shopId: s.id, plan }, "Pago registrado"); }}>Registrar transferencia</button></span>
          </div>
        </>
      )}
    </article>
  );
}
