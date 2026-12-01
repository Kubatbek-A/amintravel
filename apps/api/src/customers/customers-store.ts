import type { CustomerCreate, CustomerMatch, CustomerUpdate, DealNoteView } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type pg from 'pg';
import { handToManagers } from '../conversations/conversation-modes.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type LockedIdentity, lockIdentities } from '../conversations/identity-locks.js';
import { addModeNote } from '../conversations/system-notes.js';
import { announce } from '../db/change-notifications.js';
import {
  type CustomerChange,
  changeOf,
  listText,
  markText,
  recordChanges,
} from './customer-changes.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  conversations,
  customerIdentities,
  customerNotes,
  customers,
  customerTags,
} from '../db/schema.js';
import { lockCustomer } from '../deals/deal-links.js';
import type { NoteAuthor } from '../deals/deals-store.js';

/** What `POST /customers` did: added the customer, or found the one with this number or username. */
export type CustomerCreateOutcome =
  { created: true; id: string } | { created: false; id: string; matchedBy: CustomerMatch };

/** The identity a number a manager writes is known by: WhatsApp names a chat by the number. */
export const phoneIdentity = (phone: string): LockedIdentity & { kind: 'phone' } => ({
  channel: 'whatsapp',
  kind: 'phone',
  externalId: phone,
});

/** The identity an Instagram username a manager writes is known by. */
export const instagramIdentity = (
  username: string,
): LockedIdentity & { kind: 'instagram_username' } => ({
  channel: 'instagram',
  kind: 'instagram_username',
  externalId: username,
});

/**
 * The customer (not erased) a number or an Instagram username already names: an identity of a
 * channel or of a manager, or the stored number of a customer the channel gave no identity of the
 * number (a WhatsApp LID first). Under the locks of the identities (lockIdentities).
 */
export async function customerOfContact(
  tx: Tx,
  contact: { kind: CustomerMatch; value: string },
  except?: string,
): Promise<string | undefined> {
  const identity =
    contact.kind === 'phone' ? phoneIdentity(contact.value) : instagramIdentity(contact.value);
  const [known] = await tx
    .select({ id: customerIdentities.customerId })
    .from(customerIdentities)
    .innerJoin(customers, eq(customers.id, customerIdentities.customerId))
    .where(
      and(
        eq(customerIdentities.kind, identity.kind),
        eq(customerIdentities.externalId, identity.externalId),
        isNull(customers.erasedAt),
        except === undefined ? undefined : sql`${customers.id} <> ${except}`,
      ),
    )
    .orderBy(asc(customerIdentities.createdAt))
    .limit(1);
  if (known !== undefined) return known.id;
  const column = contact.kind === 'phone' ? customers.phone : customers.instagram;
  const [stored] = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(
      and(
        eq(column, contact.value),
        isNull(customers.erasedAt),
        except === undefined ? undefined : sql`${customers.id} <> ${except}`,
      ),
    )
    .orderBy(asc(customers.createdAt))
    .limit(1);
  return stored?.id;
}

export type CustomerChangeOutcome =
  'changed' | 'unchanged' | 'missing' | 'customer_erased' | 'phone_taken' | 'instagram_taken';

/**
 * What the transaction of a change did: its outcome, the mark of the AI when it changed, whether
 * the name changed.
 */
interface Saved {
  outcome: CustomerChangeOutcome;
  aiOff: boolean | null;
  named: boolean;
}

/** An identity a manager writes: a number, an Instagram username. */
type ManualIdentity = LockedIdentity & { kind: 'phone' | 'instagram_username' };

/** The contacts of a customer as a change reads them. */
interface Contacts {
  phone: string | null;
  extraPhones: string[];
  instagram: string | null;
}

/** Every number of a customer, the main one first. */
export const phonesOf = (customer: Pick<Contacts, 'phone' | 'extraPhones'>): string[] => [
  ...(customer.phone === null ? [] : [customer.phone]),
  ...customer.extraPhones,
];

/** How many times a change of the contacts starts over when they changed meanwhile. */
const CONTACT_TRIES = 3;

/**
 * What a manager changes in a customer (stage 8, part 8; the spec of the CRM, sections 7 and 11.1).
 * The customer is locked first, as in an erasure: a write waiting for one sees it and is refused.
 */
