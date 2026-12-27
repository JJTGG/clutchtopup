#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
mode="${1:-http}"
case "$mode" in http|browser) ;; *) echo "Unknown test mode: $mode" >&2; exit 2 ;; esac
# Ports must be free; refuse existing listeners rather than inadvertently using them.
python - <<'PY'
import socket
for port in (49101,49102):
    with socket.socket() as s:
        s.bind(("127.0.0.1",port))
PY
# No local .env file, real tokens, network destinations, or inherited payment flags.
for f in .env .env.local .env.production .env.production.local; do
  if [[ -e "$f" ]]; then echo "Remove real environment files from this isolated test checkout." >&2; exit 1; fi
done
local_env=(env -i "PATH=$PATH" "HOME=$HOME" NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:49101 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=synthetic-local-public SUPABASE_SERVICE_ROLE_KEY=synthetic-local-service APP_URL=http://127.0.0.1:49102 CTU_PAYMENT_INITIALIZATION_ENABLED=false CTU_PAYMENT_CONFIRMATION_ENABLED=false)
"${local_env[@]}" node node_modules/next/dist/bin/next build
"${local_env[@]}" node tests/browser/local-backend.mjs > /tmp/ctu-local-backend.log 2>&1 &
backend=$!
"${local_env[@]}" node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 49102 > /tmp/ctu-local-app.log 2>&1 &
app=$!
trap 'kill "$backend" "$app" 2>/dev/null || true; wait "$backend" "$app" 2>/dev/null || true' EXIT
ready=false
for i in $(seq 1 30); do
  if curl --noproxy '*' -fsS http://127.0.0.1:49101/fixture/counts >/dev/null 2>&1 && curl --noproxy '*' -fsS http://127.0.0.1:49102/auth/login >/dev/null 2>&1; then ready=true; break; fi
  if ! kill -0 "$backend" "$app" 2>/dev/null; then exit 1; fi
  sleep 1
done
if [[ "$ready" != true ]]; then echo "Local fixture did not become ready" >&2; exit 1; fi
if [[ "$mode" == "browser" ]]; then
  "${local_env[@]}" "CHROMIUM_PATH=${CHROMIUM_PATH:-}" "CTU_UI_SCREENSHOT_DIR=${CTU_UI_SCREENSHOT_DIR:-}" python tests/browser/smoke.py
else
  "${local_env[@]}" python tests/browser/http-smoke.py
fi
