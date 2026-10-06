import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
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
    resources: { translation: typeof ru };
  }
}