@Injectable()
export class CustomersStore {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * A customer a manager adds (stage 10, part 46): one who phoned or came in. The number and the
   * Instagram username are locked as the store of a message locks them (lockIdentities), so a
   * manager adding a customer and the customer's first message, or two managers adding the same
   * number, make one customer: whoever comes second finds the first. The number and the username
   * become identities of the customer (`manual`): the customer's later message in WhatsApp from this
   * number, or in Instagram from this username, finds this customer (ConversationsStore). The unique
   * index of the identities keeps it so in the database as well.
   */
  async create(input: CustomerCreate, managerId: string): Promise<CustomerCreateOutcome> {
    return withoutCustomerData('add a customer', () =>
      withTransaction(this.pool, async (tx): Promise<CustomerCreateOutcome> => {
        const identities = [
          ...(input.phone === undefined ? [] : [phoneIdentity(input.phone)]),
          ...(input.instagram === undefined ? [] : [instagramIdentity(input.instagram)]),
        ];
        await lockIdentities(tx, identities);
        const contacts = [
          ...(input.phone === undefined ? [] : [{ kind: 'phone' as const, value: input.phone }]),
          ...(input.instagram === undefined
            ? []
            : [{ kind: 'instagram' as const, value: input.instagram }]),
        ];
        for (const contact of contacts) {
          const found = await customerOfContact(tx, contact);
          if (found !== undefined) return { created: false, id: found, matchedBy: contact.kind };
        }
        const [created] = await tx
          .insert(customers)
          .values({
            manualName: input.name,
            phone: input.phone ?? null,
            instagram: input.instagram ?? null,
            source: input.source ?? null,
            sourceNote: input.sourceNote ?? null,
          })
          .returning({ id: customers.id });
        const id = created!.id;
        if (identities.length > 0) {
          await tx
            .insert(customerIdentities)
            .values(identities.map((identity) => ({ customerId: id, manual: true, ...identity })));
        }
        if (input.tags !== undefined && input.tags.length > 0) {
          await tx.insert(customerTags).values(input.tags.map((tag) => ({ customerId: id, tag })));
        }
        await recordChanges(tx, id, managerId, [{ field: 'created', before: null, after: null }]);
        await announce(tx, { type: 'customer.updated', customerId: id });
        return { created: true, id };
      }),
    );
  }

  /**
   * What a manager changes in place (stage 8, part 8; stage 10, parts 20 and 46): the name, the
   * numbers, the Instagram username, the e-mail, the birthday, the city, the tags as a whole, the
   * source and the words about it, «AI не отвечает этому клиенту», the archive. Every change goes
   * into the history of the customer in the same transaction, with who did it.
   *
   * The numbers and the username are identities of the customer (`manual`): a new one is refused
   * when another customer has it (`contact_taken`), one taken away goes with its identity when a
   * manager wrote it — one the channel gave stays, so the customer's messages keep finding them.
   * Their identities are locked first (lockIdentities, as the store of a message and `create` take
   * them), the row of the customer after: the order of a message, which locks the identities and
   * then writes this row. What they were is read before the locks; when it changed meanwhile, the
   * change starts over.
   *
   * The row is taken `FOR NO KEY UPDATE`, not `FOR KEY SHARE` as a note takes it: this transaction
   * writes the row and replaces the list of tags, and two managers saving at once must not add up
   * to more than the limit. It locks no conversation and no deal, so a reply of the AI (a
   * conversation and then this row) can only wait for it, never go round a circle with it: the
   * conversations follow a changed mark after it (#afterAiOff) and a changed name (#touch).
   */
  async update(
    id: string,
    change: CustomerUpdate,
    managerId: string | null = null,
  ): Promise<CustomerChangeOutcome> {
    return withoutCustomerData('change a customer', async () => {
      for (let attempt = 0; attempt < CONTACT_TRIES; attempt += 1) {
        const saved = await withTransaction(this.pool, (tx) =>
          this.#change(tx, id, change, managerId),
        );
        if (saved === 'retry') continue;
        if (saved.aiOff !== null) await this.#afterAiOff(id, saved.aiOff, managerId);
        if (saved.named) await this.#touch(id);
        return saved.outcome;
      }
      throw new Error('the numbers of a customer kept changing');
    });
  }

