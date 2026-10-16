import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Secret } from '../config/secret.js';
import { MonitorPinger } from './monitor-pinger.js';

const KEY = 'pingkey_0123456789';

/** A request the fake monitor got. */
interface Received {
  method: string;
  path: string;
  body: string;
}

/**
 * The ping of the external monitor (Healthchecks.io; stage 6, part 2), against a fake monitor on
 * this machine: nothing without a key; the check's address with the key, `/fail` for a failure;
 * the body as given; a refusal or no answer — one line of the log, never the key.
 */
describe('the ping of the external monitor', () => {
  const received: Received[] = [];
  const warnings: Record<string, unknown>[] = [];
  const logger = {
    warn: (fields: Record<string, unknown>, msg: string) => warnings.push({ ...fields, msg }),
  } as unknown as PinoLogger;
  let answer = 200;
  let server: Server;
  let base: string;

  const pinger = (key: string | undefined, url = base) =>
    new MonitorPinger(
      { pingKey: key === undefined ? undefined : new Secret(key), pingBaseUrl: url },
      logger,
    );

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => (body += chunk));
      request.on('end', () => {
        received.push({ method: request.method ?? '', path: request.url ?? '', body });
        response.statusCode = answer;
        response.end('OK');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    received.length = 0;
    warnings.length = 0;
    answer = 200;
  });

  it('sends nothing without a key', async () => {
    const off = pinger(undefined);
    expect(off.enabled).toBe(false);
    expect(await off.ping('amin-queue', true, 'dead_letter -')).toBe(false);
    expect(received).toEqual([]);
  });

  it('pings a check, well or failing, with the body it is given', async () => {
    const on = pinger(KEY);
    expect(on.enabled).toBe(true);
    expect(await on.ping('amin-heartbeat', false, 'open 0')).toBe(true);
    expect(await on.ping('amin-queue', true, 'dead_letter -\nqueue_stuck ai.reply')).toBe(true);

    expect(received).toEqual([
      { method: 'POST', path: `/${KEY}/amin-heartbeat`, body: 'open 0' },
      {
        method: 'POST',
        path: `/${KEY}/amin-queue/fail`,
        body: 'dead_letter -\nqueue_stuck ai.reply',
      },
    ]);
  });

  it('says when the monitor refused: the check and the status, never the key', async () => {
    answer = 404;
    expect(await pinger(KEY).ping('amin-disk', true, 'disk_low -')).toBe(false);

    expect(warnings).toEqual([{ slug: 'amin-disk', status: 404, msg: 'monitor ping refused' }]);
    expect(JSON.stringify(warnings)).not.toContain(KEY);
  });

  it('gives up on a monitor that does not answer, without its address in the log', async () => {
    expect(await pinger(KEY, 'http://127.0.0.1:9').ping('amin-public', false, 'ok')).toBe(false);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ slug: 'amin-public', msg: 'monitor ping failed' });
    expect(JSON.stringify(warnings)).not.toContain(KEY);
    expect(JSON.stringify(warnings)).not.toContain('127.0.0.1');
  });
});
