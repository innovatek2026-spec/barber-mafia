"use client";

import "../app/panel.css";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Camera, LogOut, Pencil, Plus, Trash2, X } from "lucide-react";
import { api, BlocksEditor, BookingList, price, ScheduleEditor, uploadPhoto } from "./panel-kit";
import type { Barber, Block, Booking, Schedule, Service, Settings } from "@/lib/types";

type WaStatus = { configured: boolean; config: { token: boolean; phoneNumberId: boolean; appSecret: boolean; verifyToken: boolean }; webhookUrl: string; verifyToken: string; verifyHint: string; enabled: boolean; greeting: string; defaultGreeting: string; chats: number; openChats: number; lastInbound: string | null };
type Data = { today: string; settings: Settings & { hasPassword: boolean }; mailReady: boolean; whatsapp: WaStatus | null; barbers: Barber[]; services: Service[]; blocks: Block[]; bookings: Booking[] };
type Auth = { loggedIn: boolean; mode: "code" | "password" | "setup"; hasPassword: boolean; emailHint: string };
type Tab = "reservas" | "barberos" | "servicios" | "barberia";

export default function AdminApp() {
  const [auth, setAuth] = useState<Auth | null>(null);
  const load = useCallback(() => api<Auth>("/api/admin/auth").then(setAuth).catch(() => setAuth({ loggedIn: false, mode: "password", hasPassword: true, emailHint: "" })), []);
  useEffect(() => { void load(); }, [load]);
  if (!auth) return <main className="pk"><p className="pk-loading">Cargando…</p></main>;
  if (!auth.loggedIn) return <Login auth={auth} onDone={load} />;
  return <Panel onLogout={load} />;
}

function Login({ auth, onDone }: { auth: Auth; onDone: () => void }) {
  const [usePassword, setUsePassword] = useState(auth.mode === "password");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(work: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : "Algo falló."); }
    setBusy(false);
  }
  return (
    <main className="pk pk-login">
      <div className="pk-card">
        <p className="pk-kicker">PANEL DEL DUEÑO</p>
        <h1 className="pk-title">ADMINISTRACIÓN</h1>
        {auth.mode === "setup" ? (
          <form onSubmit={(e) => { e.preventDefault(); if (password !== password2) { setError("Las contraseñas no coinciden."); return; } void run(async () => { await api("/api/admin/auth", { action: "setup", password }); onDone(); }); }}>
            <p>Primera vez: crea la contraseña del panel. Guárdala bien; con ella entrarás siempre.</p>
            <label>Contraseña nueva<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></label>
            <label>Repite la contraseña<input type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} minLength={8} required /></label>
            <button className="pk-btn wide" disabled={busy}>Crear contraseña y entrar</button>
          </form>
        ) : usePassword ? (
          <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/api/admin/auth", { action: "password", password }); onDone(); }); }}>
            <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus /></label>
            <button className="pk-btn wide" disabled={busy}>Entrar</button>
            {auth.mode === "code" && <button type="button" className="pk-link" onClick={() => setUsePassword(false)}>Entrar con un código por correo</button>}
          </form>
        ) : !sent ? (
          <div>
            <p>Te enviaremos un código de 6 dígitos a <b>{auth.emailHint}</b>.</p>
            <button className="pk-btn wide" disabled={busy} onClick={() => void run(async () => { await api("/api/admin/auth", { action: "send-code" }); setSent(true); })}>{busy ? "Enviando…" : "Enviarme el código"}</button>
            {auth.hasPassword && <button type="button" className="pk-link" onClick={() => setUsePassword(true)}>Entrar con contraseña</button>}
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/api/admin/auth", { action: "verify", code }); onDone(); }); }}>
            <p>Revisa tu correo <b>{auth.emailHint}</b> (y la carpeta de spam) y escribe el código.</p>
            <label>Código<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required autoFocus className="pk-code" /></label>
            <button className="pk-btn wide" disabled={busy || code.length !== 6}>Entrar</button>
            <button type="button" className="pk-link" disabled={busy} onClick={() => void run(async () => { await api("/api/admin/auth", { action: "send-code" }); setCode(""); })}>Enviar otro código</button>
          </form>
        )}
        {error && <p className="pk-error">{error}</p>}
        <Link href="/" className="pk-back">← Volver a la página</Link>
      </div>
    </main>
  );
}

