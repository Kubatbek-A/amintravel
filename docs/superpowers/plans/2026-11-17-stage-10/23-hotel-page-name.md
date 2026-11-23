# Этап 10, часть 23 — страница отеля Компаса не отвергается из-за порядка слов

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть простая (описания и фото отелей; список отелей, цены и заявки не меняются) — проверяющих нет. Миграция есть (**0062**, три пустые колонки `hotel_links`) — координатор решает, нужна ли итоговая проверка.

**Источник.** Задача 1 турфирмы (тестовый чат 23.11.2026, `.claude/tasks/task.md`): клиент дважды попросил фото номера Harman Hotel Sanya (Компас, № 22159) — `send_hotel_photos` ответил `none`. Фото бот берёт только из описания со страницы Компаса; страница `…/hainan/harman_hotel_sanya/` пришла из цены самого Компаса (`hotelUrl`), но была отвергнута как «страница другого отеля» (`page_mismatch`): в каталоге «Harman Hotel Sanya», в заголовке страницы «Sanya Harman Resort». Адрес после отказа забывается молча, и следующий поиск повторяет то же.

Задача, пункты 1, 2, 3, 5 (4 и 6 — координатор после выкладки; для 4 часть даёт команду).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-23` от `main` `a5394706` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало» этого текста), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| Страница из цены Компаса (`hotel_links.page_source = 'offer'`) | Сверялась с названием каталога (`pageIsOfHotel`), отказ — `mismatch` | Принимается без сверки названия: поставщик сам назвал её страницей отеля |
| Страница из карты сайта (`page_source = 'sitemap'`) | Совпадение ключа названия целиком или начала | То же **или** те же значимые слова в любом порядке (`coreKey`: без «hotel», «resort», «spa», «the», «and», «отель»), при несовпадении звёзд — нет. «Harman Hotel Sanya» = «Sanya Harman Resort 4*» |
| Отказ по названию | `forgetPage`: адрес стёрт, в журнале только `hotel details not read` с кодом | Адрес стёрт **и** сохранён как отвергнутый: `hotel_links.page_rejected_url`, `page_rejected_name` (название на странице), `page_rejected_at` (миграция **0062**); строка журнала `hotel page of another name` с обоими названиями (`hotelName`, `pageName`; адреса и текста страницы нет). Карта сайта тот же адрес больше не ставит; адрес из цены — ставит; удачное чтение страницы снимает отметку |
| Карточка тура в админке («Ссылки для клиента») | — | Строка «Страница Kompas не подошла по названию: на ней «…»» (`OfferHotelLinks.pageRejected`) |
| Проверка масштаба (п. 4) | Нет | Команда `node dist/hotel-pages-probe.js [--limit <страниц>] [--again]` в контейнере worker: отели списка турфирмы (`priority_hotels`, вид «отель») у Компаса → прочитано / прочитано раньше (30 дней) / страница пустая или пропала / без страницы / отвергнуто по названию (оба названия) / сбой сайта / осталось из-за `--limit` |

**Не меняется.** Чтение страницы (вежливость, пределы, 30 дней), `HotelDetails`, инструменты AI (`send_hotel_photos`, `get_offer_details`), ссылки для клиента, сопоставление отелей двух поставщиков (`matchHotels`), настройки, промпты, `AI_RULES`.

**Решения автора.**

1. Строка в админке — в карточке тура («Ссылки для клиента»): там владелец видит ссылки отеля и страницу Kompas; отдельной таблицы отелей Компаса в админке нет, а список таких отелей целиком даёт команда п. 4.
2. Отвергнутый адрес хранится, чтобы карта сайта не ставила его снова каждые сутки (иначе отказ повторялся бы); адрес из цены ставится всегда — его сверка названия больше не касается.
3. Команда п. 4 читает только отели вида «отель» (сети — десятки отелей каждая) и через представителя копии (как `HotelDetails`); страницы, прочитанные за 30 дней, не перечитывает (`--again` — перечитать). Настройку `hotels.kompasPages` не смотрит: запускается вручную.
4. Миграционные счётчики `deals-transfer.int-spec.ts` (15) и `hotel-tables.int-spec.ts` (21) не были обновлены частью 22 (0061) и падают на `main` `a5394706` (проверено: `expected { applied: 16 } to deeply equal { applied: 15 }`, `expected 22 to be 21`) — исправлены здесь вместе с 0062.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): проверка типов всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `pnpm build`, `bash scripts/e2e-smoke.sh` (затронута админка).
2. Живой поставщик, модель и сервер не используются: страницы Компаса в тестах — тестовый сервер `kompas-pages.int-spec.ts`.
3. Журнал: ни адреса страницы, ни её текста; названия отеля и страницы — только в строке отказа.

---

### Task 1: Миграция 0062 — отвергнутая страница в `hotel_links`

**Files:**
- Create: `apps/api/drizzle/0062_page_rejected.sql`, `apps/api/drizzle/meta/0062_snapshot.json` (drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/src/db/schema.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`

- [ ] **Step 1: Колонки в схеме, тест миграции и счётчики**

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    reviewCount: integer('review_count'),
    createdAt: createdAt(),
```

Стало:

```ts
    reviewCount: integer('review_count'),
    /**
     * The page of the site map refused when it was read (stage 10, part 23; the agency's task 1 of
     * 23.11): its heading named another hotel — the address, the name on the page, when; all or
     * none. The site map does not give that address again; a page of a price of Kompas is taken,
     * and a page of the hotel read well clears them (KompasPages). The card of a tour shows «страница
     * не подошла по названию».
     */
    pageRejectedUrl: text('page_rejected_url'),
    pageRejectedName: text('page_rejected_name'),
    pageRejectedAt: timestamp('page_rejected_at', { withTimezone: true }),
    createdAt: createdAt(),
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
    check('hotel_links_page_check', sql`(${t.pageUrl} is null) = (${t.pageSource} is null)`),
```

Стало:

```ts
    check('hotel_links_page_check', sql`(${t.pageUrl} is null) = (${t.pageSource} is null)`),
    check(
      'hotel_links_page_rejected_check',
      sql`char_length(${t.pageRejectedUrl}) <= 500 and char_length(${t.pageRejectedName}) <= 200 and (${t.pageRejectedUrl} is null) = (${t.pageRejectedName} is null) and (${t.pageRejectedUrl} is null) = (${t.pageRejectedAt} is null)`,
    ),
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 62 });
    const tables = await query<{ tablename: string }>(
```

Стало:

```ts
    expect(result).toEqual({ applied: 63 });
    const tables = await query<{ tablename: string }>(
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

Стало:

```ts
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 62 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 63 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // asked of part 19 (0059), the regular customers of part 20 (0060), one question once of part
    // 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 8 });
```

Стало:

```ts
    // asked of part 19 (0059), the regular customers of part 20 (0060), one question once of part
    // 22 (0061), the refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // customers of part 20 (0060), one question once of part 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 7 });
```

Стало:

```ts
    // customers of part 20 (0060), one question once of part 22 (0061), the refused pages of part
    // 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 8 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0060 and one question once of part 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
```

Стало:

```ts
    // 0060, one question once of part 22 (0061) and the refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 3 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // (0059), the regular customers of part 20 (0060), one question once of part 22 (0061).
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

Стало:

```ts
    // (0059), the regular customers of part 20 (0060), one question once of part 22 (0061), the
    // refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 12 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '62' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '63' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect((await sales()).slice(-2)).toEqual([
```

Стало:

```ts
    // 0061 and the refused pages of part 23 (0062).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
    expect((await sales()).slice(-2)).toEqual([
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
```

Стало:

```ts
  it('gives the links of the hotels no refused page, and 0062 runs again unchanged (stage 10, part 23)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0061_sales_one_question');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(
      url,
      "INSERT INTO hotel_links (supplier_id, external_id, page_url, page_source) SELECT id, '22159', 'https://kompastour.com/kg/rus/country/china/hainan/harman_hotel_sanya/', 'offer' FROM suppliers WHERE code = 'kompas'",
    );
    const rows = () =>
      query(
        url,
        'SELECT external_id, page_source, page_rejected_url, page_rejected_name, page_rejected_at FROM hotel_links',
      );
    const untouched = [
      {
        external_id: '22159',
        page_source: 'offer',
        page_rejected_url: null,
        page_rejected_name: null,
        page_rejected_at: null,
      },
    ];

    expect(await runMigrations(url)).toEqual({ applied: 1 });
    expect(await rows()).toEqual(untouched);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0062_page_rejected.sql'), 'utf8');
    await query(url, sql.replaceAll('--> statement-breakpoint', ''));
    expect(await rows()).toEqual(untouched);
  });

  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0055; part 9: 0056; part 10: 0057; part 12: 0058; part 19: 0059; part 20: 0060).
    expect(await runMigrations(url)).toEqual({ applied: 15 });
```

Стало:

```ts
    // 0055; part 9: 0056; part 10: 0057; part 12: 0058; part 19: 0059; part 20: 0060; part 22:
    // 0061; part 23: 0062).
    expect(await runMigrations(url)).toEqual({ applied: 17 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // 0040 to 0060 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers).
    expect(reopened).toBe(21);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 21 });
```

Стало:

```ts
    // 0040 to 0062 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked;
    // part 20: the regular customers; part 22: one question once; part 23: the refused pages).
    expect(reopened).toBe(23);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 23 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    ).toBe('hotel_links_page_url_check');
