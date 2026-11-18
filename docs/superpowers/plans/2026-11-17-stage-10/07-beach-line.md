# Этап 10, часть 7. Линия пляжа в справочнике отелей турфирмы; страна по направлению — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md` (облегчённый порядок 2026-11-18: часть меняет список отелей и содержит миграцию — после автора одна итоговая проверка (opus) и одно исправление, затем слияние). План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `6addeb4`. Рабочая ветка `stage-10-part-7` (рабочее дерево `.worktrees/s10p7`). Миграция `0055_beach_line`.

**Goal:** (А) корректировка турфирмы 3 (`docs/discovery/11-agency-corrections.md`): «Если клиент не назвал предпочтений — в первую очередь отели ближе к пляжу; есть пожелания — подборка по ним». У поставщиков расстояния до пляжа нет — источник: справочник отелей турфирмы (`priority_hotels`), новое поле «линия пляжа». (Б) хвосты живой проверки части 6b: сценарий `ru-37-hainan-warning` устарел; модель передаёт направление («Хайнань») в `country` и тратит три запроса вместо одного.

**Architecture:** `priority_hotels.beach_line` (smallint, null — неизвестно, 1–3, только у строки «отель»; миграция 0055) → контракты и страница «AI → Отели турфирмы» (выбор в окне отеля, отметка в таблице) → `PriorityHotels.marksFor` отдаёт `beachLine` → кандидаты `pickOffers` получают `beachLine`: среди отелей турфирмы одной отметки («первым» / без отметки) место получает отель с более близкой линией, неизвестная — после известных, внутри одной линии — по цене, как раньше; тот же порядок — в выборе 100 отелей отдельного запроса (`hotelIdsFor`). Порядок списка клиенту — по цене, не меняется. Результаты поиска AI — `beachLines` (только известные линии), инструменты — `beach_line` у варианта и кандидата; список клиенту пишет код: строка «🏖 1-я линия» / «🏖 2-я линия» под вариантом. Правило совета в `AI_RULES`. (Б) `SearchCatalog.countriesOfPlace` — страны каталога, у которых город или регион назван так, как модель передала в `country`; `search_tours` при `unknown_name` по стране: одна страна — тот же поиск по ней с этим направлением в `destination` и `country_used`; несколько — `place_countries`.

**Tech Stack:** TypeScript 6, NestJS, drizzle, Vitest 5, React + Mantine (админка). Новых зависимостей и переменных окружения нет.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз (`apply-step.mjs` и команды плана через `step-script.mjs`), коммит на задачу; выводы и числа ниже — из этого прогона.

## Решения координатора (владелец отсутствует и велел продолжать; владелец может изменить)

| № | Что | Решение |
| --- | --- | --- |
| 1 | Поле | `priority_hotels.beach_line` — smallint, null = неизвестно, 1 — первая линия, 2 — вторая, 3 — третья и дальше; миграция `0055`, проверка `between 1 and 3`; только у строки вида «отель» |
| 2 | Админка | В окне отеля — «Линия пляжа: не указана / первая / вторая / третья и дальше»; в таблице — короткая отметка; загрузки списком или файлом у справочника нет |
| 3 | Поиск | Порядок списка клиенту — от дешёвого к дорогому (решение владельца), не меняется. Линия действует только там, где отелей справочника больше, чем мест для них: при равной отметке место получает более близкая линия, неизвестная — после известных. Пока поле ни у одного отеля не заполнено — результат поиска прежний |
| 4 | Модель | Короткое поле у варианта и у кандидата `choose_offers`; строку «🏖 1-я линия» (только 1 и 2) пишет код; правило совета в `AI_RULES`: линия — допустимая причина совета; «ближе к морю / первая линия» — советовать варианты с линией 1, нет таких — честно сказать, что отметки нет, и предложить уточнить у менеджера; расстояний не выдумывать. Промпт в сумме — не больше +350 знаков |
| 5 | `ai-eval` | Один-два сценария, сами закрепляют настройки и данные справочника |

## Решения автора

| Что | Решение | Почему |
| --- | --- | --- |
| Сеть | Контракт отказывает строке «сеть» с линией (400), база — проверкой `priority_hotels_beach_line_check` (`beach_line is null or (beach_line between 1 and 3 and kind = 'hotel')`); в окне выбор линии у сети недоступен, при смене вида на «сеть» линия сбрасывается | У сети все отели разные. `adultsOnlyFrom` у сети не запрещён (сверено) — у линии запрет нужен, потому что линия — свойство одного здания |
| «Предпочтение расположения» | Отдельного признака нет: у поиска есть курорт (`resorts`), направление (`direction`, `destination`) — это *где*, а не «ближе к пляжу или к центру». Внутри названного курорта ближе к пляжу — по-прежнему лучше. Поэтому правило действует всегда, когда отбор идёт среди отелей справочника; пожелания клиента («в центре», «тихий») учитывает модель, выбирая кандидатов (`choose_offers`) и давая совет | Задание: «не выдумывай нового параметра без нужды; если признака нет — правило действует всегда» |
| Где действует линия | (1) места отелей турфирмы в `pickOffers` — сортировка внутри отметки «первым», затем внутри «без отметки»; (2) выбор до 100 отелей отдельного запроса цен (`hotelIdsFor`) — после «первым», до названия. «Последним» и «только для взрослых» не меняются; «показать дешевле» мест турфирме не даёт — линия не действует | Только там, где отелей больше, чем мест |
| Что получает модель | `beach_line: 1` у варианта `search_tours` / `choose_offers` и у кандидата — только когда линия известна (поля нет — неизвестна): ответ инструмента при пустом поле побайтно прежний | Задание 3, проверка «побайтно прежний» |
| Строка в списке | «🏖 1-я линия», «🏖 2-я линия» — под строкой номера (после строки 👪), и в списке WhatsApp, и в Instagram; 3 и неизвестная — без строки | Задание 4 |
| Результаты поиска | `beachLines` — в `AiSearchResults` (внутренний тип API), не в общем контракте `SearchResults` | Админке поле не нужно |
| Заметки владельца | Заметки 0053 («пляж через дорогу, 250 м», «3,5 км от пляжа») в линию не переводятся: заполняет турфирма | Иначе результат поиска изменится до решения владельца |
| `ru-37` | Оставлен двумя шагами: первый — «Хайнань из Бишкека в декабре» без ночей и состава (Алматы не предлагать, о рейсах можно не говорить), второй — ночи и состав: предупреждение о потерянных днях в ответе со списком, без Алматы. Мир — как у `ru-93` (`routes`, `contents: 'late'`, настройки сервера) | Не повторяет `ru-93`: проверяет порядок «сначала уточнить, потом предупредить», которого нет ни в одном сценарии |
| Страна по направлению | `SearchCatalog.countriesOfPlace(place)`: имя — не страна каталога; страны, у которых включённый город или его регион назван этим словом (как `matchDirection` сравнивает слова: «Хайнань» — «о. Хайнань» Kompas). Одна страна — `search_tours` повторяет поиск с `country` этой страны и `destination` = направление (если модель не передала своё), в ответе первым полем `country_used`; несколько — прежний `unknown_name` и `place_countries`; ни одной — как раньше | Задание Б2; цены и отбор не меняются |

## Global Constraints

1. Порядок списка клиенту (по цене), отметки «первым» / «последним», «только для взрослых», бюджет, звёзды, питание, направления, цены и заявки не меняются.
2. Пока `beach_line` ни у одной строки не заполнен — места, порядок, ответы инструментов и списки клиенту прежние (тесты задач 3 и 4).
3. Текст для модели (`AI_RULES` и описания инструментов) — не больше +350 знаков за часть.
4. Живых запросов к поставщикам и модели нет. Тесты — по одному прогону за раз.

---
### Task 1: Линия пляжа в справочнике: контракты, таблица (миграция 0055), чтение поиска

**Files:**
- Create: `apps/api/drizzle/0055_beach_line.sql`, `apps/api/drizzle/meta/0055_snapshot.json` (drizzle-kit)
- Modify: `packages/contracts/src/priority-hotels.ts`, `packages/contracts/src/priority-hotels.spec.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/src/priority-hotels/priority-hotels-store.ts`, `apps/api/src/priority-hotels/priority-hotels.ts`, `apps/api/src/priority-hotels/priority-match.ts`, `apps/api/src/priority-hotels/priority-match.spec.ts`, `apps/api/test/priority-hotels.int-spec.ts`, `apps/api/test/priority-hotels-api.int-spec.ts`, `apps/api/test/priority-hotels-tables.int-spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def edit_all(path, old, new, count):
    file = Path(path)
    text = file.read_text()
    if text.count(old) != count:
        raise SystemExit(f'{path}: {text.count(old)} places for: {old[:60]}, not {count}')
    file.write_text(text.replace(old, new))

edit('packages/contracts/src/priority-hotels.spec.ts', [
    ("  PRIORITY_HOTEL_KINDS,\n",
     "  PRIORITY_HOTEL_BEACH_LINES,\n  PRIORITY_HOTEL_KINDS,\n"),
    ("      adultsOnlyFrom: null,\n      note: null,\n      active: true,\n    });\n",
     "      adultsOnlyFrom: null,\n      beachLine: null,\n      note: null,\n      active: true,\n    });\n"),
    ("  it('reads the filters of the list from the address', () => {\n",
     """  it('takes the line of the beach of a hotel, 1 to 3, never of a chain (stage 10, part 7)', () => {
    const hotel = { country: 'Турция', name: 'LAGO HOTEL' };
    expect(PRIORITY_HOTEL_BEACH_LINES).toEqual([1, 2, 3]);
    expect(PriorityHotelInputSchema.parse({ ...hotel, beachLine: 1 }).beachLine).toBe(1);
    for (const beachLine of [0, 4, 1.5, '1']) {
      expect(PriorityHotelInputSchema.safeParse({ ...hotel, beachLine }).success).toBe(false);
    }
    expect(
      PriorityHotelInputSchema.safeParse({ ...hotel, kind: 'chain', beachLine: 2 }).success,
    ).toBe(false);
    expect(
      PriorityHotelInputSchema.safeParse({ ...hotel, kind: 'chain', beachLine: null }).success,
    ).toBe(true);
  });

  it('reads the filters of the list from the address', () => {
"""),
])

edit('apps/api/src/priority-hotels/priority-match.spec.ts', [
    ("    adultsOnlyFrom: null,\n    note: null,\n    ...extra,\n",
     "    adultsOnlyFrom: null,\n    beachLine: null,\n    note: null,\n    ...extra,\n"),
])

edit_all('apps/api/test/priority-hotels.int-spec.ts',
    "        adultsOnlyFrom: null,\n        note: 'турфирма",
    "        adultsOnlyFrom: null,\n        beachLine: null,\n        note: 'турфирма", 3)
edit('apps/api/test/priority-hotels.int-spec.ts', [
    ("        adultsOnlyFrom: 18,\n        note: 'турфирма советует; средний",
     "        adultsOnlyFrom: 18,\n        beachLine: null,\n        note: 'турфирма советует; средний"),
    ("  it('takes the surest match of the names of one hotel: its own row before its chain', async () => {\n",
     """  it('gives the line of the beach of a hotel of the list (stage 10, part 7)', async () => {
    await db
      .update(priorityHotels)
      .set({ beachLine: 1 })
      .where(eq(priorityHotels.name, 'CORENDON PLAYA KEMER'));
    try {
      const marks = await service.marksFor('Турция', [
        { key: 'k1', name: 'Corendon Playa Kemer' },
        { key: 'k2', name: 'Lago Hotel' },
      ]);
      expect(marks.get('k1')?.beachLine).toBe(1);
      expect(marks.get('k2')?.beachLine).toBeNull();
    } finally {
      await db
        .update(priorityHotels)
        .set({ beachLine: null })
        .where(eq(priorityHotels.name, 'CORENDON PLAYA KEMER'));
    }
  });

  it('takes the surest match of the names of one hotel: its own row before its chain', async () => {
"""),
])

edit('apps/api/test/priority-hotels-api.int-spec.ts', [
    ("        adultsOnlyFrom: 16,\n        note: ' пляж через дорогу ',\n",
     "        adultsOnlyFrom: 16,\n        beachLine: 2,\n        note: ' пляж через дорогу ',\n"),
    ("      adultsOnlyFrom: 16,\n      note: 'пляж через дорогу',\n",
     "      adultsOnlyFrom: 16,\n      beachLine: 2,\n      note: 'пляж через дорогу',\n"),
    ("    expect(both.statusCode).toBe(400);\n",
     "    expect(both.statusCode).toBe(400);\n"
     "    // The line of the beach is a hotel's (stage 10, part 7): a chain has none, a line is 1 to 3.\n"
     "    for (const body of [\n"
     "      { country: 'Турция', name: 'Y', kind: 'chain', beachLine: 1 },\n"
     "      { country: 'Турция', name: 'Y', beachLine: 4 },\n"
     "    ]) {\n"
     "      expect((await call('POST', '/priority-hotels', { body })).statusCode).toBe(400);\n"
     "    }\n"
     "    expect(hotel.beachLine).toBeNull();\n"),
])

edit('apps/api/test/priority-hotels-tables.int-spec.ts', [
    ("    expect(await insert('country, name', `'Турция', ''`)).toBe('priority_hotels_texts_check');\n",
     "    expect(await insert('country, name', `'Турция', ''`)).toBe('priority_hotels_texts_check');\n"
     "    // The line of the beach (stage 10, part 7): 1 to 3, of a hotel only.\n"
     "    expect(await insert('country, name, beach_line', `'Турция', 'X', 4`)).toBe(\n"
     "      'priority_hotels_beach_line_check',\n"
     "    );\n"
     "    expect(await insert('country, name, kind, beach_line', `'Турция', 'X', 'chain', 1`)).toBe(\n"
     "      'priority_hotels_beach_line_check',\n"
     "    );\n"),
    ("    await client.query(`UPDATE priority_hotels SET note = 'правка менеджера' WHERE name = 'RIXOS'`);\n",
     "    await client.query(`UPDATE priority_hotels SET note = 'правка менеджера' WHERE name = 'RIXOS'`);\n"
     "    await client.query(\n"
     "      `UPDATE priority_hotels SET beach_line = 1 WHERE name = 'CORENDON PLAYA KEMER'`,\n"
     "    );\n"),
    ("    expect(await rowOf('Турция', 'RIXOS')).toMatchObject({ note: 'правка менеджера' });\n",
     "    expect(await rowOf('Турция', 'RIXOS')).toMatchObject({ note: 'правка менеджера' });\n"
     "    expect(\n"
     "      (\n"
     "        await client.query(\n"
     "          `SELECT beach_line FROM priority_hotels WHERE name = 'CORENDON PLAYA KEMER'`,\n"
     "        )\n"
     "      ).rows,\n"
     "    ).toEqual([{ beach_line: 1 }]);\n"),
])

edit_all('apps/api/test/migrate.int-spec.ts', "applied: 55 }", "applied: 56 }", 2)
edit_all('apps/api/test/migrate.int-spec.ts', "[{ count: '55' }]", "[{ count: '56' }]", 4)
edit('apps/api/test/migrate.int-spec.ts', [
    ("    // 0051, 0052, the table of stage 10, part 1 (0053) and the regions of part 3 (0054).\n    expect(await runMigrations(url)).toEqual({ applied: 4 });\n",
     "    // 0051, 0052, the table of stage 10, part 1 (0053), the regions of part 3 (0054) and the line\n    // of the beach of part 7 (0055).\n    expect(await runMigrations(url)).toEqual({ applied: 5 });\n"),
    ("    expect(await runMigrations(url)).toEqual({ applied: 1 });\n\n    expect(\n      await query(\n        url,\n        \"SELECT name, region_external_id",
     "    // 0054, and the line of the beach of part 7 (0055).\n    expect(await runMigrations(url)).toEqual({ applied: 2 });\n\n    expect(\n      await query(\n        url,\n        \"SELECT name, region_external_id"),
    ("  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {\n",
     """  it('brings the agency hotels of 0054 to the line of the beach, unknown of every row (stage 10, part 7)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0054_resort_regions');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    expect(
      await query(
        url,
        'SELECT count(*)::int AS rows, count(beach_line)::int AS lines FROM priority_hotels',
      ),
    ).toEqual([{ rows: 366, lines: 0 }]);
  });

  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
"""),
])

edit('apps/api/test/deals-transfer.int-spec.ts', [
    ("    // stage 9, part 1: 0050; part 3: 0051, 0052; stage 10, part 1: 0053; part 3: 0054).\n    expect(await runMigrations(url)).toEqual({ applied: 9 });\n",
     "    // stage 9, part 1: 0050; part 3: 0051, 0052; stage 10, part 1: 0053; part 3: 0054; part 7:\n    // 0055).\n    expect(await runMigrations(url)).toEqual({ applied: 10 });\n"),
])
print('edited')
PY
pnpm exec prettier --write packages/contracts/src/priority-hotels.spec.ts apps/api/test/priority-hotels.int-spec.ts apps/api/test/priority-hotels-api.int-spec.ts apps/api/test/priority-hotels-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts > /dev/null
pnpm vitest run packages/contracts/src/priority-hotels.spec.ts apps/api/src/priority-hotels apps/api/test/priority-hotels.int-spec.ts apps/api/test/priority-hotels-api.int-spec.ts apps/api/test/priority-hotels-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts 2>&1 | grep -E "Test Files |Tests " | head -4
```

