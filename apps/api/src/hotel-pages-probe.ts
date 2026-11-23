import { loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import {
  listHotelsAtKompas,
  pagesProbeReport,
  parsePagesProbeArgs,
  probeHotelPages,
} from './hotels/hotel-pages-probe.js';
import { KOMPAS_PAGES_DEFAULTS, KompasPages } from './hotels/kompas-pages.js';
import { createStandaloneLogger } from './logging/logger.js';
import type { QueueService } from './queue/queue.module.js';

// The pages of the agency's hotels at Kompas (stage 10, part 23), in the worker's container:
// `docker compose exec -T worker node dist/hotel-pages-probe.js [--limit <pages>] [--again]`.
// Reads the page of every hotel of the list (`priority_hotels`, the hotels) at Kompas that has one
// and was not read within 30 days (`--again`: those too) as the worker reads it — one request at a
// time, two seconds apart — and keeps what it reads; prints how many were read, how many have no
// page, how many were refused by the name (both names). Nothing of a customer. Exit code 1 on a
// failure, 2 on bad arguments.
const parsed = parsePagesProbeArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(2);
}
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'hotel-pages-probe');
// Its own small pool, like the migrator: the command runs outside the application.
const pool = createPool(config, 'amin-hotel-pages-probe', () => undefined);
try {
  const db = createDb(pool);
  // The line of each page read stays out of the report: the outcome says it all.
  const quiet = { info: () => undefined, warn: () => undefined };
  const noQueue = {
    enqueue: () => Promise.reject(new Error('the probe queues nothing')),
  } as unknown as Pick<QueueService, 'enqueue'>;
  const pages = new KompasPages(db, noQueue, KOMPAS_PAGES_DEFAULTS, quiet);
  const list = await listHotelsAtKompas(db);
  const outcome = await probeHotelPages(list.hotels, pages, parsed.args);
  process.stdout.write(pagesProbeReport({ ...outcome, rowsWithoutHotel: list.rowsWithoutHotel }));
} catch (error) {
  logger.error({ err: error }, 'the probe of the pages of the hotels failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
