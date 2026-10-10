import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A request as the fake WAHA saw it. */
export interface FakeWahaRequest {
  method: string;
  /** The path with its query string, as sent. */
  url: string;
  apiKey: string | undefined;
  body: unknown;
}

/** What a route answers: a status and a JSON body, or bytes with their type. */
export interface FakeWahaReply {
  status?: number;
  json?: unknown;
  raw?: Buffer;
  contentType?: string;
}

/**
 * WAHA on 127.0.0.1 for the integration tests: answers the routes a test gives (`METHOD /path`,
 * without the query string) with their replies, 404 otherwise, and records every request. No
 * WhatsApp behind it: the shapes are those of the OpenAPI 2026.9.2.
 */
export class FakeWahaServer {
  readonly requests: FakeWahaRequest[] = [];
  readonly #routes = new Map<
    string,
    FakeWahaReply | ((request: FakeWahaRequest) => FakeWahaReply)
  >();
  #server: Server | undefined;

  on(route: string, reply: FakeWahaReply | ((request: FakeWahaRequest) => FakeWahaReply)): void {
    this.#routes.set(route, reply);
  }

  /** The origin to give as WAHA_URL. */
  async start(): Promise<string> {
    this.#server = createServer((request, response) => {
      void this.#answer(request, response);
    });
    await new Promise<void>((resolve) => this.#server!.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.#server?.close(() => resolve()) ?? resolve());
  }

  async #answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString('utf8');
    const seen: FakeWahaRequest = {
      method: request.method ?? 'GET',
      url: request.url ?? '/',
      apiKey: request.headers['x-api-key'] as string | undefined,
      body: text === '' ? undefined : (JSON.parse(text) as unknown),
    };
    this.requests.push(seen);
    const path = decodeURIComponent(seen.url.split('?')[0]!);
    const route = this.#routes.get(`${seen.method} ${path}`);
    const reply = typeof route === 'function' ? route(seen) : (route ?? { status: 404, json: {} });
    if (reply.raw !== undefined) {
      response.writeHead(reply.status ?? 200, {
        'content-type': reply.contentType ?? 'application/octet-stream',
        'content-length': String(reply.raw.length),
      });
      response.end(reply.raw);
      return;
    }
    response.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(reply.json ?? {}));
  }
}
