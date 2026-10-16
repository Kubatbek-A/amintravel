#!/usr/bin/env bash
# The nightly encrypted backup of the server (stage 6, part 1):
#   backup.sh                               the backup (cron)
#   backup.sh install-cron                  the crontab of this user (deploy.sh)
#   backup.sh restore DIRECTORY [SNAPSHOT]  a snapshot (the latest by default) into a new directory,
#                                           for a restore by hand (README, «Резервные копии»)
#
# Run at 21:00 UTC (03:00 in Bishkek, before the reboot window of 22:30 UTC) by the crontab of the
# user `deploy`, which deploy.sh installs (`backup.sh install-cron`), in /opt/amin:
#   1. waits up to 30 minutes for a restore check or a deploy that runs (one at a time);
#   2. BACKUP_TARGET in .env: local (the default: the restic repository /opt/amin/backup-repo —
#      another directory of the same disk), s3 (BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET,
#      BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY) or off;
#   3. the encryption password BACKUP_PASSWORD: made here once into .env when it is missing, never
#      shown (without it the backups cannot be read: the owner keeps a copy);
#   4. refuses when the disk cannot hold the dumps with 1 GB to spare (and, for local, the dumps
#      once more and what the repository does not hold yet of the volume);
#   5. pg_dump (custom format) of the database `amin` and of every database of the role `waha`
#      (the session and store of WhatsApp), with the counts the restore check compares against;
#   6. restic backs up the dumps and the files of the volume `media` (read-only; files being
#      written, *.part, left out), making the repository on the first run; keeps 14 daily
#      snapshots (`forget`; the weekly restore check prunes);
#   7. records the outcome in backups/status.json and pings the monitor (amin-backup) when
#      MONITOR_PING_KEY is set.
# The first backup to a target is followed by the restore check (backup-check.sh) at once.
#
# Exit code 0: done, or BACKUP_TARGET=off; 75: the lock stayed held; 1: failed — the code is in
# backups/status.json and backups/backup.log.
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck disable=SC1091
. ./backup-lib.sh

CRON_BEGIN='# amin: backups (deploy.sh writes these lines; a change here is replaced)'
CRON_END='# amin: end of backups'

# The crontab of this user: its other lines kept, the lines of the backups written anew. The server
# keeps UTC. The scripts write their own logs.
install_cron() {
  local current
  command -v crontab >/dev/null || {
    echo "backup: crontab is not installed (apt-get install cron): no nightly backups" >&2
    return 1
  }
  current=$(crontab -l 2>/dev/null || true)
  {
    if [ -n "$current" ]; then
      printf '%s\n' "$current" |
        awk -v begin="$CRON_BEGIN" -v end="$CRON_END" '$0 == begin { skip = 1 } !skip { print } $0 == end { skip = 0 }'
    fi
    printf '%s\n' "$CRON_BEGIN" \
      "0 21 * * * cd '$PWD' && nice -n 10 ionice -c 2 -n 7 bash backup.sh >/dev/null 2>&1" \
      "30 21 * * 0 cd '$PWD' && nice -n 10 ionice -c 2 -n 7 bash backup-check.sh >/dev/null 2>&1" \
      "$CRON_END"
  } | crontab -
}

# restore DIRECTORY [SNAPSHOT]: the dumps (data/db) and the files (data/media) of a snapshot in a
# directory that does not exist yet. Records no status and pings nothing.
restore_snapshot() {
  local dir=$1 snapshot=${2:-latest} rc=0
  [ ! -e "$dir" ] || fail restore "$dir exists: name a new directory"
  [ "$TARGET" != off ] || fail config "BACKUP_TARGET=off: name the target the snapshot is in"
  [ -n "${BACKUP_PASSWORD:-}" ] || fail no_password "BACKUP_PASSWORD is not in .env"
  [[ $snapshot =~ ^(latest|[0-9a-f]{8,64})$ ]] || fail restore "a snapshot is latest or its id"
  restic_setup
  ensure_restic_image
  open_repository existing
  mkdir -p "$dir"
  dir=$(cd "$dir" && pwd)
  log "restoring snapshot $snapshot of $TARGET into $dir"
  restic_run restore -v "$dir:/restore" -- restore "$snapshot" --host amin --target /restore || rc=$?
  if [ "$rc" != 0 ]; then
    log_output "$WORK/restore.err"
    fail restore "restic restore exited with $rc"
  fi
  log "restored: $(tr '\n' ' ' <"$dir/data/db/counts" 2>/dev/null || true)"
}

