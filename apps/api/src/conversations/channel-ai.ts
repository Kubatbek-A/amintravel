import { eq } from 'drizzle-orm';
import { accountAiEnabled } from '../channels/whatsapp/whatsapp-accounts.js';
import type { Db, Tx } from '../db/client.js';
import { type AccountId, type Channel, conversations } from '../db/schema.js';
import { storedSetting } from '../settings/stored-setting.js';

/**
 * Why the AI does not answer in a channel: «AI отвечает на этом номере» off for the number of
 * WhatsApp (`number_ai_off`, stage 10, part 54), «AI отвечает в Instagram» off
 * (`instagram_ai_off`, part 85). Both in «Каналы», administrators only.
 */
export type ChannelAiOff = 'number_ai_off' | 'instagram_ai_off';

/**
 * Whether the AI answers a message to `account` of `channel` — asked by the store before the
 * conversation exists. Read as stored now, in the caller's transaction; null — it answers.
 */
export async function inboundAiOff(
  executor: Db | Tx,
  channel: Channel,
  account: AccountId,
): Promise<ChannelAiOff | null> {
  if (channel === 'whatsapp') {
    return (await accountAiEnabled(executor, account)) ? null : 'number_ai_off';
  }
  return (await storedSetting(executor, 'instagram.aiEnabled')) ? null : 'instagram_ai_off';
}

/**
 * The same of a conversation (its channel and number): the turn, «Вернуть AI», the AI's reply
 * queued and sent read it. Null for no such conversation.
 */
export async function channelAiOff(
  executor: Db | Tx,
  conversationId: string,
): Promise<ChannelAiOff | null> {
  const [row] = await executor
    .select({ channel: conversations.channel, account: conversations.account })
    .from(conversations)
    .where(eq(conversations.id, conversationId));
  return row === undefined ? null : inboundAiOff(executor, row.channel, row.account);
}
