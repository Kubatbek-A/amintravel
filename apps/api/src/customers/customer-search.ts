import { type SQL, sql } from 'drizzle-orm';
import { customers } from '../db/schema.js';

/** A LIKE pattern for a part of a text: %, _ and the backslash stand for themselves. */
export function contains(text: string): string {
  return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

/**
 * The customers a search names: only digits, as a number is written — by the number; anything
 * else — by the names (as given, by a manager, in the owner's phone, in WhatsApp) and the number.
 * The search of the deals, of the merge of customers and of the conversations (stage 9, part 2).
 */
export function searchOf(q: string): SQL {
  const digits = q.replace(/[\s()+-]/g, '');
  if (/^\d+$/.test(digits)) return sql`${customers.phone} ilike ${contains(digits)}`;
  const pattern = contains(q);
  return sql`(${customers.name} ilike ${pattern} or ${customers.manualName} ilike ${pattern} or ${customers.contactName} ilike ${pattern} or ${customers.whatsappName} ilike ${pattern} or ${customers.phone} ilike ${pattern})`;
}
