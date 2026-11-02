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
  /**
   * What the list is of: its kind and its destination (`hotels:фукуок`). A turn that searched one
   * destination twice sends the later list only; lists without a key are each their own.
   */
  key?: string;
  text: string;
  count: number;
}

/**
 * The lists of a turn with `next` (the customer asked for two destinations at once — 2026-11-02,
 * the owner's test: Hainan and Phu Quoc, one list was sent): in the order of the calls; a list of
 * the same key goes away, the later one goes last.
 */
export function addReplyList(lists: readonly ReplyList[], next: ReplyList): ReplyList[] {
  const kept = next.key === undefined ? [...lists] : lists.filter((list) => list.key !== next.key);
  return [...kept, next];
}

/** The lists of a turn as one message, a blank line between them; null for none. */
export function joinReplyLists(lists: readonly ReplyList[]): ReplyList | null {
  if (lists.length <= 1) return lists[0] ?? null;
  const keys = lists.map((list) => list.key).filter((key) => key !== undefined);
  return {
    kind: lists.some((list) => list.kind === 'hotels') ? 'hotels' : 'variants',
    ...(keys.length === 0 ? {} : { key: keys.join('\n') }),
    text: lists.map((list) => list.text).join('\n\n'),
    count: lists.reduce((sum, list) => sum + list.count, 0),
  };
}
