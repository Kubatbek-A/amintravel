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

Настоящий вывод: (вставляется при применении).
