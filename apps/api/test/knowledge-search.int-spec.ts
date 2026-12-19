import {
  KNOWLEDGE_ARTICLE_CHARS,
  KNOWLEDGE_RESULTS_CHARS,
  type KnowledgeLanguage,
} from '@amin/contracts';
import { sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db, withTransaction } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { knowledgeArticles, type Manager, managers } from '../src/db/schema.js';
import { KnowledgeSearch, knowledgeQuery } from '../src/knowledge/knowledge-search.js';
import {
  type KnowledgeArticleInput,
  KnowledgeStore,
  searchColumns,
} from '../src/knowledge/knowledge-store.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { dropMigrationData } from './support/migration-data.js';

const QUIET = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

/** Today in Bishkek, as the search dates an article. */
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());

/**
 * The search of the knowledge base (stage 5, part 2): two dictionaries in one query, the
 * customer's language first, trigrams for a typo, the limits of what the AI gets, the GIN indexes.
 * A database of its own: the words of these articles never meet another file's.
 */
describe('the search of the knowledge base', () => {
  const created: string[] = [];
  let pool: pg.Pool;
  let db: Db;
  let store: KnowledgeStore;
  let search: KnowledgeSearch;
  let admin: Manager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    // Without the article of migration 0134 (stage 10, part 110): the test writes its own.
    await dropMigrationData(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    store = new KnowledgeStore(db, pool, QUIET);
    search = new KnowledgeSearch(db);
    [admin] = (await db
      .insert(managers)
      .values({
        username: 'knowledge-search',
        name: 'Администратор',
        passwordHash: 'not-a-hash',
        role: 'admin',
      })
      .returning()) as [Manager];
  });

  afterAll(async () => {
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const write = (
    input: Partial<KnowledgeArticleInput> & Pick<KnowledgeArticleInput, 'title' | 'content'>,
  ) => store.create(admin, { language: 'ru', tags: [], active: true, ...input });

  it('finds an article by another form of its words and gives what the AI reads of it', async () => {
    const visa = await write({
      title: 'Виза в Турцию',
      content: 'Гражданам Кыргызстана виза в Турцию не нужна до 30 дней.',
    });

    const found = await search.find('визы Турцию');

    expect(found).toEqual({
      method: 'text',
      articles: [
        {
          id: visa.id,
          title: 'Виза в Турцию',
          content: 'Гражданам Кыргызстана виза в Турцию не нужна до 30 дней.',
          language: 'ru',
          updated: today(),
        },
      ],
    });
  });

  it('finds a Kyrgyz word as it is, and an article by its tag', async () => {
    const payment = await write({
      title: 'Төлөм тууралуу',
      content: 'Төлөмдү бөлүп төлөсөңүз болот.',
      language: 'ky',
      tags: ['рассрочка'],
    });

    expect((await search.find('бөлүп')).articles.map((article) => article.id)).toEqual([
      payment.id,
    ]);
    expect((await search.find('рассрочку')).articles.map((article) => article.id)).toEqual([
      payment.id,
    ]);
  });

  it('never finds an article switched off', async () => {
    const hidden = await write({ title: 'Скрытая статья', content: 'Секретный ответ про круизы.' });
    expect((await search.find('круиз')).articles).toHaveLength(1);

    await store.disable(admin, hidden.id);

    expect(await search.find('круиз')).toEqual({ method: null, articles: [] });
  });

  it('gives the customer’s language first', async () => {
    const russian = await write({ title: 'Страховка', content: 'Страховка входит в тур.' });
    const kyrgyz = await write({
      title: 'Страховка (кыргызча)',
      content: 'Страховка турга кирет.',
      language: 'ky',
    });

    const ids = async (language: 'ru' | 'ky') =>
      (await search.find('страховка', { language })).articles.map((article) => article.id);

    expect(await ids('ky')).toEqual([kyrgyz.id, russian.id]);
    expect(await ids('ru')).toEqual([russian.id, kyrgyz.id]);
  });

  it('falls back to the trigrams of the title and the tags for a typo, with words of four letters or longer', async () => {
    const booking = await write({
      title: 'Бронирование отеля',
      content: 'Номер держим сутки.',
      tags: ['бронь'],
    });

    const found = await search.find('бранирование');

    expect(found.method).toBe('similar');
    expect(found.articles.map((article) => article.id)).toEqual([booking.id]);
    // «оте» is like «отеля» (three of its four trigrams), but too short to be compared.
    expect(await search.find('оте')).toEqual({ method: null, articles: [] });
  });

  it('gives three articles at most, the text of each to 1 500 characters, all of them to 4 000', async () => {
    for (let index = 0; index < 4; index += 1) {
      await write({ title: `Лимит ${index}`, content: `лимит ${'слово '.repeat(600)}` });
    }

    const found = await search.find('лимит');

    expect(found.articles).toHaveLength(3);
    for (const article of found.articles) {
      expect(article.content.length).toBeLessThanOrEqual(KNOWLEDGE_ARTICLE_CHARS);
      expect(article.content.endsWith(' […]')).toBe(true);
    }
    const total = found.articles.reduce(
      (sum, article) => sum + article.title.length + article.content.length,
      0,
    );
    expect(total).toBeLessThanOrEqual(KNOWLEDGE_RESULTS_CHARS);
  });

  it('finds nothing for words no article has, or for no words at all', async () => {
    expect(await search.find('погода Марс')).toEqual({ method: null, articles: [] });
    expect(await search.find('?! … —')).toEqual({ method: null, articles: [] });
    expect(await search.find('и в на')).toEqual({ method: null, articles: [] });
  });

  it('finds nothing by a stop word: «как» or «до» does not bring every article', async () => {
    const office = await write({
      title: 'Офис в Бишкеке',
      content: 'Как нас найти: офис на улице Чуй, 100.',
    });

    expect((await search.find('как добраться до офиса')).articles.map((a) => a.id)).toEqual([
      office.id,
    ]);
    expect(await search.find('как')).toEqual({ method: null, articles: [] });
  });

  it('looks up through the GIN indexes in one query', async () => {
    const plan = await withTransaction(pool, async (tx) => {
      await tx.execute(sql`SET LOCAL enable_seqscan = off`);
      return tx.execute<{ 'QUERY PLAN': string }>(
        sql`EXPLAIN ${knowledgeQuery(['визы', 'рассрочка'], 'ru')}`,
      );
    });

    const text = plan.rows.map((row) => row['QUERY PLAN']).join('\n');
    expect(text).toContain('knowledge_articles_search_idx');
    expect(text).toContain('knowledge_articles_keywords_idx');
  });

  it('answers within 100 ms on 300 articles', async () => {
    await db.insert(knowledgeArticles).values(
      Array.from({ length: 300 }, (_, index) => {
        const text = {
          title: `Тема ${index}: визы, оплата, отели`,
          content: `Статья ${index}. ${'Туры в Турцию, ОАЭ и Египет, визы, документы, оплата и рассрочка. '.repeat(20)}`,
          tags: [`тег${index % 10}`, 'туры'],
        };
        const language: KnowledgeLanguage = index % 3 === 0 ? 'ky' : 'ru';
        return { ...text, language, version: 1, ...searchColumns(text) };
      }),
    );
    const questions = ['виза документы', 'рассрочка оплата', 'тег7', 'отели Египет', 'расрочка'];
    await search.find('прогрев');

    const started = performance.now();
    for (let round = 0; round < 4; round += 1) {
      for (const question of questions) await search.find(question, { language: 'ru' });
    }
    const average = (performance.now() - started) / (4 * questions.length);

    expect(average).toBeLessThan(100);
  });
});
