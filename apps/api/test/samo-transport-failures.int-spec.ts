import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import { SAMO_TRANSPORT_DEFAULTS, SamoTransport } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierFailure } from '../src/suppliers/supplier-error-log.js';
import { FakeSamoServer } from './support/fake-samo-server.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-FAILURES-LEAKCHECK';

const quiet = { debug: () => undefined, warn: () => undefined };

/** What a call ended with: its value, or the reason it rejected. */
const outcome = (call: Promise<unknown>): Promise<unknown> =>
  call.then(
    (value) => value,
    (reason: unknown) => reason,
  );

/** The transport tells a listener of every failed call: what the supplier error log records. */
describe('SamoTransport and the listener of failures', () => {
  let fake: FakeSamoServer;
  let failures: SupplierFailure[] = [];

  const transport = (onFailure: (failure: SupplierFailure) => void, timeoutMs?: number) =>
    new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: quiet,
      limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, ...(timeoutMs ? { timeoutMs } : {}) }),
      onFailure,
    });
  const recording = (timeoutMs?: number) =>
    transport((failure) => failures.push(failure), timeoutMs);

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  afterEach(() => {
    fake.reset();
    // Nothing the listener got holds the token or the address of the request.
    const told = JSON.stringify(failures);
    expect(told).not.toContain('LEAKCHECK');
    expect(told).not.toContain('127.0.0.1');
    failures = [];
  });

  afterAll(async () => {
    await fake.close();
  });

  it('tells what the error says, without the token', async () => {
    fake.reply('SearchTour_PRICES', {
      samoError: 101,
      message: `the range is too wide for ${TOKEN}`,
    });
    const before = Date.now();

    const error = await outcome(recording().call('SearchTour_PRICES', z.unknown()));

    expect(error).toBeInstanceOf(SupplierError);
    expect(failures).toEqual([
      {
        action: 'SearchTour_PRICES',
        code: 'narrow_range',
        samoCode: 101,
        httpStatus: 200,
        detail: 'the range is too wide for [redacted]',
        durationMs: expect.any(Number) as number,
        occurredAt: expect.any(Date) as Date,
      },
    ]);
    expect(failures[0]!.occurredAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(failures[0]!.detail).toBe((error as SupplierError).detail);
  });

  it('redacts the supplier address when its message repeats it', async () => {
    const host = new URL(fake.baseUrl).host;
    fake.reply('SearchTour_PRICES', {
      samoError: 101,
      message: `bad request ${fake.baseUrl}/export/default.php?a=1 on ${host} and ${new URL(fake.baseUrl).hostname}`,
    });

    await outcome(recording().call('SearchTour_PRICES', z.unknown()));

    expect(failures[0]!.detail).toBe(
      'bad request [redacted]/export/default.php?a=1 on [redacted] and [redacted]',
    );
  });

  it('tells of a call that ran out of time, with how long it took', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 500 });

    await outcome(recording(100).call('SearchTour_TOWNFROMS', z.unknown()));

    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({
      action: 'SearchTour_TOWNFROMS',
      code: 'timeout',
      samoCode: undefined,
      httpStatus: undefined,
    });
    expect(failures[0]!.durationMs).toBeGreaterThanOrEqual(90);
  });

  it('tells nothing of a call that succeeded or that its caller cancelled', async () => {
    fake.reply('SearchTour_STATES', { delayMs: 500 });
    const caller = new AbortController();

    await recording().call('SearchTour_TOWNFROMS', z.unknown());
    const cancelled = outcome(
      recording().call('SearchTour_STATES', z.unknown(), {}, { signal: caller.signal }),
    );
    caller.abort(new Error('the manager left'));

    expect(await cancelled).toMatchObject({ message: 'the manager left' });
    expect(failures).toEqual([]);
  });

  it('tells nothing of a call that ran out of time waiting for its turn', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 600 });
    // One request at a time; the first call has all the time it needs, the second 150 ms.
    const timeouts = [5_000, 150];
    const oneAtATime = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: quiet,
      limits: () => ({
        ...SAMO_TRANSPORT_DEFAULTS,
        maxConcurrency: 1,
        timeoutMs: timeouts.shift() ?? 5_000,
      }),
      onFailure: (failure) => failures.push(failure),
    });

    const first = oneAtATime.call('SearchTour_TOWNFROMS', z.unknown());
    const waiting = await outcome(oneAtATime.call('SearchTour_STATES', z.unknown()));
    await first;

    // Our own queue, not the supplier: the call failed, the log is not told.
    expect(waiting).toMatchObject({ code: 'timeout', busy: true });
    expect(failures).toEqual([]);
    expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_TOWNFROMS']);
  });

  it('tells nothing of a call sent after a wait for its turn that then ran out of time', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 300 });
    fake.reply('SearchTour_STATES', { delayMs: 600 });
    // One request at a time; the second call waits about 300 ms of its 500 for the first.
    const timeouts = [5_000, 500];
    const oneAtATime = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger: quiet,
      limits: () => ({
        ...SAMO_TRANSPORT_DEFAULTS,
        maxConcurrency: 1,
        timeoutMs: timeouts.shift() ?? 5_000,
      }),
      onFailure: (failure) => failures.push(failure),
    });

    const first = oneAtATime.call('SearchTour_TOWNFROMS', z.unknown());
    const late = await outcome(oneAtATime.call('SearchTour_STATES', z.unknown()));
    await first;

    // Sent, but the supplier never had the whole time: our queue (busy), the log is not told.
    expect(late).toMatchObject({ code: 'timeout', busy: true });
    expect(failures).toEqual([]);
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_TOWNFROMS',
      'SearchTour_STATES',
    ]);
  });

  it('fails the call as before when the listener throws', async () => {
    fake.reply('SearchTour_TOWNFROMS', { status: 503, raw: 'down', contentType: 'text/plain' });

    const error = await outcome(
      transport(() => {
        throw new Error('the log is broken');
      }).call('SearchTour_TOWNFROMS', z.unknown()),
    );

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unavailable', httpStatus: 503 });
  });
});
