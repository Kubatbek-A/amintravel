import { type TodayResponse, TodayResponseSchema } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import {
  type ContactPolicy,
  type ContactRule,
  ruleAdmits,
} from '../src/conversations/contact-policy.js';
import {
  aiTurns,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  deals,
  type IdentityKind,
  messages,
} from '../src/db/schema.js';
import { AiIdleSource } from '../src/deals/today-sources/ai-idle.source.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);

const PHONE = '996555000111';
const OTHER = '996555000222';
const DISABLED = 'ai_disabled';
const NOT_LISTED = 'ai_not_listed';

/** `assignedManagerId` — the holder of the customer (stage 10, part 57). */
type ChatValues = Partial<typeof conversations.$inferInsert> & { assignedManagerId?: string };
type Identity = { channel: Channel; kind: IdentityKind; externalId: string };

const wa = (kind: IdentityKind, externalId: string): Identity => ({
  channel: 'whatsapp',
  kind,
  externalId,
});
const ig = (kind: IdentityKind, externalId: string): Identity => ({
  channel: 'instagram',
  kind,
  externalId,
});
const NOBODY: ContactRule = { kind: 'list', numbers: [] };
/** Words the AI may still answer: within `whatsapp.maxReplyAgeMinutes`. */
const JUST_WRITTEN = { lastCustomerMessageAt: ago(MINUTE), lastMessageAt: ago(MINUTE) };

/** Every branch of `ruleAddresses`, against the SQL of the source. */
const RULE_CASES: readonly {
  name: string;
  channel: Channel;
  rule: ContactRule;
  identities: readonly Identity[];
}[] = [
  {
    name: 'list: a listed number',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [PHONE] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'list: another number',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [OTHER] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'list: one of two numbers',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [OTHER] },
    identities: [wa('phone', PHONE), wa('phone', OTHER)],
  },
  { name: 'list: empty', channel: 'whatsapp', rule: NOBODY, identities: [wa('phone', PHONE)] },
  {
    name: 'list: a LID alone',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [PHONE] },
    identities: [wa('lid', '12345')],
  },
  {
    name: 'list: no identity',
    channel: 'whatsapp',
    rule: { kind: 'list', numbers: [PHONE] },
    identities: [],
  },
  {
    name: 'all: a number',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'all: an excluded number',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [PHONE] },
    identities: [wa('phone', PHONE)],
  },
  {
    name: 'all: one of two numbers excluded',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [PHONE] },
    identities: [wa('phone', PHONE), wa('phone', OTHER)],
  },
  {
    name: 'all: a LID alone',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [PHONE] },
    identities: [wa('lid', '12345')],
  },
  {
    name: 'all: no identity',
    channel: 'whatsapp',
    rule: { kind: 'all', excluded: [] },
    identities: [],
  },
  {
    name: 'usernames: listed, with an IGSID',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram', '77'), ig('instagram_username', 'amin')],
  },
  {
    name: 'usernames: not listed',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram', '77'), ig('instagram_username', 'other')],
  },
  {
    name: 'usernames: an IGSID without a username',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram', '77')],
  },
  {
    name: 'usernames: listed, without an IGSID',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: ['amin'] },
    identities: [ig('instagram_username', 'amin')],
  },
  {
    name: 'usernames: empty',
    channel: 'instagram',
    rule: { kind: 'usernames', usernames: [] },
    identities: [ig('instagram', '77'), ig('instagram_username', 'amin')],
  },
  {
    name: 'everyone: an IGSID',
    channel: 'instagram',
    rule: { kind: 'everyone' },
    identities: [ig('instagram', '77')],
  },
  {
    name: 'everyone: no IGSID',
    channel: 'instagram',
    rule: { kind: 'everyone' },
    identities: [ig('instagram_username', 'amin')],
  },
  {
    name: 'everyone: only an identity of WhatsApp',
    channel: 'instagram',
    rule: { kind: 'everyone' },
    identities: [wa('phone', PHONE)],
  },
];

