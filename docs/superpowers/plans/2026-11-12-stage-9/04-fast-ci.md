# Этап 9, часть 4 — быстрый CI

> **Исполнителю:** выполняй задачи по порядку, один коммит на задачу; файлы, показанные целиком, пиши `apply-step.mjs` (копия инструментов плана — `.superpowers/stage3-wip/plan-tools/`). Шаги отмечены `- [ ]`.

**Цель (требование владельца):** весь workflow `CI` на GitHub от старта до конца — не дольше 4 минут, самая долгая задача включительно. До этой части — около 15 минут.

**Три обязательных пункта:**

1. Правки, где менялись только документы, не запускают ни тесты, ни выкладку.
2. Интеграционные тесты идут параллельными задачами, у каждой своя база.
3. Интеграционные тесты, которым база не нужна, становятся обычными (модульными).

**Ветка:** `stage-9-part-4` от `main` c57d20d. Время CI можно измерить только на GitHub: после применения плана разрешены точечные правки настройки CI по замерам (каждая — коммит в ветку и та же правка в этот текст).

## Замеры до части

Прогон `CI` 43463085932 (зелёный, `main`): одна задача `check` — `pnpm check` (`vitest run` — 715 с, 472 файла, 4 745 тестов) и `scripts/e2e-smoke.sh`, около 15 минут; `images` — около 2,5 минуты.

Разбивка по проектам — отдельный замерочный прогон 44055645114 (временная ветка `ci-measure-s9d`, после замера удалена; свой репортёр печатал время каждого файла):

| Что | Время на раннере | Файлов | Тестов |
| --- | --- | --- | --- |
| Подготовка задачи (контейнеры, checkout, pnpm, node, кэш) | ~21 с; с сервисом PostgreSQL ~35 с | — | — |
| `pnpm install --frozen-lockfile` (кэш pnpm) | ~6 с | — | — |
| `pnpm typecheck` | 42 с | — | — |
| `pnpm lint` | 76 с | — | — |
| `pnpm format:check` | ~14 с | — | — |
| `contracts`, `deploy`, `admin`, `api (unit)` одним `vitest run` | 376 с | 264 | 2 634 |
| `api (integration)` — сумма времени файлов | 560 с | 208 | 2 111 |
| `api (integration)`, 6 частей `--shard i/6` | 122, 130, 101, 92, 98, 49 с | 35, 35, 35, 35, 34, 34 | 304, 388, 303, 460, 359, 297 |

Выводы:

- На раннере 2 ядра (`nproc` = 2, памяти 7,9 ГБ). Vitest в `run` берёт `ядра − 1` рабочих — **один**: модульные тесты и админка на CI идут по одному файлу (376 с), хотя файлы независимы. Значит, их тоже надо делить и дать два рабочих.
- Интеграционные тесты делятся `--shard` честно: у каждой части свой сервис PostgreSQL и своя база прогона (`global-setup.ts`), внутри части файлы по одному, как сейчас. Сумма 6 частей — те же 208 файлов и 2 111 тестов.
- `--shard` делит по хешу пути файла поровну по числу файлов, а не по времени. Самый долгий файл — `load-channels.int-spec.ts` (44 с, нагрузочный); от того, в какую часть он попал, зависит самая долгая часть. Расчёт по замерам (тот же алгоритм, что у Vitest: sha1 пути от корня, сортировка, равные куски) после переноса 8 файлов из п. 3: 6 частей — 122 с, **7 частей — 105, 100, 83, 75, 71, 68, 39 с**, 8 частей — 110 с (хеш неудачно сводит тяжёлые файлы). Берём 7.
- Модульные и админка, 3 части с двумя рабочими: по замеру ~110 с на часть с одним рабочим (111, 108, 102 с), с двумя — меньше.

## Решение

Workflow `CI` (имя и механизм выкладки прежние: `deploy.yml` ждёт `workflow_run` от `CI` с `conclusion == success`, а успех `CI` — это успех всех его задач):

| Задача | Что делает | Ожидаемое время |
| --- | --- | --- |
| `static` | `pnpm typecheck`, `pnpm lint`, `pnpm format:check` | ~2:40 |
| `unit (1/3)`…`unit (3/3)` | `pnpm test:unit --shard i/3 --maxWorkers 2` (все проекты, кроме `api (integration)`) | ~1:30–2:00 |
| `integration (1/7)`…`integration (7/7)` | свой PostgreSQL; `pnpm test:integration --shard i/7` | ~1:15–2:30 |
| `e2e` | свой PostgreSQL; `pnpm build`, `bash scripts/e2e-smoke.sh` | ~1:30 |
| `images` | без изменений | ~2:30 |

`paths-ignore` у `CI`: `**.md`, `docs/**`, `reports/**`, `research_notes/**` — push, где менялись только такие файлы, `CI` не запускает, значит, и `Deploy` (он идёт только после `CI`). Формат `.md` вне `docs/`, `reports/`, `research_notes/` (эти три Prettier не проверяет, `.prettierignore`) проверяет новый лёгкий workflow `Docs` (`paths` — тот же список; `pnpm format:check`), иначе неформатированный корневой `.md` сломал бы следующий push с кодом. Код в `docs/` исключён из ESLint (`eslint.config.js`), чтобы push только с документами действительно ничего не пропускал. Push с кодом и документами запускает оба (у `Docs` лишняя минута раннера — цена простоты). Но push только с документами после push кода `CI` не запускает, а значит, и `Deploy` для этого кода не будет, если выкладка проверяет «коммит — последний в `main`»: поэтому шаг `Still the newest commit of main?` в `deploy.yml` считает код текущим и тогда, когда после коммита в `main` изменены только документы (те же четыре пути, `gh api compare`).

