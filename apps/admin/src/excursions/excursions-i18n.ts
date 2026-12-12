import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { excursions } from '../i18n/ru-excursions.js';

/** The i18n namespace of the excursion tours: its texts come with the page's file (stage 10, part 97). */
export const EXCURSIONS_NS = 'excursions';

/**
 * The texts of the excursion tours (`t`) and the panel's common ones (`common`: errors, loading).
 * The namespace joins the panel's i18next the first time the page renders: no request.
 */
export function useExcursionsTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, EXCURSIONS_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, EXCURSIONS_NS, excursions);
  }
  const { t } = useTranslation(EXCURSIONS_NS);
  return { t, common };
}
