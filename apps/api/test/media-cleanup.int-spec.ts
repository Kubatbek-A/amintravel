import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplicationContext } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { CleanupService, PARTIAL_FILE_MAX_AGE_MS } from '../src/worker/cleanup.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';

/** The cleanup of the files of messages a killed worker left half-written (stage 3, part 5). */
describe('the cleanup of half-written files', () => {
  let app: INestApplicationContext;
  let mediaDir: string;

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-media-cleanup-'));
    app = await createWorkerApp(
      loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        DATABASE_URL: inject('databaseUrl'),
        MEDIA_DIR: mediaDir,
        AMIN_RELEASE_CHECK: '1',
      }),
    );
  });

  afterAll(async () => {
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('removes those older than a day from MEDIA_DIR, and keeps the files and the fresh ones', async () => {
    const month = join(mediaDir, 'whatsapp/2026/10');
    await mkdir(month, { recursive: true });
    const old = new Date(Date.now() - PARTIAL_FILE_MAX_AGE_MS - 60_000);
    await writeFile(join(month, 'abc-1.0123456789ab.part'), 'half');
    await utimes(join(month, 'abc-1.0123456789ab.part'), old, old);
    await writeFile(join(month, 'abc-2.0123456789ab.part'), 'being written');
    await writeFile(join(month, 'abc-3'), 'whole');
    await utimes(join(month, 'abc-3'), old, old);

    // The sweep runs in the first quarter of an hour only: the next whole hour is such a time.
    const hour = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
    const result = await app.get(CleanupService).run(hour);

    expect(result.partialFiles).toBe(1);
    expect((await readdir(month)).sort()).toEqual(['abc-2.0123456789ab.part', 'abc-3']);
  });
});
