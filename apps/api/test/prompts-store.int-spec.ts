import { readFile } from 'node:fs/promises';
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { PromptContentError, PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers, PROMPT_CONTENT_MAX, PROMPT_KEYS, prompts } from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/**
 * A database of its own, migrated: the prompts are shared by every file of the run (their first
 * versions come from the migration), and these tests change them.
 */
describe('the versions of the prompts', () => {
  let name: string;
  let pool: pg.Pool;
  let db: Db;
  let store: PromptsStore;
  let adminId: string;

  beforeAll(async () => {
    const created = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = created.name;
    await runMigrations(created.url);
    pool = createPool(loadConfig({ DATABASE_URL: created.url }), 'amin-test', () => undefined);
    db = createDb(pool);
    store = new PromptsStore(db, pool);
    const [admin] = await db
      .insert(managers)
      .values({
        email: 'prompts@example.test',
        name: 'Анна',
        passwordHash: 'scrypt$placeholder',
        role: 'admin',
      })
      .returning();
    adminId = admin!.id;
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  const versionsOf = async (key: (typeof PROMPT_KEYS)[number]) =>
    (await store.versions(key)).map((row) => ({ version: row.version, active: row.active }));

  it('reads the active version of every prompt: the first, the second of the text after a lead, the new ones of migration 0050', async () => {
    const active = await store.active();

    expect([...active.keys()].sort()).toEqual([...PROMPT_KEYS].sort());
    // Migration 0026 (stage 4, part 5): the manager's time to answer is in `create_lead`'s answer.
    for (const [key, prompt] of active) {
      // Migrations 0031 and 0032 (stage 5, parts 4 and 5): WhatsApp's knows voice messages and
      // photos.
      // Migration 0050 (stage 9, part 1): new versions of the role, the sales and WhatsApp's.
      // Migration 0051 (stage 9, part 3): the sales' third.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp'
          ? 4
          : key === 'system.sales'
            ? 3
            : ['service.after_lead', 'service.greeting', 'system.role'].includes(key)
              ? 2
              : 1,
      );
    }
    expect(active.get('service.after_lead')?.content).toContain('reply_promise');
    expect(active.get('service.after_lead')?.content).not.toContain('из сообщения хода');
    expect(active.get('system.role')?.content).toContain('довести клиента до заявки');
    expect(active.get('service.greeting')?.content).toContain(
      'Ваши сообщения используются только для подбора тура.',
    );
  });

  it('gives the role, the sales and WhatsApp new versions, the style and Instagram their first (migration 0050), keeping the old ones inactive', async () => {
    const active = await store.active();

    expect(active.get('system.sales')?.content.startsWith('Как продавать.')).toBe(true);
    expect(active.get('system.role')?.content).toContain('довести клиента до заявки');
    expect(active.get('system.style')?.content.startsWith('Стиль ответа.')).toBe(true);
    expect(active.get('system.style')?.content).toContain(
      'Каждое предложение — с новой строки: два предложения в одну строку не пиши.',
    );
    expect(active.get('system.channel.instagram')?.content).toContain('Никакой разметки');
    expect(active.get('system.channel.whatsapp')?.content).toContain(
      'Таблицы, заголовки и ссылки в формате Markdown не используй.',
    );
    for (const text of ['перечисли варианты списком', '2–5 предложений']) {
      for (const key of ['system.role', 'system.sales', 'system.style'] as const) {
        expect(active.get(key)?.content).not.toContain(text);
      }
    }
    expect(await versionsOf('system.role')).toEqual([
      { version: 2, active: true },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 3, active: true },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
      { version: 4, active: true },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
  });

  it('gives the sales a new version over the text of migration 0050 only, never over an administrator’s (migration 0051)', async () => {
    const sql0051 = (
      await readFile(new URL('../drizzle/0051_sales_handoff_rules.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    const run0051 = async () => {
      for (const statement of sql0051) await pool.query(statement);
    };
    const sales = async () => (await store.active()).get('system.sales')!;
    const third = await sales();
    expect(third.version).toBe(3);
    expect(third.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю» — не присылай список заново',
    );
    // The rest is the text of 0050.
    const [second] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 2)));
    expect(third.content.replace(/ Клиент согласился на заявку[^\n]*/u, '')).toBe(second!.content);

    // Run again: nothing new.
    await run0051();
    expect(await versionsOf('system.sales')).toHaveLength(3);
    // The text of 0050 active again, without the new one anywhere: the new one comes.
    await store.activate('system.sales', 2);
    await db.delete(prompts).where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 3)));
    await run0051();
    expect(await sales()).toEqual({ version: 3, content: third.content });
    // An administrator's text active: left as it is.
    await store.activate('system.sales', 2);
    await db.delete(prompts).where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 3)));
    const own = await store.addVersion('system.sales', 'Свои правила продаж.', adminId);
    await run0051();
    expect(await sales()).toEqual({ version: own.version, content: 'Свои правила продаж.' });
    // Back as the migration left it, for the tests after this one.
    await db
      .delete(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 2);
    await run0051();
    expect((await sales()).version).toBe(3);
  });

  it('adds the next version of a key and makes it the active one, leaving the others', async () => {
    const added = await store.addVersion('system.role', 'Ты — вежливый ассистент.', adminId);

    expect(added).toMatchObject({
      key: 'system.role',
      version: 3,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 3, active: true },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 3, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(3);
  });

  it('goes back to an earlier version, and changes nothing for a version that is not there', async () => {
    expect(await store.activate('system.role', 1)).toMatchObject({ version: 1, active: true });
    expect(await store.activate('system.role', 99)).toBeUndefined();

    expect(await versionsOf('system.role')).toEqual([
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: true },
    ]);
    expect((await store.active()).get('system.role')?.version).toBe(1);
  });

  it.each([
    ['an empty text', ''],
    ['only spaces', '  \n '],
    ['a text too long', 'я'.repeat(PROMPT_CONTENT_MAX + 1)],
  ])('refuses %s, writing nothing', async (_name, content) => {
    await expect(store.addVersion('service.handoff', content, adminId)).rejects.toBeInstanceOf(
      PromptContentError,
    );

    expect(await versionsOf('service.handoff')).toEqual([{ version: 1, active: true }]);
  });

  it('gives two edits of a key at once versions one after the other, one of them active', async () => {
    await Promise.all([
      store.addVersion('system.sales', 'Первая правка', adminId),
      store.addVersion('system.sales', 'Вторая правка', null),
    ]);

    // The sales have three versions since migration 0051 (stage 9, part 3).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
  });

  it('keeps what it read for a while, and reads again once told to', async () => {
    const before = (await store.active()).get('service.after_lead');
    await db
      .update(prompts)
      .set({ content: 'Изменено мимо хранилища' })
      .where(and(eq(prompts.key, 'service.after_lead'), eq(prompts.active, true)));

    expect((await store.active()).get('service.after_lead')).toEqual(before);

    store.invalidate();

    expect((await store.active()).get('service.after_lead')?.content).toBe(
      'Изменено мимо хранилища',
    );
  });
});
