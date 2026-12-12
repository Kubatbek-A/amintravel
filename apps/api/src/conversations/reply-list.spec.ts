import { describe, expect, it } from 'vitest';
import { fileMark, filesForChannel, type ReplyFile } from './reply-files.js';
import {
  addReplyList,
  joinReplyLists,
  refreshReplyLists,
  type ReplyList,
  replyListPreview,
} from './reply-list.js';

const PHOTO: ReplyFile = {
  kind: 'image',
  url: 'https://amin.example/api/excursion-files/p1',
  mimeType: 'image/jpeg',
  fileName: 'Великолепный век - Январь–март.jpg',
  caption: null,
};
const PDF: ReplyFile = {
  kind: 'document',
  url: 'https://amin.example/api/excursion-files/d1',
  mimeType: 'application/pdf',
  fileName: 'Великолепный век - программа.pdf',
  caption: 'Программа тура «Великолепный век»',
};

describe('the files among the messages of a list (stage 10, part 99)', () => {
  const posters: ReplyList = {
    kind: 'excursions',
    key: 'excursions:турция',
    text: 'Афиша 1\n\nАфиша 2',
    parts: ['Афиша 1', 'Афиша 2'],
    count: 2,
    files: [
      { after: 1, file: PHOTO },
      { after: 2, file: PDF },
    ],
  };

  it('shows the files in their places for the test chat, the parts between them', () => {
    expect(replyListPreview(posters)).toBe(
      [
        'Афиша 1',
        '🖼️ Фото «Великолепный век - Январь–март.jpg»: https://amin.example/api/excursion-files/p1',
        'Афиша 2',
        '📄 PDF «Великолепный век - программа.pdf»: https://amin.example/api/excursion-files/d1',
      ].join('\n\n'),
    );
    expect(replyListPreview({ kind: 'hotels', text: '№1 Отель', count: 1 })).toBe('№1 Отель');
    expect(fileMark(PHOTO)).toMatch(/^🖼️ Фото/u);
  });

  it('keeps the places of the files when lists are joined: after the parts of the lists before', () => {
    const before: ReplyList = { kind: 'hotels', key: 'hotels:анталия', text: '№1 Отель', count: 1 };
    const joined = joinReplyLists([before, posters])!;
    expect(joined.parts).toEqual(['№1 Отель', 'Афиша 1', 'Афиша 2']);
    expect(joined.files).toEqual([
      { after: 2, file: PHOTO },
      { after: 3, file: PDF },
    ]);
    // Lists without files are joined as before: no parts made up.
    expect(joinReplyLists([before, { ...before, key: 'hotels:сиде' }])!.parts).toBeUndefined();
  });

  it('gives Instagram no document: Zernio sends a text or a photo here', () => {
    expect(filesForChannel([PHOTO, PDF], 'instagram')).toEqual([PHOTO]);
    expect(filesForChannel([PHOTO, PDF], 'whatsapp')).toEqual([PHOTO, PDF]);
  });
});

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

  it('keeps the PDF the dropped list queued (stage 10, part 99), after the parts of the later list; a photo goes with its list', () => {
    const first: ReplyList = {
      kind: 'excursions',
      key: 'excursions:турция',
      text: 'Афиша',
      count: 1,
      files: [
        { after: 1, file: PHOTO },
        { after: 1, file: PDF },
      ],
    };
    const second: ReplyList = {
      kind: 'excursions',
      key: 'excursions:турция',
      text: 'Афиша 1\n\nАфиша 2',
      parts: ['Афиша 1', 'Афиша 2'],
      count: 2,
    };
    const lists = addReplyList([first], second);

    expect(lists).toHaveLength(1);
    expect(lists[0]!.files).toEqual([{ after: 2, file: PDF }]);
    // The later list queued the same document itself: it is not doubled.
    const again = addReplyList([first], { ...second, files: [{ after: 1, file: PDF }] });
    expect(again[0]!.files).toEqual([{ after: 1, file: PDF }]);
    // Nothing queued: nothing carried.
    expect(addReplyList([{ ...first, files: [{ after: 1, file: PHOTO }] }], second)[0]).toBe(
      second,
    );
  });

  it('keeps a list without a key as a list of its own', () => {
    const lists = [
      { kind: 'variants' as const, text: 'Варианты', count: 2 },
      { kind: 'variants' as const, text: 'Ещё варианты', count: 3 },
    ].reduce(addReplyList, [] as ReplyList[]);

    expect(lists).toHaveLength(2);
    expect(joinReplyLists(lists)?.kind).toBe('variants');
  });

  it('keeps the kind of the excursion tours of a search and of a tour named, joined (stage 10, part 100)', () => {
    const posters: ReplyList = {
      kind: 'excursions',
      key: 'excursions:турция',
      text: 'Афиша',
      parts: ['Афиша'],
      count: 1,
    };
    const tour: ReplyList = { ...posters, key: 'excursions:турция:kombi', parts: [] };
    expect(joinReplyLists([posters, tour])?.kind).toBe('excursions');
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
