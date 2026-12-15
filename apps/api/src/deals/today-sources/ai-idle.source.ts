import type { TodayCause } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { inArray, type SQL, sql } from 'drizzle-orm';
import { ContactPolicy, type ContactRule } from '../../conversations/contact-policy.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  aiTurns,
  type Channel,
  CHANNELS,
  conversations,
  customerIdentities,
  type IdentityKind,
} from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { conversationRowsQuery, fromConversations, WAITS_SINCE } from './today-rows.js';
import {
  CASE_WINDOW_DAYS,
  TODAY_RANK,
  type TodayAudience,
  type TodayRow,
  type TodaySource,
} from './today-source.js';

/**
 * How long a case of this source lives after the customer's last word. Past it, an open deal (not
 * `paid` or `in_trip`) is `deal_stuck` from `crm.stuckDaysEarly` (5 days by default) on; a customer
 * without such a deal stays only unread in «Диалоги». Without the window, a word left unanswered in
 * any earlier spell of the AI being off comes back on top of the queue the next time it is off.
 * Stage 10, part 103: the window of every case of a conversation.
 */
export const AI_IDLE_WINDOW_DAYS = CASE_WINDOW_DAYS;

/** The AI's own conversation, without a mark, in which the customer spoke last, within the window. */
const UNANSWERED = sql`${conversations.status} = 'open' and ${conversations.mode} = 'ai' and ${conversations.attention} is null and ${conversations.lastMessageAt} = ${conversations.lastCustomerMessageAt} and ${conversations.lastCustomerMessageAt} > now() - make_interval(days => ${AI_IDLE_WINDOW_DAYS}::int)`;

/** Since the first word after the last reply (stage 10, part 103). */
const SINCE = sql<Date>`${WAITS_SINCE}`.mapWith(conversations.createdAt);

const CAUSE = { cause: sql<TodayCause>`'ai_idle'` };

/**
 * The contact of the conversation is refused by the rule: the branches of `ruleAddresses` in SQL, as
 * the queue has to filter before its limit. The test `today-ai-idle.int-spec` holds the two together,
 * rule by rule. Only the identities of the channel of the conversation count, as in the turn.
 * `in (select …)`, not a correlated `exists`: the planner hashes it once, while `exists` is costed
 * per row and pushes the query over the threshold of JIT (+20 ms for nothing on the section 12 set).
 */
function refused(channel: Channel, rule: ContactRule): SQL {
  const has = (kind: IdentityKind, externalIds?: readonly string[]) => {
    const only =
      externalIds === undefined
        ? sql``
        : sql` and ${inArray(customerIdentities.externalId, [...externalIds])}`;
    return sql`${conversations.customerId} in (select ${customerIdentities.customerId} from ${customerIdentities} where ${customerIdentities.channel} = ${channel} and ${customerIdentities.kind} = ${kind}${only})`;
  };
  switch (rule.kind) {
    case 'list':
      return sql`not ${has('phone', rule.numbers)}`;
    case 'all':
      return sql`(${has('phone', rule.excluded)} or not (${has('phone')} or ${has('lid')}))`;
    case 'usernames':
      return sql`not (${has('instagram_username', rule.usernames)} and ${has('instagram')})`;
    case 'everyone':
      return sql`not ${has('instagram')}`;
  }
}

/** What the AI would decide right now: whether it is on, and the rule of each channel. */
export interface AiIdleState {
  readonly enabled: boolean;
  readonly rules: Readonly<Record<Channel, ContactRule>>;
}

function refusedByRules(rules: AiIdleState['rules']): SQL {
  return sql`(${sql.join(
    CHANNELS.map(
      (channel) =>
        sql`(${conversations.channel} = ${channel} and ${refused(channel, rules[channel])})`,
    ),
    sql` or `,
  )})`;
}

export function aiIdleQuery(db: Db, audience: TodayAudience, limit: number, state: AiIdleState) {
  const condition = state.enabled
    ? sql`${UNANSWERED} and ${refusedByRules(state.rules)}`
    : UNANSWERED;
  return conversationRowsQuery(db, audience, limit, condition, SINCE, CAUSE);
}

/** A turn under a live lease: the AI is answering. A lease run out is a worker gone, and counts for nothing. */
const TURN_RUNNING = sql`${conversations.id} in (select ${aiTurns.conversationId} from ${aiTurns} where ${aiTurns.status} = 'running' and ${aiTurns.leaseUntil} > now())`;

/**
 * The AI is on and the contact admitted, but nothing is due and the customer's last word is past
 * `whatsapp.maxReplyAgeMinutes` (Instagram's — `instagram.maxReplyAgeMinutes`): the AI will not answer it (`#gate`: `late`), and only a new message
 * would bring a turn — the word that came while the AI was off, say. Not "this moment's" rule: a
 * turn still due (`ai_due_at`) is the worker's to answer or to mark.
 */
export function aiMissedQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  rules: AiIdleState['rules'],
  maxReplyAgeMinutes: number,
  /** `instagram.maxReplyAgeMinutes` (stage 9, part 3); none — `maxReplyAgeMinutes`. */
  instagramMaxReplyAgeMinutes: number = maxReplyAgeMinutes,
) {
  const condition = sql`${UNANSWERED} and not ${refusedByRules(rules)} and ${conversations.aiDueAt} is null and not ${TURN_RUNNING} and ${conversations.lastCustomerMessageAt} < now() - make_interval(mins => (case when ${conversations.channel} = 'instagram' then ${instagramMaxReplyAgeMinutes} else ${maxReplyAgeMinutes} end)::int)`;
  return conversationRowsQuery(db, audience, limit, condition, SINCE, CAUSE);
}

/**
 * The customer spoke last and the AI will not answer: it is off, or the rule of the channel refuses
 * the contact. A skipped turn leaves no mark there (`ai-turns.ts`), so the case comes from the state
 * of the moment, not a stored mark; `disabled` is decided before the rule, as in the turn. The
 * settings come from the cache, as the webhook's do: one read for all the requests of a period.
 */
@Injectable()
export class AiIdleSource implements TodaySource {
  readonly kind = 'customer_waiting' as const;
  readonly rank = TODAY_RANK.customer_waiting;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly policy: ContactPolicy,
  ) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const [enabled, maxReplyAgeMinutes, instagramMaxReplyAgeMinutes, whatsapp, instagram] =
      await Promise.all([
        this.settings.get('ai.enabled'),
        this.settings.get('whatsapp.maxReplyAgeMinutes'),
        this.settings.get('instagram.maxReplyAgeMinutes'),
        this.policy.cachedRule('whatsapp'),
        this.policy.cachedRule('instagram'),
      ]);
    const rules = { whatsapp, instagram };
    const [idle, missed] = await Promise.all([
      aiIdleQuery(this.db, audience, limit, { enabled, rules }),
      enabled
        ? aiMissedQuery(
            this.db,
            audience,
            limit,
            rules,
            maxReplyAgeMinutes,
            instagramMaxReplyAgeMinutes,
          )
        : [],
    ]);
    const attention: TodayRow['attention'] = enabled ? 'ai_not_listed' : 'ai_disabled';
    return [
      ...fromConversations(this.kind, idle).map((row) => ({ ...row, attention })),
      ...fromConversations(this.kind, missed).map((row) => ({
        ...row,
        attention: 'late_message' as const,
      })),
    ];
  }
}
