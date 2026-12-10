/*
 * The search of the words of a customer's question in the texts the suppliers, Booking.com and the
 * web gave of a hotel and a tour (stage 10, part 90 — the owner, 2026-12-10: «сделай так чтобы бот
 * думал и находил и искал инфо у партнеров… но без галлюцинаций»). Deterministic, pure: the model
 * gives the words (Russian and English, the synonyms it thinks of), the code finds the sentences
 * that have them and gives the model those sentences word for word, each with its source — never an
 * answer of its own. Case, «ё» and the simple endings of Russian and English do not matter.
 */

/** A text of a source: `source` — its code, `label` — what it is (for the model and the trace). */
export interface SourceText {
  source: string;
  label: string;
  /** When the data was got (`YYYY-MM-DD`); null — not known. */
  asOf: string | null;
  text: string;
  /** The page of a quote of the web (stage 10, part 90): the trace and the manager see it. */
  url?: string;
}

/** A sentence of a source that has some of the words, as it is written. */
export interface SourceFragment {
  source: string;
  label: string;
  asOf: string | null;
  url?: string;
  text: string;
  /** The keywords it has, in the order they were given. */
  matched: string[];
}

/** The longest fragment: a longer sentence is cut round the first word found. */
export const FACT_FRAGMENT_MAX_CHARS = 320;
/** All the fragments of one answer at most, in characters. */
export const FACT_FRAGMENTS_MAX_CHARS = 2_400;
/** The fragments of one variant at most. */
export const FACT_FRAGMENTS_MAX = 8;

/** A word of a keyword: its stem, found at the start of a word of the text; `whole` — the word itself. */
interface TermWord {
  stem: string;
  whole: boolean;
}
/** A keyword as the search reads it: its words one after the other. */
export interface KeywordTerm {
  keyword: string;
  words: TermWord[];
}

/** Russian endings, the longest first: a stem keeps 3 letters at least. */
const RU_ENDINGS = [
  'ами',
  'ями',
  'ого',
  'его',
  'ому',
  'ему',
  'ыми',
  'ими',
  'ах',
  'ях',
  'ов',
  'ев',
  'ей',
  'ой',
  'ый',
  'ий',
  'ая',
  'яя',
  'ое',
  'ее',
  'ые',
  'ие',
  'ом',
  'ем',
  'ам',
  'ям',
  'ую',
  'юю',
  'ых',
  'их',
  'а',
  'я',
  'ы',
  'и',
  'е',
  'о',
  'у',
  'ю',
  'ь',
  'й',
];

/** Lower case and «ё» as «е», one character for one: the places of the text stay. */
export function normalized(text: string): string {
  return Array.from(text, (char) => {
    const lower = char.toLowerCase();
    return lower.length === char.length ? lower : char;
  })
    .join('')
    .replace(/ё/gu, 'е');
}

const WORD = /[\p{L}\p{N}]+/gu;

/** The stem of a normalized word: short words whole, Russian without its ending, English without a plural. */
function stemOf(word: string): TermWord {
  if ([...word].length <= 3) return { stem: word, whole: true };
  if (/\p{Script=Cyrillic}/u.test(word)) {
    const ending = RU_ENDINGS.find((one) => word.endsWith(one) && word.length - one.length >= 3);
    return { stem: ending === undefined ? word : word.slice(0, -ending.length), whole: false };
  }
  if (/(?:s|x|z|ch|sh)es$/u.test(word) && word.length > 5) {
    return { stem: word.slice(0, -2), whole: false };
  }
  if (/[^sui]s$/u.test(word)) return { stem: word.slice(0, -1), whole: false };
  return { stem: word, whole: false };
}

/** The keywords as the search reads them; empty ones and the same terms again dropped. */
export function keywordTerms(keywords: readonly string[]): KeywordTerm[] {
  const terms: KeywordTerm[] = [];
  const seen = new Set<string>();
  for (const raw of keywords) {
    const keyword = normalized(raw).replace(/\s+/gu, ' ').trim();
    const words = (keyword.match(WORD) ?? []).map(stemOf);
    if (words.length === 0) continue;
    const key = JSON.stringify(words);
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push({ keyword, words });
  }
  return terms;
}

interface Token {
  word: string;
  start: number;
  end: number;
}

const fits = (token: Token, word: TermWord): boolean =>
  word.whole ? token.word === word.stem : token.word.startsWith(word.stem);

/** Words that end with a dot that is no end of a sentence. */
const ABBREVIATIONS = new Set([
  'bros',
  'st',
  'mr',
  'mrs',
  'dr',
  'inc',
  'ltd',
  'co',
  'jr',
  'ул',
  'г',
  'д',
  'м',
  'км',
  'мин',
  'см',
  'пр',
  'им',
  'тел',
  'т',
  'е',
  'к',
]);

