import { PLATFORM } from "@/lib/platform";

export const metadata = { title: "Política de privacidad" };

export default function Privacidad() {
  const s: React.CSSProperties = { maxWidth: 720, margin: "0 auto", padding: "32px 20px", lineHeight: 1.6, fontFamily: "system-ui, sans-serif", color: "#eee", background: "#0b0b0b", minHeight: "100vh" };
  return (
    <main style={s}>
      <h1>Política de privacidad · {PLATFORM.name}</h1>
      <p>Última actualización: 15 de diciembre de 2026.</p>
      <h2>Quiénes somos</h2>
      <p>{PLATFORM.name} es una plataforma de reservas para barberías. Cada barbería que usa la plataforma es responsable de los datos de sus clientes; {PLATFORM.name} los guarda y procesa por encargo de ella.</p>
      <h2>Qué datos usamos</h2>
      <p>Cuando agendas una hora guardamos tu nombre, tu teléfono, el servicio, el barbero y la fecha de la cita. Si escribes por WhatsApp, recibimos tu número y los mensajes que envías. De los dueños y barberos guardamos su nombre, correo, foto y horarios.</p>
      <h2>Para qué</h2>
      <p>Solo para gestionar las reservas: confirmarlas, enviarte los datos de la cita por WhatsApp y responder consultas. Cada barbería ve únicamente sus propias reservas. No vendemos ni compartimos datos con terceros con fines comerciales.</p>
      <h2>Pagos</h2>
      <p>Las suscripciones de las barberías se pagan con Mercado Pago. No guardamos datos de tarjetas.</p>
      <h2>WhatsApp</h2>
      <p>Los mensajes se envían mediante la plataforma WhatsApp Business de Meta. Solo escribimos dentro de una conversación que el cliente inició o sobre una reserva que hizo.</p>
      <h2>Cuánto tiempo</h2>
      <p>Guardamos los datos mientras sean necesarios para la atención y la contabilidad de cada barbería. Si una barbería borra su cuenta, se borran sus datos.</p>
      <h2>Tus derechos</h2>
      <p>Puedes pedir ver, corregir o borrar tus datos escribiendo a {PLATFORM.contactEmail} o a la barbería donde reservaste.</p>
      <p><a href="/" style={{ color: "#ff6a13" }}>Volver al inicio</a></p>
    </main>
  );
}