```

Стало:

```ts
    ).toBe('hotel_links_page_url_check');
    // A refused page of the site map (stage 10, part 23): its address, its name, when — all or none.
    expect(
      await brokenConstraint(
        insert('1002', ', page_rejected_url', ", 'https://kompastour.com/kg/rus/country/a/b/c/'"),
      ),
    ).toBe('hotel_links_page_rejected_check');
```

Применение: `node apply-edits.mjs <план> 1 <ветка> 1`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm exec vitest run apps/api/test/migrate.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|×" | head -14`

Expected: падают проверки числа миграций (63) и новый тест (миграции 0062 ещё нет).

- [ ] **Step 3: Миграция (drizzle-kit)**

Run: `pnpm --filter @amin/api db:generate --name page_rejected 2>&1 | tail -2`

Expected: код 0, `drizzle/0062_page_rejected.sql`, `0062_snapshot.json` и запись в `_journal.json` — как их написал drizzle-kit: три `ADD COLUMN` и `ADD CONSTRAINT "hotel_links_page_rejected_check"`.

- [ ] **Step 4: SQL — повторяемый**

Замените содержимое `apps/api/drizzle/0062_page_rejected.sql`:

```sql
-- drizzle-kit (`db:generate --name page_rejected`) by schema.ts, then made safe to run again
-- (stage 10, part 23; the agency's task 1 of 23.11): the page of the site map of Kompas refused when
-- it was read — its heading named another hotel: the address, the name on the page, when. Empty for
-- every row; the worker fills them (KompasPages), the card of a tour shows them.
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "page_rejected_url" text;--> statement-breakpoint
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "page_rejected_name" text;--> statement-breakpoint
ALTER TABLE "hotel_links" ADD COLUMN IF NOT EXISTS "page_rejected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "hotel_links" DROP CONSTRAINT IF EXISTS "hotel_links_page_rejected_check";--> statement-breakpoint
ALTER TABLE "hotel_links" ADD CONSTRAINT "hotel_links_page_rejected_check" CHECK (char_length("hotel_links"."page_rejected_url") <= 500 and char_length("hotel_links"."page_rejected_name") <= 200 and ("hotel_links"."page_rejected_url" is null) = ("hotel_links"."page_rejected_name" is null) and ("hotel_links"."page_rejected_url" is null) = ("hotel_links"."page_rejected_at" is null));
```

Применение: `node apply-step.mjs <план> 1 4 <ветка>`.

- [ ] **Step 5: Тесты проходят, схема сходится, коммит**

Run:

```bash
for f in apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done
pnpm --filter @amin/api exec drizzle-kit check 2>&1 | tail -1
pnpm --filter @amin/api db:generate --name check 2>&1 | tail -1
tail -c 1 apps/api/drizzle/meta/_journal.json | od -c | head -1
```

Expected: тесты проходят; `drizzle-kit check` — «Everything's fine»; повторная генерация — «No schema changes»; журнал кончается переводом строки (если нет — `printf '\n' >> apps/api/drizzle/meta/_journal.json`).

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts
git commit -m "feat(db): migration 0062 — the refused page of a hotel at Kompas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Страница из цены — без сверки; слова в любом порядке; отказ сохраняется

**Files:**
- Modify: `apps/api/src/hotels/hotel-matching.ts`, `apps/api/src/hotels/hotel-matching.spec.ts`, `apps/api/src/hotels/kompas-pages.ts`, `apps/api/test/kompas-pages.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/hotels/hotel-matching.spec.ts`

Было:

```ts
    expect(
      pageIsOfHotel(
        { name: 'Rixos', latinName: null, stars: '5*' },
        { name: 'Rixos Premium Belek', stars: 5 },
      ),
    ).toBe(false);
  });
});
```

Стало:

```ts
    expect(
      pageIsOfHotel(
        { name: 'Rixos', latinName: null, stars: '5*' },
        { name: 'Rixos Premium Belek', stars: 5 },
      ),
    ).toBe(false);
  });

  it('takes the same words in another order, «Hotel» and «Resort» aside, when the stars agree (stage 10, part 23)', () => {
    const harman = { name: 'Harman Hotel Sanya', latinName: null, stars: '4*' };

    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Resort', stars: 4 })).toBe(true);
    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Resort & Spa', stars: null })).toBe(true);
    expect(
      pageIsOfHotel(
        { name: 'Отель Harman Sanya', latinName: null, stars: null },
        { name: 'Sanya Harman Resort', stars: 4 },
      ),
    ).toBe(true);
    // Other stars, another word, a word fewer: not the hotel.
    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Resort', stars: 5 })).toBe(false);
    expect(pageIsOfHotel(harman, { name: 'Sanya Harman Bay Resort', stars: 4 })).toBe(false);
    expect(pageIsOfHotel(harman, { name: 'Sanya Resort', stars: 4 })).toBe(false);
    expect(pageIsOfHotel(harman, { name: 'Sunny Bay Resort', stars: 4 })).toBe(false);
  });
});
```

#### Правка `apps/api/test/kompas-pages.int-spec.ts`

Было:

```ts
const PAGE = readFileSync(path.join(FIXTURES, 'hotel-page.html'), 'utf8');
```

Стало:

```ts
const PAGE = readFileSync(path.join(FIXTURES, 'hotel-page.html'), 'utf8');
/** The page of «Harman Hotel Sanya» as the site heads it: «Sanya Harman Resort 4*» (stage 10, part 23). */
const HARMAN_PAGE = PAGE.replaceAll('Sunny Bay Resort', 'Sanya Harman Resort');
```

#### Правка `apps/api/test/kompas-pages.int-spec.ts`

Было:

```ts
      case '/kg/rus/country/china/hainan/sunny_bay_resort/':
        return reply(200, 'text/html; charset=UTF-8', PAGE);
```

Стало:

```ts
      case '/kg/rus/country/china/hainan/sunny_bay_resort/':
        return reply(200, 'text/html; charset=UTF-8', PAGE);
      case '/kg/rus/country/china/hainan/harman_hotel_sanya/':
        return reply(200, 'text/html; charset=UTF-8', HARMAN_PAGE);
```

#### Правка `apps/api/test/kompas-pages.int-spec.ts`

Было:

```ts
  const setPage = (hotel: HotelRef, url: string) =>
    db
      .insert(hotelLinks)
      .values({
        supplierId: hotel.supplierId,
        externalId: hotel.hotelExternalId,
        pageUrl: url,
        pageSource: 'offer',
      })
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: { pageUrl: url, pageSource: 'offer' },
      });
```

Стало:

```ts
  const setPage = (hotel: HotelRef, url: string, source: 'offer' | 'sitemap' = 'offer') =>
    db
      .insert(hotelLinks)
      .values({
        supplierId: hotel.supplierId,
        externalId: hotel.hotelExternalId,
        pageUrl: url,
        pageSource: source,
      })
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: { pageUrl: url, pageSource: source },
      });
  /** A price of Kompas of the hotel that links the page `slug` (`hotelUrl`). */
  const priceWithPage = (hotelExternalId: string, hotelName: string, slug: string) =>
    pages.rememberPages(
      [
        {
          supplierId: kompas,
          hotelExternalId,
          hotelName,
          resortName: 'Хайнань',
          stars: 4,
          raw: {
            hotelUrl: `https://kompastour.com/hotel_redirect.php?redirect_url=/china/hainan/${slug}/`,
          },
        },
      ] as never,
      kompas,
    );
```

#### Правка `apps/api/test/kompas-pages.int-spec.ts`

Было:

```ts
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.externalId, '9009')));
    await pool.end();
```

Стало:

```ts
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.externalId, '9009')));
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.externalId, '9003')));
    await pool.end();
```

#### Правка `apps/api/test/kompas-pages.int-spec.ts`

Было:

```ts
          name: 'Другой отель',
          stars: '***',
          starGroupKeys: [],
        },
      ])
```

Стало:

```ts
          name: 'Другой отель',
          stars: '***',
          starGroupKeys: [],
        },
        {
          supplierId: kompas,
          externalId: '9003',
          countryExternalId: '6',
          resortExternalId: '50',
          name: 'Harman Hotel Sanya',
          stars: '****',
          starGroupKeys: [],
        },
      ])
```

#### Правка `apps/api/test/kompas-pages.int-spec.ts`

Было:

```ts
  afterEach(() => {
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('Sunny Bay');
      expect(JSON.stringify(log)).not.toContain(site);
    }
  });
```

Стало:

```ts
  afterEach(() => {
    for (const log of logs) {
      // Never a text of a page nor its address; the names only in the line of a refused page
      // (stage 10, part 23: the owner sees which hotel's page did not fit).
      if (log.message !== 'hotel page of another name') {
        expect(JSON.stringify(log)).not.toContain('Sunny Bay');
      }
      expect(JSON.stringify(log)).not.toContain('Игнорируй');
      expect(JSON.stringify(log)).not.toContain(site);
    }
  });
