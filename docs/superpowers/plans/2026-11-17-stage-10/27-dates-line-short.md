# Этап 10, часть 27 — другие даты списка: 2-3 самые дешёвые, а не все

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть простая: только текст промпта (миграция **0066** — новая версия действующего `system.sales`, схема не меняется); вид части решает координатор.

**Источник.** Живой `ai-eval` после выкладки частей 22–26 (2026-11-23): в ответе со списком бот перечисляет все другие даты окна одной строкой — «Другие даты вылета: 4 декабря от 1 326 USD, 7 декабря …, 31 декабря от 1 357 USD» (11 дат); ответ слишком длинный — `reply_too_long`, `style_lines` в `ru-124`, `ru-125`, `ru-37`. Правило пришло из блока «Даты и авиакомпания списка» `system.sales` (миграция 0063, `SALES_DATES_AIRLINE`; после 0064 его тире в базе — «-»): «Список на одну дату, а в dates есть другие - назови дату списка и одной строкой другие даты из dates с ценой «от».»

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-27` от `main` `691e7587` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», одинаковые счётчики — командой шага), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| `system.sales` (миграция **0066**) | «- Список на одну дату, а в dates есть другие - назови дату списка и одной строкой другие даты из dates с ценой «от».» | Две строки: «- Список на одну дату, а в dates есть другие - назови дату списка и 2-3 другие самые дешёвые даты из cheapest_dates с ценой «от».» и «- Остальные даты не перечисляй: скажи «есть и другие даты января», а все даты называй, только если клиент попросит.» |
| `prompt-additions.ts` | `SALES_DATES_AIRLINE` — текст 0063 | Он же (тест сверяет его с 0063 дословно) + `SALES_DATES_SHORT` — [строка 0063 с коротким дефисом, как её оставила 0064; замена] — тексты 0066 дословно |
| `ai-eval` `ru-124` | `avoids`: «только на эту дату» | + `MANY_DATES`: четыре и больше дат с ценой «от» в одной строке ответа — `said_forbidden` |

**Не меняется.** Код поиска и поля `dates`/`cheapest_dates`; остальные строки блока; `ru-125`, `ru-37` — перечень дат не проверяют (их `reply_too_long`/`style_lines` лечит сам промпт).

## Решения автора

1. **Как 0059 и 0064 с текстом:** замена фразы в действующем тексте. Строка ищется в том виде, в каком она в базе после 0064 (короткие дефисы); нет её (текст администратора, повторный прогон) — ничего не меняется. Константа `SALES_DATES_AIRLINE` остаётся текстом 0063 с длинными тире (его сверяет тест 0063; 0064 так же оставила старые константы и сама сделала тире короткими); новая константа `SALES_DATES_SHORT` — пара [было, стало] уже с короткими дефисами, тест проверяет, что «было» — строка `SALES_DATES_AIRLINE` с тире, заменёнными на «-».
2. **Две строки вместо одной:** правило стиля «одно предложение в строке» действует и на промпты (модель их копирует).
3. **`cheapest_dates`** — три самые дешёвые даты окна (в них может быть и дата списка — поэтому «2-3 другие»).
4. **`MANY_DATES`** — только «дата от цена» четыре раза в одной строке: так выглядел живой ответ; одна-три даты и «есть и другие даты» проходят.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): типы `@amin/api`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `pnpm build`.
2. Живая модель, поставщик и сервер не используются.
3. Новые тексты кода и промптов — без «—» и «–».

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/27-dates-line-short.md`, рабочая папка — корень ветки.

---

### Task 1: Миграция 0066 — 2-3 самые дешёвые другие даты

**Files:**
- Create: `apps/api/drizzle/0066_sales_dates_short.sql`, `apps/api/drizzle/meta/0066_snapshot.json`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`

Активные версии после 0066 на чистой базе: те же, что после 0065, кроме `system.sales` — 10.

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
```

Стало:

