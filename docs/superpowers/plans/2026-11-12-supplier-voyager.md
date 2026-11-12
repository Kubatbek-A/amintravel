# Третий поставщик: Voyager — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `ed5653a` (часть 9 этапа 8 слита, последняя миграция `0048_customer_merges`). Рабочая ветка `supplier-voyager`. **Миграция `0049_supplier_voyager`.**

**Goal:** третий туроператор, Voyager (`online.voyagergroup.kg`, SAMO Online API, как Kompas и Crystal Bay), появляется строкой таблицы `suppliers`: `code` `voyager`, `name` `Voyager`, `adapter` `samo`, `env_index` 3. Адрес и токен — переменные `SUPPLIER_3_BASE_URL`, `SUPPLIER_3_API_TOKEN`; владелец уже записал их в `.env` сервера.

**Уточнение владельца (2026-11-12):** нужен только один новый партнёр, Voyager; других добавлять не будут. Поэтому тесты правятся только там, где их ломает третья строка, без подготовки к следующим поставщикам.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45 (drizzle-kit `--custom`), PostgreSQL 18, Vitest 5, Docker Compose. Новых зависимостей нет; новые переменные окружения — `SUPPLIER_3_*` (их уже знает `config.ts`: `SUPPLIER_ENV_INDEXES` — 1…9).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

## Что найдено в коде (сверено по `ed5653a`)

**Главное: переменные `SUPPLIER_3_*` сейчас не доходят до приложения.** `deploy/compose.yaml` (`x-supplier-env`) передаёт web и worker только `SUPPLIER_1_*` и `SUPPLIER_2_*`, `deploy/deploy.sh` (проверочный запуск новой версии, `candidate_runtime`) — тоже. Без правки задачи 2 Voyager после выкладки остался бы «не настроен», хотя строки в `.env` сервера есть. Задача 2 добавляет обе переменные в оба места.

**Что делает код с поставщиком без переменных или без каталога** (тесты, машины разработчиков, сервер до первой синхронизации):

| Где | Без `SUPPLIER_3_*` | С переменными, каталог ещё пуст |
| --- | --- | --- |
| Поиск (`SuppliersService.searchable`, `SearchCatalog.match`) | Не участвует: нет адаптера | Не участвует: у него нет городов вылета, плана запроса нет, доля лимита запросов на него не тратится |
| Варианты формы поиска (`search-options.ts`) | Нет | Нет строк каталога — ничего не добавляет |
| Ночная синхронизация (`catalog.sync-all`, 22:00 UTC) | В `skipped` | Ставит `catalog.sync` для Voyager |
| `catalog.sync` по кнопке «Синхронизировать» раздела «Поставщики» | Задание завершается с записью в журнал `supplier not configured` | Синхронизирует сразу, не дожидаясь ночи |
| Календарь направлений (`destination.sync`) | Пропускает | Нет направлений — ничего не спрашивает |
| Сопоставление отелей с Kompas (`hotel.sync`) | Отелей нет — нечего сопоставлять | То же; после синхронизации отели Voyager сопоставляются с Kompas, как Crystal Bay |
| Тревога «каталог устарел» (`system-readings.ts`, `CATALOG_STALE_MS` 48 ч) | Не смотрит: проверяются только `env_index` из настроенных переменных | `coalesce(last_sync_at, created_at)` — новая строка получает `created_at` = время миграции, тревога возможна не раньше чем через 48 ч, и только если за это время ни одна синхронизация не прошла успешно (настоящая тревога) |
| Тревога «очередь застряла» (`queue_stuck`) | — | `catalog.sync` не входит в `WATCHED_QUEUES`: долгая синхронизация тревоги не даёт |
| Тревога «ошибка авторизации поставщика» | — | Если токен не привязан к IP сервера или неверен, первая синхронизация запишет `auth` — тревога в течение часа. Это настоящая тревога |
| Раздел «Поставщики» | «Не заданы переменные SUPPLIER_3_…» | Строка Voyager, «ещё не синхронизирован» |

**Ложной тревоги после выкладки нет**, правка тревог не нужна. Сейчас на сервере, наоборот, раздел «Поставщики» должен показывать «Заданы переменные SUPPLIER_3_*, но поставщика с таким номером нет» (`unusedEnvIndexes`) — но только если переменные дошли до web; из-за `compose.yaml` они не доходят, и надписи нет. После выкладки строка Voyager появится, надпись не нужна.

