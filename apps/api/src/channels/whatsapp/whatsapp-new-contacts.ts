import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  type ContactIdentity,
  ContactPolicy,
  type ContactRule,
} from '../../conversations/contact-policy.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { type AccountId, customerIdentities, FIRST_ACCOUNT } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { sessionClient, type WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest WAHA is asked about a new contact, per question (the map of stage 6: ≤ 3 s). */
export const NEW_CONTACT_TIMEOUT_MS = 3_000;

/** A person's chat, by its number or by its LID. */
export type PersonChat = { kind: 'phone'; number: string } | { kind: 'lid'; lid: string };

/** A person's chat while «Отвечать всем» is on: who it is, as far as is known. */
export interface AnsweredContact {
  /** Its number first, then its LID; at least one. */
  identities: ContactIdentity[];
  /** A customer has one of these identities already: not a new contact. */
  known: boolean;
  /**
   * WAHA was asked the number of its LID and did not answer: whose chat it is — an exception's
   * too — is not known; a new contact then begins as a manager's (WahaEventReader).
   */
  unresolved?: true;
}

/**
 * Who writes while «Отвечать всем» is on (stage 6, part 5; spec, section 8): the worker's side of
 * a person's chat the webhook admitted (WahaEventReader asks it). No contact is imported when the
 * number is linked: what the platform needs of a contact is asked when its first message comes.
 *
 * - The number of a chat by LID: the one `whatsapp_contacts` has for it (the LIDs of the
 *   exceptions, which `whatsapp.contacts` resolves), else that of the customer the LID is known
 *   for, else — for a message, not a receipt — WAHA's (`numberOfLid`, NEW_CONTACT_TIMEOUT_MS). A
 *   LID WAHA has no number for, or WAHA that does not answer: the customer is known by its LID
 *   alone; the AI answers it at its LID (ContactPolicy), its lead has no phone — but a new contact
 *   WAHA did not answer about begins as a manager's (`unresolved`: it may be an exception).
 * - An exception (`whatsapp.excludedNumbers`): `excluded` — the reader drops the event and the
 *   pipeline deletes it (the chat of an exception is kept nowhere).
 * - Whether a new contact — none of its identities is a customer's — talked to the account before
 *   it was connected (`preexisting`, spec, section 8): one question about its chats (`<number>@c.us`
 *   and `<lid>@lid`) within NEW_CONTACT_TIMEOUT_MS. WAHA that does not answer or is not
 *   configured: preexisting too — better a manager than the AI to an old client of the agency.
 *
 * Nothing is written here: the identities go to the customer with the message (ConversationsStore),
 * the mark to its conversation. The log names our id of the event and a yes or a no — never a
 * number, a LID or an error of WAHA (it may carry the address asked).
 */
