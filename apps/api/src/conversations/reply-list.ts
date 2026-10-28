/**
 * The list of the offers an AI reply comes with (stage 6, part 5g; the owner's corrections of
 * 2026-10-28): written by the code from the offers the conversation was shown — the places №1,
 * №2, … of the current list, one short link of each hotel, the supplier's words — and sent to the
 * customer as a message of its own right after the reply's text, before the photos. `kind` — the
 * hotels of `search_tours`, or the variants of one hotel of `get_hotel_variants`; `count` — how
 * many offers it lists (the log says it, never the text).
 */
export interface ReplyList {
  kind: 'hotels' | 'variants';
  text: string;
  count: number;
}
