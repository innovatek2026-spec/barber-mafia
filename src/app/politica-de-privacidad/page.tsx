import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Mail, Section } from "@/components/legal";
import { LEGAL } from "@/lib/legal";
import "../saas.css";
import "../legal.css";

export const metadata: Metadata = {
  title: { absolute: `Política de privacidad | ${LEGAL.productName}` },
  description: `Qué datos personales trata ${LEGAL.productName}, para qué, con quién se comparten y cómo ejercer tus derechos.`,
  alternates: { canonical: "/politica-de-privacidad" },
};

export default function PrivacyPage() {
  const P = LEGAL.productName;
  return (
    <LegalPage
      title="Política de privacidad"
      intro={
        <>
          <p>{P} es una plataforma de software para barberías: cada barbería tiene su página de reservas, un panel para su dueño y una app para sus barberos. Esta política explica qué datos personales tratamos, para qué, con quién los compartimos y cómo puedes ejercer tus derechos.</p>
          <p>Se rige por la <strong>Ley N° 19.628</strong> sobre protección de la vida privada, hoy vigente. La <strong>Ley N° 21.719</strong>, que la reforma, entra en vigencia el <strong>15 de octubre de 2027</strong>; desde entonces la aplicaremos y actualizaremos esta política.</p>
        </>
      }
    >
      <Section title="1. Quién es responsable">
        <p>El responsable de {P} es <strong>{LEGAL.ownerName}</strong>, con domicilio en {LEGAL.city}. Contacto para todo lo relacionado con tus datos: <Mail />.</p>
        <p><strong>Dos papeles distintos.</strong> Los datos de las cuentas de la plataforma (dueños de barberías y barberos) los trata {P} para prestar su servicio. Los datos de los <strong>clientes de cada barbería</strong> (reservas, conversaciones de WhatsApp con la barbería) se recogen en la página o el WhatsApp de esa barbería y {P} los guarda y procesa <strong>por cuenta de esa barbería</strong>, que decide cómo atiende y contacta a sus clientes. Cada barbería solo ve los datos de sus propios clientes: las barberías están separadas entre sí.</p>
      </Section>

      <Section title="2. Qué datos tratamos">
        <h3>Si reservas una hora en una barbería</h3>
        <ul>
          <li>Nombre, número de WhatsApp y, si lo das, correo electrónico.</li>
          <li>Datos de la reserva: barbero, servicio, fecha, hora, duración, precio y su estado (confirmada, realizada o cancelada), y si el barbero la confirmó y te envió la confirmación.</li>
          <li>Un código aleatorio de la reserva, con el que se genera la tarjeta (imagen) de tu cita y con el que puedes deshacerla en los primeros minutos.</li>
          <li>Para que no tengas que escribirlos de nuevo, tu nombre, WhatsApp y correo quedan guardados <strong>en tu propio teléfono</strong> (ver la <Link href="/politica-de-cookies">Política de cookies</Link>).</li>
        </ul>
        <h3>Si escribes al WhatsApp de una barbería que usa nuestro asistente</h3>
        <ul>
          <li>Tu número de WhatsApp, el nombre de tu perfil, la fecha de tu último mensaje y el estado de la conversación (por ejemplo, si pediste hablar con una persona).</li>
          <li>Un registro técnico de los mensajes enviados y recibidos (tipo de mensaje, identificador y fecha) para que el asistente funcione y para resolver problemas.</li>
        </ul>
        <h3>Si tienes una barbería (dueño)</h3>
        <ul>
          <li>Tu correo y, si la creas, tu contraseña (guardada solo como huella cifrada, nunca legible). Para ingresar también te podemos enviar un código de 6 números por correo.</li>
          <li>Los datos de tu barbería: nombre, ciudad, dirección, WhatsApp, Instagram, horarios, cierres, servicios, precios, fotos y textos que publiques.</li>
          <li>Tu plan, el estado de tu suscripción, el correo de tu cuenta de Mercado Pago y el historial de pagos (monto, fecha, estado e identificadores de Mercado Pago). <strong>No recibimos ni guardamos los datos de tu tarjeta</strong>: los ingresas directamente en Mercado Pago.</li>
        </ul>
        <h3>Si eres barbero de una barbería</h3>
        <ul>
          <li>Nombre, especialidad, foto, correo, contraseña (como huella cifrada), horario, días libres y descansos.</li>
          <li>Si usas la app y aceptas las notificaciones, el identificador de tu dispositivo para enviarte avisos push de reservas nuevas (Firebase Cloud Messaging).</li>
        </ul>
        <h3>Datos técnicos</h3>
        <ul>
          <li>Nuestro proveedor de hosting (Vercel) registra datos técnicos de cada visita, como IP, navegador y hora, para operar y proteger el servicio.</li>
          <li>Lo que guardamos en tu navegador está explicado en la <Link href="/politica-de-cookies">Política de cookies</Link>.</li>
        </ul>
      </Section>

      <Section title="3. Para qué los usamos">
        <ul>
          <li>Registrar y gestionar reservas, y mostrar la disponibilidad de cada barbero sin choques de horario.</li>
          <li>Confirmar tu cita por WhatsApp: el asistente de la barbería te escribe dentro de la conversación que tú iniciaste, o el barbero te envía la confirmación desde su propio WhatsApp, con la tarjeta de tu cita y cómo llegar.</li>
          <li>Avisar al barbero de cada reserva nueva con una notificación push en su app.</li>
          <li>Enviar códigos de ingreso y avisos de la cuenta por correo.</li>
          <li>Crear y proteger las cuentas de dueños y barberos (códigos de verificación, sesiones, límite de intentos).</li>
          <li>Cobrar la suscripción de las barberías con Mercado Pago y mantener su plan al día.</li>
          <li>Responder solicitudes de soporte y cumplir obligaciones legales.</li>
        </ul>
        <p><strong>No vendemos tus datos</strong>, no los usamos para publicidad propia ni para crear perfiles, no enviamos mensajes masivos y no tomamos decisiones automatizadas que te afecten.</p>
      </Section>

      <Section title="4. Base legal">
        <p>Tratamos tus datos con tu consentimiento, que entregas al ingresarlos voluntariamente para reservar, escribir a la barbería o crear una cuenta, y en la medida necesaria para prestar el servicio que pediste (Ley N° 19.628). Puedes retirar tu consentimiento cuando quieras escribiéndonos; eso no afecta lo ya realizado y puede impedir que sigamos prestándote el servicio (por ejemplo, mantener una reserva).</p>
      </Section>

      <Section title="5. Con quién los compartimos">
        <p>Solo con la barbería que corresponde y con proveedores que necesitamos para funcionar, que tratan los datos por nuestra cuenta:</p>
        <div className="lg-wrap">
          <table className="lg-table">
            <thead><tr><th>Proveedor</th><th>Para qué</th></tr></thead>
            <tbody>
              <tr><td>Vercel Inc.</td><td>Alojamiento (hosting) de la página y del servidor.</td></tr>
              <tr><td>Supabase</td><td>Base de datos PostgreSQL donde se guardan las reservas, cuentas, fotos y demás información.</td></tr>
              <tr><td>Meta (WhatsApp Business)</td><td>Mensajes del asistente de WhatsApp de la barbería y confirmaciones de citas.</td></tr>
              <tr><td>Google (Firebase Cloud Messaging)</td><td>Notificaciones push de reservas nuevas a la app de los barberos.</td></tr>
              <tr><td>Google (Gmail)</td><td>Envío de correos: códigos de verificación y avisos de la cuenta.</td></tr>
              <tr><td>Mercado Pago</td><td>Pago de las suscripciones de las barberías.</td></tr>
            </tbody>
          </table>
        </div>
        <p>Algunos de estos proveedores tienen servidores fuera de Chile (por ejemplo, en Brasil o Estados Unidos), por lo que tus datos pueden almacenarse o procesarse en el extranjero, con medidas de seguridad adecuadas. También entregaremos datos si una autoridad competente lo exige conforme a la ley.</p>
        <p>Cuando hablas con la barbería por WhatsApp, pagas en Mercado Pago o abres Google Maps desde la página, esos servicios tratan tus datos según sus propias políticas.</p>
      </Section>

      <Section title="6. Cuánto tiempo los guardamos">
        <ul>
          <li>Datos de reservas y conversaciones de WhatsApp: mientras la barbería siga en la plataforma, o hasta que pidas su eliminación (o la barbería los elimine). Si una barbería se elimina de la plataforma, se eliminan con ella los datos de sus clientes.</li>
          <li>Cuentas de dueños y barberos: mientras la cuenta exista. Al eliminarla, borramos sus datos, salvo lo que debamos conservar por ley (por ejemplo, registros de pagos con fines contables o tributarios).</li>
          <li>Códigos de verificación: vencen en minutos. Sesiones: 30 días, o hasta que cierres sesión.</li>
        </ul>
      </Section>

      <Section title="7. Cómo los protegemos">
        <p>Conexión cifrada (HTTPS), contraseñas guardadas solo como huellas cifradas, sesiones firmadas, separación de datos entre barberías y límite de intentos en los códigos de verificación. Ningún sistema es infalible: si detectamos un incidente que afecte tus datos, te avisaremos según exija la ley.</p>
      </Section>

      <Section id="derechos" title="8. Tus derechos">
        <p>Puedes pedir, en forma <strong>gratuita</strong>:</p>
        <ul>
          <li><strong>Acceso:</strong> saber qué datos tuyos tenemos, de dónde vienen y para qué se usan.</li>
          <li><strong>Rectificación:</strong> corregir datos erróneos, inexactos o incompletos.</li>
          <li><strong>Cancelación o supresión:</strong> que eliminemos tus datos.</li>
          <li><strong>Bloqueo</strong> temporal de tus datos y <strong>oposición</strong> a un tratamiento determinado.</li>
        </ul>
        <p>Escríbenos a <Mail /> desde el correo que usaste (o indicando tu nombre, WhatsApp y la barbería), diciendo qué derecho quieres ejercer. Podemos pedirte algún dato adicional para confirmar que eres tú. Responderemos dentro de los plazos legales. Si tu solicitud es sobre los datos que tiene una barbería, también puedes dirigirte a ella; si nos escribes a nosotros, la coordinamos con la barbería.</p>
        <p>Desde el 15 de octubre de 2027, con la Ley N° 21.719, también tendrás derecho a la portabilidad de tus datos y podrás reclamar ante la Agencia de Protección de Datos Personales.</p>
      </Section>

      <Section title="9. Menores de edad">
        <p>{P} no está dirigido a menores de 14 años. Si la reserva es para un niño o niña, debe hacerla su madre, padre o un adulto responsable, con sus propios datos de contacto.</p>
      </Section>

      <Section title="10. Cambios a esta política">
        <p>Si cambiamos esta política publicaremos la nueva versión aquí, con su fecha. Si el cambio es importante, avisaremos también por correo a los dueños de barberías.</p>
      </Section>
    </LegalPage>
  );
}
