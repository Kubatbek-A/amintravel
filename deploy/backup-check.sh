#!/usr/bin/env bash
# The weekly restore check of the backups (stage 6, part 1):  backup-check.sh
#
# Run on Sundays at 21:30 UTC by the crontab of the user `deploy` (deploy.sh installs it), and by
# backup.sh right after the first backup to a target, in /opt/amin. Nothing here writes to the
# running database or the volume `media`: they are only read (counts, and 20 files compared).
#   1. waits up to an hour for a backup or a deploy that runs (one at a time);
#   2. `restic check`, reading 5 % of the data of the repository;
#   3. restores the latest snapshot's dumps and 20 random files of `media` (avatars left out: they
#      are replaced in place) into a temporary directory under backups/;
#   4. starts a PostgreSQL of its own (the image of the running database, 512 MB, a network of its own with no way out,
#      a random password) and restores the dumps into it: `amin` and the databases of WAHA;
#   5. runs the migrations of the running image (APP_IMAGE) on the restored database;
#   6. compares: tables and migrations as in the running database; at least the rows of messages
#      and attachments the backup counted; at least the files of `media` it counted; the 20 files
#      the same as in the volume (a file no longer there is not a difference);
#   7. on success keeps 14 daily snapshots and prunes the rest (`forget --prune`);
#   8. removes everything temporary, whatever the outcome; records the outcome in
#      backups/status.json and pings the monitor (amin-backup-check) when MONITOR_PING_KEY is set.
#
# Exit code 0: the backup restores, or BACKUP_TARGET=off; 75: the lock stayed held; 1: failed — the
# code is in backups/status.json and backups/check.log.
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck disable=SC1091
. ./backup-lib.sh

[ $# -eq 0 ] || {
  echo "usage: backup-check.sh" >&2
  exit 2
}

CHECK_NAME="${PROJECT}-backup-check"
RESTORE_DIR=''
DATABASE_MADE=0
remove_database() {
  docker rm -f -v "$CHECK_NAME-db" >/dev/null 2>&1 || true
  docker network rm "$CHECK_NAME" >/dev/null 2>&1 || true
}
cleanup_kind() {
  if [ "$DATABASE_MADE" = 1 ]; then remove_database; fi
  if [ -n "$RESTORE_DIR" ]; then rm -rf "$RESTORE_DIR"; fi
}
backup_begin check 3600
# Left over by a check that was killed (its dumps): removed under the lock. Not check.log.
find backups -maxdepth 1 -type d -name 'check.??????' -exec rm -rf {} +

if [ "$TARGET" = off ]; then
  log "BACKUP_TARGET=off: nothing to check"
  write_status off
  exit 0
fi
[ -n "${BACKUP_PASSWORD:-}" ] || fail no_password "BACKUP_PASSWORD is not in .env: no backup was made yet"
[ -n "${APP_IMAGE:-}" ] || fail config "APP_IMAGE is not in .env"
restic_setup

STEP=image
ensure_restic_image
STEP=repository
open_repository existing

STEP=repo_check
log "checking the repository ($TARGET), reading 5% of its data"
rc=0
restic_run check -- check --read-data-subset 5% || rc=$?
if [ "$rc" != 0 ]; then
  log_output "$WORK/check.err"
  fail repo_check "restic check exited with $rc"
fi

STEP=snapshot
restic_run snapshots -- snapshots --host amin --latest 1 --json ||
  { log_output "$WORK/snapshots.err"; fail snapshot "the snapshots could not be listed"; }
snapshot=$(grep -o '"id":"[0-9a-f]*"' "$WORK/snapshots.out" | head -n 1 | cut -d '"' -f 4 || true)
snapshot_time=$(grep -o '"time":"[^"]*"' "$WORK/snapshots.out" | head -n 1 | cut -d '"' -f 4 || true)
[ -n "$snapshot" ] || fail no_snapshot "the repository holds no snapshot of this server"

STEP=disk_space
databases_kb=$(live_sql "$DATABASES_KB_SQL")
is_num "$databases_kb" || fail disk_space "the size of the databases is not known"
free=$(free_kb backups)
# The dumps, the restored databases and 1 GB to spare.
needed=$((databases_kb * 2 + 1048576))
is_num "$free" && [ "$free" -ge "$needed" ] || fail disk_space "free ${free} KB, needed ${needed} KB"

STEP=sample
restic_run ls -- ls --json --recursive "$snapshot" /data/media ||
  { log_output "$WORK/ls.err"; fail sample "the files of the snapshot could not be listed"; }
