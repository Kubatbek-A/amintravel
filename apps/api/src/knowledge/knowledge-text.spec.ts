import { describe, expect, it } from 'vitest';
import {
  cleanContent,
  cleanLine,
  cleanTags,
  fold,
  SEARCH_WORDS_MAX,
  searchWords,
} from './knowledge-text.js';

describe('the text of the knowledge base', () => {
  it('drops what the model would read and the administrator would not see, keeping lines, tabs and emoji', () => {
    expect(
      cleanContent(
        '  Строка 1\r\nСтрока\u00A02\u0000\u200B  \r\n\n\n\n\tОтступ\u202E\uFEFF\n👨\u200D👩\u200D👧  ',
      ),
    ).toBe('Строка 1\nСтрока\u00A02\n\n\tОтступ\n👨\u200D👩\u200D👧');
  });

  it('makes a title or a tag one line', () => {
    expect(cleanLine('  Виза \u202Eв\n\tТурцию\u0007 ')).toBe('Виза в Турцию');
    expect(cleanLine('\u200B\u0000 \n')).toBe('');
  });

  it('keeps every tag once, in lower case, without a leading # and without the empty ones', () => {
    expect(cleanTags(['#Визы', 'визы', ' Турция ', '', '##', 'Оплата\nкартой'])).toEqual([
      'визы',
      'турция',
      'оплата картой',
    ]);
  });

  it('folds a text for the search: lower case, ё as е', () => {
    expect(fold('Ёлка и ЁЖ')).toBe('елка и еж');
  });

  it('takes the words of a question: letters and digits, folded, two characters or longer, each once, at most sixteen', () => {
    expect(searchWords('Нужна ли ВИЗА в Турцию? Виза, 30 дней; ёлка — e-mail')).toEqual([
      'нужна',
      'ли',
      'виза',
      'турцию',
      '30',
      'дней',
      'елка',
      'mail',
    ]);
    expect(searchWords('?!… — ,')).toEqual([]);
    expect(searchWords('Төлөмдү бөлүп')).toEqual(['төлөмдү', 'бөлүп']);
    const many = Array.from({ length: 30 }, (_, index) => `слово${index}`).join(' ');
    expect(searchWords(many)).toHaveLength(SEARCH_WORDS_MAX);
    expect(searchWords('а'.repeat(100))).toEqual(['а'.repeat(40)]);
  });
});
