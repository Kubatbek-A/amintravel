import { SETTINGS } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { holdOf } from '../channels/channel-watch.js';
import { MARKS_THE_CUSTOMER_LIFTS } from '../conversations/ai-turn-schedule.js';
import { channelAiOff } from '../conversations/channel-ai.js';
import { ContactPolicy, ruleAddresses } from '../conversations/contact-policy.js';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { addModeNote } from '../conversations/system-notes.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  type AccountId,
  aiRuns,
  aiTurns,
  attachments,
  type Channel,
  type ConversationAttention,
  conversations,
  customerIdentities,
  customers,
  messages,
  whatsappContacts,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { aiReplyQueue } from '../queue/queues.js';
import type { CustomerLanguage } from './ai-context.js';
import { AiRunLog, bishkekDayStart } from './ai-run-log.js';
import { lockDailyBudget, spentSince } from './daily-spend.js';

export { bishkekDayStart };

/**
 * How long a job holds a turn without renewing it. The job renews it with every refresh of
 * "typing…" (every 20 s, AiReplies): a turn whose job stopped answering — its worker gone — is free
 * a minute later, not after the job's five minutes.
 */
export const TURN_LEASE_MS = 60_000;
/** A job that finds the turn held while the customer waits looks again this much later (stage 4 plan). */
export const TURN_BUSY_WAIT_MS = 2_000;
/** A turn due within this much is taken now: the job came a moment early. */
const DUE_TOLERANCE_MS = 1_000;
/** While WAHA has not said whether the contact is preexisting, the turn looks again this much later. */
export const UNCHECKED_WAIT_MS = 60_000;
/** While WhatsApp restricts messages to new contacts, the turn of a new contact looks again this much later. */
export const RESTRICTED_WAIT_MS = 10 * 60_000;
/**
 * While a voice message of the series is fetched or transcribed, the turn looks again this much
 * later (stage 5, part 4), until `media.waitSeconds` after it was due.
 */
export const MEDIA_WAIT_STEP_MS = 2_000;
/** Failed turns in a row after which the conversation goes to a manager (spec, sections 7 and 10). */
export const AI_FAILURES_BEFORE_HANDOFF = SETTINGS['ai.failuresBeforeHandoff'].default;

/**
 * Why a turn does not start: `missing` — no such conversation; `not_ai` — a manager answers it;
 * `closed`; `attention` — it waits for a manager already; `disabled` — the AI is off; `not_listed` —
 * the contact is not on the allow-list; `no_message` — the customer wrote nothing to answer; `late`
 * — the customer's latest message is older than `whatsapp.maxReplyAgeMinutes`; `preexisting` — the
 * contact had a chat from before the connection; `no_key` — the worker has no key of the model;
 * `budget` — the AI spent its daily limit; `regular` — the AI does not answer the customer
 * (`customers.ai_off`, stage 10, part 20: marked after the turn was set) — the conversation goes to
 * the managers; `channel_down` — Instagram's account is not connected, or must be connected again
 * (stage 10, part 29): nothing the AI wrote would reach the customer; `not_customer` — the contact
 * is marked «Не клиент» (stage 10, part 106: meanwhile) — the conversation goes to the managers.
 */
export type SkipReason =
  | 'missing'
  | 'not_ai'
  | 'closed'
  | 'regular'
  | 'not_customer'
  | 'attention'
  | 'disabled'
  | 'not_listed'
  | 'no_message'
  | 'late'
  | 'preexisting'
  | 'no_key'
  | 'budget'
  | 'channel_down';

/**
 * Why a job puts itself off: `due` — the turn is due later (the silence); `busy` — another job holds
 * the turn; `unchecked` — WAHA has not said whether the contact is preexisting; `restricted` —
 * WhatsApp restricts messages to new contacts, and this one is new; `media` — a voice message or a
 * photo of the series is still fetched, transcribed or described (stage 5, parts 4 and 5).
 */
export type LaterReason = 'due' | 'busy' | 'unchecked' | 'restricted' | 'media';