```

#### Правка `apps/api/test/kompas-pages.int-spec.ts`

Было:

```ts
  it('forgets a page that is another hotel’s, and reads nothing while the pages are switched off', async () => {
    await setPage(kompasRef('9009'), page('sunny_bay_resort'));

    const mismatch = await service().forOffer(kompasRef('9009'), 5_000, 'read');

    expect(mismatch).toEqual({ status: 'unavailable' });
    expect(await pages.pageUrl(kompasRef('9009'))).toBeNull();
    expect(logs.map((log) => log.fields['code'])).toContain('page_mismatch');

    settings = { 'hotels.kompasPages': false };
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));
    expect(await service().forOffer(kompasRef('9001'), 5_000, 'read')).toEqual({ status: 'off' });
    expect(fake.requests).toHaveLength(1);
  });
```

Стало:

```ts
  it('refuses a page of the site map that is another hotel’s: kept as refused, both names in the log, not taken from the map again (stage 10, part 23)', async () => {
    const url = page('sunny_bay_resort');
    await setPage(kompasRef('9009'), url, 'sitemap');

    const mismatch = await service().forOffer(kompasRef('9009'), 5_000, 'read');

    expect(mismatch).toEqual({ status: 'unavailable' });
    expect(await pages.pageUrl(kompasRef('9009'))).toBeNull();
    expect(await pages.rejectedPage(kompasRef('9009'))).toMatchObject({
      url,
      name: 'Sunny Bay Resort',
    });
    expect(logs.map((log) => log.fields['code'])).toContain('page_mismatch');
    expect(logs.filter((log) => log.message === 'hotel page of another name')).toEqual([
      {
        level: 'warn',
        fields: {
          supplierId: kompas,
          hotel: '9009',
          hotelName: 'Другой отель',
          pageName: 'Sunny Bay Resort',
        },
        message: 'hotel page of another name',
      },
    ]);
    expect(await detailsRows()).toEqual([]);

    // The site map gives the refused page again: not taken.
    expect(await pages.setPages([{ hotel: kompasRef('9009'), url }])).toBe(1);
    expect(await pages.pageUrl(kompasRef('9009'))).toBeNull();
    // A price of Kompas names it: taken, and read without a look at the name; the refusal is gone.
    await priceWithPage('9009', 'Другой отель', 'sunny_bay_resort');
    expect(await pages.pageUrl(kompasRef('9009'))).toBe(url);
    expect(await service().forOffer(kompasRef('9009'), 5_000, 'read')).toMatchObject({
      status: 'found',
      source: 'page',
    });
    expect(await pages.rejectedPage(kompasRef('9009'))).toBeNull();
  });

  it('reads the page a price of Kompas named whatever its heading: «Sanya Harman Resort» of «Harman Hotel Sanya», the description and the photos kept (stage 10, part 23)', async () => {
    await priceWithPage('9003', 'Harman Hotel Sanya', 'harman_hotel_sanya');

    const harman = await service().forOffer(kompasRef('9003'), 5_000, 'read');

    expect(harman).toMatchObject({
      status: 'found',
      source: 'page',
      address: '12, Coast Road, Sanya Bay',
      photos: [
        { url: 'https://kompastour.com/useruploads/hotels/hotel_aaa111.jpg' },
        { url: 'https://kompastour.com/useruploads/hotels/hotel_bbb222.jpg' },
      ],
    });
    expect((harman as { description: string | null }).description).toContain('Sanya Harman Resort');
    expect(await detailsRows()).toEqual([
      { supplierId: kompas, externalId: '9003', status: 'found', source: 'page' },
    ]);
    expect(await pages.rejectedPage(kompasRef('9003'))).toBeNull();
    expect(logs.filter((log) => log.level === 'warn')).toEqual([]);
  });

  it('takes a page of the site map whose heading has the same words in another order (stage 10, part 23)', async () => {
    await setPage(kompasRef('9003'), page('harman_hotel_sanya'), 'sitemap');

    expect(await service().forOffer(kompasRef('9003'), 5_000, 'read')).toMatchObject({
      status: 'found',
      source: 'page',
    });
    expect(await pages.pageUrl(kompasRef('9003'))).toBe(page('harman_hotel_sanya'));
    expect(logs.filter((log) => log.level === 'warn')).toEqual([]);
  });

  it('reads nothing while the pages are switched off', async () => {
    settings = { 'hotels.kompasPages': false };
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));

    expect(await service().forOffer(kompasRef('9001'), 5_000, 'read')).toEqual({ status: 'off' });
    expect(fake.requests).toEqual([]);
  });
```

Применение: `node apply-edits.mjs <план> 2 <ветка> 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run apps/api/src/hotels/hotel-matching.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|×" | head -6
pnpm exec vitest run apps/api/test/kompas-pages.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|×" | head -10
```

Expected: `hotel-matching.spec.ts` — падает новый тест («Sanya Harman Resort» не принят: прежнее правило сравнивает только ключ целиком и начало); `kompas-pages.int-spec.ts` — падают три новых теста (`rejectedPage` нет; страница из цены отвергается по названию; страница карты сайта «Sanya Harman Resort» отвергается).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/hotels/hotel-matching.ts`

Было:

```ts
/**
 * Whether the page of a hotel at Kompas (its heading's name and stars) is of the hotel of the
 * catalog: a key of the names the same, or one loose key the other's beginning — the site adds
 * the town to the name («Milana Beach Resort & Spa Phu Quoc» for «Milana Beach Resort & Spa»,
 * live on 2026-10-28) — when the stars do not differ (unknown on either side agrees).
 */
export function pageIsOfHotel(
  ours: { name: string; latinName: string | null; stars: string | null },
  page: { name: string; stars: number | null },
): boolean {
  const mine = hotelNameKeys(ours.name, ours.latinName);
  const theirs = hotelNameKeys(page.name);
  if ([...theirs.strict].some((key) => mine.strict.has(key))) return true;
  if ([...theirs.loose].some((key) => mine.loose.has(key))) return true;
  const ourStars = /[1-5]/.exec(ours.stars ?? '')?.[0];
  if (ourStars !== undefined && page.stars !== null && Number(ourStars) !== page.stars)
    return false;
  return [...theirs.loose].some((key) =>
```

Стало:

```ts
/**
 * Whether the page of a hotel at Kompas (its heading's name and stars) is of the hotel of the
 * catalog: a key of the names the same; or, when the stars do not differ (unknown on either side
 * agrees), the same words that tell hotels apart in any order — the core key, «hotel», «resort»,
 * «spa» aside («Sanya Harman Resort» for «Harman Hotel Sanya», live on 2026-11-23: stage 10, part
 * 23) — or one loose key the other's beginning — the site adds the town to the name («Milana
 * Beach Resort & Spa Phu Quoc» for «Milana Beach Resort & Spa», live on 2026-10-28). Only a page
 * of the site map is asked: a page a price of Kompas named is the hotel's (KompasPages).
 */
export function pageIsOfHotel(
  ours: { name: string; latinName: string | null; stars: string | null },
  page: { name: string; stars: number | null },
): boolean {
  const mine = hotelNameKeys(ours.name, ours.latinName);
  const theirs = hotelNameKeys(page.name);
  if ([...theirs.strict].some((key) => mine.strict.has(key))) return true;
  if ([...theirs.loose].some((key) => mine.loose.has(key))) return true;
  const ourStars = /[1-5]/.exec(ours.stars ?? '')?.[0];
  if (ourStars !== undefined && page.stars !== null && Number(ourStars) !== page.stars)
    return false;
  if ([...theirs.core].some((key) => mine.core.has(key))) return true;
  return [...theirs.loose].some((key) =>
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
import { and, eq, sql } from 'drizzle-orm';
```

Стало:

```ts
import { and, eq, isNotNull, sql } from 'drizzle-orm';
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
/**
 * Why a page was not read: `timeout`, `unavailable` (no answer, a server error), `not_html`,
 * `too_large`, `mismatch` (the page is another hotel's: its address is forgotten).
 */
```

Стало:

```ts
/**
 * Why a page was not read: `timeout`, `unavailable` (no answer, a server error), `not_html`,
 * `too_large`, `mismatch` (a page of the site map is another hotel's: its address is refused,
 * stage 10, part 23).
 */
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
  /** Forgets the page of the hotel: it was another hotel's. */
  async forgetPage(hotel: HotelRef): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({ pageUrl: null, pageSource: null })
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      );
  }
```

Стало:

```ts
  /**
   * The page of the site map refused for the hotel (stage 10, part 23): its address, the name its
   * heading gave, when; null — none stands.
   */
  async rejectedPage(hotel: HotelRef): Promise<{ url: string; name: string; at: Date } | null> {
    const [row] = await this.db
      .select({
        url: hotelLinks.pageRejectedUrl,
        name: hotelLinks.pageRejectedName,
        at: hotelLinks.pageRejectedAt,
      })
      .from(hotelLinks)
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      )
      .limit(1);
    if (row === undefined || row.url === null || row.name === null || row.at === null) return null;
    return { url: row.url, name: row.name, at: row.at };
  }
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
  /**
   * Reads the page of the hotel at `url` and keeps what it says (`source` = 'page'): `found`, or
   * `none` when the site has no such page (a redirect, 404, not a page of a hotel). A page of
   * another hotel (the names do not agree with the catalog) is forgotten (KompasPageError
   * `mismatch`); a failure of the site throws a KompasPageError too, keeping nothing.
   */
```

Стало:

