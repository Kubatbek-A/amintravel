import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const DEPLOY = join(import.meta.dirname, '..');
const SCRIPTS = ['backup-lib.sh', 'backup.sh', 'backup-check.sh', 'monitor-setup.sh'];
const FAKES = ['docker', 'flock', 'curl', 'crontab', 'df', 'timeout'];

/** What the server's .env holds before a backup script runs (no backup values yet). */
export const BASE_ENV = [
  'DOMAIN=admin.example.com',
  'POSTGRES_PASSWORD=dbpassword0123456789',
  'APP_IMAGE=ghcr.io/kubatbek-a/amintravel:abc123',
  'CADDY_IMAGE=ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0',
];

export interface RunResult {
  status: number | null;
  output: string;
}

/** The status file the scripts write: one part per kind. */
export interface Status {
  version: number;
  backup: Record<string, unknown> | null;
  check: Record<string, unknown> | null;
}

/**
 * /opt/amin in a temporary directory: the backup scripts of this checkout, a .env, and docker,
 * flock, curl, crontab and df replaced by the fakes of test/fakes (their answers follow the files
 * written with `set`).
 */
export class FakeServer {
  readonly root = mkdtempSync(join(tmpdir(), 'amin-backup-'));
  readonly app = join(this.root, 'app');
  readonly fake = join(this.root, 'fake');
  readonly bin = join(this.root, 'bin');

  constructor(env: string[] = BASE_ENV) {
    for (const dir of [this.app, this.fake, this.bin, join(this.root, 'tmp')]) mkdirSync(dir);
    for (const script of SCRIPTS) copyFileSync(join(DEPLOY, script), join(this.app, script));
    for (const fake of FAKES) {
      copyFileSync(join(DEPLOY, 'test', 'fakes', fake), join(this.bin, fake));
      chmodSync(join(this.bin, fake), 0o755);
    }
    this.writeEnv(env);
  }

  writeEnv(lines: string[]): void {
    writeFileSync(join(this.app, '.env'), lines.join('\n') + '\n', { mode: 0o644 });
    chmodSync(join(this.app, '.env'), 0o644);
  }

  /** One answer of the fakes, e.g. `set('waha-databases', 'waha_default')`; `set('lock-busy')`. */
  set(name: string, value = ''): void {
    writeFileSync(join(this.fake, name), value);
  }

  unset(name: string): void {
    rmSync(join(this.fake, name), { force: true });
  }

  run(script: string, args: string[] = [], env: Record<string, string> = {}): RunResult {
    const result = spawnSync('bash', [join(this.app, script), ...args], {
      encoding: 'utf8',
      timeout: 30_000,
      env: {
        PATH: `${this.bin}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
        HOME: this.root,
        TMPDIR: join(this.root, 'tmp'),
        FAKE_DIR: this.fake,
        ...env,
      },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }

  /** A file of the application directory, as an earlier run would have left it. */
  write(path: string, content: string): void {
    mkdirSync(dirname(join(this.app, path)), { recursive: true });
    writeFileSync(join(this.app, path), content);
  }

  read(path: string): string {
    return readFileSync(join(this.app, path), 'utf8');
  }

  has(path: string): boolean {
    return existsSync(join(this.app, path));
  }

  /** A file the fakes wrote, or '' when they did not. */
  seen(name: string): string {
    const path = join(this.fake, name);
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  }

  /** The docker calls, one line each. */
  calls(): string[] {
    return this.seen('docker.calls').split('\n').filter(Boolean);
  }

  /** The --env-file contents docker got, in order. */
  envFiles(): string[] {
    return readdirSync(this.fake)
      .filter((name) => name.startsWith('env.'))
      .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
      .map((name) => readFileSync(join(this.fake, name), 'utf8'));
  }

  status(): Status {
    return JSON.parse(this.read('backups/status.json')) as Status;
  }

  envValue(name: string): string | undefined {
    const line = this.read('.env')
      .split('\n')
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1);
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
