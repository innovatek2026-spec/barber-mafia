"use client";

// Pieces shared by the owner panel (/admin) and the barber portal (/barbero).
import { useState } from "react";
import { Download, Plus, Send, Trash2 } from "lucide-react";
import { cardPath, cardUrl, openLink, preloadCard, shareCard } from "@/lib/share-card";
import type { Block, Booking, DayHours, Schedule } from "@/lib/types";

export const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const price = (v: number) => `$${Math.round(v).toLocaleString("es-CL")}`;
export function shortDate(date: string) {
  const v = new Date(`${date}T12:00:00Z`);
  return `${DAY_NAMES[v.getUTCDay()].slice(0, 3)} ${v.getUTCDate()} ${MONTHS[v.getUTCMonth()]}`;
}

export async function api<T = Record<string, unknown>>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || "Algo falló. Inténtalo de nuevo."), { status: response.status });
  return data as T;
}

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions); } catch {}
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("No pudimos leer esa imagen. Prueba con una foto JPG o PNG."));
      img.src = url;
    });
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

/** Shrinks a photo in the browser (keeping transparency for PNG/WEBP cut-outs) and uploads it. */
export async function uploadPhoto(file: File): Promise<{ id: number; url: string }> {
  const bitmap = await decodeImage(file);
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if ("close" in bitmap) (bitmap as ImageBitmap).close();
  const transparent = file.type === "image/png" || file.type === "image/webp";
  let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, transparent ? "image/webp" : "image/jpeg", 0.86));
  if (!blob || !["image/webp", "image/jpeg", "image/png"].includes(blob.type)) blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("No pudimos leer esa imagen.");
  const form = new FormData();
  form.append("file", blob, `foto.${blob.type.split("/")[1]}`);
  const response = await fetch("/api/admin/upload", { method: "POST", body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "No pudimos subir la foto.");
  return data;
}

export function ScheduleEditor({ value, onChange }: { value: Schedule; onChange: (next: Schedule) => void }) {
  const set = (i: number, patch: Partial<DayHours>) => onChange(value.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <div className="pk-schedule">
      {[1, 2, 3, 4, 5, 6, 0].map((i) => {
        const day = value[i];
        return (
          <div key={i} className={`pk-day ${day.open ? "" : "off"}`}>
            <label className="pk-day-name"><input type="checkbox" checked={day.open} onChange={(e) => set(i, { open: e.target.checked })} /> {DAY_NAMES[i]}</label>
            {day.open ? (
              <div className="pk-day-hours">
                <span className="pk-range"><input type="time" value={day.start} onChange={(e) => set(i, { start: e.target.value })} aria-label={`${DAY_NAMES[i]} desde`} /> a <input type="time" value={day.end} onChange={(e) => set(i, { end: e.target.value })} aria-label={`${DAY_NAMES[i]} hasta`} /></span>
                {day.breaks.map((b, k) => (
                  <span key={k} className="pk-range pk-break">Descanso <input type="time" value={b.start} onChange={(e) => set(i, { breaks: day.breaks.map((x, n) => (n === k ? { ...x, start: e.target.value } : x)) })} aria-label="Descanso desde" /> a <input type="time" value={b.end} onChange={(e) => set(i, { breaks: day.breaks.map((x, n) => (n === k ? { ...x, end: e.target.value } : x)) })} aria-label="Descanso hasta" />
                    <button type="button" className="pk-icon" onClick={() => set(i, { breaks: day.breaks.filter((_, n) => n !== k) })} aria-label="Quitar descanso"><Trash2 size={15} /></button>
                  </span>
                ))}
                {day.breaks.length < 3 && <button type="button" className="pk-link" onClick={() => set(i, { breaks: [...day.breaks, { start: "14:00", end: "15:00" }] })}><Plus size={14} /> Descanso</button>}
              </div>
            ) : <span className="pk-muted">Libre</span>}
          </div>
        );
      })}
      <button type="button" className="pk-link" onClick={() => { const mon = value[1]; onChange(value.map((d, i) => (i >= 2 && i <= 6 ? { ...mon, breaks: mon.breaks.map((b) => ({ ...b })) } : d))); }}>Copiar el lunes a martes–sábado</button>
    </div>
  );
}

