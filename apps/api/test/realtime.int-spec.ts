import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { RealtimeCloseCode, RealtimeEventSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { SessionsService } from '../src/auth/sessions.service.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { MAX_CONNECTIONS_PER_MANAGER, RealtimeServer } from '../src/realtime/realtime-server.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** An open connection: what it received, and how it ended. */
interface Client {
  socket: WebSocket;
  received: unknown[];
  closed: Promise<{ code: number }>;
}

/** The WebSocket of the admin panel (stage 3, part 6). */
describe('the live updates of the admin panel', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let base: string;
  let origin: string;
  const open: WebSocket[] = [];
  const created: string[] = [];

  /** Opens a connection; rejects with the HTTP status of a refused upgrade. */
  const connect = (
    headers: Record<string, string> = { cookie: manager.cookie, origin },
    path = '/api/events',
  ): Promise<Client> =>
    new Promise((resolve, reject) => {
      const socket = new WebSocket(`${base}${path}`, { headers });
      open.push(socket);
      const received: unknown[] = [];
      const closed = new Promise<{ code: number }>((done) =>
        socket.on('close', (code) => done({ code })),
      );
      socket.on('message', (data) => received.push(JSON.parse((data as Buffer).toString('utf8'))));
      socket.on('open', () => resolve({ socket, received, closed }));
      socket.on('unexpected-response', (request, response) => {
        request.destroy();
        reject(new Error(`HTTP ${response.statusCode}`));
      });
      socket.on('error', reject);
    });
  /** Opens the connection, and waits until the server counts it: it hears what comes next. */
  const connected = async (headers?: Record<string, string>) => {
    const before = app.get(RealtimeServer).size;
    const client = await connect(headers);
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(before + 1));
    return client;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `ws://127.0.0.1:${port}`;
    origin = `http://127.0.0.1:${port}`;
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    for (const socket of open.splice(0)) socket.terminate();
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(0));
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('refuses a connection without a session, from another site, at another path, or of a manager who must change the password', async () => {
    const forced = await signIn(app, { mustChangePassword: true });

    await expect(connect({ origin })).rejects.toThrow('HTTP 401');
    await expect(connect({ origin, cookie: 'amin_session=not-a-session' })).rejects.toThrow(
      'HTTP 401',
    );
    await expect(
      connect({ cookie: manager.cookie, origin: 'https://evil.example' }),
    ).rejects.toThrow('HTTP 403');
    await expect(connect({ cookie: manager.cookie })).rejects.toThrow('HTTP 403');
    await expect(connect({ cookie: forced.cookie, origin })).rejects.toThrow('HTTP 403');
    await expect(connect({ cookie: manager.cookie, origin }, '/api/other')).rejects.toThrow(
      'HTTP 404',
    );
  });

  it('accepts the site a trusted proxy reports, and nothing else through it', async () => {
    const forwarded = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'admin.example' };

    const client = await connect({
      ...forwarded,
      cookie: manager.cookie,
      origin: 'https://admin.example',
    });
    expect(client.socket.readyState).toBe(WebSocket.OPEN);
    await expect(connect({ ...forwarded, cookie: manager.cookie, origin })).rejects.toThrow(
      'HTTP 403',
    );
  });

  it('tells every signed-in manager what changed, by ids only, once it is committed', async () => {
    const staff = await connected();
    const admin = await signIn(app, { role: 'admin' });
    const other = await connected({ cookie: admin.cookie, origin });
    const phone = numberOf();
    const [customer] = await db.insert(customers).values({ phone, name: 'Айгуль' }).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(),
      })
      .returning();
    const [message] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: 'Хочу в Турцию',
        externalId: `test-realtime-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date(),
      })
      .returning();

    const expected = [
      { type: 'conversation.updated', conversationId: conversation!.id },
      {
        type: 'message.created',
        conversationId: conversation!.id,
        messageId: message!.id,
        author: 'customer',
      },
    ];
    for (const client of [staff, other]) {
      await vi.waitFor(() => expect(client.received).toEqual(expect.arrayContaining(expected)));
      for (const event of client.received) RealtimeEventSchema.parse(event);
      expect(JSON.stringify(client.received)).not.toMatch(/Айгуль|Турци|9968/);
    }
  });

  // The query below ends the `amin-web-listen` connections of every app of the test database, other
  // files' too (they get a harmless `resync`); if a flake shows, run with `--no-file-parallelism`.
  it('tells the panels to read everything again once its own connection to the database is back', async () => {
    const client = await connected();

    await db.execute(
      sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-web-listen' AND datname = current_database()`,
    );

    await vi.waitFor(() => expect(client.received).toContainEqual({ type: 'resync' }), {
      timeout: 10_000,
    });
  });

  it('closes the connection of a session that ended, and of a manager switched off', async () => {
    const ending = await signIn(app);
    const leaving = await signIn(app);
    const first = await connected({ cookie: ending.cookie, origin });
    const second = await connected({ cookie: leaving.cookie, origin });
    const forced = await signIn(app);
    const third = await connected({ cookie: forced.cookie, origin });
    const staying = await connected();

    await app.get(SessionsService).revoke(ending.session.id);
    await db.update(managers).set({ active: false }).where(eq(managers.id, leaving.manager.id));
    await db
      .update(managers)
      .set({ mustChangePassword: true })
      .where(eq(managers.id, forced.manager.id));
    await app.get(RealtimeServer).check();

    expect(await first.closed).toEqual({ code: RealtimeCloseCode.sessionEnded });
    expect(await second.closed).toEqual({ code: RealtimeCloseCode.sessionEnded });
    expect(await third.closed).toEqual({ code: RealtimeCloseCode.passwordChangeRequired });
    expect(staying.socket.readyState).toBe(WebSocket.OPEN);
  });

  it('reads nothing a client sends: a message closes the connection', async () => {
    const client = await connected();

    client.socket.send('hello');

    expect(await client.closed).toEqual({ code: 1003 });
  });

  it('keeps one manager to a few tabs at once', async () => {
    const busy = await signIn(app);
    for (let tab = 0; tab < MAX_CONNECTIONS_PER_MANAGER; tab += 1) {
      await connected({ cookie: busy.cookie, origin });
    }

    await expect(connect({ cookie: busy.cookie, origin })).rejects.toThrow('HTTP 429');
    expect((await connected()).socket.readyState).toBe(WebSocket.OPEN);
  });

  it('tells every tab it goes away when the server stops, and stops at once', async () => {
    const other = await createTestApp();
    await other.listen({ port: 0, host: '127.0.0.1' });
    const { port } = other.getHttpServer().address() as AddressInfo;
    const signedIn = await signIn(other);
    const socket = new WebSocket(`ws://127.0.0.1:${port}/api/events`, {
      headers: { cookie: signedIn.cookie, origin: `http://127.0.0.1:${port}` },
    });
    const closed = new Promise<number>((done) => socket.on('close', (code) => done(code)));
    await new Promise((resolve, reject) => {
      socket.on('open', resolve);
      socket.on('error', reject);
    });
    await vi.waitFor(() => expect(other.get(RealtimeServer).size).toBe(1));

    const started = Date.now();
    await other.close();

    expect(await closed).toBe(1001);
    expect(Date.now() - started).toBeLessThan(3_000);
  });
});