**`enabled` по умолчанию** — `true` (столбец, как у первых двух). До первой синхронизации это безопасно: без каталога Voyager в поиске не участвует (таблица выше). После синхронизации его цены сразу идут в поиск и в ответы AI. Если владелец хочет сначала посмотреть каталог — выключить Voyager в разделе «Поставщики» до синхронизации (синхронизация по кнопке работает и для выключенного). **[решение автора]:** оставить включённым, как первых двух.

**Что остаётся у Voyager по умолчанию и меняется в админке:** `hotel_details` — `false` (описания отелей из `Hotels_DETAILS` выключены до проверки, как у первых двух); комиссия — пусто (в расчётах не участвует, только хранится).

**Вопросы владельцу (код не меняют):**

1. `PACKAGE_INCLUDES` (`ai-tools.ts`): AI отвечает «в тур входит авиаперелёт, трансфер, медицинская страховка, проживание» — владелец подтвердил это для Kompas и Crystal Bay (2026-10-27). Для Voyager то же самое?
2. Лимит запросов одного поиска `search.maxRequestsPerSearch` = 6 делится между поставщиками, у которых есть направление: при трёх — по 2 окна дат каждому, запасных запросов на сужение диапазона не остаётся (при двух оставалось 2). Если поиски с широким диапазоном дат начнут чаще отказывать — поднять лимит до 9 в «Настройках» → «Поиск».

**Тесты, которые ломает третья строка** (поиск по `kompas`, `crystalbay`, `env_index`, `SUPPLIER_3`, числам миграций и спискам поставщиков; остальные берут поставщика по коду или вставляют своих с `env_index` 8 и 9 и третью строку не видят):

| Файл | Что ждёт | Правка |
| --- | --- | --- |
| `migrate.int-spec.ts` | 49 миграций; поставщики ровно `kompas`, `crystalbay` | 50; `voyager` третьим |
| `hotel-tables.int-spec.ts` | от `0040` — 9 миграций | 10 |
| `deals-transfer.int-spec.ts` | после `0046` применяется 3 | 4 |
| `hotel-details-tables.int-spec.ts` | `hotel_details` всех поставщиков — две строки | третья строка `voyager`, `false` |
| `suppliers.int-spec.ts` | `list()` — две записи (три места) | третья: `voyager`, не настроен |
| `suppliers-api.int-spec.ts` | `GET /api/suppliers` — две записи и `unusedEnvIndexes: [3]` (тест задаёт `SUPPLIER_3_*` как «переменные без поставщика») | «лишние» переменные — `SUPPLIER_4_*`, `unusedEnvIndexes: [4]`; третья запись `voyager` |
| `catalog-jobs.int-spec.ts` | `requestAll()` пропускает ровно `crystalbay` | и `voyager` |

`schema.int-spec.ts` (индексы), `system-readings` (настроены `[1, 2]`), `supplier-error-store` (проверяет первые два), `ai-turn`, `ai-tools`, `search*` (включают и заполняют каталог только своим двум) третью строку не замечают — не меняются.

---

### Task 1: Строка Voyager в таблице поставщиков