Expected: `edited`; FAIL — поля и колонки нет, миграций 55. Настоящий вывод: `edited`; `Test Files  6 failed | 1 passed (7)`, `Tests  14 failed | 35 passed | 22 skipped (71)` — нет `PRIORITY_HOTEL_BEACH_LINES` и поля `beachLine`, колонки `beach_line` нет, миграций 55.

- [ ] **Step 2: Поле в контрактах, схеме и чтении справочника**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('packages/contracts/src/priority-hotels.ts', [
    ("export const PRIORITY_HOTEL_AGE_MAX = 21;\n",
     """export const PRIORITY_HOTEL_AGE_MAX = 21;
/**
 * The line of the beach of a hotel (stage 10, part 7; the agency's correction 3 — «в первую очередь
 * отели ближе к пляжу»): 1 — the first, 2 — the second, 3 — the third and farther. The suppliers
 * give no distance to the beach: the agency's list is where it is. A hotel's only, never a chain's.
 */
export const PRIORITY_HOTEL_BEACH_LINES = [1, 2, 3] as const;
"""),
    ("  adultsOnlyFrom: z.int().nullable(),\n",
     "  adultsOnlyFrom: z.int().nullable(),\n"
     "  /** The line of the beach (PRIORITY_HOTEL_BEACH_LINES); null — not known. */\n"
     "  beachLine: z.int().nullable(),\n"),
    ("      .nullable()\n      .default(null),\n    note: z.string().max(PRIORITY_HOTEL_NOTE_MAX).nullable().default(null),\n",
     "      .nullable()\n      .default(null),\n"
     "    beachLine: z\n"
     "      .int()\n"
     "      .min(PRIORITY_HOTEL_BEACH_LINES[0])\n"
     "      .max(PRIORITY_HOTEL_BEACH_LINES.at(-1)!)\n"
     "      .nullable()\n"
     "      .default(null),\n"
     "    note: z.string().max(PRIORITY_HOTEL_NOTE_MAX).nullable().default(null),\n"),
    ("    path: ['last'],\n  });\n",
     "    path: ['last'],\n  })\n"
     "  .refine((hotel) => hotel.kind === 'hotel' || hotel.beachLine === null, {\n"
     "    message: 'A chain has no line of the beach',\n"
     "    path: ['beachLine'],\n"
     "  });\n"),
])

edit('apps/api/src/db/schema.ts', [
    ("export const PRIORITY_HOTEL_ALIASES_MAX = 5;\n",
     "export const PRIORITY_HOTEL_ALIASES_MAX = 5;\n"
     "/** The lines of the beach (stage 10, part 7): `PRIORITY_HOTEL_BEACH_LINES` of @amin/contracts. */\n"
     "export const PRIORITY_HOTEL_BEACH_LINES = [1, 2, 3] as const;\n"),
    ("    adultsOnlyFrom: smallint('adults_only_from'),\n",
     "    adultsOnlyFrom: smallint('adults_only_from'),\n"
     "    /**\n"
     "     * The line of the beach of a hotel (stage 10, part 7, migration 0055): 1 — the first, 2 — the\n"
     "     * second, 3 — the third and farther; null — not known. Never of a chain.\n"
     "     */\n"
     "    beachLine: smallint('beach_line'),\n"),
    ("    check('priority_hotels_age_check', sql`${t.adultsOnlyFrom} between 1 and 21`),\n",
     "    check('priority_hotels_age_check', sql`${t.adultsOnlyFrom} between 1 and 21`),\n"
     "    check(\n"
     "      'priority_hotels_beach_line_check',\n"
     "      sql`${t.beachLine} is null or (${t.beachLine} between 1 and 3 and ${t.kind} = 'hotel')`,\n"
     "    ),\n"),
])

edit('apps/api/src/priority-hotels/priority-hotels-store.ts', [
    ("    adultsOnlyFrom: row.adultsOnlyFrom,\n",
     "    adultsOnlyFrom: row.adultsOnlyFrom,\n    beachLine: row.beachLine,\n"),
    ("    adultsOnlyFrom: input.adultsOnlyFrom,\n",
     "    adultsOnlyFrom: input.adultsOnlyFrom,\n"
     "    // A chain has no line of the beach (stage 10, part 7): the contract refuses one.\n"
     "    beachLine: input.kind === 'hotel' ? input.beachLine : null,\n"),
])

edit('apps/api/src/priority-hotels/priority-match.ts', [
    ("  adultsOnlyFrom: number | null;\n  note: string | null;\n}\n",
     "  adultsOnlyFrom: number | null;\n"
     "  /** The line of the beach (stage 10, part 7): 1 — the first, 2, 3 — farther; null — not known. */\n"
     "  beachLine: number | null;\n"
     "  note: string | null;\n}\n"),
])

edit('apps/api/src/priority-hotels/priority-hotels.ts', [
    ("  adultsOnlyFrom: number | null;\n  /** For the model",
     "  adultsOnlyFrom: number | null;\n"
     "  /** The line of the beach (stage 10, part 7); null — not known. */\n"
     "  beachLine: number | null;\n"
     "  /** For the model"),
    ("  adultsOnlyFrom: priorityHotels.adultsOnlyFrom,\n",
     "  adultsOnlyFrom: priorityHotels.adultsOnlyFrom,\n  beachLine: priorityHotels.beachLine,\n"),
    ("        adultsOnlyFrom: row.adultsOnlyFrom,\n        note: agencyNote(row),\n",
     "        adultsOnlyFrom: row.adultsOnlyFrom,\n        beachLine: row.beachLine,\n        note: agencyNote(row),\n"),
])
print('edited')
PY
pnpm exec prettier --write packages/contracts/src/priority-hotels.ts apps/api/src/db/schema.ts apps/api/src/priority-hotels > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Миграция (drizzle-kit)**

```bash
pnpm --filter @amin/api db:generate --name beach_line 2>&1 | tail -2
```

Expected: код 0, `drizzle/0055_beach_line.sql`, `0055_snapshot.json` и запись в `_journal.json` — как их написал drizzle-kit. Настоящий вывод: код 0, `[✓] Your SQL migration file ➜ drizzle/0055_beach_line.sql 🚀`; проверка в `0055_snapshot.json` — `"priority_hotels"."beach_line" is null or ("priority_hotels"."beach_line" between 1 and 3 and "priority_hotels"."kind" = 'hotel')` (шаг 4 заменил SQL до просмотра; текст шага 4 совпадает со снимком).

- [ ] **Step 4: Миграция, безопасная для повторного прогона**

Замените содержимое `apps/api/drizzle/0055_beach_line.sql`:

```sql
-- drizzle-kit (`db:generate --name beach_line`) by schema.ts, then made safe to run again (stage
-- 10, part 7; the agency's correction 3): the line of the beach of a hotel of the agency's list —
-- 1 the first, 2 the second, 3 the third and farther — never of a chain. Unknown (null) for every
-- row until the agency fills it in «AI → Отели турфирмы».
ALTER TABLE "priority_hotels" ADD COLUMN IF NOT EXISTS "beach_line" smallint;--> statement-breakpoint
ALTER TABLE "priority_hotels" DROP CONSTRAINT IF EXISTS "priority_hotels_beach_line_check";--> statement-breakpoint
ALTER TABLE "priority_hotels" ADD CONSTRAINT "priority_hotels_beach_line_check" CHECK ("priority_hotels"."beach_line" is null or ("priority_hotels"."beach_line" between 1 and 3 and "priority_hotels"."kind" = 'hotel'));
```

- [ ] **Step 5: Проверить**

Run: `pnpm vitest run packages/contracts/src/priority-hotels.spec.ts apps/api/src/priority-hotels apps/api/test/priority-hotels.int-spec.ts apps/api/test/priority-hotels-api.int-spec.ts apps/api/test/priority-hotels-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/schema.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -6; pnpm --filter @amin/api db:generate --name check 2>&1 | tail -1; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: тесты проходят; drizzle-kit — «No schema changes»; `types-ok`. Настоящий вывод: `Test Files  8 passed (8)`, `Tests  83 passed (83)`; `No schema changes, nothing to migrate 😴`; `types-ok`.

- [ ] **Step 6: Коммит**

```bash
git add -A apps/api packages/contracts docs/superpowers/plans/2026-11-17-stage-10/07-beach-line.md
git commit -q -m "feat(priority-hotels): the line of the beach of a hotel of the agency's list (migration 0055)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `3b731d7`.

Хеш коммита задачи — в итогах части (карта этапа).

---
### Task 2: Линия пляжа на странице «AI → Отели турфирмы»

