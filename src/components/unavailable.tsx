import Link from "next/link";
import "../app/mafia.css";

/** A shop whose plan is suspended: its pages say so instead of taking bookings. */
export function Unavailable({ name }: { name: string }) {
  return (
    <main className="mf lp">
      <section className="mf-empty" style={{ minHeight: "80vh", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center", padding: 24, gap: 16 }}>
        <h1 className="mf-display">{name}</h1>
        <p>Esta barbería no está recibiendo reservas en línea por ahora.</p>
        <p style={{ opacity: 0.7 }}>Si eres el dueño, entra al panel para reactivarla.</p>
        <Link className="mf-help" href="/admin">Panel del dueño</Link>
      </section>
    </main>
  );
}
