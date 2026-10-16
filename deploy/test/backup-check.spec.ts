import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BASE_ENV, FakeServer } from './server.js';

const PASSWORD = 'b'.repeat(64);
const PING_KEY = 'pingkey0123456789';

let server: FakeServer;
afterEach(() => server.remove());

/** A server with a repository and its password: a backup was made before. */
function backedUp(extra: string[] = []): FakeServer {
  const s = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`, ...extra]);
  s.set('repository');
  return s;
}

/** Everything the check made is gone: its container, its network, its directory. */
function expectCleanedUp(s: FakeServer): void {
  const calls = s.calls();
  expect(calls).toContain('rm -f -v amin-backup-check-db');
  expect(calls).toContain('network rm amin-backup-check');
  expect(
    readdirSync(join(s.app, 'backups')).filter((name) => /^check\.[A-Za-z0-9]{6}$/.test(name)),
  ).toEqual([]);
}

describe('backup-check.sh', () => {
  it('restores the latest snapshot into a database of its own, migrates it, compares, then prunes', () => {
    server = backedUp();
    server.set('waha-databases', 'waha_default');
    const result = server.run('backup-check.sh');
    expect(result.status).toBe(0);
    const calls = server.calls();

    expect(calls.find((call) => call.includes(' check '))).toMatch(/ check --read-data-subset 5%$/);
    // Every file under /data/media, not only its first level.
    expect(calls.find((call) => call.includes(' ls '))).toMatch(
      / ls --json --recursive 8f0e1d2c[0-9a-f]{56} \/data\/media$/,
    );
    const restore = calls.find((call) => call.includes(' restore ')) ?? '';
    expect(restore).toMatch(
      /:\/restore restic\/restic:0\.19\.1@sha256:[0-9a-f]{64} restore 8f0e1d2c[0-9a-f]{56} --target \/restore --include \/data\/db /,
    );
    // Five files sampled (the avatar left out), restored next to the dumps.
    expect(server.seen('restored.files').split('\n').filter(Boolean).sort()).toEqual([
      '/data/media/whatsapp/2026/10/f1',
      '/data/media/whatsapp/2026/10/f2',
      '/data/media/whatsapp/2026/10/f3',
      '/data/media/whatsapp/2026/10/f4',
      '/data/media/whatsapp/2026/10/f5',
    ]);

    expect(calls).toContain('network create --internal amin-backup-check');
    expect(calls.find((call) => call.startsWith('run -d '))).toMatch(
      /^run -d --name amin-backup-check-db --network amin-backup-check --env-file \S+ --memory 512m --memory-swap 512m --shm-size 128m --cpu-shares 256 sha256:[0-9a-f]{64}$/,
    );
    expect(calls.filter((call) => call.includes('pg_restore'))).toEqual([
      'exec -i amin-backup-check-db pg_restore -U amin -d amin --exit-on-error',
      'exec -i amin-backup-check-db pg_restore -U amin -d waha_default --exit-on-error',
    ]);
    expect(calls).toContainEqual(expect.stringContaining('CREATE ROLE waha NOLOGIN'));
    expect(calls).toContainEqual(
      expect.stringContaining('CREATE DATABASE "waha_default" OWNER waha'),
    );
    expect(calls.find((call) => call.includes('dist/migrate.js'))).toMatch(
      /^run --rm --network amin-backup-check --env-file \S+ --read-only .* ghcr\.io\/kubatbek-a\/amintravel:abc123 node dist\/migrate\.js$/,
    );
    expect(calls.find((call) => call.includes(' --prune '))).toMatch(
      / forget --host amin --keep-daily 14 --prune --quiet$/,
    );

    // The running database is only read.
    const running = calls.filter(
      (call) => call.startsWith('compose ') && !call.endsWith(' ps -q db'),
    );
    expect(running.length).toBeGreaterThan(0);
    for (const call of running) expect(call).toMatch(/exec -T db psql .* -c SELECT /);

    // The password of the temporary database: in its environment files only.
    const env = server.envFiles();
    const dbEnv = env.find((file) => file.startsWith('POSTGRES_USER=amin\n')) ?? '';
    const password = /POSTGRES_PASSWORD=([0-9a-f]{48})\n/.exec(dbEnv)?.[1] ?? '';
    expect(password).toHaveLength(48);
    expect(env).toContain(
      `DATABASE_URL=postgres://amin:${password}@amin-backup-check-db:5432/amin\nLOG_LEVEL=warn\n`,
    );
    expect(calls.join('\n')).not.toContain(password);
    expect(calls.join('\n')).not.toContain(PASSWORD);
    expect(server.read('backups/check.log')).not.toContain(password);

    expect(server.status().check).toMatchObject({
      outcome: 'ok',
      target: 'local',
      error: null,
      snapshot: '8f0e1d2c',
      snapshotTime: '2026-10-16T21:00:05.123456789Z',
      tables: 41,
      migrations: 36,
      messages: 12,
      attachments: 3,
      wahaDatabases: 1,
      mediaFiles: 6,
      filesCompared: 5,
      filesGone: 0,
    });
    expect(server.read('backups/check.log')).toMatch(/check: done: snapshot 8f0e1d2c restores/);
    expectCleanedUp(server);
  });

  it('a damaged repository fails with repo_check, pings /fail and starts nothing', () => {
    server = backedUp([`MONITOR_PING_KEY=${PING_KEY}`]);
    server.set('fail-check');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'repo_check' });
    expect(server.read('backups/check.log')).toContain('Fatal: repository contains errors');
    expect(server.seen('curl.config')).toContain(
      `url = "https://hc-ping.com/${PING_KEY}/amin-backup-check/fail"\n`,
    );
    expect(server.calls().some((call) => call.startsWith('network create'))).toBe(false);
  });

  it('fewer rows than the backup counted: rows, and everything temporary removed', () => {
    server = backedUp();
    server.set('restored-rows', '11 3');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'rows' });
    expect(server.calls().some((call) => call.includes(' --prune '))).toBe(false);
    expectCleanedUp(server);
  });

  it('tables or migrations other than in the running database: schema', () => {
    server = backedUp();
    server.set('restored-schema', '40 36');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'schema' });
    expect(server.read('backups/check.log')).toContain(
      'restored: 40 tables and 36 migrations, running: 41 and 36',
    );
    expectCleanedUp(server);
  });

  it('failed migrations of the running image: migrate', () => {
    server = backedUp();
    server.set('migrate-rc', '1');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'migrate' });
    expectCleanedUp(server);
  });

  it('a restored file other than in the volume: media_hash', () => {
    server = backedUp();
    server.set('hashes', '4 1 0');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'media_hash' });
    expectCleanedUp(server);
  });

  it('fewer files in the snapshot than the backup counted: media_count', () => {
    server = backedUp();
    server.set('counts', 'messages=12\nattachments=3\nmedia_files=9\nwaha_databases=0\n');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'media_count' });
  });

  it('no password yet: no_password; no repository: no_repository', () => {
    server = new FakeServer();
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'no_password' });

    server.writeEnv([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'no_repository' });
    expect(server.calls().some((call) => / init$/.test(call))).toBe(false);
  });

  it('keeps the part of the backup in status.json', () => {
    server = backedUp();
    server.write('backups/.status-backup.json', '{"outcome":"ok","target":"local"}\n');
    expect(server.run('backup-check.sh').status).toBe(0);
    expect(server.status()).toMatchObject({
      version: 1,
      backup: { outcome: 'ok', target: 'local' },
      check: { outcome: 'ok' },
    });
  });

  it('runs the restore check right after the first backup to a target, and not after the next', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup.sh').status).toBe(0);
    expect(server.status().check).toMatchObject({ outcome: 'ok', target: 'local' });
    const checks = () =>
      server.calls().filter((call) => call.includes(' check --read-data-subset'));
    expect(checks()).toHaveLength(1);

    expect(server.run('backup.sh').status).toBe(0);
    expect(checks()).toHaveLength(1);
  });

  it('removes the directory a killed check left, and keeps its log', () => {
    server = backedUp();
    server.write('backups/check.Ab12Cd/data/db/amin.dump', 'old');
    server.write('backups/check.log', 'earlier\n');
    expect(server.run('backup-check.sh').status).toBe(0);
    expect(server.has('backups/check.Ab12Cd')).toBe(false);
    expect(server.read('backups/check.log')).toContain('earlier');
  });

  it('a pg_restore error: its line of the log without the client text', () => {
    server = backedUp();
    server.set('pg-restore-rc', '1');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'restore_db' });
    const log = server.read('backups/check.log');
    expect(log).toContain('COPY messages, line 3');
    expect(log).not.toContain('secret text of a client');
    expect(log).toContain('DETAIL: …');
    expect(log).not.toContain('secret row of a client');
  });

  it('does nothing with BACKUP_TARGET=off', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_TARGET=off']);
    expect(server.run('backup-check.sh').status).toBe(0);
    expect(server.calls()).toEqual([]);
    expect(server.status().check).toMatchObject({ outcome: 'off' });
  });
});
