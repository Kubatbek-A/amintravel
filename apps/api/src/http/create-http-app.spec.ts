import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import { createHttpApp } from './create-http-app.js';

describe('createHttpApp', () => {
  let emptyDir: string;

  beforeAll(async () => {
    emptyDir = await mkdtemp(join(tmpdir(), 'amin-no-admin-'));
  });

  afterAll(async () => {
    await rm(emptyDir, { recursive: true, force: true });
  });

  it('refuses to start when ADMIN_DIST_DIR names a directory without a built panel', async () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      LOG_LEVEL: 'silent',
      ADMIN_DIST_DIR: emptyDir,
    });

    await expect(createHttpApp(config)).rejects.toThrow(
      `ADMIN_DIST_DIR has no index.html: ${emptyDir}`,
    );
  });
});
