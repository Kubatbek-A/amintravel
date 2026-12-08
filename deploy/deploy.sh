#!/usr/bin/env bash
# Deploys one release on the server:  deploy.sh <application image> [<caddy image>]
#
# The workflow uploads the release's compose.yaml, caddy/Caddyfile, deploy.sh and the backup
# scripts (backup-lib.sh, backup.sh, backup-check.sh) into
# /opt/amin/incoming/ and runs incoming/deploy.sh with both images by digest
# (name:tag@sha256:…): the exact images it built, whatever the tag in the registry points to now.
# Such an image is pulled by its digest and tagged name:tag here; from then on the script, .env,
# cleanup and manual rollbacks use the tag. By hand (a manual rollback) it is
# /opt/amin/deploy.sh <name:tag of an image that is already on the server>; a plain name:tag is
# pulled only when it is missing.
#
#   1. one deploy at a time (a lock); a dropped SSH session does not stop it (hang-ups and broken
#      pipes are ignored, everything goes to deploy.log too);
#   2. takes the uploaded files in, keeping the current ones (put back however the deploy fails);
#      checks the Caddyfile;
#   3. pulls the images it does not have yet (by digest when given one);
#   4. waits up to 15 minutes for a nightly backup or restore check that runs (backup.sh and
#      backup-check.sh share .backup.lock with it: the migrations never wait for their pg_dump);
#      backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);
#   5. runs the migrations with the new image;
#   6. starts the new web and worker next to the running ones, under the same runtime as the stack
#      (read-only, no capabilities, the same limits of memory), and waits until both are healthy —
#      a release that cannot start or exits is refused here at once: its files are put back and the
#      running release keeps serving (the candidate's worker took no jobs and wrote no schedules:
#      AMIN_RELEASE_CHECK);
#   7. switches web and worker to the new image and waits for their health checks; if that fails,
#      switches back to the previous image and files;
#   8. records the images (and the Caddyfile's hash) in .env, writes the crontab of the nightly
#      backup and the weekly restore check (backup.sh install-cron), recreates Caddy when its
#      configuration changed, removes old images of the application and of Caddy (the new and the
#      previous one of each stay, for a manual rollback; by id, never `prune`);
#   9. once WAHA's keys are in .env (WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY, WAHA_DB_PASSWORD): the
#      passwords of WAHA's disabled dashboard and Swagger, made once into .env (unset, WAHA makes
#      up its own and prints them in its log); the PostgreSQL role `waha` (step 4, before the
#      backup) and the `waha` service (profile `whatsapp`) — started or recreated when its
#      configuration changed, and waited for until its HTTP server answers (its health check); a
#      WAHA that does not start does not undo the release (code 4);
#  10. the browser of the night of the photos of Booking.com (the service `browser`, stage 10, part
#      70): started or recreated when its image or configuration changed — its image pulled the first
#      time — and waited for until it takes a connection; one that does not start is a line of the
#      log and nothing more: the release serves (code 0), the night finds no browser and says so.
#
# Every step that could hang has a time limit (stage 6, part 3; PULL_TIMEOUT, DB_TIMEOUT,
# BACKUP_TIMEOUT, MIGRATE_TIMEOUT, CANDIDATE_TIMEOUT, SWITCH_TIMEOUT, WAHA_TIMEOUT,
# BROWSER_TIMEOUT): a hung step
# ends the deploy like any other failure, and with it .deploy.lock and .backup.lock — the next
# deploy and the nightly backup are not kept waiting for good. A pg_dump or migrations stopped so
# are ended inside the database too (stop_backends).
#
# Migrations only ever add (README, «Сервер и деплой»): the previous release keeps working on the
# new schema, so a refused or rolled-back release needs no database rollback.
#
# Exit code 0: the new release serves; 75: another deploy is running; 3: the new release serves
# but Caddy did not start with the new configuration (see deploy.log); 4: the new release serves but
# WAHA did not start or did not become healthy; anything else: the previous release still serves
# with its own files (or, on the very first deploy, nothing was started).
set -euo pipefail
cd "$(dirname "$0")"
# The workflow runs the uploaded script from incoming/; the application directory is its parent.
# Only that run takes the uploaded files in; a run by hand works with the files in place.
FROM_INCOMING=0
if [ "$(basename "$PWD")" = incoming ]; then
  cd ..
  FROM_INCOMING=1
fi