function Panel({ onLogout }: { onLogout: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("reservas");
  const [toast, setToast] = useState("");
  const [loadError, setLoadError] = useState("");
  const [past, setPast] = useState(false);
  const toastTimer = useRef<number>(0);
  const refresh = useCallback(async () => {
    try { setData(await api<Data>(`/api/admin${past ? "?past=1" : ""}`)); setLoadError(""); }
    catch (e) { if ((e as { status?: number }).status === 401) onLogout(); else setLoadError(e instanceof Error ? e.message : "No pudimos cargar."); }
  }, [onLogout, past]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { const t = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 60_000); return () => window.clearInterval(t); }, [refresh]);
  const say = (text: string) => { setToast(text); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(""), 2600); };
  const act = useCallback(async (body: Record<string, unknown>, done = "Guardado") => {
    await api("/api/admin", body);
    say(done);
    await refresh();
  }, [refresh]);
  const safe = (body: Record<string, unknown>, done?: string) => act(body, done).catch((e) => say(e instanceof Error ? e.message : "Algo falló."));

  if (!data) return <main className="pk"><p className="pk-loading">{loadError || "Cargando…"}</p></main>;
  return (
    <main className="pk">
      <header className="pk-header">
        <div><small>Panel</small><strong>{data.settings.shopName}</strong></div>
        <div className="pk-header-actions">
          <Link href="/" target="_blank" className="pk-link">Ver página</Link>
          <button type="button" className="pk-icon" aria-label="Cerrar sesión" onClick={() => void api("/api/admin/auth", { action: "logout" }).then(onLogout)}><LogOut size={18} /></button>
        </div>
      </header>
      <nav className="pk-tabs">
        {(["reservas", "barberos", "servicios", "barberia"] as Tab[]).map((t) => (
          <button key={t} type="button" className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t === "barberia" ? "Barbería" : t.charAt(0).toUpperCase() + t.slice(1)}</button>
        ))}
      </nav>
      {tab === "reservas" && <BookingsTab data={data} past={past} setPast={setPast} act={safe} />}
      {tab === "barberos" && <BarbersTab data={data} act={act} safe={safe} />}
      {tab === "servicios" && <ServicesTab data={data} act={act} safe={safe} />}
      {tab === "barberia" && <ShopTab data={data} act={act} safe={safe} />}
      {toast && <div className="pk-toast" role="status">{toast}</div>}
    </main>
  );
}

