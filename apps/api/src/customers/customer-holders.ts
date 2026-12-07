import {
  type CustomerHolderChange,
  type UnheldCustomer,
  type UnheldCustomersResponse,
  UNHELD_LEAD_MINUTES,
  UNHELD_MAX,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { asc, sql } from 'drizzle-orm';
import type pg from 'pg';
import { isWorkTime, workTimeBetween } from '../ai/work-hours.js';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { announce } from '../db/change-notifications.js';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { conversations, customers, DEAL_IS_OPEN, deals, leads } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { type HolderChange, setHolder, waitsForHolder } from './customer-holder.js';

/** A time a subquery gave, as the driver gave it. */
const dateOrNull = (value: string | Date | null): Date | null =>
  value === null ? null : new Date(value);

/** The oldest lead in work of the customer; null — none. */
const LEAD_SINCE = sql<Date | null>`(select min(${leads.createdAt}) from ${leads} where ${leads.customerId} = ${customers.id} and ${leads.status} in ('new', 'in_progress', 'booked'))`;
/** The oldest open conversation of a manager of the customer, when it changed to `human`. */
const HANDOFF_SINCE = sql<Date | null>`(select min(coalesce(${conversations.modeChangedAt}, ${conversations.createdAt})) from ${conversations} where ${conversations.customerId} = ${customers.id} and ${conversations.status} = 'open' and ${conversations.mode} = 'human')`;

/**
 * «Ответственный» of a customer (stage 10, part 57; task 10): its change from any section of the
 * panel and «Взять себе», and the list «Без ответственного» — the customers nobody holds who wait
 * for a manager, with how many of them wait with a lead longer than UNHELD_LEAD_MINUTES of the
 * hours of work (`business.workHours`, Bishkek). Errors carry no customer's data.
 */
@Injectable()
export class CustomerHolders {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  /** Sets the holder; the panels learn of it as of any change of the customer. */
  async change(
    customerId: string,
    body: CustomerHolderChange,
    managerId: string,
  ): Promise<HolderChange> {
    return withoutCustomerData('change the holder of a customer', () =>
      withTransaction(this.pool, async (tx) => {
        const done = await setHolder(tx, customerId, body.managerId, managerId, body.expected);
        if (done.outcome === 'changed') {
          await announce(tx, { type: 'customer.updated', customerId });
        }
        return done;
      }),
    );
  }

  async unheld(now: Date = new Date()): Promise<UnheldCustomersResponse> {
    const [rows, hours] = await Promise.all([
      withoutCustomerData('read the customers nobody holds', () =>
        this.db
          .select({
            id: customers.id,
            name: customers.name,
            manualName: customers.manualName,
            phone: customers.phone,
            contactName: customers.contactName,
            whatsappName: customers.whatsappName,
            avatarKey: customers.avatarKey,
            profileCheckedAt: customers.profileCheckedAt,
            leadSince: LEAD_SINCE.mapWith(dateOrNull),
            handoffSince: HANDOFF_SINCE.mapWith(dateOrNull),
            conversationId: sql<
              string | null
            >`(select ${conversations.id} from ${conversations} where ${conversations.customerId} = ${customers.id} order by ${conversations.lastMessageAt} desc nulls last limit 1)`,
            dealId: sql<
              string | null
            >`(select ${deals.id} from ${deals} where ${deals.customerId} = ${customers.id} and ${DEAL_IS_OPEN} limit 1)`,
          })
          .from(customers)
          .where(waitsForHolder())
          .orderBy(asc(customers.createdAt)),
      ),
      this.settings.get('business.workHours'),
    ]);
    const limit = UNHELD_LEAD_MINUTES * 60_000;
    const items = rows
      .map((row): UnheldCustomer => {
        const lead = row.leadSince;
        const since = lead ?? row.handoffSince ?? now;
        return {
          customer: {
            id: row.id,
            name: row.name,
            manualName: row.manualName,
            phone: row.phone,
            contactName: row.contactName,
            whatsappName: row.whatsappName,
            avatarUrl: avatarUrlOf(row.id, row.avatarKey, row.profileCheckedAt),
            erasedAt: null,
          },
          reason: lead === null ? 'handoff' : 'lead',
          since: since.toISOString(),
          conversationId: row.conversationId,
          dealId: row.dealId,
          // Counted in the hours of work only: a lead of the night is late from 10:15.
          overdue:
            lead !== null && isWorkTime(hours, now) && workTimeBetween(hours, lead, now) > limit,
        };
      })
      .sort((a, b) => a.since.localeCompare(b.since));
    return {
      customers: items.slice(0, UNHELD_MAX),
      count: items.length,
      overdue: items.filter((item) => item.overdue).length,
    };
  }
}
