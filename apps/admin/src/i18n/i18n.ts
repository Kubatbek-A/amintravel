import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { alertsSystem } from './ru-alerts-system.js';
import type { analytics } from './ru-analytics.js';
import type { deals } from './ru-deals.js';
import type { excursions } from './ru-excursions.js';
import type { knowledge } from './ru-knowledge.js';
import type { priorityHotels } from './ru-priority-hotels.js';
import { ru } from './ru.js';

export const DEFAULT_LANGUAGE = 'ru';

/** A ready i18next instance with the bundled languages; no network request, no detection. */
export function createI18n(): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    resources: { ru: { translation: ru } },
    // React escapes on its own; i18next escaping would double it.
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return instance;
}

declare module 'i18next' {
  interface CustomTypeOptions {
    /**
     * `translation` is bundled; `knowledge` (the knowledge base, stage 5, part 3) is added by its
     * tab when it first opens (knowledge/knowledge-i18n.ts), so its texts stay out of the main file.
     */
    resources: {
      translation: typeof ru;
      knowledge: typeof knowledge;
      /** The alerts of the platform (stage 6, part 2): added by their list (alerts/system-alert-list.tsx). */
      alertsSystem: typeof alertsSystem;
      /** The «Сделки» section (stage 8, part 5): added when it first opens (deals/deals-i18n.ts). */
      deals: typeof deals;
      /** The agency's hotels (stage 10, part 1): added when the page first opens. */
      priorityHotels: typeof priorityHotels;
      /** The agency's excursion tours (stage 10, part 97): added when the page first opens. */
      excursions: typeof excursions;
      /** «Аналитика» (stage 10, part 105): added when the page first opens. */
      analytics: typeof analytics;
    };
  }
}
