import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/** The columns of an article a test chooses; the rest are ARTICLE's. */
interface ArticleColumns {
  language?: string;
  title?: string;
  content?: string;
  version?: number;
  tags?: string[];
}

const ARTICLE = { language: 'ru', title: 'Виза в Турцию', content: 'Виза не нужна.', version: 1 };

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/**
 * The tables of the knowledge base (migration 0030, stage 5, part 2): their defaults, checks and
 * indexes. A database of its own, migrated: no article of these tests reaches another file.
 */
describe('the tables of the knowledge base', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  /** An article written straight into the table; its search columns from its title. */
  const insertArticle = (columns: ArticleColumns = {}) => {
    const row = { ...ARTICLE, ...columns };
    return client.query<{ id: string; active: boolean; tags: string[] }>(
      `INSERT INTO knowledge_articles (language, title, content, version, tags, search, keywords)
       VALUES ($1, $2::text, $3, $4, $5::text[], to_tsvector('simple', $2::text), lower($2::text))
       RETURNING id, active, tags`,
      [row.language, row.title, row.content, row.version, row.tags ?? []],
    );
  };

  it('fills in a time-ordered id, switches an article on and moves updated_at on a change', async () => {
    const {
      rows: [row],
    } = await insertArticle();

    expect(row).toMatchObject({ active: true, tags: [] });
    expect(row!.id[14]).toBe('7');
    const {
      rows: [changed],
    } = await client.query<{ moved: boolean }>(
      "UPDATE knowledge_articles SET title = 'Виза в ОАЭ' WHERE id = $1 RETURNING updated_at > created_at AS moved",
      [row!.id],
    );
    expect(changed).toEqual({ moved: true });
  });

  it('refuses a language other than ru and ky, an empty or long title or text, too many tags and a version below 1', async () => {
    const tags = (count: number) => Array.from({ length: count }, (_, index) => `тег ${index}`);

    expect(await brokenConstraint(insertArticle({ language: 'en' }))).toBe(
      'knowledge_articles_language_check',
    );
    expect(await brokenConstraint(insertArticle({ title: '' }))).toBe(
      'knowledge_articles_title_check',
    );
    expect(await brokenConstraint(insertArticle({ title: 'я'.repeat(201) }))).toBe(
      'knowledge_articles_title_check',
    );
    expect(await brokenConstraint(insertArticle({ content: '' }))).toBe(
      'knowledge_articles_content_check',
    );
    expect(await brokenConstraint(insertArticle({ content: 'я'.repeat(10_001) }))).toBe(
      'knowledge_articles_content_check',
    );
    expect(await brokenConstraint(insertArticle({ tags: tags(21) }))).toBe(
      'knowledge_articles_tags_check',
    );
    expect(await brokenConstraint(insertArticle({ version: 0 }))).toBe(
      'knowledge_articles_version_check',
    );
    expect(
      await brokenConstraint(
        insertArticle({ title: 'я'.repeat(200), content: 'я'.repeat(10_000), tags: tags(20) }),
      ),
    ).toBeUndefined();
  });

  it('keeps one row per version of an article, checks which version a return copies, and goes with the article', async () => {
    const {
      rows: [article],
    } = await insertArticle();
    const version = (number: number, restoredFrom: number | null = null) =>
      client.query(
        `INSERT INTO knowledge_article_versions (article_id, version, language, title, content, restored_from)
         VALUES ($1, $2, 'ru', 'Виза в Турцию', 'Виза не нужна.', $3)`,
        [article!.id, number, restoredFrom],
      );

    expect(await brokenConstraint(version(1))).toBeUndefined();
    expect(await brokenConstraint(version(1))).toBe(
      'knowledge_article_versions_article_id_version_key',
    );
    expect(await brokenConstraint(version(2, 2))).toBe('knowledge_article_versions_version_check');
    expect(await brokenConstraint(version(0))).toBe('knowledge_article_versions_version_check');
    expect(await brokenConstraint(version(2, 1))).toBeUndefined();

    await client.query('DELETE FROM knowledge_articles WHERE id = $1', [article!.id]);
    const { rows } = await client.query(
      'SELECT 1 FROM knowledge_article_versions WHERE article_id = $1',
      [article!.id],
    );
    expect(rows).toEqual([]);
  });

  it('searches through GIN indexes: the full-text one and the trigram one of pg_trgm', async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'knowledge_articles' AND indexdef LIKE '%USING gin%' ORDER BY indexname",
    );

    expect(rows.map((row) => [row.indexname, row.indexdef.replace(/^.* USING /, '')])).toEqual([
      ['knowledge_articles_keywords_idx', 'gin (keywords gin_trgm_ops)'],
      ['knowledge_articles_search_idx', 'gin (search)'],
    ]);
    const extension = await client.query(
      "SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    expect(extension.rows).toEqual([{ extname: 'pg_trgm' }]);
  });

  it('runs again over its own tables and keeps the articles, as every migration after 0026 does', async () => {
    await insertArticle({ title: 'Оплата картой' });
    const count = async () =>
      (await client.query<{ count: string }>('SELECT count(*) FROM knowledge_articles')).rows;
    const before = await count();

    const reopened = await reopenMigrationsFrom(client, '0030_knowledge_base');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    expect(await count()).toEqual(before);
  });
});
