import { Injectable } from '@nestjs/common';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db, Tx } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import {
  type AccountId,
  conversations,
  FIRST_ACCOUNT,
  whatsappAccounts,
  type WhatsAppAccountRow,
} from '../../db/schema.js';
import { accountOpen } from './waha-names.js';

/**
 * The name of the number of WhatsApp of a conversation (stage 10, part 54), as a column of a select
 * that has `conversations`; null for Instagram or no conversation.
 */
export const numberNameOfConversation = sql<string | null>`(select a.name from whatsapp_accounts a
  where a.id = ${conversations.account} and ${conversations.channel} = 'whatsapp')`;

/**
 * Whether the AI does not answer on the number of the conversation (stage 10, part 54: «AI отвечает
 * на этом номере» off in «Каналы»). Never for Instagram. Read in the caller's transaction.
 */
export async function numberAiOff(executor: Db | Tx, conversationId: string): Promise<boolean> {
  const [row] = await executor
    .select({ off: sql<boolean>`not ${whatsappAccounts.aiEnabled}` })
    .from(conversations)
    .innerJoin(whatsappAccounts, eq(whatsappAccounts.id, conversations.account))
    .where(and(eq(conversations.id, conversationId), eq(conversations.channel, 'whatsapp')));
  return row?.off === true;
}

/** Whether the AI answers on a number (the store asks before a conversation is made). */
export async function accountAiEnabled(executor: Db | Tx, account: AccountId): Promise<boolean> {
  const [row] = await executor
    .select({ on: whatsappAccounts.aiEnabled })
    .from(whatsappAccounts)
    .where(eq(whatsappAccounts.id, account));
  return row?.on !== false;
}

/**
 * The numbers of WhatsApp of the agency (`whatsapp_accounts`, stage 10, part 54): two rows the
 * migration wrote; the administrator names them and switches the AI on each in «Каналы», and the
 * first press of «Подключить» marks the second as added (the watchdog watches it from then; the
 * first is always watched). Nothing of the phone's number is here. Errors say nothing of a customer.
 */
@Injectable()
export class WhatsAppAccounts {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Both numbers, the first first. */
  async list(): Promise<WhatsAppAccountRow[]> {
    return withoutCustomerData('read the numbers of WhatsApp', () =>
      this.db.select().from(whatsappAccounts).orderBy(asc(whatsappAccounts.id)),
    );
  }

  /**
   * The numbers the watchdog and the jobs of the channel serve: the first, and one added while it
   * may work (`secondNumber`).
   */
  async watched(): Promise<AccountId[]> {
    const rows = await this.list();
    return rows
      .filter((row) => row.id === FIRST_ACCOUNT || (row.addedAt !== null && accountOpen(row.id)))
      .map((row) => row.id);
  }

  /** The names of the numbers, by id: what a label of a conversation or an alert says. */
  async names(): Promise<Map<AccountId, string>> {
    return new Map((await this.list()).map((row) => [row.id, row.name]));
  }

  /** The administrator pressed «Подключить» the first time: the number is watched from now on. */
  async markAdded(account: AccountId): Promise<void> {
    await withoutCustomerData('record a number of WhatsApp', () =>
      this.db
        .update(whatsappAccounts)
        .set({ addedAt: sql`now()` })
        .where(and(eq(whatsappAccounts.id, account), isNull(whatsappAccounts.addedAt))),
    );
  }

  /**
   * The second number was erased («Отвязать и стереть данные WAHA»): it is watched no more until
   * «Подключить» is pressed again. The first is always watched.
   */
  async markRemoved(account: AccountId): Promise<void> {
    if (account === FIRST_ACCOUNT) return;
    await withoutCustomerData('record a number of WhatsApp', () =>
      this.db
        .update(whatsappAccounts)
        .set({ addedAt: null })
        .where(eq(whatsappAccounts.id, account)),
    );
  }

  /** A new name and/or the AI on or off; the row as written, undefined for no such number. */
  async change(
    account: AccountId,
    change: { name?: string; aiEnabled?: boolean },
  ): Promise<WhatsAppAccountRow | undefined> {
    const set = {
      ...(change.name === undefined ? {} : { name: change.name }),
      ...(change.aiEnabled === undefined ? {} : { aiEnabled: change.aiEnabled }),
    };
    if (Object.keys(set).length === 0) {
      const [row] = (await this.list()).filter((found) => found.id === account);
      return row;
    }
    const [row] = await withoutCustomerData('change a number of WhatsApp', () =>
      this.db.update(whatsappAccounts).set(set).where(eq(whatsappAccounts.id, account)).returning(),
    );
    return row;
  }
}
