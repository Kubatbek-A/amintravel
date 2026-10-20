import * as z from 'zod';

/**
 * The word an administrator types to confirm «Удалить данные клиента» (stage 6, part 4): the
 * erasure cannot be undone, so the server asks for it too, not only the panel.
 */
export const CUSTOMER_ERASE_WORD = 'удалить';

/** Body of `POST /api/customers/:id/erase`: the word, in any case, spaces around it allowed. */
export const CustomerEraseRequestSchema = z.object({
  confirm: z.string().refine((typed) => typed.trim().toLowerCase() === CUSTOMER_ERASE_WORD, {
    message: `Type «${CUSTOMER_ERASE_WORD}» to confirm`,
  }),
});
export type CustomerEraseRequest = z.infer<typeof CustomerEraseRequestSchema>;

/** Response of the erasure: when the customer's data was erased (the first time, on a repeat). */
export const CustomerEraseResponseSchema = z.object({
  erasedAt: z.iso.datetime({ offset: true }),
});
export type CustomerEraseResponse = z.infer<typeof CustomerEraseResponseSchema>;
