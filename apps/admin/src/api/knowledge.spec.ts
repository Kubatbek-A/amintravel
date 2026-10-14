import { KnowledgeErrorCode } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { ARTICLE_ID, article, OTHER_ARTICLE_ID, summary, versionOf } from '../test/knowledge.js';
import {
  activateKnowledgeVersion,
  disableKnowledgeArticle,
  listKnowledgeArticles,
  listKnowledgeVersions,
  searchKnowledge,
  updateKnowledgeArticle,
} from './knowledge.js';

const INPUT = {
  title: 'Виза в Шенген',
  content: 'Оформляем за 15 дней.',
  language: 'ru' as const,
  tags: ['виза'],
  active: true,
};

/** The requests of the knowledge base (stage 5, part 3), as the API of part 2 takes them. */
describe('the knowledge base API of the admin panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for the articles with only the filters chosen', async () => {
    const api = mockFetch();
    api.on('GET', '/knowledge', { status: 200, body: { articles: [summary()], nextBefore: null } });

    await listKnowledgeArticles({ q: '', language: null, active: null }, undefined);
    await listKnowledgeArticles(
      { q: 'виза шенген', language: 'ky', active: false },
      OTHER_ARTICLE_ID,
    );

    const [first, second] = api.calls();
    expect(first).toMatchObject({ route: 'GET /api/knowledge', search: '' });
    expect(Object.fromEntries(new URLSearchParams(second!.search))).toEqual({
      q: 'виза шенген',
      language: 'ky',
      active: 'false',
      before: OTHER_ARTICLE_ID,
    });
  });

  it('sends an edit with the version it began from, a way back with the version chosen, and switches off', async () => {
    const api = mockFetch();
    api.on('PUT', `/knowledge/${ARTICLE_ID}`, { status: 200, body: article({ version: 4 }) });
    api.on('POST', `/knowledge/${ARTICLE_ID}/activate`, { status: 200, body: article() });
    api.on('DELETE', `/knowledge/${ARTICLE_ID}`, { status: 200, body: article({ active: false }) });

    await expect(updateKnowledgeArticle(ARTICLE_ID, INPUT, 3)).resolves.toMatchObject({
      version: 4,
    });
    await activateKnowledgeVersion(ARTICLE_ID, 1);
    await disableKnowledgeArticle(ARTICLE_ID);

    expect(api.calls().map(({ route, body }) => ({ route, body }))).toEqual([
      { route: `PUT /api/knowledge/${ARTICLE_ID}`, body: { ...INPUT, baseVersion: 3 } },
      { route: `POST /api/knowledge/${ARTICLE_ID}/activate`, body: { version: 1 } },
      { route: `DELETE /api/knowledge/${ARTICLE_ID}`, body: undefined },
    ]);
  });

  it('turns an edit another administrator overtook into the error the dialog names', async () => {
    const api = mockFetch();
    api.on('PUT', `/knowledge/${ARTICLE_ID}`, {
      status: 409,
      body: { statusCode: 409, code: KnowledgeErrorCode.changed, message: 'Changed' },
    });

    await expect(updateKnowledgeArticle(ARTICLE_ID, INPUT, 3)).rejects.toMatchObject({
      status: 409,
      code: KnowledgeErrorCode.changed,
    });
  });

  it('asks the search the question as typed in the customer’s language, and the history page by page', async () => {
    const api = mockFetch();
    api.on('GET', '/knowledge/search', {
      status: 200,
      body: { status: 'not_found', articles: [], message: 'В базе знаний ответа нет.' },
    });
    api.on('GET', `/knowledge/${ARTICLE_ID}/versions`, {
      status: 200,
      body: { versions: [versionOf(20)], nextBefore: null },
    });

    await expect(
      searchKnowledge({ q: 'нужна ли виза & сколько?', language: 'ky' }),
    ).resolves.toMatchObject({ status: 'not_found' });
    await listKnowledgeVersions(ARTICLE_ID, 21);

    const [search, versions] = api.calls();
    expect(Object.fromEntries(new URLSearchParams(search!.search))).toEqual({
      q: 'нужна ли виза & сколько?',
      language: 'ky',
    });
    expect(versions).toMatchObject({
      route: `GET /api/knowledge/${ARTICLE_ID}/versions`,
      search: '?before=21',
    });
  });
});
