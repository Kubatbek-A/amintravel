import {
  CUSTOMERS_PAGE_SIZE,
  type CustomerListItem,
  type CustomersQuery,
  type CustomersResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { customers, DEAL_IS_OPEN, deals, managers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { contains } from './customer-search.js';

/**
 * The latest contact of a customer: their latest message in any channel; when they never wrote
 * (a customer a manager added), the moment they were added.
 */
export const LAST_CONTACT = sql<Date>`coalesce((select max(v.last_customer_message_at) from conversations v where v.customer_id = ${customers.id}), ${customers.createdAt})`;

/** The Instagram username: the one a manager wrote, else the one the channel gave. */
const INSTAGRAM = sql<
  string | null
>`coalesce(${customers.instagram}, (select i.external_id from customer_identities i where i.customer_id = ${customers.id} and i.channel = 'instagram' and i.kind = 'instagram_username' order by i.created_at limit 1))`;

const TAGS = sql<
  string[]
>`array(select t.tag from customer_tags t where t.customer_id = ${customers.id} order by t.tag)`;

/**
 * The customers a search of the list names (stage 10, part 46): only digits, as a number is written
 * — by any number of the customer (the stored one and those the channels gave); anything else — by
 * the names, the Instagram username and the tags.
 */
export function customerListSearch(q: string): SQL {
  const digits = q.replace(/[\s()+.-]/g, '');
  if (/^\d+$/.test(digits)) {
    // A local number (`0555 123 456`) is the stored one without the country code and its 0.
    const pattern = contains(digits.replace(/^0+(?=\d)/, ''));
    return sql`(${customers.phone} like ${pattern} or array_to_string(${customers.extraPhones}, ',') like ${pattern} or exists (select 1 from customer_identities i where i.customer_id = ${customers.id} and i.kind = 'phone' and i.external_id like ${pattern}))`;
  }
  const pattern = contains(q.replace(/^@/, ''));
  return sql`(${customers.name} ilike ${pattern} or ${customers.manualName} ilike ${pattern} or ${customers.contactName} ilike ${pattern} or ${customers.whatsappName} ilike ${pattern} or ${customers.instagram} ilike ${pattern} or exists (select 1 from customer_identities i where i.customer_id = ${customers.id} and i.kind = 'instagram_username' and i.external_id ilike ${pattern}) or exists (select 1 from customer_tags t where t.customer_id = ${customers.id} and t.tag ilike ${pattern}))`;
}

/**
 * The list of the «Клиенты» section (stage 10, part 46): every customer who is not erased, the
 * latest contact first, page by page by a cursor of that time and the id. The open deal is one at
 * most (`deals_open_customer_key`). Errors carry no customer's data.
 */
@Injectable()
export class CustomersList {
  constructor(@InjectDb() private readonly db: Db) {}

  async list(query: CustomersQuery): Promise<CustomersResponse> {
    const rows = await withoutCustomerData('read the customers', () =>
      rowsOf(
        this.db,
        and(
          isNull(customers.erasedAt),
          // «Не клиент» (stage 10, part 106): no customer of the list, nor of «Новая сделка».
          isNull(customers.notCustomer),
          query.archived === 'yes' ? isNotNull(customers.archivedAt) : isNull(customers.archivedAt),
          query.q === undefined ? undefined : customerListSearch(query.q),
          query.source === undefined ? undefined : eq(customers.source, query.source),
          query.tag === undefined
            ? undefined
            : sql`exists (select 1 from customer_tags t where t.customer_id = ${customers.id} and t.tag = ${query.tag})`,
          query.manager === undefined
            ? undefined
            : query.manager === 'none'
              ? isNull(customers.managerId)
              : eq(customers.managerId, query.manager),
          query.openDeal === 'yes' ? sql`${deals.id} is not null` : undefined,
          query.openDeal === 'no' ? sql`${deals.id} is null` : undefined,
          query.before === undefined
            ? undefined
            : olderThan(LAST_CONTACT, customers.id, readTimeCursor(query.before)),
        ),
        // One more than a page: whether a next page exists, without counting.
        CUSTOMERS_PAGE_SIZE + 1,
      ),
    );
    const page = rows.slice(0, CUSTOMERS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      customers: page.map(itemOf),
      nextBefore:
        rows.length > CUSTOMERS_PAGE_SIZE && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.customer.id })
          : null,
    };
  }

  /** One customer as the list shows them; undefined when there is none. */
  async one(id: string): Promise<CustomerListItem | undefined> {
    const [row] = await withoutCustomerData('read a customer', () =>
      rowsOf(this.db, eq(customers.id, id), 1),
    );
    return row === undefined ? undefined : itemOf(row);
  }
}

/** The customers with what the list shows, the latest contact first. */
function rowsOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select({
      customer: {
        id: customers.id,
        name: customers.name,
        manualName: customers.manualName,
        phone: customers.phone,
        contactName: customers.contactName,
        whatsappName: customers.whatsappName,
        avatarKey: customers.avatarKey,
        profileCheckedAt: customers.profileCheckedAt,
        erasedAt: customers.erasedAt,
      },
      instagram: INSTAGRAM,
      source: customers.source,
      tags: TAGS,
      lastContactMs: sql<number>`floor(extract(epoch from ${LAST_CONTACT}) * 1000)::float8`,
      cursorMicros: microsOf(LAST_CONTACT),
      dealId: deals.id,
      dealStage: deals.stage,
      managerId: managers.id,
      managerName: managers.name,
      archivedAt: customers.archivedAt,
      createdAt: customers.createdAt,
    })
    .from(customers)
    .leftJoin(deals, and(eq(deals.customerId, customers.id), DEAL_IS_OPEN))
    .leftJoin(managers, eq(managers.id, customers.managerId))
    .where(where)
    .orderBy(desc(LAST_CONTACT), desc(customers.id))
    .limit(limit);
}

type Row = Awaited<ReturnType<typeof rowsOf>>[number];

function itemOf(row: Row): CustomerListItem {
  const { customer } = row;
  return {
    customer: {
      id: customer.id,
      name: customer.name,
      manualName: customer.manualName,
      phone: customer.phone,
      contactName: customer.contactName,
      whatsappName: customer.whatsappName,
      avatarUrl: avatarUrlOf(customer.id, customer.avatarKey, customer.profileCheckedAt),
      erasedAt: customer.erasedAt?.toISOString() ?? null,
    },
    instagram: row.instagram,
    source: row.source,
    tags: row.tags,
    lastContactAt: new Date(row.lastContactMs).toISOString(),
    assignedManager:
      row.managerId === null || row.managerName === null
        ? null
        : { id: row.managerId, name: row.managerName },
    openDeal:
      row.dealId === null || row.dealStage === null
        ? null
        : {
            id: row.dealId,
            stage: row.dealStage,
            assignedManager:
              row.managerId === null || row.managerName === null
                ? null
                : { id: row.managerId, name: row.managerName },
          },
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
