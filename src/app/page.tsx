import Link from "next/link";
import { ArrowRight, AtSign, Clock, MapPin } from "lucide-react";
import "./mafia.css";
import "./landing.css";
import { FloatingWhatsApp, WhatsAppIcon, whatsappLink } from "@/components/whatsapp";
import { getBarbers } from "@/lib/data";
import { loadPublic } from "@/lib/site";

export const dynamic = "force-dynamic";

const DAY_WORDS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const price = (v: number) => `$${Math.round(v).toLocaleString("es-CL")}`;
const dur = (m: number) => { const h = Math.floor(m / 60); const r = m % 60; return h ? `${h} h${r ? ` ${r} min` : ""}` : `${r} min`; };
const upper = (t: string) => t.toLocaleUpperCase("es-CL");

/** "Lunes a sábado · 10:00 a 20:00", from the barbers' weekly hours. */
async function hoursLine() {
  const barbers = await getBarbers(true);
  const order = [1, 2, 3, 4, 5, 6, 0];
  const open = order.filter((d) => barbers.some((b) => b.schedule[d]?.open));
  if (!open.length) return "";
  const starts = barbers.flatMap((b) => b.schedule.filter((d) => d.open).map((d) => d.start)).sort();
  const ends = barbers.flatMap((b) => b.schedule.filter((d) => d.open).map((d) => d.end)).sort();
  const contiguous = open.every((d, i) => i === 0 || order.indexOf(d) === order.indexOf(open[i - 1]) + 1);
  const days = open.length === 7 ? "Todos los días" : contiguous && open.length > 2 ? `${DAY_WORDS[open[0]]} a ${DAY_WORDS[open[open.length - 1]]}` : open.map((d) => DAY_WORDS[d]).join(", ");
  return `${days.charAt(0).toUpperCase()}${days.slice(1)} · ${starts[0]} a ${ends[ends.length - 1]}`;
}

export default async function Home() {
  const { settings, barbers, services } = await loadPublic();
  const hours = await hoursLine();
  const words = settings.shopName.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop()! : "";
  const help = whatsappLink(settings.whatsapp, `Hola ${settings.shopName}, quiero agendar una hora.`);
  return (
    <main className="mf lp">
      <header className="mf-header">
        <Link href="/" className="mf-brand"><span>{settings.shopName}</span></Link>
        <nav><Link href="/reservar" className="lp-top-cta">Reservar</Link></nav>
      </header>

      <section className="lp-hero">
        <div className="mf-glow" aria-hidden="true" />
        <div className="lp-hero-team" aria-hidden="true">
          {barbers.slice(0, 3).map((b, i) => b.photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={b.id} src={b.photo} alt="" className={`lp-hero-face f${i}`} />
          ))}
        </div>
        <div className="lp-hero-text">
          <p className="lp-kicker">BARBERÍA · {upper(settings.city)}</p>
          <h1 className="lp-title"><span>{upper(words.join(" "))}</span>{last && <em>{upper(last)}</em>}</h1>
          {settings.tagline && <p className="lp-tagline">{settings.tagline}</p>}
        </div>
        <div className="lp-hero-actions">
          <Link href="/reservar" className="mf-cta lp-big"><span>Agendar cita</span><ArrowRight size={28} strokeWidth={2.2} aria-hidden="true" /></Link>
          {help && <a className="mf-help" href={help} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={18} /> <i aria-hidden="true" /> Ayuda por WhatsApp</a>}
        </div>
      </section>

      {barbers.length > 0 && (
        <section className="lp-section">
          <h2 className="mf-display lp-h2">NUESTRO EQUIPO</h2>
          <div className="lp-team">
            {barbers.map((b) => (
              <Link key={b.id} href={`/reservar?barbero=${b.id}`} className="lp-barber">
                <div className="lp-barber-photo">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {b.photo ? <img src={b.photo} alt={`Barbero ${b.name}`} /> : <span>{upper(b.name).slice(0, 1)}</span>}
                </div>
                <strong>{upper(b.name.split(" ")[0])}</strong>
                <small>{b.specialty || "Barbero"}</small>
              </Link>
            ))}
          </div>
        </section>
      )}

      {services.length > 0 && (
        <section className="lp-section">
          <h2 className="mf-display lp-h2">SERVICIOS</h2>
          <div className="mf-services">
            {services.map((s) => (
              <Link key={s.id} href={`/reservar?servicio=${s.id}`} className="mf-service lp-service">
                <span className="mf-service-text"><strong>{upper(s.name)}</strong>{s.description && <small>{s.description}</small>}</span>
                <span className="mf-service-price"><strong>{price(s.price)}</strong><small>{dur(s.duration)}</small></span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="lp-section lp-visit">
        <h2 className="mf-display lp-h2">VISÍTANOS</h2>
        <ul>
          {(settings.address || settings.city) && <li><MapPin size={18} /> <span>{[settings.address, settings.city].filter(Boolean).join(", ")}</span></li>}
          {hours && <li><Clock size={18} /> <span>{hours}</span></li>}
          {help && <li><WhatsAppIcon size={18} /> <a href={help} target="_blank" rel="noopener noreferrer">{settings.whatsapp}</a></li>}
          {settings.instagram && <li><AtSign size={18} /> <a href={`https://instagram.com/${settings.instagram}`} target="_blank" rel="noopener noreferrer">@{settings.instagram}</a></li>}
        </ul>
        <Link href="/reservar" className="mf-cta"><span>Agendar cita</span><ArrowRight size={26} strokeWidth={2.2} aria-hidden="true" /></Link>
      </section>

      <footer className="lp-footer">
        <span>© {new Date().getFullYear()} {settings.shopName}</span>
        <span><Link href="/barbero">Barberos</Link> · <Link href="/admin">Administración</Link></span>
      </footer>
      <FloatingWhatsApp phone={settings.whatsapp} message={`Hola ${settings.shopName}, tengo una consulta.`} />
    </main>
  );
}