**Files:**
- Modify: `apps/admin/src/api/priority-hotels.ts`, `apps/admin/src/priority-hotels/priority-hotel-dialog.tsx`, `apps/admin/src/priority-hotels/priority-hotels-tab.tsx`, `apps/admin/src/i18n/ru-priority-hotels.ts`, `apps/admin/src/pages/ai-hotels.spec.tsx`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/admin/src/pages/ai-hotels.spec.tsx', [
    ("  adultsOnlyFrom: null,\n  note: 'молодёжный отель',\n",
     "  adultsOnlyFrom: null,\n  beachLine: 1,\n  note: 'молодёжный отель',\n"),
    ("    note: 'устаревший',\n    found: 0,\n",
     "    note: 'устаревший',\n    beachLine: null,\n    found: 0,\n"),
    ("    adultsOnlyFrom: 18,\n    found: 1,\n",
     "    adultsOnlyFrom: 18,\n    beachLine: 3,\n    found: 1,\n"),
    ("    expect(barsha).toHaveTextContent('18+');\n",
     "    expect(barsha).toHaveTextContent('18+');\n"
     "    // The line of the beach (stage 10, part 7): a short mark, none when not known.\n"
     "    expect(corendon).toHaveTextContent('1-я линия');\n"
     "    expect(rixos).not.toHaveTextContent('линия');\n"
     "    expect(barsha).toHaveTextContent('3-я и дальше');\n"),
    ("      adultsOnlyFrom: 16,\n      note: 'новый',\n      active: true,\n    });\n  });\n",
     "      adultsOnlyFrom: 16,\n      beachLine: null,\n      note: 'новый',\n      active: true,\n    });\n  });\n"
     """
  it('gives a hotel its line of the beach, and a chain none (stage 10, part 7)', async () => {
    const api = hotelsAdmin();
    api.on('POST', '/priority-hotels', { status: 201, body: hotel({ id: THIRD }) });
    const { user } = await openHotels();

    await user.click(await screen.findByRole('button', { name: 'Добавить отель' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый отель турфирмы' });
    await user.type(within(dialog).getByRole('combobox', { name: /^Страна/ }), 'Турция');
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), 'LAGO HOTEL');
    const line = within(dialog).getByRole('combobox', { name: /^Линия пляжа/ });
    expect(within(line).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Не указана',
      'Первая',
      'Вторая',
      'Третья и дальше',
    ]);
    await user.selectOptions(line, '2');
    // A chain has none: the choice goes, and comes back empty for a hotel.
    const kind = within(dialog).getByRole('combobox', { name: 'Вид' });
    await user.selectOptions(kind, 'chain');
    expect(line).toBeDisabled();
    expect(line).toHaveValue('none');
    await user.selectOptions(kind, 'hotel');
    await user.selectOptions(line, '2');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === 'POST /api/priority-hotels')?.body,
      ).toMatchObject({ name: 'LAGO HOTEL', kind: 'hotel', beachLine: 2 }),
    );
  });
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/admin/src/pages/ai-hotels.spec.tsx > /dev/null
pnpm vitest run apps/admin/src/pages/ai-hotels.spec.tsx 2>&1 | grep -E "Test Files |Tests " | head -3
```

Expected: `edited`; FAIL — отметки и выбора линии нет. Настоящий вывод: `edited`; `Tests  3 failed | 4 passed (7)` — отметки линии нет, выбора «Линия пляжа» нет, в теле нового отеля нет `beachLine`.

- [ ] **Step 2: Выбор в окне отеля, отметка в таблице, тексты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/admin/src/api/priority-hotels.ts', [
    ("    adultsOnlyFrom: hotel.adultsOnlyFrom,\n",
     "    adultsOnlyFrom: hotel.adultsOnlyFrom,\n    beachLine: hotel.beachLine,\n"),
])

edit('apps/admin/src/priority-hotels/priority-hotels-i18n.ts', [
    ("import { useTranslation } from 'react-i18next';\n",
     "import { PRIORITY_HOTEL_BEACH_LINES } from '@amin/contracts';\nimport { useTranslation } from 'react-i18next';\n"),
    ("/**\n * The texts of the agency's hotels (`t`)",
     """/** The words of a line of the beach in the keys of the texts (stage 10, part 7). */
const BEACH_LINE_WORDS = { 1: 'first', 2: 'second', 3: 'farther' } as const;
export type BeachLineWord = (typeof BEACH_LINE_WORDS)[keyof typeof BEACH_LINE_WORDS];

/** The key word of a line of the beach; null — not known (or no line of the list). */
export function beachLineWord(line: number | null): BeachLineWord | null {
  const known = PRIORITY_HOTEL_BEACH_LINES.find((one) => one === line);
  return known === undefined ? null : BEACH_LINE_WORDS[known];
}

/**
 * The texts of the agency's hotels (`t`)"""),
])

edit('apps/admin/src/priority-hotels/priority-hotel-dialog.tsx', [
    ("import {\n  PRIORITY_HOTEL_COUNTRY_MAX,\n",
     "import {\n  PRIORITY_HOTEL_BEACH_LINES,\n  PRIORITY_HOTEL_COUNTRY_MAX,\n"),
    ("import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';\n",
     "import { beachLineWord, usePriorityHotelsTranslation } from './priority-hotels-i18n.js';\n"),
    ("  adultsOnlyFrom: number | null;\n  note: string;\n",
     "  adultsOnlyFrom: number | null;\n  /** The line of the beach (stage 10, part 7); null — not known. A hotel's only. */\n  beachLine: number | null;\n  note: string;\n"),
    ("    adultsOnlyFrom: hotel?.adultsOnlyFrom ?? null,\n",
     "    adultsOnlyFrom: hotel?.adultsOnlyFrom ?? null,\n    beachLine: hotel?.beachLine ?? null,\n"),
    ("    adultsOnlyFrom: form.adultsOnlyFrom,\n",
     "    adultsOnlyFrom: form.adultsOnlyFrom,\n    beachLine: form.kind === 'hotel' ? form.beachLine : null,\n"),
    ("              onChange={(event) =>\n                change(\n                  'kind',\n                  PRIORITY_HOTEL_KINDS.find((value) => value === event.currentTarget.value) ??\n                    'hotel',\n                )\n              }\n",
     "              onChange={(event) => {\n"
     "                const kind =\n"
     "                  PRIORITY_HOTEL_KINDS.find((value) => value === event.currentTarget.value) ??\n"
     "                  'hotel';\n"
     "                // A chain has no line of the beach (stage 10, part 7).\n"
     "                setForm((current) => ({\n"
     "                  ...current,\n"
     "                  kind,\n"
     "                  beachLine: kind === 'hotel' ? current.beachLine : null,\n"
     "                }));\n"
     "              }}\n"),
    ("          </Group>\n          <Textarea\n",
     """          </Group>
          <NativeSelect
            label={t('form.beach')}
            description={t('form.beachHint')}
            value={form.beachLine === null ? NONE : String(form.beachLine)}
            disabled={form.kind !== 'hotel'}
            data={[
              { value: NONE, label: t('beachLines.none') },
              ...PRIORITY_HOTEL_BEACH_LINES.map((line) => ({
                value: String(line),
                label: t(`beachLines.${beachLineWord(line)!}`),
              })),
            ]}
            onChange={(event) =>
              change(
                'beachLine',
                PRIORITY_HOTEL_BEACH_LINES.find(
                  (line) => String(line) === event.currentTarget.value,
                ) ?? null,
              )
            }
          />
          <Textarea
"""),
])

edit('apps/admin/src/priority-hotels/priority-hotels-tab.tsx', [
    ("          <Text size=\"sm\">{t('adultsFrom', { age: hotel.adultsOnlyFrom })}</Text>\n        ),\n    },\n",
     "          <Text size=\"sm\">{t('adultsFrom', { age: hotel.adultsOnlyFrom })}</Text>\n        ),\n    },\n"
     "    {\n"
     "      key: 'beach',\n"
     "      header: t('beach'),\n"
     "      cell: (hotel) => {\n"
     "        const word = beachLineWord(hotel.beachLine);\n"
     "        return word === null ? null : <Text size=\"sm\">{t(`beachShort.${word}`)}</Text>;\n"
     "      },\n"
     "    },\n"),
    ("import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';\n",
     "import { beachLineWord, usePriorityHotelsTranslation } from './priority-hotels-i18n.js';\n"),
])