function BookingsTab({ data, past, setPast, act }: { data: Data; past: boolean; setPast: (v: boolean) => void; act: (b: Record<string, unknown>, done?: string) => void }) {
  const [view, setView] = useState<"hoy" | "proximas">("hoy");
  const [barber, setBarber] = useState(0);
  const [showCancelled, setShowCancelled] = useState(false);
  let list = data.bookings.filter((b) => (!barber || b.barberId === barber) && (showCancelled || b.status !== "cancelada"));
  if (!past) list = view === "hoy" ? list.filter((b) => b.date === data.today) : list;
  if (past) list = [...list].reverse();
  const todayCount = data.bookings.filter((b) => b.date === data.today && b.status !== "cancelada").length;
  const upcoming = data.bookings.filter((b) => b.status === "confirmada").length;
  return (
    <section className="pk-section">
      <div className="pk-stats"><div><strong>{past ? "—" : todayCount}</strong><small>Hoy</small></div><div><strong>{past ? "—" : upcoming}</strong><small>Por venir</small></div></div>
      <div className="pk-filters">
        <div className="pk-seg">
          <button type="button" className={!past && view === "hoy" ? "active" : ""} onClick={() => { setPast(false); setView("hoy"); }}>Hoy</button>
          <button type="button" className={!past && view === "proximas" ? "active" : ""} onClick={() => { setPast(false); setView("proximas"); }}>Próximas</button>
          <button type="button" className={past ? "active" : ""} onClick={() => setPast(true)}>Pasadas</button>
        </div>
        <select value={barber} onChange={(e) => setBarber(Number(e.target.value))} aria-label="Barbero">
          <option value={0}>Todos los barberos</option>
          {data.barbers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <label className="pk-inline"><input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> Ver canceladas</label>
      </div>
      <BookingList bookings={list} showBarber empty={past ? "No hay reservas pasadas." : view === "hoy" ? "No hay reservas para hoy." : "No hay reservas por venir."}
        onStatus={(id, status) => act({ action: "setBookingStatus", id, status }, status === "cancelada" ? "Cita cancelada" : status === "realizada" ? "Marcada como realizada" : "Cita reactivada")}
        onDelete={(id) => act({ action: "deleteBooking", id }, "Reserva eliminada")} />
    </section>
  );
}

function PhotoField({ url, onChange, round }: { url: string; onChange: (v: { id: number; url: string } | null) => void; round?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="pk-photo-field">
      <div className={`pk-photo ${round ? "round" : ""}`}>{url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt="" /> : <Camera size={26} />}</div>
      <div>
        <label className="pk-btn small" style={{ position: "relative", overflow: "hidden", display: "inline-flex", alignItems: "center", cursor: "pointer", opacity: busy ? 0.6 : 1 }}>
          {busy ? "Subiendo…" : url ? "Cambiar foto" : "Subir foto"}
          <input ref={input} type="file" accept="image/*" disabled={busy}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", fontSize: 0 }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setBusy(true); setError("");
              try { onChange(await uploadPhoto(file)); } catch (err) { setError(err instanceof Error ? err.message : "No se pudo subir."); }
              setBusy(false);
              e.target.value = "";
            }} />
        </label>
        {url && <button type="button" className="pk-link" onClick={() => onChange(null)}>Quitar</button>}
        {round === undefined && <p className="pk-hint">Ideal: foto del barbero recortada (PNG sin fondo), de cuerpo hasta la cintura.</p>}
        {error && <p className="pk-error">{error}</p>}
      </div>
    </div>
  );
}

type BarberForm = { id: number; name: string; specialty: string; photoId: number | null; photo: string; active: boolean; schedule: Schedule; email: string; password: string; hasLogin: boolean };
const defaultSchedule = (): Schedule => Array.from({ length: 7 }, (_, i) => ({ open: i !== 0, start: "10:00", end: "20:00", breaks: [] }));

