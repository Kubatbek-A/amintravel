import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { conversations, DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { dealRowsQuery, fromDeals } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/** The latest move of a deal (section 6): its stage, a manager, or a message of its conversation. */
const MOVED_AT =
  sql<Date>`greatest(${deals.stageChangedAt}, ${deals.touchedAt}, ${conversations.lastMessageAt})`.mapWith(
    deals.stageChangedAt,
  );

/**
 * No open follow-up of the customer is ahead (stage 10, part 107 — «отметка — это план»): a deal
 * waits for its day; on the day the follow-up is a case of its own.
 */
const NO_PLAN = sql`not exists (select 1 from follow_ups f where f.customer_id = ${deals.customerId} and f.done_at is null and f.due_on > (now() at time zone 'Asia/Bishkek')::date)`;

export function dealStuckQuery(
  db: Db,
  audience: TodayAudience,
  limit: number,
  days: { readonly early: number; readonly late: number },
) {
  const threshold = sql`case when ${deals.stage} in ('lead', 'booked') then ${days.late}::int else ${days.early}::int end`;
  const stuck = sql`${DEAL_IS_OPEN} and ${deals.stage} not in ('paid', 'in_trip') and ${MOVED_AT} <= now() - make_interval(days => ${threshold}) and ${NO_PLAN}`;
  return dealRowsQuery(db, audience, limit, stuck, MOVED_AT);
}

/** An open deal, except the paid ones, without a move past the threshold of its stage. */
@Injectable()
export class DealStuckSource implements TodaySource {
  readonly kind = 'deal_stuck' as const;
  readonly rank = TODAY_RANK.deal_stuck;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const [early, late] = await Promise.all([
      this.settings.get('crm.stuckDaysEarly'),
      this.settings.get('crm.stuckDaysLate'),
    ]);
    return fromDeals(this.kind, await dealStuckQuery(this.db, audience, limit, { early, late }));
  }
}