Новый тест `deploy/test/ci-workflows.spec.ts` держит это вместе: список документов у `CI` и `Docs` один и тот же; `Deploy` ждёт workflow с именем `CI`; шаг выкладки считает документами ровно то, что `CI` пропускает; у каждой поделённой задачи матрица `1…N` совпадает с `/N` команды; команды `test:unit` и `test:integration` вместе покрывают все проекты.

Тесты, которые читают документы или сам `ci.yml`: таких нет (`grep` по `apps`, `packages`, `deploy`, `scripts`: `deploy/test/release-files.spec.ts` читает только `deploy.yml`; упоминания `docs/` и `README` в тестах — в комментариях). `pnpm check` не меняется: одна команда гоняет всё, как раньше.

## Перенос в модульные (п. 3)

Перенесены — 8 файлов, 155 тестов: им не нужны ни база, ни очередь, ни приложение (`inject` не вызывают, база не создаётся); они проверяют транспорт и адаптер SAMO против поддельного сервера SAMO (`test/support/fake-samo-server.ts`, порт 0 — свободный, свой у каждого файла). Тексты файлов не меняются ни на байт — только имя: `test/<имя>.int-spec.ts` → `test/<имя>.spec.ts`, и проект `unit` берёт `test/**/*.spec.ts`. Самый долгий тест среди них — 1,5 с при пределе модульного проекта 5 с.

| Файл | Тестов | Время в интеграционном (CI) |
| --- | --- | --- |
| `samo-transport` | 48 | 8,3 с |
| `samo-adapter-search` | 37 | 2,9 с |
| `samo-adapter-reference` | 26 | 1,3 с |
| `samo-live-samples` | 12 | 0,8 с |
| `samo-adapter` | 11 | 0,8 с |
| `supplier-probe` | 8 | 1,4 с |
| `samo-transport-failures` | 7 | 2,1 с |
| `samo-adapter-hotel-details` | 6 | 1,1 с |

Рассмотрены и оставлены интеграционными — 200 файлов. Отбор: каждый файл `apps/api/test/*.int-spec.ts` проверен на `inject(`, `createTestApp`, `createWorkerApp`, `createWorkerTestModule`, `createDatabase`, `runMigrations`, `createPool`/`createDb`, `DealWorld`; файлы с наименьшим обращением к базе (`customer-name-tables`, `knowledge-rank`, `knowledge-store`, `media-cleanup`, `prompts-store-outage`, `worker`, `admin-static`, `ai-turn-module`, `create-admin`, `channel-event-retention`, `supplier-error-store`, `supplier-error-retention`) прочитаны целиком. Ни один не проверяет «чистую логику, для которой база — только склад»: перевести их на подделку значило бы перестать проверять SQL, ограничения или сборку приложения.

| Причина (одна на группу) | Файлы |
| --- | --- |
| Своя база с миграциями: проверяют миграции, ограничения таблиц, индексы, SQL-запросы и их скорость (37) | `alert-probe`, `attachment-retention`, `customer-name-tables`, `database`, `deal-assignees`, `deal-card`, `deal-sweep-job`, `deal-sweep-speed`, `deal-sweep`, `deals-api`, `deals-reader`, `deals-speed`, `deals-tables`, `deals-transfer`, `hotel-details-tables`, `hotel-tables`, `hotel-text-migration`, `knowledge-api`, `knowledge-rank`, `knowledge-search`, `knowledge-store`, `knowledge-tables`, `manager-accounts`, `message-repair`, `migrate`, `ops-tables`, `photo-tables`, `prompts-api`, `prompts-edit-api`, `prompts-store`, `storage-privacy-tables`, `system-alerts-tables`, `system-readings`, `system-watch`, `test-chat-tables`, `today-speed`, `voice-tables` |
| Своя база и приложение (`DealWorld`): запросы списков и «Сегодня» по настоящим таблицам (4) | `customers-api`, `deal-changes-api`, `today-ai-idle`, `today` |
| Worker или модуль worker: очереди pg-boss, задачи, транзакции, одновременность, удержание сообщений (52) | `ai-handoff`, `ai-replies`, `ai-reply-pipeline`, `ai-reply-queueing`, `ai-tools`, `ai-turn-lead`, `ai-turn-module`, `ai-turn-schedule`, `ai-turn`, `catalog-jobs`, `channel-pipeline`, `cleanup`, `conversation-attention`, `customer-merge-api`, `dead-letter-jobs`, `destination-calendar`, `error-log-api`, `held-ai-replies`, `hotel-details`, `hotel-finder`, `hotel-links`, `hotel-matches`, `hotel-photos`, `hotel-sync`, `instagram-pipeline`, `knowledge-turn`, `kompas-pages`, `lead-deal-links`, `load-channels`, `media-cleanup`, `message-hold`, `message-replies`, `message-sender-pace`, `message-sender`, `outgoing-messages`, `photo-describer`, `photo-pipeline`, `queue`, `search-conversation`, `settings-in-transaction`, `suppliers`, `system-notes`, `system-watch-job`, `test-chat-runner`, `voice-pipeline`, `voice-transcriber`, `waha-pipeline`, `whatsapp-contacts-sync`, `whatsapp-reconcile`, `worker-queue`, `worker-release-check`, `worker` |
| Приложение web на базе прогона: HTTP, вход, права, сессии, ошибки, готовность, остановка — всё ходит в базу (55) | `admin-access`, `admin-static`, `ai-trace-api`, `ai-usage-api`, `alerts-api`, `attachments-api`, `auth-guard`, `auth-login`, `auth-password`, `auth-storage`, `channel-event-processor`, `channels-api`, `channels-erase-api`, `conversation-refresh-api`, `conversations-api`, `conversations-store`, `create-admin`, `customer-erase-api`, `customer-merge-log`, `customer-name-api`, `customers-log`, `delivery-failures-api`, `errors`, `event-shapes`, `health`, `hotel-links-api`, `instagram-webhook`, `leads-api`, `logging`, `managers-api`, `media-usage`, `message-edits`, `models-api`, `offer-card-api`, `offer-hotel-api`, `privacy-page`, `queue-schema`, `readiness-outage`, `realtime-heartbeat`, `realtime`, `search-api`, `search-budget`, `search-options`, `search`, `settings-api`, `settings-service`, `shutdown`, `supplier-error-log`, `supplier-limits`, `suppliers-api`, `system-alerts-api`, `test-chat-api`, `webhook-intake`, `whatsapp-losses`, `whatsapp-profiles` |
| Хранилища и SQL на базе прогона: блокировки, гонки удержания, повтор событий, отказ базы (52) | `ai-context-edits`, `ai-context`, `ai-leads`, `ai-retention`, `ai-run-log`, `ai-tables`, `ai-turn-retention`, `ai-turn-tables`, `ai-turns-answer-all`, `ai-turns`, `answer-all-jobs`, `answer-all-reading`, `catalog-store`, `catalog-sync`, `catalog-tables`, `catalog-volume`, `change-notifications`, `channel-event-chats`, `channel-event-retention`, `channel-watch-tables`, `cleanup-order`, `conversation-modes`, `conversation-offers`, `conversation-refresh`, `conversation-tables`, `deals-notifications`, `event-replay`, `late-messages`, `lead-handoff-tables`, `media-fetcher`, `message-changes`, `photo-turn-wait`, `prompts-store-outage`, `schema`, `search-retention-race`, `search-retention`, `search-store`, `send-pace`, `settings-store`, `supplier-error-retention`, `supplier-error-store`, `suppliers-table`, `voice-context`, `voice-turn-wait`, `waha-events`, `waha-gows-forms`, `waha-message-forms`, `whatsapp-contacts`, `whatsapp-tables`, `whatsapp-watchdog-hours`, `whatsapp-watchdog`, `zernio-media` |