grep '"type":"file"' "$WORK/ls.out" | grep -o '"path":"/data/media/[^"]*"' | cut -d '"' -f 4 >"$WORK/media.list" || true
snapshot_files=$(wc -l <"$WORK/media.list" | tr -d ' ')
grep -v '/avatars/' "$WORK/media.list" | awk 'BEGIN { srand() } { print rand() "\t" $0 }' |
  sort -n | head -n 20 | cut -f 2- >"$WORK/sample.list" || true
sampled=$(wc -l <"$WORK/sample.list" | tr -d ' ')

STEP=restore
RESTORE_DIR=$(mktemp -d "$PWD/backups/check.XXXXXX")
set -- --include /data/db
while IFS= read -r path; do set -- "$@" --include "$path"; done <"$WORK/sample.list"
log "restoring snapshot ${snapshot:0:8}: the dumps and $sampled of $snapshot_files files"
rc=0
restic_run restore -v "$RESTORE_DIR:/restore" -- restore "$snapshot" --target /restore "$@" || rc=$?
if [ "$rc" != 0 ]; then
  log_output "$WORK/restore.err"
  fail restore "restic restore exited with $rc"
fi
dumps="$RESTORE_DIR/data/db"
[ -f "$dumps/amin.dump" ] || fail restore "the snapshot holds no dump of the database"
expected_messages=$(sed -n 's/^messages=//p' "$dumps/counts" 2>/dev/null || true)
expected_attachments=$(sed -n 's/^attachments=//p' "$dumps/counts" 2>/dev/null || true)
expected_media=$(sed -n 's/^media_files=//p' "$dumps/counts" 2>/dev/null || true)
if ! is_num "$expected_messages" || ! is_num "$expected_attachments" || ! is_num "$expected_media"; then
  fail restore "the snapshot holds no counts"
fi

STEP=database
# Left over by a check that was killed: removed first.
remove_database
DATABASE_MADE=1
docker network create --internal "$CHECK_NAME" >/dev/null 2>"$WORK/network.err" ||
  { log_output "$WORK/network.err"; fail database "the network of the check could not be made"; }
CHECK_DB_PASSWORD=$(openssl rand -hex 24)
export CHECK_DB_PASSWORD
(
  umask 077
  printf 'POSTGRES_USER=amin\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=amin\n' "$CHECK_DB_PASSWORD" >"$WORK/db.env"
  printf 'DATABASE_URL=postgres://amin:%s@%s-db:5432/amin\nLOG_LEVEL=warn\n' "$CHECK_DB_PASSWORD" "$CHECK_NAME" >"$WORK/migrate.env"
)
# The image of the running database, by its ID: the same version as the one backed up.
db_image=$(docker inspect --format '{{.Image}}' "$(compose ps -q db)") ||
  fail database "the image of the running database is not known"
docker run -d --name "$CHECK_NAME-db" --network "$CHECK_NAME" --env-file "$WORK/db.env" \
  --memory 512m --memory-swap 512m --shm-size 128m --cpu-shares 256 "$db_image" >/dev/null 2>"$WORK/db.err" ||
  { log_output "$WORK/db.err"; fail database "the database of the check did not start"; }
ready=0
for _ in $(seq 1 90); do
  # Over TCP: ready once the image's first-start initialisation is over.
  if docker exec "$CHECK_NAME-db" pg_isready -q -h 127.0.0.1 -U amin -d amin >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[ "$ready" = 1 ] || fail database "the database of the check was not ready in 90 s"
check_sql() { docker exec "$CHECK_NAME-db" psql -U amin -d amin -X -A -t -q -F ' ' -v ON_ERROR_STOP=1 -c "$1" </dev/null; }

STEP=restore_db
docker exec -i "$CHECK_NAME-db" pg_restore -U amin -d amin --exit-on-error <"$dumps/amin.dump" 2>"$WORK/pg_restore.err" ||
  { log_output "$WORK/pg_restore.err"; fail restore_db "pg_restore of the database amin failed"; }
