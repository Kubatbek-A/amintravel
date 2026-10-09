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
const SERIALIZED_ID = /^(?:true|false)_[^_\s]+@[^_\s]+_([0-9A-Za-z]{1,128})(?:_[^_\s]+@[^_\s]+)?$/;

/**
 * The one form a message id is stored in (`messages.external_id`): WhatsApp's own id without the
 * `true_/false_<chat>_` prefix, since one message comes now with the number, now with the LID, and
 * our own message comes back as `true_…`. Undefined for a form we do not know.
 */
export function canonicalMessageId(id: string): string | undefined {
  if (BARE_ID.test(id)) return id;
  return SERIALIZED_ID.exec(id)?.[1];
}