case ${1:-} in
  install-cron)
    install_cron
    exit 0
    ;;
  restore)
    [ -n "${2:-}" ] || {
      echo "usage: backup.sh restore DIRECTORY [SNAPSHOT]" >&2
      exit 2
    }
    # A restore by hand leaves the status of the nightly backup as it is and pings nothing.
    STATUS_WRITTEN=1
    backup_begin restore 1800
    STEP=restore
    restore_snapshot "$2" "${3:-}"
    exit 0
    ;;
  '') ;;
  *)
    echo "usage: backup.sh [install-cron | restore DIRECTORY [SNAPSHOT]]" >&2
    exit 2
    ;;
esac

cleanup_kind() { rm -rf backups/staging; }
backup_begin backup 1800

if [ "$TARGET" = off ]; then
  log "BACKUP_TARGET=off: no backup"
  write_status off
  exit 0
fi

if [ -z "${BACKUP_PASSWORD:-}" ]; then
  BACKUP_PASSWORD=$(openssl rand -hex 32)
  [[ $BACKUP_PASSWORD =~ ^[0-9a-f]{64}$ ]] || fail config "the encryption password could not be made"
  # Added on a line of its own; .env stays readable by this user alone.
  if [ -n "$(tail -c 1 .env)" ]; then printf '\n' >>.env; fi
  printf 'BACKUP_PASSWORD=%s\n' "$BACKUP_PASSWORD" >>.env
  chmod 600 .env
  # The repository is made with this password only once .env holds it in full, on the disk.
  [ "$(sed -n 's/^BACKUP_PASSWORD=//p' .env | tail -n 1)" = "$BACKUP_PASSWORD" ] ||
    fail config "the encryption password could not be written to .env"
  sync
  export BACKUP_PASSWORD
  log "made the encryption password of the backups: BACKUP_PASSWORD in .env (never shown)"
fi
restic_setup

STEP=image
ensure_restic_image
STEP=repository
open_repository init

STEP=media
docker volume inspect "$MEDIA_VOLUME" >/dev/null 2>&1 || fail media_volume "the volume $MEDIA_VOLUME does not exist"
# The files of the volume (*.part, being written, left out) and its KB.
media=$(docker run --rm --user "$(id -u):$(id -g)" --network none -v "$MEDIA_VOLUME:/data/media:ro" \
  --entrypoint sh "$RESTIC_IMAGE" -c "find /data/media -type f ! -name '*.part' | wc -l; du -sk /data/media | cut -f 1" 2>"$WORK/media.err") ||
  { log_output "$WORK/media.err"; fail media_count "the files of the volume could not be counted"; }
media_files=$(printf '%s\n' "$media" | sed -n 1p | tr -d ' ')
media_kb=$(printf '%s\n' "$media" | sed -n 2p | tr -d ' ')
if ! is_num "$media_files" || ! is_num "$media_kb"; then fail media_count "the files of the volume could not be counted"; fi

STEP=disk_space
databases_kb=$(live_sql "$DATABASES_KB_SQL")
is_num "$databases_kb" || fail disk_space "the size of the databases is not known"
free=$(free_kb backups)
# The dumps with 1 GB to spare. A local repository, on this disk too, grows by tonight's dumps
# (compressed, they share little with the earlier ones, however large the repository is) and by
# the files of the volume it does not hold yet: the volume less the repository as it is (the new
# files of a day are small next to the 1 GB to spare).
needed=$((databases_kb + 1048576))
if [ "$TARGET" = local ]; then
  repo_kb=$(du -sk backup-repo | cut -f 1)
  is_num "$repo_kb" || fail disk_space "the size of the repository is not known"
  needed=$((needed + databases_kb))
  if [ "$media_kb" -gt "$repo_kb" ]; then needed=$((needed + media_kb - repo_kb)); fi
