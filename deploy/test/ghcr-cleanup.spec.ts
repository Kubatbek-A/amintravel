import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = join(import.meta.dirname, '..', 'ghcr-cleanup.ts');
const TOKEN = 'ghs_TOKEN0123456789abcdef';
const OWNER = 'Kubatbek-A';
const NOW = Date.now();
const HOUR = 60 * 60_000;

interface FakeVersion {
  id: number;
  name: string;
  created_at: string;
  metadata: { package_type: 'container'; container: { tags: string[] } };
}

/** A digest made of a number: sha256 and 64 hex digits. */
const digest = (n: number) => `sha256:${n.toString(16).padStart(64, '0')}`;
const version = (id: number, hoursAgo: number, tags: string[] = []): FakeVersion => ({
  id,
  name: digest(id),
  created_at: new Date(NOW - hoursAgo * HOUR).toISOString(),
  metadata: { package_type: 'container', container: { tags } },
});

/**
 * The application: 25 releases (tag = the commit), each an index of an image and an attestation
 * (two untagged versions); an untagged version 10 minutes old (a build still pushing) and one 3
 * days old that nothing names (a leftover). Release r is version 100 + r, its children 1000 + 2r
 * and 1001 + 2r; r = 1 is the newest.
 */
function application() {
  const versions: FakeVersion[] = [];
  const manifests = new Map<string, string[]>();
  for (let r = 1; r <= 25; r += 1) {
    versions.push(version(100 + r, r * 2, [`commit${r}`]));
    versions.push(version(1000 + 2 * r, r * 2 + 0.01), version(1001 + 2 * r, r * 2 + 0.01));
    manifests.set(digest(100 + r), [digest(1000 + 2 * r), digest(1001 + 2 * r)]);
  }
  versions.push(version(9001, 10 / 60), version(9002, 72));
  return { versions, manifests };
}

/** Caddy: one tag, moved by every build; the server runs an older build, untagged by now. */
function caddy() {
  return {
    versions: [version(501, 1, ['2.11.7-ratelimit-0.1.0']), version(502, 30), version(503, 60)],
    manifests: new Map<string, string[]>(),
  };
}

interface Fake {
  server: Server;
  url: string;
  deleted: string[];
  packages: Record<string, ReturnType<typeof application>>;
  /** HTTP status of every DELETE; 204 unless set. */
  deleteStatus: number;
  /** A manifest the registry fails to give. */
  brokenManifest?: string;
}

let fake: Fake;

function answer(response: ServerResponse, status: number, body?: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(body === undefined ? '' : JSON.stringify(body));
}

function handle(request: IncomingMessage, response: ServerResponse): void {
  const url = new URL(request.url ?? '/', 'http://fake');
  const path = url.pathname;
  if (path.startsWith('/api/')) {
    if (request.headers.authorization !== `Bearer ${TOKEN}`) return answer(response, 401);
    if (path === `/api/users/${OWNER}`) return answer(response, 200, { type: 'User' });
    const list = /^\/api\/users\/Kubatbek-A\/packages\/container\/([a-z-]+)\/versions$/.exec(path);
    if (list !== null && request.method === 'GET') {
      const all = fake.packages[list[1]!]?.versions ?? [];
      const page = Number(url.searchParams.get('page') ?? '1');
      const size = Number(url.searchParams.get('per_page') ?? '30');
      return answer(response, 200, all.slice((page - 1) * size, page * size));
    }
    const one = /^\/api\/users\/Kubatbek-A\/packages\/container\/([a-z-]+)\/versions\/(\d+)$/.exec(
      path,
    );
    if (one !== null && request.method === 'DELETE') {
      if (fake.deleteStatus === 204) fake.deleted.push(`${one[1]}/${one[2]}`);
      return answer(response, fake.deleteStatus);
    }
    return answer(response, 404);
  }
  if (path === '/registry/token') {
    const basic = `Basic ${Buffer.from(`ci-actor:${TOKEN}`).toString('base64')}`;
    if (request.headers.authorization !== basic) return answer(response, 401);
    return answer(response, 200, { token: 'registry-bearer' });
  }
  const manifest = /^\/registry\/v2\/kubatbek-a\/([a-z-]+)\/manifests\/(sha256:[0-9a-f]{64})$/.exec(
    path,
  );
  if (manifest !== null) {
    if (request.headers.authorization !== 'Bearer registry-bearer') return answer(response, 401);
    if (manifest[2] === fake.brokenManifest) return answer(response, 500);
    const children = fake.packages[manifest[1]!]?.manifests.get(manifest[2]!);
    return answer(
      response,
      200,
      children === undefined
        ? { schemaVersion: 2, config: { digest: digest(77) }, layers: [] }
        : { schemaVersion: 2, manifests: children.map((child) => ({ digest: child })) },
    );
  }
  return answer(response, 404);
}

