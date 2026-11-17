import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { priorityHotels } from '../i18n/ru-priority-hotels.js';

/** The i18n namespace of the agency's hotels: its texts come with the page's file (stage 10, part 1). */
export const PRIORITY_HOTELS_NS = 'priorityHotels';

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
