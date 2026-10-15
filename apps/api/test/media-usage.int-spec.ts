import { randomBytes, randomUUID } from 'node:crypto';
import { AiTodaySchema, UsageResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AiRunLog, bishkekDayStart } from '../src/ai/ai-run-log.js';
import { AiTurns } from '../src/ai/ai-turns.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  attachments,
  type ChannelWatchRow,
  channelWatch,
  conversations,
  customerIdentities,
  mediaRuns,
  messages,
  whatsappContacts,
} from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** A number of this file: tests of other files never list it. */
const PHONE = `9966${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/**
 * What the transcriptions of voice messages cost (stage 5, part 4): with the passes of the turns in
 * the daily limit of the AI, and apart from them in `GET /api/usage`.
 */
describe('what the transcriptions cost, with the turns', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;
  let fixtures: LeadFixtures;
  let ai: AiRunFixtures;
  let admin: SignedInManager;
  let watch: ChannelWatchRow | undefined;

  const get = (url: string) =>
    app.inject({ method: 'GET', url: `/api${url}`, headers: { cookie: admin.cookie } });

  /** A voice message of the conversation and the run of its transcription, as media.transcribe writes it. */
  const transcription = async (
    conversationId: string,
    values: { at: Date; costUsd: number; audioSeconds: number; model?: string },
  ) => {
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'audio',
        status: 'received',
        externalId: `test-media-usage-${randomUUID()}`,
        occurredAt: values.at,
      })
      .returning({ id: messages.id });
    const [file] = await db
      .insert(attachments)
      .values({ messageId: message!.id, position: 0 })
      .returning({ id: attachments.id });
    await db.insert(mediaRuns).values({
      attachmentId: file!.id,
      conversationId,
      kind: 'transcribe',
      model: values.model ?? 'gpt-transcribe',
      status: 'done',
      audioSeconds: values.audioSeconds,
      costUsd: values.costUsd,
      createdAt: values.at,
      finishedAt: values.at,
    });
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
    fixtures = new LeadFixtures(db, `test-media-usage-${runId}-`);
    ai = new AiRunFixtures(db);
    admin = await signIn(app, { role: 'admin' });
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, PHONE));
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT c.id::text FROM conversations c JOIN customer_identities i ON i.customer_id = c.customer_id WHERE i.external_id = ${PHONE})`,
    );
    await fixtures.clear();
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await app.close();
  });

  it('sums the transcriptions by Bishkek day, kind and model, apart from the passes and in the total', async () => {
    const conversation = await fixtures.conversation();
    // 2099-01-01 17:59 UTC is still the 1st in Bishkek; 18:30 is already the 2nd.
    await transcription(conversation.id, {
      at: new Date('2099-01-01T17:59:00Z'),
      costUsd: 0.001,
      audioSeconds: 13.3,
    });
    await transcription(conversation.id, {
      at: new Date('2099-01-01T18:30:00Z'),
      costUsd: 0.0005,
      audioSeconds: 6.5,
    });
    await transcription(conversation.id, {
      at: new Date('2099-01-02T10:00:00Z'),
      costUsd: 0.00025,
      audioSeconds: 3.25,
    });
    await ai.run(await ai.turn(conversation.id), conversation.id, {
      createdAt: new Date('2099-01-02T11:00:00Z'),
      costUsd: 0.01,
    });

    const res = await get('/usage?from=2099-01-01&to=2099-01-03');

    expect(res.statusCode).toBe(200);
    const usage = UsageResponseSchema.parse(res.json());
    expect(usage.media).toEqual([
      {
        date: '2099-01-02',
        kind: 'transcribe',
        model: 'gpt-transcribe',
        runs: 2,
        audioSeconds: 9.75,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0.00075,
      },
      {
        date: '2099-01-01',
        kind: 'transcribe',
        model: 'gpt-transcribe',
        runs: 1,
        audioSeconds: 13.3,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0.001,
      },
    ]);
    expect(usage.days).toEqual([expect.objectContaining({ date: '2099-01-02', costUsd: 0.01 })]);
    expect(usage.totalUsd).toBe(0.01175);
  });

  it('counts them in today’s spending, in the check between the requests of a turn, and in the take of a turn', async () => {
    const before = AiTodaySchema.parse((await get('/usage/today')).json());
    const runs = new AiRunLog(db);
    const spentBefore = await runs.spentSince(bishkekDayStart(new Date()));
    const allowList = new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [PHONE] }]) },
        { warn: () => undefined },
      ),
    );
    const turns = new AiTurns(pool, allowList, app.get(QueueService), runs);
    const conversation = await fixtures.conversation({ phone: PHONE });
    await db.insert(customerIdentities).values({
      customerId: conversation.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: PHONE,
    });
    await db.insert(messages).values({
      conversationId: conversation.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Нужен тур',
      status: 'received',
      externalId: `test-media-usage-${randomUUID()}`,
      occurredAt: new Date(Date.now() - 2_000),
    });
    await db.insert(whatsappContacts).values({ number: PHONE, preexisting: false });
    const due = () =>
      db
        .update(conversations)
        .set({
          aiDueAt: new Date(Date.now() - 500),
          aiSeriesStartedAt: new Date(Date.now() - 2_000),
        })
        .where(eq(conversations.id, conversation.id));
    const conditions = { enabled: true, keyed: true, dailyBudgetUsd: 100, maxReplyAgeMinutes: 30 };
    await due();
    const first = await turns.take(conversation.id, { ...conditions, dailyBudgetUsd: 100_000 });
    if (first.kind === 'taken') await turns.end(first.turn, 'done');

    await transcription(conversation.id, { at: new Date(), costUsd: 1_000, audioSeconds: 60 });
    await due();
    const after = AiTodaySchema.parse((await get('/usage/today')).json());
    const taken = await turns.take(conversation.id, conditions);

    expect(first.kind).toBe('taken');
    expect(after.spentUsd).toBeCloseTo(before.spentUsd + 1_000, 6);
    expect(after.budgetSpent).toBe(true);
    expect(await runs.spentSince(bishkekDayStart(new Date()))).toBeCloseTo(spentBefore + 1_000, 6);
    expect(taken).toEqual({ kind: 'skipped', reason: 'budget' });
  });
});
