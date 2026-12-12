import { fileMark, type ReplyFile } from './reply-files.js';

/**
 * The list of the offers an AI reply comes with (stage 6, part 5g; the owner's corrections of
 * 2026-10-28): written by the code from the offers the conversation was shown — the places №1,
 * №2, … of the current list, one short link of each hotel, the supplier's words — and sent to the
 * customer as a message of its own before the reply's text (stage 10, part 55: the owner, «сперва
 * надо отправлять подборку»). `kind` — the
 * hotels of `search_tours`, the variants of one hotel of `get_hotel_variants`, or the dates of one
 * hotel of `find_hotel_tours` (stage 9, part 1: `hotel_dates`); `count` — how
 * many offers it lists (the log says it, never the text).
 */
export interface ReplyList {
  /** Stage 10, part 97: `excursions` — the agency's excursion tours of a country. */
  kind: 'hotels' | 'variants' | 'hotel_dates' | 'excursions';
  /**
   * What the list is of: its kind and its destination (`hotels:фукуок`). A turn that searched one
   * destination twice sends the later list only; lists without a key are each their own.
   */
  key?: string;
  text: string;
  count: number;
  /**
   * The messages the list goes in, in order (stage 9, part 3: Instagram — a long list was cut by the
   * channel into parts of 1000 bytes, and its limit stopped the rest): each part a message of its
   * own, cut at the offers only, `text` — the parts joined. None — one message, `text`.
   */
  parts?: string[];
  /**
   * The files among the messages of the list (stage 10, part 99: the photo of a poster of an
   * excursion tour after its text, the PDF of a program), each after `after` of its messages
   * (`parts`, or `text` as the one); none — none.
   */
  files?: { after: number; file: ReplyFile }[];
  /**
   * The list again once the pages with reviews of its hotels, searched meanwhile, are in (stage 6,
   * part 5h): `done` — the searches the tool started; `list` — the list with the links as they are
   * then. Of the turn only: never sent nor kept (refreshReplyLists drops it).
   */
  refresh?: { done: Promise<unknown>; list: () => Promise<ReplyList | null> };
}

/** How long a turn waits for the searches of the links of its lists after its reply (part 5h). */
export const LIST_LINKS_WAIT_MS = 10_000;

/**
 * The lists of a turn with the links found meanwhile (stage 6, part 5h — the owner: «нужно
 * находить отели в букинге обязательно»): the turn waits for the searches its tools started,
 * `waitMs` at most, then writes each list again with the links as they are; a list that cannot be
 * written again stays as it was. Without `refresh` every one.
 */
export async function refreshReplyLists(
  lists: readonly ReplyList[],
  waitMs: number = LIST_LINKS_WAIT_MS,
): Promise<ReplyList[]> {
  const bare = (list: ReplyList): ReplyList => {
    const sent = { ...list };
    delete sent.refresh;
    return sent;
  };
  const waiting = lists.flatMap((list) => (list.refresh === undefined ? [] : [list.refresh.done]));
  if (waiting.length === 0) return lists.map(bare);
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([
    Promise.allSettled(waiting),
    new Promise((resolve) => {
      timer = setTimeout(resolve, waitMs);
    }),
  ]);
  clearTimeout(timer);
  return Promise.all(
    lists.map(async (list) => {
      if (list.refresh === undefined) return list;
      try {
        // A list that now holds fewer offers (Instagram's longer links: stage 9, part 3) stays as
        // it was: the model was told of the offers in it.
        const again = await list.refresh.list();
        return bare(again !== null && again.count >= list.count ? again : list);
      } catch {
        return bare(list);
      }
    }),
  );
}

/**
 * The lists of a turn with `next` (the customer asked for two destinations at once — 2026-11-02,
 * the owner's test: Hainan and Phu Quoc, one list was sent): in the order of the calls; a list of
 * the same key goes away, the later one goes last (the documents it had queued stay with it).
 */
export function addReplyList(lists: readonly ReplyList[], next: ReplyList): ReplyList[] {
  if (next.key === undefined) return [...lists, next];
  const dropped = lists.filter((list) => list.key === next.key);
  const kept = lists.filter((list) => list.key !== next.key);
  // Stage 10, part 99: a document the dropped list queued (filesQueued) is not queued again by the
  // next one — it stays, after the next one's parts.
  const own = new Set((next.files ?? []).map((one) => one.file.url));
  const carried = dropped
    .flatMap((list) => list.files ?? [])
    .filter((one) => one.file.kind === 'document' && !own.has(one.file.url))
    .map((one) => ({ after: (next.parts ?? [next.text]).length, file: one.file }));
  return [
    ...kept,
    carried.length === 0 ? next : { ...next, files: [...(next.files ?? []), ...carried] },
  ];
}

/**
 * The lists of a turn as one message, a blank line between them; null for none. A list with files
 * (stage 10, part 99) makes it parts: each file keeps its place after the parts before it.
 */
export function joinReplyLists(lists: readonly ReplyList[]): ReplyList | null {
  if (lists.length <= 1) return lists[0] ?? null;
  const keys = lists.map((list) => list.key).filter((key) => key !== undefined);
  const partsOf = (list: ReplyList) => list.parts ?? [list.text];
  let before = 0;
  const files = lists.flatMap((list) => {
    const own = (list.files ?? []).map((one) => ({ after: one.after + before, file: one.file }));
    before += partsOf(list).length;
    return own;
  });
  return {
    // Stage 10, part 100: the posters of a search and of a tour named are the excursion tours still.
    kind: lists.some((list) => list.kind === 'hotels')
      ? 'hotels'
      : lists.every((list) => list.kind === 'excursions')
        ? 'excursions'
        : 'variants',
    ...(keys.length === 0 ? {} : { key: keys.join('\n') }),
    text: lists.map((list) => list.text).join('\n\n'),
    count: lists.reduce((sum, list) => sum + list.count, 0),
    ...(lists.some((list) => list.parts !== undefined) || files.length > 0
      ? { parts: lists.flatMap(partsOf) }
      : {}),
    ...(files.length === 0 ? {} : { files }),
  };
}

/**
 * A list as the test chat shows what the customer would get (stage 10, part 99): its parts, and in
 * the place of each file its mark (fileMark), a blank line between them.
 */
export function replyListPreview(list: ReplyList): string {
  if (list.files === undefined || list.files.length === 0) return list.text;
  const parts = list.parts ?? [list.text];
  const shown: string[] = [];
  for (let at = 0; at <= parts.length; at += 1) {
    for (const one of list.files) if (one.after === at) shown.push(fileMark(one.file));
    if (at < parts.length) shown.push(parts[at]!);
  }
  return shown.join('\n\n');
}
