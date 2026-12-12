import type { ReactNode } from 'react';

/**
 * A mark of WhatsApp around words: `*жирный*`, `_курсив_`, `~зачёркнутый~` — not inside a word
 * («a_b_c», «5*»), no space just inside the marks.
 */
const MARK = /(?<![\p{L}\p{N}])([*_~])(?!\s)([^*_~\n]+?)(?<!\s)\1(?![\p{L}\p{N}])/gu;

/**
 * A text with the marks of WhatsApp drawn as the customer sees them (stage 10, part 100: the test
 * chat shows the posters of the excursion tours as WhatsApp does): the marks gone, the words bold,
 * italic or struck.
 */
export function whatsAppPieces(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const found of text.matchAll(MARK)) {
    if (found.index > at) out.push(text.slice(at, found.index));
    const words = found[2];
    const key = found.index;
    if (found[1] === '*') out.push(<strong key={key}>{words}</strong>);
    else if (found[1] === '_') out.push(<em key={key}>{words}</em>);
    else out.push(<s key={key}>{words}</s>);
    at = found.index + found[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
