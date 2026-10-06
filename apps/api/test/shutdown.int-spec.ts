import http from 'node:http';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { Controller, Get, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
import { sql } from 'drizzle-orm';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Db } from '../src/db/client.js';
import { InjectDb } from '../src/db/database.module.js';
import { SHUTDOWN_GRACE_MS } from '../src/http/create-http-app.js';
import { createTestApp, type TestAppOptions } from './support/create-test-app.js';

/** Resolved by a handler the moment a request reaches it, so tests never guess with a delay. */
let handlerEntered = Promise.withResolvers<void>();

/** Stands for a database pool: request handlers need it until the application releases it. */
@Injectable()
class Resource implements OnApplicationShutdown {
  released = false;

  onApplicationShutdown(): void {
    this.released = true;
  }
}

/** Test-only routes with known durations. */
@Controller('probe')
@Public()
class TimingController {
  constructor(
    private readonly resource: Resource,
    @InjectDb() private readonly db: Db,
  ) {}

  @Get('slow')
  async slow(): Promise<{ done: true }> {
    handlerEntered.resolve();
    await sleep(300);
    return { done: true };
  }

  @Get('fast')
  fast(): { ok: true } {
    return { ok: true };
  }

  @Get('database')
  async useDatabase(): Promise<{ ok: true }> {
    handlerEntered.resolve();
    await sleep(300);
    // The pool must still be open when a request that began before shutdown needs it.
    await this.db.execute(sql`SELECT 1`);
    return { ok: true };
  }

  @Get('resource')
  async useResource(): Promise<{ released: boolean }> {
    handlerEntered.resolve();
    await sleep(300);
    // What the handler finds when it reaches for the resource at the end of its work.
    return { released: this.resource.released };
  }

  @Get('stuck')
  async stuck(): Promise<never> {
    handlerEntered.resolve();
    // Never answers within a test. `ref: false`: the timer does not keep the process alive.
    await sleep(60_000, undefined, { ref: false });
    throw new Error('unreachable');
  }
}

interface Reply {
  status: number;
  connection: string | undefined;
  body: string;
}

/** GET over a kept-alive connection, the way a reverse proxy talks to the application. */
function get(port: number, path: string, agent: http.Agent): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const request = http.get({ host: '127.0.0.1', port, path, agent }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
      });
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, connection: res.headers.connection, body });
      });
    });
    request.on('error', reject);
  });
}

describe('graceful shutdown of the HTTP server', () => {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  let app: NestFastifyApplication | undefined;

  async function start(options: TestAppOptions = {}): Promise<number> {
    handlerEntered = Promise.withResolvers<void>();
    app = await createTestApp({
      controllers: [TimingController],
      providers: [Resource],
      ...options,
    });
    await app.listen({ host: '127.0.0.1', port: 0 });
    return (app.getHttpServer().address() as net.AddressInfo).port;
  }

  afterEach(async () => {
    agent.destroy();
    await app?.close();
    app = undefined;
  });

  it('stays below the time a container runtime gives a process to stop', () => {
    expect(SHUTDOWN_GRACE_MS).toBeLessThan(10_000); // Docker's default stop timeout
  });

  it('finishes the request in flight, then closes without waiting for the keep-alive timeout', async () => {
    const port = await start();
    // Until shutdown begins, connections are kept alive as usual.
    expect(await get(port, '/api/probe/fast', agent)).toMatchObject({ connection: 'keep-alive' });

    const inFlight = get(port, '/api/probe/slow', agent);
    await handlerEntered.promise;
    const closeStarted = Date.now();
    const closing = app!.close();

    // The response asks the client to drop the kept-alive connection...
    expect(await inFlight).toEqual({ status: 200, connection: 'close', body: '{"done":true}' });
    await closing;
    // ...so shutdown does not wait for the client to let go of it.
    expect(Date.now() - closeStarted).toBeLessThan(2_000);
  });

  it('serves a request that is still arriving when shutdown begins', async () => {
    const port = await start();
    const server = app!.getHttpServer();
    const accepted = new Promise<net.Socket>((resolve) => {
      server.once('connection', resolve);
    });
    const socket = net.connect({ host: '127.0.0.1', port });
    let received = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      received += chunk;
    });
    const socketClosed = new Promise<void>((resolve) => {
      socket.once('close', () => {
        resolve();
      });
    });

    socket.write('GET /api/probe/fast HTTP/1.1\r\nHost: te'); // headers not finished yet
    const serverSide = await accepted;
    await vi.waitFor(() => {
      expect(serverSide.bytesRead).toBeGreaterThan(0); // the server has begun to read it
    });
    const closing = app!.close();
    await vi.waitFor(() => {
      expect(server.listening).toBe(false); // shutdown has begun
    });
    socket.write('st\r\n\r\n'); // the rest of the request arrives now
    await socketClosed;
    await closing;

    expect(received).toMatch(/^HTTP\/1\.1 200 /);
    expect(received.toLowerCase()).toContain('connection: close');
    expect(received).toContain('{"ok":true}');
  });

  it('cuts connections that are still busy when the grace period ends', async () => {
    const port = await start({ shutdownGraceMs: 300 });

    const stuck = get(port, '/api/probe/stuck', agent).then(
      () => 'answered',
      (error: NodeJS.ErrnoException) => error.code,
    );
    await handlerEntered.promise;
    const closeStarted = Date.now();
    await app!.close();
    const elapsed = Date.now() - closeStarted;

    expect(elapsed).toBeGreaterThanOrEqual(250);
    expect(elapsed).toBeLessThan(2_000);
    expect(await stuck).toBe('ECONNRESET');
  });

  it('cancels the forced cut when shutdown finishes within the grace period', async () => {
    await start({ shutdownGraceMs: 100 });
    const cut = vi.spyOn(app!.getHttpServer(), 'closeAllConnections');

    await app!.close();
    await sleep(250); // well past the grace period

    expect(cut).not.toHaveBeenCalled();
  });

  it('keeps the database pool open until the requests in flight are answered', async () => {
    const port = await start();

    const inFlight = get(port, '/api/probe/database', agent);
    await handlerEntered.promise;
    await app!.close();

    expect(await inFlight).toMatchObject({ status: 200, body: '{"ok":true}' });
  });

  it('releases what handlers use only after the requests in flight are answered', async () => {
    const port = await start();
    const resource = app!.get(Resource);

    const inFlight = get(port, '/api/probe/resource', agent);
    await handlerEntered.promise;
    await app!.close();

    // The handler was still running when shutdown began, and found the resource usable.
    expect(await inFlight).toMatchObject({ status: 200, body: '{"released":false}' });
    expect(resource.released).toBe(true);
  });
});
