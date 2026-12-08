import { type AccountId, ACCOUNT_IDS } from '../../db/schema.js';

/**
 * The session of WAHA of each number of the agency (stage 10, part 54; `whatsapp_accounts.session`
 * holds the same names): the first keeps `default` — the session of stage 3, whose number stays
 * linked — the second is `second`. One container of WAHA runs both.
 */
export const WAHA_SESSIONS: Readonly<Record<AccountId, string>> = { 1: 'default', 2: 'second' };

/** The session of a number. */
export function sessionOf(account: AccountId): string {
  return WAHA_SESSIONS[account];
}

/**
 * The number a session of WAHA serves; undefined for a session that is none of ours.
 */
export function accountOfSession(session: string): AccountId | undefined {
  return ACCOUNT_IDS.find((account) => WAHA_SESSIONS[account] === session);
}

/**
 * The events the session subscribes to (stage 3 plan, section 3), the only names a count of
 * dropped events shows; any other comes as `other`.
 */
export const WAHA_EVENTS = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
  'message.reaction',
  'session.status',
] as const;

/**
 * What a line of the log says of the number (stage 10, part 54): nothing for the first — its lines
 * read as before — `account` for the second.
 */
export function accountField(account: AccountId): { account?: AccountId } {
  return account === 1 ? {} : { account };
}
