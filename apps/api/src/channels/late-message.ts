import type { Channel } from '../db/schema.js';

/** The age past which a customer's message is not the AI's to answer, by channel, in minutes. */
export type ReplyAges = Readonly<Record<Channel, number>>;

/**
 * Whether a customer's message written at `occurredAt` is too old for the AI when it is stored
 * (stage 9, part 3): `whatsapp.maxReplyAgeMinutes` of WhatsApp, `instagram.maxReplyAgeMinutes` of
 * Instagram — the intake read WhatsApp's for both, and Instagram's late webhooks marked their
 * conversations for a manager at 30 minutes.
 */
export function isLateMessage(
  channel: Channel,
  occurredAt: Date,
  ages: ReplyAges,
  now: Date = new Date(),
): boolean {
  return now.getTime() - occurredAt.getTime() > ages[channel] * 60_000;
}