**Files:**
- Create: `apps/api/drizzle/0049_supplier_voyager.sql`, `apps/api/drizzle/meta/0049_snapshot.json` (drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (drizzle-kit), семь тестов из таблицы выше

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `ed5653a`, `apps/api/drizzle/0048_customer_merges.sql`. Настоящий вывод: `ed5653a`, `apps/api/drizzle/0048_customer_merges.sql`.

- [ ] **Step 2: Поправить тесты под третью строку**

```bash
python3 - <<'PY'
import re
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new, times in pairs:
        if text.count(old) != times:
            raise SystemExit(f'{path}: {text.count(old)} places, not {times}, for: {old[:70]}')
        text = text.replace(old, new)
    file.write_text(text)

T = 'apps/api/test/'

file = Path(T + 'migrate.int-spec.ts')
text = file.read_text()
text, applied = re.subn(r'applied: 49\b', 'applied: 50', text)
text, counted = re.subn(r"count: '49'", "count: '50'", text)
if applied != 2 or counted != 3:
    raise SystemExit(f'migrate.int-spec: {applied} applied, {counted} counted')
file.write_text(text)
edit(T + 'migrate.int-spec.ts', [
    ("    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);\n",
     "    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay', 'voyager']);\n", 1),
])

edit(T + 'hotel-tables.int-spec.ts', [
    ("    expect(reopened).toBe(9);\n", "    expect(reopened).toBe(10);\n", 1),
    ("    expect(again).toEqual({ applied: 9 });\n", "    expect(again).toEqual({ applied: 10 });\n", 1),
])

edit(T + 'deals-transfer.int-spec.ts', [
    ("    // 0046 and what came after it (stage 6, part 5l: 0047; stage 8, part 9: 0048).\n"
     "    expect(await runMigrations(url)).toEqual({ applied: 3 });\n",
     "    // 0046 and what came after it (stage 6, part 5l: 0047; stage 8, part 9: 0048; Voyager: 0049).\n"
     "    expect(await runMigrations(url)).toEqual({ applied: 4 });\n", 1),
])

edit(T + 'hotel-details-tables.int-spec.ts', [
    ("      { code: 'crystalbay', hotel_details: false },\n    ]);\n",
     "      { code: 'crystalbay', hotel_details: false },\n      { code: 'voyager', hotel_details: false },\n    ]);\n", 1),
])

edit(T + 'suppliers.int-spec.ts', [
    ("        envIndex: 2,\n        enabled: true,\n        configured: false,\n      },\n    ]);\n",
     "        envIndex: 2,\n        enabled: true,\n        configured: false,\n      },\n"
     "      {\n        id: expect.any(String) as string,\n        code: 'voyager',\n        name: 'Voyager',\n"
     "        adapter: 'samo',\n        envIndex: 3,\n        enabled: true,\n        configured: false,\n      },\n    ]);\n", 1),
    ("        ['crystalbay', false],\n      ]);\n",
     "        ['crystalbay', false],\n        ['voyager', false],\n      ]);\n", 2),
])

edit(T + 'suppliers-api.int-spec.ts', [
    (" * The web application with Kompas (1) configured, Crystal Bay (2) not, and the variables of a\n"
     " * third supplier no row refers to.",
     " * The web application with Kompas (1) configured, Crystal Bay (2) and Voyager (3) not, and the\n"
     " * variables of a fourth supplier no row refers to.", 1),
    ("        SUPPLIER_3_BASE_URL: BASE_URL,\n        SUPPLIER_3_API_TOKEN: 'fake-samo-token-suppliers-api-3',\n",
     "        SUPPLIER_4_BASE_URL: BASE_URL,\n        SUPPLIER_4_API_TOKEN: 'fake-samo-token-suppliers-api-4',\n", 1),
    ("            envIndex: 2,\n            configured: false,\n            enabled: true,\n"
     "            commissionPercent: null,\n            hotelDetails: false,\n            catalog: never,\n          },\n        ],\n"
     "        unusedEnvIndexes: [3],\n",
     "            envIndex: 2,\n            configured: false,\n            enabled: true,\n"
     "            commissionPercent: null,\n            hotelDetails: false,\n            catalog: never,\n          },\n"
     "          {\n            id: expect.any(String) as string,\n            code: 'voyager',\n            name: 'Voyager',\n"
     "            envIndex: 3,\n            configured: false,\n            enabled: true,\n"
     "            commissionPercent: null,\n            hotelDetails: false,\n            catalog: never,\n          },\n        ],\n"
     "        unusedEnvIndexes: [4],\n", 1),
    ("        ['crystalbay', true],\n      ]);\n",
     "        ['crystalbay', true],\n        ['voyager', false],\n      ]);\n", 1),
])

edit(T + 'catalog-jobs.int-spec.ts', [
    ("      skipped: ['crystalbay'],\n", "      skipped: ['crystalbay', 'voyager'],\n", 2),
    ("      skipped: ['kompas', 'crystalbay'],\n", "      skipped: ['kompas', 'crystalbay', 'voyager'],\n", 1),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/migrate.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-details-tables.int-spec.ts apps/api/test/suppliers.int-spec.ts apps/api/test/suppliers-api.int-spec.ts apps/api/test/catalog-jobs.int-spec.ts`

Expected: падают ожидания числа миграций, списка поставщиков и `unusedEnvIndexes`. Настоящий вывод: `Test Files  7 failed (7)`, `Tests  11 failed | 62 passed | 22 skipped (95)` — три теста `migrate`, по одному `hotel-tables`, `hotel-details-tables`, `catalog-jobs` (`requestAll`), три `suppliers`, два `suppliers-api`; `deals-transfer` падает в подготовке (ждёт 3 применённых), его 22 теста пропущены.

- [ ] **Step 4: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --custom --name supplier_voyager`

Expected: код 0, пустой файл `drizzle/0049_supplier_voyager.sql`; `0049_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

- [ ] **Step 5: Написать миграцию**

Замените содержимое `apps/api/drizzle/0049_supplier_voyager.sql`:

```sql
-- Custom migration (`drizzle-kit generate --custom --name supplier_voyager`), written by hand like
-- 0005: drizzle-kit models no rows. The third supplier, Voyager (online.voyagergroup.kg, SAMO
-- Online API like the first two): its variables are SUPPLIER_3_BASE_URL and SUPPLIER_3_API_TOKEN,
-- and without them it stays "not configured". Switched on by the column's default, as the first
-- two: until its first catalog sync it sells no direction, so no search asks it. Safe to run
-- again: a row with the code already there is left as it is (an administrator may have changed it).
INSERT INTO suppliers (code, name, adapter, env_index) VALUES
  ('voyager', 'Voyager', 'samo', 3)
ON CONFLICT (code) DO NOTHING;
```

- [ ] **Step 6: Убедиться, что тесты проходят, схема совпадает с миграциями, типы**

Run: `pnpm vitest run apps/api/test/migrate.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-details-tables.int-spec.ts apps/api/test/suppliers.int-spec.ts apps/api/test/suppliers-api.int-spec.ts apps/api/test/catalog-jobs.int-spec.ts && pnpm --filter @amin/api db:generate --name check && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: тесты проходят; `No schema changes, nothing to migrate`; типы без ошибок. Настоящий вывод: `Test Files  7 passed (7)`, `Tests  95 passed (95)`; `No schema changes, nothing to migrate 😴`; `tsc` — код 0.

- [ ] **Step 7: Коммит**

```bash
git add apps/api
git commit -m "feat(suppliers): Voyager, the third supplier, a row of migration 0049

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Переменные `SUPPLIER_3_*` до web и worker, примеры

**Files:**
- Modify: `deploy/compose.yaml`, `deploy/deploy.sh`, `deploy/env.example`, `.env.example`

- [ ] **Step 1: Убедиться, что Compose переменную третьего поставщика сейчас не передаёт**

Run: `POSTGRES_PASSWORD=x DOMAIN=a.test CADDY_IMAGE=c APP_IMAGE=a SUPPLIER_3_BASE_URL=https://example.test docker compose --env-file /dev/null -f deploy/compose.yaml config | grep -c 'SUPPLIER_3_BASE_URL: https://example.test'; grep -c 'SUPPLIER_3' deploy/deploy.sh`

Expected: `0` и `0`. Настоящий вывод: `0`, `0`.

- [ ] **Step 2: Добавить переменные и примеры**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:70]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('deploy/compose.yaml', [
    ("  SUPPLIER_2_API_TOKEN: ${SUPPLIER_2_API_TOKEN:-}\n",
     "  SUPPLIER_2_API_TOKEN: ${SUPPLIER_2_API_TOKEN:-}\n"
     "  SUPPLIER_3_BASE_URL: ${SUPPLIER_3_BASE_URL:-}\n"
     "  SUPPLIER_3_API_TOKEN: ${SUPPLIER_3_API_TOKEN:-}\n"),
])
edit('deploy/deploy.sh', [
    ("  -e SUPPLIER_1_BASE_URL -e SUPPLIER_1_API_TOKEN -e SUPPLIER_2_BASE_URL -e SUPPLIER_2_API_TOKEN\n",
     "  -e SUPPLIER_1_BASE_URL -e SUPPLIER_1_API_TOKEN -e SUPPLIER_2_BASE_URL -e SUPPLIER_2_API_TOKEN\n"
     "  -e SUPPLIER_3_BASE_URL -e SUPPLIER_3_API_TOKEN\n"),
])
edit('deploy/env.example', [
    ("# N is the supplier's env_index: 1 — Kompas, 2 — Crystal Bay.\n",
     "# N is the supplier's env_index: 1 — Kompas, 2 — Crystal Bay, 3 — Voyager.\n"),
    ("# SUPPLIER_2_API_TOKEN=\n",
     "# SUPPLIER_2_API_TOKEN=\n"
     "# SUPPLIER_3_BASE_URL=https://online.voyagergroup.kg/\n"
     "# SUPPLIER_3_API_TOKEN=\n"),
])
edit('.env.example', [
    ("# SUPPLIER_2_API_TOKEN=\n",
     "# SUPPLIER_2_API_TOKEN=\n"
     "\n"
     "# Supplier 3 — Voyager\n"
     "# SUPPLIER_3_BASE_URL=https://online.voyagergroup.kg/\n"
     "# SUPPLIER_3_API_TOKEN=\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Убедиться, что Compose и проверочный запуск передают переменные, скрипт читается**

Run: `POSTGRES_PASSWORD=x DOMAIN=a.test CADDY_IMAGE=c APP_IMAGE=a SUPPLIER_3_BASE_URL=https://example.test docker compose --env-file /dev/null -f deploy/compose.yaml config | grep -c 'SUPPLIER_3_BASE_URL: https://example.test'; grep -c 'SUPPLIER_3' deploy/deploy.sh; bash -n deploy/deploy.sh && echo syntax-ok; pnpm exec prettier --check deploy/compose.yaml`

Expected: `3` (как у `SUPPLIER_2`: web, worker и сам якорь `x-supplier-env`), `1`, `syntax-ok`, prettier без замечаний. Настоящий вывод: `3`, `1`, `syntax-ok`, `All matched files use Prettier code style!`.

- [ ] **Step 4: Коммит**

```bash
git add deploy .env.example
git commit -m "fix(deploy): web and worker get the address and the token of the third supplier; examples name Voyager

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Документ и итоговая сверка

**Files:**
- Modify: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`
- Create: `docs/superpowers/plans/2026-11-12-supplier-voyager.md` (этот план)

- [ ] **Step 1: Спецификация**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:70]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    ("продаёт пакетные туры двух туроператоров (Kompas Tour, Crystal Bay Vietnam) как турагент за комиссию.",
     "продаёт пакетные туры трёх туроператоров (Kompas Tour, Crystal Bay Vietnam, Voyager — добавлен 2026-11-12) как турагент за комиссию."),
    ("Токены поставщиков в базе не хранятся: только в переменных окружения, по имени `SUPPLIER_<N>_API_TOKEN`.\n",
     "Токены поставщиков в базе не хранятся: только в переменных окружения, по имени `SUPPLIER_<N>_API_TOKEN`.\n\n"
     "Поставщики — строки `suppliers`, заводятся миграцией (админка строку только меняет): 1 — Kompas, 2 — Crystal Bay (`0005`), 3 — Voyager, `online.voyagergroup.kg`, SAMO (`0049`, 2026-11-12). Переменные каждого `N` передаются web и worker в `deploy/compose.yaml` и проверочному запуску в `deploy/deploy.sh` — новый номер добавляется и там.\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 2: Полная проверка**

Run: `pnpm check`

Expected: код 0 или разобранные падения только под нагрузкой. Настоящий результат: (один полный прогон, на `1a0f2c1` с правкой спецификации) типы, линтер и формат прошли; `Test Files  1 failed | 453 passed (454)`, `Tests  1 failed | 4551 passed (4552)`. Единственное падение — `samo-prices.spec.ts › a large answer › is read within a few tens of milliseconds`, из списка падений под нагрузкой; отдельно с `--maxWorkers=2` — `Tests  60 passed (60)`. Сборка в `pnpm check` после падения тестов не шла — она в шаге 3. Полный прогон не повторяется (`PROCESS.md`, один раз у автора), его делает CI.

- [ ] **Step 3: Сборка и e2e**

Run: `pnpm build > /dev/null && echo build-ok && bash scripts/e2e-smoke.sh`

Expected: `build-ok`; `e2e-smoke` зелёный, `migrate: "applied":50`. Настоящий вывод: `build-ok`; `migrate: "applied":50`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 4: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-12-supplier-voyager.md .`

Expected: `0 problem(s)`. Настоящий вывод: `1 files, 0 problem(s)`.

- [ ] **Step 5: Коммит**

```bash
git add docs
git commit -m "docs: Voyager, the third supplier, in the spec; the plan with its numbers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## После выкладки (для владельца)

1. Раздел «Поставщики»: строка Voyager «настроен», «ещё не синхронизирован». Нажать «Синхронизировать» (или дождаться ночи, 04:00 по Бишкеку).
2. Если синхронизация падает с `auth` — токен не привязан к IP сервера или неверен (придёт и тревога «ошибка авторизации»).
3. После синхронизации Voyager участвует в поиске; описания отелей из его API (`hotel_details`) включаются отдельно в том же разделе, если проверка покажет, что он их отдаёт.