## Было / стало (файлы и тесты)

| Проект | Было: файлов / тестов | Стало: файлов / тестов |
| --- | --- | --- |
| `contracts` | 29 / 343 | 29 / 343 |
| `deploy` | 7 / 54 | 8 / 59 (+ `ci-workflows.spec.ts`, 5 тестов) |
| `admin` | 86 / 650 | 86 / 650 |
| `api (unit)` | 142 / 1 587 | 150 / 1 742 (+8 файлов, +155 тестов из интеграционного) |
| `api (integration)` | 208 / 2 111 | 200 / 1 956 |
| **Всего** | **472 / 4 745** | **473 / 4 749** (те же 4 745 + 4 новых) |

Числа «было» — из замерочного прогона 44055645114; «стало» — из прогонов ветки (раздел «Итог»).

## Общие ограничения

- Ни один тест не теряется и не ослабляется: утверждения не меняются, тексты перенесённых файлов — байт в байт.
- Actions — по SHA, как в действующем `ci.yml`. Новых зависимостей нет.
- Не читать и не выводить `.env` и `connections.md`. Подпись коммитов: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Машина — 8 ГБ: один тяжёлый процесс за раз; полный `pnpm check` и `pnpm build` — один раз в конце.

## На что смотреть при проверке

1. Сумма файлов и тестов всех задач `unit` и `integration` прогона равна строке «Стало: Всего».
2. Push, где менялся только `.md`, не запускает `CI` (и `Deploy`), а запускает `Docs`.
3. Две интеграционные части не делят ничего: у каждой задачи свой контейнер PostgreSQL, своя база прогона.

---

### Task 1: Тесты SAMO без базы — в модульный проект

Восемь файлов `apps/api/test/*.int-spec.ts` проверяют транспорт и адаптер SAMO против поддельного сервера на свободном порту: базы, очереди и приложения им не нужно. Они переименовываются в `*.spec.ts` (текст — байт в байт), а проект `unit` пакета `apps/api` берёт ещё и `test/**/*.spec.ts`. `*.int-spec.ts` под этот шаблон не попадает: имя должно кончаться на `.spec.ts`.