describe('GET /today: a customer nobody answers', () => {
  let world: DealWorld;
  const changed = new Set<string>();

  const read = async (query = '', as?: SignedInManager | null): Promise<TodayResponse> => {
    const response = await world.call('GET', `/today${query}`, { as });
    expect(response.statusCode).toBe(200);
    return TodayResponseSchema.parse(response.json());
  };
  const update = async (id: string, values: ChatValues) => {
    await world.db.update(conversations).set(values).where(eq(conversations.id, id));
  };
  /** A conversation of the AI in which the customer spoke last, nothing else about it. */
  const unanswered = async ({ assignedManagerId, ...values }: ChatValues = {}) => {
    const conversation = await world.fixtures.conversation({ name: 'Айгуль' });
    if (assignedManagerId !== undefined) {
      await world.holder(conversation.customerId, assignedManagerId);
    }
    await update(conversation.id, {
      lastCustomerMessageAt: ago(HOUR),
      lastMessageAt: ago(HOUR),
      ...values,
    });
    return conversation;
  };
  const identify = async (customerId: string, identities: readonly Identity[]) => {
    if (identities.length === 0) return;
    await world.db
      .insert(customerIdentities)
      .values(identities.map((identity) => ({ ...identity, customerId })));
  };
  const set = async (key: string, value: unknown) => {
    const response = await world.call('PUT', `/settings/${key}`, {
      as: world.admin,
      body: { value },
    });
    expect(response.statusCode).toBe(200);
    changed.add(key);
  };
  const managerSaid = async (conversationId: string, occurredAt: Date) => {
    await world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'manager',
      type: 'text',
      text: 'x',
      occurredAt,
      status: 'sent',
    });
    await update(conversationId, { lastMessageAt: occurredAt });
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  afterEach(async () => {
    for (const key of changed) {
      await world.call('DELETE', `/settings/${key}`, { as: world.admin });
    }
    changed.clear();
  });

  describe('the AI is off', () => {
    it('is a case, from the last message of the customer', async () => {
      const conversation = await unanswered();

      const { items, counts, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        cause: 'ai_idle',
        conversationId: conversation.id,
        attention: DISABLED,
        since: ago(HOUR).toISOString(),
      });
      expect(counts.customer_waiting).toBe(1);
    });

    it('is the reason, whatever the rule of the contact', async () => {
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);
      await set('whatsapp.allowedNumbers', [PHONE]);

      const { items } = await read();

      expect(items[0]!.attention).toBe(DISABLED);
    });

    it('is no case when the last word is not the customer’s', async () => {
      await unanswered({ lastMessageAt: ago(MINUTE) });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is a case only within the window of the customer’s last word', async () => {
      const inside = await unanswered({
        lastCustomerMessageAt: ago(6 * DAY),
        lastMessageAt: ago(6 * DAY),
      });
      await unanswered({ lastCustomerMessageAt: ago(8 * DAY), lastMessageAt: ago(8 * DAY) });

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]!.conversationId).toBe(inside.id);
    });

    it('leaves a customer past the window to the stuck deal', async () => {
      const deal = await world.deal('discovery');
      await update(deal.conversation.id, {
        lastCustomerMessageAt: ago(8 * DAY),
        lastMessageAt: ago(8 * DAY),
      });
      await world.db
        .update(deals)
        .set({ stageChangedAt: ago(8 * DAY), touchedAt: ago(8 * DAY) })
        .where(eq(deals.id, deal.id));

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({ kind: 'deal_stuck', dealId: deal.id });
    });

    it('is no case without a message of the customer', async () => {
      await world.fixtures.conversation({ name: 'Айгуль' });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('the contact is off the rule of its channel', () => {
    it('is a case for a number not on the list', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [OTHER]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      const { items } = await read();

      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ attention: NOT_LISTED, since: ago(HOUR).toISOString() });
    });

    it('is a case when the list is empty', async () => {
      await set('ai.enabled', true);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 1 });
    });

    it('is a case of an excluded number while «Отвечать всем» is on', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.answerAll', true);
      await set('whatsapp.excludedNumbers', [PHONE]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      const { items } = await read();

      expect(items[0]!.attention).toBe(NOT_LISTED);
    });

    it('is a case of Instagram when its usernames are not configured', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.answerAll', true);
      const conversation = await unanswered({ channel: 'instagram' });
      await identify(conversation.customerId, [ig('instagram', '77')]);

      const { items } = await read();

      expect(items[0]!.attention).toBe(NOT_LISTED);
    });

    it.each(RULE_CASES)('$name', async ({ channel, rule, identities }) => {
      const conversation = await unanswered({ channel, ...JUST_WRITTEN });
      await identify(conversation.customerId, identities);
      const source = sourceOf(true, { whatsapp: NOBODY, instagram: NOBODY, [channel]: rule });

      const rows = await source.items({ scope: 'all', managerId: world.manager.manager.id }, 100);

      const admitted = ruleAdmits(
        rule,
        identities.filter((identity) => identity.channel === channel),
      );
      expect(rows.map((row) => row.conversationId)).toEqual(admitted ? [] : [conversation.id]);
      if (!admitted) expect(rows[0]!.attention).toBe(NOT_LISTED);
    });

    /** The settings only from the cache: anything else fails the test. */
    const sourceOf = (enabled: boolean, rules: Record<Channel, ContactRule>) =>
      new AiIdleSource(
        world.db,
        {
          get: (key: string) => Promise.resolve(key === 'ai.enabled' ? enabled : 30),
          current: () => Promise.reject(new Error('read per request')),
        } as unknown as SettingsService,
        {
          cachedRule: (channel: Channel) => Promise.resolve(rules[channel]),
          rule: () => Promise.reject(new Error('read per request')),
        } as unknown as ContactPolicy,
      );
  });

  describe('the AI answers', () => {
    it('is no case for a listed number', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered(JUST_WRITTEN);
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is no case while «Отвечать всем» is on', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.answerAll', true);
      const conversation = await unanswered(JUST_WRITTEN);
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is a case again once the AI will not answer it any more', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        conversationId: conversation.id,
        attention: 'late_message',
        since: ago(HOUR).toISOString(),
      });
    });

    it('is no case while a turn of the AI is still due', async () => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered({
        aiDueAt: ago(MINUTE),
        aiSeriesStartedAt: ago(2 * MINUTE),
      });
      await identify(conversation.customerId, [wa('phone', PHONE)]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    const turnOf = async (leaseUntil: Date) => {
      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);
      const conversation = await unanswered();
      await identify(conversation.customerId, [wa('phone', PHONE)]);
      await world.db.insert(aiTurns).values({
        conversationId: conversation.id,
        leaseUntil,
        restarts: 0,
      });
    };

    it('is no case while a turn of the AI is running', async () => {
      await turnOf(new Date(Date.now() + MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is a case when the worker of the turn is gone', async () => {
      await turnOf(ago(MINUTE));

      const { items } = await read();

      expect(items[0]).toMatchObject({ attention: 'late_message' });
    });

    it('leaves the queue when the AI is switched on', async () => {
      const conversation = await unanswered(JUST_WRITTEN);
      await identify(conversation.customerId, [wa('phone', PHONE)]);
      await expect(read()).resolves.toMatchObject({ total: 1 });

      await set('ai.enabled', true);
      await set('whatsapp.allowedNumbers', [PHONE]);

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('when it ends', () => {
    it('is no longer nobody’s when a manager takes the conversation', async () => {
      const conversation = await unanswered();

      const taken = await world.call('POST', `/conversations/${conversation.id}/takeover`);
      expect(taken.statusCode).toBe(200);

      const { items } = await read();
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        kind: 'customer_waiting',
        attention: null,
        assignedManager: { id: world.manager.manager.id },
      });
      await expect(read('', world.admin)).resolves.toMatchObject({ total: 0 });
    });

    it('ends when a manager answers', async () => {
      const conversation = await unanswered();

      await managerSaid(conversation.id, ago(MINUTE));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('ends when a manager who took it answers', async () => {
      const conversation = await unanswered();
      await world.call('POST', `/conversations/${conversation.id}/takeover`);

      // After the takeover (stage 10, part 57: a message of before it is no answer to the handover).
      await managerSaid(conversation.id, new Date());

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is no case for a closed conversation', async () => {
      await unanswered({ status: 'closed' });

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });

    it('is no case for an erased customer', async () => {
      const conversation = await unanswered();
      await world.db
        .update(customers)
        .set({ erasedAt: new Date() })
        .where(eq(customers.id, conversation.customerId));

      await expect(read()).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('with the other cases', () => {
    it('leaves a conversation marked for a manager to its mark', async () => {
      await unanswered({ attention: 'ai_failed', attentionAt: ago(2 * HOUR) });

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        attention: 'ai_failed',
        since: ago(2 * HOUR).toISOString(),
      });
    });

    it('is one case for a deal, from the longer wait of its conversations', async () => {
      const deal = await world.deal('discovery');
      await update(deal.conversation.id, {
        lastCustomerMessageAt: ago(HOUR),
        lastMessageAt: ago(HOUR),
      });
      await world.db.insert(conversations).values({
        customerId: deal.customerId,
        channel: 'instagram',
        mode: 'ai',
        lastCustomerMessageAt: ago(2 * HOUR),
        lastMessageAt: ago(2 * HOUR),
      });

      const { items, total } = await read();

      expect(total).toBe(1);
      expect(items[0]).toMatchObject({
        dealId: deal.id,
        attention: DISABLED,
        since: ago(2 * HOUR).toISOString(),
      });
    });

    it('is held by the holder of the customer', async () => {
      await unanswered({ assignedManagerId: world.manager.manager.id });

      await expect(read('', world.admin)).resolves.toMatchObject({ total: 0 });
      await expect(read('?scope=all', world.admin)).resolves.toMatchObject({ total: 1 });
      await expect(read()).resolves.toMatchObject({ total: 1 });
    });
  });
});
