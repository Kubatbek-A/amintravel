import { PRIORITY_HOTEL_BEACH_LINES } from '@amin/contracts';
import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { priorityHotels } from '../i18n/ru-priority-hotels.js';

/** The i18n namespace of the agency's hotels: its texts come with the page's file (stage 10, part 1). */
export const PRIORITY_HOTELS_NS = 'priorityHotels';

/** The words of a line of the beach in the keys of the texts (stage 10, part 7). */
const BEACH_LINE_WORDS = { 1: 'first', 2: 'second', 3: 'farther' } as const;
export type BeachLineWord = (typeof BEACH_LINE_WORDS)[keyof typeof BEACH_LINE_WORDS];

/** The key word of a line of the beach; null — not known (or no line of the list). */
export function beachLineWord(line: number | null): BeachLineWord | null {
  const known = PRIORITY_HOTEL_BEACH_LINES.find((one) => one === line);
  return known === undefined ? null : BEACH_LINE_WORDS[known];
}

/**
 * The texts of the agency's hotels (`t`) and the panel's common ones (`common`: errors, loading).
 * The namespace joins the panel's i18next the first time the page renders: no request.
 */
export function usePriorityHotelsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, PRIORITY_HOTELS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, PRIORITY_HOTELS_NS, priorityHotels);
  }
  const { t } = useTranslation(PRIORITY_HOTELS_NS);
  return { t, common };
}
