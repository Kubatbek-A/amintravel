import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DEPLOY = join(import.meta.dirname, '..');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
const workflow = readFileSync(join(DEPLOY, '..', '.github', 'workflows', 'deploy.yml'), 'utf8');

/** RELEASE_FILES of deploy.sh: what a deploy takes in from incoming/. */
function releaseFiles(): string[] {
  const match = /^RELEASE_FILES=\(([^)]*)\)$/m.exec(deploySh);
  return (match?.[1] ?? '').split(/\s+/).filter(Boolean);
}

/** The files the workflow «Deploy» uploads to /opt/amin/incoming/. */
function uploadedFiles(): string[] {
  const files: string[] = [];
  for (const line of workflow.split('\n')) {
    if (!line.trim().startsWith('scp ')) continue;
    const to = /"\$target:\/opt\/amin\/incoming\/([^"]*)"/.exec(line)?.[1] ?? '';
    for (const word of line.trim().split(/\s+/)) {
      if (word.startsWith('deploy/'))
        files.push(to + word.slice('deploy/'.length).replace(/^.*\//, ''));
    }
  }
  return files.sort();
}

describe('the release files', () => {
  it('deploy.sh takes in the backup scripts', () => {
    expect(releaseFiles()).toEqual([
      'compose.yaml',
      'caddy/Caddyfile',
      'deploy.sh',
      'backup-lib.sh',
      'backup.sh',
      'backup-check.sh',
      'monitor-setup.sh',
    ]);
  });

  it('the workflow uploads every file deploy.sh takes in, and each is in the repository', () => {
    expect(uploadedFiles()).toEqual([...releaseFiles()].sort());
    for (const file of releaseFiles()) expect(existsSync(join(DEPLOY, file))).toBe(true);
  });

  it('a refused deploy puts its files back by a rename: a backup.sh waiting for the lock reads on in the file it opened', () => {
    const body = /^restore_files\(\) \{\n([\s\S]*?)\n\}$/m.exec(deploySh)?.[1] ?? '';
    expect(body).toMatch(/cp -p "previous\/[^"]+" "\$file\.new"/);
    expect(body).toMatch(/mv -f "\$file\.new" "\$file"/);
  });

  it('every script of deploy/ is valid bash', () => {
    const scripts = readdirSync(DEPLOY).filter((name) => name.endsWith('.sh'));
    expect(scripts.length).toBeGreaterThanOrEqual(5);
    for (const script of scripts) {
      const result = spawnSync('bash', ['-n', join(DEPLOY, script)], { encoding: 'utf8' });
      expect({ script, status: result.status, stderr: result.stderr }).toEqual({
        script,
        status: 0,
        stderr: '',
      });
    }
  });
});