export function BlocksEditor({ blocks, onAdd, onDelete, today, label }: { blocks: Block[]; onAdd: (b: { startDate: string; endDate: string; startTime: string; endTime: string; reason: string }) => Promise<void>; onDelete: (id: number) => Promise<void>; today: string; label: string }) {
  const [form, setForm] = useState({ startDate: today, endDate: today, allDay: true, startTime: "14:00", endTime: "16:00", reason: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function add() {
    setBusy(true); setError("");
    try {
      await onAdd({ startDate: form.startDate, endDate: form.allDay ? form.endDate : form.startDate, startTime: form.allDay ? "" : form.startTime, endTime: form.allDay ? "" : form.endTime, reason: form.reason });
      setForm((f) => ({ ...f, reason: "" }));
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo guardar."); }
    setBusy(false);
  }
  return (
    <div className="pk-blocks">
      {blocks.length === 0 ? <p className="pk-muted">{label}</p> : (
        <ul>
          {blocks.map((b) => (
            <li key={b.id}>
              <span><b>{b.startDate === b.endDate ? shortDate(b.startDate) : `${shortDate(b.startDate)} → ${shortDate(b.endDate)}`}</b> {b.startTime ? `${b.startTime}–${b.endTime}` : "todo el día"}{b.reason ? ` · ${b.reason}` : ""}</span>
              <button type="button" className="pk-icon" onClick={() => void onDelete(b.id)} aria-label="Quitar bloqueo"><Trash2 size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="pk-block-form">
        <label>Desde <input type="date" min={today} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value, endDate: e.target.value > form.endDate ? e.target.value : form.endDate })} /></label>
        {form.allDay ? <label>Hasta <input type="date" min={form.startDate} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label> : (
          <label>Horas <span className="pk-range"><input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /> a <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></span></label>
        )}
        <label className="pk-inline"><input type="checkbox" checked={form.allDay} onChange={(e) => setForm({ ...form, allDay: e.target.checked })} /> Todo el día</label>
        <label>Motivo <input value={form.reason} maxLength={120} placeholder="Vacaciones, trámite…" onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
        <button type="button" className="pk-btn" disabled={busy} onClick={() => void add()}>Agregar bloqueo</button>
        {error && <p className="pk-error">{error}</p>}
      </div>
    </div>
  );
}

/** "Enviar confirmación al cliente": the booking card + a short message, through the share sheet (pick the client's chat in WhatsApp). */
function SendConfirmation({ booking }: { booking: Booking }) {
  const [note, setNote] = useState("");
  const first = booking.name.trim().split(/\s+/)[0] || booking.name;
  const message = `¡Perfecto, ${first}! Tu reserva quedó confirmada. Te esperamos 💈\nSi necesitas moverla o cancelarla, escríbenos por aquí.`;
  async function send() {
    setNote("");
    const result = await shareCard(booking.code, message);
    if (result === "retry") setNote("Imagen lista: toca de nuevo para enviarla.");
    if (result !== "fallback") return;
    const digits = booking.phone.replace(/\D/g, "");
    openLink(`https://wa.me/${digits}?text=${encodeURIComponent(`${message}\n${cardUrl(booking.code)}`)}`);
  }
  return (
    <div className="pk-send">
      <button type="button" className="pk-btn small pk-send-btn" onPointerDown={() => void preloadCard(booking.code)} onClick={() => void send()}><Send size={14} aria-hidden="true" /> Enviar confirmación al cliente</button>
      <a className="pk-send-dl" href={cardPath(booking.code)} download={`cita-${first.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "")}-${booking.date}.png`}><Download size={14} aria-hidden="true" /> Descargar imagen</a>
      {note && <small className="pk-send-note" role="status">{note}</small>}
    </div>
  );
}

const STATUS_LABEL = { confirmada: "Confirmada", realizada: "Realizada", cancelada: "Cancelada" } as const;
export function BookingList({ bookings, onStatus, onDelete, showBarber, empty }: { bookings: Booking[]; onStatus: (id: number, status: Booking["status"]) => void; onDelete?: (id: number) => void; showBarber: boolean; empty: string }) {
  if (!bookings.length) return <p className="pk-muted pk-empty">{empty}</p>;
  const days = [...new Set(bookings.map((b) => b.date))];
  return (
    <div className="pk-bookings">
      {days.map((day) => (
        <div key={day} className="pk-booking-day">
          <h3>{shortDate(day)}</h3>
          {bookings.filter((b) => b.date === day).map((b) => (
            <article key={b.id} className={`pk-booking st-${b.status}`}>
              <div className="pk-booking-time"><strong>{b.time}</strong><small>{b.endTime}</small></div>
              <div className="pk-booking-main">
                <strong>{b.name}</strong>
                <span>{b.serviceName} · {price(b.price)}{showBarber ? ` · ${b.barberName}` : ""}</span>
                <a href={`https://wa.me/${b.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">{b.phone}</a>
                <em className={`pk-status st-${b.status}`}>{STATUS_LABEL[b.status]} · Nº {String(b.id).padStart(4, "0")}</em>
                {b.waConfirmed && b.status === "confirmada" && <em className="pk-wa-ok">✅ Confirmó por WhatsApp</em>}
                {b.status === "confirmada" && b.code && <SendConfirmation booking={b} />}
              </div>
              <div className="pk-booking-actions">
                {b.status === "confirmada" && <button type="button" className="pk-btn small" onClick={() => onStatus(b.id, "realizada")}>Realizada</button>}
                {b.status === "confirmada" && <button type="button" className="pk-btn small ghost" onClick={() => { if (confirm(`¿Cancelar la cita de ${b.name}?`)) onStatus(b.id, "cancelada"); }}>Cancelar</button>}
                {b.status !== "confirmada" && <button type="button" className="pk-btn small ghost" onClick={() => onStatus(b.id, "confirmada")}>Reactivar</button>}
                {onDelete && b.status === "cancelada" && <button type="button" className="pk-icon" aria-label="Eliminar" onClick={() => { if (confirm("¿Eliminar esta reserva para siempre?")) onDelete(b.id); }}><Trash2 size={16} /></button>}
              </div>
            </article>
          ))}
        </div>
      ))}
    </div>
  );
}
