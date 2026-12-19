import {
  ApiErrorSchema,
  KNOWLEDGE_CONTENT_MAX as CONTRACT_CONTENT_MAX,
  KNOWLEDGE_LANGUAGES as CONTRACT_LANGUAGES,
  KNOWLEDGE_TAGS_MAX as CONTRACT_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX as CONTRACT_TITLE_MAX,
  KnowledgeArticleSchema,
  KnowledgeListResponseSchema,
  KnowledgeSearchResponseSchema,
  KnowledgeVersionSchema,
  KnowledgeVersionsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  KNOWLEDGE_CONTENT_MAX,
  KNOWLEDGE_LANGUAGES,
  KNOWLEDGE_TAGS_MAX,
  KNOWLEDGE_TITLE_MAX,
  knowledgeArticles,
  managers,
} from '../src/db/schema.js';
import { KNOWLEDGE_NOT_FOUND } from '../src/knowledge/knowledge-search.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { dropMigrationData } from './support/migration-data.js';
import { createLogCapture } from './support/log-capture.js';

const UNKNOWN = '01923d4e-0000-7000-8000-000000000000';
const VISA = {
  title: 'Виза в Турцию',
  content: 'Гражданам Кыргызстана виза в Турцию не нужна до 30 дней.',
  language: 'ru',
  tags: ['визы'],
};

/**
 * `/api/knowledge` (stage 5, part 2): the articles of the knowledge base for administrators — the
 * list, an article, a new one, an edit by version, going back, switching off, the history and what
 * the AI would get for a question. A database of its own, migrated: no other file meets these
 * articles.
 */
