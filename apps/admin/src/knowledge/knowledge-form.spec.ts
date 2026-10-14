import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_TAG_MAX,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { article } from '../test/knowledge.js';
import {
  articleInput,
  articleProblems,
  charCount,
  formOf,
  languageOf,
  NEW_ARTICLE,
  parseTags,
  sameArticle,
} from './knowledge-form.js';

/** The rules of the article dialog of the knowledge base (stage 5, part 3). */
describe('the article form of the knowledge base', () => {
  it('reads the tags from one line: trimmed, without empty ones and repeats in any case', () => {
    expect(parseTags('виза,  Шенген , ,ВИЗА, шенген')).toEqual(['виза', 'Шенген']);
    expect(parseTags('   ')).toEqual([]);
  });

  it('gives the API the article as typed, the tags as a list', () => {
    const form = formOf(article({ active: false }));

    expect(form.tags).toBe('виза, шенген');
    expect(articleInput({ ...form, tags: 'оплата,рассрочка ' })).toEqual({
      title: 'Виза в Шенген',
      content: 'Шенгенскую визу оформляем за 15 дней.',
      language: 'ru',
      tags: ['оплата', 'рассрочка'],
      active: false,
    });
  });

  it('counts a change of any field, but not spaces around the commas of the tags', () => {
    const start = formOf(article());

    expect(sameArticle({ ...start, tags: ' виза ,шенген,' }, start)).toBe(true);
    for (const change of [
      { title: 'Виза' },
      { content: 'Другой текст.' },
      { language: 'ky' as const },
      { tags: 'шенген, виза' },
      { active: false },
    ]) {
      expect(sameArticle({ ...start, ...change }, start)).toBe(false);
    }
  });

  it('refuses what the API would refuse: an empty title or text, the limits of the contract', () => {
    const tooMany = Array.from({ length: KNOWLEDGE_TAGS_MAX + 1 }, (_, i) => `тег${i}`).join(',');

    expect(articleProblems(formOf(article()))).toEqual({});
    expect(articleProblems(NEW_ARTICLE)).toEqual({ title: 'required', content: 'required' });
    expect(articleProblems({ ...NEW_ARTICLE, title: '  ', content: '\n' })).toEqual({
      title: 'required',
      content: 'required',
    });
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: 'т'.repeat(KNOWLEDGE_TITLE_MAX + 1),
        content: 'т'.repeat(KNOWLEDGE_CONTENT_MAX + 1),
        tags: tooMany,
      }),
    ).toEqual({ title: 'tooLong', content: 'tooLong', tags: 'tooMany' });
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: 'т'.repeat(KNOWLEDGE_TITLE_MAX),
        content: 'т'.repeat(KNOWLEDGE_CONTENT_MAX),
        tags: `виза, ${'т'.repeat(KNOWLEDGE_TAG_MAX + 1)}`,
      }),
    ).toEqual({ tags: 'tooLong' });
  });

  it('counts an emoji as one character, as the contract and `length` of the API do', () => {
    expect(charCount('Оплата 💳')).toBe(8);
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: '💳'.repeat(KNOWLEDGE_TITLE_MAX),
        content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX),
        tags: '💳'.repeat(KNOWLEDGE_TAG_MAX),
      }),
    ).toEqual({});
    expect(
      articleProblems({
        ...NEW_ARTICLE,
        title: 'т',
        content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX + 1),
      }),
    ).toEqual({ content: 'tooLong' });
  });

  it('takes a language of the select, and Russian for anything else', () => {
    expect(languageOf('ky')).toBe('ky');
    expect(languageOf('en')).toBe('ru');
  });
});
