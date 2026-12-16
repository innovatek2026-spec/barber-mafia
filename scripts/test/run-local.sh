#!/usr/bin/env bash
# Full local run: fresh PGlite database seeded like today's production (old single-shop app), a fake
# WhatsApp Graph API, `next start` on :3100, then the isolation/smoke test. Needs `npm run build` first.
set -euo pipefail
cd "$(dirname "$0")/../.."
PGPORT=${PGPORT:-54331}; APPPORT=${APPPORT:-3100}; WAPORT=${WAPORT:-3999}; MPPORT=${MPPORT:-3998}
TMP=$(mktemp -d)
export MAIL_OUTBOX="$TMP/outbox.jsonl"; export CRON_SECRET=local-cron-secret
touch "$MAIL_OUTBOX"
export DATABASE_URL="postgres://postgres:postgres@127.0.0.1:${PGPORT}/postgres"
export SUPER_PASSWORD=${SUPER_PASSWORD:-demo-password-123}
cleanup() {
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
# 2. The legacy central bot code, still kept behind WA_BOT_ENABLED=1 (default off).
echo "— legacy WhatsApp bot behind WA_BOT_ENABLED=1 (simulated webhooks)"
start_app 1
NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost python3 scripts/whatsapp-test/test_bot.py "http://127.0.0.1:${APPPORT}" "$TMP/sent.jsonl" "$DATABASE_URL" test || { echo "--- app log"; tail -60 "$TMP/app.log"; exit 1; }
