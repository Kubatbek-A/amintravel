import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** `apps/api/test/fixtures/samo`: `<Action>.json` per method (see the README there). */
export const SAMO_FIXTURES_DIR = path.resolve(import.meta.dirname, '../fixtures/samo');

/** Live answers of Kompas, trimmed and without anything secret (the README of the folder above). */
export const KOMPAS_FIXTURES_DIR = path.join(SAMO_FIXTURES_DIR, 'kompas');

export interface FakeSamoOptions {
  /** Where the `<Action>.json` answers come from: SAMO_FIXTURES_DIR by default. */
  fixturesDir?: string;
}

/** The installation's path on the fake server: the client must keep the path of its base URL. */
const BASE_PATH = '/samo';
const ENDPOINT = `${BASE_PATH}/export/default.php`;

/** What a test can make the server answer for one method, instead of its fixture. */
export interface FakeSamoReply {
  /** Before anything is sent. */
  delayMs?: number;
  /** HTTP status; 200 by default. */
  status?: number;
  /** A SAMO error code: answers `{"<Action>":{"error":code,"action":"<Action>","message":…}}`. */
  samoError?: number;
  /** The message that goes with `samoError`. */
  message?: string;
  /** A body sent as JSON. */
  json?: unknown;
  /** A body sent as is, with `contentType`. */
  raw?: string | Buffer;
  contentType?: string;
  /** Send `raw` in pieces of this many bytes, `chunkDelayMs` apart; no Content-Length unless `headers` declares one. */
  chunkBytes?: number;
  chunkDelayMs?: number;
  /** Extra response headers (a redirect's Location; with `chunkBytes`, a declared Content-Length). */
  headers?: Record<string, string>;
  /**
   * Send the headers (with the Content-Length of the whole `raw`) and this many bytes of `raw`,
   * then nothing more until the client goes away: the answer of Crystal Bay that stops after its
   * headers (stage 10, part 44).
   */
  stallAfterBytes?: number;
  /** Close the connection at once, answering nothing: a kept connection the server let go. */
  drop?: boolean;
}

/**
 * An answer worked out per request from its parameters (`TOWNFROMINC`, `STATEINC`, …): a test that
 * needs a different directory per departure city or country. It runs after the token check.
 */
export type FakeSamoResponder = (params: Record<string, string>) => FakeSamoReply;

/** A request as the server saw it, without the token. */
export interface FakeSamoRequest {
  action: string;
  /** Every query parameter except `oauth_token`, decoded. */
  params: Record<string, string>;
  /** The query string as sent, with the token's value cut out. */
  rawQuery: string;
  /** The HTTP method (stage 10, part 41: `Booking_Init` goes by POST). */
  method: string;
  /** The JSON body, read (stage 10, part 60: `Booking_SetFreight`); undefined — none. */
  body?: Record<string, unknown>;
  /** The whole answer was written (false: the client went away first). */
  finished: boolean;
  /** The connection of this request is closed (answered in full, or the client went away). */
  closed: boolean;
  /** The number of the connection it came by, from 1 in the order they were opened (part 44). */
  connection: number;
}

/**
 * A stand-in for a supplier's SAMO Online API on 127.0.0.1 and a random port. It checks the fixed
 * parameters and the token like SAMO does (a wrong or missing token gets HTTP 403 with the
 * documented text), answers each method from its fixture (the derived ones, or the live samples of
 * Kompas: `fixturesDir`) or from what the test scripted, and records requests without the token.
 */
export class FakeSamoServer {
  readonly requests: FakeSamoRequest[] = [];
  /** Requests being answered right now, and the most there ever were at once. */
  inFlight = 0;
  maxInFlight = 0;
  /** Connections opened since the start (not cleared by `reset`) and those open now. */
  connectionsOpened = 0;
  readonly #sockets = new Map<Socket, number>();
  readonly #replies = new Map<string, FakeSamoReply | FakeSamoResponder>();
  /** Bumped by `reset`: a request from before it no longer counts in `inFlight` when it closes. */
  #generation = 0;

  private constructor(
    private readonly server: Server,
    private readonly token: string,
    readonly baseUrl: string,
    private readonly fixturesDir: string,
  ) {}

