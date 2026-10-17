/**
 * Deletes the old versions of this repository's images from GitHub Container Registry (stage 6,
 * part 3): the workflow «Deploy» runs it after a deploy, as `node deploy/ghcr-cleanup.ts` (Node 24
 * runs TypeScript as it is; built-in modules only). Of each package — the application (`<repo>`)
 * and Caddy (`<repo>-caddy`) — it keeps:
 *
 *   - the newest KEEP (20) versions with a tag: a release each (Caddy's one tag is moved by every
 *     build, so that is one version);
 *   - the versions the server holds (SERVER_IMAGES, `<image>@sha256:…` as `docker image ls` on the
 *     server shows them: the release that serves and the previous one, for a rollback), however
 *     old;
 *   - every manifest a kept version is made of: an image index names the image of the platform and
 *     its attestation, untagged versions of their own that a pull of the index needs;
 *   - an untagged version younger than an hour: a build that may still be pushing its index.
 *
 * Everything else is deleted. Nothing is deleted from a package whose images on the server are not
 * known, or when a manifest of a kept version cannot be read. A token without the right to delete
 * (the package's «Manage Actions access» gives this repository less than Admin) ends the run with
 * a warning and code 0: the deploy stays green, nothing went. Prints the names of the packages and
 * numbers only.
 *
 * Environment: GITHUB_TOKEN, GITHUB_REPOSITORY (`owner/name`), GITHUB_ACTOR, SERVER_IMAGES; KEEP
 * (20, at least 2), GITHUB_API_URL (https://api.github.com), REGISTRY_URL (https://ghcr.io),
 * DRY_RUN=1 (counts what would go, deletes nothing).
 */

interface Version {
  id: number;
  /** The digest of the manifest. */
  name: string;
  created_at: string;
  metadata?: { container?: { tags?: string[] } };
}

/** The API said 403 or 404: this token may not read or delete the package. */
class NoAccess extends Error {}

const KEEP_DEFAULT = 20;
/** An untagged version younger than this may belong to a build that still pushes. */
const YOUNG_MS = 60 * 60_000;
const PAGE_SIZE = 100;
const MAX_PAGES = 50;
const REQUEST_TIMEOUT_MS = 30_000;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const MANIFEST_TYPES = [
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') throw new Error(`${name} is not set`);
  return value;
}

const token = required('GITHUB_TOKEN');
const [owner = '', repository = ''] = required('GITHUB_REPOSITORY').split('/');
const actor = required('GITHUB_ACTOR');
const api = (process.env['GITHUB_API_URL'] || 'https://api.github.com').replace(/\/+$/, '');
const registry = (process.env['REGISTRY_URL'] || 'https://ghcr.io').replace(/\/+$/, '');
const dryRun = process.env['DRY_RUN'] === '1';

async function github(method: 'GET' | 'DELETE', path: string): Promise<Response> {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'amin-ghcr-cleanup',
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.status === 403 || response.status === 404) {
    throw new NoAccess(`${method} ${path}: HTTP ${response.status}`);
  }
  if (!response.ok) throw new Error(`${method} ${path}: HTTP ${response.status}`);
  return response;
}

