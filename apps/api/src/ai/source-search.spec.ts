import { describe, expect, it } from 'vitest';
import {
  FACT_FRAGMENT_MAX_CHARS,
  FACT_FRAGMENTS_MAX_CHARS,
  findFragments,
  keywordTerms,
  type SourceText,
} from './source-search.js';

const text = (source: string, value: string): SourceText => ({
  source,
  label: source,
  asOf: null,
  text: value,
});

const YAS_ROOM = text('room', 'King Deluxe Room with Bay View & Yas Theme Park Access');
const KOMPAS = text(
  'operator_description',
  'Отель расположен на острове Яс. Гостям предоставляется по одному билету за каждую ночь проживания в один из парков: SeaWorld, Ferrari World, Yas Waterworld или Warner Bros. World. В отеле 3 ресторана.',
);

describe('the search of the fragments of the sources (stage 10, part 90)', () => {
  it('finds an English phrase and a short word only as a whole word, whatever the case', () => {
    const found = findFragments([YAS_ROOM, KOMPAS], ['theme park', 'YAS']);
    expect(found.map((one) => one.source)).toEqual(['room', 'operator_description']);
    expect(found[0]!.text).toBe('King Deluxe Room with Bay View & Yas Theme Park Access');
    expect(found[0]!.matched).toEqual(['theme park', 'yas']);
    // «Яс» is not «Yas»; «Yas Waterworld» is.
    expect(found[1]!.text).toContain('Yas Waterworld');
    expect(findFragments([text('x', 'Yasmin Hotel')], ['yas'])).toEqual([]);
  });

  it('reads Russian words by their stem: «парки» finds «парков», «бесплатный» — «бесплатно»', () => {
    const found = findFragments([KOMPAS], ['парки', 'бесплатный вход']);
    expect(found).toHaveLength(1);
    expect(found[0]!.text).toBe(
      'Гостям предоставляется по одному билету за каждую ночь проживания в один из парков: SeaWorld, Ferrari World, Yas Waterworld или Warner Bros. World.',
    );
    expect(found[0]!.matched).toEqual(['парки']);
    const free = findFragments(
      [text('x', 'Вход в аквапарк бесплатно для гостей.')],
      ['бесплатный'],
    );
    expect(free.map((one) => one.text)).toEqual(['Вход в аквапарк бесплатно для гостей.']);
  });

  it('takes «ё» for «е» both ways, and English plurals', () => {
    expect(findFragments([text('x', 'Отель обновлён в 2023 году.')], ['обновлен'])).toHaveLength(1);
    expect(findFragments([text('x', 'Номера обновлены в 2023 году.')], ['обновлён'])).toHaveLength(
      1,
    );
    expect(findFragments([text('x', 'Free access to the parks.')], ['park'])).toHaveLength(1);
    expect(findFragments([text('x', 'Free access to the park.')], ['parks'])).toHaveLength(1);
  });

  it('puts first the fragment with more of the words, then the order of the sources', () => {
    const found = findFragments(
      [text('tour', 'Тур с экскурсией.'), text('package', 'Экскурсия по городу и вход в парк.')],
      ['экскурсия', 'парк'],
    );
    expect(found.map((one) => one.source)).toEqual(['package', 'tour']);
  });

  it('cuts a long sentence round the word, and the whole answer to its limit', () => {
    const long = `${'Слово '.repeat(200)}пляж в 50 метрах ${'другое '.repeat(200)}`;
    const [one] = findFragments([text('x', long)], ['пляж']);
    expect(one!.text.length).toBeLessThanOrEqual(FACT_FRAGMENT_MAX_CHARS + 2);
    expect(one!.text).toContain('пляж в 50 метрах');
    expect(one!.text.startsWith('…')).toBe(true);
    expect(one!.text.endsWith('…')).toBe(true);

    const many = Array.from({ length: 40 }, (_, at) =>
      text(`s${at}`, `Предложение ${at} про пляж ${'и ещё слова '.repeat(25)}. Ещё текст.`),
    );
    const all = findFragments(many, ['пляж'], { max: 40 });
    expect(all.length).toBeGreaterThan(3);
    expect(all.length).toBeLessThan(40);
    expect(all.reduce((sum, fragment) => sum + fragment.text.length, 0)).toBeLessThanOrEqual(
      FACT_FRAGMENTS_MAX_CHARS,
    );
    expect(findFragments(many, ['пляж'], { max: 3 })).toHaveLength(3);
  });

  it('joins the matches of one sentence, and finds nothing for words not there or empty', () => {
    const found = findFragments(
      [text('x', 'Пляж песчаный, пляж рядом. Пляж в 100 м. от отеля. Бассейн.')],
      ['пляж'],
    );
    expect(found.map((one) => one.text)).toEqual([
      'Пляж песчаный, пляж рядом.',
      'Пляж в 100 м. от отеля.',
    ]);
    expect(findFragments([KOMPAS], ['аквапарк', 'гольф'])).toEqual([]);
    expect(findFragments([KOMPAS], ['', '  '])).toEqual([]);
    expect(findFragments([], ['парк'])).toEqual([]);
  });

  it('makes the terms: stems, whole short words, phrases; the same term once', () => {
    expect(keywordTerms(['Парки', 'парков', 'Yas', 'theme parks', 'ёлка'])).toEqual([
      { keyword: 'парки', words: [{ stem: 'парк', whole: false }] },
      { keyword: 'yas', words: [{ stem: 'yas', whole: true }] },
      {
        keyword: 'theme parks',
        words: [
          { stem: 'theme', whole: false },
          { stem: 'park', whole: false },
        ],
      },
      { keyword: 'елка', words: [{ stem: 'елк', whole: false }] },
    ]);
  });
});
