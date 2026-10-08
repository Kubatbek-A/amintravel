// Runs after `vite build` and fails when a chunk makes zod try `new Function()` before
// z.config({ jitless: true }) has run. The page's CSP forbids that (script-src 'self') and the
// browser reports a violation. The code splitting once put zod and the @amin/contracts schemas into
// a chunk that the entry imports, so they ran before the entry's own code set jitless.
//
// The chunks that the entry depends on run before the entry's code, so each of them is loaded here
// on its own, the way the browser would run it. A chunk that imports the entry (a lazy section)
// runs only after the entry's code and is left out: it cannot be loaded without a browser page.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dist = join(import.meta.dirname, '..', 'dist');
const assets = join(dist, 'assets');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const entries = new Set(
  [...html.matchAll(/<script type="module"[^>]*src="\/assets\/([^"]+)"/g)].flatMap(
    (m) => m[1] ?? [],
  ),
);
if (entries.size === 0) throw new Error('check-no-eval: no entry script found in dist/index.html');

// zod probes with `new Function("")`; any construction of Function from bundle code counts.
const probes: string[] = [];
let current = '';
const RealFunction = Function;
globalThis.Function = new Proxy(RealFunction, {
  construct(target, args: string[]) {
    probes.push(current);
    return Reflect.construct(target, args);
  },
  apply(target, thisArg, args: string[]) {
    probes.push(current);
    return Reflect.apply(target, thisArg, args) as unknown;
  },
});

// Static imports between chunks: `from"./x.js"` and `import"./x.js"`.
const imports = new Map<string, string[]>();
for (const file of readdirSync(assets).filter((f) => f.endsWith('.js'))) {
  const code = readFileSync(join(assets, file), 'utf8');
  imports.set(
    file,
    [...code.matchAll(/(?:from|import)\s*["'`]\.\/([^"'`]+\.js)["'`]/g)].flatMap((m) => m[1] ?? []),
  );
}
const reachesEntry = (file: string, seen = new Set<string>()): boolean => {
  if (entries.has(file)) return true;
  if (seen.has(file)) return false;
  seen.add(file);
  return (imports.get(file) ?? []).some((dep) => reachesEntry(dep, seen));
};
const chunks = [...imports.keys()].filter((f) => !reachesEntry(f));
if (chunks.length === 0)
  throw new Error('check-no-eval: no chunk to load: the check would pass on anything');
for (const chunk of chunks) {
  current = chunk;
  await import(pathToFileURL(join(assets, chunk)).href);
}
globalThis.Function = RealFunction;

if (probes.length > 0) {
  console.error(
    `check-no-eval: zod tried new Function() while loading ${[...new Set(probes)].join(', ')} (or a chunk it imports): ` +
      'a schema was built before z.config({ jitless: true }) ran (see src/zod-setup.ts)',
  );
  process.exit(1);
}
console.log(`check-no-eval: ${chunks.length} chunks load without new Function()`);
