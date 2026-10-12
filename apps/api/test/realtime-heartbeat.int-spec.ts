import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { SessionsService } from '../src/auth/sessions.service.js';
import { RealtimeServer } from '../src/realtime/realtime-server.js';
import { signIn } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** The heartbeat of the panel's WebSocket (stage 3, part 7; m2 of the review of part 6). */
describe('the heartbeat of the live updates', () => {
  let app: NestFastifyApplication;
  let base: string;
  let origin: string;
  const open: WebSocket[] = [];

  /** Opens a tab of the session the cookie presents. */
  const connect = (cookie: string) =>
    new Promise<WebSocket>((resolve, reject) => {
      const socket = new WebSocket(`${base}/api/events`, { headers: { cookie, origin } });
      open.push(socket);
      socket.on('open', () => resolve(socket));
      socket.on('error', reject);
    });

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `ws://127.0.0.1:${port}`;
    origin = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const socket of open.splice(0)) socket.terminate();
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(0));
  });

  afterAll(async () => {
    await app.close();
  });

  it('reads each session once, however many tabs it has open', async () => {
    const staff = await signIn(app, { role: 'manager' });
    const admin = await signIn(app, { role: 'admin' });
    for (const cookie of [staff.cookie, staff.cookie, staff.cookie, admin.cookie]) {
      await connect(cookie);
    }
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(4));
    const findActive = vi.spyOn(app.get(SessionsService), 'findActive');

    await app.get(RealtimeServer).check();

    expect(findActive).toHaveBeenCalledTimes(2);
    expect(app.get(RealtimeServer).size).toBe(4);
  });
});
