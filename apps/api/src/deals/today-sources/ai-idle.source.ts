import { Injectable } from '@nestjs/common';
import { inArray, type SQL, sql } from 'drizzle-orm';
import { ContactPolicy, type ContactRule } from '../../conversations/contact-policy.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  type Channel,
  CHANNELS,
  conversations,
  customerIdentities,
  type IdentityKind,
} from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { conversationRowsQuery, fromConversations } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/** The AI's own conversation, without a mark, in which the customer spoke last. */
const UNANSWERED = sql`${conversations.status} = 'open' and ${conversations.mode} = 'ai' and ${conversations.attention} is null and ${conversations.lastMessageAt} = ${conversations.lastCustomerMessageAt}`;

const SINCE = sql<Date>`${conversations.lastCustomerMessageAt}`.mapWith(conversations.createdAt);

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

export function aiIdleQuery(db: Db, audience: TodayAudience, limit: number, state: AiIdleState) {
  const condition = state.enabled
    ? sql`${UNANSWERED} and (${sql.join(
        CHANNELS.map(
          (channel) =>
            sql`(${conversations.channel} = ${channel} and ${refused(channel, state.rules[channel])})`,
        ),
        sql` or `,
      )})`
    : UNANSWERED;
  return conversationRowsQuery(db, audience, limit, condition, SINCE);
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
    const [enabled, whatsapp, instagram] = await Promise.all([
      this.settings.get('ai.enabled'),
      this.policy.cachedRule('whatsapp'),
      this.policy.cachedRule('instagram'),
    ]);
    const rows = await aiIdleQuery(this.db, audience, limit, {
      enabled,
      rules: { whatsapp, instagram },
    });
    const attention = enabled ? 'ai_not_listed' : 'ai_disabled';
    return fromConversations(this.kind, rows).map((row) => ({ ...row, attention }));
  }
}
