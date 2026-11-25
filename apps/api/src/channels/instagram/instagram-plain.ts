/**
 * Instagram Direct shows a text as it is: `*bold*` comes to the customer with its stars (stage 9,
 * part 1; the owner, 2026-11-12). The prompt of the channel tells the model to write no marks; this
 * is the code's insurance for the replies where it wrote them all the same.
 */

/** `[text](https://…)`: a link of Markdown. */
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
/** `# Heading` at the start of a line. */
const HEADING = /^[ \t]*#{1,6}[ \t]+/gm;
/**
 * A point of a list at the start of a line: «- », «– », «— », «• », «* » (stage 10, part 32b: the
 * owner's pictures of 25.11 — Instagram makes the lines of «- » a list of its own, with «·» and an
 * indent). It becomes INSTAGRAM_POINT, as the prompt of the channel tells the model (migration 0070).
 */
const POINT = /^[ \t]*[-–—•*][ \t]+/gmu;
/** The mark of a point of Instagram (the draft of the task of 25.11). */
export const INSTAGRAM_POINT = '▫️ ';
/** An address: never touched (`_` and `*` inside one are its own). */
const ADDRESS = /https?:\/\/\S+/g;
/**
 * The paired marks, the double ones first: a mark opens after the start, a space or a punctuation
 * mark (never after a letter or a digit — `5*` is a star of a hotel) and before a non-space, and
 * closes after a non-space and before the end, a space or a punctuation mark.
 */
const PAIRED: readonly RegExp[] = ['\\*\\*', '__', '\\*', '_', '~', '`'].map(
  (mark) =>
    new RegExp(
      String.raw`(?<![\p{L}\p{N}_*~\x60])${mark}(?=[^\s])([^\n]*?[^\s*_~\x60])${mark}(?![\p{L}\p{N}_*~\x60])`,
      'gu',
    ),
);

/**
 * A text for Instagram: the paired Markdown marks taken off, a point of a list at the start of a
 * line made INSTAGRAM_POINT (stage 10, part 32b), the rest as it was.
 */
export function instagramPlain(text: string): string {
  const linked = text.replace(LINK, '$1: $2').replace(HEADING, '').replace(POINT, INSTAGRAM_POINT);
  let plain = '';
  let from = 0;
  for (const address of linked.matchAll(ADDRESS)) {
    plain += unmark(linked.slice(from, address.index)) + address[0];
    from = address.index + address[0].length;
  }
  return plain + unmark(linked.slice(from));
}

/** A piece of text without an address, its paired marks taken off (one letter between them too). */
function unmark(piece: string): string {
  return PAIRED.reduce((result, paired) => result.replace(paired, '$1'), piece);
}
