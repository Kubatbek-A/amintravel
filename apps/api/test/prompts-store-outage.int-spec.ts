import type pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool } from '../src/db/client.js';

/** The prompts while the database does not answer: a turn goes on with what was read before. */
describe('the prompts when the database does not answer', () => {
  const pools: pg.Pool[] = [];
  const store = () => {
    const pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    pools.push(pool);
    return { pool, store: new PromptsStore(createDb(pool), pool) };
  };

  afterAll(async () => {
    for (const pool of pools) if (!pool.ended) await pool.end();
  });

  it('gives the versions read before, even stale ones, when a new read fails', async () => {
    const { pool, store: prompts } = store();
    const read = await prompts.active();
    prompts.invalidate();
    await pool.end();

    const again = await prompts.active();

    expect(again).toBe(read);
    // The role's third version is of migration 0058 (stage 10, part 12), the fourth of 0064 (part 25).
    expect(again.get('system.role')?.version).toBe(4);
  });

  it('fails when nothing was read yet', async () => {
    const { pool, store: prompts } = store();
    await pool.end();

    await expect(prompts.active()).rejects.toThrow();
  });
});