NEW_IMAGE=${1:?usage: deploy.sh <app image name:tag[@sha256:digest]> [<caddy image, the same>]}
NEW_CADDY_IMAGE=${2:-}
PROJECT=${COMPOSE_PROJECT_NAME:-amin}
NETWORK="${PROJECT}_default"
# Tests shorten these; on the server the defaults apply. Seconds.
CANDIDATE_TIMEOUT=${CANDIDATE_TIMEOUT:-90}
SWITCH_TIMEOUT=${SWITCH_TIMEOUT:-120}
PULL_TIMEOUT=${PULL_TIMEOUT:-900}
DB_TIMEOUT=${DB_TIMEOUT:-120}
BACKUP_TIMEOUT=${BACKUP_TIMEOUT:-900}
MIGRATE_TIMEOUT=${MIGRATE_TIMEOUT:-600}
WAHA_TIMEOUT=${WAHA_TIMEOUT:-180}
# The browser's start: its image of ~1 GB may have to be pulled first (PULL_TIMEOUT more for that).
BROWSER_TIMEOUT=${BROWSER_TIMEOUT:-300}
# The new web and worker are checked under the memory compose.yaml gives the running ones: its
# mem_limit and the heap of V8 of its command (a test keeps the two in step).
WEB_MEMORY=512m
WEB_HEAP_MB=256
WORKER_MEMORY=768m
WORKER_HEAP_MB=512
BACKUPS_KEPT=7
RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh backup-lib.sh backup.sh backup-check.sh monitor-setup.sh)

exec 9>.deploy.lock
flock -n 9 || { echo "deploy: another deploy is running" >&2; exit 75; }
trap '' HUP PIPE
# Only the newest 5000 lines are kept; trimmed before this run starts writing to the file.
if [ -f deploy.log ]; then
  tail -n 5000 deploy.log >deploy.log.new && mv -f deploy.log.new deploy.log
fi
# tee -p: keeps writing deploy.log when the SSH side of the pipe goes away.
exec > >(tee -p -a deploy.log) 2>&1