function BarbersTab({ data, act, safe }: { data: Data; act: (b: Record<string, unknown>, done?: string) => Promise<void>; safe: (b: Record<string, unknown>, done?: string) => void }) {
  const [edit, setEdit] = useState<BarberForm | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (b?: Barber) => { setError(""); setEdit(b ? { ...b, password: "", schedule: b.schedule.map((d) => ({ ...d, breaks: d.breaks.map((x) => ({ ...x })) })) } : { id: 0, name: "", specialty: "", photoId: null, photo: "", active: true, schedule: defaultSchedule(), email: "", password: "", hasLogin: false }); window.scrollTo({ top: 0 }); };
  async function save() {
    if (!edit) return;
    setBusy(true); setError("");
    try { await act({ action: "saveBarber", ...edit }, edit.id ? "Barbero actualizado" : "Barbero agregado"); setEdit(null); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); }
    setBusy(false);
  }
  if (edit) {
    const blocks = data.blocks.filter((b) => b.barberId === edit.id);
    return (
      <section className="pk-section">
        <div className="pk-edit-head"><h2>{edit.id ? `Editar a ${edit.name}` : "Nuevo barbero"}</h2><button type="button" className="pk-icon" aria-label="Cerrar" onClick={() => setEdit(null)}><X size={20} /></button></div>
        <div className="pk-card">
          <PhotoField url={edit.photo} onChange={(v) => setEdit({ ...edit, photoId: v?.id ?? null, photo: v?.url ?? "" })} />
          <label>Nombre<input value={edit.name} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Ej: Mateo Rojas" /></label>
          <label>Especialidad<input value={edit.specialty} maxLength={60} onChange={(e) => setEdit({ ...edit, specialty: e.target.value })} placeholder="Ej: Fades y color" /></label>
          <label className="pk-inline"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Activo (aparece para reservar)</label>
        </div>
        <h3 className="pk-sub">Horario semanal</h3>
        <div className="pk-card"><ScheduleEditor value={edit.schedule} onChange={(schedule) => setEdit({ ...edit, schedule })} /></div>
        <h3 className="pk-sub">Acceso del barbero <span className="pk-muted">(opcional)</span></h3>
        <div className="pk-card">
          <p className="pk-hint">Con correo y contraseña, el barbero entra a <b>/barbero</b> para ver su agenda y cambiar su horario.</p>
          <label>Correo<input type="email" value={edit.email} maxLength={160} onChange={(e) => setEdit({ ...edit, email: e.target.value })} placeholder="barbero@correo.cl" /></label>
          <label>{edit.hasLogin ? "Nueva contraseña (deja vacío para no cambiarla)" : "Contraseña"}<input type="text" value={edit.password} maxLength={200} onChange={(e) => setEdit({ ...edit, password: e.target.value })} placeholder="mínimo 6 caracteres" autoComplete="off" /></label>
        </div>
        {error && <p className="pk-error">{error}</p>}
        <div className="pk-actions">
          <button type="button" className="pk-btn wide" disabled={busy} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar"}</button>
          {edit.id > 0 && <button type="button" className="pk-btn ghost danger" onClick={() => { if (confirm(`¿Eliminar a ${edit.name}? Sus reservas pasadas se conservan.`)) act({ action: "deleteBarber", id: edit.id }, "Barbero eliminado").then(() => setEdit(null)).catch((e) => setError(e.message)); }}><Trash2 size={16} /> Eliminar barbero</button>}
        </div>
        {edit.id > 0 && (
          <>
            <h3 className="pk-sub">Días libres y bloqueos de {edit.name.split(" ")[0]}</h3>
            <div className="pk-card">
              <BlocksEditor blocks={blocks} today={data.today} label="Sin bloqueos." onAdd={(b) => act({ action: "addBlock", barberId: edit.id, ...b }, "Bloqueo agregado")} onDelete={(id) => act({ action: "deleteBlock", id }, "Bloqueo quitado")} />
            </div>
          </>
        )}
      </section>
    );
  }
  return (
    <section className="pk-section">
      <div className="pk-list">
        {data.barbers.map((b, i) => (
          <article key={b.id} className={`pk-row ${b.active ? "" : "inactive"}`}>
            <div className="pk-photo small">{b.photo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={b.photo} alt="" /> : <Camera size={18} />}</div>
            <div className="pk-row-main"><strong>{b.name}</strong><small>{b.specialty || "—"}{!b.active ? " · inactivo" : ""}{b.hasLogin ? " · con acceso" : ""}</small></div>
            <div className="pk-row-actions">
              <button type="button" className="pk-icon" disabled={i === 0} aria-label="Subir" onClick={() => safe({ action: "move", kind: "barber", id: b.id, delta: -1 }, "Orden actualizado")}><ArrowUp size={16} /></button>
              <button type="button" className="pk-icon" disabled={i === data.barbers.length - 1} aria-label="Bajar" onClick={() => safe({ action: "move", kind: "barber", id: b.id, delta: 1 }, "Orden actualizado")}><ArrowDown size={16} /></button>
              <button type="button" className="pk-btn small" onClick={() => open(b)}><Pencil size={14} /> Editar</button>
            </div>
          </article>
        ))}
      </div>
      <button type="button" className="pk-btn wide" onClick={() => open()}><Plus size={18} /> Agregar barbero</button>
    </section>
  );
}