```ts
  /**
   * Reads the page of the hotel at `url` and keeps what it says (`source` = 'page'): `found`, or
   * `none` when the site has no such page (a redirect, 404, not a page of a hotel). A page of the
   * site map whose heading names another hotel (#pageCheck) is refused — its address forgotten and
   * kept as refused with the page's name, a line of the log with both names (KompasPageError
   * `mismatch`, stage 10, part 23); a failure of the site throws a KompasPageError too, keeping
   * nothing. A page read well clears a refusal.
   */
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
    if (!(await this.#sameHotel(hotel, page))) {
      await this.forgetPage(hotel);
      throw new KompasPageError('mismatch', answer.status);
    }
    const info = infoOfPage(page, new Date());
    await this.#keep(hotel, info);
```

Стало:

```ts
    const check = await this.#pageCheck(hotel, url, page);
    if (!check.same) {
      await this.#reject(hotel, url, page.name);
      // Both names (stage 10, part 23): the owner sees which hotel's page did not fit; never the
      // address of the page nor a text of it.
      this.logger.warn(
        {
          supplierId: hotel.supplierId,
          hotel: hotel.hotelExternalId,
          hotelName: check.name,
          pageName: page.name,
        },
        'hotel page of another name',
      );
      throw new KompasPageError('mismatch', answer.status);
    }
    const info = infoOfPage(page, new Date());
    await this.#keep(hotel, info);
    await this.#clearRejection(hotel);
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
  /** Whether the page named `pageName` is the hotel's: by the keys of the names of the catalog; true for a hotel the catalog has no row of. */
  async #sameHotel(hotel: HotelRef, page: KompasHotelPage): Promise<boolean> {
    const [row] = await this.db
```

Стало:

```ts
  /**
   * Whether the page read at `url` is the hotel's, and the hotel's name in the catalog (for the
   * log). A page a price of Kompas named (`page_source` = 'offer') is, without a look at its
   * heading: the supplier named it the hotel's page (stage 10, part 23: «Sanya Harman Resort» of
   * «Harman Hotel Sanya» was refused); a page of the site map is when the names agree
   * (pageIsOfHotel); a hotel the catalog has no row of — always.
   */
  async #pageCheck(
    hotel: HotelRef,
    url: string,
    page: KompasHotelPage,
  ): Promise<{ same: boolean; name: string | null }> {
    const [link] = await this.db
      .select({ source: hotelLinks.pageSource })
      .from(hotelLinks)
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
          eq(hotelLinks.pageUrl, url),
        ),
      )
      .limit(1);
    if (link?.source === 'offer') return { same: true, name: null };
    const [row] = await this.db
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
      .limit(1);
    return row === undefined || pageIsOfHotel(row, page);
  }
```

Стало:

```ts
      .limit(1);
    if (row === undefined) return { same: true, name: null };
    return { same: pageIsOfHotel(row, page), name: row.name };
  }

  /**
   * The page is another hotel's (stage 10, part 23): its address is forgotten and kept as refused
   * with the name of its heading — the site map does not give it again (#upsertPages), the card of
   * a tour shows «страница не подошла по названию».
   */
  async #reject(hotel: HotelRef, url: string, pageName: string): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({
        pageUrl: null,
        pageSource: null,
        pageRejectedUrl: url,
        pageRejectedName: pageName.slice(0, 200),
        pageRejectedAt: new Date(),
      })
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      );
  }

  /** A page of the hotel read well: no refusal stands (stage 10, part 23). */
  async #clearRejection(hotel: HotelRef): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({ pageRejectedUrl: null, pageRejectedName: null, pageRejectedAt: null })
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
          isNotNull(hotelLinks.pageRejectedUrl),
        ),
      );
  }
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
  /** Rows of `hotel_links` with a page: the first known page and the first known facts stay. */
```

Стало:

```ts
  /**
   * Rows of `hotel_links` with a page: the first known page and the first known facts stay; the
   * page of the site map refused before is not taken again, a page of a price is (stage 10, part
   * 23: it is not checked by the name).
   */
```

#### Правка `apps/api/src/hotels/kompas-pages.ts`

Было:

```ts
          pageUrl: sql`coalesce(${hotelLinks.pageUrl}, excluded.page_url)`,
          pageSource: sql`coalesce(${hotelLinks.pageSource}, excluded.page_source)`,
```

Стало:

```ts
          pageUrl: sql`coalesce(${hotelLinks.pageUrl}, case when excluded.page_source = 'offer' or excluded.page_url is distinct from ${hotelLinks.pageRejectedUrl} then excluded.page_url end)`,
          pageSource: sql`case when ${hotelLinks.pageUrl} is not null then ${hotelLinks.pageSource} when excluded.page_source = 'offer' or excluded.page_url is distinct from ${hotelLinks.pageRejectedUrl} then excluded.page_source end`,
```

Применение: `node apply-edits.mjs <план> 2 <ветка> 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
grep -rn "forgetPage\|#sameHotel" apps/api/src apps/api/test
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/hotels/hotel-matching.spec.ts apps/api/test/kompas-pages.int-spec.ts apps/api/test/hotel-sync.int-spec.ts apps/api/test/hotel-matches.int-spec.ts apps/api/test/hotel-links.int-spec.ts apps/api/src/priority-hotels/priority-match.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done
```

Expected: `grep` ничего не находит; `types-ok`; все файлы проходят (`priority-match.spec.ts` — ключи имён не менялись, сторож).

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs ls 2>/dev/null | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs ls 2>/dev/null | xargs pnpm exec prettier --check
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

```bash
git add -A apps/api
git commit -m "fix(hotels): the page a price of Kompas named is the hotel's; the words of a name in any order; a refused page kept

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Карточка тура — «страница не подошла по названию»

**Files:**
- Modify: `packages/contracts/src/hotels.ts`, `packages/contracts/src/hotels.spec.ts`, `apps/api/src/hotels/hotel-links.ts`, `apps/api/test/hotel-links-api.int-spec.ts`, `apps/api/test/hotel-links.int-spec.ts`, `apps/admin/src/search/offer-details.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/pages/offer-card.spec.tsx`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/hotels.spec.ts`

Было:

```ts
    expect(OfferHotelLinksSchema.parse(EMPTY_HOTEL_LINKS)).toEqual({
      customer: null,
      booking: null,
      bookingStatus: null,
      page: null,
      tour: null,
    });
```

Стало:

```ts
    expect(OfferHotelLinksSchema.parse(EMPTY_HOTEL_LINKS)).toEqual({
      customer: null,
      booking: null,
      bookingStatus: null,
      page: null,
      tour: null,
      pageRejected: null,
    });
```

#### Правка `packages/contracts/src/hotels.spec.ts`

Было:

```ts
      tour: 'https://kompastour.com/kg/rus/tours/china/sunny_bay_resort/?tours_from_id=1',
    };
    expect(OfferHotelLinksSchema.parse(links)).toEqual(links);
```

Стало:

```ts
      tour: 'https://kompastour.com/kg/rus/tours/china/sunny_bay_resort/?tours_from_id=1',
      // The name on a page of the site map refused (stage 10, part 23).
      pageRejected: 'Sunny Bay Hotel & Villas',
    };
    expect(OfferHotelLinksSchema.parse(links)).toEqual(links);
    expect(OfferHotelLinksSchema.safeParse({ ...links, pageRejected: undefined }).success).toBe(
      false,
    );
```

#### Правка `apps/api/test/hotel-links-api.int-spec.ts`

Было:

```ts
      page: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      tour: null,
    });
    expect(body.rooms).toEqual([]);
```

Стало:

```ts
      page: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      tour: null,
      pageRejected: null,
    });
    expect(body.rooms).toEqual([]);

    // A page of the site map refused by the name (stage 10, part 23): the card says which.
    await db
      .update(hotelLinks)
      .set({
        pageRejectedUrl: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle/',
        pageRejectedName: 'Red Castle Resort Ajman',
        pageRejectedAt: new Date(),
      })
      .where(eq(hotelLinks.externalId, '16531'));
    const refused = OfferHotelResponseSchema.parse(
      (await request('GET', `/offers/${id}/hotel`)).json(),
    );
    expect(refused.links.pageRejected).toBe('Red Castle Resort Ajman');
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
      bookingStatus: 'manual',
      page: null,
      tour: null,
    });
```

Стало:

```ts
      bookingStatus: 'manual',
      page: null,
      tour: null,
      pageRejected: null,
    });
```

#### Правка `apps/admin/src/pages/offer-card.spec.tsx`

Было:

```ts
  links: { customer: null, booking: null, bookingStatus: null, page: null, tour: null },
};

const NO_HOTEL: OfferHotelResponse = {
```

Стало:

```ts
  links: {
    customer: null,
    booking: null,
    bookingStatus: null,
    page: null,
    tour: null,
    pageRejected: null,
  },
};

const NO_HOTEL: OfferHotelResponse = {
```

#### Правка `apps/admin/src/pages/offer-card.spec.tsx`

Было:

```ts
  links: { customer: null, booking: null, bookingStatus: null, page: null, tour: null },
};

const RESULTS: SearchResults = {
```

Стало:

```ts
  links: {
    customer: null,
    booking: null,
    bookingStatus: null,
    page: null,
    tour: null,
    pageRejected: null,
  },
};

const RESULTS: SearchResults = {
```

#### Правка `apps/admin/src/pages/offer-card.spec.tsx`

Было:

```ts
        tour: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
      },
    };
```

Стало:

```ts
        tour: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
        pageRejected: 'Red Castle Resort Ajman',
      },
    };
```