  async #change(
    tx: Tx,
    id: string,
    change: CustomerUpdate,
    managerId: string | null,
  ): Promise<Saved | 'retry'> {
    const contacts = change.phones !== undefined || change.instagram !== undefined;
    let seen: Contacts | undefined;
    if (contacts) {
      [seen] = await tx
        .select({
          phone: customers.phone,
          extraPhones: customers.extraPhones,
          instagram: customers.instagram,
        })
        .from(customers)
        .where(eq(customers.id, id));
      if (seen === undefined) return { outcome: 'missing', aiOff: null, named: false };
      const phones = [...new Set([...phonesOf(seen), ...(change.phones ?? [])])];
      const usernames = [seen.instagram, change.instagram].filter(
        (value): value is string => typeof value === 'string',
      );
      await lockIdentities(tx, [
        ...phones.map((phone): LockedIdentity => phoneIdentity(phone)),
        ...usernames.map((username): LockedIdentity => instagramIdentity(username)),
      ]);
    }
    const [customer] = await tx
      .select({
        erasedAt: customers.erasedAt,
        manualName: customers.manualName,
        phone: customers.phone,
        extraPhones: customers.extraPhones,
        instagram: customers.instagram,
        email: customers.email,
        birthday: customers.birthday,
        city: customers.city,
        source: customers.source,
        sourceNote: customers.sourceNote,
        aiOff: customers.aiOff,
        archivedAt: customers.archivedAt,
      })
      .from(customers)
      .where(eq(customers.id, id))
      .for('no key update');
    if (customer === undefined) return { outcome: 'missing', aiOff: null, named: false };
    if (customer.erasedAt !== null)
      return { outcome: 'customer_erased', aiOff: null, named: false };
    if (
      seen !== undefined &&
      (listText(phonesOf(seen)) !== listText(phonesOf(customer)) ||
        seen.instagram !== customer.instagram)
    ) {
      return 'retry';
    }

    const values: Partial<typeof customers.$inferInsert> = {};
    const history: CustomerChange[] = [];
    const set = <
      K extends
        'manualName' | 'instagram' | 'email' | 'birthday' | 'city' | 'source' | 'sourceNote',
    >(
      key: K,
      field: CustomerChange['field'],
      next: (typeof customer)[K] | undefined,
    ) => {
      if (next === undefined || next === customer[key]) return;
      values[key] = next;
      history.push(...changeOf(field, customer[key], next));
    };
    set('manualName', 'name', change.name);
    set('email', 'email', change.email);
    set('birthday', 'birthday', change.birthday);
    set('city', 'city', change.city);
    set('source', 'source', change.source);
    set('sourceNote', 'sourceNote', change.sourceNote);

    if (change.phones !== undefined) {
      const before = phonesOf(customer);
      const after = change.phones;
      if (listText(before) !== listText(after)) {
        for (const phone of after.filter((value) => !before.includes(value))) {
          if ((await customerOfContact(tx, { kind: 'phone', value: phone }, id)) !== undefined) {
            return { outcome: 'phone_taken', aiOff: null, named: false };
          }
        }
        // The username is checked before anything is written: a refusal leaves no trace.
        if (await this.#instagramTaken(tx, id, change.instagram, customer.instagram)) {
          return { outcome: 'instagram_taken', aiOff: null, named: false };
        }
        await this.#syncIdentities(tx, id, before.map(phoneIdentity), after.map(phoneIdentity));
        values.phone = after[0] ?? null;
        values.extraPhones = after.slice(1);
        history.push(...changeOf('phones', listText(before), listText(after)));
      }
    }
    if (change.instagram !== undefined && change.instagram !== customer.instagram) {
      if (await this.#instagramTaken(tx, id, change.instagram, customer.instagram)) {
        return { outcome: 'instagram_taken', aiOff: null, named: false };
      }
      await this.#syncIdentities(
        tx,
        id,
        customer.instagram === null ? [] : [instagramIdentity(customer.instagram)],
        change.instagram === null ? [] : [instagramIdentity(change.instagram)],
      );
      set('instagram', 'instagram', change.instagram);
    }
    if (change.aiOff !== undefined && change.aiOff !== customer.aiOff) {
      values.aiOff = change.aiOff;
      history.push(...changeOf('aiOff', markText(customer.aiOff), markText(change.aiOff)));
    }
    if (change.archived !== undefined && change.archived !== (customer.archivedAt !== null)) {
      values.archivedAt = change.archived ? new Date() : null;
      history.push(...changeOf('archived', markText(!change.archived), markText(change.archived)));
    }
    if (change.tags !== undefined) {
      const tags = await this.#replaceTags(tx, id, change.tags);
      if (tags !== null)
        history.push(...changeOf('tags', listText(tags.before), listText(tags.after)));
    }
    const rowChanged = Object.keys(values).length > 0;
    if (rowChanged) {
      await tx
        .update(customers)
        .set({ ...values, updatedAt: sql`now()` })
        .where(eq(customers.id, id));
      // The triggers of part 1 announce the tags and the notes; nothing announces this row.
      await announce(tx, { type: 'customer.updated', customerId: id });
    }
    await recordChanges(tx, id, managerId, history);
    return {
      outcome: history.length > 0 ? 'changed' : 'unchanged',
      // A mark pressed again repairs a half-done one: the conversations follow it again.
      aiOff: values.aiOff ?? (change.aiOff === true ? true : null),
      named: values.manualName !== undefined,
    };
  }

  /** Whether another customer has the username a change gives. */
  async #instagramTaken(
    tx: Tx,
    id: string,
    next: string | null | undefined,
    current: string | null,
  ): Promise<boolean> {
    if (next === undefined || next === null || next === current) return false;
    return (await customerOfContact(tx, { kind: 'instagram', value: next }, id)) !== undefined;
  }

  /**
   * The identities of the numbers or the username as they are now: a new one is added as the
   * manager's (one the customer has already stays as it is); one taken away goes when a manager
   * wrote it, and stays when the channel gave it.
   */
  async #syncIdentities(
    tx: Tx,
    customerId: string,
    before: readonly ManualIdentity[],
    after: readonly ManualIdentity[],
  ): Promise<void> {
    const key = (identity: ManualIdentity) => `${identity.kind}:${identity.externalId}`;
    const kept = new Set(after.map(key));
    const had = new Set(before.map(key));
    const gone = before.filter((identity) => !kept.has(key(identity)));
    const fresh = after.filter((identity) => !had.has(key(identity)));
    for (const identity of gone) {
      await tx
        .delete(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, customerId),
            eq(customerIdentities.kind, identity.kind),
            eq(customerIdentities.externalId, identity.externalId),
            eq(customerIdentities.manual, true),
          ),
        );
    }
    if (fresh.length > 0) {
      await tx
        .insert(customerIdentities)
        .values(fresh.map((identity) => ({ customerId, manual: true, ...identity })))
        .onConflictDoNothing();
    }
  }

  /** The panels read the conversations of a renamed customer again (`updated_at`, migration 0018). */
  async #touch(customerId: string): Promise<void> {
    await withTransaction(this.pool, (tx) =>
      tx
        .update(conversations)
        .set({ updatedAt: sql`now()` })
        .where(eq(conversations.customerId, customerId)),
    );
  }

  /**
   * The conversations of a customer whose mark «AI не отвечает этому клиенту» changed (stage 10,
   * part 20), each in a short transaction of its own after the customer's: set — one of the AI goes
   * to the managers, to the one who set it, as when a manager takes it (handToManagers); cleared —
   * the mode stays (a manager gives it back with «Вернуть AI»). Either way a note of the system names
   * who did it and when, and the panels read the conversation again (`updated_at`).
   */
  async #afterAiOff(customerId: string, aiOff: boolean, managerId: string | null): Promise<void> {
    const rows = await withTransaction(this.pool, (tx) =>
      tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.customerId, customerId))
        .orderBy(asc(conversations.id)),
    );
    for (const { id } of rows) {
      await withTransaction(this.pool, async (tx) => {
        await tx
          .update(conversations)
          .set({ updatedAt: sql`now()` })
          .where(eq(conversations.id, id));
        // Set: the note only when a conversation of the AI was really handed over.
        if (aiOff && !(await handToManagers(tx, id, managerId))) return;
        await addModeNote(tx, id, { reason: aiOff ? 'ai_off' : 'ai_on', managerId });
      });
    }
  }

  /** Makes the list of tags this one; what it was and is, null when nothing changed. */
  async #replaceTags(
    tx: Tx,
    customerId: string,
    tags: readonly string[],
  ): Promise<{ before: string[]; after: string[] } | null> {
    const before = (
      await tx
        .select({ tag: customerTags.tag })
        .from(customerTags)
        .where(eq(customerTags.customerId, customerId))
    ).map((row) => row.tag);
    const gone = before.filter((tag) => !tags.includes(tag));
    const fresh = tags.filter((tag) => !before.includes(tag));
    if (gone.length > 0) {
      await tx
        .delete(customerTags)
        .where(and(eq(customerTags.customerId, customerId), inArray(customerTags.tag, gone)));
    }
    if (fresh.length > 0) {
      await tx.insert(customerTags).values(fresh.map((tag) => ({ customerId, tag })));
    }
    if (gone.length === 0 && fresh.length === 0) return null;
    return { before: [...before].sort(), after: [...tags].sort() };
  }

  /** A note of the customer, on no deal. Waits for an erasure and refuses after it. */
  async addNote(
    customerId: string,
    author: NoteAuthor,
    text: string,
  ): Promise<DealNoteView | 'missing' | 'customer_erased'> {
    return withoutCustomerData('write a note', () =>
      withTransaction(this.pool, async (tx) => {
        const customer = await lockCustomer(tx, customerId);
        if (customer === undefined) return 'missing';
        if (customer.erasedAt !== null) return 'customer_erased';
        const [note] = await tx
          .insert(customerNotes)
          .values({ customerId, managerId: author.id, text })
          .returning({ id: customerNotes.id, createdAt: customerNotes.createdAt });
        await recordChanges(tx, customerId, author.id, [
          { field: 'note', before: null, after: text },
        ]);
        return {
          id: note!.id,
          dealId: null,
          manager: { id: author.id, name: author.name },
          text,
          createdAt: note!.createdAt.toISOString(),
        };
      }),
    );
  }
}
