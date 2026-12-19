import { SETTINGS } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { AGENCY_UAE, UAE_VISA_ARTICLE } from '../src/ai/prompt-additions.js';
import { runMigrations } from '../src/db/migrate.js';
import { fold } from '../src/knowledge/knowledge-text.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0134 (stage 10, part 110), in databases of their own: one as the owner's server stands
 * before it (the nightly syncs switched off by hand, the agency's rules of an administrator, a
 * Russian article of the visa of his own), one clean. Run again, nothing changes.
 */
describe('migration 0134_uae_rules_nightly_syncs', () => {
  const created: { name: string; url: string }[] = [];
  let owner: pg.Client;
  let clean: pg.Client;
  let ownerUrl: string;

  const connect = async (url: string) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    return client;
  };
  const settingsOf = async (client: pg.Client) =>
    (
      await client.query<{ key: string; value: unknown; updated_by: string | null }>(
        `SELECT key, value, updated_by FROM settings
         WHERE key IN ('suppliers.nightlySync', 'search.countryDepartures')
         ORDER BY key COLLATE "C"`,
      )
    ).rows;
  const historyOf = async (client: pg.Client) =>
    (
      await client.query<{ key: string; old_value: unknown; new_value: unknown; manager_id: null }>(
        `SELECT key, old_value, new_value, manager_id FROM settings_history
         WHERE key IN ('suppliers.nightlySync', 'search.countryDepartures') ORDER BY id`,
      )
    ).rows;
  const agencyOf = async (client: pg.Client) =>
    (
      await client.query<{ version: number; active: boolean; content: string }>(
        "SELECT version, active, content FROM prompts WHERE key = 'system.agency' ORDER BY version",
      )
    ).rows;
  const articlesOf = async (client: pg.Client) =>
    (
      await client.query<{ title: string; language: string; version: number }>(
        `SELECT title, language, version FROM knowledge_articles
         ORDER BY language COLLATE "C", title COLLATE "C"`,
      )
    ).rows;

  beforeAll(async () => {
    const adminUrl = inject('adminUrl');
    const before = await migrationsUpTo('0133_follow_ups');
    try {
      const ownerDb = await createDatabase(adminUrl, 'amin_migrate');
      created.push(ownerDb);
      ownerUrl = ownerDb.url;
      await runMigrations(ownerDb.url, { migrationsFolder: before.folder });
      const cleanDb = await createDatabase(adminUrl, 'amin_migrate');
      created.push(cleanDb);
      await runMigrations(cleanDb.url, { migrationsFolder: before.folder });
      owner = await connect(ownerDb.url);
      clean = await connect(cleanDb.url);
    } finally {
      await before.remove();
    }
    // The owner's server: the nightly syncs off by hand, his rules, his article of the visa.
    await owner.query(
      "INSERT INTO settings (key, value) VALUES ('suppliers.nightlySync', 'false'::jsonb)",
    );
    await owner.query("UPDATE prompts SET active = false WHERE key = 'system.agency'");
    await owner.query(
      "INSERT INTO prompts (key, version, content, active) VALUES ('system.agency', 2, 'Офис в Бишкеке, 9-18.', true)",
    );
    await owner.query(
      `INSERT INTO knowledge_articles (language, tags, title, content, version, search, keywords)
       VALUES ('ru', '{}', 'Виза ОАЭ', 'Виза 110 $.', 1, to_tsvector('simple', 'виза оаэ'), 'виза оаэ')`,
    );
  });

  afterAll(async () => {
    await owner.end();
    await clean.end();
    for (const database of created) await dropDatabase(inject('adminUrl'), database.name);
  });

  it('switches the nightly syncs on, departs the UAE from Almaty, adds the block to the owner’s rules, keeps his article', async () => {
    expect(await runMigrations(ownerUrl)).toEqual({ applied: 1 });

    expect(await settingsOf(owner)).toEqual([
      {
        key: 'search.countryDepartures',
        value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        updated_by: null,
      },
      { key: 'suppliers.nightlySync', value: true, updated_by: null },
    ]);
    expect(await historyOf(owner)).toEqual([
      { key: 'suppliers.nightlySync', old_value: false, new_value: true, manager_id: null },
      {
        key: 'search.countryDepartures',
        old_value: null,
        new_value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        manager_id: null,
      },
    ]);
    expect(
      SETTINGS['search.countryDepartures'].schema.safeParse({
        departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы',
      }).success,
    ).toBe(true);
    // The switch is now, in the history: the alert of a stale catalog waits from it.
    const { rows: switched } = await owner.query<{ fresh: boolean }>(
      "SELECT created_at > now() - interval '1 hour' AS fresh FROM settings_history WHERE key = 'suppliers.nightlySync' ORDER BY id DESC LIMIT 1",
    );
    expect(switched).toEqual([{ fresh: true }]);
    expect(await agencyOf(owner)).toEqual([
      expect.objectContaining({ version: 1, active: false }),
      { version: 2, active: false, content: 'Офис в Бишкеке, 9-18.' },
      { version: 3, active: true, content: `Офис в Бишкеке, 9-18.\n\n${AGENCY_UAE}` },
    ]);
    const { rows: authors } = await owner.query<{ created_by: string | null }>(
      "SELECT created_by FROM prompts WHERE key = 'system.agency' AND version = 3",
    );
    expect(authors).toEqual([{ created_by: null }]);
    expect(await articlesOf(owner)).toEqual([{ title: 'Виза ОАЭ', language: 'ru', version: 1 }]);
  });

  it('changes nothing when run again, keeps an administrator’s rule of the departure', async () => {
    await owner.query(
      `UPDATE settings SET value = '{"departures": ""}'::jsonb WHERE key = 'search.countryDepartures'`,
    );
    const settings = await settingsOf(owner);
    const history = await historyOf(owner);
    const agency = await agencyOf(owner);
    const articles = await articlesOf(owner);

    expect(await reopenMigrationsFrom(owner, '0134_uae_rules_nightly_syncs')).toBe(1);
    expect(await runMigrations(ownerUrl)).toEqual({ applied: 1 });

    expect(await settingsOf(owner)).toEqual(settings);
    expect(settings[0]?.value).toEqual({ departures: '' });
    expect(await historyOf(owner)).toEqual(history);
    expect(await agencyOf(owner)).toEqual(agency);
    expect(await articlesOf(owner)).toEqual(articles);
  });

  it('in a clean database: the settings and the article written, the draft of the agency’s rules left as it is', async () => {
    expect(await runMigrations(created[1]!.url)).toEqual({ applied: 1 });

    expect(await settingsOf(clean)).toEqual([
      {
        key: 'search.countryDepartures',
        value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        updated_by: null,
      },
      { key: 'suppliers.nightlySync', value: true, updated_by: null },
    ]);
    expect(await historyOf(clean)).toEqual([
      { key: 'suppliers.nightlySync', old_value: null, new_value: true, manager_id: null },
      {
        key: 'search.countryDepartures',
        old_value: null,
        new_value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        manager_id: null,
      },
    ]);
    const agency = await agencyOf(clean);
    expect(agency.map((row) => [row.version, row.active])).toEqual([[1, true]]);
    expect(agency[0]!.content).toContain('ещё не заполнены');

    const { rows } = await clean.query<{
      active: boolean;
      language: string;
      tags: string[];
      title: string;
      content: string;
      version: number;
      keywords: string;
      search_as_stored: boolean;
      found: boolean;
    }>(
      `SELECT active, language, tags, title, content, version, keywords,
         search = setweight(to_tsvector('russian'::regconfig, $1::text), 'A')
           || setweight(to_tsvector('russian'::regconfig, $2::text), 'B')
           || setweight(to_tsvector('simple'::regconfig, $1::text), 'A')
           || setweight(to_tsvector('simple'::regconfig, $2::text), 'C') AS search_as_stored,
         search @@ to_tsquery('russian', 'визы & оаэ') AS found
       FROM knowledge_articles`,
      [
        fold([UAE_VISA_ARTICLE.title, ...UAE_VISA_ARTICLE.tags].join(' ')),
        fold(UAE_VISA_ARTICLE.content),
      ],
    );
    expect(rows).toEqual([
      {
        active: true,
        language: 'ru',
        tags: [...UAE_VISA_ARTICLE.tags],
        title: UAE_VISA_ARTICLE.title,
        content: UAE_VISA_ARTICLE.content,
        version: 1,
        keywords: fold([UAE_VISA_ARTICLE.title, ...UAE_VISA_ARTICLE.tags].join(' ')),
        search_as_stored: true,
        found: true,
      },
    ]);
    const { rows: versions } = await clean.query<Record<string, unknown>>(
      'SELECT version, title, content, created_by, restored_from FROM knowledge_article_versions',
    );
    expect(versions).toEqual([
      {
        version: 1,
        title: UAE_VISA_ARTICLE.title,
        content: UAE_VISA_ARTICLE.content,
        created_by: null,
        restored_from: null,
      },
    ]);

    expect(await reopenMigrationsFrom(clean, '0134_uae_rules_nightly_syncs')).toBe(1);
    expect(await runMigrations(created[1]!.url)).toEqual({ applied: 1 });
    expect(await articlesOf(clean)).toEqual([
      { title: UAE_VISA_ARTICLE.title, language: 'ru', version: 1 },
    ]);
    expect((await historyOf(clean)).length).toBe(2);
  });
});