type ServiceForm = { id: number; name: string; description: string; price: string; duration: string; photoId: number | null; photo: string; caption: string; active: boolean };
function ServicesTab({ data, act, safe }: { data: Data; act: (b: Record<string, unknown>, done?: string) => Promise<void>; safe: (b: Record<string, unknown>, done?: string) => void }) {
  const [edit, setEdit] = useState<ServiceForm | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (s?: Service) => { setError(""); setEdit(s ? { ...s, price: String(s.price), duration: String(s.duration) } : { id: 0, name: "", description: "", price: "", duration: "30", photoId: null, photo: "", caption: "", active: true }); window.scrollTo({ top: 0 }); };
  async function save() {
    if (!edit) return;
    setBusy(true); setError("");
    try { await act({ action: "saveService", ...edit, price: Number(edit.price.replace(/\D/g, "")), duration: Number(edit.duration) }, edit.id ? "Servicio actualizado" : "Servicio agregado"); setEdit(null); }
    catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); }
    setBusy(false);
  }
  if (edit) {
    return (
      <section className="pk-section">
        <div className="pk-edit-head"><h2>{edit.id ? `Editar ${edit.name}` : "Nuevo servicio"}</h2><button type="button" className="pk-icon" aria-label="Cerrar" onClick={() => setEdit(null)}><X size={20} /></button></div>
        <div className="pk-card">
          <label>Nombre<input value={edit.name} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Ej: Corte" /></label>
          <label>Descripción<input value={edit.description} maxLength={140} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="Ej: Lavado, corte y peinado" /></label>
          <div className="pk-two">
            <label>Precio (CLP)<input inputMode="numeric" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value.replace(/[^\d]/g, "") })} placeholder="10000" /></label>
            <label>Duración (min)<input inputMode="numeric" value={edit.duration} onChange={(e) => setEdit({ ...edit, duration: e.target.value.replace(/\D/g, "") })} placeholder="45" /></label>
          </div>
          <label className="pk-inline"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Activo (aparece para reservar)</label>
          <h3 className="pk-sub">Foto (se muestra al elegirlo)</h3>
          <PhotoField url={edit.photo} round={false} onChange={(v) => setEdit({ ...edit, photoId: v?.id ?? null, photo: v?.url ?? "" })} />
          <label>Texto sobre la foto<input value={edit.caption} maxLength={60} onChange={(e) => setEdit({ ...edit, caption: e.target.value })} placeholder="Ej: Degradado a máquina" /></label>
        </div>
        {error && <p className="pk-error">{error}</p>}
        <div className="pk-actions">
          <button type="button" className="pk-btn wide" disabled={busy} onClick={() => void save()}>{busy ? "Guardando…" : "Guardar"}</button>
          {edit.id > 0 && <button type="button" className="pk-btn ghost danger" onClick={() => { if (confirm(`¿Eliminar ${edit.name}?`)) act({ action: "deleteService", id: edit.id }, "Servicio eliminado").then(() => setEdit(null)).catch((e) => setError(e.message)); }}><Trash2 size={16} /> Eliminar servicio</button>}
        </div>
      </section>
    );
  }
  return (
    <section className="pk-section">
      <div className="pk-list">
        {data.services.map((s, i) => (
          <article key={s.id} className={`pk-row ${s.active ? "" : "inactive"}`}>
            <div className="pk-photo small wide">{s.photo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.photo} alt="" /> : <Camera size={18} />}</div>
            <div className="pk-row-main"><strong>{s.name}</strong><small>{price(s.price)} · {s.duration} min{!s.active ? " · inactivo" : ""}</small></div>
            <div className="pk-row-actions">
              <button type="button" className="pk-icon" disabled={i === 0} aria-label="Subir" onClick={() => safe({ action: "move", kind: "service", id: s.id, delta: -1 }, "Orden actualizado")}><ArrowUp size={16} /></button>
              <button type="button" className="pk-icon" disabled={i === data.services.length - 1} aria-label="Bajar" onClick={() => safe({ action: "move", kind: "service", id: s.id, delta: 1 }, "Orden actualizado")}><ArrowDown size={16} /></button>
              <button type="button" className="pk-btn small" onClick={() => open(s)}><Pencil size={14} /> Editar</button>
            </div>
          </article>
        ))}
      </div>
      <button type="button" className="pk-btn wide" onClick={() => open()}><Plus size={18} /> Agregar servicio</button>
    </section>
  );
}