@Injectable()
export class WhatsAppNewContacts {
  readonly #policy: ContactPolicy;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    settings: SettingsService,
    @InjectPinoLogger(WhatsAppNewContacts.name) private readonly logger: PinoLogger,
  ) {
    this.#policy = new ContactPolicy(settings);
  }

  /** The rule of the contacts as it is stored now. */
  rule(): Promise<ContactRule> {
    return this.#policy.rule('whatsapp');
  }

  /**
   * The contact behind a person's chat, or `excluded`. `resolve`: a LID no row names is asked of
   * WAHA (a message); otherwise (a receipt, an edit, a reaction) it stays a LID.
   */
  async contactOf(
    account: AccountId,
    chat: PersonChat,
    excluded: readonly string[],
    resolve: boolean,
  ): Promise<AnsweredContact | 'excluded'> {
    const lid = chat.kind === 'lid' ? chat.lid : undefined;
    let number = chat.kind === 'phone' ? chat.number : undefined;
    let unresolved = false;
    if (lid !== undefined) {
      number =
        (await this.contacts.numberOfLid(lid, account)) ?? (await this.#numberOfCustomerLid(lid));
      if (number === undefined && resolve) {
        const asked = await this.#askNumber(account, lid);
        number = asked.number;
        unresolved = asked.failed;
      }
    }
    if (number !== undefined && excluded.includes(number)) return 'excluded';
    const identities: ContactIdentity[] = [
      ...(number === undefined ? [] : [{ kind: 'phone' as const, externalId: number }]),
      ...(lid === undefined ? [] : [{ kind: 'lid' as const, externalId: lid }]),
    ];
    return {
      identities,
      known: await this.#known(account, identities),
      ...(unresolved ? { unresolved: true as const } : {}),
    };
  }

  /** Whether a new contact talked to the account before `connectedAt`; true when WAHA cannot say. */
  async preexisting(
    account: AccountId,
    identities: readonly ContactIdentity[],
    connectedAt: Date,
    eventId: string,
  ): Promise<boolean> {
    if (this.client === null) {
      this.logger.warn({ eventId }, 'whatsapp new contact not checked: WAHA is not configured');
      return true;
    }
    const signal = AbortSignal.timeout(NEW_CONTACT_TIMEOUT_MS);
    try {
      for (const identity of identities) {
        const chat =
          identity.kind === 'phone' ? `${identity.externalId}@c.us` : `${identity.externalId}@lid`;
        if (await sessionClient(this.client, account).hasMessageBefore(chat, connectedAt, signal)) {
          this.logger.info({ eventId, preexisting: true }, 'whatsapp new contact checked');
          return true;
        }
      }
    } catch {
      this.logger.warn({ eventId }, 'whatsapp new contact not checked: WAHA did not answer');
      return true;
    }
    this.logger.info({ eventId, preexisting: false }, 'whatsapp new contact checked');
    return false;
  }

  /** The number of the customer a LID is known for (its oldest), if it has one. */
  async #numberOfCustomerLid(lid: string): Promise<string | undefined> {
    const byLid = alias(customerIdentities, 'by_lid');
    const [row] = await withoutCustomerData('read the number of a LID', () =>
      this.db
        .select({ number: customerIdentities.externalId })
        .from(byLid)
        .innerJoin(
          customerIdentities,
          and(
            eq(customerIdentities.customerId, byLid.customerId),
            eq(customerIdentities.channel, 'whatsapp'),
            eq(customerIdentities.kind, 'phone'),
          ),
        )
        .where(and(eq(byLid.channel, 'whatsapp'), eq(byLid.kind, 'lid'), eq(byLid.externalId, lid)))
        .orderBy(asc(customerIdentities.createdAt))
        .limit(1),
    );
    return row?.number;
  }

  /**
   * The number WAHA knows for a LID — none when it knows none; `failed` when WAHA did not answer or
   * is not configured (who the contact is is not known then).
   */
  async #askNumber(account: AccountId, lid: string): Promise<{ number?: string; failed: boolean }> {
    if (this.client === null) return { failed: true };
    try {
      const number = await sessionClient(this.client, account).numberOfLid(
        lid,
        AbortSignal.timeout(NEW_CONTACT_TIMEOUT_MS),
      );
      return number === null ? { failed: false } : { number, failed: false };
    } catch {
      this.logger.warn({}, 'whatsapp lid not resolved: WAHA did not answer');
      return { failed: true };
    }
  }

  /**
   * Whether a customer has one of the identities already — for the number of the agency asked
   * about (stage 10, part 54): a customer of the first number who writes to the second the first
   * time is a new contact of the second, asked about as such. The first number's rule is as before.
   */
  async #known(account: AccountId, identities: readonly ContactIdentity[]): Promise<boolean> {
    const [row] = await withoutCustomerData('find a customer', () =>
      this.db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.channel, 'whatsapp'),
            // A number a manager wrote (stage 10, part 46) is no contact of the account yet: until
            // the customer has a conversation in WhatsApp, the first message is asked about as new.
            or(
              account === FIRST_ACCOUNT ? eq(customerIdentities.manual, false) : undefined,
              sql`exists (select 1 from conversations v where v.customer_id = ${customerIdentities.customerId} and v.channel = 'whatsapp' and v.account = ${account})`,
            ),
            or(
              ...identities.map((identity) =>
                and(
                  eq(customerIdentities.kind, identity.kind),
                  eq(customerIdentities.externalId, identity.externalId),
                ),
              ),
            ),
          ),
        )
        .limit(1),
    );
    return row !== undefined;
  }
}
