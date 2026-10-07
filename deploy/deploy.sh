#!/usr/bin/env bash
# Deploys one release on the server:  deploy.sh <application image> [<caddy image>]
#
# The workflow uploads the release's compose.yaml, caddy/Caddyfile and deploy.sh into
# /opt/amin/incoming/ and runs incoming/deploy.sh; by hand (a manual rollback) it is
# /opt/amin/deploy.sh <image that is already on the server>.
#
#   1. one deploy at a time (a lock); a dropped SSH session does not stop it (hang-ups and broken
#      pipes are ignored, everything goes to deploy.log too);
#   2. takes the uploaded files in, keeping the current ones (put back however the deploy fails);
#      checks the Caddyfile;
#   3. pulls the images it does not have yet;
#   4. backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);
#   5. runs the migrations with the new image;
#   6. starts the new web and worker next to the running ones, under the same runtime as the stack
#      (read-only, no capabilities), and waits until both are healthy — a release that cannot start
#      or exits is refused here at once: its files are put back, the running release keeps serving
#      and its worker restarts to write back its own schedules;
#   7. switches web and worker to the new image and waits for their health checks; if that fails,
#      switches back to the previous image and files;
#   8. records the images in .env, recreates Caddy when its configuration changed, removes old
#      images (the new and the previous one stay, for a manual rollback).
#
# Migrations only ever add (README, «Сервер и деплой»): the previous release keeps working on the
# new schema, so a refused or rolled-back release needs no database rollback.
#
# Exit code 0: the new release serves; 75: another deploy is running; 3: the new release serves
# but Caddy did not start with the new configuration (see deploy.log); anything else: the previous
# release still serves with its own files (or, on the very first deploy, nothing was started).
set -euo pipefail
cd "$(dirname "$0")"
# The workflow runs the uploaded script from incoming/; the application directory is its parent.
# Only that run takes the uploaded files in; a run by hand works with the files in place.
FROM_INCOMING=0
if [ "$(basename "$PWD")" = incoming ]; then
  cd ..
  FROM_INCOMING=1
fi

NEW_IMAGE=${1:?usage: deploy.sh <application image> [<caddy image>]}
NEW_CADDY_IMAGE=${2:-}
PROJECT=${COMPOSE_PROJECT_NAME:-amin}
NETWORK="${PROJECT}_default"
# Tests shorten these; on the server the defaults apply.
CANDIDATE_TIMEOUT=${CANDIDATE_TIMEOUT:-90}
SWITCH_TIMEOUT=${SWITCH_TIMEOUT:-120}
BACKUPS_KEPT=7
RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh)

exec 9>.deploy.lock
flock -n 9 || { echo "deploy: another deploy is running" >&2; exit 75; }
trap '' HUP PIPE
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
CADDY_IMAGE=${NEW_CADDY_IMAGE:-${CADDY_IMAGE:?CADDY_IMAGE is not set in .env and not given}}
export CADDY_IMAGE

compose() { APP_IMAGE=$1 docker compose -p "$PROJECT" --env-file .env "${@:2}"; }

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
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\//_}" ]; then cp -p "previous/${file//\//_}" "$file"; fi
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

# --- images -------------------------------------------------------------------------------------
pull_if_missing() {
  if ! docker image inspect "$1" >/dev/null 2>&1; then
    log "pulling $1"
    docker pull --quiet "$1" >/dev/null
  fi
}
pull_if_missing "$NEW_IMAGE"
# The Caddy tag names a version, but its image is rebuilt with base-image fixes: pull it again
# whenever the workflow passes it (it is logged in to the registry only then).
if [ -n "$NEW_CADDY_IMAGE" ] && [ "${PULL_CADDY:-1}" = 1 ]; then
  docker pull --quiet "$CADDY_IMAGE" >/dev/null
else
  pull_if_missing "$CADDY_IMAGE"
fi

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
compose "$NEW_IMAGE" up -d --no-recreate --wait db

if [ -n "$PREVIOUS_IMAGE" ]; then
  mkdir -p backups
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
  if ! compose "$NEW_IMAGE" exec -T db pg_dump -U amin -d amin --format=custom >"$backup.partial"; then
    rm -f "$backup.partial"
    refuse "the database backup failed"
  fi
  mv "$backup.partial" "$backup"
  # The names are ours (no spaces); everything after the newest $BACKUPS_KEPT goes.
  # shellcheck disable=SC2012
  ls -1t backups/before-*.dump | tail -n +$((BACKUPS_KEPT + 1)) | xargs -r rm -f
fi

log "migrating with $NEW_IMAGE"
compose "$NEW_IMAGE" run --rm --no-deps migrate || refuse "the migrations failed"

# --- the new release next to the running one ----------------------------------------------------
log "checking the new release before it serves"
printf 'DATABASE_URL=postgres://amin:%s@db:5432/amin\n' "$POSTGRES_PASSWORD" >"$candidate_env"
remove_candidates
# The stack's own runtime (compose.yaml, x-app): a release that cannot run under it is refused here,
# not rolled back after the switch. AMIN_RELEASE_CHECK=1: the candidate knows it is a pre-switch
# check (stage 2 can use it for a worker that takes no jobs).
candidate_runtime=(--network "$NETWORK" --env-file "$candidate_env" --read-only --tmpfs /tmp
  --cap-drop ALL --security-opt no-new-privileges:true -e LOG_LEVEL="${LOG_LEVEL:-info}"
  -e AMIN_RELEASE_CHECK=1)
docker run -d --name "${PROJECT}-candidate-web" "${candidate_runtime[@]}" "$NEW_IMAGE" >/dev/null
docker run -d --name "${PROJECT}-candidate-worker" "${candidate_runtime[@]}" \
  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive "$NEW_IMAGE" node dist/worker.js >/dev/null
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
  if [ -n "$PREVIOUS_IMAGE" ]; then
    # The candidate worker wrote its schedules at start; the running worker writes its own back.
    compose "$PREVIOUS_IMAGE" restart worker >/dev/null 2>&1 || true
  fi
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
accepted=1
# Recreated only when its image or the Caddyfile changed (CADDY_CONFIG_SHA); the configuration was
# checked above.
if ! compose "$NEW_IMAGE" up -d --no-deps --wait caddy; then
  log "the new release serves, but Caddy did not start with the new configuration: see above"
  exit 3
fi

repository=${NEW_IMAGE%:*}
docker image ls "$repository" --format '{{.Repository}}:{{.Tag}}' |
  grep -v -x -F -e "$NEW_IMAGE" -e "${PREVIOUS_IMAGE:-none}" | xargs -r docker image rm >/dev/null 2>&1 || true
# Untagged leftovers (a Caddy image replaced by a newer build of the same tag).
docker image prune -f >/dev/null 2>&1 || true
log "done: $NEW_IMAGE serves"
