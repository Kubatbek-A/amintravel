import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { DEAL_IS_OPEN, deals } from '../../db/schema.js';
import { dealRowsQuery, fromDeals, REMINDER_DUE } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

/** Since the start of the day of the reminder in Bishkek. */
const SINCE = sql<Date>`(${deals.reminderOn}::timestamp at time zone 'Asia/Bishkek')`.mapWith(
  deals.stageChangedAt,
);

/**
 * A reminder a manager set on an open deal (stage 10, part 46; task 3, item 7: «перезвонить»): from
 * its day in Bishkek until a manager clears it («Готово» — the reminder taken away).
 */
@Injectable()
export class ReminderSource implements TodaySource {
  readonly kind = 'reminder' as const;
  readonly rank = TODAY_RANK.reminder;

  constructor(@InjectDb() private readonly db: Db) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const due = sql`${DEAL_IS_OPEN} and ${REMINDER_DUE}`;
    return fromDeals(this.kind, await dealRowsQuery(this.db, audience, limit, due, SINCE));
  }
}
