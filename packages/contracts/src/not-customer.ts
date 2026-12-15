import * as z from 'zod';

/*
 * «Не клиент» (stage 10, part 106; the owner: «среди диалогов есть контакты которые не клиенты …
 * Делай отметку»): a contact of «Диалоги» who is not a customer — a partner or a supplier, an
 * employee, a personal contact, spam, another. The contact is out of the CRM, the queue «Нужно
 * действие» and «Аналитика», for all time; the bot does not answer them and no deal is opened for
 * them. Their conversations stay in «Диалоги», where a manager writes to them as before. «Это
 * клиент» takes the mark away. A file of its own: the conversations and the customers both need it.
 */

/** The kinds of a contact who is not a customer. */
export const NOT_CUSTOMER_KINDS = ['partner', 'staff', 'personal', 'spam', 'other'] as const;
export type NotCustomerKind = (typeof NOT_CUSTOMER_KINDS)[number];

/** The longest words of a manager about such a contact. */
export const NOT_CUSTOMER_NOTE_MAX = 200;

/** Body of `PUT /api/customers/:id/not-customer`: the kind, and a few words if any. */
export const NotCustomerMarkSchema = z.strictObject({
  kind: z.enum(NOT_CUSTOMER_KINDS),
  note: z
    .string()
    .trim()
    .min(1)
    .max(NOT_CUSTOMER_NOTE_MAX)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' })
    .optional(),
});
export type NotCustomerMark = z.infer<typeof NotCustomerMarkSchema>;
export type NotCustomerMarkInput = z.input<typeof NotCustomerMarkSchema>;