describe('the knowledge base of the «AI» section', () => {
  const log = createLogCapture();
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    // Without the article of migration 0134 (stage 10, part 110): the test writes its own.
    await dropMigrationData(database.url);
    app = await createTestApp({
      databaseUrl: database.url,
      logLevel: 'info',
      logDestination: log.destination,
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? admin).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });
  const create = async (body: object = VISA) => {
    const res = await call('POST', '/knowledge', { body });
    expect(res.statusCode).toBe(201);
    return KnowledgeArticleSchema.parse(res.json());
  };

  it('agrees with the table on the languages and the limits', () => {
    expect([...CONTRACT_LANGUAGES]).toEqual([...KNOWLEDGE_LANGUAGES]);
    expect(CONTRACT_TITLE_MAX).toBe(KNOWLEDGE_TITLE_MAX);
    expect(CONTRACT_CONTENT_MAX).toBe(KNOWLEDGE_CONTENT_MAX);
    expect(CONTRACT_TAGS_MAX).toBe(KNOWLEDGE_TAGS_MAX);
  });

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });
    const article = await create();

    for (const [method, url, body] of [
      ['GET', '/knowledge', undefined],
      ['GET', `/knowledge/search?q=${encodeURIComponent('виза')}`, undefined],
      ['GET', `/knowledge/${article.id}`, undefined],
      ['POST', '/knowledge', VISA],
      ['PUT', `/knowledge/${article.id}`, { ...VISA, active: true, baseVersion: 1 }],
      ['DELETE', `/knowledge/${article.id}`, undefined],
      ['GET', `/knowledge/${article.id}/versions`, undefined],
      ['GET', `/knowledge/${article.id}/versions/1`, undefined],
      ['POST', `/knowledge/${article.id}/activate`, { version: 1 }],
    ] as const) {
      const refused = await call(method, url, { as: manager, ...(body && { body }) });
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await call(method, url, { as: null, ...(body && { body }) })).statusCode).toBe(401);
    }
    expect(
      KnowledgeArticleSchema.parse((await call('GET', `/knowledge/${article.id}`)).json()),
    ).toMatchObject({ active: true, version: 1 });
  });

  it('creates an article, switched on and without tags unless it says otherwise, reads it and lists it without its text', async () => {
    const plain = await create({
      title: 'Оплата',
      content: 'Картой или наличными.',
      language: 'ky',
    });
    const visa = await create({ ...VISA, title: 'Виза в ОАЭ', tags: ['визы', 'ОАЭ'] });

    expect(plain).toMatchObject({ tags: [], active: true, version: 1, language: 'ky' });
    expect(
      KnowledgeArticleSchema.parse((await call('GET', `/knowledge/${visa.id}`)).json()),
    ).toEqual(visa);
    const list = KnowledgeListResponseSchema.parse(
      (await call('GET', `/knowledge?q=${encodeURIComponent('оаэ')}&active=true`)).json(),
    );
    expect(list).toEqual({
      articles: [
        {
          id: visa.id,
          active: true,
          language: 'ru',
          tags: ['визы', 'оаэ'],
          title: 'Виза в ОАЭ',
          version: 1,
          length: VISA.content.length,
          updatedAt: visa.updatedAt,
        },
      ],
      nextBefore: null,
    });
    expect(
      KnowledgeListResponseSchema.parse(
        (await call('GET', '/knowledge?language=ky')).json(),
      ).articles.map((article) => article.id),
    ).toEqual([plain.id]);
  });

  it('edits by version: the next one, none for the same text, 409 for an edit begun on an older one', async () => {
    const article = await create();

    const edited = await call('PUT', `/knowledge/${article.id}`, {
      body: {
        ...VISA,
        content: 'Виза не нужна, нужен загранпаспорт.',
        active: true,
        baseVersion: 1,
      },
    });
    const same = await call('PUT', `/knowledge/${article.id}`, {
      body: {
        ...VISA,
        content: 'Виза не нужна, нужен загранпаспорт.',
        active: true,
        baseVersion: 2,
      },
    });
    const stale = await call('PUT', `/knowledge/${article.id}`, {
      body: { ...VISA, content: 'Поверх чужой правки.', active: true, baseVersion: 1 },
    });

    expect(edited.statusCode).toBe(200);
    expect(KnowledgeArticleSchema.parse(edited.json())).toMatchObject({ version: 2 });
    expect(same.statusCode).toBe(200);
    expect(KnowledgeArticleSchema.parse(same.json())).toMatchObject({ version: 2 });
    expect(stale.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(stale.json()).code).toBe('KNOWLEDGE_ARTICLE_CHANGED');
    const history = KnowledgeVersionsResponseSchema.parse(
      (await call('GET', `/knowledge/${article.id}/versions`)).json(),
    );
    expect(history.versions.map((version) => [version.version, version.createdBy])).toEqual([
      [2, admin.manager.name],
      [1, admin.manager.name],
    ]);
    expect(JSON.stringify(history)).not.toContain('загранпаспорт');
    expect(
      KnowledgeVersionSchema.parse(
        (await call('GET', `/knowledge/${article.id}/versions/1`)).json(),
      ),
    ).toMatchObject({ version: 1, content: VISA.content });
  });

  it('goes back to an earlier version, switches an article off, and shows what the AI would get', async () => {
    const article = await create({
      ...VISA,
      title: 'Круизы',
      content: 'Круизы по Средиземному морю — по запросу.',
      tags: [],
    });
    await call('PUT', `/knowledge/${article.id}`, {
      body: {
        ...VISA,
        title: 'Круизы',
        content: 'Круизов нет.',
        tags: [],
        active: true,
        baseVersion: 1,
      },
    });

    const back = await call('POST', `/knowledge/${article.id}/activate`, { body: { version: 1 } });
    const found = KnowledgeSearchResponseSchema.parse(
      (await call('GET', `/knowledge/search?q=${encodeURIComponent('круиз море')}`)).json(),
    );
    const off = await call('DELETE', `/knowledge/${article.id}`);
    const none = KnowledgeSearchResponseSchema.parse(
      (await call('GET', `/knowledge/search?q=${encodeURIComponent('круиз море')}`)).json(),
    );

    expect(back.statusCode).toBe(200);
    expect(KnowledgeArticleSchema.parse(back.json())).toMatchObject({
      version: 3,
      content: 'Круизы по Средиземному морю — по запросу.',
    });
    expect(
      KnowledgeVersionsResponseSchema.parse(
        (await call('GET', `/knowledge/${article.id}/versions`)).json(),
      ).versions[0],
    ).toMatchObject({ version: 3, restoredFrom: 1 });
    expect(found).toEqual({
      status: 'found',
      articles: [
        {
          id: article.id,
          title: 'Круизы',
          content: 'Круизы по Средиземному морю — по запросу.',
          updated: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string,
        },
      ],
    });
    expect(off.statusCode).toBe(200);
    expect(KnowledgeArticleSchema.parse(off.json())).toMatchObject({ active: false, version: 3 });
    expect(none).toEqual({ status: 'not_found', articles: [], message: KNOWLEDGE_NOT_FOUND });
  });

  it('answers 404 for an unknown article or version and 400 for a malformed id, version, query or text', async () => {
    const article = await create();
    const notFound = async (
      method: 'GET' | 'PUT' | 'POST' | 'DELETE',
      url: string,
      body?: object,
    ) => {
      const res = await call(method, url, body === undefined ? {} : { body });
      expect(res.statusCode).toBe(404);
      expect(ApiErrorSchema.parse(res.json()).code).toBe('KNOWLEDGE_ARTICLE_NOT_FOUND');
    };

    await notFound('GET', `/knowledge/${UNKNOWN}`);
    await notFound('PUT', `/knowledge/${UNKNOWN}`, { ...VISA, active: true, baseVersion: 1 });
    await notFound('DELETE', `/knowledge/${UNKNOWN}`);
    await notFound('GET', `/knowledge/${UNKNOWN}/versions`);
    await notFound('GET', `/knowledge/${article.id}/versions/9`);
    await notFound('POST', `/knowledge/${article.id}/activate`, { version: 9 });
    for (const [method, url, body] of [
      ['GET', '/knowledge/abc', undefined],
      ['GET', `/knowledge/${article.id}/versions/0`, undefined],
      ['GET', `/knowledge/${article.id}/versions?before=1`, undefined],
      ['GET', '/knowledge?language=en', undefined],
      ['GET', `/knowledge/search?q=${encodeURIComponent('я'.repeat(501))}`, undefined],
      ['POST', '/knowledge', { ...VISA, title: ' ' }],
      ['POST', '/knowledge', { ...VISA, title: '\u200B\u0000' }],
      ['POST', '/knowledge', { ...VISA, content: 'я'.repeat(10_001) }],
      [
        'POST',
        '/knowledge',
        { ...VISA, tags: Array.from({ length: 21 }, (_, index) => `т${index}`) },
      ],
      ['POST', '/knowledge', { ...VISA, author: 'кто-то' }],
      ['PUT', `/knowledge/${article.id}`, { ...VISA, active: true }],
      ['POST', `/knowledge/${article.id}/activate`, { version: 0 }],
    ] as const) {
      const res = await call(method, url, body === undefined ? {} : { body });
      expect([url, res.statusCode]).toEqual([url, 400]);
    }
  });

  it('refuses an administrator who lost the role on the way, and writes nothing', async () => {
    const demoted = await signIn(app, { role: 'admin' });
    await db.update(managers).set({ role: 'manager' }).where(eq(managers.id, demoted.manager.id));
    const before = await db.$count(knowledgeArticles);

    const refused = await call('POST', '/knowledge', { as: demoted, body: VISA });

    expect(refused.statusCode).toBe(403);
    expect(await db.$count(knowledgeArticles)).toBe(before);
  });

  it('logs the changes with ids and numbers, never a title, a text or a question', () => {
    const lines = log.entries().filter((entry) => String(entry['msg']).startsWith('knowledge '));

    expect(lines.map((entry) => entry['msg'])).toEqual(
      expect.arrayContaining([
        'knowledge article created',
        'knowledge article edited',
        'knowledge article unchanged',
        'knowledge article restored',
        'knowledge article switched',
        'knowledge change refused',
      ]),
    );
    const text = log.text();
    for (const word of ['Виза', 'Турц', 'Круиз', 'круиз', 'загранпаспорт', 'Оплата', 'Картой']) {
      expect(text).not.toContain(word);
    }
  });

  it('counts an emoji as one character, as the contract and the table do', async () => {
    const full = await create({
      title: '💳'.repeat(KNOWLEDGE_TITLE_MAX),
      content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX),
      language: 'ru',
    });

    expect(full.length).toBe(KNOWLEDGE_CONTENT_MAX);
    const tooLong = await call('POST', '/knowledge', {
      body: { ...VISA, content: '💳'.repeat(KNOWLEDGE_CONTENT_MAX + 1) },
    });
    expect(tooLong.statusCode).toBe(400);
  });
});
