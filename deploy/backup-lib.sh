# shellcheck shell=bash disable=SC2034
# (The settings below are used by the scripts that source this file.)
#
# Shared by backup.sh and backup-check.sh (stage 6, part 1): sourced, never run on its own. Both
# run in /opt/amin, next to .env and compose.yaml, as the user `deploy`.
#
# Shared here: the restic image (by its digest) and how restic runs — a container with a memory
# limit, as this user, its secrets in a temporary --env-file that only this user reads, never on a
# command line; one backup, restore check or deploy at a time (.backup.lock); the log
# (backups/<kind>.log); the status file backups/status.json (kinds, codes, times and numbers — no
# paths, no names); the ping of the external monitor (Healthchecks.io) when MONITOR_PING_KEY is set.
#
# Bash 3.2 too: the tests of these scripts run on macOS as well as on Linux.

# restic 0.19.1 (2026-07-05): the multi-platform index by its digest (the server runs amd64).
RESTIC_IMAGE=restic/restic:0.19.1@sha256:136600b6ff6843d61d355f7f71f460a166429f35de6fd11b568fece3c9a4d510
PROJECT=${COMPOSE_PROJECT_NAME:-amin}
MEDIA_VOLUME="${PROJECT}_media"
STATUS_FILE=backups/status.json
# 14 daily snapshots (spec, section 12).
KEEP_DAILY=14
# restic needs 100–200 MB for a repository of this size; the server has 4 GB in all.
RESTIC_MEMORY=512m
RESTIC_TIMEOUT=10800

KIND=''
PING_SLUG=''
STARTED_AT=''
STEP=start
ERROR_CODE=''
STATUS_WRITTEN=0
STATUS_EXTRA=''
TARGET=''
WORK=''
RESTIC_ENV=''
TARGET_OPTS=()

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

log() { printf '%s %s: %s\n' "$(now)" "$KIND" "$*" | tee -a "backups/$KIND.log"; }

fail() { # fail CODE MESSAGE: the exit trap records CODE in the status file and pings /fail
  ERROR_CODE=$1
  log "FAILED ($1): $2"
  exit 1
}

# Every line restic, docker or curl printed passes through here before the log: the values of the
# secrets (read from the environment, never from a command line) become ***.
redact() {
  awk 'BEGIN {
    n = split("BACKUP_PASSWORD BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY MONITOR_PING_KEY CHECK_DB_PASSWORD", names, " ")
    k = 0
    for (i = 1; i <= n; i++) if (length(ENVIRON[names[i]]) >= 4) secrets[++k] = ENVIRON[names[i]]
  }
  {
    line = $0
    for (i = 1; i <= k; i++) {
      out = ""
      while ((p = index(line, secrets[i])) > 0) {
        out = out substr(line, 1, p - 1) "***"
        line = substr(line, p + length(secrets[i]))
      }
      line = out line
    }
    print line
  }'
}

# log_output FILE: its last 5 lines, redacted; quoted values and paths left out, and the DETAIL of
# a PostgreSQL error (it can hold the values of a row).
log_output() {
  redact <"$1" | tail -n 5 | sed -e 's/"[^"]*"/"…"/g' -e 's/DETAIL: .*/DETAIL: …/' | cut -c 1-300 |
    while IFS= read -r line; do log "  $line"; done
}

json_str() { if [[ ${1:-} =~ ^[A-Za-z0-9:._+-]+$ ]]; then printf '"%s"' "$1"; else printf null; fi; }
json_num() { if [[ ${1:-} =~ ^[0-9]+$ ]]; then printf '%s' "$1"; else printf null; fi; }
is_num() { [[ ${1:-} =~ ^[0-9]+$ ]]; }

# write_status OUTCOME: this kind's part of status.json (backups/.status-<kind>.json), the other
# kind's part kept as it is. STATUS_EXTRA adds this kind's numbers.
write_status() {
  local part="backups/.status-$KIND.json" finished last_ok backup check
  finished=$(now)
  if [ "$1" = ok ]; then
    last_ok=$finished
  else
    last_ok=$(grep -o '"lastOkAt":"[^"]*"' "$part" 2>/dev/null | head -n 1 | cut -d '"' -f 4 || true)
  fi
  printf '{"outcome":%s,"target":%s,"startedAt":%s,"finishedAt":%s,"durationSeconds":%s,"lastOkAt":%s,"error":%s%s}\n' \
    "$(json_str "$1")" "$(json_str "$TARGET")" "$(json_str "$STARTED_AT")" "$(json_str "$finished")" \
    "$(json_num "$SECONDS")" "$(json_str "$last_ok")" "$(json_str "$ERROR_CODE")" "$STATUS_EXTRA" >"$part.new"
  mv -f "$part.new" "$part"
  backup=$(cat backups/.status-backup.json 2>/dev/null || echo null)
  check=$(cat backups/.status-check.json 2>/dev/null || echo null)
  printf '{"version":1,"backup":%s,"check":%s}\n' "$backup" "$check" >"$STATUS_FILE.new"
  chmod 644 "$STATUS_FILE.new"
  mv -f "$STATUS_FILE.new" "$STATUS_FILE"
  # The worker reads a copy (stage 6, part 2): status/ is mounted into it read-only — a directory,
  # so a rename reaches it, open to its user (755); backups/, with the dumps, stays closed to it.
  mkdir -p status
  chmod 755 status
  cp "$STATUS_FILE" status/backups.json.new
  chmod 644 status/backups.json.new
  mv -f status/backups.json.new status/backups.json
  STATUS_WRITTEN=1
}