  static async start(token: string, options: FakeSamoOptions = {}): Promise<FakeSamoServer> {
    // A kept connection stays open as long as a supplier's would (nginx: 65–75 s), not Node's 5 s.
    const server = createServer({ keepAliveTimeout: 60_000 });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const fake = new FakeSamoServer(
      server,
      token,
      `http://127.0.0.1:${port}${BASE_PATH}`,
      options.fixturesDir ?? SAMO_FIXTURES_DIR,
    );
    server.on('connection', (socket: Socket) => {
      fake.connectionsOpened += 1;
      fake.#sockets.set(socket, fake.connectionsOpened);
      socket.on('close', () => fake.#sockets.delete(socket));
    });
    server.on('request', (req, res) => {
      fake.handle(req, res).catch(() => res.destroy());
    });
    return fake;
  }

  /**
   * From now on (until `reset`), `action` gets this answer instead of its fixture; a function gets
   * each request's parameters and returns the answer to it.
   */
  reply(action: string, reply: FakeSamoReply | FakeSamoResponder): void {
    this.#replies.set(action, reply);
  }

  /** Forgets scripted answers and recorded requests, and stops counting earlier requests. */
  reset(): void {
    this.#replies.clear();
    this.requests.length = 0;
    this.#generation += 1;
    this.inFlight = 0;
    this.maxInFlight = 0;
  }

  /** The connections open now. */
  get openConnections(): number {
    return this.#sockets.size;
  }

  /** Closes every connection that is not answering a request: the server lets kept ones go. */
  closeIdleConnections(): void {
    this.server.closeIdleConnections();
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      this.server.close((error) => (error ? reject(error) : resolve())),
    );
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://fake-samo');
    if (url.pathname !== ENDPOINT) return send(res, 404, 'text/plain', 'Not Found');
    const query = url.searchParams;
    const action = query.get('action') ?? '';
    const params = Object.fromEntries([...query].filter(([name]) => name !== 'oauth_token'));
    const record: FakeSamoRequest = {
      action,
      method: req.method ?? 'GET',
      params,
      rawQuery: url.search.replace(/oauth_token=[^&]*/, 'oauth_token=…'),
      finished: false,
      closed: false,
      connection: this.#sockets.get(req.socket) ?? 0,
    };
    this.requests.push(record);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    const generation = this.#generation;
    res.on('close', () => {
      if (generation === this.#generation) this.inFlight -= 1;
      record.finished = res.writableFinished;
      record.closed = true;
    });

    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      if (chunks.length > 0) {
        try {
          record.body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<
            string,
            unknown
          >;
        } catch {
          record.body = {};
        }
      }
    }
    if (query.get('samo_action') !== 'api' || query.get('version') !== '1.0') {
      return sendJson(res, 400, { error: 'unknown samo_action or version' });
    }
    if (query.get('type') !== 'json') {
      return sendJson(res, 400, { error: 'this fake answers type=json only' });
    }
    const token = query.get('oauth_token');
    if (token === null || token === '') return sendJson(res, 403, { error: 'apiKey not provided' });
    if (token !== this.token) return sendJson(res, 403, { error: 'apiKey provided, but invalid' });

    const scripted = this.#replies.get(action);
    const bodyParams = Object.fromEntries(
      Object.entries(record.body ?? {}).map(([name, value]) => [name, String(value)]),
    );
    const reply =
      typeof scripted === 'function' ? scripted({ ...params, ...bodyParams }) : (scripted ?? {});
    if (reply.delayMs) await sleep(reply.delayMs);
    if (res.destroyed) return;
    if (reply.drop) {
      req.socket.destroy();
      return;
    }
    if (reply.stallAfterBytes !== undefined) {
      const body = Buffer.from(reply.raw ?? '');
      res.writeHead(reply.status ?? 200, {
        'content-type': reply.contentType ?? 'application/json; charset=utf-8',
        'content-length': body.length,
      });
      res.write(body.subarray(0, reply.stallAfterBytes));
      return;
    }
    const status = reply.status ?? 200;
    if (reply.samoError !== undefined) {
      return sendJson(res, status, {
        [action]: { error: reply.samoError, action, message: reply.message ?? 'error' },
      });
    }
    if (reply.json !== undefined) return sendJson(res, status, reply.json, reply.headers);
    if (reply.raw !== undefined) {
      const type = reply.contentType ?? 'text/plain; charset=utf-8';
      if (reply.chunkBytes) return sendChunked(res, status, type, reply);
      return send(res, status, type, reply.raw, reply.headers);
    }
    const fixture = await readFile(
      path.join(this.fixturesDir, `${path.basename(action)}.json`),
    ).catch(() => undefined);
    if (fixture === undefined) return sendJson(res, 400, { error: `no fixture for ${action}` });
    return send(res, status, 'application/json; charset=utf-8', fixture, reply.headers);
  }
}

function send(
  res: ServerResponse,
  status: number,
  contentType: string,
  body: string | Buffer,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, {
    ...headers,
    'content-type': contentType,
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): void {
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(body), headers);
}

/** Streams the body piece by piece; stops as soon as the client goes away. */
async function sendChunked(
  res: ServerResponse,
  status: number,
  contentType: string,
  reply: FakeSamoReply,
): Promise<void> {
  const body = Buffer.from(reply.raw ?? '');
  const size = reply.chunkBytes ?? body.length;
  res.writeHead(status, { ...reply.headers, 'content-type': contentType });
  for (let offset = 0; offset < body.length; offset += size) {
    if (res.destroyed) return;
    res.write(body.subarray(offset, offset + size));
    if (reply.chunkDelayMs) await sleep(reply.chunkDelayMs);
  }
  if (!res.destroyed) res.end();
}