**Files:**
- Rename: `apps/api/test/{samo-adapter-hotel-details,samo-adapter-reference,samo-adapter-search,samo-adapter,samo-live-samples,samo-transport-failures,samo-transport,supplier-probe}.int-spec.ts` → `.spec.ts`
- Modify: `apps/api/vitest.config.ts` (весь файл)

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
1ae868814cf741876e1e7345cf972bae85f0b0aa apps/api/vitest.config.ts
3f7d71b9b8de503bb4f424b493c525231ce1adc8 apps/api/test/samo-adapter-hotel-details.int-spec.ts
8cead8c11bfb02dca50b4320aafd7314c9a380dc apps/api/test/samo-adapter-reference.int-spec.ts
0ce29e7b2b4e4eb84ffad4a51214c8319212c8b4 apps/api/test/samo-adapter-search.int-spec.ts
c311813473e982068642825a66f1a53d687341e9 apps/api/test/samo-adapter.int-spec.ts
a4ad1350d8508e4aa9e6243729327c38eae1a365 apps/api/test/samo-live-samples.int-spec.ts
d2db123530b705020c7802fd27bc21f1d9d3048e apps/api/test/samo-transport-failures.int-spec.ts
edb344d41ae347b3ffb7260d9f020982ad0e32ce apps/api/test/samo-transport.int-spec.ts
7a76a533ddd0857eab90e93fadd12be7852c2b05 apps/api/test/supplier-probe.int-spec.ts
EOF
```

Expected: пустой вывод.

- [ ] **Step 2: Число файлов по проектам до переноса**

Run:

```bash
pnpm -s vitest list --filesOnly --json 2>/dev/null | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const c={};for(const x of a)c[x.projectName]=(c[x.projectName]||0)+1;console.log(a.length,JSON.stringify(c))'
```

Expected: `472 {"contracts":29,"deploy":7,"admin":86,"api (unit)":142,"api (integration)":208}`.

- [ ] **Step 3: Переименовать файлы**

Run:

```bash
for f in samo-adapter-hotel-details samo-adapter-reference samo-adapter-search samo-adapter samo-live-samples samo-transport-failures samo-transport supplier-probe; do git mv "apps/api/test/$f.int-spec.ts" "apps/api/test/$f.spec.ts"; done
```

- [ ] **Step 4: Проект `unit` берёт `test/**/*.spec.ts`**

Замените содержимое `apps/api/vitest.config.ts` целиком на:

```ts
import { defaultServerConditions } from 'vite';
import { defineProject } from 'vitest/config';

export default defineProject({
  // NestJS dependency injection needs legacy decorators and `design:paramtypes` metadata.
  // Set here explicitly, so the test transform does not depend on which tsconfig it finds.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  ssr: {
    // Tests load @amin/contracts from its TypeScript source, so no build is needed first.
    // Tests run in Vite's server environment: the condition has to be set under `ssr`.
    // Without `module`: that condition makes @opentelemetry/api (a dependency of pg-boss) resolve
    // to an ESM build with extensionless imports, which Node cannot load; `node` picks its CJS build.
    resolve: {
      conditions: ['@amin/source', ...defaultServerConditions.filter((c) => c !== 'module')],
    },
  },
  test: {
    name: 'api',
    projects: [
      {
        extends: true,
        // Next to the code, and in test/ the files that need no database: the SAMO transport and
        // adapter against the fake SAMO server on a free port (`*.spec.ts`, not `*.int-spec.ts`).
        test: { name: 'unit', include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          // Every file boots a complete application: run the files one at a time.
          fileParallelism: false,
          // These tests create databases and wait for the real server; CI machines are slower
          // than a developer's (creating a database there takes up to a second).
          testTimeout: 15_000,
          hookTimeout: 30_000,
          // Creates the database of this run (needs the development server: `pnpm db:up`).
          globalSetup: ['test/support/global-setup.ts'],
        },
      },
    ],
  },
});
```

- [ ] **Step 5: Перенесённые файлы проходят в модульном проекте**

Run:

```bash
pnpm -s vitest list --filesOnly --json 2>/dev/null | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));const c={};for(const x of a)c[x.projectName]=(c[x.projectName]||0)+1;console.log(a.length,JSON.stringify(c))'
pnpm vitest run --project 'api (unit)' apps/api/test/ 2>&1 | grep -E 'Test Files|Tests '
```

Expected: `472 {"contracts":29,"deploy":7,"admin":86,"api (integration)":200,"api (unit)":150}`; `Test Files  8 passed (8)`, `Tests  155 passed (155)` — без базы данных (`TEST_DATABASE_ADMIN_URL` модульному проекту не нужен).

- [ ] **Step 6: Типы, линтер, коммит**

Run:

```bash
pnpm --filter @amin/api typecheck && pnpm eslint apps/api/vitest.config.ts apps/api/test/*.spec.ts && pnpm prettier --check apps/api/vitest.config.ts
git add -A apps/api && git commit -m "test(suppliers): the SAMO tests that need no database run with the unit tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: без ошибок.

---

### Task 2: CI — параллельные задачи; документы — отдельный workflow

**Files:**
- Create: `deploy/test/ci-workflows.spec.ts`, `.github/workflows/docs.yml`
- Modify: `.github/workflows/ci.yml` (весь файл), `package.json` (весь файл), `.github/workflows/deploy.yml` (шаг `Still the newest commit of main?`), `eslint.config.js` (`globalIgnores`)

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
b5d9c18f97a435077a1655927427e2b3e4b8f73a .github/workflows/ci.yml
a64331a09e86eddd6812b5805b83bdc50bc3611a package.json
d6c5e7d21580cc3020a1761f517b27e098840208 .github/workflows/deploy.yml
600d170674776e3cea517bb2e907e50edc7024b7 eslint.config.js
EOF
```

Expected: пустой вывод.

- [ ] **Step 2: Написать падающий тест**

Создайте `deploy/test/ci-workflows.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const workflow = (name: string) => readFileSync(join(ROOT, '.github', 'workflows', name), 'utf8');
const ci = workflow('ci.yml');
const scripts = (
  JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }
).scripts;

/** The items of the YAML list under `key:`, one `- 'item'` per line, as the workflows write them. */
function list(text: string, key: string): string[] {
  const match = new RegExp(`^( *)${key}:\\n((?:\\1 +- .*\\n)+)`, 'm').exec(text);
  return (match?.[2] ?? '')
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/^- /, '')
        .replace(/^'(.*)'$/, '$1'),
    )
    .filter(Boolean);
}

/** The jobs of ci.yml: the text of each, by its key. */
function jobs(): Map<string, string> {
  const body = ci.slice(ci.indexOf('\njobs:\n'));
  const parts = body.split(/^ {2}(?=[a-z][a-z0-9-]*:$)/m).slice(1);
  return new Map(parts.map((part) => [part.slice(0, part.indexOf(':')), part]));
}