# ping_monitor ok|fail [CODE]: the check PING_SLUG of the external monitor, when a key is set. The
# body is the code alone.
ping_monitor() {
  [ -n "${MONITOR_PING_KEY:-}" ] || return 0
  if ! [[ $MONITOR_PING_KEY =~ ^[A-Za-z0-9_-]{8,64}$ ]]; then
    log "MONITOR_PING_KEY is not a ping key (letters, digits, - and _): not pinged"
    return 0
  fi
  local url="https://hc-ping.com/$MONITOR_PING_KEY/$PING_SLUG"
  if [ "$1" != ok ]; then url="$url/fail"; fi
  # The address holds the key: curl reads it from its standard input, not from its arguments.
  if ! printf 'url = "%s"\n' "$url" |
    curl -fsS --max-time 10 --retry 3 -o /dev/null --data-raw "${2:-ok}" -K - 2>"$WORK/curl.err"; then
    log "the monitor did not take the ping:"
    log_output "$WORK/curl.err"
  fi
}

on_exit() {
  local rc=$?
  set +e
  if [ "$rc" != 0 ] && [ "$STATUS_WRITTEN" = 0 ]; then
    if [ -z "$ERROR_CODE" ]; then
      ERROR_CODE=$STEP
      log "FAILED ($STEP): stopped with code $rc"
    fi
    write_status failed
    ping_monitor fail "$ERROR_CODE"
  fi
  if declare -F cleanup_kind >/dev/null; then cleanup_kind; fi
  rm -rf "$WORK"
  exit "$rc"
}

# backup_begin backup|check SECONDS: the log, the work directory, the lock (waiting up to SECONDS
# for a backup, check or deploy that holds it), .env and the target.
backup_begin() {
  KIND=$1
  PING_SLUG=amin-$1
  if [ "$1" = check ]; then PING_SLUG=amin-backup-check; fi
  STARTED_AT=$(now)
  mkdir -p backups
  if [ -f "backups/$KIND.log" ]; then
    tail -n 5000 "backups/$KIND.log" >"backups/$KIND.log.new" && mv -f "backups/$KIND.log.new" "backups/$KIND.log"
  fi
  WORK=$(mktemp -d)
  trap on_exit EXIT
  # A stopped run (a reboot, a kill) still records its failure and removes what it made.
  trap 'exit 143' TERM INT HUP
  exec 8>.backup.lock
  if ! flock -w "$2" 8; then
    ERROR_CODE=busy
    log "FAILED (busy): a backup, restore check or deploy held the lock for $2 s"
    exit 75
  fi
  STEP=config
  [ -f .env ] || fail config "there is no .env here"
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
  TARGET=${BACKUP_TARGET:-local}
  case $TARGET in
    local | off) ;;
    s3)
      if [ -z "${BACKUP_S3_ENDPOINT:-}" ] || [ -z "${BACKUP_S3_BUCKET:-}" ] ||
        [ -z "${BACKUP_S3_ACCESS_KEY_ID:-}" ] || [ -z "${BACKUP_S3_SECRET_ACCESS_KEY:-}" ]; then
        fail s3_config "BACKUP_TARGET=s3 needs BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID and BACKUP_S3_SECRET_ACCESS_KEY in .env"
      fi
      [[ $BACKUP_S3_ENDPOINT =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?/?$ ]] ||
        fail s3_config "BACKUP_S3_ENDPOINT is an address: https://<host>"
      [[ $BACKUP_S3_BUCKET =~ ^[A-Za-z0-9][A-Za-z0-9-]{1,61}[A-Za-z0-9]$ ]] ||
        fail s3_config "BACKUP_S3_BUCKET is a bucket name: letters, digits and -"
      ;;
    *) fail config "BACKUP_TARGET is local, s3 or off" ;;
  esac
}

