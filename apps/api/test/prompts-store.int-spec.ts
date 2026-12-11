import { readFile } from 'node:fs/promises';
import { and, eq, gte } from 'drizzle-orm';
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
        username: 'prompts',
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

  const sales = async () => (await store.active()).get('system.sales')!;
  const run0056 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0056_sales_budget.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 12: the moved rules at the end of the active texts.
  const run0058 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0058_rules_to_prompts.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 19: the budget not asked before the search.
  const run0059 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0059_sales_no_budget.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 22: one question once, the ages taken by assumption.
  const run0061 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0061_sales_one_question.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 24: the dates and the airline of the list.
  const run0063 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0063_sales_dates_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 25: the tone, the short dashes of every prompt.
  const run0064 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0064_tone_short_dash.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 27: 2-3 cheapest other dates of the list.
  const run0066 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0066_sales_dates_short.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 31: the block of the charters.
  const run0069 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0069_sales_charter_first.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 32c: the block of the first message with a list.
  const run0071 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0071_sales_first_list.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 34b: the charter and the airline asked.
  const run0072 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0072_charter_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 34c: a new search on a new condition.
  const run0073 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0073_sales_new_condition.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 35a: no rating of the guests.
  const run0074 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0074_sales_no_rating.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 35b: «отлично» is no consent, the cities compared.
  const run0075 = async () => {
    const sql = (
      await readFile(
        new URL('../drizzle/0075_sales_compare_departures.sql', import.meta.url),
        'utf8',
      )
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 39: the question, the lead, the advice, the pause.
  const run0079 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0079_sales_manner.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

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
      // Migration 0051 (stage 9, part 3): the sales' third; 0056 (stage 10, part 9): the fourth.
      // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's second.
      // Migration 0059 (stage 10, part 19): the sales' sixth; 0061 (part 22): the seventh; 0063
      // (part 24): the eighth. Migration 0064 (part 25): a version of every prompt with a long dash.
      // Migration 0065 (part 26): the third of the channel of Instagram.
      expect([key, prompt.version]).toEqual([
        key,
        {
          'system.agency': 1,
          'system.role': 4,
          // Migration 0066 (stage 10, part 27): the sales' tenth.
          // Migration 0069 (stage 10, part 31): the eleventh; 0071 (part 32c): the twelfth; 0072
          // (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a): the
          // fifteenth; 0075 (part 35b): the sixteenth; 0079 (part 39): the seventeenth; 0081
          // (part 41): the eighteenth; 0082 (part 42): the nineteenth; 0089 (part 47): the
          // twentieth; 0092 (part 49): the twenty-first; 0093 (part 51): the twenty-second;
          // 0095 (part 52): the twenty-third; 0096 (part 52): the twenty-fourth; 0108 (part 60): the twenty-fifth; 0121 (part 71): the twenty-sixth; 0123 (part 90): the twenty-seventh; 0124 (part 92): the twenty-eighth; 0125 (part 93): the twenty-ninth; 0126 (part 95): the thirtieth.
          'system.sales': 30,
          // Migration 0068 (stage 10, part 30): Kyrgyz, the handoff and the time; 0077 (part 37a): the handoff later, the greeting once; 0078 (part 38): the language line; 0105 (part 55): the term by reply_promise.
          // Migration 0126 (stage 10, part 95): the handoff, the style, both channels.
          'system.handoff': 6,
          'system.style': 7,
          'system.channel.whatsapp': 6,
          // Migration 0070 (stage 10, part 32b): the look of Instagram; 0109 (part 55): the phone always.
          'system.channel.instagram': 6,
          'service.greeting': 4,
          'service.handoff': 3,
          'service.after_lead': 2,
        }[key],
      ]);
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
    // Migration 0064 (stage 10, part 25): short dashes.
    expect(active.get('system.style')?.content).toContain(
      'Каждое предложение - с новой строки: два предложения в одну строку не пиши.',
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
      { version: 4, active: true },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0126 (stage 10, part 95).
      { version: 30, active: true },
      // Migration 0125 (stage 10, part 93).
      { version: 29, active: false },
      // Migration 0124 (stage 10, part 92).
      { version: 28, active: false },
      // Migration 0123 (stage 10, part 90).
      { version: 27, active: false },
      // Migration 0121 (stage 10, part 71).
      { version: 26, active: false },
      // Migration 0108 (stage 10, part 60).
      { version: 25, active: false },
      // Migration 0096 (stage 10, part 52).
      { version: 24, active: false },
      // Migration 0095 (stage 10, part 52).
      { version: 23, active: false },
      // Migration 0093 (stage 10, part 51).
      { version: 22, active: false },
      // Migration 0092 (stage 10, part 49).
      { version: 21, active: false },
      // Migration 0089 (stage 10, part 47).
      { version: 20, active: false },
      // Migration 0082 (stage 10, part 42).
      { version: 19, active: false },
      // Migration 0081 (stage 10, part 41).
      { version: 18, active: false },
      // Migration 0079 (stage 10, part 39).
      { version: 17, active: false },
      // Migration 0075 (stage 10, part 35b).
      { version: 16, active: false },
      // Migration 0074 (stage 10, part 35a).
      { version: 15, active: false },
      // Migration 0073 (stage 10, part 34c).
      { version: 14, active: false },
      // Migration 0072 (stage 10, part 34b).
      { version: 13, active: false },
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: false },
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: false },
      // Migration 0066 (stage 10, part 27).
      { version: 10, active: false },
      { version: 9, active: false },
      { version: 8, active: false },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
      // Migration 0126 (stage 10, part 95).
      { version: 6, active: true },
      { version: 5, active: false },
      { version: 4, active: false },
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
    // The state 0051 leaves: without the fourth version of 0056 and the fifth of 0058 (restored at
    // the end).
    await db.delete(prompts).where(and(eq(prompts.key, 'system.sales'), gte(prompts.version, 4)));
    await store.activate('system.sales', 3);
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
    await run0056();
    expect((await sales()).version).toBe(4);
    await run0058();
    expect((await sales()).version).toBe(5);
    await run0059();
    expect((await sales()).version).toBe(6);
    await run0061();
    expect((await sales()).version).toBe(7);
    await run0063();
    expect((await sales()).version).toBe(8);
    await run0064();
    expect((await sales()).version).toBe(9);
    await run0066();
    expect((await sales()).version).toBe(10);
    await run0069();
    expect((await sales()).version).toBe(11);
    await run0071();
    expect((await sales()).version).toBe(12);
    await run0072();
    expect((await sales()).version).toBe(13);
    await run0073();
    expect((await sales()).version).toBe(14);
    await run0074();
    expect((await sales()).version).toBe(15);
    await run0075();
    expect((await sales()).version).toBe(16);
    await run0079();
    expect((await sales()).version).toBe(17);
  });

  it('gives the sales a version that asks the budget before the search over the active text with the old phrase only (migration 0056)', async () => {
    // The fourth is not the active one since migration 0058 (stage 10, part 12).
    const [fourth] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 4)));
    const [third] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 3)));
    expect(fourth!.version).toBe(4);
    expect(third!.content).toContain('Нужны четыре вещи');
    expect(third!.content).toContain('не спрашивай про звёзды и бюджет заранее');
    expect(fourth!.content).toContain(
      'Нужны три вещи: куда, когда (даты или месяц) и кто едет (взрослые и возраст детей); ночи не названы — ищи 6–8. Что клиент уже сказал — не переспрашивай. До поиска спроси бюджет на всех — в том же сообщении, что и недостающие данные; «не знаю» или «любой» — ищи без бюджета и не переспрашивай. Про звёзды заранее не спрашивай.',
    );
    expect(fourth!.content).not.toContain('Нужны четыре вещи');
    expect(fourth!.content).not.toContain('не спрашивай про звёзды и бюджет заранее');
    // The rest is the active text of before.
    expect(fourth!.content).toContain('Что клиент уже сказал — не переспрашивай.');
    expect(fourth!.content).toContain('2. Клиент не знает, куда поехать');
    // 0058: the fourth, a blank line and the block of the moved rules; 0059 made the sixth of it.
    const [fifth] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 5)));
    expect(
      fifth!.content
        .slice(fourth!.content.length)
        .startsWith('\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n'),
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0079 (stage 10, part 39).
      { version: 17, active: true },
      // Migration 0075 (stage 10, part 35b).
      { version: 16, active: false },
      // Migration 0074 (stage 10, part 35a).
      { version: 15, active: false },
      // Migration 0073 (stage 10, part 34c).
      { version: 14, active: false },
      // Migration 0072 (stage 10, part 34b).
      { version: 13, active: false },
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: false },
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: false },
      // Migration 0066 (stage 10, part 27).
      { version: 10, active: false },
      { version: 9, active: false },
      { version: 8, active: false },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);

    // Run again: nothing new. Not 0061 over 0064: the first line of its block had a long dash,
    // 0064 made it short (stage 10, part 25), and migrations never run again in production.
    await run0056();
    await run0058();
    await run0059();
    await run0063();
    await run0064();
    await run0066();
    await run0069();
    await run0071();
    await run0072();
    await run0073();
    await run0074();
    await run0075();
    await run0079();
    expect(await versionsOf('system.sales')).toHaveLength(17);
    // An administrator's text without the phrase active: left as it is.
    const own = await store.addVersion('system.sales', 'Свои правила продаж.', adminId);
    await run0056();
    expect(await sales()).toEqual({ version: own.version, content: 'Свои правила продаж.' });
    await db
      .delete(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 12);
  });

  it('adds the next version of a key and makes it the active one, leaving the others', async () => {
    const added = await store.addVersion('system.role', 'Ты — вежливый ассистент.', adminId);

    expect(added).toMatchObject({
      key: 'system.role',
      version: 5,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 5, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(12);
  });

  it('goes back to an earlier version, and changes nothing for a version that is not there', async () => {
    expect(await store.activate('system.role', 1)).toMatchObject({ version: 1, active: true });
    expect(await store.activate('system.role', 99)).toBeUndefined();

    expect(await versionsOf('system.role')).toEqual([
      { version: 5, active: false },
      { version: 4, active: false },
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

    // Migration 0068 (stage 10, part 30): the third, with the term of the manager's answer.
    expect(await versionsOf('service.handoff')).toEqual([
      { version: 3, active: true },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
  });

  it('gives two edits of a key at once versions one after the other, one of them active', async () => {
    await Promise.all([
      store.addVersion('system.sales', 'Первая правка', adminId),
      store.addVersion('system.sales', 'Вторая правка', null),
    ]);

    // The sales have eleven versions since migration 0069 (stage 10, part 31), twelve since 0071
    // (part 32c), thirteen since 0072 (part 34b), fourteen since 0073 (part 34c), fifteen since
    // 0074 (part 35a), sixteen since 0075 (part 35b), seventeen since 0079 (part 39).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 19, active: true },
      { version: 18, active: false },
      { version: 17, active: false },
      { version: 16, active: false },
      { version: 15, active: false },
      { version: 14, active: false },
      { version: 13, active: false },
      { version: 12, active: false },
      { version: 11, active: false },
      { version: 10, active: false },
      { version: 9, active: false },
      { version: 8, active: false },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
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