describe('the workflows of CI', () => {
  it('a push of documents only runs «Docs», not «CI»: the same paths, left out of one, taken by the other', () => {
    const documents = ['**.md', 'docs/**', 'reports/**', 'research_notes/**'];
    expect(list(ci, 'paths-ignore')).toEqual(documents);
    expect(list(workflow('docs.yml'), 'paths')).toEqual(documents);
  });

  it('the deploy treats as documents exactly what CI leaves out', () => {
    expect(workflow('deploy.yml')).toContain(
      "grep -vqE '(\\.md$|^docs/|^reports/|^research_notes/)'",
    );
    expect(list(ci, 'paths-ignore')).toEqual([
      '**.md',
      'docs/**',
      'reports/**',
      'research_notes/**',
    ]);
  });

  it('the deploy waits for the workflow named CI, all of whose jobs must pass', () => {
    expect(ci).toMatch(/^name: CI$/m);
    expect(workflow('deploy.yml')).toMatch(/^ {4}workflows: \[CI\]$/m);
    expect(workflow('deploy.yml')).toContain("github.event.workflow_run.conclusion == 'success'");
  });

  it('a job split in parts runs every part once: the matrix is 1…N for the N of its command', () => {
    const split = [...jobs()].filter(([, text]) => text.includes('matrix.shard'));
    expect(split.map(([name]) => name)).toEqual(['unit', 'integration']);
    for (const [name, text] of split) {
      const counts = new Set([...text.matchAll(/matrix\.shard \}\}\/(\d+)/g)].map((m) => m[1]));
      expect({ name, counts: [...counts] }).toEqual({ name, counts: [expect.any(String)] });
      const n = Number([...counts][0]);
      const shards = /^ +shard: \[([^\]]*)\]$/m.exec(text)?.[1]?.split(',').map(Number);
      expect({ name, shards }).toEqual({
        name,
        shards: Array.from({ length: n }, (_, i) => i + 1),
      });
    }
  });

  it('the unit and the integration jobs together run every test project, each once', () => {
    expect(scripts['test:unit']).toBe("vitest run --project '!api (integration)'");
    expect(scripts['test:integration']).toBe("vitest run --project 'api (integration)'");
    expect(scripts.test).toBe('vitest run');
    expect(jobs().get('unit')).toMatch(/run: pnpm test:unit --shard /);
    expect(jobs().get('integration')).toMatch(/run: pnpm test:integration --shard /);
  });
});
```

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm vitest run --project deploy deploy/test/ci-workflows.spec.ts 2>&1 | grep -E '✓|×|Test Files|Tests '`

Expected: FAIL — `Tests  4 failed | 1 passed (5)`: `expected [] to deeply equal [ '**.md', 'docs/**', …(2) ]` (`paths-ignore` в `ci.yml` нет), `expected '…' to contain 'grep -vqE …'` (шаг выкладки ещё не считает документы), `expected [] to deeply equal [ 'unit', 'integration' ]` (`matrix.shard` нет), `expected undefined to be 'vitest run --project \'!api (integrat…'` (`test:unit` нет); проходит только тест про workflow `CI` у `Deploy`.

- [ ] **Step 4: Команды `test:unit` и `test:integration`**

Замените содержимое `package.json` целиком на:

```json
{
  "name": "amin",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@10.34.3",
  "devEngines": {
    "runtime": {
      "name": "node",
      "version": "24.21.0",
      "onFail": "download"
    }
  },
  "scripts": {
    "build": "pnpm -r build",
    "dev": "pnpm --parallel --filter @amin/api --filter @amin/admin dev",
    "db:up": "docker compose -f compose.dev.yaml up -d --wait",
    "db:down": "docker compose -f compose.dev.yaml down",
    "db:migrate": "pnpm --filter @amin/api build && pnpm --filter @amin/api migrate:local",
    "create-admin": "pnpm --filter @amin/api build && pnpm --filter @amin/api create-admin",
    "db:generate": "pnpm --filter @amin/api db:generate",
    "typecheck": "tsc -p tsconfig.json && pnpm -r --parallel typecheck",
    "lint": "NODE_OPTIONS=--max-old-space-size=4096 eslint .",
    "format": "prettier --write .",
    "format:check": "prettier --check .",
    "test": "vitest run",
    "test:unit": "vitest run --project '!api (integration)'",
    "test:integration": "vitest run --project 'api (integration)'",
    "check": "pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build",
    "e2e": "pnpm --filter @amin/admin e2e"
  },
  "devDependencies": {
    "@eslint/js": "10.0.1",
    "@types/node": "catalog:",
    "eslint": "10.12.0",
    "eslint-config-prettier": "10.1.8",
    "eslint-plugin-react-hooks": "7.1.1",
    "prettier": "3.9.9",
    "typescript": "catalog:",
    "typescript-eslint": "8.71.1",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

- [ ] **Step 5: `CI` — параллельные задачи, без документов**

Замените содержимое `.github/workflows/ci.yml` целиком на:

```yaml
# Every push: all checks, the built server in a real browser, and the images. The checks of
# `pnpm check` run here as parallel jobs, the tests split in parts (stage 9, part 4): the whole
# workflow takes about three minutes, not fifteen. `pnpm check` still runs everything in one command.
name: CI

