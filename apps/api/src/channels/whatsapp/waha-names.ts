import { type AccountId, ACCOUNT_IDS, FIRST_ACCOUNT } from '../../db/schema.js';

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
 * Whether the second number may work (stage 10, part 54). Closed in this release: migration 0100
 * only adds, so the old unique keys the release before writes by stay — one conversation per
 * customer and channel, one row of the watch per channel, one contact per phone number, one id of a
 * message or an event per channel — and two numbers would collide on them. While it is closed the
 * second number's «Подключить» is refused (WhatsAppSessionAdmin), its webhooks are dropped as of
 * another session, and nothing watches it. The migration of the release after drops the old keys
 * («Переносы» of part 54); that release removes this switch with it. Tests open it.
 */
export const secondNumber: { open: boolean } = { open: false };

/** Whether a number may work now: the first always, the second when `secondNumber` is open. */
export function accountOpen(account: AccountId): boolean {
  return account === FIRST_ACCOUNT || secondNumber.open;
}

/**
 * The number a session of WAHA serves; undefined for a session that is none of ours, or of the
 * second number while it is closed (`secondNumber`).
 */
export function accountOfSession(session: string): AccountId | undefined {
  return ACCOUNT_IDS.find((account) => WAHA_SESSIONS[account] === session && accountOpen(account));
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
