"use client";

import "../app/panel.css";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { api, BlocksEditor, BookingList, ScheduleEditor } from "./panel-kit";
import type { Barber, Block, Booking, Schedule } from "@/lib/types";

type Data = { today: string; shopName: string; barber: Barber; blocks: Block[]; bookings: Booking[] };

export default function BarberApp() {
  const [logged, setLogged] = useState<boolean | null>(null);
  const check = useCallback(() => api<{ loggedIn: boolean }>("/api/barber/auth").then((r) => setLogged(r.loggedIn)).catch(() => setLogged(false)), []);
  useEffect(() => { void check(); }, [check]);
  if (logged === null) return <main className="pk"><p className="pk-loading">Cargando…</p></main>;
  return logged ? <Portal onLogout={() => setLogged(false)} /> : <Login onDone={() => setLogged(true)} />;
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="pk pk-login">
      <form className="pk-card" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(""); try { await api("/api/barber/auth", { email, password }); onDone(); } catch (err) { setError(err instanceof Error ? err.message : "No pudimos entrar."); } setBusy(false); }}>
        <p className="pk-kicker">PORTAL DEL BARBERO</p>
        <h1 className="pk-title">MI AGENDA</h1>
        <label>Correo<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <button className="pk-btn wide" disabled={busy}>Entrar</button>
        <p className="pk-hint">Tu acceso lo crea el dueño de la barbería.</p>
        {error && <p className="pk-error">{error}</p>}
        <Link href="/" className="pk-back">← Volver a la página</Link>
      </form>
    </main>
  );
}

function Portal({ onLogout }: { onLogout: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<"agenda" | "horario">("agenda");
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [toast, setToast] = useState("");
  const [password, setPassword] = useState("");
  const refresh = useCallback(async () => {
    try { const d = await api<Data>("/api/barber"); setData(d); setSchedule((s) => s ?? d.barber.schedule); }
    catch (e) { if ((e as { status?: number }).status === 401) onLogout(); }
  }, [onLogout]);
  useEffect(() => { void refresh(); }, [refresh]);
  const say = (t: string) => { setToast(t); window.setTimeout(() => setToast(""), 2500); };
  const act = async (body: Record<string, unknown>, done: string) => { await api("/api/barber", body); say(done); await refresh(); };
  const safe = (body: Record<string, unknown>, done: string) => act(body, done).catch((e) => say(e instanceof Error ? e.message : "Algo falló."));
  if (!data || !schedule) return <main className="pk"><p className="pk-loading">Cargando…</p></main>;
  const active = data.bookings.filter((b) => b.status !== "cancelada");
  return (
    <main className="pk">
      <header className="pk-header">
        <div><small>{data.shopName}</small><strong>Hola, {data.barber.name.split(" ")[0]}</strong></div>
        <button type="button" className="pk-icon" aria-label="Cerrar sesión" onClick={() => void api("/api/barber/auth", { action: "logout" }).then(onLogout)}><LogOut size={18} /></button>
      </header>
      <nav className="pk-tabs">
        <button type="button" className={tab === "agenda" ? "active" : ""} onClick={() => setTab("agenda")}>Mi agenda</button>
        <button type="button" className={tab === "horario" ? "active" : ""} onClick={() => setTab("horario")}>Mi horario</button>
      </nav>
      {tab === "agenda" ? (
        <section className="pk-section">
          <div className="pk-stats"><div><strong>{active.filter((b) => b.date === data.today).length}</strong><small>Hoy</small></div><div><strong>{active.filter((b) => b.status === "confirmada").length}</strong><small>Por venir</small></div></div>
          <BookingList bookings={active} showBarber={false} empty="No tienes reservas por venir." onStatus={(id, status) => void safe({ action: "setBookingStatus", id, status }, status === "realizada" ? "Marcada como realizada" : status === "cancelada" ? "Cita cancelada" : "Cita reactivada")} />
        </section>
      ) : (
        <section className="pk-section">
          <h3 className="pk-sub">Horario semanal</h3>
          <div className="pk-card">
            <ScheduleEditor value={schedule} onChange={setSchedule} />
            <button type="button" className="pk-btn wide" onClick={() => void safe({ action: "saveSchedule", schedule }, "Horario guardado")}>Guardar horario</button>
          </div>
          <h3 className="pk-sub">Días libres y bloqueos</h3>
          <div className="pk-card">
            <BlocksEditor blocks={data.blocks.filter((b) => b.barberId === data.barber.id)} today={data.today} label="Sin bloqueos." onAdd={(b) => act({ action: "addBlock", ...b }, "Bloqueo agregado")} onDelete={(id) => act({ action: "deleteBlock", id }, "Bloqueo quitado")} />
          </div>
          <h3 className="pk-sub">Cambiar mi contraseña</h3>
          <div className="pk-card">
            <label>Nueva contraseña<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="mínimo 6 caracteres" /></label>
            <button type="button" className="pk-btn" disabled={password.length < 6} onClick={() => { void safe({ action: "setPassword", password }, "Contraseña cambiada"); setPassword(""); }}>Guardar</button>
          </div>
        </section>
      )}
      {toast && <div className="pk-toast" role="status">{toast}</div>}
    </main>
  );
}