#### Правка `apps/admin/src/pages/offer-card.spec.tsx`

Было:

```ts
    expect(dialog.getByText('Booking.com: ещё не искали')).toBeInTheDocument();
```

Стало:

```ts
    expect(dialog.getByText('Booking.com: ещё не искали')).toBeInTheDocument();
    // A page of the site map refused by the name (stage 10, part 23).
    expect(
      dialog.getByText('Страница Kompas не подошла по названию: на ней «Red Castle Resort Ajman»'),
    ).toBeInTheDocument();
```

Применение: `node apply-edits.mjs <план> 3 <ветка> 1`.

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run packages/contracts/src/hotels.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|×" | head -6
pnpm exec vitest run apps/admin/src/pages/offer-card.spec.tsx 2>&1 | grep -E "Test Files |Tests |FAIL|×" | head -6
```

Expected: `hotels.spec.ts` — падает тест ссылок (поля `pageRejected` в схеме нет: `parse` его выбрасывает); `offer-card.spec.tsx` — падает тест ссылок (строки нет).

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/hotels.ts`

Было:

```ts
 * tour at Kompas with the search filled in (the owner's addition of 2026-10-28).
 */
export const OfferHotelLinksSchema = z.object({
```

Стало:

```ts
 * tour at Kompas with the search filled in (the owner's addition of 2026-10-28); `pageRejected` —
 * the name on a page of the site map of Kompas refused as another hotel's (stage 10, part 23: the
 * card shows «страница не подошла по названию»), null — none.
 */
export const OfferHotelLinksSchema = z.object({
```

#### Правка `packages/contracts/src/hotels.ts`

Было:

```ts
  page: httpsUrl.nullable(),
  tour: httpsUrl.nullable(),
});
```

Стало:

```ts
  page: httpsUrl.nullable(),
  tour: httpsUrl.nullable(),
  pageRejected: z.string().nullable(),
});
```

#### Правка `packages/contracts/src/hotels.ts`

Было:

```ts
  page: null,
  tour: null,
});
```

Стало:

```ts
  page: null,
  tour: null,
  pageRejected: null,
});
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
      page: links?.page ?? null,
      tour: links?.tour ?? null,
    };
```

Стало:

```ts
      page: links?.page ?? null,
      tour: links?.tour ?? null,
      pageRejected: links?.row?.pageRejectedName ?? null,
    };
```

#### Правка `apps/admin/src/search/offer-details.tsx`

Было:

```tsx
      {links.tour !== null && (
        <SupplierLink href={links.tour}>{t('search.card.hotelInfo.links.tour')}</SupplierLink>
      )}
```

Стало:

```tsx
      {links.tour !== null && (
        <SupplierLink href={links.tour}>{t('search.card.hotelInfo.links.tour')}</SupplierLink>
      )}
      {links.pageRejected !== null && (
        <Text size="sm" c="orange">
          {t('search.card.hotelInfo.links.pageRejected', { name: links.pageRejected })}
        </Text>
      )}
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          tour: 'Тур на сайте Kompas с параметрами',
```

Стало:

```ts
          tour: 'Тур на сайте Kompas с параметрами',
          // A page of the site map refused by the name (stage 10, part 23).
          pageRejected: 'Страница Kompas не подошла по названию: на ней «{{name}}»',
```

Применение: `node apply-edits.mjs <план> 3 <ветка> 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build 2>&1 | tail -1
pnpm -r exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in packages/contracts/src/hotels.spec.ts apps/admin/src/pages/offer-card.spec.tsx apps/api/test/hotel-links-api.int-spec.ts apps/api/test/offer-hotel-api.int-spec.ts apps/api/test/hotel-links.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs ls 2>/dev/null | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs ls 2>/dev/null | xargs pnpm exec prettier --check
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

```bash
git add -A packages/contracts/src apps/api apps/admin
git commit -m "feat(admin): the card of a tour says the page of the hotel at Kompas did not fit by the name

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Команда проверки страниц отелей турфирмы (п. 4)

**Files:**
- Create: `apps/api/src/hotels/hotel-pages-probe.ts`, `apps/api/src/hotels/hotel-pages-probe.spec.ts`, `apps/api/src/hotel-pages-probe.ts`, `apps/api/test/hotel-pages-probe.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/hotels/hotel-pages-probe.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { HotelInfo, HotelRef } from '../search/hotel-details.js';
import {
  type ListHotel,
  pagesProbeReport,
  parsePagesProbeArgs,
  probeHotelPages,
} from './hotel-pages-probe.js';
import { HOTEL_PAGE_TTL_MS, KompasPageError } from './kompas-pages.js';

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const NOW = new Date('2026-11-24T06:00:00Z');
const ref = (id: string): HotelRef => ({ supplierId: KOMPAS, hotelExternalId: id });
const hotel = (id: string, name: string, readAt: Date | null = null): ListHotel => ({
  hotel: ref(id),
  name,
  readAt,
});
const FOUND: HotelInfo = {
  status: 'found',
  description: 'У моря.',
  location: null,
  transfer: null,
  address: null,
  amenities: [],
  photos: [],
  fetchedAt: NOW,
  source: 'page',
  rooms: [],
  notes: null,
};

/** The pages of Kompas as a test sets them: a page or none, and what reading it gives. */
function fakePages(
  known: Record<string, { url?: string; read?: HotelInfo | Error; rejected?: string }>,
) {
  const reads: string[] = [];
  const pages = {
    pageUrl: (hotel: HotelRef) => Promise.resolve(known[hotel.hotelExternalId]?.url ?? null),
    read: (hotel: HotelRef) => {
      reads.push(hotel.hotelExternalId);
      const outcome = known[hotel.hotelExternalId]?.read;
      return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome ?? FOUND);
    },
    rejectedPage: (hotel: HotelRef) => {
      const name = known[hotel.hotelExternalId]?.rejected;
      return Promise.resolve(
        name === undefined ? null : { url: 'https://kompastour.com/x/', name, at: NOW },
      );
    },
  };
  return { pages, reads };
}

describe('the probe of the pages of the agency’s hotels at Kompas (stage 10, part 23)', () => {
  it('reads the arguments: a limit of pages, again', () => {
    expect(parsePagesProbeArgs([])).toEqual({ ok: true, args: { limit: null, again: false } });
    expect(parsePagesProbeArgs(['--limit', '40', '--again'])).toEqual({
      ok: true,
      args: { limit: 40, again: true },
    });
    expect(parsePagesProbeArgs(['--limit'])).toMatchObject({ ok: false });
    expect(parsePagesProbeArgs(['--limit', '0'])).toMatchObject({ ok: false });
    expect(parsePagesProbeArgs(['--limit', 'all'])).toMatchObject({ ok: false });
    expect(parsePagesProbeArgs(['--hotel', 'x'])).toMatchObject({ ok: false });
  });

  it('counts the pages read, read before, empty, missing, refused by the name and failed', async () => {
    const { pages, reads } = fakePages({
      '1': { url: 'https://kompastour.com/1/' },
      '2': { url: 'https://kompastour.com/2/', read: { status: 'none' } },
      '4': { rejected: 'Sanya Harman Resort' },
      '5': { url: 'https://kompastour.com/5/', read: new KompasPageError('mismatch', 200) },
      '6': { url: 'https://kompastour.com/6/', read: new KompasPageError('timeout') },
      '7': { url: 'https://kompastour.com/7/', read: new Error('boom') },
      '8': { url: 'https://kompastour.com/8/' },
    });
    const fresh = new Date(NOW.getTime() - HOTEL_PAGE_TTL_MS + 60_000);
    const old = new Date(NOW.getTime() - HOTEL_PAGE_TTL_MS - 60_000);

    const outcome = await probeHotelPages(
      [
        hotel('1', 'Sunny Bay Resort', old),
        hotel('2', 'Gone Hotel'),
        hotel('3', 'Без страницы'),
        hotel('4', 'Harman Hotel Sanya'),
        hotel('5', 'Другой отель'),
        hotel('6', 'Slow Hotel'),
        hotel('7', 'Broken Hotel'),
        hotel('8', 'Fresh Hotel', fresh),
      ],
      pages,
      { limit: null, again: false },
      NOW,
    );

    expect(outcome).toEqual({
      hotels: 8,
      read: 1,
      readBefore: 1,
      empty: 1,
      withoutPage: 1,
      rejected: [
        { hotel: 'Harman Hotel Sanya', page: 'Sanya Harman Resort' },
        { hotel: 'Другой отель', page: null },
      ],
      failed: { timeout: 1, internal: 1 },
      left: 0,
    });
    expect(reads).toEqual(['1', '2', '5', '6', '7']);
  });

  it('reads no more pages than the limit, and the fresh ones too when asked again', async () => {
    const { pages, reads } = fakePages({
      '1': { url: 'https://kompastour.com/1/' },
      '2': { url: 'https://kompastour.com/2/' },
      '3': { url: 'https://kompastour.com/3/' },
    });

    const outcome = await probeHotelPages(
      [hotel('1', 'One', NOW), hotel('2', 'Two'), hotel('3', 'Three')],
      pages,
      { limit: 2, again: true },
      NOW,
    );

    expect(outcome).toMatchObject({ read: 2, readBefore: 0, left: 1 });
    expect(reads).toEqual(['1', '2']);
  });

  it('prints the outcome: the counts and both names of each refused page', () => {
    expect(
      pagesProbeReport({
        hotels: 8,
        rowsWithoutHotel: 3,
        read: 1,
        readBefore: 1,
        empty: 1,
        withoutPage: 1,
        rejected: [
          { hotel: 'Harman Hotel Sanya', page: 'Sanya Harman Resort' },
          { hotel: 'Другой отель', page: null },
        ],
        failed: { timeout: 1, internal: 1 },
        left: 0,
      }),
    ).toBe(
      [
        'hotels of the list at Kompas: 8 (rows of the list without a hotel at Kompas: 3)',
        'read now: 1',
        'read within 30 days, not read again: 1',
        'the page gone or empty: 1',
        'without a page: 1',
        'refused by the name: 2',
        '  Harman Hotel Sanya — the page: Sanya Harman Resort',
        '  Другой отель — the page: ?',
        'not read, the site failed: 2 (internal 1, timeout 1)',
        'not read, over --limit: 0',
        '',
      ].join('\n'),
    );
  });
});
```