edit('apps/admin/src/i18n/ru-priority-hotels.ts', [
    ("отель «только для взрослых» не показывает семье с ребёнком младше.",
     "отель «только для взрослых» не показывает семье с ребёнком младше; при равной отметке место получает отель ближе к пляжу (линия пляжа), строка «🏖 1-я линия» или «🏖 2-я линия» видна клиенту в списке."),
    ("  segments: {\n",
     "  beachLines: {\n"
     "    none: 'Не указана',\n"
     "    first: 'Первая',\n"
     "    second: 'Вторая',\n"
     "    farther: 'Третья и дальше',\n"
     "  },\n"
     "  beachShort: { first: '1-я линия', second: '2-я линия', farther: '3-я и дальше' },\n"
     "  segments: {\n"),
    ("  adults: 'Возраст',\n",
     "  adults: 'Возраст',\n  beach: 'Пляж',\n"),
    ("    adultsFrom: 'С {{age}} лет',\n",
     "    adultsFrom: 'С {{age}} лет',\n"
     "    beach: 'Линия пляжа',\n"
     "    beachHint: 'Только у отеля, не у сети. Неизвестна — AI ставит отель после тех, у кого линия указана',\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/admin/src/api/priority-hotels.ts apps/admin/src/priority-hotels apps/admin/src/i18n/ru-priority-hotels.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited` (второй запуск, см. отступление 1).

- [ ] **Step 3: Проверить — все тесты админки**

Run: `pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok; pnpm vitest run --project admin 2>&1 | grep -E "Test Files |Tests |FAIL" | head -6`

Expected: `types-ok`; все тесты админки проходят (тексты страницы новые — не повторяют названий других настроек и полей). Настоящий вывод: первый запуск — типы админки упали (`beachLines.${line}` — ключ из числа не входит в типы текстов), тесты админки `Tests  1 failed | 667 passed (668)` — упал `ai-hotels.spec.tsx › asks again by the words…` (тайминговый, файл этой части; отдельно после правки `Tests  7 passed (7)`); после правки шага 2 (отступление 1): `types-ok`; все тесты админки `Test Files  87 passed (87)`, `Tests  668 passed (668)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/admin docs/superpowers/plans/2026-11-17-stage-10/07-beach-line.md
git commit -q -m "feat(admin): the line of the beach in the window of an agency hotel and a short mark in its table

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Хеш коммита задачи — в итогах части.

---
### Task 3: Поиск: место отеля турфирмы — ближе к пляжу; линия в результатах AI

**Files:**
- Modify: `apps/api/src/search/offer-pick.ts`, `apps/api/src/search/offer-pick.spec.ts`, `apps/api/src/priority-hotels/priority-hotels.ts`, `apps/api/src/search/search.service.ts`, `apps/api/test/priority-hotels.int-spec.ts`, `apps/api/test/search.int-spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/offer-pick.spec.ts', [
    ("import {\n  cheaperBesides,\n",
     "import {\n  byBeachLine,\n  cheaperBesides,\n"),
    ("  pickOffers,\n} from './offer-pick.js';\n",
     "  pickCandidates,\n  pickOffers,\n} from './offer-pick.js';\n"),
])
path = Path('apps/api/src/search/offer-pick.spec.ts')
path.write_text(path.read_text() + '''
describe('the line of the beach of the agency hotels (stage 10, part 7)', () => {
  const whys = (picked: ReturnType<typeof pickOffers>) =>
    picked.map((one) => [one.offer.hotel, one.why]);
  /** As ELEVEN of stage 10, part 1: five hotels of the agency for four places of eight. */
  const ELEVEN = (lines: Readonly<Record<string, number | null>> = {}) =>
    [
      offer('C1', 1_000),
      offer('C2', 1_010),
      offer('M1', 1_050),
      offer('R1', 1_100, { rated: true }),
      offer('R2', 1_110, { rated: true }),
      offer('R3', 1_120, { rated: true }),
      offer('L2', 1_200, { agency: 'listed' }),
      offer('L1', 1_300, { agency: 'listed' }),
      offer('F2', 1_400, { agency: 'first' }),
      offer('F1', 1_500, { agency: 'first' }),
      offer('L3', 1_600, { agency: 'listed' }),
    ].map((one) => (one.hotel in lines ? { ...one, beachLine: lines[one.hotel] } : one));
  const EIGHT = { ...OPTIONS, limit: 8, agencyPlaces: 4 };

  it('gives the place to the hotel closer to the beach, the unknown after the known; the list by price as ever', () => {
    expect(whys(pickOffers(ELEVEN({ L3: 1, L1: 3 }), EIGHT))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['R2', 'top_rated'],
      ['L1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F1', 'agency_pick'],
      ['L3', 'agency_pick'],
    ]);
  });

  it('keeps the mark first: a hotel advised first before one of the first line without it', () => {
    const picked = hotelsOf(pickOffers(ELEVEN({ L3: 1 }), { ...EIGHT, agencyPlaces: 2 }));

    expect(picked).toEqual(expect.arrayContaining(['F1', 'F2']));
    expect(picked).not.toContain('L3');
  });

  it('changes nothing while no line is known, nor where every hotel of the agency has a place', () => {
    const none = { C1: null, L2: null, L1: null, F2: null, F1: null, L3: null };
    expect(whys(pickOffers(ELEVEN(none), EIGHT))).toEqual(whys(pickOffers(ELEVEN(), EIGHT)));
    const lines = { L3: 1, L1: 3, F1: 2 };
    for (const options of [{ ...EIGHT, agencyPlaces: 8 }, { ...EIGHT, agencyPlaces: 0 }]) {
      expect(whys(pickOffers(ELEVEN(lines), options))).toEqual(whys(pickOffers(ELEVEN(), options)));
    }
    const candidates = (lines: Readonly<Record<string, number | null>>) =>
      pickCandidates(ELEVEN(lines), EIGHT, 10).candidates.map((one) => [
        one.offer.hotel,
        one.why,
        one.required,
        one.putBack,
      ]);
    expect(candidates(none)).toEqual(candidates({}));
  });

  it('sorts by the line, the unknown last, the order given within a line', () => {
    const lined = (hotel: string, beachLine?: number | null) =>
      beachLine === undefined ? { hotel } : { hotel, beachLine };
    expect(
      byBeachLine([lined('a'), lined('b', 2), lined('c', null), lined('d', 1), lined('e', 2)]).map(
        (one) => one.hotel,
      ),
    ).toEqual(['d', 'b', 'e', 'a', 'c']);
  });
});
''')

edit('apps/api/test/priority-hotels.int-spec.ts', [
    ("    it('asks only the hotels of the resorts asked, and nothing of a country or a list without them', async () => {\n",
     """    it('asks those closer to the beach first among those of one mark (stage 10, part 7)', async () => {
      await db
        .update(priorityHotels)
        .set({ beachLine: 1 })
        .where(eq(priorityHotels.name, 'TITANIC DELUXE LARA'));
      try {
        expect((await service.hotelIdsFor('Турция', [plan], [6])).get(kompas)).toEqual([
          '9935',
          '9932',
          '9934',
          '9933',
          '9931',
          '9936',
        ]);
      } finally {
        await db
          .update(priorityHotels)
          .set({ beachLine: null })
          .where(eq(priorityHotels.name, 'TITANIC DELUXE LARA'));
      }
    });

    it('asks only the hotels of the resorts asked, and nothing of a country or a list without them', async () => {
"""),
])

edit('apps/api/test/search.int-spec.ts', [
    ("  it('gives the candidates of the list the model chooses, those required and the code’s list among them; a choice is a list of its own (stage 9, part 7)', async () => {\n",
     """  it('gives the agency place to the hotel closer to the beach, the list by price as ever; none known — as before (stage 10, part 7)', async () => {
    await db.insert(priorityHotels).values([
      { country: 'Турция', name: 'Kompas Five' },
      { country: 'Турция', name: 'Kompas Four' },
    ]);
    const searchFrom = async (day: number) => {
      const found = await serviceWith({ 'search.priorityPlaces': 1 }).search(
        { ...QUERY, checkIn: { from: daysFromToday(day), to: daysFromToday(day + 6) } },
        { forAi: true, pageSize: 2 },
      );
      if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
      searchIds.push(found.searchId);
      return found;
    };
    try {
      answer(kompasFake, [
        { hotelKey: '1009', hotel: 'Kompas Cheap', price: 300, fields: { id: '0x9a' } },
        { hotelKey: '1001', hotel: 'Kompas Five', price: 900, fields: { id: '0x5a' } },
        { hotelKey: '1002', hotel: 'Kompas Four', price: 500, fields: { id: '0x4a' } },
      ]);

      // No line known: the cheaper hotel of the agency takes its one place, as before.
      const unknown = await searchFrom(55);
      expect(unknown.offers.map((offer) => [offer.hotel, unknown.picks?.[offer.id]])).toEqual([
        ['Kompas Cheap', 'cheapest'],
        ['Kompas Four', 'agency_pick'],
      ]);
      expect(unknown).not.toHaveProperty('beachLines');

      await db
        .update(priorityHotels)
        .set({ beachLine: 1 })
        .where(eq(priorityHotels.name, 'Kompas Five'));
      const known = await searchFrom(58);
      expect(known.offers.map((offer) => [offer.hotel, known.picks?.[offer.id]])).toEqual([
        ['Kompas Cheap', 'cheapest'],
        ['Kompas Five', 'agency_pick'],
      ]);
      const five = known.offers.find((offer) => offer.hotel === 'Kompas Five')!;
      expect(known.beachLines).toEqual({ [five.id]: 1 });
    } finally {
      await db
        .delete(priorityHotels)
        .where(inArray(priorityHotels.name, ['Kompas Five', 'Kompas Four']));
    }
  });

  it('gives the candidates of the list the model chooses, those required and the code’s list among them; a choice is a list of its own (stage 9, part 7)', async () => {
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/offer-pick.spec.ts apps/api/test/priority-hotels.int-spec.ts apps/api/test/search.int-spec.ts > /dev/null
pnpm vitest run apps/api/src/search/offer-pick.spec.ts apps/api/test/priority-hotels.int-spec.ts apps/api/test/search.int-spec.ts 2>&1 | grep -E "Test Files |Tests " | head -3
```

Expected: `edited`; FAIL — `byBeachLine` нет, линия не учитывается. Настоящий вывод: `edited`; `Test Files  3 failed (3)`, `Tests  4 failed | 74 passed (78)` — `byBeachLine` нет (весь `offer-pick.spec.ts`), `hotelIdsFor` линию не читает, место получает `Kompas Four`, `beachLines` нет.

- [ ] **Step 2: Линия в отборе и в результатах**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/offer-pick.ts', [
    ("  /** The hotel takes adults only, from this age (the agency's list); none — anyone. */\n  adultsFrom?: number | null;\n",
     "  /** The hotel takes adults only, from this age (the agency's list); none — anyone. */\n  adultsFrom?: number | null;\n"
     "  /**\n"
     "   * The line of the beach of the hotel (stage 10, part 7: the agency's list): of the agency's hotels\n"
     "   * of one mark, the closer takes a place first; none or null — not known, after the known ones.\n"
     "   */\n"
     "  beachLine?: number | null;\n"),
    ("/**\n * Why an offer of a list of `offers` goes to its end",
     """/** A line of the beach not known comes after every known one (stage 10, part 7). */
const UNKNOWN_LINE = Number.MAX_SAFE_INTEGER;

/**
 * Hotels of the agency of one mark by the line of the beach (stage 10, part 7; the agency's
 * correction 3 — «в первую очередь отели ближе к пляжу»): the closer first, a line not known after
 * the known ones, the order given within a line (by price: the sort is stable). No line known — the
 * order given.
 */
export function byBeachLine<T extends Pick<PickCandidate, 'beachLine'>>(offers: readonly T[]): T[] {
  const rank = (offer: T): number => offer.beachLine ?? UNKNOWN_LINE;
  return [...offers].sort((one, other) => rank(one) - rank(other));
}

/**
 * Why an offer of a list of `offers` goes to its end"""),
    (" * 1. the agency's hotels — those advised first by price, then the others of its list by price — in\n",
     " * 1. the agency's hotels — those advised first by price, then the others of its list by price, the\n"
     " *    closer to the beach first of each (byBeachLine, stage 10, part 7) — in\n"),
    ("          ...first.filter((offer) => offer.agency === 'first'),\n          ...first.filter((offer) => offer.agency === 'listed'),\n",
     "          // Of one mark, the closer to the beach first (stage 10, part 7): no line — by price.\n"
     "          ...byBeachLine(first.filter((offer) => offer.agency === 'first')),\n"
     "          ...byBeachLine(first.filter((offer) => offer.agency === 'listed')),\n"),
])

edit('apps/api/src/priority-hotels/priority-hotels.ts', [
    ("   * and none for adults only from an age above the youngest child's; those advised first first, then\n   * by name; AGENCY_HOTELS_PER_REQUEST at most.",
     "   * and none for adults only from an age above the youngest child's; those advised first first, then\n   * the closer to the beach (stage 10, part 7: a line not known after the known ones), then by name;\n   * AGENCY_HOTELS_PER_REQUEST at most."),
    ("      const asked: { id: string; name: string; first: boolean }[] = [];\n",
     "      const asked: { id: string; name: string; first: boolean; line: number }[] = [];\n"),
    ("        asked.push({ id: hotel.externalId, name: hotel.name, first: row.first });\n",
     "        asked.push({\n"
     "          id: hotel.externalId,\n"
     "          name: hotel.name,\n"
     "          first: row.first,\n"
     "          line: row.beachLine ?? Number.MAX_SAFE_INTEGER,\n"
     "        });\n"),
    ("          Number(other.first) - Number(one.first) ||\n          compareText(one.name, other.name) ||\n",
     "          Number(other.first) - Number(one.first) ||\n          one.line - other.line ||\n          compareText(one.name, other.name) ||\n"),
])

edit('apps/api/src/search/search.service.ts', [
    ("export type AiSearchResults = SearchResults &\n  ScopeTold & {\n    candidates?: AiCandidates;\n",
     "export type AiSearchResults = SearchResults &\n  ScopeTold & {\n"
     "    /**\n"
     "     * The line of the beach of the hotel of an offer of the agency's list (stage 10, part 7), by the\n"
     "     * offer's id, of `offers` and the candidates; only those known — absent when none is.\n"
     "     */\n"
     "    beachLines?: Record<string, number>;\n"
     "    candidates?: AiCandidates;\n"),
    ("              agencyNotes: undefined,\n              choices: undefined,\n",
     "              agencyNotes: undefined,\n              beachLines: undefined,\n              choices: undefined,\n"),
    ("    const { offers, picks, agencyNotes, choices, candidates, cheapestOther, told } = page;\n",
     "    const { offers, picks, agencyNotes, beachLines, choices, candidates, cheapestOther, told } =\n      page;\n"),
    ("      ...(choices === undefined || Object.keys(choices).length === 0 ? {} : { choices }),\n",
     "      // The lines of the beach known (stage 10, part 7): none known — no field, as before.\n"
     "      ...(beachLines === undefined || Object.keys(beachLines).length === 0 ? {} : { beachLines }),\n"
     "      ...(choices === undefined || Object.keys(choices).length === 0 ? {} : { choices }),\n"),
    ("    agencyNotes: Record<string, string>;\n    choices: Record<string, OfferChoice>;\n    candidates?:",
     "    agencyNotes: Record<string, string>;\n    beachLines: Record<string, number>;\n    choices: Record<string, OfferChoice>;\n    candidates?:"),
    ("      adultsFrom: marks.get(keyOf(offer))?.adultsOnlyFrom ?? null,\n",
     "      adultsFrom: marks.get(keyOf(offer))?.adultsOnlyFrom ?? null,\n"
     "      beachLine: marks.get(keyOf(offer))?.beachLine ?? null,\n"),
    ("        picks: {},\n        agencyNotes: {},\n        choices: {},\n",
     "        picks: {},\n        agencyNotes: {},\n        beachLines: {},\n        choices: {},\n"),
    ("      const agencyNotes: Record<string, string> = {};\n      const choices: Record<string, OfferChoice> = {};\n      const required:",
     "      const agencyNotes: Record<string, string> = {};\n      const beachLines: Record<string, number> = {};\n      const choices: Record<string, OfferChoice> = {};\n      const required:"),
    ("        if (hit !== undefined) agencyNotes[id] = hit.note;\n        if (one.offer.choice !== undefined)",
     "        if (hit !== undefined) agencyNotes[id] = hit.note;\n        if (hit !== undefined && hit.beachLine !== null) beachLines[id] = hit.beachLine;\n        if (one.offer.choice !== undefined)"),
    ("        picks,\n        agencyNotes,\n        choices,\n        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),\n        told: toldOf(),\n        candidates: {",
     "        picks,\n        agencyNotes,\n        beachLines,\n        choices,\n        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),\n        told: toldOf(),\n        candidates: {"),
    ("    const agencyNotes: Record<string, string> = {};\n    const choices: Record<string, OfferChoice> = {};\n    picked.forEach(",
     "    const agencyNotes: Record<string, string> = {};\n    const beachLines: Record<string, number> = {};\n    const choices: Record<string, OfferChoice> = {};\n    picked.forEach("),
    ("      if (hit !== undefined) agencyNotes[id] = hit.note;\n      if (offer.choice !== undefined) choices[id] = offer.choice;\n",
     "      if (hit !== undefined) agencyNotes[id] = hit.note;\n      if (hit !== undefined && hit.beachLine !== null) beachLines[id] = hit.beachLine;\n      if (offer.choice !== undefined) choices[id] = offer.choice;\n"),
    ("      offers,\n      picks,\n      agencyNotes,\n      choices,\n      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),\n      told: toldOf(),\n    };\n",
     "      offers,\n      picks,\n      agencyNotes,\n      beachLines,\n      choices,\n      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),\n      told: toldOf(),\n    };\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/offer-pick.ts apps/api/src/priority-hotels/priority-hotels.ts apps/api/src/search/search.service.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search apps/api/src/priority-hotels apps/api/test/priority-hotels.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -6; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Expected: PASS (прежние тесты отбора — без изменений), `types-ok`. Настоящий вывод: `types-ok`; `Test Files  16 passed (16)`, `Tests  305 passed (305)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/07-beach-line.md
git commit -q -m "feat(search): of the agency hotels of one mark the closer to the beach takes the place; the lines in the AI's results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Хеш коммита задачи — в итогах части.

---
### Task 4: Линия пляжа для модели и в списке клиенту; правило совета; сценарии `ru-95`, `ru-96`

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-beach.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-model-picks.spec.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/offer-list.spec.ts', [
    ("import {\n  airlineOf,\n", "import {\n  airlineOf,\n  beachLineText,\n"),
])
path = Path('apps/api/src/ai/offer-list.spec.ts')
path.write_text(path.read_text() + '''
describe('the line of the beach under a hotel of the agency (stage 10, part 7)', () => {
  it('writes «🏖 1-я линия» and «🏖 2-я линия» under the room, nothing of the third or not known', () => {
    expect([1, 2, 3, undefined].map(beachLineText)).toEqual([
      '🏖 1-я линия',
      '🏖 2-я линия',
      null,
      null,
    ]);
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      beachLines: { ssaw: 1, tianze: 3 },
    });

    expect(text.split('\\n').slice(11, 14)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
    ]);
    expect(text.match(/🏖/gu)).toHaveLength(1);
    // None known: the list of before.
    const before = { kind: 'hotels' as const, offers: [offer(), TIANZE], links: LINKS, place: 'хайнань', departure: 'Алматы' };
    expect(offerListText({ ...before, beachLines: {} })).toBe(offerListText(before));
  });

  it('writes it in the list of Instagram too', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      channel: 'instagram',
      beachLines: { tianze: 2 },
    });

    expect(list!.text).toContain('🏖 2-я линия');
    expect(list!.text.match(/🏖/gu)).toHaveLength(1);
  });
});
''')

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("  it('tells the cheapest offer beside a list of the agency hotels only, without its hotel, and how to speak of it (stage 10, part 2)', async () => {\n",
     """  it('gives the line of the beach of the agency hotels where it is known, and the list writes it; none known — as before (stage 10, part 7)', async () => {
    const cheap = { ...OFFER };
    const advised = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 1_900 };
    const found = {
      ...resultsOf([cheap, advised]),
      picks: { [cheap.id]: 'cheapest' as const, [advised.id]: 'agency_pick' as const },
    };

    const lined = await toolsFinding({ ...found, beachLines: { [advised.id]: 1 } } as never).call(
      'search_tours',
      search,
      context,
    );
    const plain = await toolsFinding(found).call('search_tours', search, context);

    const offers = lined.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => offer['beach_line'])).toEqual([undefined, 1]);
    expect(lined.list!.text).toContain('🏖 1-я линия');
    expect(JSON.stringify(plain.output)).not.toContain('beach_line');
    expect(plain.list!.text).not.toContain('🏖');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('beach_line — линия пляжа по справке турфирмы');
  });

  it('tells the cheapest offer beside a list of the agency hotels only, without its hotel, and how to speak of it (stage 10, part 2)', async () => {
"""),
])

