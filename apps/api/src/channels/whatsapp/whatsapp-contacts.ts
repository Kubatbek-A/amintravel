import { Injectable } from '@nestjs/common';
import { and, eq, isNotNull, lte, notInArray, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { whatsappContacts, whatsappSession } from '../../db/schema.js';
import { WAHA_SESSION } from './waha-names.js';

/** What WAHA said of a listed number: its LID (or none known), and whether it is preexisting. */
export interface ResolvedContact {
  number: string;
  lid: string | null;
  /** Unknown until the moment of connection is known and WAHA could be asked. */
  preexisting: boolean | null;
}

/**
 * What the platform knows of the listed WhatsApp numbers and of the session (tables
 * `whatsapp_contacts`, `whatsapp_session`, stage 3 part 3): the LID of each number, whether the
 * owner's account talked to it before the platform was connected, and when that was. Only numbers
 * of the allow-list are ever here. Errors of the database say nothing of the numbers
 * (withoutCustomerData).
 */
@Injectable()
export class WhatsAppContacts {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The listed number a LID belongs to, as far as WAHA told. */
  async numberOfLid(lid: string): Promise<string | undefined> {
    const [row] = await withoutCustomerData('read a WhatsApp contact', () =>
      this.db
        .select({ number: whatsappContacts.number })
        .from(whatsappContacts)
        .where(eq(whatsappContacts.lid, lid)),
    );
    return row?.number;
  }

  /** The LID and the mark of a listed number. */
  async contactOf(
    number: string,
  ): Promise<{ lid: string | undefined; preexisting: boolean } | undefined> {
    const [row] = await withoutCustomerData('read a WhatsApp contact', () =>
      this.db
        .select({ lid: whatsappContacts.lid, preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(eq(whatsappContacts.number, number)),
    );
    return row === undefined
      ? undefined
      : { lid: row.lid ?? undefined, preexisting: row.preexisting === true };
  }

  /** Every known LID with its number: what the webhook admits a chat by LID with. */
  async lids(): Promise<Map<string, string>> {
    const rows = await withoutCustomerData('read the WhatsApp contacts', () =>
      this.db
        .select({ lid: whatsappContacts.lid, number: whatsappContacts.number })
        .from(whatsappContacts)
        .where(isNotNull(whatsappContacts.lid)),
    );
    return new Map(rows.map((row) => [row.lid!, row.number]));
  }

  /** The numbers known now, with what is known of each. */
  async all(): Promise<ResolvedContact[]> {
    return withoutCustomerData('read the WhatsApp contacts', () =>
      this.db
        .select({
          number: whatsappContacts.number,
          lid: whatsappContacts.lid,
          preexisting: whatsappContacts.preexisting,
        })
        .from(whatsappContacts),
    );
  }

  /**
   * Stores what WAHA said of a number. A LID another number had before (WhatsApp moved it) goes
   * to this one: the newest answer wins.
   */
  async save(contact: ResolvedContact): Promise<void> {
    await withoutCustomerData('store a WhatsApp contact', () =>
      this.db.transaction(async (tx) => {
        if (contact.lid !== null) {
          await tx
            .update(whatsappContacts)
            .set({ lid: null })
            .where(
              sql`${whatsappContacts.lid} = ${contact.lid} and ${whatsappContacts.number} <> ${contact.number}`,
            );
        }
        await tx
          .insert(whatsappContacts)
          .values({ ...contact, checkedAt: sql`now()` })
          .onConflictDoUpdate({
            target: whatsappContacts.number,
            set: { lid: contact.lid, preexisting: contact.preexisting, checkedAt: sql`now()` },
          });
      }),
    );
  }

  /** Forgets every number the allow-list no longer has (all of them for an empty list). */
  async keepOnly(numbers: readonly string[]): Promise<number> {
    const removed = await withoutCustomerData('remove WhatsApp contacts', () =>
      this.db
        .delete(whatsappContacts)
        .where(numbers.length === 0 ? undefined : notInArray(whatsappContacts.number, [...numbers]))
        .returning({ number: whatsappContacts.number }),
    );
    return removed.length;
  }

  /** When the session first worked; undefined before. */
  async connectedAt(): Promise<Date | undefined> {
    const [row] = await withoutCustomerData('read the WhatsApp session', () =>
      this.db
        .select({ connectedAt: whatsappSession.connectedAt })
        .from(whatsappSession)
        .where(eq(whatsappSession.name, WAHA_SESSION)),
    );
    return row?.connectedAt;
  }

  /** The session works: the first time is the moment of connection, later ones change nothing. */
  async markConnected(at: Date): Promise<void> {
    await withoutCustomerData('store the WhatsApp session', () =>
      this.db
        .insert(whatsappSession)
        .values({ name: WAHA_SESSION, connectedAt: at })
        .onConflictDoNothing(),
    );
  }

  /**
   * The session waited for a QR code at `at`: what was learnt before then goes (the moment of
   * connection, the LIDs), what a pairing after it recorded stays — the events of a session may be
   * read out of order.
   */
  async forgetBefore(at: Date): Promise<void> {
    await withoutCustomerData('forget the WhatsApp session', () =>
      this.db.transaction(async (tx) => {
        await tx.delete(whatsappContacts).where(lte(whatsappContacts.checkedAt, at));
        await tx
          .delete(whatsappSession)
          .where(and(eq(whatsappSession.name, WAHA_SESSION), lte(whatsappSession.connectedAt, at)));
      }),
    );
  }

  /** The number was unlinked: the next one starts afresh, its contacts resolved again. */
  async forget(): Promise<void> {
    await withoutCustomerData('forget the WhatsApp session', () =>
      this.db.transaction(async (tx) => {
        await tx.delete(whatsappContacts);
        await tx.delete(whatsappSession).where(eq(whatsappSession.name, WAHA_SESSION));
      }),
    );
  }
}