/** The [start, end) of the sentence round `at`: up to `.!?` before a new sentence, `;` or a new line. */
function sentenceAt(text: string, lower: string, at: number): [number, number] {
  const isEnd = (index: number): boolean => {
    const char = text[index];
    if (char === '\n' || char === ';') return true;
    if (char !== '.' && char !== '!' && char !== '?') return false;
    const next = text.slice(index + 1);
    if (next !== '' && !/^\s/u.test(next)) return false;
    if (char === '.') {
      const before = /([\p{L}]+)$/u.exec(lower.slice(0, index))?.[1];
      if (before !== undefined && ABBREVIATIONS.has(before)) return false;
    }
    return true;
  };
  let start = at;
  while (start > 0 && !isEnd(start - 1)) start -= 1;
  let end = at;
  while (end < text.length && !isEnd(end)) end += 1;
  if (end < text.length && text[end] !== '\n' && text[end] !== ';') end += 1;
  while (start < end && /\s/u.test(text[start]!)) start += 1;
  while (end > start && /\s/u.test(text[end - 1]!)) end -= 1;
  return [start, end];
}

/** The sentence, or its part round `at` within FACT_FRAGMENT_MAX_CHARS, «…» where cut. */
function cut(text: string, [start, end]: [number, number], at: number): string {
  if (end - start <= FACT_FRAGMENT_MAX_CHARS) return text.slice(start, end);
  const half = Math.floor(FACT_FRAGMENT_MAX_CHARS / 2);
  let from = Math.max(start, at - half);
  const to = Math.min(end, from + FACT_FRAGMENT_MAX_CHARS);
  from = Math.max(start, to - FACT_FRAGMENT_MAX_CHARS);
  return `${from > start ? '…' : ''}${text.slice(from, to).trim()}${to < end ? '…' : ''}`;
}

/**
 * The sentences of `texts` that have some of `keywords`, each once, with the keywords it has: the
 * ones with more of the keywords first, then in the order of the texts and of their places; at most
 * `max` and FACT_FRAGMENTS_MAX_CHARS in all (a fragment that would pass it is left out).
 */
export function findFragments(
  texts: readonly SourceText[],
  keywords: readonly string[],
  options: { max?: number; maxChars?: number } = {},
): SourceFragment[] {
  const terms = keywordTerms(keywords);
  if (terms.length === 0) return [];
  const found: (SourceFragment & { order: number; place: number })[] = [];
  texts.forEach((source, order) => {
    const lower = normalized(source.text);
    const tokens: Token[] = [...lower.matchAll(WORD)].map((match) => ({
      word: match[0],
      start: match.index,
      end: match.index + match[0].length,
    }));
    const sentences = new Map<
      number,
      { range: [number, number]; at: number; matched: Set<number> }
    >();
    terms.forEach((term, termIndex) => {
      for (let index = 0; index + term.words.length <= tokens.length; index += 1) {
        if (!term.words.every((word, step) => fits(tokens[index + step]!, word))) continue;
        const at = tokens[index]!.start;
        const range = sentenceAt(source.text, lower, at);
        const kept = sentences.get(range[0]);
        if (kept === undefined)
          sentences.set(range[0], { range, at, matched: new Set([termIndex]) });
        else kept.matched.add(termIndex);
      }
    });
    for (const { range, at, matched } of sentences.values()) {
      found.push({
        source: source.source,
        label: source.label,
        asOf: source.asOf,
        ...(source.url === undefined ? {} : { url: source.url }),
        text: cut(source.text, range, at),
        matched: [...matched].sort((a, b) => a - b).map((index) => terms[index]!.keyword),
        order,
        place: range[0],
      });
    }
  });
  found.sort(
    (one, other) =>
      other.matched.length - one.matched.length ||
      one.order - other.order ||
      one.place - other.place,
  );
  const max = options.max ?? FACT_FRAGMENTS_MAX;
  const maxChars = options.maxChars ?? FACT_FRAGMENTS_MAX_CHARS;
  const out: SourceFragment[] = [];
  let chars = 0;
  const seen = new Set<string>();
  for (const one of found) {
    if (out.length >= max) break;
    const fragment: SourceFragment = {
      source: one.source,
      label: one.label,
      asOf: one.asOf,
      ...(one.url === undefined ? {} : { url: one.url }),
      text: one.text,
      matched: one.matched,
    };
    const key = normalized(fragment.text);
    if (seen.has(key)) continue;
    if (chars + fragment.text.length > maxChars) continue;
    seen.add(key);
    chars += fragment.text.length;
    out.push(fragment);
  }
  return out;
}