# Every branch of this repository is checked on push; pull requests come from these branches too,
# so they are not checked a second time. A push that changes documents only is not checked here:
# no tests, and no deploy, which restarts production. The workflow «Docs» checks their formatting.
# The same list is in docs.yml (deploy/test/ci-workflows.spec.ts holds the two together).
on:
  push:
    branches: ['**']
    paths-ignore:
      - '**.md'
      - 'docs/**'
      - 'reports/**'
      - 'research_notes/**'

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  static:
    name: types, lint, format
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      # Version from package.json `packageManager`.
      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24.21.0
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm typecheck
      - run: pnpm lint
      - run: pnpm format:check

  # Every test project but the integration one, in three parts. The runner has two cores and
  # Vitest takes one fewer workers than cores: two are set here, as the files share nothing.
  unit:
    name: unit (${{ matrix.shard }}/3)
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3]
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24.21.0
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm test:unit --shard ${{ matrix.shard }}/3 --maxWorkers 2

  # The integration tests in seven parts. Each part is a job of its own with its own PostgreSQL
  # and its own run database (test/support/global-setup.ts): the parts share nothing. Within a
  # part the files run one at a time, as on a developer's machine.
  integration:
    name: integration (${{ matrix.shard }}/7)
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4, 5, 6, 7]
    services:
      postgres:
        image: postgres:18.6
        env:
          POSTGRES_USER: amin
          POSTGRES_PASSWORD: amin
          POSTGRES_DB: amin
        ports:
          - 55432:5432
        options: >-
          --health-cmd "pg_isready -h 127.0.0.1 -U amin -d amin"
          --health-interval 2s --health-timeout 3s --health-retries 15
    env:
      TEST_DATABASE_ADMIN_URL: postgres://amin:amin@127.0.0.1:55432/postgres
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24.21.0
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm test:integration --shard ${{ matrix.shard }}/7

  e2e:
    name: build, built server in a real browser
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    services:
      postgres:
        image: postgres:18.6
        env:
          POSTGRES_USER: amin
          POSTGRES_PASSWORD: amin
          POSTGRES_DB: amin
        ports:
          - 55432:5432
        options: >-
          --health-cmd "pg_isready -h 127.0.0.1 -U amin -d amin"
          --health-interval 2s --health-timeout 3s --health-retries 15
    env:
      TEST_DATABASE_ADMIN_URL: postgres://amin:amin@127.0.0.1:55432/postgres
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24.21.0
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      # Google Chrome is installed on the GitHub-hosted Ubuntu runner; Playwright uses it.
      - name: Built server in a real browser
        run: bash scripts/e2e-smoke.sh

  images:
    runs-on: ubuntu-24.04
    timeout-minutes: 25
    services:
      postgres:
        image: postgres:18.6
        env:
          POSTGRES_USER: amin
          POSTGRES_PASSWORD: amin
          POSTGRES_DB: amin
        ports:
          - 55432:5432
        options: >-
          --health-cmd "pg_isready -h 127.0.0.1 -U amin -d amin"
          --health-interval 2s --health-timeout 3s --health-retries 15
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: docker/setup-buildx-action@f87e5991a6d7451dcb8d9637bfbc97413f497069 # v4.4.1
      # Built and started here, not pushed: an image that stopped building or starting fails here,
      # before main.
      - name: Application image
        uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0
        with:
          context: .
          load: true
          tags: amin:ci
          cache-from: type=gha,scope=app
          cache-to: type=gha,mode=max,scope=app
      - name: The image migrates and serves
        run: |
          url=postgres://amin:amin@127.0.0.1:55432/amin
          docker run --rm --network host -e DATABASE_URL="$url" amin:ci node dist/migrate.js
          docker run -d --name web --network host -e DATABASE_URL="$url" -e PORT=3300 amin:ci
          ready=false
          for _ in $(seq 1 60); do
            curl -sf http://127.0.0.1:3300/api/health/ready && { ready=true; break; }
            sleep 1
          done
          # A container that does not become ready or serve the page shows its log before failing.
          [ "$ready" = true ] || { echo "::error::the image did not become ready in 60 s"; docker logs web; exit 1; }
          curl -sf -o /dev/null http://127.0.0.1:3300/managers || { docker logs web; exit 1; }
          docker stop -t 20 web
          test "$(docker inspect web --format '{{.State.ExitCode}}')" = 0
      - name: Caddy image
        uses: docker/build-push-action@c3c9e263c25d99ce0380d002d59b67737d91b0dc # v7.4.0
        with:
          context: deploy
          file: deploy/caddy.Dockerfile
          load: true
          tags: amin-caddy:ci
          cache-from: type=gha,scope=caddy
          cache-to: type=gha,mode=max,scope=caddy
      # As deploy.sh checks it on the server: a broken Caddyfile fails here, before main.
      - name: The Caddyfile is valid
        run: |
          docker run --rm -e DOMAIN=example.com -v "$PWD/deploy/caddy:/etc/caddy:ro" amin-caddy:ci \
            caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

- [ ] **Step 6: `Docs` — формат документов при push только с документами**

Создайте `.github/workflows/docs.yml`:

```yaml
# A push that changes documents: their formatting, as `pnpm format:check` checks it in CI. The
# workflow «CI» leaves out a push of documents only (no tests, no deploy), so without this one an
# unformatted Markdown file would first fail the next push of code. A push of code and documents
# runs both. The same list is in ci.yml (deploy/test/ci-workflows.spec.ts holds the two together).
name: Docs

on:
  push:
    branches: ['**']
    paths:
      - '**.md'
      - 'docs/**'
      - 'reports/**'
      - 'research_notes/**'

permissions:
  contents: read

concurrency:
  group: docs-${{ github.ref }}
  cancel-in-progress: true

jobs:
  format:
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: pnpm/action-setup@ea17c68df8912ef543352723c149a84f56e3d413 # v6.1.0
      - uses: actions/setup-node@820762786026740c76f36085b0efc47a31fe5020 # v7.0.0
        with:
          node-version: 24.21.0
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm format:check
```