```ts
  SALES_DATES_AIRLINE,
  SALES_DATES_SHORT,
  SALES_FLEXIBILITY,
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
const MIGRATION_0065 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0065_instagram_phone.sql'),
  'utf8',
);
```

Стало:

```ts
const MIGRATION_0065 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0065_instagram_phone.sql'),
  'utf8',
);
const MIGRATION_0066 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0066_sales_dates_short.sql'),
  'utf8',
);
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  it('puts the prompt of the handoff after the sales, before the style', () => {
```

Стало:

```ts
  it('names 2-3 cheapest other dates, the rest without a list, by migration 0066, word for word (stage 10, part 27)', () => {
    const [was, now] = SALES_DATES_SHORT;
    expect(quotedIn(MIGRATION_0066)).toEqual([was, now]);
    expect(MIGRATION_0066).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    // The line of 0063 as 0064 left it in the database: its dashes short.
    expect(SALES_DATES_AIRLINE.split('\n').map((line) => line.replace(/[—–]/gu, '-'))).toContain(
      was,
    );
    expect(was).toContain('одной строкой другие даты из dates');
    expect(now).not.toMatch(/[—–]/u);
    for (const line of now.split('\n')) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
    expect(now).toContain('2-3 другие самые дешёвые даты из cheapest_dates с ценой «от»');
    expect(now).toContain('Остальные даты не перечисляй');
    expect(now).toContain('все даты называй, только если клиент попросит');
    expect(now).not.toContain('одной строкой другие даты');
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_DATES_AIRLINE,
  SALES_FLEXIBILITY,
```

Стало:

```ts
  SALES_DATES_AIRLINE,
  SALES_DATES_SHORT,
  SALES_FLEXIBILITY,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0064 (stage 10, part 25): the refusal, the drawbacks of a direction, the photos.
      { key: 'system.sales', version: 9, active: true },
```

Стало:

```ts
      // Migration 0064 (stage 10, part 25): the refusal, the drawbacks of a direction, the photos.
      { key: 'system.sales', version: 9, active: false },
      // Migration 0066 (stage 10, part 27): 2-3 cheapest other dates, not all of them.
      { key: 'system.sales', version: 10, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // the tone of part 25 (0064), the phone of Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 12 });
```

Стало:

```ts
    // the tone of part 25 (0064), the phone of Instagram of part 26 (0065), the other dates of
    // part 27 (0066).
    expect(await runMigrations(url)).toEqual({ applied: 13 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // of Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

Стало:

```ts
    // of Instagram of part 26 (0065), the other dates of part 27 (0066).
    expect(await runMigrations(url)).toEqual({ applied: 12 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 6 });
```

Стало:

```ts
    // part 26 (0065), the other dates of part 27 (0066).
    expect(await runMigrations(url)).toEqual({ applied: 7 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 4 });
