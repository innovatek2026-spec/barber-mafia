# Barber Mafia Admin (Android)

App Android del dueño de la plataforma: abre el panel `/super` (todas las barberías, plan, pagado hasta,
último pago, MRR, cobrado 30 días / este mes / histórico; cambiar estado, extender prueba, registrar transferencia).

- Paquete: `cl.barbermafia.superadmin` · nombre: **Barber Mafia Admin** · ícono: corona naranja sobre gráfico de barras.
- Es una envoltura (Capacitor 7) que carga el sitio directamente: la sesión es la misma cookie del sitio y se
  guarda entre aperturas. Sin push.
- **Dirección del servidor: una sola constante**, `serverBase` en `admin.config.json`
  (hoy la preview `https://barber-mafia-saas.vercel.app`; para producción cambiar a `https://barber-mafia.vercel.app`
  y subir `version`/`versionCode`). `npm run config` regenera `capacitor.config.json` y `www/config.js`.
  Para una sola compilación: input `server_url` del workflow (env `BM_SERVER_URL`).
- Dentro de la app solo navega el host del servidor. `mailto:`, `tel:`, `wa.me`, Mercado Pago y cualquier otro sitio
  se abren fuera (app correspondiente o navegador).
- Botón atrás: vuelve en el historial; en la primera pantalla cierra la app (comportamiento de @capacitor/app).
- Deslizar hacia abajo en `/super` actualiza los datos (también botón ↻). Sin internet aparece `www/error.html` con «Reintentar».

## Ingresar
Abre la app → «Ingresar» → `/admin?volver=super` → correo `cristian.chavarria26@gmail.com` → código de 6 dígitos por
correo (o la contraseña de la barbería 1, si tiene) → vuelve sola a `/super`.

## Compilar
GitHub Actions `.github/workflows/android-admin.yml` (artefacto `BarberMafia-Admin-APK`, APK debug firmado con la
llave de depuración). Local: `npm ci && npm run android:add && npx cap sync android && cd android && ./gradlew assembleDebug`.
