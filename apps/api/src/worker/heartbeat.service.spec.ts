import type { PinoLogger } from 'nestjs-pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config/config.js';
import { HeartbeatService } from './heartbeat.service.js';

const HEARTBEAT_MS = 15_000;

describe('HeartbeatService', () => {
  const logger = { info: vi.fn(), debug: vi.fn() };
  let service: HeartbeatService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new HeartbeatService(
      loadConfig({
        DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
        WORKER_HEARTBEAT_MS: String(HEARTBEAT_MS),
      }),
      logger as unknown as PinoLogger,
    );
  });

  afterEach(() => {
    service.onApplicationShutdown();
    vi.useRealTimers();
  });

  it('beats once per configured interval, and not before the first one has passed', () => {
    service.onApplicationBootstrap();

    vi.advanceTimersByTime(HEARTBEAT_MS - 1);
    expect(service.beatCount).toBe(0);

    vi.advanceTimersByTime(1);
    expect(service.beatCount).toBe(1);

    vi.advanceTimersByTime(2 * HEARTBEAT_MS);
    expect(service.beatCount).toBe(3);
    expect(logger.debug).toHaveBeenLastCalledWith({ beats: 3 }, 'heartbeat');
  });

  it('does not beat after shutdown', () => {
    service.onApplicationBootstrap();
    vi.advanceTimersByTime(HEARTBEAT_MS);

    service.onApplicationShutdown('SIGTERM');
    vi.advanceTimersByTime(5 * HEARTBEAT_MS);

    expect(service.beatCount).toBe(1);
    expect(logger.info).toHaveBeenLastCalledWith({ signal: 'SIGTERM', beats: 1 }, 'worker stopped');
  });
});
