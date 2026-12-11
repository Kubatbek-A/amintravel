import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DEPLOY = join(import.meta.dirname, '..');
const compose = readFileSync(join(DEPLOY, 'compose.yaml'), 'utf8');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
const caddyfile = readFileSync(join(DEPLOY, 'caddy', 'Caddyfile'), 'utf8');
const setupServer = readFileSync(join(DEPLOY, 'setup-server.sh'), 'utf8');
const migrateTs = readFileSync(
  join(DEPLOY, '..', 'apps', 'api', 'src', 'db', 'migrate.ts'),
  'utf8',
);

/** The lines of one service of compose.yaml, from its name to the next service or section. */
function service(name: string): string {
  const services = compose.slice(compose.indexOf('\nservices:\n'));
  const start = services.indexOf(`\n  ${name}:\n`);
  if (start < 0) throw new Error(`compose.yaml has no service ${name}`);
  const rest = services.slice(start + 1);
  const end = rest.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n|\n[a-z]/);
  return end < 0 ? rest : rest.slice(0, end + 1);
}

/** `512m`, `1g` in MiB. */
function mebibytes(limit: string): number {
  const match = /^(\d+)([mg])$/.exec(limit);
  if (match === null) throw new Error(`not a limit of memory: ${limit}`);
  return Number(match[1]) * (match[2] === 'g' ? 1024 : 1);
}

function memoryOf(name: string): number {
  const match = /^ {4}mem_limit: (\S+)$/m.exec(service(name));
  if (match === null) throw new Error(`${name} has no mem_limit`);
  return mebibytes(match[1]!);
}

function heapOf(name: string): number | undefined {
  const match = /--max-old-space-size=(\d+)/.exec(service(name));
  return match === null ? undefined : Number(match[1]);
}

/** A variable deploy.sh sets at its top: NAME=value. */
function shellValue(name: string): string {
  const match = new RegExp(`^${name}=(\\S+)$`, 'm').exec(deploySh);
  if (match === null) throw new Error(`deploy.sh sets no ${name}`);
  return match[1]!;
}

