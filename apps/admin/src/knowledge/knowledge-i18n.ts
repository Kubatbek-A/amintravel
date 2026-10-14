import { useTranslation } from 'react-i18next';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { knowledge } from '../i18n/ru-knowledge.js';

/** The i18n namespace of the knowledge base: its texts come with the tab's file (stage 5, part 3). */
export const KNOWLEDGE_NS = 'knowledge';

/**
 * The texts of the knowledge base (`t`) and the panel's common ones (`common`: errors, loading).
 * The namespace joins the panel's i18next the first time the tab renders: no request, the texts are
 * in this file's chunk.
 */
export function useKnowledgeTranslation() {
  const { t: common, i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, KNOWLEDGE_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, KNOWLEDGE_NS, knowledge);
  }
  const { t } = useTranslation(KNOWLEDGE_NS);
  return { t, common };
}
