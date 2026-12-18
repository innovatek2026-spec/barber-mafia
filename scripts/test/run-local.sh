#!/usr/bin/env bash
# Full local run: fresh PGlite database seeded like today's production (old single-shop app), a fake
# WhatsApp Graph API, `next start` on :3100, then the isolation/smoke test. Needs `npm run build` first.
set -euo pipefail
cd "$(dirname "$0")/../.."
PGPORT=${PGPORT:-54331}; APPPORT=${APPPORT:-3100}; WAPORT=${WAPORT:-3999}; MPPORT=${MPPORT:-3998}
TMP=$(mktemp -d)
export MAIL_OUTBOX="$TMP/outbox.jsonl"; export CRON_SECRET=local-cron-secret
# "Eliminar local" of Beauty Mafia: the app calls a fake Beauty Mafia (started by beauty-delete-test.mjs) with this secret.
BEAUTYMOCKPORT=${BEAUTYMOCKPORT:-3994}; export PLATFORM_ADMIN_SECRET=local-platform-admin-secret-0123456789abcdef BEAUTY_API_URL="http://127.0.0.1:${BEAUTYMOCKPORT}"
touch "$MAIL_OUTBOX"
export DATABASE_URL="postgres://postgres:postgres@127.0.0.1:${PGPORT}/postgres"
export SUPER_PASSWORD=${SUPER_PASSWORD:-demo-password-123}
cleanup() {
  rm -f "$TMP/wallet-key.pem"
  kill $(jobs -p) 2>/dev/null || true
  ps -eo pid,args | grep -E "next-server|next start -p ${APPPORT}" | grep -v grep | awk '{print $1}' | xargs -r kill 2>/dev/null || true
}
trap cleanup EXIT
node scripts/test/pglite-server.mjs "$PGPORT" > "$TMP/pg.log" 2>&1 &
for i in $(seq 1 30); do (echo > /dev/tcp/127.0.0.1/$PGPORT) 2>/dev/null && break; sleep 1; done
node scripts/test/seed-legacy.mjs
python3 scripts/whatsapp-test/mock_graph.py "$WAPORT" "$TMP/sent.jsonl" > /dev/null 2>&1 &
# Fake Mercado Pago for the shops' own accounts (deposits). The platform's billing stays off (no MP_ACCESS_TOKEN).
node scripts/test/mock-mp.mjs "$MPPORT" > "$TMP/mp.log" 2>&1 &
# Fake Google OAuth + Wallet API, with a throwaway service-account key made for this run only.
WALLETPORT=${WALLETPORT:-3997}; WALLET_ISSUER=3388000000000000001
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$TMP/wallet-key.pem" 2>/dev/null
openssl pkey -in "$TMP/wallet-key.pem" -pubout -out "$TMP/wallet-pub.pem"
node scripts/test/mock-wallet.mjs "$WALLETPORT" "$TMP/wallet-pub.pem" "$WALLET_ISSUER" > "$TMP/wallet.log" 2>&1 &
export GOOGLE_WALLET_ISSUER_ID="$WALLET_ISSUER" GOOGLE_WALLET_API_BASE="http://127.0.0.1:${WALLETPORT}/walletobjects/v1" GOOGLE_OAUTH_TOKEN_URL="http://127.0.0.1:${WALLETPORT}/token"
export GOOGLE_WALLET_SERVICE_ACCOUNT="$(node -e 'console.log(JSON.stringify({type:"service_account",client_email:"wallet-test@local.iam.gserviceaccount.com",private_key:require("fs").readFileSync(process.argv[1],"utf8")}))' "$TMP/wallet-key.pem")"
# Fake Firebase (OAuth + FCM HTTP v1) with a throwaway service-account key: platform owner's "Nueva barbería" push.
FCMPORT=${FCMPORT:-3996}; export FCM_LOG="$TMP/fcm.jsonl"; touch "$FCM_LOG"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$TMP/fcm-key.pem" 2>/dev/null
node scripts/test/mock-fcm.mjs "$FCMPORT" "$FCM_LOG" > "$TMP/fcm.log" 2>&1 &
export FCM_API_BASE="http://127.0.0.1:${FCMPORT}" FCM_TOKEN_URL="http://127.0.0.1:${FCMPORT}/token"
export FIREBASE_SERVICE_ACCOUNT="$(node -e 'console.log(JSON.stringify({type:"service_account",project_id:"bm-local-test",client_email:"fcm-test@local.iam.gserviceaccount.com",private_key:require("fs").readFileSync(process.argv[1],"utf8")}))' "$TMP/fcm-key.pem")"
rm -f "$TMP/fcm-key.pem"
# The app, with the Meta credentials present (like the Vercel preview) and the central bot switch given as $1.
start_app() {
  ps -eo pid,args | grep -E "next-server|next start -p ${APPPORT}" | grep -v grep | awk '{print $1}' | xargs -r kill 2>/dev/null || true
  sleep 1
  WA_BOT_ENABLED="$1" SITE_URL="http://127.0.0.1:${APPPORT}" SESSION_SECRET=local-test-secret WA_TOKEN=test-token WA_VERIFY_TOKEN=test-verify-123 WA_PHONE_NUMBER_ID=111222333 WA_APP_SECRET=test WA_GRAPH_BASE="http://127.0.0.1:${WAPORT}" MP_API_BASE="http://127.0.0.1:${MPPORT}" BILLING_CHECK_MS=0 \
    npx next start -p "$APPPORT" >> "$TMP/app.log" 2>&1 &
  for i in $(seq 1 40); do curl -sf "http://127.0.0.1:${APPPORT}/api/health" > /dev/null && break; sleep 1; done
}
# 1. The SaaS as deployed: no central bot (each shop/barber confirms from their own WhatsApp).
start_app ""
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" CRON_SECRET="$CRON_SECRET" SUPER_EMAIL=cristian.chavarria26@gmail.com WA_SENT="$TMP/sent.jsonl" node scripts/test/isolation-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Caja, productos, clientes que no vuelven, sellos, /cita, abono (mock Mercado Pago), planes Individual.
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" MP_MOCK="http://127.0.0.1:${MPPORT}" node scripts/test/mejoras2-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Google Wallet loyalty pass (fake Wallet API): class per shop, object per client, updates, isolation.
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" WALLET_MOCK="http://127.0.0.1:${WALLETPORT}" WALLET_PUBKEY="$TMP/wallet-pub.pem" WALLET_ISSUER="$WALLET_ISSUER" node scripts/test/wallet-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Clientes (registry, CSV, isolation) + "Avisar en su Wallet" (fake Wallet API: addMessage, 24 h cap, failures).
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" WALLET_MOCK="http://127.0.0.1:${WALLETPORT}" node scripts/test/clientes-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Sello verificado con código (fake Graph API for the WhatsApp send) + agenda sin realizadas (view only).
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" WA_SENT="$TMP/sent.jsonl" node scripts/test/sello-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Biblioteca de clips de referencia: default by name, static files, per-service choice through /api/admin.
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" node scripts/test/clips-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Colores y logo por barbería: contrast rules, palettes, saving, public pages/panels, logo upload, Wallet.
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" WALLET_MOCK="http://127.0.0.1:${WALLETPORT}" node scripts/test/tema-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Super-admin: "Nueva barbería 💈" push (fake FCM), "Eliminar barbería", owner card "Solicita la app para tus barberos".
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" FCM_LOG="$FCM_LOG" SUPER_EMAIL=cristian.chavarria26@gmail.com SUPER_PASSWORD="$SUPER_PASSWORD" node scripts/test/super-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Servicios por barbero: pending/approve flow, per-barber prices and durations in booking, caja, abono; isolation; compat.
BASE="http://127.0.0.1:${APPPORT}" MAIL_OUTBOX="$MAIL_OUTBOX" node scripts/test/servicios-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# Beauty Mafia's locales in /super (read only from a local copy of its bty_saas schema) + "Nuevo local en Beauty Mafia" push (fake FCM).
BASE="http://127.0.0.1:${APPPORT}" FCM_LOG="$FCM_LOG" CRON_SECRET="$CRON_SECRET" SUPER_EMAIL=cristian.chavarria26@gmail.com SUPER_PASSWORD="$SUPER_PASSWORD" node scripts/test/beauty-super-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# "Eliminar local" of Beauty Mafia from /super (through a fake Beauty Mafia /api/platform/shops + shared secret).
BASE="http://127.0.0.1:${APPPORT}" SUPER_EMAIL=cristian.chavarria26@gmail.com SUPER_PASSWORD="$SUPER_PASSWORD" BEAUTY_MOCK_PORT="$BEAUTYMOCKPORT" node scripts/test/beauty-delete-test.mjs || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
# 2. The legacy central bot code, still kept behind WA_BOT_ENABLED=1 (default off).
echo "— legacy WhatsApp bot behind WA_BOT_ENABLED=1 (simulated webhooks)"
start_app 1
NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost python3 scripts/whatsapp-test/test_bot.py "http://127.0.0.1:${APPPORT}" "$TMP/sent.jsonl" "$DATABASE_URL" test || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
