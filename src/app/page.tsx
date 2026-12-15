import Link from "next/link";
import { ArrowRight, BellRing, CalendarCheck, Check, LayoutDashboard, Link2, Smartphone, Wallet } from "lucide-react";
import "./saas.css";
import { LegalLinks } from "@/components/legal";
import { WhatsAppIcon } from "@/components/whatsapp";
import { q } from "@/lib/db";
import { PLATFORM } from "@/lib/platform";
import { PLANS, TRIAL_DAYS, formatCLP } from "@/lib/plans";
import { DEMO_SHOP_ID, DEMO_SLUG } from "@/lib/schema";

export const dynamic = "force-dynamic";

/** Up to three photos of the demo shop's barbers, for the hero. */
async function demoFaces() {
  try {
    const rows = await q<{ photo_id: number }>("select photo_id from bm_barbers where shop_id = $1 and active and not deleted and photo_id is not null order by sort, id limit 3", [DEMO_SHOP_ID]);
    return rows.map((r) => `/api/img/${r.photo_id}`);
  } catch {
    return [];
  }
}

const FEATURES = [
  { icon: CalendarCheck, title: "Reservas 24/7 en 4 pasos", text: "Tus clientes eligen barbero, servicio, día y hora desde el celular. Sin choques de horario: el sistema no permite dos citas a la vez." },
  { icon: Smartphone, title: "App para cada barbero", text: "Cada barbero entra a su app Android: ve su agenda, confirma citas, cambia su foto, su horario, sus días libres y sus descansos." },
  { icon: WhatsAppIcon, title: "Confirma por WhatsApp con un toque", text: "Confirma por WhatsApp con un toque desde la app del barbero: se abre el chat del cliente con «Listo… ✅ Confirmado», cómo llegar y la tarjeta de su cita, listo para enviar desde su propio WhatsApp." },
  { icon: LayoutDashboard, title: "Panel del dueño", text: "Barberos, servicios con foto, precios, horarios, cierres y todas las reservas de tu local en un solo lugar." },
  { icon: Link2, title: "Tu propia página", text: "Una página con tu nombre (tu-barberia) lista para compartir en Instagram, WhatsApp y Google." },
  { icon: BellRing, title: "Avisos de reservas nuevas", text: "El barbero recibe un aviso en su teléfono cada vez que alguien reserva con él." },
];

export default async function Landing() {
  const faces = await demoFaces();
  return (
    <main className="sx">
      <header className="sx-header">
        <Link href="/" className="sx-brand">{PLATFORM.name.toUpperCase()}</Link>
        <nav>
          <Link href="/admin" className="sx-link">Ingresar</Link>
          <Link href="/registro" className="sx-pill">Prueba gratis</Link>
        </nav>
      </header>

      <section className="sx-hero">
        <div className="sx-glow" aria-hidden="true" />
        <div className="sx-hero-text">
          <p className="sx-kicker">AGENDA ONLINE PARA BARBERÍAS</p>
          <h1 className="sx-title"><span>TU BARBERÍA,</span><em>SIEMPRE AGENDADA</em></h1>
          <p className="sx-lead">Reservas en línea, una app para cada barbero y confirmación por WhatsApp con un toque desde la app del barbero, con la tarjeta de la cita. Todo con el estilo de tu local.</p>
          <div className="sx-actions">
            <Link href="/registro" className="sx-cta"><span>{`Prueba ${TRIAL_DAYS} días gratis`}</span><ArrowRight size={26} strokeWidth={2.2} aria-hidden="true" /></Link>
            <Link href={`/${DEMO_SLUG}`} className="sx-ghost">Ver barbería de ejemplo</Link>
          </div>
          <p className="sx-small">Sin tarjeta para probar · Cancelas cuando quieras</p>
        </div>
        <div className="sx-hero-faces" aria-hidden="true">
          {faces.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="" className={`sx-face f${i}`} />
          ))}
        </div>
      </section>

      <section className="sx-section">
        <h2 className="sx-h2">TODO LO QUE TU LOCAL NECESITA</h2>
        <div className="sx-grid">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <article key={title} className="sx-card">
              <span className="sx-icon"><Icon size={22} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="sx-section">
        <h2 className="sx-h2">LISTA EN 5 MINUTOS</h2>
        <ol className="sx-steps">
          <li><b>1</b><div><strong>Crea tu cuenta</strong><span>Nombre de la barbería, tu correo y una contraseña.</span></div></li>
          <li><b>2</b><div><strong>Agrega barberos y servicios</strong><span>Fotos, precios, duración y el horario de cada barbero.</span></div></li>
          <li><b>3</b><div><strong>Comparte tu enlace</strong><span>Tus clientes reservan solos y tu equipo confirma desde su app.</span></div></li>
        </ol>
      </section>

      <section className="sx-section" id="planes">
        <h2 className="sx-h2">PLANES</h2>
        <p className="sx-sub">Todos los planes incluyen todo. {`Empiezas con ${TRIAL_DAYS} días gratis y pagas`} con tarjeta por Mercado Pago.</p>
        <div className="sx-plans">
          {PLANS.map((plan) => (
            <article key={plan.id} className={`sx-plan ${plan.id === "semestral" ? "best" : ""}`}>
              {plan.id === "semestral" && <em className="sx-badge">Más elegido</em>}
              <h3>{plan.label}</h3>
              <p className="sx-price">{formatCLP(plan.price)}</p>
              <p className="sx-every">{plan.every}{plan.months > 1 ? ` · ${formatCLP(Math.round(plan.price / plan.months))} al mes` : ""}</p>
              <ul>
                <li><Check size={16} /> Barberos y reservas ilimitadas</li>
                <li><Check size={16} /> App Android para barberos</li>
                <li><Check size={16} /> Confirma por WhatsApp con un toque desde la app del barbero</li>
              </ul>
              <Link href="/registro" className="sx-cta small"><span>{`Prueba ${TRIAL_DAYS} días gratis`}</span></Link>
            </article>
          ))}
        </div>
        <p className="sx-small center"><Wallet size={14} /> Precios en pesos chilenos. La suscripción se renueva sola; la cancelas desde tu panel.</p>
      </section>

      <section className="sx-section sx-final">
        <h2 className="sx-h2">¿PARTIMOS?</h2>
        <p className="sx-sub">{`Crea tu barbería ahora y prueba todo gratis por ${TRIAL_DAYS} días.`}</p>
        <Link href="/registro" className="sx-cta"><span>{`Prueba ${TRIAL_DAYS} días gratis`}</span><ArrowRight size={26} strokeWidth={2.2} aria-hidden="true" /></Link>
      </section>

      <footer className="sx-footer">
        <span>© {new Date().getFullYear()} {PLATFORM.name} · Hecho en Chile</span>
        <span><Link href="/admin">Dueños</Link> · <Link href="/barbero">Barberos</Link> · <a href={`mailto:${PLATFORM.contactEmail}`}>Contacto</a></span>
        <LegalLinks className="sx-legal" />
      </footer>
    </main>
  );
}
