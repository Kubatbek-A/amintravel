import {
  KNOWLEDGE_ARTICLE_CHARS,
  KNOWLEDGE_RESULTS_CHARS,
  KnowledgeSearchResponseSchema,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  fitArticles,
  KNOWLEDGE_NOT_FOUND,
  type KnowledgeHit,
  knowledgeAnswer,
} from './knowledge-search.js';

const hit = (index: number, content: string, title = `Статья ${index}`): KnowledgeHit => ({
  id: `01923d4e-0000-7000-8000-00000000000${index}`,
  title,
  content,
  language: 'ru',
  updated: '2026-10-15',
});

describe('what the search gives the AI', () => {
  it('gives three articles at most, the text of each to 1 500 characters, all of them to 4 000', () => {
    const long = 'слово '.repeat(400);
    const fitted = fitArticles([hit(1, long), hit(2, long), hit(3, long), hit(4, long)]);

    expect(fitted.map((article) => article.title)).toEqual(['Статья 1', 'Статья 2', 'Статья 3']);
    for (const article of fitted) {
      expect(article.content.length).toBeLessThanOrEqual(KNOWLEDGE_ARTICLE_CHARS);
      expect(article.content.endsWith('слово […]')).toBe(true);
    }
    const total = fitted.reduce(
      (sum, article) => sum + article.title.length + article.content.length,
      0,
    );
    expect(total).toBeLessThanOrEqual(KNOWLEDGE_RESULTS_CHARS);
    expect(total).toBeGreaterThan(KNOWLEDGE_RESULTS_CHARS - 100);
  });

  it('keeps a short text whole and leaves out an article with too little room left', () => {
    const title = 'З'.repeat(200);
    const fitted = fitArticles([
      hit(1, 'Коротко.'),
      hit(2, 'я'.repeat(KNOWLEDGE_ARTICLE_CHARS), title),
      hit(3, 'я'.repeat(KNOWLEDGE_ARTICLE_CHARS), title),
      hit(4, 'Не поместится.', title),
    ]);

    expect(fitted.map((article) => article.content.length)).toEqual([
      'Коротко.'.length,
      KNOWLEDGE_ARTICLE_CHARS,
      KNOWLEDGE_ARTICLE_CHARS,
    ]);
    expect(fitArticles([hit(1, 'я'.repeat(3_900)), hit(2, 'я'.repeat(3_900))])).toHaveLength(2);
    expect(
      fitArticles([
        hit(1, 'я'.repeat(KNOWLEDGE_ARTICLE_CHARS), title),
        hit(2, 'я'.repeat(KNOWLEDGE_ARTICLE_CHARS), title),
        hit(3, 'я'.repeat(KNOWLEDGE_ARTICLE_CHARS), 'З'.repeat(450)),
      ]),
    ).toHaveLength(2);
  });

  it('never cuts an emoji in half', () => {
    const [article] = fitArticles([hit(1, `${'я'.repeat(1_401)}${'😀'.repeat(200)}`)]);

    expect(article!.content).toBe(`${'я'.repeat(1_401)}${'😀'.repeat(47)} […]`);
  });

  it('answers the AI with the articles as data — no language, no way of the search — or with not_found and what to do', () => {
    const found = knowledgeAnswer({ method: 'text', articles: [hit(1, 'Виза не нужна.')] });
    const none = knowledgeAnswer({ method: null, articles: [] });

    expect(found).toEqual({
      status: 'found',
      articles: [
        {
          id: '01923d4e-0000-7000-8000-000000000001',
          title: 'Статья 1',
          content: 'Виза не нужна.',
          updated: '2026-10-15',
        },
      ],
    });
    expect(none).toEqual({ status: 'not_found', articles: [], message: KNOWLEDGE_NOT_FOUND });
    expect(KNOWLEDGE_NOT_FOUND).toContain('менеджер');
    // Stage 9, part 3 (ai-eval ru-56): an answer of the hotel's text is not handed over.
    expect(KNOWLEDGE_NOT_FOUND).toContain('Если ответ есть в get_hotel_info или get_offer_details');
    expect(KnowledgeSearchResponseSchema.parse(found)).toEqual(found);
    expect(KnowledgeSearchResponseSchema.parse(none)).toEqual(none);
  });
});
