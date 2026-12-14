# Barber Mafia

Página de reservas de una sola barbería (Los Ángeles, Chile). Next.js + Postgres (Supabase propio).

- `/` portada con botón **Agendar cita**
- `/reservar` reserva en 4 pasos: barbero → servicio → día y hora → revisar → ¡Listo! (con “Enviar mi cita por WhatsApp”)
- `/admin` panel del dueño (código por correo o contraseña)
- `/barbero` portal de cada barbero (correo + contraseña que crea el dueño)

## Variables de entorno
- `DATABASE_URL` Postgres (pooler de Supabase)
- `SESSION_SECRET` texto largo al azar para firmar sesiones
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (opcional) para enviar el código de ingreso. Sin SMTP, la primera visita a `/admin` crea la contraseña del dueño.

## Base de datos
`DATABASE_URL=... node scripts/setup-db.mjs` crea las tablas `bm_*` y, si están vacías, los 5 barberos y 5 servicios de ejemplo con sus fotos.
Las reservas no se pueden superponer: la base de datos lo impide (restricción de exclusión por barbero y día).

## WhatsApp automático (Cloud API)

Webhook: `https://barber-mafia.vercel.app/api/whatsapp` (GET = verificación de Meta, POST = mensajes, firmado con `X-Hub-Signature-256`).

Variables (Vercel): `WA_TOKEN` (token permanente del usuario del sistema), `WA_PHONE_NUMBER_ID`, `WA_APP_SECRET` (secreto de la app, para la firma), `WA_VERIFY_TOKEN` (ya creado; se ve en Admin › Barbería). Sin `WA_TOKEN`/`WA_PHONE_NUMBER_ID` el bot no envía nada; sin `WA_APP_SECRET` rechaza todos los POST.

Flujo:
1. El cliente escribe cualquier cosa → saludo con 3 botones de respuesta (*Agendar cita*, *Ver ubicaciones*, *Necesito ayuda*). La API no permite mezclar un botón de enlace con botones de respuesta fuera de plantillas, así que se eligió la burbuja con 3 botones (igual al video); al tocar *Agendar cita* llega un mensaje con botón de enlace a `/reservar?tel=+56…&nombre=…` (la reserva queda con ese WhatsApp).
2. *Ver ubicaciones* → dirección + enlace de Google Maps. *Necesito ayuda* → aviso al cliente, correo al dueño, bot en pausa 2 h en ese chat.
3. Reserva cuyo teléfono coincide con un chat → "Listo <Nombre>, tu reserva quedó agendada…" + botón *✅ Confirmado* (id `bm_confirm:<código>`).
4. *✅ Confirmado* (solo desde el número de la reserva) → `bm_bookings.wa_confirmed_at` + imagen `/api/card/<código>.png` con texto.

Solo se envía dentro de la ventana de 24 h (último mensaje del cliente); fuera de ella se omite y queda en `bm_wa_events` (sin plantillas por ahora).

Prueba local: `scripts/whatsapp-test/mock_graph.py` (Graph falso) + `test_bot.py` contra `next start` con `WA_GRAPH_BASE=http://127.0.0.1:3999`.
