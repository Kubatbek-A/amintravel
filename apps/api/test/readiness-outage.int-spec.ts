import type { ReadinessResponse } from '@amin/contracts';
import { ReadinessResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/** Nothing listens on port 1: every connection attempt is refused at once. */
const UNREACHABLE_DATABASE_URL = 'postgres://amin:amin@127.0.0.1:1/amin';

describe('readiness while the database is unreachable', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({
      databaseUrl: UNREACHABLE_DATABASE_URL,
      logLevel: 'info',
      logDestination: capture.destination,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const probe = async (): Promise<{ status: number; body: ReadinessResponse }> => {
    const res = await app.inject({ method: 'GET', url: '/api/health/ready' });
    return { status: res.statusCode, body: ReadinessResponseSchema.parse(res.json()) };
  };

  it('starts anyway and answers 503 in the readiness shape', async () => {
    expect(await probe()).toEqual({
      status: 503,
      body: { status: 'unavailable', database: 'unavailable' },
    });
  });

  it('logs the outage once, at warn level, and not again for the next probes', async () => {
    await probe();
    await probe();

    const outage = capture.entries().filter((entry) => entry.msg === 'database unavailable');
    expect(outage).toHaveLength(1);
    expect(outage[0]).toMatchObject({ level: 40, err: { code: 'ECONNREFUSED' } });
    // Not an exception: no error-level line, and probes stay out of the request log.
    expect(capture.entries().filter((entry) => entry.level === 50)).toEqual([]);
    expect(capture.entries().filter((entry) => 'res' in entry)).toEqual([]);
  });
});