- [ ] **Step 7: Выкладка не теряет код из-за документов; документы вне ESLint**

В `.github/workflows/deploy.yml` замените шаг `Still the newest commit of main?` вместе с комментарием над ним (от строки `# Re-running an old Deploy run…` до строки перед `- name: Image names`) на:

```yaml
      # Re-running an old Deploy run must not put an old release back: only the commit main points
      # to now is deployed — or a commit followed in main by changes to documents only, which start
      # no CI (ci.yml paths-ignore): its code is still the newest code of main.
      - name: Still the newest commit of main?
        id: current
        env:
          TOKEN: ${{ github.token }}
          GH_TOKEN: ${{ github.token }}
        run: |
          set -o pipefail
          main=$(git ls-remote "https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY" refs/heads/main | cut -f1)
          [ -n "$main" ] || { echo "::error::cannot read the head of main"; exit 1; }
          current=false
          if [ "$main" = "$SHA" ]; then
            current=true
          else
            # "-" when main does not descend from this commit or the compare lists 300 files or more.
            changed=$(gh api "repos/$GITHUB_REPOSITORY/compare/$SHA...$main" \
              --jq 'if .status == "ahead" and (.files | length) < 300 then .files[].filename else "-" end')
            if [ -n "$changed" ] && ! grep -vqE '(\.md$|^docs/|^reports/|^research_notes/)' <<<"$changed"; then
              current=true
            fi
          fi
          if [ "$current" = true ]; then
            echo "current=true" >> "$GITHUB_OUTPUT"
          else
            echo "::notice::$SHA is no longer the newest code of main ($main): not deployed"
            echo "current=false" >> "$GITHUB_OUTPUT"
          fi

```

Права задачи `publish` (`contents: read`) достаточны для `gh api …/compare`.

В `eslint.config.js` в `globalIgnores([…])` после строки `'.playwright-mcp/',` добавьте:

```js
    // Documents: CI does not run on a push that changes only these (ci.yml paths-ignore); Prettier
    // leaves them out too (.prettierignore). A script kept there is a note, not code of the project.
    'docs/',
    'reports/',
    'research_notes/',
```

Проверка условия «только документы» (в `bash`, не `zsh`): вход `README.md`, `docs/a/b.ts`, `reports/x` → документы (`current=true`); `a.md` и `apps/api/src/x.ts` → код (`false`); `-` → `false`.

- [ ] **Step 8: Тест проходит; части покрывают всё**

Run:

```bash
pnpm vitest run --project deploy 2>&1 | grep -E 'Test Files|Tests '
for p in "!api (integration)" "api (integration)"; do pnpm -s vitest list --project "$p" --filesOnly --json 2>/dev/null | node -e 'const a=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(a.length)'; done
```

Expected: `Test Files  8 passed (8)`, `Tests  59 passed (59)`; затем `273` и `200` — вместе 473 файла, все файлы `pnpm test` (472 + новый `ci-workflows.spec.ts`).

- [ ] **Step 9: Типы, линтер, формат, коммит**

Run:

```bash
pnpm typecheck && pnpm lint && pnpm prettier --check package.json .github eslint.config.js deploy/test/ci-workflows.spec.ts
git add -A package.json .github eslint.config.js deploy/test/ci-workflows.spec.ts && git commit -m "ci: the checks run as parallel jobs, the tests split in parts, and a push of documents only runs no tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: без ошибок.

---

### Task 3: Документы, полная проверка, замер на GitHub

**Files:**
- Modify: `README.md` (два абзаца), `docs/superpowers/plans/2026-11-12-stage-9/README.md` (строка части 4 и итоги)

- [ ] **Step 1: README**

В `README.md` замените абзац о тестах

```text
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).
```

на

```text
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение или свою базу. `apps/api/test/*.spec.ts` (без `int-`) — тоже модульные: базе не нужны, ходят в поддельный сервер SAMO на свободном порту. `pnpm test` гоняет всё; `pnpm test:unit` — все проекты, кроме интеграционного, `pnpm test:integration` — только его (нужен PostgreSQL: `pnpm db:up`); оба принимают ключи Vitest (`--shard 1/7`). Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).
```

и в абзаце «**Выкладка**» начало

```text
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки).
```

на

```text
- **Выкладка**: каждый push, который меняет не только документы, запускает CI — проверки `pnpm check` параллельными задачами: типы, линтер и формат; модульные тесты в трёх частях; интеграционные в семи частях, у каждой свой PostgreSQL в сервис-контейнере; сборка и `scripts/e2e-smoke.sh` (Chrome раннера); сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). Весь CI — около трёх минут. Push, где менялись только документы (`*.md`, `docs/`, `reports/`, `research_notes/`), CI не запускает — ни тестов, ни выкладки; их формат проверяет workflow «Docs».
```

и в том же абзаце замените условие выкладки

```text
выполняется, только если этот коммит всё ещё последний в `main`
```

на

```text
выполняется, только если код этого коммита всё ещё самый новый в `main`: сам коммит — последний, либо после него в `main` только документы (`*.md`, `docs/`, `reports/`, `research_notes/`), которые CI не запускают
```

и в конце абзаца (первая выкладка после настройки сервера) `(выкладывает, если его коммит всё ещё последний в `main`)` на `(выкладывает, если код его коммита всё ещё самый новый в `main`)`.

Run: `pnpm prettier --check README.md`

Expected: без ошибок.

- [ ] **Step 2: Карта этапа**

В `docs/superpowers/plans/2026-11-12-stage-9/README.md` в таблицу «Части» после строки части 3 добавьте:

```text
| 4 | `04-fast-ci.md` | Быстрый CI: проверки параллельными задачами, модульные тесты в 3 частях, интеграционные в 7 частях со своей базой у каждой, тесты SAMO без базы — в модульные, push только с документами не запускает ни тестов, ни выкладки (формат — workflow «Docs») | `stage-9-part-4` |
```

- [ ] **Step 3: Полная проверка — один раз**

Run: `pnpm check 2>&1 | tail -15` (база для интеграционных: `pnpm db:up`).

Expected: типы, линтер, формат чисты; `Test Files  473 passed (473)`, `Tests  4750 passed (4750)` (на машине разработчика часть тестов может быть пропущена — те же, что в `main`); сборка без ошибок.

- [ ] **Step 4: Коммит и push ветки (не `main`)**

Run:

```bash
git add README.md docs/superpowers/plans/2026-11-12-stage-9 && git commit -m "docs: the fast CI of stage 9 part 4

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -u origin stage-9-part-4
```

- [ ] **Step 5: Замер — два зелёных прогона подряд не дольше 4:00**

Run: `gh run list --branch stage-9-part-4 --workflow CI`, затем `gh run view <id> --json status` (опросом) и `gh run view <id> --json jobs,createdAt,updatedAt`.

Expected: оба прогона зелёные, от `createdAt` до `updatedAt` — не дольше 4:00. Второй прогон — `gh run rerun <id>` первого (тот же коммит). Правки настройки по замерам — коммитом в ветку и той же правкой в этот текст; таблица времён — в «Итог».

## Итог

Применено один раз в ветке `stage-9-part-4` (Opus 5.5, 2026-11-17). Коммиты: `e8d5a57` (задача 1), `2e11f56` (задача 2), `77e4923` (задача 3, документы), затем этот итог.

**Замеры на GitHub.** Прогон `CI` 44058448856: попытка 1 — на коммит `77e4923`, попытка 2 — `gh run rerun` того же коммита. Оба зелёные; правок настройки CI по замерам не понадобилось.

| Задача | Попытка 1, с | Попытка 2, с |
| --- | --- | --- |
| `types, lint, format` | 139 | 129 |
| `unit (1/3)` | 144 | 97 |
| `unit (2/3)` | 103 | 147 |
| `unit (3/3)` | 86 | 99 |
| `integration (1/7)` | 136 | 153 |
| `integration (2/7)` | 165 | 160 |
| `integration (3/7)` | 123 | 144 |
| `integration (4/7)` | 118 | 120 |
| `integration (5/7)` | 118 | 135 |
| `integration (6/7)` | 120 | 116 |
| `integration (7/7)` | 102 | 102 |
| `build, built server in a real browser` | 102 | 93 |
| `images` | 183 | 63 |
| **Весь workflow** (от создания до конца) | **3:05** (09:45:13–09:48:18) | **2:46** (09:49:19–09:52:05) |
| Сумма времени задач (минуты раннера) | 1 639 с ≈ 27,3 мин | 1 558 с ≈ 26,0 мин |

До части (прогон 43463085932): весь workflow 14:55; `check` 892 с + `images` 153 с = 1 045 с ≈ 17,4 мин раннера. Теперь прогон быстрее в 5 раз, но тратит ~1,5× минут раннера (13 задач, у каждой ~20–35 с подготовки; с округлением каждой задачи до минуты — 33 и 32 оплачиваемые минуты против 18).

**Файлы и тесты по задачам прогона** (обе попытки одинаково): `unit` — 91 + 91 + 91 = 273 файла, 1 026 + 1 076 + 691 = 2 793 теста; `integration` — 29 + 29 + 29 + 29 + 28 + 28 + 28 = 200 файлов, 245 + 229 + 305 + 291 + 348 + 298 + 240 = 1 956 тестов. Всего 473 файла и 4 749 тестов — строка «Стало» таблицы «Было / стало», ни одного пропущенного. `e2e-smoke`: миграций 53, 4 сценария браузера прошли, ошибок в журнале 0. Workflow `Docs` (44058448921) — зелёный, 1:02.

**Полная проверка на машине разработчика** (`pnpm check`, один раз): типы, линтер, формат чисты; тесты — `1 failed | 4748 passed (4749)`, 473 файла: упал `src/suppliers/samo/samo-prices.spec.ts > a large answer > is read within a few tens of milliseconds` (1 094 мс) — замер времени разбора на 8-ГБ Mac под нагрузкой всего прогона; файл частью не менялся, отдельно проходит три раза из трёх (62 из 62), на CI проходит в обеих попытках. `pnpm check` остановился на тестах, поэтому `pnpm build` запущен отдельно — без ошибок.

**Отклонения от текста плана при применении** (текст выше уже исправлен под код):

1. Задача 1, шаг 5: порядок проектов в выводе `vitest list` — `api (integration)` перед `api (unit)`.
2. Задача 2, шаг 2: в тесте `?.[1]?.split` вместо `?.[1].split` (`tsc`: `Object is possibly 'undefined'`), и форма, которую дал `prettier`.
3. Задача 3: коммит документов и push сделаны, пока шёл `pnpm check` (замер на GitHub не нагружает машину); итог проверки — выше.

**Push только с документами:** этот итог — коммит только в `docs/`; запускает `Docs` и не запускает `CI` (проверено после push, см. отчёт части в карте этапа).
