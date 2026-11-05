/** The most bytes of UTF-8 one text of Instagram may have (Messaging API: «1000 bytes or less»). */
export const INSTAGRAM_TEXT_MAX_BYTES = 1_000;

/** The boundaries a text is cut at, best first: a paragraph, a line, a sentence, a space. */
const BOUNDARIES: readonly RegExp[] = [/\n\s*\n/g, /\n/g, /[.!?…](?=\s)/g, /\s/g];

/**
 * A text cut into parts of at most `maxBytes` bytes of UTF-8 each, in order: each part ends at the
 * last paragraph within the limit, else the last line, the last sentence, the last space — and
 * only when there is none, at the last whole character (never inside a code point). The parts are
 * trimmed; empty ones are left out.
 */
export function splitText(text: string, maxBytes = INSTAGRAM_TEXT_MAX_BYTES): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest !== '') {
    if (Buffer.byteLength(rest, 'utf8') <= maxBytes) {
      parts.push(rest);
      break;
    }
    const within = rest.slice(0, prefixLength(rest, maxBytes));
    let cut = within.length;
    for (const boundary of BOUNDARIES) {
      const end = lastEnd(within, boundary);
      if (end > 0) {
        cut = end;
        break;
      }
    }
    const part = rest.slice(0, cut).trim();
    if (part !== '') parts.push(part);
    rest = rest.slice(cut).trim();
  }
  return parts;
}

/** How many UTF-16 units of `text` make its longest prefix of whole characters within `maxBytes`. */
function prefixLength(text: string, maxBytes: number): number {
  let bytes = 0;
  let length = 0;
  for (const char of text) {
    bytes += Buffer.byteLength(char, 'utf8');
    if (bytes > maxBytes) break;
    length += char.length;
  }
  return length;
}

/** Where the last match of `boundary` in `text` ends; 0 for none. */
function lastEnd(text: string, boundary: RegExp): number {
  let end = 0;
  for (const match of text.matchAll(boundary)) end = match.index + match[0].length;
  return end;
}