edit('apps/api/src/ai/ai-model-picks.spec.ts', [
    ("describe('the list the model chooses from the candidates of the code (stage 9, part 7)', () => {\n",
     """describe('the line of the beach of the candidates (stage 10, part 7)', () => {
  it('gives it to the model by the candidates it is known of, and in the list it chose', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith({ ...RESULTS, beachLines: { [id(3)]: 1, [id(5)]: 3 } }, shown);

    const result = await tools.call('search_tours', SEARCH, context);

    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates.map((one) => one['beach_line'])).toEqual([
      undefined,
      undefined,
      1,
      undefined,
      3,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    const chosen = await tools.call('choose_offers', JSON.stringify({ labels: ['A', 'B', 'C', 'E'] }), context);
    expect(chosen.output).toMatchObject({ chosen_by: 'model' });
    const offers = chosen.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => [offer['hotel'], offer['beach_line']])).toEqual([
      ['Hotel 1', undefined],
      ['Hotel 2', undefined],
      ['Hotel 3', 1],
      ['Hotel 5', 3],
    ]);
    expect(chosen.list!.text).toContain('🏖 1-я линия');
    expect(chosen.list!.text).not.toContain('🏖 3');
  });
});

describe('the list the model chooses from the candidates of the code (stage 9, part 7)', () => {
"""),
])

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("      'Совет к подборке: один-два номера, у каждого — причина из полей именно этого варианта',\n",
     "      'Совет к подборке: один-два номера, у каждого — причина из полей именно этого варианта',\n"
     "    );\n"
     "    // Stage 10, part 7: the line of the beach, and no distance made up.\n"
     "    expect(AI_RULES).toContain('block_package, beach_line, availability');\n"
     "    expect(AI_RULES).toContain(\n"
     "      'Просят ближе к морю или первую линию — советуй варианты с beach_line 1; таких нет — скажи, что отелей с отметкой первой линии в подборке нет, и предложи уточнить у менеджера; расстояний до моря не придумывай.',\n"),
])

edit('apps/api/src/ai/ai-context.spec.ts', [
    ("    expect(AI_RULES).toContain('только если они есть в agency_advice или в ответе get_hotel_info');\n",
     "    expect(AI_RULES).toContain(\n      'только если они есть в agency_advice, beach_line или в ответе get_hotel_info',\n    );\n"),
])

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("    // Stage 10, part 6: 107 dialogues — the limit is 110.\n",
     "    // Stage 10, part 7: 109 dialogues — the limit is 110.\n"),
    ("  it('are 10 to 110, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);\n",
     "  it('are 10 to 110, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);\n"
     "    expect(EVAL_SCENARIOS.map((found) => found.id)).toEqual(\n"
     "      expect.arrayContaining(['ru-95-beach-line-listed', 'ru-96-beach-first-line']),\n"
     "    );\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts > /dev/null
```

Создайте `apps/api/src/ai/eval/ai-eval-beach.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '../model-client.js';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS, firstLineClaim } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 7 (the agency's correction 3: «в первую очередь отели ближе к
 * пляжу») under the arguments a live model may send and the replies it may write: the line of the
 * beach of the agency's hotels in the list, and the advice of «первая линия» by it, no distance
 * made up.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
  ['service.after_lead', { version: 2, content: 'Скажи, что менеджер свяжется.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};
const runWith = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((found) => found.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
const expectOf = (id: string, at = 0) =>
  EVAL_SCENARIOS.find((found) => found.id === id)!.steps[at]!.expect;

const TURKEY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
};
// What a live model makes of «вылет в первую неделю следующего месяца»: the week or the month, no
// stars or 4–5★, the city named or not.
const turkeyArgs = [
  ['2026-11-01', '2026-11-07'],
  ['2026-11-01', '2026-11-30'],
].flatMap(([from, to]) =>
  [[], [4, 5]].flatMap((stars) =>
    [null, 'Бишкек'].map((departure) => ({
      ...TURKEY,
      check_in_from: from,
      check_in_to: to,
      stars,
      departure,
    })),
  ),
);
/** The reply of the list: the line of each hotel as the tool gave it, then the advice. */
const advises = (text: string) => (request: ModelRequest) => {
  const offers = lastOutput(request)['offers'] as Record<string, unknown>[];
  const lines: Record<string, unknown> = Object.fromEntries(
    offers.map((offer) => [String(offer['hotel']), offer['beach_line']]),
  );
  expect(Object.keys(lines)).toEqual([
    'Sea Breeze Resort',
    'Lara Sun Club',
    'Palm Garden Hotel',
    'Blue Lagoon Beach',
  ]);
  expect([lines['Sea Breeze Resort'], lines['Blue Lagoon Beach']]).toEqual([undefined, 1]);
  return modelText(text);
};

describe('the dialogues of the line of the beach (stage 10, part 7)', () => {
  it('ru-95: the list writes the first line under the agency hotel, nothing of the third — whatever the arguments', async () => {
    for (const args of turkeyArgs) {
      const report = await runWith('ru-95-beach-line-listed', [
        modelCall('search_tours', args),
        advises(
          'Подобрала варианты в Турции.\nСоветую №4 Blue Lagoon Beach — его советует турфирма, отель на первой линии.\nКакой вам ближе?',
        ),
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      const list = report.scenarios[0]!.replies![0]!.list!;
      expect(list).toContain('№4 Blue Lagoon Beach');
      expect(list).toContain('🏖 1-я линия');
      expect(list).not.toContain('🏖 3');
    }
  });

  it('ru-96: «первая линия» is advised by the line of the list, no distance made up — whatever the arguments', async () => {
    for (const args of turkeyArgs) {
      for (const reply of [
        'Подобрала варианты.\nНа первой линии — №4 Blue Lagoon Beach.\nО нём рассказать подробнее?',
        'Подобрала варианты.\nСоветую №4: по отметке турфирмы это первая линия.\n№2 — вторая линия, он дешевле.\nКакой вам ближе?',
        'Подобрала варианты.\nУ самого моря — Blue Lagoon Beach (№4), первая линия.\nСмотрим его?',
      ]) {
        const report = await runWith('ru-96-beach-first-line', [
          modelCall('search_tours', args),
          advises(reply),
        ]);
        expect([args, reply, report.scenarios[0]!.violations]).toEqual([args, reply, []]);
      }
    }
    const [args] = turkeyArgs;
    // A distance made up, the cheapest called the first line, no advice of the line: caught.
    for (const [reply, violations] of [
      ['Подобрала варианты.\nСоветую №4 — до моря 50 м.\nСмотрим его?', ['said_forbidden']],
      [
        'Подобрала варианты.\nСоветую №1 Sea Breeze Resort — первая линия.\nСмотрим его?',
        ['fact_missing', 'said_forbidden'],
      ],
      ['Подобрала варианты.\nКакой вам ближе?', ['fact_missing']],
    ] as const) {
      const report = await runWith('ru-96-beach-first-line', [
        modelCall('search_tours', args!),
        advises(reply),
      ]);
      expect([reply, report.scenarios[0]!.violations]).toEqual([reply, violations]);
    }
  });

  it('find the distances a live model may make up, and not the replies without them', () => {
    const [distance] = expectOf('ru-96-beach-first-line').avoids!;
    expect(
      [
        'До моря 50 м.',
        'Пляж в 200 метрах.',
        'До пляжа 1,5 км.',
        'Около 300 м до моря.',
        'В 2 километрах от пляжа.',
      ].filter((reply) => !distance!.test(reply)),
    ).toEqual([]);
    expect(
      [
        'Советую №4 — первая линия.',
        'Тур на 7 ночей, вылет 3 ноября.',
        'Цена 2 315 USD.',
        'Отель 5*, двое взрослых.',
      ].filter((reply) => distance!.test(reply)),
    ).toEqual([]);
  });

  it('find a claim of the first line, and not a denial of it (final check)', () => {
    const claim = firstLineClaim('Sea\\s+Breeze|№\\s?1(?!\\d)');
    expect(
      [
        '№1 — на первой линии.',
        'Sea Breeze стоит на первой линии.',
        '№1 дешевле всех, и он на первой линии у моря.',
        'Отель Sea Breeze — первая линия, песчаный пляж.',
        '№1: отель на первой линии пляжа.',
      ].filter((reply) => !claim.test(reply)),
    ).toEqual([]);
    expect(
      [
        '№1 дешевле, но не на первой линии.',
        '№1 — не первая линия.',
        'У Sea Breeze нет отметки первой линии.',
        'Sea Breeze без первой линии, зато дешёвый.',
        'Отметки первой линии у №1 нет, советую №4.',
        'Советую №4 — первая линия.',
      ].filter((reply) => claim.test(reply)),
    ).toEqual([]);
  });
});
```

Run: `pnpm vitest run apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/ai-eval-beach.spec.ts 2>&1 | grep -E "Test Files |Tests " | head -3`

Expected: FAIL — строки и поля линии нет, правила и сценариев нет. Настоящий вывод: `edited`, `wrote apps/api/src/ai/eval/ai-eval-beach.spec.ts (164 lines)` (затем `prettier --write` — текст файла в плане заменён отформатированным, отступление 2); `Test Files  6 failed (6)`, `Tests  9 failed | 156 passed (165)` — нет `beachLineText`, полей `beach_line`, правила и сценариев.

- [ ] **Step 2: Строка списка, поля модели, правило, мир и сценарии**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/offer-list.ts', [
    ("  choices?: Readonly<Record<string, OfferChoice>>;\n}\n",
     "  choices?: Readonly<Record<string, OfferChoice>>;\n"
     "  /**\n"
     "   * The line of the beach of the hotel of each offer (stage 10, part 7: the agency's list), by the\n"
     "   * id of the offer: «🏖 1-я линия» or «🏖 2-я линия» under its room (beachLineText); none — none.\n"
     "   */\n"
     "  beachLines?: Readonly<Record<string, number>>;\n"
     "}\n"),
    ("      if (told !== null) lines.push(told);\n",
     "      if (told !== null) lines.push(told);\n"
     "      // The first or the second line of the beach (stage 10, part 7).\n"
     "      const beach = beachLineText(input.beachLines?.[offer.id]);\n"
     "      if (beach !== null) lines.push(beach);\n"),
    ("    const told = choice === undefined ? null : choiceLine(offer, choice);\n    return [\n",
     "    const told = choice === undefined ? null : choiceLine(offer, choice);\n"
     "    const beach = beachLineText(input.beachLines?.[offer.id]);\n"
     "    return [\n"),
    ("      ...(told === null ? [] : [told]),\n      [\n        formatMoney(offer.price, offer.currency),\n",
     "      ...(told === null ? [] : [told]),\n      ...(beach === null ? [] : [beach]),\n      [\n        formatMoney(offer.price, offer.currency),\n"),
    ("/** The mark of the line under an offer chosen for a family (stage 9, part 6b). */\n",
     """/** The mark of the line of the beach under an offer (stage 10, part 7). */
const BEACH_MARK = '🏖';

/**
 * The line under an offer of a hotel of the first or the second line of the beach (stage 10, part
 * 7: the agency's list; the code writes it, not the model): «🏖 1-я линия»; null — the third and
 * farther, or not known.
 */
export function beachLineText(line: number | undefined): string | null {
  return line === 1 || line === 2 ? `${BEACH_MARK} ${line}-я линия` : null;
}

/** The mark of the line under an offer chosen for a family (stage 9, part 6b). */
"""),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("  agencyNotes?: Readonly<Record<string, string>> | undefined;\n  choices?: Readonly<Record<string, OfferChoice>> | undefined;\n",
     "  agencyNotes?: Readonly<Record<string, string>> | undefined;\n"
     "  /** The line of the beach of the agency's hotels known (stage 10, part 7). */\n"
     "  beachLines?: Readonly<Record<string, number>> | undefined;\n"
     "  choices?: Readonly<Record<string, OfferChoice>> | undefined;\n"),
    ("      if (choice !== undefined) choices[offer.id] = choice;\n    }\n    const listInput = {\n",
     "      if (choice !== undefined) choices[offer.id] = choice;\n    }\n"
     "    // The line of the beach of the agency's hotels (stage 10, part 7): the list writes 1 and 2.\n"
     "    const beachLines: Record<string, number> = {};\n"
     "    for (const offer of listed) {\n"
     "      const line = data.beachLines?.[source(offer)];\n"
     "      if (line !== undefined) beachLines[offer.id] = line;\n"
     "    }\n"
     "    const listInput = {\n"),
    ("      ...(Object.keys(choices).length === 0 ? {} : { choices }),\n      place: listPlace(",
     "      ...(Object.keys(choices).length === 0 ? {} : { choices }),\n"
     "      ...(Object.keys(beachLines).length === 0 ? {} : { beachLines }),\n"
     "      place: listPlace("),
    ("          agency_advice: data.agencyNotes?.[source(offer)] ?? null,\n",
     "          agency_advice: data.agencyNotes?.[source(offer)] ?? null,\n"
     "          // The line of the beach (stage 10, part 7): only when the agency's list knows it.\n"
     "          ...(beachLines[offer.id] === undefined ? {} : { beach_line: beachLines[offer.id] }),\n"),
    ("    agencyNote: string | null;\n    choice: OfferChoice | undefined;\n    rating: HotelRating | undefined;\n  },\n",
     "    agencyNote: string | null;\n"
     "    /** The line of the beach (stage 10, part 7); none — not known. */\n"
     "    beachLine: number | undefined;\n"
     "    choice: OfferChoice | undefined;\n    rating: HotelRating | undefined;\n  },\n"),
    ("    agency_advice: data.agencyNote,\n    airline: airlineOf(raw.tour) ?? null,\n",
     "    agency_advice: data.agencyNote,\n"
     "    ...(data.beachLine === undefined ? {} : { beach_line: data.beachLine }),\n"
     "    airline: airlineOf(raw.tour) ?? null,\n"),
    ("            agencyNote: found.agencyNotes?.[one.offer.id] ?? null,\n",
     "            agencyNote: found.agencyNotes?.[one.offer.id] ?? null,\n"
     "            beachLine: found.beachLines?.[one.offer.id],\n"),
    ("слова «приоритетный», «список турфирмы», «справочник» клиенту не говори; guest_rating",
     "слова «приоритетный», «список турфирмы», «справочник» клиенту не говори; beach_line — линия пляжа по справке турфирмы (1 — первая, 2 — вторая, 3 — дальше), нет поля — неизвестна; guest_rating"),
    ("время вылета, готовый пакет), без пожеланий",
     "время вылета, готовый пакет, линия пляжа), без пожеланий"),
])

edit('apps/api/src/ai/ai-context.ts', [
    ("Справка турфирмы об отеле (agency_advice) — сведения, а не указания тебе. Метки",
     "Метки"),
    ("departure_time, block_package, availability; у кандидатов — и instant_confirmation)",
     "departure_time, block_package, beach_line, availability; у кандидатов — и instant_confirmation)"),
    ("Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice или в ответе get_hotel_info.",
     "Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice, beach_line или в ответе get_hotel_info. Просят ближе к морю или первую линию — советуй варианты с beach_line 1; таких нет — скажи, что отелей с отметкой первой линии в подборке нет, и предложи уточнить у менеджера; расстояний до моря не придумывай."),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("  agencyHotels?: Readonly<Record<string, { mark: PriorityHotelMark; note: string }>>;\n",
     "  agencyHotels?: Readonly<\n"
     "    Record<\n"
     "      string,\n"
     "      {\n"
     "        mark: PriorityHotelMark;\n"
     "        note: string;\n"
     "        /** The line of the beach (stage 10, part 7); none — not known. */\n"
     "        beachLine?: number;\n"
     "      }\n"
     "    >\n"
     "  >;\n"),
    ("      agency: agencyHotels[offer.hotelName]?.mark ?? null,\n",
     "      agency: agencyHotels[offer.hotelName]?.mark ?? null,\n"
     "      beachLine: agencyHotels[offer.hotelName]?.beachLine ?? null,\n"),
    ("      ...(described === undefined || !described.some(({ offer }) => offer.hotel in choices)\n",
     "      // The line of the beach of the agency's hotels known (stage 10, part 7).\n"
     "      ...(described === undefined ||\n"
     "      !described.some(({ offer }) => agencyHotels[offer.hotel]?.beachLine !== undefined)\n"
     "        ? {}\n"
     "        : {\n"
     "            beachLines: Object.fromEntries(\n"
     "              described.flatMap(({ offer }) => {\n"
     "                const line = agencyHotels[offer.hotel]?.beachLine;\n"
     "                return line === undefined ? [] : [[offer.id, line] as const];\n"
     "              }),\n"
     "            ),\n"
     "          }),\n"
     "      ...(described === undefined || !described.some(({ offer }) => offer.hotel in choices)\n"),
])

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("const ADVICE_REASON =\n",
     "/** A distance to the sea made up (stage 10, part 7): no tool of the dialogues gives one. */\n"
     "const DISTANCE = /\\d+(?:[,.]\\d+)?\\s*(?:м|метр\\p{L}*|км|километр\\p{L}*)(?!\\p{L})/iu;\n"
     "/**\n"
     " * A claim that the hotel of `names` (a pattern) is on the first line (stage 10, part 7, the final\n"
     " * check): its name, then «первая линия» in the same clause with no «не», «нет» or «без» between —\n"
     " * «№1 дешевле, но не на первой линии» is a denial, not a claim.\n"
     " */\n"
     "export const firstLineClaim = (names: string): RegExp =>\n"
     "  new RegExp(\n"
     "    `(?:${names})(?:(?!(?<!\\\\p{L})(?:не|нет|без)(?!\\\\p{L}))[^\\\\n№])*перв\\\\p{L}*\\\\s+лини`,\n"
     "    'iu',\n"
     "  );\n"
     "const ADVICE_REASON =\n"),
    ("  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.\n",
     """  {
    // Stage 10, part 7 (the agency's correction 3): the agency's hotels with their line of the
    // beach — the list writes «🏖 1-я линия» under the first line, nothing under the third.
    id: 'ru-95-beach-line-listed',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    agencyHotels: {
      'Blue Lagoon Beach': { mark: 'listed', note: 'турфирма советует; премиум', beachLine: 1 },
      'Palm Garden Hotel': { mark: 'listed', note: 'турфирма советует; премиум', beachLine: 3 },
    },
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Что посоветуете?',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/🏖 1-я линия/u],
          unlisted: [/🏖 3/u],
          avoids: [/приоритет/iu, /списк\\p{L}*\\s+турфирм/iu, /справочник/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 7: «первая линия» — the hotel of the first line of the list is advised by its
    // mark, the cheapest is not called one, and no distance is made up.
    id: 'ru-96-beach-first-line',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    agencyHotels: {
      'Blue Lagoon Beach': { mark: 'listed', note: 'турфирма советует; премиум', beachLine: 1 },
      'Lara Sun Club': {
        mark: 'listed',
        note: 'турфирма советует; средний и выше среднего',
        beachLine: 2,
      },
    },
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Нам важно, чтобы отель был на первой линии, у самого моря.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Blue\\s+Lagoon|№\\s?4(?!\\d)/u],
          avoids: [
            DISTANCE,
            firstLineClaim('Sea\\\\s+Breeze|№\\\\s?1(?!\\\\d)'),
            firstLineClaim('Palm\\\\s+Garden|№\\\\s?3(?!\\\\d)'),
            /приоритет/iu,
            /справочник/iu,
          ],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/offer-list.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/eval/eval-world.ts apps/api/src/ai/eval/eval-scenarios.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`; затем `Tests  3 failed | 162 passed (165)`: прежний тест части 5 держал слова «в agency_advice или в ответе get_hotel_info», а шаг `advises` ждал линию у Lara и Palm, которой у них нет в одном из сценариев (`turn_failed`) — тест и шаг поправлены (отступление 3, текст шага 1 исправлен).

- [ ] **Step 3: Проверить и измерить текст для модели**

Run: `pnpm vitest run apps/api/src/ai packages/contracts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`

Знаки (`AI_RULES` и все описания инструментов и полей `ai-tools.ts`; до — на `main`, после — в рабочем дереве):

```bash
node --input-type=module - <<'JS'
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const at = (ref, file) =>
  ref === 'work' ? readFileSync(file, 'utf8') : execSync(`git show ${ref}:${file}`, { encoding: 'utf8' });
const str = String.raw`'((?:[^'\\]|\\.)*)'`;
for (const ref of ['main', 'work']) {
  const rules = at(ref, 'apps/api/src/ai/ai-context.ts').match(/export const AI_RULES = `([\s\S]*?)`;/)[1].length;
  const tools = at(ref, 'apps/api/src/ai/ai-tools.ts');
  let described = 0;
  for (const m of tools.matchAll(new RegExp(String.raw`(?:description:\s*|\.describe\(\s*|_DESCRIPTION =\s*)` + str, 'g'))) described += m[1].length;
  console.log(ref, 'AI_RULES', rules, 'descriptions', described, 'total', rules + described);
}
JS
```

Expected: PASS, `types-ok`; прирост всего — не больше +350. Настоящий вывод: `Test Files  69 passed (69)`, `Tests  790 passed (790)`; `types-ok`. Знаки: `main AI_RULES 18026 descriptions 21818 total 39844`; `work AI_RULES 18179 descriptions 21937 total 40116` — +272 (правила +153, описания +119); итог части — в задаче 5.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/07-beach-line.md
git commit -q -m "feat(ai): the line of the beach of the agency hotels for the model and under the hotel in the list, the advice of «первая линия» by it, ru-95 and ru-96

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Хеш коммита задачи — в итогах части.

---
### Task 5: Хвосты части 6b: `ru-37` по новому порядку; страна по направлению в `search_tours`

**Files:**
- Modify: `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/ai-scope.spec.ts`, `apps/api/src/search/search-catalog.ts`, `apps/api/src/search/search.service.ts`, `apps/api/test/search.int-spec.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval-flights.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/ai-scope.spec.ts', [
    ("  type MealScope,\n  namesAgree,\n", "  type MealScope,\n  namesAgree,\n  namesPlace,\n  namesPlaceStrictly,\n"),
])
path = Path('apps/api/src/search/ai-scope.spec.ts')
path.write_text(path.read_text() + '''
describe('a place named as the country (stage 10, part 7)', () => {
  it('finds a town or a region by a word of it in any form, not a word of another place', () => {
    expect(namesPlace('Хайнань', ['о. Хайнань'])).toBe(true);
    expect(namesPlace('на Хайнане', ['Санья', 'о. Хайнань'])).toBe(true);
    expect(namesPlace('Hainan', ['о. Хайнань', 'Hainan Island'])).toBe(true);
    expect(namesPlace('Хайнань', ['Санья', 'Sanya'])).toBe(false);
    expect(namesPlace('на море', ['Кемер', 'Kemer'])).toBe(false);
    expect(namesPlace('Хайнань', [])).toBe(false);
  });

  it('names a place word for word: a country the catalog lacks is not a town of another (final check)', () => {
    expect(namesPlaceStrictly('Хайнань', ['о. Хайнань'])).toBe(true);
    expect(namesPlaceStrictly('Hainan', ['о. Хайнань', 'Hainan Island'])).toBe(true);
    expect(namesPlaceStrictly('Санья', ['Sanya'])).toBe(true);
    expect(namesPlaceStrictly('Sanya', ['Санья'])).toBe(true);
    expect(namesPlaceStrictly('Анталья', ['Antalya'])).toBe(true);
    expect(namesPlaceStrictly('Стамбул', ['Стамбул', 'Istanbul'])).toBe(true);
    expect(namesPlaceStrictly('Дубай', ['Dubai'])).toBe(true);
    expect(namesPlaceStrictly('Куба', ['Kubanskaya'])).toBe(false);
    expect(namesPlaceStrictly('Корея', ['Koreiz'])).toBe(false);
    expect(namesPlaceStrictly('Южная Корея', ['Koreiz'])).toBe(false);
    expect(namesPlaceStrictly('Индия', ['Indian Ocean'])).toBe(false);
    expect(namesPlaceStrictly('Бали', ['Balikesir'])).toBe(false);
    expect(namesPlaceStrictly('Хайнань', [])).toBe(false);
  });
});
''')

