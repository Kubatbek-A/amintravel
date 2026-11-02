import { describe, expect, it } from 'vitest';
import { addReplyList, joinReplyLists, type ReplyList } from './reply-list.js';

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
