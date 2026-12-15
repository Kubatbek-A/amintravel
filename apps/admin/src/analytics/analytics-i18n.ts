import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { analytics } from '../i18n/ru-analytics.js';

/** The i18n namespace of «Аналитика»: its texts come with the page's file (stage 10, part 105). */
export const ANALYTICS_NS = 'analytics';

/**
 * The texts of «Аналитика» (`t`) and the panel's common ones (`common`: errors, loading, names).
 * The namespace joins the panel's i18next the first time the page renders: no request.
 */
export function useAnalyticsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, ANALYTICS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, ANALYTICS_NS, analytics);
  }
  const { t } = useTranslation(ANALYTICS_NS);
  return { t, common };
}