beforeEach(async () => {
  const server = createServer(handle);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  fake = {
    server,
    url: `http://127.0.0.1:${port}`,
    deleted: [],
    packages: { amintravel: application(), 'amintravel-caddy': caddy() },
    deleteStatus: 204,
  };
});

afterEach(async () => {
  await new Promise((resolve) => fake.server.close(resolve));
});

/** The images of the server: the release that serves (r = 1), the previous one (r = 23), Caddy's. */
const SERVER_IMAGES = [
  `ghcr.io/kubatbek-a/amintravel@${digest(101)}`,
  `ghcr.io/kubatbek-a/amintravel@${digest(123)}`,
  `ghcr.io/kubatbek-a/amintravel-caddy@${digest(502)}`,
].join(' ');

async function run(env: Record<string, string> = {}): Promise<{ code: number; output: string }> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [SCRIPT], {
      timeout: 30_000,
      env: {
        PATH: process.env['PATH'] ?? '/usr/bin:/bin',
        GITHUB_TOKEN: TOKEN,
        GITHUB_REPOSITORY: `${OWNER}/amintravel`,
        GITHUB_ACTOR: 'ci-actor',
        GITHUB_API_URL: `${fake.url}/api`,
        REGISTRY_URL: `${fake.url}/registry`,
        SERVER_IMAGES,
        ...env,
      },
    });
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? -1, output: (failed.stdout ?? '') + (failed.stderr ?? '') };
  }
}

/** The ids of the versions of release `r` and its two manifests. */
const release = (r: number) => [`${100 + r}`, `${1000 + 2 * r}`, `${1001 + 2 * r}`];

/** The old versions of the images in GitHub Container Registry (stage 6, part 3). */
describe('ghcr-cleanup.ts', () => {
  it('keeps the newest twenty releases, the images of the server and what they are made of; deletes the rest', async () => {
    const result = await run();

    expect(result.code).toBe(0);
    expect(fake.deleted.sort()).toEqual(
      [
        ...[21, 22, 24, 25].flatMap(release).map((id) => `amintravel/${id}`),
        'amintravel/9002',
        'amintravel-caddy/503',
      ].sort(),
    );
    expect(result.output).toContain('amintravel: 77 versions, 64 kept, 13 deleted');
    expect(result.output).toContain('amintravel-caddy: 3 versions, 2 kept, 1 deleted');
    expect(result.output).not.toContain(TOKEN);
    expect(result.output).not.toContain('registry-bearer');
  });

  it('keeps fewer releases when told, never fewer than two', async () => {
    const three = await run({ KEEP: '3' });

    expect(three.code).toBe(0);
    expect(three.output).toContain('amintravel: 77 versions, 13 kept, 64 deleted');
    fake.deleted = [];
    const one = await run({ KEEP: '1' });
    expect(one.code).toBe(1);
    expect(one.output).toContain('KEEP must be a whole number from 2');
    expect(fake.deleted).toEqual([]);
  });

  it('deletes nothing when the images of the server are not known for a package', async () => {
    for (const images of ['', `ghcr.io/kubatbek-a/amintravel-caddy@${digest(502)}`, 'nonsense']) {
      const result = await run({ SERVER_IMAGES: images });

      expect({ images, code: result.code }).toEqual({ images, code: 1 });
    }
    expect(fake.deleted).toEqual([]);
  });

  it('lists what would go and deletes nothing in a dry run', async () => {
    const result = await run({ DRY_RUN: '1' });

    expect(result.code).toBe(0);
    expect(result.output).toContain('amintravel: 77 versions, 64 kept, 13 to delete (dry run)');
    expect(fake.deleted).toEqual([]);
  });

  it('ends with a warning and code 0 when the token may not delete', async () => {
    fake.deleteStatus = 403;
    const result = await run();

    expect(result.code).toBe(0);
    expect(result.output).toContain('::warning::');
    expect(result.output).toContain('Manage Actions access');
    expect(result.output).not.toContain(TOKEN);
  });

  it('stops before deleting when a manifest of a kept version cannot be read', async () => {
    fake.brokenManifest = digest(105);
    const result = await run();

    expect(result.code).toBe(1);
    expect(result.output).toContain('HTTP 500');
    expect(fake.deleted).toEqual([]);
  });
});
