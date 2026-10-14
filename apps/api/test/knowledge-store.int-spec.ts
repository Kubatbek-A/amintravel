import { KNOWLEDGE_PAGE_SIZE, KNOWLEDGE_VERSIONS_PAGE_SIZE } from '@amin/contracts';
import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  knowledgeArticles,
  knowledgeArticleVersions,
  type Manager,
  managers,
} from '../src/db/schema.js';
import {
  type KnowledgeArticleInput,
  KnowledgeConflictError,
  KnowledgeContentError,
  KnowledgeStore,
} from '../src/knowledge/knowledge-store.js';
import { ActorNotAdminError } from '../src/managers/manager-accounts.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/** One line the store logged: its message and fields. */
type Line = Record<string, unknown> & { msg: string };

const VISA: KnowledgeArticleInput = {
  title: 'Виза в Турцию',
  content: 'Гражданам Кыргызстана виза в Турцию не нужна до 30 дней.',
  language: 'ru',
  tags: ['визы', 'Турция'],
  active: true,
};

/**
 * The knowledge store (stage 5, part 2): writing under the access lock of the administrators,
 * versions, going back, switching off, and reading for the section. A database of its own,
 * migrated: the articles of these tests never reach the search of another file.
 */
describe('the knowledge store', () => {
  const created: string[] = [];
  const lines: Line[] = [];
  let pool: pg.Pool;
  let db: Db;
  let store: KnowledgeStore;
  let admin: Manager;
  let manager: Manager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    const record = (fields: Record<string, unknown>, msg: string) => lines.push({ ...fields, msg });
    store = new KnowledgeStore(db, pool, { info: record, warn: record } as unknown as PinoLogger);
    const accounts = await db
      .insert(managers)
      .values([
        {
          email: 'knowledge-admin@example.com',
          name: 'Администратор',
          passwordHash: 'not-a-hash',
          role: 'admin',
        },
        {
          email: 'knowledge-manager@example.com',
          name: 'Менеджер',
          passwordHash: 'not-a-hash',
          role: 'manager',
        },
      ])
      .returning();
    [admin, manager] = accounts as [Manager, Manager];
  });

  afterAll(async () => {
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  /** The versions of an article as rows: number, title, where it was restored from, who wrote it. */
  const versionsOf = (articleId: string) =>
    db
      .select({
        version: knowledgeArticleVersions.version,
        title: knowledgeArticleVersions.title,
        restoredFrom: knowledgeArticleVersions.restoredFrom,
        createdBy: knowledgeArticleVersions.createdBy,
      })
      .from(knowledgeArticleVersions)
      .where(eq(knowledgeArticleVersions.articleId, articleId))
      .orderBy(knowledgeArticleVersions.version);
  /** Whether the article's search column matches the Russian query `words`. */
  const searchedBy = async (articleId: string, words: string) => {
    const [row] = await db
      .select({
        found: sql<boolean>`${knowledgeArticles.search} @@ to_tsquery('russian', ${words})`,
      })
      .from(knowledgeArticles)
      .where(eq(knowledgeArticles.id, articleId));
    return row?.found;
  };

  it('creates an article with its first version, written by the administrator, its text cleaned', async () => {
    const article = await store.create(admin, {
      title: '  Виза \u202Eв Турцию \n',
      content: 'Строка 1\r\nСтрока 2\u0000\u200B  \n\n\n\nКонец',
      language: 'ru',
      tags: ['#Визы', 'визы', ' Турция ', ''],
      active: true,
    });

    expect(article).toMatchObject({
      title: 'Виза в Турцию',
      content: 'Строка 1\nСтрока 2\n\nКонец',
      language: 'ru',
      tags: ['визы', 'турция'],
      active: true,
      version: 1,
      length: 'Строка 1\nСтрока 2\n\nКонец'.length,
    });
    expect(Date.parse(article.createdAt)).not.toBeNaN();
    expect(await versionsOf(article.id)).toEqual([
      { version: 1, title: 'Виза в Турцию', restoredFrom: null, createdBy: admin.id },
    ]);
    const [row] = await db
      .select({ keywords: knowledgeArticles.keywords })
      .from(knowledgeArticles)
      .where(eq(knowledgeArticles.id, article.id));
    expect(row).toEqual({ keywords: 'виза в турцию визы турция' });
    expect(await searchedBy(article.id, 'визой')).toBe(true);
    expect(await searchedBy(article.id, 'строки')).toBe(true);
  });

  it('edits an article to its next version with the search written anew; the same text adds none, and nor does switching it off', async () => {
    const article = await store.create(admin, VISA);

    const edited = await store.update(
      admin,
      article.id,
      { ...VISA, title: 'Паспорт', content: 'Нужен загранпаспорт.' },
      1,
    );
    const same = await store.update(
      admin,
      article.id,
      { ...VISA, title: 'Паспорт', content: 'Нужен загранпаспорт.' },
      2,
    );
    const off = await store.update(
      admin,
      article.id,
      { ...VISA, title: 'Паспорт', content: 'Нужен загранпаспорт.', active: false },
      2,
    );

    expect(edited).toMatchObject({ change: 'edited', article: { version: 2, title: 'Паспорт' } });
    expect(same).toMatchObject({ change: 'unchanged', article: { version: 2, active: true } });
    expect(off).toMatchObject({ change: 'switched', article: { version: 2, active: false } });
    expect((await versionsOf(article.id)).map((row) => [row.version, row.title])).toEqual([
      [1, 'Виза в Турцию'],
      [2, 'Паспорт'],
    ]);
    expect(await searchedBy(article.id, 'загранпаспорта')).toBe(true);
    expect(await searchedBy(article.id, 'гражданам')).toBe(false);
    expect(await store.update(admin, '01923d4e-0000-7000-8000-000000000000', VISA, 1)).toBe(
      undefined,
    );
  });

  it('refuses an edit begun on a version no longer current, and lets one of two edits at once through', async () => {
    const article = await store.create(admin, VISA);
    await store.update(admin, article.id, { ...VISA, content: 'Вторая версия.' }, 1);

    await expect(
      store.update(admin, article.id, { ...VISA, content: 'Поверх чужой.' }, 1),
    ).rejects.toBeInstanceOf(KnowledgeConflictError);
    const both = await Promise.allSettled([
      store.update(admin, article.id, { ...VISA, content: 'Первая из двух.' }, 2),
      store.update(admin, article.id, { ...VISA, content: 'Вторая из двух.' }, 2),
    ]);

    expect(both.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(both.filter((result) => result.status === 'rejected')).toEqual([
      { status: 'rejected', reason: expect.any(KnowledgeConflictError) as KnowledgeConflictError },
    ]);
    expect((await versionsOf(article.id)).map((row) => row.version)).toEqual([1, 2, 3]);
    expect((await store.get(article.id))?.version).toBe(3);
  });

  it('goes back by a copy of an earlier version as the next one, and the search follows it', async () => {
    const article = await store.create(admin, VISA);
    await store.update(admin, article.id, { ...VISA, title: 'Паспорт', content: 'Паспорт.' }, 1);

    const back = await store.activate(admin, article.id, 1);
    const again = await store.activate(admin, article.id, 3);

    expect(back).toMatchObject({
      change: 'restored',
      article: { version: 3, title: VISA.title, content: VISA.content, tags: ['визы', 'турция'] },
    });
    expect(again).toMatchObject({ change: 'unchanged', article: { version: 3 } });
    expect(await versionsOf(article.id)).toEqual([
      { version: 1, title: VISA.title, restoredFrom: null, createdBy: admin.id },
      { version: 2, title: 'Паспорт', restoredFrom: null, createdBy: admin.id },
      { version: 3, title: VISA.title, restoredFrom: 1, createdBy: admin.id },
    ]);
    expect(await searchedBy(article.id, 'визы')).toBe(true);
    expect(await searchedBy(article.id, 'паспорт')).toBe(false);
    expect(await store.activate(admin, article.id, 9)).toBeUndefined();
    expect(await store.activate(admin, '01923d4e-0000-7000-8000-000000000000', 1)).toBeUndefined();
  });

  it('switches an article off and keeps its versions; switching it off again changes nothing', async () => {
    const article = await store.create(admin, VISA);

    const off = await store.disable(admin, article.id);
    const again = await store.disable(admin, article.id);

    expect(off).toMatchObject({ change: 'switched', article: { active: false, version: 1 } });
    expect(again).toMatchObject({ change: 'unchanged', article: { active: false } });
    expect(await versionsOf(article.id)).toHaveLength(1);
    expect(await store.disable(admin, '01923d4e-0000-7000-8000-000000000000')).toBeUndefined();
  });

  it('lists the articles newest first by pages, without their texts, by words of a title or a tag, the language and the state', async () => {
    for (let index = 0; index <= KNOWLEDGE_PAGE_SIZE; index += 1) {
      await store.create(admin, {
        ...VISA,
        title: `Страница ${index}`,
        tags: ['листаем'],
        language: index === 0 ? 'ky' : 'ru',
        active: index !== 1,
      });
    }

    const first = await store.list({ q: 'ЛИСТАЕМ' });
    const second = await store.list({ q: 'листаем', before: first.nextBefore! });

    expect(first.articles).toHaveLength(KNOWLEDGE_PAGE_SIZE);
    expect(first.articles[0]).toEqual({
      id: expect.any(String) as string,
      active: true,
      language: 'ru',
      tags: ['листаем'],
      title: `Страница ${KNOWLEDGE_PAGE_SIZE}`,
      version: 1,
      length: VISA.content.length,
      updatedAt: expect.any(String) as string,
    });
    expect(second).toEqual({
      articles: [expect.objectContaining({ title: 'Страница 0' })],
      nextBefore: null,
    });
    expect((await store.list({ q: 'страница 1', language: 'ru' })).articles.length).toBe(11);
    expect((await store.list({ q: 'листаем', language: 'ky' })).articles).toEqual([
      expect.objectContaining({ title: 'Страница 0' }),
    ]);
    expect((await store.list({ q: 'листаем', active: false })).articles).toEqual([
      expect.objectContaining({ title: 'Страница 1' }),
    ]);
    expect((await store.list({ q: 'листаем%' })).articles).toEqual([]);
  });

  it('pages the history of an article newest first, without the texts, and gives one version with its text', async () => {
    const article = await store.create(admin, VISA);
    for (let version = 2; version <= KNOWLEDGE_VERSIONS_PAGE_SIZE + 2; version += 1) {
      await store.update(admin, article.id, { ...VISA, content: `Версия ${version}` }, version - 1);
    }

    const first = await store.versions(article.id);
    const second = await store.versions(article.id, first!.nextBefore!);

    expect(first!.versions.map((version) => version.version)).toEqual(
      Array.from({ length: KNOWLEDGE_VERSIONS_PAGE_SIZE }, (_, index) => 22 - index),
    );
    expect(first!.versions[0]).toEqual({
      version: 22,
      language: 'ru',
      tags: ['визы', 'турция'],
      title: VISA.title,
      length: 'Версия 22'.length,
      restoredFrom: null,
      createdAt: expect.any(String) as string,
      createdBy: 'Администратор',
    });
    expect(first!.nextBefore).toBe(3);
    expect(second).toEqual({
      versions: [expect.objectContaining({ version: 2 }), expect.objectContaining({ version: 1 })],
      nextBefore: null,
    });
    expect(JSON.stringify(first)).not.toContain('Версия');
    expect(await store.version(article.id, 1)).toMatchObject({
      version: 1,
      content: VISA.content,
      createdBy: 'Администратор',
    });
    expect(await store.version(article.id, 99)).toBeUndefined();
    expect(await store.versions('01923d4e-0000-7000-8000-000000000000')).toBeUndefined();
  });

  it('refuses a text empty once cleaned or too long, too many or too long tags, and an account that is not an administrator', async () => {
    const before = await db.$count(knowledgeArticles);

    for (const input of [
      { ...VISA, title: '\u200B\u0000 \n' },
      { ...VISA, content: '\u202E \n\t' },
      { ...VISA, title: 'я'.repeat(201) },
      { ...VISA, content: 'я'.repeat(10_001) },
      { ...VISA, tags: Array.from({ length: 21 }, (_, index) => `тег ${index}`) },
      { ...VISA, tags: ['я'.repeat(51)] },
    ]) {
      await expect(store.create(admin, input)).rejects.toBeInstanceOf(KnowledgeContentError);
    }
    await expect(store.create(manager, VISA)).rejects.toBeInstanceOf(ActorNotAdminError);

    expect(await db.$count(knowledgeArticles)).toBe(before);
  });

  it('logs every change and every refusal with ids and numbers, never a title or a text', () => {
    const messages = new Set(lines.map((line) => line.msg));

    expect([...messages].sort()).toEqual([
      'knowledge article created',
      'knowledge article edited',
      'knowledge article restored',
      'knowledge article switched',
      'knowledge article unchanged',
      'knowledge change refused',
    ]);
    expect(lines.find((line) => line.msg === 'knowledge article edited')).toEqual({
      msg: 'knowledge article edited',
      actorId: admin.id,
      articleId: expect.any(String) as string,
      version: 2,
      length: expect.any(Number) as number,
      active: true,
    });
    expect(
      lines.filter((line) => line.msg === 'knowledge change refused').map((line) => line['reason']),
    ).toEqual(
      expect.arrayContaining([
        'KnowledgeConflictError',
        'KnowledgeContentError',
        'ActorNotAdminError',
      ]),
    );
    const logged = JSON.stringify(lines);
    for (const text of ['Виза', 'Турц', 'Паспорт', 'Страница', 'листаем', 'Версия', 'Строка']) {
      expect(logged).not.toContain(text);
    }
  });
});
