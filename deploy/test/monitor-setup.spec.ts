import { afterEach, describe, expect, it } from 'vitest';
import { BASE_ENV, FakeServer } from './server.js';

const API_KEY = 'apikey_0123456789abcdef';

let server: FakeServer;
afterEach(() => server.remove());

/** The bodies curl was given, one per call. */
function bodies(): Record<string, unknown>[] {
  return server
    .seen('curl.calls')
    .split('\n')
    .filter(Boolean)
    .map(
      (call) =>
        JSON.parse(/--data-raw (\{\S*\})/.exec(call)?.[1] ?? '{}') as Record<string, unknown>,
    );
}

/** The checks of the external monitor (stage 6, part 2): made once by hand, with the API key. */
describe('monitor-setup.sh', () => {
  it('asks nothing without the API key', () => {
    server = new FakeServer();
    const result = server.run('monitor-setup.sh');

    expect(result.status).toBe(1);
    expect(result.output).toContain('MONITOR_API_KEY is not set');
    expect(server.seen('curl.calls')).toBe('');
  });

  it('makes or updates the nine checks, the key on the standard input of curl only', () => {
    server = new FakeServer([...BASE_ENV, `MONITOR_API_KEY=${API_KEY}`]);
    server.set('curl.http', '201');
    const result = server.run('monitor-setup.sh');

    expect(result.status).toBe(0);
    expect(result.output.trim().split('\n')).toHaveLength(9);
    expect(result.output).not.toContain(API_KEY);
    expect(server.seen('curl.calls')).not.toContain(API_KEY);
    expect(server.seen('curl.config').split('\n').filter(Boolean)).toEqual(
      Array.from({ length: 9 }, () => `header = "X-Api-Key: ${API_KEY}"`),
    );
    for (const call of server.seen('curl.calls').split('\n').filter(Boolean)) {
      expect(call).toContain('https://healthchecks.io/api/v3/checks/');
    }
    expect(bodies().map((body) => body['slug'])).toEqual([
      'amin-heartbeat',
      'amin-whatsapp',
      'amin-openai',
      'amin-suppliers',
      'amin-queue',
      'amin-disk',
      'amin-public',
      'amin-backup',
      'amin-backup-check',
    ]);
    expect(bodies()[0]).toEqual({
      name: 'amin-heartbeat',
      slug: 'amin-heartbeat',
      timeout: 60,
      grace: 300,
      channels: '*',
      unique: ['name'],
    });
  });

  it('names the checks the monitor refused, and ends with code 1', () => {
    server = new FakeServer([...BASE_ENV, `MONITOR_API_KEY=${API_KEY}`]);
    server.set('curl.http', '401');
    const result = server.run('monitor-setup.sh');

    expect(result.status).toBe(1);
    expect(result.output).toContain('amin-heartbeat: FAILED (HTTP 401)');
    expect(result.output).not.toContain(API_KEY);
  });
});