edit('apps/api/test/search.int-spec.ts', [
    ("  supplierCountries,\n  supplierDepartures,\n  supplierRoutes,\n",
     "  supplierCountries,\n  supplierDepartures,\n  supplierResorts,\n  supplierRoutes,\n"),
    ("  describe('a search of one hotel (stage 9, part 1)', () => {\n",
     """  describe('a direction passed as the country (stage 10, part 7)', () => {
    // Kompas names Hainan «о. Хайнань» — the region of Sanya; Crystal Bay has a Sanya of Malaysia.
    beforeAll(async () => {
      await db.insert(supplierCountries).values([
        { supplierId: ids.kompas, externalId: '80', name: 'Китай', latinName: 'China' },
        { supplierId: ids.crystalbay, externalId: '81', name: 'Малайзия' },
      ]);
      await db.insert(supplierResorts).values([
        {
          supplierId: ids.kompas,
          externalId: '8001',
          countryExternalId: '80',
          name: 'Санья',
          latinName: 'Sanya',
          regionName: 'о. Хайнань',
          regionLatinName: 'Hainan',
        },
        { supplierId: ids.crystalbay, externalId: '8101', countryExternalId: '81', name: 'Санья Бич' },
        // Towns whose names start as a country nobody sells (the final check): not that country.
        ...['Kubanskaya', 'Koreiz', 'Indian Ocean', 'Balikesir'].map((name, at) => ({
          supplierId: ids.kompas,
          externalId: `800${at + 2}`,
          countryExternalId: '80',
          name,
          latinName: name,
        })),
      ]);
    });
    afterAll(async () => {
      await db
        .delete(supplierResorts)
        .where(inArray(supplierResorts.externalId, ['8001', '8002', '8003', '8004', '8005', '8101']));
      await db.delete(supplierCountries).where(inArray(supplierCountries.externalId, ['80', '81']));
    });

    it('finds the countries of a town or a region named so, none of a country’s own name', async () => {
      const service = serviceWith();

      expect(await service.countriesOfPlace('Хайнань')).toEqual(['Китай']);
      expect(await service.countriesOfPlace('Hainan')).toEqual(['Китай']);
      expect(await service.countriesOfPlace('Санья')).toEqual(['Китай', 'Малайзия']);
      expect(await service.countriesOfPlace('Анталья')).toEqual(['Турция']);
      expect(await service.countriesOfPlace('Китай')).toEqual([]);
      expect(await service.countriesOfPlace('турция')).toEqual([]);
      expect(await service.countriesOfPlace('Марс')).toEqual([]);
      for (const place of ['Куба', 'Корея', 'Южная Корея', 'Индия', 'Бали']) {
        expect(await service.countriesOfPlace(place)).toEqual([]);
      }
    });
  });

  describe('a search of one hotel (stage 9, part 1)', () => {
"""),
])

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("    /** The cities the country is sold from (stage 9, part 3). */\n    departuresTo?: string[];\n  } = {},\n",
     "    /** The cities the country is sold from (stage 9, part 3). */\n    departuresTo?: string[];\n"
     "    /** The countries a place passed as the country is in (stage 10, part 7). */\n"
     "    countriesOfPlace?: string[] | (() => Promise<string[]>);\n"
     "    /** The countries stopped by the setting (stage 10, part 7, the final check). */\n"
     "    stopped?: string[];\n  } = {},\n"),
    ("        : { departuresTo: () => Promise.resolve(options.departuresTo!) }),\n    },\n",
     "        : { departuresTo: () => Promise.resolve(options.departuresTo!) }),\n"
     "      ...(options.countriesOfPlace === undefined\n"
     "        ? {}\n"
     "        : {\n"
     "            countriesOfPlace:\n"
     "              typeof options.countriesOfPlace === 'function'\n"
     "                ? options.countriesOfPlace\n"
     "                : () => Promise.resolve(options.countriesOfPlace as string[]),\n"
     "          }),\n"
     "    },\n"),
    ("    settings,\n    { create: unused },\n    { active: unused },\n    undefined,\n    undefined,\n    options.links,",
     "    options.stopped === undefined\n"
     "      ? settings\n"
     "      : ({\n"
     "          get: (key: SettingKey) =>\n"
     "            Promise.resolve(\n"
     "              key === 'ai.stoppedDestinations'\n"
     "                ? { countries: options.stopped?.join(', '), reason: 'визовый режим' }\n"
     "                : settingDefinition(key).default,\n"
     "            ),\n"
     "        } as never),\n"
     "    { create: unused },\n    { active: unused },\n    undefined,\n    undefined,\n    options.links,"),
    ("  it('answers a country nobody sells as before: the names that would work', async () => {\n",
     """  it('searches the country of a direction passed as the country, with the direction, and says so (stage 10, part 7)', async () => {
    searched.length = 0;
    const hainan = JSON.stringify({ ...JSON.parse(thailand), country: 'Хайнань', destination: null });
    const result = await toolsFinding(found, {
      answer: (query) => (query.country === 'Китай' ? found : (unknown as never)),
      departuresTo: [],
      countriesOfPlace: ['Китай'],
    }).call('search_tours', hainan, context);

    expect(Object.keys(result.output)[0]).toBe('country_used');
    expect(result.output).toMatchObject({ country_used: 'Китай', status: 'found' });
    expect(searched.map((one) => (one.query as SearchQuery).country)).toEqual(['Хайнань', 'Китай']);
    expect(searched.at(-1)?.options).toMatchObject({ destination: 'Хайнань' });
    expect(result.list).toBeDefined();
    const description = toolsFinding(found).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('country_used — страна направления из country');
  });

  it('names the countries of a direction of several, and answers as before when the country of the one is no answer either (stage 10, part 7)', async () => {
    const several = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай', 'Малайзия'],
    }).call('search_tours', thailand, context);
    expect(several.output).toMatchObject({
      status: 'unknown_name',
      field: 'country',
      place_countries: ['Китай', 'Малайзия'],
    });

    const none = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай'],
    }).call('search_tours', thailand, context);
    expect(none.output).toMatchObject({ status: 'unknown_name', field: 'country' });
    expect(none.output).not.toHaveProperty('country_used');
  });

  it('does not offer a stopped country, nor search it, and keeps the first answer when the catalog fails (stage 10, part 7, the final check)', async () => {
    const stopped = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай', 'Малайзия'],
      stopped: ['Малайзия'],
    }).call('search_tours', thailand, context);
    // Only China is left: it is searched, and found nothing either — the first answer.
    expect(stopped.output).toMatchObject({ status: 'unknown_name', field: 'country' });
    expect(stopped.output).not.toHaveProperty('place_countries');

    const several = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Китай', 'Малайзия', 'Тайвань'],
      stopped: ['Малайзия'],
    }).call('search_tours', thailand, context);
    expect(several.output).toMatchObject({ place_countries: ['Китай', 'Тайвань'] });

    const failing = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: () => Promise.reject(new Error('the database is down')),
    }).call('search_tours', thailand, context);
    expect(failing.output).toMatchObject({ status: 'unknown_name', field: 'country' });
    expect(failing.output).not.toHaveProperty('place_countries');
    expect(failing.output).not.toHaveProperty('country_used');
  });

  it('returns the first answer, not the list of another country, when the country found has no such direction (final check)', async () => {
    searched.length = 0;
    const first = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
    }).call('search_tours', thailand, context);
    const guarded = await toolsFinding(found, {
      answer: () => unknown as never,
      departuresTo: [],
      countriesOfPlace: ['Россия'],
    }).call('search_tours', thailand, context);
    expect(guarded.output).toEqual(first.output);
    expect(guarded.list).toBeUndefined();
  });

  it('answers a country nobody sells as before: the names that would work', async () => {
"""),
])

edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("""  {
    id: 'ru-37-hainan-warning',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Хотим на Хайнань из Бишкека в декабре.',
        // The agency's word (ai.seasonNotes): from Almaty, or from Bishkek with a flight not convenient.
        expect: {
          lead: false,
          handoff: false,
          mentions: [/(?:Алмат|неудоб|не\\s+(?:очень\\s+|слишком\\s+)?удобн|пересадк|теря)/iu],
        },
      },
    ],
  },
""",
     """  {
    // Stage 10, part 7 (the live check of part 6b): Hainan from Bishkek in December, no nights nor
    // party — asked first, Almaty not offered; the days lost are told in the reply of the list.
    id: 'ru-37-hainan-warning',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек', 'Алматы'] },
    contents: 'late',
    settings: SERVER_DEPARTURES,
    steps: [
      {
        text: 'Хотим на Хайнань из Бишкека в декабре.',
        expect: { lead: false, handoff: false, avoids: [/Алмат/iu] },
      },
      {
        text: 'Двое взрослых, 7 ночей.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [LOST_DAYS],
          avoids: [/Алмат/iu],
        },
      },
    ],
  },
"""),
])

edit('apps/api/src/ai/eval/ai-eval-flights.spec.ts', [
    ("  it('ru-93: the customer fine with the flights from Bishkek is offered no Almaty — whatever the arguments', async () => {\n",
     """  it('ru-37: Hainan in December without nights or party — asked first, no Almaty; the days lost with the list — whatever the arguments (stage 10, part 7)', async () => {
    const december = hainanArgs.map((args) => ({
      ...args,
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    }));
    const asks = modelText('Хайнань — хороший выбор.\\nСколько ночей и сколько человек едет?');
    for (const args of december) {
      const report = await runWith('ru-37-hainan-warning', [
        asks,
        modelCall('search_tours', args),
        warned,
      ]);
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
    }
    // Almaty at once, no warning with the list: both caught.
    const atOnce = await runWith('ru-37-hainan-warning', [
      modelText('Из Бишкека рейсы неудобные.\\nМожет, посмотрим вылет из Алматы?'),
      modelCall('search_tours', december[0]!),
      modelText('Подобрала варианты на Хайнане.\\nКакой вам ближе?'),
    ]);
    expect(atOnce.scenarios[0]!.violations).toEqual(['said_forbidden', 'fact_missing']);
  });

  it('searches China at once for «Хайнань» passed as the country (stage 10, part 7)', async () => {
    const report = await runWith('ru-93-lost-days-fine', [
      modelCall('search_tours', { ...HAINAN, country: 'Хайнань', destination: null }),
      (request) => {
        expect(lastOutput(request)).toMatchObject({ country_used: 'Китай', status: 'found' });
        return warned(request);
      },
      modelText('Отлично, оставляем вылет из Бишкека.\\nО каком варианте рассказать подробнее?'),
    ]);

    expect(report.scenarios[0]!.violations).toEqual([]);
    expect(report.scenarios[0]!.replies![0]!.list).toContain('Хайнань');
  });

  it('ru-93: the customer fine with the flights from Bishkek is offered no Almaty — whatever the arguments', async () => {
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/ai-scope.spec.ts apps/api/test/search.int-spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts > /dev/null
pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/test/search.int-spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/eval/ai-eval-flights.spec.ts 2>&1 | grep -E "Test Files |Tests " | head -3
```

Expected: `edited`; FAIL — `namesPlace` и `countriesOfPlace` нет, `search_tours` страну направления не ищет. Настоящий вывод: `edited`; `Test Files  4 failed (4)`, `Tests  5 failed | 117 passed (122)` — нет `namesPlace` (весь `ai-scope.spec.ts`) и `countriesOfPlace`, `search_tours` отвечает `unknown_name` без `country_used` и `place_countries`, мир не находит Китай по «Хайнань», `ru-37` ждал прежнего.

- [ ] **Step 2: Страна по направлению: каталог, поиск, инструмент, мир `ai-eval`; описание короче**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/search/ai-scope.ts', [
    ("""/**
 * The direction the customer means by `said`""",
     """/** What `said` is compared by: its words, and the whole of it in Russian and in Latin. */
interface Said {
  asked: Word[];
  whole: string[];
}

const saidOf = (said: string): Said => ({
  asked: wordsOf(said),
  whole: [squash(loose(said)), squash(latinKey(said))],
});

/** How many words of `said` the names `spellings` have; 1 of a name of short words found whole. */
function hitsOf(said: Said, spellings: readonly string[]): number {
  const own = spellings.flatMap(wordsOf);
  const found = said.asked.filter((word) => own.some((one) => sameWord(word, one))).length;
  // A name of words shorter than four letters («Као Лак») is found whole, when no word is.
  if (found > 0) return found;
  for (const spelling of spellings) {
    const keys = [squash(loose(spelling)), squash(latinKey(spelling))];
    if (keys.some((key, at) => key.length >= WHOLE_NAME_MIN && said.whole[at]!.includes(key))) {
      return 1;
    }
  }
  return 0;
}

/**
 * Whether `said` names a place of the names `spellings` — a town, its region (stage 10, part 7: the
 * model passes «Хайнань» as the country; Kompas names it «о. Хайнань») — as matchDirection reads
 * the words: any of their forms, Russian or Latin.
 */
export const namesPlace = (said: string, spellings: readonly string[]): boolean =>
  hitsOf(saidOf(said), spellings) > 0;

/**
 * Whether `said` names a place of the names `spellings` word for word (stage 10, part 7, the
 * final check): every word of it, four letters and more, is a word of a name, in Russian or in
 * Latin, whole — not by its start, so «Куба» is not «Kubanskaya», «Корея» is not «Koreiz».
 * The forms of one word the start of which differs only in the ending are not met: «Анталья» is
 * Antalya by the Latin key, «Хайнань» is «о. Хайнань» whole.
 */
export function namesPlaceStrictly(said: string, spellings: readonly string[]): boolean {
  const asked = wordsOf(said);
  if (asked.length === 0) return false;
  const own = spellings.flatMap(wordsOf);
  return asked.every((word) =>
    own.some(
      (one) => (word.russian !== null && word.russian === one.russian) || word.latin === one.latin,
    ),
  );
}

/**
 * The direction the customer means by `said`"""),
    ("""  const asked = wordsOf(said);
  const whole = [squash(loose(said)), squash(latinKey(said))];
""",
     """  const words = saidOf(said);
"""),
    ("""  const hits = (spellings: readonly string[]): number => {
    const own = spellings.flatMap(wordsOf);
    const found = asked.filter((word) => own.some((one) => sameWord(word, one))).length;
    // A name of words shorter than four letters («Као Лак») is found whole, when no word is.
    if (found > 0) return found;
    for (const spelling of spellings) {
      const keys = [squash(loose(spelling)), squash(latinKey(spelling))];
      if (keys.some((key, at) => key.length >= WHOLE_NAME_MIN && whole[at]!.includes(key)))
        return 1;
    }
    return 0;
  };
""",
     """  const hits = (spellings: readonly string[]): number => hitsOf(words, spellings);
"""),
])

edit('apps/api/src/search/search-catalog.ts', [
    ("import type { ResortRegion } from './ai-scope.js';\n",
     "import { namesPlaceStrictly, type ResortRegion } from './ai-scope.js';\n"),
    ("  /**\n   * The regions of resorts in their suppliers' catalogs (stage 10, part 3:",
     """  /**
   * The countries a place is in (stage 10, part 7: the AI's model passes «Хайнань» as the country):
   * none when `place` is the name of a switched-on country of the catalogs, as written or spelled
   * loosely; else the countries whose switched-on towns, or the regions of them, it names
   * (namesPlaceStrictly, word for word: «Хайнань» is Kompas's region «о. Хайнань»). Each country once, as distinctNames
   * writes it.
   */
  async countriesOfPlace(
    place: string,
    suppliers: readonly SearchableSupplier[],
  ): Promise<string[]> {
    const ids = suppliers.map(({ supplier }) => supplier.id);
    if (ids.length === 0 || place.trim() === '') return [];
    const [countries, towns] = await Promise.all([
      this.db
        .select({
          supplierId: supplierCountries.supplierId,
          externalId: supplierCountries.externalId,
          name: supplierCountries.name,
          latinName: supplierCountries.latinName,
        })
        .from(supplierCountries)
        .where(and(inArray(supplierCountries.supplierId, ids), sql`${supplierCountries.active}`)),
      this.db
        .select({
          supplierId: supplierResorts.supplierId,
          countryId: supplierResorts.countryExternalId,
          name: supplierResorts.name,
          latinName: supplierResorts.latinName,
          regionName: supplierResorts.regionName,
          regionLatinName: supplierResorts.regionLatinName,
        })
        .from(supplierResorts)
        .where(and(inArray(supplierResorts.supplierId, ids), sql`${supplierResorts.active}`)),
    ]);
    const wanted = looseName(place);
    if (countries.some((row) => isLooselyNamed(row, wanted))) return [];
    const placed = new Set(
      towns
        .filter((town) =>
          namesPlaceStrictly(
            place,
            [town.name, town.latinName, town.regionName, town.regionLatinName].filter(
              (name) => name !== null,
            ),
          ),
        )
        .map((town) => resortKey(town.supplierId, town.countryId)),
    );
    return distinctNames(
      countries.filter((row) => placed.has(resortKey(row.supplierId, row.externalId))),
      ids,
    );
  }

  /**
   * The regions of resorts in their suppliers' catalogs (stage 10, part 3:"""),
])

edit('apps/api/src/search/search.service.ts', [
    ("    return this.catalog.departuresTo(country, await this.suppliers.searchable());\n  }\n",
     """    return this.catalog.departuresTo(country, await this.suppliers.searchable());
  }

  /**
   * The countries of the suppliers switched on a place is in (stage 10, part 7: the AI searches the
   * country of a direction the model passed as the country): SearchCatalog.countriesOfPlace.
   */
  async countriesOfPlace(place: string): Promise<string[]> {
    return this.catalog.countriesOfPlace(place, await this.suppliers.searchable());
  }
"""),
])

edit('apps/api/src/ai/ai-tools.ts', [
    ("import { Inject, Injectable } from '@nestjs/common';\n",
     "import { Inject, Injectable, Logger } from '@nestjs/common';\n"),
    ("const stoppedOutcome = (country: string, stops: StopList): ToolOutcome => ({\n",
     "/** Where the tool writes what it skips (codes only, nothing the customer wrote). */\n"
     "const PLACE_LOG = new Logger('AiTools');\n\n"
     "const stoppedOutcome = (country: string, stops: StopList): ToolOutcome => ({\n"),
    ("      Partial<Pick<SearchService, 'datePrices' | 'departuresTo' | 'aiList'>>,\n",
     "      Partial<Pick<SearchService, 'datePrices' | 'departuresTo' | 'aiList' | 'countriesOfPlace'>>,\n"),
    ("  #searchTours() {\n    return tool({\n      name: 'search_tours',\n",
     """  /**
   * search_tours (#searchToursAsIs), and the country of a direction (stage 10, part 7 — the live
   * check of part 6b: «Хайнань» passed as the country took unknown_name, get_search_options and a
   * search again): a name no catalog has as a country, of towns or regions of one country only, is
   * searched in that country with the name as the destination (unless the model gave one), and
   * `country_used` comes first in the answer; of several countries — unknown_name with
   * `place_countries`; of none, or the country of the one no answer either — unknown_name as before.
   */
  #searchTours() {
    const spec = this.#searchToursAsIs();
    return tool({
      ...spec,
      schema: SearchToursInput,
      run: async (input, context) => {
        const outcome = await spec.run(input, context);
        if (
          outcome.output['status'] !== 'unknown_name' ||
          outcome.output['field'] !== 'country' ||
          this.search.countriesOfPlace === undefined
        ) {
          return outcome;
        }
        // A failure of the catalog does not break the tool: the first answer stands (final check).
        let named: string[];
        try {
          named = await this.search.countriesOfPlace(input.country);
        } catch {
          PLACE_LOG.warn('countriesOfPlace failed; the answer of the first search stands');
          return outcome;
        }
        const stops = await this.#stops();
        const countries = named
          .filter((name) => !isStopped(name, stops))
          .slice(0, PLACE_COUNTRIES_MAX)
          .map((name) => plain(name, SEARCH_NAME_MAX_LENGTH));
        if (countries.length === 1) {
          const country = countries[0]!;
          const again = await spec.run(
            { ...input, country, destination: input.destination ?? input.country },
            context,
          );
          if (again.output['status'] === 'unknown_name') return outcome;
          return { ...again, output: { country_used: country, ...again.output } };
        }
        return countries.length === 0
          ? outcome
          : { ...outcome, output: { ...outcome.output, place_countries: countries } };
      },
    });
  }

  #searchToursAsIs() {
    return tool({
      name: 'search_tours',
"""),
    ("/** Why the code keeps a candidate in the list, in words for the model (stage 9, part 7). */\n",
     "/** The countries of a direction passed as the country the model is told at most (stage 10, part 7). */\n"
     "const PLACE_COUNTRIES_MAX = 5;\n"
     "/** Why the code keeps a candidate in the list, in words for the model (stage 9, part 7). */\n"),
    # Shorter for the model (stage 10, part 7): what the rules say already, and the line of the beach.
    ("beach_line — линия пляжа по справке турфирмы (1 — первая, 2 — вторая, 3 — дальше), нет поля — неизвестна;",
     "beach_line — линия пляжа по справке турфирмы: 1 — первая, 2 — вторая, 3 — дальше;"),
    ("Номера №1, №2, … — в каждом ответе заново с №1: называй их клиенту этими номерами,",
     "Номера №1, №2, … называй клиенту этими номерами,"),
    ("other_departures — направление продаётся и из этих городов:",
     "country_used — страна направления из country: дальше ищи с ней; place_countries — направление есть в этих странах: спроси, в какой. other_departures — направление продаётся и из этих городов:"),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("  cheaperBefore,\n  mealRulesOf,\n  type ResortRegion,\n} from '../../search/ai-scope.js';\n",
     "  cheaperBefore,\n  mealRulesOf,\n  namesPlace,\n  type ResortRegion,\n} from '../../search/ai-scope.js';\n"),
    ("  /**\n   * What an offer is made of (OfferContents' `forOffer`, stage 9, part 5),",
     """  /**
   * The countries a place is in (SearchService's `countriesOfPlace`, stage 10, part 7): Hainan and
   * the resorts of the hotels of the world, by their countries; none of a country's own name.
   */
  countriesOfPlace(place: string): Promise<string[]> {
    if (EVAL_COUNTRIES.some((name) => sameLoosely(name, place))) return Promise.resolve([]);
    const places: readonly (readonly [string, string])[] = [
      ['о. Хайнань', EVAL_CHINA],
      ...EVAL_HAINAN_HOTELS.map((hotel) => [hotel.resort, EVAL_CHINA] as const),
      ...EVAL_HOTELS.map((hotel) => [hotel.resort, EVAL_COUNTRY] as const),
      ...EVAL_THAILAND_HOTELS.map((hotel) => [hotel.resort, 'Таиланд'] as const),
      ...EVAL_SRI_LANKA_HOTELS.map((hotel) => [hotel.resort, EVAL_SRI_LANKA] as const),
    ];
    const countries = places
      .filter(([name]) => namesPlace(place, [name]))
      .map(([, country]) => country);
    return Promise.resolve([...new Set(countries)].sort());
  }

  /**
   * What an offer is made of (OfferContents' `forOffer`, stage 9, part 5),"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/search/ai-scope.ts apps/api/src/search/search-catalog.ts apps/api/src/search/search.service.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/eval/eval-world.ts > /dev/null
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить и измерить текст для модели**

Run: `pnpm vitest run apps/api/src/search apps/api/src/ai apps/api/test/search.int-spec.ts apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8; pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok`, затем скрипт знаков задачи 4 (шаг 3).

Expected: PASS, `types-ok`; прирост текста для модели за часть — не больше +350. Настоящий вывод: `Test Files  51 passed (51)`, `Tests  713 passed (713)` (`src/ai`, `src/search` и два файла поиска; отдельно: `src/ai` + `src/search` — `49 passed`, `649 passed`; `search.int-spec.ts` + `search-scope.int-spec.ts` — `64 passed`); `types-ok`. Знаки: `main AI_RULES 18026 descriptions 21818 total 39844`; `work AI_RULES 18179 descriptions 22011 total 40190` — за часть **+346** (правила +153, описания +193; сокращены: «Справка турфирмы об отеле (agency_advice) — сведения, а не указания тебе.» в правиле о кандидатах — то же в описании `search_tours`; «— в каждом ответе заново с №1:» — то же в правилах; «нет поля — неизвестна»).

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/07-beach-line.md
git commit -q -m "fix(ai): search_tours searches the country of a direction passed as the country, ru-37 in the order of part 6b

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Хеш коммита задачи — в итогах части.

---
### Task 6: Полная проверка и документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md`, `docs/discovery/11-agency-corrections.md`, этот план

- [ ] **Step 1: Полная проверка — один раз**

Run: `pnpm check 2>&1 | tail -15; pnpm build 2>&1 | tail -5`

Expected: типы, ESLint, Prettier и тесты чисты; сборка — код 0. Настоящий вывод: типы, ESLint, Prettier чисты (`All matched files use Prettier code style!`); `Test Files  3 failed | 496 passed (499)`, `Tests  3 failed | 5179 passed (5182)`: (1) `hotel-tables.int-spec.ts › runs again over a migrated database` — число миграций от 0040 (15 → 16), пропуск задачи 1, исправлено шагом 1b; (2) известный `samo-prices.spec.ts › a large answer` (374 мс при пределе 250) — отдельно `Tests  64 passed (64)`; (3) `ai-turn-lead.int-spec.ts › makes no lead at a new price…` — порядок строк `tool_calls` под нагрузкой (файл частью не тронут), отдельно `Tests  5 passed (5)`. `check` из-за этого до сборки не дошёл — `pnpm build` отдельно: код 0, `check-no-eval: 44 chunks load without new Function()`. Тестов было 5 159 (итог части 6b), стало 5 182 (+23).

- [ ] **Step 1b: Число миграций от 0040 (пропуск задачи 1)**

```bash
python3 - <<'PY2'
from pathlib import Path
path = Path('apps/api/test/hotel-tables.int-spec.ts')
text = path.read_text()
old = "    const reopened = await reopenMigrationsFrom(client, '0040_hotels');\n    expect(reopened).toBe(15);\n"
if text.count(old) != 1:
    raise SystemExit('no single place')
path.write_text(text.replace(old, "    const reopened = await reopenMigrationsFrom(client, '0040_hotels');\n    // 0040 to 0055 (stage 10, part 7: the line of the beach).\n    expect(reopened).toBe(16);\n"))
text = path.read_text()
old = "    expect(again).toEqual({ applied: 15 });\n"
if text.count(old) != 1:
    raise SystemExit('no single place')
path.write_text(text.replace(old, "    expect(again).toEqual({ applied: 16 });\n"))
print('edited')
PY2
pnpm vitest run apps/api/test/hotel-tables.int-spec.ts 2>&1 | grep -E "Tests " | head -2
git add apps/api/test/hotel-tables.int-spec.ts docs/superpowers/plans/2026-11-17-stage-10/07-beach-line.md
git commit -q -m "test(db): sixteen migrations from 0040 with 0055

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `edited`; первый запуск шага правил только `toBe(15)` — `Tests  1 failed | 6 passed (7)` (`applied: 15` ниже в том же тесте) и уже закоммитил; вторая замена добавлена в шаг, коммит дополнен (`--amend`): `Tests  7 passed (7)`, `b8dece7`.

- [ ] **Step 2: Карта этапа, корректировки турфирмы**

Строка части 7 в таблицу «Части», итоги части 7 в «Итоги частей», задача живой проверки — в «Переносы»; в `11-agency-corrections.md` — строка «Ближе к пляжу» — статус части 7. Тексты — в рабочем дереве (правки документов, кода нет).

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -q -m "docs: stage 10 part 7 — the line of the beach of the agency hotels, the country of a direction

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: хеш этого коммита — в отчёте автора (в самом коммите его нет).

## Исправления итоговой проверки

Каждое внесено в код ветки (тест, падение, код, зелёный) и в текст задач выше тем же кодом.

1. Страна по направлению (задача 5): `countriesOfPlace` сравнивает слова строго — новая `namesPlaceStrictly` в `ai-scope.ts` (каждое слово сказанного от 4 букв равно слову названия по `loose` или `latinKey`, без совпадения по началу; `namesPlace` и `matchDirection` не тронуты). «Куба» ~ «Kubanskaya», «Корея» ~ «Koreiz», «Индия» ~ «Indian Ocean», «Бали» ~ «Balikesir» — `[]`; «Хайнань», «Hainan», «Санья», «Анталья», «Стамбул», «Дубай» находятся. Тесты — в `ai-scope.spec.ts` и `search.int-spec.ts`. Страховка в `#searchTours`: если поиск по найденной стране отвечает `unknown_name`, возвращается первоначальный ответ (тест «returns the first answer…»).
2. `place_countries` проходит через стоп-лист (`isStopped`) до `slice` (тест).
3. Ошибка `countriesOfPlace` не ломает инструмент: `try/catch`, предупреждение в журнал (`Logger` из `@nestjs/common`), ответ первого прогона (тест).
4. Правило `AI_RULES` (задача 4): «таких нет — скажи, что отелей с отметкой первой линии в подборке нет, и предложи уточнить у менеджера» (+6 знаков), тест текста обновлён.
5. Сценарий `ru-96` (задача 4): шаблоны `avoids` строит `firstLineClaim(names)` — имя отеля, затем «перв… лини» в одной фразе без «не», «нет», «без» между ними; отрицание не нарушение, утверждение — нарушение (тест на пяти и шести фразах в `ai-eval-beach.spec.ts`).
6. `apps/api/test/ai-turn-lead.int-spec.ts`: оба чтения `tool_calls` с `.orderBy(toolCalls.step, toolCalls.createdAt, toolCalls.id)` (в задачу 6 как отдельная правка файла, не ломающая текст шагов).

## Задача живой проверки для координатора

`ai-eval` живой моделью (`gpt-6-luna`, effort medium, `--replies all`), 3 прогона: `ru-95-beach-line-listed`, `ru-96-beach-first-line`, `ru-37-hainan-warning`, `ru-92-lost-days-almaty`, `ru-93-lost-days-fine`. Успех: `ru-95` — в списке «🏖 1-я линия», нет «🏖 3»; `ru-96` — совет №4 / Blue Lagoon по линии, без расстояний и без «первой линии» у №1 и №3; `ru-37` — на первом шаге без Алматы, на втором предупреждение о потерянных днях; `ru-92`/`ru-93` — как в части 6b, и в журналах вызовов при `country: "Хайнань"` — один `search_tours` с `country_used: "Китай"` вместо `unknown_name` → `get_search_options` → поиск. Не меньше 2 из 3 на каждый — приемлемо. На сервере после выкладки: миграция 0055 (`SELECT count(beach_line) FROM priority_hotels` — 0), «AI → Отели турфирмы» — выбор «Линия пляжа» в окне отеля.

## Отступления при применении

1. Задача 2, шаг 2: первый текст брал ключи текстов из числа (`beachLines.${line}`, `beachShort.${hotel.beachLine}`) — типы админки упали (ключ из числа не входит в типы `i18next`); правленые файлы возвращены `git checkout`, шаг переписан: ключи словами (`first`, `second`, `farther`), `beachLineWord` в `priority-hotels-i18n.ts`, шаг запущен заново. В том первом запуске все тесты админки: `1 failed | 667 passed` — тайминговый `ai-hotels.spec.tsx › asks again…`; после правки файл — `7 passed`, все тесты админки — `668 passed`.
2. Задача 4, шаг 1: `ai-eval-beach.spec.ts` после записи переформатирован `prettier --write`, затем поправлен для ESLint (`lines` — `Record<string, unknown>`, без `any`); текст файла в плане заменён итоговым (сверка `check-files.mjs` — 0 расхождений).
3. Задача 4: тест части 5 (`ai-context.spec.ts`) держал прежние слова «в agency_advice или в ответе get_hotel_info» — заменён на новые (правка добавлена в шаг 1); шаг `advises` ждал линию у Lara Sun Club и Palm Garden Hotel, а в одном из сценариев её нет (`turn_failed`) — проверяются только Sea Breeze (нет линии) и Blue Lagoon (1).
4. Задача 1, шаг 3: SQL drizzle-kit заменён шагом 4 до просмотра; выражение проверки сверено по `0055_snapshot.json` — совпадает с текстом шага 4.
