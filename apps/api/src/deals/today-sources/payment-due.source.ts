import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { deals, leads } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { dealRowsQuery, fromDeals } from './today-rows.js';
import { TODAY_RANK, type TodayAudience, type TodayRow, type TodaySource } from './today-source.js';

const TODAY_IN_BISHKEK = sql`(now() at time zone 'Asia/Bishkek')::date`;

/** With a due date, the start of that day in Bishkek; without one, since the booking. */
const SINCE =
  sql<Date>`coalesce(${deals.paymentDueOn}::timestamp at time zone 'Asia/Bishkek', ${deals.stageChangedAt})`.mapWith(
    deals.stageChangedAt,
  );

export function paymentDueQuery(db: Db, audience: TodayAudience, limit: number, warnDays: number) {
  // `paid` on a booking: a deal reopened at «Бронь» whose payment is done is not waiting for one.
  const due = sql`${deals.stage} = 'booked' and (${deals.paymentDueOn} <= ${TODAY_IN_BISHKEK} + ${warnDays}::int or (${deals.paymentDueOn} is null and ${deals.stageChangedAt} <= now() - make_interval(days => ${warnDays}::int))) and not exists (select 1 from ${leads} where ${leads.dealId} = ${deals.id} and ${leads.status} = 'paid')`;
  return dealRowsQuery(db, audience, limit, due, SINCE);
}

/** A booking whose payment is close or overdue, or without a due date after the same days. */
@Injectable()
export class PaymentDueSource implements TodaySource {
  readonly kind = 'payment_due' as const;
  readonly rank = TODAY_RANK.payment_due;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  async items(audience: TodayAudience, limit: number): Promise<TodayRow[]> {
    const warnDays = await this.settings.get('crm.paymentWarnDays');
    return fromDeals(this.kind, await paymentDueQuery(this.db, audience, limit, warnDays));
  }
}
