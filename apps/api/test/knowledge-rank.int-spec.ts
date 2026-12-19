import type { KnowledgeArticle } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { type Manager, managers } from '../src/db/schema.js';
import { KnowledgeSearch, knowledgeAnswer } from '../src/knowledge/knowledge-search.js';
import { KnowledgeStore } from '../src/knowledge/knowledge-store.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { dropMigrationData } from './support/migration-data.js';

const QUIET = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

/**
 * The search of the knowledge base gives no article ranked far below the best one (stage 5, part
 * 6b; the owner's check: «нужна ли виза в турцию?» brought the article on payment by «нужно
 * оплатить»). A database of its own: the words of other files' articles never meet these.
 */
describe('the search of the knowledge base: the share of the best rank', () => {
  const created: string[] = [];
  let pool: pg.Pool;
  let db: Db;
  let search: KnowledgeSearch;
  let visa: KnowledgeArticle;
  let payment: KnowledgeArticle;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    // Without the article of migration 0134 (stage 10, part 110): the test writes its own.
    await dropMigrationData(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 2 });
    db = createDb(pool);
    const store = new KnowledgeStore(db, pool, QUIET);
    search = new KnowledgeSearch(db);
    const [admin] = (await db
      .insert(managers)
      .values({
        username: 'knowledge-rank',
        name: 'Администратор',
        passwordHash: 'not-a-hash',
        role: 'admin',
      })
      .returning()) as [Manager];
    visa = await store.create(admin, {
      title: 'Виза в Турцию',
      content:
        'Гражданам Кыргызстана виза в Турцию не нужна для поездок до 30 дней. Нужен загранпаспорт, который действует ещё не меньше 150 дней с даты въезда.',
      language: 'ru',
      tags: ['виза', 'турция', 'документы', 'паспорт', 'въезд'],
      active: true,
    });
    payment = await store.create(admin, {
      title: 'Оплата тура и рассрочка',
      content:
        'Чтобы забронировать тур, нужно оплатить 30% его стоимости. Остаток нужно оплатить за 14 дней до вылета. Рассрочка — через банк-партнёр на 3–6 месяцев.',
      language: 'ru',
      tags: ['оплата', 'рассрочка'],
      active: true,
    });
  });

  afterAll(async () => {
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const ids = async (question: string) =>
    (await search.find(question, { language: 'ru' })).articles.map((article) => article.id);

  it('gives only the article on the visa for a question on the visa, not the one that says «нужно»', async () => {
    expect(await ids('нужна ли виза в турцию?')).toEqual([visa.id]);
  });

  it('gives only the article on payment for a question on instalments', async () => {
    expect(await ids('можно в рассрочку?')).toEqual([payment.id]);
  });

  it('gives both when both answer the question, the better one first', async () => {
    expect(await ids('виза и рассрочка')).toEqual([payment.id, visa.id]);
    expect(await ids('оплата визы')).toEqual([payment.id, visa.id]);
  });

  it('answers the AI and «Проверить поиск» with the same one article', async () => {
    const answer = knowledgeAnswer(await search.find('нужна ли виза в турцию?'));

    expect(answer.status).toBe('found');
    expect(answer.articles.map((article) => article.title)).toEqual(['Виза в Турцию']);
  });
});
