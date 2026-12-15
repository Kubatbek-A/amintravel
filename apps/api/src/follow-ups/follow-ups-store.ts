import {
  daysBetween,
  FOLLOW_UP_DAYS_MAX,
  type FollowUpBulkAction,
  type FollowUpBulkResponse,
  type FollowUpCreate,
  type FollowUpManagerOutcome,
  type FollowUpUpdate,
  followUpToday,
  shiftDay,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, getTableColumns, sql } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  customers,
  DEAL_IS_OPEN,
  deals,
  followUpEvents,
  followUps,
  managers,
} from '../db/schema.js';
import type { FollowUpRefusal } from './follow-up-refusals.js';
import { type Actor, mayChange, mayDelete } from './follow-up-rights.js';

/** A day a manager sets: today in Bishkek or later, at most FOLLOW_UP_DAYS_MAX ahead. */
export function dayAllowed(dueOn: string, today: string): boolean {
  return dueOn >= today && daysBetween(today, dueOn) <= FOLLOW_UP_DAYS_MAX;
}

/** The open deal of a customer; null — none. */
export async function openDealOf(tx: Tx, customerId: string): Promise<string | null> {
  const [deal] = await tx
    .select({ id: deals.id })
    .from(deals)
    .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
    .limit(1);
  return deal?.id ?? null;
}

async function activeManager(tx: Tx, id: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: managers.id })
    .from(managers)
    .where(and(eq(managers.id, id), eq(managers.active, true)));
  return row !== undefined;
}

type Changed = 'changed' | 'unchanged';

/**
 * What a manager does with the follow-ups (stage 10, part 107 — the owner: «чтобы менеджер мог
 * тоже сам это добавлять и управлять всем этим»): adds one, changes it — the day, the time, why,
 * the words, who writes (the bot's becomes a manager's: it no longer ends by itself when the
 * customer writes), marks it done with an outcome, deletes a wrong one; each also for many at once.
 * Each is one short transaction with its entry in the history; a refusal is decided before
 * anything is written.
 */
@Injectable()
export class FollowUpsStore {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  async create(input: FollowUpCreate, actor: Actor): Promise<{ id: string } | FollowUpRefusal> {
    return withoutCustomerData('set a follow-up', () =>
      withTransaction(this.pool, async (tx) => {
        // The customer shared: an erasure or a merge (FOR UPDATE) waits, or is waited for.
        const [customer] = await tx
          .select({
            id: customers.id,
            erasedAt: customers.erasedAt,
            notCustomer: customers.notCustomer,
            managerId: customers.managerId,
          })
          .from(customers)
          .where(eq(customers.id, input.customerId))
          .for('key share');
        if (customer === undefined) return 'customer_missing' as const;
        if (customer.erasedAt !== null) return 'customer_erased' as const;
        if (customer.notCustomer !== null) return 'not_customer' as const;
        if (!dayAllowed(input.dueOn, followUpToday())) return 'bad_day' as const;
        // Nobody holds the customer: the manager who sets it writes; else whoever holds them.
        const assigneeId =
          input.assigneeId === undefined
            ? customer.managerId === null
              ? actor.id
              : null
            : input.assigneeId;
        if (assigneeId !== null && !(await activeManager(tx, assigneeId))) {
          return 'manager_unknown' as const;
        }
        const [made] = await tx
          .insert(followUps)
          .values({
            customerId: customer.id,
            dealId: await openDealOf(tx, customer.id),
            dueOn: input.dueOn,
            dueTime: input.dueTime ?? null,
            reason: input.reason,
            note: input.note ?? null,
            author: 'manager',
            createdBy: actor.id,
            assigneeId,
          })
          .returning({ id: followUps.id });
        await tx.insert(followUpEvents).values({
          followUpId: made!.id,
          customerId: customer.id,
          kind: 'created',
          actor: 'manager',
          managerId: actor.id,
          reason: input.reason,
          dueOn: input.dueOn,
        });
        return { id: made!.id };
      }),
    );
  }

