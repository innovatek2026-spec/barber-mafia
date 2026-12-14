import { getSettings } from "@/lib/data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Política de privacidad" };

export default async function Privacidad() {
  const shop = (await getSettings().catch(() => null))?.shopName || "Barber Mafia";
  const s: React.CSSProperties = { maxWidth: 720, margin: "0 auto", padding: "32px 20px", lineHeight: 1.6, fontFamily: "system-ui, sans-serif", color: "#eee", background: "#0b0b0b", minHeight: "100vh" };
  return (
    <main style={s}>
      <h1>Política de privacidad · {shop}</h1>
      <p>Última actualización: 14 de diciembre de 2026.</p>
      <h2>Qué datos usamos</h2>
      <p>Cuando agendas una hora guardamos tu nombre, tu teléfono, el servicio, el barbero y la fecha de la cita. Si nos escribes por WhatsApp, recibimos tu número y los mensajes que nos envías.</p>
      <h2>Para qué</h2>
      <p>Solo para gestionar tu reserva: confirmarla, enviarte los datos de la cita por WhatsApp y responder tus consultas. No vendemos ni compartimos tus datos con terceros con fines comerciales.</p>
      <h2>WhatsApp</h2>
      <p>Los mensajes se envían mediante la plataforma WhatsApp Business de Meta. Solo te escribimos dentro de una conversación que tú iniciaste o sobre una reserva que hiciste.</p>
      <h2>Cuánto tiempo</h2>
      <p>Guardamos los datos de las reservas mientras sean necesarios para la atención y la contabilidad de la barbería.</p>
      <h2>Tus derechos</h2>
      <p>Puedes pedir ver, corregir o borrar tus datos escribiendo a cristian.chavarria199035@gmail.com o por WhatsApp a la barbería.</p>
      <p><a href="/" style={{ color: "#ff6a13" }}>Volver al inicio</a></p>
    </main>
  );
}