Создайте `apps/api/test/hotel-pages-probe.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  hotelMatches,
  priorityHotels,
  supplierCountries,
  supplierHotelDetails,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { listHotelsAtKompas } from '../src/hotels/hotel-pages-probe.js';

const runId = randomBytes(3).toString('hex');
const COUNTRY = `Пробландия ${runId}`;
const COUNTRY_ID = `p23-${runId}`;
const id = (n: number) => `p23-${runId}-${n}`;
const READ_AT = new Date('2026-11-20T10:00:00Z');

/** The hotels of the agency's list at Kompas for the probe of their pages (stage 10, part 23). */
describe('the hotels of the agency’s list at Kompas', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompas: string;

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    const [row] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    await db
      .insert(supplierCountries)
      .values({ supplierId: kompas, externalId: COUNTRY_ID, name: COUNTRY });
    await db.insert(priorityHotels).values([
      { country: COUNTRY, name: 'Harman Hotel Sanya' },
      { country: COUNTRY, name: 'Nowhere Palace' },
      { country: COUNTRY, name: 'Coral', kind: 'chain' },
    ]);
    const hotel = (n: number, name: string) => ({
      supplierId: kompas,
      externalId: id(n),
      countryExternalId: COUNTRY_ID,
      resortExternalId: '50',
      name,
      starGroupKeys: [],
    });
    await db
      .insert(supplierHotels)
      .values([
        hotel(1, 'Harman Hotel Sanya 4*'),
        hotel(2, 'HARMAN HOTEL SANYA'),
        hotel(3, 'Sunny Bay Resort'),
        hotel(4, 'Coral Garden Hotel'),
      ]);
    // The second is a copy of the first: the page is read under the representative.
    await db.insert(hotelMatches).values({
      supplierId: kompas,
      externalId: id(2),
      twinSupplierId: kompas,
      twinExternalId: id(1),
      score: 1,
    });
    await db.insert(supplierHotelDetails).values({
      supplierId: kompas,
      externalId: id(1),
      status: 'found',
      source: 'page',
      fetchedAt: READ_AT,
    });
  });

  afterAll(async () => {
    const ids = [1, 2, 3, 4].map(id);
    await db
      .delete(supplierHotelDetails)
      .where(
        and(
          eq(supplierHotelDetails.supplierId, kompas),
          inArray(supplierHotelDetails.externalId, ids),
        ),
      );
    await db
      .delete(hotelMatches)
      .where(and(eq(hotelMatches.supplierId, kompas), inArray(hotelMatches.externalId, ids)));
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), inArray(supplierHotels.externalId, ids)));
    await db.delete(priorityHotels).where(eq(priorityHotels.country, COUNTRY));
    await db
      .delete(supplierCountries)
      .where(
        and(eq(supplierCountries.supplierId, kompas), eq(supplierCountries.externalId, COUNTRY_ID)),
      );
    await pool.end();
  });

  it('gives each hotel of the list once, under its representative, with when its page was read; not the chains', async () => {
    const { hotels, rowsWithoutHotel } = await listHotelsAtKompas(db);
    const ours = hotels.filter((entry) => entry.hotel.hotelExternalId.startsWith(`p23-${runId}`));

    expect(ours).toHaveLength(1);
    expect(ours[0]).toMatchObject({
      hotel: { supplierId: kompas, hotelExternalId: id(1) },
      readAt: READ_AT,
    });
    expect(['Harman Hotel Sanya 4*', 'HARMAN HOTEL SANYA']).toContain(ours[0]!.name);
    // «Nowhere Palace» at least: no hotel of Kompas is it.
    expect(rowsWithoutHotel).toBeGreaterThanOrEqual(1);
  });
});
```

Применение: `node apply-step.mjs <план> 4 1 <ветка>`.

- [ ] **Step 2: Тесты падают**

Run: `pnpm exec vitest run apps/api/src/hotels/hotel-pages-probe.spec.ts 2>&1 | grep -E "Test Files |FAIL|Error" | head -4`

Expected: файл не загружается — модуля `./hotel-pages-probe.js` ещё нет.

- [ ] **Step 3: Код**

Создайте `apps/api/src/hotels/hotel-pages-probe.ts`:

```ts
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import {
  hotelMatches,
  priorityHotels,
  supplierCountries,
  supplierHotelDetails,
  supplierHotels,
  suppliers,
} from '../db/schema.js';
import { countryNames } from '../priority-hotels/priority-hotels.js';
import { PriorityMatcher } from '../priority-hotels/priority-match.js';
import type { HotelRef } from '../search/hotel-details.js';
import { looseName } from '../search/search-catalog.js';
import { HOTEL_PAGES_SUPPLIER, hotelRefKey } from './hotel-matches.js';
import { HOTEL_PAGE_TTL_MS, KompasPageError, type KompasPages } from './kompas-pages.js';

/*
 * The pages of the agency's hotels at Kompas, read by hand once (stage 10, part 23; the agency's
 * task 1 of 23.11, point 4): of the hotels of the list (`priority_hotels`, the hotels, not the
 * chains) found at Kompas, how many pages are read, how many hotels have none, how many pages are
 * refused by the name. The command `hotel-pages-probe` prints it; nothing of a customer is read.
 */

/** A hotel of the list at Kompas: the hotel that stands for it (a copy's representative). */
export interface ListHotel {
  hotel: HotelRef;
  /** Its name in the catalog of Kompas. */
  name: string;
  /** When a description was read from its page; null — never. */
  readAt: Date | null;
}

export interface PagesProbeArgs {
  /** Pages read now at most; null — every one. */
  limit: number | null;
  /** Read a page read within HOTEL_PAGE_TTL_MS again too. */
  again: boolean;
}

export interface PagesProbeOutcome {
  hotels: number;
  /** Rows of the list (hotels) no active hotel of Kompas is. */
  rowsWithoutHotel: number;
  /** Read now: the page described the hotel. */
  read: number;
  /** Read within HOTEL_PAGE_TTL_MS: not read again. */
  readBefore: number;
  /** The page is gone (a redirect, 404) or says nothing. */
  empty: number;
  withoutPage: number;
  /** Refused by the name, now or before: the hotel's name, the page's (null — not known). */
  rejected: { hotel: string; page: string | null }[];
  /** Not read for a failure, by its code (KompasPageError; `internal` — anything else). */
  failed: Record<string, number>;
  /** Not read: over the limit. */
  left: number;
}

const USAGE = 'usage: node dist/hotel-pages-probe.js [--limit <pages>] [--again]';
/** Ids in one query at most. */
const IDS_PER_QUERY = 500;

/** `--limit <pages>` (1 to 99 999) and `--again`; anything else is refused. */
export function parsePagesProbeArgs(
  argv: readonly string[],
): { ok: true; args: PagesProbeArgs } | { ok: false; message: string } {
  const args: PagesProbeArgs = { limit: null, again: false };
  for (let at = 0; at < argv.length; at += 1) {
    const arg = argv[at];
    if (arg === '--again') {
      args.again = true;
    } else if (arg === '--limit') {
      const value = argv[at + 1];
      at += 1;
      if (value === undefined || !/^[1-9]\d{0,4}$/.test(value)) {
        return { ok: false, message: `--limit takes a number of pages from 1\n${USAGE}` };
      }
      args.limit = Number(value);
    } else {
      return { ok: false, message: `unknown argument: ${String(arg)}\n${USAGE}` };
    }
  }
  return { ok: true, args };
}

/**
 * The hotels of the agency's list at Kompas: the switched-on rows of kind «hotel», matched within
 * their country (PriorityMatcher, as the search matches them) with the active hotels of Kompas by
 * the name or the Latin name; a copy under its representative (as HotelDetails reads the page),
 * each once; with when its page was read. And how many rows no hotel of Kompas is.
 */
export async function listHotelsAtKompas(
  db: Db,
): Promise<{ hotels: ListHotel[]; rowsWithoutHotel: number }> {
  const rows = await db
    .select({
      id: priorityHotels.id,
      country: priorityHotels.country,
      name: priorityHotels.name,
      kind: priorityHotels.kind,
      aliases: priorityHotels.aliases,
    })
    .from(priorityHotels)
    .where(and(eq(priorityHotels.active, true), eq(priorityHotels.kind, 'hotel')))
    .orderBy(asc(priorityHotels.country), asc(priorityHotels.name), asc(priorityHotels.id));
  const [kompas] = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(eq(suppliers.code, HOTEL_PAGES_SUPPLIER))
    .limit(1);
  if (kompas === undefined) return { hotels: [], rowsWithoutHotel: rows.length };
  const catalog = await db
    .select({
      supplierId: supplierCountries.supplierId,
      externalId: supplierCountries.externalId,
      name: supplierCountries.name,
      latinName: supplierCountries.latinName,
    })
    .from(supplierCountries)
    .where(sql`${supplierCountries.active}`);
  const byCountry = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byCountry.get(row.country);
    if (list === undefined) byCountry.set(row.country, [row]);
    else list.push(row);
  }

  const found: { hotel: HotelRef; name: string }[] = [];
  const matched = new Set<string>();
  for (const [country, countryRows] of byCountry) {
    const names = countryNames(country, catalog);
    const countryIds = catalog
      .filter(
        (entry) =>
          entry.supplierId === kompas.id &&
          [entry.name, entry.latinName].some((name) => name !== null && names.has(looseName(name))),
      )
      .map((entry) => entry.externalId);
    if (countryIds.length === 0) continue;
    const hotels = await db
      .select({
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
      })
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, kompas.id),
          inArray(supplierHotels.countryExternalId, countryIds),
          sql`${supplierHotels.active}`,
        ),
      )
      .orderBy(asc(supplierHotels.name), asc(supplierHotels.externalId));
    const matcher = new PriorityMatcher(countryRows);
    for (const hotel of hotels) {
      const row =
        matcher.match(hotel.name) ??
        (hotel.latinName === null ? undefined : matcher.match(hotel.latinName));
      if (row === undefined) continue;
      matched.add(row.id);
      found.push({
        hotel: { supplierId: kompas.id, hotelExternalId: hotel.externalId },
        name: hotel.name,
      });
    }
  }

  // A copy of a hotel at Kompas stands under its representative (HotelMatches).
  const representatives = new Map<string, HotelRef>();
  const ids = found.map((entry) => entry.hotel.hotelExternalId);
  for (let start = 0; start < ids.length; start += IDS_PER_QUERY) {
    const pairs = await db
      .select({
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twinExternalId: hotelMatches.twinExternalId,
      })
      .from(hotelMatches)
      .where(
        and(
          eq(hotelMatches.supplierId, kompas.id),
          inArray(hotelMatches.externalId, ids.slice(start, start + IDS_PER_QUERY)),
        ),
      );
    for (const pair of pairs) {
      representatives.set(pair.externalId, {
        supplierId: pair.twinSupplierId,
        hotelExternalId: pair.twinExternalId,
      });
    }
  }
  const standing = new Map<string, { hotel: HotelRef; name: string }>();
  for (const entry of found) {
    const hotel = representatives.get(entry.hotel.hotelExternalId) ?? entry.hotel;
    if (!standing.has(hotelRefKey(hotel)))
      standing.set(hotelRefKey(hotel), { hotel, name: entry.name });
  }

  const readAt = new Map<string, Date>();
  const standingIds = [...standing.values()].map((entry) => entry.hotel.hotelExternalId);
  for (let start = 0; start < standingIds.length; start += IDS_PER_QUERY) {
    const details = await db
      .select({
        supplierId: supplierHotelDetails.supplierId,
        externalId: supplierHotelDetails.externalId,
        fetchedAt: supplierHotelDetails.fetchedAt,
      })
      .from(supplierHotelDetails)
      .where(
        and(
          eq(supplierHotelDetails.source, 'page'),
          inArray(supplierHotelDetails.externalId, standingIds.slice(start, start + IDS_PER_QUERY)),
        ),
      );
    for (const row of details) readAt.set(`${row.supplierId}:${row.externalId}`, row.fetchedAt);
  }
  return {
    hotels: [...standing.values()].map(({ hotel, name }) => ({
      hotel,
      name,
      readAt: readAt.get(hotelRefKey(hotel)) ?? null,
    })),
    rowsWithoutHotel: rows.length - matched.size,
  };
}

/**
 * Reads the page of each hotel as the worker reads it (KompasPages: one request at a time, apart,
 * what it says kept): a page read within HOTEL_PAGE_TTL_MS is not read again unless `again`; a
 * hotel without a page — refused before, or none; at most `limit` pages read.
 */
export async function probeHotelPages(
  hotels: readonly ListHotel[],
  pages: Pick<KompasPages, 'pageUrl' | 'read' | 'rejectedPage'>,
  args: PagesProbeArgs,
  now: Date = new Date(),
): Promise<Omit<PagesProbeOutcome, 'rowsWithoutHotel'>> {
  const outcome: Omit<PagesProbeOutcome, 'rowsWithoutHotel'> = {
    hotels: hotels.length,
    read: 0,
    readBefore: 0,
    empty: 0,
    withoutPage: 0,
    rejected: [],
    failed: {},
    left: 0,
  };
  let asked = 0;
  for (const entry of hotels) {
    const fresh =
      entry.readAt !== null && entry.readAt.getTime() > now.getTime() - HOTEL_PAGE_TTL_MS;
    if (fresh && !args.again) {
      outcome.readBefore += 1;
      continue;
    }
    const url = await pages.pageUrl(entry.hotel);
    if (url === null) {
      const refused = await pages.rejectedPage(entry.hotel);
      if (refused === null) outcome.withoutPage += 1;
      else outcome.rejected.push({ hotel: entry.name, page: refused.name });
      continue;
    }
    if (args.limit !== null && asked >= args.limit) {
      outcome.left += 1;
      continue;
    }
    asked += 1;
    try {
      const info = await pages.read(entry.hotel, url);
      if (info.status === 'found') outcome.read += 1;
      else outcome.empty += 1;
    } catch (error) {
      if (error instanceof KompasPageError && error.code === 'mismatch') {
        const refused = await pages.rejectedPage(entry.hotel);
        outcome.rejected.push({ hotel: entry.name, page: refused?.name ?? null });
      } else {
        const code = error instanceof KompasPageError ? error.code : 'internal';
        outcome.failed[code] = (outcome.failed[code] ?? 0) + 1;
      }
    }
  }
  return outcome;
}

/** The outcome as the command prints it: a line a count, a line each refused page. */
export function pagesProbeReport(outcome: PagesProbeOutcome): string {
  const failures = Object.entries(outcome.failed).sort(([one], [other]) =>
    one < other ? -1 : one > other ? 1 : 0,
  );
  const failed = failures.reduce((sum, [, count]) => sum + count, 0);
  const codes = failures.map(([code, count]) => `${code} ${count}`).join(', ');
  return [
    `hotels of the list at Kompas: ${outcome.hotels} (rows of the list without a hotel at Kompas: ${outcome.rowsWithoutHotel})`,
    `read now: ${outcome.read}`,
    `read within 30 days, not read again: ${outcome.readBefore}`,
    `the page gone or empty: ${outcome.empty}`,
    `without a page: ${outcome.withoutPage}`,
    `refused by the name: ${outcome.rejected.length}`,
    ...outcome.rejected.map((one) => `  ${one.hotel} — the page: ${one.page ?? '?'}`),
    `not read, the site failed: ${failed}${codes === '' ? '' : ` (${codes})`}`,
    `not read, over --limit: ${outcome.left}`,
    '',
  ].join('\n');
}
```

Создайте `apps/api/src/hotel-pages-probe.ts`:

```ts
import { loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import {
  listHotelsAtKompas,
  pagesProbeReport,
  parsePagesProbeArgs,
  probeHotelPages,
} from './hotels/hotel-pages-probe.js';
import { KOMPAS_PAGES_DEFAULTS, KompasPages } from './hotels/kompas-pages.js';
import { createStandaloneLogger } from './logging/logger.js';
import type { QueueService } from './queue/queue.module.js';

// The pages of the agency's hotels at Kompas (stage 10, part 23), in the worker's container:
// `docker compose exec -T worker node dist/hotel-pages-probe.js [--limit <pages>] [--again]`.
// Reads the page of every hotel of the list (`priority_hotels`, the hotels) at Kompas that has one
// and was not read within 30 days (`--again`: those too) as the worker reads it — one request at a
// time, two seconds apart — and keeps what it reads; prints how many were read, how many have no
// page, how many were refused by the name (both names). Nothing of a customer. Exit code 1 on a
// failure, 2 on bad arguments.
const parsed = parsePagesProbeArgs(process.argv.slice(2));
if (!parsed.ok) {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(2);
}
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'hotel-pages-probe');
// Its own small pool, like the migrator: the command runs outside the application.
const pool = createPool(config, 'amin-hotel-pages-probe', () => undefined);
try {
  const db = createDb(pool);
  // The line of each page read stays out of the report: the outcome says it all.
  const quiet = { info: () => undefined, warn: () => undefined };
  const noQueue = {
    enqueue: () => Promise.reject(new Error('the probe queues nothing')),
  } as unknown as Pick<QueueService, 'enqueue'>;
  const pages = new KompasPages(db, noQueue, KOMPAS_PAGES_DEFAULTS, quiet);
  const list = await listHotelsAtKompas(db);
  const outcome = await probeHotelPages(list.hotels, pages, parsed.args);
  process.stdout.write(pagesProbeReport({ ...outcome, rowsWithoutHotel: list.rowsWithoutHotel }));
} catch (error) {
  logger.error({ err: error }, 'the probe of the pages of the hotels failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
```

