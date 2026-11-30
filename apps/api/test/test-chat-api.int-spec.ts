import { randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  TEST_CHAT_TEXT_MAX,
  TestChatStartedSchema,
  TestChatTurnSchema,
  TEST_CHAT_WAIT_MS,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { aiTestTurns } from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { aiTestTurnQueue } from '../src/queue/queues.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const REQUEST = { messages: [{ author: 'customer', text: 'Хочу в Турцию' }] };

/** `POST /api/test-chat/turns`, `GET /api/test-chat/turns/:id` (stage 6, part 5b). */
describe('the test chat of the «AI» section (API)', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let queue: QueueService;
  let admin: SignedInManager;
  let other: SignedInManager;
  let manager: SignedInManager;

  const post = (body: unknown, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'POST',
      url: '/api/test-chat/turns',
      headers: as === null ? {} : { cookie: as.cookie },
      payload: body as object,
    });
  const get = (id: string, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'GET',
      url: `/api/test-chat/turns/${id}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });
  const row = async (id: string) =>
    (await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, id)))[0];
  /** A row written by the worker's hand, for the cases the API must read. */
  const inserted = async (values: {
    status: 'queued' | 'running' | 'done';
    createdAt?: Date;
    as?: SignedInManager;
  }) => {
    const [made] = await db
      .insert(aiTestTurns)
      .values({
        managerId: (values.as ?? admin).manager.id,
        status: values.status,
        request: { messages: [{ author: 'customer', text: 'x', voice: false }], shown: [] },
        ...(values.createdAt === undefined ? {} : { createdAt: values.createdAt }),
        ...(values.status === 'done' ? { finishedAt: new Date(), reply: 'Ок' } : {}),
      })
      .returning({ id: aiTestTurns.id });
    return made!.id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    queue = app.get(QueueService);
    admin = await signIn(app, { role: 'admin' });
    other = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
  });

  afterAll(async () => {
    await db
      .delete(aiTestTurns)
      .where(inArray(aiTestTurns.managerId, [admin.manager.id, other.manager.id]));
    await app.close();
  });

  it('is for administrators only', async () => {
    const refused = await post(REQUEST, manager);
    expect(refused.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
    expect((await post(REQUEST, null)).statusCode).toBe(401);
    expect((await get(randomUUID(), manager)).statusCode).toBe(403);
    expect((await get(randomUUID(), null)).statusCode).toBe(401);
  });

  it('refuses a history that is empty, ends with the AI, is too long or repeats a number', async () => {
    for (const body of [
      { messages: [] },
      {
        messages: [
          { author: 'customer', text: 'Привет' },
          { author: 'ai', text: 'Да' },
        ],
      },
      { messages: [{ author: 'customer', text: 'x'.repeat(TEST_CHAT_TEXT_MAX + 1) }] },
      {
        messages: [{ author: 'customer', text: 'x' }],
        shown: [
          { number: 1, offerId: randomUUID() },
          { number: 1, offerId: randomUUID() },
        ],
      },
      { messages: [{ author: 'customer', text: 'x' }], extra: 1 },
    ]) {
      const res = await post(body);
      expect(res.statusCode).toBe(400);
      expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
    }
    expect((await get('nope')).statusCode).toBe(400);
  });

  it('queues a turn with its job, which carries the id of the row and nothing else', async () => {
    const res = await post({
      messages: [
        { author: 'customer', text: 'Привет' },
        { author: 'ai', text: 'Здравствуйте!' },
        { author: 'customer', text: 'Тур в Турцию', voice: true },
      ],
    });

    expect(res.statusCode).toBe(202);
    const started = TestChatStartedSchema.parse(res.json());
    expect(started.status).toBe('queued');
    const stored = await row(started.id);
    expect(stored).toMatchObject({
      managerId: admin.manager.id,
      request: {
        messages: [
          { author: 'customer', text: 'Привет', voice: false },
          { author: 'ai', text: 'Здравствуйте!', voice: false },
          { author: 'customer', text: 'Тур в Турцию', voice: true },
        ],
        shown: [],
      },
      reply: null,
      report: null,
      shown: [],
    });
    // Another test file may run a worker that takes the job meanwhile: the job is looked for
    // finished or not.
    const job = await queue.findLatest(aiTestTurnQueue, started.id);
    expect(job).toBeDefined();
    // The row of this test must not hold the administrator's one turn for the next cases.
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, started.id));
  });

  it('shows a turn to its administrator only, as the panel reads it', async () => {
    const id = await inserted({ status: 'done' });

    const res = await get(id);

    expect(res.statusCode).toBe(200);
    expect(TestChatTurnSchema.parse(res.json())).toMatchObject({
      id,
      status: 'done',
      reply: 'Ок',
      error: null,
      report: null,
      shown: [],
    });
    expect((await get(id, other)).statusCode).toBe(404);
    expect((await get(randomUUID())).statusCode).toBe(404);
  });

  it('refuses a second turn while one is under way, and takes one once it is over or too old', async () => {
    const running = await inserted({ status: 'running' });

    const refused = await post(REQUEST);
    expect(refused.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(refused.json()).code).toBe('TEST_CHAT_BUSY');
    // Another administrator's turn is their own.
    const theirs = await post(REQUEST, other);
    expect(theirs.statusCode).toBe(202);
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(inArray(aiTestTurns.id, [running, TestChatStartedSchema.parse(theirs.json()).id]));

    const again = await post(REQUEST);
    expect(again.statusCode).toBe(202);
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, TestChatStartedSchema.parse(again.json()).id));

    // A turn left `queued` by a worker killed under it: read as a failure, and not in the way.
    const stale = await inserted({
      status: 'queued',
      createdAt: new Date(Date.now() - TEST_CHAT_WAIT_MS - 60_000),
    });
    expect(TestChatTurnSchema.parse((await get(stale)).json())).toMatchObject({
      status: 'failed',
      error: 'timeout',
      finishedAt: null,
    });
    const after = await post(REQUEST);
    expect(after.statusCode).toBe(202);
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, TestChatStartedSchema.parse(after.json()).id));
  });
});
