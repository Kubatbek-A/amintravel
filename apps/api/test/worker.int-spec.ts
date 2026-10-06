import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { HeartbeatService } from '../src/worker/heartbeat.service.js';
import { createLogCapture } from './support/log-capture.js';

// Far below what the environment may set: those limits protect deployments, a test wants speed.
const HEARTBEAT_MS = 20;

// One application for the whole file: the logger is created once per process.
describe('worker role', () => {
  const capture = createLogCapture();
  let app: INestApplicationContext;
  let heartbeat: HeartbeatService;
  let closed = false;

  beforeAll(async () => {
    const config = {
      ...loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'debug', DATABASE_URL: inject('databaseUrl') }),
      WORKER_HEARTBEAT_MS: HEARTBEAT_MS,
    };
    app = await createWorkerApp(config, { logDestination: capture.destination });
    heartbeat = app.get(HeartbeatService);
  });

  afterAll(async () => {
    if (!closed) await app.close();
  });

  it('announces the start once, at info level, with the configured interval', () => {
    const started = capture.entries().filter((entry) => entry.msg === 'worker started');

    expect(started).toHaveLength(1);
    expect(started[0]).toMatchObject({
      level: 30,
      context: 'HeartbeatService',
      heartbeatMs: HEARTBEAT_MS,
    });
  });

  it('keeps beating and logs each beat at debug level', async () => {
    await vi.waitFor(() => {
      expect(heartbeat.beatCount).toBeGreaterThanOrEqual(3);
    });

    const beats = capture.entries().filter((entry) => entry.msg === 'heartbeat');
    expect(beats.length).toBeGreaterThanOrEqual(3);
    expect(beats[0]).toMatchObject({ level: 20, context: 'HeartbeatService', beats: 1 });
    expect(beats[2]).toMatchObject({ level: 20, beats: 3 });
  });

  it('stops beating on close() and reports how many beats it made', async () => {
    await app.close();
    closed = true;
    const beatsAtClose = heartbeat.beatCount;

    await sleep(HEARTBEAT_MS * 4);

    expect(heartbeat.beatCount).toBe(beatsAtClose);
    const stopped = capture.entries().filter((entry) => entry.msg === 'worker stopped');
    expect(stopped).toHaveLength(1);
    expect(stopped[0]).toMatchObject({ level: 30, beats: beatsAtClose });
  });
});
