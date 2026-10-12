import { PhoneNumberSchema } from '@amin/contracts';

/**
 * What a WhatsApp chat id names (WAHA, docs/discovery/07-channels-refresh.md, section 3.4):
 * `phone` — a person by number (`<digits>@c.us`, GOWS also `<digits>@s.whatsapp.net`); `lid` — a
 * person by WhatsApp's hidden id (`<digits>@lid`); the rest are never a customer: a group
 * (`@g.us`), the statuses (`status@broadcast`), a channel (`@newsletter`), a broadcast list
 * (`@broadcast`), or a form we do not know.
 */
export type WhatsAppChat =
  | { kind: 'phone'; number: string }
  | { kind: 'lid'; lid: string }
  | { kind: 'group' | 'status' | 'newsletter' | 'broadcast' | 'unknown' };

/** A person's chat: digits, an optional device (`:12`), the server. */
const PERSON = /^(\d{1,20})(?::\d{1,5})?@(c\.us|s\.whatsapp\.net|lid)$/;

/** Reads a chat id. Anything that is not plainly a person's chat is not one. */
export function chatOf(chatId: string): WhatsAppChat {
  if (chatId === 'status@broadcast') return { kind: 'status' };
  const person = PERSON.exec(chatId);
  if (person !== null) {
    const [, digits, server] = person as unknown as [string, string, string];
    if (server === 'lid') return { kind: 'lid', lid: digits };
    return PhoneNumberSchema.safeParse(digits).success
      ? { kind: 'phone', number: digits }
      : { kind: 'unknown' };
  }
  if (chatId.endsWith('@g.us')) return { kind: 'group' };
  if (chatId.endsWith('@newsletter')) return { kind: 'newsletter' };
  if (chatId.endsWith('@broadcast')) return { kind: 'broadcast' };
  return { kind: 'unknown' };
}

/** WhatsApp's own id of a message: letters and digits (`3EB0C431C2E4D5F6A7B8`). */
const BARE_ID = /^[0-9A-Za-z]{1,128}$/;
/**
 * The serialized form WAHA gives a message id: `<fromMe>_<chat>_<id>`, and in a group
 * `<fromMe>_<chat>_<id>_<participant>`.
 */
const SERIALIZED_ID =
  /^(?:true|false)_([^_\s]+@[^_\s]+)_([0-9A-Za-z]{1,128})(?:_[^_\s]+@[^_\s]+)?$/;

/**
 * The one form a message id is stored in (`messages.external_id`): WhatsApp's own id without the
 * `true_/false_<chat>_` prefix, since one message comes now with the number, now with the LID, and
 * our own message comes back as `true_…`. Undefined for a form we do not know.
 */
export function canonicalMessageId(id: string): string | undefined {
  if (BARE_ID.test(id)) return id;
  return SERIALIZED_ID.exec(id)?.[2];
}

/** The chat a serialized message id names (`<fromMe>_<chat>_<id>`); none for a bare id. */
export function chatOfMessageId(id: string): string | undefined {
  return SERIALIZED_ID.exec(id)?.[1];
}

/** What names the chat of a message as WAHA gives it: its sides and its id. */
export interface MessageSides {
  id?: string | null | undefined;
  from?: string | null | undefined;
  to?: string | null | undefined;
  fromMe: boolean;
}

/**
 * The chat of a message: the other party, whichever way it went — `from` of the customer's
 * message, `to` of ours. Where the engine leaves that side empty (GOWS leaves `to` null either
 * way: seen on the live number, 2026-10-11), the chat the serialized id names
 * (`true_<chat>_<id>`). `from` of our own message is the account itself, never the chat. None
 * when neither names it.
 */
export function chatIdOf(sides: MessageSides): string | undefined {
  const side = sides.fromMe ? sides.to : sides.from;
  if (side !== undefined && side !== null && side !== '') return side;
  return sides.id === undefined || sides.id === null ? undefined : chatOfMessageId(sides.id);
}

/** The connected account as an event names it (`me`): its number and its LID. */
export interface OwnAccount {
  id?: string | null | undefined;
  lid?: string | null | undefined;
}

/**
 * Whether a chat is the connected account itself — by its number or by its LID, with or without
 * a device — which is never a customer. False when the event does not name the account.
 */
export function isOwnChat(chat: WhatsAppChat, me: OwnAccount | undefined): boolean {
  for (const own of [me?.id, me?.lid]) {
    if (own === undefined || own === null) continue;
    const mine = chatOf(own);
    if (chat.kind === 'phone' && mine.kind === 'phone' && mine.number === chat.number) return true;
    if (chat.kind === 'lid' && mine.kind === 'lid' && mine.lid === chat.lid) return true;
  }
  return false;
}

/** A contact a chat is with: its number, and the LID WAHA gave for it, if any. */
export interface ChatContact {
  number: string;
  lid?: string | null | undefined;
}

/**
 * Whether a message is in the account's chat with itself: it is ours (`fromMe`), and its `from` —
 * the account itself in GOWS — names the very contact the chat is with, by number or by LID. It is
 * never a customer's. The webhook drops that chat by `me` (`own-chat`); the event reader and the
 * reconcile, which do not know `me`, tell it by this — should the owner list their own number.
 */
export function isSelfChat(sides: MessageSides, contact: ChatContact): boolean {
  if (!sides.fromMe || sides.from === undefined || sides.from === null || sides.from === '') {
    return false;
  }
  const from = chatOf(sides.from);
  if (from.kind === 'phone') return from.number === contact.number;
  if (from.kind === 'lid') return contact.lid !== undefined && contact.lid === from.lid;
  return false;
}