log() { printf '%s deploy: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

set_env() { # set_env KEY VALUE: rewrites one line of .env
  if grep -q "^$1=" .env; then
    sed -i "s|^$1=.*|$1=$2|" .env
  else
    printf '%s=%s\n' "$1" "$2" >>.env
  fi
}

set -a
# shellcheck disable=SC1091
. ./.env
set +a
PREVIOUS_IMAGE=${APP_IMAGE:-}
PREVIOUS_CADDY_IMAGE=${CADDY_IMAGE:-}
CADDY_IMAGE=${NEW_CADDY_IMAGE:-${CADDY_IMAGE:?CADDY_IMAGE is not set in .env and not given}}
export CADDY_IMAGE

compose() { APP_IMAGE=$1 docker compose -p "$PROJECT" --env-file .env "${@:2}"; }
# bounded SECONDS IMAGE ARGS…: `compose IMAGE ARGS…`, stopped after SECONDS and killed 30 s later.
# --foreground: a run by hand from a terminal is not stopped by the terminal. A command stopped
# this way (exec, run) may go on inside its container: stop_backends ends what it left in the
# database.
bounded() { APP_IMAGE=$2 timeout --foreground -k 30 "$1" docker compose -p "$PROJECT" --env-file .env "${@:3}"; }
# stop_backends NAME: ends the sessions of the database whose application_name is NAME — what a
# pg_dump or the migrations stopped by their time limit left running, with their locks.
stop_backends() {
  bounded 30 "$NEW_IMAGE" exec -T db psql -q -U amin -d postgres -v ON_ERROR_STOP=1 -c \
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = '$1'" \
    >/dev/null 2>&1 || true
}

# WhatsApp (WAHA) runs once its three values are in .env, and then all three must be: WAHA without
# its database role would not keep the linked number, web without the webhook key refuses every
# webhook. The role's password goes into a connection URL: letters and digits only.
WHATSAPP=0
if [ -n "${WAHA_API_KEY:-}${WAHA_WEBHOOK_HMAC_KEY:-}${WAHA_DB_PASSWORD:-}" ]; then
  WHATSAPP=1
fi

candidate_env=$(mktemp)
chmod 600 "$candidate_env"
remove_candidates() {
  # Gracefully: a job the candidate worker took is finished or handed back, not left hanging.
  docker stop --time 20 "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
  docker rm "${PROJECT}-candidate-web" "${PROJECT}-candidate-worker" >/dev/null 2>&1 || true
}
# Set once the new release serves: until then, however the script ends, the files are put back.
accepted=0
files_saved=0
cleanup() {
  remove_candidates
  rm -f "$candidate_env"
  if [ "$accepted" = 0 ] && [ "$files_saved" = 1 ]; then restore_files; fi
  if [ "$FROM_INCOMING" = 1 ]; then rm -rf incoming; fi
}
trap cleanup EXIT

# --- release files ------------------------------------------------------------------------------
mkdir -p previous caddy
rm -f previous/*
for file in "${RELEASE_FILES[@]}"; do
  if [ -f "$file" ]; then cp -p "$file" "previous/${file//\//_}"; fi
done
files_saved=1
restore_files() {
  # Copy, then rename, as when they were taken in: a backup.sh that waits for .backup.lock reads on
  # in the file it opened, not in one rewritten under it.
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\//_}" ]; then
      cp -p "previous/${file//\//_}" "$file.new"
      mv -f "$file.new" "$file"
    fi
  done
}
if [ "$FROM_INCOMING" = 1 ]; then
  log "taking in the release files"
  for file in "${RELEASE_FILES[@]}"; do
    mkdir -p "$(dirname "$file")"
    # Copy, then rename: a reader never sees half a file (bash keeps reading the old deploy.sh).
    cp "incoming/$file" "$file.new" || exit 1
    mv -f "$file.new" "$file"
  done
fi
refuse() {
  log "REFUSED: $*; the running release stays"
  restore_files
  exit 1
}
# A nightly backup or restore check and this deploy never run together: the migrations would wait
# for the backup's pg_dump and give up after 10 s. Held until the deploy ends,
# and no line of .env is rewritten while a backup appends its password.
exec 7>.backup.lock
flock -w 900 7 || refuse "a backup or restore check is still running after 15 minutes"
# The status of the backups the worker reads (stage 6, part 2): status/ is mounted into it
# read-only. Made here, before the stack starts — Docker would make a missing one as root, and
# backup.sh could not write it — and filled from backups/status.json until the next backup.
mkdir -p status
chmod 755 status
if [ ! -f status/backups.json ] && [ -f backups/status.json ]; then
  cp backups/status.json status/backups.json.new
  chmod 644 status/backups.json.new
  mv -f status/backups.json.new status/backups.json
fi

if [ "$WHATSAPP" = 1 ]; then
  [ -n "${WAHA_API_KEY:-}" ] && [ -n "${WAHA_WEBHOOK_HMAC_KEY:-}" ] && [ -n "${WAHA_DB_PASSWORD:-}" ] ||
    refuse "WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY and WAHA_DB_PASSWORD go together in .env"
  [[ $WAHA_DB_PASSWORD =~ ^[A-Za-z0-9]{24,}$ ]] ||
    refuse "WAHA_DB_PASSWORD must be at least 24 letters and digits"
  # WAHA makes up the passwords of its dashboard and Swagger when they are not set, and prints them
  # in its log at every start, though both are disabled (seen 2026-10-11): each is made here once —
  # letters and digits — and written to .env; never shown. One already there is kept.
  for name in WAHA_DASHBOARD_PASSWORD WHATSAPP_SWAGGER_PASSWORD; do
    if [ -z "${!name:-}" ]; then
      value=$(openssl rand -hex 24)
      set_env "$name" "$value"
      export "$name=$value"
    fi
    [[ ${!name} =~ ^[A-Za-z0-9]{24,}$ ]] || refuse "$name must be at least 24 letters and digits"
  done
fi

# --- images -------------------------------------------------------------------------------------
pull_if_missing() {
  if ! docker image inspect "$1" >/dev/null 2>&1; then
    log "pulling $1"
    timeout --foreground -k 30 "$PULL_TIMEOUT" docker pull --quiet "$1" >/dev/null ||
      refuse "$1 could not be pulled: an error, or longer than ${PULL_TIMEOUT}s"
  fi
}
# use_image REF: name:tag@sha256:… is pulled by that digest (a tag in the registry can be moved,
# the digest names the image that was built) and tagged name:tag here; a plain name:tag is used
# as it is. Either way the rest of the script works with name:tag.
use_image() {
  pull_if_missing "$1"
  if [[ $1 == *@* ]]; then docker tag "$1" "${1%@*}"; fi
}
# remove_old_images REPOSITORY KEEP…: removes every image of REPOSITORY — tagged or not: the tag
# of Caddy stays the same from build to build, so the image it replaced loses it — but those KEEP
# names (a name:tag or an id each; one that names no image keeps nothing). By id, in one list,
# never `prune`: nothing else on the server is touched, and an image a container still uses stays
# (Docker refuses to remove it; the deploy goes on).
remove_old_images() {
  local repository=$1 keep=() ref id
  shift
  for ref in "$@"; do
    if [ -n "$ref" ] && id=$(docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null); then
      keep+=("$id")
    fi
  done
  docker image ls --no-trunc --format '{{.ID}}' "$repository" | sort -u |
    while read -r id; do
      case " ${keep[*]} " in
        *" $id "*) ;;
        *) printf '%s\n' "$id" ;;
      esac
    done | xargs -r docker image rm >/dev/null 2>&1 || true
}

use_image "$NEW_IMAGE"
NEW_IMAGE=${NEW_IMAGE%@*}
# The Caddy image that serves now, by its id: the new one takes its tag over just below (stage 6,
# part 5: it stays as the previous one, as the application's does).
PREVIOUS_CADDY_ID=$(docker image inspect --format '{{.Id}}' "${PREVIOUS_CADDY_IMAGE%@*}" 2>/dev/null || true)
use_image "$CADDY_IMAGE"
CADDY_IMAGE=${CADDY_IMAGE%@*}

log "checking the Caddy configuration"
if ! validation=$(docker run --rm -e DOMAIN="$DOMAIN" -v "$PWD/caddy:/etc/caddy:ro" "$CADDY_IMAGE" \
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1); then
  printf '%s\n' "$validation" | tail -n 5
  refuse "caddy/Caddyfile is not valid"
fi
CADDY_CONFIG_SHA=$(sha256sum caddy/Caddyfile | cut -c1-16)
export CADDY_CONFIG_SHA

# --- database -----------------------------------------------------------------------------------
log "starting the database"
# Never recreated by a deploy: a change to the db service is applied by hand (README).
compose "$NEW_IMAGE" up -d --no-recreate --wait --wait-timeout "$DB_TIMEOUT" db ||
  refuse "the database did not become healthy within ${DB_TIMEOUT}s"

if [ "$WHATSAPP" = 1 ]; then
  # WAHA keeps its session in databases it creates itself (one per session): a role of its own that
  # may create databases, not a superuser, with a limit of connections. The password comes from .env
  # through psql's standard input, never on a command line; an error prints no statement text and the
  # server does not log it (terse verbosity, log_min_error_statement = panic), so the password stays
  # out of deploy.log and the database log.
  log "ensuring the database role of WAHA"
  printf '\\set pw %s\n%s\n' "$WAHA_DB_PASSWORD" "
\\set VERBOSITY terse
SET log_min_error_statement = panic;
SELECT format('CREATE ROLE waha LOGIN CREATEDB NOSUPERUSER CONNECTION LIMIT 40 PASSWORD %L', :'pw')
  WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'waha') \\gexec
SELECT format('ALTER ROLE waha LOGIN CREATEDB NOSUPERUSER CONNECTION LIMIT 40 PASSWORD %L', :'pw') \\gexec" |
    bounded "$DB_TIMEOUT" "$NEW_IMAGE" exec -T db psql -q -U amin -d amin -v ON_ERROR_STOP=1 >/dev/null ||
    refuse "the database role of WAHA could not be ensured"
fi

if [ -n "$PREVIOUS_IMAGE" ]; then
  mkdir -p backups
  # Left over by a deploy that was killed during its backup.
  rm -f backups/*.partial
  # Newest first; room for two more copies of the size of the newest is required.
  # shellcheck disable=SC2012
  last=$(ls -1t backups/before-*.dump 2>/dev/null | head -n 1 || true)
  if [ -n "$last" ]; then
    needed_kb=$(($(du -k "$last" | cut -f1) * 2))
    free_kb=$(df -Pk backups | awk 'NR == 2 { print $4 }')
    [ "$free_kb" -ge "$needed_kb" ] || refuse "not enough disk space for a database backup"
  fi
  backup="backups/before-$(date -u +%Y%m%dT%H%M%SZ).dump"
  log "backing up the database to $backup"
  # A lock somebody holds is waited for a minute at most; the dump as a whole, BACKUP_TIMEOUT. Its
  # session is named, so one left running by the time limit can be ended.
  if ! bounded "$BACKUP_TIMEOUT" "$NEW_IMAGE" exec -T db pg_dump -U amin --format=custom --lock-wait-timeout=60s \
    -d 'dbname=amin application_name=amin-deploy-backup' >"$backup.partial"; then
    stop_backends amin-deploy-backup
    rm -f "$backup.partial"
    refuse "the database backup failed or took longer than ${BACKUP_TIMEOUT}s"
  fi
  mv "$backup.partial" "$backup"
  # The names are ours (no spaces); everything after the newest $BACKUPS_KEPT goes.
  # shellcheck disable=SC2012
  ls -1t backups/before-*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f
fi

log "migrating with $NEW_IMAGE"
# A container of its own name, so one the time limit leaves behind is removed; the migrations run
# in one transaction, which a session ended midway rolls back.
docker rm -f "${PROJECT}-migrate-run" >/dev/null 2>&1 || true
if ! bounded "$MIGRATE_TIMEOUT" "$NEW_IMAGE" run -T --rm --no-deps --name "${PROJECT}-migrate-run" migrate; then
  docker rm -f "${PROJECT}-migrate-run" >/dev/null 2>&1 || true
  stop_backends amin-migrate
  refuse "the migrations failed or took longer than ${MIGRATE_TIMEOUT}s"
fi

# --- the new release next to the running one ----------------------------------------------------
log "checking the new release before it serves"
printf 'DATABASE_URL=postgres://amin:%s@db:5432/amin\n' "$POSTGRES_PASSWORD" >"$candidate_env"
remove_candidates
# The stack's own runtime (compose.yaml, x-app): a release that cannot run under it is refused here,
# not rolled back after the switch. AMIN_RELEASE_CHECK=1: the candidate knows it is a pre-switch
# check; its worker starts the queue but takes no jobs and writes no schedules, so the running
# release keeps doing the work meanwhile.
# The supplier variables are passed by name only (`-e NAME`): docker takes each value from this
# script's environment (.env above) and leaves out one that is not set, so no token is written to a
# file or shown on a command line.
# WAHA's and Instagram's variables as compose.yaml gives them (x-channel-env), the keys by name only
# like the suppliers' ones.
WAHA_URL=${WAHA_API_KEY:+http://waha:3000}
export WAHA_URL
candidate_runtime=(--network "$NETWORK" --env-file "$candidate_env" --read-only --tmpfs /tmp
  --cap-drop ALL --security-opt no-new-privileges:true -e LOG_LEVEL="${LOG_LEVEL:-info}"
  -e SUPPLIER_1_BASE_URL -e SUPPLIER_1_API_TOKEN -e SUPPLIER_2_BASE_URL -e SUPPLIER_2_API_TOKEN
  -e SUPPLIER_3_BASE_URL -e SUPPLIER_3_API_TOKEN
  -e WAHA_URL -e WAHA_API_KEY -e WAHA_WEBHOOK_HMAC_KEY -e MEDIA_DIR=/var/lib/amin/media
  -e INSTAGRAM_APP_SECRET -e INSTAGRAM_VERIFY_TOKEN -e INSTAGRAM_ACCESS_TOKEN -e INSTAGRAM_ACCOUNT_ID
  -e INSTAGRAM_ALLOWED_USERNAMES -e INSTAGRAM_GRAPH_URL -e INSTAGRAM_POLL_SECONDS
  -e ZERNIO_API_KEY -e ZERNIO_WEBHOOK_SECRET -e ZERNIO_ACCOUNT_ID -e ZERNIO_PROFILE_ID
  -e AMIN_RELEASE_CHECK=1)
docker run -d --name "${PROJECT}-candidate-web" "${candidate_runtime[@]}" --memory "$WEB_MEMORY" \
  "$NEW_IMAGE" node --max-old-space-size="$WEB_HEAP_MB" dist/main.js >/dev/null
# The key of the OpenAI API goes to the worker alone, as in compose.yaml, by name like the others.
docker run -d --name "${PROJECT}-candidate-worker" "${candidate_runtime[@]}" --memory "$WORKER_MEMORY" \
  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive -e OPENAI_API_KEY -e DOMAIN -e MONITOR_PING_KEY \
  "$NEW_IMAGE" node --max-old-space-size="$WORKER_HEAP_MB" dist/worker.js >/dev/null
web_ready() {
  docker exec "${PROJECT}-candidate-web" node -e \
    "fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))" \
    >/dev/null 2>&1
}
worker_alive() { docker exec "${PROJECT}-candidate-worker" test -f /tmp/amin-worker-alive >/dev/null 2>&1; }
candidates_running() {
  local role
  for role in web worker; do
    [ "$(docker inspect -f '{{.State.Running}}' "${PROJECT}-candidate-$role" 2>/dev/null)" = true ] || return 1
  done
}
refuse_candidates() { # refuse_candidates REASON: the new release is not taken; the running one stays
  local role
  for role in web worker; do
    echo "--- last lines of the new $role:"
    docker logs --tail 30 "${PROJECT}-candidate-$role" 2>&1 || true
  done
  remove_candidates
  restore_files
  refuse "$1"
}
deadline=$((SECONDS + CANDIDATE_TIMEOUT))
until web_ready && worker_alive; do
  # Fail fast: a candidate that exited will not become healthy.
  candidates_running || refuse_candidates "the new release stopped during the check"
  if [ $SECONDS -ge $deadline ]; then
    refuse_candidates "the new release did not become healthy within ${CANDIDATE_TIMEOUT}s"
  fi
  sleep 2
done
remove_candidates

# --- switch -------------------------------------------------------------------------------------
log "switching web and worker to $NEW_IMAGE"
if ! compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "$SWITCH_TIMEOUT" web worker; then
  restore_files
  if [ -n "$PREVIOUS_IMAGE" ]; then
    log "ROLLING BACK to $PREVIOUS_IMAGE: the new release did not stay healthy"
    compose "$PREVIOUS_IMAGE" up -d --no-deps --wait --wait-timeout 300 web worker
  fi
  exit 1
fi

# The new images are the current ones from now on, for every later `docker compose` command too.
set_env APP_IMAGE "$NEW_IMAGE"
set_env CADDY_IMAGE "$CADDY_IMAGE"
# Recorded too: a `docker compose up` by hand then leaves Caddy as it is.
set_env CADDY_CONFIG_SHA "$CADDY_CONFIG_SHA"
accepted=1
# The nightly backup and the weekly restore check of this release: the crontab of this user, its
# lines written anew. Without cron the release still serves — without backups.
bash backup.sh install-cron || log "WARNING: the crontab of the backups was not written: no nightly backups"
# Recreated only when its image or the Caddyfile changed (CADDY_CONFIG_SHA); the configuration was
# checked above.
if ! compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout 120 caddy; then
  log "the new release serves, but Caddy did not start with the new configuration: see above"
  exit 3
fi

# The browser of the night of Booking.com (stage 10, part 70), before WAHA (whose failure ends the
# script with code 4): recreated only when its image or configuration changed. Not started — the
# release still serves; the night that finds no browser writes it down, and after two such nights
# the panel shows the alert booking_browser_down.
log "starting the browser of the night of Booking.com"
if ! bounded "$((PULL_TIMEOUT + BROWSER_TIMEOUT))" "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "$BROWSER_TIMEOUT" browser; then
  log "WARNING: the new release serves, but the browser of the night of Booking.com did not start or did not become healthy within ${BROWSER_TIMEOUT}s: no page of Booking.com is read until it does; see docker compose logs browser"
fi

if [ "$WHATSAPP" = 1 ]; then
  # Recreated only when its image or configuration changed: the linked number stays linked (its
  # session is in PostgreSQL and starts again on its own). Waited for until its HTTP server answers
  # (the health check of compose.yaml), not until WhatsApp does.
  log "starting WAHA"
  if ! COMPOSE_PROFILES=whatsapp compose "$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "$WAHA_TIMEOUT" waha; then
    log "the new release serves, but WAHA did not start or did not become healthy within ${WAHA_TIMEOUT}s: see docker compose logs waha"
    exit 4
  fi
fi

remove_old_images "${NEW_IMAGE%:*}" "$NEW_IMAGE" "${PREVIOUS_IMAGE:-}"
remove_old_images "${CADDY_IMAGE%:*}" "$CADDY_IMAGE" "$PREVIOUS_CADDY_ID"
# Untagged leftovers of other images (no tag and no digest).
docker image prune -f >/dev/null 2>&1 || true
log "done: $NEW_IMAGE serves"
