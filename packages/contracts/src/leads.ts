/*
 * Leads (spec, sections 4 «Продажа» and 7 «Заявка»; stage 4, part 3): a customer chose an offer the
 * AI showed, and a manager takes it from there. The lists of values are the API's tables' own (a
 * test checks that the two agree).
 */

/** The way of a lead: new → in progress → booked → paid, or cancelled. */
export const LEAD_STATUSES = ['new', 'in_progress', 'booked', 'paid', 'cancelled'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
/** Who made the lead: the AI (`create_lead`), or a manager by hand. */
export const LEAD_SOURCES = ['ai', 'manager'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/**
 * Why the AI handed a conversation to a manager (spec, section 7 «Передача менеджеру»): `lead` — a
 * lead was made; `asked` — the AI called `handoff_to_human` (the customer asked for a person, or
 * the AI cannot help); `ai_failed` — the AI's turn failed twice in a row (part 4).
 */
export const HANDOFF_REASONS = ['lead', 'asked', 'ai_failed'] as const;
export type HandoffReason = (typeof HANDOFF_REASONS)[number];