function ShopTab({ data, act, safe }: { data: Data; act: (b: Record<string, unknown>, done?: string) => Promise<void>; safe: (b: Record<string, unknown>, done?: string) => void }) {
  const s = data.settings;
  const [form, setForm] = useState({ shopName: s.shopName, tagline: s.tagline, city: s.city, address: s.address, whatsapp: s.whatsapp, instagram: s.instagram, ownerEmail: s.ownerEmail, slotStep: s.slotStep, bookingDays: s.bookingDays });
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = (key: keyof typeof form, label: string, extra: Record<string, unknown> = {}) => (
    <label>{label}<input value={String(form[key])} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...extra} /></label>
  );
  return (
    <section className="pk-section">
      <div className="pk-card">
        {field("shopName", "Nombre de la barbería", { maxLength: 60 })}
        {field("tagline", "Frase de portada", { maxLength: 120 })}
        <div className="pk-two">{field("city", "Ciudad", { maxLength: 60 })}{field("address", "Dirección", { maxLength: 160, placeholder: "Calle 123" })}</div>
        <div className="pk-two">{field("whatsapp", "WhatsApp", { maxLength: 30, inputMode: "tel" })}{field("instagram", "Instagram (sin @)", { maxLength: 60 })}</div>
        {field("ownerEmail", "Correo del dueño (para el código de ingreso)", { maxLength: 160, type: "email" })}
        <div className="pk-two">
          <label>Horas cada<select value={form.slotStep} onChange={(e) => setForm({ ...form, slotStep: Number(e.target.value) })}>{[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
          <label>Reservas hasta (días)<input inputMode="numeric" value={String(form.bookingDays)} onChange={(e) => setForm({ ...form, bookingDays: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></label>
        </div>
        {error && <p className="pk-error">{error}</p>}
        <button type="button" className="pk-btn wide" disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await act({ action: "saveSettings", ...form }, "Datos guardados"); } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); } setBusy(false); }}>Guardar datos</button>
      </div>
      <h3 className="pk-sub">Cierres de la barbería (feriados, vacaciones)</h3>
      <div className="pk-card">
        <BlocksEditor blocks={data.blocks.filter((b) => b.barberId === null)} today={data.today} label="Sin cierres." onAdd={(b) => act({ action: "addBlock", barberId: null, ...b }, "Cierre agregado")} onDelete={(id) => act({ action: "deleteBlock", id }, "Cierre quitado")} />
      </div>
      <h3 className="pk-sub">WhatsApp automático</h3>
      <WhatsAppCard wa={data.whatsapp} act={act} />
      <h3 className="pk-sub">Contraseña del panel</h3>
      <div className="pk-card">
        <p className="pk-hint">{data.mailReady ? "Puedes entrar con el código por correo. Si además creas una contraseña, podrás entrar con ella." : "El panel se abre con esta contraseña."} {s.hasPassword ? "Ya tienes una contraseña." : ""}</p>
        <label>{s.hasPassword ? "Nueva contraseña" : "Contraseña"}<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="mínimo 8 caracteres" /></label>
        <button type="button" className="pk-btn" disabled={password.length < 8} onClick={() => { safe({ action: "setPassword", password }, "Contraseña guardada"); setPassword(""); }}>Guardar contraseña</button>
      </div>
    </section>
  );
}

