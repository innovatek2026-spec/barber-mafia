# Barber Mafia Admin (Android)

App Android del dueño de la plataforma: abre el panel `/super` (todas las barberías, plan, pagado hasta,
último pago, MRR, cobrado 30 días / este mes / histórico; cambiar estado, extender prueba, registrar transferencia).

- Paquete: `cl.barbermafia.superadmin` · nombre: **Barber Mafia Admin** · ícono: corona naranja sobre gráfico de barras.
- Es una envoltura (Capacitor 7) que carga el sitio directamente: la sesión es la misma cookie del sitio y se
  guarda entre aperturas.
- **Push «Nueva barbería 💈»** (desde 1.1): al abrir `/super` dentro de la app se crea el canal Android `nuevas_barberias`
  (importancia alta, sonido `res/raw/venta.ogg`), se pide permiso y el token FCM se guarda en el servidor
  (`/api/super` › registerDevice, solo con sesión de super-admin). Cada registro de barbería envía el aviso.
  **Desde 1.3**: sonido propio de **moneda** (`res/raw/moneda.ogg`, sintetizado desde cero por
  `scripts/make-moneda-sound.py`, sin muestras de terceros), distinto del «venta» de la app de barberos, en el canal nuevo
  `nuevas_barberias_moneda` (importancia alta; lo crea MainActivity al abrir y es el canal por defecto de Firebase). La 1.2
  sigue sonando con «venta» en `nuevas_barberias` hasta actualizarse. El aviso lleva la **foto de la barbería**
  (su logo; si no tiene, la foto de su página = primera foto de barbero; si nada, el ícono de la app).
  Solo si el APK se compiló con un google-services.json que incluya `cl.barbermafia.superadmin` (la app lo anuncia
  con `BMPush/1` en el user agent).
- **Dirección del servidor: una sola constante**, `serverBase` en `admin.config.json`
  (desde 1.2 producción `https://barber-mafia.vercel.app`; para probar la preview usar `https://barber-mafia-saas.vercel.app`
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
GitHub Actions `.github/workflows/android-admin.yml` (artefacto `BarberMafia-Admin-APK`). Entradas opcionales:
`server_url`, `google_services_url` (o secret `ADMIN_GOOGLE_SERVICES_JSON`) y `signing_url` (o secret
`ADMIN_SIGNING_JSON` = JSON `{"p12": "<base64>", "password": "..."}`). **Firma**: con la llave estable
(CN=Barber Mafia Admin, SHA-256 94:99:6E:37:…:97:69) cada APK nuevo se instala como actualización del anterior.
Sin ella Gradle usa una llave de depuración nueva en cada ejecución y Android rechaza la actualización. La 1.0 se firmó
así (llave perdida): pasar de 1.0 a 1.1 exige desinstalar una vez; desde 1.1 las actualizaciones son en el lugar. Local: `npm ci && npm run android:add && npx cap sync android && cd android && ./gradlew assembleDebug`.
