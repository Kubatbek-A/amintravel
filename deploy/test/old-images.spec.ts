import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const DEPLOY = join(import.meta.dirname, '..');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
const APP = 'ghcr.io/kubatbek-a/amintravel';
const CADDY = 'ghcr.io/kubatbek-a/amintravel-caddy';

/**
 * docker as remove_old_images needs it: `image inspect` answers by the lines `<ref> <id>` of
 * $FAKE/refs, `image ls` by the lines `<repository> <id>` of $FAKE/images, `image rm` writes each
 * id it removes to $FAKE/removed — but refuses those of $FAKE/in-use, as Docker does.
 */
const FAKE_DOCKER = `#!/usr/bin/env bash
set -u
case "$1 $2" in
  'image inspect')
    id=$(awk -v r="\${!#}" '$1 == r { print $2 }' "$FAKE/refs")
    [ -n "$id" ] || exit 1
    echo "$id"
    ;;
  'image ls')
    awk -v r="\${!#}" '$1 == r { print $2 }' "$FAKE/images"
    ;;
  'image rm')
    shift 2
    status=0
    for id in "$@"; do
      if grep -qx "$id" "$FAKE/in-use"; then
        echo "conflict: $id is used by a container" >&2
        status=1
        continue
      fi
      echo "$id" >>"$FAKE/removed"
    done
    exit "$status"
    ;;
  *) exit 1 ;;
esac
`;

/** remove_old_images as deploy.sh defines it, run against the fake docker. */
function removeOldImages(
  options: { refs: string[]; images: string[]; inUse?: string[] },
  ...args: string[]
) {
  const root = mkdtempSync(join(tmpdir(), 'amin-images-'));
  roots.push(root);
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'docker'), FAKE_DOCKER);
  chmodSync(join(bin, 'docker'), 0o755);
  writeFileSync(join(root, 'refs'), options.refs.map((line) => `${line}\n`).join(''));
  writeFileSync(join(root, 'images'), options.images.map((line) => `${line}\n`).join(''));
  writeFileSync(join(root, 'in-use'), (options.inUse ?? []).map((id) => `${id}\n`).join(''));
  writeFileSync(join(root, 'removed'), '');
  const definition = /^remove_old_images\(\) \{\n[\s\S]*?^\}\n/m.exec(deploySh)?.[0];
  if (definition === undefined) throw new Error('deploy.sh defines no remove_old_images');
  const run = spawnSync(
    'bash',
    ['-c', `set -euo pipefail\n${definition}remove_old_images "$@"`, 'bash', ...args],
    {
      env: { ...process.env, PATH: `${bin}:${process.env['PATH']}`, FAKE: root },
      encoding: 'utf8',
    },
  );
  const removed = readFileSync(join(root, 'removed'), 'utf8').split('\n').filter(Boolean);
  return { status: run.status, removed };
}
const roots: string[] = [];

/** The old images on the server (stage 6, part 5: the images of Caddy piled up — 47 of them). */
describe('the old images a deploy removes', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  it('keeps of Caddy the new image and the one that served, though they share one tag', () => {
    const { status, removed } = removeOldImages(
      {
        refs: [`${CADDY}:2.11.7-ratelimit-0.1.0 sha256:new`, 'sha256:served sha256:served'],
        images: [
          `${CADDY} sha256:new`,
          `${CADDY} sha256:served`,
          `${CADDY} sha256:old1`,
          `${CADDY} sha256:old2`,
          `${CADDY} sha256:old1`,
          `${APP} sha256:app`,
        ],
      },
      CADDY,
      `${CADDY}:2.11.7-ratelimit-0.1.0`,
      'sha256:served',
    );

    expect(status).toBe(0);
    expect(removed.sort()).toEqual(['sha256:old1', 'sha256:old2']);
  });

  it('keeps of the application its new and its previous image, as before', () => {
    const { removed } = removeOldImages(
      {
        refs: [`${APP}:new sha256:n`, `${APP}:previous sha256:p`],
        images: [`${APP} sha256:n`, `${APP} sha256:p`, `${APP} sha256:o`, `${CADDY} sha256:c`],
      },
      APP,
      `${APP}:new`,
      `${APP}:previous`,
    );

    expect(removed).toEqual(['sha256:o']);
  });

  it('keeps only what exists of what it is told to keep: the first deploy has no previous image', () => {
    const { removed } = removeOldImages(
      { refs: [`${APP}:new sha256:n`], images: [`${APP} sha256:n`, `${APP} sha256:o`] },
      APP,
      `${APP}:new`,
      '',
    );

    expect(removed).toEqual(['sha256:o']);
  });

  it('never fails the deploy for an image a container still uses', () => {
    const { status, removed } = removeOldImages(
      {
        refs: [`${CADDY}:tag sha256:new`],
        images: [`${CADDY} sha256:new`, `${CADDY} sha256:running`, `${CADDY} sha256:old`],
        inUse: ['sha256:running'],
      },
      CADDY,
      `${CADDY}:tag`,
    );

    expect(status).toBe(0);
    expect(removed).toEqual(['sha256:old']);
  });

  it('is what deploy.sh does after the switch, with the Caddy image that served taken before its tag moves', () => {
    const taken = deploySh.indexOf('PREVIOUS_CADDY_ID=$(');
    const retagged = deploySh.indexOf('use_image "$CADDY_IMAGE"');

    expect(deploySh).toMatch(/^PREVIOUS_CADDY_IMAGE=\$\{CADDY_IMAGE:-\}$/m);
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThan(retagged);
    expect(deploySh).toContain(
      'remove_old_images "${NEW_IMAGE%:*}" "$NEW_IMAGE" "${PREVIOUS_IMAGE:-}"',
    );
    expect(deploySh).toContain(
      'remove_old_images "${CADDY_IMAGE%:*}" "$CADDY_IMAGE" "$PREVIOUS_CADDY_ID"',
    );
    expect(deploySh).not.toMatch(/image prune\b[^\n]*(-a\b|--all\b)/);
  });
});
