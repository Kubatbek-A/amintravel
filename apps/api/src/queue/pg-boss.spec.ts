import type pg from 'pg';
import { describe, expect, it } from 'vitest';
import { bossOptions } from './pg-boss.js';

/** Never queried: the options only close over it. */
const pool = {} as pg.Pool;

describe('bossOptions', () => {
  it('lets the web role only send: no maintenance, no schedules, no registry row', () => {
    expect(bossOptions({ pool, role: 'web' })).toMatchObject({
      supervise: false,
      schedule: false,
      registerInstance: false,
      instanceName: 'amin-web',
      migrate: false,
      createSchema: false,
    });
  });

  it('lets the worker run maintenance and turn schedules into jobs', () => {
    expect(bossOptions({ pool, role: 'worker' })).toMatchObject({
      supervise: true,
      schedule: true,
      registerInstance: true,
      instanceName: 'amin-worker',
    });
  });

  it('keeps the candidate worker of a release check from creating jobs from schedules', () => {
    expect(bossOptions({ pool, role: 'worker', releaseCheck: true })).toMatchObject({
      supervise: true,
      schedule: false,
      registerInstance: true,
      instanceName: 'amin-worker-release-check',
    });
  });

  it('ignores the release check for the web role', () => {
    expect(bossOptions({ pool, role: 'web', releaseCheck: true })).toMatchObject({
      schedule: false,
      instanceName: 'amin-web',
    });
  });
});
