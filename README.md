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