# restic_setup: the repository of the target and its secrets in a file of the work directory
# (mode 600); the cache next to the application.
restic_setup() {
  local repository=/repo value
  for value in "${BACKUP_PASSWORD:-}" "${BACKUP_S3_ACCESS_KEY_ID:-}" "${BACKUP_S3_SECRET_ACCESS_KEY:-}"; do
    case $value in *$'\n'* | *$'\r'*) fail config "a value of BACKUP_* in .env spans lines" ;; esac
  done
  mkdir -p backup-cache
  chmod 700 backup-cache
  if [ "$TARGET" = s3 ]; then
    repository="s3:${BACKUP_S3_ENDPOINT%/}/$BACKUP_S3_BUCKET/amin"
    TARGET_OPTS=()
  else
    # Another directory of this disk: guards against mistakes and a failed deploy, not against the
    # loss of the server. No network.
    mkdir -p backup-repo
    chmod 700 backup-repo
    TARGET_OPTS=(--network none -v "$PWD/backup-repo:/repo")
  fi
  RESTIC_ENV=$WORK/restic.env
  (
    umask 077
    {
      printf 'RESTIC_REPOSITORY=%s\nRESTIC_PASSWORD=%s\n' "$repository" "$BACKUP_PASSWORD"
      printf 'RESTIC_CACHE_DIR=/cache\nGOGC=50\n'
      if [ "$TARGET" = s3 ]; then
        printf 'AWS_ACCESS_KEY_ID=%s\nAWS_SECRET_ACCESS_KEY=%s\n' "$BACKUP_S3_ACCESS_KEY_ID" "$BACKUP_S3_SECRET_ACCESS_KEY"
      fi
    } >"$RESTIC_ENV"
  )
}

# restic_run NAME [docker run options …] -- restic arguments …: restic in its container, its
# output in $WORK/NAME.out and $WORK/NAME.err; returns restic's exit code. Lower CPU weight than
# the application, memory limited, as this user (the files it restores are this user's). A run
# that hangs (a stuck connection to S3) is stopped after RESTIC_TIMEOUT s, so it does not hold the lock.
restic_run() {
  local name=$1
  local -a opts
  opts=()
  shift
  while [ "$1" != -- ]; do
    opts+=("$1")
    shift
  done
  shift
  timeout -k 60 "$RESTIC_TIMEOUT" docker run --rm --user "$(id -u):$(id -g)" --memory "$RESTIC_MEMORY" --memory-swap "$RESTIC_MEMORY" \
    --cpu-shares 256 --env-file "$RESTIC_ENV" -v "$PWD/backup-cache:/cache" \
    ${TARGET_OPTS[@]+"${TARGET_OPTS[@]}"} ${opts[@]+"${opts[@]}"} "$RESTIC_IMAGE" "$@" \
    >"$WORK/$name.out" 2>"$WORK/$name.err"
}

# By its digest, then tagged: an image without a tag would go with the `docker image prune` of
# deploy.sh.
ensure_restic_image() {
  if ! docker image inspect "$RESTIC_IMAGE" >/dev/null 2>&1; then
    docker pull --quiet "$RESTIC_IMAGE" >/dev/null 2>"$WORK/pull.err" ||
      { log_output "$WORK/pull.err"; fail image "the restic image could not be pulled"; }
  fi
  docker tag "$RESTIC_IMAGE" "${RESTIC_IMAGE%@*}"
}

# open_repository init|existing: the repository answers with this password; `init` creates a
# missing one (restic: 10 — no repository, 12 — a wrong password).
open_repository() {
  local rc=0
  restic_run config -- cat config || rc=$?
  case $rc in
    0) ;;
    10)
      [ "$1" = init ] || fail no_repository "there is no repository at the target ($TARGET)"
      log "making the repository ($TARGET)"
      rc=0
      restic_run init -- init || rc=$?
      if [ "$rc" != 0 ]; then
        log_output "$WORK/init.err"
        fail repo_init "restic init exited with $rc"
      fi
      ;;
    12) fail repo_password "the repository does not open with BACKUP_PASSWORD" ;;
    *)
      log_output "$WORK/config.err"
      fail repo_unreachable "restic exited with $rc"
      ;;
  esac
}

compose() { docker compose -p "$PROJECT" --env-file .env "$@"; }

# live_sql SQL: one read-only query of the running database `amin`; columns separated by spaces.
live_sql() { compose exec -T db psql -U amin -d amin -X -A -t -q -F ' ' -v ON_ERROR_STOP=1 -c "$1" </dev/null; }

# The databases a backup holds: `amin` and those of the role `waha`, in KB.
DATABASES_KB_SQL="SELECT (coalesce(sum(pg_database_size(d.oid)), 0) / 1024)::bigint FROM pg_database d LEFT JOIN pg_roles r ON r.oid = d.datdba WHERE d.datname = 'amin' OR r.rolname = 'waha'"

free_kb() { df -Pk "$1" | awk 'NR == 2 { print $4 }'; }