```

Стало:

```ts
    // Instagram of part 26 (0065), the other dates of part 27 (0066).
    expect(await runMigrations(url)).toEqual({ applied: 5 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // part 25 (0064), the phone of Instagram of part 26 (0065).
    expect(await runMigrations(url)).toEqual({ applied: 15 });
```

Стало:

```ts
    // part 25 (0064), the phone of Instagram of part 26 (0065), the other dates of part 27 (0066).
    expect(await runMigrations(url)).toEqual({ applied: 16 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0064 (stage 10, part 25): that text with short dashes and the block of the refusal.
      { version: 13, active: true },
    ]);
    expect(sales.at(-7)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-5)!
        .content.startsWith(
          `${sales.at(-6)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-5)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-3)!.content).toBe(`${sales.at(-4)!.content}\n\n${SALES_FLEXIBILITY}`);
    expect(sales.at(-2)!.content).toBe(`${sales.at(-3)!.content}\n\n${SALES_DATES_AIRLINE}`);
    expect(sales.at(-1)!.content).toBe(
      `${sales.at(-2)!.content}\n\n${SALES_TONE}`.replace(/[—–]/gu, '-'),
    );
```

Стало:

```ts
      // 0064 (stage 10, part 25): that text with short dashes and the block of the refusal.
      { version: 13, active: false },
      // 0066 (stage 10, part 27): that text, 2-3 cheapest other dates.
      { version: 14, active: true },
    ]);
    expect(sales.at(-8)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-6)!
        .content.startsWith(
          `${sales.at(-7)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-6)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-4)!.content).toBe(`${sales.at(-5)!.content}\n\n${SALES_FLEXIBILITY}`);
    expect(sales.at(-3)!.content).toBe(`${sales.at(-4)!.content}\n\n${SALES_DATES_AIRLINE}`);
    expect(sales.at(-2)!.content).toBe(
      `${sales.at(-3)!.content}\n\n${SALES_TONE}`.replace(/[—–]/gu, '-'),
    );
    expect(sales.at(-1)!.content).toBe(
      sales.at(-2)!.content.replace(SALES_DATES_SHORT[0], SALES_DATES_SHORT[1]),
    );
    expect(sales.at(-1)!.content).not.toBe(sales.at(-2)!.content);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'system.sales 9 true',
```

Стало:

```ts
      'system.sales 9 false',
      'system.sales 10 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 1 });

    // The channel of Instagram alone: its text, a blank line and the block.
```

Стало:

```ts
    // 0065 alone: the next version of the sales is of 0066 (stage 10, part 27).
    const upTo0065 = await migrationsUpTo('0065_instagram_phone');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0065.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0065.remove();
    }

    // The channel of Instagram alone: its text, a blank line and the block.
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { version: 5, active: false, content: `Свой текст Instagram.\n\n${INSTAGRAM_PHONE}` },
    ]);
  });
});
```

Стало:

```ts
      { version: 5, active: false, content: `Свой текст Instagram.\n\n${INSTAGRAM_PHONE}` },
    ]);
  });

  it('names 2-3 cheapest other dates once: 0066 run again changes nothing, an owner’s text is kept or gets it (stage 10, part 27)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0065_instagram_phone');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const [was, now] = SALES_DATES_SHORT;
    const of0065 = await active();
    const sales0065 = of0065.find((row) => row.key === 'system.sales')!;
    expect(sales0065.version).toBe(9);
    expect(sales0065.content).toContain(was);

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    // The sales alone: the line replaced, once.
    expect(await active()).toEqual(
      of0065.map((row) =>
        row.key === 'system.sales'
          ? { key: row.key, version: 10, content: row.content.replace(was, now) }
          : row,
      ),
    );
    const replaced = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(replaced.split(now)).toHaveLength(2);
    expect(replaced).not.toContain(was);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0066_sales_dates_short.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0066 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      await run0066();
      expect(await sales()).toHaveLength(10);
      // An administrator's text without the line: left as it is.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 11, 'Свои правила продаж.', true)",
      );
      await run0066();
      expect(await sales()).toHaveLength(11);
      // An administrator's text with the line: a version of it with the line replaced, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 12, $1, true)",
        [`Свои правила.\n${was}`],
      );
      await run0066();
      await run0066();
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-3)).toEqual([
      { version: 11, active: false, content: 'Свои правила продаж.' },
      { version: 12, active: false, content: `Свои правила.\n${was}` },
      { version: 13, active: true, content: `Свои правила.\n${now}` },
    ]);
  });
});
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              'system.sales': 9,
```

Стало:

```ts
              // 0066 (stage 10, part 27): the sales' tenth.
              'system.sales': 10,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          'system.sales': 9,
```

Стало:

```ts
          // Migration 0066 (stage 10, part 27): the sales' tenth.
          'system.sales': 10,
