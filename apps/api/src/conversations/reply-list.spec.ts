import { describe, expect, it } from 'vitest';
import { addReplyList, joinReplyLists, refreshReplyLists, type ReplyList } from './reply-list.js';

const list = (key: string, text: string, count: number): ReplyList => ({
  kind: 'hotels',
  key,
  text,
  count,
});

describe('the lists of one turn (stage 6, part 5g: two destinations asked at once)', () => {
  it('keeps the lists of two destinations in the order of the calls and joins them with a blank line', () => {
    const lists = addReplyList(
      addReplyList([], list('hotels:хайнань', 'Хайнань\n№1 A', 1)),
      list('hotels:фукуок', 'Фукуок\n№1 B\n№2 C', 2),
    );

    expect(joinReplyLists(lists)).toEqual({
      kind: 'hotels',
      key: 'hotels:хайнань\nhotels:фукуок',
      text: 'Хайнань\n№1 A\n\nФукуок\n№1 B\n№2 C',
      count: 3,
    });
  });

  it('replaces an earlier list of the same destination with the later one, which goes last', () => {
    const lists = [
      list('hotels:фукуок', 'Фукуок 3★', 5),
      list('hotels:хайнань', 'Хайнань', 5),
      list('hotels:фукуок', 'Фукуок 4★', 4),
    ].reduce(addReplyList, [] as ReplyList[]);

    expect(lists.map((one) => one.text)).toEqual(['Хайнань', 'Фукуок 4★']);
  });

  it('keeps a list without a key as a list of its own', () => {
    const lists = [
      { kind: 'variants' as const, text: 'Варианты', count: 2 },
      { kind: 'variants' as const, text: 'Ещё варианты', count: 3 },
    ].reduce(addReplyList, [] as ReplyList[]);

    expect(lists).toHaveLength(2);
    expect(joinReplyLists(lists)?.kind).toBe('variants');
  });

  it('is null for no list', () => {
    expect(joinReplyLists([])).toBeNull();
  });
});

describe('the lists of a turn with the links found meanwhile (stage 6, part 5h)', () => {
  const hotels = (text: string): ReplyList => ({ kind: 'hotels', key: 'hotels:x', text, count: 1 });

  it('writes a list again once its searches are done, and drops what only the turn needs', async () => {
    let finish: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const waiting = refreshReplyLists(
      [
        {
          ...hotels('№1 Kompas page'),
          refresh: { done, list: () => Promise.resolve(hotels('№1 Booking')) },
        },
        hotels('other'),
      ],
      5_000,
    );
    finish();
    const lists = await waiting;
    expect(lists).toEqual([hotels('№1 Booking'), hotels('other')]);
    expect(lists.every((list) => !('refresh' in list))).toBe(true);
  });

  it('waits no longer than it may, and keeps a list it cannot write again', async () => {
    const never = new Promise<void>(() => undefined);
    const started = Date.now();
    const lists = await refreshReplyLists(
      [
        {
          ...hotels('one'),
          refresh: { done: never, list: () => Promise.resolve(hotels('one again')) },
        },
        { ...hotels('two'), refresh: { done: never, list: () => Promise.reject(new Error('db')) } },
        { ...hotels('three'), refresh: { done: never, list: () => Promise.resolve(null) } },
      ],
      30,
    );
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(lists.map((list) => list.text)).toEqual(['one again', 'two', 'three']);
    expect(await refreshReplyLists([hotels('plain')], 30)).toEqual([hotels('plain')]);
  });
});
