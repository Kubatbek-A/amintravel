/*
 * The text of the knowledge base as it is kept and searched (stage 5, part 2). An administrator
 * pastes an article from anywhere — a document, a site, a chat — and what the model would read
 * but the administrator would not see is dropped before anything is kept: control characters,
 * the overrides of the direction of writing, zero-width characters, a byte order mark. An article
 * is data for the model whatever it says; this keeps the section showing all of it.
 */

/** Control characters and invisible format characters (Unicode categories Cc and Cf). */
const HIDDEN = /[\p{Cc}\p{Cf}]/gu;
/** The zero-width joiner: emoji are made of it, so it stays. */
const ZWJ = '\u200D';
/** Words of a question the search looks for, at most. */
export const SEARCH_WORDS_MAX = 16;
/** The longest word the search looks for: a longer one is cut. */
const SEARCH_WORD_MAX = 40;

/**
 * The text of an article: its lines (`\r\n` → `\n`) and tabs kept, the hidden characters dropped,
 * no spaces at the ends of lines, no more than one empty line in a row, nothing blank at its ends.
 */
export function cleanContent(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(HIDDEN, (char) => (char === '\n' || char === '\t' || char === ZWJ ? char : ''))
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** One line — a title or a tag: any run of spaces, line breaks and tabs is one space. */
export function cleanLine(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(HIDDEN, (char) => (char === ZWJ ? char : ''))
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Tags: each one line, in lower case, without a leading `#`; no empty or repeated one; in order. */
export function cleanTags(tags: readonly string[]): string[] {
  const kept = new Set<string>();
  for (const tag of tags) {
    const clean = cleanLine(tag).replace(/^#+/, '').trim().toLocaleLowerCase('ru');
    if (clean !== '') kept.add(clean);
  }
  return [...kept];
}

/** The form the search compares: lower case, `ё` as `е` (PostgreSQL's dictionary tells them apart). */
export function fold(text: string): string {
  return text.toLocaleLowerCase('ru').replaceAll('ё', 'е');
}

/**
 * The words of a question the search looks for: letters and digits only (so nothing of the syntax
 * of a text-search query gets in), folded, two characters or longer, each once, at most
 * SEARCH_WORDS_MAX of them, each cut to SEARCH_WORD_MAX.
 */
export function searchWords(query: string): string[] {
  const words = new Set<string>();
  for (const [word] of fold(query.normalize('NFC')).matchAll(/[\p{L}\p{N}]+/gu)) {
    if (word.length < 2) continue;
    words.add(word.slice(0, SEARCH_WORD_MAX));
    if (words.size === SEARCH_WORDS_MAX) break;
  }
  return [...words];
}
