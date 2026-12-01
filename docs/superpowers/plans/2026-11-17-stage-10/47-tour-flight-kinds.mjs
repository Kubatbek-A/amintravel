// Read only (stage 10, part 47 — the task of 01.12.2026, task 3, point 4): every different name of
// a tour of the offers stored in the last 30 days, of each supplier, with the kind of its flight as
// flightKindOf decides it and by what — the name (block, charter, GDS, regular), the supplier's
// mark (`regularFlight`, SAMO `freightExternal`) or neither (a charter then); then the names with
// none of those words, for the owner to check. Writes nothing. On the server (the image of the
// worker has dist/ and the node_modules of the api):
//   docker exec -i -w /app/api amin-worker-1 node --input-type=module - < docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pg = createRequire(join(root, 'package.json'))('pg');
const { CHARTER_TOUR, REGULAR_TOUR, flightKindOf } = await import(
  pathToFileURL(join(root, 'dist/search/flight-kind.js')).href
);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query(`
    SELECT s.code AS supplier, o.raw->>'tour' AS tour, o.raw->>'regularFlight' AS mark,
           count(*)::int AS offers, min(o.created_at) AS first_at, max(o.created_at) AS last_at
    FROM offers o JOIN suppliers s ON s.id = o.supplier_id
    WHERE o.created_at > now() - interval '30 days'
    GROUP BY 1, 2, 3
    ORDER BY 1, 2, 3`);
  const by = (tour, mark) =>
    tour !== null && (CHARTER_TOUR.test(tour) || REGULAR_TOUR.test(tour))
      ? 'name'
      : mark !== null
        ? 'mark'
        : 'neither';
  const oldest = rows.reduce((at, row) => (at === null || row.first_at < at ? row.first_at : at), null);
  console.log(`offers since ${oldest?.toISOString() ?? '-'}: ${rows.length} names with marks`);
  console.log('supplier\tkind\tby\tmark\toffers\ttour');
  for (const row of rows) {
    const regular = row.mark === null ? undefined : row.mark === 'true';
    const kind = flightKindOf(row.tour ?? undefined, regular);
    console.log(
      [row.supplier, kind, by(row.tour, row.mark), row.mark ?? '-', row.offers, row.tour ?? '-'].join('\t'),
    );
  }
  console.log('\nnames without block, charter, GDS, regular (kind by the mark, else a charter):');
  const bare = new Map();
  for (const row of rows.filter((one) => by(one.tour, one.mark) !== 'name')) {
    const key = `${row.supplier}\t${row.tour ?? '-'}`;
    const kinds = bare.get(key) ?? new Set();
    kinds.add(flightKindOf(row.tour ?? undefined, row.mark === null ? undefined : row.mark === 'true'));
    bare.set(key, kinds);
  }
  for (const [key, kinds] of bare) console.log(`${key}\t${[...kinds].join(', ')}`);
} finally {
  await client.end();
}
