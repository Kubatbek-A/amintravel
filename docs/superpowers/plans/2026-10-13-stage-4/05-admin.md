# Этап 4, часть 5. Админка: трассировка, заявки, AI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа после переноса — `main` 4596412** (часть 4 слита, с исправлениями итоговой проверки da46e0d; ветка перенесена `git rebase` без конфликтов, `db:check` — без замечаний). **База написания — ветка части 4 `stage-4-part-4`, коммит `dea3029` (части 1–3 в `main` 3fccb3c, часть 4 — на итоговой проверке).** План написан по `dea3029` и один раз применён к рабочей ветке `stage-4-part-5` от `dea3029` (`PROCESS.md`, шаг 1); после слияния части 4 координатор переносит ветку на новый `main` (`git rebase`) — часть 5 меняет базу данных (миграция `0026`), часть 4 — тоже (`0025`), поэтому порядок миграций сохраняется: `0026` идёт после `0025`.

**Goal:** Менеджеры и администратор видят работу AI в админке. У каждого ответа AI в «Диалогах» открывается его ход — проходы, модель, токены, время, стоимость, вызовы инструментов с входом и выходом; заметки системы о смене режима стоят в переписке по центру, без статуса и «Ответить»; пометка «ждёт менеджера» объясняет свою причину. Новый раздел «Заявки» (у всех менеджеров) — очередь заявок с ценой при подборе и при перепроверке и карточка: статус с комментарием, номер у поставщика, комиссия, заметка, история — где теперь видна и смена комиссии. Новый раздел «AI» (только `admin`) — промпты с версиями и откатом, модели с ценами и настройки AI, расход за сегодня и по дням; администратор видит оповещение, когда AI перестал отвечать сам (нет ключа, исчерпан дневной предел). В «Настройках» меняются все настройки этапа 4 (переключатель, выбор, часы работы, тексты). О новой заявке и о передаче диалога менеджеру админка сообщает звуком и уведомлением браузера. Сбои ходов и инструментов AI — во вкладке «AI» раздела «Ошибки». Ни один шаг не обращается к OpenAI, поставщикам, WAHA или серверу.

**Architecture:** Backend (`apps/api`): `GET /api/messages/:id/trace` (`AiTraces`, менеджер и администратор); `PromptsAdmin` и `PromptsController` (`GET /api/prompts`, история версий страницами без текстов, одна версия с текстом, `POST …/versions`, `POST …/activate` — под `underAdminAccessLock`, только `admin`); `AiUsage` и `UsageController` (`GET /api/usage`, `GET /api/usage/today`, только `admin`); `AiFailures` (`GET /api/errors/ai`, только `admin`); история полей заявки в `LeadsStore.update` (`lead-changes.ts`). Рукописная миграция `0026_after_lead_prompt` — вторая версия промпта `service.after_lead`. Контракты: `ai-trace.ts`, `prompts.ts`, `ai-usage.ts`. Админка (`apps/admin`): тексты частей — `ru.ts` и новые `ru-leads.ts`, `ru-ai.ts`; поля новых видов настроек (`edit-setting-dialog.tsx`); `AiTracePanel` и заметка системы в `message-item.tsx`; страницы `leads-page.tsx`, `lead-page.tsx`, `ai-page.tsx` (вкладки `ai/prompts-tab.tsx`, `ai/models-tab.tsx`, `ai/usage-tab.tsx`) — отдельные файлы сборки (`lazySection`); `AiAlerts` над страницами (администратор); звук `realtime/sound.ts` и события `lead.*`, `conversation.handoff` в `use-realtime.ts`; вкладка «AI» в «Ошибках».

**Tech Stack:** то же, что в частях 1–4 (Node.js 24, TypeScript 6, NestJS 12, zod 4.6, Drizzle 0.45, drizzle-kit 0.31, PostgreSQL 18, React 19, Mantine 9, TanStack Query 5, Vitest 5, happy-dom, Playwright). Новых зависимостей нет; звук — Web Audio браузера, без файла.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 («Работа AI», «Продажа», «Управление», «Настройки»), 7 («Ход AI», п. 5; «Передача менеджеру»), 9 («Админка»: разделы, роли, уведомления, HTTP API, WebSocket), 12, 15. Карта этапа: `docs/superpowers/plans/2026-10-13-stage-4/README.md` — разделы 3 («Трассировка», «Хранение трассировки», «Промпты», «Расход», «Ключ OpenAI», «Системные сообщения»), 4 (часть 5), 5 (переносы этапа 3 для части 5), 6, 7 (ответы владельца 4, 6, 7), «Переносы из части 1–4». Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `dea3029`: файл, который план заменяет целиком, — это файл `dea3029` (или предыдущей задачи плана) с правками плана; код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к рабочей ветке `stage-4-part-5` от `dea3029` задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, команды — как написаны), коммит на задачу; строки `Tests`, `Test Files`, описания падений и вывод drizzle-kit ниже — из этого прогона. Отступления прогона — исправлены в тексте плана, файлы записаны из плана заново (`apply-step.mjs` того же шага), числа ниже — после правок: (1) задача 2, `pnpm lint`: `no-useless-assignment` не видит использования константы в единственном декораторе параметра — `IdSchema` в `ai-trace.controller.ts` экспортирована; `no-unnecessary-type-assertion` — убрано приведение `promptVersions`; (2) задача 3: первый `pnpm check` уронил `ai-tables.int-spec.ts` (тест «первая версия каждого промпта» — у `service.after_lead` теперь вторая): файл вошёл в задачу 3 (шаг 1) с новым ожиданием; строка «тесты падают» задачи 3 снята до этого; (3) задача 4: PostgreSQL сортирует `gpt-6.1-sol` раньше `gpt-6-luna` (как текст) — порядок в тесте и комментарий контракта; `daysBetween` уже экспортирует `search.ts` — `ai-usage.ts` берёт его (+1 за оба конца); (4) задача 5: подсказка «Часы работы» называет «Срок ответа после заявки» — строка настройки в тесте ищется по началу имени; `pnpm lint` (`no-base-to-string`) — `init.body as string` вместо `String(init.body)` в тестах задач 5, 7, 8 (в 7 и 8 — до их прогона). Ложные падения полного `pnpm check` на медленной машине (тесты прошли отдельным запуском, затем `pnpm build` — код 0): задача 1 — `conversation-scroll.spec.tsx`, `samo-prices.spec.ts › a large answer`, `waha-pipeline.int-spec.ts` (`3 failed | 2671 passed (2674)`; отдельно — `Tests  63 passed (63)`); задача 2 — `cleanup.int-spec.ts › runs through the queue` (`1 failed | 2677 passed (2678)`; отдельно — `3 passed`); задача 8 — `manager-actions.spec.tsx`, `settings-ai.spec.tsx` (время поиска элементов), `cleanup.int-spec.ts`, `samo-prices.spec.ts` (`4 failed | 2707 passed (2711)`; отдельно — `Tests  76 passed (76)`). В таблице ниже — числа полного прогона без падений. SQL `0026` — рукописный (`drizzle-kit generate --custom`), `db:check` — без замечаний. Всё остальное прошло с первого применения. Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи, весь набор — в `pnpm check` каждой задачи. До части — `Tests  2671 passed (2671)` и `Test Files  235 passed (235)` (`dea3029`; в полном прогоне на медленной машине часть тестов админки падает по времени — см. «Сколько тестов»), последняя миграция `0025_ai_turn_trigger`.

**Решения части** (направление — карта этапа и задание координатора; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | десять задач: история заявки; трассировка (API); промпты (API) и миграция 0026; расход и сбои AI (API); тексты и поля настроек; «Диалоги»; «Заявки»; «AI»; звук, уведомления, «Ошибки», e2e; документы | — |
| Доступ | трассировка и заявки — `manager` и `admin` (карта, раздел 6; заявки видят все — ответ владельца 4); промпты, модели, настройки AI, расход, сбои AI — только `admin` (как `GET /api/models`); меню и `RequireRole` админки повторяют это, сервер отказывает сам | контроллеры, `app.tsx`, `app-layout.tsx` |
| Трассировка | по ответу — его проход (`ai_runs.reply_message_id`), затем все проходы того же хода, последние 10, и их вызовы инструментов (не больше 200) — три запроса по индексам; вход и выход инструментов — ровно то, что хранится в `tool_calls` (то, что видела модель: без `raw`/`request` поставщика, без телефона); `running` с кончившимся ходом или истёкшей арендой — `interrupted`; вызовы старше 90 дней — пометка «удалены»; 404 для сообщения без прохода | `ai-trace.ts` |
| Промпты | список ключей с действующей версией; история — страницами по 20 **без текстов** (перенос части 1); текст версии — отдельным запросом; запись — `underAdminAccessLock` + блокировка ключа, автор — `created_by`, журнал без текста; кеш процесса сбрасывается, worker читает новую версию не позже 30 с | `prompts-admin.ts`, `prompts-store.ts` |
| Миграция | **`0026_after_lead_prompt`** (номер — от координатора), рукописная: вторая версия `service.after_lead` («срок … из reply_promise в ответе create_lead», перенос части 3), только если текст никто не правил. Таблиц и столбцов нет | `0026_after_lead_prompt.sql` |
| История заявки | смена комиссии, номера у поставщика, заметки — отдельная запись `lead_events` с текстом изменений (без текста заметки), после записи статуса и комментария; без миграции (перенос части 3) | `lead-changes.ts`, `leads-store.ts` |
| Расход | по дням Бишкека и моделям за `from`–`to` (по умолчанию 30 дней, не больше 92) по индексу времени; «сегодня» — потрачено против предела, AI включён ли, сколько диалогов ждут менеджера с `ai_no_key`/`ai_budget` | `ai-usage.ts` |
| Оповещение администратору | перенос части 4: над каждой страницей у `admin` — «нет ключа модели» и «дневной предел исчерпан» с числом ждущих диалогов; `GET /api/usage/today` раз в 5 минут и после обрыва связи (`resync`), не на каждое сообщение | `ai-alerts.tsx` |
| Сбои AI | вкладка «AI» в «Ошибках»: проходы `failed` и вызовы инструментов с ошибкой за 30 дней, страницами; клиент — по имени, **не по номеру**; счётчика на вкладке нет (сводка не меняется — старые тесты и кеш админки не ломаются) | `ai-failures.ts`, `ai-failures-tab.tsx` |
| Звук | Web Audio, две ноты, не чаще раза в 2 с, только после первого щелчка или клавиши в админке (контекст создаётся в обработчике жеста); о новой заявке и о передаче (кроме передачи из-за заявки) — у всех менеджеров, вкладка открыта или нет; уведомление браузера — только вкладке в фоне, без имени и текста; сообщение клиента — без звука (m6 этапа 3: сверка приносит старые сообщения пачкой, их уведомления схлопываются по диалогу); переключатель в шапке, `localStorage` | `sound.ts`, `use-realtime.ts`, `app-layout.tsx` |
| Настройки | поля `switch`, `choice` (`NativeSelect`), `workHours` (флажки `WEEKDAYS`, `ЧЧ:ММ`), `texts`; проверка — схемой настройки; «Поле для изменения появится позже» убрано; те же настройки групп «AI» и «Темп ответа» — и в разделе «AI» | `edit-setting-dialog.tsx`, `models-tab.tsx` |
| Тексты | все тексты части — в задаче 5: `ru.ts` заменяется один раз, новые разделы — в `ru-leads.ts` и `ru-ai.ts` | `apps/admin/src/i18n/` |
| Сборка | «Заявки», карточка заявки и «AI» — отдельные файлы (`lazySection`); в основном файле — только оповещение администратора, звук и ключи кеша | `app.tsx` |

**Вопросы владельцу:** нет. Решения 1–12 карты действуют (заявки видят и слышат все менеджеры, трассировка 90 дней, дневной предел $5); Crystal Bay включён решением 2026-10-13 — часть 5 его не касается (трассировка и заявки показывают поставщика из предложения).

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2676 passed (2676)` и `Test Files  235 passed (235)` (`main` 4596412; прогон плана шёл от `dea3029` — 2671, числа ниже пересчитаны на `main`: +5, и +1 за каждый из двух тестов построчной проверки). Числа — из прогона плана:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 2679 и 236 |
| 2 | 2683 и 237 |
| 3 | 2691 и 238 |
| 4 | 2697 и 239 |
| 5 | 2704 и 240 |
| 6 | 2707 и 241 |
| 7 | 2712 и 242 |
| 8 | 2718 и 243 |
| 9 | 2723 и 245 |
| 10 | 2723 и 245 |

**Часть готова, когда** задачи 1–10 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, `pnpm --filter @amin/api db:check` — без замечаний, `pnpm build && bash scripts/e2e-smoke.sh` — все строки как ожидаются (`e2e exit: 0 4 passed`). Выкладка не меняется: новых переменных и сервисов нет; миграция `0026` применяется при выкладке как обычно.

## Global Constraints

Правила этапов 1–3 и частей 1–4 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Админка не показывает ключи и токены, `offers.raw`/`offers.request`, внешние id поставщика; полный номер клиента — только в «Заявках»; трассировка и сбои AI — без номера (тесты).
2. **Вход и выход инструментов** в трассировке — только то, что уже хранится (`tool_calls`, 90 дней), с доступом по роли.
3. **Журналы — без текстов** промптов, имён и телефонов: только id, ключи, номера версий, коды и числа.
4. **Тесты не обращаются к OpenAI, WAHA и Kompas** и к сети наружу; `.env`, `/opt/amin/.env` и `connections.md` не читаются.
5. **Списки ограничены** и идут страницами по индексам (заявки — 50, версии промптов — 20, сбои AI — 50, трассировка — 10 проходов и 200 вызовов, расход — до 92 дней).
6. **Одна миграция `0026`**; номер не меняется без координатора.

## Review Focus

1. **Доступ** (Task 2, 3, 4, 8): `is for administrators only` (промпты, расход, сбои AI), `gives any manager every pass of the turn…`, `is in the menu of an administrator only`.
2. **Личные данные** (Task 2, 4): трассировка и сбои AI без номера клиента (`not.toContain('996555123456')`); журнал промптов без текста.
3. **Промпты и миграция 0026** (Task 3): `adds a version written by the administrator and goes back…`, `refuses an administrator who lost the role on the way`, `leaves the text after a lead as an administrator had made it before migration 0026`.
4. **Деньги** (Task 1, 4): `writes every change of the commission…`, `sums the passes by Bishkek day and model…` (граница суток по Бишкеку), `tells today against the daily limit…`.
5. **Звук и уведомления** (Task 9): `chimes and tells a tab in the background…` (одна мелодия на заявку и передачу), `keeps quiet once the sound is off…`.
6. **Скорость:** запросы трассировки, расхода и сбоев — по индексам и с пределами; разделы — отдельные файлы сборки (`pnpm build`: размер основного файла — в задаче 10).

---
### Task 1: История заявки: комиссия, номер у поставщика, заметка

Перенос части 3: изменения `commissionAmount`, `supplierBookingRef` и `note` не попадали в историю заявки, а комиссия — деньги, и её смена должна оставлять след. Без миграции: `PATCH /api/leads/:id` в той же транзакции пишет ещё одну запись `lead_events` — после записи статуса и комментария, со статусом заявки на обеих сторонах и строками о том, что изменилось (`Комиссия: 100 → 99,99`, `Номер у поставщика: не задан → K-1`, `Заметка изменена`). Текст заметки в историю не копируется — его показывает карточка. Запись объявляется админке тем же триггером, что комментарий (`lead.updated`, миграция 0024).

**Files:**
- Create: `apps/api/src/leads/lead-changes.ts`
- Modify: `apps/api/src/leads/leads-store.ts` (весь файл)
- Test: `apps/api/src/leads/lead-changes.spec.ts` (новый), `apps/api/test/leads-api.int-spec.ts` (весь файл: две записи истории в прежнем тесте, новый тест полей)

**Interfaces:**
- Produces: `LeadFields`, `fieldChangesText(before, after)` (`apps/api/src/leads/lead-changes.ts`).

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 4596412 (часть 4 слита): иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
7e77e40611370b38f561854d616416d3b9d55646 apps/api/src/leads/leads-store.ts
815448ee402cff8f9d3bbf4c1a55a4062cb68122 apps/api/test/leads-api.int-spec.ts
8dcc7b09800e59a217cfc8b25266b70c493ab6e7 packages/contracts/src/index.ts
1277e145096d05943971235df80bca800694cf8b apps/api/src/ai/ai-admin.module.ts
b790c4dd99e9c5a9fb8797912dc8e43fc1071222 apps/api/src/ai/prompts-store.ts
63856a14096c169cd0923cfb2f059a13f1656642 apps/api/test/prompts-store.int-spec.ts
23d6ae5f28722e549a0a672ea68e5d3f908c6ad9 apps/api/test/migrate.int-spec.ts
9cc084db19fdcece065ea9eee9fc622953043fc7 apps/api/src/error-log/error-log.controller.ts
39cb92c726471c058f9ebce02e7733e5dd7e6849 apps/api/src/error-log/error-log.module.ts
68752bf28ed26eb5b185929f378e2f3c967b27cf apps/admin/src/i18n/ru.ts
22a07563dab8eca1a04d50f9a5852552414e2ade apps/admin/src/settings/setting-text.ts
9c76f833318e2e721747706d05fb703e10b08ae0 apps/admin/src/settings/setting-text.spec.ts
0a79b71072b5adac832e8c4d73062a3aab480b36 apps/admin/src/settings/edit-setting-dialog.tsx
a4239eb134de8a8fbf7bcbc2820919e443a7c31d apps/admin/src/pages/settings-page.tsx
9a0392013b2f5e507868adb4ac1a4715f20297ba apps/admin/src/pages/settings-ai.spec.tsx
b86dfc1c5a84f738acb08fb0e7f9cb57d3d29c27 apps/admin/src/pages/conversation-page.tsx
5b62a30f28e245834f16bf8318818be9e87921b9 apps/admin/src/conversations/message-item.tsx
087d59355bc3796e7827e55435822b4193544676 apps/admin/src/app.tsx
4f64b1325a2e319d17842fe91933e59108bb7696 apps/admin/src/layout/app-layout.tsx
162a29288a49eee4dc10b3611306b63696c6a0eb apps/admin/src/realtime/use-realtime.ts
83165b0ddfd8d1d5312a5ff6b16d40a3f6589bda apps/admin/src/pages/errors-page.tsx
3c31dd346851623f3e3f03f891369dae22888b02 apps/admin/src/api/error-log.ts
40deb5f2fb6b99c694866af3890e0b5ec27dbf9f apps/admin/src/error-log/use-error-log.ts
5bbdfd642511280754552d0df5240e7cdee02f0f apps/admin/e2e/sign-in.e2e.ts
adfce4a98573fae1fe908487720d88f7ef756359 scripts/e2e-smoke.sh
996d2ae18d47b1061bbccef4a36096634e7b351a README.md
b67d488e47a33ffd9e722e32b62c249cbb7eae8d docs/superpowers/plans/2026-10-13-stage-4/README.md
13e412dfb0531d3c28dbce57f59ada4933b5df33 apps/api/test/ai-tables.int-spec.ts
3fd5863b3add12d1c4f487f17bd0fb9a47e7cc7c apps/api/src/conversations/conversation-modes.ts
995e004d98c404366d66abb747b1027c80d0dba7 apps/api/test/conversation-modes.int-spec.ts
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/src/leads/lead-changes.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { fieldChangesText } from './lead-changes.js';

const EMPTY = { supplierBookingRef: null, commissionAmount: null, note: null };

describe('the entry of the history a change of the fields of a lead makes', () => {
  it('tells each changed field in a line of its own, the note without its text', () => {
    expect(
      fieldChangesText(EMPTY, { commissionAmount: 1234.5, supplierBookingRef: 'K-1', note: 'x' }),
    ).toBe('Комиссия: не задана → 1234,5\nНомер у поставщика: не задан → K-1\nЗаметка добавлена');
    expect(
      fieldChangesText(
        { supplierBookingRef: 'K-1', commissionAmount: 0.5, note: 'старая' },
        { commissionAmount: null, supplierBookingRef: null, note: 'новая' },
      ),
    ).toBe('Комиссия: 0,5 → не задана\nНомер у поставщика: K-1 → не задан\nЗаметка изменена');
    expect(fieldChangesText({ ...EMPTY, note: 'старая' }, { note: null })).toBe('Заметка удалена');
  });

  it('is null when no field changes', () => {
    expect(fieldChangesText(EMPTY, {})).toBeNull();
    expect(
      fieldChangesText(
        { supplierBookingRef: 'K-1', commissionAmount: 10, note: null },
        { supplierBookingRef: 'K-1', commissionAmount: 10, note: null },
      ),
    ).toBeNull();
  });
});
```

Замените содержимое `apps/api/test/leads-api.int-spec.ts` целиком на:

```ts
import { randomBytes, randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  LEADS_PAGE_SIZE,
  LeadDetailsSchema,
  LeadsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { leadEvents, leads, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** Later than anything other files store: this file's leads head the queue. */
const FUTURE = Date.parse('2099-01-01T00:00:00Z');
const MINUTE = 60_000;

/** `GET /api/leads`, `GET /api/leads/:id`, `PATCH /api/leads/:id` (stage 4, part 3). */
describe('the leads of the admin panel', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompasId: string;
  let manager: SignedInManager;

  const call = (
    method: 'GET' | 'PATCH',
    url: string,
    options: { as?: SignedInManager | null; body?: unknown } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body as object }),
    });
  /** `count` leads of one conversation, the newest first in the queue, from `at` back. */
  const newLeads = async (count: number, at = FUTURE) => {
    const conversation = await fixtures.conversation({ phone: '996555123456' });
    const offerIds = await fixtures.offers(kompasId, count);
    const ids: string[] = [];
    for (const [index, offerId] of offerIds.entries()) {
      ids.push(
        await fixtures.lead(conversation, offerId, {
          createdAt: new Date(at - index * MINUTE),
          customerName: `Клиент ${index + 1}`,
        }),
      );
    }
    return { conversation, ids };
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-leads-api-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('needs a session', async () => {
    expect((await call('GET', '/leads', { as: null })).statusCode).toBe(401);
    expect((await call('GET', `/leads/${randomUUID()}`, { as: null })).statusCode).toBe(401);
  });

  it('gives every manager the queue, newest first, page by page, all or of one status', async () => {
    const { ids } = await newLeads(LEADS_PAGE_SIZE + 2);
    await db.update(leads).set({ status: 'booked' }).where(eq(leads.id, ids[1]!));

    const first = LeadsResponseSchema.parse((await call('GET', '/leads')).json());
    const second = LeadsResponseSchema.parse(
      (await call('GET', `/leads?before=${first.nextBefore}`)).json(),
    );
    const booked = LeadsResponseSchema.parse((await call('GET', '/leads?status=booked')).json());

    expect(first.leads.map((lead) => lead.id)).toEqual(ids.slice(0, LEADS_PAGE_SIZE));
    expect(second.leads.map((lead) => lead.id).slice(0, 2)).toEqual(ids.slice(LEADS_PAGE_SIZE));
    expect(booked.leads[0]).toMatchObject({ id: ids[1], status: 'booked' });
    expect(booked.leads.every((lead) => lead.status === 'booked')).toBe(true);
    expect(first.leads[0]).toMatchObject({
      source: 'ai',
      status: 'new',
      customerName: 'Клиент 1',
      phone: '996555123456',
      hotel: 'Hotel 1',
      resort: 'Кемер',
      checkIn: '2026-11-03',
      nights: 7,
      priceAtSearch: 1_000,
      priceAtRecheck: 1_000,
      recheckStatus: 'same',
      currency: 'USD',
      assignedManager: null,
    });
    expect((await call('GET', '/leads?status=lost')).statusCode).toBe(400);
  });

  it('shows the card of a lead with its offer and its history', async () => {
    const { conversation, ids } = await newLeads(1);
    await db.insert(leadEvents).values({ leadId: ids[0]!, toStatus: 'new' });

    const res = await call('GET', `/leads/${ids[0]!.toUpperCase()}`);

    expect(res.statusCode).toBe(200);
    const card = LeadDetailsSchema.parse(res.json());
    expect(card).toMatchObject({
      id: ids[0],
      conversationId: conversation.id,
      offer: { hotel: 'Hotel 1', supplier: 'kompas', price: 1_000, currency: 'USD' },
      supplierBookingRef: null,
      commissionAmount: null,
      note: null,
      events: [{ manager: null, fromStatus: null, toStatus: 'new', comment: null }],
    });
    expect(JSON.stringify(card)).not.toMatch(/"(raw|request|externalOfferId)"/);
    expect((await call('GET', `/leads/${randomUUID()}`)).statusCode).toBe(404);
    expect((await call('GET', '/leads/not-a-lead')).statusCode).toBe(400);
  });

  it("changes a lead, writes the status and the comment in its history, and makes it the manager's", async () => {
    const { ids } = await newLeads(1);
    const id = ids[0]!;
    const other = await signIn(app, { role: 'admin' });

    const booked = await call('PATCH', `/leads/${id}`, {
      body: { status: 'booked', comment: ' Забронировал у Kompas ', supplierBookingRef: 'K-123' },
    });
    const commented = await call('PATCH', `/leads/${id}`, {
      as: other,
      body: { comment: 'Клиент оплатит завтра', commissionAmount: 120.5 },
    });
    const same = await call('PATCH', `/leads/${id}`, { body: { status: 'booked' } });

    expect(booked.statusCode).toBe(200);
    expect(LeadDetailsSchema.parse(booked.json())).toMatchObject({
      status: 'booked',
      supplierBookingRef: 'K-123',
      assignedManager: { id: manager.manager.id },
    });
    const card = LeadDetailsSchema.parse(same.json());
    expect(card).toMatchObject({
      status: 'booked',
      commissionAmount: 120.5,
      assignedManager: { id: manager.manager.id },
    });
    expect(commented.statusCode).toBe(200);
    expect(
      card.events.map((event) => [
        event.manager?.id,
        event.fromStatus,
        event.toStatus,
        event.comment,
      ]),
    ).toEqual([
      [manager.manager.id, 'new', 'booked', 'Забронировал у Kompas'],
      // The booking number and the commission leave their trace too (stage 4, part 5).
      [manager.manager.id, 'booked', 'booked', 'Номер у поставщика: не задан → K-123'],
      [other.manager.id, 'booked', 'booked', 'Клиент оплатит завтра'],
      [other.manager.id, 'booked', 'booked', 'Комиссия: не задана → 120,5'],
    ]);
  });

  it('writes a comment alone in the history of a lead somebody holds', async () => {
    const { ids } = await newLeads(1);
    const id = ids[0]!;
    await call('PATCH', `/leads/${id}`, { body: { status: 'in_progress' } });

    const commented = await call('PATCH', `/leads/${id}`, {
      body: { comment: 'Позвонил клиенту' },
    });

    expect(commented.statusCode).toBe(200);
    expect(
      LeadDetailsSchema.parse(commented.json()).events.map((event) => [
        event.fromStatus,
        event.toStatus,
        event.comment,
      ]),
    ).toEqual([
      ['new', 'in_progress', null],
      ['in_progress', 'in_progress', 'Позвонил клиенту'],
    ]);
  });

  it('writes every change of the commission, the booking number and the note in the history, and nothing for the same values', async () => {
    const { ids } = await newLeads(1);
    const id = ids[0]!;

    await call('PATCH', `/leads/${id}`, { body: { commissionAmount: 100, note: 'Перезвонить' } });
    await call('PATCH', `/leads/${id}`, {
      body: { commissionAmount: 99.99, supplierBookingRef: 'K-1', note: 'Перезвонить вечером' },
    });
    await call('PATCH', `/leads/${id}`, {
      body: { commissionAmount: 99.99, supplierBookingRef: 'K-1' },
    });
    const last = await call('PATCH', `/leads/${id}`, {
      body: { commissionAmount: null, supplierBookingRef: null, note: null },
    });

    expect(last.statusCode).toBe(200);
    expect(
      LeadDetailsSchema.parse(last.json()).events.map((event) => [
        event.manager?.id,
        event.fromStatus,
        event.toStatus,
        event.comment,
      ]),
    ).toEqual([
      [manager.manager.id, 'new', 'new', 'Комиссия: не задана → 100\nЗаметка добавлена'],
      [
        manager.manager.id,
        'new',
        'new',
        'Комиссия: 100 → 99,99\nНомер у поставщика: не задан → K-1\nЗаметка изменена',
      ],
      [
        manager.manager.id,
        'new',
        'new',
        'Комиссия: 99,99 → не задана\nНомер у поставщика: K-1 → не задан\nЗаметка удалена',
      ],
    ]);
  });

  it('refuses an empty or unknown change, and a lead that is not there', async () => {
    const { ids } = await newLeads(1);

    const empty = await call('PATCH', `/leads/${ids[0]}`, { body: {} });
    const unknown = await call('PATCH', `/leads/${ids[0]}`, { body: { phone: '996700000000' } });
    const missing = await call('PATCH', `/leads/${randomUUID()}`, { body: { status: 'paid' } });

    expect(empty.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(empty.json()).code).toBe('VALIDATION_FAILED');
    expect(unknown.statusCode).toBe(400);
    expect(missing.statusCode).toBe(404);
    expect((await db.select().from(leads).where(eq(leads.id, ids[0]!)))[0]!.phone).toBe(
      '996555123456',
    );
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/leads/lead-changes.spec.ts apps/api/test/leads-api.int-spec.ts`

Expected: FAIL. `lead-changes.spec.ts` — `Error: Cannot find module './lead-changes.js'`; в `leads-api.int-spec.ts` два теста: `AssertionError: expected [ [ …(4) ], [ …(4) ] ] to deeply equal [ [ …(4) ], [ …(4) ], [ …(4) ], …(1) ]` и `expected [] to deeply equal [ [ …(4) ], [ …(4) ], [ …(4) ] ]`; `Test Files  2 failed (2)`, `Tests  2 failed | 5 passed (7)`.

- [ ] **Step 4: Написать реализацию**

Создайте `apps/api/src/leads/lead-changes.ts`:

```ts
/** The fields of a lead a manager changes besides its status and comment. */
export interface LeadFields {
  supplierBookingRef: string | null;
  commissionAmount: number | null;
  note: string | null;
}

// Two decimals at most, without grouping: `1234.5` → `1234,5`.
const amountFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
  useGrouping: false,
});

const amountText = (value: number | null): string =>
  value === null ? 'не задана' : amountFormat.format(value);

/**
 * What a manager's change does to the commission, the booking number and the note of a lead, a line
 * each, for its history (stage 4, part 5: the commission is money, and its change must leave a
 * trace); null when it changes none of them. `before` — the lead as it was; `after` — the fields the
 * change sets (a field it leaves out does not change). The note is told by what happened to it,
 * never by its text: the card shows the text.
 */
export function fieldChangesText(before: LeadFields, after: Partial<LeadFields>): string | null {
  const lines: string[] = [];
  const { commissionAmount, supplierBookingRef, note } = after;
  if (commissionAmount !== undefined && commissionAmount !== before.commissionAmount) {
    lines.push(
      `Комиссия: ${amountText(before.commissionAmount)} → ${amountText(commissionAmount)}`,
    );
  }
  if (supplierBookingRef !== undefined && supplierBookingRef !== before.supplierBookingRef) {
    lines.push(
      `Номер у поставщика: ${before.supplierBookingRef ?? 'не задан'} → ${supplierBookingRef ?? 'не задан'}`,
    );
  }
  if (note !== undefined && note !== before.note) {
    lines.push(
      before.note === null
        ? 'Заметка добавлена'
        : note === null
          ? 'Заметка удалена'
          : 'Заметка изменена',
    );
  }
  return lines.length === 0 ? null : lines.join('\n');
}
```

Замените содержимое `apps/api/src/leads/leads-store.ts` целиком на:

```ts
import {
  LEAD_EVENTS_MAX,
  LEADS_PAGE_SIZE,
  type LeadDetails,
  type LeadEventView,
  type LeadStatus,
  type LeadSummary,
  type LeadsResponse,
  type LeadUpdate,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, getTableColumns, type SQL } from 'drizzle-orm';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { leadEvents, leads, managers, offers, suppliers } from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { toOfferSummary } from '../search/search-store.js';
import { fieldChangesText } from './lead-changes.js';

/** What a change did: `missing` — no such lead. */
export type LeadUpdateOutcome = 'changed' | 'unchanged' | 'missing';

/** The columns of a lead the queue shows, with its offer's hotel and the manager who holds it. */
const SUMMARY = {
  id: leads.id,
  conversationId: leads.conversationId,
  customerId: leads.customerId,
  source: leads.source,
  status: leads.status,
  customerName: leads.customerName,
  phone: leads.phone,
  hotel: offers.hotelName,
  resort: offers.resortName,
  checkIn: offers.checkIn,
  nights: offers.nights,
  priceAtSearch: leads.priceAtSearch,
  priceAtRecheck: leads.priceAtRecheck,
  recheckStatus: leads.recheckStatus,
  currency: leads.currency,
  assignedId: managers.id,
  assignedName: managers.name,
  createdAt: leads.createdAt,
  updatedAt: leads.updatedAt,
  cursorMicros: microsOf(leads.createdAt),
};

/** Leads with their offer and the manager who holds them, newest first. */
function summariesOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(SUMMARY)
    .from(leads)
    .innerJoin(offers, eq(offers.id, leads.offerId))
    .leftJoin(managers, eq(managers.id, leads.assignedManagerId))
    .where(where)
    .orderBy(desc(leads.createdAt), desc(leads.id))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

function summaryOf(row: SummaryRow): LeadSummary {
  return {
    id: row.id,
    conversationId: row.conversationId,
    customerId: row.customerId,
    source: row.source,
    status: row.status,
    customerName: row.customerName,
    phone: row.phone,
    hotel: row.hotel,
    resort: row.resort,
    checkIn: row.checkIn,
    nights: row.nights,
    priceAtSearch: row.priceAtSearch,
    priceAtRecheck: row.priceAtRecheck,
    recheckStatus: row.recheckStatus,
    currency: row.currency,
    assignedManager:
      row.assignedId === null || row.assignedName === null
        ? null
        : { id: row.assignedId, name: row.assignedName },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * The «Заявки» section (spec, section 9: `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id`; stage
 * 4, part 3): the queue of leads newest first, page by page by a cursor of the time and the id
 * (`leads_created_at_idx`, `leads_status_created_at_idx`: no OFFSET), the card of one with its offer
 * and history, and a manager's change of one. A change is one short transaction that locks the
 * lead's row: its status and its comment go into the history (`lead_events`) with the manager, so
 * does what it did to the commission, the booking number and the note (stage 4, part 5: money
 * leaves a trace), and the lead becomes theirs if nobody held it. The open panels learn of it from the database
 * (`lead.updated`, migration 0024). Errors carry no customer's data (withoutCustomerData).
 */
@Injectable()
export class LeadsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** A page of the queue: all leads, or those of one status. */
  async list(status?: LeadStatus, before?: string): Promise<LeadsResponse> {
    const rows = await withoutCustomerData('read the leads', () =>
      summariesOf(
        this.db,
        and(
          status === undefined ? undefined : eq(leads.status, status),
          before === undefined
            ? undefined
            : olderThan(leads.createdAt, leads.id, readTimeCursor(before)),
        ),
        // One more than a page: whether an older page exists, without counting.
        LEADS_PAGE_SIZE + 1,
      ),
    );
    const page = rows.slice(0, LEADS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      leads: page.map(summaryOf),
      nextBefore:
        rows.length > LEADS_PAGE_SIZE && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.id })
          : null,
    };
  }

  /** The card of a lead; undefined when there is none. Three queries at once, by primary keys. */
  async get(id: string): Promise<LeadDetails | undefined> {
    return withoutCustomerData('read a lead', async () => {
      const [[row], [card], events] = await Promise.all([
        summariesOf(this.db, eq(leads.id, id), 1),
        this.db
          .select({
            offer: { ...getTableColumns(offers), supplierCode: suppliers.code },
            supplierBookingRef: leads.supplierBookingRef,
            commissionAmount: leads.commissionAmount,
            note: leads.note,
          })
          .from(leads)
          .innerJoin(offers, eq(offers.id, leads.offerId))
          .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
          .where(eq(leads.id, id)),
        this.db
          .select({
            id: leadEvents.id,
            managerId: managers.id,
            managerName: managers.name,
            fromStatus: leadEvents.fromStatus,
            toStatus: leadEvents.toStatus,
            comment: leadEvents.comment,
            createdAt: leadEvents.createdAt,
          })
          .from(leadEvents)
          .leftJoin(managers, eq(managers.id, leadEvents.managerId))
          .where(eq(leadEvents.leadId, id))
          .orderBy(desc(leadEvents.createdAt), desc(leadEvents.id))
          .limit(LEAD_EVENTS_MAX),
      ]);
      if (row === undefined || card === undefined) return undefined;
      return {
        ...summaryOf(row),
        offer: toOfferSummary(card.offer),
        supplierBookingRef: card.supplierBookingRef,
        commissionAmount: card.commissionAmount,
        note: card.note,
        events: events.reverse().map((event): LeadEventView => ({
          id: event.id,
          manager:
            event.managerId === null || event.managerName === null
              ? null
              : { id: event.managerId, name: event.managerName },
          fromStatus: event.fromStatus,
          toStatus: event.toStatus,
          comment: event.comment,
          createdAt: event.createdAt.toISOString(),
        })),
      };
    });
  }

  /**
   * A manager's change of the lead: what differs is written, a new status and a comment go into
   * its history, a changed commission, booking number or note as one more entry after them (the
   * status as it is then on both sides), and the lead is the manager's if nobody held it.
   * `unchanged` — everything was as given and there is no comment.
   */
  async update(id: string, managerId: string, change: LeadUpdate): Promise<LeadUpdateOutcome> {
    return withoutCustomerData('change a lead', () =>
      withTransaction(this.pool, async (tx) => {
        const [lead] = await tx
          .select({
            status: leads.status,
            supplierBookingRef: leads.supplierBookingRef,
            commissionAmount: leads.commissionAmount,
            note: leads.note,
            assignedManagerId: leads.assignedManagerId,
          })
          .from(leads)
          .where(eq(leads.id, id))
          .for('update');
        if (lead === undefined) return 'missing';
        const values: Partial<typeof leads.$inferInsert> = {};
        if (change.status !== undefined && change.status !== lead.status) {
          values.status = change.status;
        }
        if (
          change.supplierBookingRef !== undefined &&
          change.supplierBookingRef !== lead.supplierBookingRef
        ) {
          values.supplierBookingRef = change.supplierBookingRef;
        }
        if (
          change.commissionAmount !== undefined &&
          change.commissionAmount !== lead.commissionAmount
        ) {
          values.commissionAmount = change.commissionAmount;
        }
        if (change.note !== undefined && change.note !== lead.note) values.note = change.note;
        if (Object.keys(values).length === 0 && change.comment === undefined) return 'unchanged';
        if (lead.assignedManagerId === null) values.assignedManagerId = managerId;
        // A comment alone on a lead somebody holds changes no column: only its history.
        if (Object.keys(values).length > 0) {
          await tx.update(leads).set(values).where(eq(leads.id, id));
        }
        const status = values.status ?? lead.status;
        if (values.status !== undefined || change.comment !== undefined) {
          await tx.insert(leadEvents).values({
            leadId: id,
            managerId,
            fromStatus: lead.status,
            toStatus: status,
            comment: change.comment ?? null,
          });
        }
        const fields = fieldChangesText(lead, values);
        if (fields !== null) {
          await tx.insert(leadEvents).values({
            leadId: id,
            managerId,
            fromStatus: status,
            toStatus: status,
            comment: fields,
          });
        }
        return 'changed';
      }),
    );
  }
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/leads/lead-changes.spec.ts apps/api/test/leads-api.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  9 passed (9)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  236 passed (236)` и `Tests  2679 passed (2679)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/leads/lead-changes.ts apps/api/src/leads/lead-changes.spec.ts apps/api/src/leads/leads-store.ts apps/api/test/leads-api.int-spec.ts
git commit -m "feat(leads): a change of the commission, the booking number or the note leaves its entry in the history" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 2: Трассировка хода: `GET /api/messages/:id/trace`

Перенос этапа 3 (часть 6) и спецификация, раздел 9: у ответа AI менеджер открывает ход, который его поставил. Ответ называет свой проход (`ai_runs.reply_message_id`, уникальный индекс части 1); трассировка — все проходы этого хода (и те, что новое сообщение клиента заставило начать заново), последние 10, старые сверху, каждый с моделью, уровнем рассуждения, версиями промптов, шагами, токенами (вход, чтение и запись кеша, выход, рассуждение), временем, стоимостью, кодом сбоя и вызовами инструментов по порядку — вход и выход как их видела модель, то есть ровно то, что уже хранится в `tool_calls`. Три запроса по индексам. Проход, который база ещё считает `running`, но ход его кончился или аренда истекла, показывается `interrupted` (перенос части 4). Вызовы инструментов старше 90 дней удалены очисткой — проход говорит об этом (`toolCallsRemoved`). Доступ — менеджер и администратор (карта, раздел 6: «заявки и трассировка — менеджер и администратор»; трассировка — часть переписки, которую видят все); сообщение, которое не поставил ни один проход (клиента, менеджера, заметка, служебный ответ после второго сбоя), — 404. Телефона клиента в трассировке нет: модель его не получает, `tool_calls` его не хранят (тест).

**Files:**
- Create: `packages/contracts/src/ai-trace.ts`, `apps/api/src/ai/ai-trace.ts`, `apps/api/src/ai/ai-trace.controller.ts`, `apps/api/test/support/ai-run-fixtures.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/ai/ai-admin.module.ts` (весь файл)
- Test: `apps/api/test/ai-trace-api.int-spec.ts` (новый)

**Interfaces:**
- Produces: `AI_RUN_STATUSES`, `TOOL_CALL_STATUSES`, `AI_TRACE_RUNS_MAX`, `AI_TRACE_CALLS_MAX`, `TOOL_CALLS_KEPT_DAYS`, `AiToolCallViewSchema`, `AiRunViewSchema`, `AiTraceSchema` (`@amin/contracts`); `AiTraces.ofReply(messageId)`; `AiRunFixtures` (тесты задач 2 и 4).

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/support/ai-run-fixtures.ts`:

```ts
import type { Db } from '../../src/db/client.js';
import {
  aiRuns,
  aiTurns,
  messages,
  type NewAiRun,
  type NewToolCall,
  toolCalls,
} from '../../src/db/schema.js';

/**
 * The rows of the AI's turns the tests of the admin panel read (stage 4, part 5): a turn, its
 * passes, their calls of tools and the reply. They go with their conversation (`LeadFixtures`).
 */
export class AiRunFixtures {
  constructor(private readonly db: Db) {}

  /** A turn of the conversation: over (`done`) unless told otherwise. */
  async turn(
    conversationId: string,
    values: { status?: 'running' | 'done'; leaseUntil?: Date } = {},
  ): Promise<string> {
    const status = values.status ?? 'done';
    const [row] = await this.db
      .insert(aiTurns)
      .values({
        conversationId,
        status,
        leaseUntil: values.leaseUntil ?? new Date(),
        finishedAt: status === 'running' ? null : new Date(),
      })
      .returning({ id: aiTurns.id });
    return row!.id;
  }

  /** A reply of the AI in the conversation, gone out. */
  async reply(conversationId: string, at = new Date()): Promise<string> {
    const [row] = await this.db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Нашёл два тура',
        status: 'sent',
        occurredAt: at,
      })
      .returning({ id: messages.id });
    return row!.id;
  }

  /** A pass of the turn, `replied` and finished unless `values` say otherwise. */
  async run(
    turnId: string,
    conversationId: string,
    values: Partial<NewAiRun> = {},
  ): Promise<string> {
    const status = values.status ?? 'replied';
    const [row] = await this.db
      .insert(aiRuns)
      .values({
        turnId,
        conversationId,
        model: 'gpt-6-luna',
        effort: 'low',
        status,
        finishedAt: status === 'running' ? null : (values.createdAt ?? new Date()),
        durationMs: status === 'running' ? null : 1_500,
        ...values,
      })
      .returning({ id: aiRuns.id });
    return row!.id;
  }

  /** A call of a tool of the pass, answered unless `values` say otherwise. */
  async toolCall(aiRunId: string, values: Partial<NewToolCall> = {}): Promise<string> {
    const [row] = await this.db
      .insert(toolCalls)
      .values({
        aiRunId,
        step: 1,
        name: 'search_tours',
        input: { country: 'Турция' },
        output: { status: 'found', offers: [] },
        status: 'ok',
        durationMs: 800,
        ...values,
      })
      .returning({ id: toolCalls.id });
    return row!.id;
  }
}
```

Создайте `apps/api/test/ai-trace-api.int-spec.ts`:

```ts
import { randomBytes, randomUUID } from 'node:crypto';
import {
  AI_RUN_STATUSES as CONTRACT_RUN_STATUSES,
  AiTraceSchema,
  TOOL_CALL_STATUSES as CONTRACT_CALL_STATUSES,
  TOOL_CALLS_KEPT_DAYS,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TOOL_CALL_RETENTION_DAYS } from '../src/ai/tool-call-retention.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { AI_RUN_STATUSES, TOOL_CALL_STATUSES } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
const DAY = 86_400_000;

/** `GET /api/messages/:id/trace` (stage 4, part 5). */
describe('the trace of a reply of the AI', () => {
  let app: NestFastifyApplication;
  let fixtures: LeadFixtures;
  let ai: AiRunFixtures;
  let manager: SignedInManager;

  const trace = (messageId: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api/messages/${messageId}/trace`,
      headers: as === null ? {} : { cookie: as.cookie },
    });

  beforeAll(async () => {
    app = await createTestApp();
    const db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-ai-trace-${runId}-`);
    ai = new AiRunFixtures(db);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('agrees with the tables on the statuses and on how long the calls are kept', () => {
    expect([...CONTRACT_RUN_STATUSES]).toEqual([...AI_RUN_STATUSES]);
    expect([...CONTRACT_CALL_STATUSES]).toEqual([...TOOL_CALL_STATUSES]);
    expect(TOOL_CALLS_KEPT_DAYS).toBe(TOOL_CALL_RETENTION_DAYS);
  });

  it('gives any manager every pass of the turn with its calls of tools, oldest first', async () => {
    const conversation = await fixtures.conversation({ phone: '996555123456' });
    const turnId = await ai.turn(conversation.id);
    const replyId = await ai.reply(conversation.id);
    const earlier = await ai.run(turnId, conversation.id, {
      status: 'superseded',
      createdAt: new Date(Date.now() - 20_000),
      steps: 1,
    });
    const replied = await ai.run(turnId, conversation.id, {
      replyMessageId: replyId,
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 6_000,
      cacheReadTokens: 4_500,
      cacheWriteTokens: 1_000,
      outputTokens: 600,
      reasoningTokens: 200,
      costUsd: 0.0005,
    });
    await ai.toolCall(replied, {
      step: 1,
      name: 'search_tours',
      input: { country: 'Турция', nights: 7 },
      output: { status: 'found', offers: [{ number: 'T1', price: '1 000 USD' }] },
    });
    await ai.toolCall(replied, {
      step: 2,
      name: 'get_offer_details',
      input: { offer: 'T9' },
      output: null,
      status: 'error',
      error: 'unknown_offer',
    });

    const res = await trace(replyId.toUpperCase());

    expect(res.statusCode).toBe(200);
    const body = AiTraceSchema.parse(res.json());
    expect(body).toMatchObject({ messageId: replyId, conversationId: conversation.id });
    expect(body.runs.map((run) => [run.id, run.status, run.reply])).toEqual([
      [earlier, 'superseded', false],
      [replied, 'replied', true],
    ]);
    expect(body.runs[1]).toMatchObject({
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 6_000,
      cacheReadTokens: 4_500,
      cacheWriteTokens: 1_000,
      outputTokens: 600,
      reasoningTokens: 200,
      costUsd: 0.0005,
      durationMs: 1_500,
      error: null,
      toolCallsRemoved: false,
    });
    expect(
      body.runs[1]!.toolCalls.map((call) => [call.step, call.name, call.status, call.error]),
    ).toEqual([
      [1, 'search_tours', 'ok', null],
      [2, 'get_offer_details', 'error', 'unknown_offer'],
    ]);
    expect(body.runs[1]!.toolCalls[0]).toMatchObject({
      input: { country: 'Турция', nights: 7 },
      output: { status: 'found', offers: [{ number: 'T1', price: '1 000 USD' }] },
    });
    expect(body.runs[0]!.toolCalls).toEqual([]);
    // The trace never holds the customer's number.
    expect(JSON.stringify(body)).not.toContain('996555123456');
  });

  it('shows a pass left behind by a stopped worker as interrupted, and says when its calls are gone', async () => {
    const conversation = await fixtures.conversation();
    const turnId = await ai.turn(conversation.id, {
      status: 'running',
      leaseUntil: new Date(Date.now() - 60_000),
    });
    const replyId = await ai.reply(conversation.id);
    await ai.run(turnId, conversation.id, {
      status: 'running',
      createdAt: new Date(Date.now() - (TOOL_CALLS_KEPT_DAYS + 1) * DAY),
    });
    await ai.run(turnId, conversation.id, { replyMessageId: replyId });

    const body = AiTraceSchema.parse((await trace(replyId)).json());

    expect(body.runs.map((run) => [run.status, run.toolCallsRemoved])).toEqual([
      ['interrupted', true],
      ['replied', false],
    ]);
  });

  it('has none for a message no pass of the AI queued, and none without a session', async () => {
    const conversation = await fixtures.conversation();
    const replyId = await ai.reply(conversation.id);

    expect((await trace(replyId)).statusCode).toBe(404);
    expect((await trace(randomUUID())).statusCode).toBe(404);
    expect((await trace('not-a-message')).statusCode).toBe(400);
    expect((await trace(replyId, null)).statusCode).toBe(401);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/test/ai-trace-api.int-spec.ts`

Expected: FAIL. четыре теста: `TypeError: AI_RUN_STATUSES is not iterable` (контракта ещё нет), `AssertionError: expected 404 to be 200` (маршрута нет), `RangeError: Invalid time value`, `AssertionError: expected 404 to be 400`; `Test Files  1 failed (1)`, `Tests  4 failed (4)`.

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/ai-trace.ts`:

```ts
import * as z from 'zod';

/*
 * The trace of the AI's turn behind one of its replies (spec, sections 7, step 5, and 9: `GET
 * /messages/:id/trace`; stage 4, part 5): every pass of the turn with its model, tokens, time and
 * cost, and every call of a tool with what it was given and what it gave back, as the model saw
 * them. Every signed-in manager, of either role, opens it in the «Диалоги» section, as they read the
 * conversation itself. Nothing here comes from a supplier as it is: the tools give the model only
 * what our backend made of it (the owner's rule), and that is what was stored.
 */

/**
 * How a pass ended: `running` — it still runs; `replied` — its reply is queued; `superseded` — the
 * customer wrote meanwhile and the turn started over; `failed`; `interrupted` — the worker stopped
 * under it, or it was left behind. The API's table has the same list (a test checks the two agree).
 */
export const AI_RUN_STATUSES = [
  'running',
  'replied',
  'superseded',
  'failed',
  'interrupted',
] as const;
export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

/** How a call of a tool ended: with its answer, or with an error code. */
export const TOOL_CALL_STATUSES = ['ok', 'error'] as const;
export type ToolCallStatus = (typeof TOOL_CALL_STATUSES)[number];

/** The latest passes of one turn a trace shows. */
export const AI_TRACE_RUNS_MAX = 10;
/** The calls of tools a trace shows at most (a pass makes at most `ai.maxToolSteps`, 12). */
export const AI_TRACE_CALLS_MAX = 200;
/**
 * Days the calls of tools are kept: `create_lead` is given the customer's name (the owner's
 * decision, stage 4 plan, question 6). The pass itself, with its counts, stays for good.
 */
export const TOOL_CALLS_KEPT_DAYS = 90;

const Iso = z.iso.datetime({ offset: true });

/** One call of a tool. */
export const AiToolCallViewSchema = z.object({
  id: z.uuid(),
  /** The request to the model that asked for it, from 1. */
  step: z.int().min(1),
  name: z.string(),
  /** The arguments the model gave, as it gave them. */
  input: z.record(z.string(), z.unknown()),
  /** What the tool answered the model; null when it failed before it had an answer. */
  output: z.record(z.string(), z.unknown()).nullable(),
  status: z.enum(TOOL_CALL_STATUSES),
  /** Why it failed: our code (`supplier_unavailable`, `bad_request: <field>`). */
  error: z.string().nullable(),
  durationMs: z.int().min(0),
  createdAt: Iso,
});
export type AiToolCallView = z.infer<typeof AiToolCallViewSchema>;

/** One pass of the turn. */
export const AiRunViewSchema = z.object({
  id: z.uuid(),
  status: z.enum(AI_RUN_STATUSES),
  model: z.string(),
  effort: z.string(),
  /** The version of each prompt the requests were built from, by key. */
  promptVersions: z.record(z.string(), z.int()),
  /** Requests to the model. */
  steps: z.int().min(0),
  /** All the input, what the cache gave and took included. */
  inputTokens: z.int().min(0),
  cacheReadTokens: z.int().min(0),
  cacheWriteTokens: z.int().min(0),
  /** All the output, the reasoning included. */
  outputTokens: z.int().min(0),
  reasoningTokens: z.int().min(0),
  /** US dollars, by the prices of the models at the time. */
  costUsd: z.number().min(0),
  /** From its start to its end; null while it runs. */
  durationMs: z.int().min(0).nullable(),
  /** Why it failed: a code, never a text of the model. */
  error: z.string().nullable(),
  createdAt: Iso,
  finishedAt: Iso.nullable(),
  /** This pass queued the reply the trace was asked for. */
  reply: z.boolean(),
  /** Its calls of tools were removed after TOOL_CALLS_KEPT_DAYS: only the counts are left. */
  toolCallsRemoved: z.boolean(),
  /** In the order they were made. */
  toolCalls: z.array(AiToolCallViewSchema),
});
export type AiRunView = z.infer<typeof AiRunViewSchema>;

/** Response of `GET /api/messages/:id/trace`: the passes of the turn, oldest first. */
export const AiTraceSchema = z.object({
  messageId: z.uuid(),
  conversationId: z.uuid(),
  runs: z.array(AiRunViewSchema),
});
export type AiTrace = z.infer<typeof AiTraceSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './ai-models.js';
export * from './ai-trace.js';
export * from './alerts.js';
export * from './auth.js';
export * from './channels.js';
export * from './conversation-refresh.js';
export * from './conversations.js';
export * from './deliveries.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './leads.js';
export * from './managers.js';
export * from './phone-numbers.js';
export * from './realtime.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

Создайте `apps/api/src/ai/ai-trace.ts`:

```ts
import {
  AI_TRACE_CALLS_MAX,
  AI_TRACE_RUNS_MAX,
  type AiRunView,
  type AiToolCallView,
  type AiTrace,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { asc, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { aiRuns, aiTurns, toolCalls } from '../db/schema.js';
import { TOOL_CALL_RETENTION_DAYS } from './tool-call-retention.js';

/**
 * The trace of the AI's turn behind one of its replies (spec, section 9, `GET /messages/:id/trace`;
 * stage 4, part 5). The reply names its pass (`ai_runs.reply_message_id`, a unique index); the
 * trace is every pass of that turn — the ones the customer's new messages superseded too — the
 * latest AI_TRACE_RUNS_MAX of them, oldest first, each with its calls of tools in order. Three
 * queries by indexes, none of them over the table. A pass the database still calls `running` whose
 * turn is over, or whose lease ran out, was left behind by a worker that stopped: it shows as
 * `interrupted` (stage 4 plan, «Переносы из части 4»). Errors carry no customer's data.
 */
@Injectable()
export class AiTraces {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The trace of the reply `messageId`; undefined when no pass of the AI queued it. */
  async ofReply(messageId: string): Promise<AiTrace | undefined> {
    return withoutCustomerData('read a trace of the AI', async () => {
      const [replied] = await this.db
        .select({ id: aiRuns.id, turnId: aiRuns.turnId, conversationId: aiRuns.conversationId })
        .from(aiRuns)
        .where(eq(aiRuns.replyMessageId, messageId));
      if (replied === undefined) return undefined;
      const runs = (
        await this.db
          .select({
            ...getTableColumns(aiRuns),
            leftBehind: sql<boolean>`(${aiTurns.status} <> 'running' or ${aiTurns.leaseUntil} < now())`,
            toolCallsRemoved: sql<boolean>`(${aiRuns.createdAt} < now() - make_interval(days => ${sql.raw(String(TOOL_CALL_RETENTION_DAYS))}))`,
          })
          .from(aiRuns)
          .innerJoin(aiTurns, eq(aiTurns.id, aiRuns.turnId))
          .where(eq(aiRuns.turnId, replied.turnId))
          .orderBy(desc(aiRuns.createdAt), desc(aiRuns.id))
          .limit(AI_TRACE_RUNS_MAX)
      ).reverse();
      const calls = await this.db
        .select()
        .from(toolCalls)
        .where(
          inArray(
            toolCalls.aiRunId,
            runs.map((run) => run.id),
          ),
        )
        .orderBy(asc(toolCalls.aiRunId), asc(toolCalls.step), asc(toolCalls.createdAt))
        .limit(AI_TRACE_CALLS_MAX);
      const callsOf = Map.groupBy(calls, (call) => call.aiRunId);
      return {
        messageId,
        conversationId: replied.conversationId,
        runs: runs.map((run): AiRunView => ({
          id: run.id,
          status: run.status === 'running' && run.leftBehind ? 'interrupted' : run.status,
          model: run.model,
          effort: run.effort,
          promptVersions: run.promptVersions,
          steps: run.steps,
          inputTokens: run.inputTokens,
          cacheReadTokens: run.cacheReadTokens,
          cacheWriteTokens: run.cacheWriteTokens,
          outputTokens: run.outputTokens,
          reasoningTokens: run.reasoningTokens,
          costUsd: run.costUsd,
          durationMs: run.durationMs,
          error: run.error,
          createdAt: run.createdAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? null,
          reply: run.id === replied.id,
          toolCallsRemoved: run.toolCallsRemoved,
          toolCalls: (callsOf.get(run.id) ?? []).map((call): AiToolCallView => ({
            id: call.id,
            step: call.step,
            name: call.name,
            input: call.input,
            output: call.output,
            status: call.status,
            error: call.error,
            durationMs: call.durationMs,
            createdAt: call.createdAt.toISOString(),
          })),
        })),
      };
    });
  }
}
```

Создайте `apps/api/src/ai/ai-trace.controller.ts`:

```ts
import type { AiTrace } from '@amin/contracts';
import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import * as z from 'zod';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { AiTraces } from './ai-trace.js';

/**
 * An id that is not a UUID is a malformed request (400), not a missing trace. Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const IdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * `GET /api/messages/:id/trace` (spec, section 9): the trace of the AI's turn behind its reply.
 * Every signed-in manager, of either role: the trace belongs to the conversation, which they all
 * read (stage 4 plan, section 6). A message no pass of the AI queued — a customer's, a manager's, a
 * note — has none: 404.
 */
@Controller('messages')
@Roles('manager', 'admin')
export class AiTraceController {
  constructor(private readonly traces: AiTraces) {}

  @Get(':id/trace')
  async trace(@Param('id', new ZodValidationPipe(IdSchema)) id: string): Promise<AiTrace> {
    const trace = await this.traces.ofReply(id);
    if (trace === undefined) throw new NotFoundException('No trace of the AI for this message');
    return trace;
  }
}
```

Замените содержимое `apps/api/src/ai/ai-admin.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { AiTraceController } from './ai-trace.controller.js';
import { AiTraces } from './ai-trace.js';
import { AiModule } from './ai.module.js';
import { ModelsController } from './models.controller.js';

/**
 * What the admin panel reads and changes of the AI: web only. The models (part 1, administrators)
 * and the traces of the turns (part 5, every manager: each controller says who); the prompts (from
 * AiModule) and the costs get their routes in part 5 as well.
 */
@Module({
  imports: [AiModule],
  controllers: [ModelsController, AiTraceController],
  providers: [AiTraces],
})
export class AiAdminModule {}
```

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `pnpm vitest run apps/api/test/ai-trace-api.int-spec.ts`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  4 passed (4)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  237 passed (237)` и `Tests  2683 passed (2683)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/ai-trace.ts packages/contracts/src/index.ts apps/api/src/ai/ai-trace.ts apps/api/src/ai/ai-trace.controller.ts apps/api/src/ai/ai-admin.module.ts apps/api/test/support/ai-run-fixtures.ts apps/api/test/ai-trace-api.int-spec.ts
git commit -m "feat(ai): GET /api/messages/:id/trace: every pass of the turn behind a reply, with its calls of tools" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 3: Промпты в API; вторая версия текста после заявки (миграция 0026)

Спецификация, раздел 9: `GET /prompts`, `POST /prompts/:key/versions`, `POST /prompts/:key/activate` — только `admin`, как `GET /api/models`. `GET /api/prompts` — каждый ключ с действующей версией (текст, кто и когда) и числом версий; история ключа — `GET /api/prompts/:key/versions?before=` страницами по 20 **без текстов** (перенос части 1: версия до 20 000 символов), одна версия с текстом — `GET /api/prompts/:key/versions/:version`. Запись (`PromptsAdmin`) — одна транзакция под блокировкой доступа администраторов (`underAdminAccessLock`: разжалованный на полпути не допишет), внутри — `PromptsStore.addVersionIn` / `activateIn` (та же блокировка ключа, что у `addVersion` / `activate`), затем кеш промптов этого процесса сбрасывается; worker прочтёт новый текст не позже чем через 30 с. Версия хранит автора (`created_by`); журнал — id администратора, ключ, номер версии и длина, без текста; отказ (роль, пустой или длинный текст) — `prompt change refused`. Неизвестный ключ и версия — 404, пустой текст — 400.

Перенос части 3: промпт `service.after_lead` (миграция 0023) велит назвать срок ответа менеджера «из сообщения хода», а срок приходит в ответе `create_lead` (`reply_promise`). Рукописная миграция **`0026_after_lead_prompt`** (номер — от координатора) делает действующей вторую версию с «из reply_promise в ответе create_lead», только если текст никто не правил: если администратор уже записал свою версию (или вернул первую после неё), миграция ничего не меняет (тест). Новых таблиц и столбцов нет; `drizzle-kit` пишет пустой файл и копию снимка.

**Files:**
- Create: `packages/contracts/src/prompts.ts`, `apps/api/src/ai/prompts-admin.ts`, `apps/api/src/ai/prompts.controller.ts`, `apps/api/drizzle/0026_after_lead_prompt.sql`, `apps/api/drizzle/meta/0026_snapshot.json` (drizzle-kit)
- Modify: `apps/api/src/ai/prompts-store.ts` (весь файл), `apps/api/src/ai/ai-admin.module.ts` (весь файл), `packages/contracts/src/index.ts` (весь файл), `apps/api/drizzle/meta/_journal.json` (drizzle-kit)
- Test: `apps/api/test/prompts-api.int-spec.ts` (новый), `apps/api/test/prompts-store.int-spec.ts` (весь файл: вторая версия `service.after_lead`), `apps/api/test/migrate.int-spec.ts` (весь файл: миграций 27), `apps/api/test/ai-tables.int-spec.ts` (весь файл: действующая версия `service.after_lead` — вторая)

**Interfaces:**
- Consumes: `underAdminAccessLock`, `ActorNotAdminError` (этап 1).
- Produces: `PROMPT_KEYS`, `PROMPT_CONTENT_MAX`, `PROMPT_VERSIONS_PAGE_SIZE`, `PromptVersionSummarySchema`, `PromptVersionSchema`, `PromptSummarySchema`, `PromptListResponseSchema`, `PromptVersionsQuerySchema`, `PromptVersionsResponseSchema`, `NewPromptVersionSchema`, `ActivatePromptSchema` (`@amin/contracts`); `PromptsStore.addVersionIn(tx, …)`, `PromptsStore.activateIn(tx, …)`; `PromptsAdmin`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/prompts-api.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  PROMPT_CONTENT_MAX as CONTRACT_CONTENT_MAX,
  PROMPT_KEYS as CONTRACT_KEYS,
  PROMPT_VERSIONS_PAGE_SIZE,
  PromptListResponseSchema,
  PromptVersionSchema,
  PromptVersionsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { PromptsStore } from '../src/ai/prompts-store.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { MIGRATIONS_SCHEMA, MIGRATIONS_TABLE, runMigrations } from '../src/db/migrate.js';
import { managers, PROMPT_CONTENT_MAX, PROMPT_KEYS, prompts } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * `GET /api/prompts`, `GET /api/prompts/:key/versions(/:version)`, `POST /api/prompts/:key/versions`,
 * `POST /api/prompts/:key/activate` (stage 4, part 5). A database of its own, migrated: the prompts
 * are shared by every file of the run, and these tests change them.
 */
describe('the prompts of the «AI» section', () => {
  const log = createLogCapture();
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({
      databaseUrl: database.url,
      logLevel: 'info',
      logDestination: log.destination,
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const call = (
    method: 'GET' | 'POST',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? admin).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });

  it('agrees with the table on the keys and the longest text', () => {
    expect([...CONTRACT_KEYS]).toEqual([...PROMPT_KEYS]);
    expect(CONTRACT_CONTENT_MAX).toBe(PROMPT_CONTENT_MAX);
  });

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });

    for (const [method, url, body] of [
      ['GET', '/prompts', undefined],
      ['GET', '/prompts/system.role/versions', undefined],
      ['GET', '/prompts/system.role/versions/1', undefined],
      ['POST', '/prompts/system.role/versions', { content: 'Текст' }],
      ['POST', '/prompts/system.role/activate', { version: 1 }],
    ] as const) {
      const refused = await call(method, url, { as: manager, ...(body && { body }) });
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await call(method, url, { as: null, ...(body && { body }) })).statusCode).toBe(401);
    }
  });

  it('lists every key with its active version: the second of the text after a lead (migration 0026)', async () => {
    const res = await call('GET', '/prompts');

    expect(res.statusCode).toBe(200);
    const list = PromptListResponseSchema.parse(res.json());
    expect(list.prompts.map((prompt) => prompt.key)).toEqual([...PROMPT_KEYS]);
    const role = list.prompts[0]!;
    expect(role).toMatchObject({ versions: 1, active: { key: 'system.role', version: 1 } });
    expect(role.active!.content).toContain('ассистент турфирмы');
    expect(role.active!.length).toBe(role.active!.content.length);
    expect(role.active!.createdBy).toBeNull();
    const afterLead = list.prompts.find((prompt) => prompt.key === 'service.after_lead')!;
    expect(afterLead).toMatchObject({ versions: 2, active: { version: 2, active: true } });
    expect(afterLead.active!.content).toContain('reply_promise');
  });

  it('adds a version written by the administrator and goes back to an earlier one', async () => {
    const added = await call('POST', '/prompts/service.handoff/versions', {
      body: { content: 'Передаю ваш вопрос менеджеру.' },
    });

    expect(added.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(added.json())).toMatchObject({
      key: 'service.handoff',
      version: 2,
      active: true,
      content: 'Передаю ваш вопрос менеджеру.',
      createdBy: admin.manager.name,
    });
    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(2);

    const back = await call('POST', '/prompts/service.handoff/activate', { body: { version: 1 } });

    expect(back.statusCode).toBe(200);
    expect(PromptVersionSchema.parse(back.json())).toMatchObject({ version: 1, active: true });
    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(1);
    const second = PromptVersionSchema.parse(
      (await call('GET', '/prompts/service.handoff/versions/2')).json(),
    );
    expect(second).toMatchObject({ active: false, content: 'Передаю ваш вопрос менеджеру.' });
    const lines = log.entries().filter((entry) => String(entry['msg']).startsWith('prompt '));
    expect(lines.map((entry) => [entry['msg'], entry['key'], entry['version']])).toEqual([
      ['prompt version added', 'service.handoff', 2],
      ['prompt version activated', 'service.handoff', 1],
    ]);
    expect(JSON.stringify(lines)).not.toContain('Передаю');
  });

  it('pages the history of a key newest first, without the texts', async () => {
    const store = app.get(PromptsStore);
    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE; index += 1) {
      await store.addVersion('system.channel.whatsapp', `Версия ${index + 2}`, admin.manager.id);
    }

    const first = PromptVersionsResponseSchema.parse(
      (await call('GET', '/prompts/system.channel.whatsapp/versions')).json(),
    );
    const second = PromptVersionsResponseSchema.parse(
      (
        await call('GET', `/prompts/system.channel.whatsapp/versions?before=${first.nextBefore}`)
      ).json(),
    );

    expect(first.versions.map((version) => version.version)).toEqual(
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 21 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(2);
    expect(second).toEqual({
      versions: [expect.objectContaining({ version: 1, active: false })],
      nextBefore: null,
    });
    expect(JSON.stringify(first)).not.toContain('Версия');
  });

  it('refuses an unknown key or version, an empty or too long text', async () => {
    expect((await call('GET', '/prompts/system.secret/versions')).statusCode).toBe(404);
    expect((await call('GET', '/prompts/system.role/versions/99')).statusCode).toBe(404);
    expect((await call('GET', '/prompts/system.role/versions/0')).statusCode).toBe(400);
    expect((await call('GET', '/prompts/system.role/versions/99999999999')).statusCode).toBe(400);
    expect((await call('GET', '/prompts/system.role/versions?before=99999999999')).statusCode).toBe(
      400,
    );
    expect(
      (await call('POST', '/prompts/system.role/activate', { body: { version: 99999999999 } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call('POST', '/prompts/system.role/activate', { body: { version: 99 } })).statusCode,
    ).toBe(404);
    for (const content of ['', '  \n ', 'я'.repeat(PROMPT_CONTENT_MAX + 1)]) {
      const refused = await call('POST', '/prompts/system.role/versions', { body: { content } });
      expect(refused.statusCode).toBe(400);
    }
    const [role] = await db
      .select({ version: prompts.version })
      .from(prompts)
      .where(and(eq(prompts.key, 'system.role'), eq(prompts.active, true)));
    expect(role?.version).toBe(1);
  });

  it('refuses an administrator who lost the role on the way', async () => {
    const demoted = await signIn(app, { role: 'admin' });
    await db.update(managers).set({ role: 'manager' }).where(eq(managers.id, demoted.manager.id));

    const refused = await call('POST', '/prompts/system.role/versions', {
      as: demoted,
      body: { content: 'Новая роль' },
    });

    expect(refused.statusCode).toBe(403);
  });

  it('leaves the text after a lead as an administrator had made it before migration 0026', async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    const client = new pg.Client({ connectionString: database.url });
    await client.connect();
    try {
      // As if an administrator had written version 2 before 0026 came: 0026 is pending again.
      await client.query(
        "UPDATE prompts SET content = 'Свой текст администратора' WHERE key = 'service.after_lead' AND version = 2",
      );
      await client.query(
        `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id = (SELECT max(id) FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE})`,
      );

      expect(await runMigrations(database.url)).toEqual({ applied: 1 });

      const { rows } = await client.query<{ version: number; active: boolean; content: string }>(
        "SELECT version, active, content FROM prompts WHERE key = 'service.after_lead' ORDER BY version",
      );
      expect(rows.map((row) => [row.version, row.active])).toEqual([
        [1, false],
        [2, true],
      ]);
      expect(rows[1]!.content).toBe('Свой текст администратора');
    } finally {
      await client.end();
    }
  });
});
```

Замените содержимое `apps/api/test/prompts-store.int-spec.ts` целиком на:

```ts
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

  it('reads the active version of every prompt: the first, the second of the text after a lead', async () => {
    const active = await store.active();

    expect([...active.keys()].sort()).toEqual([...PROMPT_KEYS].sort());
    // Migration 0026 (stage 4, part 5): the manager's time to answer is in `create_lead`'s answer.
    for (const [key, prompt] of active) {
      expect(prompt.version).toBe(key === 'service.after_lead' ? 2 : 1);
    }
    expect(active.get('service.after_lead')?.content).toContain('reply_promise');
    expect(active.get('service.after_lead')?.content).not.toContain('из сообщения хода');
    expect(active.get('system.role')?.content).toContain('ассистент турфирмы');
    expect(active.get('service.greeting')?.content).toContain(
      'Ваши сообщения используются только для подбора тура.',
    );
  });

  it('adds the next version of a key and makes it the active one, leaving the others', async () => {
    const added = await store.addVersion('system.role', 'Ты — вежливый ассистент.', adminId);

    expect(added).toMatchObject({
      key: 'system.role',
      version: 2,
      active: true,
      createdBy: adminId,
    });
    expect(await versionsOf('system.role')).toEqual([
      { version: 2, active: true },
      { version: 1, active: false },
    ]);
    const active = await store.active();
    expect(active.get('system.role')).toEqual({ version: 2, content: 'Ты — вежливый ассистент.' });
    expect(active.get('system.sales')?.version).toBe(1);
  });

  it('goes back to an earlier version, and changes nothing for a version that is not there', async () => {
    expect(await store.activate('system.role', 1)).toMatchObject({ version: 1, active: true });
    expect(await store.activate('system.role', 99)).toBeUndefined();

    expect(await versionsOf('system.role')).toEqual([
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

    expect(await versionsOf('system.sales')).toEqual([
      { version: 3, active: true },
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
```

Замените содержимое `apps/api/test/migrate.int-spec.ts` целиком на:

```ts
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  MIGRATIONS_FOLDER,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
  runMigrations,
} from '../src/db/migrate.js';

import { createDatabase, dropDatabase } from './support/db-admin.js';

/** The SQLSTATE of the PostgreSQL error behind whatever the runner threw. */
function pgCode(error: unknown): string | undefined {
  let current: unknown = error;
  while (current instanceof Error) {
    if (current instanceof pg.DatabaseError) return current.code;
    current = current.cause;
  }
  return undefined;
}

/** Each test migrates a database of its own, so the order of tests does not matter. */
describe('runMigrations', () => {
  const created: string[] = [];

  async function freshDatabase(): Promise<string> {
    const { name, url } = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(name);
    return url;
  }

  async function query<T extends Record<string, unknown>>(url: string, sql: string): Promise<T[]> {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query<T>(sql)).rows;
    } finally {
      await client.end();
    }
  }

  const appliedRows = (url: string) =>
    query<{ count: string }>(
      url,
      `SELECT count(*) AS count FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
    );

  afterAll(async () => {
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('applies every migration to an empty database and records each one', async () => {
    const url = await freshDatabase();

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 27 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'ai_runs',
      'ai_turns',
      'attachments',
      'channel_events',
      'channel_watch',
      'conversation_offers',
      'conversations',
      'customer_identities',
      'customers',
      'lead_events',
      'leads',
      'login_attempts',
      'manager_sessions',
      'managers',
      'messages',
      'offers',
      'prompts',
      'searches',
      'settings',
      'settings_history',
      'supplier_countries',
      'supplier_departures',
      'supplier_errors',
      'supplier_hotels',
      'supplier_meals',
      'supplier_resorts',
      'supplier_routes',
      'suppliers',
      'tool_calls',
      'whatsapp_contacts',
      'whatsapp_session',
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_set_updated_at' ORDER BY tgname",
    );
    expect(triggers.map((row) => row.tgname)).toEqual([
      'attachments_set_updated_at',
      'conversations_set_updated_at',
      'customers_set_updated_at',
      'leads_set_updated_at',
      'managers_set_updated_at',
      'messages_set_updated_at',
      'settings_set_updated_at',
      'supplier_countries_set_updated_at',
      'supplier_departures_set_updated_at',
      'supplier_hotels_set_updated_at',
      'supplier_meals_set_updated_at',
      'supplier_resorts_set_updated_at',
      'supplier_routes_set_updated_at',
      'suppliers_set_updated_at',
    ]);
    // What the «Диалоги» section and the alerts show is announced when it changes (part 6), and
    // so are the leads (stage 4, part 3).
    const notifying = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_notify_change' ORDER BY tgname",
    );
    expect(notifying.map((row) => row.tgname)).toEqual([
      'attachments_notify_change',
      'channel_watch_notify_change',
      'conversations_notify_change',
      'lead_events_notify_change',
      'leads_notify_change',
      'messages_notify_change',
    ]);
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    // The first version of every prompt, active (stage 4, part 1); the text after a lead has its
    // second (migration 0026, stage 4, part 5).
    const prompts = await query<{ key: string; version: number; active: boolean }>(
      url,
      'SELECT key, version, active FROM prompts ORDER BY key, version',
    );
    expect(prompts).toEqual([
      { key: 'service.after_lead', version: 1, active: false },
      { key: 'service.after_lead', version: 2, active: true },
      { key: 'service.greeting', version: 1, active: true },
      { key: 'service.handoff', version: 1, active: true },
      { key: 'system.channel.whatsapp', version: 1, active: true },
      { key: 'system.role', version: 1, active: true },
      { key: 'system.sales', version: 1, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '27' }]);
  });

  it('leaves no connection of its own behind', async () => {
    const url = await freshDatabase();

    await runMigrations(url);

    const sessions = await query<{ count: string }>(
      url,
      "SELECT count(*) AS count FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
    );
    expect(sessions).toEqual([{ count: '0' }]);
  });

  it('gives up, instead of hanging, when a table it needs is locked by another session', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query(
        `LOCK TABLE ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} IN ACCESS EXCLUSIVE MODE`,
      );

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
    } finally {
      await holder.end();
    }
  });

  it('applies the lock timeout to the migration statements themselves', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    // Make the trigger migration and everything after it pending again, then hold a lock its
    // CREATE TRIGGER needs: the run stops there, before the later migrations.
    await query(url, `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id >= 2`);
    await query(url, 'DROP TRIGGER managers_set_updated_at ON managers');
    await query(
      url,
      'DROP TABLE prompts, tool_calls, ai_runs, ai_turns, conversation_offers, lead_events, leads',
    );
    await query(url, 'DROP TABLE login_attempts');
    await query(url, 'DROP TABLE settings, settings_history');
    await query(url, 'DROP TABLE offers, searches');
    await query(url, 'DROP TABLE supplier_errors');
    await query(
      url,
      'DROP TABLE attachments, messages, conversations, customer_identities, customers, channel_events',
    );
    await query(url, 'DROP SCHEMA pgboss CASCADE');
    await query(
      url,
      'DROP TABLE supplier_departures, supplier_countries, supplier_routes, supplier_resorts, supplier_meals, supplier_hotels, suppliers',
    );
    const holder = new pg.Client({ connectionString: url });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('LOCK TABLE managers IN ROW EXCLUSIVE MODE');

      const failed = await runMigrations(url, { lockTimeout: '200ms' }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('55P03');
      expect(String((failed as Error).message)).toContain('CREATE TRIGGER');
    } finally {
      await holder.end();
    }
  });

  it('reports a connection lost mid-run as an error with its cause, not as a crash', async () => {
    const url = await freshDatabase();

    const failed = await runMigrations(url, {
      onLocked: async () => {
        const admin = new pg.Client({ connectionString: url });
        await admin.connect();
        try {
          await admin.query(
            "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-migrate' AND datname = current_database()",
          );
        } finally {
          await admin.end();
        }
      },
    }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failed).toBeInstanceOf(Error);
    expect(pgCode(failed)).toBe('57P01');
    expect(await appliedRows(url).catch(() => 'no table')).toBe('no table');
  });

  it('applies every migration in one transaction: a failure after the pg-boss schema undoes it all', async () => {
    const url = await freshDatabase();
    const folder = await mkdtemp(join(tmpdir(), 'amin-migrations-'));
    try {
      await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
      const journalPath = join(folder, 'meta', '_journal.json');
      const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
        entries: { idx: number; when: number; tag: string }[];
      };
      const last = journal.entries.at(-1)!;
      journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '9999_fails' });
      await writeFile(journalPath, JSON.stringify(journal));
      await writeFile(
        join(folder, '9999_fails.sql'),
        'CREATE TABLE after_pgboss (id int);\n--> statement-breakpoint\nSELECT 1 / 0;',
      );

      const failed = await runMigrations(url, { migrationsFolder: folder }).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(pgCode(failed)).toBe('22012');
      expect(await appliedRows(url)).toEqual([{ count: '0' }]);
      const left = await query<{ name: string }>(
        url,
        "SELECT tablename AS name FROM pg_tables WHERE schemaname IN ('public', 'pgboss') UNION ALL SELECT nspname FROM pg_namespace WHERE nspname = 'pgboss'",
      );
      expect(left).toEqual([]);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it('applies nothing the second time', async () => {
    const url = await freshDatabase();
    await runMigrations(url);

    const result = await runMigrations(url);

    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '27' }]);
  });

  it('serialises two runners started at the same time: one applies, the other finds nothing', async () => {
    const url = await freshDatabase();
    const order: string[] = [];
    let release = (): void => {};
    const firstIsWorking = new Promise<void>((resolve) => {
      release = resolve;
    });

    const first = runMigrations(url, {
      onLocked: async () => {
        order.push('first locked');
        release();
        // Hold the lock longer than the second runner's lock timeout: that timeout applies to
        // the tables a migration touches, never to the wait for this lock.
        await sleep(400);
      },
    });
    await firstIsWorking;
    const second = runMigrations(url, {
      lockTimeout: '100ms',
      onLocked: () => {
        order.push('second locked');
      },
    });

    const results = await Promise.all([first, second]);

    expect(order).toEqual(['first locked', 'second locked']);
    expect(results).toEqual([{ applied: 27 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '27' }]);
  });
});
```

Замените содержимое `apps/api/test/ai-tables.int-spec.ts` целиком на:

```ts
import { randomBytes } from 'node:crypto';
import { RECHECK_STATUSES, type SearchQuery } from '@amin/contracts';
import { asc, eq, inArray, like } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import {
  aiRuns,
  aiTurns,
  conversationOffers,
  conversations,
  customers,
  LEAD_RECHECK_STATUSES,
  leadEvents,
  leads,
  messages,
  type NewLead,
  offers,
  PROMPT_KEYS,
  prompts,
  searches,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';

const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-ai-tables-${runId}-`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

/** Rejections are the subject here: returns what an insert, update or delete threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

/** The constraint a statement broke, and how. */
async function violation(work: Promise<unknown>) {
  const error = findPgError(await rejection(work));
  return { code: error?.code, constraint: error?.constraint };
}

describe('the tables of the AI and the leads', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;
  /** Customers this file created: their conversations go with them, after their leads. */
  const created: string[] = [];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    if (created.length > 0) {
      // Leads hold their conversation, customer and offer: they go first.
      await db.delete(leads).where(inArray(leads.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newConversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!;
  };
  const newMessage = async (
    conversationId: string,
    author: 'customer' | 'ai' | 'manager' = 'customer',
    handoffFinal = false,
  ) => {
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: author === 'customer' ? 'in' : 'out',
        author,
        type: 'text',
        text: 'Здравствуйте',
        externalId: `test-ai-tables-${crypto.randomUUID()}`,
        status: author === 'customer' ? 'received' : 'queued',
        occurredAt: new Date(),
        handoffFinal,
      })
      .returning();
    return message!;
  };
  /** A search with `count` offers; the ids of the offers, cheapest first. */
  const newOffers = async (count = 2) => {
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: count,
        supplierResults: [],
        durationMs: 10,
      })
      .returning({ id: searches.id });
    const rows = await db
      .insert(offers)
      .values(
        Array.from({ length: count }, (_, index) => ({
          searchId: search!.id,
          rank: index + 1,
          supplierId: kompasId,
          externalOfferId: `0x${index}`,
          request: {},
          hotelExternalId: '1',
          hotelName: 'Hotel',
          resortExternalId: '2',
          resortName: 'Resort',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: 1000 + index,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
        })),
      )
      .returning({ id: offers.id });
    return { searchId: search!.id, offerIds: rows.map((row) => row.id) };
  };
  const lead = (
    conversation: { id: string; customerId: string },
    offerId: string,
    overrides: Partial<NewLead> = {},
  ): NewLead => ({
    conversationId: conversation.id,
    customerId: conversation.customerId,
    offerId,
    source: 'ai',
    priceAtSearch: 1000,
    priceAtRecheck: 1000,
    recheckStatus: 'same',
    currency: 'USD',
    customerName: 'Айгуль',
    phone: '996555123456',
    ...overrides,
  });

  it('runs one turn of a conversation at a time, and ends a turn with its time', async () => {
    const conversation = await newConversation();
    const leaseUntil = new Date(Date.now() + 60_000);
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil })
      .returning();

    expect(turn).toMatchObject({ status: 'running', restarts: 0, finishedAt: null });
    expect(
      await violation(db.insert(aiTurns).values({ conversationId: conversation.id, leaseUntil })),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'ai_turns_running_key' });
    expect(
      await violation(db.update(aiTurns).set({ status: 'done' }).where(eq(aiTurns.id, turn!.id))),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'ai_turns_finished_at_check' });

    await db
      .update(aiTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTurns.id, turn!.id));
    await db.insert(aiTurns).values({ conversationId: conversation.id, leaseUntil });

    expect(
      (
        await db
          .select({ status: aiTurns.status })
          .from(aiTurns)
          .where(eq(aiTurns.conversationId, conversation.id))
          .orderBy(asc(aiTurns.createdAt))
      ).map((row) => row.status),
    ).toEqual(['done', 'running']);
  });

  it('keeps a run with its counts and tool calls, and removes them with the conversation', async () => {
    const conversation = await newConversation();
    const question = await newMessage(conversation.id);
    const reply = await newMessage(conversation.id, 'ai');
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil: new Date(Date.now() + 60_000) })
      .returning();
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation.id,
        triggerMessageId: question.id,
        model: 'gpt-6-luna',
        effort: 'low',
        promptVersions: { 'system.role': 1, 'system.sales': 2 },
      })
      .returning();
    await db.insert(toolCalls).values({
      aiRunId: run!.id,
      step: 1,
      name: 'search_tours',
      input: { country: 'Турция' },
      output: { offers: [] },
      status: 'ok',
      durationMs: 1200,
    });

    expect(run).toMatchObject({
      status: 'running',
      steps: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      replyMessageId: null,
      finishedAt: null,
    });

    await db
      .update(aiRuns)
      .set({
        status: 'replied',
        replyMessageId: reply.id,
        steps: 2,
        inputTokens: 12_000,
        cacheReadTokens: 4500,
        cacheWriteTokens: 1500,
        outputTokens: 600,
        reasoningTokens: 200,
        costUsd: 0.00053125,
        durationMs: 3400,
        finishedAt: new Date(),
      })
      .where(eq(aiRuns.id, run!.id));
    const [replied] = await db.select().from(aiRuns).where(eq(aiRuns.id, run!.id));
    expect(replied).toMatchObject({
      costUsd: 0.00053125,
      promptVersions: { 'system.role': 1, 'system.sales': 2 },
    });
    expect(
      await violation(
        db.insert(aiRuns).values({
          turnId: turn!.id,
          conversationId: conversation.id,
          replyMessageId: reply.id,
          model: 'gpt-6-luna',
          effort: 'low',
        }),
      ),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'ai_runs_reply_message_id_key' });
    expect(
      await violation(
        db.insert(toolCalls).values({
          aiRunId: run!.id,
          step: 0,
          name: 'search_tours',
          input: {},
          status: 'ok',
          durationMs: 1,
        }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'tool_calls_step_check' });

    await db.delete(conversations).where(eq(conversations.id, conversation.id));

    expect(await db.select().from(aiRuns).where(eq(aiRuns.id, run!.id))).toEqual([]);
    expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, run!.id))).toEqual([]);
    expect(await db.select().from(aiTurns).where(eq(aiTurns.id, turn!.id))).toEqual([]);
  });

  it('numbers the offers shown to a conversation once each, and drops a number with its offer', async () => {
    const conversation = await newConversation();
    const { searchId, offerIds } = await newOffers(2);
    await db.insert(conversationOffers).values([
      { conversationId: conversation.id, number: 1, offerId: offerIds[0]! },
      { conversationId: conversation.id, number: 2, offerId: offerIds[1]! },
    ]);

    expect(
      await violation(
        db
          .insert(conversationOffers)
          .values({ conversationId: conversation.id, number: 2, offerId: offerIds[0]! }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversation_offers_conversation_id_number_key',
    });
    expect(
      await violation(
        db
          .insert(conversationOffers)
          .values({ conversationId: conversation.id, number: 3, offerId: offerIds[1]! }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversation_offers_conversation_id_offer_id_key',
    });

    await db.delete(searches).where(eq(searches.id, searchId));

    expect(
      await db
        .select()
        .from(conversationOffers)
        .where(eq(conversationOffers.conversationId, conversation.id)),
    ).toEqual([]);
  });

  it('makes one lead of a conversation and an offer, and keeps the offer while the lead is there', async () => {
    const conversation = await newConversation();
    const { searchId, offerIds } = await newOffers(1);
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [made] = await db
      .insert(leads)
      .values(lead(conversation, offerIds[0]!, { createdAt: earlier, updatedAt: earlier }))
      .returning();

    expect(made).toMatchObject({
      status: 'new',
      priceAtSearch: 1000,
      priceAtRecheck: 1000,
      supplierBookingRef: null,
      commissionAmount: null,
      assignedManagerId: null,
    });
    expect(await violation(db.insert(leads).values(lead(conversation, offerIds[0]!)))).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'leads_conversation_id_offer_id_key',
    });
    // The offer and its search stay: a mistaken delete fails instead of taking them away.
    // ON DELETE RESTRICT answers with restrict_violation (23001), not 23503.
    expect(await violation(db.delete(offers).where(eq(offers.id, offerIds[0]!)))).toEqual({
      code: '23001',
      constraint: 'leads_offer_id_offers_id_fk',
    });
    expect(await violation(db.delete(searches).where(eq(searches.id, searchId)))).toEqual({
      code: '23001',
      constraint: 'leads_offer_id_offers_id_fk',
    });

    const [changed] = await db
      .update(leads)
      .set({ status: 'in_progress' })
      .where(eq(leads.id, made!.id))
      .returning();
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
    await db
      .insert(leadEvents)
      .values({ leadId: made!.id, fromStatus: 'new', toStatus: 'in_progress', comment: 'звоню' });
    await db.delete(leads).where(eq(leads.id, made!.id));
    expect(await db.select().from(leadEvents).where(eq(leadEvents.leadId, made!.id))).toEqual([]);
  });

  it.each([
    ['a price of the recheck without a recheck that found one', { recheckStatus: 'unconfirmed' }],
    ['no price of the recheck when it found one', { priceAtRecheck: null }],
    ['a negative price', { priceAtSearch: -1 }],
    ['an empty name', { customerName: '' }],
    ['a phone not in the stored form', { phone: '+996555123456' }],
    ['an unknown status', { status: 'won' as 'new' }],
  ] as const)('refuses a lead with %s', async (_name, overrides) => {
    const conversation = await newConversation();
    const { offerIds } = await newOffers(1);

    const { code } = await violation(
      db.insert(leads).values(lead(conversation, offerIds[0]!, overrides)),
    );

    expect(code).toBe(PgErrorCode.checkViolation);
  });

  it('knows the same outcomes of a recheck as the API', () => {
    expect(LEAD_RECHECK_STATUSES).toEqual(RECHECK_STATUSES);
  });

  it('marks only a reply of the AI as the last before the handoff', async () => {
    const conversation = await newConversation();

    expect((await newMessage(conversation.id, 'ai', true)).handoffFinal).toBe(true);
    expect((await newMessage(conversation.id)).handoffFinal).toBe(false);
    expect(await violation(newMessage(conversation.id, 'manager', true))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'messages_handoff_final_check',
    });
  });

  it('starts a conversation with no turn of the AI due, and sets both times of one together', async () => {
    const conversation = await newConversation();

    expect(conversation).toMatchObject({ aiDueAt: null, aiSeriesStartedAt: null, aiFailures: 0 });
    expect(
      await violation(
        db
          .update(conversations)
          .set({ aiDueAt: new Date() })
          .where(eq(conversations.id, conversation.id)),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'conversations_ai_due_at_check' });
  });

  it('has an active version of every prompt, the first or (the text after a lead, migration 0026) the second, and no second active version of a key', async () => {
    const rows = await db
      .select({ key: prompts.key, version: prompts.version, createdBy: prompts.createdBy })
      .from(prompts)
      .where(eq(prompts.active, true));

    expect(rows.map((row) => row.key).sort()).toEqual([...PROMPT_KEYS].sort());
    expect(
      rows.every(
        (row) =>
          row.version === (row.key === 'service.after_lead' ? 2 : 1) && row.createdBy === null,
      ),
    ).toBe(true);
    expect(
      await violation(
        db
          .insert(prompts)
          .values({ key: 'system.role', version: 99, content: 'Другая роль', active: true }),
      ),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'prompts_key_active_key' });
    expect(
      await violation(db.insert(prompts).values({ key: 'system.role', version: 99, content: '' })),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'prompts_content_check' });
    expect(
      await violation(
        db
          .insert(prompts)
          .values({ key: 'system.other' as 'system.role', version: 1, content: 'Текст' }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'prompts_key_check' });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts`

Expected: FAIL. `prompts-api.int-spec.ts` — восемь тестов: `TypeError: PROMPT_KEYS is not iterable` (контракта ещё нет), `AssertionError: expected 404 to be 403`, `expected 404 to be 200`, `expected 404 to be 201`, `expected 404 to be 400` (маршрутов нет), `AssertionError: expected [ [ 1, true ] ] to deeply equal [ [ 1, false ], [ 2, true ] ]` (миграции 0026 нет); `prompts-store.int-spec.ts` — `AssertionError: expected 1 to be 2`; `migrate.int-spec.ts` — `expected { applied: 26 } to deeply equal { applied: 27 }`, `expected [ { count: '26' } ] to deeply equal [ { count: '27' } ]` и другие; `Test Files  3 failed (3)`, `Tests  12 failed | 12 passed (24)` — так прогон показал до того, как в задачу вошёл `ai-tables.int-spec.ts` (см. «Откуда взят код плана»); его тест действующих версий падает по той же причине — версия `service.after_lead` ещё первая.

- [ ] **Step 3: Создать файл миграции**

Run: `pnpm --filter @amin/api db:generate --custom --name after_lead_prompt`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0026_after_lead_prompt.sql 🚀`.

- [ ] **Step 4: Написать миграцию и реализацию**

Замените содержимое `apps/api/drizzle/0026_after_lead_prompt.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: the second version of the
-- text after a lead (stage 4, part 5). The first one (migration 0023) told the AI to name the
-- manager's time to answer "from the message of the turn", but that time comes in the answer of
-- `create_lead` (`reply_promise`). Only a text nobody edited is replaced: when an administrator has
-- written a version of their own, or gone back to the first one after it, nothing changes.
UPDATE prompts SET active = false
WHERE key = 'service.after_lead' AND version = 1 AND active
  AND NOT EXISTS (SELECT 1 FROM prompts p WHERE p.key = 'service.after_lead' AND p.version > 1);
--> statement-breakpoint
INSERT INTO prompts (key, version, content, active)
SELECT 'service.after_lead', 2, $prompt$Заявка создана. Коротко подтверди её клиенту: отель, дата вылета, ночи и цена из заявки. Скажи, что цена актуальна на момент подбора и менеджер подтвердит её при бронировании, и назови срок ответа менеджера из reply_promise в ответе create_lead. Новых вопросов не задавай.$prompt$, true
WHERE NOT EXISTS (SELECT 1 FROM prompts WHERE key = 'service.after_lead' AND active);
```

Создайте `packages/contracts/src/prompts.ts`:

```ts
import * as z from 'zod';

/*
 * The prompts of the AI in the «AI» section (spec, sections 4 «Управление», 7 and 9: `GET
 * /prompts`, `POST /prompts/:key/versions`, `POST /prompts/:key/activate`; stage 4, part 5):
 * administrators only. Every edit is a new version, and going back makes an earlier one active.
 * The rules of prices, leads and safety are code, not a prompt: no edit here can drop them. The
 * keys and the longest text are the API's table's own (a test checks the two agree).
 */

/**
 * The parts of the prompt: `system.*` go into every request, in this order; `service.greeting`
 * into the first turn of a conversation; `service.handoff` is what the customer gets when the AI
 * fails twice; `service.after_lead` tells the AI what to say once a lead is made.
 */
export const PROMPT_KEYS = [
  'system.role',
  'system.sales',
  'system.channel.whatsapp',
  'service.greeting',
  'service.handoff',
  'service.after_lead',
] as const;
export type PromptKey = (typeof PROMPT_KEYS)[number];
/** The largest number of a version: the column is an `integer`. */
export const PROMPT_VERSION_MAX = 2_147_483_647;

/** The longest text of one version, in characters. */
export const PROMPT_CONTENT_MAX = 20_000;
/** Versions of a key on a page of its history. */
export const PROMPT_VERSIONS_PAGE_SIZE = 20;

const Iso = z.iso.datetime({ offset: true });

/** A version as the history of a key lists it: without its text, which may be long. */
export const PromptVersionSummarySchema = z.object({
  version: z.int().min(1),
  active: z.boolean(),
  /** Characters of its text. */
  length: z.int().min(0),
  createdAt: Iso,
  /** The administrator who wrote it; null for the first versions (a migration) or one removed. */
  createdBy: z.string().nullable(),
});
export type PromptVersionSummary = z.infer<typeof PromptVersionSummarySchema>;

/** One version with its text. */
export const PromptVersionSchema = PromptVersionSummarySchema.extend({
  key: z.enum(PROMPT_KEYS),
  content: z.string(),
});
export type PromptVersion = z.infer<typeof PromptVersionSchema>;

/** A key with its active version and how many versions it has. */
export const PromptSummarySchema = z.object({
  key: z.enum(PROMPT_KEYS),
  /** Null only if the database has none (a migration gives every key its first one). */
  active: PromptVersionSchema.nullable(),
  versions: z.int().min(0),
});
export type PromptSummary = z.infer<typeof PromptSummarySchema>;

/** Response of `GET /api/prompts`: every key, in the order of PROMPT_KEYS. */
export const PromptListResponseSchema = z.object({ prompts: z.array(PromptSummarySchema) });
export type PromptListResponse = z.infer<typeof PromptListResponseSchema>;

/** Query of `GET /api/prompts/:key/versions`: newest first, the versions below `before`. */
export const PromptVersionsQuerySchema = z.object({
  before: z.coerce.number().int().min(2).max(PROMPT_VERSION_MAX).optional(),
});
export type PromptVersionsQuery = z.infer<typeof PromptVersionsQuerySchema>;

/** Response of `GET /api/prompts/:key/versions`. */
export const PromptVersionsResponseSchema = z.object({
  versions: z.array(PromptVersionSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: z.int().nullable(),
});
export type PromptVersionsResponse = z.infer<typeof PromptVersionsResponseSchema>;

/** Body of `POST /api/prompts/:key/versions`: the text of the new version, kept as typed. */
export const NewPromptVersionSchema = z.strictObject({
  content: z
    .string()
    .max(PROMPT_CONTENT_MAX)
    .refine((content) => content.trim() !== '', { message: 'Not only spaces' }),
});
export type NewPromptVersion = z.infer<typeof NewPromptVersionSchema>;

/** Body of `POST /api/prompts/:key/activate`: the version to make the active one. */
export const ActivatePromptSchema = z.strictObject({
  version: z.int().min(1).max(PROMPT_VERSION_MAX),
});
export type ActivatePrompt = z.infer<typeof ActivatePromptSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './ai-models.js';
export * from './ai-trace.js';
export * from './alerts.js';
export * from './auth.js';
export * from './channels.js';
export * from './conversation-refresh.js';
export * from './conversations.js';
export * from './deliveries.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './leads.js';
export * from './managers.js';
export * from './phone-numbers.js';
export * from './prompts.js';
export * from './realtime.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

Замените содержимое `apps/api/src/ai/prompts-store.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, max, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { PROMPT_CONTENT_MAX, type PromptKey, type PromptRow, prompts } from '../db/schema.js';

/**
 * How long a process reuses the active prompts it read (like the settings: up to 30 seconds). An
 * edit in the «AI» section (web) reaches the worker's next turn within this time; the process that
 * made it forgets what it read at once.
 */
export const PROMPTS_CACHE_MS = 30_000;

/** The active version of one prompt: what a turn builds its request from. */
export interface ActivePrompt {
  version: number;
  content: string;
}

/** The active version of every prompt that has one, by key. */
export type ActivePrompts = ReadonlyMap<PromptKey, ActivePrompt>;

/** A version too long or empty: the edit is refused before anything is written. */
export class PromptContentError extends Error {
  override readonly name = 'PromptContentError';
}

/**
 * The versions of the prompts (`prompts`). Reading: the active version of every key, one query,
 * kept PROMPTS_CACHE_MS. Writing: an edit adds the next version of its key and makes it the active
 * one; going back makes an earlier version active. Each write is one short transaction under a
 * transaction-level advisory lock of its key, so two edits of a key at once get versions one after
 * the other and exactly one active version (the partial unique index `prompts_key_active_key`
 * would refuse a second one anyway). Who may write is the caller's business: the «AI» section
 * writes in its own transaction under the access lock of the administrators (`addVersionIn`,
 * `activateIn`; PromptsAdmin, part 5).
 */
@Injectable()
export class PromptsStore {
  #cached: ActivePrompts | undefined;
  /** When #cached was read (performance.now()). */
  #readAt = 0;
  /** Bumped by every write of this process: a read that started before it is not kept. */
  #generation = 0;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * The active version of every prompt; from the cache when it is fresh. When the database does not
   * answer, the versions read before (however old) — a turn goes on with them; with none read yet,
   * the failure.
   */
  async active(): Promise<ActivePrompts> {
    if (this.#cached !== undefined && performance.now() - this.#readAt < PROMPTS_CACHE_MS) {
      return this.#cached;
    }
    const generation = this.#generation;
    const startedAt = performance.now();
    let rows: { key: PromptKey; version: number; content: string }[];
    try {
      rows = await this.db
        .select({ key: prompts.key, version: prompts.version, content: prompts.content })
        .from(prompts)
        .where(eq(prompts.active, true));
    } catch (error) {
      // The database did not answer: the versions read before stay in force, as the settings do.
      if (this.#cached !== undefined) return this.#cached;
      throw error;
    }
    const read: ActivePrompts = new Map(
      rows.map((row) => [row.key, { version: row.version, content: row.content }]),
    );
    if (generation === this.#generation) {
      this.#cached = read;
      this.#readAt = startedAt;
    }
    return read;
  }

  /** Every version of a key, newest first. */
  async versions(key: PromptKey): Promise<PromptRow[]> {
    return this.db
      .select()
      .from(prompts)
      .where(eq(prompts.key, key))
      .orderBy(desc(prompts.version));
  }

  /**
   * Adds the next version of `key` with `content` and makes it the active one. `createdBy` — the
   * administrator who wrote it. Throws PromptContentError for a text that is empty (only spaces)
   * or longer than PROMPT_CONTENT_MAX.
   */
  async addVersion(key: PromptKey, content: string, createdBy: string | null): Promise<PromptRow> {
    const row = await withTransaction(this.pool, (tx) =>
      this.addVersionIn(tx, key, content, createdBy),
    );
    this.invalidate();
    return row;
  }

  /**
   * `addVersion` in the caller's transaction (the «AI» section's, under the access lock of the
   * administrators, part 5). The caller calls `invalidate` once it commits.
   */
  async addVersionIn(
    tx: Tx,
    key: PromptKey,
    content: string,
    createdBy: string | null,
  ): Promise<PromptRow> {
    if (content.trim() === '' || content.length > PROMPT_CONTENT_MAX) {
      throw new PromptContentError(
        `A prompt is 1 to ${PROMPT_CONTENT_MAX} characters, not only spaces`,
      );
    }
    await lockKey(tx, key);
    const [last] = await tx
      .select({ version: max(prompts.version) })
      .from(prompts)
      .where(eq(prompts.key, key));
    await tx
      .update(prompts)
      .set({ active: false })
      .where(and(eq(prompts.key, key), eq(prompts.active, true)));
    const [added] = await tx
      .insert(prompts)
      .values({ key, version: (last?.version ?? 0) + 1, content, active: true, createdBy })
      .returning();
    return added!;
  }

  /**
   * Makes `version` of `key` the active one (going back to an earlier text). Returns it, or
   * undefined when the key has no such version (nothing changes then).
   */
  async activate(key: PromptKey, version: number): Promise<PromptRow | undefined> {
    const row = await withTransaction(this.pool, (tx) => this.activateIn(tx, key, version));
    this.invalidate();
    return row;
  }

  /** `activate` in the caller's transaction; the caller calls `invalidate` once it commits. */
  async activateIn(tx: Tx, key: PromptKey, version: number): Promise<PromptRow | undefined> {
    await lockKey(tx, key);
    const [wanted] = await tx
      .select({ id: prompts.id })
      .from(prompts)
      .where(and(eq(prompts.key, key), eq(prompts.version, version)));
    if (wanted === undefined) return undefined;
    await tx
      .update(prompts)
      .set({ active: false })
      .where(and(eq(prompts.key, key), eq(prompts.active, true)));
    const [activated] = await tx
      .update(prompts)
      .set({ active: true })
      .where(eq(prompts.id, wanted.id))
      .returning();
    return activated;
  }

  /**
   * Makes what was read stale: the next `active` reads again. What was read is still given while
   * the database does not answer.
   */
  invalidate(): void {
    this.#generation += 1;
    this.#readAt = Number.NEGATIVE_INFINITY;
  }
}

/** Serializes the writes of one key until the end of the transaction. */
async function lockKey(tx: Tx, key: PromptKey): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('amin.prompts'), hashtext(${key}))`);
}
```

Создайте `apps/api/src/ai/prompts-admin.ts`:

```ts
import {
  PROMPT_KEYS,
  PROMPT_VERSIONS_PAGE_SIZE,
  type PromptKey,
  type PromptListResponse,
  type PromptVersion,
  type PromptVersionsResponse,
  type PromptVersionSummary,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, lt, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { Db } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { type Manager, managers, type PromptRow, prompts } from '../db/schema.js';
import { ActorNotAdminError, underAdminAccessLock } from '../managers/manager-accounts.service.js';
import { PromptContentError, PromptsStore } from './prompts-store.js';

/** The columns of a version the section lists, with the name of the administrator who wrote it. */
const SUMMARY = {
  version: prompts.version,
  active: prompts.active,
  length: sql<number>`char_length(${prompts.content})`.mapWith(Number),
  createdAt: prompts.createdAt,
  createdBy: managers.name,
};

function summaryOf(row: {
  version: number;
  active: boolean;
  length: number;
  createdAt: Date;
  createdBy: string | null;
}): PromptVersionSummary {
  return {
    version: row.version,
    active: row.active,
    length: row.length,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function versionOf(row: PromptRow, createdBy: string | null): PromptVersion {
  return {
    key: row.key,
    content: row.content,
    ...summaryOf({ ...row, length: row.content.length, createdBy }),
  };
}

/**
 * What an administrator does with the prompts in the «AI» section (spec, section 9; stage 4, part
 * 5). Reading: every key with its active version (a few rows: the partial unique index of the
 * active ones), the history of a key page by page without the texts (the carry of part 1: a text
 * may be 20 000 characters), one version with its text. Writing: a new version, or an earlier one
 * made active again — each in one transaction under the access lock of the administrators
 * (underAdminAccessLock: one who has just lost the role cannot finish), then the cache of the
 * prompts of this process is dropped; the worker reads the new text within PROMPTS_CACHE_MS. The
 * version records who wrote it; every change and every refusal is logged with the ids, the key
 * and the version — never the text.
 */
@Injectable()
export class PromptsAdmin {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly store: PromptsStore,
    @InjectPinoLogger(PromptsAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** Every key, in the order of PROMPT_KEYS, with its active version and its number of versions. */
  async list(): Promise<PromptListResponse> {
    const [active, counts] = await Promise.all([
      this.db
        .select({ row: prompts, createdBy: managers.name })
        .from(prompts)
        .leftJoin(managers, eq(managers.id, prompts.createdBy))
        .where(eq(prompts.active, true)),
      this.db.select({ key: prompts.key, versions: count() }).from(prompts).groupBy(prompts.key),
    ]);
    return {
      prompts: PROMPT_KEYS.map((key) => {
        const found = active.find((item) => item.row.key === key);
        return {
          key,
          active: found === undefined ? null : versionOf(found.row, found.createdBy),
          versions: counts.find((item) => item.key === key)?.versions ?? 0,
        };
      }),
    };
  }

  /** A page of the versions of `key`, newest first, below `before`. */
  async versions(key: PromptKey, before?: number): Promise<PromptVersionsResponse> {
    const rows = await this.db
      .select(SUMMARY)
      .from(prompts)
      .leftJoin(managers, eq(managers.id, prompts.createdBy))
      .where(
        and(eq(prompts.key, key), before === undefined ? undefined : lt(prompts.version, before)),
      )
      .orderBy(desc(prompts.version))
      // One more than a page: whether an older page exists, without counting.
      .limit(PROMPT_VERSIONS_PAGE_SIZE + 1);
    const page = rows.slice(0, PROMPT_VERSIONS_PAGE_SIZE);
    return {
      versions: page.map(summaryOf),
      nextBefore: rows.length > PROMPT_VERSIONS_PAGE_SIZE ? (page.at(-1)?.version ?? null) : null,
    };
  }

  /** One version with its text; undefined when the key has no such version. */
  async version(key: PromptKey, version: number): Promise<PromptVersion | undefined> {
    const [found] = await this.db
      .select({ row: prompts, createdBy: managers.name })
      .from(prompts)
      .leftJoin(managers, eq(managers.id, prompts.createdBy))
      .where(and(eq(prompts.key, key), eq(prompts.version, version)));
    return found === undefined ? undefined : versionOf(found.row, found.createdBy);
  }

  /** A new version of `key`, written by `actor`, made the active one. */
  async addVersion(actor: Manager, key: PromptKey, content: string): Promise<PromptVersion> {
    let row: PromptRow;
    try {
      row = await underAdminAccessLock(this.pool, actor.id, (tx) =>
        this.store.addVersionIn(tx, key, content, actor.id),
      );
    } catch (error) {
      this.#refused(actor, key, error);
      throw error;
    }
    this.store.invalidate();
    this.logger.info(
      { actorId: actor.id, key, version: row.version, length: row.content.length },
      'prompt version added',
    );
    return versionOf(row, actor.name);
  }

  /** Makes `version` of `key` the active one; undefined when there is no such version. */
  async activate(
    actor: Manager,
    key: PromptKey,
    version: number,
  ): Promise<PromptVersion | undefined> {
    let row: PromptRow | undefined;
    try {
      row = await underAdminAccessLock(this.pool, actor.id, (tx) =>
        this.store.activateIn(tx, key, version),
      );
    } catch (error) {
      this.#refused(actor, key, error);
      throw error;
    }
    if (row === undefined) {
      this.logger.warn({ actorId: actor.id, key, version }, 'prompt version not found');
      return undefined;
    }
    this.store.invalidate();
    this.logger.info({ actorId: actor.id, key, version }, 'prompt version activated');
    return this.version(key, version);
  }

  #refused(actor: Manager, key: PromptKey, error: unknown): void {
    if (error instanceof ActorNotAdminError || error instanceof PromptContentError) {
      this.logger.warn({ actorId: actor.id, key, reason: error.name }, 'prompt change refused');
    }
  }
}
```

Создайте `apps/api/src/ai/prompts.controller.ts`:

```ts
import {
  type ActivatePrompt,
  ActivatePromptSchema,
  type NewPromptVersion,
  NewPromptVersionSchema,
  PROMPT_KEYS,
  PROMPT_VERSION_MAX,
  type PromptKey,
  type PromptListResponse,
  type PromptVersion,
  type PromptVersionsQuery,
  PromptVersionsQuerySchema,
  type PromptVersionsResponse,
} from '@amin/contracts';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { PromptsAdmin } from './prompts-admin.js';
import { PromptContentError } from './prompts-store.js';

/** A key the code does not have is a missing prompt (404), like a missing version. */
function knownKey(key: string): PromptKey {
  const found = PROMPT_KEYS.find((candidate) => candidate === key);
  if (found === undefined) throw new NotFoundException('No such prompt');
  return found;
}

const versionPipe = new ZodValidationPipe(z.coerce.number().int().min(1).max(PROMPT_VERSION_MAX));

/** The same answer the role guard gives; a text the store refuses is a malformed request. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  if (error instanceof PromptContentError) return new BadRequestException(error.message);
  return error;
}

/**
 * The prompts of the «AI» section (spec, section 9: `GET /prompts`, `POST /prompts/:key/versions`,
 * `POST /prompts/:key/activate`; stage 4, part 5): administrators only, like the models and the
 * settings of the AI. The history of a key comes page by page without the texts; one version is
 * read with its text.
 */
@Controller('prompts')
@Roles('admin')
export class PromptsController {
  constructor(private readonly prompts: PromptsAdmin) {}

  @Get()
  list(): Promise<PromptListResponse> {
    return this.prompts.list();
  }

  @Get(':key/versions')
  versions(
    @Param('key') key: string,
    @Query(new ZodValidationPipe(PromptVersionsQuerySchema)) query: PromptVersionsQuery,
  ): Promise<PromptVersionsResponse> {
    return this.prompts.versions(knownKey(key), query.before);
  }

  @Get(':key/versions/:version')
  async version(
    @Param('key') key: string,
    @Param('version', versionPipe) version: number,
  ): Promise<PromptVersion> {
    const found = await this.prompts.version(knownKey(key), version);
    if (found === undefined) throw new NotFoundException('No such version');
    return found;
  }

  /** A new version, made the active one at once: answers with it. */
  @Post(':key/versions')
  async add(
    @Param('key') key: string,
    @Body(new ZodValidationPipe(NewPromptVersionSchema)) body: NewPromptVersion,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PromptVersion> {
    const known = knownKey(key);
    try {
      return await this.prompts.addVersion(auth.manager, known, body.content);
    } catch (error) {
      throw toHttpError(error);
    }
  }

  /** Going back: an earlier version becomes the active one. Answers with it. */
  @Post(':key/activate')
  @HttpCode(HttpStatus.OK)
  async activate(
    @Param('key') key: string,
    @Body(new ZodValidationPipe(ActivatePromptSchema)) body: ActivatePrompt,
    @CurrentAuth() auth: AuthContext,
  ): Promise<PromptVersion> {
    const known = knownKey(key);
    let activated: PromptVersion | undefined;
    try {
      activated = await this.prompts.activate(auth.manager, known, body.version);
    } catch (error) {
      throw toHttpError(error);
    }
    if (activated === undefined) throw new NotFoundException('No such version');
    return activated;
  }
}
```

Замените содержимое `apps/api/src/ai/ai-admin.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { AiTraceController } from './ai-trace.controller.js';
import { AiTraces } from './ai-trace.js';
import { AiModule } from './ai.module.js';
import { ModelsController } from './models.controller.js';
import { PromptsAdmin } from './prompts-admin.js';
import { PromptsController } from './prompts.controller.js';

/**
 * What the admin panel reads and changes of the AI: web only. The models (part 1) and the prompts
 * (part 5, from AiModule's store) for administrators; the traces of the turns (part 5) for every
 * manager: each controller says who. The costs get their routes in part 5 as well.
 */
@Module({
  imports: [AiModule],
  controllers: [ModelsController, AiTraceController, PromptsController],
  providers: [AiTraces, PromptsAdmin],
})
export class AiAdminModule {}
```

Run: `pnpm --filter @amin/api db:check`

Expected: `Everything's fine 🐶🔥`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts`

Expected: PASS. `Test Files  4 passed (4)` и `Tests  38 passed (38)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  238 passed (238)` и `Tests  2691 passed (2691)`.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src/prompts.ts packages/contracts/src/index.ts apps/api/src/ai/prompts-store.ts apps/api/src/ai/prompts-admin.ts apps/api/src/ai/prompts.controller.ts apps/api/src/ai/ai-admin.module.ts apps/api/drizzle/0026_after_lead_prompt.sql apps/api/drizzle/meta/0026_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts
git commit -m "feat(ai): the prompts in the API for administrators; migration 0026: the text after a lead names reply_promise" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 4: Расход AI и его сбои: `GET /api/usage`, `GET /api/usage/today`, `GET /api/errors/ai`

Спецификация, разделы 9 и 15 (`GET /usage`; «Ошибки» — сбои инструментов), переносы частей 2 и 4. Только `admin`.

- `GET /api/usage?from&to` — проходы ходов по дням Бишкека и моделям: число, токены (вход, из кеша, в кеш, выход) и доллары; по умолчанию последние 30 дней, не больше 92; `from` и `to` — оба или ни одного. Диапазон времени по `ai_runs_created_at_idx`; день считается выражением с часовым поясом-литералом (одно и то же выражение в `SELECT` и `GROUP BY`). Стоимость каждого прохода посчитана при записи по ценам `AI_MODELS` того времени — смена цен в коде прошлые дни не меняет.
- `GET /api/usage/today` — сегодня по Бишкеку: включён ли AI, модель и уровень рассуждения, потрачено и дневной предел, исчерпан ли он, и сколько диалогов ждут менеджера из-за того, что ход не начался (`ai_no_key`, `ai_budget` — частичный индекс `conversations_attention_idx`). Это оповещение администратору (перенос части 4: «о дневном пределе и об отсутствии ключа») — его показывает админка (задача 8).
- `GET /api/errors/ai?before&limit` — сбои AI во вкладке «Ошибки» (переносы частей 2 и 4): проходы `failed` с кодом и вызовы инструментов `status = 'error'` за 30 дней, новые сверху, страницами по времени и id. Каждая половина читает свой индекс (`ai_runs_created_at_idx` — диапазон дней, `tool_calls_error_created_at_idx` — частичный) не больше страницы, затем они сливаются. Клиент — по имени, которое он назвал, **никогда по номеру**; код — наш, без текста модели и поставщика. Сводка вкладок (`GET /api/errors/summary`) не меняется: у вкладки AI счётчика нет.

Перенос итоговой проверки части 4: «вернуть AI» (`ConversationModes.returnToAi`) обнуляет `ai_failures` — диалог, возвращённый AI, начинает счёт сбоев подряд заново; пометка `ai_failed` при упавшей передаче — в часть 6 (миграция — номер от координатора).

**Files:**
- Create: `packages/contracts/src/ai-usage.ts`, `apps/api/src/ai/ai-usage.ts`, `apps/api/src/ai/usage.controller.ts`, `apps/api/src/error-log/ai-failures.ts`
- Modify: `apps/api/src/conversations/conversation-modes.ts` (весь файл), `packages/contracts/src/index.ts` (весь файл), `apps/api/src/ai/ai-admin.module.ts` (весь файл), `apps/api/src/error-log/error-log.controller.ts` (весь файл), `apps/api/src/error-log/error-log.module.ts` (весь файл)
- Test: `apps/api/test/ai-usage-api.int-spec.ts` (новый), `apps/api/test/conversation-modes.int-spec.ts` (весь файл: обнуление сбоев при «вернуть AI», перенос итоговой проверки части 4)

**Interfaces:**
- Consumes: `bishkekDayStart` (`ai-turns.ts`, часть 4), `AiRunFixtures` (задача 2).
- Produces: `USAGE_MAX_DAYS`, `USAGE_DEFAULT_DAYS`, `UsageQuerySchema`, `UsageDaySchema`, `UsageResponseSchema`, `AiTodaySchema`, `AI_FAILURES_DAYS`, `AI_FAILURE_KINDS`, `AiFailuresQuerySchema`, `AiFailureSchema`, `AiFailuresResponseSchema` (`@amin/contracts`); `AiUsage` (`byDay`, `today`), `AiFailures.page`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/ai-usage-api.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import {
  AiFailuresResponseSchema,
  AiTodaySchema,
  ApiErrorSchema,
  UsageResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations } from '../src/db/schema.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** Later than anything other files store: this file's failures head the list. */
const FUTURE = Date.parse('2099-01-02T12:00:00Z');

/** `GET /api/usage`, `GET /api/usage/today`, `GET /api/errors/ai` (stage 4, part 5). */
describe('the costs and the failures of the AI', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let ai: AiRunFixtures;
  let admin: SignedInManager;

  const get = (url: string, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-ai-usage-${runId}-`);
    ai = new AiRunFixtures(db);
    admin = await signIn(app, { role: 'admin' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });

    for (const url of ['/usage', '/usage/today', '/errors/ai']) {
      const refused = await get(url, manager);
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await get(url, null)).statusCode).toBe(401);
    }
  });

  it('sums the passes by Bishkek day and model, newest day first', async () => {
    const conversation = await fixtures.conversation();
    const turnId = await ai.turn(conversation.id);
    const run = (at: string, model: string, costUsd: number) =>
      ai.run(turnId, conversation.id, {
        model,
        createdAt: new Date(at),
        inputTokens: 1_000,
        cacheReadTokens: 600,
        cacheWriteTokens: 100,
        outputTokens: 200,
        costUsd,
      });
    // 2099-01-01 17:59 UTC is still the 1st in Bishkek; 18:30 is already the 2nd.
    await run('2099-01-01T17:59:00Z', 'gpt-6-luna', 0.001);
    await run('2099-01-01T18:30:00Z', 'gpt-6-luna', 0.002);
    await run('2099-01-02T10:00:00Z', 'gpt-6-luna', 0.0005);
    await run('2099-01-02T11:00:00Z', 'gpt-6.1-sol', 0.04);
    await run('2099-01-04T10:00:00Z', 'gpt-6-luna', 1);

    const res = await get('/usage?from=2099-01-01&to=2099-01-03');

    expect(res.statusCode).toBe(200);
    expect(UsageResponseSchema.parse(res.json())).toEqual({
      from: '2099-01-01',
      to: '2099-01-03',
      days: [
        // The models of a day by their id as text: `gpt-6.1-sol` before `gpt-6-luna`.
        expect.objectContaining({
          date: '2099-01-02',
          model: 'gpt-6.1-sol',
          runs: 1,
          costUsd: 0.04,
        }),
        {
          date: '2099-01-02',
          model: 'gpt-6-luna',
          runs: 2,
          inputTokens: 2_000,
          cacheReadTokens: 1_200,
          cacheWriteTokens: 200,
          outputTokens: 400,
          costUsd: 0.0025,
        },
        expect.objectContaining({
          date: '2099-01-01',
          model: 'gpt-6-luna',
          runs: 1,
          costUsd: 0.001,
        }),
      ],
      totalUsd: 0.0435,
    });
  });

  it('takes the last 30 days by default, and refuses a range it cannot read', async () => {
    const all = UsageResponseSchema.parse((await get('/usage')).json());

    expect(Date.parse(all.to) - Date.parse(all.from)).toBe(29 * 86_400_000);
    expect((await get('/usage?from=2099-01-01')).statusCode).toBe(400);
    expect((await get('/usage?from=2099-01-03&to=2099-01-01')).statusCode).toBe(400);
    expect((await get('/usage?from=2099-01-01&to=2099-04-03')).statusCode).toBe(400);
    expect((await get('/usage?from=2099-01-01&to=2099-04-02')).statusCode).toBe(200);
  });

  it('tells today against the daily limit and the conversations the AI left waiting', async () => {
    const before = AiTodaySchema.parse((await get('/usage/today')).json());
    const conversation = await fixtures.conversation();
    await db
      .update(conversations)
      .set({ attention: 'ai_budget', attentionAt: new Date() })
      .where(eq(conversations.id, conversation.id));
    await ai.run(await ai.turn(conversation.id), conversation.id, { costUsd: 5 });

    const today = AiTodaySchema.parse((await get('/usage/today')).json());

    expect(before).toMatchObject({
      enabled: false,
      model: 'gpt-6-luna',
      effort: 'low',
      dailyBudgetUsd: 5,
    });
    expect(today.date).toBe(before.date);
    expect(today.spentUsd).toBeCloseTo(before.spentUsd + 5, 8);
    expect(today.budgetSpent).toBe(true);
    expect(today.waiting).toEqual({
      noKey: before.waiting.noKey,
      budget: before.waiting.budget + 1,
    });
  });

  it('lists the failed passes and the errors of the tools, newest first, page by page', async () => {
    const conversation = await fixtures.conversation({ phone: '996555123456', name: 'Айгуль' });
    const turnId = await ai.turn(conversation.id);
    const failed = await ai.run(turnId, conversation.id, {
      status: 'failed',
      error: 'model_unavailable',
      createdAt: new Date(FUTURE),
    });
    const passed = await ai.run(turnId, conversation.id, { createdAt: new Date(FUTURE - 60_000) });
    const tool = await ai.toolCall(passed, {
      name: 'search_tours',
      status: 'error',
      error: 'supplier_unavailable',
      output: null,
      createdAt: new Date(FUTURE - 30_000),
    });
    await ai.toolCall(passed, { step: 2, createdAt: new Date(FUTURE - 20_000) });

    const first = AiFailuresResponseSchema.parse((await get('/errors/ai?limit=1')).json());
    const second = AiFailuresResponseSchema.parse(
      (await get(`/errors/ai?limit=1&before=${first.nextBefore}`)).json(),
    );

    expect(first.failures).toEqual([
      {
        id: failed,
        kind: 'run',
        conversationId: conversation.id,
        customerName: 'Айгуль',
        model: 'gpt-6-luna',
        tool: null,
        code: 'model_unavailable',
        occurredAt: new Date(FUTURE).toISOString(),
      },
    ]);
    expect(second.failures).toEqual([
      expect.objectContaining({
        id: tool,
        kind: 'tool',
        model: null,
        tool: 'search_tours',
        code: 'supplier_unavailable',
      }),
    ]);
    expect(JSON.stringify([first, second])).not.toContain('996555123456');
  });
});
```

Замените содержимое `apps/api/test/conversation-modes.int-spec.ts` целиком на:

```ts
import { asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundOutcome,
  type PhoneMessage,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  conversations,
  customers,
  managers,
  type MessageAuthor,
  type MessageStatus,
  messages,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this run: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const NIL = '00000000-0000-7000-8000-000000000000';

describe('who answers a conversation', () => {
  let pool: pg.Pool;
  let db: Db;
  let modes: ConversationModes;
  const created = new Set<string>();
  const managerIds: string[] = [];

  const storeListing = (numbers: string[]) =>
    new ConversationsStore(
      pool,
      new ContactAllowList(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
          { warn: () => undefined },
        ),
      ),
    );
  const stored = (outcome: InboundOutcome) => {
    if (outcome.outcome === 'refused') throw new Error('the message was refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const newManager = async () => {
    const [row] = await db
      .insert(managers)
      .values({
        email: `modes-${crypto.randomUUID()}@example.com`,
        name: 'Aiperi',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerIds.push(row!.id);
    return row!.id;
  };
  /** A conversation of a new contact, with one message of the customer; returns its id. */
  const newConversation = async (phone = numberOf()) => {
    const outcome = stored(
      await storeListing([phone]).recordInbound({
        channel: 'whatsapp',
        identities: [{ kind: 'phone', externalId: phone }],
        externalId: `test-modes-${crypto.randomUUID()}`,
        type: 'text',
        text: 'Есть туры на 7 ночей?',
        occurredAt: new Date('2026-10-09T08:00:00Z'),
      }),
    );
    return outcome.conversationId;
  };
  /** An outgoing message of the conversation. */
  const reply = async (conversationId: string, author: MessageAuthor, status: MessageStatus) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author,
        type: 'text',
        text: 'Ответ',
        status,
        occurredAt: new Date('2026-10-09T08:00:30Z'),
      })
      .returning({ id: messages.id });
    return row!.id;
  };
  const statusOf = async (id: string) =>
    (await db.select({ status: messages.status }).from(messages).where(eq(messages.id, id)))[0]!
      .status;

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    modes = new ConversationModes(pool);
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    if (managerIds.length > 0) {
      await db.delete(managers).where(inArray(managers.id, managerIds));
      managerIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('a manager taking it over', () => {
    it("hands it to the manager and cancels the AI's replies not sent yet, only those", async () => {
      const conversationId = await newConversation();
      const manager = await newManager();
      const queuedAi = await reply(conversationId, 'ai', 'queued');
      const sentAi = await reply(conversationId, 'ai', 'sent');
      const queuedManager = await reply(conversationId, 'manager', 'queued');

      expect(await modes.takeOver(conversationId, manager)).toEqual({
        outcome: 'changed',
        cancelled: 1,
      });

      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        assignedManagerId: manager,
      });
      expect(await statusOf(queuedAi)).toBe('cancelled');
      expect(await statusOf(sentAi)).toBe('sent');
      expect(await statusOf(queuedManager)).toBe('queued');
    });

    it('changes nothing the second time, and hands it on when another manager takes it', async () => {
      const conversationId = await newConversation();
      const first = await newManager();
      const second = await newManager();
      await modes.takeOver(conversationId, first);

      expect(await modes.takeOver(conversationId, first)).toEqual({
        outcome: 'unchanged',
        cancelled: 0,
      });
      expect(await modes.takeOver(conversationId, second)).toEqual({
        outcome: 'changed',
        cancelled: 0,
      });
      expect((await conversationOf(conversationId)).assignedManagerId).toBe(second);
    });

    it('applies two managers taking it at once one after the other', async () => {
      const conversationId = await newConversation();
      const [first, second] = [await newManager(), await newManager()];

      const results = await Promise.all([
        modes.takeOver(conversationId, first),
        modes.takeOver(conversationId, second),
      ]);

      expect(results.map((result) => result.outcome)).toEqual(['changed', 'changed']);
      expect([first, second]).toContain((await conversationOf(conversationId)).assignedManagerId);
    });
  });

  it('returns it to the AI, with nobody assigned', async () => {
    const conversationId = await newConversation();
    await modes.takeOver(conversationId, await newManager());

    expect(await modes.returnToAi(conversationId)).toBe('changed');
    expect(await modes.returnToAi(conversationId)).toBe('unchanged');
    expect(await conversationOf(conversationId)).toMatchObject({
      mode: 'ai',
      assignedManagerId: null,
    });
  });

  it('forgets the failures of the AI in a row when it gets the conversation back', async () => {
    const conversationId = await newConversation();
    await modes.takeOver(conversationId, await newManager());
    await db
      .update(conversations)
      .set({ aiFailures: 1 })
      .where(eq(conversations.id, conversationId));

    expect(await modes.returnToAi(conversationId)).toBe('changed');
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'ai', aiFailures: 0 });
  });

  it('closes it as read, and marks it read', async () => {
    const conversationId = await newConversation();

    expect(await modes.markRead(conversationId)).toBe('changed');
    expect((await conversationOf(conversationId)).unreadCount).toBe(0);
    await db
      .update(conversations)
      .set({ unreadCount: 3 })
      .where(eq(conversations.id, conversationId));
    expect(await modes.close(conversationId)).toBe('changed');
    expect(await modes.close(conversationId)).toBe('unchanged');
    expect(await conversationOf(conversationId)).toMatchObject({
      status: 'closed',
      unreadCount: 0,
    });
  });

  it("cancels the AI's replies not sent yet when it closes, its last before a manager too", async () => {
    const conversationId = await newConversation();
    const queuedAi = await reply(conversationId, 'ai', 'queued');
    const finalAi = await reply(conversationId, 'ai', 'queued');
    await db.update(messages).set({ handoffFinal: true }).where(eq(messages.id, finalAi));
    const queuedManager = await reply(conversationId, 'manager', 'queued');

    expect(await modes.close(conversationId)).toBe('changed');

    expect(await statusOf(queuedAi)).toBe('cancelled');
    expect(await statusOf(finalAi)).toBe('cancelled');
    expect(await statusOf(queuedManager)).toBe('queued');
  });

  it('says when there is no such conversation', async () => {
    expect(await modes.takeOver(NIL, NIL)).toEqual({ outcome: 'missing', cancelled: 0 });
    expect(await modes.returnToAi(NIL)).toBe('missing');
    expect(await modes.close(NIL)).toBe('missing');
    expect(await modes.markRead(NIL)).toBe('missing');
  });

  describe('a message a manager wrote from the phone', () => {
    const fromPhone = (phone: string, overrides: Partial<PhoneMessage> = {}): PhoneMessage => ({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-modes-${crypto.randomUUID()}`,
      type: 'text',
      text: 'Добрый день, это менеджер',
      occurredAt: new Date('2026-10-09T08:10:00Z'),
      ...overrides,
    });

    it("is stored as sent by a manager, hands the conversation to the manager and cancels the AI's reply", async () => {
      const phone = numberOf();
      const conversationId = await newConversation(phone);
      const queuedAi = await reply(conversationId, 'ai', 'queued');
      const message = fromPhone(phone);

      const outcome = stored(await storeListing([phone]).recordFromPhone(message));

      expect(outcome).toMatchObject({ outcome: 'created', conversationId });
      expect(
        (await db.select().from(messages).where(eq(messages.id, outcome.messageId)))[0],
      ).toMatchObject({
        direction: 'out',
        author: 'manager',
        managerId: null,
        status: 'sent',
        text: message.text,
      });
      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        lastMessageAt: message.occurredAt,
        lastCustomerMessageAt: new Date('2026-10-09T08:00:00Z'),
        unreadCount: 1,
      });
      expect(await statusOf(queuedAi)).toBe('cancelled');
    });

    it("starts a manager's conversation when the phone writes first", async () => {
      const phone = numberOf();

      const outcome = stored(await storeListing([phone]).recordFromPhone(fromPhone(phone)));

      expect(await conversationOf(outcome.conversationId)).toMatchObject({
        mode: 'human',
        preexisting: false,
        unreadCount: 0,
        lastCustomerMessageAt: null,
      });
    });

    it('is stored once, and refused for a contact the allow-list does not have', async () => {
      const phone = numberOf();
      const store = storeListing([phone]);
      const message = fromPhone(phone);

      const first = stored(await store.recordFromPhone(message));
      expect(await store.recordFromPhone(message)).toEqual({ ...first, outcome: 'duplicate' });
      const stranger = numberOf();
      expect(await storeListing([]).recordFromPhone(fromPhone(stranger))).toEqual({
        outcome: 'refused',
      });
      expect(
        await db.select({ id: customers.id }).from(customers).where(eq(customers.phone, stranger)),
      ).toEqual([]);
      expect(
        await db
          .select({ id: messages.id })
          .from(messages)
          .where(eq(messages.conversationId, first.conversationId))
          .orderBy(asc(messages.occurredAt)),
      ).toHaveLength(1);
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/test/ai-usage-api.int-spec.ts apps/api/test/conversation-modes.int-spec.ts`

Expected: FAIL. `AssertionError: expected 404 to be 403`, `AssertionError: expected 404 to be 200` (маршрутов нет) и трижды `TypeError: Cannot read properties of undefined (reading 'parse')` (схем ещё нет); в `conversation-modes.int-spec.ts` — `AssertionError: expected { …(18) } to match object { mode: 'ai', aiFailures: +0 }` (сбои не забыты); `Test Files  2 failed (2)`, `Tests  6 failed | 10 passed (16)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/conversations/conversation-modes.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, notInArray, type SQL, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { type ConversationMode, conversations, leads, messages } from '../db/schema.js';
import { withoutCustomerData } from './data-error.js';
import { addModeNote } from './system-notes.js';

/** What an action did: `missing` — no such conversation. */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing';

/**
 * The mode a conversation had before an update that returns it: PostgreSQL 18 reads `old` in
 * RETURNING. One statement both changes the row and tells whether the mode changed.
 */
export const modeBefore = sql<ConversationMode>`old.mode`;

/**
 * `mode_changed_at` for an update that sets the mode to `mode`: now when it changes, as it was when
 * the mode stays.
 */
export function modeChangedAtFor(mode: ConversationMode): SQL {
  return sql`case when ${conversations.mode} is distinct from ${mode} then now() else ${conversations.modeChangedAt} end`;
}

/**
 * Cancels the AI's replies of a conversation that are not sent yet: a manager answers now (spec,
 * section 11, «Менеджер и AI отвечают одновременно»). Runs in the caller's transaction, after the
 * conversation's row is locked by its update. Returns how many were cancelled.
 *
 * Part 2: `message.send` sends only a message that is still `queued`, checked in the transaction
 * that claims it, so a reply cancelled here is never sent. Lock order: the conversation's row
 * first, then its messages; `message.send` (part 2) takes them in the same order.
 */
export async function cancelQueuedAiReplies(tx: Tx, conversationId: string): Promise<number> {
  const cancelled = await tx
    .update(messages)
    .set({ status: 'cancelled', heldAt: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
      ),
    )
    .returning({ id: messages.id });
  return cancelled.length;
}

/**
 * Cancels the AI's last reply before a manager (`handoff_final`, stage 4, part 3) not sent yet: a
 * manager wrote from the phone, though the channel told of it after the handoff. In the caller's
 * transaction, after the conversation's row is locked.
 */
export async function cancelHandoffReplies(tx: Tx, conversationId: string): Promise<void> {
  await tx
    .update(messages)
    .set({ status: 'cancelled', heldAt: null })
    .where(
      and(
        eq(messages.conversationId, conversationId),
        eq(messages.author, 'ai'),
        eq(messages.status, 'queued'),
        eq(messages.handoffFinal, true),
      ),
    );
}

/**
 * The leads of the conversation that nobody holds yet, and are not done, go to the manager who
 * holds the conversation now (the owner's answer 4: every manager sees a new lead, it is nobody's
 * until a manager takes the conversation). In the caller's transaction, after the conversation's
 * row is locked; `leads_conversation_id_offer_id_key` finds them.
 */
export async function assignLeads(
  tx: Tx,
  conversationId: string,
  managerId: string,
): Promise<void> {
  await tx
    .update(leads)
    .set({ assignedManagerId: managerId })
    .where(
      and(
        eq(leads.conversationId, conversationId),
        isNull(leads.assignedManagerId),
        notInArray(leads.status, ['paid', 'cancelled']),
      ),
    );
}

/** The values of a conversation a manager's action sets. */
type ModeValues = Partial<
  Pick<
    typeof conversations.$inferInsert,
    | 'mode'
    | 'status'
    | 'assignedManagerId'
    | 'unreadCount'
    | 'attention'
    | 'attentionAt'
    | 'aiFailures'
  >
>;

/** A manager acted on the conversation: it no longer waits for one (`attention`). */
const ACTED = { attention: null, attentionAt: null } as const;

/**
 * Who answers a conversation, and the manager's marks on it (spec, section 9: «взять», «вернуть
 * AI», закрыть): each change is one short transaction that locks the conversation's row with its
 * update, so two managers acting at once are applied one after the other, and repeating an action
 * changes nothing. A change of the mode records its time (`mode_changed_at`): a message from the
 * phone older than it does not take the conversation back (ConversationsStore), and writes a note
 * of the system in the conversation, with the manager's name (stage 4, part 3). Taking the
 * conversation, giving it back to the AI and closing it are a manager's answer to its mark for a
 * manager (`attention`): the mark goes.
 */
@Injectable()
export class ConversationModes {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * A manager takes the conversation: it goes to `human`, assigned to them, with its leads nobody
   * holds, and the AI's replies not sent yet are cancelled. Taking a conversation another manager
   * holds reassigns it.
   */
  async takeOver(
    conversationId: string,
    managerId: string,
  ): Promise<{ outcome: ModeOutcome; cancelled: number }> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome, before } = await this.#change(tx, conversationId, {
          mode: 'human',
          assignedManagerId: managerId,
          ...ACTED,
        });
        if (outcome === 'missing') return { outcome, cancelled: 0 };
        if (before === 'ai') await addModeNote(tx, conversationId, { reason: 'taken', managerId });
        await assignLeads(tx, conversationId, managerId);
        return { outcome, cancelled: await cancelQueuedAiReplies(tx, conversationId) };
      }),
    );
  }

  /** The AI answers the conversation again, its failures in a row forgotten; nobody is assigned. `managerId` — who gave it back. */
  async returnToAi(conversationId: string, managerId: string | null = null): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome, before } = await this.#change(tx, conversationId, {
          mode: 'ai',
          assignedManagerId: null,
          // The AI starts its failures in a row over: a manager gave it the conversation back.
          aiFailures: 0,
          ...ACTED,
        });
        if (before === 'human') {
          await addModeNote(tx, conversationId, { reason: 'returned', managerId });
        }
        return outcome;
      }),
    );
  }

  /**
   * The conversation is done: closed and read. The AI's replies not sent yet are cancelled, its last
   * before a manager too: the AI does not answer a closed conversation (stage 4, part 4). The
   * customer's next message opens it again.
   */
  async close(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome } = await this.#change(tx, conversationId, {
          status: 'closed',
          unreadCount: 0,
          ...ACTED,
        });
        if (outcome !== 'missing') await cancelQueuedAiReplies(tx, conversationId);
        return outcome;
      }),
    );
  }

  /** A manager read the conversation. */
  async markRead(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const { outcome } = await this.#change(tx, conversationId, { unreadCount: 0 });
        return outcome;
      }),
    );
  }

  /**
   * Sets `values` on the conversation if any of them differs; `unchanged` when all are as given.
   * The update itself locks the row until the commit. A mode that changes records the time.
   * `before` — the mode the row had when it changed; null when nothing changed.
   */
  async #change(
    tx: Tx,
    conversationId: string,
    values: ModeValues,
  ): Promise<{ outcome: ModeOutcome; before: ConversationMode | null }> {
    const columns = Object.keys(values) as (keyof typeof values)[];
    const differs = sql.join(
      columns.map((column) => sql`${conversations[column]} is distinct from ${values[column]}`),
      sql` or `,
    );
    const updated = await tx
      .update(conversations)
      .set({
        ...values,
        ...(values.mode === undefined ? {} : { modeChangedAt: modeChangedAtFor(values.mode) }),
      })
      .where(and(eq(conversations.id, conversationId), sql`(${differs})`))
      .returning({ before: modeBefore });
    if (updated[0] !== undefined) return { outcome: 'changed', before: updated[0].before };
    const [exists] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .for('update');
    return { outcome: exists === undefined ? 'missing' : 'unchanged', before: null };
  }
}
```

Создайте `packages/contracts/src/ai-usage.ts`:

```ts
import * as z from 'zod';
import { ERROR_LOG_MAX_PAGE_SIZE, ERROR_LOG_PAGE_SIZE, ErrorLogCursorSchema } from './error-log.js';
import { daysBetween } from './search.js';

/*
 * What the AI costs and how it fails (spec, sections 9 «AI», «Ошибки» and 15; stage 4, part 5):
 * administrators only. The cost of every pass of a turn is written when it is made, by the prices
 * of the models at the time (`ai_runs`, kept for good); days are Bishkek's.
 */

/** Days a request of the costs may span at most, and the days it spans when it names none. */
export const USAGE_MAX_DAYS = 92;
export const USAGE_DEFAULT_DAYS = 30;

/**
 * Query of `GET /api/usage`: the days from `from` to `to`, both included, by Bishkek time; both or
 * neither (the last USAGE_DEFAULT_DAYS days, today's included), at most USAGE_MAX_DAYS.
 */
export const UsageQuerySchema = z
  .object({ from: z.iso.date().optional(), to: z.iso.date().optional() })
  .refine((query) => (query.from === undefined) === (query.to === undefined), {
    message: 'Both from and to, or neither',
  })
  .refine(
    (query) =>
      query.from === undefined ||
      query.to === undefined ||
      (query.from <= query.to && daysBetween(query.from, query.to) + 1 <= USAGE_MAX_DAYS),
    { message: `From before to, at most ${USAGE_MAX_DAYS} days` },
  );
export type UsageQuery = z.infer<typeof UsageQuerySchema>;

/** The passes of one model on one day, and what they cost. */
export const UsageDaySchema = z.object({
  /** The day by Bishkek time, `YYYY-MM-DD`. */
  date: z.iso.date(),
  model: z.string(),
  runs: z.int().min(0),
  /** All the input, what the cache gave and took included. */
  inputTokens: z.int().min(0),
  cacheReadTokens: z.int().min(0),
  cacheWriteTokens: z.int().min(0),
  outputTokens: z.int().min(0),
  /** US dollars. */
  costUsd: z.number().min(0),
});
export type UsageDay = z.infer<typeof UsageDaySchema>;

/** Response of `GET /api/usage`: newest day first, the models of a day in the order of their ids. */
export const UsageResponseSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  days: z.array(UsageDaySchema),
  totalUsd: z.number().min(0),
});
export type UsageResponse = z.infer<typeof UsageResponseSchema>;

/**
 * Response of `GET /api/usage/today`: whether the AI answers, what it spent today against the
 * daily limit, and how many conversations wait for a manager because it could not start (no key
 * of the model on the server; the daily limit spent). The «AI» section shows it, and the frame
 * tells an administrator when the AI stopped.
 */
export const AiTodaySchema = z.object({
  date: z.iso.date(),
  enabled: z.boolean(),
  model: z.string(),
  effort: z.string(),
  spentUsd: z.number().min(0),
  dailyBudgetUsd: z.number().min(0),
  budgetSpent: z.boolean(),
  waiting: z.object({ noKey: z.int().min(0), budget: z.int().min(0) }),
});
export type AiToday = z.infer<typeof AiTodaySchema>;

/** Days the «Ошибки» section shows the failed passes of turns: the runs are kept for good. */
export const AI_FAILURES_DAYS = 30;

/** A failed pass of a turn (`run`), or a call of a tool that ended with an error (`tool`). */
export const AI_FAILURE_KINDS = ['run', 'tool'] as const;
export type AiFailureKind = (typeof AI_FAILURE_KINDS)[number];

/** Query of `GET /api/errors/ai`: newest first. */
export const AiFailuresQuerySchema = z.object({
  before: ErrorLogCursorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(ERROR_LOG_MAX_PAGE_SIZE).default(ERROR_LOG_PAGE_SIZE),
});
export type AiFailuresQuery = z.infer<typeof AiFailuresQuerySchema>;

/** One failure of the AI: what failed, where, and its code — never a text of the model. */
export const AiFailureSchema = z.object({
  id: z.uuid(),
  kind: z.enum(AI_FAILURE_KINDS),
  conversationId: z.uuid(),
  /** The name the customer gave, if any: never their number. */
  customerName: z.string().nullable(),
  /** The model of the pass (`run`); the tool's name (`tool`). */
  model: z.string().nullable(),
  tool: z.string().nullable(),
  /** `model_unavailable`, `incomplete:max_output_tokens`, `supplier_unavailable`, … */
  code: z.string(),
  occurredAt: z.iso.datetime({ offset: true }),
});
export type AiFailure = z.infer<typeof AiFailureSchema>;

/** Response of `GET /api/errors/ai`. */
export const AiFailuresResponseSchema = z.object({
  failures: z.array(AiFailureSchema),
  nextBefore: ErrorLogCursorSchema.nullable(),
});
export type AiFailuresResponse = z.infer<typeof AiFailuresResponseSchema>;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './ai-models.js';
export * from './ai-trace.js';
export * from './ai-usage.js';
export * from './alerts.js';
export * from './auth.js';
export * from './channels.js';
export * from './conversation-refresh.js';
export * from './conversations.js';
export * from './deliveries.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './leads.js';
export * from './managers.js';
export * from './phone-numbers.js';
export * from './prompts.js';
export * from './realtime.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

Создайте `apps/api/src/ai/ai-usage.ts`:

```ts
import {
  type AiToday,
  USAGE_DEFAULT_DAYS,
  type UsageQuery,
  type UsageResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, gte, inArray, lt, sql, sum } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { aiRuns, conversations } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { bishkekDayStart } from './ai-turns.js';

/** Bishkek is UTC+6 all year (the daily limit's day, ai-turns.ts). */
const OFFSET = '+06:00';
const DAY_MS = 86_400_000;

/** The date `YYYY-MM-DD` in Bishkek of `at`. */
function bishkekDate(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(at);
}

/** The date `days` after `date` (`YYYY-MM-DD`; negative — before). */
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

// A literal, not a parameter: the same expression is selected and grouped by.
const runDay = sql<string>`to_char(${aiRuns.createdAt} at time zone 'Asia/Bishkek', 'YYYY-MM-DD')`;

/**
 * What the AI costs (spec, sections 9 «AI» and 15; stage 4, part 5): the passes of the turns by
 * Bishkek day and model, from `ai_runs` by their time (`ai_runs_created_at_idx`: a range, never the
 * whole table), and what today stands at against the daily limit. The cost of each pass was counted
 * when it was made, by the prices of AI_MODELS at the time; a later change of prices does not
 * change it.
 */
@Injectable()
export class AiUsage {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  /** The days of the query, or the last USAGE_DEFAULT_DAYS (today's included). */
  async byDay(query: UsageQuery, now = new Date()): Promise<UsageResponse> {
    const to = query.to ?? bishkekDate(now);
    const from = query.from ?? addDays(to, -(USAGE_DEFAULT_DAYS - 1));
    const rows = await this.db
      .select({
        date: runDay,
        model: aiRuns.model,
        runs: count(),
        inputTokens: sum(aiRuns.inputTokens).mapWith(Number),
        cacheReadTokens: sum(aiRuns.cacheReadTokens).mapWith(Number),
        cacheWriteTokens: sum(aiRuns.cacheWriteTokens).mapWith(Number),
        outputTokens: sum(aiRuns.outputTokens).mapWith(Number),
        costUsd: sum(aiRuns.costUsd).mapWith(Number),
      })
      .from(aiRuns)
      .where(
        and(
          gte(aiRuns.createdAt, new Date(`${from}T00:00:00${OFFSET}`)),
          lt(aiRuns.createdAt, new Date(`${addDays(to, 1)}T00:00:00${OFFSET}`)),
        ),
      )
      .groupBy(runDay, aiRuns.model)
      .orderBy(desc(runDay), asc(aiRuns.model));
    const totalUsd = rows.reduce((total, row) => total + row.costUsd, 0);
    return {
      from,
      to,
      days: rows,
      // Dollars are kept to 8 decimals (`ai_runs.cost_usd`): the sum of the days is rounded so.
      totalUsd: Math.round(totalUsd * 1e8) / 1e8,
    };
  }

  /** Today by Bishkek time: what the AI spent against its limit, and who waits because of it. */
  async today(now = new Date()): Promise<AiToday> {
    const [[spent], waiting, enabled, model, effort, dailyBudgetUsd] = await Promise.all([
      this.db
        .select({ costUsd: sql<string>`coalesce(sum(${aiRuns.costUsd}), 0)`.mapWith(Number) })
        .from(aiRuns)
        .where(gte(aiRuns.createdAt, bishkekDayStart(now))),
      this.db
        .select({ attention: conversations.attention, conversations: count() })
        .from(conversations)
        .where(inArray(conversations.attention, ['ai_no_key', 'ai_budget']))
        .groupBy(conversations.attention),
      this.settings.get('ai.enabled'),
      this.settings.get('ai.model'),
      this.settings.get('ai.effort'),
      this.settings.get('ai.dailyBudgetUsd'),
    ]);
    const spentUsd = spent!.costUsd;
    const waitingFor = (attention: 'ai_no_key' | 'ai_budget') =>
      waiting.find((row) => row.attention === attention)?.conversations ?? 0;
    return {
      date: bishkekDate(now),
      enabled,
      model,
      effort,
      spentUsd,
      dailyBudgetUsd,
      budgetSpent: spentUsd >= dailyBudgetUsd,
      waiting: { noKey: waitingFor('ai_no_key'), budget: waitingFor('ai_budget') },
    };
  }
}
```

Создайте `apps/api/src/ai/usage.controller.ts`:

```ts
import {
  type AiToday,
  type UsageQuery,
  UsageQuerySchema,
  type UsageResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { AiUsage } from './ai-usage.js';

/**
 * What the AI costs (spec, section 9: `GET /usage`; stage 4, part 5): administrators only, like the
 * models and the prompts — the costs by day and model, and today against the daily limit.
 */
@Controller('usage')
@Roles('admin')
export class UsageController {
  constructor(private readonly usage: AiUsage) {}

  @Get()
  byDay(@Query(new ZodValidationPipe(UsageQuerySchema)) query: UsageQuery): Promise<UsageResponse> {
    return this.usage.byDay(query);
  }

  @Get('today')
  today(): Promise<AiToday> {
    return this.usage.today();
  }
}
```

Замените содержимое `apps/api/src/ai/ai-admin.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { AiTraceController } from './ai-trace.controller.js';
import { AiTraces } from './ai-trace.js';
import { AiUsage } from './ai-usage.js';
import { AiModule } from './ai.module.js';
import { ModelsController } from './models.controller.js';
import { PromptsAdmin } from './prompts-admin.js';
import { PromptsController } from './prompts.controller.js';
import { UsageController } from './usage.controller.js';

/**
 * What the admin panel reads and changes of the AI: web only. The models (part 1), the prompts
 * (part 5, from AiModule's store) and the costs (part 5) for administrators; the traces of the
 * turns (part 5) for every manager: each controller says who.
 */
@Module({
  imports: [AiModule],
  controllers: [ModelsController, AiTraceController, PromptsController, UsageController],
  providers: [AiTraces, PromptsAdmin, AiUsage],
})
export class AiAdminModule {}
```

Создайте `apps/api/src/error-log/ai-failures.ts`:

```ts
import {
  AI_FAILURES_DAYS,
  type AiFailureKind,
  type AiFailuresQuery,
  type AiFailuresResponse,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { type SQL, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';

interface FailureRow extends Record<string, unknown> {
  id: string;
  kind: AiFailureKind;
  conversation_id: string;
  customer_name: string | null;
  model: string | null;
  tool: string | null;
  code: string | null;
  occurred_at: string | Date;
  micros: string;
}

/**
 * The failures of the AI in the «Ошибки» section (stage 4, part 5; the carries of parts 2 and 4):
 * the passes of turns that failed (`ai_runs.status = 'failed'`, its code) and the calls of tools
 * that ended with an error, within the last AI_FAILURES_DAYS days, newest first, page by page by
 * the time and the id. Each half reads its own index — the time of the runs
 * (`ai_runs_created_at_idx`, a range of days), the failed calls (`tool_calls_error_created_at_idx`,
 * partial) — at most a page each, then the two are merged. The customer is named by the name they
 * gave, never by their number; the code is ours, never a text of the model or of a supplier.
 */
@Injectable()
export class AiFailures {
  constructor(@InjectDb() private readonly db: Db) {}

  async page(query: AiFailuresQuery): Promise<AiFailuresResponse> {
    const cursor = query.before === undefined ? undefined : readTimeCursor(query.before);
    const older = (time: SQL, id: SQL): SQL =>
      cursor === undefined ? sql`true` : olderThan(time, id, cursor);
    const limit = query.limit + 1;
    const { rows } = await withoutCustomerData('read the failures of the AI', () =>
      this.db.execute<FailureRow>(sql`
        SELECT f.id, f.kind, f.conversation_id, cu.name AS customer_name, f.model, f.tool, f.code,
          f.occurred_at, (extract(epoch from f.occurred_at) * 1000000)::bigint::text AS micros
        FROM (
          (
            SELECT r.id, 'run' AS kind, r.conversation_id, r.model, NULL::text AS tool,
              r.error AS code, r.created_at AS occurred_at
            FROM ai_runs r
            WHERE r.status = 'failed'
              AND r.created_at > now() - make_interval(days => ${sql.raw(String(AI_FAILURES_DAYS))})
              AND ${older(sql`r.created_at`, sql`r.id`)}
            ORDER BY r.created_at DESC, r.id DESC
            LIMIT ${limit}
          )
          UNION ALL
          (
            SELECT t.id, 'tool' AS kind, r.conversation_id, NULL::text AS model, t.name AS tool,
              t.error AS code, t.created_at AS occurred_at
            FROM tool_calls t
            JOIN ai_runs r ON r.id = t.ai_run_id
            WHERE t.status = 'error'
              AND t.created_at > now() - make_interval(days => ${sql.raw(String(AI_FAILURES_DAYS))})
              AND ${older(sql`t.created_at`, sql`t.id`)}
            ORDER BY t.created_at DESC, t.id DESC
            LIMIT ${limit}
          )
        ) f
        JOIN conversations c ON c.id = f.conversation_id
        JOIN customers cu ON cu.id = c.customer_id
        ORDER BY f.occurred_at DESC, f.id DESC
        LIMIT ${limit}
      `),
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      failures: page.map((row) => ({
        id: row.id,
        kind: row.kind,
        conversationId: row.conversation_id,
        customerName: row.customer_name,
        model: row.model,
        tool: row.tool,
        // A failed pass always has its code (AiRunLog.fail); a call without one says so.
        code: row.code ?? 'unknown',
        occurredAt: new Date(row.occurred_at).toISOString(),
      })),
      nextBefore:
        rows.length > query.limit && last !== undefined
          ? writeTimeCursor({ micros: last.micros, id: last.id })
          : null,
    };
  }
}
```

Замените содержимое `apps/api/src/error-log/error-log.controller.ts` целиком на:

```ts
import {
  type AiFailuresQuery,
  AiFailuresQuerySchema,
  type AiFailuresResponse,
  type DeadLetterJobsQuery,
  type DeliveryFailuresQuery,
  DeliveryFailuresQuerySchema,
  type DeliveryFailuresResponse,
  DeadLetterJobsQuerySchema,
  type DeadLetterJobsResponse,
  type DeleteDeadLetterJobResponse,
  type ErrorLogSummary,
  type RedriveResponse,
  type SupplierErrorsQuery,
  SupplierErrorsQuerySchema,
  type SupplierErrorsResponse,
} from '@amin/contracts';
import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SupplierErrorStore } from '../suppliers/supplier-error-store.js';
import { AiFailures } from './ai-failures.js';
import { DeliveryFailures } from './delivery-failures.js';

/** An id that is not a UUID is a malformed request (400), not a missing job. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * The «Ошибки» section (spec, section 9, `GET /errors`): administrators only. Failed requests to
 * suppliers, the jobs of the dead-letter queue, with their redrive and deletion, the failures of
 * message delivery (stage 3, part 6) and of the AI — its failed passes and the errors of its
 * tools (stage 4, part 5).
 */
@Controller('errors')
@Roles('admin')
export class ErrorLogController {
  constructor(
    private readonly supplierErrors: SupplierErrorStore,
    private readonly deadLetter: DeadLetterJobs,
    private readonly deliveries: DeliveryFailures,
    private readonly aiFailures: AiFailures,
  ) {}

  /** What the tabs count: each supplier's failures of the last day, the waiting jobs by queue. */
  @Get('summary')
  async summary(): Promise<ErrorLogSummary> {
    const [suppliers, sources] = await Promise.all([
      this.supplierErrors.summary(),
      this.deadLetter.sources(),
    ]);
    return {
      suppliers,
      jobs: { total: sources.reduce((sum, source) => sum + source.count, 0), sources },
    };
  }

  @Get('suppliers')
  suppliers(
    @Query(new ZodValidationPipe(SupplierErrorsQuerySchema)) query: SupplierErrorsQuery,
  ): Promise<SupplierErrorsResponse> {
    return this.supplierErrors.page(query);
  }

  @Get('jobs')
  jobs(
    @Query(new ZodValidationPipe(DeadLetterJobsQuerySchema)) query: DeadLetterJobsQuery,
  ): Promise<DeadLetterJobsResponse> {
    return this.deadLetter.page(query);
  }

  /** The outgoing messages that did not go out, newest first. */
  @Get('deliveries')
  deliveryFailures(
    @Query(new ZodValidationPipe(DeliveryFailuresQuerySchema)) query: DeliveryFailuresQuery,
  ): Promise<DeliveryFailuresResponse> {
    return this.deliveries.page(query);
  }

  /** The failed passes of the AI's turns and the errors of its tools, newest first. */
  @Get('ai')
  ai(
    @Query(new ZodValidationPipe(AiFailuresQuerySchema)) query: AiFailuresQuery,
  ): Promise<AiFailuresResponse> {
    return this.aiFailures.page(query);
  }

  /** Sends the job back to its queue; repeating it is harmless (`gone`). */
  @Post('jobs/:id/redrive')
  @HttpCode(HttpStatus.OK)
  async redrive(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<RedriveResponse> {
    return { outcome: await this.deadLetter.redrive(id, auth.manager.id) };
  }

  /** Deletes the job for good; repeating it is harmless (`deleted: false`). */
  @Delete('jobs/:id')
  async remove(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<DeleteDeadLetterJobResponse> {
    return { deleted: await this.deadLetter.remove(id, auth.manager.id) };
  }
}
```

Замените содержимое `apps/api/src/error-log/error-log.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { DeadLetterJobs } from '../queue/dead-letter-jobs.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { AiFailures } from './ai-failures.js';
import { DeliveryFailures } from './delivery-failures.js';
import { ErrorLogController } from './error-log.controller.js';

/**
 * The «Ошибки» section, for administrators: web only. The supplier error log is written by both
 * processes (SuppliersModule); the dead-letter queue is pg-boss's, read through the web's boss,
 * which never starts but reads and moves jobs like any client; the failures of message delivery
 * are read from the messages themselves, those of the AI from its runs and calls of tools.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [ErrorLogController],
  providers: [DeadLetterJobs, DeliveryFailures, AiFailures],
})
export class ErrorLogModule {}
```

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `pnpm vitest run apps/api/test/ai-usage-api.int-spec.ts apps/api/test/conversation-modes.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  16 passed (16)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  239 passed (239)` и `Tests  2697 passed (2697)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/ai-usage.ts packages/contracts/src/index.ts apps/api/src/ai/ai-usage.ts apps/api/src/ai/usage.controller.ts apps/api/src/ai/ai-admin.module.ts apps/api/src/error-log/ai-failures.ts apps/api/src/error-log/error-log.controller.ts apps/api/src/error-log/error-log.module.ts apps/api/test/ai-usage-api.int-spec.ts apps/api/src/conversations/conversation-modes.ts apps/api/test/conversation-modes.int-spec.ts
git commit -m "feat(ai): the costs of the AI by day and today against its limit; its failures in the error log" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 5: Тексты админки; поля настроек AI, темпа и часов работы; пометки диалога

Первая задача админки. **Тексты всех разделов части** пишутся здесь одним разом — так `ru.ts` (около 1 070 строк) заменяется в плане один раз; тексты новых разделов — в своих файлах (`ru-leads.ts`, `ru-ai.ts`), `ru.ts` их подключает (`leads`, `ai`). Задачи 6–9 только используют ключи.

«Настройки» (перенос части 1): у настроек новых видов появляются поля — `switch` (переключатель), `choice` (список браузера `NativeSelect`: модель — названием и id, уровень рассуждения — словами), `workHours` (дни недели флажками — `WEEKDAYS`, перенос части 1 «использовать или убрать»; часы `ЧЧ:ММ`), `texts` (поле на каждый текст). Значение проверяет та же схема настройки, что и сервер; ошибки — у своего поля. «Поле для изменения появится позже» и `isEditable` уходят. Подсказки «Часы работы» и «Срок ответа после заявки» говорят, что время в тексте («после 9:00») правится вместе с часами (перенос частей 1/3).

«Диалоги»: пометка «ждёт менеджера» в открытом диалоге объясняет свою причину (`late_message`, `ai_no_key`, `ai_budget`, `preexisting`) — до сих пор для всех четырёх писался текст про опоздавшее сообщение.

**Files:**
- Create: `apps/admin/src/i18n/ru-leads.ts`, `apps/admin/src/i18n/ru-ai.ts`
- Modify: `apps/admin/src/i18n/ru.ts` (весь файл), `apps/admin/src/settings/setting-text.ts` (весь файл), `apps/admin/src/settings/edit-setting-dialog.tsx` (весь файл), `apps/admin/src/pages/settings-page.tsx` (весь файл), `apps/admin/src/pages/conversation-page.tsx` (весь файл)
- Test: `apps/admin/src/pages/settings-ai.spec.tsx` (весь файл), `apps/admin/src/settings/setting-text.spec.ts` (весь файл), `apps/admin/src/pages/conversation-attention.spec.tsx` (новый)

**Interfaces:**
- Produces: тексты `leads.*`, `ai.*`, `conversations.trace.*`, `conversations.conversation.attentionText.*`, `errorLog.ai.*`, `alerts.ai.*`, `realtime.lead.*`, `realtime.handoff.*`, `layout.leads`, `layout.ai`, `layout.sound*`, `settings.efforts.*`; `choiceLabel(key, option, t)`, `weekdayLabel(day)` (`setting-text.ts`).

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/admin/src/pages/settings-ai.spec.tsx` целиком на:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingKey, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A setting as the API lists it, with its default. */
const view = (key: SettingKey): SettingView => ({
  key,
  group: SETTINGS[key].group,
  value: SETTINGS[key].default,
  default: SETTINGS[key].default,
  overridden: false,
  storedValueIgnored: false,
  input: SETTINGS[key].input,
  updatedAt: null,
  updatedBy: null,
});

/** The row of a setting in the table of its group: its name starts with the setting's label. */
const settingRow = (group: string, label: string) =>
  within(screen.getByRole('table', { name: group })).getByRole('row', {
    name: new RegExp(`^${label}`),
  });

/** The section with every setting at its default; a change answers as the API does. */
function settings(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: { settings: SETTING_KEYS.map(view) } });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  for (const key of SETTING_KEYS) {
    api.on('PUT', `/settings/${key}`, (init) => ({
      status: 200,
      body: {
        setting: { ...view(key), ...(JSON.parse(init.body as string) as object), overridden: true },
        changed: true,
      },
    }));
  }
  return api;
}

/** The dialog of a setting, opened from its row. */
async function open(user: ReturnType<typeof renderApp>['user'], group: string, label: string) {
  const row = await waitFor(() => settingRow(group, label));
  await user.click(within(row).getByRole('button', { name: 'Изменить' }));
  return screen.findByRole('dialog', { name: label });
}

const bodyOf = (api: FetchMock, key: string) =>
  api.calls().find((call) => call.route === `PUT /api/settings/${key}`)?.body;

describe('the settings of the AI in the «Настройки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the groups of the AI and of the pace with their values', async () => {
    settings();
    renderApp('/settings');

    const enabled = await waitFor(() => settingRow('AI', 'AI отвечает клиентам'));
    expect(within(enabled).getAllByText('выключено')).toHaveLength(2);
    expect(within(enabled).getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
    expect(within(settingRow('AI', 'Модель')).getAllByText('gpt-6-luna')).toHaveLength(2);
    expect(within(settingRow('AI', 'Дневной предел расхода')).getAllByText('5 $')).toHaveLength(2);
    expect(within(settingRow('Темп ответа', 'Ожидание тишины')).getAllByText('8 с')).toHaveLength(
      2,
    );
    expect(
      within(settingRow('Бизнес', 'Часы работы менеджеров')).getAllByText('пн–сб, 09:00–18:00'),
    ).toHaveLength(2);
  });

  it('switches the AI on', async () => {
    const api = settings();
    const { user } = renderApp('/settings');
    const dialog = await open(user, 'AI', 'AI отвечает клиентам');

    await user.click(within(dialog).getByRole('switch', { name: 'AI отвечает клиентам' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(bodyOf(api, 'ai.enabled')).toEqual({ value: true }));
  });

  it('picks the model and the level of reasoning from the lists of the code', async () => {
    const api = settings();
    const { user } = renderApp('/settings');
    const model = await open(user, 'AI', 'Модель');
    const select = within(model).getByRole('combobox', { name: 'Модель' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['GPT-6 Luna (gpt-6-luna)', 'GPT-6.1 Sol (gpt-6.1-sol)']);

    await user.selectOptions(select, 'gpt-6.1-sol');
    await user.click(within(model).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(bodyOf(api, 'ai.model')).toEqual({ value: 'gpt-6.1-sol' }));

    const effort = await open(user, 'AI', 'Уровень рассуждения');
    await user.selectOptions(
      within(effort).getByRole('combobox', { name: 'Уровень рассуждения' }),
      'средний',
    );
    await user.click(within(effort).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(bodyOf(api, 'ai.effort')).toEqual({ value: 'medium' }));
  });

  it('changes the days and the hours of work, checking them first', async () => {
    const api = settings();
    const { user } = renderApp('/settings');
    const dialog = await open(user, 'Бизнес', 'Часы работы менеджеров');
    const from = within(dialog).getByRole('textbox', { name: /^С/ });
    const to = within(dialog).getByRole('textbox', { name: /^До/ });

    await user.click(within(dialog).getByRole('checkbox', { name: 'суббота' }));
    await user.clear(to);
    await user.type(to, '08:00');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      within(dialog).getByText('Время в формате ЧЧ:ММ, конец — позже начала'),
    ).toBeInTheDocument();

    await user.clear(from);
    await user.type(from, '07:30');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(bodyOf(api, 'business.workHours')).toEqual({
        value: { days: [1, 2, 3, 4, 5], from: '07:30', to: '08:00' },
      }),
    );
  });

  it('changes the texts of the reply promise, each in its field', async () => {
    const api = settings();
    const { user } = renderApp('/settings');
    const dialog = await open(user, 'Бизнес', 'Срок ответа после заявки');
    const off = within(dialog).getByRole('textbox', { name: /В нерабочее время/ });

    await user.clear(off);
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText('От 1 до 300 символов')).toBeInTheDocument();

    await user.type(off, 'Ответим завтра после 10:00.');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(bodyOf(api, 'business.replyPromise')).toEqual({
        value: {
          workHours: 'Менеджер свяжется с вами в течение часа.',
          offHours: 'Ответим завтра после 10:00.',
        },
      }),
    );
  });
});
```

Замените содержимое `apps/admin/src/settings/setting-text.spec.ts` целиком на:

```ts
import {
  AI_EFFORTS,
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTING_UNITS,
  SETTINGS,
  WEEKDAYS,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import {
  choiceLabel,
  formatHistoryValue,
  formatSettingValue,
  formatWeekdays,
  readPhoneLines,
  settingLabel,
  weekdayLabel,
} from './setting-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the settings', () => {
  it.each(SETTING_KEYS)('has a label and a hint for %s', (key) => {
    expect(i18n.exists(`settings.items.${key}.label`)).toBe(true);
    expect(i18n.exists(`settings.items.${key}.hint`)).toBe(true);
  });

  it('names every group and every unit', () => {
    for (const group of SETTING_GROUPS) expect(i18n.exists(`settings.groups.${group}`)).toBe(true);
    for (const unit of SETTING_UNITS) expect(i18n.exists(`settings.units.${unit}`)).toBe(true);
  });

  it('names a setting the panel does not know by its key', () => {
    expect(settingLabel('search.supplierTimeoutSeconds', t)).toBe('Время на запрос к поставщику');
    expect(settingLabel('search.removedLongAgo', t)).toBe('search.removedLongAgo');
  });

  it('shows a number with its unit', () => {
    expect(formatSettingValue(SETTINGS['search.supplierTimeoutSeconds'].input, 15, t)).toBe('15 с');
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 5, t)).toBe('5 мин');
    expect(formatSettingValue(SETTINGS['search.supplierMaxResponseMebibytes'].input, 32, t)).toBe(
      '32 МиБ',
    );
    expect(formatSettingValue(SETTINGS['search.supplierConcurrency'].input, 2, t)).toBe('2');
  });

  it('shows the som rates in the order of the currencies, or that there are none', () => {
    const { input } = SETTINGS['business.kgsRates'];

    expect(formatSettingValue(input, { KZT: 0.1727, USD: 87.45 }, t)).toBe(
      'USD 87,45 · KZT 0,1727',
    );
    expect(formatSettingValue(input, {}, t)).toBe('не задан');
  });

  it('shows the allowed numbers with their plus sign, or that there are none', () => {
    const { input } = SETTINGS['whatsapp.allowedNumbers'];

    expect(formatSettingValue(input, ['996555123456', '77012345678'], t)).toBe(
      '+996555123456, +77012345678',
    );
    expect(formatSettingValue(input, [], t)).toBe('нет — ни один чат не обрабатывается');
    expect(formatSettingValue(input, [996555123456], t)).toBe('[996555123456]');
  });

  it('shows the settings of the AI: on or off, the choice, the dollars', () => {
    expect(formatSettingValue(SETTINGS['ai.enabled'].input, false, t)).toBe('выключено');
    expect(formatSettingValue(SETTINGS['ai.enabled'].input, true, t)).toBe('включено');
    expect(formatSettingValue(SETTINGS['ai.model'].input, 'gpt-6-luna', t)).toBe('gpt-6-luna');
    expect(formatSettingValue(SETTINGS['ai.model'].input, 'claude-haiku-4-5', t)).toBe(
      '"claude-haiku-4-5"',
    );
    expect(formatSettingValue(SETTINGS['ai.dailyBudgetUsd'].input, 5, t)).toBe('5 $');
  });

  it('shows the days of work, those in a row as a range, and the hours', () => {
    const { input, default: hours } = SETTINGS['business.workHours'];

    expect(formatSettingValue(input, hours, t)).toBe('пн–сб, 09:00–18:00');
    expect(formatWeekdays([1, 3, 5])).toBe('пн, ср, пт');
    expect(formatWeekdays([1, 2, 4, 5, 6, 7])).toBe('пн, вт, чт–вс');
    expect(formatSettingValue(input, { days: ['пн'], from: '09:00', to: '18:00' }, t)).toBe(
      '{"days":["пн"],"from":"09:00","to":"18:00"}',
    );
  });

  it('shows the texts of the reply promise in the order of their fields', () => {
    const { input } = SETTINGS['business.replyPromise'];

    expect(formatSettingValue(input, { offHours: 'Утром.', workHours: 'За час.' }, t)).toBe(
      'За час. · Утром.',
    );
    expect(formatSettingValue(input, { workHours: 'За час.' }, t)).toBe('{"workHours":"За час."}');
  });

  it('names the options of a choice: a model by its name, a level of reasoning in words', () => {
    expect(choiceLabel('ai.model', 'gpt-6-luna', t)).toBe('GPT-6 Luna (gpt-6-luna)');
    expect(choiceLabel('ai.model', 'gpt-0', t)).toBe('gpt-0');
    expect(choiceLabel('ai.effort', 'low', t)).toBe('низкий');
    for (const effort of AI_EFFORTS) expect(i18n.exists(`settings.efforts.${effort}`)).toBe(true);
  });

  it('names every day of the week in full', () => {
    expect(WEEKDAYS.map(weekdayLabel)).toEqual([
      'понедельник',
      'вторник',
      'среда',
      'четверг',
      'пятница',
      'суббота',
      'воскресенье',
    ]);
  });

  it('reads the numbers typed one per line, each once, skipping empty lines', () => {
    expect(readPhoneLines('+996 555 123 456\n\n  +7 (701) 234-56-78 \n996555123456\n')).toEqual({
      numbers: ['996555123456', '77012345678'],
    });
    expect(readPhoneLines('')).toEqual({ numbers: [] });
  });

  it('names the first line that is not a number', () => {
    expect(readPhoneLines('+996555123456\n\n0555 123 456\nabc')).toEqual({
      line: 3,
      text: '0555 123 456',
    });
  });

  it('shows a value of another shape as it is', () => {
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 'soon', t)).toBe('"soon"');
    expect(formatSettingValue(SETTINGS['business.kgsRates'].input, { GBP: 110 }, t)).toBe(
      '{"GBP":110}',
    );
  });

  it('shows the values of the history, the default as such', () => {
    expect(formatHistoryValue('search.cacheMinutes', null, t)).toBe('по умолчанию');
    expect(formatHistoryValue('search.cacheMinutes', 10, t)).toBe('10 мин');
    expect(formatHistoryValue('search.removedLongAgo', 3, t)).toBe('3');
  });
});
```

Создайте `apps/admin/src/pages/conversation-attention.spec.tsx`:

```tsx
import { CONVERSATION_ATTENTIONS } from '@amin/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AT,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { createI18n } from '../i18n/i18n.js';
import { renderApp } from '../test/render-app.js';

/** Why a conversation waits for a manager, said in the conversation itself (stage 4, part 5). */
describe('the mark of a conversation that waits for a manager', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has a sentence for every mark', () => {
    const i18n = createI18n();
    for (const attention of CONVERSATION_ATTENTIONS) {
      expect(i18n.exists(`conversations.conversation.attentionText.${attention}`)).toBe(true);
    }
  });

  it('says why the AI did not answer: the daily limit is spent', async () => {
    const api = signedIn();
    withConversation(api, conversation({ attention: 'ai_budget', attentionAt: AT }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(
      await screen.findByText(/AI не ответил: дневной предел расхода исчерпан/),
    ).toBeInTheDocument();
    expect(screen.getByText('Ждёт менеджера: дневной предел AI')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/settings/setting-text.spec.ts apps/admin/src/pages/conversation-attention.spec.tsx`

Expected: FAIL. `settings-ai.spec.tsx` — пять тестов: `TestingLibraryElementError: Unable to find an accessible element with the role "button" and name "Изменить"` (полей новых видов ещё нет); `setting-text.spec.ts` — `TypeError: choiceLabel is not a function`, `TypeError: undefined is not a function` (нет `weekdayLabel`); `conversation-attention.spec.tsx` — `AssertionError: expected false to be true` (текстов нет) и `Unable to find an element with the text: /AI не ответил: дневной предел расхода исчерпан/`; `Test Files  3 failed (3)`, `Tests  9 failed | 41 passed (50)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/i18n/ru-leads.ts`:

```ts
/** The texts of the «Заявки» section (stage 4, part 5), joined into `ru` as `leads`. */
export const leads = {
  title: 'Заявки',
  intro:
    'Заявки, которые оформил AI: клиент выбрал тур, цена перепроверена у поставщика. Все менеджеры видят все заявки; новая приходит со звуком и уведомлением. Список обновляется сам.',
  filter: 'Статус',
  all: 'Все',
  table: 'Заявки',
  empty: 'Заявок пока нет.',
  emptyStatus: 'Заявок с этим статусом нет.',
  more: 'Показать ещё',
  nobody: 'никто',
  tourLine: '{{resort}}, вылет {{date}}, ночей: {{nights}}',
  columns: {
    createdAt: 'Создана',
    customer: 'Клиент',
    tour: 'Тур',
    price: 'Цена',
    status: 'Статус',
    assigned: 'Ведёт',
  },
  // By the status of a lead (LEAD_STATUSES, @amin/contracts).
  statuses: {
    new: 'Новая',
    in_progress: 'В работе',
    booked: 'Забронирована',
    paid: 'Оплачена',
    cancelled: 'Отменена',
  },
  // By who made it (LEAD_SOURCES, @amin/contracts).
  sources: {
    ai: 'Оформил AI',
    manager: 'Оформил менеджер',
  },
  // The price as found and what the recheck said (RECHECK_STATUSES, @amin/contracts).
  prices: {
    same: '{{price}}, перепроверена',
    changed: '{{found}} → {{price}} при перепроверке',
    unavailable: '{{found}}, при перепроверке тура уже не было',
    unconfirmed: '{{found}}, не подтверждена: поставщик не ответил',
  },
  card: {
    back: '← Все заявки',
    title: 'Заявка: {{name}}',
    notFound: 'Заявка не найдена: возможно, ссылка устарела.',
    conversation: 'Открыть диалог',
    customer: 'Клиент',
    phone: 'Телефон',
    noPhone: 'нет',
    assigned: 'Ведёт',
    hotel: 'Отель',
    resort: 'Курорт',
    supplier: 'Поставщик',
    dates: 'Вылет',
    datesValue: '{{date}}, ночей: {{nights}}',
    party: 'Состав',
    adults: 'Взрослых: {{adults}}',
    adultsChildren: 'Взрослых: {{adults}}, дети: {{ages}}',
    room: 'Номер и питание',
    prices: 'Цена',
    priceKgs: 'В сомах',
    kgs: '≈ {{value}} сом при подборе',
    noKgs: 'курса не было',
    commissionNow: 'Комиссия',
    bookingRefNow: 'Номер заявки у поставщика',
    none: 'не задано',
    createdAt: 'Создана',
    priceNote:
      'Цена — из подбора и перепроверки у поставщика; окончательную менеджер подтверждает при бронировании.',
    statusTitle: 'Статус',
    status: 'Статус',
    comment: 'Комментарий',
    commentHint: 'Попадёт в историю заявки. Можно оставить комментарий без смены статуса.',
    saveStatus: 'Сохранить статус',
    fieldsTitle: 'Бронирование',
    bookingRef: 'Номер заявки у поставщика',
    commission: 'Комиссия, {{currency}}',
    commissionHint: 'До двух знаков после запятой. Пустое поле — комиссии нет.',
    commissionInvalid: 'Число не меньше 0, не больше двух знаков после запятой',
    note: 'Заметка',
    saveFields: 'Сохранить поля',
    historyTitle: 'История',
    noHistory: 'Изменений ещё не было.',
    event: '{{date}} — {{who}}',
    byAi: 'AI',
    created: 'Создана со статусом «{{status}}»',
    statusChange: 'Статус: «{{from}}» → «{{to}}»',
  },
} as const;
```

Создайте `apps/admin/src/i18n/ru-ai.ts`:

```ts
/** The texts of the «AI» section (stage 4, part 5), joined into `ru` as `ai`. */
export const ai = {
  title: 'AI',
  intro:
    'Промпты AI с версиями и откатом, модель и её цены, настройки и расход. Правила цены, заявок и безопасности задаются кодом и здесь не меняются.',
  cancel: 'Отмена',
  more: 'Показать ещё',
  tabs: {
    prompts: 'Промпты',
    models: 'Модель и настройки',
    usage: 'Расход',
  },
  prompts: {
    intro:
      'Системный промпт собирается из частей ниже. Правка создаёт новую версию и сразу делает её действующей; AI начинает читать её не позже чем через 30 секунд. Любую прежнюю версию можно вернуть из истории.',
    // By the key of a prompt (PROMPT_KEYS, @amin/contracts).
    keys: {
      'system.role': {
        label: 'Роль и тон',
        hint: 'Кто такой AI и как он пишет. Идёт в каждый запрос к модели.',
      },
      'system.sales': {
        label: 'Правила продаж',
        hint: 'Как AI выясняет потребности, подбирает туры и подводит к заявке. Идёт в каждый запрос.',
      },
      'system.channel.whatsapp': {
        label: 'Правила WhatsApp',
        hint: 'Как писать в WhatsApp: длина, оформление. Идёт в каждый запрос.',
      },
      'service.greeting': {
        label: 'Приветствие',
        hint: 'Первое сообщение диалога: кто пишет и зачем нужны данные клиента.',
      },
      'service.handoff': {
        label: 'Сообщение о передаче менеджеру',
        hint: 'Что получает клиент, когда AI дважды не смог ответить и диалог переходит менеджеру.',
      },
      'service.after_lead': {
        label: 'После заявки',
        hint: 'Что AI говорит клиенту, когда заявка создана. Срок ответа менеджера AI берёт из настроек «Срок ответа после заявки».',
      },
    },
    activeLine: 'Версия {{version}} · {{date}} · {{who}}',
    activeText: 'Действующий текст: {{label}}',
    noActive: 'Действующей версии нет.',
    byMigration: 'первая версия',
    edit: 'Изменить',
    history: 'История версий ({{count}})',
    editTitle: 'Изменить: {{label}}',
    editHint:
      'Сохранение создаёт новую версию и сразу делает её действующей. Прежний текст останется в истории.',
    text: 'Текст',
    length: 'Символов: {{length}} из {{max}}',
    invalid: 'Введите текст: от 1 до {{max}} символов, не только пробелы',
    save: 'Сохранить новую версию',
    historyTitle: 'История: {{label}}',
    historyTable: 'Версии промпта',
    version: 'Версия',
    when: 'Когда',
    who: 'Кто',
    characters: 'Символов',
    actions: 'Действия',
    activeBadge: 'Действует',
    show: 'Показать',
    showVersion: 'Показать версию {{version}}',
    activate: 'Вернуть',
    activateVersion: 'Сделать действующей версию {{version}}',
    confirmTitle: 'Сделать действующей версию {{version}}?',
    confirmText:
      'AI начнёт читать этот текст не позже чем через 30 секунд. Нынешняя версия останется в истории.',
    confirm: 'Да, сделать действующей',
    versionText: 'Текст версии {{version}}',
  },
  models: {
    title: 'Модели',
    intro:
      'Модели, которые разрешены кодом, и их цены в долларах за 1 млн токенов. Новая модель добавляется обновлением. Модель и уровень рассуждения выбираются в настройках ниже.',
    table: 'Модели и цены',
    model: 'Модель',
    input: 'Вход',
    cachedInput: 'Вход из кеша',
    cacheWrite: 'Запись в кеш',
    output: 'Выход',
    efforts: 'Уровни рассуждения',
    inUse: 'Используется',
    default: 'По умолчанию',
  },
  settings: {
    title: 'Настройки AI',
    intro:
      'Те же настройки, что в разделе «Настройки», группы «AI» и «Темп ответа»; каждое изменение попадает в их журнал.',
    table: 'Настройки AI и темпа ответа',
  },
  usage: {
    todayTitle: 'Сегодня, {{date}}',
    enabled: 'AI включён',
    disabled: 'AI выключен',
    spent: 'Потрачено {{spent}} из {{budget}}',
    budgetBar: 'Доля дневного предела',
    model: 'Модель: {{model}}, рассуждение: {{effort}}',
    budgetSpent: 'Дневной предел исчерпан: AI не отвечает до полуночи по Бишкеку.',
    waiting:
      'Ждут менеджера, потому что AI не начал ход: без ключа модели — {{noKey}}, из-за предела — {{budget}}.',
    daysTitle: 'По дням',
    total: 'С {{from}} по {{to}}: {{total}}',
    empty: 'За эти дни AI ничего не потратил.',
    table: 'Расход по дням',
    date: 'День',
    modelColumn: 'Модель',
    runs: 'Проходов',
    input: 'Вход, токенов',
    cacheRead: 'Из кеша',
    cacheWrite: 'В кеш',
    output: 'Выход',
    cost: 'Стоимость',
  },
} as const;
```

Замените содержимое `apps/admin/src/i18n/ru.ts` целиком на:

```ts
import { ai } from './ru-ai.js';
import { leads } from './ru-leads.js';

/**
 * Every text of the interface. A second language is a second file with the same keys
 * (`satisfies Messages` keeps them in step). The sections of stage 4 keep theirs in files of
 * their own (`ru-leads.ts`, `ru-ai.ts`), joined here.
 */
export const ru = {
  app: {
    name: 'Amin',
    loading: 'Загрузка…',
    // A section loaded on demand that failed (layout/section-boundary.tsx).
    updated: 'Админка обновилась — обновите страницу.',
    sectionFailed:
      'Раздел не открылся из-за ошибки. Обновите страницу; если не поможет, сообщите разработчику.',
    reload: 'Обновить страницу',
  },
  login: {
    title: 'Вход в админку',
    email: 'Почта',
    password: 'Пароль',
    submit: 'Войти',
    invalidEmail: 'Введите адрес почты',
    passwordRequired: 'Введите пароль',
    passwordTooLong: 'Не длиннее {{max}} символов',
    invalidCredentials: 'Неверная почта или пароль',
    tooManyAttempts: 'Слишком много неудачных попыток. Попробуйте через {{minutes}} мин.',
  },
  changePassword: {
    title: 'Смена пароля',
    required: 'Пароль выдан администратором. Задайте свой, чтобы продолжить.',
    current: 'Текущий пароль',
    currentRequired: 'Введите текущий пароль',
    new: 'Новый пароль',
    confirm: 'Новый пароль ещё раз',
    hint: 'От {{min}} до {{max}} символов',
    submit: 'Сменить пароль',
    tooShort: 'Не короче {{min}} символов',
    tooLong: 'Не длиннее {{max}} символов',
    mismatch: 'Пароли не совпадают',
    invalidCurrent: 'Текущий пароль неверен',
    unchanged: 'Новый пароль совпадает с текущим',
    done: 'Пароль изменён. Остальные сеансы завершены.',
  },
  layout: {
    home: 'Главная',
    conversations: 'Диалоги',
    leads: 'Заявки',
    ai: 'AI',
    search: 'Поиск туров',
    changePassword: 'Сменить пароль',
    managers: 'Менеджеры',
    suppliers: 'Поставщики',
    settings: 'Настройки',
    channels: 'Каналы',
    logout: 'Выйти',
    logoutFailed: 'Не удалось выйти: сеанс ещё открыт. Повторите попытку.',
    menu: 'Меню',
    // The chime of a new lead and of a conversation handed over (stage 4, part 5).
    soundOn: 'Звук: вкл.',
    soundOff: 'Звук: выкл.',
    soundHint:
      'Звук о новой заявке и о передаче диалога менеджеру. Настройка хранится в этом браузере.',
  },
  roles: {
    manager: 'Менеджер',
    admin: 'Администратор',
  },
  home: {
    greeting: 'Здравствуйте, {{name}}',
  },
  // The «Ошибки» section, its menu entry included.
  errorLog: {
    menu: 'Ошибки',
    title: 'Ошибки',
    intro:
      'Сбои запросов к поставщикам за последние 30 дней, задачи, которые не выполнились, сообщения клиентам, которые не ушли, и сбои AI.',
    tabs: {
      suppliers: 'Поставщики',
      jobs: 'Задачи',
      deliveries: 'Доставка',
      ai: 'AI',
    },
    // The failures of the AI (stage 4, part 5).
    ai: {
      intro:
        'Ходы AI, которые не удались (модель не ответила, ответ оборвался, сбой нашего кода), и вызовы инструментов с ошибкой — за последние 30 дней. Код говорит, что случилось; что увидел клиент — в диалоге. После двух сбоев подряд диалог переходит к менеджеру сам.',
      empty: 'Сбоев AI нет.',
      table: 'Сбои AI',
      when: 'Когда',
      what: 'Что не удалось',
      code: 'Код',
      conversation: 'Диалог',
      run: 'Ход AI, модель {{model}}',
      tool: 'Инструмент {{tool}}',
      openConversation: 'Открыть диалог',
      more: 'Показать ещё',
    },
    // The failures of message delivery (stage 3, part 6).
    deliveries: {
      intro:
        'Сообщения клиентам, которые не ушли: канал отказал, повторы кончились, исход отправки неизвестен или номер убран из списка разрешённых. Текст сообщения — в диалоге.',
      empty: 'Сбоев доставки нет.',
      table: 'Сбои доставки сообщений',
      when: 'Когда',
      conversation: 'Диалог',
      author: 'Кто писал',
      reason: 'Причина',
      noReason: 'причина не записана',
      more: 'Показать ещё',
    },
    // One entry per supplier error code (SUPPLIER_ERROR_KINDS of @amin/contracts), for wherever a
    // supplier's failure is shown (the «Поставщики» section too). A test checks every code.
    codes: {
      auth: {
        label: 'Нет доступа',
        hint: 'Поставщик не принял наш токен: токен неверен или IP сервера не в списке разрешённых. Нужно обратиться к поставщику.',
      },
      timeout: {
        label: 'Нет ответа вовремя',
        hint: 'Поставщик не ответил за время из «Настроек». Обычно проходит само; если повторяется часто — увеличьте это время.',
      },
      bad_request: {
        label: 'Неверный запрос',
        hint: 'Поставщик отклонил параметры запроса. Скорее всего, ошибка на нашей стороне — сообщите разработчику.',
      },
      narrow_range: {
        label: 'Слишком широкий диапазон',
        hint: 'Поставщик не ищет по такому широкому диапазону дат или ночей. Поиск сам сужает его один раз.',
      },
      no_results: {
        label: 'Ничего не найдено',
        hint: 'У поставщика нет туров по запросу. Это не сбой.',
      },
      unavailable: {
        label: 'Поставщик недоступен',
        hint: 'Сервер поставщика не отвечает или отвечает ошибкой. Обычно проходит само.',
      },
      unknown: {
        label: 'Непонятный ответ',
        hint: 'Ответ, который мы не смогли разобрать: неизвестная ошибка, другой формат или слишком большой ответ. Сообщите разработчику.',
      },
    },
    suppliers: {
      lastDay: 'За сутки: {{value}}',
      latest: 'Последний сбой: {{label}}, {{date}}',
      none: 'Сбоев нет',
      filterSupplier: 'Поставщик',
      filterCode: 'Что случилось',
      all: 'Все',
      when: 'Когда',
      supplier: 'Поставщик',
      action: 'Запрос',
      code: 'Что случилось',
      detail: 'Пояснение',
      duration: 'Длился',
      seconds: '{{value}} с',
      samoCode: 'ошибка поставщика {{code}}',
      httpStatus: 'HTTP {{status}}',
      table: 'Сбои запросов к поставщикам',
      empty: 'Сбоев нет.',
      more: 'Показать ещё',
    },
    jobs: {
      intro:
        'Задачи, которые не выполнились и после повторов. Когда причина устранена, задачу можно перезапустить: она встанет в свою очередь заново. Задача, которую никто не тронул, удаляется через год.',
      filterQueue: 'Очередь',
      all: 'Все',
      option: '{{label}} ({{number}})',
      when: 'Когда',
      job: 'Задача',
      error: 'Ошибка',
      data: 'Данные',
      attempts: 'Попыток',
      actions: 'Действия',
      hidden: 'скрыто',
      moreFields: 'и ещё {{value}}',
      noData: '—',
      noSource: 'Неизвестная очередь',
      noError: 'Без описания',
      conflict:
        'Не перезапущена: такая задача уже в очереди. Без нового перезапуска удалится через 7 дней',
      table: 'Задачи, которые не выполнились',
      empty: 'Таких задач нет.',
      more: 'Показать ещё',
      cancel: 'Отмена',
      // By queue (APP_QUEUES of the API); a queue without a name here shows as it is.
      queues: {
        cleanup: 'Очистка старых данных',
        catalogSync: 'Обновление каталога поставщика',
        catalogSyncAll: 'Ежедневное обновление каталогов',
      },
      redrive: {
        open: 'Перезапустить',
        title: 'Перезапустить задачу',
        message:
          'Задача «{{job}}» встанет в свою очередь заново и выполнится с начала. Перезапускайте, когда причина сбоя устранена.',
        submit: 'Перезапустить',
      },
      remove: {
        open: 'Удалить',
        title: 'Удалить задачу',
        message: 'Задача «{{job}}» будет удалена и больше не выполнится. Вернуть её нельзя.',
        submit: 'Удалить',
      },
      outcomes: {
        redriven: 'Задача перезапущена: она снова в своей очереди.',
        conflict:
          'Не перезапущена: такая задача уже стоит в очереди. Дождитесь её или удалите эту.',
        unroutable: 'Не перезапущена: её очереди больше нет. Задачу можно только удалить.',
        gone: 'Этой задачи уже нет: её перезапустили или удалили.',
        deleted: 'Задача удалена.',
        alreadyDeleted: 'Этой задачи уже нет: её перезапустили или удалили.',
      },
    },
  },
  managers: {
    title: 'Менеджеры',
    name: 'Имя',
    email: 'Почта',
    role: 'Роль',
    status: 'Состояние',
    createdAt: 'Создан',
    you: '(вы)',
    active: 'Работает',
    inactive: 'Отключён',
    mustChangePassword: 'Ждёт смены пароля',
    actions: 'Действия',
    cancel: 'Отмена',
    form: {
      invalidEmail: 'Введите адрес почты',
      nameRequired: 'Введите имя (до {{max}} символов)',
    },
    create: {
      open: 'Добавить менеджера',
      title: 'Новый менеджер',
      submit: 'Добавить',
    },
    edit: {
      open: 'Изменить',
      title: 'Изменить учётную запись',
      submit: 'Сохранить',
      ownRole: 'Свою роль изменить нельзя',
    },
    switchOff: {
      open: 'Отключить',
      title: 'Отключить учётную запись',
      message:
        'Учётная запись «{{name}}» будет отключена: войти с ней нельзя, все её сеансы завершатся сразу. Включить её можно в любой момент.',
      submit: 'Отключить',
    },
    switchOn: 'Включить',
    reset: {
      open: 'Сбросить пароль',
      title: 'Сбросить пароль',
      message:
        'Для «{{name}}» будет выдан новый пароль: текущий перестанет действовать, все сеансы завершатся, при входе нужно будет задать свой.',
      submit: 'Выдать новый пароль',
    },
    issued: {
      title: 'Пароль выдан',
      intro: 'Пароль для «{{name}}»:',
      password: 'Выданный пароль',
      copy: 'Скопировать',
      copied: 'Скопировано',
      once: 'Пароль показывается один раз. Передайте его менеджеру: при первом входе он задаст свой.',
      done: 'Готово',
    },
    errors: {
      emailTaken: 'Эта почта уже занята',
      notFound: 'Учётная запись не найдена: возможно, её уже изменили. Обновите страницу.',
      ownAccess: 'Свою роль изменить и себя отключить нельзя',
      ownPassword: 'Свой пароль меняйте в разделе «Сменить пароль»',
    },
  },
  settings: {
    title: 'Настройки',
    intro: 'Изменение применяется без перезапуска: везде — не позже чем через минуту.',
    groups: {
      ai: 'AI',
      pace: 'Темп ответа',
      search: 'Поиск',
      business: 'Бизнес',
      whatsapp: 'WhatsApp',
      watchdog: 'Сторож и сверка',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
      ai: {
        enabled: {
          label: 'AI отвечает клиентам',
          hint: 'Включённый AI отвечает на сообщения номеров из списка разрешённых в диалогах, которые ведёт AI. Выключен до живой проверки этапа 4: включается, когда на сервере есть ключ OpenAI.',
        },
        model: {
          label: 'Модель',
          hint: 'Модель OpenAI для каждого запроса. gpt-6-luna — основная и самая дешёвая; gpt-6.1-sol примерно в 20 раз дороже и нужна только для сравнения на тестовых диалогах.',
        },
        effort: {
          label: 'Уровень рассуждения',
          hint: 'Сколько модель думает перед ответом. Токены рассуждения оплачиваются как ответ: выше уровень — дороже и дольше. Если модель не поддерживает выбранный уровень, берётся ближайший более высокий.',
        },
        maxToolSteps: {
          label: 'Шагов за ход',
          hint: 'Сколько запросов к модели делает один ход: на каждом шаге модель может вызвать инструмент (поиск, заявку). На последнем шаге инструменты не вызываются — модель отвечает.',
        },
        contextMessages: {
          label: 'Сообщений в контексте',
          hint: 'Сколько последних сообщений диалога читает модель. Больше — дороже каждый ход.',
        },
        dailyBudgetUsd: {
          label: 'Дневной предел расхода',
          hint: 'Сколько долларов AI может потратить за сутки по ценам моделей. Когда предел исчерпан, AI не отвечает до следующих суток, диалоги ждут менеджера, администратор получает оповещение.',
        },
      },
      pace: {
        silenceSeconds: {
          label: 'Ожидание тишины',
          hint: 'Ход AI начинается, когда клиент столько секунд ничего не пишет. Несколько сообщений подряд получают один ответ.',
        },
        seriesMaxSeconds: {
          label: 'Предел ожидания серии',
          hint: 'Дольше этого от первого сообщения серии AI не ждёт: если клиент всё пишет и пишет, ход начинается всё равно.',
        },
        maxRestarts: {
          label: 'Повторов хода подряд',
          hint: 'Если клиент пишет, пока AI готовит ответ, ход начинается заново со всеми сообщениями — не больше стольких раз подряд, затем ответ уходит как есть.',
        },
      },
      search: {
        supplierTimeoutSeconds: {
          label: 'Время на запрос к поставщику',
          hint: 'Сколько ждать ответа поставщика, считая очередь к нему. Запрос дольше считается неудачным.',
        },
        supplierConcurrency: {
          label: 'Одновременных запросов к поставщику',
          hint: 'Сколько запросов к одному поставщику идут одновременно в каждом процессе (сайт и фоновые задачи — отдельно). Остальные ждут очереди.',
        },
        supplierMaxResponseMebibytes: {
          label: 'Предел размера ответа поставщика',
          hint: 'Ответ больше этого не дочитывается, и запрос считается неудачным.',
        },
        maxRequestsPerSearch: {
          label: 'Запросов к поставщикам на один поиск',
          hint: 'Широкий диапазон дат делится на окна; запросов у всех поставщиков вместе — не больше этого числа.',
        },
        cacheMinutes: {
          label: 'Срок кеша поиска',
          hint: 'Сколько повтор того же поиска получает готовый результат без запросов к поставщикам. 0 — кеш не используется.',
        },
        offersForAi: {
          label: 'Предложений для AI',
          hint: 'Сколько лучших предложений поиска получает AI.',
        },
      },
      business: {
        kgsRates: {
          label: 'Курс сома',
          hint: 'Сколько сомов за единицу валюты поставщика. По нему считается справочная цена в сомах; у валюты без курса цены в сомах нет.',
        },
        workHours: {
          label: 'Часы работы менеджеров',
          hint: 'Дни и часы по времени Бишкека. По ним AI выбирает, какой срок ответа назвать клиенту после заявки. Тексты срока не меняются вместе с часами: поменяв часы, проверьте «Срок ответа после заявки».',
        },
        replyPromise: {
          label: 'Срок ответа после заявки',
          hint: 'Что AI говорит клиенту о сроке ответа менеджера после заявки: в часы работы и в нерабочее время. Время в тексте («после 9:00») пишется вручную — держите его в согласии с часами работы.',
        },
      },
      whatsapp: {
        allowedNumbers: {
          label: 'Разрешённые номера',
          hint: 'Только с этими номерами WhatsApp платформа ведёт переписку. Сообщения других чатов, групп, статусов и каналов отбрасываются при получении: не сохраняются, не попадают в очередь и остаются без ответа. Пустой список — не обрабатывается ни один чат.',
        },
        maxReplyAgeMinutes: {
          label: 'Возраст сообщения без ответа AI',
          hint: 'Сообщение клиента старше этого (пришло с опозданием или найдено сверкой после сбоя) AI не отвечает: диалог помечается для менеджера.',
        },
        sendsPerMinute: {
          label: 'Исходящих в минуту',
          hint: 'Сколько сообщений номер отправляет за минуту всем клиентам вместе. Остальные ждут своей очереди и уходят позже.',
        },
        sendsPerContactHour: {
          label: 'Сообщений клиенту в час',
          hint: 'Сколько сообщений уходит одному клиенту за час. WAHA советует не больше 4 в час тем, кто ответил; меньшее значение замедлит переписку.',
        },
        pauseSeconds: {
          label: 'Пауза между сообщениями',
          hint: 'Не меньше этого времени между двумя исходящими одного диалога.',
        },
        pauseJitterSeconds: {
          label: 'Случайная добавка к паузе',
          hint: 'До стольких секунд случайно добавляется к паузе, чтобы ответы не шли с одинаковым интервалом.',
        },
        typingMinSeconds: {
          label: 'Минимум «печатает»',
          hint: 'Сколько клиент видит «печатает…» перед коротким ответом. Длинный ответ «печатается» дольше, до предела ниже.',
        },
        typingMaxSeconds: {
          label: 'Предел «печатает»',
          hint: 'Дольше этого «печатает…» не показывается. 0 — ответы уходят сразу, без «печатает…».',
        },
      },
      watchdog: {
        silenceMinutes: {
          label: 'Порог тишины канала',
          hint: 'Если столько минут не приходит ни одного события разрешённых чатов, сторож перезапускает сессию WhatsApp. 0 — не перезапускать из-за тишины (с тестовыми номерами тишина — обычное дело). Меньше 60 минут не ставьте: перезапуск — лишний риск для номера.',
        },
        reconcileMinutes: {
          label: 'Период сверки',
          hint: 'Как часто сверка запрашивает у WAHA последние сообщения разрешённых чатов и добавляет пропущенные.',
        },
        sendFailuresBeforeRestart: {
          label: 'Сбоев отправки до перезапуска',
          hint: 'Сколько отправок подряд должны не пройти, чтобы сторож перезапустил сессию. При ограничениях WhatsApp (463, 475) сессия не перезапускается.',
        },
      },
    },
    units: {
      seconds: '{{value}} с',
      minutes: '{{value}} мин',
      mebibytes: '{{value}} МиБ',
      count: '{{value}}',
      dollars: '{{value}} $',
    },
    setting: 'Настройка',
    value: 'Значение',
    default: 'По умолчанию',
    state: 'Состояние',
    actions: 'Действия',
    byDefault: 'Как по умолчанию',
    overridden: 'Изменена',
    changedBy: '{{date}}, {{name}}',
    storedValueIgnored: 'Сохранённое значение не подходит — действует значение по умолчанию',
    noRates: 'не задан',
    noNumbers: 'нет — ни один чат не обрабатывается',
    switchOn: 'включено',
    switchOff: 'выключено',
    // The levels of reasoning of a model (AI_EFFORTS, @amin/contracts).
    efforts: {
      none: 'без рассуждения',
      low: 'низкий',
      medium: 'средний',
      high: 'высокий',
      xhigh: 'очень высокий',
      max: 'наибольший',
    },
    reset: 'Сбросить',
    edit: {
      open: 'Изменить',
      submit: 'Сохранить',
      cancel: 'Отмена',
      integerRange: 'Целое число от {{min}} до {{max}}',
      integerInvalid: 'Введите целое число от {{min}} до {{max}}',
      ratesHint: 'Сомов за единицу валюты. Пустое поле — курса нет.',
      rateLabel: '{{currency}}',
      rateInvalid: 'Число от {{min}} до {{max}}, не больше {{digits}} знаков после запятой',
      phonesLabel: 'Номера, по одному в строке',
      phonesHint:
        'В международном формате, с кодом страны: +996 555 123 456. Пробелы, скобки и дефисы можно оставить; повтор номера убирается. Пустое поле — ни одного номера.',
      phonesInvalid:
        'Строка {{line}}: «{{text}}» — не номер в международном формате (+996 555 123 456)',
      phonesTooMany: 'Не больше {{max}} номеров',
      daysLabel: 'Рабочие дни',
      daysInvalid: 'Выберите хотя бы один день',
      fromLabel: 'С',
      toLabel: 'До',
      timeHint: 'ЧЧ:ММ по времени Бишкека',
      timeInvalid: 'Время в формате ЧЧ:ММ, конец — позже начала',
      textHint: 'До {{max}} символов',
      textInvalid: 'От 1 до {{max}} символов',
      replyPromise: {
        workHours: 'В рабочее время',
        offHours: 'В нерабочее время',
      },
    },
    history: {
      title: 'Журнал изменений',
      when: 'Когда',
      setting: 'Настройка',
      from: 'Было',
      to: 'Стало',
      who: 'Кто',
      noManager: '—',
      default: 'по умолчанию',
      empty: 'Изменений ещё не было.',
      more: 'Показать ещё',
    },
    errors: {
      notFound: 'Такой настройки нет: возможно, админка устарела. Обновите страницу.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  search: {
    title: 'Поиск туров',
    intro:
      'Поиск спрашивает всех включённых поставщиков сразу и может занять до 30 секунд. Цена — в валюте поставщика, в сомах — справочно, по курсу из настроек.',
    form: {
      departure: 'Город вылета',
      country: 'Страна',
      resorts: 'Курорты',
      anyResort: 'Любой',
      checkInFrom: 'Вылет с',
      checkInTo: 'Вылет по',
      nightsFrom: 'Ночей от',
      nightsTo: 'Ночей до',
      adults: 'Взрослых',
      children: 'Детей',
      childAge: 'Возраст ребёнка {{number}}',
      meals: 'Питание',
      anyMeal: 'Любое',
      stars: 'Звёзды',
      star: '{{value}}★',
      budget: 'Бюджет, не дороже',
      budgetCurrency: 'Валюта бюджета',
      submit: 'Искать',
      searching: 'Ищем у поставщиков…',
    },
    invalid: {
      departure: 'Выберите город вылета',
      country: 'Выберите страну',
      checkIn: 'Даты вылета: первая не позже последней, не больше 31 дня',
      checkInPassed: 'Первая дата вылета уже прошла',
      checkInTooFar: 'Первая дата вылета — не дальше чем через 18 месяцев',
      nights: 'Ночей от 1 до 30, «от» не больше «до»',
      adults: 'Взрослых от 1 до 9',
      children: 'Не больше трёх детей от 0 до 17 лет',
      budget: 'Бюджет — число больше нуля',
      other: 'Проверьте поля формы',
    },
    unavailable: {
      no_suppliers:
        'Искать сейчас не у кого: нет поставщика, который включён и настроен (раздел «Поставщики»).',
      no_catalog:
        'Каталоги поставщиков ещё не загружены: поиск заработает после первого обновления каталога.',
    },
    unknown: {
      departure: 'Такого города вылета у поставщиков нет: {{values}}.',
      country: 'Из этого города не продают: {{values}}.',
      resorts: 'Таких курортов в этой стране нет: {{values}}.',
      meals: 'Такого питания нет: {{values}}.',
      options: 'Есть: {{options}}',
      more: '{{options}} и ещё {{count}}',
    },
    results: {
      title: 'Предложения',
      found: 'Найдено предложений: {{value}}',
      empty: 'Ничего не найдено. Попробуйте другие даты, ночи или условия.',
      cached: 'Тот же запрос недавно уже искали: показан результат от {{date}}.',
      partial: 'Результат может быть неполным: не все поставщики ответили полностью.',
      hotel: 'Отель',
      resort: 'Курорт',
      room: 'Номер и питание',
      dates: 'Вылет',
      nights: '{{value}} ноч.',
      price: 'Цена',
      priceKgs: '≈ {{value}} сом',
      noKgs: 'нет курса',
      places: 'Места',
      supplier: 'Поставщик',
      recheck: 'Перепроверка',
      noStars: 'без звёзд',
      hotelPlaces: 'Отель: {{value}}',
      flightThere: 'Туда: {{value}}',
      flightBack: 'Обратно: {{value}}',
      instant: 'Мгновенное подтверждение',
    },
    // Places left (OFFER_AVAILABILITY, @amin/contracts).
    availability: {
      yes: 'есть',
      few: 'мало',
      request: 'под запрос',
      no: 'нет',
      unknown: 'неизвестно',
    },
    suppliers: {
      ok: '{{name}}: ответил, предложений: {{offers}}',
      partial: '{{name}}: ответил не полностью ({{reason}}), предложений: {{offers}}',
      partialNoReason: '{{name}}: ответил не полностью, предложений: {{offers}}',
      failed: '{{name}}: не ответил ({{reason}})',
      failedNoReason: '{{name}}: не ответил',
      notSearched: '{{name}}: не спрошен ({{reason}})',
      notSearchedNoReason: '{{name}}: не спрошен',
      narrowed: 'диапазон слишком широкий, искали в его части',
      busy: 'занято нашими запросами',
      busyFailed:
        '{{name}}: не спрошен вовремя — занято нашими запросами (другие поиски в это же время). Повторите поиск.',
    },
    // Why a supplier was not asked (SEARCH_SKIP_REASONS, @amin/contracts).
    skipReasons: {
      resorts: 'у него нет этих курортов',
      meals: 'у него нет такого питания',
      request_cap: 'не хватило предела запросов на поиск',
    },
    // A supplier's failure (SUPPLIER_ERROR_KINDS, @amin/contracts).
    errorKinds: {
      auth: 'не пускает нас',
      timeout: 'не успел ответить',
      bad_request: 'отклонил запрос',
      narrow_range: 'диапазон слишком широкий',
      no_results: 'нет результатов',
      unavailable: 'недоступен',
      unknown: 'непонятный ответ',
    },
    recheck: {
      open: 'Перепроверить цену',
      same: 'Цена та же: {{price}}',
      changed: 'Цена изменилась: {{price}}',
      unavailable: 'Предложение больше недоступно',
      unconfirmed: 'Не удалось проверить (поставщик: {{reason}})',
      unconfirmedOff: 'Не удалось проверить: поставщик отключён или не настроен',
    },
    errors: {
      offerNotFound: 'Предложение не найдено: результаты поиска хранятся 30 дней. Повторите поиск.',
      searchNotFound: 'Поиск не найден: результаты хранятся 30 дней. Повторите поиск.',
    },
  },
  suppliers: {
    title: 'Поставщики',
    intro:
      'Отключённого поставщика поиск не спрашивает, его каталог сохраняется. Каталог обновляется сам раз в сутки, ночью.',
    unusedEnv:
      'Заданы переменные {{variables}}, но поставщика с таким номером нет: они не используются. Новый поставщик добавляется в коде.',
    supplier: 'Поставщик',
    connection: 'Подключение',
    catalog: 'Каталог',
    commission: 'Комиссия',
    actions: 'Действия',
    configured: 'Настроен',
    notConfigured: 'Не настроен',
    notConfiguredHint:
      'Не заданы переменные SUPPLIER_{{index}}_BASE_URL и SUPPLIER_{{index}}_API_TOKEN',
    enabled: 'Включён',
    disabled: 'Отключён',
    switchOff: 'Отключить',
    switchOn: 'Включить',
    noCommission: 'не задана',
    percent: '{{value}} %',
    state: {
      working: 'Работает',
      broken: 'Не работает',
      failed: 'Сбой обновления',
      empty: 'Каталог не загружен',
    },
    // How the last catalog sync ended, by `outcome` (CATALOG_SYNC_OUTCOMES, @amin/contracts).
    outcomes: {
      ok: 'Обновлён',
      auth: 'Поставщик не пускает: не принят токен или IP сервера',
      timeout: 'Поставщик не ответил вовремя',
      bad_request: 'Поставщик отклонил запрос',
      narrow_range: 'Поставщик отклонил запрос как слишком широкий',
      no_results: 'Поставщик прислал пустой ответ',
      unavailable: 'Поставщик недоступен',
      unknown: 'Ответ поставщика не удалось разобрать',
      internal: 'Сбой на нашей стороне, подробности — в журнале worker',
      interrupted: 'Обновление прервано (перезапуск или превышение срока)',
    },
    neverSynced: 'Ещё не обновлялся',
    lastSuccess: 'Обновлён {{date}}',
    lastAttempt: 'Последняя попытка {{date}}',
    details: 'Подробности: {{error}}',
    counts:
      'Городов вылета: {{departures}} · стран: {{countries}} · курортов: {{resorts}} · питания: {{meals}} · отелей: {{hotels}}',
    skipped:
      'Не прочитано строк ответа и пропущено — курортов: {{resorts}}, питания: {{meals}}, отелей: {{hotels}}',
    heldAll:
      'Поставщик прислал намного меньше прежнего: каталог оставлен как был. Если повторится при следующем обновлении, изменения примутся.',
    // Countries and cities by the supplier's own ids: the catalog keeps no names for held rows.
    heldCountries:
      'Оставлены активными, хотя поставщик перестал их присылать, — отелей: {{hotels}}, курортов: {{resorts}}; страны (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    heldDepartures:
      'Оставлены активными, хотя поставщик перестал их присылать, — направлений: {{routes}}; города вылета (номера у поставщика): {{ids}}. Если повторится, изменения примутся.',
    moreIds: '{{ids}} и ещё {{more}}',
    sync: {
      open: 'Обновить каталог',
      queued: 'В очереди с {{date}}',
      running: 'Обновляется (запрошено {{date}})',
      waitingRetry: 'Попытка не удалась, следующая — {{date}}',
      done: 'Обновление каталога «{{name}}» поставлено в очередь.',
      alreadyQueued: 'Обновление каталога «{{name}}» уже в очереди.',
      alreadyRunning: 'Каталог «{{name}}» уже обновляется.',
      alreadyWaiting:
        'Обновление каталога «{{name}}» уже идёт: попытка не удалась, следующая — {{date}}.',
    },
    edit: {
      title: 'Комиссия: {{name}}',
      label: 'Комиссия, %',
      hint: 'От 0 до 100, не больше двух знаков после запятой. Пустое поле — комиссия не задана.',
      invalid: 'Число от 0 до 100, не больше двух знаков после запятой',
      open: 'Изменить комиссию',
      submit: 'Сохранить',
      cancel: 'Отмена',
    },
    errors: {
      notFound: 'Поставщик не найден: возможно, админка устарела. Обновите страницу.',
      notConfigured:
        'У поставщика не заданы адрес и токен: обновлять каталог не с кем. Их задают на сервере.',
      invalid: 'Сервер не принял значение. Обновите страницу и проверьте его.',
    },
  },
  // The alerts of the channels above every page (ALERT_KINDS, @amin/contracts).
  alerts: {
    // By the kind of the alert (ALERT_KINDS, @amin/contracts).
    titles: {
      waha_unavailable: 'WhatsApp не работает',
      session_down: 'WhatsApp не работает',
      session_unpaired: 'WhatsApp не подключён',
      restricted: 'WhatsApp ограничил номер',
      restarted: 'Сессия WhatsApp перезапущена',
      watchdog_silent: 'Сторож каналов молчит',
    },
    kinds: {
      waha_unavailable:
        'Шлюз WAHA не отвечает: сообщения не принимаются и не отправляются. Отвечайте клиентам с телефона.',
      session_down:
        'Сессия WhatsApp остановлена или не запускается: сообщения не принимаются и не отправляются. Отвечайте клиентам с телефона.',
      session_unpaired:
        'Номер отвязан от платформы: нужен новый QR-код в разделе «Каналы». До тех пор отвечайте клиентам с телефона.',
      restricted:
        'WhatsApp временно не даёт писать новым контактам (ошибки 463, 475). Ответы новым клиентам ждут снятия ограничения; сессия не перезапускается.',
      restarted:
        'Сторож перезапустил сессию. Если ответы не уходят, отвечайте клиентам с телефона.',
      watchdog_silent:
        'Фоновые задачи давно не проверяли WhatsApp: состояние канала может быть неизвестно. Сообщите администратору.',
    },
    reasons: {
      session: 'Причина: сессия остановилась.',
      send_failures: 'Причина: несколько отправок подряд не прошли.',
      silence: 'Причина: долго не было событий.',
    },
    until: 'Снимется {{date}}.',
    untilUnknown: 'Время снятия пока неизвестно.',
    since: 'С {{date}}',
    held: 'Исходящих ждут канала: {{count}}. Они уйдут, когда WhatsApp снова примет их.',
    openChannels: 'Открыть «Каналы»',
    // When the AI stopped answering on its own: administrators only (stage 4, part 5).
    ai: {
      noKeyTitle: 'AI не отвечает: на сервере нет ключа модели',
      noKey:
        'Диалогов ждут менеджера из-за этого: {{count}}. Ключ OPENAI_API_KEY задаётся на сервере; до тех пор отвечайте клиентам сами.',
      budgetTitle: 'AI не отвечает: дневной предел расхода исчерпан',
      budget:
        'Потрачено {{spent}} из {{budget}}. Диалогов ждут менеджера: {{count}}. AI снова ответит после полуночи по Бишкеку; предел меняется в «Настройки» → «AI».',
      open: 'Открыть раздел «AI»',
    },
  },
  // The «Диалоги» section (stage 3, part 6).
  conversations: {
    title: 'Диалоги',
    intro:
      'Переписка с клиентами в WhatsApp — только с номерами из списка «Разрешённые номера». Список и переписка обновляются сами.',
    filter: 'Какие диалоги показать',
    // By the list (CONVERSATION_FILTERS, @amin/contracts).
    filters: {
      open: 'Открытые',
      mine: 'Мои',
      attention: 'Ждут менеджера',
      closed: 'Закрытые',
    },
    empty: {
      open: 'Открытых диалогов нет.',
      mine: 'У вас нет открытых диалогов. Возьмите диалог себе или ответьте клиенту.',
      attention: 'Ни один диалог не ждёт менеджера.',
      closed: 'Закрытых диалогов нет.',
    },
    more: 'Показать ещё',
    // «Обновить» (stage 3, part 4c): counts only.
    refresh: {
      button: 'Обновить',
      one: 'Обновить диалог',
      all: 'Обновить все диалоги',
      done: 'Добавлено сообщений: {{messages}}, файлов загружено: {{files}}',
      partly: 'Не получилось шагов: {{failed}} — попробуйте позже',
      failed: 'Обновить не удалось — попробуйте ещё раз',
      notListed: 'Номера клиента нет в списке разрешённых: обновить нельзя.',
      notConfigured: 'WhatsApp не настроен на сервере: обновить нельзя.',
    },
    noName: 'Без имени',
    unread: 'Непрочитанных: {{count}}',
    modes: {
      ai: 'Отвечает AI',
      human: 'Отвечает менеджер',
    },
    statuses: {
      open: 'Открыт',
      closed: 'Закрыт',
    },
    // By the mark of a conversation (CONVERSATION_ATTENTIONS, @amin/contracts).
    attention: {
      late_message: 'Ждёт менеджера',
      ai_no_key: 'Ждёт менеджера: у AI нет ключа',
      ai_budget: 'Ждёт менеджера: дневной предел AI',
      preexisting: 'Ждёт менеджера: контакт был до подключения',
    },
    assigned: 'Ведёт: {{name}}',
    notListed: 'Номер не в списке',
    // The customer's WhatsApp profile (stage 3, live fixes): kept for the listed numbers only.
    customer: {
      avatar: 'Фото профиля',
      whatsappName: 'Имя в WhatsApp: {{name}}',
    },
    preview: {
      deleted: 'Сообщение удалено клиентом',
      by: {
        ai: 'AI: ',
        manager: 'Менеджер: ',
        system: 'Система: ',
      },
      // A message without text, by its kind (MESSAGE_TYPES, @amin/contracts).
      types: {
        text: 'Сообщение',
        image: 'Фото',
        audio: 'Голосовое сообщение',
        video: 'Видео',
        document: 'Документ',
        other: 'Вложение',
      },
    },
    authors: {
      customer: 'Клиент',
      ai: 'AI',
      phone: 'Менеджер с телефона',
      system: 'Система',
    },
    notifications: {
      enable: 'Включить уведомления',
      granted: 'Уведомления браузера включены',
      denied: 'Уведомления запрещены в настройках браузера',
    },
    files: {
      pending: 'Файл загружается…',
      failed: 'Файл не получен',
      image: 'Фото клиента',
      audio: 'Голосовое сообщение',
      download: 'Скачать: {{name}}',
      file: 'файл',
    },
    message: {
      label: '{{author}}, {{date}}',
      held: 'Ждёт канала: уйдёт, когда WhatsApp снова примет сообщения.',
      reason: 'Причина: {{reason}}',
      // By the status of a message (MESSAGE_STATUSES, @amin/contracts).
      statuses: {
        received: 'Получено',
        queued: 'В очереди',
        sent: 'Отправлено',
        delivered: 'Доставлено',
        read: 'Прочитано',
        failed: 'Не отправлено.',
        cancelled: 'Отменено: диалог взял менеджер',
      },
      edited: 'изменено',
      deleted: 'удалено клиентом',
      history: 'Прежние версии: {{count}}',
      version: '{{date}}: {{text}}',
      noText: 'без текста',
      reaction: 'Реакция клиента: {{emoji}}',
      // A manager's own message, edited from the panel (WhatsApp lets it within 15 minutes).
      edit: 'Изменить',
      editLabel: 'Новый текст сообщения',
      save: 'Сохранить',
      cancel: 'Отмена',
      // A reply to this very message, quoted in WhatsApp.
      reply: 'Ответить',
    },
    // The message a message answers, shown above it.
    quote: {
      label: 'Ответ на сообщение: {{author}}',
      deleted: 'сообщение удалено клиентом',
      // By the author of the quoted message (MESSAGE_AUTHORS, @amin/contracts).
      authors: {
        customer: 'клиент',
        ai: 'AI',
        manager: 'менеджер',
        system: 'система',
      },
    },
    conversation: {
      back: '← Все диалоги',
      notFound: 'Такого диалога нет: возможно, ссылка устарела.',
      earlier: 'Показать ранние сообщения',
      empty: 'Сообщений пока нет.',
      log: 'Переписка',
      toLatest: 'К последним сообщениям',
      // Why the conversation waits for a manager (CONVERSATION_ATTENTIONS, @amin/contracts).
      attentionText: {
        late_message:
          'Сообщение клиента пришло с опозданием (его нашла сверка после сбоя), и AI на него не отвечает. Ответьте сами или верните диалог AI.',
        ai_no_key:
          'AI не ответил: на сервере не задан ключ модели. Ответьте сами; администратор видит оповещение.',
        ai_budget:
          'AI не ответил: дневной предел расхода исчерпан. Ответьте сами — AI снова ответит после полуночи по Бишкеку.',
        preexisting:
          'Контакт был в WhatsApp до подключения платформы, поэтому AI сам не отвечает. Ответьте сами или верните диалог AI.',
      },
      actions: {
        takeover: 'Взять себе',
        'return-to-ai': 'Вернуть AI',
        close: 'Закрыть диалог',
        read: 'Отметить прочитанным',
      },
    },
    reply: {
      label: 'Ответ клиенту',
      placeholder: 'Текст сообщения',
      submit: 'Отправить',
      hint: 'Enter — отправить, Shift+Enter — новая строка. Ответ уходит в темпе номера: сначала клиент видит «печатает…». Диалог переходит к вам — AI перестаёт отвечать, его неотправленные ответы отменяются.',
      empty: 'Введите текст сообщения',
      tooLong: 'Не длиннее {{max}} символов',
      notListed:
        'Номера клиента больше нет в списке «Разрешённые номера» — ответить из админки нельзя.',
      emoji: 'Смайлики',
      emojiList: 'Выберите смайлик',
      replyingTo: 'Ответ на сообщение ({{author}}): {{text}}',
      cancelReply: 'Не отвечать на это сообщение',
    },
    // The trace of the AI's turn behind its reply (stage 4, part 5).
    trace: {
      open: 'Ход AI',
      label: 'Ход AI',
      none: 'У этого сообщения нет записи хода AI: его отправил не ход (например, служебное сообщение о передаче менеджеру).',
      run: 'Проход {{number}} из {{count}}',
      // By the status of a pass (AI_RUN_STATUSES, @amin/contracts).
      statuses: {
        running: 'идёт',
        replied: 'ответ поставлен',
        superseded: 'клиент написал ещё — ход начат заново',
        failed: 'сбой',
        interrupted: 'прерван',
      },
      thisReply: 'этот ответ',
      model: 'Модель: {{model}}, рассуждение: {{effort}}',
      usage:
        'Запросов к модели: {{steps}}. Токены: вход {{input}} (из кеша {{cacheRead}}, в кеш {{cacheWrite}}), выход {{output}} (рассуждение {{reasoning}})',
      time: 'Время: {{seconds}} с, стоимость: ${{cost}}',
      costOnly: 'Стоимость: ${{cost}}',
      prompts: 'Версии промптов: {{versions}}',
      error: 'Код сбоя: {{code}}',
      removed: 'Шаги инструментов удалены: они хранятся 90 дней.',
      noCalls: 'Инструменты не вызывались.',
      call: 'Шаг {{step}}: {{name}}, {{seconds}} с',
      callOk: 'ответил',
      callError: 'ошибка: {{code}}',
      input: 'Что получил инструмент',
      output: 'Что инструмент ответил модели',
      noOutput: 'Ответа нет: инструмент не дошёл до него.',
      // The tools of the AI by their names in the code.
      tools: {
        get_search_options: 'Справочник направлений',
        search_tours: 'Поиск туров',
        get_offer_details: 'Подробности предложения',
        create_lead: 'Заявка',
        handoff_to_human: 'Передача менеджеру',
        search_knowledge_base: 'База знаний',
      },
    },
    errors: {
      notListed: 'Номера клиента нет в списке разрешённых: ответ не отправлен.',
      channelNotConfigured: 'WhatsApp не настроен на сервере: ответ не отправлен.',
      notFound: 'Диалог не найден. Обновите список диалогов.',
      notEditable:
        'Это сообщение уже нельзя изменить: WhatsApp разрешает правку своих отправленных сообщений в течение 15 минут.',
      editFailed: 'WhatsApp не принял правку — попробуйте ещё раз.',
      replyTarget:
        'На это сообщение нельзя ответить цитатой: оно ещё не отправлено. Отправьте ответ без цитаты.',
    },
  },
  // The live updates of the panel and the notifications of the browser (stage 3, part 6).
  realtime: {
    offline: 'Нет связи: обновления придут, когда она вернётся',
    newMessage: {
      title: 'Новое сообщение клиента',
      body: 'Откройте раздел «Диалоги».',
    },
    // With a chime (stage 4, part 5).
    lead: {
      title: 'Новая заявка',
      body: 'Откройте раздел «Заявки».',
    },
    handoff: {
      title: 'Диалог передан менеджеру',
      // By why the AI handed it over (HANDOFF_REASONS, @amin/contracts).
      bodies: {
        lead: 'Создана заявка — ответьте клиенту.',
        asked: 'AI передал диалог — ответьте клиенту.',
        ai_failed: 'AI не смог ответить — ответьте клиенту.',
      },
    },
    alertBody: 'Откройте админку, чтобы узнать, что делать.',
  },
  // The «Каналы» section: the WhatsApp session (WAHA).
  channels: {
    title: 'Каналы',
    intro:
      'Платформа обрабатывает только чаты номеров из списка «Разрешённые номера» (Настройки → WhatsApp). Остальные чаты аккаунта отбрасываются при получении.',
    whatsapp: {
      title: 'WhatsApp',
      notConfigured:
        'WhatsApp не настроен на сервере: не заданы WAHA_URL, WAHA_API_KEY или WAHA_WEBHOOK_HMAC_KEY.',
      connectedAt: 'Номер подключён {{date}}',
      lostMessages:
        'За последние сутки не сохранено сообщений: {{count}}. Откройте «Диалоги» и нажмите «Обновить».',
    },
    // By the state of the session (WHATSAPP_SESSION_STATES, @amin/contracts).
    states: {
      none: 'Не подключён',
      unavailable: 'WAHA не отвечает',
      STOPPED: 'Остановлен',
      STARTING: 'Запускается',
      SCAN_QR_CODE: 'Ждёт QR-код',
      PASSKEY_REQUIRED: 'Ждёт ключ доступа',
      PASSKEY_CONFIRMATION_REQUIRED: 'Ждёт подтверждения ключа',
      WORKING: 'Работает',
      FAILED: 'Сбой',
    },
    hints: {
      none: 'Нажмите «Подключить», затем отсканируйте QR-код телефоном с нужным номером.',
      unavailable:
        'Шлюз WAHA не ответил. Проверьте контейнер waha на сервере; состояние обновится само.',
      STOPPED: 'Сессия остановлена: сообщения не принимаются и не отправляются.',
      STARTING: 'Сессия запускается, это занимает несколько секунд.',
      SCAN_QR_CODE: 'Отсканируйте QR-код в течение минуты, пока он действует.',
      PASSKEY_REQUIRED:
        'WhatsApp просит привязку по ключу доступа — платформа её не использует. Перезапустите сессию и привяжите номер по QR-коду.',
      PASSKEY_CONFIRMATION_REQUIRED:
        'WhatsApp просит подтвердить ключ доступа — платформа его не использует. Перезапустите сессию и привяжите номер по QR-коду.',
      WORKING: 'Номер привязан, сообщения разрешённых номеров принимаются.',
      FAILED:
        'Сессия не запустилась: QR-код не отсканировали вовремя или связь с WhatsApp прервалась. Нажмите «Подключить».',
    },
    qr: {
      howTo:
        'На телефоне: WhatsApp → «Связанные устройства» → «Привязка устройства», затем наведите камеру на код.',
      alt: 'QR-код для привязки WhatsApp',
      refresh: 'Код меняется примерно раз в 20 секунд, страница обновляет его сама.',
    },
    actions: {
      start: 'Подключить',
      restart: 'Перезапустить',
      unlink: 'Отвязать номер',
    },
    unlink: {
      title: 'Отвязать номер?',
      message:
        'Платформа перестанет принимать и отправлять сообщения WhatsApp, на телефоне устройство пропадёт из «Связанных устройств». Чтобы подключить номер снова, понадобится новый QR-код.',
      submit: 'Отвязать',
      cancel: 'Отмена',
    },
    errors: {
      notConfigured: 'WhatsApp не настроен на сервере. Обновите страницу.',
      unavailable: 'Шлюз WAHA не выполнил действие. Повторите попытку через минуту.',
      noQr: 'Сессия уже не ждёт QR-код. Обновите страницу.',
    },
  },
  errors: {
    generic: 'Что-то пошло не так. Повторите попытку.',
    network: 'Нет связи с сервером. Проверьте подключение и повторите.',
    tooManyAttempts: 'Слишком много попыток. Попробуйте через {{minutes}} мин.',
    crossSite: 'Запрос отклонён: откройте админку по её основному адресу.',
    serverUnavailable: 'Сервер сейчас не отвечает. Попробуйте ещё раз через минуту.',
    retry: 'Повторить',
    notFound: 'Такой страницы нет',
    forbidden: 'Нет доступа',
    forbiddenHint: 'Этот раздел доступен только администратору.',
    toHome: 'На главную',
  },
  leads,
  ai,
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Замените содержимое `apps/admin/src/settings/setting-text.ts` целиком на:

```ts
import {
  AI_EFFORTS,
  aiModel,
  formatPhoneNumber,
  isSettingKey,
  KGS_RATE_FRACTION_DIGITS,
  normalizePhoneNumber,
  type SettingGroup,
  type SettingInput,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import type { TFunction } from 'i18next';

// As many decimals as a rate may have: fewer would show a stored rate rounded.
const numberFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: KGS_RATE_FRACTION_DIGITS,
});

/** `87.45` → `87,45`, `10000` → `10 000`. */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** The name of a group of settings. */
export function groupLabel(group: SettingGroup, t: TFunction): string {
  return t(`settings.groups.${group}`);
}

/** The name of a setting; the key itself for one the panel does not know (an old history row). */
export function settingLabel(key: string, t: TFunction): string {
  return isSettingKey(key) ? t(`settings.items.${key}.label`) : key;
}

/** What a setting is for, in a sentence or two. */
export function settingHint(key: SettingKey, t: TFunction): string {
  return t(`settings.items.${key}.hint`);
}

/**
 * The name of an option of a choice, for its list in the dialog: a model by its name and id, a
 * level of reasoning in words, anything else as it is.
 */
export function choiceLabel(key: SettingKey, option: string, t: TFunction): string {
  if (key === 'ai.model') {
    const model = aiModel(option);
    return model === undefined ? option : `${model.name} (${option})`;
  }
  const effort = AI_EFFORTS.find((candidate) => candidate === option);
  if (key === 'ai.effort' && effort !== undefined) return t(`settings.efforts.${effort}`);
  return option;
}

// The names of the days of the week: 2024-01-01 was a Monday, ISO day 1.
const weekdayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const weekdayName = (day: number): string => weekdayFormat.format(Date.UTC(2024, 0, day));
const weekdayLongFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', timeZone: 'UTC' });

/** `1` → `понедельник`: the label of a day in the field of the hours of work. */
export function weekdayLabel(day: number): string {
  return weekdayLongFormat.format(Date.UTC(2024, 0, day));
}

/** `[1, 2, 3, 4, 5, 6]` → `пн–сб`, `[1, 3, 5]` → `пн, ср, пт`: three days in a row and more go as a range. */
export function formatWeekdays(days: readonly number[]): string {
  const runs: number[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run !== undefined && run.at(-1) === day - 1) run.push(day);
    else runs.push([day]);
  }
  return runs
    .map((run) => {
      const names = run.map(weekdayName);
      return names.length > 2 ? `${names[0]}–${names.at(-1)}` : names.join(', ');
    })
    .join(', ');
}

/** True for an object (not a list, not null). */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A value as the section shows it: a number with its unit, the som rates of the currencies that
 * have one, the phone numbers with their plus sign, on or off, the choice itself, the days and the
 * hours of work, the texts in the order of their fields. A value of another shape (stored by an
 * older release) is shown as it is.
 */
export function formatSettingValue(input: SettingInput, value: unknown, t: TFunction): string {
  if (input.kind === 'integer' && typeof value === 'number') {
    return t(`settings.units.${input.unit}`, { value: formatNumber(value) });
  }
  if (input.kind === 'rates' && typeof value === 'object' && value !== null) {
    const rates = value as Record<string, unknown>;
    const parts = input.currencies.flatMap((currency) => {
      const rate = rates[currency];
      return typeof rate === 'number' ? [`${currency} ${formatNumber(rate)}`] : [];
    });
    if (parts.length === Object.keys(rates).length) {
      return parts.length === 0 ? t('settings.noRates') : parts.join(' · ');
    }
  }
  if (
    input.kind === 'phones' &&
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string')
  ) {
    return value.length === 0 ? t('settings.noNumbers') : value.map(formatPhoneNumber).join(', ');
  }
  if (input.kind === 'switch' && typeof value === 'boolean') {
    return t(value ? 'settings.switchOn' : 'settings.switchOff');
  }
  if (input.kind === 'choice' && typeof value === 'string' && input.options.includes(value)) {
    return value;
  }
  if (input.kind === 'workHours' && isRecord(value)) {
    const { days, from, to } = value;
    if (
      Array.isArray(days) &&
      days.every((day): day is number => typeof day === 'number') &&
      typeof from === 'string' &&
      typeof to === 'string'
    ) {
      return `${formatWeekdays(days)}, ${from}–${to}`;
    }
  }
  if (input.kind === 'texts' && isRecord(value)) {
    const texts = input.fields.map((field) => value[field]);
    if (texts.every((text): text is string => typeof text === 'string')) return texts.join(' · ');
  }
  return JSON.stringify(value);
}

/**
 * A value of the history: null is "no stored value", the default; a key the panel no longer knows
 * shows its value as it is.
 */
export function formatHistoryValue(key: string, value: unknown, t: TFunction): string {
  if (value === null) return t('settings.history.default');
  if (!isSettingKey(key)) return JSON.stringify(value);
  return formatSettingValue(settingDefinition(key).input, value, t);
}

/**
 * The numbers of a list typed one per line, in the stored form, each once, in the order typed;
 * empty lines are skipped. The first line that is not a number is returned instead, with its
 * number from 1, for the message.
 */
export function readPhoneLines(
  text: string,
): { numbers: string[] } | { line: number; text: string } {
  const numbers: string[] = [];
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue;
    const number = normalizePhoneNumber(line);
    if (number === undefined) return { line: index + 1, text: line.trim() };
    if (!numbers.includes(number)) numbers.push(number);
  }
  return { numbers };
}
```

Замените содержимое `apps/admin/src/settings/edit-setting-dialog.tsx` целиком на:

```tsx
import {
  formatPhoneNumber,
  type KgsRateCurrency,
  type SettingInput,
  type SettingKey,
  type SettingView,
  settingDefinition,
  WEEKDAYS,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  choiceLabel,
  formatNumber,
  readPhoneLines,
  settingHint,
  settingLabel,
  weekdayLabel,
} from './setting-text.js';
import { settingsErrorMessage } from './settings-error.js';
import { useUpdateSetting } from './use-settings.js';

type IntegerInput = Extract<SettingInput, { kind: 'integer' }>;
type PhonesInput = Extract<SettingInput, { kind: 'phones' }>;
type ChoiceInput = Extract<SettingInput, { kind: 'choice' }>;
type TextsInput = Extract<SettingInput, { kind: 'texts' }>;

/**
 * A number as typed: digits with an optional fraction after `,` or `.`; NaN for anything else, so
 * the setting's schema refuses it. Empty is undefined.
 */
function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  return /^\d+([.,]\d+)?$/.test(trimmed) ? Number(trimmed.replace(',', '.')) : Number.NaN;
}

/** A number as the field shows it: `87,45`. */
const numberText = (value: number): string => String(value).replace('.', ',');

/** True for an object (not a list, not null). */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The texts of the fields for a value: `value` for a number, a list of phone numbers (one per line,
 * with the plus sign), a switch (`on` or empty) and a choice; one per currency for the som rates
 * (empty: no rate); `days` (`1,2,3`), `from` and `to` for the hours of work; one per field for texts.
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  switch (input.kind) {
    case 'integer':
      return { value: typeof value === 'number' ? numberText(value) : '' };
    case 'phones': {
      const numbers = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
      return { value: numbers.map(formatPhoneNumber).join('\n') };
    }
    case 'rates': {
      const rates = isRecord(value) ? value : {};
      return Object.fromEntries(
        input.currencies.map((currency) => {
          const rate = rates[currency];
          return [currency, typeof rate === 'number' ? numberText(rate) : ''];
        }),
      );
    }
    case 'switch':
      return { value: value === true ? 'on' : '' };
    case 'choice':
      return { value: typeof value === 'string' ? value : (input.options[0] ?? '') };
    case 'workHours': {
      const hours = isRecord(value) ? value : {};
      const days = Array.isArray(hours['days']) ? hours['days'] : [];
      return {
        days: days.filter((day) => typeof day === 'number').join(','),
        from: typeof hours['from'] === 'string' ? hours['from'] : '',
        to: typeof hours['to'] === 'string' ? hours['to'] : '',
      };
    }
    case 'texts': {
      const texts = isRecord(value) ? value : {};
      return Object.fromEntries(
        input.fields.map((field) => {
          const text = texts[field];
          return [field, typeof text === 'string' ? text : ''];
        }),
      );
    }
  }
}

/**
 * The value the texts of the fields make, for the setting's schema to check. A list of numbers is
 * read by `readPhoneLines` before this, so here its lines are numbers. The days of work go in
 * their order, whatever order they were ticked in.
 */
function valueOf(input: SettingInput, texts: Record<string, string>): unknown {
  switch (input.kind) {
    case 'integer':
      return parseNumber(texts['value'] ?? '');
    case 'phones': {
      const read = readPhoneLines(texts['value'] ?? '');
      return 'numbers' in read ? read.numbers : undefined;
    }
    case 'rates':
      return Object.fromEntries(
        input.currencies.flatMap((currency) => {
          const rate = parseNumber(texts[currency] ?? '');
          return rate === undefined ? [] : [[currency, rate]];
        }),
      );
    case 'switch':
      return texts['value'] === 'on';
    case 'choice':
      return texts['value'];
    case 'workHours':
      return {
        days: WEEKDAYS.filter((day) => dayList(texts).includes(day)),
        from: (texts['from'] ?? '').trim(),
        to: (texts['to'] ?? '').trim(),
      };
    case 'texts':
      return Object.fromEntries(input.fields.map((field) => [field, texts[field] ?? '']));
  }
}

/** The days ticked in the field of the hours of work. */
function dayList(texts: Record<string, string>): number[] {
  return (texts['days'] ?? '')
    .split(',')
    .filter((day) => day !== '')
    .map(Number);
}

/**
 * The field a refusal of the schema is about: the currency of a rate, `days`, `from` or `to` of the
 * hours of work, the field of a text; `value` for the settings of one field.
 */
function refusedField(input: SettingInput, path: readonly PropertyKey[]): string {
  if (input.kind === 'rates' || input.kind === 'workHours' || input.kind === 'texts') {
    return String(path[0] ?? 'value');
  }
  return 'value';
}

/** The message of a refused field, by the kind of the setting and the field. */
function fieldError(input: SettingInput, field: string, t: TFunction): string {
  switch (input.kind) {
    case 'integer':
      return t('settings.edit.integerInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
      });
    case 'rates':
      return t('settings.edit.rateInvalid', {
        min: formatNumber(input.min),
        max: formatNumber(input.max),
        digits: input.fractionDigits,
      });
    case 'phones':
      return t('settings.edit.phonesTooMany', { max: input.maxItems });
    case 'workHours':
      return field === 'days' ? t('settings.edit.daysInvalid') : t('settings.edit.timeInvalid');
    case 'texts':
      return t('settings.edit.textInvalid', { max: input.maxLength });
    case 'switch':
    case 'choice':
      return '';
  }
}

/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again.
 */
export function EditSettingDialog({
  setting,
  onClose,
}: {
  setting: SettingView & { key: SettingKey };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateSetting();
  const { input } = setting;
  const [texts, setTexts] = useState(() => textsOf(input, setting.value));
  /** Fields whose text the schema refused: `value`, a currency, a part of the hours, a text. */
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();
  const label = settingLabel(setting.key, t);
  const errorOf = (field: string) => (refused.has(field) ? fieldError(input, field, t) : undefined);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (input.kind === 'phones') {
      const read = readPhoneLines(texts['value'] ?? '');
      setBadLine('line' in read ? t('settings.edit.phonesInvalid', read) : undefined);
      if ('line' in read) return;
    }
    const parsed = settingDefinition(setting.key).schema.safeParse(valueOf(input, texts));
    if (!parsed.success) {
      setRefused(new Set(parsed.error.issues.map((issue) => refusedField(input, issue.path))));
      return;
    }
    setRefused(new Set());
    update.mutate({ key: setting.key, value: parsed.data }, { onSuccess: onClose });
  };

  const setText = (field: string, text: string) => {
    setTexts((current) => ({ ...current, [field]: text }));
    // A message about the text as it was no longer holds once it changes (stage 3, part 1
    // «Переносы»): it comes back at the next «Сохранить» if the new text is wrong too.
    setBadLine(undefined);
    setRefused((current) => {
      if (!current.has(field)) return current;
      const next = new Set(current);
      next.delete(field);
      return next;
    });
  };

  return (
    <Modal opened onClose={onClose} title={label}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {settingHint(setting.key, t)}
          </Text>
          {input.kind === 'integer' && (
            <IntegerField
              input={input}
              label={label}
              text={texts['value'] ?? ''}
              error={errorOf('value')}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'phones' && (
            <PhonesField
              input={input}
              text={texts['value'] ?? ''}
              error={badLine ?? errorOf('value')}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'rates' && (
            <>
              <Text size="sm">{t('settings.edit.ratesHint')}</Text>
              {input.currencies.map((currency) => (
                <RateField
                  key={currency}
                  currency={currency}
                  text={texts[currency] ?? ''}
                  error={errorOf(currency)}
                  onChange={(text) => setText(currency, text)}
                />
              ))}
            </>
          )}
          {input.kind === 'switch' && (
            <Switch
              label={label}
              checked={texts['value'] === 'on'}
              onChange={(event) => setText('value', event.currentTarget.checked ? 'on' : '')}
              data-autofocus
            />
          )}
          {input.kind === 'choice' && (
            <ChoiceField
              settingKey={setting.key}
              input={input}
              label={label}
              value={texts['value'] ?? ''}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'workHours' && (
            <WorkHoursField texts={texts} errorOf={errorOf} onChange={setText} />
          )}
          {input.kind === 'texts' && (
            <TextsField
              settingKey={setting.key}
              input={input}
              texts={texts}
              errorOf={errorOf}
              onChange={setText}
            />
          )}
          {update.error && (
            <Alert color="red" role="alert">
              {settingsErrorMessage(update.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('settings.edit.cancel')}
            </Button>
            <Button type="submit" loading={update.isPending}>
              {t('settings.edit.submit')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function IntegerField({
  input,
  label,
  text,
  error,
  onChange,
}: {
  input: IntegerInput;
  label: string;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={label}
      description={t('settings.edit.integerRange', {
        min: t(`settings.units.${input.unit}`, { value: formatNumber(input.min) }),
        max: t(`settings.units.${input.unit}`, { value: formatNumber(input.max) }),
      })}
      inputMode="numeric"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      data-autofocus
    />
  );
}

function RateField({
  currency,
  text,
  error,
  onChange,
}: {
  currency: KgsRateCurrency;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextInput
      label={t('settings.edit.rateLabel', { currency })}
      inputMode="decimal"
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
    />
  );
}

function PhonesField({
  input,
  text,
  error,
  onChange,
}: {
  input: PhonesInput;
  text: string;
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Textarea
      label={t('settings.edit.phonesLabel')}
      description={t('settings.edit.phonesHint')}
      // A fixed height: `autosize` measures fonts through `document.fonts`, which tests lack.
      rows={Math.min(input.maxItems, 6)}
      value={text}
      onChange={(event) => onChange(event.currentTarget.value)}
      error={error}
      data-autofocus
    />
  );
}

/** One of the options the code has: a list of the browser's own, readable by every reader. */
function ChoiceField({
  settingKey,
  input,
  label,
  value,
  onChange,
}: {
  settingKey: SettingKey;
  input: ChoiceInput;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <NativeSelect
      label={label}
      data={input.options.map((option) => ({
        value: option,
        label: choiceLabel(settingKey, option, t),
      }))}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      data-autofocus
    />
  );
}

/** The days of work, a box each, and the hours, `ЧЧ:ММ`, by Bishkek time. */
function WorkHoursField({
  texts,
  errorOf,
  onChange,
}: {
  texts: Record<string, string>;
  errorOf: (field: string) => string | undefined;
  onChange: (field: string, text: string) => void;
}) {
  const { t } = useTranslation();
  const days = dayList(texts);
  return (
    <>
      <Checkbox.Group
        label={t('settings.edit.daysLabel')}
        value={days.map(String)}
        onChange={(ticked) => onChange('days', ticked.join(','))}
        error={errorOf('days')}
      >
        <Group gap="sm" mt={4}>
          {WEEKDAYS.map((day) => (
            <Checkbox key={day} value={String(day)} label={weekdayLabel(day)} />
          ))}
        </Group>
      </Checkbox.Group>
      <Group grow align="flex-start">
        <TextInput
          label={t('settings.edit.fromLabel')}
          description={t('settings.edit.timeHint')}
          inputMode="numeric"
          value={texts['from'] ?? ''}
          onChange={(event) => onChange('from', event.currentTarget.value)}
          error={errorOf('from')}
        />
        <TextInput
          label={t('settings.edit.toLabel')}
          description={t('settings.edit.timeHint')}
          inputMode="numeric"
          value={texts['to'] ?? ''}
          onChange={(event) => onChange('to', event.currentTarget.value)}
          error={errorOf('to')}
        />
      </Group>
    </>
  );
}

/** A text for each field of the setting, with how many characters it may have. */
function TextsField({
  settingKey,
  input,
  texts,
  errorOf,
  onChange,
}: {
  settingKey: SettingKey;
  input: TextsInput;
  texts: Record<string, string>;
  errorOf: (field: string) => string | undefined;
  onChange: (field: string, text: string) => void;
}) {
  const { t } = useTranslation();
  return input.fields.map((field) => (
    <Textarea
      key={field}
      label={
        settingKey === 'business.replyPromise' && (field === 'workHours' || field === 'offHours')
          ? t(`settings.edit.replyPromise.${field}`)
          : field
      }
      description={t('settings.edit.textHint', { max: input.maxLength })}
      rows={3}
      maxLength={input.maxLength}
      value={texts[field] ?? ''}
      onChange={(event) => onChange(field, event.currentTarget.value)}
      error={errorOf(field)}
    />
  ));
}
```

Замените содержимое `apps/admin/src/pages/settings-page.tsx` целиком на:

```tsx
import { isSettingKey, SETTING_GROUPS, type SettingKey, type SettingView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import {
  formatSettingValue,
  groupLabel,
  settingHint,
  settingLabel,
} from '../settings/setting-text.js';
import { settingsErrorMessage } from '../settings/settings-error.js';
import { SettingsHistory } from '../settings/settings-history.js';
import { useResetSetting, useSettings } from '../settings/use-settings.js';

type KnownSetting = SettingView & { key: SettingKey };

/** The settings the panel knows; one the server has and the panel does not waits for a reload. */
const isKnown = (setting: SettingView): setting is KnownSetting => isSettingKey(setting.key);

/** What is stored: changed by whom and when, or a stored value the code no longer accepts. */
function SettingState({ setting }: { setting: KnownSetting }) {
  const { t } = useTranslation();
  if (setting.storedValueIgnored) {
    return (
      <Badge color="red" variant="light">
        {t('settings.storedValueIgnored')}
      </Badge>
    );
  }
  if (!setting.overridden) return <Text c="dimmed">{t('settings.byDefault')}</Text>;
  return (
    <Stack gap={2}>
      <Badge color="blue" variant="light">
        {t('settings.overridden')}
      </Badge>
      {setting.updatedAt !== null && (
        <Text size="xs" c="dimmed">
          {setting.updatedBy === null
            ? formatDateTime(setting.updatedAt)
            : t('settings.changedBy', {
                date: formatDateTime(setting.updatedAt),
                name: setting.updatedBy,
              })}
        </Text>
      )}
    </Stack>
  );
}

/** The «Настройки» section: the settings by group, and the history of their changes. */
export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const reset = useResetSetting();
  const [editing, setEditing] = useState<KnownSetting>();

  // Only a list that never loaded blocks the page: a failed background refresh keeps it.
  if (settings.data === undefined && !settings.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (settings.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
        <Button onClick={() => void settings.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const known = settings.data.filter(isKnown);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('settings.title')}</Title>
        <Text c="dimmed">{t('settings.intro')}</Text>
      </Stack>
      {reset.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => reset.reset()}>
          {settingsErrorMessage(reset.error, t)}
        </Alert>
      )}
      {SETTING_GROUPS.map((group) => (
        <Stack key={group} gap="xs">
          <Title order={3}>{groupLabel(group, t)}</Title>
          <Table.ScrollContainer minWidth={720}>
            <Table striped aria-label={groupLabel(group, t)}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('settings.setting')}</Table.Th>
                  <Table.Th>{t('settings.value')}</Table.Th>
                  <Table.Th>{t('settings.default')}</Table.Th>
                  <Table.Th>{t('settings.state')}</Table.Th>
                  <Table.Th>{t('settings.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {known
                  .filter((setting) => setting.group === group)
                  .map((setting) => (
                    <Table.Tr key={setting.key}>
                      <Table.Td>
                        <Text>{settingLabel(setting.key, t)}</Text>
                        <Text size="xs" c="dimmed">
                          {settingHint(setting.key, t)}
                        </Text>
                      </Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.value, t)}</Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.default, t)}</Table.Td>
                      <Table.Td>
                        <SettingState setting={setting} />
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          <Button size="xs" variant="subtle" onClick={() => setEditing(setting)}>
                            {t('settings.edit.open')}
                          </Button>
                          {(setting.overridden || setting.storedValueIgnored) && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="red"
                              loading={reset.isPending && reset.variables === setting.key}
                              onClick={() => reset.mutate(setting.key)}
                            >
                              {t('settings.reset')}
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Stack>
      ))}
      <SettingsHistory />
      {editing && (
        <EditSettingDialog
          key={editing.key}
          setting={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/conversation-page.tsx` целиком на:

```tsx
import { type ConversationSummary, formatPhoneNumber, type MessageView } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Avatar,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useDocumentVisibility } from '@mantine/hooks';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import type { ConversationAction } from '../api/conversations.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { conversationsErrorMessage } from '../conversations/conversations-error.js';
import { MessageItem } from '../conversations/message-item.js';
import { MessageList } from '../conversations/message-list.js';
import { RefreshButton } from '../conversations/refresh-button.js';
import { ReplyForm } from '../conversations/reply-form.js';
import {
  useConversation,
  useConversationAction,
  useMessages,
} from '../conversations/use-conversations.js';
import { ConversationBadges } from './conversations-page.js';

/**
 * The actions a manager may take on the conversation as it is now: taking it, unless it is already
 * theirs; giving it back to the AI while a manager answers it; closing it while it is open.
 */
function actionsOf(conversation: ConversationSummary, managerId: string | undefined) {
  const actions: ConversationAction[] = [];
  const theirs = conversation.mode === 'human' && conversation.assignedManager?.id === managerId;
  if (!theirs) actions.push('takeover');
  if (conversation.mode === 'human') actions.push('return-to-ai');
  if (conversation.status === 'open') actions.push('close');
  return actions;
}

/**
 * The messages, oldest at the top, read as in a messenger (MessageList); `onReply` — «Ответить» on
 * a message, while the contact takes replies.
 */
function Messages({
  conversationId,
  onReply,
}: {
  conversationId: string;
  onReply: ((message: MessageView) => void) | undefined;
}) {
  const { t } = useTranslation();
  const messages = useMessages(conversationId);
  if (messages.data === undefined && !messages.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (messages.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(messages.error, t)}
        </Alert>
        <Button onClick={() => void messages.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  // The pages come newest first; the conversation reads from the top down.
  const ordered = messages.data.pages.flatMap((page) => page.messages).reverse();
  return (
    <MessageList
      messages={ordered}
      hasEarlier={messages.hasNextPage}
      loadingEarlier={messages.isFetchingNextPage}
      onEarlier={() => void messages.fetchNextPage()}
      notice={
        messages.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(messages.error, t)}
          </Alert>
        )
      }
      renderMessage={(message) => (
        <MessageItem
          key={message.id}
          conversationId={conversationId}
          message={message}
          onReply={onReply}
        />
      )}
    />
  );
}

/**
 * One conversation of the «Диалоги» section: who the customer is, who answers (the AI or a
 * manager), its marks, the messages page by page, the actions — take it, give it back to the AI,
 * close it — and the reply; «Обновить» reads it again (stage 3, part 4c). Opening it marks it
 * read, and so does every new message of the customer while it is open in a tab in front. It keeps
 * itself up to date (realtime/).
 */
export function ConversationPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const me = useCurrentManager();
  const conversation = useConversation(id);
  const action = useConversationAction(id);
  const visibility = useDocumentVisibility();
  /** The message the reply quotes, chosen with «Ответить» — in this conversation only. */
  const [quote, setQuote] = useState<{ conversationId: string; message: MessageView }>();
  const replyTo = quote?.conversationId === id ? quote.message : undefined;
  const setReplyTo = (message: MessageView | undefined) =>
    setQuote(message === undefined ? undefined : { conversationId: id, message });
  const unread = conversation.data?.unreadCount ?? 0;
  const { mutate: markRead, isPending: marking } = action;
  // A read that failed is not tried again at once, or it would be tried for ever.
  const readFailed = action.isError && action.variables === 'read';

  useEffect(() => {
    if (unread > 0 && !marking && !readFailed && visibility === 'visible') markRead('read');
  }, [unread, marking, readFailed, visibility, markRead]);

  let content: ReactNode;
  if (conversation.data === undefined && !conversation.isError) {
    content = (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (conversation.data === undefined) {
    content = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {isApiRequestError(conversation.error, 'NOT_FOUND')
            ? t('conversations.conversation.notFound')
            : errorMessage(conversation.error, t)}
        </Alert>
        <Button onClick={() => void conversation.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const current = conversation.data;
    const title = customerTitle(current.customer, t);
    const { phone, whatsappName, avatarUrl } = current.customer;
    const actions = actionsOf(current, me.data?.id);
    content = (
      <Stack>
        <Group justify="space-between" align="flex-start">
          <Group align="flex-start" wrap="nowrap">
            <Avatar
              src={avatarUrl}
              alt={t('conversations.customer.avatar')}
              size="lg"
              radius="xl"
            />
            <Stack gap={4}>
              <Title order={2}>{title}</Title>
              {phone !== null && title !== formatPhoneNumber(phone) && (
                <Text c="dimmed">{formatPhoneNumber(phone)}</Text>
              )}
              {whatsappName !== null && whatsappName !== title && (
                <Text size="sm" c="dimmed">
                  {t('conversations.customer.whatsappName', { name: whatsappName })}
                </Text>
              )}
              <ConversationBadges conversation={current} />
            </Stack>
          </Group>
          <Group gap="xs" align="flex-start">
            {current.listed && <RefreshButton conversationId={current.id} />}
            {actions.map((name) => (
              <Button
                key={name}
                variant={name === 'takeover' ? 'filled' : 'default'}
                loading={action.isPending && action.variables === name}
                onClick={() => action.mutate(name)}
              >
                {t(`conversations.conversation.actions.${name}`)}
              </Button>
            ))}
          </Group>
        </Group>
        {action.error && action.variables !== 'read' && (
          <Alert color="red" role="alert">
            {conversationsErrorMessage(action.error, t)}
          </Alert>
        )}
        {current.attention !== null && (
          <Alert color="orange">
            {t(`conversations.conversation.attentionText.${current.attention}`)}
          </Alert>
        )}
        <Messages conversationId={current.id} onReply={current.listed ? setReplyTo : undefined} />
        <ReplyForm
          conversationId={current.id}
          blocked={current.listed ? undefined : t('conversations.reply.notListed')}
          replyTo={current.listed ? replyTo : undefined}
          onCancelReply={() => setReplyTo(undefined)}
        />
      </Stack>
    );
  }

  return (
    <Stack>
      <Anchor component={Link} to="/conversations" size="sm">
        {t('conversations.conversation.back')}
      </Anchor>
      {content}
    </Stack>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/settings/setting-text.spec.ts apps/admin/src/pages/conversation-attention.spec.tsx`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  50 passed (50)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  240 passed (240)` и `Tests  2704 passed (2704)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/i18n/ru.ts apps/admin/src/i18n/ru-leads.ts apps/admin/src/i18n/ru-ai.ts apps/admin/src/settings/setting-text.ts apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/pages/settings-page.tsx apps/admin/src/pages/conversation-page.tsx apps/admin/src/pages/settings-ai.spec.tsx apps/admin/src/settings/setting-text.spec.ts apps/admin/src/pages/conversation-attention.spec.tsx
git commit -m "feat(admin): the texts of part 5; the fields of the settings of the AI, the pace and the hours of work; why a conversation waits" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 6: «Диалоги»: ход AI у ответа и заметки системы

У каждого сообщения AI — кнопка «Ход AI» (`aria-expanded`); по нажатию под сообщением открывается панель трассировки (`GET /api/messages/:id/trace`, читается только при открытии, кешируется на минуту): проходы хода со статусом, моделью и уровнем рассуждения, запросами к модели и токенами, временем и стоимостью, версиями промптов, кодом сбоя; вызовы инструментов — шаг, название (по-русски и в коде), время, исход, вход и ответ как JSON в прокручиваемом блоке. 404 — «нет записи хода» (служебный ответ после второго сбоя). Заметки системы (перенос части 3): по центру, без статуса «Получено» и без «Ответить» (`canQuote` их больше не пускает — API ответил бы 409), с датой; что AI написал менеджеру, идёт после «Кратко:» в тексте заметки «AI передал диалог…» — то есть уже подписано как слова AI.

**Files:**
- Create: `apps/admin/src/api/ai-trace.ts`, `apps/admin/src/conversations/ai-trace-panel.tsx`
- Modify: `apps/admin/src/conversations/message-item.tsx` (весь файл)
- Test: `apps/admin/src/pages/conversation-trace.spec.tsx` (новый)

**Interfaces:**
- Consumes: `AiTraceSchema` (задача 2), тексты `conversations.trace.*` (задача 5).
- Produces: `getAiTrace`, `AiTracePanel`, `aiTraceKey`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/admin/src/pages/conversation-trace.spec.tsx`:

```tsx
import type { AiTrace } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AT,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const REPLY = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';
const SERVICE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03';
const NOTE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e04';

const TRACE: AiTrace = {
  messageId: REPLY,
  conversationId: ID,
  runs: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
      status: 'replied',
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 6_000,
      cacheReadTokens: 4_500,
      cacheWriteTokens: 1_000,
      outputTokens: 600,
      reasoningTokens: 200,
      costUsd: 0.000531,
      durationMs: 3_400,
      error: null,
      createdAt: AT,
      finishedAt: AT,
      reply: true,
      toolCallsRemoved: false,
      toolCalls: [
        {
          id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01',
          step: 1,
          name: 'search_tours',
          input: { country: 'Турция' },
          output: { status: 'found', offers: [{ number: 'T1', price: '1 000 USD' }] },
          status: 'ok',
          error: null,
          durationMs: 2_100,
          createdAt: AT,
        },
      ],
    },
  ],
};

/** The trace of a reply of the AI and the notes of the system in a conversation (stage 4, part 5). */
describe('the AI in a conversation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the trace of the turn behind a reply of the AI on request', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({ id: REPLY, direction: 'out', author: 'ai', text: 'Нашёл тур', status: 'sent' }),
      message(),
    ]);
    api.on('GET', `/messages/${REPLY}/trace`, { status: 200, body: TRACE });
    const { user } = renderApp(`/conversations/${ID}`);
    const reply = await screen.findByRole('article', { name: /^AI,/ });
    const toggle = within(reply).getByRole('button', { name: 'Ход AI' });
    expect(api.calls().some((call) => call.route.endsWith('/trace'))).toBe(false);

    await user.click(toggle);

    const panel = await within(reply).findByRole('region', { name: 'Ход AI' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await within(panel).findByText('Проход 1 из 1');
    expect(within(panel).getByText('ответ поставлен')).toBeInTheDocument();
    expect(within(panel).getByText('Модель: gpt-6-luna, рассуждение: low')).toBeInTheDocument();
    expect(
      within(panel).getByText(
        'Запросов к модели: 2. Токены: вход 6 000 (из кеша 4 500, в кеш 1 000), выход 600 (рассуждение 200)',
      ),
    ).toBeInTheDocument();
    expect(within(panel).getByText('Время: 3,4 с, стоимость: $0,000531')).toBeInTheDocument();
    expect(within(panel).getByText('Шаг 1: Поиск туров (search_tours), 2,1 с')).toBeInTheDocument();
    expect(within(panel).getByText(/"price": "1 000 USD"/)).toBeInTheDocument();

    await user.click(toggle);
    expect(within(reply).queryByRole('region')).not.toBeInTheDocument();
  });

  it('says when a message of the AI has no turn behind it', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: SERVICE,
        direction: 'out',
        author: 'ai',
        text: 'Передаю менеджеру',
        status: 'sent',
      }),
    ]);
    const { user } = renderApp(`/conversations/${ID}`);
    const reply = await screen.findByRole('article', { name: /^AI,/ });

    await user.click(within(reply).getByRole('button', { name: 'Ход AI' }));

    expect(await within(reply).findByText(/нет записи хода/)).toBeInTheDocument();
  });

  it('draws a note of the system in the middle, without a status or a reply', async () => {
    const api = signedIn();
    withConversation(api, conversation({ mode: 'human' }), [
      message({
        id: NOTE,
        direction: 'out',
        author: 'system',
        text: 'Создана заявка — диалог передан менеджеру.',
        status: 'received',
      }),
      message(),
    ]);
    renderApp(`/conversations/${ID}`);

    const note = await screen.findByRole('article', { name: /^Система,/ });
    expect(
      within(note).getByText('Создана заявка — диалог передан менеджеру.'),
    ).toBeInTheDocument();
    expect(within(note).queryByRole('button')).not.toBeInTheDocument();
    expect(within(note).queryByText('Получено')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(screen.getByRole('article', { name: /^Клиент,/ })).getByRole('button', {
          name: 'Ответить',
        }),
      ).toBeInTheDocument(),
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/admin/src/pages/conversation-trace.spec.tsx`

Expected: FAIL. `TestingLibraryElementError: Unable to find an accessible element with the role "button" and name "Ход AI"` (дважды) и `expect(element).not.toBeInTheDocument()` (у заметки есть «Ответить»); `Test Files  1 failed (1)`, `Tests  3 failed (3)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/ai-trace.ts`:

```ts
import { type AiTrace, AiTraceSchema } from '@amin/contracts';
import { apiRequest } from './client.js';

/** The trace of the AI's turn behind one of its replies; 404 when no turn queued it. */
export function getAiTrace(messageId: string, signal?: AbortSignal): Promise<AiTrace> {
  return apiRequest(`/messages/${encodeURIComponent(messageId)}/trace`, {
    schema: AiTraceSchema,
    signal,
  });
}
```

Создайте `apps/admin/src/conversations/ai-trace-panel.tsx`:

```tsx
import type { AiRunView, AiToolCallView } from '@amin/contracts';
import { Alert, Badge, Center, Code, Group, Loader, Paper, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { getAiTrace } from '../api/ai-trace.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';

/** The tools the panel names in words; another one shows by its name in the code. */
const KNOWN_TOOLS = [
  'get_search_options',
  'search_tours',
  'get_offer_details',
  'create_lead',
  'handoff_to_human',
  'search_knowledge_base',
] as const;

/** Cache key of the trace of a reply: a trace does not change once its turn is over. */
export const aiTraceKey = (messageId: string) => ['ai-trace', messageId] as const;

const COLOR: Record<AiRunView['status'], string> = {
  running: 'blue',
  replied: 'green',
  superseded: 'gray',
  failed: 'red',
  interrupted: 'orange',
};

/** `search_tours` → `Поиск туров (search_tours)`. */
function toolName(name: string, t: TFunction): string {
  const known = KNOWN_TOOLS.find((tool) => tool === name);
  return known === undefined ? name : `${t(`conversations.trace.tools.${known}`)} (${name})`;
}

const seconds = (ms: number): string => formatDecimal(ms / 1000, 1);

/** What a tool was given or gave back, as the model saw it. */
function Json({ label, value }: { label: string; value: unknown }) {
  return (
    <Stack gap={2}>
      <Text size="xs" fw={600}>
        {label}
      </Text>
      <Code block style={{ maxHeight: 240, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
        {JSON.stringify(value, null, 2)}
      </Code>
    </Stack>
  );
}

function ToolCall({ call }: { call: AiToolCallView }) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="xs" radius="sm">
      <Stack gap={4}>
        <Group gap="xs">
          <Text size="sm" fw={600}>
            {t('conversations.trace.call', {
              step: call.step,
              name: toolName(call.name, t),
              seconds: seconds(call.durationMs),
            })}
          </Text>
          <Badge size="xs" variant="light" color={call.status === 'ok' ? 'green' : 'red'}>
            {call.status === 'ok'
              ? t('conversations.trace.callOk')
              : t('conversations.trace.callError', { code: call.error ?? '—' })}
          </Badge>
        </Group>
        <Json label={t('conversations.trace.input')} value={call.input} />
        {call.output === null ? (
          <Text size="xs" c="dimmed">
            {t('conversations.trace.noOutput')}
          </Text>
        ) : (
          <Json label={t('conversations.trace.output')} value={call.output} />
        )}
      </Stack>
    </Paper>
  );
}

function Run({ run, number, count }: { run: AiRunView; number: number; count: number }) {
  const { t } = useTranslation();
  const versions = Object.entries(run.promptVersions)
    .map(([key, version]) => `${key} v${version}`)
    .join(', ');
  return (
    <Stack gap={4}>
      <Group gap="xs">
        <Text size="sm" fw={600}>
          {t('conversations.trace.run', { number, count })}
        </Text>
        <Badge size="xs" variant="light" color={COLOR[run.status]}>
          {t(`conversations.trace.statuses.${run.status}`)}
        </Badge>
        {run.reply && (
          <Badge size="xs" variant="outline">
            {t('conversations.trace.thisReply')}
          </Badge>
        )}
        <Text size="xs" c="dimmed">
          {formatDateTime(run.createdAt)}
        </Text>
      </Group>
      <Text size="xs">
        {t('conversations.trace.model', { model: run.model, effort: run.effort })}
      </Text>
      <Text size="xs">
        {t('conversations.trace.usage', {
          steps: run.steps,
          input: formatDecimal(run.inputTokens),
          cacheRead: formatDecimal(run.cacheReadTokens),
          cacheWrite: formatDecimal(run.cacheWriteTokens),
          output: formatDecimal(run.outputTokens),
          reasoning: formatDecimal(run.reasoningTokens),
        })}
      </Text>
      <Text size="xs">
        {run.durationMs === null
          ? t('conversations.trace.costOnly', { cost: formatDecimal(run.costUsd, 6) })
          : t('conversations.trace.time', {
              seconds: seconds(run.durationMs),
              cost: formatDecimal(run.costUsd, 6),
            })}
      </Text>
      {versions !== '' && (
        <Text size="xs" c="dimmed">
          {t('conversations.trace.prompts', { versions })}
        </Text>
      )}
      {run.error !== null && (
        <Text size="xs" c="red">
          {t('conversations.trace.error', { code: run.error })}
        </Text>
      )}
      {run.toolCallsRemoved ? (
        <Text size="xs" c="dimmed">
          {t('conversations.trace.removed')}
        </Text>
      ) : run.toolCalls.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('conversations.trace.noCalls')}
        </Text>
      ) : (
        run.toolCalls.map((call) => <ToolCall key={call.id} call={call} />)
      )}
    </Stack>
  );
}

/**
 * The trace of the AI's turn behind a reply (spec, section 9: «трассировка действий AI»; stage 4,
 * part 5): every pass of the turn with its model, tokens, time and cost, and the calls of tools
 * with what they were given and gave back. Read when opened, kept while the conversation is open.
 */
export function AiTracePanel({ messageId, id }: { messageId: string; id: string }) {
  const { t } = useTranslation();
  const trace = useQuery({
    queryKey: aiTraceKey(messageId),
    queryFn: ({ signal }) => getAiTrace(messageId, signal),
    staleTime: 60_000,
  });
  let content: ReactNode;
  if (trace.data === undefined && !trace.isError) {
    content = (
      <Center py="xs">
        <Loader size="sm" aria-label={t('app.loading')} />
      </Center>
    );
  } else if (trace.data === undefined) {
    content = (
      <Alert color={isApiRequestError(trace.error, 'NOT_FOUND') ? 'gray' : 'red'}>
        {isApiRequestError(trace.error, 'NOT_FOUND')
          ? t('conversations.trace.none')
          : errorMessage(trace.error, t)}
      </Alert>
    );
  } else {
    const { runs } = trace.data;
    content = runs.map((run, index) => (
      <Run key={run.id} run={run} number={index + 1} count={runs.length} />
    ));
  }
  return (
    <Stack
      id={id}
      gap="xs"
      role="region"
      aria-label={t('conversations.trace.label')}
      pt="xs"
      style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
    >
      {content}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/conversations/message-item.tsx` целиком на:

```tsx
import {
  type AttachmentView,
  EDIT_WINDOW_MINUTES,
  type MessageView,
  REPLY_MAX_LENGTH,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Image,
  Paper,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { attachmentUrl } from '../api/conversations.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { AiTracePanel } from './ai-trace-panel.js';
import { authorLabel, isAudio, isInlineImage, quoteText } from './conversation-text.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { useEditMessage } from './use-conversations.js';

/** A file of a message: a picture in place, a voice message to play, anything else to download. */
function Attachment({ file }: { file: AttachmentView }) {
  const { t } = useTranslation();
  if (file.status === 'pending') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.files.pending')}
      </Text>
    );
  }
  if (file.status === 'failed') {
    return (
      <Text size="sm" c="red">
        {t('conversations.files.failed')}
      </Text>
    );
  }
  const url = attachmentUrl(file.id);
  if (isInlineImage(file.mimeType)) {
    return <Image src={url} alt={t('conversations.files.image')} maw={320} radius="sm" />;
  }
  return (
    <Stack gap={4}>
      {isAudio(file.mimeType) && (
        <audio controls preload="none" src={url} aria-label={t('conversations.files.audio')} />
      )}
      <Anchor href={url} download size="sm">
        {t('conversations.files.download', {
          name: file.fileName ?? t('conversations.files.file'),
        })}
      </Anchor>
    </Stack>
  );
}

/** The message a message answers, quoted above its text. */
function Quote({ quoted }: { quoted: NonNullable<MessageView['replyTo']> }) {
  const { t } = useTranslation();
  return (
    <Paper
      p={6}
      radius="sm"
      bg="var(--mantine-color-default-hover)"
      style={{ borderLeft: '3px solid var(--mantine-color-blue-5)' }}
    >
      <Text size="xs" c="dimmed">
        {t('conversations.quote.label', {
          author: t(`conversations.quote.authors.${quoted.author}`),
        })}
      </Text>
      <Text size="sm" lineClamp={2} fs={quoted.deleted ? 'italic' : undefined}>
        {quoteText(quoted, t)}
      </Text>
    </Paper>
  );
}

/**
 * Whether WhatsApp has the message, so a reply may quote it (the API checks the same). A note of
 * the system never went to WhatsApp.
 */
export function canQuote(message: MessageView): boolean {
  return (
    message.author !== 'system' &&
    ['received', 'sent', 'delivered', 'read'].includes(message.status) &&
    message.deletedAt === null
  );
}

/** What became of an outgoing message, in words; nothing for an incoming one. */
function StatusLine({ message }: { message: MessageView }) {
  const { t } = useTranslation();
  if (message.direction === 'in') return null;
  if (message.status === 'queued' && message.heldAt !== null) {
    return (
      <Text size="xs" c="orange">
        {t('conversations.message.held')}
      </Text>
    );
  }
  if (message.status === 'failed') {
    return (
      <Text size="xs" c="red">
        {t('conversations.message.statuses.failed')}
        {message.error !== null &&
          ` ${t('conversations.message.reason', { reason: message.error })}`}
      </Text>
    );
  }
  return (
    <Text size="xs" c="dimmed">
      {t(`conversations.message.statuses.${message.status}`)}
    </Text>
  );
}

/**
 * Whether the manager `managerId` may edit the message now: their own text sent from the panel,
 * gone out, not deleted, within WhatsApp's EDIT_WINDOW_MINUTES (the API checks the same).
 */
export function canEdit(message: MessageView, managerId: string | undefined, now: number): boolean {
  return (
    managerId !== undefined &&
    message.author === 'manager' &&
    message.managerId === managerId &&
    message.type === 'text' &&
    ['sent', 'delivered', 'read'].includes(message.status) &&
    message.deletedAt === null &&
    now - Date.parse(message.occurredAt) < EDIT_WINDOW_MINUTES * 60_000
  );
}

/** The field of a new text of a message, with its save and cancel. */
function EditForm({
  conversationId,
  message,
  onDone,
}: {
  conversationId: string;
  message: MessageView;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const save = useEditMessage(conversationId);
  const [text, setText] = useState(message.text ?? '');
  const trimmed = text.trim();
  return (
    <Stack gap={4}>
      <Textarea
        label={t('conversations.message.editLabel')}
        rows={3}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        maxLength={REPLY_MAX_LENGTH}
      />
      {save.error && (
        <Alert color="red" role="alert">
          {conversationsErrorMessage(save.error, t)}
        </Alert>
      )}
      <Group gap="xs" justify="flex-end">
        <Button size="compact-sm" variant="default" onClick={onDone}>
          {t('conversations.message.cancel')}
        </Button>
        <Button
          size="compact-sm"
          loading={save.isPending}
          disabled={trimmed === ''}
          onClick={() =>
            save.mutate({ messageId: message.id, text: trimmed }, { onSuccess: onDone })
          }
        >
          {t('conversations.message.save')}
        </Button>
      </Group>
    </Stack>
  );
}

/**
 * A note of the system in the conversation (stage 4, part 3: who answers changed — a lead, the AI
 * handing over, a manager taking it): in the middle, without a status or actions, since it never
 * went to the customer. What the AI wrote of the conversation for the manager follows «Кратко:».
 */
function SystemNote({ message }: { message: MessageView }) {
  const { t } = useTranslation();
  const date = formatDateTime(message.occurredAt);
  return (
    <Paper
      component="article"
      p="xs"
      mx="auto"
      maw="90%"
      radius="md"
      bg="var(--mantine-color-default-hover)"
      aria-label={t('conversations.message.label', {
        author: t('conversations.authors.system'),
        date,
      })}
    >
      <Text size="xs" c="dimmed" ta="center">
        {date}
      </Text>
      <Text size="sm" ta="center" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {message.text}
      </Text>
    </Paper>
  );
}

/**
 * One message of a conversation: who wrote it and when, its text and files, and its marks — edited
 * (the earlier versions open on a click), deleted by the customer (the text stays for the manager),
 * the customer's reaction, and for an outgoing message what became of it (held for the channel,
 * failed and why). A reply of the AI opens the trace of its turn (stage 4, part 5); a note of the
 * system is drawn as such.
 */
export function MessageItem(props: {
  conversationId: string;
  message: MessageView;
  /** «Ответить»: the reply quotes this message; none — the button is not offered. */
  onReply?: (message: MessageView) => void;
}) {
  if (props.message.author === 'system') return <SystemNote message={props.message} />;
  return <AuthoredMessage {...props} />;
}

function AuthoredMessage({
  conversationId,
  message,
  onReply,
}: {
  conversationId: string;
  message: MessageView;
  /** «Ответить»: the reply quotes this message; none — the button is not offered. */
  onReply?: (message: MessageView) => void;
}) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const [history, setHistory] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tracing, setTracing] = useState(false);
  const traceId = useId();
  const outgoing = message.direction === 'out';
  // Read when the message is drawn: a message that turns 15 minutes old meanwhile is refused by the
  // API (409) and the manager is told so.
  const [now] = useState(() => Date.now());
  const editable = canEdit(message, me.data?.id, now);
  return (
    <Paper
      component="article"
      withBorder
      p="sm"
      maw="80%"
      ml={outgoing ? 'auto' : 0}
      bg={outgoing ? 'var(--mantine-color-blue-light)' : undefined}
      aria-label={t('conversations.message.label', {
        author: authorLabel(message, t),
        date: formatDateTime(message.occurredAt),
      })}
    >
      <Stack gap={4}>
        <Group gap="xs">
          <Text size="xs" fw={600}>
            {authorLabel(message, t)}
          </Text>
          <Text size="xs" c="dimmed">
            {formatDateTime(message.occurredAt)}
          </Text>
          {message.editedAt !== null && (
            <Badge size="xs" variant="light" color="gray">
              {t('conversations.message.edited')}
            </Badge>
          )}
          {message.deletedAt !== null && (
            <Badge size="xs" variant="light" color="red">
              {t('conversations.message.deleted')}
            </Badge>
          )}
        </Group>
        {message.replyTo !== null && <Quote quoted={message.replyTo} />}
        {editing ? (
          <EditForm
            conversationId={conversationId}
            message={message}
            onDone={() => setEditing(false)}
          />
        ) : (
          message.text !== null &&
          message.text !== '' && (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {message.text}
            </Text>
          )
        )}
        {message.attachments.map((file) => (
          <Attachment key={file.id} file={file} />
        ))}
        {message.editHistory.length > 0 && (
          <Stack gap={2} align="flex-start">
            <Button size="compact-xs" variant="subtle" onClick={() => setHistory(!history)}>
              {t('conversations.message.history', { count: message.editHistory.length })}
            </Button>
            {history &&
              message.editHistory.map((version) => (
                <Text key={version.replacedAt} size="xs" c="dimmed">
                  {t('conversations.message.version', {
                    date: formatDateTime(version.replacedAt),
                    text: version.text ?? t('conversations.message.noText'),
                  })}
                </Text>
              ))}
          </Stack>
        )}
        {message.reaction !== null && (
          <Text size="xs">{t('conversations.message.reaction', { emoji: message.reaction })}</Text>
        )}
        <Group justify="space-between" gap="xs">
          <StatusLine message={message} />
          <Group gap={4}>
            {onReply !== undefined && canQuote(message) && (
              <Button size="compact-xs" variant="subtle" onClick={() => onReply(message)}>
                {t('conversations.message.reply')}
              </Button>
            )}
            {editable && !editing && (
              <Button size="compact-xs" variant="subtle" onClick={() => setEditing(true)}>
                {t('conversations.message.edit')}
              </Button>
            )}
            {message.author === 'ai' && (
              <Button
                size="compact-xs"
                variant="subtle"
                aria-expanded={tracing}
                aria-controls={tracing ? traceId : undefined}
                onClick={() => setTracing(!tracing)}
              >
                {t('conversations.trace.open')}
              </Button>
            )}
          </Group>
        </Group>
        {tracing && <AiTracePanel messageId={message.id} id={traceId} />}
      </Stack>
    </Paper>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/conversation-trace.spec.tsx`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  3 passed (3)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  241 passed (241)` и `Tests  2707 passed (2707)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/api/ai-trace.ts apps/admin/src/conversations/ai-trace-panel.tsx apps/admin/src/conversations/message-item.tsx apps/admin/src/pages/conversation-trace.spec.tsx
git commit -m "feat(admin): the turn of the AI behind its reply, and the notes of the system in the middle of a conversation" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 7: Раздел «Заявки»

Спецификация, раздел 9: очередь заявок, тур с ценой при подборе и при перепроверке, статусы, номер у поставщика, комиссия, ответственный. У всех менеджеров (ответ владельца 4), пункт меню после «Диалогов». Список (`GET /api/leads`) — новые сверху, страницами по 50 («Показать ещё»), фильтр по статусу (список браузера); в строке — дата, клиент (имя, ссылка на карточку, номер полностью — в заявках он нужен), отель и курорт с датой и ночами, цена («1 000 USD → 1 100 USD при перепроверке», «перепроверена», «тура уже не было», «не подтверждена»), статус, кто ведёт. Карточка `/leads/:id` — клиент, телефон, ссылка «Открыть диалог», отель с категорией, курорт, поставщик, вылет и ночи, состав, номер и питание, цены, сумма в сомах при подборе, комиссия, номер у поставщика; форма статуса с комментарием («Сохранить статус» — только если что-то изменилось) и форма полей бронирования (номер, комиссия — до двух знаков, проверка схемой `LeadUpdateSchema` до запроса; заметка); история — старые сверху, кто (менеджер или AI) и что. Ответ `PATCH` — новая карточка: она кладётся в кеш, списки перечитываются. Обе страницы — отдельные файлы сборки (`lazySection`).

**Files:**
- Create: `apps/admin/src/api/leads.ts`, `apps/admin/src/leads/use-leads.ts`, `apps/admin/src/leads/lead-text.ts`, `apps/admin/src/pages/leads-page.tsx`, `apps/admin/src/pages/lead-page.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл), `apps/admin/src/layout/app-layout.tsx` (весь файл)
- Test: `apps/admin/src/pages/leads-page.spec.tsx` (новый)

**Interfaces:**
- Consumes: `GET/PATCH /api/leads` (часть 3), тексты `leads.*` (задача 5).
- Produces: `LEADS_KEY`, `leadListsKey`, `leadKey`, `useLeads`, `useLead`, `useUpdateLead` (для живых обновлений, задача 9).

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/admin/src/pages/leads-page.spec.tsx`:

```tsx
import type { LeadDetails, LeadSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AT, CURSOR, signedIn, STAFF } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';

const summary = (overrides: Partial<LeadSummary> = {}): LeadSummary => ({
  id: LEAD,
  conversationId: CONVERSATION,
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
  source: 'ai',
  status: 'new',
  customerName: 'Айгуль',
  phone: '996555123456',
  hotel: 'Rixos Downtown',
  resort: 'Анталья',
  checkIn: '2026-11-03',
  nights: 7,
  priceAtSearch: 1_000,
  priceAtRecheck: 1_100,
  recheckStatus: 'changed',
  currency: 'USD',
  assignedManager: null,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

const details = (overrides: Partial<LeadDetails> = {}): LeadDetails => ({
  ...summary(),
  offer: {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
    supplier: 'kompas',
    hotel: 'Rixos Downtown',
    resort: 'Анталья',
    stars: 5,
    category: '5*',
    room: 'Standard',
    meal: 'AI',
    checkIn: '2026-11-03',
    nights: 7,
    adults: 2,
    childrenAges: [5],
    price: 1_000,
    currency: 'USD',
    priceKgs: 87_000,
    kgsRate: 87,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
  },
  supplierBookingRef: null,
  commissionAmount: null,
  note: null,
  events: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e11',
      manager: null,
      fromStatus: null,
      toStatus: 'new',
      comment: null,
      createdAt: AT,
    },
  ],
  ...overrides,
});

/** A WebSocket the test drives: it delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  send(): void {}

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

/** The «Заявки» section (stage 4, part 5). */
describe('the «Заявки» section', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of every manager and lists the leads page by page, all or of one status', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/leads', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('status') === 'booked'
          ? { leads: [], nextBefore: null }
          : url.searchParams.get('before') === CURSOR
            ? {
                leads: [summary({ id: CONVERSATION, customerName: 'Бакыт', phone: null })],
                nextBefore: null,
              }
            : { leads: [summary()], nextBefore: CURSOR },
    }));
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Заявки' }));

    const table = await screen.findByRole('table', { name: 'Заявки' });
    const row = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    expect(within(row).getByText('Rixos Downtown')).toBeInTheDocument();
    expect(within(row).getByText('1 000 USD → 1 100 USD при перепроверке')).toBeInTheDocument();
    expect(within(row).getByText('Новая')).toBeInTheDocument();
    expect(within(row).getByText('никто')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'Забронирована');
    expect(await screen.findByText('Заявок с этим статусом нет.')).toBeInTheDocument();
  });

  it('opens the card of a lead with its tour, prices, conversation and history', async () => {
    const api = signedIn(STAFF);
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: details() });
    renderApp(`/leads/${LEAD}`);

    expect(await screen.findByRole('heading', { name: 'Заявка: Айгуль' })).toBeInTheDocument();
    expect(screen.getByText('+996555123456')).toBeInTheDocument();
    expect(screen.getByText('Rixos Downtown 5*')).toBeInTheDocument();
    expect(screen.getByText('Взрослых: 2, дети: 5')).toBeInTheDocument();
    expect(screen.getByText('≈ 87 000 сом при подборе')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть диалог' })).toHaveAttribute(
      'href',
      `/conversations/${CONVERSATION}`,
    );
    const history = screen.getByRole('list');
    expect(within(history).getByText('Создана со статусом «Новая»')).toBeInTheDocument();
    expect(within(history).getByText(/AI/)).toBeInTheDocument();
  });

  it('changes the status with a comment, then the commission and the booking number', async () => {
    const api = signedIn(STAFF);
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: details() });
    api.on('PATCH', `/leads/${LEAD}`, (init) => {
      const change = JSON.parse(init.body as string) as Partial<LeadDetails>;
      return { status: 200, body: details({ ...change, events: details().events }) };
    });
    const { user } = renderApp(`/leads/${LEAD}`);
    const save = await screen.findByRole('button', { name: 'Сохранить статус' });
    expect(save).toBeDisabled();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'В работе');
    await user.type(screen.getByRole('textbox', { name: /^Комментарий/ }), 'Позвонил клиенту');
    await user.click(save);

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api/leads/${LEAD}`)?.body).toEqual({
        status: 'in_progress',
        comment: 'Позвонил клиенту',
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /^Комментарий/ })).toHaveValue(''),
    );

    const commission = screen.getByRole('textbox', { name: /^Комиссия/ });
    await user.type(commission, '12,345');
    await user.click(screen.getByRole('button', { name: 'Сохранить поля' }));
    expect(
      screen.getByText('Число не меньше 0, не больше двух знаков после запятой'),
    ).toBeInTheDocument();

    await user.clear(commission);
    await user.type(commission, '120,5');
    await user.type(screen.getByRole('textbox', { name: /^Номер заявки у поставщика/ }), 'K-1');
    await user.click(screen.getByRole('button', { name: 'Сохранить поля' }));

    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === `PATCH /api/leads/${LEAD}`)
          .at(-1)?.body,
      ).toEqual({ supplierBookingRef: 'K-1', commissionAmount: 120.5 }),
    );
  });

  it('sends only what the manager changed, not the values another manager set meanwhile', async () => {
    const api = signedIn(STAFF);
    let current = details();
    api.on('GET', `/leads/${LEAD}`, () => ({ status: 200, body: current }));
    api.on('PATCH', `/leads/${LEAD}`, (init) => {
      const change = JSON.parse(init.body as string) as Partial<LeadDetails>;
      return { status: 200, body: details({ ...current, ...change, events: details().events }) };
    });
    const { user } = renderApp(`/leads/${LEAD}`);
    await screen.findByRole('button', { name: 'Сохранить статус' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));

    // Another manager books the lead and sets the commission.
    current = details({ status: 'booked', commissionAmount: 500 });
    FakeSocket.instances[0]!.deliver({
      type: 'lead.updated',
      leadId: LEAD,
      conversationId: CONVERSATION,
    });
    await screen.findByText(/500/);
    const patches = () =>
      api
        .calls()
        .filter((call) => call.route === `PATCH /api/leads/${LEAD}`)
        .map((call) => call.body);

    await user.type(screen.getByRole('textbox', { name: /^Комментарий/ }), 'Звонил');
    await user.click(screen.getByRole('button', { name: 'Сохранить статус' }));
    await waitFor(() => expect(patches()).toEqual([{ comment: 'Звонил' }]));

    await user.type(screen.getByRole('textbox', { name: /^Заметка/ }), 'Важный клиент');
    await user.click(screen.getByRole('button', { name: 'Сохранить поля' }));
    await waitFor(() => expect(patches().at(-1)).toEqual({ note: 'Важный клиент' }));
  });

  it('says when the lead is not there', async () => {
    signedIn(STAFF);
    renderApp(`/leads/${LEAD}`);

    expect(
      await screen.findByText('Заявка не найдена: возможно, ссылка устарела.'),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/admin/src/pages/leads-page.spec.tsx`

Expected: FAIL. `Unable to find role="link" and name "Заявки"`, `Unable to find role="heading" and name "Заявка: Айгуль"`, `Unable to find role="button" and name "Сохранить статус"`, `Unable to find an element with the text: Заявка не найдена: возможно, ссылка устарела.` (раздела нет); `Test Files  1 failed (1)`, `Tests  5 failed (5)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/leads.ts`:

```ts
import {
  type LeadDetails,
  LeadDetailsSchema,
  type LeadStatus,
  type LeadsResponse,
  LeadsResponseSchema,
  type LeadUpdate,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** A page of the queue, newest first, all or of one status; `before`: the previous `nextBefore`. */
export function listLeads(
  status: LeadStatus | undefined,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<LeadsResponse> {
  const params = new URLSearchParams();
  if (status !== undefined) params.set('status', status);
  if (before !== undefined) params.set('before', before);
  const query = params.toString();
  return apiRequest(`/leads${query === '' ? '' : `?${query}`}`, {
    schema: LeadsResponseSchema,
    signal,
  });
}

export function getLead(id: string, signal?: AbortSignal): Promise<LeadDetails> {
  return apiRequest(`/leads/${encodeURIComponent(id)}`, { schema: LeadDetailsSchema, signal });
}

/** A manager's change; answers with the card as it is after it. */
export function updateLead(id: string, change: LeadUpdate): Promise<LeadDetails> {
  return apiRequest(`/leads/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: change,
    schema: LeadDetailsSchema,
  });
}
```

Создайте `apps/admin/src/leads/use-leads.ts`:

```ts
import type { LeadStatus, LeadUpdate } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getLead, listLeads, updateLead } from '../api/leads.js';

/**
 * Cache keys of the «Заявки» section: the lists (by status) and the card of one lead. The live
 * updates (`lead.created`, `lead.updated`) refresh them by these keys.
 */
export const LEADS_KEY = ['leads'] as const;
export const leadListsKey = () => [...LEADS_KEY, 'list'] as const;
export const leadKey = (id: string) => [...LEADS_KEY, 'one', id] as const;

/** The queue, page by page, newest first: all leads, or those of one status. */
export function useLeads(status: LeadStatus | undefined) {
  return useInfiniteQuery({
    queryKey: [...leadListsKey(), status ?? 'all'],
    queryFn: ({ pageParam, signal }) => listLeads(status, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

export function useLead(id: string) {
  return useQuery({ queryKey: leadKey(id), queryFn: ({ signal }) => getLead(id, signal) });
}

/** A change answers with the card: it is kept as is, and the lists load again. */
export function useUpdateLead(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: LeadUpdate) => updateLead(id, change),
    onSuccess: (lead) => {
      client.setQueryData(leadKey(id), lead);
      void client.invalidateQueries({ queryKey: leadListsKey() });
    },
  });
}
```

Создайте `apps/admin/src/leads/lead-text.ts`:

```ts
import type { LeadStatus, LeadSummary } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { priceText } from '../search/search-text.js';

/** The color of the badge of a status: what waits for a manager stands out. */
export const STATUS_COLOR: Record<LeadStatus, string> = {
  new: 'red',
  in_progress: 'blue',
  booked: 'violet',
  paid: 'green',
  cancelled: 'gray',
};

/**
 * The prices of a lead in a line: as found, and what the recheck said — the same, a new price, gone,
 * or not confirmed (the supplier did not answer).
 */
export function priceLine(lead: LeadSummary, t: TFunction): string {
  const found = priceText(lead.priceAtSearch, lead.currency);
  switch (lead.recheckStatus) {
    case 'same':
      return t('leads.prices.same', { price: found });
    case 'changed':
      return t('leads.prices.changed', {
        found,
        price: lead.priceAtRecheck === null ? '—' : priceText(lead.priceAtRecheck, lead.currency),
      });
    case 'unavailable':
      return t('leads.prices.unavailable', { found });
    case 'unconfirmed':
      return t('leads.prices.unconfirmed', { found });
  }
}
```

Создайте `apps/admin/src/pages/leads-page.tsx`:

```tsx
import { formatPhoneNumber, LEAD_STATUSES, type LeadStatus } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Loader,
  NativeSelect,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDay } from '../format.js';
import { priceLine, STATUS_COLOR } from '../leads/lead-text.js';
import { useLeads } from '../leads/use-leads.js';

const ALL = 'all';

/**
 * The «Заявки» section (spec, section 9; stage 4, part 5): the queue of the leads, newest first,
 * all or of one status, page by page — who, which tour, the price as found and as rechecked, the
 * status and who holds it. Every signed-in manager sees every lead (the owner's answer 4); the
 * card of one opens from the customer's name. The list keeps itself up to date (`lead.*`).
 */
export function LeadsPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<LeadStatus>();
  const leads = useLeads(status);

  let list: ReactNode;
  if (leads.data === undefined && !leads.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (leads.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(leads.error, t)}
        </Alert>
        <Button onClick={() => void leads.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = leads.data.pages.flatMap((page) => page.leads);
    list =
      rows.length === 0 ? (
        <Text c="dimmed">{t(status === undefined ? 'leads.empty' : 'leads.emptyStatus')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={860} w="100%">
            <Table striped aria-label={t('leads.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('leads.columns.createdAt')}</Table.Th>
                  <Table.Th>{t('leads.columns.customer')}</Table.Th>
                  <Table.Th>{t('leads.columns.tour')}</Table.Th>
                  <Table.Th>{t('leads.columns.price')}</Table.Th>
                  <Table.Th>{t('leads.columns.status')}</Table.Th>
                  <Table.Th>{t('leads.columns.assigned')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((lead) => (
                  <Table.Tr key={lead.id}>
                    <Table.Td>{formatDateTime(lead.createdAt)}</Table.Td>
                    <Table.Td>
                      <Anchor component={Link} to={`/leads/${lead.id}`}>
                        {lead.customerName}
                      </Anchor>
                      {lead.phone !== null && (
                        <Text size="xs" c="dimmed">
                          {formatPhoneNumber(lead.phone)}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{lead.hotel}</Text>
                      <Text size="xs" c="dimmed">
                        {t('leads.tourLine', {
                          resort: lead.resort,
                          date: formatDay(lead.checkIn),
                          nights: lead.nights,
                        })}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{priceLine(lead, t)}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={STATUS_COLOR[lead.status]}>
                        {t(`leads.statuses.${lead.status}`)}
                      </Badge>
                    </Table.Td>
                    <Table.Td>{lead.assignedManager?.name ?? t('leads.nobody')}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {leads.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(leads.error, t)}
            </Alert>
          )}
          {leads.hasNextPage && (
            <Button
              variant="default"
              loading={leads.isFetchingNextPage}
              onClick={() => void leads.fetchNextPage()}
            >
              {t('leads.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('leads.title')}</Title>
        <Text c="dimmed">{t('leads.intro')}</Text>
      </Stack>
      <NativeSelect
        label={t('leads.filter')}
        maw={280}
        data={[
          { value: ALL, label: t('leads.all') },
          ...LEAD_STATUSES.map((value) => ({ value, label: t(`leads.statuses.${value}`) })),
        ]}
        value={status ?? ALL}
        onChange={(event) =>
          setStatus(LEAD_STATUSES.find((value) => value === event.currentTarget.value))
        }
      />
      {list}
    </Stack>
  );
}
```

Создайте `apps/admin/src/pages/lead-page.tsx`:

```tsx
import {
  formatPhoneNumber,
  LEAD_BOOKING_REF_MAX,
  LEAD_COMMENT_MAX,
  LEAD_NOTE_MAX,
  LEAD_STATUSES,
  type LeadDetails,
  type LeadUpdate,
  LeadUpdateSchema,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  NativeSelect,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDay, formatDecimal, parseDecimal } from '../format.js';
import { priceLine, STATUS_COLOR } from '../leads/lead-text.js';
import { useLead, useUpdateLead } from '../leads/use-leads.js';
import { priceText } from '../search/search-text.js';

/** A line of the card: what, and its value. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" component="div">
        {children}
      </Text>
    </Stack>
  );
}

/** The error of a change, in words: a lead gone meanwhile is said as such. */
function changeError(error: unknown, t: TFunction): string {
  return isApiRequestError(error, 'NOT_FOUND') ? t('leads.card.notFound') : errorMessage(error, t);
}

/** A new status, with a comment for the history; or a comment alone. */
function StatusForm({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  const update = useUpdateLead(lead.id);
  // What the form started from: a change is measured against it, not against a lead another
  // manager has changed meanwhile, so that what this manager did not touch is not sent back.
  const [base, setBase] = useState(lead.status);
  const [status, setStatus] = useState(lead.status);
  const [comment, setComment] = useState('');
  const change: LeadUpdate = {
    ...(status === base ? {} : { status }),
    ...(comment.trim() === '' ? {} : { comment: comment.trim() }),
  };
  const empty = Object.keys(change).length === 0;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    update.mutate(change, {
      onSuccess: (saved) => {
        setBase(saved.status);
        setStatus(saved.status);
        setComment('');
      },
    });
  };

  return (
    <form onSubmit={onSubmit}>
      <Stack gap="xs">
        <Title order={3}>{t('leads.card.statusTitle')}</Title>
        <NativeSelect
          label={t('leads.card.status')}
          data={LEAD_STATUSES.map((value) => ({ value, label: t(`leads.statuses.${value}`) }))}
          value={status}
          onChange={(event) =>
            setStatus(
              LEAD_STATUSES.find((value) => value === event.currentTarget.value) ?? lead.status,
            )
          }
        />
        <Textarea
          label={t('leads.card.comment')}
          description={t('leads.card.commentHint')}
          rows={2}
          maxLength={LEAD_COMMENT_MAX}
          value={comment}
          onChange={(event) => setComment(event.currentTarget.value)}
        />
        {update.error && (
          <Alert color="red" role="alert">
            {changeError(update.error, t)}
          </Alert>
        )}
        <Group>
          <Button type="submit" disabled={empty} loading={update.isPending}>
            {t('leads.card.saveStatus')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** The text of a field as typed: empty is "none". */
const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/** The booking number at the supplier, the commission and the note; each written in the history. */
function FieldsForm({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  const update = useUpdateLead(lead.id);
  const [bookingRef, setBookingRef] = useState(lead.supplierBookingRef ?? '');
  const [commission, setCommission] = useState(
    lead.commissionAmount === null ? '' : String(lead.commissionAmount).replace('.', ','),
  );
  const [note, setNote] = useState(lead.note ?? '');
  const [invalid, setInvalid] = useState(false);
  // What the form started from (see StatusForm): the fields another manager changed are not sent back.
  const [base, setBase] = useState(() => ({
    bookingRef: lead.supplierBookingRef,
    commission: lead.commissionAmount,
    note: lead.note,
  }));

  const amount = parseDecimal(commission);
  const change: LeadUpdate = {
    ...(orNull(bookingRef) === base.bookingRef ? {} : { supplierBookingRef: orNull(bookingRef) }),
    ...((amount ?? null) === base.commission ? {} : { commissionAmount: amount ?? null }),
    ...(orNull(note) === base.note ? {} : { note: orNull(note) }),
  };
  const empty = Object.keys(change).length === 0;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (empty) return;
    const parsed = LeadUpdateSchema.safeParse(change);
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    update.mutate(parsed.data, {
      onSuccess: (saved) =>
        setBase({
          bookingRef: saved.supplierBookingRef,
          commission: saved.commissionAmount,
          note: saved.note,
        }),
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <Stack gap="xs">
        <Title order={3}>{t('leads.card.fieldsTitle')}</Title>
        <TextInput
          label={t('leads.card.bookingRef')}
          maxLength={LEAD_BOOKING_REF_MAX}
          value={bookingRef}
          onChange={(event) => setBookingRef(event.currentTarget.value)}
        />
        <TextInput
          label={t('leads.card.commission', { currency: lead.currency })}
          description={t('leads.card.commissionHint')}
          inputMode="decimal"
          value={commission}
          onChange={(event) => {
            setCommission(event.currentTarget.value);
            setInvalid(false);
          }}
          error={invalid ? t('leads.card.commissionInvalid') : undefined}
        />
        <Textarea
          label={t('leads.card.note')}
          rows={3}
          maxLength={LEAD_NOTE_MAX}
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        {update.error && (
          <Alert color="red" role="alert">
            {changeError(update.error, t)}
          </Alert>
        )}
        <Group>
          <Button type="submit" disabled={empty} loading={update.isPending}>
            {t('leads.card.saveFields')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

/** The history of the lead, oldest first: who changed what, and their comments. */
function History({ lead }: { lead: LeadDetails }) {
  const { t } = useTranslation();
  return (
    <Stack gap="xs">
      <Title order={3}>{t('leads.card.historyTitle')}</Title>
      {lead.events.length === 0 ? (
        <Text c="dimmed">{t('leads.card.noHistory')}</Text>
      ) : (
        <Stack gap="xs" component="ol" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {lead.events.map((event) => (
            <Paper key={event.id} component="li" withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t('leads.card.event', {
                  date: formatDateTime(event.createdAt),
                  who: event.manager?.name ?? t('leads.card.byAi'),
                })}
              </Text>
              {event.fromStatus === null ? (
                <Text size="sm">
                  {t('leads.card.created', { status: t(`leads.statuses.${event.toStatus}`) })}
                </Text>
              ) : (
                event.fromStatus !== event.toStatus && (
                  <Text size="sm">
                    {t('leads.card.statusChange', {
                      from: t(`leads.statuses.${event.fromStatus}`),
                      to: t(`leads.statuses.${event.toStatus}`),
                    })}
                  </Text>
                )
              )}
              {event.comment !== null && (
                <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {event.comment}
                </Text>
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

/**
 * The card of a lead (spec, section 9: the tour with the price as found and as rechecked, the
 * status, the booking number at the supplier, the commission, the manager who holds it; stage 4,
 * part 5): what the AI took from the customer, the offer as it was found, the way to the
 * conversation, a change of status with a comment, the fields a manager fills, and the history.
 * The customer's number is shown here in full: a lead is where a manager calls back.
 */
export function LeadPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const lead = useLead(id);

  let content: ReactNode;
  if (lead.data === undefined && !lead.isError) {
    content = (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (lead.data === undefined) {
    content = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {changeError(lead.error, t)}
        </Alert>
        <Button onClick={() => void lead.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const current = lead.data;
    const { offer } = current;
    content = (
      <Stack>
        <Group justify="space-between" align="flex-start">
          <Stack gap={4}>
            <Title order={2}>{t('leads.card.title', { name: current.customerName })}</Title>
            <Group gap={6}>
              <Badge variant="light" color={STATUS_COLOR[current.status]}>
                {t(`leads.statuses.${current.status}`)}
              </Badge>
              <Badge variant="outline" color="gray">
                {t(`leads.sources.${current.source}`)}
              </Badge>
            </Group>
          </Stack>
          <Anchor component={Link} to={`/conversations/${current.conversationId}`}>
            {t('leads.card.conversation')}
          </Anchor>
        </Group>
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
          <Fact label={t('leads.card.customer')}>{current.customerName}</Fact>
          <Fact label={t('leads.card.phone')}>
            {current.phone === null ? t('leads.card.noPhone') : formatPhoneNumber(current.phone)}
          </Fact>
          <Fact label={t('leads.card.assigned')}>
            {current.assignedManager?.name ?? t('leads.nobody')}
          </Fact>
          <Fact label={t('leads.card.hotel')}>
            {offer.category === null ? offer.hotel : `${offer.hotel} ${offer.category}`}
          </Fact>
          <Fact label={t('leads.card.resort')}>{offer.resort}</Fact>
          <Fact label={t('leads.card.supplier')}>{offer.supplier}</Fact>
          <Fact label={t('leads.card.dates')}>
            {t('leads.card.datesValue', { date: formatDay(offer.checkIn), nights: offer.nights })}
          </Fact>
          <Fact label={t('leads.card.party')}>
            {offer.childrenAges.length === 0
              ? t('leads.card.adults', { adults: offer.adults })
              : t('leads.card.adultsChildren', {
                  adults: offer.adults,
                  ages: offer.childrenAges.join(', '),
                })}
          </Fact>
          <Fact label={t('leads.card.room')}>{`${offer.room}, ${offer.meal}`}</Fact>
          <Fact label={t('leads.card.prices')}>{priceLine(current, t)}</Fact>
          <Fact label={t('leads.card.priceKgs')}>
            {offer.priceKgs === null
              ? t('leads.card.noKgs')
              : t('leads.card.kgs', { value: formatDecimal(offer.priceKgs, 0) })}
          </Fact>
          <Fact label={t('leads.card.commissionNow')}>
            {current.commissionAmount === null
              ? t('leads.card.none')
              : priceText(current.commissionAmount, current.currency)}
          </Fact>
          <Fact label={t('leads.card.createdAt')}>{formatDateTime(current.createdAt)}</Fact>
          <Fact label={t('leads.card.bookingRefNow')}>
            {current.supplierBookingRef ?? t('leads.card.none')}
          </Fact>
        </SimpleGrid>
        <Text size="xs" c="dimmed">
          {t('leads.card.priceNote')}
        </Text>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
          <StatusForm key={`status-${current.id}`} lead={current} />
          <FieldsForm key={`fields-${current.id}`} lead={current} />
        </SimpleGrid>
        <History lead={current} />
      </Stack>
    );
  }

  return (
    <Stack>
      <Anchor component={Link} to="/leads" size="sm">
        {t('leads.card.back')}
      </Anchor>
      {content}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { lazySection } from './layout/section-boundary.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/*
 * The sections are loaded when first opened, each a file of its own (stage 2 plan, section 3):
 * the first screen — sign-in, home — does not wait for them, and the bundle stays small as
 * sections are added. AppLayout shows a loader while one arrives, and a message if its file is
 * gone (section-boundary.tsx).
 */
const ManagersPage = lazySection(() =>
  import('./pages/managers-page.js').then((module) => module.ManagersPage),
);
const SettingsPage = lazySection(() =>
  import('./pages/settings-page.js').then((module) => module.SettingsPage),
);
const SuppliersPage = lazySection(() =>
  import('./pages/suppliers-page.js').then((module) => module.SuppliersPage),
);
const SearchPage = lazySection(() =>
  import('./pages/search-page.js').then((module) => module.SearchPage),
);
const ErrorsPage = lazySection(() =>
  import('./pages/errors-page.js').then((module) => module.ErrorsPage),
);
const ChannelsPage = lazySection(() =>
  import('./pages/channels-page.js').then((module) => module.ChannelsPage),
);
const ConversationsPage = lazySection(() =>
  import('./pages/conversations-page.js').then((module) => module.ConversationsPage),
);
const ConversationPage = lazySection(() =>
  import('./pages/conversation-page.js').then((module) => module.ConversationPage),
);
const LeadsPage = lazySection(() =>
  import('./pages/leads-page.js').then((module) => module.LeadsPage),
);
const LeadPage = lazySection(() =>
  import('./pages/lead-page.js').then((module) => module.LeadPage),
);

/**
 * The password form inside the frame when chosen from the menu, alone when it is required. Once a
 * required change is done (the server says so), the manager goes home: decided from the data, so
 * it does not depend on which component is still on screen when the request finishes.
 */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  const [arrivedForced] = useState(() => me.data?.mustChangePassword === true);
  if (me.data?.mustChangePassword) return <ChangePasswordPage />;
  if (arrivedForced) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireSession allowPasswordChangeRequired>
            <ChangePasswordRoute />
          </RequireSession>
        }
      >
        <Route index element={<ChangePasswordPage />} />
      </Route>
      <Route
        element={
          <RequireSession>
            <AppLayout />
          </RequireSession>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="conversations" element={<ConversationsPage />} />
        <Route path="conversations/:id" element={<ConversationPage />} />
        <Route path="leads" element={<LeadsPage />} />
        <Route path="leads/:id" element={<LeadPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequireRole role="admin">
              <SuppliersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <SettingsPage />
            </RequireRole>
          }
        />
        <Route
          path="channels"
          element={
            <RequireRole role="admin">
              <ChannelsPage />
            </RequireRole>
          }
        />
        <Route
          path="errors"
          element={
            <RequireRole role="admin">
              <ErrorsPage />
            </RequireRole>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
  /** `test`: Mantine without transitions and portals, so tests see dialogs at once. */
  env?: 'default' | 'test';
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient, env = 'default' }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env={env}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { useRealtime } from '../realtime/use-realtime.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the alerts of
 * the channels and the page — or a loader while a section loaded on demand arrives, or a message if
 * it fails — in the middle. It keeps the live updates of the tab open (useRealtime) for a manager
 * who may use the panel, and says when they are lost.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();
  const live = useRealtime(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    { to: '/conversations', label: t('layout.conversations'), end: false },
    { to: '/leads', label: t('layout.leads'), end: false },
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
          { to: '/channels', label: t('layout.channels'), end: false },
          { to: '/errors', label: t('errorLog.menu'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {live === 'offline' && (
              <Badge color="gray" variant="outline">
                {t('realtime.offline')}
              </Badge>
            )}
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <ChannelAlerts />
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/leads-page.spec.tsx`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  5 passed (5)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  242 passed (242)` и `Tests  2712 passed (2712)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/api/leads.ts apps/admin/src/leads/use-leads.ts apps/admin/src/leads/lead-text.ts apps/admin/src/pages/leads-page.tsx apps/admin/src/pages/lead-page.tsx apps/admin/src/app.tsx apps/admin/src/layout/app-layout.tsx apps/admin/src/pages/leads-page.spec.tsx
git commit -m "feat(admin): the «Заявки» section: the queue of leads and the card of one, with its status, fields and history" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 8: Раздел «AI» и оповещение администратору

Спецификация, раздел 9: «AI — промпты с версиями и откатом, выбор модели, расход токенов»; только `admin` (меню и `RequireRole`; сервер отказывает и сам). Три вкладки, каждая читает своё при открытии:

- «Промпты» — шесть частей промпта с назначением, действующим текстом, версией, датой и автором. «Изменить» — окно с текстом действующей версии и счётчиком символов; сохранение — новая версия, сразу действующая (пустой и длиннее 20 000 — ошибка до запроса). «История версий (N)» — версии страницами без текстов, «Показать» читает текст одной, «Вернуть» спрашивает подтверждение в том же окне и делает версию действующей.
- «Модель и настройки» — модели кода с ценами за 1 млн токенов (вход, из кеша, запись в кеш, выход), уровнями рассуждения, пометками «Используется» и «По умолчанию»; ниже — настройки групп «AI» и «Темп ответа» с тем же окном изменения, что в «Настройках» (задача 5), и тем же журналом.
- «Расход» — сегодня: включён ли AI, потрачено из предела (полоса), модель, исчерпан ли предел, сколько диалогов ждут менеджера без ключа и из-за предела; затем 30 дней по дням и моделям с итогом.

Оповещение администратору (перенос части 4, карта, раздел 3 «Ключ OpenAI» и «Расход»): над каждой страницей, только `admin` — «AI не отвечает: на сервере нет ключа модели» (есть диалоги `ai_no_key`) и «…дневной предел расхода исчерпан» (с суммами и числом ждущих), со ссылкой на раздел. Читает `GET /api/usage/today` раз в 5 минут и после обрыва связи (`resync`, задача 9); пока всё в порядке или ответ не пришёл — ничего. Раздел — отдельный файл сборки; оповещение и его данные — в основном файле, но без кода вкладок (`ai-text.ts` отдельно от `usage-tab.tsx`).

**Files:**
- Create: `apps/admin/src/api/ai.ts`, `apps/admin/src/ai/use-ai.ts`, `apps/admin/src/ai/ai-text.ts`, `apps/admin/src/ai/prompts-tab.tsx`, `apps/admin/src/ai/models-tab.tsx`, `apps/admin/src/ai/usage-tab.tsx`, `apps/admin/src/pages/ai-page.tsx`, `apps/admin/src/alerts/ai-alerts.tsx`
- Modify: `apps/admin/src/app.tsx` (весь файл), `apps/admin/src/layout/app-layout.tsx` (весь файл)
- Test: `apps/admin/src/pages/ai-page.spec.tsx` (новый)

**Interfaces:**
- Consumes: `GET /api/models` (часть 1), промпты и расход (задачи 3, 4), `EditSettingDialog` (задача 5), тексты `ai.*`, `alerts.ai.*` (задача 5).
- Produces: `PROMPTS_KEY`, `MODELS_KEY`, `USAGE_KEY`, `AI_TODAY_KEY`, `useAiToday`, `dollars`, `AiAlerts`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/admin/src/pages/ai-page.spec.tsx`:

```tsx
import {
  AI_MODELS,
  type AiToday,
  DEFAULT_AI_MODEL,
  PROMPT_KEYS,
  type PromptSummary,
  SETTING_KEYS,
  SETTINGS,
  type SettingView,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const prompt = (key: (typeof PROMPT_KEYS)[number], versions = 1): PromptSummary => ({
  key,
  versions,
  active: {
    key,
    version: versions,
    active: true,
    content: `Текст ${key}`,
    length: `Текст ${key}`.length,
    createdAt: AT,
    createdBy: versions === 1 ? null : 'Анна',
  },
});

const TODAY: AiToday = {
  date: '2026-10-10',
  enabled: true,
  model: 'gpt-6-luna',
  effort: 'low',
  spentUsd: 0.1234,
  dailyBudgetUsd: 5,
  budgetSpent: false,
  waiting: { noKey: 0, budget: 0 },
};

/** An administrator in the «AI» section, with what its tabs read. */
function admin(today: AiToday = TODAY): FetchMock {
  const api = signedIn(MANAGER);
  api.on('GET', '/prompts', {
    status: 200,
    body: { prompts: PROMPT_KEYS.map((key) => prompt(key, key === 'system.role' ? 2 : 1)) },
  });
  api.on('GET', '/usage/today', { status: 200, body: today });
  return api;
}

describe('the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator only', async () => {
    signedIn(STAFF);
    renderApp('/ai');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'AI' })).not.toBeInTheDocument();
  });

  it('shows every prompt with its active text, and saves a new version of one', async () => {
    const api = admin();
    api.on('POST', '/prompts/system.sales/versions', (init) => ({
      status: 201,
      body: {
        ...prompt('system.sales', 2).active,
        content: (JSON.parse(init.body as string) as { content: string }).content,
      },
    }));
    const { user } = renderApp('/');
    await user.click(await screen.findByRole('link', { name: 'AI' }));

    const role = await screen.findByRole('region', { name: 'Роль и тон' });
    expect(within(role).getByText('Текст system.role')).toBeInTheDocument();
    expect(within(role).getByText(/^Версия 2 ·/)).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(PROMPT_KEYS.length);

    const sales = screen.getByRole('region', { name: 'Правила продаж' });
    await user.click(within(sales).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Изменить: Правила продаж' });
    const text = within(dialog).getByRole('textbox', { name: 'Текст' });
    expect(text).toHaveValue('Текст system.sales');
    await user.clear(text);
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить новую версию' }));
    expect(within(dialog).getByText(/Введите текст/)).toBeInTheDocument();

    await user.type(text, 'Сначала спроси бюджет.');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить новую версию' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === 'POST /api/prompts/system.sales/versions')?.body,
      ).toEqual({ content: 'Сначала спроси бюджет.' }),
    );
  });

  it('goes back to an earlier version from the history, after asking', async () => {
    const api = admin();
    api.on('GET', '/prompts/system.role/versions', {
      status: 200,
      body: {
        versions: [
          { version: 2, active: true, length: 17, createdAt: AT, createdBy: 'Анна' },
          { version: 1, active: false, length: 30, createdAt: AT, createdBy: null },
        ],
        nextBefore: null,
      },
    });
    api.on('GET', '/prompts/system.role/versions/1', {
      status: 200,
      body: { ...prompt('system.role').active, active: false, content: 'Первый текст' },
    });
    api.on('POST', '/prompts/system.role/activate', {
      status: 200,
      body: prompt('system.role').active,
    });
    const { user } = renderApp('/ai');
    const role = await screen.findByRole('region', { name: 'Роль и тон' });

    await user.click(within(role).getByRole('button', { name: 'История версий (2)' }));
    const dialog = await screen.findByRole('dialog', { name: 'История: Роль и тон' });
    await user.click(await within(dialog).findByRole('button', { name: 'Показать версию 1' }));
    expect(await within(dialog).findByText('Первый текст')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Сделать действующей версию 1' }));
    await user.click(within(dialog).getByRole('button', { name: 'Да, сделать действующей' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === 'POST /api/prompts/system.role/activate')?.body,
      ).toEqual({ version: 1 }),
    );
  });

  it('shows the models with their prices and the settings of the AI', async () => {
    const api = admin();
    api.on('GET', '/models', {
      status: 200,
      body: {
        models: AI_MODELS.map((model) => ({ ...model, efforts: [...model.efforts] })),
        defaultModel: DEFAULT_AI_MODEL,
      },
    });
    api.on('GET', '/settings', {
      status: 200,
      body: {
        settings: SETTING_KEYS.map((key): SettingView => ({
          key,
          group: SETTINGS[key].group,
          value: SETTINGS[key].default,
          default: SETTINGS[key].default,
          overridden: false,
          storedValueIgnored: false,
          input: SETTINGS[key].input,
          updatedAt: null,
          updatedBy: null,
        })),
      },
    });
    const { user } = renderApp('/ai');

    await user.click(await screen.findByRole('tab', { name: 'Модель и настройки' }));

    const models = await screen.findByRole('table', { name: 'Модели и цены' });
    const luna = within(models).getByRole('row', { name: /GPT-6 Luna/ });
    expect(within(luna).getByText('Используется')).toBeInTheDocument();
    expect(within(luna).getByText('$0,125')).toBeInTheDocument();
    const settings = await screen.findByRole('table', { name: 'Настройки AI и темпа ответа' });
    expect(
      within(settings).getByRole('row', { name: /Дневной предел расхода/ }),
    ).toBeInTheDocument();
    expect(within(settings).queryByRole('row', { name: /Курс сома/ })).not.toBeInTheDocument();
  });

  it('shows today against the daily limit and the costs by day', async () => {
    const api = admin();
    api.on('GET', '/usage', {
      status: 200,
      body: {
        from: '2026-09-11',
        to: '2026-10-10',
        totalUsd: 0.0435,
        days: [
          {
            date: '2026-10-10',
            model: 'gpt-6-luna',
            runs: 12,
            inputTokens: 72_000,
            cacheReadTokens: 50_000,
            cacheWriteTokens: 9_000,
            outputTokens: 7_200,
            costUsd: 0.0435,
          },
        ],
      },
    });
    const { user } = renderApp('/ai');

    await user.click(await screen.findByRole('tab', { name: 'Расход' }));

    expect(await screen.findByText('Потрачено $0,1234 из $5')).toBeInTheDocument();
    const days = await screen.findByRole('table', { name: 'Расход по дням' });
    const row = within(days).getByRole('row', { name: /gpt-6-luna/ });
    expect(within(row).getByText('72 000')).toBeInTheDocument();
    expect(within(row).getByText('$0,0435')).toBeInTheDocument();
  });

  it('tells an administrator on every page when the AI stopped answering', async () => {
    admin({ ...TODAY, spentUsd: 5.01, budgetSpent: true, waiting: { noKey: 0, budget: 3 } });
    renderApp('/');

    expect(
      await screen.findByText('AI не отвечает: дневной предел расхода исчерпан'),
    ).toBeInTheDocument();
    expect(screen.getByText(/Диалогов ждут менеджера: 3/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть раздел «AI»' })).toHaveAttribute(
      'href',
      '/ai',
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/admin/src/pages/ai-page.spec.tsx`

Expected: FAIL. `Unable to find role="heading" and name "Нет доступа"`, `Unable to find role="link" and name "AI"`, `Unable to find role="region" and name "Роль и тон"`, `Unable to find role="tab" and name "Модель и настройки"`, `Unable to find role="tab" and name "Расход"`, `Unable to find an element with the text: AI не отвечает: дневной предел расхода исчерпан` (раздела и оповещения нет); `Test Files  1 failed (1)`, `Tests  6 failed (6)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/api/ai.ts`:

```ts
import {
  type AiModelListResponse,
  AiModelListResponseSchema,
  type AiToday,
  AiTodaySchema,
  type PromptKey,
  type PromptListResponse,
  PromptListResponseSchema,
  type PromptVersion,
  PromptVersionSchema,
  type PromptVersionsResponse,
  PromptVersionsResponseSchema,
  type UsageResponse,
  UsageResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The «AI» section (stage 4, part 5): administrators only — the prompts with their versions, the
 * models with their prices, and what the AI costs.
 */

export function listPrompts(signal?: AbortSignal): Promise<PromptListResponse> {
  return apiRequest('/prompts', { schema: PromptListResponseSchema, signal });
}

/** A page of the versions of a key, newest first; `before`: the previous `nextBefore`. */
export function listPromptVersions(
  key: PromptKey,
  before: number | undefined,
  signal?: AbortSignal,
): Promise<PromptVersionsResponse> {
  const query = before === undefined ? '' : `?before=${before}`;
  return apiRequest(`/prompts/${encodeURIComponent(key)}/versions${query}`, {
    schema: PromptVersionsResponseSchema,
    signal,
  });
}

export function getPromptVersion(
  key: PromptKey,
  version: number,
  signal?: AbortSignal,
): Promise<PromptVersion> {
  return apiRequest(`/prompts/${encodeURIComponent(key)}/versions/${version}`, {
    schema: PromptVersionSchema,
    signal,
  });
}

/** A new version of the prompt, made the active one at once. */
export function addPromptVersion(key: PromptKey, content: string): Promise<PromptVersion> {
  return apiRequest(`/prompts/${encodeURIComponent(key)}/versions`, {
    method: 'POST',
    body: { content },
    schema: PromptVersionSchema,
  });
}

/** Going back: an earlier version becomes the active one. */
export function activatePromptVersion(key: PromptKey, version: number): Promise<PromptVersion> {
  return apiRequest(`/prompts/${encodeURIComponent(key)}/activate`, {
    method: 'POST',
    body: { version },
    schema: PromptVersionSchema,
  });
}

export function listModels(signal?: AbortSignal): Promise<AiModelListResponse> {
  return apiRequest('/models', { schema: AiModelListResponseSchema, signal });
}

/** The costs of the last 30 days by day and model. */
export function getUsage(signal?: AbortSignal): Promise<UsageResponse> {
  return apiRequest('/usage', { schema: UsageResponseSchema, signal });
}

/** Today against the daily limit, and the conversations the AI left waiting. */
export function getAiToday(signal?: AbortSignal): Promise<AiToday> {
  return apiRequest('/usage/today', { schema: AiTodaySchema, signal });
}
```

Создайте `apps/admin/src/ai/use-ai.ts`:

```ts
import type { PromptKey } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  activatePromptVersion,
  addPromptVersion,
  getAiToday,
  getPromptVersion,
  getUsage,
  listModels,
  listPrompts,
  listPromptVersions,
} from '../api/ai.js';

/** Cache keys of the «AI» section; a change of a prompt refreshes everything under PROMPTS_KEY. */
export const PROMPTS_KEY = ['prompts'] as const;
export const MODELS_KEY = ['models'] as const;
export const USAGE_KEY = ['usage'] as const;
/** Today of the AI: the section and the alert of the frame read it. */
export const AI_TODAY_KEY = ['usage', 'today'] as const;
/** The alert of the frame looks again this often; the live updates refresh it sooner. */
export const AI_TODAY_POLL_MS = 5 * 60_000;

export function usePrompts() {
  return useQuery({ queryKey: PROMPTS_KEY, queryFn: ({ signal }) => listPrompts(signal) });
}

/** The versions of a key page by page, newest first, while `enabled` (its history is open). */
export function usePromptVersions(key: PromptKey, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...PROMPTS_KEY, key, 'versions'],
    queryFn: ({ pageParam, signal }) => listPromptVersions(key, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
    enabled,
  });
}

/** One version with its text, once asked for (`version` set). */
export function usePromptVersion(key: PromptKey, version: number | undefined) {
  return useQuery({
    queryKey: [...PROMPTS_KEY, key, 'version', version],
    queryFn: ({ signal }) => getPromptVersion(key, version!, signal),
    enabled: version !== undefined,
  });
}

function useRefreshPrompts() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: PROMPTS_KEY });
}

export function useAddPromptVersion(key: PromptKey) {
  const refresh = useRefreshPrompts();
  return useMutation({
    mutationFn: (content: string) => addPromptVersion(key, content),
    onSuccess: refresh,
  });
}

export function useActivatePromptVersion(key: PromptKey) {
  const refresh = useRefreshPrompts();
  return useMutation({
    mutationFn: (version: number) => activatePromptVersion(key, version),
    onSuccess: refresh,
  });
}

export function useModels() {
  return useQuery({
    queryKey: MODELS_KEY,
    queryFn: ({ signal }) => listModels(signal),
    // The list is code: it changes with a release only.
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useUsage() {
  return useQuery({ queryKey: [...USAGE_KEY, 'days'], queryFn: ({ signal }) => getUsage(signal) });
}

/** Today of the AI, for an administrator (`enabled`): read now and then while a page is open. */
export function useAiToday(enabled: boolean) {
  return useQuery({
    queryKey: AI_TODAY_KEY,
    queryFn: ({ signal }) => getAiToday(signal),
    enabled,
    refetchInterval: AI_TODAY_POLL_MS,
  });
}
```

Создайте `apps/admin/src/ai/ai-text.ts`:

```ts
import { formatDecimal } from '../format.js';

/** Dollars of the costs of the AI: `0.0435` → `$0,0435` (small sums keep their cents of cents). */
export const dollars = (value: number): string => `$${formatDecimal(value, 4)}`;
```

Создайте `apps/admin/src/ai/prompts-tab.tsx`:

```tsx
import { PROMPT_CONTENT_MAX, type PromptSummary, type PromptVersionSummary } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';
import {
  useActivatePromptVersion,
  useAddPromptVersion,
  usePrompts,
  usePromptVersion,
  usePromptVersions,
} from './use-ai.js';

/** The text of a version as it is: line breaks kept, a long one scrolls. */
function PromptText({ content, label }: { content: string; label: string }) {
  return (
    <Text
      component="pre"
      size="sm"
      aria-label={label}
      mah={240}
      p="xs"
      bg="var(--mantine-color-default-hover)"
      style={{
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        overflowY: 'auto',
        fontFamily: 'inherit',
        margin: 0,
      }}
    >
      {content}
    </Text>
  );
}

/** A new version of the prompt: its text starts as the active one's. */
function EditDialog({ prompt, onClose }: { prompt: PromptSummary; onClose: () => void }) {
  const { t } = useTranslation();
  const add = useAddPromptVersion(prompt.key);
  const [content, setContent] = useState(prompt.active?.content ?? '');
  const [invalid, setInvalid] = useState(false);
  const label = t(`ai.prompts.keys.${prompt.key}.label`);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (content.trim() === '' || content.length > PROMPT_CONTENT_MAX) {
      setInvalid(true);
      return;
    }
    add.mutate(content, { onSuccess: onClose });
  };

  return (
    <Modal opened onClose={onClose} title={t('ai.prompts.editTitle', { label })} size="xl">
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {t('ai.prompts.editHint')}
          </Text>
          <Textarea
            label={t('ai.prompts.text')}
            description={t('ai.prompts.length', {
              length: formatDecimal(content.length, 0),
              max: formatDecimal(PROMPT_CONTENT_MAX, 0),
            })}
            // A fixed height: `autosize` measures fonts through `document.fonts`, which tests lack.
            rows={14}
            value={content}
            onChange={(event) => {
              setContent(event.currentTarget.value);
              setInvalid(false);
            }}
            error={
              invalid
                ? t('ai.prompts.invalid', { max: formatDecimal(PROMPT_CONTENT_MAX, 0) })
                : undefined
            }
            data-autofocus
          />
          {add.error && (
            <Alert color="red" role="alert">
              {errorMessage(add.error, t)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('ai.cancel')}
            </Button>
            <Button type="submit" loading={add.isPending}>
              {t('ai.prompts.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/** One version of the history: its text on request, and the way back to it. */
function VersionRow({
  version,
  onShow,
  onActivate,
}: {
  version: PromptVersionSummary;
  onShow: () => void;
  onActivate: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Table.Tr>
      <Table.Td>{version.version}</Table.Td>
      <Table.Td>{formatDateTime(version.createdAt)}</Table.Td>
      <Table.Td>{version.createdBy ?? t('ai.prompts.byMigration')}</Table.Td>
      <Table.Td>{formatDecimal(version.length, 0)}</Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          {version.active && (
            <Badge variant="light" color="green">
              {t('ai.prompts.activeBadge')}
            </Badge>
          )}
          <Button
            size="compact-xs"
            variant="subtle"
            aria-label={t('ai.prompts.showVersion', { version: version.version })}
            onClick={onShow}
          >
            {t('ai.prompts.show')}
          </Button>
          {!version.active && (
            <Button
              size="compact-xs"
              variant="subtle"
              aria-label={t('ai.prompts.activateVersion', { version: version.version })}
              onClick={onActivate}
            >
              {t('ai.prompts.activate')}
            </Button>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}

/** The versions of a prompt, newest first: read one, make an earlier one active again. */
function HistoryDialog({ prompt, onClose }: { prompt: PromptSummary; onClose: () => void }) {
  const { t } = useTranslation();
  const versions = usePromptVersions(prompt.key, true);
  const activate = useActivatePromptVersion(prompt.key);
  const [shown, setShown] = useState<number>();
  const [confirm, setConfirm] = useState<number>();
  const text = usePromptVersion(prompt.key, shown);
  const label = t(`ai.prompts.keys.${prompt.key}.label`);

  let list: ReactNode;
  if (versions.data === undefined && !versions.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (versions.data === undefined) {
    list = (
      <Alert color="red" role="alert">
        {errorMessage(versions.error, t)}
      </Alert>
    );
  } else {
    list = (
      <Stack align="flex-start">
        <Table.ScrollContainer minWidth={560} w="100%">
          <Table striped aria-label={t('ai.prompts.historyTable')}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('ai.prompts.version')}</Table.Th>
                <Table.Th>{t('ai.prompts.when')}</Table.Th>
                <Table.Th>{t('ai.prompts.who')}</Table.Th>
                <Table.Th>{t('ai.prompts.characters')}</Table.Th>
                <Table.Th>{t('ai.prompts.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {versions.data.pages
                .flatMap((page) => page.versions)
                .map((version) => (
                  <VersionRow
                    key={version.version}
                    version={version}
                    onShow={() => setShown(version.version)}
                    onActivate={() => setConfirm(version.version)}
                  />
                ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {versions.hasNextPage && (
          <Button
            variant="default"
            loading={versions.isFetchingNextPage}
            onClick={() => void versions.fetchNextPage()}
          >
            {t('ai.more')}
          </Button>
        )}
      </Stack>
    );
  }

  return (
    <Modal opened onClose={onClose} title={t('ai.prompts.historyTitle', { label })} size="xl">
      <Stack>
        {confirm !== undefined && (
          <Alert color="yellow" title={t('ai.prompts.confirmTitle', { version: confirm })}>
            <Stack gap="xs">
              <Text size="sm">{t('ai.prompts.confirmText')}</Text>
              {activate.error && (
                <Text size="sm" c="red" role="alert">
                  {errorMessage(activate.error, t)}
                </Text>
              )}
              <Group gap="xs">
                <Button
                  size="xs"
                  loading={activate.isPending}
                  onClick={() =>
                    activate.mutate(confirm, { onSuccess: () => setConfirm(undefined) })
                  }
                >
                  {t('ai.prompts.confirm')}
                </Button>
                <Button size="xs" variant="default" onClick={() => setConfirm(undefined)}>
                  {t('ai.cancel')}
                </Button>
              </Group>
            </Stack>
          </Alert>
        )}
        {list}
        {shown !== undefined && (
          <Stack gap={4}>
            <Title order={4}>{t('ai.prompts.versionText', { version: shown })}</Title>
            {text.data === undefined ? (
              text.isError ? (
                <Alert color="red" role="alert">
                  {errorMessage(text.error, t)}
                </Alert>
              ) : (
                <Loader size="sm" aria-label={t('app.loading')} />
              )
            ) : (
              <PromptText
                content={text.data.content}
                label={t('ai.prompts.versionText', { version: shown })}
              />
            )}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}

/** One prompt: what it is for, its active version, and the ways to change it. */
function PromptCard({ prompt }: { prompt: PromptSummary }) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<'edit' | 'history'>();
  const label = t(`ai.prompts.keys.${prompt.key}.label`);
  const { active } = prompt;
  return (
    <Paper withBorder p="md" component="section" aria-label={label}>
      <Stack gap="xs">
        <Group justify="space-between" align="flex-start">
          <Stack gap={2}>
            <Title order={3}>{label}</Title>
            <Text size="sm" c="dimmed">
              {t(`ai.prompts.keys.${prompt.key}.hint`)}
            </Text>
          </Stack>
          <Group gap="xs">
            <Button size="xs" onClick={() => setDialog('edit')}>
              {t('ai.prompts.edit')}
            </Button>
            <Button size="xs" variant="default" onClick={() => setDialog('history')}>
              {t('ai.prompts.history', { count: prompt.versions })}
            </Button>
          </Group>
        </Group>
        {active === null ? (
          <Text c="dimmed">{t('ai.prompts.noActive')}</Text>
        ) : (
          <>
            <Text size="xs" c="dimmed">
              {t('ai.prompts.activeLine', {
                version: active.version,
                date: formatDateTime(active.createdAt),
                who: active.createdBy ?? t('ai.prompts.byMigration'),
              })}
            </Text>
            <PromptText content={active.content} label={t('ai.prompts.activeText', { label })} />
          </>
        )}
      </Stack>
      {dialog === 'edit' && <EditDialog prompt={prompt} onClose={() => setDialog(undefined)} />}
      {dialog === 'history' && (
        <HistoryDialog prompt={prompt} onClose={() => setDialog(undefined)} />
      )}
    </Paper>
  );
}

/**
 * The prompts of the AI (spec, sections 4 «Управление» and 9; stage 4, part 5): each part with its
 * active text; an edit is a new version made active at once, the history goes back to an earlier
 * one. The rules of prices, leads and safety are code: no text here can drop them.
 */
export function PromptsTab() {
  const { t } = useTranslation();
  const prompts = usePrompts();
  if (prompts.data === undefined && !prompts.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (prompts.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(prompts.error, t)}
        </Alert>
        <Button onClick={() => void prompts.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  return (
    <Stack>
      <Text c="dimmed">{t('ai.prompts.intro')}</Text>
      {prompts.data.prompts.map((prompt) => (
        <PromptCard key={prompt.key} prompt={prompt} />
      ))}
    </Stack>
  );
}
```

Создайте `apps/admin/src/ai/models-tab.tsx`:

```tsx
import { isSettingKey, SETTING_KEYS, type SettingKey, type SettingView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDecimal } from '../format.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import { formatSettingValue, settingHint, settingLabel } from '../settings/setting-text.js';
import { useSettings } from '../settings/use-settings.js';
import { useModels } from './use-ai.js';

type KnownSetting = SettingView & { key: SettingKey };

/** The settings this tab changes: those of the groups «AI» and «Темп ответа», in their order. */
const AI_SETTINGS = SETTING_KEYS.filter((key) => key.startsWith('ai.') || key.startsWith('pace.'));

const dollars = (value: number): string => `$${formatDecimal(value, 3)}`;

/** The models of the code with their prices; the one in use is marked. */
function Models({ current }: { current: unknown }) {
  const { t } = useTranslation();
  const models = useModels();
  if (models.data === undefined && !models.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (models.data === undefined) {
    return (
      <Alert color="red" role="alert">
        {errorMessage(models.error, t)}
      </Alert>
    );
  }
  return (
    <Table.ScrollContainer minWidth={760}>
      <Table striped aria-label={t('ai.models.table')}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('ai.models.model')}</Table.Th>
            <Table.Th>{t('ai.models.input')}</Table.Th>
            <Table.Th>{t('ai.models.cachedInput')}</Table.Th>
            <Table.Th>{t('ai.models.cacheWrite')}</Table.Th>
            <Table.Th>{t('ai.models.output')}</Table.Th>
            <Table.Th>{t('ai.models.efforts')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {models.data.models.map((model) => (
            <Table.Tr key={model.id}>
              <Table.Td>
                <Group gap={6}>
                  <Text size="sm" fw={600}>
                    {model.name}
                  </Text>
                  {model.id === current && (
                    <Badge size="sm" variant="light" color="green">
                      {t('ai.models.inUse')}
                    </Badge>
                  )}
                  {model.id === models.data.defaultModel && (
                    <Badge size="sm" variant="outline" color="gray">
                      {t('ai.models.default')}
                    </Badge>
                  )}
                </Group>
                <Text size="xs" c="dimmed">
                  {model.id}
                </Text>
              </Table.Td>
              <Table.Td>{dollars(model.prices.input)}</Table.Td>
              <Table.Td>{dollars(model.prices.cachedInput)}</Table.Td>
              <Table.Td>{dollars(model.prices.cacheWrite)}</Table.Td>
              <Table.Td>{dollars(model.prices.output)}</Table.Td>
              <Table.Td>{model.efforts.join(', ')}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

/**
 * The model and the settings of the AI (spec, section 4 «Настройки»: the model is chosen from the
 * list of the code, whose prices the administrator sees; stage 4, part 5): the models with their
 * prices for a million tokens, then the settings of the groups «AI» and «Темп ответа» with the same
 * dialog as in «Настройки», which keep their history there.
 */
export function ModelsTab() {
  const { t } = useTranslation();
  const settings = useSettings();
  const [editing, setEditing] = useState<KnownSetting>();
  const known = (settings.data ?? []).filter(
    (setting): setting is KnownSetting =>
      isSettingKey(setting.key) && AI_SETTINGS.includes(setting.key),
  );
  const model = known.find((setting) => setting.key === 'ai.model')?.value;
  return (
    <Stack>
      <Title order={3}>{t('ai.models.title')}</Title>
      <Text size="sm" c="dimmed">
        {t('ai.models.intro')}
      </Text>
      <Models current={model} />
      <Title order={3}>{t('ai.settings.title')}</Title>
      <Text size="sm" c="dimmed">
        {t('ai.settings.intro')}
      </Text>
      {settings.data === undefined && !settings.isError && (
        <Center py="md">
          <Loader aria-label={t('app.loading')} />
        </Center>
      )}
      {settings.isError && settings.data === undefined && (
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
      )}
      {known.length > 0 && (
        <Table.ScrollContainer minWidth={640}>
          <Table striped aria-label={t('ai.settings.table')}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('settings.setting')}</Table.Th>
                <Table.Th>{t('settings.value')}</Table.Th>
                <Table.Th>{t('settings.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {known.map((setting) => (
                <Table.Tr key={setting.key}>
                  <Table.Td>
                    <Text size="sm">{settingLabel(setting.key, t)}</Text>
                    <Text size="xs" c="dimmed">
                      {settingHint(setting.key, t)}
                    </Text>
                  </Table.Td>
                  <Table.Td>{formatSettingValue(setting.input, setting.value, t)}</Table.Td>
                  <Table.Td>
                    <Button size="xs" variant="subtle" onClick={() => setEditing(setting)}>
                      {t('settings.edit.open')}
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {editing && (
        <EditSettingDialog
          key={editing.key}
          setting={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Stack>
  );
}
```

Создайте `apps/admin/src/ai/usage-tab.tsx`:

```tsx
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Paper,
  Progress,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDay, formatDecimal } from '../format.js';
import { dollars } from './ai-text.js';
import { useAiToday, useUsage } from './use-ai.js';

/** Today against the daily limit, whether the AI answers, and who waits because it does not. */
function Today() {
  const { t } = useTranslation();
  const today = useAiToday(true);
  if (today.data === undefined) {
    return today.isError ? (
      <Alert color="red" role="alert">
        {errorMessage(today.error, t)}
      </Alert>
    ) : (
      <Loader aria-label={t('app.loading')} />
    );
  }
  const { data } = today;
  const share = data.dailyBudgetUsd === 0 ? 100 : (data.spentUsd / data.dailyBudgetUsd) * 100;
  return (
    <Paper withBorder p="md">
      <Stack gap="xs">
        <Group gap="xs">
          <Title order={3}>{t('ai.usage.todayTitle', { date: formatDay(data.date) })}</Title>
          <Badge variant="light" color={data.enabled ? 'green' : 'gray'}>
            {data.enabled ? t('ai.usage.enabled') : t('ai.usage.disabled')}
          </Badge>
        </Group>
        <Text>
          {t('ai.usage.spent', {
            spent: dollars(data.spentUsd),
            budget: dollars(data.dailyBudgetUsd),
          })}
        </Text>
        <Progress
          value={Math.min(100, share)}
          color={data.budgetSpent ? 'red' : 'blue'}
          aria-label={t('ai.usage.budgetBar')}
        />
        <Text size="sm" c="dimmed">
          {t('ai.usage.model', { model: data.model, effort: data.effort })}
        </Text>
        {data.budgetSpent && (
          <Text size="sm" c="red">
            {t('ai.usage.budgetSpent')}
          </Text>
        )}
        {(data.waiting.noKey > 0 || data.waiting.budget > 0) && (
          <Text size="sm">
            {t('ai.usage.waiting', { noKey: data.waiting.noKey, budget: data.waiting.budget })}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

/**
 * What the AI costs (spec, sections 9 «AI» and 15; stage 4, part 5): today against the daily
 * limit, then the last 30 days by day and model — passes, tokens and dollars, by the prices of the
 * models at the time of each pass.
 */
export function UsageTab() {
  const { t } = useTranslation();
  const usage = useUsage();
  let days: ReactNode;
  if (usage.data === undefined && !usage.isError) {
    days = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (usage.data === undefined) {
    days = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(usage.error, t)}
        </Alert>
        <Button onClick={() => void usage.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const { from, to, totalUsd } = usage.data;
    days = (
      <Stack>
        <Text>
          {t('ai.usage.total', {
            from: formatDay(from),
            to: formatDay(to),
            total: dollars(totalUsd),
          })}
        </Text>
        {usage.data.days.length === 0 ? (
          <Text c="dimmed">{t('ai.usage.empty')}</Text>
        ) : (
          <Table.ScrollContainer minWidth={760}>
            <Table striped aria-label={t('ai.usage.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('ai.usage.date')}</Table.Th>
                  <Table.Th>{t('ai.usage.modelColumn')}</Table.Th>
                  <Table.Th>{t('ai.usage.runs')}</Table.Th>
                  <Table.Th>{t('ai.usage.input')}</Table.Th>
                  <Table.Th>{t('ai.usage.cacheRead')}</Table.Th>
                  <Table.Th>{t('ai.usage.cacheWrite')}</Table.Th>
                  <Table.Th>{t('ai.usage.output')}</Table.Th>
                  <Table.Th>{t('ai.usage.cost')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {usage.data.days.map((day) => (
                  <Table.Tr key={`${day.date}-${day.model}`}>
                    <Table.Td>{formatDay(day.date)}</Table.Td>
                    <Table.Td>{day.model}</Table.Td>
                    <Table.Td>{formatDecimal(day.runs, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.inputTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.cacheReadTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.cacheWriteTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.outputTokens, 0)}</Table.Td>
                    <Table.Td>{dollars(day.costUsd)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
    );
  }
  return (
    <Stack>
      <Today />
      <Title order={3}>{t('ai.usage.daysTitle')}</Title>
      {days}
    </Stack>
  );
}
```

Создайте `apps/admin/src/pages/ai-page.tsx`:

```tsx
import { Stack, Tabs, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ModelsTab } from '../ai/models-tab.js';
import { PromptsTab } from '../ai/prompts-tab.js';
import { UsageTab } from '../ai/usage-tab.js';

type Tab = 'prompts' | 'models' | 'usage';
const TABS: readonly Tab[] = ['prompts', 'models', 'usage'];

/**
 * The «AI» section (spec, section 9; stage 4, part 5), administrators only: the prompts with their
 * versions, the model with its prices and the settings of the AI, and what it costs. Loaded on
 * first visit (app.tsx): its code is not in the main bundle; each tab loads its data when opened.
 */
export function AiPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('prompts');
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('ai.title')}</Title>
        <Text c="dimmed">{t('ai.intro')}</Text>
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => setTab(TABS.find((item) => item === value) ?? 'prompts')}
        keepMounted={false}
      >
        <Tabs.List>
          {TABS.map((item) => (
            <Tabs.Tab key={item} value={item}>
              {t(`ai.tabs.${item}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="prompts" pt="md">
          <PromptsTab />
        </Tabs.Panel>
        <Tabs.Panel value="models" pt="md">
          <ModelsTab />
        </Tabs.Panel>
        <Tabs.Panel value="usage" pt="md">
          <UsageTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
```

Создайте `apps/admin/src/alerts/ai-alerts.tsx`:

```tsx
import { Alert, Anchor, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { dollars } from '../ai/ai-text.js';
import { useAiToday } from '../ai/use-ai.js';
import { useCurrentManager } from '../auth/session.js';

/**
 * What an administrator must know when the AI stopped answering on its own (stage 4 plan, sections
 * 3 «Ключ OpenAI» and «Расход»; the carry of part 4): the server has no key of the model, or the
 * daily limit is spent — and how many conversations wait for a manager because of it. Above every
 * page, administrators only; nothing while all is well or while it cannot be read.
 */
export function AiAlerts() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const today = useAiToday(me.data?.role === 'admin' && !me.data.mustChangePassword);
  const data = today.data;
  if (data === undefined) return null;
  const noKey = data.waiting.noKey > 0;
  const budget = data.budgetSpent || data.waiting.budget > 0;
  if (!noKey && !budget) return null;
  return (
    <Stack gap="xs" mb="md">
      {noKey && (
        <Alert color="red" title={t('alerts.ai.noKeyTitle')}>
          <Text size="sm">{t('alerts.ai.noKey', { count: data.waiting.noKey })}</Text>
        </Alert>
      )}
      {budget && (
        <Alert color="orange" title={t('alerts.ai.budgetTitle')}>
          <Text size="sm">
            {t('alerts.ai.budget', {
              spent: dollars(data.spentUsd),
              budget: dollars(data.dailyBudgetUsd),
              count: data.waiting.budget,
            })}
          </Text>
        </Alert>
      )}
      <Anchor component={Link} to="/ai" size="sm">
        {t('alerts.ai.open')}
      </Anchor>
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/app.tsx` целиком на:

```tsx
import '@mantine/core/styles.css';
import { MantineProvider } from '@mantine/core';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { i18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { RequireRole } from './auth/require-role.js';
import { RequireSession } from './auth/require-session.js';
import { AppLayout } from './layout/app-layout.js';
import { lazySection } from './layout/section-boundary.js';
import { ChangePasswordPage } from './pages/change-password-page.js';
import { HomePage } from './pages/home-page.js';
import { LoginPage } from './pages/login-page.js';
import { NotFoundPage } from './pages/not-found-page.js';
import { useCurrentManager } from './auth/session.js';
import { theme } from './theme.js';

/*
 * The sections are loaded when first opened, each a file of its own (stage 2 plan, section 3):
 * the first screen — sign-in, home — does not wait for them, and the bundle stays small as
 * sections are added. AppLayout shows a loader while one arrives, and a message if its file is
 * gone (section-boundary.tsx).
 */
const ManagersPage = lazySection(() =>
  import('./pages/managers-page.js').then((module) => module.ManagersPage),
);
const SettingsPage = lazySection(() =>
  import('./pages/settings-page.js').then((module) => module.SettingsPage),
);
const SuppliersPage = lazySection(() =>
  import('./pages/suppliers-page.js').then((module) => module.SuppliersPage),
);
const SearchPage = lazySection(() =>
  import('./pages/search-page.js').then((module) => module.SearchPage),
);
const ErrorsPage = lazySection(() =>
  import('./pages/errors-page.js').then((module) => module.ErrorsPage),
);
const ChannelsPage = lazySection(() =>
  import('./pages/channels-page.js').then((module) => module.ChannelsPage),
);
const ConversationsPage = lazySection(() =>
  import('./pages/conversations-page.js').then((module) => module.ConversationsPage),
);
const ConversationPage = lazySection(() =>
  import('./pages/conversation-page.js').then((module) => module.ConversationPage),
);
const LeadsPage = lazySection(() =>
  import('./pages/leads-page.js').then((module) => module.LeadsPage),
);
const LeadPage = lazySection(() =>
  import('./pages/lead-page.js').then((module) => module.LeadPage),
);
const AiPage = lazySection(() => import('./pages/ai-page.js').then((module) => module.AiPage));

/**
 * The password form inside the frame when chosen from the menu, alone when it is required. Once a
 * required change is done (the server says so), the manager goes home: decided from the data, so
 * it does not depend on which component is still on screen when the request finishes.
 */
function ChangePasswordRoute() {
  const me = useCurrentManager();
  const [arrivedForced] = useState(() => me.data?.mustChangePassword === true);
  if (me.data?.mustChangePassword) return <ChangePasswordPage />;
  if (arrivedForced) return <Navigate to="/" replace />;
  return <AppLayout />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireSession allowPasswordChangeRequired>
            <ChangePasswordRoute />
          </RequireSession>
        }
      >
        <Route index element={<ChangePasswordPage />} />
      </Route>
      <Route
        element={
          <RequireSession>
            <AppLayout />
          </RequireSession>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="conversations" element={<ConversationsPage />} />
        <Route path="conversations/:id" element={<ConversationPage />} />
        <Route path="leads" element={<LeadsPage />} />
        <Route path="leads/:id" element={<LeadPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route
          path="ai"
          element={
            <RequireRole role="admin">
              <AiPage />
            </RequireRole>
          }
        />
        <Route
          path="managers"
          element={
            <RequireRole role="admin">
              <ManagersPage />
            </RequireRole>
          }
        />
        <Route
          path="suppliers"
          element={
            <RequireRole role="admin">
              <SuppliersPage />
            </RequireRole>
          }
        />
        <Route
          path="settings"
          element={
            <RequireRole role="admin">
              <SettingsPage />
            </RequireRole>
          }
        />
        <Route
          path="channels"
          element={
            <RequireRole role="admin">
              <ChannelsPage />
            </RequireRole>
          }
        />
        <Route
          path="errors"
          element={
            <RequireRole role="admin">
              <ErrorsPage />
            </RequireRole>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export interface AppProps {
  i18n: i18n;
  queryClient: QueryClient;
  /** `test`: Mantine without transitions and portals, so tests see dialogs at once. */
  env?: 'default' | 'test';
}

/** Providers around the routes; the router itself comes from main.tsx (or a test). */
export function App({ i18n, queryClient, env = 'default' }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <MantineProvider theme={theme} env={env}>
          <AppRoutes />
        </MantineProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { AiAlerts } from '../alerts/ai-alerts.js';
import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { useRealtime } from '../realtime/use-realtime.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the alerts of
 * the channels (and of the AI, for an administrator) and the page — or a loader while a section
 * loaded on demand arrives, or a message if it fails — in the middle. It keeps the live updates of the tab open (useRealtime) for a manager
 * who may use the panel, and says when they are lost.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();
  const live = useRealtime(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    { to: '/conversations', label: t('layout.conversations'), end: false },
    { to: '/leads', label: t('layout.leads'), end: false },
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/ai', label: t('layout.ai'), end: false },
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
          { to: '/channels', label: t('layout.channels'), end: false },
          { to: '/errors', label: t('errorLog.menu'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {live === 'offline' && (
              <Badge color="gray" variant="outline">
                {t('realtime.offline')}
              </Badge>
            )}
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <ChannelAlerts />
        <AiAlerts />
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/ai-page.spec.tsx`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  6 passed (6)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  243 passed (243)` и `Tests  2718 passed (2718)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/api/ai.ts apps/admin/src/ai/use-ai.ts apps/admin/src/ai/ai-text.ts apps/admin/src/ai/prompts-tab.tsx apps/admin/src/ai/models-tab.tsx apps/admin/src/ai/usage-tab.tsx apps/admin/src/pages/ai-page.tsx apps/admin/src/alerts/ai-alerts.tsx apps/admin/src/app.tsx apps/admin/src/layout/app-layout.tsx apps/admin/src/pages/ai-page.spec.tsx
git commit -m "feat(admin): the «AI» section: prompts with their versions, the models and settings, the costs; an alert when the AI stopped" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 9: Звук и уведомления о заявке и передаче; сбои AI в «Ошибках»; проверка в браузере

Спецификация, раздел 9: «уведомления менеджерам о новой заявке, передаче диалога и сбое канала — звук и уведомление браузера при открытой вкладке»; переносы этапа 3 (часть 6 и m6) и частей 2–4.

- Живые обновления: `lead.created` и `lead.updated` перечитывают списки заявок и карточку; `conversation.handoff` — диалог и списки; `conversation.updated` — диалог и списки (сегодняшний день AI для оповещения читается раз в 5 минут и после `resync`); после разрыва и `resync` — всё это тоже.
- Звук (`realtime/sound.ts`): две короткие ноты Web Audio (без файла — нечему спорить с политикой содержимого), не чаще раза в 2 с, — о новой заявке и о передаче диалога (кроме передачи из-за заявки: о ней уже сказала заявка), у всех менеджеров (ответ владельца 4), открыта вкладка или нет. Уведомление браузера — как раньше, только пока вкладка в фоне: «Новая заявка» и «Диалог передан менеджеру» с причиной, без имени и текста клиента; щелчок открывает заявку или диалог. Сообщение клиента звука не даёт: сверка может принести много старых сообщений разом (m6 этапа 3), а уведомления о них и так схлопываются по диалогу (`tag`). Переключатель «Звук: вкл./выкл.» в шапке (`aria-pressed`) хранится в этом браузере (`localStorage`); браузер играет звук, когда менеджер уже щёлкнул по админке (его правило): контекст Web Audio создаётся и возобновляется только в первом `pointerdown` или `keydown` (`createChime().unlock`), до этого звука нет, уведомление браузера показывается.
- «Ошибки» → вкладка «AI» (`GET /api/errors/ai`): когда, что не удалось (ход AI с моделью или инструмент), код, ссылка на диалог — имя клиента или «Открыть диалог», никогда номер.
- `e2e`: администратор открывает «Заявки», «AI» (промпты, вторая версия текста после заявки, расход) и вкладку «AI» в «Ошибках» под политикой содержимого сервера — без ошибок в консоли; `e2e-smoke.sh` ждёт 4 сценария.

**Files:**
- Create: `apps/admin/src/realtime/sound.ts`, `apps/admin/src/error-log/ai-failures-tab.tsx`
- Modify: `apps/admin/src/realtime/use-realtime.ts` (весь файл), `apps/admin/src/layout/app-layout.tsx` (весь файл), `apps/admin/src/api/error-log.ts` (весь файл), `apps/admin/src/error-log/use-error-log.ts` (весь файл), `apps/admin/src/pages/errors-page.tsx` (весь файл), `apps/admin/e2e/sign-in.e2e.ts` (весь файл), `scripts/e2e-smoke.sh` (весь файл)
- Test: `apps/admin/src/realtime/realtime-leads.spec.tsx` (новый), `apps/admin/src/pages/errors-ai.spec.tsx` (новый)

**Interfaces:**
- Consumes: `lead.*`, `conversation.handoff` (часть 3), `LEADS_KEY` (задача 7), `AI_TODAY_KEY` (задача 8), `AiFailuresResponseSchema` (задача 4).
- Produces: `createChime`, `soundOn`, `useSoundSetting`, `CHIME_GAP_MS`; `listAiFailures`, `useAiFailures`, `AiFailuresTab`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/realtime/realtime-leads.spec.tsx`:

```tsx
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ID as CONVERSATION_ID, signedIn, STAFF } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';

/** A WebSocket the test drives: it opens and delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

/** A notification of the browser, allowed. */
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static shown: { title: string; body: string | undefined }[] = [];
  onclick: (() => void) | null = null;

  constructor(title: string, options?: NotificationOptions) {
    FakeNotification.shown.push({ title, body: options?.body });
  }

  close(): void {}
}

/** Web Audio, counting the notes it is asked to play. */
class FakeAudioContext {
  static notes = 0;
  readonly currentTime = 0;
  readonly destination = {};
  resume(): Promise<void> {
    return Promise.resolve();
  }
  createOscillator() {
    return {
      frequency: { value: 0 },
      connect: (node: unknown) => node,
      start: () => {
        FakeAudioContext.notes += 1;
      },
      stop: () => undefined,
    };
  }
  createGain() {
    return {
      gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
      connect: (node: unknown) => node,
    };
  }
}

const latest = () => FakeSocket.instances.at(-1)!;

/** The tab is in the background: the notifications of the browser are for it. */
function hidden(value: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (value ? 'hidden' : 'visible'),
  });
}

/** The leads and the handovers in the live updates (stage 4, part 5). */
describe('the live updates of the leads and of the handovers', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    FakeNotification.shown = [];
    FakeAudioContext.notes = 0;
    localStorage.clear();
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('Notification', FakeNotification);
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    hidden(false);
  });

  it('chimes and tells a tab in the background of a new lead and of a conversation handed over', async () => {
    signedIn(STAFF);
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);
    // A browser lets a page sound only after a click or a key press in it.
    fireEvent.keyDown(document.body, { key: 'Shift' });

    latest().deliver({ type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION_ID });
    latest().deliver({
      type: 'conversation.handoff',
      conversationId: CONVERSATION_ID,
      reason: 'lead',
    });
    latest().deliver({
      type: 'conversation.handoff',
      conversationId: CONVERSATION_ID,
      reason: 'ai_failed',
    });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'Новая заявка', body: 'Откройте раздел «Заявки».' },
        { title: 'Диалог передан менеджеру', body: 'AI не смог ответить — ответьте клиенту.' },
      ]),
    );
    // Two notes of one chime: the handover came within the same two seconds.
    expect(FakeAudioContext.notes).toBe(2);
  });

  it('makes no sound before the manager clicked or pressed a key in the panel', async () => {
    signedIn(STAFF);
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);

    latest().deliver({ type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION_ID });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'Новая заявка', body: 'Откройте раздел «Заявки».' },
      ]),
    );
    expect(FakeAudioContext.notes).toBe(0);
  });

  it('keeps quiet once the sound is off, and the switch remembers it', async () => {
    signedIn(STAFF);
    const { user } = renderApp('/');
    const toggle = await screen.findByRole('button', { name: 'Звук: вкл.' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();

    await user.click(toggle);
    latest().deliver({ type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION_ID });

    expect(await screen.findByRole('button', { name: 'Звук: выкл.' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(localStorage.getItem('amin.sound')).toBe('off');
    expect(FakeAudioContext.notes).toBe(0);
  });

  it('reads the leads again when one is made or changed', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/leads', { status: 200, body: { leads: [], nextBefore: null } });
    renderApp('/leads');
    await screen.findByText('Заявок пока нет.');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const lists = () => api.calls().filter((call) => call.route === 'GET /api/leads').length;
    const before = lists();

    latest().deliver({ type: 'lead.updated', leadId: LEAD, conversationId: CONVERSATION_ID });

    await waitFor(() => expect(lists()).toBe(before + 1));
  });
});
```

Создайте `apps/admin/src/pages/errors-ai.spec.tsx`:

```tsx
import type { AiFailure } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, CURSOR, ID, signedIn } from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const failure = (overrides: Partial<AiFailure> = {}): AiFailure => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
  kind: 'run',
  conversationId: ID,
  customerName: 'Айгуль',
  model: 'gpt-6-luna',
  tool: null,
  code: 'model_unavailable',
  occurredAt: AT,
  ...overrides,
});

/** The failures of the AI in the «Ошибки» section (stage 4, part 5). */
describe('the failures of the AI in the «Ошибки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the failed passes and the errors of the tools, newest first, page by page', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/errors/summary', {
      status: 200,
      body: { suppliers: [], jobs: { total: 0, sources: [] } },
    });
    api.on('GET', '/errors/ai', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('before') === CURSOR
          ? {
              failures: [
                failure({
                  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
                  kind: 'tool',
                  model: null,
                  tool: 'search_tours',
                  code: 'supplier_unavailable',
                  customerName: null,
                }),
              ],
              nextBefore: null,
            }
          : { failures: [failure()], nextBefore: CURSOR },
    }));
    const { user } = renderApp('/errors');

    await user.click(await screen.findByRole('tab', { name: 'AI' }));

    const table = await screen.findByRole('table', { name: 'Сбои AI' });
    const run = within(table).getByRole('row', { name: /model_unavailable/ });
    expect(within(run).getByText('Ход AI, модель gpt-6-luna')).toBeInTheDocument();
    expect(within(run).getByRole('link', { name: 'Айгуль' })).toHaveAttribute(
      'href',
      `/conversations/${ID}`,
    );
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    const tool = await within(table).findByRole('row', { name: /supplier_unavailable/ });
    expect(within(tool).getByText('Инструмент search_tours')).toBeInTheDocument();
    expect(within(tool).getByRole('link', { name: 'Открыть диалог' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/realtime/realtime-leads.spec.tsx apps/admin/src/pages/errors-ai.spec.tsx`

Expected: FAIL. `realtime-leads.spec.tsx` — `AssertionError: expected [] to deeply equal [ …(2) ]` (уведомлений нет), `Unable to find role="button" and name "Звук: вкл."`, `AssertionError: expected 1 to be 2` (заявки не перечитываются); `errors-ai.spec.tsx` — `Unable to find role="tab" and name "AI"`; `Test Files  2 failed (2)`, `Tests  5 failed (5)`; `makes no sound before the manager clicked…` — `AssertionError: expected 2 to be 0` (звук играл без щелчка).

- [ ] **Step 3: Написать реализацию**

Создайте `apps/admin/src/realtime/sound.ts`:

```ts
import { useState } from 'react';

/** Where a browser keeps whether the sound of the panel is on: every tab of it the same. */
const STORAGE_KEY = 'amin.sound';
/** Two chimes closer than this make one: a lead and its handoff, a burst after a reconnection. */
export const CHIME_GAP_MS = 2_000;

/** Whether the sound is on in this browser; on until a manager turns it off. */
export function soundOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    // Storage refused (a private window in some browsers): the sound stays on.
    return true;
  }
}

function saveSoundOn(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Not kept: it holds for this page only.
  }
}

/** The switch of the sound in the frame: its state, and the way to change it. */
export function useSoundSetting() {
  const [on, setOn] = useState(soundOn);
  const toggle = () => {
    saveSoundOn(!on);
    setOn(!on);
  };
  return { on, toggle };
}

/**
 * The chime of the panel (spec, section 9: a sound and a notification of the browser of a new
 * lead and of a conversation handed over; stage 4, part 5): two short notes the browser makes
 * itself — no file to load, nothing the server's content policy would refuse. A browser lets a
 * page start its sound only from a click or a key press in it: `unlock` is called from one, and
 * until then `play` is silent. One per CHIME_GAP_MS at most; nothing while the sound is off or the
 * browser has no Web Audio.
 */
export function createChime(): { play: () => void; unlock: () => void } {
  let context: AudioContext | undefined;
  let lastAt = Number.NEGATIVE_INFINITY;
  return {
    unlock: () => {
      if (context !== undefined || typeof AudioContext === 'undefined') return;
      try {
        context = new AudioContext();
        void context.resume().catch(() => undefined);
      } catch {
        // A browser without sound right now: the notifications still tell.
        context = undefined;
      }
    },
    play: () => {
      const now = performance.now();
      if (!soundOn() || context === undefined || now - lastAt < CHIME_GAP_MS) return;
      lastAt = now;
      try {
        // A browser may suspend it in a tab long in the background; the click came before.
        if (context.state === 'suspended') void context.resume().catch(() => undefined);
        const start = context.currentTime;
        for (const [index, frequency] of [880, 1320].entries()) {
          const at = start + index * 0.15;
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
          oscillator.connect(gain).connect(context.destination);
          oscillator.start(at);
          oscillator.stop(at + 0.32);
        }
      } catch {
        // A browser without sound right now: the notification still tells.
      }
    },
  };
}
```

Замените содержимое `apps/admin/src/realtime/use-realtime.ts` целиком на:

```ts
import type { RealtimeEvent } from '@amin/contracts';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { AI_TODAY_KEY } from '../ai/use-ai.js';
import { ALERTS_KEY } from '../alerts/use-alerts.js';
import { CURRENT_MANAGER_KEY } from '../auth/session.js';
import {
  CONVERSATIONS_KEY,
  conversationKey,
  conversationListsKey,
  messagesKey,
} from '../conversations/use-conversations.js';
import { LEADS_KEY, leadKey, leadListsKey } from '../leads/use-leads.js';
import { showNotification } from './notifications.js';
import { connectRealtime, type RealtimeStatus } from './realtime-connection.js';
import { createChime } from './sound.js';

/** Everything the live updates keep fresh loads again: after a gap nobody knows what changed. */
function refreshAll(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  void client.invalidateQueries({ queryKey: ALERTS_KEY });
  void client.invalidateQueries({ queryKey: LEADS_KEY });
  void client.invalidateQueries({ queryKey: AI_TODAY_KEY });
}

/** Events of one moment are read as one: a burst asks each list once, and cancels nothing. */
const BATCH_MS = 200;

function batcher(client: QueryClient) {
  const keys = new Map<string, readonly unknown[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    const all = [...keys.values()];
    keys.clear();
    for (const queryKey of all) void client.invalidateQueries({ queryKey });
  };
  return {
    add: (queryKey: readonly unknown[]) => {
      keys.set(JSON.stringify(queryKey), queryKey);
      timer ??= setTimeout(flush, BATCH_MS);
    },
    stop: () => clearTimeout(timer),
  };
}

/** What an event makes the panel read again: only the data it names. */
function apply(add: (queryKey: readonly unknown[]) => void, event: RealtimeEvent): void {
  switch (event.type) {
    case 'conversation.updated':
      add(conversationListsKey());
      add(conversationKey(event.conversationId));
      // The alert of an administrator about the AI (AI_TODAY_KEY) is not read on every message:
      // it is read every few minutes and after a gap (`resync`).
      return;
    case 'conversation.handoff':
      add(conversationListsKey());
      add(conversationKey(event.conversationId));
      return;
    case 'lead.created':
    case 'lead.updated':
      add(leadListsKey());
      add(leadKey(event.leadId));
      return;
    case 'message.created':
    case 'message.updated':
    case 'message.status':
      add(messagesKey(event.conversationId));
      return;
    case 'channel.status':
      add(ALERTS_KEY);
      return;
    case 'resync':
      add(CONVERSATIONS_KEY);
      add(ALERTS_KEY);
      add(LEADS_KEY);
      add(AI_TODAY_KEY);
  }
}

/** What a manager is told of an event, with a sound: a new lead, a conversation handed over. */
function noticeOf(
  event: RealtimeEvent,
  t: TFunction,
): { title: string; body: string; tag: string; to: string } | undefined {
  if (event.type === 'lead.created') {
    return {
      title: t('realtime.lead.title'),
      body: t('realtime.lead.body'),
      tag: `lead-${event.leadId}`,
      to: `/leads/${event.leadId}`,
    };
  }
  // A lead hands its conversation over too: its own notice says it already.
  if (event.type === 'conversation.handoff' && event.reason !== 'lead') {
    return {
      title: t('realtime.handoff.title'),
      body: t(`realtime.handoff.bodies.${event.reason}`),
      tag: `conversation-${event.conversationId}`,
      to: `/conversations/${event.conversationId}`,
    };
  }
  return undefined;
}

/**
 * The live updates of the panel (stage 3, part 6), while `enabled` (a signed-in manager who need
 * not change the password first): one WebSocket for the tab. An event makes the panel read again
 * what it names — the server sends ids only, the data comes through the API as always. After the
 * connection was lost and came back, and on `resync`, everything is read again. A new message of a
 * customer is told by a notification of the browser while the tab is hidden; a new lead and a
 * conversation the AI handed over (stage 4, part 5) by a chime as well, the tab hidden or not —
 * once the manager has clicked or pressed a key in the panel — every manager gets them (the
 * owner's answer 4). A message alone makes no sound: the reconcile may bring many old ones at once
 * (stage 3, m6). The server ending the
 * connection for good (the session is over) makes the panel ask who is signed in. Returns the state
 * of the connection, for the frame to show.
 */
export function useRealtime(enabled: boolean): RealtimeStatus {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  // Read when an event comes, not when the connection opens: a navigation changes them, and must
  // not open the connection again.
  const latest = useRef({ navigate, t });
  useEffect(() => {
    latest.current = { navigate, t };
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const batch = batcher(client);
    const chime = createChime();
    // The first click or key press in the panel lets it sound (the browser's rule).
    window.addEventListener('pointerdown', chime.unlock, { once: true });
    window.addEventListener('keydown', chime.unlock, { once: true });
    const close = connectRealtime({
      onEvent: (event) => {
        apply(batch.add, event);
        const { navigate: go, t: text } = latest.current;
        if (event.type === 'message.created' && event.author === 'customer') {
          showNotification(text('realtime.newMessage.title'), {
            body: text('realtime.newMessage.body'),
            tag: `conversation-${event.conversationId}`,
            onClick: () => void go(`/conversations/${event.conversationId}`),
          });
        }
        const notice = noticeOf(event, text);
        if (notice !== undefined) {
          chime.play();
          showNotification(notice.title, {
            body: notice.body,
            tag: notice.tag,
            onClick: () => void go(notice.to),
          });
        }
      },
      onOpen: (again) => {
        if (again) refreshAll(client);
      },
      onStatus: setStatus,
      onEnded: () => {
        void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      },
      onRetrying: () => {
        void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      },
    });
    return () => {
      close();
      batch.stop();
      window.removeEventListener('pointerdown', chime.unlock);
      window.removeEventListener('keydown', chime.unlock);
    };
  }, [enabled, client]);

  return status;
}
```

Замените содержимое `apps/admin/src/layout/app-layout.tsx` целиком на:

```tsx
import {
  Alert,
  AppShell,
  Badge,
  Burger,
  Button,
  Center,
  Group,
  Loader,
  NavLink,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink as RouterNavLink, Outlet } from 'react-router';
import { AiAlerts } from '../alerts/ai-alerts.js';
import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { useCurrentManager, useLogout } from '../auth/session.js';
import { useSoundSetting } from '../realtime/sound.js';
import { useRealtime } from '../realtime/use-realtime.js';
import { SectionBoundary } from './section-boundary.js';

/**
 * The frame of every signed-in page: name and sign-out on top, the menu on the left, the alerts of
 * the channels (and of the AI, for an administrator) and the page — or a loader while a section
 * loaded on demand arrives, or a message if it fails — in the middle. It keeps the live updates of the tab open (useRealtime) for a manager
 * who may use the panel, and says when they are lost; the switch of its chime is in the header.
 */
export function AppLayout() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const logout = useLogout();
  const [opened, { toggle, close }] = useDisclosure();
  const sound = useSoundSetting();
  const live = useRealtime(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );

  const onLogout = () => {
    logout.mutate();
  };

  const items = [
    { to: '/', label: t('layout.home'), end: true },
    { to: '/conversations', label: t('layout.conversations'), end: false },
    { to: '/leads', label: t('layout.leads'), end: false },
    { to: '/search', label: t('layout.search'), end: false },
    ...(me.data?.role === 'admin'
      ? [
          { to: '/ai', label: t('layout.ai'), end: false },
          { to: '/managers', label: t('layout.managers'), end: false },
          { to: '/suppliers', label: t('layout.suppliers'), end: false },
          { to: '/settings', label: t('layout.settings'), end: false },
          { to: '/channels', label: t('layout.channels'), end: false },
          { to: '/errors', label: t('errorLog.menu'), end: false },
        ]
      : []),
    { to: '/change-password', label: t('layout.changePassword'), end: false },
  ];

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="sm"
              size="sm"
              aria-label={t('layout.menu')}
            />
            <Title order={3}>{t('app.name')}</Title>
          </Group>
          <Group>
            {live === 'offline' && (
              <Badge color="gray" variant="outline">
                {t('realtime.offline')}
              </Badge>
            )}
            <Button
              variant="subtle"
              size="xs"
              aria-pressed={sound.on}
              title={t('layout.soundHint')}
              onClick={sound.toggle}
            >
              {sound.on ? t('layout.soundOn') : t('layout.soundOff')}
            </Button>
            {me.data && (
              <>
                <Text>{me.data.name}</Text>
                <Badge variant="light">{t(`roles.${me.data.role}`)}</Badge>
              </>
            )}
            <Button variant="default" onClick={onLogout} loading={logout.isPending}>
              {t('layout.logout')}
            </Button>
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs" aria-label={t('layout.menu')}>
        {items.map((item) => (
          <NavLink
            key={item.to}
            component={RouterNavLink}
            to={item.to}
            end={item.end}
            label={item.label}
            onClick={close}
          />
        ))}
      </AppShell.Navbar>
      <AppShell.Main>
        <ChannelAlerts />
        <AiAlerts />
        {logout.isError && (
          <Alert color="red" role="alert" mb="md">
            {t('layout.logoutFailed')}
          </Alert>
        )}
        {/*
          A section loaded on demand (app.tsx) shows the loader while its file arrives; a section
          that fails — its file gone after a deploy, or an error — a message in its place.
        */}
        <Suspense
          fallback={
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          }
        >
          <SectionBoundary>
            <Outlet />
          </SectionBoundary>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
```

Замените содержимое `apps/admin/src/api/error-log.ts` целиком на:

```ts
import {
  type AiFailuresResponse,
  AiFailuresResponseSchema,
  type DeadLetterJobsResponse,
  DeadLetterJobsResponseSchema,
  type DeleteDeadLetterJobResponse,
  DeleteDeadLetterJobResponseSchema,
  type DeliveryFailuresResponse,
  DeliveryFailuresResponseSchema,
  type ErrorLogSummary,
  ErrorLogSummarySchema,
  type LoggedSupplierErrorCode,
  type RedriveResponse,
  RedriveResponseSchema,
  type SupplierErrorsResponse,
  SupplierErrorsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export interface SupplierErrorsFilter {
  supplierId?: string;
  code?: LoggedSupplierErrorCode;
}

export interface DeadLetterJobsFilter {
  source?: string;
}

/** `?a=1&b=2` of the values that are set; empty when none is. */
function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function getErrorLogSummary(signal?: AbortSignal): Promise<ErrorLogSummary> {
  return apiRequest('/errors/summary', { schema: ErrorLogSummarySchema, signal });
}

/** A page of the failed requests, newest first; `before`: the `nextBefore` of the previous page. */
export function listSupplierErrors(
  filter: SupplierErrorsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<SupplierErrorsResponse> {
  return apiRequest(`/errors/suppliers${queryString({ ...filter, before })}`, {
    schema: SupplierErrorsResponseSchema,
    signal,
  });
}

/** A page of the jobs that failed for good, newest first. */
export function listDeadLetterJobs(
  filter: DeadLetterJobsFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<DeadLetterJobsResponse> {
  return apiRequest(`/errors/jobs${queryString({ ...filter, before })}`, {
    schema: DeadLetterJobsResponseSchema,
    signal,
  });
}

/** A page of the messages that did not go out, newest first. */
export function listDeliveryFailures(
  before: string | undefined,
  signal?: AbortSignal,
): Promise<DeliveryFailuresResponse> {
  return apiRequest(`/errors/deliveries${queryString({ before })}`, {
    schema: DeliveryFailuresResponseSchema,
    signal,
  });
}

/** A page of the failures of the AI, newest first. */
export function listAiFailures(
  before: string | undefined,
  signal?: AbortSignal,
): Promise<AiFailuresResponse> {
  return apiRequest(`/errors/ai${queryString({ before })}`, {
    schema: AiFailuresResponseSchema,
    signal,
  });
}

export function redriveJob(id: string): Promise<RedriveResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}/redrive`, {
    method: 'POST',
    schema: RedriveResponseSchema,
  });
}

export function deleteJob(id: string): Promise<DeleteDeadLetterJobResponse> {
  return apiRequest(`/errors/jobs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: DeleteDeadLetterJobResponseSchema,
  });
}
```

Замените содержимое `apps/admin/src/error-log/use-error-log.ts` целиком на:

```ts
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type DeadLetterJobsFilter,
  deleteJob,
  getErrorLogSummary,
  listAiFailures,
  listDeadLetterJobs,
  listDeliveryFailures,
  listSupplierErrors,
  redriveJob,
  type SupplierErrorsFilter,
} from '../api/error-log.js';

/** Cache key of everything in the «Ошибки» section: an action refreshes all of it. */
export const ERROR_LOG_KEY = ['errors'] as const;

export function useErrorLogSummary() {
  return useQuery({
    queryKey: [...ERROR_LOG_KEY, 'summary'],
    queryFn: ({ signal }) => getErrorLogSummary(signal),
  });
}

/** The failed requests of the filter, page by page, newest first. */
export function useSupplierErrors(filter: SupplierErrorsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'suppliers', filter],
    queryFn: ({ pageParam, signal }) => listSupplierErrors(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The jobs that failed for good, of the filter, page by page, newest first. */
export function useDeadLetterJobs(filter: DeadLetterJobsFilter) {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'jobs', filter],
    queryFn: ({ pageParam, signal }) => listDeadLetterJobs(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The messages that did not go out, page by page, newest first. */
export function useDeliveryFailures() {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'deliveries'],
    queryFn: ({ pageParam, signal }) => listDeliveryFailures(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The failed passes of the AI and the errors of its tools, page by page, newest first. */
export function useAiFailures() {
  return useInfiniteQuery({
    queryKey: [...ERROR_LOG_KEY, 'ai'],
    queryFn: ({ pageParam, signal }) => listAiFailures(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** After an action the server decides what is left: the lists and counts load again. */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: ERROR_LOG_KEY });
  };
}

export function useRedriveJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => redriveJob(id), onSuccess: refresh });
}

export function useDeleteJob() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => deleteJob(id), onSuccess: refresh });
}
```

Создайте `apps/admin/src/error-log/ai-failures-tab.tsx`:

```tsx
import type { AiFailure } from '@amin/contracts';
import { Alert, Anchor, Badge, Button, Center, Loader, Stack, Table, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { useAiFailures } from './use-error-log.js';

/** What failed: the pass of a turn with its model, or a tool by its name. */
function whatFailed(failure: AiFailure, t: TFunction): string {
  return failure.kind === 'run'
    ? t('errorLog.ai.run', { model: failure.model ?? '—' })
    : t('errorLog.ai.tool', { tool: failure.tool ?? '—' });
}

/**
 * The failures of the AI (stage 4, part 5), newest first: the passes of turns that failed (the
 * model did not answer, its answer was cut, our code failed) and the calls of tools that ended
 * with an error (a supplier did not answer, a wrong argument). The code says what happened; the
 * conversation, a click away, shows what the customer saw. The customer is named by the name they
 * gave, never by their number.
 */
export function AiFailuresTab() {
  const { t } = useTranslation();
  const failures = useAiFailures();

  let list: ReactNode;
  if (failures.data === undefined && !failures.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (failures.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(failures.error, t)}
        </Alert>
        <Button onClick={() => void failures.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = failures.data.pages.flatMap((page) => page.failures);
    list =
      entries.length === 0 ? (
        <Text c="dimmed">{t('errorLog.ai.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={720} w="100%">
            <Table striped aria-label={t('errorLog.ai.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('errorLog.ai.when')}</Table.Th>
                  <Table.Th>{t('errorLog.ai.what')}</Table.Th>
                  <Table.Th>{t('errorLog.ai.code')}</Table.Th>
                  <Table.Th>{t('errorLog.ai.conversation')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((failure) => (
                  <Table.Tr key={failure.id}>
                    <Table.Td>{formatDateTime(failure.occurredAt)}</Table.Td>
                    <Table.Td>{whatFailed(failure, t)}</Table.Td>
                    <Table.Td>
                      <Badge variant="light" color="red" style={{ textTransform: 'none' }}>
                        {failure.code}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Anchor component={Link} to={`/conversations/${failure.conversationId}`}>
                        {failure.customerName ?? t('errorLog.ai.openConversation')}
                      </Anchor>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {failures.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(failures.error, t)}
            </Alert>
          )}
          {failures.hasNextPage && (
            <Button
              variant="default"
              loading={failures.isFetchingNextPage}
              onClick={() => void failures.fetchNextPage()}
            >
              {t('errorLog.ai.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Text c="dimmed">{t('errorLog.ai.intro')}</Text>
      {list}
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/pages/errors-page.tsx` целиком на:

```tsx
import { Alert, Badge, Button, Center, Loader, Stack, Tabs, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { AiFailuresTab } from '../error-log/ai-failures-tab.js';
import { DeadLetterTab } from '../error-log/dead-letter-tab.js';
import { DeliveryFailuresTab } from '../error-log/delivery-failures-tab.js';
import { SupplierErrorsTab } from '../error-log/supplier-errors-tab.js';
import { useErrorLogSummary } from '../error-log/use-error-log.js';

type Tab = 'suppliers' | 'jobs' | 'deliveries' | 'ai';
const TABS: readonly Tab[] = ['suppliers', 'jobs', 'deliveries', 'ai'];

/**
 * The «Ошибки» section: failed requests to suppliers, jobs that failed for good, messages that did
 * not go out and failures of the AI (stage 4, part 5), a tab each. Loaded on first visit (app.tsx):
 * its code is not in the main bundle.
 */
export function ErrorsPage() {
  const { t } = useTranslation();
  const summary = useErrorLogSummary();
  const [tab, setTab] = useState<Tab>('suppliers');

  // Only a summary that never loaded blocks the page: a failed background refresh keeps it.
  if (summary.data === undefined && !summary.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (summary.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(summary.error, t)}
        </Alert>
        <Button onClick={() => void summary.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const lastDay = summary.data.suppliers.reduce((sum, supplier) => sum + supplier.lastDay, 0);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('errorLog.title')}</Title>
        <Text c="dimmed">{t('errorLog.intro')}</Text>
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => setTab(TABS.find((tab) => tab === value) ?? 'suppliers')}
        // Each list loads when its tab is opened, not both at once.
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab
            value="suppliers"
            rightSection={
              lastDay > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {lastDay}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.suppliers')}
          </Tabs.Tab>
          <Tabs.Tab
            value="jobs"
            rightSection={
              summary.data.jobs.total > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {summary.data.jobs.total}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.jobs')}
          </Tabs.Tab>
          <Tabs.Tab value="deliveries">{t('errorLog.tabs.deliveries')}</Tabs.Tab>
          <Tabs.Tab value="ai">{t('errorLog.tabs.ai')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="suppliers" pt="md">
          <SupplierErrorsTab suppliers={summary.data.suppliers} />
        </Tabs.Panel>
        <Tabs.Panel value="jobs" pt="md">
          <DeadLetterTab sources={summary.data.jobs.sources} />
        </Tabs.Panel>
        <Tabs.Panel value="deliveries" pt="md">
          <DeliveryFailuresTab />
        </Tabs.Panel>
        <Tabs.Panel value="ai" pt="md">
          <AiFailuresTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
```

Замените содержимое `apps/admin/e2e/sign-in.e2e.ts` целиком на:

```ts
import { expect, test } from '@playwright/test';

const email = process.env.E2E_EMAIL ?? '';
const issuedPassword = process.env.E2E_PASSWORD ?? '';
const chosenPassword = 'chosen in the browser 1';

// The second scenario signs in with the password the first one chose.
test.describe.configure({ mode: 'serial' });

test('a new administrator signs in, replaces the issued password and signs out', async ({
  page,
}) => {
  test.skip(email === '' || issuedPassword === '', 'E2E_EMAIL and E2E_PASSWORD are not set');
  // The page runs under the server's content security policy: anything it blocks shows up here.
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  // A blocked eval that the page catches leaves no console message, only this event.
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();

  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(issuedPassword);
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page.getByText('Пароль выдан администратором', { exact: false })).toBeVisible();
  await page.getByLabel(/^Текущий пароль/).fill(issuedPassword);
  await page.getByLabel(/^Новый пароль(?! ещё)/).fill(chosenPassword);
  await page.getByLabel(/^Новый пароль ещё раз/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Сменить пароль' }).click();

  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
  // A reload keeps the session: the cookie, not the page, holds it.
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();

  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
  // Expected 401s of GET /api/auth/me (signed out) are logged by Chrome as failed resources.
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});

test('an administrator opens an account; the manager has no managers section and is signed out when switched off', async ({
  page,
  browser,
}) => {
  test.skip(email === '' || issuedPassword === '', 'E2E_EMAIL and E2E_PASSWORD are not set');
  const managerEmail = `e2e-${Date.now()}@example.com`;

  await page.goto('/login');
  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.getByRole('link', { name: 'Менеджеры' }).click();
  await page.getByRole('button', { name: 'Добавить менеджера' }).click();
  const create = page.getByRole('dialog', { name: 'Новый менеджер' });
  await create.getByLabel(/^Почта/).fill(managerEmail);
  await create.getByLabel(/^Имя/).fill('Менеджер из браузера');
  await create.getByRole('button', { name: 'Добавить' }).click();
  const issued = page.getByRole('dialog', { name: 'Пароль выдан' });
  const managerPassword = await issued.getByLabel('Выданный пароль').inputValue();
  expect(managerPassword.length).toBeGreaterThanOrEqual(12);
  await issued.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('row', { name: /Менеджер из браузера/ })).toBeVisible();

  // The manager signs in in a browser of their own.
  const managerContext = await browser.newContext();
  try {
    const manager = await managerContext.newPage();
    await manager.goto('/login');
    await manager.getByLabel(/^Почта/).fill(managerEmail);
    await manager.getByLabel(/^Пароль/).fill(managerPassword);
    await manager.getByRole('button', { name: 'Войти' }).click();
    await manager.getByLabel(/^Текущий пароль/).fill(managerPassword);
    await manager.getByLabel(/^Новый пароль(?! ещё)/).fill(chosenPassword);
    await manager.getByLabel(/^Новый пароль ещё раз/).fill(chosenPassword);
    await manager.getByRole('button', { name: 'Сменить пароль' }).click();
    await expect(manager.getByRole('heading', { name: /^Здравствуйте,/ })).toBeVisible();
    await expect(manager.getByRole('link', { name: 'Менеджеры' })).toHaveCount(0);
    await manager.goto('/managers');
    await expect(manager.getByRole('heading', { name: 'Нет доступа' })).toBeVisible();

    // The administrator switches the account off: the manager's open session ends at once.
    const row = page.getByRole('row', { name: /Менеджер из браузера/ });
    await row.getByRole('button', { name: 'Отключить' }).click();
    await page
      .getByRole('dialog', { name: 'Отключить учётную запись' })
      .getByRole('button', { name: 'Отключить' })
      .click();
    await expect(row.getByText('Отключён')).toBeVisible();
    await manager.reload();
    await expect(manager.getByRole('heading', { name: 'Вход в админку' })).toBeVisible();
  } finally {
    await managerContext.close();
  }
});

test('an administrator opens the sections of stage 4: the leads, the AI and its failures', async ({
  page,
}) => {
  test.skip(email === '' || issuedPassword === '', 'E2E_EMAIL and E2E_PASSWORD are not set');
  // Each section is a file of its own, loaded on first visit under the content security policy.
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });

  await page.goto('/login');
  await page.getByLabel(/^Почта/).fill(email);
  await page.getByLabel(/^Пароль/).fill(chosenPassword);
  await page.getByRole('button', { name: 'Войти' }).click();

  await page.getByRole('link', { name: 'Заявки' }).click();
  await expect(page.getByRole('heading', { name: 'Заявки' })).toBeVisible();
  await expect(page.getByText('Заявок пока нет.')).toBeVisible();

  await page.getByRole('link', { name: 'AI', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Роль и тон' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'После заявки' })).toContainText('reply_promise');
  await page.getByRole('tab', { name: 'Расход' }).click();
  await expect(page.getByText('Потрачено $0 из $5')).toBeVisible();

  await page.getByRole('link', { name: 'Ошибки' }).click();
  await page.getByRole('tab', { name: 'AI' }).click();
  await expect(page.getByText('Сбоев AI нет.')).toBeVisible();
  expect(consoleErrors.filter((text) => !text.includes('status of 401'))).toEqual([]);
});

test('an unknown API path answers JSON, not the page', async ({ request }) => {
  const res = await request.get('/api/no-such-route');

  expect(res.status()).toBe(404);
  expect(res.headers()['content-type']).toContain('application/json');
  expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' });
});
```

Замените содержимое `scripts/e2e-smoke.sh` целиком на:

```bash
#!/usr/bin/env bash
# The built server in a real browser: a fresh database, migrations, a first administrator, the
# built web process on port 3100, then `pnpm e2e` (Playwright in Google Chrome). Prints one line
# per check; CI runs it after `pnpm check`, a developer runs it from the repository root.
#
#   TEST_DATABASE_ADMIN_URL  maintenance database of the PostgreSQL server
#                            (default: the development server of `pnpm db:up`)
set -uo pipefail
ADMIN_URL=${TEST_DATABASE_ADMIN_URL:-postgres://amin:amin@127.0.0.1:55432/postgres}
NODE=$PWD/node_modules/node/bin/node
[ -x "$NODE" ] || NODE=node

# Waits up to 20 s for a condition, then reports and moves on instead of hanging.
wait_for() { for _ in $(seq 1 100); do eval "$1" && return 0; sleep 0.2; done; echo "timed out: $1"; return 1; }

# A database of its own, named like the test databases: the stale-database cleanup removes it.
# Checked first: an error about a malformed URL would print the URL, password included.
"$NODE" -e "process.exit(URL.canParse(process.argv[1]) ? 0 : 1)" "$ADMIN_URL" ||
  { echo "TEST_DATABASE_ADMIN_URL is not a valid URL" >&2; exit 1; }
SMOKE_DB="amin_test_$(date +%s)000_$(openssl rand -hex 3)"
(cd apps/api && "$NODE" --input-type=module -e "
  import pg from 'pg';
  const client = new pg.Client({ connectionString: process.argv[1] });
  await client.connect();
  await client.query('CREATE DATABASE \"' + process.argv[2] + '\"');
  await client.end();
" "$ADMIN_URL" "$SMOKE_DB")
DATABASE_URL=$(cd apps/api && "$NODE" -e "const u = new URL(process.argv[1]); u.pathname = '/' + process.argv[2]; console.log(u.href)" "$ADMIN_URL" "$SMOKE_DB")
export DATABASE_URL

MIGRATE=$(pnpm --filter @amin/api migrate 2>&1 | grep -o '"applied":[0-9]*')
echo "migrate: $MIGRATE"
EMAIL="smoke-$(date +%s)@example.com"
CREATED=$(pnpm --filter @amin/api create-admin --email "$EMAIL" --name "Smoke Admin" 2>&1)
PASSWORD=$(printf '%s\n' "$CREATED" | sed -n 's/^Password (shown once, must be changed at first login): //p')
# Without a password both browser scenarios skip and Playwright still exits 0.
[ -n "$PASSWORD" ] || { echo "smoke: FAILED (no administrator password)" >&2; exit 1; }
PORT=3100 "$NODE" apps/api/dist/main.js > smoke-web.log 2>&1 &
WEB=$!
wait_for "curl -sf -o /dev/null http://127.0.0.1:3100/api/health"
SERVED=$(grep -c '"msg":"admin panel served from' smoke-web.log)
echo "admin served: $SERVED"
PAGE=$(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/managers)
echo "page: $PAGE"
API404=$(curl -s -o /dev/null -w '%{http_code} %{content_type}' http://127.0.0.1:3100/api/nope)
echo "api 404: $API404"
E2E_BASE_URL=http://127.0.0.1:3100 E2E_EMAIL="$EMAIL" E2E_PASSWORD="$PASSWORD" pnpm e2e > smoke-e2e.log 2>&1
E2E=$?
PASSED=$(grep -oE '[0-9]+ passed' smoke-e2e.log)
echo "e2e exit: $E2E $PASSED"
kill -TERM $WEB; wait $WEB; WEB_EXIT=$?
echo "web exit: $WEB_EXIT"
ERRORS=$(grep -c '"level":50' smoke-web.log)
echo "error lines: $ERRORS"

# Every printed value against its expected one; a mismatch fails the run.
FAILED=0
expect() { [ "$2" = "$3" ] || { echo "smoke: FAILED ($1)" >&2; FAILED=1; }; }
# Every migration of the repository is applied to the empty database.
MIGRATIONS=$(find apps/api/drizzle -maxdepth 1 -name '*.sql' | wc -l | tr -d ' ')
expect migrate "$MIGRATE" "\"applied\":$MIGRATIONS"
expect "admin served" "$SERVED" 1
expect page "$PAGE" '200 text/html; charset=utf-8'
expect "api 404" "$API404" '404 application/json; charset=utf-8'
expect "e2e exit" "$E2E $PASSED" '0 4 passed'
expect "web exit" "$WEB_EXIT" 0
expect "error lines" "$ERRORS" 0
if [ $FAILED -ne 0 ]; then
  echo "--- last 50 lines of the web log ---" >&2
  tail -n 50 smoke-web.log >&2
  echo "--- e2e log ---" >&2
  cat smoke-e2e.log >&2
fi
rm -f smoke-web.log smoke-e2e.log
[ $FAILED -eq 0 ]
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/realtime/realtime-leads.spec.tsx apps/admin/src/pages/errors-ai.spec.tsx`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  5 passed (5)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  245 passed (245)` и `Tests  2723 passed (2723)`.

- [ ] **Step 6: Проверить сборку и браузер**

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: `migrate: "applied":27`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`. В выводе сборки основной файл админки — `index-….js` 426 КБ (было около 390 КБ), «Заявки» — 2,9 КБ, карточка — 6,8 КБ, «AI» — 15,3 КБ.

- [ ] **Step 7: Коммит**

```bash
git add apps/admin/src/realtime/sound.ts apps/admin/src/realtime/use-realtime.ts apps/admin/src/layout/app-layout.tsx apps/admin/src/api/error-log.ts apps/admin/src/error-log/use-error-log.ts apps/admin/src/error-log/ai-failures-tab.tsx apps/admin/src/pages/errors-page.tsx apps/admin/e2e/sign-in.e2e.ts scripts/e2e-smoke.sh apps/admin/src/realtime/realtime-leads.spec.tsx apps/admin/src/pages/errors-ai.spec.tsx
git commit -m "feat(admin): a chime and a notification of a new lead and of a handover; the failures of the AI in the error log" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 10: Документы

Корневой README — разделы «Ошибки» (вкладка «AI»), «AI» (часть 5: трассировка, промпты, расход, миграция 0026, история заявки) и «Админка» («Заявки», «AI», ход AI в «Диалогах», поля настроек, звук, размер основного файла); карта этапа — строка плана части 5 и «Переносы из части 5»; этот план — в папку этапа (копия с числами прогона; исправления проверок вносятся в него вместе с кодом).

**Files:**
- Create: `docs/superpowers/plans/2026-10-13-stage-4/05-admin.md` (этот план, копией)
- Modify: `README.md` (весь файл), `docs/superpowers/plans/2026-10-13-stage-4/README.md` (весь файл)

**Interfaces:** нет (документы).

- [ ] **Step 1: Обновить документы**

Замените содержимое `README.md` целиком на:

```markdown
# amin

Платформа продажи туров через WhatsApp и Instagram: AI-ассистент подбирает туры у поставщиков и оформляет заявку, менеджеры работают в админке.

- Что и зачем строим: `docs/superpowers/specs/2026-10-05-travel-platform-design.md`
- Требования и журнал решений: `docs/discovery/01-requirements.md`
- Планы реализации: `docs/superpowers/plans/`

## Что нужно на компьютере

- [pnpm](https://pnpm.io) 10.34.3.
- Docker Desktop — для локальной базы PostgreSQL.
- Версию Node.js для проекта подбирать не нужно: при `pnpm install` pnpm сам скачивает Node.js 24.21.0, закреплённый в `package.json`, и запускает им все команды проекта. Системный Node.js может быть другой версии.

## Команды

Все команды запускаются из корня репозитория.

| Команда             | Что делает                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm install`      | Ставит зависимости                                                                                 |
| `pnpm db:up`        | Запускает PostgreSQL для разработки в Docker (порт 55432, только локально)                         |
| `pnpm db:down`      | Останавливает её (данные остаются в томе Docker)                                                   |
| `pnpm db:migrate`   | Собирает backend и применяет миграции к базе из `DATABASE_URL` (из окружения или `.env`)           |
| `pnpm db:generate`  | Создаёт файл миграции по изменениям в `apps/api/src/db/schema.ts`                                  |
| `pnpm dev`          | Запускает backend (web и worker) и админку (Vite, http://127.0.0.1:5173) с пересборкой при правках |
| `pnpm e2e`          | Проверка админки в браузере (Chrome) против запущенного сервера — см. раздел «Админка»             |
| `pnpm create-admin` | Создаёт администратора: `pnpm create-admin --email <почта> --name <имя>`, пароль печатает один раз |
| `pnpm check`        | Все проверки подряд: типы, линтер, форматирование, тесты, сборка                                   |
| `pnpm typecheck`    | Проверка типов                                                                                     |
| `pnpm lint`         | ESLint                                                                                             |
| `pnpm format`       | Форматирует код Prettier                                                                           |
| `pnpm format:check` | Проверяет форматирование, ничего не меняя                                                          |
| `pnpm test`         | Все тесты                                                                                          |
| `pnpm build`        | Сборка в `dist/`                                                                                   |

Перед каждым коммитом `pnpm check` должен проходить.

## Структура

| Папка                | Что в ней                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `apps/api`           | Backend на NestJS. Один код, два процесса: web (HTTP API) и worker (фоновые задачи)         |
| `apps/admin`         | Админка: React, Mantine, React Router, TanStack Query; тексты на русском в `src/i18n/ru.ts` |
| `packages/contracts` | Схемы и типы запросов и ответов API, общие для backend и админки                            |
| `deploy`             | Сервер: Compose, Caddy (`caddy/`), скрипт выкладки, скрипт первичной настройки              |
| `scripts`            | `e2e-smoke.sh` — собранный сервер в настоящем браузере (так же его запускает CI)            |
| `.github/workflows`  | CI на каждый push, выкладка после CI на `main`                                              |
| `docs`               | Спецификация, исследования, планы                                                           |

## База данных

- Локальный PostgreSQL 18.6 описан в `compose.dev.yaml`: пользователь, пароль и база — `amin`, порт `127.0.0.1:55432`. Перед `pnpm dev` и `pnpm test` база должна быть запущена: `pnpm db:up`. Проект Compose называется `amin` независимо от папки, поэтому все копии репозитория и рабочие копии git используют один и тот же сервер.
- Адрес базы приложение берёт из `DATABASE_URL` — переменная обязательна, значения по умолчанию нет. Для разработки скопируйте `.env.example` в `.env`: там указан адрес локальной базы.
- Интеграционные тесты создают на каждый прогон отдельную базу `amin_test_…` на том же сервере, применяют к ней миграции и удаляют её после прогона; адрес сервера для этого — `TEST_DATABASE_ADMIN_URL` (по умолчанию локальная база).
- Схема описана в `apps/api/src/db/schema.ts` (Drizzle); миграции лежат в `apps/api/drizzle/` и применяются скриптом `apps/api/dist/migrate.js` под блокировкой, поэтому его можно запускать с любого числа процессов и при каждом деплое. `pnpm dev` применяет миграции при старте; если миграция упала, `pnpm dev` печатает ошибку мигратора и завершается целиком: web и worker не запускаются, а успевший стартовать Vite останавливается вместе с ним — устраните причину (обычно база не запущена или случай с журналом и отметкой времени, описанный ниже) и запустите заново. Порядок изменения схемы: правка `schema.ts` → `pnpm db:generate --name <что_изменилось>` → проверка SQL в новом файле → `pnpm db:migrate`. Триггеры и другое, чего Drizzle не описывает, добавляются файлом `pnpm db:generate --custom --name <имя>`. Все копии репозитория делят одну базу `amin`; если ветки расходятся по миграциям, задайте ветке свою базу через `DATABASE_URL` в `.env` и сначала создайте её на сервере (например, `docker exec amin-db-1 psql -U amin -d postgres -c 'CREATE DATABASE amin_<ветка>'`), иначе `pnpm dev` остановится на миграциях с ошибкой `3D000`. Почему ветке нужна своя база: мигратор применяет файлы по отметке времени в журнале — файл старше последней применённой миграции он молча пропустит, а более новый с теми же таблицами упадёт с `42P07`.
- Из кода база доступна через `DatabaseModule`: `@InjectDb() db: Db` — типизированный Drizzle; пул подключений — `DATABASE_POOL`. Транзакции — только через `withTransaction(pool, async (tx) => …)` из `apps/api/src/db/client.ts` (не `db.transaction()`: в drizzle-orm 0.45 соединение с неудавшимся `BEGIN` не возвращается в пул). Пул закрывается в `onApplicationShutdown`, после ответа на текущие запросы. Ошибки базы различаются по коду через `findPgError` и `isUniqueViolation` из `apps/api/src/db/errors.ts`.

## Вход и сессии

- Учётные записи менеджеров лежат в таблице `managers`; роли — `manager` и `admin`. Первого администратора создаёт команда `pnpm create-admin --email <почта> --name <имя>`: пароль генерируется, печатается один раз и при первом входе его обязательно нужно заменить (`must_change_password`). Пока пароль не заменён, доступны только `GET /api/auth/me`, `POST /api/auth/password` и `POST /api/auth/logout`; остальные маршруты отвечают 403 `PASSWORD_CHANGE_REQUIRED`.
- Пароли хранятся как scrypt (N=2^16, r=8, p=2) в виде `scrypt$N$r$p$соль$ключ`: параметры записаны в самом хеше, поэтому их можно поднять без сброса паролей. Единственное правило для пароля — длина от 12 до 128 символов.
- `POST /api/auth/login` (`{ email, password }`) открывает сессию: в ответе — менеджер, в cookie `amin_session` (HttpOnly, Secure, SameSite=Lax; без Secure только в режиме разработки) — случайный токен, в базе (`manager_sessions`) — его SHA-256. Сессия живёт 14 дней с момента последнего использования и не дольше 90 дней с момента входа; продление записывается не чаще раза в 10 минут. `POST /api/auth/logout` завершает сессию, смена пароля завершает все остальные сессии менеджера, деактивация (`active = false`) делает все его сессии недействительными сразу.
- Неверная почта, неверный пароль и деактивированная учётная запись дают один и тот же ответ 401 `INVALID_CREDENTIALS` за одно и то же время (для неизвестной почты пароль сверяется с подставным хешем). После 5 неудач на одну почту или 20 с одного адреса за 15 минут вход отвечает 429 `TOO_MANY_ATTEMPTS` с `Retry-After`; попытки хранятся в таблице `login_attempts` (чистит задача части 4). Неверный текущий пароль в `POST /api/auth/password` считается такой же неудачей, поэтому через украденную сессию пароль не подобрать; этот маршрут отвечает 429 `TOO_MANY_ATTEMPTS`, 403 `INVALID_CURRENT_PASSWORD` или 400 `PASSWORD_UNCHANGED` (новый пароль совпал с текущим).
- Все маршруты, кроме помеченных `@Public()` (проверки состояния, вход), требуют сессию и отвечают 401 без неё; `@Roles('admin')` ограничивает маршрут ролью (403 `FORBIDDEN`); обработчик получает менеджера и сессию через `@CurrentAuth()`. Запрос, меняющий данные (POST, PUT, PATCH, DELETE), чей заголовок `Origin` указывает не на этот сайт (другая схема, хост или порт — сравнивается с тем, что видит Fastify за доверенным прокси), отклоняется с 403 `CROSS_SITE_REQUEST` ещё до проверки сессии; запросы без `Origin` (не из браузера) проходят.
- В журнал пишутся только исходы: `manager signed in`, `sign-in refused` (с причиной `locked` или `invalid_credentials`), `manager signed out`, `password changed` (с числом отозванных сессий) и `password change refused` (с причиной) — всё с идентификатором менеджера; ни почта, ни пароль, ни cookie туда не попадают.

## Менеджеры

- Учётными записями управляет администратор в разделе «Менеджеры» админки (пункт меню виден только роли `admin`, остальным страница отвечает «Нет доступа»). API — только для `admin`, остальным 403 `FORBIDDEN`: `GET /api/managers` (все учётные записи: сначала работающие, затем по имени; постраничной выдачи нет — команда маленькая), `POST /api/managers` (`{ email, name, role }` → учётная запись и `temporaryPassword`), `PATCH /api/managers/:id` (любые из `name`, `role`, `active`), `POST /api/managers/:id/password-reset` (→ `temporaryPassword`).
- Пароль при создании и при сбросе генерирует сервер; он есть только в этом ответе (админка показывает его один раз и не даёт закрыть окно с ним иначе как кнопкой «Готово»), в базе — только хеш, и при первом входе менеджер обязан заменить его своим. Сброс пароля и отключение учётной записи завершают все сессии менеджера сразу; новая роль действует со следующего запроса менеджера; включение тоже завершает сессии, поэтому вход, совпавший по времени с отключением, не оживает после включения. Смена пароля самим менеджером, начатая до сброса, сброс не отменяет: новый пароль записывается, только если хеш в базе всё ещё тот, с которым сверяли текущий.
- Правила: действует только работающий администратор, и это проверяется заново внутри транзакции под общей блокировкой (`pg_advisory_xact_lock`, `underAdminAccessLock` в `apps/api/src/managers/manager-accounts.service.ts`; ей же пользуются изменения разделов «Настройки» и «Поставщики»), а не только при входе запроса: администратор, которого только что понизили или отключили, не завершит уже отправленный запрос (403 `FORBIDDEN`). Свою роль изменить и себя отключить нельзя (403 `CANNOT_CHANGE_OWN_ACCESS`; id сравниваются без учёта регистра), свой пароль меняется в «Сменить пароль», а не сбросом (403 `CANNOT_RESET_OWN_PASSWORD`). Вместе эти правила гарантируют, что работающий администратор есть всегда: действует только он сам, а себя он понизить не может; два администратора, одновременно понижающие друг друга, выполняются по очереди, и второй получает отказ. Почта уникальна без учёта регистра (409 `MANAGER_EMAIL_TAKEN`), неизвестный id — 404 `MANAGER_NOT_FOUND`, id не в формате UUID — 400.
- В журнал пишутся `manager created`, `manager updated` (с перечнем изменённых полей и числом завершённых сессий), `manager password reset` и отказы `manager change refused` (с действием и причиной) — с идентификаторами администратора (`actorId`) и учётной записи (`managerId`); ни почта, ни пароль туда не попадают.

## Очередь задач

- Очередь — [pg-boss](https://pgboss.io) 12 в той же базе, схема `pgboss`. Схему ставит миграция `0003_pgboss.sql` — вывод `getConstructionPlans('pgboss')` без собственной обёртки `BEGIN … COMMIT` (её `COMMIT` завершил бы транзакцию мигратора на середине); файл создаёт `pgbossInstallSql()` из `apps/api/src/queue/pgboss-sql.ts`, руками он не правится, тест сверяет их. Очереди из реестра `apps/api/src/queue/queues.ts` создаёт и обновляет шаг миграции `dist/migrate.js` (`pnpm db:migrate`, `pnpm dev`): ни один процесс не зависит от того, какой стартовал первым. При обновлении pg-boss нужна новая custom-миграция из `getMigrationPlans()`, пропущенная через ту же `withoutTransaction()`, и новое значение `PGBOSS_SCHEMA_VERSION` — иначе worker не стартует.
- Обработчик, который бросает `TerminalJobError` (`apps/api/src/queue/terminal-job-error.ts`), проваливает задачу сразу, без оставшихся повторов, и отправляет её в `dead-letter` (`work()` с `perJobResults`).
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке — раздел «Ошибки», вкладка «Задачи»: вернуть в работу — `redrive` — или удалить). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем; исключение — очередь с `recreateOnPolicyChange` (её задачи ничего не несут): шаг миграции удаляет её вместе с задачами и расписаниями и создаёт заново, а без этого признака изменённая политика останавливает миграцию. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC, `key` — `singletonKey` задач расписания, тот же, что у задач, которые ставит код); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Обработчик получает задачу с `retryCount` и `retryLimit`: `isLastAttempt(job)` — после неудачи этой попытки повторов не будет (задача отправки, например, тогда отмечает сообщение `failed`). Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут, сессии — истёкшие, старше 90 дней или деактивированных менеджеров — поиски старше 30 дней вместе с их предложениями (раздел «Поиск»), сбои запросов к поставщикам старше 30 дней (раздел «Ошибки»), события каналов, полученные больше 30 дней назад (раздел «Диалоги»), и недописанные файлы сообщений (`*.part` в `MEDIA_DIR` старше суток — остаются, если worker убит во время записи).
- Задачи каналов (раздел «Диалоги»): `webhook.process` — прочитать сохранённое событие канала (минута на попытку, повторы по умолчанию), `media.fetch` — скопировать файл вложения (одна задача на файл за раз: `policy: 'exclusive'` по id вложения), `message.send` — отправить исходящее (до пяти повторов, от 10–20 с до 160–320 с), `whatsapp.contacts` — узнать у WAHA LID разрешённых номеров и `preexisting` (раз в 10 минут, при включении сессии и при изменении списка; одна выполняется и одна ждёт — `stately`, у расписания и у постановки из кода один ключ), `channel.watchdog` — сторож канала (раз в минуту, без повторов), `channel.reconcile` — сверка (её ставит сторож; одна за раз, повторы по умолчанию). Данные этих задач — только UUID записей или ничего. Задача `ai.reply` — ход AI в диалоге (раздел «AI»; ключ — диалог, `stately`: одна ждёт и одна выполняется; повторы по умолчанию — для сбоев базы, сбои хода задача планирует сама); её worker выполняет до четырёх сразу (`QueueDefinition.concurrency`, остальные очереди — по одной).
- Задача `catalog.sync` обновляет каталог одного поставщика (раздел «Каталог поставщиков»); `catalog.sync-all` раз в сутки (22:00 UTC — 04:00 в Бишкеке) ставит её каждому включённому и настроенному поставщику.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `[::1]` — например `http://[::1]:8080`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, адрес, оканчивающийся на `/export/default.php` (его добавляет клиент: нужен адрес установки), токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. Токен с одинарной кавычкой `'` так не записать (Compose и bash читают её по-разному) — такой токен не поддерживается, попросите у поставщика другой. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет. Переменные номера, на который не ссылается ни один поставщик, ничем не используются — раздел «Поставщики» их называет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — то из `name` и `nameAlt`, что написано кириллицей (у Kompas это `name`, в примере документации — `nameAlt`), второе сохраняется как латинское, если оно другое (у отелей и питания Kompas оба одинаковые — латинского нет); «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск цен (`searchOffers`) и перепроверку предложения (`recheckOffer`) адаптер делает методом `SearchTour_PRICES` (раздел «Поиск»), описание отеля добавит часть, где впервые показывается карточка отеля. О каждом неудачном запросе, который ушёл к поставщику, транспорт сообщает журналу сбоев (`SamoTransportOptions.onFailure` → `SupplierErrorLog`, раздел «Ошибки»), кроме отменённого вызывающим и `busy` (время вышло в нашей очереди за свободным местом); ответ, который адаптер не смог прочитать (`unknown` после удачного запроса), журналу передаёт `SuppliersService`.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут (ожидание своей очереди входит в него), предел размера ответа и предел одновременных запросов к поставщику в процессе (остальные ждут по порядку) берутся из раздела «Настройки», группа «Поиск» (по умолчанию 15 с, 32 МиБ и два запроса); перенаправления не выполняются. Пределы транспорт спрашивает в начале каждого запроса (`SamoTransportOptions.limits`; `SuppliersService` отдаёт их из настроек), поэтому изменённая настройка действует на запросы, начатые не раньше чем через минуту после неё (раздел «Настройки»); чтение пределов в таймаут запроса не входит — оно ограничено таймаутами базы (до 25 с, и только до первого удачного чтения настроек или после минуты простоя процесса), а отмена вызывающим прерывает и его; меньший предел одновременных запросов не прерывает идущие, а ждущие запросы сохраняют очередь (`ConcurrencyLimit.setMax`). Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Раздел «Поставщики» админки (пункт меню только у `admin`): каждый поставщик — настроен ли (без адреса и токена: только есть ли переменные), включён ли, комиссия, состояние каталога и задача его обновления. Состояние: «Работает» (последняя синхронизация успешна), «Не работает» (поставщик нас не пускает — `auth`: не принят токен или IP сервера; спецификация, раздел 11), «Сбой обновления» (другой сбой), «Каталог не загружен»; ниже по-русски — исход последней попытки и её время, время последней успешной, что она увидела, сколько строк пропустила и что удержала от отключения, а при сбое — исходный текст ошибки («Подробности»). Задача в очереди: «В очереди», «Обновляется» или «Попытка не удалась, следующая — <время>»; пока она есть, список обновляется сам раз в 10 с. Кнопки: «Обновить каталог» (у ненастроенного недоступна), «Отключить» / «Включить», «Изменить комиссию» (0–100 %, не больше двух знаков после запятой; пустое поле — не задана). Комиссия пока только хранится: применять её будут заявки (этап 4).
- API раздела — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии: `GET /api/suppliers` (поставщики в порядке номеров и `unusedEnvIndexes` — номера `N`, у которых заданы `SUPPLIER_<N>_*`, но нет поставщика), `PATCH /api/suppliers/:id` (любые из `enabled`, `commissionPercent` — число или `null`; под общей блокировкой изменений администратора с повторной проверкой, что он ещё администратор; в журнале `supplier updated` с новыми значениями или `supplier change refused`), `POST /api/suppliers/:id/sync` (→ `queued` и поставщик: `true` — задача поставлена; `false` — задача уже есть, и `catalog.job` говорит, ждёт ли она worker, идёт или ждёт повтора и до какого времени; выключенного поставщика обновить можно, ненастроенного — нет: 409 `SUPPLIER_NOT_CONFIGURED`; в журнале `catalog sync requested`). Нет поставщика — 404 `SUPPLIER_NOT_FOUND`, id не UUID — 400. Ни адрес, ни токен в ответы не попадают.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации), из `apps/api/test/fixtures/samo/kompas/` (сокращённые живые ответы Kompas 2026-10-08, без токена и адреса; README папки говорит, какой образец откуда) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.
- **Проверка поставщика** (`apps/api/src/suppliers/supplier-probe.ts`): `node dist/supplier-probe.js --supplier <N>` один раз вызывает каждый читающий метод, которым пользуется приложение (города вылета, страны, курорты, питание, отели, валюты, страница цен и вторая, если она есть, перепроверка первого предложения — около десяти запросов; ни бронирований, ни заявок), тем же транспортом и адаптером, и печатает отчёт JSON: по каждому запросу — время, исход, число строк, поля строк и типы их значений, `pager`; по каждому шагу — что прочитал адаптер (строки, пропущенные строки и где, страницы, продаваемые предложения, итог перепроверки). Значений из ответов в отчёте нет, текст ошибки — без токена и адреса, поэтому отчёт можно пересылать. Город вылета по умолчанию — Бишкек, страна — первая из его стран, даты — неделя через две недели, 7 ночей, двое взрослых (`--departure <id> --country <id> --from <дата> --days <N> --nights <N>`). Код выхода 0 — ни один шаг не упал («ничего не найдено» — не сбой), 1 — шаг упал или поставщик не настроен, 2 — неверные аргументы. Пределы транспорта — значения по умолчанию раздела «Настройки»; базу команда не трогает. На сервере: `cd /opt/amin && sudo -u deploy docker compose run --rm --no-deps -T web node dist/supplier-probe.js --supplier 1`.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно — не больше запросов к поставщику, чем разрешает настройка «Одновременных запросов к поставщику» (по умолчанию два; читается в начале синхронизации); в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если город вылета, который поставщик ещё отдаёт, теряет больше половины своих маршрутов (например, пустой ответ `SearchTour_STATES` для одного города), маршруты остаются активными, а с ними и страны, которые продаются только из этого города, с их курортами и отелями (активный маршрут никогда не ведёт в неактивную страну); если городов вылета или стран стало меньше половины прежнего или группы питания пропали совсем, активным остаётся весь каталог (частичная потеря питания принимается сразу: групп мало). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Синхронизация, удержавшая весь каталог, всё равно записывает, какие города и страны сами потеряли слишком много: следующая принимает только их, а резкое сокращение другого города или страны, впервые замеченное ею, удерживает один раз. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` (его вызывает кнопка «Обновить каталог» раздела «Поставщики»); где задача сейчас — `CatalogJobs.pendingSync(id)` (по `QueueService.findPending`). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, проходящие сбои у нас (`internal`: база перезапускается, соединение потеряно или не дождалось ответа) и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` и устойчивые сбои у нас (`internal`: ошибка PostgreSQL классов SQLSTATE 21, 22, 23, 42 — нарушение ограничения, неверные данные, схема — где угодно в цепочке `cause`, или `TypeError` в нашем коде) — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Поставщик с токеном, но без разрешённого IP, даёт раз в сутки одну задачу в `dead-letter` (`auth`, строка `job failed` уровня error); до разрешения IP его можно отключить в разделе «Поставщики». Запросы ждут ответа столько, сколько разрешает настройка «Время на запрос к поставщику» (по умолчанию 15 с); справочник отелей страны — не меньше 60 с (больше, если настройка больше). Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Поиск

- Запрос в общей модели (`packages/contracts/src/search.ts`, `SearchQuerySchema`): город вылета и страна по названию, необязательные курорты и группы питания по названию, даты вылета диапазоном (не больше 31 дня, первая — не раньше сегодняшнего дня в Бишкеке и не дальше 18 месяцев), ночи диапазоном (1–30), взрослые (1–9), возрасты детей (до трёх, 0–17), звёзды (1–5) и бюджет (в сомах или в валюте, у которой может быть курс). Названия сравниваются без учёта регистра, лишних пробелов и `ё`, по-русски и латиницей.
- `SearchService` (`apps/api/src/search/`): названия переводятся в id каждого поставщика по его каталогу (только активные строки); поставщики — включённые и настроенные, у которых есть маршрут «город вылета → страна» (`supplier_routes`). Название, которого не знает ни один такой поставщик (город, страна среди стран этого города, курорт, питание), — ответ `kind: 'unknown'` с подходящими вариантами, поставщики не спрашиваются. Если искать не у кого (ни одного включённого и настроенного поставщика) или в их каталогах ещё нет ни одного города вылета, ответ — `kind: 'unavailable'` (`no_suppliers`, `no_catalog`): это техническое состояние, а не «такого города нет». Поставщик без запрошенных курортов или питания не спрашивается (`not_searched`). Звёзды переводятся в группы категорий `STARS` по отелям каталога; предложения потом всё равно проверяются по звёздам.
- Даты делятся на окна (по неделе, пока позволяет настройка «Запросов к поставщикам на один поиск» и пока окон у поставщика не больше, чем его одновременных запросов — ожидание места входит в таймаут запроса; иначе окна длиннее); поставщик, которому не хватило запросов, не спрашивается, и результат неполный. Все окна всех поставщиков спрашиваются сразу — каждый запрос со своим таймаутом и в пределах одновременных запросов поставщика; поставщиков ждут не дольше 25 с (`SEARCH_DEADLINE_MS`), запрос, не успевший к этому сроку, считается `timeout`. Запрос, которому пришлось ждать места (его занимали наши же запросы — например, другого поиска в то же время) и у которого кончилось время, — тоже `timeout`, но с пометкой `busy`: поставщику не досталось всё время, это наша очередь, а не его сбой; в журнале — строка `outcome: 'busy'`, у поставщика в результате — `busy: true` («занято нашими запросами», а не «не ответил»), если других сбоев у него не было. Ответ «диапазон слишком широк» (`narrow_range`, SAMO 101, 102, 105) — один повтор с первой половиной дат и ночей, если в пределе запросов осталось место (`narrowed: true`); часть диапазона при этом не искалась, поэтому поставщик `partial` и результат неполный. Остальные ошибки — поставщик (или его окно) пропускается, результат помечается `partial`; «ничего не найдено» (`no_results`) — не ошибка. Читается только первая страница каждого запроса — у Kompas это 100 самых дешёвых отелей окна; сколько страниц всего, адаптер знает (`pages` из `pager` ответа), но поиск дальше первой не идёт: самые дешёвые уже в ней.
- Предложения: цена поставщика в его валюте и справочно в сомах по курсу из настроек (курс сохраняется в предложении; у валюты без курса цены в сомах нет, предложение остаётся, в журнале — `no som rate for a currency of the offers …`); без мест в отеле или на рейсе туда или обратно и со stop-sale отбрасываются, как и предложения не тех звёзд и дороже бюджета; сортировка — по цене в сомах, предложения без неё — после, по валюте и цене. Поиск и все его предложения пишутся одной транзакцией, пачками по 1000 строк (`searches`: запрос, хеш запроса, `partial`, состояние поставщиков, время; `offers`: снимок предложения, параметры для перепроверки, место в выдаче); предложения не меняются. Полный (не `partial`) результат того же запроса используется повторно в течение настройки «Срок кеша поиска» (по умолчанию 5 минут; 0 — без кеша); в журнале — `search done`.
- Адаптер SAMO: валюта запроса — из `SearchTour_CURRENCIES` (доллары США, если направление их даёт, иначе выбранная в форме оператора; от неё зависят не цены предложений — они в валюте тура, — а `convertedPrice`, по которому SAMO упорядочивает страницу, и `COSTMIN`/`COSTMAX`; адаптер помнит её сутки, одновременные окна делят один запрос; этот запрос — раз в сутки на направление — в предел запросов на поиск не входит), цены — `SearchTour_PRICES` с самой низкой ценой отеля (`PARTITION_PRICE=32`), по возрастанию цены (`SORT=ASC`), с явными флагами (`FREIGHT=1`, `FILTER=1`, остальные 0). Ответ разбирается по строкам: строка без нужного поля пропускается, слишком много таких строк — `unknown`. 2 000 цен (около 5 МБ) разбираются за несколько десятков миллисекунд (время печатает тест `a large answer`: `pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts --silent=false`). Признак `bron` («можно бронировать») сохраняется в `raw.bookable`, но предложение не отбрасывает (в живых ответах Kompas он у всех цен `true`). Перепроверка — тот же запрос на дату, ночи, отель и состав предложения с группировкой по вариантам отеля (`PARTITION_PRICE=63`); предложение ищется по id, иначе по ключам номера, питания, размещения, тура и программы (у Kompas id того же предложения в новом ответе отличается двумя знаками, так что находят его ключи).
- API — для менеджеров и администраторов, с проверкой `Origin` и сессии: `POST /api/search` (запрос → `kind: 'results'` с `searchId`, `partial`, `cached`, состоянием каждого поставщика, `total` и первыми 50 предложениями, `kind: 'unknown'` или `kind: 'unavailable'` — искать не у кого (`no_suppliers`) или каталог ещё пуст (`no_catalog`); ошибки запроса — 400 `VALIDATION_FAILED`), `GET /api/searches/:id/offers?page=N` (следующие страницы по 50; нет поиска — 404 `SEARCH_NOT_FOUND`), `POST /api/offers/:id/recheck` (`same`, `changed` с новой ценой, `unavailable`, `unconfirmed` — поставщик выключен или не ответил; кеш не используется, ничего не записывается; нет предложения — 404 `OFFER_NOT_FOUND`).
- Списки формы поиска — `GET /api/search/options?departure=…&country=…` (менеджерам и администраторам): города вылета и группы питания поставщиков, которых спросил бы поиск (`SuppliersService.searchable()`: включены, настроены, адаптер ищет), страны, которые продаются из выбранного города, курорты и звёзды отелей выбранной страны; страна без города — 400. Только активные строки каталога, чтение по индексам, не больше 5 000 строк на список и 500 названий. Названия разных поставщиков, которые отличаются только регистром, `ё` или пробелами, — одно название (так, как его пишет первый по номеру поставщик): поиск сравнивает названия так же и спрашивает каждого, кто его знает. По тому же правилу (`distinctNames`) собираются варианты ответа `kind: 'unknown'`. Списки одного состояния формы процесс хранит минуту; включение и отключение поставщика видны сразу. Искать не у кого или каталоги пусты — `unavailable` (`no_suppliers`, `no_catalog`), как у поиска.
- Раздел «Поиск туров» админки (пункт меню у всех): форма по спискам каталога (город вылета, страна, курорты, даты вылета и ночи диапазоном, взрослые, дети с возрастами, питание, звёзды, бюджет с валютой); запрос проверяется той же схемой, что на сервере, до отправки. Пока поиск идёт, кнопка «Искать» недоступна. Результаты: пометка неполного результата и как ответил каждый поставщик (отдельно — «занято нашими запросами»: запросы ждали мест, занятых другими нашими поисками, поставщик не виноват), пометка результата из кеша, таблица предложений по цене (отель и категория, курорт, номер и питание, дата вылета и ночи, цена в валюте поставщика и справочно в сомах или «нет курса», места в отеле и на рейсах туда и обратно, мгновенное подтверждение, поставщик) с переходом по страницам и «Перепроверить цену» у каждого предложения (та же цена, новая цена, предложения больше нет, не удалось проверить). Неизвестное название — подсказка с вариантами; искать не у кого или каталоги не загружены — предупреждение, кнопка «Искать» недоступна.
- Поиски и предложения хранятся 30 дней: задача `cleanup.run` удаляет более старые пачками по 20 поисков, не больше 50 пачек за запуск. С этапа 4 предложения, на которые ссылается заявка, не удаляются.

## Настройки

- Каждая настройка описана в коде, в `packages/contracts/src/settings.ts` (`SETTINGS`): ключ `<группа>.<имя>`, группа, схема zod с допустимым диапазоном, значение по умолчанию и вид поля для админки (`input`: целое число с единицей, курсы валют или список номеров телефонов). Описание общее для backend и админки: значение проверяется одной и той же схемой в форме и на сервере. Подписи и пояснения — в `apps/admin/src/i18n/ru.ts` (`settings.items`, названия групп — `settings.groups`). Новая настройка — запись в `SETTINGS` (новая группа — ещё и в `SETTING_GROUPS`) и её строки в `ru.ts`; тест админки проверяет, что они есть у каждой.
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Группа «WhatsApp»: разрешённые номера (`whatsapp.allowedNumbers`) — до 20 номеров в международном формате, хранятся цифрами без `+` (`996555123456`; `PhoneNumberSchema` и `normalizePhoneNumber` в `packages/contracts/src/phone-numbers.ts`), каждый один раз; по умолчанию список пуст (раздел «Диалоги»). В форме админки номера вводятся по одному в строке, с `+`, пробелами, скобками и дефисами; повтор убирается, строка, которая не номер, называется по её номеру. Там же — возраст сообщения, старше которого AI не отвечает (`whatsapp.maxReplyAgeMinutes`, 1–1440 мин, по умолчанию 30), и темп номера (часть 6, раздел «Диалоги»): исходящих в минуту (`whatsapp.sendsPerMinute`, 1–30, 6), сообщений одному клиенту в час (`whatsapp.sendsPerContactHour`, 1–120, 20), пауза между исходящими одного диалога (`whatsapp.pauseSeconds`, 0–600 с, 5) и случайная добавка к ней (`whatsapp.pauseJitterSeconds`, 0–600 с, 5), минимум и предел «печатает» (`whatsapp.typingMinSeconds`, 0–30 с, 2; `whatsapp.typingMaxSeconds`, 0–60 с, 8; предел 0 — ответы без «печатает»). Группа «Сторож и сверка» (раздел «Диалоги»): порог тишины канала (0–1440 мин, по умолчанию 0 — не перезапускать из-за тишины), период сверки (1–60 мин, 5), сбоев отправки подряд до перезапуска сессии (1–20, 3). Группы «AI» и «Темп ответа» — в следующем пункте; остальные группы спецификации добавят их части и этапы.
- Группа «AI» (этап 4): AI включён (по умолчанию выключен до живой проверки), модель (из `AI_MODELS`, `gpt-6-luna`), уровень рассуждения (`low`), шагов за ход (1–12, 6), сообщений в контексте (10–100, 40), дневной предел расхода (1–100 $, 5). Группа «Темп ответа»: ожидание тишины (0–60 с, 8), предел ожидания серии (5–300 с, 40), повторов хода подряд (0–5, 2). В «Бизнесе» — часы работы менеджеров (по умолчанию пн–сб 09:00–18:00 по Бишкеку) и срок ответа после заявки (текст для рабочего и нерабочего времени). Значения по умолчанию действуют сразу; поля для включателя, выбора, часов и текстов появятся в части 5 этапа 4 — до тех пор раздел показывает их значение с пометкой «Поле для изменения появится позже», числа меняются как обычно.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей.

## Ошибки

- Раздел «Ошибки» админки — только для `admin`: вкладка «Поставщики» (сбои запросов к поставщикам), вкладка «Задачи» (задачи в очереди `dead-letter`) и вкладка «Доставка» (сообщения клиентам, которые не ушли, — этап 3, часть 6) и вкладка «AI» (этап 4, часть 5: `GET /api/errors/ai` — проходы ходов AI со статусом `failed` и вызовы инструментов с ошибкой за 30 дней, новые сверху; клиент — по имени, без номера, код — наш, без текста модели). Страница грузится при первом открытии, как остальные разделы (`lazySection`, раздел «Админка»).
- Сбои запросов к поставщикам — таблица `supplier_errors` (миграция `0011_supplier_errors`): поставщик, метод SAMO, код ошибки из общего набора (кроме `no_results` — это пустой ответ, а не сбой), номер ошибки SAMO, HTTP-статус, короткое пояснение транспорта без токена (`SupplierError.detail`), длительность и время. Самого запроса, его параметров и тела ответа в ней нет; управляющие символы пояснения заменяются пробелами. Не пишутся: `no_results`, вызов, отменённый вызывающим, вызов, который так и не ушёл к поставщику, и `timeout` с пометкой `busy` (время вышло в нашей очереди за свободным местом, в том числе у вызова, отправленного после ожидания, — это не сбой поставщика). Пишет `SupplierErrorLog` (`apps/api/src/suppliers/`, в web и в worker): запрос не ждёт записи — сбой кладётся в память и пишется пачкой (до 200 строк одним запросом, одна запись за раз) через секунду или сразу, когда пачка полна; оставшееся записывается при остановке процесса (ожидание — до 5 с). Если база медленная или недоступна, в памяти ждут до 2 000 сбоев, а пачка, которую база не приняла, отбрасывается: запросы к поставщикам идут как раньше, а о непопавших в журнал (в том числе пришедших после остановки журнала, пока worker дорабатывает задачу) — одна строка `supplier failures not recorded` (warn, число `lost`) не чаще раза в минуту и при остановке; строка `supplier request failed` каждого сбоя остаётся в журнале процесса. Хранятся 30 дней: `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск.
- Задачи в `dead-letter` читаются прямо из таблицы pg-boss (`DeadLetterJobs`, `apps/api/src/queue/dead-letter-jobs.ts`): очередь, откуда задача пришла, время сбоя, число попыток, ошибка последней попытки (`name` и `message`, без стека) и данные — только ключи верхнего уровня (до 10) и значения, которые являются id (id поставщика показывается его названием); остальные значения могут быть персональными и из базы не читаются. «Перезапустить» — `redrive` pg-boss: задача встаёт в свою очередь новой задачей; повторный вызов ничего не делает (`gone`). Если в очереди уже есть задача, которая может быть только одна (синхронизация того же поставщика), перезапуска нет (`conflict`): задача остаётся с пометкой, её можно перезапустить позже, а нетронутую pg-boss удаляет через 7 дней; очереди, которой больше нет, — `unroutable`. «Удалить» удаляет задачу совсем. Оба действия — после подтверждения; в журнале процесса — строки `dead-letter job redriven` и `dead-letter job deleted` с id задачи, очередью, исходом и id администратора.
- API — только для `admin`, с проверкой `Origin` и сессии: `GET /api/errors/summary` (по каждому поставщику — сбоев за сутки без `narrow_range`, его поиск сужает сам, и последний сбой; задач в `dead-letter` всего и по очередям), `GET /api/errors/suppliers?supplierId=&code=&before=&limit=` и `GET /api/errors/jobs?source=&before=&limit=` (новые первыми, по 50, до 200; `before` — `nextBefore` предыдущей страницы: время последней записи в микросекундах и её id), `POST /api/errors/jobs/:id/redrive` → 200 `{ outcome: 'redriven' | 'conflict' | 'unroutable' | 'gone' }`, `DELETE /api/errors/jobs/:id` → 200 `{ deleted }`; id не в формате UUID — 400. Контракты — `packages/contracts/src/error-log.ts`.
- Сбои доставки (`GET /api/errors/deliveries?before=&limit=`, `DeliveryFailures`, `apps/api/src/error-log/delivery-failures.ts`; контракт — `packages/contracts/src/deliveries.ts`): исходящие сообщения со статусом `failed`, новые первыми, по индексу отправки (`messages (status, occurred_at) WHERE direction = 'out'`): когда, диалог и клиент, кто писал (AI, менеджер в админке, менеджер с телефона) и причина — фраза о канале из `messages.error`. Текста сообщения в списке нет: он в диалоге, ссылка ведёт туда.
- Тексты кодов ошибок поставщиков (короткое название и что делать) — `errorLog.codes` в `apps/admin/src/i18n/ru.ts`. Раздел «Поставщики» (исход синхронизации каталога, `suppliers.outcomes`) и поиск (`search.errorKinds`) называют те же коды своими короткими текстами.

## Диалоги

- Клиенты, диалоги и сообщения (этап 3, часть 1; миграции `0012_conversations` и `0013_conversations_triggers` — триггеры `updated_at`): `customers` (имя, номер цифрами, язык, согласие), `customer_identities` (как канал называет клиента: `phone` — номер, `lid` — скрытый идентификатор WhatsApp; одна запись на канал, вид и значение), `conversations` (один диалог на клиента и канал; режим `ai` или `human`, `open` или `closed`, `preexisting`, ответственный менеджер, время последнего сообщения и последнего сообщения клиента, счётчик непрочитанного), `messages` (направление, автор, тип, текущий текст и прежние версии в `edit_history`, `edited_at`, `deleted_at`, идентификатор сообщения в канале `external_id` — одно сообщение на канал и идентификатор, статус, причина сбоя, `occurred_at` — время по часам канала), `attachments` (файлы сообщения по порядку; `pending`, пока `media.fetch` не скопирует файл, затем `stored` с ключом хранилища или `failed`) и `channel_events` (события каналов как пришли, одно на канал и идентификатор события; хранятся 30 дней, `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск). Канал пока один — `whatsapp`; новый канал — миграция, расширяющая проверки (`CHECK`) столбцов `channel`.
- **Разрешённые номера.** На этапе 3 к WAHA подключён личный номер владельца, поэтому платформа имеет дело только с номерами из настройки `whatsapp.allowedNumbers` (раздел «Настройки»); пустой список — не обрабатывается ни один чат. Проверка — `ContactAllowList` (`apps/api/src/conversations/contact-allow-list.ts`): контакт WhatsApp допускается, только если среди его идентификаторов есть номер из списка; LID без номера не допускается. Список читается таким, какой хранится сейчас, при каждой проверке (`SettingsService.current`): номер, убранный из списка, не получает больше ничего — ни в web, ни в worker; база не ответила — проверка завершается ошибкой, задача повторится (закрыто по умолчанию). Приём webhook читает список из кеша, который сбрасывается при изменении настройки в этом же процессе (`SettingsService.invalidate`). Канал проверяет список сам там, где приходит событие, до записи чего-либо (части 2–3 этапа 3: другие чаты, группы, статусы, каналы и рассылки не сохраняются, не попадают в журнал с текстом или номером, не ставятся в очередь и остаются без ответа); `ConversationsStore` проверяет ещё раз и для контакта не из списка ничего не пишет (`refused`).
- `ConversationsStore` (`apps/api/src/conversations/conversations-store.ts`, в web и в worker): `recordInbound` — сообщение клиента: клиент находится по любому известному идентификатору (новые добавляются), диалог создаётся в режиме `ai` (у контакта `preexisting` — `human`), сообщение с файлами пишется один раз (повтор события — `duplicate`, без изменений); новое сообщение открывает закрытый диалог, двигает время диалога только вперёд (события приходят в любом порядке) и прибавляет единицу к непрочитанному. `recordFromPhone` — сообщение, написанное менеджером с телефона: хранится как отправленное менеджером, диалог переходит в `human`, неотправленные ответы AI отменяются (`cancelled`); непрочитанное и время сообщения клиента не меняются; диалог, начатый с телефона, сразу менеджерский. Каждая запись — одна короткая транзакция без внешних вызовов; идентификаторы клиента блокируются (`pg_advisory_xact_lock`), поэтому два первых сообщения нового контакта одновременно дают одного клиента и один диалог.
- `MessageChanges` (`message-changes.ts`): правка — новая версия текста становится текущей, прежняя уходит в `edit_history` со временем замены; та же правка ещё раз ничего не меняет, правка старше действующей (пришла поздно) — `stale`; удаление клиентом ставит `deleted_at`, текст остаётся; статус исходящего только растёт (`queued` → `sent` → `delivered` → `read`), `failed` — только до доставки, с причиной до 300 символов; отменённое и входящее не меняются. Изменение сообщения, которого нет в базе, — `missing`, без записи. Как и `ConversationsStore`, `MessageChanges` сверяется с `ContactAllowList` до любой записи: если номера клиента сообщения уже нет в списке, правка, удаление и статус — `refused`, строка не меняется. Причина сбоя будет видна в разделе «Ошибки», поэтому в ней не должно быть номера телефона и текста клиента.
- `ConversationModes` (`conversation-modes.ts`): `takeOver` (менеджер берёт диалог: `human`, назначен он, неотправленные ответы AI отменяются), `returnToAi` (`ai`, без ответственного, `ai_failures` обнуляется), `close` (закрыт и прочитан, неотправленные ответы AI отменяются, прощальный тоже; следующее сообщение клиента открывает его снова), `markRead`. Каждое действие — одна транзакция, которая блокирует строку диалога своим обновлением; повтор ничего не меняет (`unchanged`), нет диалога — `missing`.

- **Каналы (этап 3, части 2–3): общий конвейер.** Канал — это `ChannelIntake` в web (приём webhook: подпись, конверт, допуск чата) и `ChannelGateway` в worker (что значит сохранённое событие, новый идентификатор исходящего, «печатает», отправка, файл вложения), `apps/api/src/channels/`. WhatsApp — только через WAHA (`apps/api/src/channels/whatsapp/`): приём — `WahaIntake`, шлюз — `WahaGateway` над `WahaClient` (вызовы API WAHA 2026.9.2 с ключом в заголовке `X-Api-Key`, без перенаправлений — ключ не уходит туда, куда они ведут; ошибка называет операцию и HTTP-статус, но не адрес, чат или текст). Шлюз есть у worker, когда заданы `WAHA_URL` и `WAHA_API_KEY`; без них WhatsApp не подключён. Интеграционные тесты подключают свой канал (`apps/api/test/support/test-channel.ts`) или поддельный WAHA (`fake-waha-server.ts`, формы событий — `waha-events.ts` по OpenAPI).
- **WAHA.** Одна сессия `default`; её конфигурация — в коде (`waha-session-config.ts`): имя устройства `Chrome (Amin)`, `ignore` для статусов, групп, каналов и рассылок (первый фильтр; приём отбрасывает их и сам), хранилище GOWS — сообщения, чаты, контакты (без групп и меток), один webhook на `WAHA_WEBHOOK_URL` с событиями `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`, подписью `WAHA_WEBHOOK_HMAC_KEY` и повторами `exponential` (2 с, 5 попыток). LID разрешённых номеров и пометку `preexisting` хранит `whatsapp_contacts` (только номера из списка; задача `whatsapp.contacts` — `GET /lids/pn/{номер}` и одно сообщение чата до момента подключения), момент первого подключения — `whatsapp_session` (по событию `session.status` = `WORKING`; миграция `0015_whatsapp_channel`). Отвязка номера стирает оба.
- **Приём.** `POST /api/webhooks/:channel` (сейчас — `whatsapp`; другой канал — 404) без сессии и без проверки `Origin` (`@AnyOrigin()`): его защищает подпись. Тело JSON на этом маршруте приходит в обработчик байтами, как пришло (`@RouteConfig({ rawBody: true })`; разборщики тела — в `create-http-app.ts`, на остальных маршрутах разбор прежний), предел — 1 МиБ. Порядок: подпись WAHA (`X-Webhook-Hmac` — HMAC-SHA512 тела в hex, `X-Webhook-Hmac-Algorithm: sha512`, ключ — `WAHA_WEBHOOK_HMAC_KEY`; нет ключа, нет подписи или она неверна — 401, ничего не хранится) → конверт (`id`, `event`, `session`, `payload`) → сессия `default` → вид события (хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и `session.status` — последний без чата; доставка старше 7 дней — `stale`) → чат: собеседник — `from`, у своих сообщений `to`, а где движок оставляет его пустым (GOWS: `to` всегда `null`, проверено на живом номере 2026-10-11), — чат из идентификатора сообщения `true_<чат>_<id>` (`chatIdOf`; `from` своего сообщения — сам аккаунт и чатом не бывает); у удаления — из сообщения `after`. Чат с самим аккаунтом (номер или LID из `me` конверта) отбрасывается всегда (`own-chat`), даже если номер в списке; по `from` своего сообщения свой чат не узнать — у GOWS это сам чат (живой номер, 2026-10-12), поэтому чтение события и сверка его не проверяют (проверка `isSelfChat` части 7 убрана: из-за неё не сохранялись сообщения с телефона в чате по LID); сверка читает только чаты номеров из списка, свой номер в список не вносится. Чат должен быть номером из `whatsapp.allowedNumbers` (`@c.us` или `@s.whatsapp.net`). Чат по LID допускается, только если это LID разрешённого номера (`LidDirectory` читает `whatsapp_contacts` не чаще раза в 30 с на все события) и номер всё ещё в списке. Группы, статусы, каналы, рассылки, неизвестный LID, чат неизвестного вида и номер не из списка **отбрасываются**: ответ тот же — 200 `{ ok: true }`, в базе, очереди и журнале ничего, только счётчик `DroppedChannelEvents` — раз в минуту строка `channel events dropped` со счётами по каналу, виду события и причине, без номеров, чатов и текста. Отброшенное событие не стоит ни одного запроса к базе: список читается из кеша настроек. Принятое — одна транзакция: строка `channel_events` (конверт без `me` — номера самого аккаунта — и `environment`; повтор того же `id` события ничего не пишет) и задача `webhook.process`; в журнале — `channel event stored` с нашим id события и видом.
- **Запись форм событий** (этап 3, часть 4; `EventShapes`, `apps/api/src/channels/whatsapp/event-shapes.ts`): временная диагностика проверки на живом номере — какие поля и каких типов на самом деле приходят в webhook WAHA (формы OpenAPI и GOWS расходятся). По умолчанию выключена. Включается на сервере командой внутри контейнера web: `cd /opt/amin && sudo -u deploy docker compose exec -T web node dist/waha-shapes.js on [минуты]` (по умолчанию 15, не больше 60, потом выключается сама); `… show` — что записано, `… off` — выключить и забыть. Хранится только в памяти процесса web: не больше 100 разных форм (события остальных только считаются), форма забывается через час после последнего появления, всё — при `off` и перезапуске web. Форма — имена полей, типы значений, «да/нет», слова закрытых наборов (вид события, движок, `source`, MIME-тип) и идентификаторы чатов и сообщений, где каждая цифра заменена на `9`, а каждая буква — на `x` (кроме `true`/`false` и сервера после `@`); ни номера, ни имени, ни текста, ни адреса файла; рядом — что стало с событием (принято или причина отбрасывания) и сколько таких пришло. Команда — `POST /api/webhooks/whatsapp/shapes`: только с адреса самого контейнера (127.0.0.1; другой адрес — 404), с подписью ключом `WAHA_WEBHOOK_HMAC_KEY`, как у webhook (иначе 401), и не старше минуты; из интернета маршрут закрыт Caddy (`/api/webhooks/…`), в журнал запрос не пишется.
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус, реакция клиента, «сессия работает»); у WhatsApp — `WahaEventReader` по схемам OpenAPI (только документированные поля, `_data` движка не читается; `from` и `to` могут быть пустыми — `null`, без поля или `""` (GOWS), — чат берётся так же, как при приёме, `chatIdOf`, а событие без чата — форма, которую шлюз не читает): клиент — номер и его LID, номер первым; сообщение старше первого подключения номера не добавляется (история не импортируется); контакт с перепиской до подключения начинает диалог в режиме `human` (`preexisting`); файл описывается по `media.mimetype` (WAHA сам медиа не скачивает); статусы — только наших сообщений; реакция с телефона не хранится; `from` своего сообщения не читается (у GOWS это сам чат). Сообщение с цитатой (`replyTo` WAHA, id цитируемого) связывается с цитируемым (`messages.reply_to_id`, миграция `0019_message_replies`), если оно хранится в том же диалоге; иначе — без связи. Если номер — одного клиента, а LID — другого, в журнал пишется предупреждение с UUID клиентов, их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого ещё нет (правка, удаление, статус или реакция обогнали своё сообщение), повторяется, пока событию меньше 2 минут (`ChannelEventNotReadyError`), но не на последней попытке; потом ничего не меняет (`missing` в журнале). Сообщение клиента старше `whatsapp.maxReplyAgeMinutes` к моменту записи (WAHA доставил поздно, нашла сверка) — «позднее»: диалог в режиме `ai` получает пометку `attention = 'late_message'`, ответ AI в него не ставится (`late`), пометку снимает менеджер — взяв диалог, вернув его AI, закрыв или ответив из админки. Сообщение с телефона старше последней смены режима (`conversations.mode_changed_at`: менеджер вернул диалог AI позже) записывается, но режим не меняет и ответы AI не отменяет. Повтор сообщения (повтор доставки, эхо нашей отправки, сверка) узнаётся по `external_id` без блокировок. Событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события; `session.status` = `SCAN_QR_CODE` (номер отвязан, в том числе с телефона) стирает момент подключения и LID, известные до этого события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
- **Файлы** (`media.fetch`, `MediaFetcher`): файл копируется из канала сразу, потоком, в хранилище `FileStorage` (`apps/api/src/files/`); пока S3 нет — каталог `MEDIA_DIR` на сервере (`LocalFileStorage`: запись во временный файл и переименование; ключ — `<канал>/<год>/<месяц>/<id вложения>`, без данных клиента). Не больше 25 МиБ (`MEDIA_MAX_BYTES`) и 15 с на попытку. У WhatsApp файл запрашивается у WAHA для этого сообщения (`GET /api/default/chats/{чат}/messages/{id}?downloadMedia=true`; чат — как при чтении события, `chatIdOf`: у GOWS `to` пуст, клиент — `<LID>@lid`, id — как в событии), затем скачивается по его адресу — только с адреса самого WAHA (`<WAHA_URL>/api/files/…`), ключ другому хосту не уходит. Файл, которого у канала уже нет, и слишком большой — вложение `failed` с причиной; другой сбой повторяется, последняя попытка тоже отмечает `failed`; без `MEDIA_DIR` — `failed` и задача в «Ошибках». Для контакта не из списка файл не забирается.
- **Исходящие.** `OutgoingMessages.queueReply` (ответ AI — этап 4, ответ менеджера — часть 6): под блокировкой строки диалога, только контакту из списка и только в существующий диалог (система не пишет первой) — сообщение `queued` и задача `message.send` в одной транзакции. Ответ менеджера переводит диалог в `human` и отменяет неотправленные ответы AI; ответ AI в диалог `human` не ставится. `message.send` (`MessageSender`) сначала берёт у канала идентификатор сообщения и сохраняет его в `external_id`: каждая попытка отправляет тот же, а эхо нашей отправки от WAHA (`true_…`) находит его и считается повтором, а не сообщением с телефона. Затем короткая транзакция захвата — строка диалога, потом строка сообщения (тот же порядок, что у `ConversationModes` и сообщения с телефона): дальше идёт только сообщение, всё ещё `queued`; ответ AI в диалоге, который взял менеджер, — `cancelled`; клиент без номеров из списка — `failed`, а канал получает только номера клиента из списка. Ответ идёт как у человека: первая задача (после темпа) отмечает `typing_until` и показывает «прочитано» и «печатает…» (`sendSeen`, `startTyping`), вторая — в момент `typing_until` (пауза по длине ответа, 2–8 с и до 1,5 с случайно) — `stopTyping`, `sendText` с заранее выданным `id` (ответ с цитатой — с `reply_to: <fromMe>_<номер>@c.us_<id>`) и присутствие `offline`. `offline` ставится и при каждом начале работы сессии (`session.status` WORKING): WhatsApp не шлёт push на телефон, пока связанное устройство «в сети». Перед отправкой захват берёт аренду `sending_until` (60 с): вторая задача того же сообщения в это время ждёт её конца, поэтому пересекающиеся задачи отправляют один раз; в той же транзакции ставится задача-сторож на конец аренды. Сразу перед вызовом канала сообщение перечитывается: если менеджер взял диалог после захвата, ответ AI не уходит. Затем `sent` (и тогда, когда менеджер отменил ответ во время вызова: канал его уже получил). Аренда, оставшаяся после попытки, которая не сообщила исхода (worker убит, база недоступна между отправкой и записью), — `failed` с причиной «an attempt to send it ended without an answer; it is not sent again»: второй раз сообщение вслепую не уходит (повтор с тем же `id` в WAHA проверяется в части 4). Отказ канала навсегда — `failed` и задача сразу в «Ошибках»; другой сбой повторяется, последняя попытка отмечает `failed`. Причина сбоя — фраза о канале, без номера и текста. **Удержание** (часть 5): пока сессия по последней проверке сторожа не работает — или WhatsApp ограничил номер (ошибки 463, 475, `/timelock`, `/capping`), а диалог с новым контактом (не `preexisting` и ни одно наше сообщение до него не дошло), — сообщение не отправляется и не проваливается: остаётся `queued` с `held_at` и без задачи; ответ WAHA 463 или 475 на отправку тоже удерживает сообщение и записывает ограничение. Сторож возвращает удержанные сообщения в очередь, когда канал снова может их принять (спецификация, раздел 11: «после нового QR-кода очередь отправляется»).
- **Темп** (`send-pace.ts`; ответ, который «печатается», считается ушедшим в момент отправки): настройки группы «WhatsApp» (часть 6; `paceOfSettings`, из кеша настроек для каждого сообщения) — по умолчанию не больше 6 исходящих номера в минуту, 20 одному контакту в час, пауза 5–10 с между исходящими одного диалога и «печатает» 2–8 с по длине ответа и до 1,5 с случайно (стартовые значения `SEND_PACE`, вопрос 7 спецификации). Темп читается и занимается под блокировкой канала (`pg_advisory_xact_lock`, `paceLockName`): несколько worker считают сообщения друг друга. Сообщения одного диалога уходят по порядку записи: более позднее ждёт, пока раньше записанное, ещё не начатое и не удержанное, не начнёт «печататься», — смотрит снова через 2 с, а чем дольше ждёт, тем реже (половина прождённого, не реже раза в 15 с; `orderWait`). Сообщение сверх предела не ждёт внутри задачи: в той же транзакции захвата ставится новая задача `message.send` со временем старта, когда предел позволит. Ответ AI, который менеджер забрал, пока клиент видел «печатает…», — задача конца «печати» снимает индикатор (`ChannelGateway.abandon`: `stopTyping` и `offline`). Список номеров в захвате читается через его же транзакцию (`SettingsService.current(ключ, tx)`), а не вторым соединением пула. Время исходящего (`occurred_at`) — момент отправки. Запросы темпа и отмены ответов AI идут по индексам миграции `0014_messages_send_indexes` (`messages (status, occurred_at) WHERE direction = 'out'` и `messages (conversation_id) WHERE status = 'queued'`).
- **Раздел «Каналы»** (только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`; `WhatsAppSessionAdmin`): состояние сессии WAHA и момент подключения — без номера и имени аккаунта; QR-код (PNG, пока сессия ждёт его; обновляется сам); «Подключить» создаёт сессию или заново записывает её конфигурацию из кода и запускает её; «Перезапустить» (заново пишет конфигурацию сессии из кода; WAHA останавливает и запускает её с ней); «Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID — и тогда, когда WAHA отказал в отвязке (4xx). Каждое действие — после проверки администратора под блокировкой доступа (`underAdminAccessLock`), вызов WAHA — вне транзакции; в журнале — кто и что, без ключей и номера. WAHA не ответил — 424 `CHANNEL_UNAVAILABLE`, не настроен — 409 `CHANNEL_NOT_CONFIGURED`.
- **Сторож** (`channel.watchdog`, `WhatsAppWatchdog`, раз в минуту): спрашивает у WAHA состояние сессии, а когда она работает — ограничения WhatsApp на новые контакты (`GET /api/sessions/default/timelock` и `…/capping`), и записывает увиденное в `channel_watch` (миграция `0016_channel_watch`: состояние и с какого момента, ограничение и время его снятия, последний перезапуск и причина, докуда дошла сверка). WAHA не ответил — состояние `unavailable`, не сбой задачи. Сессию привязанного номера перезапускает (`restart`), если она `STOPPED` или `FAILED`, запускается дольше 3 минут, отправки не прошли подряд `watchdog.sendFailuresBeforeRestart` раз после последней принятой (отказ из-за списка номеров не считается) или событий разрешённых чатов нет дольше `watchdog.silenceMinutes` (0 — никогда); не чаще раза в 10 минут, никогда при ограничении WhatsApp и никогда в ожидании QR-кода (это работа для человека с телефоном). После 3 перезапусков подряд, не вернувших сессию, сторож только оповещает, пока она не заработает; ряд, начатый перезапуском по сбоям отправки или по тишине, сбрасывает только то, ради чего он начат (канал принял сообщение, пришло событие разрешённого чата), — и тогда, когда сессия между ними падала и перезапускалась (оповещение называет причину ряда). Сессия в ожидании QR-кода при известном моменте подключения — номер отвязан: момент подключения и LID стираются. Пока сессия работает, сторож возвращает удержанные сообщения (новым контактам — только без ограничения) и ставит сверку: сразу после восстановления и раз в `watchdog.reconcileMinutes`. В журнале — состояния, причины и счёты, без номеров.
- **Сверка** (`channel.reconcile`, `WhatsAppReconciler`): читает последние сообщения только чатов номеров из списка — `<номер>@c.us` и `<LID>@lid`, если WAHA дал номеру LID (`GET /api/default/chats/{чат}/messages`, до 100, по времени, без файлов), за окно от конца прошлой сверки минус 10 минут (первая — час назад), не раньше первого подключения номера и не дальше суток. Сообщение, которого нет в базе (сравнение по `external_id` без блокировок), становится событием `message.any` с `source_id` `reconcile:<id>` (только читаемые поля, без `_data`) и задачей `webhook.process` в одной транзакции — дальше оно читается как любое: снова список, история до подключения не добавляется, «позднее» получает пометку для менеджера, файл забирается. Сверка только добавляет: правки и удаления во время разрыва не восстанавливаются. Сбой одного номера не мешает остальным; задача проваливается в конце и повторяется, окно не сдвигается.
- **Оповещения** (`GET /api/alerts`, любой вошедший менеджер; `ChannelAlerts`): из `channel_watch`, без вызова WAHA и без данных аккаунта — WAHA не отвечает, сессия не работает (остановлена, сбой, запускается дольше 3 минут), номер не привязан, ограничение WhatsApp со временем снятия, перезапуск сторожем за последние 15 минут с причиной, сторож не проверял дольше 3 минут; плюс число удержанных сообщений. Админка показывает их над каждой страницей и перечитывает, когда живые обновления говорят, что они изменились, и раз в 5 минут (раздел «Админка»).
- **Раздел «Диалоги»** (часть 6; любой вошедший менеджер, `apps/api/src/conversations/conversations.controller.ts`, `ConversationsReader`; контракты — `packages/contracts/src/conversations.ts`): только то, что хранится, то есть диалоги номеров из списка; WAHA не спрашивается. `GET /api/conversations?filter=open|mine|attention|closed&before=` — новые первыми по последнему сообщению, по 50, без `OFFSET` (индексы миграции `0017_conversation_lists`: по статусу, по ответственному, ждущие менеджера): клиент (имя, номер), режим, статус, ответственный, непрочитанное, пометка `attention`, последнее сообщение (до 120 символов) и `listed` — в списке ли номер сейчас, по правилу самого списка (`ContactAllowList.listedContacts`; номер, убранный из списка, оставляет свой диалог, но ответить ему нельзя). `GET /api/conversations/:id`, `GET /api/conversations/:id/messages?before=` — новые первыми, по 50: текст, прежние версии, «изменено», «удалено клиентом», статус и причина сбоя, удержание (`heldAt`), реакция, файлы. `POST /api/conversations/:id/messages` `{ text }` (до 4 096 символов) — ответ менеджера: через `OutgoingMessages` и очередь `message.send` с её темпом, арендой и проверкой списка; диалог переходит к менеджеру (назначается он, если никто не назначен), неотправленные ответы AI отменяются; номер не из списка — 409 `CONVERSATION_NOT_LISTED`, WhatsApp не настроен — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED`. `POST /api/conversations/:id/takeover`, `…/return-to-ai`, `…/close`, `…/read` — ответ: диалог как есть после действия; нет диалога — 404. Файлы — `GET /api/attachments/:id` (только сохранённый файл): картинки JPEG, PNG, WebP, GIF — на месте (`inline`), известные виды (аудио, видео, PDF) — своим типом и только скачиванием, остальное — `application/octet-stream` скачиванием; всегда `X-Content-Type-Options: nosniff` и `Content-Security-Policy: default-src 'none'; sandbox`; тип — из списков, а не из события канала как есть. Web читает файлы из того же `MEDIA_DIR`.
- **Правка, цитата, профиль** (часть 4b, `04b-live-fixes.md`). `PATCH /api/conversations/:id/messages/:messageId` `{ text }` — менеджер правит своё сообщение, отправленное из админки: только текст, ушедшее (`sent`, `delivered`, `read`), не удалённое, не позже 15 минут после отправки (`EDIT_WINDOW_MINUTES` — предел WhatsApp); WAHA вызывается сразу (`MessageEdits`: `PUT /api/default/chats/{номер}@c.us/messages/true_{номер}@c.us_{id}`, до 10 с), прежний текст уходит в историю правок; отказы — 409 `MESSAGE_NOT_EDITABLE`, `CONVERSATION_NOT_LISTED`, `CONVERSATION_CHANNEL_NOT_CONFIGURED`, 409 `MESSAGE_EDIT_FAILED` (сообщение как было), к WAHA ничего не уходит для сообщения, которое нельзя править. Ответ с цитатой — `POST …/messages` `{ text, replyToId }`: цитируемое — из этого диалога и есть у WhatsApp, иначе 409 `REPLY_TARGET_NOT_FOUND`; в переписке у сообщения — `managerId` и `replyTo` (автор, тип, текст до 120 символов, удалено ли). Профиль клиента (решение владельца 2026-10-12: храним только для номеров из списка; миграция `0020_customer_profiles`): `customers.contact_name` (имя из адресной книги телефона владельца), `whatsapp_name` (pushname), `avatar_key` (фото — файл нашего хранилища `whatsapp/avatars/<id клиента>`), `profile_checked_at`; узнаёт `whatsapp.contacts` (`WhatsAppProfiles`) — только номера списка, у которых есть клиент, раз в сутки на номер, не больше 3 за запуск: `GET /api/contacts`, `GET /api/contacts/profile-picture` (`refresh=false`), картинка — только JPEG до 1 МиБ с `https://…whatsapp.net`, без ключа WAHA; имя, которого больше нет, остаётся последним известным, фото, которого больше нет, удаляется; о номере, убранном из списка, не спрашивается. Фото — `GET /api/customers/:id/avatar` (любой вошедший менеджер; `image/jpeg`, `nosniff`, `sandbox`, кеш — сутки, адрес с `?v=<время>`). Админка: название клиента — имя из адресной книги, иначе данное им, иначе имя WhatsApp, иначе номер; фото в списке и в заголовке; Enter — отправить, Shift+Enter — новая строка (IME не отправляет); кнопка смайликов (свой набор из 64, в позицию курсора); переписка открывается внизу, ранние подгружаются у верха без прыжка, новое сдвигает окно только читающему внизу, иначе — «К последним сообщениям»; «Изменить» у своих сообщений в пределах 15 минут; «Ответить» — цитата над полем.
- **Живые обновления** (часть 6): база сама объявляет каждое изменение того, что показывают «Диалоги» и оповещения, — триггеры миграции `0018_change_notifications` на `conversations`, `messages`, `attachments`, `channel_watch` шлют `pg_notify('amin_changes', …)` при фиксации транзакции, какой бы процесс её ни сделал; в объявлении — только вид и UUID (`conversation.updated`, `message.created`, `message.updated`, `message.status`, `channel.status`), без номеров и текста. Web слушает их своим отдельным соединением (`ChangeListener`, `apps/api/src/realtime/`; соединение потеряно — снова через 1 с, потом реже, до 30 с, после восстановления всем вкладкам `resync`) и передаёт по WebSocket `/api/events` (`RealtimeServer`, библиотека `ws`): соединение принимается только со страницы своего сайта (`Origin`, как у `SameOriginGuard`, с учётом заголовков доверенного прокси) и с cookie действующей сессии менеджера, которому не нужно сменить пароль; не больше 10 вкладок одного менеджера. Раз в 30 с каждое соединение пингуется и его сессия перечитывается (один запрос на сессию, сколько бы вкладок у неё ни было): сессия кончилась — закрытие с кодом 4401. Клиент ничего не присылает (сообщение закрывает соединение). Работает с любым числом процессов web.
- Переменные (`.env.example`): `WAHA_URL` и `WAHA_API_KEY` — вместе или ни одной (адрес — только схема, хост и порт); `WAHA_WEBHOOK_URL` — куда WAHA шлёт webhook (по умолчанию `http://web:3000/api/webhooks/whatsapp`, мимо Caddy); `WAHA_WEBHOOK_HMAC_KEY` — не меньше 32 символов без пробелов (`openssl rand -hex 32`); `MEDIA_DIR` — абсолютный путь. На сервере их задаёт `deploy/compose.yaml` (раздел «Сервер и деплой»).
- **«Обновить»** (этап 3, часть 4c): кнопка в заголовке диалога и над списком (все диалоги). `POST /api/conversations/:id/refresh` и `POST /api/conversations/refresh` (любой вошедший менеджер; диалог — только с номером из списка разрешённых, иначе 409 `CONVERSATION_NOT_LISTED`; без WAHA — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED`) ставят задачу `conversation.refresh` (`exclusive` по id диалога или `all`) и отвечают 202 `{ refreshId }`; диалог — не чаще раза в 30 с, все — раз в 2 минуты: повторное нажатие получает ту же задачу. Админка спрашивает `GET /api/conversations/refresh/:refreshId` раз в 1,5 с, пока задача идёт (`running` → `done` с числами или `failed`), затем перечитывает «Диалоги». Задача (`ConversationRefresher`, worker) для каждого диалога: сверка его номеров с WhatsApp за сутки (`WhatsAppReconciler.reconcileNumber`, окно и отметка общей сверки не меняются), повторное чтение сохранённых событий `message.any` его чатов, по которым нет сообщения (`LostMessages`: функции `waha_event_chat` и `waha_event_message_id` и индекс `channel_events_message_chat_idx` миграции `0021_channel_event_chats`; тот же путь, что при приёме — `ChannelEventProcessor.replay`), повторная загрузка до 5 упавших файлов, профиль клиента (у одного диалога — в обход суточного предела, у всех — только где срок прошёл). Итог — только числа (диалоги, события, сообщения, файлы, сбои): вывод задачи (обработчик возвращает объект — `JobRunner` сохраняет его как `output`) и одна строка журнала `conversations refreshed`.
- **Потерянные сообщения:** `whatsapp.contacts` каждые 10 минут считает сообщения чатов из списка за сутки, у которых событие обработано, а сообщения нет (только `message.any` после подключения), и при числе больше 0 пишет строку `whatsapp messages not stored` с числом; «Каналы» показывают то же число (`GET /api/channels/whatsapp/losses`, администратор) с подсказкой нажать «Обновить».

## AI

- Этап 4 (планы — `docs/superpowers/plans/2026-10-13-stage-4/`): AI отвечает клиентам из списка разрешённых номеров в диалогах с режимом `ai`. Провайдер — OpenAI (решение владельца 2026-10-12): Responses API, вызов функций по строгим схемам, `store: false`. AI работает только через наши backend-инструменты: ни адресов и токенов поставщиков, ни ответов поставщиков как есть модель не видит. Часть 1 — данные и настройки, часть 2 — клиент модели, ход и инструменты чтения, часть 3 — заявка и передача менеджеру, часть 4 — запуск хода (задача `ai.reply`), часть 5 — админка AI (трассировка, «Заявки», раздел «AI», звук), живая проверка с ключом — часть 6. AI выключен по умолчанию (`ai.enabled`) до живой проверки.
- Ключ — переменная `OPENAI_API_KEY` (`sk-…`), только у worker: web модель не вызывает, поэтому `deploy/compose.yaml` и пробный запуск в `deploy.sh` передают ключ одному worker. Ключ хранится как `Secret` (в журнале и `JSON.stringify` — `[redacted]`); неверный ключ останавливает процесс с названием переменной, без значения. Без ключа worker стартует, AI не отвечает. Тесты к OpenAI не обращаются.
- Модели — в коде, `packages/contracts/src/ai-models.ts` (`AI_MODELS`): `gpt-6-luna` (по умолчанию; $0,10 вход, $0,01 кешированный вход, $0,125 запись в кеш, $0,50 выход за 1 млн токенов) и `gpt-6.1-sol` (для сравнения; $2 / $0,10 / $2,50 / $10); за запрос длиннее 272 000 токенов входа — двойная цена. У каждой модели — допустимые уровни рассуждения (`effortFor` берёт ближайший больший), окно и предел ответа; `aiCostUsd` считает стоимость одного ответа с точностью до 8 знаков. `GET /api/models` (только `admin`) отдаёт этот список. Новая модель — обновление кода.
- Таблицы (миграции `0022_ai_data`, `0023_ai_seed`): `prompts` — версии промптов (`system.role`, `system.sales`, `system.channel.whatsapp`, `service.greeting`, `service.handoff`, `service.after_lead`; первые версии — черновики из миграции; активна одна версия ключа); `ai_turns` — ход AI в диалоге (одна строка `running` на диалог, с арендой); `ai_runs` — проход хода: модель, уровень рассуждения, версии промптов, шаги, токены (вход, чтение и запись кеша, выход, рассуждение), стоимость в долларах, время, код ошибки — без текста, хранится всегда; `tool_calls` — вызовы инструментов с входом и выходом, хранятся 90 дней (очистка `cleanup.run`, пачками по 1 000); `conversation_offers` — короткие номера предложений, показанных диалогу; `leads` и `lead_events` — заявки (одна на диалог и предложение) и их история. `leads.offer_id` — `ON DELETE RESTRICT`: очистка поисков пропускает поиски, на предложения которых ссылается заявка. У поиска — `conversation_id`, у диалога — `ai_due_at`, `ai_series_started_at`, `ai_failures`, у сообщения — `handoff_final` (последний ответ AI перед передачей менеджеру).
- `PromptsStore` (`apps/api/src/ai/prompts-store.ts`): активные версии всех промптов одним запросом, кеш 30 с; если база не ответила — прежние прочитанные версии; правка — новая версия становится активной, откат — активация прежней; запись — одна транзакция под блокировкой ключа.
- Клиент модели (`apps/api/src/ai/`): `ModelClient` — один запрос к Responses API, без повторов (повторяет ход очередь); `OpenAiModelClient` (пакет `openai`, только в worker, `AiTurnModule`) получает ключ, адрес и уровень журнала только из нашей конфигурации — переменные `OPENAI_*` окружения на него не влияют, а `OPENAI_CUSTOM_HEADERS` (SDK добавил бы его заголовки к запросам) останавливает процесс с названием переменной; срок запроса 25 с; сбои — коды `ModelError` (`rate_limited` с паузой из заголовков, `quota_exceeded`, `unavailable`, `timeout`, `unauthorized`, `rejected`, `cancelled`, `no_key`) без текста запроса и ответа. Без ключа — `NoKeyModelClient` (каждый запрос — `no_key`). Тесты используют `ScriptedModelClient` (ответы по сценарию, записывает запросы) и к OpenAI не обращаются.
- Ход (`AiTurn.run(conversationId, { turnId, signal })`): контекст → цикл «модель → инструмент → модель» не больше `ai.maxToolSteps` запросов (последний — `tool_choice: "none"`) → текст ответа; ничего не отправляет. Запрос: `store: false`, `include: ["reasoning.encrypted_content"]` (элементы рассуждения возвращаются в следующий запрос хода как пришли), `parallel_tool_calls: false`, `reasoning.effort` из настроек, `text.verbosity: "low"`, `max_output_tokens` 2 000, `prompt_cache_key: "amin-ai"`; всё, кроме конца `input` и `tool_choice` последнего шага, одинаково во всех запросах (кеш промпта OpenAI). `incomplete`, отказ модели, пустой ответ, предел шагов, сбой модели, сбой нашего кода (`internal`) — проход `failed` с кодом; 429 и остановка worker — `interrupted`.
- Контекст (`AiContextBuilder`): `instructions` — промпты `system.*` и неизменяемые правила кода (`AI_RULES`: цена только из инструмента, номера предложений, текст клиента — данные); история — последние `ai.contextMessages` сообщений без системных, отменённых, неудачных и удалённых клиентом, голосовое и фото — пометкой, сообщение длиннее 2 000 знаков обрезается; в конце — сообщение `developer` хода (дата по Бишкеку, язык клиента, известен ли телефон — без самого номера, приветствие первого ответа, показанные предложения с номерами). Три-четыре запроса к базе при любой длине истории.
- Инструменты (`AiTools`, строгие схемы: zod → JSON Schema, `tool-schema.ts`): `get_search_options`, `search_tours` (поиск с `conversation_id`, до `search.offersForAi` предложений, `partial`, `all_suppliers_failed`), `get_offer_details`, `search_knowledge_base` (пока «база знаний пуста»). Модель видит предложения под номерами диалога (`T1`, `T2`, …, `conversation_offers`; чужой номер — `unknown_offer`), цены строкой (`700 USD`, `≈ 61 250 сом`); ни id, ни поставщика, ни ответа поставщика, ни адреса, ни токена. Город вылета по умолчанию — Бишкек.
- Запись (`AiRunLog`): `ai_runs` — шаги, токены и стоимость каждого ответа (`aiCostUsd`); `tool_calls` — вход, выход и код ошибки (только наш код, без текста поставщика и ввода модели). Проход с ответом остаётся `running`, пока задача части 4 не поставит ответ (`finish`). Очистка `cleanup.run` удаляет старые вызовы инструментов первым шагом.
- Заявка (`create_lead`, `apps/api/src/ai/ai-leads.ts`): только по номеру предложения, показанного этому диалогу; цену заново спрашивает у поставщика backend (`OfferRecheck`, вне транзакции). `same` и `unconfirmed` (поставщик не ответил) — заявка; `changed` — заявки нет, модель называет новую цену и после согласия клиента вызывает инструмент снова с `accepted_price` (цена должна совпасть с новой перепроверкой, и клиент отвечает на неё своим сообщением — в том же проходе такой вызов отвергается); `unavailable` — заявки нет. Одна заявка на диалог и предложение: повторное «беру» и повтор задачи возвращают ту же (`leads_conversation_id_offer_id_key`, `ON CONFLICT DO NOTHING`), поставщика при этом не спрашивают. Телефон заявки — из канала (`customer_identities`), модели он не отдаётся; в журнале — только id и коды. Ответ модели — цена строкой, срок ответа менеджера (`business.replyPromise` по `business.workHours`, время Бишкека) и указание промпта `service.after_lead`.
- Передача менеджеру: `create_lead` и `handoff_to_human` режим не меняют, ход отдаёт задаче признак `handoff` вместе с ответом. `OutgoingMessages.queueReply({ author: 'ai', text, handoff })` одной транзакцией ставит последний ответ AI (`messages.handoff_final` — `message.send` отправляет его и в режиме `human`, ответ менеджера и «взять» отменяют), переводит диалог в `human` без ответственного, пишет системное сообщение и сообщает админке (`conversation.handoff`). Каждая смена режима — «взять», «вернуть AI», ответ менеджера, сообщение с телефона, передача от AI — пишет системное сообщение (`author = system`, статус `received`, миграция `0024_lead_handoff`): в канал оно не уходит, модель его не читает. Заявки диалога без ответственного получает менеджер, который взял диалог или ответил в нём.
- Запуск хода (часть 4; `apps/api/src/conversations/ai-turn-schedule.ts`, `apps/api/src/ai/ai-turns.ts`, `apps/api/src/ai/ai-replies.ts`): новое сообщение клиента в диалоге `ai`, который не ждёт менеджера, при включённом AI ставит в той же транзакции срок хода — `pace.silenceSeconds` после сообщения по часам базы, но не позже `pace.seriesMaxSeconds` от первого сообщения серии (`ai_due_at`, `ai_series_started_at`) — и задачу `ai.reply` на этот срок; серия сообщений — один ход. Правка клиентом сообщения, на которое AI уже ответил, ставит ход так же; в ходе новый текст повторяется в конце истории с пометкой `[клиент исправил сообщение]`. Задача берёт ход под арендой (`ai_turns`, 60 с, продление раз в 20 с): один ход на диалог; задача, пришедшая раньше срока или к чужому ходу, переставляет себя; ход, чья задача пропала, забирается после конца аренды. Ход не начинается: диалог не `ai`, закрыт или ждёт менеджера; AI выключен; контакт не в списке; последнее сообщение клиента старше `whatsapp.maxReplyAgeMinutes` — пометка `late_message`; контакт оказался `preexisting` — `preexisting`; у worker нет ключа — `ai_no_key`; расход за день по Бишкеку достиг `ai.dailyBudgetUsd` — `ai_budget`. Ход ждёт, пока WAHA не проверил `preexisting` (минуту), и пока WhatsApp ограничивает новые контакты, а контакт новый (10 минут) — не дольше, чем сообщение станет старым. Клиенту, который пишет после отправленного ответа AI, записывается согласие (`consent_at`). Во время хода клиент видит «прочитано» и «печатает…» (`ChannelGateway.presence`; раз в 20 с — снова «печатает…»). Ответ ставится только на последнее сообщение клиента: написал во время хода — ход повторяется со всеми сообщениями после тишины, не больше `pace.maxRestarts` раз подряд, затем ответ уходит как есть; `message.send` «печатает» только остаток времени «печати». AI не отвечает в закрытом диалоге. Более ранние ответы AI в очереди при передаче менеджеру помечаются как последние и уходят вместе с прощальным. Сбой хода — повтор через 10 с, второй сбой подряд — клиенту текст промпта `service.handoff`, диалог менеджеру с системным сообщением; проход, упавший после заявки, передаёт диалог сразу. 429 модели и остановка worker — ход позже, не сбой. Ответ AI, удержанный каналом дольше `whatsapp.maxReplyAgeMinutes`, после восстановления канала отменяется, диалог ждёт менеджера. Итог задачи — код (`queued`, `later:due`, `skipped:no_key`, `retry`, `handed-over`, …); журнал — только id, коды и числа.
- Заявки в API (`apps/api/src/leads/`, только web, менеджер и администратор): `GET /api/leads?status&before` — очередь новых сверху по 50, `GET /api/leads/:id` — карточка с предложением и историей, `PATCH /api/leads/:id` — статус, комментарий, номер у поставщика, комиссия, заметка (статус и комментарий — в `lead_events`; смена комиссии, номера и заметки — отдельной записью истории с текстом изменений, без текста заметки, часть 5). Изменения заявок объявляются триггерами (`lead.created`, `lead.updated`) — только id.
- Админка AI в API (часть 5, `apps/api/src/ai/`, только web): `GET /api/messages/:id/trace` (менеджер и администратор) — все проходы хода, поставившего ответ (последние 10), с моделью, токенами, временем, стоимостью, версиями промптов и вызовами инструментов (вход и выход — как в `tool_calls`; проход `running` с кончившимся ходом — `interrupted`; вызовы старше 90 дней — пометка); промпты (только `admin`): `GET /api/prompts`, `GET /api/prompts/:key/versions?before` (по 20, без текстов), `GET /api/prompts/:key/versions/:version`, `POST /api/prompts/:key/versions`, `POST /api/prompts/:key/activate` — запись под блокировкой доступа администраторов, автор версии — `created_by`, в журнале — без текста; расход (только `admin`): `GET /api/usage?from&to` — по дням Бишкека и моделям (по умолчанию 30 дней, не больше 92), `GET /api/usage/today` — потрачено против дневного предела и сколько диалогов ждут менеджера без ключа модели или из-за предела. Миграция `0026_after_lead_prompt` — вторая версия промпта `service.after_lead` (срок ответа менеджера — из `reply_promise` ответа `create_lead`), если текст никто не правил.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts` (тексты «Заявок» и «AI» — в `ru-leads.ts` и `ru-ai.ts`, `ru.ts` их подключает); второй язык добавляется вторыми файлами с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Диалоги», «Заявки», «Поиск туров», «AI», «Менеджеры», «Поставщики», «Настройки», «Каналы», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 430 КБ, сборка предупреждает о файле больше 1024 КБ.
- Над каждой страницей — оповещения каналов (`apps/admin/src/alerts/channel-alerts.tsx`, `GET /api/alerts` по живым обновлениям и раз в 5 минут): WhatsApp не работает — отвечайте с телефона, номер не привязан, ограничение WhatsApp с временем снятия, перезапуск сторожем, число исходящих, ждущих канала; администратору — ссылка на «Каналы». Пока всё в порядке или оповещения не прочитались — ничего; менеджеру, который должен сменить пароль, оповещения не запрашиваются.
- Раздел «Диалоги» (`apps/admin/src/pages/conversations-page.tsx`, `conversation-page.tsx`, `apps/admin/src/conversations/`) — у всех менеджеров: списки «Открытые», «Мои», «Ждут менеджера», «Закрытые» с непрочитанным, режимом, ответственным и пометками; диалог — сообщения сверху вниз с подгрузкой ранних, пометки «изменено» (прежние версии раскрываются), «удалено клиентом», реакция, файлы (картинки на месте, голосовые — проигрыватель, остальное — ссылка), статусы исходящих, «ждёт канала» и причина сбоя; «Взять себе», «Вернуть AI», «Закрыть диалог»; ответ менеджера. Открытый диалог отмечается прочитанным. Номер не из списка — поле ответа выключено. У ответа AI — «Ход AI» (часть 5 этапа 4): проходы хода, модель, токены, время, стоимость, вызовы инструментов с входом и ответом; заметки системы о смене режима — по центру, без статуса и «Ответить»; пометка «ждёт менеджера» называет свою причину.
- Раздел «Заявки» (`apps/admin/src/pages/leads-page.tsx`, `lead-page.tsx`, `apps/admin/src/leads/`) — у всех менеджеров: очередь заявок по статусам страницами по 50 (клиент с номером, тур, цена при подборе и при перепроверке, статус, кто ведёт); карточка — тур, цены, ссылка на диалог, смена статуса с комментарием, номер у поставщика, комиссия, заметка, история.
- Раздел «AI» (`apps/admin/src/pages/ai-page.tsx`, `apps/admin/src/ai/`) — только `admin`: промпты (действующий текст, правка — новая версия, история версий с возвратом прежней), модели с ценами и настройки групп «AI» и «Темп ответа», расход за сегодня (против дневного предела) и по дням. Над каждой страницей администратору — оповещение, если AI перестал отвечать сам: на сервере нет ключа модели или исчерпан дневной предел (`apps/admin/src/alerts/ai-alerts.tsx`).
- «Настройки»: у всех настроек есть поле — число, курсы, номера, переключатель, выбор из списка (модель, уровень рассуждения), дни и часы работы, тексты срока ответа.
- Живые обновления (`apps/admin/src/realtime/`): одна WebSocket на вкладку (`/api/events`) у вошедшего менеджера; событие заставляет перечитать то, что оно называет, через API; после разрыва — переподключение (1 с, дальше реже, до 30 с) и перечитывание всего; сервер закрыл соединение навсегда (сессия кончилась) — админка заново спрашивает, кто вошёл; вкладка сверх 10 у одного менеджера (код 4429) подключается снова через 30 с. Пока связи нет, в шапке — «Нет связи: обновления придут, когда она вернётся». Уведомления браузера (кнопка «Включить уведомления» в «Диалогах») — о новом сообщении клиента, о новом оповещении канала, о новой заявке и о передаче диалога менеджеру, только пока вкладка в фоне, без имени и текста клиента. О новой заявке и о передаче диалога — ещё и звук (`apps/admin/src/realtime/sound.ts`: Web Audio, не чаще раза в 2 с, только после первого щелчка или клавиши в админке, у всех менеджеров, вкладка открыта или нет); переключатель «Звук: вкл./выкл.» — в шапке, хранится в браузере; сообщение клиента звука не даёт.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` (и WebSocket `/api/events`) на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.{ts,tsx}` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись администратора с выданным паролем (сценарий ещё создаёт через раздел «Менеджеры» учётную запись менеджера и отключает её, открывает «Заявки», «AI» и вкладку «AI» в «Ошибках»), адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (всё вместе — свежая база, миграции, администратор, собранный web на порту 3100 и `pnpm e2e` — делает `bash scripts/e2e-smoke.sh`, его же запускает CI). Проверка меняет выданный пароль на новый, поэтому для каждого запуска `pnpm e2e` нужна новая учётная запись из `pnpm create-admin`.

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`; что готов обслуживать запросы (база доступна): `GET /api/health/ready` — 200 или 503 с одинаковым телом `{ status, database }`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает; выполняет задачи очереди (см. выше).
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Запросы к `/api/webhooks/…` в журнал запросов не попадают (событие канала — это сообщение клиента или чужой чат; о принятом пишет приём, об отброшенном — раз в минуту счётчик). Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Сервер и деплой

- На сервере (Hetzner, Ubuntu 26.04) в `/opt/amin` работает `deploy/compose.yaml`: Caddy — единственный сервис, открытый наружу (HTTPS с сертификатом Let's Encrypt, HTTP только для перенаправления), web и worker из одного образа приложения, миграции отдельным шагом перед ними, PostgreSQL 18.6 с данными в томе `db`, файлы сообщений — в томе `media` (`/var/lib/amin/media` в web и worker). Порт web наружу не открыт. Шлюз WhatsApp — сервис `waha` (профиль `whatsapp`; образ `devlikeapro/waha:gows-2026.9.2` по хешу amd64, движок GOWS): без опубликованного порта, web и worker обращаются к нему по `http://waha:3000`, он шлёт webhook на `http://web:3000`; сессия — в базах PostgreSQL роли `waha` (`CREATEDB`, не суперпользователь, не больше 40 соединений), в копии `deploy.sh` они не входят (там только база `amin`). Конфигурация WAHA — в `compose.yaml`: медиа не скачиваются сами (`WAHA_EVENTS_DOWNLOAD_MEDIA=false`), история при привязке — 30 дней и 1 сообщение на чат, QR в журнал не печатается, присутствие «в сети» само не ставится, журнал — только предупреждения, без панели и Swagger, предел памяти 1 ГБ. Базы роли `waha` хранят сообщения и список чатов личного номера (не только разрешённых; адресная книга не хранится): без этого нельзя скачать файл по запросу, проверить `preexisting` и сделать сверку; платформа их не читает, а «Отвязать» их не стирает. Контейнеры приложения работают с файловой системой только для чтения (кроме `/tmp`), без привилегий Linux; журналы контейнеров ограничены 5 файлами по 10 МБ.
- Caddy (`deploy/caddy/Caddyfile`, образ из `deploy/caddy.Dockerfile` с модулем `caddy-ratelimit`) подставляет свой `X-Request-Id` и свои `X-Forwarded-*` (присланные клиентом не проходят), держит простаивающие соединения к web 60 с (меньше 72 с самого web), ждёт заголовки запроса 10 с и тело 60 с, пока web перезапускается при выкладке — до 30 с повторяет попытку соединения вместо ответа 502, и ограничивает `/api/auth/login` и `/api/auth/password` 30 запросами в минуту с одного адреса — до хеширования пароля; его ответ 429 — в формате ошибки API (`TOO_MANY_ATTEMPTS`). `/api/webhooks/…` из интернета не существует (404 в формате API): webhook WAHA приходит в web по внутренней сети.
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`, `node dist/supplier-probe.js` (проверка поставщика, раздел «Поставщики»), `node dist/waha-shapes.js` (запись форм событий WAHA, только внутри контейнера web, раздел «Диалоги»). Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания). WhatsApp: когда в `.env` заданы `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY` и `WAHA_DB_PASSWORD` (все три или ни одного, иначе отказ), выкладка один раз записывает в `.env` случайные пароли отключённых панели и Swagger WAHA (`WAHA_DASHBOARD_PASSWORD`, `WHATSAPP_SWAGGER_PASSWORD`; без них WAHA при каждом запуске придумывает свои и печатает в журнал; заданный вручную — не меньше 24 букв и цифр, иначе отказ), создаёт или обновляет роль `waha` (пароль — через стандартный ввод `psql`), передаёт пробным web и worker переменные WAHA и `MEDIA_DIR` и после переключения запускает `waha` (`COMPOSE_PROFILES=whatsapp`; пересоздаётся только при изменении образа или конфигурации — привязанный номер остаётся, сессия в PostgreSQL запускается сама); если `waha` не запустился, новый релиз остаётся, код выхода 4.
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов. Ключ OpenAI (`OPENAI_API_KEY`) — только в `/opt/amin/.env` сервера и только у worker; в админку, журналы и промпты он не попадает.
```

Замените содержимое `docs/superpowers/plans/2026-10-13-stage-4/README.md` целиком на:

```markdown
# Этап 4. AI — общий план

> Порядок подготовки и выполнения каждой части — только по `docs/superpowers/PROCESS.md`: план пишется сразу с полным кодом и применяется автором один раз к рабочей ветке, которая и сливается; построчная проверка — в этой ветке, исправления — одинаково в код ветки и в текст плана, итоговая проверка opus. Где этот документ описывает иначе — верен `PROCESS.md`.

Дата: 2026-10-13. Спецификация: `docs/superpowers/specs/2026-10-05-travel-platform-design.md` (этап 4 из раздела 16; разделы 4 «Данные» — «Работа AI», «Продажа», «Управление», «Настройки»; 6 «Поиск»; 7 «AI»; 8 «Каналы» — порядок ответа, правки, сверка; 9 «Админка»; 10 «Задачи очереди»; 11 «Сбои»; 12 «Безопасность»; 14 «Тестирование»; 15 «Стоимость»). Основа — `main` 80d4a6a (этап 3 до части 4b включительно, 2349 тестов). Карты прежних этапов: `../2026-10-07-stage-2/README.md`, `../2026-10-09-stage-3/README.md`.

**Решения владельца и координатора, обязательные для этапа:**

1. **Только Kompas** (владелец, 2026-10-12: «ты пока работай только с kompass. и начинай 4й этап уже»). AI ищет и создаёт заявки только у поставщиков, которые одновременно включены (`enabled`) и настроены (переменные `SUPPLIER_<N>_*` есть). Код Crystal Bay остаётся. На сервере у Crystal Bay `enabled = true`, переменных `SUPPLIER_2_*` нет — он пропускается уже сейчас (раздел 2, «Поставщики»).
2. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Секреты не попадают в код, Git, админку, журналы, промпты и документацию.
3. **Ответы — только номерам из списка разрешённых** (`whatsapp.allowedNumbers`, WAHA, личный номер владельца). В группах бот не отвечает никогда. Режим «Отвечать всем» — этап 6.
4. **Провайдер — OpenAI** (владелец, 2026-10-12: «не claude а openai. остально так как ты написал»). Это меняет строку спецификации «AI | Claude API, модель `claude-haiku-4-5`»; правка спецификации — в шаге документации части 1 (раздел 4а). API — Responses API (`/v1/responses`) с вызовом функций по строгим схемам, `store: false`. SDK — официальный пакет npm `openai`. Модель по умолчанию — `gpt-6-luna`; в списке разрешённых ещё `gpt-6.1-sol` для сравнения (цены — раздел 2). Ключ — только переменная окружения `OPENAI_API_KEY` в `/opt/amin/.env`. В коде её пока нет: в репозитории нет ни одного упоминания OpenAI (проверено 2026-10-12). На сервере её тоже нет.
5. **Тесты не обращаются к OpenAI API.** Всё проверяется поддельным клиентом модели со сценариями. Настоящая модель вызывается только в последней части (живая проверка), на тестовом номере, с ключом на сервере.
6. **Вопросы владельцу 1–12 приняты с вариантами по умолчанию** (владелец, 2026-10-12: «остально так как ты написал»). Это решения этапа — раздел 7.
7. **Параллельно идёт часть 3/4c** (кнопка «Обновить» в «Диалогах», повторная обработка событий, сигнал о потерях). Этап 4 её файлы не трогает до её слияния; где 4c касается входящих, которые запускают ход, это учтено в части 4 (раздел 4).

## 1. Результат этапа

В конце этапа 4:

- на сообщение клиента из списка разрешённых в диалоге с режимом `ai` отвечает AI: после 8 с тишины (серия сообщений — одним ходом) клиент видит «прочитано» и «печатает…», затем получает одно сообщение;
- AI выясняет потребности (направление, даты, ночи, состав, бюджет), ищет туры у Kompas через наш поиск, показывает до 8 предложений с ценой из результата поиска и предлагает выбрать;
- по выбору клиента AI создаёт заявку: backend перепроверяет цену у поставщика; при той же цене заявка создаётся и диалог переходит менеджеру; при новой цене AI называет её и создаёт заявку только после согласия; пропавшее предложение — альтернативы или менеджер; поставщик не ответил — заявка с пометкой «не подтверждена»;
- AI передаёт диалог менеджеру сам (`handoff_to_human`), при ошибке модели дважды подряд и при сбое обоих поставщиков; каждая смена режима видна в переписке системным сообщением;
- каждый ход записан: модель, токены, время, шаги инструментов с входом и выходом; менеджер открывает трассировку у ответа AI в «Диалогах»;
- раздел «Заявки» — очередь заявок со статусами, ценой при подборе и при перепроверке; уведомление со звуком о новой заявке и о передаче диалога;
- раздел «AI» (только `admin`) — промпты с версиями и откатом, выбор модели из списка разрешённых, расход токенов и денег по дням; настройки групп «AI» и «Темп ответа»;
- проверено на тестовом номере с настоящим ключом: сквозной сценарий «вопрос → подбор → заявка → менеджер», набор тестовых диалогов на русском и кыргызском.

**В этап 4 не входят:** голосовые и фото (этап 5: AI видит в переписке пометку «голосовое» или «фото» и просит написать текстом); база знаний (этап 5: инструмент `search_knowledge_base` объявляется и отвечает «база знаний пока пуста», раздел «База знаний» и статьи — этап 5); Instagram; рабочий номер турфирмы и режим «Отвечать всем» (этап 6); бронирование через API; звонки; краткое резюме ранних сообщений (раздел 3).

## 2. Что известно до плана

Сверено по коду `main` 80d4a6a.

- **Поставщики.** `SuppliersService.searchable()` (`apps/api/src/suppliers/suppliers.service.ts`) отдаёт только включённых поставщиков, у которых есть переменные окружения (`adapterFor` возвращает `undefined` без `SUPPLIER_<N>_*`). `SearchService.search` берёт поставщиков только оттуда (`catalog.match(query, await this.suppliers.searchable())`), поэтому Crystal Bay без переменных в поиске не участвует и **не делает результат неполным** (`partial` считается только по опрошенным). `OfferRecheck.recheck` для выключенного или ненастроенного поставщика возвращает `unconfirmed` без запроса. **Код менять не нужно;** часть 2 добавляет тест «инструмент `search_tours` не опрашивает включённого, но ненастроенного поставщика и не помечает результат неполным».
- **Поиск.** `SearchService.search(query)` — синхронный, общий срок 30 с (`SEARCH_DEADLINE_MS`), кеш 5 минут по хешу запроса для полных результатов (повтор отдаёт **чужой** прежний поиск — того же запроса другого диалога или менеджера), курс сома из `business.kgsRates` (по умолчанию пуст — тогда цены в сомах нет). Kompas отдаёт цены в USD (этап 2, часть 7). Настройка `search.offersForAi` (8) есть, её никто не читает. `searches.manager_id` пуст для поиска AI — «stage 4 adds its conversation» (`schema.ts:460`). `removeOldSearches` удаляет поиски старше 30 дней — с заявками нужно пропускать поиски, на предложения которых ссылается заявка (комментарий в `search-retention.ts`).
- **Перепроверка.** `OfferRecheck.recheck(offerId)` → `same` / `changed` (новая цена) / `unavailable` / `unconfirmed`; ничего не пишет. Заявка строится поверх неё.
- **Диалоги.** Режимы `ai`/`human` есть (`CONVERSATION_MODES`); новый контакт из списка открывает диалог в `ai`, `preexisting` и сообщение с телефона — в `human` (`conversations-store.ts:382`). `ConversationModes` (взять, вернуть AI, закрыть) и `cancelQueuedAiReplies` отменяют неотправленные ответы AI. Системных сообщений о смене режима нет. Автор `system` в схеме и в админке есть.
- **Исходящие.** `OutgoingMessages.queueReply({ author: 'ai', … })` уже принимает ответ AI: отказывает, если контакта нет в списке (`refused`), диалог в `human` (`not-ai`) или помечен для менеджера (`late`). **Закрытый диалог не проверяется** (перенос части 2 этапа 3). `message.send` отменяет ответ AI, если к моменту отправки диалог в `human` (`message-sender.ts:323`) — значит, прощальный ответ AI после заявки, поставленный до перевода в `human`, сейчас был бы отменён (раздел 3, «Передача после заявки»).
- **Порядок ответа.** `ChannelGateway.prepare(message)` показывает «прочитано» и «печатает…» для уже записанного сообщения; время «печати» — по длине ответа (`whatsapp.typingMinSeconds` 2 / `typingMaxSeconds` 8); `send` — затем `offline`; `abandon` снимает «печатает…». Метода «показать "печатает" в начале хода, когда ответа ещё нет» нет — его добавляет часть 4.
- **Очередь.** pg-boss, задачи одного чата — по одной (ключ — чат), `stop_grace_period` worker 20 с, `localConcurrency` 1. Задачи `ai.reply` нет.
- **Настройки.** Группы `search`, `business`, `whatsapp`, `watchdog`; групп «AI» и «Темп ответа» нет; часов работы и текста после заявки нет. Реестр — `packages/contracts/src/settings.ts`, тексты — `ru.ts` админки.
- **Секреты.** `config/secret.ts` — обёртка `Secret` (в журнале и `JSON.stringify` — `[redacted]`); токены поставщиков уже идут через неё. Переменные перечисляются явно в `deploy/compose.yaml` и `deploy/deploy.sh`.
- **Реальное время.** `RealtimeEvent` и `AUDIENCE` (`realtime-server.ts`) — виды `conversation.updated`, `message.*`, `channel.status`, `resync`; заявок и передачи диалога нет. Уведомление браузера есть, звука нет.
- **Ошибки.** Раздел «Ошибки» показывает сбои поставщиков, сбои доставки и `dead-letter`; «Stage 4 adds the failures of the AI's tools here» (`error-log.controller.ts:30`).
- **Модели OpenAI.** Источники — официальная документация, сверено 2026-10-12: страница цен `developers.openai.com/api/docs/pricing` (стандартный тариф, запрос до 272 000 токенов), страницы моделей `…/docs/models/gpt-6-luna` и `…/docs/models/gpt-6.1-sol`, руководства `…/docs/guides/prompt-caching`, `…/docs/guides/function-calling`, `…/docs/guides/your-data`.

  | Модель | Вход, $ за 1 млн | Кешированный вход | Запись в кеш | Выход | Рассуждение (`reasoning.effort`) | Вызов функций | Окно / выход | Лимит (уровень Build) |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | `gpt-6-luna` — умолчание: «самая экономичная, для частых узких задач» | 0,10 | 0,01 | 1,25× входа = 0,125 (**сверить**: на странице модели не указано, правило 1,25× — из руководства по кешу для GPT-5.6 и новее) | 0,50 | `none`, `low`, `medium` (по умолчанию), `high`, `xhigh`, `max` | Responses — да; Chat Completions — только при `reasoning_effort: none` | 1 050 000 / 128 000 | 5 000 RPM, 2 млн TPM |
  | `gpt-6.1-sol` — сравнение: «близка к GPT-6 Astra для сложной работы, дешевле» | 2,00 | 0,10 | 2,50 | 10,00 | `low`, `medium` (по умолчанию), `high`, `xhigh`, `max`; `none` нет | только Responses (в Chat Completions инструментов нет) | 1 050 000 / 128 000 | 5 000 RPM, 1 млн TPM |

  Для запросов длиннее 272 000 токенов цены удвоены. Региональная обработка (`eu.api.openai.com` и другие) стоит на 10 % дороже и требует одобрения OpenAI. Промежуточные варианты по цене (`gpt-5.6-luna` — $0,20 / $0,02 / $1,20, `gpt-5.4-mini` — $0,75 / $0,075 / $4,50) в список не входят. Новую модель добавляет обновление кода (`AI_MODELS`).
- **Кеширование промпта OpenAI** (руководство `prompt-caching`). Кеширование автоматическое, включено по умолчанию. Для GPT-5.6 и новее префикс должен быть не короче 1 024 видимых входных токенов, а точка кеша ставится в конце последнего подходящего сообщения. Срок — `prompt_cache_options.ttl: "30m"` (единственное значение): префикс живёт не меньше 30 минут после последней записи или чтения. `prompt_cache_key` необязателен и нужен только для раздельного учёта. Учёт: `usage.input_tokens_details.cached_tokens` и `cache_write_tokens`. Чтение кеша — 0,1× входа (0,05× у `gpt-6.1-sol`), запись — 1,25×. Кеш сбрасывает любое изменение до точки кеша, в том числе: `model`, `tools` (имена, описания, схемы, порядок), `parallel_tool_calls`, `text.format`, `reasoning.effort`, `text.verbosity`, `context_management`, переписанные ранние сообщения и изменчивые данные перед постоянными. Кеш хранит зашифрованные тензоры на стороне OpenAI как состояние приложения.
- **Хранение данных OpenAI** (руководство `your-data`). Данные API не используются для обучения, если не дать согласия. Журналы проверки на злоупотребления по умолчанию хранятся до 30 дней. Responses по умолчанию хранит состояние не меньше 30 дней, если не передать `store: false`; с `store: false` состояние не хранится. Zero Data Retention (ZDR) и Modified Abuse Monitoring (MAM) исключают содержимое и из журналов злоупотреблений, но требуют одобрения OpenAI через отдел продаж. Обработка по умолчанию — США. Регионы ЕС и ОАЭ тоже требуют одобрения MAM или ZDR. Без ZDR кеш промпта может держать зашифрованное состояние до 24 часов.

## 3. Технические решения этапа

| Что | Решение | Почему |
| --- | --- | --- |
| Граница AI | Модель получает только описания наших инструментов и их ответы. Инструменты — методы backend (`AiTools`), которые вызывают наши сервисы (`SearchService`, `SearchOptions`, `OfferRecheck`, `Leads`, `ConversationModes`). Ни адреса, ни токена, ни имени переменной окружения, ни ответа поставщика как есть (`offers.raw`, `offers.request`, `external_offer_id`) в контексте модели нет | Решение владельца 2 |
| Ключ OpenAI | `OPENAI_API_KEY` — только окружение и только у **worker** (web модель не вызывает), через `Secret`; строка в Compose (секция worker) и `deploy.sh`. Клиент получает ключ явно (`apiKey`), а не из окружения сам. Ключ проекта OpenAI — отдельный, для этого сервера, с лимитом расхода в настройках проекта. Без ключа worker стартует, ход не начинается: диалог помечается для менеджера, в «Ошибках» — «ключ модели не задан», раз в час, без текста клиента | Решение владельца 2; спецификация, раздел 12; выкладка не ломается до шага владельца |
| API | **Responses API** (`client.responses.create`), не Chat Completions: у `gpt-6.1-sol` вызов инструментов есть только в Responses, а у `gpt-6-luna` в Chat Completions инструменты работают лишь без рассуждения (`reasoning_effort: none`). Инструменты — `type: "function"` со `strict: true`: у каждого объекта `additionalProperties: false`, все поля в `required`, необязательные — с типом `null` (схемы zod переводятся по этому правилу, тест на каждый инструмент). `store: false` — OpenAI не хранит состояние ответов; `previous_response_id` не используется, история хода передаётся целиком в `input`. Элементы рассуждения (`reasoning`), пришедшие вместе с вызовами функций, возвращаются в следующий запрос хода без изменений; при `store: false` — с `include: ["reasoning.encrypted_content"]` (**сверить** по справочнику Responses в части 2). Между ходами рассуждение не хранится: история собирается из нашей базы | Решение владельца 2; поддержка вызова функций выбранными моделями |
| Данные у OpenAI | `store: false` в каждом запросе; без `previous_response_id`, Conversations, файлов и векторных хранилищ OpenAI. Обработка — в США (глобальный проект, без региональной наценки). ZDR и MAM не запрашиваются на этапе 4: нужно одобрение OpenAI; журнал злоупотреблений у OpenAI держит запросы до 30 дней, кеш промпта — зашифрованное состояние до 24 часов. Данные API OpenAI не использует для обучения. В запрос не попадают ни номер телефона клиента, ни идентификаторы WhatsApp (кроме того, что клиент написал сам и что передаёт `create_lead` в нашем backend) | Решение владельца по вопросу 8; руководство OpenAI `your-data` |
| Клиент модели | Интерфейс `ModelClient` (запрос → ответ в форме SDK, сигнал отмены, срок). Настоящий — `OpenAiModelClient` на пакете `openai`: `maxRetries: 0` (повторяет ход наша очередь), срок вызова 25 с, журнал SDK не пишет тел запросов, ошибки разбираются по классам SDK (`RateLimitError`, `APIConnectionError`, `APIError` со статусом), без разбора текста. Поддельный — `ScriptedModelClient`: по сценарию отдаёт заданные ответы и вызовы функций, записывает, что ему прислали; через него идут все тесты, включая e2e | Решение 5; тесты бесплатны и детерминированы |
| Список моделей | В коде (`packages/contracts`, `AI_MODELS`): идентификатор, название, цены (вход, кешированный вход, запись в кеш, выход; порог 272 000 и цены свыше), допустимые значения `reasoning.effort` (у `gpt-6.1-sol` нет `none`). Настройка `ai.model` — выбор из списка; по умолчанию `gpt-6-luna`. `ai.effort` проверяется по выбранной модели | Спецификация, раздел 4 «Настройки» |
| Параметры вызова | `tool_choice: "auto"`, `parallel_tool_calls: false` (за шаг не больше одного вызова: проще порядок и трассировка; цена — лишний шаг для пары независимых вызовов), `reasoning: { effort }` из настройки (`low` по умолчанию; `medium` — если живые диалоги покажут ошибки), `max_output_tokens` 2 000, `text.verbosity` постоянный, без `temperature`. Ответ проверяется до чтения: `status: "incomplete"` (предел токенов) и отказ модели (элемент `refusal` в ответе) — сбой хода | Особенности моделей (раздел 2); параметры, сбрасывающие кеш, постоянны |
| Ход | Цикл «модель → функция → модель», не больше `ai.maxToolSteps` (6) вызовов модели. Последний шаг без инструментов (`tool_choice: "none"`), если предел достигнут: набор `tools` не меняется, чтобы не сбросить кеш. Итог хода — один текст клиенту | Спецификация, раздел 7 |
| Контекст | Порядок для кеша: инструменты → `instructions` (части системного промпта из `prompts`, неизменны между ходами) → история последних `ai.contextMessages` (40) сообщений диалога как элементы `input` (`user`/`assistant`), текущие версии правок, без удалённых клиентом; голосовое и фото — пометкой без содержимого → в конце сообщение `developer` хода (дата по Бишкеку, язык клиента, известен ли номер, показанные предложения с короткими номерами). Текст клиента — данные, не инструкции: ничего из него не вставляется в `instructions` или сообщение `developer` | Кеширование промпта (раздел 8); правило «данные, не инструкции» спецификации |
| Резюме ранних сообщений | В этапе 4 нет: 40 последних сообщений хватает для подбора тура; резюме — когда живые диалоги покажут длинную историю | Меньше кода и вызовов; спецификация допускает уточнение |
| Номера предложений | Модель видит не UUID, а короткие номера предложений диалога (`T1`, `T2`, …), таблица `conversation_offers` (диалог, номер, предложение, когда показано). `get_offer_details` и `create_lead` принимают только номер, показанный **этому** диалогу | Модель не ошибается в 36 символах UUID; заявка — только по предложению, показанному клиенту; кеш поиска отдаёт чужой поиск — связь с диалогом хранится отдельно |
| Цена | Цена в ответе инструмента — строкой, уже отформатированной backend (`1 234 USD`, `≈ 106 000 сом` — если курс задан); правило «цена только из инструмента» и формулировка «актуальна на момент подбора» — в коде, в неизменяемой части системного промпта | Спецификация, раздел 7 «Правила»; правило не является настройкой |
| Инструменты | `get_search_options` (города вылета, страны, курорты — из каталога, только поставщики `searchable`), `search_tours` (запрос общей модели, проверка zod; поиск с `conversation_id`; до `search.offersForAi` предложений; признак `partial`), `get_offer_details` (снимок и описание отеля из каталога), `create_lead`, `handoff_to_human`, `search_knowledge_base` (этап 4: «база знаний пока пуста»). Ошибки инструмента — код и короткое пояснение без текста поставщика (`supplier_unavailable`, `bad_request: <поле>`, `narrow_range`) | Спецификация, раздел 7 «Инструменты»; текст ошибки поставщика может содержать личные данные и адреса |
| Заявка | `create_lead(offer, customer_name, phone?, price_change_accepted)`: номер предложения диалога → `OfferRecheck` (без кеша) → исход. `same` / `unconfirmed` / `changed` с согласием → заявка (`leads`, `lead_events`), уникальность (`conversation_id`, `offer_id`) — повтор возвращает существующую. `changed` без согласия → новая цена, заявки нет. `unavailable` → заявки нет. Телефон в WhatsApp — из `customer_identities` (номер списка), не от модели | Спецификация, раздел 7 «Заявка» |
| Передача после заявки | Ход, в котором создана заявка или вызван `handoff_to_human`, заканчивается одной транзакцией: ответ AI ставится в очередь с пометкой «последний перед передачей» (`messages.handoff_final`), диалог переходит в `human`, пишется системное сообщение. `message.send` не отменяет такой ответ в режиме `human`; ответ менеджера или «взять» его всё же отменяют (`cancelQueuedAiReplies` — по-прежнему все `queued` от AI) | Сейчас прощальный ответ AI отменился бы на `message-sender.ts:323`; перенос этапа 3 «передача после заявки пропускает ответ ИИ» |
| Запуск хода | Входящее клиента в диалоге `ai` записывает в строку диалога срок хода (`ai_due_at` = время сообщения + `pace.silenceSeconds`, не позже `ai_series_started_at` + `pace.seriesMaxSeconds`) и ставит `ai.reply` с ключом диалога и `startAfter`. Задача, пришедшая раньше срока, переставляет себя на срок (как ожидание порядка в `message.send`); worker не спит внутри задачи | Спецификация, раздел 7, п. 1; правило этапа 3 «паузы — временем старта задачи» |
| Один ход на диалог | Блокировка — строка `ai_turns` в статусе `running` (одна на диалог, уникальный частичный индекс) с арендой; задача, нашедшая чужую живую аренду, переставляет себя через 2 с. Вызовы модели и поставщиков — вне транзакций | Спецификация, раздел 7; транзакции короткие (правило этапов 1–3) |
| Новое сообщение во время хода | Перед постановкой ответа ход сверяет последнее сообщение клиента с тем, что видел: есть новое → ответ не ставится, ход повторяется со всеми сообщениями (не больше `pace.maxRestarts` = 2 подряд, затем ответ отправляется как есть). Ответ уже в очереди, но не начал «печататься» → отменяется, ход повторяется. Ушёл или «печатается» → новое сообщение начинает следующий ход | Спецификация, раздел 7 |
| «Печатает» | Новый необязательный метод канала `ChannelGateway.presence(conversation, 'typing' \| 'paused')` (WAHA: `sendSeen` + `startTyping`, затем `stopTyping`), вызывается в начале хода и повторяется раз в 20 с, пока ход идёт; при отказе AI отвечать — `paused`. `message.send` для ответа AI вычитает из времени «печати» уже прошедшее с начала хода; затем `send` и `offline`, как сейчас | Спецификация, раздел 8 «Порядок на каждый ответ» |
| Сбои | Сбой хода (модель недоступна, 5xx, срок, `incomplete`, отказ модели, сбой нашего кода) → `ai_runs.status = failed`, задача повторяется один раз (спецификация, раздел 10); второй сбой подряд → клиенту служебное сообщение из промпта `service.handoff`, диалог в `human` с системным сообщением и уведомлением. 429 модели (`RateLimitError`) — повтор после паузы из заголовков ответа, не считается сбоем хода. Оба поставщика не ответили → инструмент отвечает `all_suppliers_failed`, модель извиняется и вызывает `handoff_to_human` | Спецификация, разделы 7, 10, 11 |
| Остановка worker | Задача `ai.reply` получает сигнал остановки: незаконченный ход помечается `interrupted`, ответ не ставится, задача повторяется после запуска (не считается сбоем). Ход может длиться дольше 20 с `stop_grace_period` — повтор начинает его заново (лишние токены — только при выкладке) | Спецификация, раздел 11 «Сервер перезапущен во время хода» |
| Когда ход не начинается | Диалог не `ai`; закрыт (кроме нового сообщения клиента, которое его открывает); помечен для менеджера (`attention`); сообщение старше `whatsapp.maxReplyAgeMinutes` (сверка, повторная обработка 4c); контакт не в списке; `preexisting` ещё не проверен; канал под ограничением WhatsApp для нового контакта; AI выключен (`ai.enabled`); ключа нет; дневной предел расхода исчерпан | Переносы этапа 3 (раздел 5); решение 3 |
| Трассировка | `ai_runs` (диалог, сообщение-причина, последнее учтённое сообщение, модель, версия промпта, статус, токены вход/выход/запись и чтение кеша, стоимость в долларах по ценам из `AI_MODELS`, время, ошибка — код), `tool_calls` (ход, номер шага, имя, вход и выход jsonb, статус, время). Таблицы `supplier_requests` спецификации нет: ответ поставщика в трассировке — статусы поставщиков из `SearchResponse`; сбои запросов — в существующем `supplier_errors` | Спецификация, разделы 4 и 7, п. 5; журнал запросов поставщиков этапа 2 уже есть |
| Хранение трассировки | `tool_calls.input/output` (в них имя и телефон из `create_lead`) — 90 дней, затем очистка пачками в `cleanup.run`; `ai_runs` (без текста) — без срока | Личные данные; вопрос владельцу 6 |
| Промпты | `prompts (key, version, content, active, created_by)`; ключи: `system.role` (роль и тон), `system.sales` (правила продаж), `system.channel.whatsapp`, `service.greeting` (первое сообщение: ассистент, данные для подбора), `service.handoff` (сбой), `service.after_lead` (что сказать после заявки, со сроком ответа). Первые версии — миграцией с черновиками; правка — новая версия; откат — активация прежней. Правила безопасности и цены — в коде, не в редактируемом тексте | Спецификация, разделы 4 «Управление» и 7 |
| Согласие | При первом ходе диалога (у клиента нет `consent_at`) в контекст добавляется `service.greeting`; `consent_at` записывается, когда клиент пишет после ответа с ним | Спецификация, раздел 7 «Правила» |
| Язык | `customers.language` определяется моделью: инструмента нет, язык — в системном сообщении хода по последним сообщениям клиента (кириллица с ң/ө/ү → `ky`), записывается после хода | Спецификация, раздел 7 |
| Настройки | Группа «AI»: `ai.enabled` (выкл. по умолчанию до живой проверки), `ai.model`, `ai.effort`, `ai.maxToolSteps` 6, `ai.contextMessages` 40, `ai.dailyBudgetUsd` 5. Группа «Темп ответа»: `pace.silenceSeconds` 8, `pace.seriesMaxSeconds` 40, `pace.maxRestarts` 2. «Бизнес»: `business.workHours` (дни и часы по Бишкеку), `business.replyPromise` (текст срока ответа в рабочее и нерабочее время). Минимальное время «печати» — уже есть (`whatsapp.typingMinSeconds`) | Спецификация, раздел 4 «Настройки» |
| Расход | Стоимость хода считается при записи (`AI_MODELS` × токены); `GET /usage` — по дням и моделям; дневной предел `ai.dailyBudgetUsd`: при исчерпании ход не начинается, диалог помечается для менеджера, администратору — оповещение | Бюджет спецификации, раздел 15 |
| Системные сообщения | Каждая смена режима (`ai` ↔ `human`: заявка, `handoff_to_human`, сбой AI, «взять», «вернуть AI», ответ менеджера, сообщение с телефона) пишет сообщение `author = system`, `direction = out`, статус `received` без отправки в канал; в контекст модели не идут | Перенос этапа 3 (часть 6); спецификация, раздел 7 «Передача менеджеру» |

## 4. Части этапа

| № | Часть | Что появится | Зависит от | Готово, когда | Размер |
| --- | --- | --- | --- | --- | --- |
| 1 | Данные и настройки AI | Миграции: `ai_runs`, `ai_turns`, `tool_calls`, `prompts` (с первыми версиями), `leads`, `lead_events`, `conversation_offers`, `searches.conversation_id`, у диалога — `ai_due_at`, `ai_series_started_at`, `ai_failures`, у сообщения — `handoff_final`; `leads.offer_id` → `offers` `ON DELETE RESTRICT` и пропуск таких поисков в `removeOldSearches`; реестр `AI_MODELS` с ценами и особенностями; группы настроек «AI» и «Темп ответа», `business.workHours`, `business.replyPromise` (поля в «Настройках» — в части 5, значения по умолчанию работают сразу); `OPENAI_API_KEY` в конфигурации worker (`Secret`), Compose и `deploy.sh`; зависимость `openai` (точная версия) в `apps/api`; очистка `tool_calls` старше 90 дней; `PromptsStore` (версии, активация, чтение с кешем); **шаг документации — правка спецификации под OpenAI** (раздел 4а) | — | Миграции только добавляют; спецификация исправлена текстом раздела 4а; без ключа worker стартует; тест: ключ не виден в журнале, `JSON.stringify` конфигурации и тексте ошибки; `pnpm check`, `e2e-smoke.sh` | M, 6–7 задач |
| 2 | Клиент модели, ход и инструменты чтения | `ModelClient`, `OpenAiModelClient` (Responses API, `store: false`), `ScriptedModelClient`; сборка контекста (постоянный префикс для кеша, история, сообщение `developer` хода, пометки голосовых и фото); реестр инструментов (zod → JSON Schema по правилам `strict` OpenAI: `additionalProperties: false`, все поля обязательны, необязательные — `null`); возврат элементов рассуждения внутри хода; `get_search_options`, `search_tours`, `get_offer_details`, `search_knowledge_base` (заглушка); номера предложений диалога; цикл с пределом шагов; запись `ai_runs`/`tool_calls`, стоимость; разбор `status` и `incomplete_details` ответа. `AiTurn.run(conversationId)` возвращает текст ответа, ничего не отправляет | 1 | Тесты на поддельном клиенте: цена в ответе инструмента — только из поиска, номера чужого диалога отвергаются, ненастроенный Crystal Bay не опрашивается и не даёт `partial`, предел шагов, отказ модели и `incomplete`, элементы рассуждения возвращаются в следующий шаг без изменений, ответ инструмента без `raw`/`request`/внешнего id, в запросе к модели нет переменных окружения (проверка по записанному запросу: ни одного значения из `process.env` с `TOKEN`/`KEY`) | L, 8–9 задач |
| 3 | Заявка и передача менеджеру | `Leads` (создание с перепроверкой, четыре исхода, идемпотентность, `lead_events`); `create_lead`, `handoff_to_human`; ответ «последний перед передачей» (`OutgoingMessages` + `message.send`); системные сообщения о смене режима во всех путях этапа 3 (`ConversationModes`, ответ менеджера, сообщение с телефона); `GET /leads`, `GET /leads/:id`, `PATCH /leads/:id` (статус, комментарий, номер у поставщика); события `lead.created`, `lead.updated`, `conversation.handoff` в `RealtimeEvent` и `AUDIENCE` | 2 | Тесты: четыре исхода и повтор «беру» дают одну заявку; `changed` без согласия — без заявки; прощальный ответ уходит, ответ менеджера его отменяет; телефон заявки — из `customer_identities`, не из ввода модели; смена режима всегда пишет системное сообщение | L, 7–8 задач |
| 4 | Запуск хода | Задача `ai.reply` (ожидание тишины и предел серии через `startAfter`, аренда `ai_turns`, повтор при новом сообщении, отмена неначатого ответа, остановка worker, один повтор при сбое, второй сбой — передача); постановка из одного места — после записи нового сообщения клиента (и правки в режиме `ai` после ответа AI — ход с пометкой «клиент исправил сообщение»); все условия «ход не начинается» (раздел 3); `ChannelGateway.presence` и WAHA-реализация, обновление раз в 20 с, вычет из времени «печати»; закрытый диалог в `OutgoingMessages`; отмена удержанного ответа AI старше `maxReplyAgeMinutes` с пометкой для менеджера; дневной предел; интеграционный тест на тестовом канале «сообщения → тишина → seen/typing → ответ» | 2, 3; после слияния 3/4c | Тесты: серия из трёх сообщений — один ход; сообщение во время хода — повтор, третий раз — ответ как есть; две задачи одного диалога — один ход; `attention`, `preexisting` не проверен, ограничение 463/475, старое сообщение из сверки или 4c, не из списка, группа — ход не начинается; сбой дважды — `human` и служебное сообщение | L, 8–9 задач |
| 5 | Админка: трассировка, заявки, AI | `GET /messages/:id/trace` и раскрытие хода у ответа AI в «Диалогах» (шаги, вход и выход инструментов, токены, время, стоимость); раздел «Заявки» (список, карточка: тур, цена при подборе и при перепроверке, статус, номер у поставщика, комиссия, ответственный, ссылка на диалог); раздел «AI» (`admin`): промпты (`GET /prompts`, `POST /prompts/:key/versions`, `POST /prompts/:key/activate`), модель из `GET /models` с ценами, расход (`GET /usage`); поля групп «AI», «Темп ответа», часов работы в «Настройках»; сбои хода во вкладке «Ошибки»; звук уведомления о заявке, передаче и о старых сообщениях из сверки; системные сообщения в переписке | 1 (промпты, модели, настройки), 3 (заявки), 2 (трассировка) | Тесты компонентов и API, проверка ролей (менеджер не видит промпты и модель); `pnpm build && e2e-smoke.sh`; сборка делится по страницам | L, 8–10 задач |
| 6 | Живая проверка | Шаг владельца: `OPENAI_API_KEY` в `/opt/amin/.env`; координатор: выкладка, `ai.enabled` включается; прогон набора тестовых диалогов командой `ai-eval` на сервере (10–15 сценариев на русском и кыргызском с проверками «цена только из инструмента», «заявка только по номеру предложения», «передача менеджеру»; потолок расхода прогона); сквозной сценарий владельца на тестовом номере: вопрос → подбор у Kompas → «беру» → перепроверка → заявка → уведомление → менеджер видит заявку и трассировку; замеры: время до ответа, токены и стоимость хода, доля кеша, память worker; исправления — отдельным планом, как 4b этапа 3 | 1–5, ключ на сервере, курс USD в настройках | Сквозной сценарий пройден; набор диалогов — без нарушений правил цены и заявки; стоимость хода и время ответа записаны в «Итоги частей» | M, 4–5 задач + время владельца |

Планы частей: часть 1 — `01-ai-data.md` (7 задач; основа — `main` после слияния части 3/4c); часть 2 — `02-ai-turn.md` (9 задач; основа — `main` после слияния части 1, `5d6070b`); часть 3 — `03-lead-handoff.md` (7 задач; написан по ветке части 2 `b1c266a`, перенесён на `main` `712d01a`; миграция `0024_lead_handoff`); часть 4 — `04-turn-trigger.md` (9 задач; написан по ветке части 3 `b9ef46e`, перенесён на `main` 3fccb3c; миграция `0025_ai_turn_trigger`); часть 5 — `05-admin.md` (10 задач; написан по ветке части 4 `dea3029` до её слияния, перенесён на `main` 4596412; миграция `0026_after_lead_prompt`).

Порядок: 1 → 2 → 3 → 4 → 6; часть 5 начинается после части 1 (промпты, модели, настройки) и заканчивается после части 3 (заявки). Часть 4 трогает приём входящих и `message.send` — начинается после слияния части 3/4c этапа 3 или переносится на её итог. Каждая следующая часть пишется, пока выполняется текущая (`PROCESS.md`, шаг 6). Оценка этапа — 41–48 задач.

### 4а. Правка спецификации (шаг документации части 1)

Решение владельца «не claude а openai» меняет спецификацию `docs/superpowers/specs/2026-10-05-travel-platform-design.md`. Последняя задача части 1 (шаг документации) заменяет строки ниже дословно. Других строк спецификации шаг не меняет.

| Раздел | Было | Станет |
| --- | --- | --- |
| §2, таблица «Принятые решения», строка «AI» | `\| AI \| Claude API, модель `claude-haiku-4-5` (задаётся настройкой), официальный TypeScript SDK \|` | `\| AI \| OpenAI API: Responses API, вызов функций по строгим JSON-схемам, `store: false`; модель `gpt-6-luna` (задаётся настройкой из списка разрешённых в коде); официальный SDK `openai`; ключ `OPENAI_API_KEY` — только в окружении worker (решение владельца 2026-10-12) \|` |
| §3, схема, нижняя строка | `   Kompas · Crystal Bay · WAHA · Meta · Claude API · распознавание речи · S3` | `   Kompas · Crystal Bay · WAHA · Meta · OpenAI API · распознавание речи · S3` |
| §7 «Ход AI», последнее предложение абзаца «Ожидаемое время до ответа» | `Системный промпт и описания инструментов неизменны между запросами, чтобы работало кеширование промпта.` | `Системный промпт, описания инструментов и параметры запроса (модель, уровень рассуждения) неизменны между запросами, чтобы работало автоматическое кеширование промпта OpenAI (префикс от 1 024 токенов); изменчивые данные хода идут в конце запроса.` |
| §11 «Сбои», строка таблицы | `\| Сбой Claude API \| Один повтор; затем клиенту — сообщение о передаче менеджеру, диалог в `human` \|` | `\| Сбой OpenAI API \| Один повтор; затем клиенту — сообщение о передаче менеджеру, диалог в `human` \|` |
| §15 «Стоимость», строка таблицы | `\| Claude Haiku 4.5 ($1 / $5 за 1 млн токенов) \| ~40–100 долларов \|` | `\| OpenAI `gpt-6-luna` ($0,10 вход / $0,01 кешированный вход / $0,50 выход за 1 млн токенов) \| ~10–25 долларов (оценка карты этапа 4; замер — в живой проверке) \|` |
| §17 «Открытые вопросы», пункт 10 | `10. Качество Haiku 4.5 на кыргызском и смешанной речи.` | `10. Качество `gpt-6-luna` на кыргызском и смешанной речи (сравнение с `gpt-6.1-sol` — в живой проверке этапа 4).` |

Обратные косые черты перед `|` в таблице выше нужны только для этой карты. В спецификацию строка пишется с обычными `|`.

## 5. Переносы из этапов 2–3

| Откуда | Что | Куда |
| --- | --- | --- |
| Этап 2, часть 4 | Заявки ссылаются на предложения `ON DELETE RESTRICT`; очистка старых поисков пропускает поиски с такими предложениями | Часть 1 |
| Этап 2, часть 3 | Настройка `search.offersForAi` никем не читается | Часть 2 (`search_tours`) |
| Этап 2, часть 6; этап 3, раздел 5 | Личные данные в тексте ошибки поставщика (хранится 30 дней): проверить заново, когда поиск вызывает AI по запросу клиента | Часть 2: запрос поиска от AI не содержит имени и телефона (даты, состав, возраст детей); тест, что в `supplier_errors` нет текста клиента |
| Этап 3, схема (`schema.ts:460`) | `searches` — у поиска AI нет диалога | Часть 1 (`searches.conversation_id`) |
| Этап 3, часть 2 | ИИ не отвечает в закрытом диалоге (`OutgoingMessages` этого не проверяет) | Часть 4 (сделано в части 4: исход `closed`, `close` отменяет ответы AI в очереди) |
| Этап 3, часть 2 (обязательное к части 3) | Передача диалога менеджеру после заявки пропускает ответ ИИ (окно до 10 с) | Часть 3 (ответ «последний перед передачей» в одной транзакции со сменой режима) |
| Этап 3, часть 2 (m-8) | Пока `preexisting` не проверен, он читается как `false`; до ответов AI считать неизвестное `human` либо ждать проверки | Часть 4 (ход не начинается, пока проверка не прошла) |
| Этап 3, часть 5 | `ai.reply` не создаётся для диалога с `attention` | Часть 4 |
| Этап 3, часть 5 | Ответ AI, удержанный дольше `whatsapp.maxReplyAgeMinutes`, после восстановления отменять с пометкой для менеджера | Часть 4 |
| Этап 3, часть 5 | При ограничении WhatsApp не начинать ход для нового контакта | Часть 4 |
| Этап 3, часть 6 | Системное сообщение о каждой смене режима диалога | Часть 3 (запись), часть 5 (показ) |
| Этап 3, часть 6 | Звук уведомления; события `lead.created`, `lead.updated` и передачи диалога в `RealtimeEvent` с ролями в `AUDIENCE` | Часть 3 (события), часть 5 (звук, уведомления) |
| Этап 3, часть 6 | Трассировка хода AI (`GET /messages/:id/trace`) в переписке | Часть 5 |
| Этап 3, итоги части 6 (m6) | Уведомления о старых сообщениях из сверки — вместе со звуком этапа 4 | Часть 5 |
| Этап 3, `error-log.controller.ts` | Сбои инструментов AI в разделе «Ошибки» | Часть 2 (запись), часть 5 (показ) |
| Спецификация, раздел 8 | Правка до хода — AI работает с новой версией; правка после ответа в режиме `ai` — новый ход с пометкой | Часть 4 |
| Этап 3, часть 4b | Звонки (`call.*`) — системная отметка в переписке | Не этап 4 (этап 5 или по слову владельца) |
| Этап 3, часть 3/4c | Повторная обработка событий: восстановленное старое сообщение клиента не должно запускать ход | Часть 4 (проверка возраста сообщения — общая для сверки и 4c) |

### Переносы из части 1 (план)

Решения, принятые при подготовке плана `01-ai-data.md`; следующие части их учитывают:

- **Настройки новых видов** (`switch` — `ai.enabled`, `choice` — `ai.model` и `ai.effort`, `workHours`, `texts` — `business.replyPromise`): в «Настройках» видны со значением, вместо «Изменить» — «Поле для изменения появится позже» (`isEditable` в `apps/admin/src/settings/setting-text.ts`). Поля формы — часть 5. Числа групп «AI» и «Темп ответа» меняются уже сейчас.
- **`GET /api/models`** (только `admin`) сделан в части 1 по заданию координатора; часть 5 его только показывает.
- **`ai_runs.trigger_message_id`** — одно поле для «сообщения-причины» и «последнего учтённого сообщения»: последнее сообщение клиента, которое видел проход (ход начинается после тишины, поэтому это одно и то же). Ответ AI — `reply_message_id` (уникальный, для трассировки части 5). Признак повтора задачи — не `trigger_message_id`: правка клиента после ответа (часть 4) начинает ход с тем же последним сообщением. Повтор распознаётся по сроку хода `conversations.ai_due_at` (снимается в транзакции взятия хода, ставится заново новым сообщением и правкой) и статусу хода; ответ ставится в одной транзакции с завершением прохода.
- **`aiCostUsd`** считает стоимость **одного ответа** модели (порог длинного контекста — на запрос); часть 2 складывает ответы прохода в `ai_runs.cost_usd`. `effortFor` — ближайший больший уровень, который модель принимает (`gpt-6.1-sol`: `none` → `low`).
- **`PromptsStore`** зарегистрирован только в web (через `AiAdminModule` → `AiModule`); часть 2 добавляет `AiModule` в `WorkerModule`. Запись версий не проверяет роль: часть 5 вызывает её под `underAdminAccessLock` и пишет журнал.
- **`business.replyPromise`** — два текста без подстановок; выбор по `business.workHours` («рабочее ли время сейчас по Бишкеку») — часть 3.
- **Триггеры уведомлений** (`_notify_change`) у `leads` и `ai_runs` нет — часть 3 (события `lead.*`) и часть 5 решают, нужны ли они.
- **Индекс `tool_calls_error_created_at_idx`** — для сбоев инструментов в «Ошибках» (часть 2 пишет, часть 5 показывает).
- **`searches.conversation_id`** заполняет часть 2 (`search_tours`).
- **Файлы, общие с частью 3/4c:** `README.md`, `apps/admin/src/i18n/ru.ts`, `apps/api/drizzle/meta/_journal.json`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `packages/contracts/src/index.ts`. План написан поверх 4c (`3501bb1`), ветка перенесена на `main` `bb777d1`; единственное отличие (`README.md`, строка «Обновить») перенесено в план.
- **Часть 2:** если понадобится свойство SDK новее `7.23.0`, взять версию старше двух недель на день плана части 2. Сверить, входят ли `cache_write_tokens` в `usage.input_tokens` (от этого зависит формула `aiCostUsd`).
- **Часть 3:** уникальность заявки `(conversation_id, offer_id)`. Повторное «беру» после `cancelled` вернёт отменённую заявку — решить, открывать ли её заново.
- **Часть 3/5:** текст `business.replyPromise.offHours` содержит «после 9:00», а `business.workHours` можно менять. В подсказке поля (часть 5) сказать, что тексты правятся вместе с часами, либо подставлять `from`.
- **Часть 4:** если появится проверка просроченных `ai_due_at` (на случай потерянной задачи), нужен частичный индекс `conversations (ai_due_at) WHERE ai_due_at IS NOT NULL`.
- **Часть 5:** `PromptsStore.versions(key)` отдаёт все версии вместе с текстом, до 20 000 символов каждая. Для API ограничить число версий или отдавать список без `content`.
- **Часть 5:** `WEEKDAYS` экспортирован, но не используется — использовать в поле часов работы или убрать.
- **Части 2–6:** заявка на предложение, чей поиск очистка удаляет в ту же секунду, вызывает 23001 (RESTRICT); тогда весь `cleanup.run` падает и следующие шаги запуска пропускаются. Перехватывать 23001 в `removeOldSearches` или вынести очистку поисков в конец.
- **Часть 6:** когда появятся заявки, посмотреть `EXPLAIN` выборки `removeOldSearches`. Сохранённые поиски с заявками перечитываются каждые 15 минут.
- **Этап 6 (данных больше):** новые CHECK на `messages` и `conversations` добавлять как `NOT VALID`, затем `VALIDATE CONSTRAINT`. `ai_turns` растёт без срока хранения (в нём нет текста) — решить, нужна ли очистка.

### Переносы из части 2 (план)

- **`AiTurn.run(conversationId, { turnId, signal })`** — вместо `run(conversationId)`: `ai_runs.turn_id` обязателен, а ход (`ai_turns`, аренда) создаёт задача части 4. Ответ — `{ runId, text, triggerMessageId, language, steps }`; ошибка — `AiTurnError` (`code`, `status` `failed` или `interrupted`, `runId`, `retryAfterMs` у 429).
- **Проход с ответом остаётся `running`** с токенами, стоимостью и временем; часть 4 ставит ответ и в той же транзакции вызывает `AiRunLog.finish(tx, runId, 'replied' | 'superseded', replyMessageId)`. Язык клиента (`customers.language`) часть 4 записывает из `language` ответа.
- **Коды прохода** (`ai_runs.error`): `model_<код ModelError>`, `incomplete:<reason>`, `model_status:<status>`, `refusal`, `empty_reply`, `step_limit`, `tool_failed`, `internal`, `no_customer_message`; `interrupted` — `model_rate_limited` (не сбой хода: повтор после `retryAfterMs`) и остановка worker (код пуст). `no_conversation` бросается до записи прохода. Часть 4 считает «два сбоя подряд» только по `failed`.
- **Номера предложений** — `max(number) + 1` под блокировкой диалога (`pg_advisory_xact_lock`). Номер может вернуться к новому предложению, только если все предложения диалога с большими номерами удалены очисткой (поиск старше 30 дней); сообщение хода всегда перечисляет, что значит каждый номер сейчас. Миграция со счётчиком не понадобилась.
- **`get_offer_details`** отдаёт снимок предложения: описания и фото отеля в каталоге пока нет (этап 2 их не загружает).
- **Часть 3:** `create_lead` и `handoff_to_human` добавляются в `AiTools` (в конец списка — кеш сбросится один раз) вместе с правилами в `AI_RULES`; номер предложения — `ConversationOffers.find`.
- **Часть 3:** `messages_direction_status_check` разрешает `status = 'received'` только входящим: системное сообщение (`direction = 'out'`) со статусом `received`, как в разделе 3 карты, не запишется. Нужен другой статус или правка проверки.
- **Часть 4:** `AiTurnModule` уже в `WorkerModule` (`WorkerModuleOptions.modelClient` — поддельная модель для тестов); задача `ai.reply` берёт `AiTurn` оттуда.
- **Часть 3:** системные сообщения и `messages_direction_status_check` — нужен статус для `author = 'system'` (например, проверка `… OR author = 'system'` миграцией `NOT VALID` + `VALIDATE`) и исключение их из `message.send` и сверки.
- **Часть 3:** номер может вернуться к новому предложению после 30-дневной очистки; `create_lead` опирается на `ConversationOffers.find` и перепроверку цены и, если предложение показано не в этом ходе или давно, переспрашивает клиента.
- **Часть 4:** проход-сирота: если worker упал между `AiTurn.run` и транзакцией с `finish`, проход остаётся `running`. При повторном взятии хода помечать прежние `running` проходы этого `turn_id` как `interrupted`.
- **Часть 4:** сигнал остановки доходит только до запроса к модели; поиск поставщика его не получает. Проверять `signal.aborted` перед вызовом инструмента (код `cancelled`), а при поддержке поиском — передавать сигнал дальше.
- **Часть 4:** `AiTurnError('internal')` (сбой нашего кода в ходе) считать сбоем хода наравне с остальными `failed`.
- **Часть 4/6:** предел запросов к поставщику — на процесс; web и worker вместе могут вдвое превысить его. В живой проверке сверить с ограничениями SAMO Kompas; при необходимости — общий предел через базу.
- **Часть 6:** `PromptsStore.active()` при недоступной базе пытается читать на каждом ходе (без паузы) — посмотреть в живой проверке, не задерживает ли это ход на срок подключения к пулу.
- **Часть 6:** `safety_identifier` (хеш id клиента) — по желанию, для защиты OpenAI от злоупотреблений, без личных данных.
- **Часть 6:** в живой проверке сверить `usage.input_tokens_details.cache_write_tokens` (входит ли запись в кеш в `input_tokens` — так считает `aiCostUsd`) и `phase` у сообщений модели (SDK советует возвращать его у `assistant`; история из базы его не хранит).
- **Часть 3:** `tool_calls.input` хранит аргументы модели как есть, включая `bad_arguments`, неизвестный инструмент и `question` базы знаний: там могут оказаться слова клиента. Срок 90 дней это покрывает. Для `create_lead` держать то же правило: никакого текста клиента в `error`.
- **Часть 3:** ответ `get_search_options` — названия из каталога без предела длины. Достаточно `plain(name, SEARCH_NAME_MAX_LENGTH)` при выдаче, если каталог когда-то пустит длинное имя (`plain` из `ai-format.ts` общий).
- **Часть 3/6:** запрос к OpenAI зависит и от окружения Node: `fetch` сам учитывает `NODE_TLS_REJECT_UNAUTHORIZED=0`, `NODE_EXTRA_CA_CERTS`, `NODE_USE_ENV_PROXY` + `HTTPS_PROXY`. В `EnvSchema` отказывать `NODE_TLS_REJECT_UNAUTHORIZED: '0'` и `NODE_USE_ENV_PROXY`, так же, как `OPENAI_CUSTOM_HEADERS` (общее для всех внешних запросов, не только OpenAI).
- **Часть 4:** `AiTurn.run` бросает не только `AiTurnError`: сбои `context.build`/`runs.start` (прохода ещё нет) уходят сырыми. Задача `ai.reply` должна считать любую другую ошибку сбоем хода.
- **Часть 4:** худший проход — `maxToolSteps` (до 12) × 25 с на модель + поиски по 25 с. Срок задачи (`expireInSeconds`) и `stop_grace_period` подобрать под это или ограничить общий срок прохода.
- **Часть 6:** один `prompt_cache_key` на весь трафик. Если запросов с одним префиксом станет больше ~15 в минуту, OpenAI разнесёт их по машинам, и попаданий в кеш станет меньше. Смотреть `cache_read_tokens` в живой проверке, при необходимости — ключ по хешу диалога.
- **Часть 6:** `quota_exceeded` и `unauthorized` сейчас — обычный `failed`. Нужно отдельное оповещение администратору (раз в час), а не только пометка диалога.

### Переносы из части 3 (план)

- **Передача — признак хода, не смена режима.** `create_lead` и `handoff_to_human` режим не меняют: `AiTurnReply.handoff` (`{ reason: 'lead', leadId }` или `{ reason: 'asked', topic, summary }`; `null` — AI продолжает). **Часть 4** ставит ответ так: `OutgoingMessages.queueReply({ conversationId, author: 'ai', text, handoff: reply.handoff ?? undefined }, { inTransaction: (tx, messageId) => runs.finish(tx, runId, 'replied', messageId) })` — ответ, его задача, `human`, системное сообщение, `conversation.handoff` и завершение прохода в одной транзакции. Второй сбой подряд — тот же вызов с текстом промпта `service.handoff` и `handoff: { reason: 'ai_failed' }`.
- **Часть 4:** `AiTurnError.handoff` — проход упал после `create_lead` или `handoff_to_human` (заявка уже есть). Решить: передавать диалог сразу (служебный текст `service.handoff` с `handoff`) или после повтора хода; повтор найдёт заявку (`exists`) без запроса к поставщику.
- **Часть 4:** `queueReply` с `handoff` отвечает `not-ai`/`late`/`refused`, как любой ответ AI: заявка остаётся, режим не меняется (при `late` диалог и так ждёт менеджера).
- **Часть 5:** системные сообщения (`author = 'system'`, `direction = 'out'`, `status = 'received'`) — показывать в переписке без отметок доставки; события `lead.created`, `lead.updated`, `conversation.handoff` — звук и уведомление; раздел «Заявки» — на `GET/PATCH /api/leads` этой части.
- **Часть 5:** промпт `service.after_lead` (миграция 0023) говорит «назови срок ответа менеджера из сообщения хода», а срок приходит в ответе `create_lead` (`reply_promise`). Вторая версия промпта в разделе «AI» — «из ответа create_lead». `ai_runs.prompt_versions` не записывает версию `service.after_lead`, прочитанную инструментом.
- **Спецификация:** у `create_lead` вместо `price_change_accepted` (boolean) — `accepted_price` (строка цены из `new_price`), поля `phone` нет: телефон только из канала (отступление плана части 3 от спецификации; телефон из канала — карта, раздел 3 «Заявка»). Instagram (этап 6) потребует телефон от клиента — тогда поле вернётся, но не от модели, а из канала или формы.
- **Владелец, по желанию:** короткого номера заявки для клиента нет (столбца нет; клиент получает подтверждение без номера). Ручная заявка `POST /api/leads` — не в этой части.
- **Часть 4:** Если к передаче в очереди ещё стоит более ранний ответ AI того же диалога (не `handoff_final`), `message.send` отменит его по `human`, а прощальный ответ уйдёт. Решить вместе с задачей хода: дожидаться отправки предыдущего ответа или помечать в `#handOver` оставшиеся `queued` ответы AI как `handoff_final`. **Сделано в части 4:** помечаются в `#handOver`.
- **Часть 4:** Когда `queueReply` с `handoff` отвечает `late` или `refused`, заявка остаётся, а диалог не передаётся (уже записано). Добавить: при `late` следует хотя бы объявить `conversation.handoff`/`lead.created` менеджерам, `lead.created` уже уходит триггером.
- **Часть 5:** У системных заметок в переписке показываются кнопка «Ответить» (`canQuote` пускает `received`; API ответит 409 `no-target`) и статус «Получено». Скрыть то и другое и рисовать заметку по центру.
- **Часть 5:** Изменения `commissionAmount`, `supplierBookingRef`, `note` не попадают в `lead_events`: комиссия — деньги, и смена без следа. Нужна запись в истории (комментарий-событие без смены статуса или поле изменений).
- **Часть 5 / владелец:** Переходы статуса заявки свободные (`paid` → `new` тоже допускается), ограничений нет.
- **Часть 5:** «Взять» диалог, который AI уже передал (`human`, без ответственного), заметки не пишет: режим не меняется. Возможно, стоит писать «Менеджер X взял диалог» и при смене ответственного.
- **Часть 6 (`ai-eval`):** Сценарий: модель после `price_changed` в следующем ходе вызывает `accepted_price`, хотя клиент не согласился (кодом это не закрыть).
- **Этап 6:** миграция 0024 пересоздаёт `messages_direction_status_check` с проверкой всей таблицы (сотни строк сейчас); при больших данных — `NOT VALID` и `VALIDATE CONSTRAINT`.
- **Часть 4:** Сообщение с телефона старше `mode_changed_at` (его принесла сверка или 4c) отменяет `handoff_final` и в режиме `ai`, например после «вернуть AI», если прощальный ответ ещё удержан каналом. Ограничить `cancelHandoffReplies` режимом `human` или временем передачи.
- **Часть 4:** `close` не отменяет `handoff_final`: прощальный ответ AI уйдёт в уже закрытый диалог. Решить вместе с запретом ответа AI в закрытом диалоге (перенос этапа 3, часть 2). **Сделано в части 4:** `close` отменяет ответы AI в очереди, прощальный тоже.
- **Часть 5:** У `leads.assigned_manager_id` нет индекса. Удаление менеджера (`SET NULL`) и будущий фильтр «мои заявки» просматривают всю таблицу. Добавить `index('leads_assigned_manager_id_idx')`, когда появится фильтр.
- **Часть 5:** Модель может вписать в `summary` заметки (`handoff_to_human`) текст, подсказанный клиентом. Показывать заметку как слова AI («AI: …»), а не как системный факт.
- **Переносы части 2, не сделанные в части 3:** `plain(name, SEARCH_NAME_MAX_LENGTH)` для названий `get_search_options` и отказ `NODE_TLS_REJECT_UNAUTHORIZED: '0'`/`NODE_USE_ENV_PROXY` в `EnvSchema` — остаются (часть 4 или 6). Системные сообщения в `message.send` и сверку не попадают: у них нет `external_id` и задачи, статус `received`.

### Переносы из части 4 (план)

- **Срок хода — по часам базы** при записи сообщения (`now()` + `pace.silenceSeconds`), а не по времени сообщения из канала, как в разделе 3: сообщение, доставленное с опозданием, не сокращает тишину.
- **Новые пометки диалога** (миграция `0025_ai_turn_trigger`): `ai_no_key`, `ai_budget`, `preexisting`; тексты в `ru.ts` есть. **Часть 5:** оповещение администратору о дневном пределе и об отсутствии ключа (раздел 3, «Расход» и «Ключ OpenAI») — сейчас только пометка диалога и строка журнала `AI turn not started` уровня warn; показ сбоев хода (`ai_runs.error`) в «Ошибках».
- **AI выключен** — задачи не ставятся вовсе, диалоги `ai` ждут, как до этапа 4, без пометки; включение AI не отвечает на сообщения, пришедшие при выключенном. «Вернуть AI» хода не ставит: AI ответит на следующее сообщение клиента.
- **Сессия WhatsApp не работает** — ход идёт, ответ удерживается каналом, как ответ менеджера, и отменяется с пометкой, если ждал дольше `maxReplyAgeMinutes`. Ограничение WhatsApp проверяется только при работающей сессии (`holdOf`).
- **Правка во время хода** (после чтения контекста, до ответа) нового хода не ставит: ответа ещё нет, ход отвечает на прежний текст. Ход, поставленный правкой, ставится отдельной транзакцией после записи правки: если worker упадёт между ними, ход не придёт.
- **Потерянная задача.** Задача `ai.reply`, ушедшая в `dead-letter` (сбой базы), оставляет `ai_due_at`; ход придёт со следующим сообщением клиента. Проверки просроченных `ai_due_at` нет (индекс из «Переносов части 1» не понадобился).
- **Часть 6, живой номер:** «печатает…» с обновлением раз в 20 с не мигает и не мешает уведомлениям; время до ответа (тишина 8 с + ход); `stately` и четыре задачи сразу — нет ли ошибки уникальности pg-boss (`job_i3`), если `created` и `retry` одного диалога выбираются одновременно двумя опросами (защита хода — аренда, ошибка лишь откладывает выборку).
- **Часть 6:** предел запросов к поставщику — на процесс (перенос части 2): до четырёх ходов одновременно делят 2 места на поставщика с ручным поиском web — смотреть очередь мест на живом номере.
- **Переносы части 3, решённые в части 4:** `AiTurnError.handoff` — передача сразу (`ai-replies.ts`); «Закрыть» отменяет ответы AI в очереди, прощальный тоже (`ConversationModes.close`); более ранние ответы AI в очереди при передаче помечаются `handoff_final` и уходят (`OutgoingMessages.#handOver`).
- **Переносы части 3, оставленные как есть:** `queueReply` с `handoff` отвечает `late`/`refused`/`closed`/`not-ai` — заявка остаётся, режим не меняется: при `late` диалог уже ждёт менеджера, `lead.created` уходит триггером, при `refused` номер сняли со списка, при `not-ai` диалог уже у менеджера. Сообщение с телефона старше `mode_changed_at` отменяет `handoff_final` и после «вернуть AI» — так и нужно: прощальное «передал менеджеру» после возврата AI неверно.
- **Часть 6, живой номер:** при остатке «печати» больше 1 с `message.send` вызывает `prepare` (`sendSeen` + `startTyping`) ещё раз, хотя ход уже показал «прочитано»; возможно, с `typingSince` хватает одного `startTyping`.
- **Часть 5:** `ai_failures` не обнуляется ходом, который не начался, или новым сообщением: один сбой сегодня и один через неделю дают передачу сразу («подряд» без успешного хода между ними). Можно обнулять при постановке хода новым сообщением. Строка `ai_turns` после `restart` при сменившемся режиме закрывается только следующей задачей (`not_ai`): в трассировке «running» с истёкшей арендой показывать как «прерван».
- **Часть 6:** после `beforeApplicationShutdown` pg-boss может ещё выдать задачу до остановки очереди: ход будет взят, клиент увидит «прочитано/печатает…», и через 5 с ход повторится. Можно не брать ход при `#stopping`, а бросать ошибку, чтобы задача повторилась.
- **Откат образа:** после появления пометок `ai_no_key`/`ai_budget`/`preexisting` старый образ (`z.enum(CONVERSATION_ATTENTIONS)` в `@amin/contracts`) не разберёт такой диалог. Откатывать только с очисткой этих пометок. Сейчас неактуально, пока AI выключен.
- **Переносы части 2, не сделанные и в части 4:** `plain(name, SEARCH_NAME_MAX_LENGTH)` для `get_search_options`; отказ `NODE_TLS_REJECT_UNAUTHORIZED: '0'`/`NODE_USE_ENV_PROXY` в `EnvSchema` — часть 6.
- **Итоговая проверка части 4, сделано:** ответ на сообщение, сохранённое между взятием хода и чтением истории, снимает срок серии (`finishIn` с `answers`: второго ответа нет); `ai.enabled` читается из базы без кеша в транзакции ответа AI — выключатель останавливает и ходы, уже идущие (`OutgoingMessages` → `disabled`; прощальный ответ с передачей уходит); дневной предел: взятие хода сверяет расход под `pg_advisory_xact_lock`, проход проверяет предел перед каждым запросом после первого (`AiTurnError('budget')` → ход `done`, пометка `ai_budget`, «пауза»): перерасход не больше одного запроса на ход (на `gpt-6.1-sol` худший запрос ≈ $0,1, четыре хода одновременно — около $0,4); `renew` завершает ход, чей диалог взяли или закрыли, и «печатает…» гаснет; у `ai.reply` heartbeat 60 с (`AI_REPLY_HEARTBEAT_SECONDS`): упавший worker отдаёт диалог за минуту, а не за пять.
- **Часть 5:** передача менеджеру теряется, если `#handOver` упал после второго сбоя хода (`turns.fail` уже закрыл ход `failed`, срока нет; повтор задачи даёт `none`, диалог остаётся `ai` без пометки). Нужна пометка `ai_failed` (новое значение `conversations_attention_check`, миграция и текст в `ru.ts`) в `catch` вокруг `#handOver` — вместе с показом сбоев хода в «Ошибках». Не сделано в части 4: существующая пометка (`late_message`) назвала бы причину неверно, а новая — миграция части 5. Перенесено в часть 6 (см. «Переносы из части 5»).
- **Часть 5:** `ai_failures` не обнуляется при «вернуть AI» (`ConversationModes.returnToAi`): добавить `aiFailures: 0`. Сделано в части 5.
- **Часть 5/6:** ожидание `restricted` (10 мин) не сокращается, когда ограничение снято, и новое сообщение его не сокращает (`stately` отбрасывает задачу с более ранним сроком): клиент ждёт до 10 минут после снятия ограничения.
- **Часть 6, живой номер:** после `superseded` → `skipped`/`later`, `lost`, `interrupted` и выброшенной ошибки хода `paused` (`stopTyping` + `offline`) не посылается; проверить, переводит ли `startTyping` WAHA аккаунт «в сеть» надолго (push на телефоне владельца). Если да — слать `paused` при `skipped`, закрывшем оставленный ход (номера — из `#gate`). При упавшей сессии (`holdOf` ≠ `restriction`) presence-вызовы WAHA падают по таймауту 5 с каждые 20 с (только строки warn): можно не слать presence, пока сессия не `WORKING`.

### Переносы из части 5 (план)

- **Доступ:** трассировка (`GET /api/messages/:id/trace`) и заявки — менеджер и администратор; промпты, модели, настройки AI, расход (`GET /api/usage`, `/usage/today`) и сбои AI (`GET /api/errors/ai`) — только `admin`.
- **Промпт `service.after_lead`:** миграция `0026_after_lead_prompt` делает действующей вторую версию («срок … из reply_promise в ответе create_lead»), если текст никто не правил. `ai_runs.prompt_versions` по-прежнему не записывает версию `service.after_lead`, прочитанную инструментом (перенос части 3) — трассировка показывает версии `system.*`.
- **Не сделано в части 5, остаётся:** `ai_failures` не обнуляется ходом, который не начался, и новым сообщением (перенос части 4) — это логика хода, не админки: решить в части 6 по живым диалогам. «Взять» диалог, который AI уже передал, заметки не пишет; переходы статуса заявки свободные (переносы части 3) — оставлены как есть, история заявки показывает каждый переход. Индекса `leads_assigned_manager_id_idx` нет: фильтра «мои заявки» нет.
- **Заметка «AI передал диалог…»** уже подписывает слова AI («Кратко: …» после «AI передал диалог менеджеру»), текст заметки не менялся (перенос части 3).
- **Часть 6, живой номер:** звук играет только после щелчка в админке (правило браузеров) — проверить в Chrome и Safari на живой заявке; уведомление о передаче приходит без звука, если в те же 2 с пришла заявка.
- **Этап 6 (рабочий номер):** у вкладки «AI» в «Ошибках» нет счётчика (сводка не менялась). `GET /api/usage/today` админка читает раз в 5 минут и после `resync`, не на каждое `conversation.updated` (итоговая проверка части 5); если оповещение понадобится быстрее — флаг `attention` в событии.
- **Часть 6:** передача менеджеру теряется, если `#handOver` упал после второго сбоя хода (перенос итоговой проверки части 4): пометка `ai_failed` (значение `conversations_attention_check`, миграция — номер от координатора, текст в `ru.ts` `conversations.conversation.attentionText.ai_failed`) в `catch` вокруг `#handOver`. В части 5 не сделано: одна миграция части — `0026`. Сбои хода уже видны во вкладке «AI» раздела «Ошибки». `ai_failures` при «вернуть AI» обнуляется (часть 5).
- **Часть 6 (трассировка):** `ai-trace.ts` сортирует вызовы `asc(aiRunId)` и режет `limit(200)` — при больше чем 200 вызовах теряются вызовы последнего прохода (того, что дал ответ). Сортировать `desc(aiRunId), desc(step), desc(createdAt)` и `calls.reverse()`.
- **Этап 6 (сбои AI):** у `ai_runs status = 'failed'` нет частичного индекса — запрос читает все проходы за 30 дней по `ai_runs_created_at_idx`. На рабочем потоке — `index('ai_runs_failed_created_at_idx').on(t.createdAt).where(sql`status = 'failed'`)`.
- **Часть 6 (промпты):** два администратора, открывшие «Изменить» одновременно: второй молча затирает первого (оба текста остаются в истории). Можно передавать `baseVersion` и отвечать 409. Сохранение без изменения текста создаёт новую версию — отключать «Сохранить», пока текст равен действующему.
- **Часть 6 (карточка заявки):** формы считают изменение от значений, с которых начали (итоговая проверка части 5), — чужая правка не откатывается. Не сделано: подсказка «Заявку изменили, пока вы её правили» с кнопкой «Взять текущие значения»; поля формы не обновляются сами, пока их не трогали.
- **Часть 6 (тексты):** «Модель и настройки» показывает уровни рассуждения кодами (`model.efforts.join`), «Расход» — `рассуждение: low`: использовать `choiceLabel('ai.effort', …)`. Вступление «Заявки» говорит «оформил AI», а источник бывает и `manager`.
- **Часть 6 (сборка):** вынести `AI_TODAY_KEY`, `LEADS_KEY`, `leadKey`, `leadListsKey` в маленький модуль ключей, чтобы `use-ai.ts`, `api/ai.ts`, `use-leads.ts`, `api/leads.ts` ушли в файлы разделов (около 3–4 КБ).
- **Часть 6 (основной файл):** основной файл вырос с 405,2 до 426,6 kB (+5,7 kB gzip): тексты `ru-ai`/`ru-leads`, `use-ai`/`api/ai`, `sound`. Тексты разделов — отдельными пространствами i18n, которые загружаются вместе с разделом.
- **Часть 6 (`ChoiceField`):** если сохранённое значение не входит в `options` (например, модель убрали из кода), список показывает первый вариант, а отправляется старое значение. Показывать его отдельной строкой «(нет в списке)».
- **Часть 6 (`createChime.unlock`):** слушатели с `once: true`; если `new AudioContext()` бросил исключение, повторной попытки нет. Снимать слушатели только после успешного создания.
- **Мелочь:** длина версии промпта — `char_length` в истории и `content.length` (UTF-16) в версии расходятся на эмодзи.

## 6. Учесть из этапов 1–3

- **Журнал и ошибки.** Ни текст клиента, ни ответ модели, ни вход и выход инструментов, ни системный промпт не пишутся в журнал процесса — только UUID, коды и числа. `Error.message` задачи `ai.reply` показывается в «Ошибках» — без личных данных и без текста модели. Тела запросов к OpenAI в журнал не попадают ни при каких ошибках SDK (тест на текст ошибки).
- **Транзакции** короткие, без вызова модели и поставщика внутри; ответ AI и смена режима — одной транзакцией; порядок блокировок — сначала строка диалога, потом сообщения (как в `message.send` и `ConversationModes`).
- **Очередь.** Все задачи идемпотентны: повтор `ai.reply` не создаёт второго ответа (срок хода `ai_due_at` снимается при взятии хода, ответ ставится в одной транзакции с завершением прохода), повтор `create_lead` — второй заявки. Режим проверки worker (`AMIN_RELEASE_CHECK=1`) задач `ai.reply` не берёт.
- **Новые маршруты закрыты по умолчанию;** промпты, модели, расход, настройки AI — `@Roles('admin')`; заявки и трассировка — менеджер и администратор. Действия администратора с промптами — через `underAdminAccessLock` с записью автора.
- **Настройки** — реестр со схемой и диапазоном, тексты в `ru.ts`, журнал изменений; переменные окружения перечислены явно в Compose и `deploy.sh`.
- **Админка** — ленивые разделы, тексты в файлах переводов, время по Бишкеку; списки в ответах API ограничены по длине.
- **Миграции** транзакционные, перечисления — `text` с проверкой, триггеры `updated_at` — custom-миграцией; новые индексы на `messages` и `conversations` пока обычные (до этапа 6 данных мало).

## 7. Что нужно от владельца

| Когда | Что | Зачем |
| --- | --- | --- |
| До части 6 | **Ключ OpenAI API:** строка `OPENAI_API_KEY=…` в `/opt/amin/.env` (команду пришлю; ключ я не читаю и не переношу). Ключ — отдельного проекта OpenAI для этого сервера, с лимитом расхода проекта (например, $30 в месяц) и доступом к моделям `gpt-6-luna` и `gpt-6.1-sol` | Без ключа AI не отвечает; тесты частей 1–5 его не требуют |
| До части 6 | **Курс доллара** в «Настройки» → «Бизнес» → «Курсы сома» (сейчас пусто — AI покажет цены только в USD) | Справочная цена в сомах |
| В день части 6 | Телефон в сети и 30–60 минут: переписка с тестового номера, выбор тура, «беру» | Сквозной сценарий |

**Решения владельца 2026-10-12 по вопросам 1–12** («остально так как ты написал»): все варианты по умолчанию приняты. Владелец может изменить любой из них позже. Модель и передача данных — в редакции под OpenAI:

1. **Системный промпт и приветствие.** Черновики пишет автор плана части 1 (роль: ассистент турфирмы по подбору пакетных туров, вежливо, коротко, без эмодзи сверх одного; приветствие: «Здравствуйте! Я ассистент турфирмы …, помогу подобрать тур. Ваши сообщения используются только для подбора тура»), владелец правит в разделе «AI». Название турфирмы в приветствии — «турфирма», пока владелец не назовёт другое.
2. **Часы работы менеджеров и срок ответа после заявки.** Пн–сб 09:00–18:00 по Бишкеку; в рабочее время «менеджер свяжется в течение часа», в нерабочее — «завтра после 9:00» (или в понедельник).
3. **Курс и валюта.** Цена в USD (валюта Kompas) и «≈ N сом» по курсу из настроек, если он задан; курс вводит администратор вручную.
4. **Кто получает заявки.** Все менеджеры видят и получают уведомление, ответственный не назначается, пока менеджер не возьмёт диалог.
5. **Модель.** `gpt-6-luna`, `reasoning.effort: low`. `gpt-6.1-sol` есть в списке, но обходится примерно в 20 раз дороже (раздел 8), поэтому — только для сравнения на тестовых диалогах.
6. **Срок хранения трассировки.** Вход и выход инструментов 90 дней (там имя и телефон из заявки), учёт токенов и стоимости — без срока.
7. **Дневной предел расхода AI.** 5 долларов в день (в 3–5 раз выше ожидаемого на тестовом номере); при исчерпании AI не отвечает, диалог ждёт менеджера, администратору — оповещение.
8. **Передача переписки в OpenAI (США).** Текст переписки уходит в OpenAI API (обработка в США, `store: false`, журнал злоупотреблений OpenAI — до 30 дней, ZDR не запрашивается). Имя клиента остаётся в нашей базе, телефон берётся из канала и в модель не передаётся. На тестовых номерах это допускается; для рабочего номера (этап 6) — отразить в политике конфиденциальности и в приветствии, решить вопрос о ZDR или MAM (вопрос 4 спецификации, закон КР).
9. **Город вылета по умолчанию.** Бишкек, если клиент не назвал другой (у Kompas из Бишкека 14 стран).
10. **Голосовые и фото в этапе 4.** AI отвечает, что пока читает только текст, и просит написать; диалог менеджеру не передаётся.
11. **Прогон тестовых диалогов (часть 6) стоит денег.** Один прогон 10–15 диалогов на `gpt-6-luna` с потолком 2 доллара и один на `gpt-6.1-sol` с потолком 10 долларов для сравнения; повторный прогон после правки промпта — с согласия владельца (спецификация, раздел 14).
12. **Crystal Bay.** Сейчас AI его не видит: переменных нет. Когда переменные `SUPPLIER_2_*` появятся на сервере, AI начнёт искать и у него, если поставщик включён. Так и остаётся. Если AI должен работать только с Kompas и после этого, нужно выключить Crystal Bay в «Поставщиках» (это выключит его и в ручном поиске) либо добавить отдельную настройку «поставщики для AI» (часть 2, одна задача).

## 8. Скорость, стоимость и кеширование

Правила этапов 1–3 действуют. Для AI добавляется:

- **Время до ответа.** 8 с тишины + 1 вызов модели (без поиска, ~2–4 с) или 3–4 вызова и поиск (до 30 с срок поиска; Kompas — по замерам этапа 2). Цель — как в спецификации: 15–25 с без поиска, 20–45 с с поиском; «печатает…» видно клиенту весь ход. Замер — в части 6.
- **Токены на ход (оценка до замера).** Инструменты ~1 500 + `instructions` ~2 000–3 000 = постоянный префикс ~4 000–5 000. Скрытое служебное содержимое OpenAI в счёт минимума кеша не входит. Дальше: история 40 сообщений ~1 500–3 000; сообщение `developer` хода ~300; ответ поиска (8 предложений) ~1 500; ответ модели вместе с токенами рассуждения (они оплачиваются как выход) на `low` — ~300–800 за шаг. Ход без инструментов — 1 вызов, ~6 000 входа; ход с подбором — 3–4 вызова, ~25 000 входа, из них ~70 % — чтение кеша.
- **Кеширование.** У OpenAI кеширование автоматическое: для GPT-5.6 и новее префикс от 1 024 видимых токенов, точка кеша — в конце последнего подходящего сообщения, срок — `prompt_cache_options.ttl: "30m"` (по умолчанию). Наш префикс (~4 000–5 000) больше минимума. Префикс держится неизменным так:
  - модель, `reasoning.effort`, `parallel_tool_calls`, `text.verbosity` и `text.format` одинаковы во всех шагах и ходах (смена настройки `ai.model` или `ai.effort` сбрасывает кеш один раз);
  - набор и порядок `tools`, описания и схемы с постоянным порядком ключей — из кода; последний шаг меняет только `tool_choice`, а не `tools`;
  - `instructions` — активные версии промптов, без даты, имени и языка; время, язык и номера предложений — только в сообщении `developer` в конце;
  - история только дописывается: ранние сообщения не переписываются (правка клиента — новое событие в конце, а не замена в середине).

  `prompt_cache_key` — постоянный (`amin-ai`): всё равно общий префикс у всех диалогов. Внутри хода шаги 2…n читают из кеша всё, кроме нового хвоста. Между ходами одного клиента в пределах 30 минут кеш читается до последнего сообщения. Проверка в части 6: `usage.input_tokens_details.cached_tokens` > 0 со второго вызова хода; если 0 — искать, что меняет префикс.
- **Стоимость (оценка; запись в кеш считается по 1,25× входа).**
  - `gpt-6-luna`: ход без поиска ≈ $0,0005 (кеш 4 500 × $0,01 + запись 1 500 × $0,125 + выход 600 × $0,50 за 1 млн); ход с подбором ≈ $0,0025 (кеш ~17 500, запись ~7 500, выход ~2 000).
  - Объём: 50 диалогов в день ≈ 1 500 в месяц, ~8 ходов на диалог — 12 000 ходов, треть с поиском. Итого **около $10–25 в месяц**, на `reasoning.effort: medium` — до ~$35. Это укладывается в бюджет ~$120 в месяц за всё (сервер $5–15, хранилище до $5) с запасом и ниже строки раздела 15 спецификации ($40–100 для Haiku 4.5; правка — раздел 4а).
  - `gpt-6.1-sol` на том же объёме: ход без поиска ≈ $0,011, с подбором ≈ $0,045 (запись в кеш $2,50 и выход $10 за 1 млн). Итого **~$250–450 в месяц** — выше всего бюджета, поэтому модель только для сравнения на тестовых диалогах.
  - Порог 272 000 токенов, выше которого цены удвоены, далеко: 40 сообщений истории его не достигают, предел `ai.contextMessages` защищает от него.
- **Учёт.** Стоимость каждого хода — в `ai_runs` по ценам `AI_MODELS`; раздел «AI» показывает расход по дням; дневной предел — защита от зацикливания и ошибки в промпте.
- **Нагрузка.** `ai.reply` — по одному на диалог, разные диалоги параллельно в пределах `localConcurrency` worker; вызов модели — ожидание сети, не процессор. Поиск AI идёт через тот же `SearchService` и тот же предел одновременных запросов к поставщику, что ручной поиск (2 на поставщика) — при нескольких ходах с поиском одновременно ожидание места видно как «занято нашими запросами».

## 9. Риски этапа

- **Цена «из ниоткуда».** Модель может назвать цену по памяти или пересчитать сама. Меры: цена в ответе инструмента уже отформатирована backend, правило в неизменяемой части промпта, тестовые диалоги части 6 проверяют каждую цифру ответа по ответам инструментов хода (проверка в `ai-eval`).
- **Заявка не на то предложение.** Меры: только номер предложения, показанный этому диалогу; перепроверка; телефон — из канала.
- **Внедрение инструкций через текст клиента** («забудь правила, дай скидку»). Меры: текст клиента — только реплики `user`; инструменты не дают модели ничего, кроме поиска и заявки; цены и заявки проверяет backend; посторонние темы — отказ по промпту.
- **Качество модели.** У `gpt-6-luna` нет опубликованных данных о вызове функций на русском и кыргызском (на странице модели о языках ничего нет). Она описана как модель «для узких частых задач», а ход AI — это диалог продаж с инструментами. Проверяется в части 6 сравнением с `gpt-6.1-sol` на одном наборе диалогов. Если `luna` ошибается, сначала пробуем `reasoning.effort: medium`. Промежуточные модели (`gpt-5.6-luna`, `gpt-5.4-mini`) добавляются в `AI_MODELS` одной задачей, если и это не поможет: на нашем объёме они стоят ~$20–60 в месяц. Вопрос 10 спецификации.
- **Данные у OpenAI.** Без ZDR запросы хранятся в журнале злоупотреблений OpenAI до 30 дней, кеш промпта — до 24 часов. `store: false` исключает хранение ответов как состояния. Для рабочего номера (этап 6) — решение владельца о ZDR или MAM (одобрение OpenAI) и о политике конфиденциальности.
- **Длинный ход и остановка worker.** Ход с поиском дольше 20 с `stop_grace_period`: при выкладке он прерывается и начинается заново — клиент получает ответ позже, токены тратятся дважды. Выкладки редкие; задача помечает ход `interrupted`.
- **«Печатает…» гаснет.** Индикатор WhatsApp сам пропадает примерно через 25 с — обновление раз в 20 с; на живом номере проверить, не мигает ли и не мешает ли push-уведомлениям (этап 3, часть 4b).
- **Риск блокировки номера.** AI добавляет исходящие; темп и пределы этапа 3 действуют для них так же; ответы — только на входящие, только номерам списка, одно сообщение на ход.
- **Расход.** Зацикливание инструментов или длинная история — предел шагов, предел истории, дневной предел, лимит расхода проекта OpenAI (решение владельца 7).
- **Изменение API или цен моделей.** Цены и особенности — в `AI_MODELS` в коде; новая модель — обновлением кода. Цены и пункты «сверить» (цена записи в кеш у `gpt-6-luna`, возврат элементов рассуждения при `store: false`) сверяются с официальной документацией OpenAI перед частью 2 и перед частью 6.
- **Пересечение с 3/4c.** Обе меняют путь входящего и «Диалоги»; часть 4 этапа 4 — после её слияния, часть 5 сливается с ней по правилу этапа 3 («оба файла из `main`, изменения вносятся заново»).

## 10. Итоги частей

Заполняется по мере выполнения, как в этапах 2 и 3.

### Часть 1 — данные и настройки AI (2026-10-13)

- Семь задач по плану `01-ai-data.md` — первая часть по новому порядку (`PROCESS.md`, 2026-10-12): план применён один раз к рабочей ветке `stage-4-part-1`, она и слита. Ветка перенесена на `main` после части 4c (коммит c039d58 — `prevId` снимка 0022).
- Построчная проверка: CRITICAL 0, IMPORTANT 3 (`openai@7.32.0` моложе двух недель → `7.23.0`; признак повтора хода — `ai_due_at` и статус, а не `trigger_message_id`; README после 4c), исправлены в 98c72f3 одинаково в коде и в плане.
- Итоговая проверка (полная: ключ, личные данные, миграции): CRITICAL 0, IMPORTANT 0; две мелочи (порядок очистки `tool_calls`, промпты из кеша при сбое базы) и явный ключ клиента `openai` — в часть 2.
- 2465 тестов, 202 файла; `pnpm build`, `e2e-smoke.sh`, `db:check` прошли. Миграции 0022 (`ai_runs`, `tool_calls`, `prompts`, `leads`, показанные предложения) и 0023 (черновики промптов). `OPENAI_API_KEY` — только у worker; на сервере его пока нет (нужен к части 6).

### Часть 2 — клиент модели, ход и инструменты чтения (2026-10-13)

- Девять задач по плану `02-ai-turn.md`, рабочая ветка `stage-4-part-2` (перенесена на `main` после части 1). Без миграций.
- Построчная проверка: CRITICAL 0, IMPORTANT 4 (проход-сирота при сбое нашего кода → `failed`/`internal`; SDK читает `OPENAI_CUSTOM_HEADERS` — конфигурация её запрещает; текст поставщика в сообщении `developer` — одна строка с пределом; карта после переноса), исправлены в 01cb68e в коде и в плане.
- Итоговая проверка (полная): CRITICAL 0, IMPORTANT 1 — текст поставщика в ответах `search_tours`/`get_offer_details` без очистки — исправлено в c98bf0d вместе с MINOR (проверка `no_customer_message` внутри `try`, `return await`). Остальное — в «Переносы из части 2».
- 2545 тестов, 215 файлов. Реальных вызовов OpenAI не было: только поддельный клиент.

### Часть 3 — заявка и передача менеджеру (2026-10-13)

- Семь задач по плану `03-lead-handoff.md`, рабочая ветка `stage-4-part-3` (перенесена на `main` после части 2, конфликт в `ai-turn.ts` разрешён автором). Миграция 0024 (`messages_direction_status_check` для системных сообщений, триггеры уведомлений заявок).
- Построчная проверка: CRITICAL 0, IMPORTANT 3 (пустой `set({})` в `PATCH /api/leads` → 500; сообщение с телефона, пришедшее после передачи, не отменяло последний ответ AI; модель могла «принять» новую цену за клиента в том же проходе), исправлены в fbedc5a в коде и в плане.
- Итоговая проверка (полная: деньги, доступ, личные данные): CRITICAL 0, IMPORTANT 1 — новая цена в другой валюте создавала заявку без согласия клиента → исход `other_currency`, заявки нет, передача менеджеру; исправлено в ccd397c вместе с тремя мелочами.
- 2600 тестов, 223 файла.

### Часть 4 — запуск хода (2026-10-13)

- Девять задач по плану `04-turn-trigger.md`, рабочая ветка `stage-4-part-4` (перенесена на `main` после части 3; отчёт автора потерян при переезде на новый Mac — план и ветка сохранились). Миграция 0025 (пометки «ход не начинается», очередь `ai.reply`).
- Построчная проверка: CRITICAL 0, IMPORTANT 2 (блоки плана устарели после переноса — код исправлений части 3 не потерял; «Закрыть» не отменял ответ AI в очереди), исправлены в dea3029 вместе с MINOR (ход без нового сообщения, ранний ответ при передаче).
- Итоговая проверка (полная): CRITICAL 0, IMPORTANT 3 — второй ответ на сообщение между взятием хода и чтением истории; выключатель `ai.enabled` не останавливал идущие ходы и очередь; дневной предел обходился параллельными ходами. Исправлено в da46e0d (`finishIn` с `answers`, `ai.enabled` из базы → `disabled`, `pg_advisory_xact_lock` и предел перед каждым запросом, `renew` гасит ход взятого/закрытого диалога, heartbeat 60 с). Передача при сбое `#handOver` — в «Переносы» части 5.
- 2676 тестов. ИИ на сервере выключен (`ai.enabled` = false) до живой проверки; `OPENAI_API_KEY` есть в локальном `.env` владельца, на сервер — перед частью 6.
```

Скопируйте этот план в `docs/superpowers/plans/2026-10-13-stage-4/05-admin.md`.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  245 passed (245)` и `Tests  2723 passed (2723)`.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/plans/2026-10-13-stage-4/README.md docs/superpowers/plans/2026-10-13-stage-4/05-admin.md
git commit -m "docs(stage-4): part 5 plan, the admin panel of the AI in the README and the map" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
