import { cleanContent } from '../knowledge/knowledge-text.js';

/*
 * The texts of a hotel as a supplier writes them (stage 5, part 6: SAMO `Hotels_DETAILS`): the
 * description, the location, the transfer, the note of a photo. A supplier shows them on its site,
 * so they may come as HTML: here they become plain text — tags gone, paragraphs and list items as
 * lines, character references as characters, and nothing of what a page does not show as text
 * (scripts, styles, comments, control and invisible characters). The result is data for a manager
 * and for the model, never markup and never instructions: the admin panel shows it as text, the AI
 * reads it in the output of a tool.
 *
 * One pass over the characters, no regular expression that could go back over the text: an answer
 * of megabytes of unclosed tags must not hold the process.
 */

/** Characters of a supplier's text read, at most: the rest of a runaway answer is not looked at. */
export const HOTEL_TEXT_SOURCE_MAX = 100_000;

/** Elements whose content is not text: dropped with it (an unclosed one, to the end). */
const HIDDEN_ELEMENTS = new Set([
  'script',
  'style',
  'template',
  'noscript',
  'iframe',
  'object',
  'svg',
]);
/** Elements that start a new line, opening or closing: paragraphs, breaks, headings, blocks. */
const LINE_ELEMENTS = new Set([
  'br',
  'p',
  'div',
  'section',
  'article',
  'header',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'dl',
  'dt',
  'dd',
  'table',
  'tr',
  'blockquote',
  'hr',
]);
/** Cells of a table: a space between them. */
const CELL_ELEMENTS = new Set(['td', 'th']);
/** A tag in the text: then the whole text is HTML (its own line breaks are just spaces). */
const ANY_TAG = /<\/?[a-z][a-z0-9]*[\s/>]/i;
/** A character after `<` that opens a tag, a comment, a declaration or an instruction. */
const TAG_START = /[a-z/!?]/i;
/** The name of a tag at the start of what is between `<` and `>`. */
const TAG_NAME = /^\/?([a-z][a-z0-9]*)/i;
/** A character reference: `&amp;`, `&#171;`, `&#xAB;`. */
const ENTITY = /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z][a-z0-9]{1,7}));/gi;

/** The named references a supplier's text is likely to have; another one stays as written. */
const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  laquo: '«',
  raquo: '»',
  mdash: '—',
  ndash: '–',
  minus: '−',
  hellip: '…',
  deg: '°',
  bull: '•',
  middot: '·',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  times: '×',
  euro: '€',
  copy: '©',
  reg: '®',
  trade: '™',
  sup2: '²',
  plusmn: '±',
};

/** What a text cut short ends with. */
const ELLIPSIS = '…';
/** How far back from the limit a cut looks for a space to end on, in characters. */
const CUT_LOOKBACK = 40;

/** The character references of `text` as characters; a reference to no character is dropped. */
function decodeEntities(text: string): string {
  return text.replace(
    ENTITY,
    (
      whole: string,
      decimal: string | undefined,
      hex: string | undefined,
      name: string | undefined,
    ) => {
      if (name !== undefined) return NAMED[name.toLowerCase()] ?? whole;
      const code = decimal === undefined ? Number.parseInt(hex ?? '', 16) : Number(decimal);
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : '';
    },
  );
}

/**
 * The text of HTML: what stands between the tags, a line for each block, `• ` for each item of a
 * list. A tag, a comment or an element without its end takes the rest of the text with it.
 */
function textOfHtml(html: string): string {
  let text = '';
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open === -1) {
      text += html.slice(at);
      break;
    }
    text += html.slice(at, open);
    if (!TAG_START.test(html.charAt(open + 1))) {
      text += '<';
      at = open + 1;
      continue;
    }
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4);
      if (end === -1) break;
      at = end + 3;
      continue;
    }
    const close = html.indexOf('>', open + 1);
    if (close === -1) break;
    const tag = html.slice(open + 1, close);
    at = close + 1;
    const name = TAG_NAME.exec(tag)?.[1]?.toLowerCase() ?? '';
    if (HIDDEN_ELEMENTS.has(name) && !tag.startsWith('/')) {
      const end = new RegExp(`</${name}\\s*>`, 'gi');
      end.lastIndex = at;
      if (end.exec(html) === null) break;
      at = end.lastIndex;
    } else if (name === 'li' && !tag.startsWith('/')) {
      text += '\n• ';
    } else if (LINE_ELEMENTS.has(name)) {
      text += '\n';
    } else if (CELL_ELEMENTS.has(name)) {
      text += ' ';
    }
  }
  return text;
}

/**
 * `text` cut to `max` characters (code points), the `…` included: at a space when there is one
 * near the end, never in the middle of a character.
 */
export function cutText(text: string, max: number): string {
  const characters = [...text];
  if (characters.length <= max) return text;
  const kept = characters.slice(0, Math.max(0, max - 1)).join('');
  const space = kept.search(/\s\S*$/);
  const end = space > 0 && space >= kept.length - CUT_LOOKBACK ? kept.slice(0, space) : kept;
  return `${end.trimEnd()}${ELLIPSIS}`;
}

/**
 * A text of a hotel as the supplier sent it, as plain text of at most `max` characters: its lines
 * kept, markup gone, no spaces at the ends of lines, at most one empty line in a row; undefined
 * when it is not a text or nothing is left of it.
 */
export function hotelText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  let text = value.slice(0, HOTEL_TEXT_SOURCE_MAX);
  if (ANY_TAG.test(text) || text.includes('<!--')) {
    text = textOfHtml(text.replace(/\s+/g, ' '));
  }
  const clean = cleanContent(decodeEntities(text).replaceAll(' ', ' '))
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return clean === '' ? undefined : cutText(clean, max);
}

/** A short text of a supplier (a name, the note of a photo) on one line; undefined when empty. */
export function hotelLine(value: unknown, max: number): string | undefined {
  const text = hotelText(value, HOTEL_TEXT_SOURCE_MAX);
  return text === undefined ? undefined : cutText(text.replace(/\s+/g, ' '), max);
}
