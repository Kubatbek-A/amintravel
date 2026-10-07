import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  CONNECTION_TIMEOUT_MS,
  connectionStillUsable,
  IDLE_TIMEOUT_MS,
  KEEP_ALIVE_INITIAL_DELAY_MS,
  poolConfig,
  QUERY_TIMEOUT_MS,
  STATEMENT_TIMEOUT_MS,
} from './client.js';

describe('poolConfig', () => {
  it('spells out every limit of the pool', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
      DATABASE_POOL_MAX: '4',
    });

    expect(poolConfig(config, 'amin-web')).toEqual({
      connectionString: 'postgres://amin:amin@127.0.0.1:55432/amin',
      application_name: 'amin-web',
      max: 4,
      idleTimeoutMillis: IDLE_TIMEOUT_MS,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      statement_timeout: STATEMENT_TIMEOUT_MS,
      query_timeout: QUERY_TIMEOUT_MS,
      keepAlive: true,
      keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
    });
  });

  it('keeps the limits in the range a small server can afford', () => {
    expect(STATEMENT_TIMEOUT_MS).toBe(15_000);
    expect(CONNECTION_TIMEOUT_MS).toBe(5_000);
    expect(IDLE_TIMEOUT_MS).toBe(30_000);
    expect(QUERY_TIMEOUT_MS).toBe(20_000);
    expect(KEEP_ALIVE_INITIAL_DELAY_MS).toBe(10_000);
  });
});

describe('connectionStillUsable', () => {
  const pgError = (code: string): Error =>
    Object.assign(new pg.DatabaseError('boom', 0, 'error'), { code });

  it('is true for an error PostgreSQL answered over a working connection', () => {
    expect(connectionStillUsable(pgError('23505'))).toBe(true);
    expect(connectionStillUsable(pgError('57014'))).toBe(true);
  });

  it('is false for connection failures and server shutdowns', () => {
    expect(connectionStillUsable(pgError('08006'))).toBe(false);
    expect(connectionStillUsable(pgError('57P01'))).toBe(false);
  });

  it('is false for anything that is not a PostgreSQL error', () => {
    expect(connectionStillUsable(new Error('socket hang up'))).toBe(false);
    expect(connectionStillUsable(undefined)).toBe(false);
  });

  it('finds the PostgreSQL error behind a wrapping error', () => {
    const wrapped = new Error('Failed query', { cause: pgError('23514') });

    expect(connectionStillUsable(wrapped)).toBe(true);
  });
});
