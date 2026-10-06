import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  CONNECTION_TIMEOUT_MS,
  IDLE_TIMEOUT_MS,
  poolConfig,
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
    });
  });

  it('keeps the limits in the range a small server can afford', () => {
    expect(STATEMENT_TIMEOUT_MS).toBe(15_000);
    expect(CONNECTION_TIMEOUT_MS).toBe(5_000);
    expect(IDLE_TIMEOUT_MS).toBe(30_000);
  });
});