/** What the job knows before it takes a turn: the settings of this moment and the worker's key. */
export interface TakeConditions {
  /** `ai.enabled`. */
  enabled: boolean;
  /** The worker has a key of the model (OPENAI_API_KEY). */
  keyed: boolean;
  /** `ai.dailyBudgetUsd`. */
  dailyBudgetUsd: number;
  /** `whatsapp.maxReplyAgeMinutes`: of WhatsApp (and of Instagram without the next). */
  maxReplyAgeMinutes: number;
  /**
   * `instagram.maxReplyAgeMinutes` (stage 9, part 3: Instagram's webhook comes late by up to an
   * hour); none — `maxReplyAgeMinutes`.
   */
  instagramMaxReplyAgeMinutes?: number;
  /**
   * How long a due turn waits for a voice message of its series still fetched or transcribed:
   * `media.waitSeconds` while `media.voiceEnabled` (stage 5, part 4); none or 0 — it never waits.
   */
  mediaWaitSeconds?: number;
  /**
   * The files it waits for: `audio` while `media.voiceEnabled`, `image` while `media.photoEnabled`
   * (stage 5, part 5); none — voice messages only.
   */
  mediaWaitTypes?: readonly ('audio' | 'image')[];
  /**
   * Instagram's account is not connected, or must be connected again (stage 10, part 29: the
   * gateway's `unavailable`): no turn of Instagram starts, its conversation waits for a manager.
   */
  instagramUnavailable?: boolean;
}

/** A turn a job holds. */
export interface TakenTurn {
  id: string;
  conversationId: string;
  channel: Channel;
  /** The number of the conversation (stage 10, part 54): its session shows "typing…" and "read". */
  account: AccountId;
  /** Where the reply may go (ContactPolicy.listedNumbers): whom "typing…" is shown to. */
  numbers: readonly string[];
  /** Times it started over because the customer wrote meanwhile (`pace.maxRestarts`). */
  restarts: number;
  /** When the job took it: "typing…" shows from then (message.send types only the rest). */
  startedAt: Date;
  /** Taken over from an earlier job (its lease ran out, or it was given back for a restart). */
  resumed: boolean;
}

export type TakeOutcome =
  | { kind: 'none' }
  | { kind: 'later'; at: Date; reason: LaterReason }
  | { kind: 'skipped'; reason: SkipReason }
  | { kind: 'taken'; turn: TakenTurn };

/** The reasons that leave the conversation waiting for a manager, and the mark of each. */
const ATTENTION_OF: Partial<Record<SkipReason, ConversationAttention>> = {
  late: 'late_message',
  preexisting: 'preexisting',
  no_key: 'ai_no_key',
  budget: 'ai_budget',
  channel_down: 'channel_down',
};

/** Whether a skip leaves the conversation waiting for a manager. */
export function marksForManager(reason: SkipReason): boolean {
  return ATTENTION_OF[reason] !== undefined;
}

/** The conversation as a turn reads it. */
interface TurnConversation {
  channel: Channel;
  customerId: string;
  mode: 'ai' | 'human';
  status: 'open' | 'closed';
  attention: ConversationAttention | null;
  preexisting: boolean;
  modeChangedAt: Date | null;
  aiDueAt: Date | null;
  aiSeriesStartedAt: Date | null;
}

type Gate =
  | { kind: 'go'; numbers: string[] }
  | { kind: 'later'; at: Date; reason: LaterReason }
  | { kind: 'skip'; reason: SkipReason };

/**
 * The AI's turns in the database (spec, section 7; stage 4, part 4): at most one turn of a
 * conversation runs at a time — its row of `ai_turns` is `running` (a partial unique index) under a
 * lease. Each operation is one short transaction, with no call to the model or a supplier, that
 * locks the conversation's row first (the order of every writer of it), then the turn's.
 *
 * `take` is what the job `ai.reply` does first. A job that comes before the turn is due, or finds
 * it held, puts itself off (a job of its own, `startAfter`: the worker never sleeps); one that finds
 * nothing due and no turn running is a repeat and does nothing; a turn whose lease ran out is taken
 * over (the turn before is `interrupted` with the passes it left running, the restarts go on).
 * A turn that must not start is not started: nothing is due any more, and where a manager must
 * answer instead the conversation is marked for one (`attention`). The endings check that the turn
 * is still `running`: one taken over by another job is never ended twice.
 */
