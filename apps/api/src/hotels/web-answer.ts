import * as z from 'zod';
import type { SearchResultPage } from './review-page.js';

/*
 * The answer of a customer's question about a hotel in the web (stage 10, part 90 — the owner,
 * 2026-12-10: «если там нет то в букинге, то в интернете. но без галлюцинаций»): the web search of
 * the model answers with quotes and their addresses (BookingLinkFinder.answer); the code keeps a
 * quote only when the text the search saw of that very address has it word for word. Pure.
 */

/** The quotes kept at most, and the longest and the shortest of them. */
export const WEB_QUOTES_MAX = 3;
export const WEB_QUOTE_MAX = 300;
const WEB_QUOTE_MIN = 12;

/** A quote of a page: its words and its address. */
export interface WebQuote {
  text: string;
  url: string;
}

/** What the model answers, read leniently: a field not right is none. */
export const WebAnswerSchema = z.object({
  quotes: z
    .array(z.object({ text: z.string().max(2_000), url: z.string().max(2_000) }))
    .max(20)
    .catch([]),
});

const words = (text: string): string =>
  text.toLowerCase().replace(/ё/gu, 'е').replace(/\s+/gu, ' ').trim();

/** An address without its fragment and a trailing slash, as two results of one page compare. */
function pageKey(url: string): string | undefined {
  if (!URL.canParse(url)) return undefined;
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
  parsed.hash = '';
  return `${parsed.host.toLowerCase()}${parsed.pathname.replace(/\/+$/u, '')}${parsed.search}`;
}

/**
 * The quotes the results show word for word (case and spaces aside) under their own address, the
 * address of the result kept; each once, WEB_QUOTES_MAX at most. `hotelWords` (none — any): the
 * result keeps only if its title or address has one of them — a page of the hotel, not of a
 * neighbour or of a list.
 */
export function checkQuotes(
  quotes: readonly WebQuote[],
  results: readonly SearchResultPage[],
  hotelWords: readonly string[] = [],
): WebQuote[] {
  const kept: WebQuote[] = [];
  const seen = new Set<string>();
  for (const quote of quotes) {
    if (kept.length >= WEB_QUOTES_MAX) break;
    const text = quote.text.replace(/\s+/gu, ' ').trim();
    if (text.length < WEB_QUOTE_MIN || text.length > WEB_QUOTE_MAX) continue;
    const key = pageKey(quote.url);
    if (key === undefined) continue;
    const said = words(text);
    if (seen.has(said)) continue;
    const result = results.find(
      (one) =>
        pageKey(one.url) === key &&
        one.snippet != null &&
        words(one.snippet).includes(said) &&
        (hotelWords.length === 0 ||
          hotelWords.some((word) => words(`${one.title ?? ''} ${one.url}`).includes(word))),
    );
    if (result === undefined) continue;
    seen.add(said);
    kept.push({ text, url: result.url });
  }
  return kept;
}
