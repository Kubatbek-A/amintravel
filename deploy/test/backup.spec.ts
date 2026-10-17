import { chmodSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BASE_ENV, FakeServer } from './server.js';

const S3_ENV = [
  ...BASE_ENV,
  'BACKUP_TARGET=s3',
  'BACKUP_S3_ENDPOINT=https://s3.eu-central-003.backblazeb2.com',
  'BACKUP_S3_BUCKET=amin-backups',
  'BACKUP_S3_ACCESS_KEY_ID=keyid0123456789abcdef',
  'BACKUP_S3_SECRET_ACCESS_KEY=secretkey0123456789abcdef',
];
const PASSWORD = 'a'.repeat(64);
const PING_KEY = 'pingkey0123456789';

let server: FakeServer;
afterEach(() => server.remove());

/** The part of status.json an earlier restore check of the local repository wrote. */
const CHECKED_LOCAL =
  '{"outcome":"ok","target":"local","lastOkAt":"2026-10-11T21:31:00Z","error":null}\n';

describe('backup.sh', () => {
  it('makes the encryption password once and keeps it off every command line and out of the log', () => {
    server = new FakeServer();
    const first = server.run('backup.sh');
    expect(first.status).toBe(0);
    const password = server.envValue('BACKUP_PASSWORD') ?? '';
    expect(password).toMatch(/^[0-9a-f]{64}$/);
    expect(statSync(join(server.app, '.env')).mode & 0o777).toBe(0o600);
    expect(server.read('.env').startsWith(BASE_ENV.join('\n') + '\n')).toBe(true);

    expect(server.envFiles()[0]).toContain(`RESTIC_PASSWORD=${password}\n`);
    expect(server.envFiles()[0]).toContain('RESTIC_REPOSITORY=/repo\n');
    expect(server.calls().join('\n')).not.toContain(password);
    expect(server.read('backups/backup.log')).not.toContain(password);
    expect(first.output).not.toContain(password);

    const second = server.run('backup.sh');
    expect(second.status).toBe(0);
    expect(server.envValue('BACKUP_PASSWORD')).toBe(password);
    expect(server.read('.env').match(/^BACKUP_PASSWORD=/gm)).toHaveLength(1);
    // The repository was made once.
    expect(server.calls().filter((call) => / init$/.test(call))).toHaveLength(1);
  });

  it('backs up the database, the databases of WAHA and the files of the volume, and keeps 14 days', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('waha-databases', 'waha_default\nwaha_two');
    server.write('backups/.status-check.json', CHECKED_LOCAL);
    const result = server.run('backup.sh');
    expect(result.status).toBe(0);

    const calls = server.calls();
    expect(calls.filter((call) => call.includes(' pg_dump '))).toEqual([
      'compose -p amin --env-file .env exec -T db pg_dump -U amin -d amin --format=custom',
      'compose -p amin --env-file .env exec -T db pg_dump -U amin -d waha_default --format=custom',
      'compose -p amin --env-file .env exec -T db pg_dump -U amin -d waha_two --format=custom',
    ]);
    const backup = calls.find((call) => call.includes(' backup --json'));
    expect(backup).toContain('--memory 512m --memory-swap 512m --cpu-shares 256');
    expect(backup).toContain('--network none');
    expect(backup).toContain(
      `-v ${server.app}/backups/staging:/data/db:ro -v amin_media:/data/media:ro`,
    );
    expect(backup).toMatch(
      /restic\/restic:0\.19\.1@sha256:[0-9a-f]{64} backup --json --quiet --host amin --exclude \*\.part \/data\/db \/data\/media$/,
    );
    expect(calls.filter((call) => call.includes(' forget '))).toEqual([
      expect.stringMatching(/ forget --host amin --keep-daily 14 --quiet$/),
    ]);
    expect(server.seen('staging.seen').split('\n').filter(Boolean)).toEqual([
      'amin.dump',
      'counts',
      'waha-waha_default.dump',
      'waha-waha_two.dump',
    ]);
    expect(server.seen('counts.seen')).toBe(
      'messages=12\nattachments=3\nmedia_files=5\nwaha_databases=2\n',
    );
    // The dumps do not stay on the disk.
    expect(server.has('backups/staging')).toBe(false);

    const backupStatus = server.status().backup;
    expect(backupStatus).toMatchObject({
      outcome: 'ok',
      target: 'local',
      error: null,
      snapshot: '8f0e1d2c',
      bytesAdded: 123456,
      bytesProcessed: 654321,
      filesProcessed: 8,
      messages: 12,
      attachments: 3,
      mediaFiles: 5,
      wahaDatabases: 2,
    });
    expect(backupStatus?.['lastOkAt']).toBe(backupStatus?.['finishedAt']);
    expect(statSync(join(server.app, 'backups/status.json')).mode & 0o777).toBe(0o644);
    expect(server.read('backups/backup.log')).toMatch(/backup: done: snapshot 8f0e1d2c/);
  });

  it('goes to S3 only with all four values; the keys reach restic through its environment file', () => {
    server = new FakeServer([...S3_ENV.filter((l) => !l.startsWith('BACKUP_S3_BUCKET'))]);
    const refused = server.run('backup.sh');
    expect(refused.status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 's3_config' });
    expect(server.calls()).toEqual([]);

    server.writeEnv([...S3_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup.sh').status).toBe(0);
    const env = server.envFiles()[0] ?? '';
    expect(env).toContain(
      'RESTIC_REPOSITORY=s3:https://s3.eu-central-003.backblazeb2.com/amin-backups/amin\n',
    );
    expect(env).toContain('AWS_ACCESS_KEY_ID=keyid0123456789abcdef\n');
    expect(env).toContain('AWS_SECRET_ACCESS_KEY=secretkey0123456789abcdef\n');
    const calls = server.calls().join('\n');
    expect(calls).not.toContain('keyid0123456789abcdef');
    expect(calls).not.toContain('secretkey0123456789abcdef');
    expect(calls).not.toContain(':/repo');
    expect(server.status().backup).toMatchObject({ outcome: 'ok', target: 's3' });
  });

  it('copies the status for the worker into status/: open to its user, replaced by a rename (stage 6, part 2)', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_TARGET=off']);
    expect(server.run('backup.sh').status).toBe(0);

    expect(server.read('status/backups.json')).toBe(server.read('backups/status.json'));
    expect(statSync(join(server.app, 'status')).mode & 0o777).toBe(0o755);
    expect(statSync(join(server.app, 'status/backups.json')).mode & 0o777).toBe(0o644);
    expect(server.has('status/backups.json.new')).toBe(false);
  });

  it('does nothing with BACKUP_TARGET=off, and says so in the status', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_TARGET=off']);
    expect(server.run('backup.sh').status).toBe(0);
    expect(server.calls()).toEqual([]);
    expect(server.status().backup).toMatchObject({ outcome: 'off', target: 'off', error: null });
    expect(server.envValue('BACKUP_PASSWORD')).toBeUndefined();
  });

  it('a failed backup: its code in the status, the last success kept, a ping to /fail, no secret shown', () => {
    server = new FakeServer([
      ...S3_ENV,
      `BACKUP_PASSWORD=${PASSWORD}`,
      `MONITOR_PING_KEY=${PING_KEY}`,
    ]);
    expect(server.run('backup.sh').status).toBe(0);
    const lastOk = server.status().backup?.['lastOkAt'];
    expect(server.seen('curl.config')).toContain(
      `url = "https://hc-ping.com/${PING_KEY}/amin-backup"\n`,
    );

    server.set('fail-backup', '1');
    const failed = server.run('backup.sh');
    expect(failed.status).toBe(1);
    expect(server.status().backup).toMatchObject({
      outcome: 'failed',
      error: 'backup',
      lastOkAt: lastOk,
    });
    expect(server.seen('curl.config')).toContain(
      `url = "https://hc-ping.com/${PING_KEY}/amin-backup/fail"\n`,
    );
    expect(server.seen('curl.calls')).toContain('--data-raw backup');

    const log = server.read('backups/backup.log');
    expect(log).toContain('FAILED (backup): restic backup exited with 1');
    expect(log).toContain('RESTIC_PASSWORD=***');
    for (const secret of [
      PASSWORD,
      'secretkey0123456789abcdef',
      'keyid0123456789abcdef',
      PING_KEY,
    ]) {
      expect(log).not.toContain(secret);
      expect(failed.output).not.toContain(secret);
      expect(server.calls().join('\n')).not.toContain(secret);
      expect(server.seen('curl.calls')).not.toContain(secret);
    }
    expect(server.has('backups/staging')).toBe(false);
  });

  it('names a snapshot made without some files', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('fail-backup', '3');
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'backup_incomplete' });
  });

  it('waits for the lock and gives up with 75: busy', () => {
    server = new FakeServer();
    server.set('lock-busy');
    expect(server.run('backup.sh').status).toBe(75);
    expect(server.calls()).toEqual([]);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'busy' });
  });

  it('refuses before any dump when the disk cannot hold the databases with 1 GB to spare', () => {
    server = new FakeServer([...S3_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('database-kb', '2048');
    server.set('free-kb', String(2048 + 1048576 - 1));
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'disk_space' });
    expect(server.calls().some((call) => call.includes('pg_dump'))).toBe(false);
  });

  it('local: refuses when the disk cannot also hold what the repository does not hold yet of the volume', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('database-kb', '2048');
    server.set('media-kb', '5000000');
    server.set('free-kb', String(2048 + 1048576 + 2048 + 5000000 - 1000));
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'disk_space' });
    expect(server.calls().some((call) => call.includes('pg_dump'))).toBe(false);

    // The same disk is enough for S3: the repository is not on it.
    server.writeEnv([...S3_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup.sh').status).toBe(0);
  });

  it("local: counts tonight's dumps in full however large the repository already is", () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    // A repository with earlier snapshots: their dumps do not stand for tonight's.
    server.write('backup-repo/data/pack', 'x'.repeat(3 * 1024 * 1024));
    server.set('database-kb', '2048');
    server.set('free-kb', String(2048 + 1048576 + 2048 - 1));
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'disk_space' });
    expect(server.calls().some((call) => call.includes('pg_dump'))).toBe(false);
  });

  it.skipIf(process.getuid?.() === 0)(
    'makes no repository when .env does not take the password',
    () => {
      server = new FakeServer();
      chmodSync(join(server.app, '.env'), 0o400);
      expect(server.run('backup.sh').status).toBe(1);
      expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'config' });
      expect(server.calls().some((call) => / init$/.test(call))).toBe(false);
    },
  );

  it('an empty BACKUP_PASSWORD line in .env: the made password is the one restic gets and the last line', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_PASSWORD=']);
    expect(server.run('backup.sh').status).toBe(0);
    const made = server.read('.env').match(/^BACKUP_PASSWORD=([0-9a-f]{64})$/m)?.[1] ?? '';
    expect(made).toHaveLength(64);
    expect(server.envFiles()[0]).toContain(`RESTIC_PASSWORD=${made}\n`);
  });

  it('restore: a held lock records no status and pings nothing', () => {
    server = new FakeServer([
      ...BASE_ENV,
      `BACKUP_PASSWORD=${PASSWORD}`,
      `MONITOR_PING_KEY=${PING_KEY}`,
    ]);
    server.set('lock-busy');
    expect(server.run('backup.sh', ['restore', 'backups/restore-1']).status).toBe(75);
    expect(server.has('backups/status.json')).toBe(false);
    expect(server.seen('curl.config')).toBe('');
  });

  it('a password that does not open the repository: repo_password, the repository not made again', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('config-rc', '12');
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'repo_password' });
    expect(server.calls().some((call) => / init$/.test(call))).toBe(false);
  });

  it('a failed pg_dump: db_dump, its error in the log', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('fail-pg-dump');
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'db_dump' });
    expect(server.read('backups/backup.log')).toContain(
      'pg_dump: error: connection to server failed',
    );
  });

  it('restore: a snapshot into a new directory, the status of the backups untouched', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('repository');
    const restored = server.run('backup.sh', ['restore', 'backups/restore-1']);
    expect(restored.status).toBe(0);
    expect(server.read('backups/restore-1/data/db/amin.dump')).toBe('a dump\n');
    expect(server.calls().find((call) => call.includes(' restore '))).toMatch(
      new RegExp(
        `-v ${server.app}/backups/restore-1:/restore restic/restic:\\S+ restore latest --host amin --target /restore$`,
      ),
    );
    expect(server.read('backups/restore.log')).toContain(
      'restored: messages=12 attachments=3 media_files=5 waha_databases=0',
    );
    expect(server.has('backups/status.json')).toBe(false);

    const again = server.run('backup.sh', ['restore', 'backups/restore-1']);
    expect(again.status).toBe(1);
    expect(again.output).toContain(
      'FAILED (restore): backups/restore-1 exists: name a new directory',
    );
    expect(server.has('backups/status.json')).toBe(false);
  });

  it('install-cron: the two lines once, the other lines of the user kept', () => {
    server = new FakeServer();
    server.set('crontab', 'MAILTO=""\n5 * * * * echo other\n');
    expect(server.run('backup.sh', ['install-cron']).status).toBe(0);
    expect(server.run('backup.sh', ['install-cron']).status).toBe(0);
    expect(server.seen('crontab')).toBe(
      [
        'MAILTO=""',
        '5 * * * * echo other',
        '# amin: backups (deploy.sh writes these lines; a change here is replaced)',
        `0 21 * * * cd '${server.app}' && nice -n 10 ionice -c 2 -n 7 bash backup.sh >/dev/null 2>&1`,
        `30 21 * * 0 cd '${server.app}' && nice -n 10 ionice -c 2 -n 7 bash backup-check.sh >/dev/null 2>&1`,
        '# amin: end of backups',
        '',
      ].join('\n'),
    );
    expect(server.calls()).toEqual([]);
  });
});
