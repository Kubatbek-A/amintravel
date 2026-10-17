#!/usr/bin/env bash
# Makes or updates the checks of the external monitor (Healthchecks.io; stage 6, part 2), once by
# hand, after the owner put the project's API key into /opt/amin/.env (MONITOR_API_KEY):
#   cd /opt/amin && bash monitor-setup.sh
# Nine checks by their slug — what pings each and how long it may stay silent (period and grace, in
# seconds) before Healthchecks.io tells the owner by every integration of the project (mail,
# Telegram: channels "*"). A check that exists is updated (unique: its name). The key goes to curl
# on its standard input (-K -), never on a command line; the output is the slugs and HTTP codes.
set -euo pipefail
cd "$(dirname "$0")"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
API=https://healthchecks.io/api/v3
if [ -z "${MONITOR_API_KEY:-}" ]; then
  echo "monitor-setup: MONITOR_API_KEY is not set in .env" >&2
  exit 1
fi
if ! [[ $MONITOR_API_KEY =~ ^[A-Za-z0-9_-]{8,64}$ ]]; then
  echo "monitor-setup: MONITOR_API_KEY is not an API key (letters, digits, - and _)" >&2
  exit 1
fi

# slug, period, grace. The worker pings amin-heartbeat every minute and each area of its alerts at
# least every 10 minutes (at once when it changes); the backups ping theirs after each run (every
# night; the restore check every Sunday).
CHECKS='amin-heartbeat 60 300
amin-whatsapp 86400 3600
amin-openai 86400 3600
amin-suppliers 86400 3600
amin-queue 86400 3600
amin-disk 86400 3600
amin-public 86400 3600
amin-backup 86400 7200
amin-backup-check 604800 14400'

failed=0
while read -r slug timeout grace; do
  body=$(printf '{"name":"%s","slug":"%s","timeout":%s,"grace":%s,"channels":"*","unique":["name"]}' \
    "$slug" "$slug" "$timeout" "$grace")
  code=$(printf 'header = "X-Api-Key: %s"\n' "$MONITOR_API_KEY" |
    curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST \
      -H 'Content-Type: application/json' --data-raw "$body" -K - "$API/checks/" 2>/dev/null || true)
  case $code in
  200 | 201) echo "$slug: ok (HTTP $code)" ;;
  *)
    echo "$slug: FAILED (HTTP ${code:-none})"
    failed=1
    ;;
  esac
done <<<"$CHECKS"
exit "$failed"