  async update(
    id: string,
    change: FollowUpUpdate,
    actor: Actor,
  ): Promise<Changed | FollowUpRefusal> {
    return withoutCustomerData('change a follow-up', () =>
      withTransaction(this.pool, (tx) => this.#update(tx, id, change, actor)),
    );
  }

  async done(
    id: string,
    outcome: FollowUpManagerOutcome,
    actor: Actor,
  ): Promise<'done' | FollowUpRefusal> {
    return withoutCustomerData('mark a follow-up done', () =>
      withTransaction(this.pool, (tx) => this.#done(tx, id, outcome, actor)),
    );
  }

  async remove(id: string, actor: Actor): Promise<'removed' | FollowUpRefusal> {
    return withoutCustomerData('delete a follow-up', () =>
      withTransaction(this.pool, async (tx) => {
        const row = await this.#locked(tx, id);
        if (row === undefined) return 'missing' as const;
        if (!mayDelete(actor, row)) return 'forbidden' as const;
        // The entry first: the follow-up deleted, the entry keeps the customer and the day.
        await tx.insert(followUpEvents).values({
          followUpId: row.id,
          customerId: row.customerId,
          kind: 'deleted',
          actor: 'manager',
          managerId: actor.id,
          reason: row.reason,
          dueOn: row.dueOn,
        });
        await tx.delete(followUps).where(eq(followUps.id, row.id));
        return 'removed' as const;
      }),
    );
  }

  /**
   * Many at once («Перенести», «Готово», «Назначить ответственного»): each in a transaction of its
   * own; the done ones, another manager's and the missing ones are left and counted.
   */
  async bulk(
    ids: readonly string[],
    action: FollowUpBulkAction,
    actor: Actor,
  ): Promise<FollowUpBulkResponse> {
    let changed = 0;
    let skipped = 0;
    for (const id of new Set(ids)) {
      const outcome = await withoutCustomerData('change follow-ups at once', () =>
        withTransaction(this.pool, async (tx) => {
          switch (action.kind) {
            case 'done':
              return this.#done(tx, id, action.outcome, actor);
            case 'move':
              return this.#update(tx, id, { dueOn: action.dueOn }, actor);
            case 'assign':
              return this.#update(tx, id, { assigneeId: action.assigneeId }, actor);
            case 'shift': {
              const row = await this.#locked(tx, id);
              if (row === undefined) return 'missing' as const;
              const today = followUpToday();
              const from = row.dueOn > today ? row.dueOn : today;
              return this.#update(tx, id, { dueOn: shiftDay(from, action.days) }, actor);
            }
          }
        }),
      );
      const ok =
        outcome === 'changed' ||
        outcome === 'unchanged' ||
        (action.kind === 'done' && outcome === 'done');
      if (ok) changed += 1;
      else skipped += 1;
    }
    return { changed, skipped };
  }

  /** The follow-up locked, with who writes it and whether that manager still works. */
  async #locked(tx: Tx, id: string) {
    const [row] = await tx
      .select({
        ...getTableColumns(followUps),
        holderId: sql<string | null>`coalesce(${followUps.assigneeId}, ${customers.managerId})`,
        holderActive: sql<
          boolean | null
        >`(select m.active from managers m where m.id = coalesce(${followUps.assigneeId}, ${customers.managerId}))`,
      })
      .from(followUps)
      .innerJoin(customers, eq(customers.id, followUps.customerId))
      .where(eq(followUps.id, id))
      .for('update', { of: followUps });
    return row;
  }

  async #update(
    tx: Tx,
    id: string,
    change: FollowUpUpdate,
    actor: Actor,
  ): Promise<Changed | FollowUpRefusal> {
    const row = await this.#locked(tx, id);
    if (row === undefined) return 'missing';
    if (row.doneAt !== null) return 'done';
    if (!mayChange(actor, row)) return 'forbidden';
    const values: Partial<typeof followUps.$inferInsert> = {};
    if (change.dueOn !== undefined && change.dueOn !== row.dueOn) {
      if (!dayAllowed(change.dueOn, followUpToday())) return 'bad_day';
      values.dueOn = change.dueOn;
      // A day a manager chose is no longer «about then».
      values.approx = false;
    }
    if (change.dueTime !== undefined && change.dueTime !== row.dueTime) {
      values.dueTime = change.dueTime;
    }
    if (change.reason !== undefined && change.reason !== row.reason) values.reason = change.reason;
    if (change.note !== undefined && change.note !== row.note) values.note = change.note;
    if (change.assigneeId !== undefined && change.assigneeId !== row.assigneeId) {
      if (change.assigneeId !== null && !(await activeManager(tx, change.assigneeId))) {
        return 'manager_unknown';
      }
      values.assigneeId = change.assigneeId;
    }
    if (Object.keys(values).length === 0) return 'unchanged';
    // A manager's change makes the bot's follow-up a manager's (the owner: «отметки бота менеджер
    // может править так же»): it no longer ends by itself when the customer writes.
    await tx
      .update(followUps)
      .set({ ...values, author: 'manager' })
      .where(eq(followUps.id, row.id));
    await tx.insert(followUpEvents).values({
      followUpId: row.id,
      customerId: row.customerId,
      kind: 'changed',
      actor: 'manager',
      managerId: actor.id,
      reason: values.reason ?? row.reason,
      dueOn: values.dueOn ?? row.dueOn,
      fromDueOn: values.dueOn === undefined ? null : row.dueOn,
    });
    return 'changed';
  }

  async #done(
    tx: Tx,
    id: string,
    outcome: FollowUpManagerOutcome,
    actor: Actor,
  ): Promise<'done' | FollowUpRefusal> {
    const row = await this.#locked(tx, id);
    if (row === undefined) return 'missing';
    if (row.doneAt !== null) return 'done';
    if (!mayChange(actor, row)) return 'forbidden';
    await tx
      .update(followUps)
      .set({ doneAt: sql`now()`, outcome, doneBy: actor.id })
      .where(eq(followUps.id, row.id));
    await tx.insert(followUpEvents).values({
      followUpId: row.id,
      customerId: row.customerId,
      kind: 'done',
      actor: 'manager',
      managerId: actor.id,
      reason: row.reason,
      dueOn: row.dueOn,
      outcome,
    });
    return 'done';
  }
}
