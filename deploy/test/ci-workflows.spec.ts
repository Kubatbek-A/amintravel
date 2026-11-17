import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const workflow = (name: string) => readFileSync(join(ROOT, '.github', 'workflows', name), 'utf8');
const ci = workflow('ci.yml');
const scripts = (
  JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }
).scripts;

/** The items of the YAML list under `key:`, one `- 'item'` per line, as the workflows write them. */
function list(text: string, key: string): string[] {
  const match = new RegExp(`^( *)${key}:\\n((?:\\1 +- .*\\n)+)`, 'm').exec(text);
  return (match?.[2] ?? '')
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/^- /, '')
        .replace(/^'(.*)'$/, '$1'),
    )
    .filter(Boolean);
}

/** The jobs of ci.yml: the text of each, by its key. */
function jobs(): Map<string, string> {
  const body = ci.slice(ci.indexOf('\njobs:\n'));
  const parts = body.split(/^ {2}(?=[a-z][a-z0-9-]*:$)/m).slice(1);
  return new Map(parts.map((part) => [part.slice(0, part.indexOf(':')), part]));
}

describe('the workflows of CI', () => {
  it('a push of documents only runs «Docs», not «CI»: the same paths, left out of one, taken by the other', () => {
    const documents = ['**.md', 'docs/**', 'reports/**', 'research_notes/**'];
    expect(list(ci, 'paths-ignore')).toEqual(documents);
    expect(list(workflow('docs.yml'), 'paths')).toEqual(documents);
  });

  it('the deploy treats as documents exactly what CI leaves out', () => {
    expect(workflow('deploy.yml')).toContain(
      "grep -vqE '(\\.md$|^docs/|^reports/|^research_notes/)'",
    );
    expect(list(ci, 'paths-ignore')).toEqual([
      '**.md',
      'docs/**',
      'reports/**',
      'research_notes/**',
    ]);
  });

  it('the deploy waits for the workflow named CI, all of whose jobs must pass', () => {
    expect(ci).toMatch(/^name: CI$/m);
    expect(workflow('deploy.yml')).toMatch(/^ {4}workflows: \[CI\]$/m);
    expect(workflow('deploy.yml')).toContain("github.event.workflow_run.conclusion == 'success'");
  });

  it('a job split in parts runs every part once: the matrix is 1…N for the N of its command', () => {
    const split = [...jobs()].filter(([, text]) => text.includes('matrix.shard'));
    expect(split.map(([name]) => name)).toEqual(['unit', 'integration']);
    for (const [name, text] of split) {
      const counts = new Set([...text.matchAll(/matrix\.shard \}\}\/(\d+)/g)].map((m) => m[1]));
      expect({ name, counts: [...counts] }).toEqual({ name, counts: [expect.any(String)] });
      const n = Number([...counts][0]);
      const shards = /^ +shard: \[([^\]]*)\]$/m.exec(text)?.[1]?.split(',').map(Number);
      expect({ name, shards }).toEqual({
        name,
        shards: Array.from({ length: n }, (_, i) => i + 1),
      });
    }
  });

  it('the unit and the integration jobs together run every test project, each once', () => {
    expect(scripts['test:unit']).toBe("vitest run --project '!api (integration)'");
    expect(scripts['test:integration']).toBe("vitest run --project 'api (integration)'");
    expect(scripts.test).toBe('vitest run');
    expect(jobs().get('unit')).toMatch(/run: pnpm test:unit --shard /);
    expect(jobs().get('integration')).toMatch(/run: pnpm test:integration --shard /);
  });
});
