import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { deals } from '../i18n/ru-deals.js';

/** The i18n namespace of the «Сделки» section: its texts come with the section's file. */
export const DEALS_NS = 'deals';

/**
 * The texts of the section (`t`) and the panel's common ones (`common`: errors, loading, channels).
 * The namespace joins the panel's i18next the first time the section renders: no request.
 */
export function useDealsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, DEALS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, DEALS_NS, deals);
  }
  const { t } = useTranslation(DEALS_NS);
  return { t, common };
}
