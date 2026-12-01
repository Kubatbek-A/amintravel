import { type AddressInfo, createServer } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { Secret } from '../src/config/secret.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SamoTransportLimits,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { UNDOCUMENTED_AUTH_TEXT } from '../src/suppliers/samo/samo-errors.js';
import { type RequestTally, tallyRequests } from '../src/suppliers/request-tally.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { type FakeSamoReply, FakeSamoServer } from './support/fake-samo-server.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-LEAKCHECK';

interface LogLine {
  level: 'debug' | 'warn';
  message: string;
  fields: Record<string, unknown>;
}

/** Collects what the transport logs. */
function recordingLogger(): SupplierLogger & { lines: LogLine[] } {
  const lines: LogLine[] = [];
  return {
    lines,
    debug: (fields, message) => lines.push({ level: 'debug', message, fields }),
    warn: (fields, message) => lines.push({ level: 'warn', message, fields }),
  };
}

/** The SupplierError a call rejected with (any other rejection fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

/** Waits until `condition` holds, checking every 10 ms; false if it still does not after `ms`. */
async function eventually(condition: () => boolean, ms: number): Promise<boolean> {
  const until = performance.now() + ms;
  while (!condition()) {
    if (performance.now() > until) return false;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return true;
}

/** A port nothing listens on: taken from the system, then let go. */
async function closedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe('SamoTransport against the fake SAMO server', () => {
  let fake: FakeSamoServer;
  let logger: ReturnType<typeof recordingLogger>;

  /** A transport whose limits are the defaults with these changes. */
  const transport = (limits: Partial<SamoTransportLimits> = {}) =>
    new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      // No warm-up but in its own tests: it sends requests of its own.
      limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, warmup: false, ...limits }),
    });

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  // A fresh logger for every test, so each test sees only its own lines.
  beforeEach(() => {
    logger = recordingLogger();
  });

  afterEach(() => {
    fake.reset();
    // Nothing the transport logged, in any field, holds the token or the request URL.
    const logged = JSON.stringify(logger.lines);
    expect(logged).not.toContain('LEAKCHECK');
    expect(logged).not.toContain('127.0.0.1');
  });

  afterAll(async () => {
    await fake.close();
  });

  it('starts from the defaults of the stage plan', () => {
    expect(SAMO_TRANSPORT_DEFAULTS).toEqual({
      timeoutMs: 90_000,
      maxConcurrency: 8,
      maxResponseBytes: 32 * 1024 * 1024,
      hedgeMs: 7_000,
      stallMs: 3_000,
      stallRetries: 4,
      warmup: true,
    });
  });

  describe('a read not answered in time, sent once more (stage 10, part 40)', () => {
    /** The answer of each request of the method in turn; the last one for the rest. */
    const inTurn = (...replies: Parameters<FakeSamoServer['reply']>[1][]) => {
      let at = 0;
      return () => {
        const reply = replies[Math.min(at, replies.length - 1)]!;
        at += 1;
        return typeof reply === 'function' ? reply({}) : reply;
      };
    };
    const tally = (): RequestTally => ({
      hedges: 0,
      hedgesAnswered: 0,
      stalls: 0,
      newConnections: 0,
      reusedConnections: 0,
    });

    it('takes the answer of the repeat when the first one stays silent, and cancels the first', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 3_000, json: { SearchTour_PRICES: { from: 'first' } } },
          { json: { SearchTour_PRICES: { from: 'repeat' } } },
        ),
      );
      const counted = tally();
      const started = performance.now();

      const value = await tallyRequests(counted, () =>
        transport({ hedgeMs: 200 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(value).toEqual({ from: 'repeat' });
      expect(performance.now() - started).toBeLessThan(1_500);
      expect(fake.requests).toHaveLength(2);
      expect(await eventually(() => fake.requests[0]!.closed, 1_000)).toBe(true);
      expect(fake.requests[0]!.finished).toBe(false);
      expect(counted).toMatchObject({ hedges: 1, hedgesAnswered: 1 });
      expect(logger.lines).toHaveLength(1);
      expect(logger.lines[0]).toMatchObject({
        level: 'debug',
        message: 'supplier request',
        fields: { outcome: 'ok', repeated: true, hedged: true },
      });
    });

    it('takes the first answer when it comes while the repeat waits, and cancels the repeat', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 400, json: { SearchTour_PRICES: { from: 'first' } } },
          { delayMs: 3_000, json: { SearchTour_PRICES: { from: 'repeat' } } },
        ),
      );
      const counted = tally();

      const value = await tallyRequests(counted, () =>
        transport({ hedgeMs: 100 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(value).toEqual({ from: 'first' });
      expect(fake.requests).toHaveLength(2);
      expect(await eventually(() => fake.requests[1]!.closed, 1_000)).toBe(true);
      expect(counted).toMatchObject({ hedges: 1, hedgesAnswered: 0 });
      expect(logger.lines[0]!.fields).toMatchObject({ outcome: 'ok', repeated: true });
      expect(logger.lines[0]!.fields).not.toHaveProperty('hedged');
    });

    it('sends no repeat when the answer begins in time, for a call of a least time of its own, or with the repeat off', async () => {
      fake.reply('SearchTour_PRICES', { delayMs: 300, json: { SearchTour_PRICES: [] } });
      const counted = tally();

      await tallyRequests(counted, async () => {
        await transport({ hedgeMs: 1_000 }).call('SearchTour_PRICES', z.unknown());
        await transport({ hedgeMs: 100 }).call(
          'SearchTour_PRICES',
          z.unknown(),
          {},
          { minTimeoutMs: 2_000 },
        );
        await transport({ hedgeMs: 0 }).call('SearchTour_PRICES', z.unknown());
      });

      expect(fake.requests).toHaveLength(3);
      expect(counted).toMatchObject({ hedges: 0, hedgesAnswered: 0 });
      expect(logger.lines.every((line) => line.fields.repeated === undefined)).toBe(true);
    });

    it('sends no repeat of a booking, nor of an answer whose body is slow once it began', async () => {
      fake.reply('Booking_Init', { delayMs: 300, json: { Booking_Init: {} } });
      fake.reply('SearchTour_HOTELS', {
        raw: JSON.stringify({ SearchTour_HOTELS: [] }),
        contentType: 'application/json',
        chunkBytes: 4,
        chunkDelayMs: 40,
      });

      await transport({ hedgeMs: 100 }).call('Booking_Init', z.unknown());
      await transport({ hedgeMs: 100 }).call('SearchTour_HOTELS', z.unknown());

      expect(fake.requests.map((request) => request.action)).toEqual([
        'Booking_Init',
        'SearchTour_HOTELS',
      ]);
    });

    it('waits for the other one when one fails, and fails with the first one’s failure when both do', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 400, samoError: 5000001, message: 'first failed' },
          { samoError: 5000001, message: 'repeat failed' },
        ),
      );

      const error = await supplierError(
        transport({ hedgeMs: 100 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(fake.requests).toHaveLength(2);
      expect(error.detail).toBe('first failed');
    });

    it('takes a place of the limit for the repeat: none free — the repeat waits, the first answer is taken', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 500, json: { SearchTour_PRICES: { from: 'first' } } },
          { json: { SearchTour_PRICES: { from: 'repeat' } } },
        ),
      );

      const value = await transport({ hedgeMs: 100, maxConcurrency: 1 }).call(
        'SearchTour_PRICES',
        z.unknown(),
      );

      expect(value).toEqual({ from: 'first' });
      expect(fake.requests).toHaveLength(1);
      expect(fake.maxInFlight).toBe(1);
    });
  });

  describe('an answer that stops after its headers, sent again (stage 10, part 44)', () => {
    /** An answer of prices of about 60 KB: Crystal Bay stops such a one after its first 16 KB. */
    const large = (from: string): string =>
      JSON.stringify({ SearchTour_PRICES: { from, rows: 'x'.repeat(60_000) } });
    /** Headers and the first 16 KB of `large(from)`, then nothing. */
    const stalled = (from: string) => ({ raw: large(from), stallAfterBytes: 16_083 });
    const whole = (from: string) => ({ raw: large(from), contentType: 'application/json' });
    const inTurn = (...replies: Parameters<FakeSamoServer['reply']>[1][]) => {
      let at = 0;
      return () => {
        const reply = replies[Math.min(at, replies.length - 1)]!;
        at += 1;
        return typeof reply === 'function' ? reply({}) : reply;
      };
    };
    const fromOf = (value: unknown) => (value as { from: string }).from;
    const tally = (): RequestTally => ({
      hedges: 0,
      hedgesAnswered: 0,
      stalls: 0,
      newConnections: 0,
      reusedConnections: 0,
    });

    it('cuts an answer silent after its headers and takes the answer of the request sent again', async () => {
      fake.reply('SearchTour_PRICES', inTurn(stalled('first'), whole('second')));
      const started = performance.now();

      const value = await transport({ stallMs: 200 }).call('SearchTour_PRICES', z.unknown());

      expect(fromOf(value)).toBe('second');
      expect(performance.now() - started).toBeLessThan(1_500);
      expect(fake.requests).toHaveLength(2);
      expect(await eventually(() => fake.requests[0]!.closed, 1_000)).toBe(true);
      expect(fake.requests[0]!.finished).toBe(false);
      expect(logger.lines).toHaveLength(1);
      expect(logger.lines[0]).toMatchObject({
        level: 'debug',
        message: 'supplier request',
        fields: { outcome: 'ok', stalls: 1 },
      });
      expect(logger.lines[0]!.fields).not.toHaveProperty('repeated');
    });

    it('fails with timeout when every attempt stops, after the set number of repeats', async () => {
      fake.reply('SearchTour_PRICES', stalled('every'));

      const error = await supplierError(
        transport({ stallMs: 100, stallRetries: 2 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(error.code).toBe('timeout');
      expect(error.busy).toBe(false);
      expect(error.detail).toBe('the answer stopped for 100 ms after its headers, 3 times');
      expect(fake.requests).toHaveLength(3);
      expect(logger.lines[0]).toMatchObject({
        level: 'warn',
        fields: { outcome: 'failed', code: 'timeout', stalls: 3 },
      });
    });

    it('does not cut a body that is slow but keeps coming', async () => {
      fake.reply('SearchTour_PRICES', {
        raw: JSON.stringify({ SearchTour_PRICES: { from: 'slow' } }),
        contentType: 'application/json',
        chunkBytes: 4,
        chunkDelayMs: 60,
      });

      const value = await transport({ stallMs: 200 }).call('SearchTour_PRICES', z.unknown());

      expect(fromOf(value)).toBe('slow');
      expect(fake.requests).toHaveLength(1);
      expect(logger.lines[0]!.fields).not.toHaveProperty('stalls');
    });

    it('never sends a booking again, nor anything with the cut off', async () => {
      fake.reply('Booking_Init', { raw: large('booking'), stallAfterBytes: 100 });
      fake.reply('SearchTour_PRICES', stalled('off'));

      const booking = await supplierError(
        transport({ stallMs: 100, timeoutMs: 700 }).call(
          'Booking_Init',
          z.unknown(),
          {},
          {
            method: 'POST',
          },
        ),
      );
      const off = await supplierError(
        transport({ stallMs: 0, timeoutMs: 700 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(booking.code).toBe('timeout');
      expect(booking.detail).toBe('no complete answer within 700 ms');
      expect(off.code).toBe('timeout');
      expect(fake.requests.map((request) => request.action)).toEqual([
        'Booking_Init',
        'SearchTour_PRICES',
      ]);
    });

    it('stops sending again once the time of the request is over', async () => {
      fake.reply('SearchTour_PRICES', stalled('every'));
      const started = performance.now();

      const error = await supplierError(
        transport({ stallMs: 200, stallRetries: 10, timeoutMs: 700 }).call(
          'SearchTour_PRICES',
          z.unknown(),
        ),
      );

      expect(error.code).toBe('timeout');
      expect(error.detail).toBe('no complete answer within 700 ms');
      expect(performance.now() - started).toBeLessThan(1_200);
      expect(fake.requests.length).toBeGreaterThanOrEqual(3);
      expect(fake.requests.length).toBeLessThanOrEqual(4);
    });

    it('sends nothing more once the caller gives up while an answer is stalled', async () => {
      fake.reply('SearchTour_PRICES', stalled('every'));
      const caller = new AbortController();
      const reason = new Error('the search is over');
      setTimeout(() => caller.abort(reason), 150);

      const error: unknown = await transport({ stallMs: 300 })
        .call('SearchTour_PRICES', z.unknown(), {}, { signal: caller.signal })
        .catch((thrown: unknown) => thrown);
      await new Promise((resolve) => setTimeout(resolve, 400));

      expect(error).toBe(reason);
      expect(fake.requests).toHaveLength(1);
      expect(logger.lines).toHaveLength(1);
      expect(logger.lines[0]!.fields).toMatchObject({ outcome: 'cancelled' });
    });

    it('sends the first again when its body stops, without the repeat of a silent request', async () => {
      fake.reply('SearchTour_PRICES', inTurn(stalled('first'), whole('second')));
      const counted = tally();

      const value = await tallyRequests(counted, () =>
        transport({ hedgeMs: 100, stallMs: 300 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(fromOf(value)).toBe('second');
      expect(fake.requests).toHaveLength(2);
      expect(counted).toMatchObject({ hedges: 0, hedgesAnswered: 0 });
    });

    it('sends the repeat of a silent request again when its own body stops', async () => {
      fake.reply(
        'SearchTour_PRICES',
        inTurn(
          { delayMs: 3_000, raw: large('first'), contentType: 'application/json' },
          stalled('repeat'),
          whole('repeat again'),
        ),
      );
      const counted = tally();

      const value = await tallyRequests(counted, () =>
        transport({ hedgeMs: 100, stallMs: 200 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(fromOf(value)).toBe('repeat again');
      expect(fake.requests).toHaveLength(3);
      expect(await eventually(() => fake.requests[0]!.closed, 1_000)).toBe(true);
      expect(fake.requests[0]!.finished).toBe(false);
      expect(counted).toMatchObject({ hedges: 1, hedgesAnswered: 1 });
      expect(logger.lines[0]!.fields).toMatchObject({ repeated: true, hedged: true, stalls: 1 });
    });

    it('counts the cut attempts apart from the repeats, and the new and kept connections', async () => {
      fake.reply('SearchTour_PRICES', inTurn(stalled('first'), whole('second')));
      const counted = tally();
      const crystal = transport({ stallMs: 200 });

      await tallyRequests(counted, async () => {
        await crystal.call('SearchTour_PRICES', z.unknown());
        await crystal.call('SearchTour_PRICES', z.unknown());
      });

      expect(counted).toEqual({
        hedges: 0,
        hedgesAnswered: 0,
        stalls: 1,
        newConnections: 2,
        reusedConnections: 1,
      });
      expect(logger.lines.map((line) => line.fields.connection)).toEqual(['new', 'reused']);
      expect(logger.lines[1]!.fields).not.toHaveProperty('stalls');
    });

    it('tells the connection of a failed call too', async () => {
      fake.reply('SearchTour_PRICES', stalled('every'));

      await supplierError(
        transport({ stallMs: 100, stallRetries: 0 }).call('SearchTour_PRICES', z.unknown()),
      );

      expect(logger.lines[0]!.fields).toMatchObject({
        outcome: 'failed',
        stalls: 1,
        connection: 'new',
      });
    });

    it('leaves no timer of its own behind', async () => {
      const timers = () =>
        process.getActiveResourcesInfo().filter((resource) => resource === 'Timeout').length;
      fake.reply('SearchTour_PRICES', inTurn(stalled('first'), whole('second')));
      const call = (limits: Partial<SamoTransportLimits>) =>
        transport({ timeoutMs: 400, ...limits }).call('SearchTour_PRICES', z.unknown());
      // Whatever the first call leaves (the pool of the HTTP client) is there before the count.
      await call({ stallMs: 0 }).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const before = timers();

      await call({ stallMs: 100 });
      // The time limit of the call (AbortSignal.timeout) is over by now.
      await new Promise((resolve) => setTimeout(resolve, 500));

      expect(timers()).toBeLessThanOrEqual(before);
    });
  });

  describe('the connections to a supplier (stage 10, part 44)', () => {
    const large = (from: string): string =>
      JSON.stringify({ SearchTour_PRICES: { from, rows: 'x'.repeat(60_000) } });

    it('sends requests in a row over one connection', async () => {
      fake.reply('SearchTour_PRICES', { raw: large('kept'), contentType: 'application/json' });
      const kompas = transport();

      await kompas.call('SearchTour_PRICES', z.unknown());
      await kompas.call('SearchTour_PRICES', z.unknown());
      await kompas.call('SearchTour_TOWNFROMS', z.unknown());

      expect(fake.requests.map((request) => request.connection)).toEqual([
        fake.requests[0]!.connection,
        fake.requests[0]!.connection,
        fake.requests[0]!.connection,
      ]);
    });

    it('keeps a connection open longer than the 4 s of Node’s own pool', async () => {
      const kompas = transport();

      await kompas.call('SearchTour_TOWNFROMS', z.unknown());
      await new Promise((resolve) => setTimeout(resolve, 4_500));
      await kompas.call('SearchTour_TOWNFROMS', z.unknown());

      expect(fake.requests[1]!.connection).toBe(fake.requests[0]!.connection);
    }, 10_000);

    it('opens as many connections as requests run at a time, and keeps them for the next ones', async () => {
      fake.reply('SearchTour_PRICES', { delayMs: 100, json: { SearchTour_PRICES: [] } });
      const kompas = transport({ maxConcurrency: 3 });
      const opened = fake.connectionsOpened;
      const batch = () =>
        Promise.all([1, 2, 3, 4, 5].map(() => kompas.call('SearchTour_PRICES', z.unknown())));

      await batch();
      await batch();

      expect(fake.maxInFlight).toBe(3);
      expect(fake.connectionsOpened - opened).toBe(3);
      expect(new Set(fake.requests.map((request) => request.connection)).size).toBe(3);
    });

    it('closes the connections beyond a lowered number of requests at a time', async () => {
      fake.reply('SearchTour_PRICES', { delayMs: 100, json: { SearchTour_PRICES: [] } });
      let max = 3;
      const kompas = new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger,
        limits: () => ({ ...SAMO_TRANSPORT_DEFAULTS, maxConcurrency: max }),
      });
      const open = fake.openConnections;

      await Promise.all([1, 2, 3].map(() => kompas.call('SearchTour_PRICES', z.unknown())));
      expect(fake.openConnections - open).toBe(3);
      max = 1;
      await kompas.call('SearchTour_PRICES', z.unknown());

      expect(await eventually(() => fake.openConnections - open === 1, 1_000)).toBe(true);
    });

    it('sends the repeat of a stopped answer over another connection, and keeps that one', async () => {
      let at = 0;
      fake.reply('SearchTour_PRICES', () => {
        at += 1;
        return at === 1
          ? { raw: large('first'), stallAfterBytes: 16_083 }
          : { raw: large(`then ${at}`), contentType: 'application/json' };
      });
      const kompas = transport({ stallMs: 200 });

      await kompas.call('SearchTour_PRICES', z.unknown());
      await kompas.call('SearchTour_PRICES', z.unknown());

      const [cut, repeat, next] = fake.requests.map((request) => request.connection);
      expect(repeat).not.toBe(cut);
      expect(next).toBe(repeat);
    });

    it('sends a read again once over a new connection when a kept one was closed under it', async () => {
      let at = 0;
      fake.reply('SearchTour_PRICES', () => {
        at += 1;
        return at === 2 ? { drop: true } : { json: { SearchTour_PRICES: { at } } };
      });
      const kompas = transport();

      await kompas.call('SearchTour_PRICES', z.unknown());
      const value = await kompas.call('SearchTour_PRICES', z.unknown());

      expect(value).toEqual({ at: 3 });
      const [first, dropped, again] = fake.requests.map((request) => request.connection);
      expect(dropped).toBe(first);
      expect(again).not.toBe(first);
      expect(logger.lines[1]!.fields).toMatchObject({ outcome: 'ok', reconnected: true });
    });

    it('does not send a read again when a new connection closes under it, nor a booking at all', async () => {
      fake.reply('SearchTour_PRICES', { drop: true });
      fake.reply('Booking_Init', { drop: true });
      fake.reply('SearchTour_TOWNFROMS', { json: { SearchTour_TOWNFROMS: [] } });
      const kompas = transport();

      const fresh = await supplierError(kompas.call('SearchTour_PRICES', z.unknown()));
      await kompas.call('SearchTour_TOWNFROMS', z.unknown());
      const booking = await supplierError(
        kompas.call('Booking_Init', z.unknown(), {}, { method: 'POST' }),
      );

      expect(fresh.code).toBe('unavailable');
      expect(booking.code).toBe('unavailable');
      expect(fake.requests.map((request) => request.action)).toEqual([
        'SearchTour_PRICES',
        'SearchTour_TOWNFROMS',
        'Booking_Init',
      ]);
    });

    it('closes its connections when it is closed', async () => {
      const kompas = transport();
      await kompas.call('SearchTour_TOWNFROMS', z.unknown());
      const open = fake.openConnections;

      await kompas.close();

      expect(await eventually(() => fake.openConnections === open - 1, 1_000)).toBe(true);
      const after = await supplierError(kompas.call('SearchTour_TOWNFROMS', z.unknown()));
      expect(after.code).toBe('unavailable');
      expect(fake.requests).toHaveLength(1);
    });
  });

  describe('the warm-up of new connections (stage 10, part 44)', () => {
    const large = (from: string): string =>
      JSON.stringify({ SearchTour_PRICES: { from, rows: 'x'.repeat(60_000) } });
    const whole = (from: string) => ({ raw: large(from), contentType: 'application/json' });
    const stalled = (from: string) => ({ raw: large(from), stallAfterBytes: 16_083 });
    /** The answer of each request of prices by its number; `whole` for the others. */
    const byNumber = (replies: Record<number, FakeSamoReply>) => {
      let at = 0;
      fake.reply('SearchTour_PRICES', () => {
        at += 1;
        return replies[at] ?? whole(`request ${at}`);
      });
    };
    const made: SamoTransport[] = [];
    // A transport of an earlier test must not warm its connections in a later one.
    afterEach(async () => {
      await Promise.all(made.splice(0).map((transport) => transport.close()));
    });
    const crystal = (limits: Partial<SamoTransportLimits> = {}, activeMs?: number, quietMs = 0) => {
      const transport = new SamoTransport({
        supplierCode: 'crystalbay',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger,
        limits: () => ({
          ...SAMO_TRANSPORT_DEFAULTS,
          maxConcurrency: 2,
          stallMs: 200,
          warmup: true,
          ...limits,
        }),
        warmup: { quietMs, ...(activeMs === undefined ? {} : { activeMs }) },
      });
      made.push(transport);
      return transport;
    };
    const warmUps = () =>
      logger.lines
        .filter((line) => line.message.startsWith('supplier warm-up'))
        .map((line) => line.fields.outcome);
    const tally = (): RequestTally => ({
      hedges: 0,
      hedgesAnswered: 0,
      stalls: 0,
      newConnections: 0,
      reusedConnections: 0,
    });
    /**
     * Two requests at a time, the first answer stopping: one connection is cut, and once a large
     * answer has come whole the transport knows its supplier needs warm connections and what to
     * warm them with.
     */
    const stopOnce = async (transport: SamoTransport, counted = tally()) => {
      await tallyRequests(counted, () =>
        Promise.all([
          transport.call('SearchTour_PRICES', z.unknown()),
          transport.call('SearchTour_PRICES', z.unknown()),
        ]),
      );
      return counted;
    };

    it('warms the connection an answer stopped on with the last large answer, outside the search', async () => {
      byNumber({ 1: stalled('first') });
      const transport = crystal();
      const opened = fake.connectionsOpened;

      const counted = await stopOnce(transport);

      expect(await eventually(() => warmUps().length === 1, 2_000)).toBe(true);
      expect(warmUps()).toEqual(['ok']);
      expect(fake.requests).toHaveLength(4);
      const earlier = fake.requests.slice(0, 3).map((request) => request.connection);
      expect(earlier).not.toContain(fake.requests[3]!.connection);
      expect(fake.requests[3]!.params).toEqual(fake.requests[1]!.params);
      // The warm-up is not a request of the search.
      expect(counted).toMatchObject({ stalls: 1, newConnections: 2, reusedConnections: 1 });
      expect(
        logger.lines.find((line) => line.message.startsWith('supplier warm-up')),
      ).toMatchObject({
        level: 'debug',
        fields: { supplier: 'crystalbay', action: 'SearchTour_PRICES' },
      });

      // The next two requests at a time go over the two warm connections.
      await stopOnce(transport);
      expect(fake.connectionsOpened - opened).toBe(3);
      expect(
        logger.lines
          .filter((line) => line.message === 'supplier request')
          .slice(-2)
          .map((line) => line.fields.connection),
      ).toEqual(['reused', 'reused']);
    });

    it('cuts a warm-up that stops and warms the connection anew', async () => {
      byNumber({ 1: stalled('first'), 4: stalled('warm-up') });

      await stopOnce(crystal());

      expect(await eventually(() => warmUps().length === 2, 2_000)).toBe(true);
      expect(warmUps()).toEqual(['stalled', 'ok']);
      expect(fake.requests).toHaveLength(5);
      expect(fake.requests[4]!.connection).not.toBe(fake.requests[3]!.connection);
    });

    it('warms again the connections the supplier closed, while it was asked lately', async () => {
      byNumber({ 1: stalled('first') });
      const transport = crystal();
      await stopOnce(transport);
      expect(await eventually(() => warmUps().length === 1, 2_000)).toBe(true);

      fake.closeIdleConnections();

      expect(await eventually(() => warmUps().length === 3, 2_000)).toBe(true);
      expect(warmUps()).toEqual(['ok', 'ok', 'ok']);
      expect(fake.requests).toHaveLength(6);
    });

    it('warms nothing for a supplier whose answers never stopped, nor once it was not asked lately', async () => {
      byNumber({});
      await stopOnce(crystal());
      fake.closeIdleConnections();
      byNumber({ 1: stalled('first') });
      await stopOnce(crystal({}, 0));
      fake.closeIdleConnections();
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(warmUps()).toEqual([]);
      expect(fake.requests).toHaveLength(5);
    });

    it('warms nothing with the warm-up switched off', async () => {
      byNumber({ 1: stalled('first') });

      await stopOnce(crystal({ warmup: false }));
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(warmUps()).toEqual([]);
      expect(fake.requests).toHaveLength(3);
    });

    it('forgets an answer that no longer comes large, and warms with nothing then', async () => {
      byNumber({ 1: stalled('first'), 4: { json: { SearchTour_PRICES: [] } } });
      await stopOnce(crystal());
      expect(await eventually(() => warmUps().length === 1, 2_000)).toBe(true);

      fake.closeIdleConnections();
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(warmUps()).toEqual(['small']);
      expect(fake.requests).toHaveLength(4);
    });

    it('does not warm while a request runs, and stops a warm-up a request comes into', async () => {
      byNumber({ 1: stalled('first'), 4: { ...whole('slow warm-up'), delayMs: 1_000 } });
      const transport = crystal();
      await stopOnce(transport);
      expect(await eventually(() => fake.requests.length === 4, 2_000)).toBe(true);

      await transport.call('SearchTour_TOWNFROMS', z.unknown());

      expect(fake.requests[3]!.finished).toBe(false);
      expect(await eventually(() => warmUps().includes('stopped'), 2_000)).toBe(true);
    });

    it('warms only after the quiet, not between the requests of one search', async () => {
      byNumber({ 1: stalled('first') });
      const transport = crystal({}, undefined, 300);
      await stopOnce(transport);
      for (let i = 0; i < 4; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        await transport.call('SearchTour_TOWNFROMS', z.unknown());
      }
      expect(warmUps()).toEqual([]);

      expect(await eventually(() => warmUps().length === 1, 2_000)).toBe(true);
    });

    it('sends no more warm-ups than twice the connections between two requests', async () => {
      byNumber({ 1: stalled('first') });
      const transport = crystal();
      await stopOnce(transport);
      expect(await eventually(() => warmUps().length === 1, 2_000)).toBe(true);
      for (let closed = 2; closed <= 4; closed += 1) {
        fake.closeIdleConnections();
        expect(await eventually(() => warmUps().length >= closed, 2_000)).toBe(true);
      }
      expect(warmUps().length).toBe(4);

      fake.closeIdleConnections();
      await new Promise((resolve) => setTimeout(resolve, 300));

      expect(warmUps().length).toBe(4);
    });

    it('forgets the sample once the supplier was not asked for the warm-up window', async () => {
      byNumber({ 1: stalled('first') });
      const transport = crystal({}, 400);
      await stopOnce(transport);
      expect(await eventually(() => warmUps().length === 1, 2_000)).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 500));
      fake.closeIdleConnections();
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(warmUps()).toEqual(['ok']);

      // The sample went with the window: a small answer is no sample, so a closed connection of the
      // new window has nothing to be warmed with.
      await transport.call('SearchTour_TOWNFROMS', z.unknown());
      fake.closeIdleConnections();
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(warmUps()).toEqual(['ok']);
    });

    it('stops a warm-up under way when it is closed, and sends nothing more', async () => {
      byNumber({ 1: stalled('first'), 4: { ...whole('slow warm-up'), delayMs: 3_000 } });
      const transport = crystal();
      await stopOnce(transport);
      expect(await eventually(() => fake.requests.length === 4, 2_000)).toBe(true);
      const started = performance.now();
      const open = fake.openConnections;

      await transport.close();

      expect(performance.now() - started).toBeLessThan(500);
      expect(await eventually(() => fake.requests[3]!.closed, 1_000)).toBe(true);
      expect(fake.requests[3]!.finished).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(fake.requests).toHaveLength(4);
      expect(await eventually(() => fake.openConnections === open - 2, 1_000)).toBe(true);
    });
  });

  it('sends the documented request and returns the value under the method name', async () => {
    const value = await transport().call('SearchTour_TOWNFROMS', z.unknown());

    expect(value).toEqual([
      { id: '2', name: 'Moscow', nameAlt: 'Москва', stateKey: '1895', selected: '1' },
      {
        id: '16',
        name: 'St. Peterburg',
        nameAlt: 'Санкт-Петербург',
        stateKey: '1867',
        selected: '',
      },
    ]);
    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]?.params).toEqual({
      samo_action: 'api',
      version: '1.0',
      type: 'json',
      action: 'SearchTour_TOWNFROMS',
    });
    expect(fake.requests[0]?.rawQuery).toBe(
      '?samo_action=api&version=1.0&oauth_token=…&type=json&action=SearchTour_TOWNFROMS',
    );
  });

  it('reads the value with the caller schema and names the first problem without the values', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: {
        SearchTour_TOWNFROMS: [
          { id: '2', name: 'PERSONAL-VALUE' },
          { id: 'x-PERSONAL-VALUE', name: 7 },
        ],
      },
    });
    const schema = z.array(z.object({ id: z.string().regex(/^\d+$/), name: z.string() }));

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', schema));

    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_TOWNFROMS' });
    expect(error.detail).toMatch(
      /^unexpected answer at SearchTour_TOWNFROMS\[1\]\.id: .+ \(and 1 more\)$/,
    );
    expect(error.message).not.toContain('PERSONAL-VALUE');
    expect(logger.lines.map((line) => [line.level, line.fields['code']])).toEqual([
      ['warn', 'unknown'],
    ]);
    expect(JSON.stringify(logger.lines)).not.toContain('PERSONAL-VALUE');
  });

  it('URL-encodes parameter values (# as %23, as SAMO requires for EXTERNAL_SEARCH_ID)', async () => {
    fake.reply('SearchTour_PRICES', { json: { SearchTour_PRICES: { prices: [] } } });

    await transport().call('SearchTour_PRICES', z.unknown(), {
      TOWNFROMINC: 2,
      CHECKIN_BEG: '20260417',
      EXTERNAL_SEARCH_ID: 'CAT_1$42#dynamic_1 2',
    });

    expect(fake.requests[0]?.params).toMatchObject({
      TOWNFROMINC: '2',
      CHECKIN_BEG: '20260417',
      EXTERNAL_SEARCH_ID: 'CAT_1$42#dynamic_1 2',
    });
    expect(fake.requests[0]?.rawQuery).toContain('EXTERNAL_SEARCH_ID=CAT_1%2442%23dynamic_1+2');
  });

  it.each(['oauth_token', 'action', 'callback', 'error', 'oauth.token', 'TOWN FROM', '1X'])(
    'refuses the parameter name %j: reserved, JSONP, or one PHP would rewrite',
    async (name) => {
      const error = await supplierError(
        transport().call('SearchTour_TOWNFROMS', z.unknown(), { [name]: 'other' }),
      );

      expect(error).toMatchObject({
        code: 'bad_request',
        detail: `${name} cannot be a method parameter`,
      });
      expect(fake.requests).toHaveLength(0);
    },
  );

  it('refuses a bad parameter name at once, without waiting for a free slot', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 500 });
    const single = transport({ maxConcurrency: 1 });
    const busy = single.call('SearchTour_TOWNFROMS', z.unknown());
    const started = performance.now();

    const error = await supplierError(
      single.call('SearchTour_TOWNFROMS', z.unknown(), { callback: 'x' }),
    );

    expect(error.code).toBe('bad_request');
    expect(performance.now() - started).toBeLessThan(250);
    await busy;
  });

  it('logs one debug line per successful call: supplier, method, parameter names, duration', async () => {
    fake.reply('SearchTour_STATES', { json: { SearchTour_STATES: [] } });

    await transport().call('SearchTour_STATES', z.unknown(), { TOWNFROMINC: 'PERSONAL-VALUE' });

    expect(logger.lines).toEqual([
      {
        level: 'debug',
        message: 'supplier request',
        fields: {
          supplier: 'kompas',
          action: 'SearchTour_STATES',
          params: ['TOWNFROMINC'],
          durationMs: expect.any(Number) as number,
          // The connection it went over (stage 10, part 44): the first of this transport is new.
          connection: 'new',
          outcome: 'ok',
        },
      },
    ]);
    expect(JSON.stringify(logger.lines)).not.toContain('PERSONAL-VALUE');
  });

  it('calls a refused token auth: HTTP 403 with the documented text, and logs it at warn', async () => {
    const wrong = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret('fake-wrong-token') },
      logger,
    });

    const error = await supplierError(wrong.call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'auth',
      action: 'SearchTour_TOWNFROMS',
      httpStatus: 403,
      detail: 'apiKey provided, but invalid',
    });
    expect(error.samoCode).toBeUndefined();
    expect(error.cause).toBeUndefined();
    expect(logger.lines).toEqual([
      {
        level: 'warn',
        message: 'supplier request failed',
        fields: expect.objectContaining({
          supplier: 'kompas',
          action: 'SearchTour_TOWNFROMS',
          outcome: 'failed',
          code: 'auth',
          httpStatus: 403,
        }) as Record<string, unknown>,
      },
    ]);
  });

  it('reads an error with a code and the action under the method name', async () => {
    fake.reply('SearchTour_PRICES', { samoError: 2101, message: 'no tours match the filters' });

    const error = await supplierError(transport().call('SearchTour_PRICES', z.unknown()));

    expect(error).toMatchObject({
      code: 'no_results',
      samoCode: 2101,
      httpStatus: 200,
      detail: 'no tours match the filters',
    });
    expect(logger.lines[0]?.fields).toMatchObject({ code: 'no_results', samoCode: 2101 });
  });

  it('reads an error with a code and no action (5000033)', async () => {
    fake.reply('SearchTour_TOURS', {
      json: {
        SearchTour_TOURS: { error: 5000033, message: 'Search is unavailable for this route' },
      },
    });

    const error = await supplierError(transport().call('SearchTour_TOURS', z.unknown()));

    expect(error).toMatchObject({ code: 'no_results', samoCode: 5000033 });
  });

  it.each([
    [503, 'unavailable'],
    [429, 'unavailable'],
    [403, 'auth'],
    [200, 'unknown'],
  ])('reads an error that is only a text: with HTTP %d it is %s', async (status, code) => {
    fake.reply('SearchTour_TOWNFROMS', { status, json: { error: 'Service Unavailable' } });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    // An access refusal keeps no text of the supplier's but a documented one; this is none.
    const detail = code === 'auth' ? UNDOCUMENTED_AUTH_TEXT : 'Service Unavailable';
    expect(error).toMatchObject({ code, httpStatus: status, detail });
    expect(error.samoCode).toBeUndefined();
  });

  it.each([101, 102, 105])('calls the SAMO error %d narrow_range', async (code) => {
    fake.reply('SearchTour_PRICES', { samoError: code, message: 'reduce the range' });

    const error = await supplierError(transport().call('SearchTour_PRICES', z.unknown()));

    expect(error).toMatchObject({ code: 'narrow_range', samoCode: code });
  });

  it('keeps nothing but the documented text of an access error that repeats the token', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 403,
      json: {
        error: `apiKey provided, but invalid: ${TOKEN} from /export/default.php?oauth_token=${TOKEN}&type=json`,
      },
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error.code).toBe('auth');
    // An access refusal keeps only the documented text it contains.
    expect(error.detail).toBe('apiKey provided, but invalid');
    expect(error.message).not.toContain('LEAKCHECK');
  });

  it.each([
    ['as plain text', 'text'],
    ['as a JSON error', 'json'],
  ] as const)(
    'keeps an access refusal that echoes the token in any encoding, %s, out of everything',
    async (_case, form) => {
      // A token with every character the encodings treat differently, on a server of its own.
      const odd = 'fake+samo/token~LEAKCHECK ==Ж';
      const echoes = [
        odd,
        encodeURIComponent(odd),
        new URLSearchParams({ t: odd }).toString().slice(2),
        encodeURIComponent(odd).toLowerCase(),
        JSON.stringify(odd).slice(1, -1).replaceAll('/', '\\/').replace('Ж', '\\u0416'),
        `oauth_token=${new URLSearchParams({ t: odd }).toString().slice(2)}`,
        `oauth_token%3D${encodeURIComponent(encodeURIComponent(odd))}`,
      ];
      const own = await FakeSamoServer.start(odd);
      try {
        const text = `apiKey provided, but invalid, blacklisted address (88.33.77.99)\n${echoes.join('\n')}`;
        // Plain text or a JSON message: either way only the documented text reaches the detail.
        own.reply(
          'SearchTour_TOWNFROMS',
          form === 'text' ? { status: 403, raw: text } : { status: 403, json: { error: text } },
        );
        const transportOfOwn = new SamoTransport({
          supplierCode: 'kompas',
          credentials: { baseUrl: own.baseUrl, token: new Secret(odd) },
          logger,
        });

        const error = await supplierError(transportOfOwn.call('SearchTour_TOWNFROMS', z.unknown()));

        expect(error).toMatchObject({ code: 'auth', httpStatus: 403 });
        expect(error.detail).toBe(
          'apiKey provided, but invalid, blacklisted address (88.33.77.99)',
        );
        const logged = JSON.stringify(logger.lines);
        expect(logger.lines).toHaveLength(1);
        for (const echo of [...echoes, 'LEAKCHECK', 'leakcheck']) {
          expect(error.message).not.toContain(echo);
          expect(error.detail).not.toContain(echo);
          expect(logged).not.toContain(echo);
        }
      } finally {
        await own.close();
      }
    },
  );

  it('cuts the token out of a SAMO error message that is not about access', async () => {
    fake.reply('SearchTour_PRICES', {
      samoError: 2101,
      message: `no tours for ${TOKEN} at /export/default.php?oauth_token=${TOKEN}&type=json`,
    });

    const error = await supplierError(transport().call('SearchTour_PRICES', z.unknown()));

    expect(error).toMatchObject({
      code: 'no_results',
      detail: 'no tours for [redacted] at /export/default.php?oauth_token=[redacted]&type=json',
    });
    expect(error.message).not.toContain('LEAKCHECK');
  });

  it('calls a proxy error page (HTML 502) unavailable', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 502,
      raw: '<html><body><h1>502 Bad Gateway</h1></body></html>',
      contentType: 'text/html',
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unavailable',
      httpStatus: 502,
      detail: 'the answer is not JSON',
    });
  });

  it('calls malformed JSON with a success status unknown, without the body', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      raw: '{"SearchTour_TOWNFROMS":[{"id":"2","name":"PERSONAL-VALUE"',
      contentType: 'application/json',
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unknown',
      httpStatus: 200,
      detail: 'the answer is not JSON',
    });
    expect(error.message).not.toContain('PERSONAL-VALUE');
  });

  it('calls an answer that is not UTF-8 unknown instead of reading it with replaced letters', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      raw: Buffer.concat([
        Buffer.from('{"SearchTour_TOWNFROMS":[{"id":"2","name":"'),
        Buffer.from([0xcc, 0xee, 0xf1, 0xea, 0xe2, 0xe0]), // «Москва» in windows-1251
        Buffer.from('"}]}'),
      ]),
      contentType: 'application/json',
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({ code: 'unknown', detail: 'the answer is not UTF-8' });
  });

  it.each([
    ['without a code', new TypeError('a bug in a schema')],
    [
      'with a Node error code',
      Object.assign(new TypeError('a bug in a schema'), { code: 'ERR_INVALID_ARG_TYPE' }),
    ],
  ])('does not pass a failure of our own code (%s) for a supplier outage', async (_case, bug) => {
    const throwing = z.unknown().transform(() => {
      throw bug;
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', throwing));

    expect(error).toMatchObject({ code: 'unknown', detail: 'internal error' });
    expect(error.message).not.toContain('a bug in a schema');
  });

  it('does not show keys of the answer in the path of a problem', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      json: { SearchTour_TOWNFROMS: { 'Bishkek-PERSONAL': 'x', 30542: 'y' } },
    });
    const dictionary = z.record(z.string(), z.number());

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', dictionary));

    expect(error.detail).toMatch(/^unexpected answer at SearchTour_TOWNFROMS\.<key>: /);
    expect(error.message).not.toContain('PERSONAL');
  });

  it('calls JSON without the method name unknown', async () => {
    fake.reply('SearchTour_TOWNFROMS', { json: { SomethingElse: [] } });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer has no SearchTour_TOWNFROMS',
    });
  });

  it('does not follow a redirect, which would carry the token elsewhere', async () => {
    fake.reply('SearchTour_TOWNFROMS', {
      status: 302,
      raw: '',
      headers: { location: `${fake.baseUrl}/export/default.php?moved=1` },
    });

    const error = await supplierError(transport().call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({
      code: 'unknown',
      httpStatus: 302,
      detail: 'the supplier redirects the request; check its base URL',
    });
    expect(fake.requests).toHaveLength(1);
  });

  it('gives up after the time limit with timeout', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });
    const started = performance.now();

    const error = await supplierError(
      transport({ timeoutMs: 100 }).call('SearchTour_TOWNFROMS', z.unknown()),
    );

    expect(error).toMatchObject({
      code: 'timeout',
      busy: false,
      detail: 'no complete answer within 100 ms',
    });
    expect(performance.now() - started).toBeLessThan(800);
    expect(logger.lines[0]).toMatchObject({
      level: 'warn',
      message: 'supplier request failed',
      fields: { outcome: 'failed', code: 'timeout', busy: false },
    });
  });

  it('gives a call the longer of its own least time and the time limit', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 300 });

    // The least time of the call is longer: it applies.
    const slow = transport({ timeoutMs: 100 });
    await slow.call('SearchTour_TOWNFROMS', z.unknown(), {}, { minTimeoutMs: 2_000 });

    // The time limit is longer: the call's least time does not cut it short.
    const patient = transport({ timeoutMs: 2_000 });
    await patient.call('SearchTour_TOWNFROMS', z.unknown(), {}, { minTimeoutMs: 100 });

    expect(fake.requests).toHaveLength(2);
  });

  it('refuses an answer whose declared length is over the cap without reading it', async () => {
    // 64 pieces 50 ms apart: the whole body takes over 3 s to send. The cap (60 KiB) sits just
    // under the body, so a client that counted streamed bytes would pass it only at the 61st
    // piece, after about 3 s; one that refuses at the headers closes the connection at once.
    fake.reply('SearchTour_TOWNFROMS', {
      raw: 'x'.repeat(64 * 1024),
      contentType: 'application/json',
      chunkBytes: 1_024,
      chunkDelayMs: 50,
      headers: { 'content-length': String(64 * 1024) },
    });
    const started = performance.now();

    const error = await supplierError(
      transport({ maxResponseBytes: 60 * 1_024 }).call('SearchTour_TOWNFROMS', z.unknown()),
    );

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 61440 bytes',
    });
    // Well before the 3 s that reading up to the cap would take.
    expect(await eventually(() => fake.requests[0]?.closed === true, 1_000)).toBe(true);
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(fake.requests[0]?.finished).toBe(false);
  });

  it('stops reading a streamed answer as soon as it passes the cap', async () => {
    // 64 pieces 50 ms apart: the whole body takes over 3 s. The cap is passed at the fifth piece
    // (about 250 ms); a client that kept reading would hold the connection to the end.
    fake.reply('SearchTour_HOTELS', {
      raw: 'x'.repeat(64 * 1024),
      contentType: 'application/json',
      chunkBytes: 1_024,
      chunkDelayMs: 50,
    });
    const started = performance.now();

    const error = await supplierError(
      transport({ maxResponseBytes: 4 * 1024 }).call('SearchTour_HOTELS', z.unknown()),
    );

    expect(error).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 4096 bytes',
    });
    expect(await eventually(() => fake.requests[0]?.closed === true, 1_500)).toBe(true);
    expect(performance.now() - started).toBeLessThan(1_500);
    expect(fake.requests[0]?.finished).toBe(false);
  });

  it('calls a refused connection unavailable, naming only the error code', async () => {
    const port = await closedPort();
    const nowhere = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: `http://127.0.0.1:${port}/samo`, token: new Secret(TOKEN) },
      logger,
    });

    const error = await supplierError(nowhere.call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({ code: 'unavailable', detail: 'network failure ECONNREFUSED' });
    expect(error.cause).toBeUndefined();
    expect(error.message).not.toContain('127.0.0.1');
  });

  it('holds the number of requests at a time at the configured limit', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });
    const limited = transport({ maxConcurrency: 2 });

    const results = await Promise.all(
      Array.from({ length: 5 }, () => limited.call('SearchTour_TOWNFROMS', z.unknown())),
    );

    expect(results).toHaveLength(5);
    expect(fake.requests).toHaveLength(5);
    expect(fake.maxInFlight).toBe(2);
  });

  it('lets a caller who gives up while waiting leave without sending anything', async () => {
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });
    const single = transport({ maxConcurrency: 1 });
    const first = single.call('SearchTour_TOWNFROMS', z.unknown());
    const controller = new AbortController();
    const reason = new Error('the search was cancelled');
    const second = single.call(
      'SearchTour_TOWNFROMS',
      z.unknown(),
      {},
      { signal: controller.signal },
    );

    setTimeout(() => controller.abort(reason), 20);

    await expect(second).rejects.toBe(reason);
    await first;
    expect(fake.requests).toHaveLength(1);
    expect(logger.lines.map((line) => line.fields['outcome'])).toEqual(['cancelled', 'ok']);
  });

  it('counts the wait for a free slot against the time limit', async () => {
    // The first call takes 800 ms of its 1500 (700 to spare on a slow runner); the second waits
    // those 800 before its own 800, so it cannot finish within 1500 however fast the machine.
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 800 });
    const single = transport({ maxConcurrency: 1, timeoutMs: 1_500 });

    const [first, second] = await Promise.allSettled([
      single.call('SearchTour_TOWNFROMS', z.unknown()),
      single.call('SearchTour_TOWNFROMS', z.unknown()),
    ]);

    expect(first.status).toBe('fulfilled');
    expect(second.status).toBe('rejected');
    // Still a timeout, but ours: the supplier was given less than the whole time.
    expect((second as PromiseRejectedResult).reason).toMatchObject({ code: 'timeout', busy: true });
    expect(((second as PromiseRejectedResult).reason as SupplierError).detail).toMatch(
      /^no complete answer within 1500 ms, \d+ ms of it waiting for a free slot$/,
    );
    expect(logger.lines.map((line) => [line.message, line.fields['outcome']])).toEqual([
      ['supplier request', 'ok'],
      ['supplier request not answered in time: our own requests held its slots', 'busy'],
    ]);
  });

  it('calls a call that runs out of time still waiting for a slot busy, not the supplier late', async () => {
    // The first call has 3 s for its 1 s answer; the second has 300 ms, all spent in the queue.
    const timeouts = [3_000, 300];
    const queued = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      limits: () => ({
        ...SAMO_TRANSPORT_DEFAULTS,
        maxConcurrency: 1,
        timeoutMs: timeouts.shift() ?? 300,
      }),
    });
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 1_000 });

    const first = queued.call('SearchTour_TOWNFROMS', z.unknown());
    const error = await supplierError(queued.call('SearchTour_TOWNFROMS', z.unknown()));
    await first;

    expect(error).toMatchObject({
      code: 'timeout',
      busy: true,
      detail: 'no free slot within 300 ms',
    });
    expect(fake.requests).toHaveLength(1);
    expect(logger.lines[0]).toMatchObject({
      level: 'warn',
      fields: { outcome: 'busy', code: 'timeout', busy: true },
    });
  });

  it('asks for its limits at the start of every call, and applies what it gets', async () => {
    let current: SamoTransportLimits = { ...SAMO_TRANSPORT_DEFAULTS, timeoutMs: 100 };
    let asked = 0;
    const changing = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      // A promise, as the settings give them.
      limits: () => {
        asked += 1;
        return Promise.resolve(current);
      },
    });
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 300 });

    const late = await supplierError(changing.call('SearchTour_TOWNFROMS', z.unknown()));
    expect(late).toMatchObject({ code: 'timeout', detail: 'no complete answer within 100 ms' });

    current = { ...current, timeoutMs: 2_000 };
    await changing.call('SearchTour_TOWNFROMS', z.unknown());

    current = { ...current, maxResponseBytes: 10 };
    const large = await supplierError(changing.call('SearchTour_TOWNFROMS', z.unknown()));
    expect(large).toMatchObject({
      code: 'unknown',
      detail: 'the answer is larger than 10 bytes',
    });
    expect(asked).toBe(3);
  });

  it('applies a changed number of requests at a time to the calls that follow', async () => {
    let current: SamoTransportLimits = { ...SAMO_TRANSPORT_DEFAULTS, maxConcurrency: 1 };
    const changing = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      limits: () => current,
    });
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });
    const calls = (count: number) =>
      Promise.all(
        Array.from({ length: count }, () => changing.call('SearchTour_TOWNFROMS', z.unknown())),
      );

    await calls(3);
    expect(fake.maxInFlight).toBe(1);

    current = { ...current, maxConcurrency: 3 };
    fake.reset();
    fake.reply('SearchTour_TOWNFROMS', { delayMs: 100 });
    await calls(6);
    expect(fake.maxInFlight).toBe(3);
  });

  it('stops waiting for its limits as soon as the caller gives up', async () => {
    const waiting = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      // A settings read that hangs.
      limits: () => new Promise<never>(() => undefined),
    });
    const controller = new AbortController();
    const reason = new Error('the search was cancelled');
    const call = waiting.call(
      'SearchTour_TOWNFROMS',
      z.unknown(),
      {},
      { signal: controller.signal },
    );

    setTimeout(() => controller.abort(reason), 20);

    await expect(call).rejects.toBe(reason);
    expect(fake.requests).toHaveLength(0);
    expect(logger.lines.map((line) => line.fields['outcome'])).toEqual(['cancelled']);
  });

  it('fails with unknown, sending nothing, when its limits cannot be had', async () => {
    const broken = new SamoTransport({
      supplierCode: 'kompas',
      credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
      logger,
      limits: () => Promise.reject(new Error('the settings could not be read')),
    });

    const error = await supplierError(broken.call('SearchTour_TOWNFROMS', z.unknown()));

    expect(error).toMatchObject({ code: 'unknown', detail: 'internal error' });
    expect(fake.requests).toHaveLength(0);
  });
});