function WhatsAppCard({ wa, act }: { wa: WaStatus | null; act: (b: Record<string, unknown>, done?: string) => Promise<void> }) {
  const [enabled, setEnabled] = useState(wa?.enabled ?? true);
  const [greeting, setGreeting] = useState(wa?.greeting ?? "");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  if (!wa) return <div className="pk-card"><p className="pk-hint">No pudimos leer el estado de WhatsApp. Recarga la página.</p></div>;
  const missing = [!wa.config.token && "WA_TOKEN", !wa.config.phoneNumberId && "WA_PHONE_NUMBER_ID", !wa.config.appSecret && "WA_APP_SECRET", !wa.config.verifyToken && "WA_VERIFY_TOKEN"].filter(Boolean) as string[];
  const copy = async (label: string, value: string) => { try { await navigator.clipboard.writeText(value); setCopied(label); window.setTimeout(() => setCopied(""), 1800); } catch { /* no clipboard */ } };
  const save = async (next: { enabled?: boolean; greeting?: string }, done: string) => {
    setBusy(true); setError("");
    try { await act({ action: "saveWhatsapp", enabled: next.enabled ?? enabled, greeting: next.greeting ?? greeting }, done); } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); }
    setBusy(false);
  };
  return (
    <div className="pk-card pk-wa">
      <div className="pk-wa-head">
        <span className={`pk-wa-dot ${wa.configured ? (enabled ? "on" : "paused") : "off"}`} aria-hidden="true" />
        <div>
          <strong>{wa.configured ? (enabled ? "Conectado y activo" : "Conectado · bot apagado") : "Falta conectar con Meta"}</strong>
          <small>{wa.configured ? `${wa.chats} chat(s) · ${wa.openChats} con ventana de 24 h abierta${wa.lastInbound ? ` · último mensaje ${new Date(wa.lastInbound).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short", timeZone: "America/Santiago" })}` : ""}` : `Faltan: ${missing.join(", ")}`}</small>
        </div>
      </div>
      <p className="pk-hint">El bot responde a quien escriba al número de WhatsApp Business: saludo con <b>Agendar cita</b>, <b>Ver ubicaciones</b> y <b>Necesito ayuda</b>. Cuando esa persona reserva, recibe el resumen con el botón <b>✅ Confirmado</b> y, al tocarlo, su tarjeta de cita. Solo escribe dentro de las 24 h desde el último mensaje del cliente.</p>
      <label className="pk-inline pk-wa-toggle"><input type="checkbox" checked={enabled} disabled={busy} onChange={(e) => { setEnabled(e.target.checked); void save({ enabled: e.target.checked }, e.target.checked ? "Bot encendido" : "Bot apagado"); }} /> Bot encendido</label>
      <div className="pk-wa-field">
        <span>URL del webhook (pégala en Meta › WhatsApp › Configuración)</span>
        <div className="pk-wa-copy"><code>{wa.webhookUrl}</code><button type="button" className="pk-btn small ghost" onClick={() => void copy("url", wa.webhookUrl)}>{copied === "url" ? "Copiada" : "Copiar"}</button></div>
      </div>
      <div className="pk-wa-field">
        <span>Token de verificación</span>
        {wa.verifyToken ? (
          <div className="pk-wa-copy"><code>{reveal ? wa.verifyToken : wa.verifyHint}</code>
            <button type="button" className="pk-btn small ghost" onClick={() => setReveal(!reveal)}>{reveal ? "Ocultar" : "Mostrar"}</button>
            <button type="button" className="pk-btn small ghost" onClick={() => void copy("token", wa.verifyToken)}>{copied === "token" ? "Copiado" : "Copiar"}</button></div>
        ) : <div className="pk-wa-copy"><code>sin configurar</code></div>}
      </div>
      <label>Saludo (usa {"{nombre}"} y {"{barberia}"}; *texto* va en negrita)
        <textarea className="pk-textarea" rows={5} maxLength={900} value={greeting} onChange={(e) => setGreeting(e.target.value)} />
      </label>
      <div className="pk-wa-actions">
        <button type="button" className="pk-btn" disabled={busy || greeting.trim().length < 2} onClick={() => void save({}, "Saludo guardado")}>Guardar saludo</button>
        {greeting !== wa.defaultGreeting && <button type="button" className="pk-btn ghost" disabled={busy} onClick={() => setGreeting(wa.defaultGreeting)}>Volver al original</button>}
      </div>
      {error && <p className="pk-error">{error}</p>}
    </div>
  );
}
