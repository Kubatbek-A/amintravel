/** Where the page of the privacy policy is served (web, outside `/api`; stage 6, part 4). */
export const PRIVACY_PATH = '/privacy';

/** The address of the page the AI links before a lead: `https://<DOMAIN>/privacy`, or null. */
export const PRIVACY_PAGE_URL = Symbol('PRIVACY_PAGE_URL');

/** The page at the domain of the panel (`DOMAIN`); none without it (the tests, `ai-eval`). */
export function privacyPageUrl(domain: string | undefined): string | null {
  return domain === undefined ? null : `https://${domain}${PRIVACY_PATH}`;
}

/** What comes before the link, in the customer's language. */
export const PRIVACY_LINK_LEADS = {
  ru: 'Как мы храним и используем ваши данные:',
  ky: 'Маалыматтарыңыз кантип сакталат жана колдонулат:',
} as const;

/**
 * The reply with the link to the privacy policy at its end (stage 6, part 4; since part 5d — with
 * the reply that makes a lead, unless a reply linked it before: a rule of the code, not a text an
 * administrator edits). Russian unless the customer writes Kyrgyz; a reply that has the link
 * already is left as it is.
 */
export function withPrivacyLink(text: string, url: string, language: 'ru' | 'ky' | null): string {
  if (text.includes(url)) return text;
  return `${text}\n\n${PRIVACY_LINK_LEADS[language ?? 'ru']} ${url}`;
}