waha_restored=0
for dump in "$dumps"/waha-*.dump; do
  [ -e "$dump" ] || continue
  name=$(basename "$dump" .dump)
  name=${name#waha-}
  [[ $name =~ ^[A-Za-z0-9_]+$ ]] || fail restore_db "a dump of WAHA has a name this script does not take"
  if [ "$waha_restored" = 0 ]; then check_sql 'CREATE ROLE waha NOLOGIN' >/dev/null; fi
  check_sql "CREATE DATABASE \"$name\" OWNER waha" >/dev/null
  docker exec -i "$CHECK_NAME-db" pg_restore -U amin -d "$name" --exit-on-error <"$dump" 2>"$WORK/pg_restore.err" ||
    { log_output "$WORK/pg_restore.err"; fail restore_db "pg_restore of a database of WAHA failed"; }
  waha_restored=$((waha_restored + 1))
done

STEP=migrate
docker run --rm --network "$CHECK_NAME" --env-file "$WORK/migrate.env" --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges:true --memory 384m --memory-swap 384m "$APP_IMAGE" node dist/migrate.js \
  >"$WORK/migrate.out" 2>&1 ||
  { log_output "$WORK/migrate.out"; fail migrate "the migrations of the running image failed on the restored database"; }

STEP=counts
schema_sql="SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('public', 'drizzle')), (SELECT count(*) FROM drizzle.__drizzle_migrations)"
restored_schema=$(check_sql "$schema_sql")
running_schema=$(live_sql "$schema_sql")
restored_rows=$(check_sql 'SELECT (SELECT count(*) FROM messages), (SELECT count(*) FROM attachments)')
read -r tables migrations <<<"$restored_schema"
read -r running_tables running_migrations <<<"$running_schema"
read -r messages attachments <<<"$restored_rows"
[ "$tables" = "$running_tables" ] && [ "$migrations" = "$running_migrations" ] ||
  fail schema "restored: $tables tables and $migrations migrations, running: $running_tables and $running_migrations"
is_num "$messages" && is_num "$attachments" && [ "$messages" -ge "$expected_messages" ] &&
  [ "$attachments" -ge "$expected_attachments" ] ||
  fail rows "restored: $messages messages and $attachments attachments, the backup counted $expected_messages and $expected_attachments"

STEP=media
[ "$snapshot_files" -ge "$expected_media" ] ||
  fail media_count "the snapshot holds $snapshot_files files, the backup counted $expected_media"
same=0
differ=0
gone=0
if [ "$sampled" -gt 0 ]; then
  set --
  while IFS= read -r path; do set -- "$@" "${path#/data/media/}"; done <"$WORK/sample.list"
  # shellcheck disable=SC2016
  hashes=$(docker run --rm --user "$(id -u):$(id -g)" --network none -v "$RESTORE_DIR:/restored:ro" \
    -v "$MEDIA_VOLUME:/live:ro" --entrypoint sh "$RESTIC_IMAGE" -c '
      same=0 differ=0 gone=0
      for p in "$@"; do
        if [ ! -f "/live/$p" ]; then gone=$((gone + 1))
        elif [ "$(sha256sum <"/restored/data/media/$p")" = "$(sha256sum <"/live/$p")" ]; then same=$((same + 1))
        else differ=$((differ + 1)); fi
      done
      echo "$same $differ $gone"' sh "$@" 2>"$WORK/hashes.err") ||
    { log_output "$WORK/hashes.err"; fail media_hash "the files could not be compared"; }
  read -r same differ gone <<<"$hashes"
  is_num "$same" && [ "$differ" = 0 ] ||
    fail media_hash "$differ of $sampled restored files differ from the volume"
fi

STEP=prune
log "keeping $KEEP_DAILY daily snapshots, pruning the rest"
restic_run prune -- forget --host amin --keep-daily "$KEEP_DAILY" --prune --quiet ||
  { log_output "$WORK/prune.err"; fail prune "restic forget --prune failed"; }

STATUS_EXTRA=",\"snapshot\":$(json_str "${snapshot:0:8}"),\"snapshotTime\":$(json_str "$snapshot_time")"
STATUS_EXTRA="$STATUS_EXTRA,\"tables\":$(json_num "$tables"),\"migrations\":$(json_num "$migrations")"
STATUS_EXTRA="$STATUS_EXTRA,\"messages\":$messages,\"attachments\":$attachments,\"wahaDatabases\":$waha_restored"
STATUS_EXTRA="$STATUS_EXTRA,\"mediaFiles\":$snapshot_files,\"filesCompared\":$same,\"filesGone\":$(json_num "$gone")"
write_status ok
ping_monitor ok
log "done: snapshot ${snapshot:0:8} restores — $tables tables, $migrations migrations, $messages messages, $attachments attachments, $waha_restored database(s) of WAHA, $same of $sampled files the same ($gone gone), ${SECONDS} s"