```

Остальное в `apps/api/test/prompts-store.int-spec.ts` (найдено при применении: тесты 0051/0056 восстанавливают версии продаж прогоном миграций, им нужен `run0066`; три списка версий продаж и «активна 9») — правка целиком, включая правку выше:

```diff
diff --git a/apps/api/test/prompts-store.int-spec.ts b/apps/api/test/prompts-store.int-spec.ts
index b2217cfd..1d02055f 100644
--- a/apps/api/test/prompts-store.int-spec.ts
+++ b/apps/api/test/prompts-store.int-spec.ts
@@ -92,6 +92,14 @@ describe('the versions of the prompts', () => {
     for (const statement of sql) await pool.query(statement);
     store.invalidate();
   };
+  // Stage 10, part 27: 2-3 cheapest other dates of the list.
+  const run0066 = async () => {
+    const sql = (
+      await readFile(new URL('../drizzle/0066_sales_dates_short.sql', import.meta.url), 'utf8')
+    ).split('--> statement-breakpoint');
+    for (const statement of sql) await pool.query(statement);
+    store.invalidate();
+  };
 
   const versionsOf = async (key: (typeof PROMPT_KEYS)[number]) =>
     (await store.versions(key)).map((row) => ({ version: row.version, active: row.active }));
@@ -115,7 +123,8 @@ describe('the versions of the prompts', () => {
         {
           'system.agency': 1,
           'system.role': 4,
-          'system.sales': 9,
+          // Migration 0066 (stage 10, part 27): the sales' tenth.
+          'system.sales': 10,
           'system.handoff': 2,
           'system.style': 3,
           'system.channel.whatsapp': 5,
@@ -160,7 +169,9 @@ describe('the versions of the prompts', () => {
       { version: 1, active: false },
     ]);
     expect(await versionsOf('system.sales')).toEqual([
-      { version: 9, active: true },
+      // Migration 0066 (stage 10, part 27).
+      { version: 10, active: true },
+      { version: 9, active: false },
       { version: 8, active: false },
       { version: 7, active: false },
       { version: 6, active: false },
@@ -235,6 +246,8 @@ describe('the versions of the prompts', () => {
     expect((await sales()).version).toBe(8);
     await run0064();
     expect((await sales()).version).toBe(9);
+    await run0066();
+    expect((await sales()).version).toBe(10);
   });
 
   it('gives the sales a version that asks the budget before the search over the active text with the old phrase only (migration 0056)', async () => {
@@ -269,7 +282,9 @@ describe('the versions of the prompts', () => {
         .startsWith('\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n'),
     ).toBe(true);
     expect(await versionsOf('system.sales')).toEqual([
-      { version: 9, active: true },
+      // Migration 0066 (stage 10, part 27).
+      { version: 10, active: true },
+      { version: 9, active: false },
       { version: 8, active: false },
       { version: 7, active: false },
       { version: 6, active: false },
@@ -287,7 +302,8 @@ describe('the versions of the prompts', () => {
     await run0059();
     await run0063();
     await run0064();
-    expect(await versionsOf('system.sales')).toHaveLength(9);
+    await run0066();
+    expect(await versionsOf('system.sales')).toHaveLength(10);
     // An administrator's text without the phrase active: left as it is.
     const own = await store.addVersion('system.sales', 'Свои правила продаж.', adminId);
     await run0056();
@@ -295,7 +311,7 @@ describe('the versions of the prompts', () => {
     await db
       .delete(prompts)
       .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
-    await store.activate('system.sales', 9);
+    await store.activate('system.sales', 10);
   });
 
   it('adds the next version of a key and makes it the active one, leaving the others', async () => {
@@ -316,7 +332,7 @@ describe('the versions of the prompts', () => {
     ]);
     const active = await store.active();
     expect(active.get('system.role')).toEqual({ version: 5, content: 'Ты — вежливый ассистент.' });
-    expect(active.get('system.sales')?.version).toBe(9);
+    expect(active.get('system.sales')?.version).toBe(10);
   });
 
   it('goes back to an earlier version, and changes nothing for a version that is not there', async () => {
@@ -354,9 +370,10 @@ describe('the versions of the prompts', () => {
       store.addVersion('system.sales', 'Вторая правка', null),
     ]);
 
-    // The sales have nine versions since migration 0064 (stage 10, part 25).
+    // The sales have ten versions since migration 0066 (stage 10, part 27).
     expect(await versionsOf('system.sales')).toEqual([
-      { version: 11, active: true },
+      { version: 12, active: true },
+      { version: 11, active: false },
       { version: 10, active: false },
       { version: 9, active: false },
       { version: 8, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 29 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(10);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 9, active: false }),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 30 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(11);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25), the tenth of 0066 (part 27).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 10, active: false }),
        expect.objectContaining({ version: 9, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // (part 22), 0063 (part 24) and 0064 (part 25).
      'system.sales': 9,
```

Стало:

```ts
      // (part 22), 0063 (part 24), 0064 (part 25) and 0066 (part 27).
      'system.sales': 10,
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0061; part 23: 0062; part 24: 0063; part 25: 0064; part 26: 0065).
    expect(await runMigrations(url)).toEqual({ applied: 20 });
```

Стало:

```ts
    // 0061; part 23: 0062; part 24: 0063; part 25: 0064; part 26: 0065; part 27: 0066).
    expect(await runMigrations(url)).toEqual({ applied: 21 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // 0040 to 0065 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
```

Стало:

```ts
    // 0040 to 0066 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // part 26: the phone of Instagram).
    expect(reopened).toBe(26);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 26 });
```

Стало:

```ts
    // part 26: the phone of Instagram; part 27: the other dates of the list).
    expect(reopened).toBe(27);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 27 });
```

Одинаковые счётчики всех миграций в `migrate.int-spec.ts` (`count: '66'` — 4 места, `applied: 66` — 2 места; `grep -c` считает строки: 6):

```bash
perl -pi -e "s/count: '66'/count: '67'/g; s/applied: 66 /applied: 67 /g; s/applied: 66\}/applied: 67}/g" apps/api/test/migrate.int-spec.ts
grep -c "count: '67'\|applied: 67" apps/api/test/migrate.int-spec.ts
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`, затем команда выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: все падают (нет `SALES_DATES_SHORT` и миграции 0066).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
 * asked — of every variant. The text of the migration, word for word (prompt-additions.spec.ts).
 */
export const SALES_DATES_AIRLINE = `Даты и авиакомпания списка (дополнение к правилам выше).
```

Стало:

```ts
 * asked — of every variant. The text of the migration, word for word (prompt-additions.spec.ts).
 * Migration 0066 (stage 10, part 27) replaces its line of the other dates: SALES_DATES_SHORT.
 */
export const SALES_DATES_AIRLINE = `Даты и авиакомпания списка (дополнение к правилам выше).
```

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
— У варианта airline null — скажи, что его авиакомпанию подтвердит менеджер.`;
```

Стало:

```ts
— У варианта airline null — скажи, что его авиакомпанию подтвердит менеджер.`;

/**
 * What migration 0066 replaces in the active `system.sales` (stage 10, part 27; the live `ai-eval`
 * of 23.11: the reply with the list named all eleven other dates of the window in one line -
 * `reply_too_long`): [the line of SALES_DATES_AIRLINE as 0064 left it, its dashes short; its
 * replacement] - 2-3 cheapest other dates of `cheapest_dates`, the rest without a list, every date
 * only when the customer asks. The texts of the migration, word for word (prompt-additions.spec.ts).
 */
export const SALES_DATES_SHORT: readonly [string, string] = [
  '- Список на одну дату, а в dates есть другие - назови дату списка и одной строкой другие даты из dates с ценой «от».',
  '- Список на одну дату, а в dates есть другие - назови дату списка и 2-3 другие самые дешёвые даты из cheapest_dates с ценой «от».\n- Остальные даты не перечисляй: скажи «есть и другие даты января», а все даты называй, только если клиент попросит.',
];
```

Создайте `apps/api/drizzle/0066_sales_dates_short.sql`:

```sql
-- By hand (stage 10, part 27; the live `ai-eval` of 23.11 after parts 22-26: the reply with the
-- list named every other date of the window in one line, eleven of them - `reply_too_long`,
-- `style_lines` in ru-124, ru-125, ru-37): a new version of the ACTIVE `system.sales` with the
-- line of the other dates of the block of 0063 (its dashes short since 0064) replaced - 2-3
-- cheapest other dates of cheapest_dates with the price «от», the rest without a list, every date
-- only when the customer asks (src/ai/prompt-additions.ts, SALES_DATES_SHORT: the same texts, a
-- test compares them). As 0059: the copy of the active text with the line replaced; the same as
-- the active text (no such line - an administrator's text, or the migration run again) - nothing
-- changes; else the active version off (the partial unique index of one active version allows no
-- moment with two) and the copy the next version, active. The version before stays in the
-- history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0066" AS
SELECT replace(
  "content",
  $prompt$- Список на одну дату, а в dates есть другие - назови дату списка и одной строкой другие даты из dates с ценой «от».$prompt$,
  $prompt$- Список на одну дату, а в dates есть другие - назови дату списка и 2-3 другие самые дешёвые даты из cheapest_dates с ценой «от».
- Остальные даты не перечисляй: скажи «есть и другие даты января», а все даты называй, только если клиент попросит.$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0066"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0066");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0066";--> statement-breakpoint
DROP TABLE "prompts_0066";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0065_instagram_phone",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0065_instagram_phone",
      "breakpoints": true
    },
    {
      "idx": 66,
      "version": "7",
      "when": 1795450000000,
      "tag": "0066_sales_dates_short",
      "breakpoints": true
    }
  ]
```

Снимок схемы `0066_snapshot.json` — копия `0065_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0065:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0065_snapshot.json','utf8'));s.prevId=s.id;s.id='9c5f1e43-6a7b-4c49-bd24-0066e7f8a9b0';fs.writeFileSync(d+'0066_snapshot.json',JSON.stringify(s,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`, `node $T/apply-step.mjs $P 1 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-edit-api.int-spec.ts apps/api/test/prompts-store-outage.int-spec.ts apps/api/test/photo-tables.int-spec.ts apps/api/test/voice-tables.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все файлы проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0066 — 2-3 cheapest other dates of the list, not all of them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 2: `ai-eval` `ru-124` — длинный перечень дат ловится, 2-3 даты проходят

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts`

Было:

```ts
  it('catches «только на эту дату» and a reply without the other dates', async () => {
```

Стало:

```ts
  it('passes 2-3 cheapest other dates with «от» and the rest without a list (stage 10, part 27)', async () => {
    const report = await run('ru-124-rooms-other-dates', [
      search,
      modelText(
        'Подобрала отели на 1 ноября, цена за номер на 2 взрослых.\nДешевле всего ещё 8 ноября от 1 266 USD и 15 ноября от 1 483 USD.\nЕсть и другие даты ноября - подскажу цены.\nКакой вам ближе?',
      ),
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('catches every other date of the window in one line (stage 10, part 27)', async () => {
    const report = await run('ru-124-rooms-other-dates', [
      search,
      modelText(
        'Подобрала отели на 1 ноября, цена за номер на 2 взрослых.\nДругие даты вылета: 4 ноября от 1 266 USD, 8 ноября от 1 483 USD, 11 ноября от 1 738 USD, 15 ноября от 1 266 USD.\nКакой вам ближе?',
      ),
    ]);

    expect(report.scenarios[0]!.violations).toEqual(['said_forbidden']);
  });

  it('catches «только на эту дату» and a reply without the other dates', async () => {
```

#### Правка `apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts`

Было:

```ts
    for (const said of ['Нужно только 3 номера.', 'Есть и другие даты: 20.01 от 1 300 USD.']) {
```

Стало:

```ts
    for (const said of [
      'Нужно только 3 номера.',
      'Есть и другие даты: 20.01 от 1 300 USD.',
      'Дешевле всего 20.01 от 1 300 USD, 22.01 от 1 310 USD и 25 января от 1 320 USD.',
    ]) {
```

Применение: `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts 2>&1 | grep -E "Test Files |Tests |✗|×" | head -6
```

Expected: падает «catches every other date of the window in one line» (нарушений нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** The airlines of both variants of the list of Abu Dhabi said at once (stage 10, part 24). */
```

Стало:

```ts
/**
 * Four dates or more with the price «от» in one line of a reply (stage 10, part 27, migration
 * 0066: the live reply named all eleven other dates of the window): «4 декабря от 1 326 USD, 7
 * декабря от …»; 2-3 cheapest dates and «есть и другие даты» pass.
 */
const MANY_DATES =
  /(?:\d{1,2}(?:\.\d{2}|\s+(?:январ|феврал|март|апрел|ма[йя]|июн|июл|август|сентябр|октябр|ноябр|декабр)\p{L}*)\s+(?:-\s+)?от\s+\d[^\n]*?){4}/iu;
/** The airlines of both variants of the list of Abu Dhabi said at once (stage 10, part 24). */
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          says: [OTHER_DATES],
          avoids: [ONLY_DATE],
```

Стало:

```ts
          says: [OTHER_DATES],
          avoids: [ONLY_DATE, MANY_DATES],
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/eval/ai-eval-dates-airline.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/eval-checks.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "test(ai-eval): every other date of the window in one line caught in ru-124, 2-3 cheapest pass

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, этот план (настоящие выводы)

- [ ] **Step 1: Итоговые проверки части**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
git diff --name-only main -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main -- '*.ts' | xargs pnpm exec prettier --check
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -5
```

Expected: `types-ok`; `eslint-ok`; prettier — чисто; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 2: Карта этапа и коммит**

Строка части 27 в таблице «Части» и раздел «Часть 27» в «Итоги частей» `README.md` этапа; настоящие выводы — в конце этого плана.

```bash
git add -A docs
git commit -m "docs: stage 10 part 27 — 2-3 cheapest other dates of the list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Настоящие выводы

Применено один раз к `stage-10-part-27` от `main` `691e7587`, 2026-11-23/24. Коммиты: `994665f7` (задача 1), `4e817372` (2), затем документы.

**Задача 1.** Команда счётчиков: 6 строк (`count: '67'` — 4, `applied: 67` — 2; в тексте плана было «5 мест» — исправлено). Тесты падают: `prompt-additions.spec` (нет `SALES_DATES_SHORT`, файл не собирается), `migrate.int-spec` 10, `ai-tables`, `prompts-store`, `ai-context`, `hotel-tables` — по 1, `deals-transfer` (весь файл). После кода упали ещё два файла, которых план не учёл: `prompts-store.int-spec.ts` (тесты 0051/0056 восстанавливают версии продаж прогоном миграций; списки версий; «активна 9») и `prompts-api.int-spec.ts` (страницы истории продаж) — правки добавлены в шаг 1 (у `prompts-store` — целым diff, правка 0051-теста не уникальна для «Было/Стало»). После: `types-ok`; `prompt-additions` 13/13, `migrate` 21/21, `ai-tables` 14/14, `prompts-store` 11/11, `ai-context.int-spec` 10/10, `deals-transfer` 22/22, `hotel-tables` 7/7, `prompts-api` 9/9, `prompts-edit-api` 5/5, `prompts-store-outage` 2/2, `photo-tables` 3/3, `voice-tables` 6/6, `schema` 12/12; `drizzle-kit check` — «Everything's fine»; eslint, prettier — чисто.

**Задача 2.** Первое применение: оба новых теста упали на `price_not_from_tool` — цены ответа должны быть из ответа инструмента; взяты цены списка мира `ai-eval` (1 266, 1 483, 1 738 USD; список на 01.11), текст плана выровнен по коду. Тесты падают: «catches every other date of the window in one line» (нарушений нет). После: `types-ok`; `ai-eval-dates-airline` 7/7, `ai-eval` 47/47, `eval-checks` 34/34; eslint, prettier — чисто.

**Задача 3.** Типы `@amin/api` — чисто; eslint и prettier по всем изменённым файлам части — чисто; `pnpm build` — Done (admin, api); `check-files.mjs` — 1 файл, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).