Применение: `node apply-step.mjs <план> 4 3 <ветка>`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/hotels/hotel-pages-probe.spec.ts apps/api/test/hotel-pages-probe.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -3; done
```

Expected: `types-ok`; оба файла проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git status --porcelain -- apps/api | awk '{print $2}' | grep -E '\.ts$' | xargs pnpm exec eslint && echo eslint-ok
git status --porcelain -- apps/api | awk '{print $2}' | grep -E '\.ts$' | xargs pnpm exec prettier --check
```

Expected: `eslint-ok`; prettier — «All matched files use Prettier code style!».

```bash
git add apps/api/src/hotels/hotel-pages-probe.ts apps/api/src/hotels/hotel-pages-probe.spec.ts apps/api/src/hotel-pages-probe.ts apps/api/test/hotel-pages-probe.int-spec.ts
git commit -m "feat(hotels): hotel-pages-probe — the pages of the agency's hotels at Kompas, read and counted

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Описание системы, карта этапа и проверки конца части

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Описание системы и карта этапа**

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
`booking_checked_at`, `booking_set_by` — страница отеля на kompastour.com и ссылка Booking.com, найденная worker или заданная менеджером (этап 6, часть 5c) |
```

Стало:

```md
`booking_checked_at`, `booking_set_by` — страница отеля на kompastour.com и ссылка Booking.com, найденная worker или заданная менеджером (этап 6, часть 5c); `page_rejected_url`, `page_rejected_name`, `page_rejected_at` — страница карты сайта, отвергнутая при чтении: заголовок назвал другой отель (адрес, название на странице, когда; карта сайта этот адрес больше не ставит, удачное чтение снимает; карточка тура пишет «страница не подошла по названию»). Страница из цены Компаса (`page_source = 'offer'`) принимается без сверки названия; страница карты сайта — если совпал ключ названия, начало названия или (при тех же звёздах) те же значимые слова в любом порядке (этап 10, часть 23, миграция 0062) |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| `stage-10-part-22` |

## Итоги частей
```

Стало:

```md
| `stage-10-part-22` |
| 23 | `23-hotel-page-name.md` | Задача 1 турфирмы (23.11): фото Harman Hotel Sanya не отправлялись — страница Компаса отвергнута по названию («Sanya Harman Resort»). Страница из цены Компаса (`hotelUrl`, `page_source = 'offer'`) принимается без сверки названия; страница карты сайта — и при тех же значимых словах в любом порядке (звёзды сверяются). Отказ: адрес сохраняется как отвергнутый (`hotel_links.page_rejected_url/name/at`, миграция **0062**), карта сайта его больше не ставит, строка журнала `hotel page of another name` с обоими названиями, в карточке тура «Страница Kompas не подошла по названию: на ней «…»». Команда `hotel-pages-probe` — проверка страниц отелей турфирмы (п. 4). Исправлены счётчики миграций `deals-transfer`/`hotel-tables`, забытые частью 22 | `stage-10-part-23` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
— поиск с детьми по 11 лет и две строки о допущении; после выкладки — `system.sales` v11 на сервере, блок в конце текста один раз.

## Переносы
```

Стало:

```md
— поиск с детьми по 11 лет и две строки о допущении; после выкладки — `system.sales` v11 на сервере, блок в конце текста один раз.

### Часть 23 — страница отеля Компаса не отвергается из-за порядка слов

Ветка `stage-10-part-23` (автор плана — Opus 5.5, 2026-11-23; без слияния и выкладки). План — `23-hotel-page-name.md` (написан до кода, применён один раз). Миграция **0062** (три пустые колонки `hotel_links`).

**Решения автора:** строка «страница не подошла по названию» — в карточке тура («Ссылки для клиента»): отдельной таблицы отелей Компаса в админке нет, список целиком даёт команда; отвергнутый адрес хранится, чтобы ежедневная карта сайта не ставила его снова; адрес из цены ставится всегда. Команда читает только отели вида «отель» (не сети), через представителя копии, страницы за 30 дней не перечитывает (`--again` — перечитать), настройку `hotels.kompasPages` не смотрит. Счётчики миграций `deals-transfer.int-spec.ts` и `hotel-tables.int-spec.ts` падали на `main` после части 22 — исправлены.

**Проверки автора:** типы всех пакетов, eslint и prettier по изменённым файлам, `pnpm build`, `scripts/e2e-smoke.sh`; тесты по одному — в «Настоящих выводах» плана. Полный `pnpm check` не запускался (задание координатора).

**Координатору после выкладки:** (п. 4) в контейнере worker `docker compose exec -T worker node dist/hotel-pages-probe.js` (сначала можно `--limit 20`; страницы читаются по одной раз в 2 с — 300 отелей ≈ 10 минут) — отчёт: прочитано / без страницы / отвергнуто по названию (оба названия); на сервере у Harman Hotel Sanya (№ 22159) после поиска с ним — `page_url` из цены и описание с фото (`supplier_hotel_details.source = 'page'`). (п. 6) тестовый чат: «а есть фото этого номера?» по Harman Hotel Sanya — фото уходят; отправка фото в настоящем WhatsApp — не проверялась ни разу.

## Переносы
```

- [ ] **Step 2: Проверки конца части**

Run:

```bash
pnpm -r exec tsc --noEmit -p tsconfig.json && echo types-ok
git diff --name-only main -- '*.ts' '*.tsx' | xargs ls 2>/dev/null | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main | xargs ls 2>/dev/null | xargs pnpm exec prettier --check --ignore-unknown
pnpm build 2>&1 | tail -3
bash scripts/e2e-smoke.sh 2>&1 | tail -3
```

Expected: всё зелёное.

```bash
git add docs
git commit -m "docs: stage 10 part 23 — the page of a hotel at Kompas is not refused for the order of the words

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Настоящие выводы применения

- До плана: на `main` `a5394706` `deals-transfer.int-spec.ts` (`expected { applied: 16 } to deeply equal { applied: 15 }`, 22 skipped) и `hotel-tables.int-spec.ts` (`expected 22 to be 21`) падали — счётчики после 0061 не обновлены частью 22.
- Задача 1, шаг 2: `migrate.int-spec.ts` — `Tests  9 failed | 8 passed (17)` (счётчики 63 и новый тест). Шаг 3: drizzle-kit — `[✓] Your SQL migration file ➜ drizzle/0062_page_rejected.sql 🚀`, три `ADD COLUMN` и `ADD CONSTRAINT … CHECK` — дословно как в шаге 4 (без `IF NOT EXISTS`/`DROP`). Шаг 5: migrate 17/17, deals-transfer 22/22, hotel-tables 7/7, schema 12/12; `drizzle-kit check` — «Everything's fine 🐶🔥»; повторная генерация — «No schema changes, nothing to migrate 😴»; `_journal.json` drizzle-kit записал без перевода строки — дописан `printf '\n'`. eslint, prettier — чисто.
- Задача 2, шаг 2: `hotel-matching.spec.ts` — `1 failed | 17 passed (18)` (новый тест); `kompas-pages.int-spec.ts` — `3 failed | 7 passed (10)`: `TypeError: pages.rejectedPage is not a function`, страница из цены и страница карты сайта «Sanya Harman Resort» — `expected { status: 'unavailable' } to match object { status: 'found', … }`. Шаг 4: `grep` пусто; `types-ok`; hotel-matching 18/18, kompas-pages 10/10, hotel-sync 2/2, hotel-matches 4/4, hotel-links 7/7, priority-match 10/10. Шаг 5: `eslint-ok`, prettier чисто.
- Задача 3, шаг 2: `hotels.spec.ts` — `1 failed | 2 passed (3)`; `offer-card.spec.tsx` — `1 failed | 16 passed (17)`. Шаг 4: `types-ok`; hotels.spec 3/3, offer-card 17/17, hotel-links-api 3/3, offer-hotel-api 5/5; `hotel-links.int-spec.ts` упал (`expected { …(6) } to deeply equal { …(5) }`: `toEqual` ответа `setBookingUrl` без `pageRejected`) — в шаг 1 плана добавлена правка этого файла, после неё 7/7. eslint, prettier — чисто.
- Задача 4, шаг 2: `Error: Cannot find module './hotel-pages-probe.js'`. Шаг 4: `types-ok`; hotel-pages-probe.spec 4/4, hotel-pages-probe.int-spec 1/1. Шаг 5: `eslint-ok`; prettier — три замечания (строки `Promise.reject/resolve` в тесте помещаются в одну, `standing.set` переносится, `and(…)` в `afterAll` теста базы разбит) — `prettier --write`, текст плана исправлен под него до коммита (файлы сверены с планом `cmp` — совпадают), тесты снова 4/4 и 1/1.
- Задача 5: `pnpm -r exec tsc --noEmit` — `types-ok`; eslint по изменённым файлам — `eslint-ok`; prettier (и план) — «All matched files use Prettier code style!»; `pnpm build` — admin «✓ built», «check-no-eval: 46 chunks load without new Function()», api «Done», `apps/api/dist/hotel-pages-probe.js` есть; `bash scripts/e2e-smoke.sh` — «e2e exit: 0 4 passed», «error lines: 0». Полный `pnpm check` не запускался (задание координатора).
