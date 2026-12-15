/**
 * Cache keys of the «Сделки» section (stage 8, part 5). A file of their own: the live updates
 * (`use-realtime.ts`, the main file of the panel) read them, and nothing else of the section.
 */
export const DEALS_KEY = ['deals'] as const;
export const dealListsKey = () => [...DEALS_KEY, 'list'] as const;
export const dealCountsKey = () => [...DEALS_KEY, 'counts'] as const;
export const dealFiltersKey = () => [...DEALS_KEY, 'filters'] as const;
export const dealAssigneesKey = () => [...DEALS_KEY, 'assignees'] as const;
export const dealCardsKey = () => [...DEALS_KEY, 'card'] as const;
export const dealCardKey = (id: string) => [...dealCardsKey(), id] as const;
export const customerCardsKey = () => [...DEALS_KEY, 'customer'] as const;
export const customerCardKey = (id: string) => [...customerCardsKey(), id] as const;
/** The list of the «Клиенты» section (stage 10, part 46): under DEALS_KEY, so `resync` reads it. */
export const customerListsKey = () => [...DEALS_KEY, 'customers'] as const;
export const crmTagsKey = (prefix: string) => [...DEALS_KEY, 'tags', prefix] as const;
/** The queue «Сегодня» (stage 8, part 7): under DEALS_KEY, so `resync` reads it again too. */
export const todayKey = () => [...DEALS_KEY, 'today'] as const;
/**
 * The CRM page (stage 10, part 62): under the queue «Сегодня», so every live event that reads the
 * queue again reads the page again, at the queue's pace (`use-realtime.ts`).
 */
export const crmKey = () => [...todayKey(), 'crm'] as const;
export const crmRowsKey = () => [...crmKey(), 'rows'] as const;
/**
 * The calendar of the follow-ups (stage 10, part 107): its lists, the count of the menu, the block
 * of a card — under DEALS_KEY, so `resync` reads them again too.
 */
export const followUpsKey = () => [...DEALS_KEY, 'follow-ups'] as const;
