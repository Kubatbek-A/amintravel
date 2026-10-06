import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { READINESS_QUERY_TIMEOUT_MS, ReadinessService } from './readiness.service.js';

describe('ReadinessService', () => {
  /** A pool whose probe query succeeds or fails on demand. */
  function build() {
    const query = vi.fn<() => Promise<unknown>>();
    const logger = { info: vi.fn(), warn: vi.fn() };
    const service = new ReadinessService(
      { query } as unknown as pg.Pool,
      logger as unknown as PinoLogger,
    );
    return { service, query, logger };
  }

  it('probes the database with a short query timeout', async () => {
    const { service, query } = build();
    query.mockResolvedValue({ rows: [] });

    await expect(service.check()).resolves.toEqual({ status: 'ok', database: 'ok' });

    expect(query).toHaveBeenCalledWith({
      text: 'SELECT 1',
      query_timeout: READINESS_QUERY_TIMEOUT_MS,
    });
    expect(READINESS_QUERY_TIMEOUT_MS).toBe(2_000);
  });

  it('logs an outage once when it begins and once when it ends, not on every probe', async () => {
    const { service, query, logger } = build();
    const down = new Error('connect ECONNREFUSED 127.0.0.1:1');
    query.mockResolvedValueOnce({ rows: [] });
    query.mockRejectedValueOnce(down);
    query.mockRejectedValueOnce(down);
    query.mockResolvedValueOnce({ rows: [] });
    query.mockResolvedValueOnce({ rows: [] });

    const results = [];
    for (let i = 0; i < 5; i += 1) results.push((await service.check()).status);

    expect(results).toEqual(['ok', 'unavailable', 'unavailable', 'ok', 'ok']);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith({ err: down }, 'database unavailable');
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith('database available again');
  });

  it('does not announce availability on the first successful probe', async () => {
    const { service, query, logger } = build();
    query.mockResolvedValue({ rows: [] });

    await service.check();

    expect(logger.info).not.toHaveBeenCalled();
  });
});
