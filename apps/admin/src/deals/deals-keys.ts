/**
 * Cache keys of the «Сделки» section (stage 8, part 5). A file of their own: the live updates
 * (`use-realtime.ts`, the main file of the panel) read them, and nothing else of the section.
 */
export const DEALS_KEY = ['deals'] as const;
export const dealListsKey = () => [...DEALS_KEY, 'list'] as const;
export const dealCountsKey = () => [...DEALS_KEY, 'counts'] as const;
export const dealFiltersKey = () => [...DEALS_KEY, 'filters'] as const;