fi
if ! is_num "$free" || [ "$free" -lt "$needed" ]; then fail disk_space "free ${free} KB, needed ${needed} KB"; fi

STEP=db_dump
rm -rf backups/staging
mkdir -m 700 backups/staging
# Counted before the dump: the restored database has at least these rows.
rows=$(live_sql 'SELECT (SELECT count(*) FROM messages), (SELECT count(*) FROM attachments)')
read -r messages attachments <<<"$rows"
if ! is_num "$messages" || ! is_num "$attachments"; then fail db_dump "the rows could not be counted"; fi
compose exec -T db pg_dump -U amin -d amin --format=custom </dev/null >backups/staging/amin.dump 2>"$WORK/dump.err" ||
  { log_output "$WORK/dump.err"; fail db_dump "pg_dump of the database amin failed"; }

STEP=waha_dump
waha_databases=$(live_sql "SELECT d.datname FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba WHERE r.rolname = 'waha' ORDER BY 1")
waha_count=0
for name in $waha_databases; do
  [[ $name =~ ^[A-Za-z0-9_]+$ ]] || fail waha_dump "a database of the role waha has a name this script does not take"
  compose exec -T db pg_dump -U amin -d "$name" --format=custom </dev/null >"backups/staging/waha-$name.dump" 2>"$WORK/dump.err" ||
    { log_output "$WORK/dump.err"; fail waha_dump "pg_dump of a database of WAHA failed"; }
  waha_count=$((waha_count + 1))
done

printf 'messages=%s\nattachments=%s\nmedia_files=%s\nwaha_databases=%s\n' \
  "$messages" "$attachments" "$media_files" "$waha_count" >backups/staging/counts

STEP=backup
log "backing up to $TARGET: the database, $waha_count database(s) of WAHA, $media_files file(s)"
rc=0
restic_run backup -v "$PWD/backups/staging:/data/db:ro" -v "$MEDIA_VOLUME:/data/media:ro" -- \
  backup --json --quiet --host amin --exclude '*.part' /data/db /data/media || rc=$?
if [ "$rc" != 0 ]; then
  log_output "$WORK/backup.err"
  # 3: a snapshot was made without some files.
  if [ "$rc" = 3 ]; then fail backup_incomplete "restic could not read some files"; fi
  fail backup "restic backup exited with $rc"
fi
summary=$(grep '"message_type":"summary"' "$WORK/backup.out" | tail -n 1 || true)
field() { printf '%s' "$summary" | sed -n "s/.*\"$1\":\"\{0,1\}\([0-9a-f]*\).*/\1/p"; }
snapshot=$(field snapshot_id)
added=$(field data_added)
processed_bytes=$(field total_bytes_processed)
processed_files=$(field total_files_processed)
[ -n "$snapshot" ] || fail backup "restic reported no snapshot"

STEP=forget
restic_run forget -- forget --host amin --keep-daily "$KEEP_DAILY" --quiet ||
  { log_output "$WORK/forget.err"; fail forget "restic forget failed"; }

STATUS_EXTRA=",\"snapshot\":$(json_str "${snapshot:0:8}"),\"bytesAdded\":$(json_num "$added")"
STATUS_EXTRA="$STATUS_EXTRA,\"bytesProcessed\":$(json_num "$processed_bytes"),\"filesProcessed\":$(json_num "$processed_files")"
STATUS_EXTRA="$STATUS_EXTRA,\"messages\":$messages,\"attachments\":$attachments,\"mediaFiles\":$media_files,\"wahaDatabases\":$waha_count"
write_status ok
ping_monitor ok
log "done: snapshot ${snapshot:0:8}, ${added:-0} bytes added of ${processed_bytes:-0}, ${processed_files:-0} files, ${SECONDS} s"

# The first backup to this target (or the first ever): the restore check right away, not on Sunday.
checked=$(grep -o '"target":"[^"]*"' backups/.status-check.json 2>/dev/null | head -n 1 | cut -d '"' -f 4 || true)
if [ "$checked" != "$TARGET" ]; then
  rm -rf backups/staging
  log "the first backup to $TARGET: the restore check runs now"
  exec 8>&-
  bash ./backup-check.sh || true
fi