/** The memory of the stack (stage 6, part 3): no container takes the server's memory from the others. */
describe('the runtime of the stack', () => {
  it('gives every container a limit of memory, within what the server has', () => {
    const limits = Object.fromEntries(
      ['db', 'migrate', 'web', 'worker', 'waha', 'browser', 'caddy'].map((name) => [
        name,
        memoryOf(name),
      ]),
    );

    expect(limits).toEqual({
      db: 1024,
      migrate: 384,
      web: 512,
      worker: 768,
      waha: 1024,
      browser: 1024,
      caddy: 128,
    });
    // The services that run all the time: 3.4 GiB of the 3.7 GiB the server's system sees.
    const running = limits['db']! + limits['web']! + limits['worker']! + limits['waha']!;
    expect(running + limits['caddy']!).toBeLessThanOrEqual(3456);
    // The browser (stage 10, part 70) is one process of Node but at night: Chromium takes its
    // memory for an hour or so then, when the others use ~0.75 GiB of theirs (2026-10-16: web 69,
    // worker 88, db 172, waha 408, caddy 11 MiB) — its limit is not counted with theirs.
  });

  it('leaves web and worker room outside their heap', () => {
    // web: a sign-in takes 64 MiB outside the heap (scrypt), four at most run at once (password.ts).
    expect(heapOf('web')).toBe(256);
    expect(heapOf('web')! + 4 * 64).toBeLessThanOrEqual(memoryOf('web'));
    // worker: the files of two transcriptions and two photos are buffers outside the heap.
    expect(heapOf('worker')).toBe(512);
    expect(heapOf('worker')! / memoryOf('worker')).toBeLessThanOrEqual(0.7);
    expect(service('web')).toMatch(
      /command: \['node', '--max-old-space-size=256', 'dist\/main\.js'\]/,
    );
    expect(service('worker')).toMatch(
      /command: \['node', '--max-old-space-size=512', 'dist\/worker\.js'\]/,
    );
    expect(service('caddy')).toMatch(/GOMEMLIMIT: 100MiB/);
  });

  it('checks the new release under the memory of the running one', () => {
    expect(mebibytes(shellValue('WEB_MEMORY'))).toBe(memoryOf('web'));
    expect(Number(shellValue('WEB_HEAP_MB'))).toBe(heapOf('web'));
    expect(mebibytes(shellValue('WORKER_MEMORY'))).toBe(memoryOf('worker'));
    expect(Number(shellValue('WORKER_HEAP_MB'))).toBe(heapOf('worker'));
    expect(deploySh).toMatch(
      /--memory "\$WEB_MEMORY" \\\n\s+"\$NEW_IMAGE" node --max-old-space-size="\$WEB_HEAP_MB" dist\/main\.js/,
    );
    expect(deploySh).toMatch(
      /"\$NEW_IMAGE" node --max-old-space-size="\$WORKER_HEAP_MB" dist\/worker\.js/,
    );
    expect(deploySh).toMatch(/--memory "\$WORKER_MEMORY"/);
  });

  it('calls WAHA alive when its HTTP server answers, whatever WhatsApp does; read-only, without privileges', () => {
    const waha = service('waha');

    expect(waha).toMatch(/healthcheck:/);
    expect(waha).toContain("fetch('http://127.0.0.1:3000/ping')");
    expect(waha).not.toMatch(/api\/sessions/);
    expect(waha).toMatch(/^ {4}read_only: true$/m);
    expect(waha).toMatch(/^ {4}cap_drop:\n {6}- ALL$/m);
    expect(deploySh).toMatch(
      /COMPOSE_PROFILES=whatsapp compose "\$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "\$WAHA_TIMEOUT" waha/,
    );
  });

  it('runs the browser of the night of Booking.com inside the stack only, without privileges, and never fails a deploy for it', () => {
    const browser = service('browser');

    // The image of the probe, by its digest; no port published; read-only; no privilege.
    expect(browser).toMatch(
      /^ {4}image: mcr\.microsoft\.com\/playwright:v1\.63\.0-noble@sha256:[0-9a-f]{64}$/m,
    );
    expect(browser).not.toMatch(/ports:/);
    expect(browser).not.toMatch(/ipc:/);
    expect(browser).toMatch(/^ {4}read_only: true$/m);
    expect(browser).toMatch(/^ {4}cap_drop:\n {6}- ALL$/m);
    expect(browser).toMatch(/^ {4}security_opt:\n {6}- no-new-privileges:true$/m);
    expect(browser).toMatch(/^ {4}user: pwuser$/m);
    // The same version of Playwright as the worker's client; one client at a time.
    expect(browser).toContain('playwright-core@1.63.0');
    expect(browser).toContain('run-server --port 3000 --host 0.0.0.0 --max-clients 1');
    expect(browser).toContain('--ignore-scripts');
    expect(browser).toMatch(/healthcheck:/);
    // Its own network: not the database, web or WAHA; only the worker is on it as well.
    expect(browser).toMatch(/^ {4}networks:\n {6}- browser$/m);
    expect(service('worker')).toMatch(/^ {4}networks:\n {6}- default\n {6}- browser$/m);
    expect(compose).toMatch(/^networks:\n {2}default:\n {2}browser:$/m);
    expect(browser).toMatch(/^ {6}- \/tmp:size=384m$/m);
    const api = JSON.parse(
      readFileSync(join(DEPLOY, '..', 'apps', 'api', 'package.json'), 'utf8'),
    ) as { dependencies: Record<string, string> };
    expect(api.dependencies['playwright-core']).toBe('1.63.0');
    expect(service('worker')).toMatch(/^ {6}BOOKING_BROWSER_WS: ws:\/\/browser:3000\/$/m);
    // Started after Caddy and before WAHA (whose failure ends the script): not started, a warning.
    const start = deploySh.indexOf(
      'up -d --no-deps --wait --wait-timeout "$BROWSER_TIMEOUT" browser',
    );
    expect(start).toBeGreaterThan(deploySh.indexOf('caddy; then'));
    expect(start).toBeLessThan(deploySh.indexOf('starting WAHA'));
    expect(deploySh).toMatch(
      /if ! bounded "\$\(\(PULL_TIMEOUT \+ BROWSER_TIMEOUT\)\)" "\$NEW_IMAGE" up -d --no-deps --wait --wait-timeout "\$BROWSER_TIMEOUT" browser; then\n {2}log "WARNING: the new release serves, but the browser/,
    );
  });

  it('bounds every step of a deploy that could hang, and ends what it leaves in the database', () => {
    expect(deploySh).toMatch(/timeout --foreground -k 30 "\$PULL_TIMEOUT" docker pull/);
    expect(deploySh).toMatch(
      /bounded "\$BACKUP_TIMEOUT" "\$NEW_IMAGE" exec -T db pg_dump .*--lock-wait-timeout=60s/,
    );
    expect(deploySh).toMatch(/application_name=amin-deploy-backup/);
    expect(deploySh).toMatch(/stop_backends amin-deploy-backup/);
    expect(deploySh).toMatch(
      /bounded "\$MIGRATE_TIMEOUT" "\$NEW_IMAGE" run -T --rm --no-deps --name "\$\{PROJECT\}-migrate-run" migrate/,
    );
    // The migrations call their sessions so (migrate.ts): that is the name deploy.sh ends.
    expect(migrateTs).toContain("application_name: 'amin-migrate'");
    expect(deploySh).toMatch(/stop_backends amin-migrate/);
    // Every `up` waits a bounded time.
    const ups = deploySh.split('\n').filter((line) => / up -d /.test(line));
    expect(ups.length).toBeGreaterThanOrEqual(5);
    for (const line of ups) expect(line).toMatch(/--wait --wait-timeout /);
    for (const name of ['PULL', 'DB', 'BACKUP', 'MIGRATE', 'WAHA', 'BROWSER']) {
      expect(
        Number(shellValue(`${name}_TIMEOUT`).replace(/^\$\{\w+:-(\d+)\}$/, '$1')),
      ).toBeGreaterThan(0);
    }
  });

  it('serves HTTP/1.1 and HTTP/2 only: no HTTP/3, UDP 443 neither published nor let through (stage 10, part 96)', () => {
    // A manager's network lost the admin panel's scripts over QUIC (ERR_QUIC_PROTOCOL_ERROR).
    const global = caddyfile.slice(0, caddyfile.indexOf('{$DOMAIN} {'));
    expect(global).toMatch(/^\tservers \{\n(?:\t\t.*\n)*?\t\tprotocols h1 h2\n/m);
    expect(service('caddy')).toMatch(/^ {6}- '\$\{HTTPS_PORT:-443\}:443'$/m);
    expect(service('caddy')).not.toMatch(/\/udp/);
    expect(setupServer).not.toMatch(/443\/udp/);
  });
});
