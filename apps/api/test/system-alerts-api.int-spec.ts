import type { AddressInfo } from 'node:net';
import { AlertsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelWatch, systemAlerts } from '../src/db/schema.js';
import { RealtimeServer } from '../src/realtime/realtime-server.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const OPENED = new Date('2026-10-17T08:00:00.000Z');
const SEEN = new Date('2026-10-17T08:05:00.000Z');

/**
 * The alerts of the platform in `GET /api/alerts` and in the live updates (stage 6, part 2): an
 * administrator's only. The table is this file's alone in the database of the run (system.watch of
 * other files' workers is cleared before each test).
 */
describe('the alerts of the platform for the panel', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let base: string;
  let origin: string;
  const open: WebSocket[] = [];

  const alerts = async (who: SignedInManager) => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/alerts',
      headers: { cookie: who.cookie },
    });
    expect(res.statusCode).toBe(200);
    return {
      raw: res.json<Record<string, unknown>>(),
      parsed: AlertsResponseSchema.parse(res.json()),
    };
  };
  /** A connection of the live updates of `who`, counted by the server, and what it receives. */
  const listen = async (who: SignedInManager) => {
    const before = app.get(RealtimeServer).size;
    const received: unknown[] = [];
    const socket = new WebSocket(`${base}/api/events`, { headers: { cookie: who.cookie, origin } });
    open.push(socket);
    socket.on('message', (data) => received.push(JSON.parse((data as Buffer).toString('utf8'))));
    await new Promise((resolve, reject) => {
      socket.on('open', resolve);
      socket.on('error', reject);
    });
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(before + 1));
    return received;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `ws://127.0.0.1:${port}`;
    origin = `http://127.0.0.1:${port}`;
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
    await db.delete(systemAlerts);
    // What a worker of another file recorded is not this file's (the last test writes its own).
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    for (const socket of open.splice(0)) socket.terminate();
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(0));
    await db.delete(systemAlerts);
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives an administrator the open alerts of the platform, the oldest first, and not the closed ones', async () => {
    await db.insert(systemAlerts).values([
      { kind: 'disk_low', value: 12, openedAt: OPENED, lastSeenAt: SEEN },
      { kind: 'queue_stuck', code: 'ai.reply', value: 3, openedAt: SEEN, lastSeenAt: SEEN },
      {
        kind: 'public_down',
        code: 'http_502',
        status: 'resolved',
        openedAt: OPENED,
        lastSeenAt: OPENED,
        resolvedAt: SEEN,
      },
    ]);

    expect((await alerts(admin)).parsed.system).toEqual([
      {
        kind: 'disk_low',
        code: null,
        value: 12,
        since: OPENED.toISOString(),
        lastSeen: SEEN.toISOString(),
      },
      {
        kind: 'queue_stuck',
        code: 'ai.reply',
        value: 3,
        since: SEEN.toISOString(),
        lastSeen: SEEN.toISOString(),
      },
    ]);
  });

  it('gives a manager no alert of the platform at all, and the alerts of the channels as before', async () => {
    await db.insert(systemAlerts).values({ kind: 'openai_key', code: 'unauthorized' });

    const { raw, parsed } = await alerts(manager);
    expect(Object.keys(raw).sort()).toEqual(['alerts', 'heldMessages']);
    expect(parsed).toEqual({ alerts: [], heldMessages: 0 });
    expect((await alerts(admin)).parsed.system?.map((alert) => alert.kind)).toEqual(['openai_key']);
  });

  it('tells the panels of the administrators that the alerts changed, and not the managers', async () => {
    const forAdmin = await listen(admin);
    const forManager = await listen(manager);

    await db.insert(systemAlerts).values({ kind: 'dead_letter', value: 1 });

    await db.update(systemAlerts).set({ status: 'resolved', resolvedAt: SEEN });
    await vi.waitFor(() =>
      expect(
        forAdmin.filter((event) => JSON.stringify(event) === '{"type":"system.alerts"}'),
      ).toHaveLength(2),
    );
    // An event of everyone after them: the manager's connection hears it, and nothing before it.
    await db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: SEEN,
      checkedAt: SEEN,
    });
    try {
      await vi.waitFor(() =>
        expect(forManager).toContainEqual({ type: 'channel.status', channel: 'whatsapp' }),
      );
    } finally {
      await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    }
    expect(forManager).toEqual([{ type: 'channel.status', channel: 'whatsapp' }]);
  });
});