@Injectable()
export class AiTurns {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly policy: ContactPolicy,
    private readonly queue: QueueService,
    private readonly runs: AiRunLog,
  ) {}

  /** The job takes the turn of the conversation, or learns why not now. */
  async take(
    conversationId: string,
    conditions: TakeConditions,
    now = new Date(),
  ): Promise<TakeOutcome> {
    return withoutCustomerData('take a turn of the AI', () =>
      withTransaction(this.pool, (tx) => this.#take(tx, conversationId, conditions, now)),
    );
  }

  async #take(
    tx: Tx,
    conversationId: string,
    conditions: TakeConditions,
    now: Date,
  ): Promise<TakeOutcome> {
    const [conversation] = await tx
      .select({
        channel: conversations.channel,
        account: conversations.account,
        customerId: conversations.customerId,
        mode: conversations.mode,
        status: conversations.status,
        attention: conversations.attention,
        preexisting: conversations.preexisting,
        modeChangedAt: conversations.modeChangedAt,
        aiDueAt: conversations.aiDueAt,
        aiSeriesStartedAt: conversations.aiSeriesStartedAt,
      })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .for('update');
    if (conversation === undefined) return { kind: 'skipped', reason: 'missing' };
    const [running] = await tx
      .select({ id: aiTurns.id, leaseUntil: aiTurns.leaseUntil, restarts: aiTurns.restarts })
      .from(aiTurns)
      .where(and(eq(aiTurns.conversationId, conversationId), eq(aiTurns.status, 'running')))
      .for('update');
    if (running !== undefined && running.leaseUntil.getTime() > now.getTime()) {
      // The customer waits for a turn after this one: soon. Nothing waits: the turn answers
      // itself, and this job looks again only when its lease would have run out.
      const at =
        conversation.aiDueAt === null
          ? running.leaseUntil.getTime() + TURN_BUSY_WAIT_MS
          : Math.max(now.getTime() + TURN_BUSY_WAIT_MS, conversation.aiDueAt.getTime());
      return this.#later(tx, conversationId, new Date(at), 'busy');
    }
    if (conversation.aiDueAt === null && running === undefined) return { kind: 'none' };
    if (
      conversation.aiDueAt !== null &&
      conversation.aiDueAt.getTime() - now.getTime() > DUE_TOLERANCE_MS
    ) {
      return this.#later(tx, conversationId, conversation.aiDueAt, 'due');
    }
    const gate = await this.#gate(tx, conversationId, conversation, conditions, now);
    if (gate.kind === 'later') return this.#later(tx, conversationId, gate.at, gate.reason);
    if (gate.kind === 'skip') {
      return this.#skip(tx, conversationId, running?.id, gate.reason);
    }
    const voiceAt = await this.#voiceWait(tx, conversationId, conversation, conditions, now);
    if (voiceAt !== null) return this.#later(tx, conversationId, voiceAt, 'media');

    await tx
      .update(conversations)
      .set({ aiDueAt: null, aiSeriesStartedAt: null })
      .where(eq(conversations.id, conversationId));
    await this.#consent(tx, conversationId, conversation.customerId);
    if (running !== undefined) await this.#close(tx, running.id, 'interrupted');
    const restarts = running?.restarts ?? 0;
    const [turn] = await tx
      .insert(aiTurns)
      .values({
        conversationId,
        leaseUntil: new Date(now.getTime() + TURN_LEASE_MS),
        restarts,
      })
      .returning({ id: aiTurns.id });
    return {
      kind: 'taken',
      turn: {
        id: turn!.id,
        conversationId,
        channel: conversation.channel,
        account: conversation.account,
        numbers: gate.numbers,
        restarts,
        startedAt: now,
        resumed: running !== undefined,
      },
    };
  }

  /** The conditions under which a turn does not start (stage 4 plan, section 3), cheapest first. */
  async #gate(
    tx: Tx,
    conversationId: string,
    conversation: TurnConversation,
    conditions: TakeConditions,
    now: Date,
  ): Promise<Gate> {
    if (conversation.mode !== 'ai') return { kind: 'skip', reason: 'not_ai' };
    if (conversation.status === 'closed') return { kind: 'skip', reason: 'closed' };
    // The AI does not answer the customer (stage 10, part 20), nor a contact marked «Не клиент»
    // (part 106), in any channel: marked meanwhile.
    const [customer] = await tx
      .select({ aiOff: customers.aiOff, notCustomer: customers.notCustomer })
      .from(customers)
      .where(eq(customers.id, conversation.customerId));
    if (customer !== undefined && customer.notCustomer !== null) {
      return { kind: 'skip', reason: 'not_customer' };
    }
    if (customer?.aiOff === true) return { kind: 'skip', reason: 'regular' };
    // «AI отвечает на этом номере» (stage 10, part 54) or «AI отвечает в Instagram» (part 85) off
    // in «Каналы»: switched off meanwhile.
    if ((await channelAiOff(tx, conversationId)) !== null) {
      return { kind: 'skip', reason: 'disabled' };
    }
    // A mark the customer's next message lifts (MARKS_THE_CUSTOMER_LIFTS: stage 9, part 3 — a
    // message that came late; stage 10, part 85 — the daily limit, no key, Instagram down): the
    // turn goes on and lifts it where its cause is checked and gone (#lift); where not, the skip
    // leaves it as it was (`coalesce`). Any other mark waits for a manager.
    const mark = conversation.attention;
    const lifts = mark !== null && MARKS_THE_CUSTOMER_LIFTS.includes(mark);
    if (mark !== null && !lifts) return { kind: 'skip', reason: 'attention' };
    if (!conditions.enabled) return { kind: 'skip', reason: 'disabled' };
    const identities = await tx
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.customerId, conversation.customerId),
          eq(customerIdentities.channel, conversation.channel),
        ),
      );
    // Through this transaction: not a second connection of the pool while this one is held.
    const rule = await this.policy.rule(conversation.channel, tx);
    const numbers = ruleAddresses(rule, identities);
    if (numbers.length === 0) return { kind: 'skip', reason: 'not_listed' };
    const [latest] = await tx
      .select({ occurredAt: messages.occurredAt })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.direction, 'in'),
          isNull(messages.deletedAt),
        ),
      )
      .orderBy(desc(messages.occurredAt), desc(messages.id))
      .limit(1);
    if (latest === undefined) return { kind: 'skip', reason: 'no_message' };
    // The moment the customer's latest message gets too old for the AI: a wait ends there at most.
    const maxAge =
      conversation.channel === 'instagram'
        ? (conditions.instagramMaxReplyAgeMinutes ?? conditions.maxReplyAgeMinutes)
        : conditions.maxReplyAgeMinutes;
    const lateAt = latest.occurredAt.getTime() + maxAge * 60_000;
    if (now.getTime() > lateAt) {
      return { kind: 'skip', reason: lifts ? 'attention' : 'late' };
    }
    // The customer wrote in time after the message that came late: the turn reads both, answers once.
    if (mark === 'late_message') await this.#lift(tx, conversationId, mark);
    const until = (wait: number) => new Date(Math.min(now.getTime() + wait, lateAt + 1_000));
    // While «Отвечать всем» is on (stage 6, part 5) whether the contact is preexisting was asked
    // when its first message came, before its conversation was made: a preexisting one began as a
    // manager's. The marks of `whatsapp_contacts` are those of the allowed numbers only.
    if (conversation.channel === 'whatsapp' && rule.kind === 'list') {
      const contacts = await tx
        .select({ preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(
          and(
            inArray(whatsappContacts.number, numbers),
            // The marks of the number of the conversation (stage 10, part 54).
            sql`${whatsappContacts.account} = (select c.account from conversations c where c.id = ${conversationId}::uuid)`,
          ),
        );
      // A manager gave the conversation to the AI (or it began as a manager's): theirs to decide.
      const handedByManager = conversation.preexisting || conversation.modeChangedAt !== null;
      if (!handedByManager && contacts.some((contact) => contact.preexisting === true)) {
        return { kind: 'skip', reason: 'preexisting' };
      }
      if (
        !handedByManager &&
        (contacts.length < numbers.length ||
          contacts.some((contact) => contact.preexisting === null))
      ) {
        return { kind: 'later', at: until(UNCHECKED_WAIT_MS), reason: 'unchecked' };
      }
    }
    if (conversation.channel === 'whatsapp') {
      // A session that does not work holds the reply, as a manager's: the turn goes on.
      if ((await holdOf(tx, conversation.channel, conversationId, now)) === 'restriction') {
        return { kind: 'later', at: until(RESTRICTED_WAIT_MS), reason: 'restricted' };
      }
    }
    // Instagram's account is down (stage 10, part 29): a manager answers, as without a key.
    if (conversation.channel === 'instagram' && conditions.instagramUnavailable === true) {
      return { kind: 'skip', reason: 'channel_down' };
    }
    if (mark === 'channel_down') await this.#lift(tx, conversationId, mark);
    if (!conditions.keyed) return { kind: 'skip', reason: 'no_key' };
    if (mark === 'ai_no_key') await this.#lift(tx, conversationId, mark);
    // One reader of the spending at a time — the takes and the transcriptions (stage 5, part 4): two
    // never both find the last cents free. The turns and the transcriptions spend one limit.
    await lockDailyBudget(tx);
    if ((await spentSince(tx, bishkekDayStart(now))) >= conditions.dailyBudgetUsd) {
      return { kind: 'skip', reason: 'budget' };
    }
    // The limit of today (by Bishkek) is free: the limit of the day it was spent is over.
    if (mark === 'ai_budget') await this.#lift(tx, conversationId, mark);
    return { kind: 'go', numbers };
  }

  /**
   * The cause of a mark the customer's message lifts (MARKS_THE_CUSTOMER_LIFTS) is gone: the
   * conversation no longer waits for a manager. In the take's transaction.
   */
  async #lift(tx: Tx, conversationId: string, mark: ConversationAttention): Promise<void> {
    await tx
      .update(conversations)
      .set({ attention: null, attentionAt: null })
      .where(and(eq(conversations.id, conversationId), eq(conversations.attention, mark)));
  }

  /**
   * A voice message of the series still fetched or transcribed (stage 5, part 4), or a photo still
   * fetched or described (part 5; `mediaWaitTypes`): the turn waits for its text — it looks again
   * every MEDIA_WAIT_STEP_MS, never past `mediaWaitSeconds` after it was due; then it answers
   * without it. A message before the series, or whose transcription or description ended (done, or
   * without a text and its reason), is not waited for. One read by the conversation's index, in the
   * take's transaction. The time to look again; null — the turn goes now.
   */
  async #voiceWait(
    tx: Tx,
    conversationId: string,
    conversation: TurnConversation,
    conditions: TakeConditions,
    now: Date,
  ): Promise<Date | null> {
    const seconds = conditions.mediaWaitSeconds ?? 0;
    const types = conditions.mediaWaitTypes ?? ['audio'];
    if (
      seconds <= 0 ||
      types.length === 0 ||
      conversation.aiDueAt === null ||
      conversation.aiSeriesStartedAt === null
    ) {
      return null;
    }
    const until = conversation.aiDueAt.getTime() + seconds * 1_000;
    if (until - now.getTime() <= DUE_TOLERANCE_MS) return null;
    const [waiting] = await tx
      .select({ id: attachments.id })
      .from(attachments)
      .innerJoin(messages, eq(messages.id, attachments.messageId))
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.direction, 'in'),
          inArray(messages.type, [...types]),
          isNull(messages.deletedAt),
          gte(messages.createdAt, conversation.aiSeriesStartedAt),
          or(
            eq(attachments.status, 'pending'),
            eq(attachments.extractStatus, 'pending'),
            and(eq(attachments.status, 'stored'), isNull(attachments.extractStatus)),
          ),
        ),
      )
      .limit(1);
    if (waiting === undefined) return null;
    return new Date(Math.min(now.getTime() + MEDIA_WAIT_STEP_MS, until));
  }

  /** The job looks again at `at`: its own job of the queue, in this transaction. */
  async #later(
    tx: Tx,
    conversationId: string,
    at: Date,
    reason: LaterReason,
  ): Promise<TakeOutcome> {
    await this.#queueAt(tx, conversationId, at);
    return { kind: 'later', at, reason };
  }

  /** The turn does not start: nothing is due, a turn left running ends, a manager may be called. */
  async #skip(
    tx: Tx,
    conversationId: string,
    runningId: string | undefined,
    reason: SkipReason,
  ): Promise<TakeOutcome> {
    const attention = ATTENTION_OF[reason];
    await tx
      .update(conversations)
      .set({
        aiDueAt: null,
        aiSeriesStartedAt: null,
        ...(attention === undefined
          ? {}
          : {
              attention: sql`coalesce(${conversations.attention}, ${attention})`,
              attentionAt: sql`coalesce(${conversations.attentionAt}, now())`,
            }),
      })
      .where(eq(conversations.id, conversationId));
    if (runningId !== undefined) await this.#close(tx, runningId, 'done');
    // The customer the AI does not answer (stage 10, part 20): their conversation is the managers'.
    if (reason === 'regular' && (await handToManagers(tx, conversationId, null))) {
      await addModeNote(tx, conversationId, { reason: 'ai_off', managerId: null });
    }
    // A contact marked «Не клиент» (stage 10, part 106): the same, with a note of its own.
    if (reason === 'not_customer' && (await handToManagers(tx, conversationId, null))) {
      await addModeNote(tx, conversationId, { reason: 'not_customer', managerId: null });
    }
    return { kind: 'skipped', reason };
  }

  /**
   * The customer agreed to the processing of their data by writing on after a reply of the AI
   * (spec, section 7 «Правила»: the first reply says what the data is for): noted once.
   */
  async #consent(tx: Tx, conversationId: string, customerId: string): Promise<void> {
    await tx
      .update(customers)
      .set({ consentAt: sql`now()` })
      .where(
        and(
          eq(customers.id, customerId),
          isNull(customers.consentAt),
          sql`exists (
            select 1 from ${messages} r
            where r.conversation_id = ${conversationId}::uuid and r.author = 'ai'
              and r.status in ('sent', 'delivered', 'read')
              and r.occurred_at < (
                select max(c.occurred_at) from ${messages} c
                where c.conversation_id = ${conversationId}::uuid and c.direction = 'in'
              )
          )`,
        ),
      );
  }

  /**
   * The conversation waits for a manager: marked `attention` unless it is marked already (the
   * budget ran out in the middle of a turn: AiTurnError `budget`).
   */
  async markForManager(conversationId: string, attention: ConversationAttention): Promise<void> {
    await withoutCustomerData('mark a conversation for a manager', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .update(conversations)
          .set({
            attention: sql`coalesce(${conversations.attention}, ${attention})`,
            attentionAt: sql`coalesce(${conversations.attentionAt}, now())`,
          })
          .where(eq(conversations.id, conversationId));
      }),
    );
  }

  /** Ends a turn left `running` by another job, with the passes it left running. */
  async #close(tx: Tx, turnId: string, status: 'done' | 'interrupted'): Promise<void> {
    await tx
      .update(aiTurns)
      .set({ status, finishedAt: sql`now()` })
      .where(and(eq(aiTurns.id, turnId), eq(aiTurns.status, 'running')));
    await tx
      .update(aiRuns)
      .set({ status: 'interrupted', finishedAt: sql`now()` })
      .where(and(eq(aiRuns.turnId, turnId), eq(aiRuns.status, 'running')));
  }

  /** The job `ai.reply` of the conversation at `at` (one waiting per conversation). */
  async #queueAt(tx: Tx, conversationId: string, at: Date): Promise<void> {
    await this.queue.enqueue(
      aiReplyQueue,
      { conversationId },
      { tx, singletonKey: conversationId, startAfter: at },
    );
  }

  /**
   * Renews the lease of a turn the job holds; false when the turn is no longer running. A turn
   * whose conversation a manager took or closed meanwhile ends (`done`) instead of being renewed:
   * its pass would only spend and show "typing…" on the owner's number.
   */
  async renew(turnId: string, now = new Date()): Promise<boolean> {
    return withoutCustomerData('renew a turn of the AI', () =>
      withTransaction(this.pool, async (tx) => {
        const renewed = await tx
          .update(aiTurns)
          .set({ leaseUntil: new Date(now.getTime() + TURN_LEASE_MS) })
          .where(
            and(
              eq(aiTurns.id, turnId),
              eq(aiTurns.status, 'running'),
              sql`exists (select 1 from ${conversations} c where c.id = ${aiTurns.conversationId} and c.mode = 'ai' and c.status = 'open')`,
            ),
          )
          .returning({ id: aiTurns.id });
        if (renewed.length > 0) return true;
        await tx
          .update(aiTurns)
          .set({ status: 'done', finishedAt: sql`now()` })
          .where(and(eq(aiTurns.id, turnId), eq(aiTurns.status, 'running')));
        return false;
      }),
    );
  }

  /**
   * The turn replied, in the transaction that queues its reply (OutgoingMessages, which holds the
   * conversation's row): `done`, the failures in a row are over, the customer's language is kept.
   * `answered`: the customer's latest message the reply answers, when it does. False when the turn
   * is no longer running (another job took it over): the caller rolls back.
   */
  async finishIn(
    tx: Tx,
    turn: Pick<TakenTurn, 'id' | 'conversationId'>,
    language: CustomerLanguage | null,
    answered: string | null = null,
  ): Promise<boolean> {
    const done = await tx
      .update(aiTurns)
      .set({ status: 'done', finishedAt: sql`now()` })
      .where(and(eq(aiTurns.id, turn.id), eq(aiTurns.status, 'running')))
      .returning({ id: aiTurns.id });
    if (done.length === 0) return false;
    if (answered !== null) {
      // The reply answers the customer's latest message: a series that began no later than that
      // message was stored is answered too (it came after the take, before the pass read the
      // history). A later edit keeps its due time: its series began after the message.
      await tx
        .update(conversations)
        .set({ aiDueAt: null, aiSeriesStartedAt: null })
        .where(
          and(
            eq(conversations.id, turn.conversationId),
            sql`${conversations.aiSeriesStartedAt} <= (select m.created_at from ${messages} m where m.id = ${answered}::uuid)`,
          ),
        );
    }
    await tx
      .update(conversations)
      .set({ aiFailures: 0 })
      .where(and(eq(conversations.id, turn.conversationId), sql`${conversations.aiFailures} <> 0`));
    if (language !== null) {
      await tx
        .update(customers)
        .set({ language })
        .where(
          and(
            sql`${customers.id} = (select c.customer_id from ${conversations} c where c.id = ${turn.conversationId}::uuid)`,
            sql`${customers.language} is distinct from ${language}`,
          ),
        );
    }
    return true;
  }

  /**
   * The customer wrote while the turn ran (spec, section 7): its pass is `superseded`, the lease is
   * given back and one restart more is counted; the job of the new message takes the turn over once
   * it is due. False when the turn is no longer running.
   */
  async restart(turn: Pick<TakenTurn, 'id' | 'conversationId'>, runId: string): Promise<boolean> {
    return withoutCustomerData('restart a turn of the AI', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .select({ id: conversations.id })
          .from(conversations)
          .where(eq(conversations.id, turn.conversationId))
          .for('update');
        const given = await tx
          .update(aiTurns)
          .set({ leaseUntil: sql`now()`, restarts: sql`${aiTurns.restarts} + 1` })
          .where(and(eq(aiTurns.id, turn.id), eq(aiTurns.status, 'running')))
          .returning({ id: aiTurns.id });
        if (given.length === 0) return false;
        await this.runs.finish(tx, runId, 'superseded', null);
        // Due now, unless the customer's new message set a later time: the turn comes back also when
        // no new message queued a job (the customer deleted the message the pass answered).
        await this.#dueAgain(tx, turn.conversationId, new Date());
        return true;
      }),
    );
  }

  /**
   * The turn ends without a reply: `done` (nothing to answer any more) or `interrupted` (the worker
   * stops, OpenAI asks to wait). With `retryAt` the turn is due again then — or later, if the
   * customer's new message set a later time — and its job is queued. False when the turn is no
   * longer running.
   */
  async end(
    turn: Pick<TakenTurn, 'id' | 'conversationId'>,
    status: 'done' | 'interrupted',
    retryAt?: Date,
  ): Promise<boolean> {
    return withoutCustomerData('end a turn of the AI', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .select({ id: conversations.id })
          .from(conversations)
          .where(eq(conversations.id, turn.conversationId))
          .for('update');
        const ended = await tx
          .update(aiTurns)
          .set({ status, finishedAt: sql`now()` })
          .where(and(eq(aiTurns.id, turn.id), eq(aiTurns.status, 'running')))
          .returning({ id: aiTurns.id });
        if (ended.length === 0) return false;
        if (retryAt !== undefined) await this.#dueAgain(tx, turn.conversationId, retryAt);
        return true;
      }),
    );
  }

  /**
   * The turn failed (spec, sections 7, 10 and 11): `failed`, and one failure more in a row. Below
   * `failuresBeforeHandoff` (`ai.failuresBeforeHandoff`; none — AI_FAILURES_BEFORE_HANDOFF), with
   * `retryAt`, it is due again then, with its job; the caller hands
   * the conversation to a manager otherwise. The failures in a row now; null when the turn is no
   * longer running.
   */
  async fail(
    turn: Pick<TakenTurn, 'id' | 'conversationId'>,
    retryAt: Date | null,
    failuresBeforeHandoff: number = AI_FAILURES_BEFORE_HANDOFF,
  ): Promise<number | null> {
    return withoutCustomerData('fail a turn of the AI', () =>
      withTransaction(this.pool, async (tx) => {
        await tx
          .select({ id: conversations.id })
          .from(conversations)
          .where(eq(conversations.id, turn.conversationId))
          .for('update');
        const failed = await tx
          .update(aiTurns)
          .set({ status: 'failed', finishedAt: sql`now()` })
          .where(and(eq(aiTurns.id, turn.id), eq(aiTurns.status, 'running')))
          .returning({ id: aiTurns.id });
        if (failed.length === 0) return null;
        const [counted] = await tx
          .update(conversations)
          .set({ aiFailures: sql`${conversations.aiFailures} + 1` })
          .where(eq(conversations.id, turn.conversationId))
          .returning({ failures: conversations.aiFailures });
        if (counted === undefined) return null;
        if (retryAt !== null && counted.failures < failuresBeforeHandoff) {
          await this.#dueAgain(tx, turn.conversationId, retryAt);
        }
        return counted.failures;
      }),
    );
  }

  /**
   * In the transaction that queues the AI's last reply after its failures (OutgoingMessages, with
   * `handoff`): the failures in a row are over and nothing is due.
   */
  async handedOverIn(tx: Tx, conversationId: string): Promise<void> {
    await tx
      .update(conversations)
      .set({ aiFailures: 0, aiDueAt: null, aiSeriesStartedAt: null })
      .where(eq(conversations.id, conversationId));
  }

  /** The turn is due again at `at` at the earliest, with its job; the conversation's row is locked. */
  async #dueAgain(tx: Tx, conversationId: string, at: Date): Promise<void> {
    const [row] = await tx
      .update(conversations)
      .set({
        aiDueAt: sql`greatest(${conversations.aiDueAt}, ${at.toISOString()}::timestamptz)`,
        aiSeriesStartedAt: sql`coalesce(${conversations.aiSeriesStartedAt}, now())`,
      })
      .where(eq(conversations.id, conversationId))
      .returning({ dueAt: conversations.aiDueAt });
    if (row?.dueAt != null) await this.#queueAt(tx, conversationId, row.dueAt);
  }
}