/** Every version of the package, newest first. */
async function versionsOf(base: string, name: string): Promise<Version[]> {
  const all: Version[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await github(
      'GET',
      `${base}/packages/container/${name}/versions?per_page=${PAGE_SIZE}&page=${page}`,
    );
    const batch = (await response.json()) as Version[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return all.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** A token of the registry to read the manifests of the package. */
async function registryToken(name: string): Promise<string> {
  const scope = `repository:${owner.toLowerCase()}/${name}:pull`;
  const response = await fetch(
    `${registry}/token?service=ghcr.io&scope=${encodeURIComponent(scope)}`,
    {
      headers: { authorization: `Basic ${Buffer.from(`${actor}:${token}`).toString('base64')}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );
  if (!response.ok)
    throw new Error(`no token of the registry for ${name}: HTTP ${response.status}`);
  const body = (await response.json()) as { token?: unknown };
  if (typeof body.token !== 'string' || body.token === '') {
    throw new Error(`no token of the registry for ${name}`);
  }
  return body.token;
}

/** The manifests an image index names; none for the manifest of an image. */
async function childrenOf(name: string, bearer: string, digest: string): Promise<string[]> {
  const response = await fetch(
    `${registry}/v2/${owner.toLowerCase()}/${name}/manifests/${digest}`,
    {
      headers: { accept: MANIFEST_TYPES, authorization: `Bearer ${bearer}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  );
  if (!response.ok) {
    throw new Error(
      `a manifest of a kept version of ${name} cannot be read: HTTP ${response.status}`,
    );
  }
  const body = (await response.json()) as { manifests?: { digest?: unknown }[] };
  return (body.manifests ?? []).flatMap((entry) =>
    typeof entry.digest === 'string' ? [entry.digest] : [],
  );
}

/** The digests of the server's images of the package `name`. */
function serverDigests(images: string[], name: string): Set<string> {
  const digests = new Set<string>();
  for (const image of images) {
    const at = image.lastIndexOf('@');
    const reference = image.slice(0, at);
    if (reference.slice(reference.lastIndexOf('/') + 1) === name) digests.add(image.slice(at + 1));
  }
  return digests;
}

async function clean(base: string, name: string, keep: number, onServer: Set<string>) {
  const versions = await versionsOf(base, name);
  const byDigest = new Map(versions.map((found) => [found.name, found]));
  const tagged = versions.filter((found) => (found.metadata?.container?.tags ?? []).length > 0);
  const now = Date.now();
  const roots = [
    ...tagged.slice(0, keep),
    ...versions.filter((found) => onServer.has(found.name)),
    ...versions.filter(
      (found) =>
        (found.metadata?.container?.tags ?? []).length === 0 &&
        now - Date.parse(found.created_at) < YOUNG_MS,
    ),
  ].map((found) => found.name);
  // What the kept versions are made of, read from the registry before anything is deleted.
  const bearer = await registryToken(name);
  const kept = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const digest = queue.shift()!;
    if (kept.has(digest)) continue;
    kept.add(digest);
    if (byDigest.has(digest)) queue.push(...(await childrenOf(name, bearer, digest)));
  }
  const doomed = versions.filter((found) => !kept.has(found.name));
  if (!dryRun) {
    for (const found of doomed) {
      await github('DELETE', `${base}/packages/container/${name}/versions/${found.id}`);
    }
  }
  console.log(
    `${name}: ${versions.length} versions, ${versions.length - doomed.length} kept, ${doomed.length} ${dryRun ? 'to delete (dry run)' : 'deleted'}`,
  );
}

async function main(): Promise<void> {
  const keep = Number(process.env['KEEP'] || KEEP_DEFAULT);
  if (!Number.isInteger(keep) || keep < 2) throw new Error('KEEP must be a whole number from 2');
  const images = (process.env['SERVER_IMAGES'] ?? '').split(/\s+/).filter(Boolean);
  for (const image of images) {
    const at = image.lastIndexOf('@');
    if (at < 1 || !DIGEST.test(image.slice(at + 1))) {
      throw new Error('SERVER_IMAGES must be <image>@sha256:<digest> separated by spaces');
    }
  }
  const name = repository.toLowerCase();
  const packages = [name, `${name}-caddy`];
  // Both known before anything goes: a package without the server's images is not cleaned at all.
  for (const pkg of packages) {
    if (serverDigests(images, pkg).size === 0) {
      throw new Error(`the images of the server are not known for ${pkg}: nothing deleted`);
    }
  }
  const who = (await (await github('GET', `/users/${owner}`)).json()) as { type?: unknown };
  const base = who.type === 'Organization' ? `/orgs/${owner}` : `/users/${owner}`;
  for (const pkg of packages) await clean(base, pkg, keep, serverDigests(images, pkg));
}

try {
  await main();
} catch (error) {
  if (error instanceof NoAccess) {
    console.log(
      `::warning::the old images were not cleaned (${error.message}): the token of the workflow needs this repository with the role Admin in the settings of each package (Package settings → Manage Actions access)`,
    );
    process.exit(0);
  }
  console.error(`ghcr-cleanup: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
