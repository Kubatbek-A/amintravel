# Этап 3, часть 1. Диалоги: данные и разрешённые номера — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Появляется хранение переписки и то, что ограничивает его разрешёнными номерами. Администратор в разделе «Настройки» ведёт список разрешённых номеров WhatsApp (`whatsapp.allowedNumbers`: до 20 номеров, по одному в строке формы; по умолчанию пуст — не обрабатывается ни один чат). В базе — клиенты, их идентификаторы в канале (номер и LID), диалоги, сообщения, вложения и сырые события каналов. Слой данных (`ConversationsStore`) записывает сообщение клиента и сообщение, написанное менеджером с телефона, один раз, и только для контакта, чей номер есть в списке: для остальных не пишется ничего. Правки сообщений сохраняют прежние версии, удаление клиентом помечает сообщение, статусы исходящего только растут; менеджер берёт диалог, возвращает его AI, закрывает, читает — неотправленные ответы AI при этом отменяются. События каналов старше 30 дней удаляет очистка. Ни WAHA, ни webhook, ни отправки в этой части нет: их пишут части 2–3, на готовом слое данных и с уже заполненным списком.

**Architecture:** В `@amin/contracts` — `phone-numbers.ts` (`PhoneNumberSchema`: цифры международного формата без `+`, 8–15 цифр; `normalizePhoneNumber`, `formatPhoneNumber`) и в реестре настроек `settings.ts` — группа `whatsapp`, вид поля `phones` (`maxItems`) и настройка `whatsapp.allowedNumbers`. В админке поле `phones` раздела «Настройки» — многострочное поле в `edit-setting-dialog.tsx`, разбор строк — `readPhoneLines` в `setting-text.ts`, тексты — в `ru.ts`. В базе (`schema.ts`, миграция `0012_conversations` от drizzle-kit и рукописная `0013_conversations_triggers` — триггеры `updated_at`) — `customers`, `customer_identities`, `conversations`, `messages`, `attachments`, `channel_events`; перечни значений — `text` с именованной проверкой (`CHANNELS = ['whatsapp']`, `IDENTITY_KINDS`, `CONVERSATION_MODES`, `CONVERSATION_STATUSES`, `MESSAGE_DIRECTIONS`, `MESSAGE_AUTHORS`, `MESSAGE_TYPES`, `MESSAGE_STATUSES`, `ATTACHMENT_STATUSES`). Новый модуль `apps/api/src/conversations/`: `ContactAllowList` (допуск контакта по настройке через `SettingsService`), `ConversationsStore` (`recordInbound`, `recordFromPhone`), `MessageChanges` (`recordEdit`, `recordRevoke`, `recordStatus`), `ConversationModes` (`takeOver`, `returnToAi`, `close`, `markRead`; `cancelQueuedAiReplies`), `channel-event-retention.ts` (вызывается из `CleanupService`), `ConversationsModule` — в web и в worker.

**Tech Stack:** то же, что в этапах 1 и 2 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, React 19 и Mantine 9, TanStack Query 5, Vitest 5). Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 4 «Общение» (таблицы и поля; объединение клиентов по номеру), «Настройки» (группа «WhatsApp»), 8 «Каналы» (LID и номер, `preexisting`, сообщение с телефона переводит в `human`, правка и удаление, сверка по `external_id`), 10 (задачи идемпотентны), 11 («Менеджер и AI отвечают одновременно»; дубль события — одно сообщение), 12 (персональные данные). Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — решения владельца 1–4, разделы 2 («Что меняет личный номер владельца», LID), 3 (список разрешённых номеров, две линии проверки), 4 (часть 1), 5 (`Error.message` задач и `messages.error` без личных данных), 7 (идемпотентность, рост таблиц, запросы админки).

**Откуда взят код плана.** План написан без черновой сборки (порядок этапа 2): код набран в копии `main` 3504a5b, после каждой задачи — `pnpm check` (типы корня и всех пакетов, ESLint, Prettier, все тесты, сборка); SQL миграции `0012` — вывод drizzle-kit 0.31.11. Затем план применён буквально к чистой копии `main` 3504a5b задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны): строки `Tests`, `Test Files` и сообщения шагов «падают» ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 6 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. До части — `Tests  1596 passed (1596)` и `Test Files  111 passed (111)`, последняя миграция `0011_supplier_errors`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему.

**Решения части 1** (общий план задаёт направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | шесть задач: настройка списка с полем админки; таблицы; сообщение клиента и допуск; изменения сообщения; режим диалога и сообщение с телефона; очистка событий вместе с README | — |
| Где появляется список | Здесь, в части 1, а не в части первого приёма (2–3). Список должен существовать, проходить тесты и быть заполнен владельцем до того, как появится любой путь записи; слой данных сам отказывает контакту не из списка — вторая линия за проверкой приёма (части 2–3), сверки (часть 5) и `preexisting` (часть 3): ошибка любой из них не открывает хранение | `settings.ts`, `contact-allow-list.ts` |
| Настройка | `whatsapp.allowedNumbers`, группа «WhatsApp» (третья, после «Поиск» и «Бизнес»): массив номеров в хранимом виде (`PhoneNumberSchema`: `^[1-9]\d{7,14}$`, без `+`), каждый один раз, не больше `ALLOWED_NUMBERS_MAX` (20); по умолчанию — замороженный пустой массив. Вид поля — `{ kind: 'phones', maxItems }`. В журнал процесса значения настроек не пишутся (как и раньше: только ключ и действие); в `settings_history` — пишутся, это и есть журнал изменений списка | `settings.ts`, `phone-numbers.ts` |
| Поле в админке | многострочное поле «Номера, по одному в строке» (6 строк, без `autosize`: тот меряет шрифты через `document.fonts`, которого нет в тестах); строка читается `normalizePhoneNumber` — `+`, пробелы, скобки, дефисы и точки допускаются, местный номер с `0` нет; пустые строки пропускаются, повтор убирается; первая строка, которая не номер, называется в сообщении по номеру строки; больше 20 — «Не больше 20 номеров». В таблице раздела номера показываются с `+` через запятую, пустой список — «нет — ни один чат не обрабатывается» | `edit-setting-dialog.tsx`, `setting-text.ts`, `ru.ts` |
| Допуск контакта | `ContactAllowList.admits(channel, identities)`: WhatsApp — среди идентификаторов есть `phone` из списка. LID один не допускается, даже если совпадает с номером по цифрам: LID разрешённых номеров адаптер узнаёт заранее и передаёт вместе с номером (часть 3). Список читается через `SettingsService` (кеш процесса): изменение действует примерно через минуту; база не ответила до первого чтения — действует значение по умолчанию, пустой список; сохранённое значение, не прошедшее схему, — тоже пустой список. Проверка закрыта по умолчанию во всех случаях | `contact-allow-list.ts` |
| Каналы | `CHANNELS = ['whatsapp']`; Instagram отложен владельцем. Новый канал — миграция, расширяющая проверки `*_channel_check`, и вариант в `ContactAllowList.admits` (TypeScript требует его в `switch`) | `schema.ts` |
| Клиенты | `customers`: имя, номер (хранимый вид, проверка), язык (`ru`, `ky`), согласие. Номер не уникален: два клиента с одним номером объединяет менеджер (спецификация). `customer_identities`: (`channel`, `kind`, `external_id`) уникальны; `phone` — только в хранимом виде; удаляются вместе с клиентом | `schema.ts` |
| Диалоги | один на клиента и канал (уникальный индекс): «закрыть» — статус, следующее сообщение клиента открывает тот же диалог. Режим при создании — `ai`; `human` — у контакта `preexisting` и у диалога, начатого с телефона. Клиента с диалогом удалить нельзя (внешний ключ без каскада). Индекс (`last_message_at`, `id`) — для списка части 6 | `schema.ts` |
| Сообщения | `external_id` — идентификатор в канале; (`channel`, `external_id`) уникальны, пустых может быть сколько угодно (исходящее до ответа канала). `occurred_at` — время по часам канала, порядок переписки; индекс (`conversation_id`, `occurred_at`, `id`). Проверки: входящее пишет только клиент и оно всегда `received`; `manager_id` — только у сообщения менеджера. Типы — `text`, `image`, `audio`, `video`, `document`, `other` (стикер, место, контакт: хранится, но пока не показывается); статусы — спецификации и `cancelled` (ответ AI, который опередил менеджер, — не сбой доставки, в «Ошибки» не попадает). `edit_history` — массив `{ text, replacedAt }` | `schema.ts` |
| Вложения | (`message_id`, `position`) уникальны — повтор события не добавляет файл дважды; `pending` → `stored` (с `storage_key`, проверка «ключ есть ровно у сохранённого») или `failed` | `schema.ts` |
| События каналов | `channel_events`: (`channel`, `source_id`) уникальны, `event`, `payload` jsonb, `received_at`, `processed_at`. `updated_at` нет — меняется только `processed_at`. Пишет их часть 2, только для разрешённых чатов. Хранение — 30 дней | `schema.ts`, `channel-event-retention.ts` |
| Запись сообщения | одна транзакция: блокировка каждого идентификатора (`pg_advisory_xact_lock(hashtextextended('<канал>:<вид>:<значение>', 0))`, в одном порядке) → клиент по первому известному идентификатору сообщения (канал называет лучший первым) или новый → недостающие идентификаторы → номер и имя клиенту, только если их не было (запись — только когда есть что дописать) → диалог (`INSERT … ON CONFLICT DO NOTHING`, затем `SELECT … FOR UPDATE`) → сообщение (`ON CONFLICT DO NOTHING`; был — `duplicate`, ничего больше) → файлы → время диалога через `greatest` (только вперёд), непрочитанное +1, `open`. Сообщение с телефона: `out`, `manager`, без `manager_id`, `sent`; диалог → `human`, неотправленные ответы AI → `cancelled`; непрочитанное и время клиента не меняются | `conversations-store.ts` |
| Правка | новая версия становится текущей, прежняя — в историю со временем замены. Та же правка ещё раз — `unchanged`; правка не новее действующей (`edited_at`) — `stale`, ничего не меняет: побеждает самая новая версия, а пропущенная запоздавшая версия в историю не попадает. Сообщения нет — `missing` | `message-changes.ts` |
| Удаление и статусы | удаление — `deleted_at`, текст остаётся; второе — `unchanged`. Статус исходящего — только вперёд по `queued` → `sent` → `delivered` → `read` (`array_position` в условии `UPDATE`); `failed` — только из `queued` и `sent`, с причиной до 300 символов (`MESSAGE_ERROR_MAX_LENGTH`); `failed`, `cancelled` и входящие не меняются | `message-changes.ts` |
| Режим диалога | `takeOver` (`human`, назначен менеджер, отмена неотправленных ответов AI; другой менеджер перехватывает), `returnToAi` (`ai`, без ответственного), `close` (`closed`, непрочитанное 0), `markRead`. Изменение — `UPDATE … WHERE … IS DISTINCT FROM …` (оно же блокирует строку), повтор — `unchanged`, нет диалога — `missing` | `conversation-modes.ts` |
| Очистка | `cleanup.run` (раз в 15 минут) удаляет события, полученные больше 30 дней назад, пачками по 5 000, не больше 20 пачек; в строке `cleanup done` — `channelEvents` | `channel-event-retention.ts`, `cleanup.service.ts` |
| Журнал и ошибки | слой данных журнал не пишет; бросает только ошибки без данных клиента: «a message needs an identity» и `ConversationsDataError` (операция, код PostgreSQL, ограничение) вместо ошибки базы — текст ошибки Drizzle содержит параметры запроса. Вызывающие (части 2–6) пишут в журнал только UUID | — |
| Модуль | `ConversationsModule` (без контроллеров) — в `WebModule` и `WorkerModule`; база и настройки — из их глобальных модулей | `conversations.module.ts` |
| Не в этой части | постановка исходящего в очередь и `message.send`, запись `channel_events` и задача `webhook.process` (часть 2; часть 2 обязана: записывать заранее полученный идентификатор WAHA в `messages.external_id` в той же транзакции, что ставит `message.send` — иначе эхо собственной отправки примет вид сообщения с телефона и передаст диалог менеджеру, — и в транзакции захвата `message.send` блокировать сначала строку диалога, потом строку сообщения — в том же порядке, что `ConversationModes` и `recordFromPhone`); LID разрешённых номеров, разбор событий WAHA, хранение реакций (часть 3 решит: столбец или таблица); API и раздел «Диалоги» (часть 6); объединение клиентов (позже) | — |

**Сколько тестов проходит после каждой задачи.** До части — `Tests  1596 passed (1596)` и `Test Files  111 passed (111)` (`main` 3504a5b). Числа — из прогона плана:

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 33 | 1 | 1629 и 112 |
| 2 | 21 | 1 | 1650 и 113 |
| 3 | 18 | 2 | 1668 и 115 |
| 4 | 12 | 1 | 1680 и 116 |
| 5 | 9 | 1 | 1689 и 117 |
| 6 | 4 | 1 | 1693 и 118 |

**Часть готова, когда** все шесть задач закоммичены, `pnpm check` из корня завершается с кодом 0 и `bash scripts/e2e-smoke.sh` проходит без замечаний.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) и этапа 2 действуют полностью. К ним добавляются:

1. **Список — до любой записи.** `ConversationsStore` спрашивает `ContactAllowList` до начала транзакции; отказ — `{ outcome: 'refused' }` и ни одной строки ни в одной таблице. Пустой список, непрочитанные настройки, LID без номера — отказ.
2. **Ни номера, ни текста в журнале и в текстах ошибок.** Слой данных журнал не пишет; его исключения не содержат данных клиента — ошибка базы заменяется `ConversationsDataError` с кодом и именем ограничения. Причина сбоя в `messages.error` будет видна в разделе «Ошибки» — вызывающий кладёт туда только описание сбоя канала.
3. **Каждая запись — одна короткая транзакция без внешних вызовов** (`withTransaction`), и каждую безопасно повторить: повтор события, повтор задачи, два события одновременно.
4. **Тесты не оставляют данных в общей базе прогона:** свои номера (`9965…`, `9966…`, `9967…` со случайным хвостом — тесты других файлов их не перечисляют), удаление созданных клиентов (диалоги, сообщения, файлы и идентификаторы уходят с ними), события — по приставке `test-…`, своя строка настройки удаляется после файла. Ни WAHA, ни WhatsApp, ни `.env` тесты не трогают.
5. **Миграции только добавляют. Новых зависимостей нет. Instagram нет:** ни значения `instagram` в проверках, ни кода канала.

## Review Focus

1. **Ничего не пишется для контакта не из списка.** Тесты: Task 3 (`refuses a contact the allow-list does not have, and writes nothing`, `reads the allow-list from the settings`, все тесты `contact-allow-list.spec.ts`), Task 5 (`is stored once, and refused for a contact the allow-list does not have`).
2. **Повтор безопасен.** Тесты: Task 3 (`stores a message delivered twice once`, `makes one customer and one conversation of two first messages that arrive at once`), Task 4 (`changes nothing for the same edit delivered again`, `marks the message deleted, keeps its text, and changes nothing the second time`), Task 5 (`changes nothing the second time, …`).
3. **Порядок событий не важен.** Тесты: Task 3 (`opens a closed conversation again, and moves its times forward only`), Task 4 (`keeps the newest version when an older edit comes late`, `never moves it back, whatever order the statuses come in`).
4. **Менеджер и AI.** Тесты: Task 5 (`hands it to the manager and cancels the AI's replies not sent yet, only those`, `is stored as sent by a manager, hands the conversation to the manager and cancels the AI's reply`, `applies two managers taking it at once one after the other`).
5. **Форма списка.** Тесты: Task 1 (`sets the allowed WhatsApp numbers one per line, naming a line that is not a number`, `refuses more allowed numbers than the list takes`, `refuses a list of WhatsApp numbers with %s`).
6. **Целостность и рост.** Тесты: Task 2 (проверки и уникальности каждой таблицы), Task 6 (очистка пачками).

---

### Task 1: Список разрешённых номеров в настройках

Номер телефона в хранимом виде, настройка `whatsapp.allowedNumbers` в реестре и её поле в разделе «Настройки».

**Files:**
- Create: `packages/contracts/src/phone-numbers.ts`
- Test: `packages/contracts/src/phone-numbers.spec.ts`
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/index.ts` (весь файл каждый)
- Test: `packages/contracts/src/settings.spec.ts` (весь файл)
- Modify: `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/setting-text.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx` (весь файл каждый)
- Test: `apps/admin/src/settings/setting-text.spec.ts`, `apps/admin/src/pages/settings-page.spec.tsx` (весь файл каждый)

**Interfaces:**
- Consumes (этап 2, часть 3): `SETTINGS`, `SettingDefinition`, `SettingInputSchema`, `SETTING_GROUPS`, `SettingsService`, раздел «Настройки» админки.
- Produces: `PhoneNumberSchema`, `normalizePhoneNumber(text): string | undefined`, `formatPhoneNumber(digits)`; `ALLOWED_NUMBERS_MAX` (20); группа `whatsapp`; вид поля `{ kind: 'phones', maxItems }`; настройка `whatsapp.allowedNumbers` (`readonly string[]`, по умолчанию `[]`); в админке — `readPhoneLines(text)`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` 3504a5b: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
349c728b6b035796ce41a0d5e00b4528b1737a7b packages/contracts/src/settings.ts
e9a0d36a595f2f3defd9d320888c51acd23a9492 packages/contracts/src/settings.spec.ts
c9087ec27c493d5f2d15966d909f970eda1c9a4a packages/contracts/src/index.ts
9624ad8e3955db128e02969601176a016d532ea8 apps/admin/src/i18n/ru.ts
424e5bb84ca4950f3d1f0fe44ae4bb008ca1994c apps/admin/src/settings/setting-text.ts
4fcb2cfffe451d1b4f2d57a4553e023bb2a373dd apps/admin/src/settings/setting-text.spec.ts
4710805b80895a28c24e580cb6a97cb3a171e90f apps/admin/src/settings/edit-setting-dialog.tsx
0fd05d155457ee03e2efd458e26ed68cb3119276 apps/admin/src/pages/settings-page.spec.tsx
58795f1ec92d6320654c70be6b3a20b8ff45ee89 apps/api/src/db/schema.ts
87f051899e1bac649f061d4880acf3d13896512d apps/api/test/migrate.int-spec.ts
0985bfb8be46a481bb175ddffcd357b3e4309a3d apps/api/test/schema.int-spec.ts
c49350bb4d2b31ae1da1dda75e06d0ccf3b6baaa apps/api/test/database.int-spec.ts
cb24e97409c5f6eb5efd6e512adc43bf712bbcd3 apps/api/src/web.module.ts
6d98347ddd9da3d389beb9ce3bbbd33ed4aca39c apps/api/src/worker/worker.module.ts
075691574975238d888c2ef799657bc59c6e23bd apps/api/src/worker/cleanup.service.ts
3c5d0d6a4f4623fa06bbae43cc3e59767d0d1456 README.md
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 1 в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/phone-numbers.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { formatPhoneNumber, normalizePhoneNumber, PhoneNumberSchema } from './phone-numbers.js';

describe('phone numbers', () => {
  it.each([
    ['+996555123456', '996555123456'],
    ['996555123456', '996555123456'],
    ['+996 555 123 456', '996555123456'],
    ['+996 (555) 12-34-56', '996555123456'],
    [' +7 701.234.56.78 ', '77012345678'],
    ['+49 30 1234567', '49301234567'],
  ])('reads %s as %s', (text, digits) => {
    expect(normalizePhoneNumber(text)).toBe(digits);
  });

  it.each([
    ['an empty line', ''],
    ['a local number', '0555 123 456'],
    ['a number with letters', '+996 555 CALL ME'],
    ['two plus signs', '++996555123456'],
    ['a plus sign inside', '996+555123456'],
    ['too few digits', '+996 5551'],
    ['too many digits', '+996 555 123 456 789 0'],
    ['a chat id', '996555123456@c.us'],
  ])('refuses %s', (_name, text) => {
    expect(normalizePhoneNumber(text)).toBeUndefined();
  });

  it('keeps only the stored form', () => {
    expect(PhoneNumberSchema.safeParse('996555123456').success).toBe(true);
    expect(PhoneNumberSchema.safeParse('+996555123456').success).toBe(false);
    expect(PhoneNumberSchema.safeParse('996 555 123 456').success).toBe(false);
  });

  it('shows a stored number with its plus sign', () => {
    expect(formatPhoneNumber('996555123456')).toBe('+996555123456');
  });
});
```

Замените содержимое `packages/contracts/src/settings.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_NUMBERS_MAX,
  isSettingKey,
  KGS_RATE_CURRENCIES,
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTINGS,
  settingDefinition,
} from './settings.js';

describe('the settings registry', () => {
  it('starts from the values of the stage plan', () => {
    expect(
      Object.fromEntries(SETTING_KEYS.map((key) => [key, settingDefinition(key).default])),
    ).toEqual({
      'search.supplierTimeoutSeconds': 15,
      'search.supplierConcurrency': 2,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 6,
      'search.cacheMinutes': 5,
      'search.offersForAi': 8,
      'business.kgsRates': {},
      'whatsapp.allowedNumbers': [],
    });
    expect(Object.isFrozen(SETTING_KEYS)).toBe(true);
  });

  it.each(SETTING_KEYS)('names %s after its group and accepts its own default', (key) => {
    const definition = settingDefinition(key);

    expect(key.startsWith(`${definition.group}.`)).toBe(true);
    expect(definition.schema.safeParse(definition.default)).toEqual({
      success: true,
      data: definition.default,
    });
  });

  it('has a setting in every group, and lists the groups in the order of the section', () => {
    expect(SETTING_GROUPS).toEqual(['search', 'business', 'whatsapp']);
    for (const group of SETTING_GROUPS) {
      expect(SETTING_KEYS.some((key) => SETTINGS[key].group === group)).toBe(true);
    }
  });

  it('pins the input of every setting, and its schema takes exactly that range', () => {
    // The ranges reach the live suppliers: changing one is a decision, not an edit in passing.
    expect(Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].input]))).toEqual({
      'search.supplierTimeoutSeconds': { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
      'search.supplierMaxResponseMebibytes': {
        kind: 'integer',
        min: 1,
        max: 256,
        unit: 'mebibytes',
      },
      'search.maxRequestsPerSearch': { kind: 'integer', min: 1, max: 30, unit: 'count' },
      'search.cacheMinutes': { kind: 'integer', min: 0, max: 60, unit: 'minutes' },
      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },
      'business.kgsRates': {
        kind: 'rates',
        currencies: [...KGS_RATE_CURRENCIES],
        min: 0.0001,
        max: 10_000,
        fractionDigits: 4,
      },
      'whatsapp.allowedNumbers': { kind: 'phones', maxItems: 20 },
    });

    for (const key of SETTING_KEYS) {
      const { schema, input } = settingDefinition(key);
      // A list of numbers has a length, not a range: its own test is below.
      if (input.kind === 'phones') continue;
      // The value the schema sees: a number, or a map of one rate for every currency.
      const value = (n: number) =>
        input.kind === 'integer'
          ? n
          : Object.fromEntries(input.currencies.map((currency) => [currency, n]));
      const step = input.kind === 'integer' ? 1 : 10 ** -input.fractionDigits;
      const accepts = (n: number) => schema.safeParse(value(n)).success;

      expect(input.min, key).toBeLessThanOrEqual(input.max);
      expect([accepts(input.min), accepts(input.max)], key).toEqual([true, true]);
      expect([accepts(input.min - step), accepts(input.max + step)], key).toEqual([false, false]);
      // Nothing finer than the step the input offers.
      expect(accepts(input.min + step / 2), key).toBe(false);
    }
  });

  it('gives an integer setting the range of its schema as its input', () => {
    const { schema, input } = SETTINGS['search.supplierTimeoutSeconds'];

    expect(input).toEqual({ kind: 'integer', min: 3, max: 120, unit: 'seconds' });
    expect(schema.safeParse(3).success).toBe(true);
    expect(schema.safeParse(120).success).toBe(true);
  });

  it.each([
    ['below the range', 2],
    ['above the range', 121],
    ['a fraction', 15.5],
    ['a string', '15'],
    ['null', null],
    ['nothing', undefined],
  ])('refuses %s for an integer setting', (_name, value) => {
    expect(SETTINGS['search.supplierTimeoutSeconds'].schema.safeParse(value).success).toBe(false);
  });

  it('allows switching the search cache off, and nothing below that', () => {
    const { schema } = SETTINGS['search.cacheMinutes'];

    expect(schema.safeParse(0).success).toBe(true);
    expect(schema.safeParse(-1).success).toBe(false);
  });

  it('takes som rates for some or all of the currencies, with up to four decimals', () => {
    const { schema, input } = SETTINGS['business.kgsRates'];

    expect(input).toEqual({
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: 0.0001,
      max: 10_000,
      fractionDigits: 4,
    });
    expect(schema.parse({ USD: 87.45, KZT: 0.1727 })).toEqual({ USD: 87.45, KZT: 0.1727 });
    expect(schema.parse({ USD: 87.45, EUR: 101.2, RUB: 1.08, KZT: 0.1727 })).toEqual({
      USD: 87.45,
      EUR: 101.2,
      RUB: 1.08,
      KZT: 0.1727,
    });
    expect(schema.parse({ EUR: 10_000, RUB: 0.0001 })).toEqual({ EUR: 10_000, RUB: 0.0001 });
    expect(Object.isFrozen(SETTINGS['business.kgsRates'].default)).toBe(true);
  });

  it.each([
    ['a currency outside the list', { USD: 87.45, GBP: 110 }],
    ['a lower-case code', { usd: 87.45 }],
    ['zero', { USD: 0 }],
    ['a negative rate', { USD: -1 }],
    ['a rate over the cap', { USD: 10_000.01 }],
    ['five decimals', { KZT: 0.17271 }],
    ['a rate as a string', { USD: '87.45' }],
    ['a list instead of a map', [87.45]],
    ['null', null],
  ])('refuses som rates with %s', (_name, value) => {
    expect(SETTINGS['business.kgsRates'].schema.safeParse(value).success).toBe(false);
  });

  it('takes a list of WhatsApp numbers in the stored form, each once, up to twenty', () => {
    const { schema, input } = SETTINGS['whatsapp.allowedNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655500${String(i).padStart(4, '0')}`);

    expect(input).toEqual({ kind: 'phones', maxItems: ALLOWED_NUMBERS_MAX });
    expect(schema.parse([])).toEqual([]);
    expect(schema.parse(['996555123456', '77012345678'])).toEqual(['996555123456', '77012345678']);
    expect(schema.safeParse(numbers(ALLOWED_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(ALLOWED_NUMBERS_MAX + 1)).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.allowedNumbers'].default)).toBe(true);
  });

  it.each([
    ['a number with its plus sign', ['+996555123456']],
    ['a number with spaces', ['996 555 123 456']],
    ['a local number', ['0555123456']],
    ['a chat id', ['996555123456@c.us']],
    ['the same number twice', ['996555123456', '996555123456']],
    ['a number as a number', [996555123456]],
    ['a single number instead of a list', '996555123456'],
    ['null', null],
  ])('refuses a list of WhatsApp numbers with %s', (_name, value) => {
    expect(SETTINGS['whatsapp.allowedNumbers'].schema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['search.supplierTimeoutSeconds', true],
    ['business.kgsRates', true],
    ['whatsapp.allowedNumbers', true],
    ['search', false],
    ['search.unknown', false],
    ['toString', false],
    ['__proto__', false],
    ['constructor', false],
  ])('knows whether %s is a setting', (key, known) => {
    expect(isSettingKey(key)).toBe(known);
  });
});
```

Замените содержимое `apps/admin/src/settings/setting-text.spec.ts` целиком на:

```ts
import { SETTING_GROUPS, SETTING_KEYS, SETTING_UNITS, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import {
  formatHistoryValue,
  formatSettingValue,
  readPhoneLines,
  settingLabel,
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

Замените содержимое `apps/admin/src/pages/settings-page.spec.tsx` целиком на:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingKey, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;

const CHANGED_AT = '2026-10-06T20:30:00.000Z';
const EARLIER = '2026-10-06T05:00:00.000Z';

/** A setting as the API lists it: its default, unless the test stores something. */
const view = (key: SettingKey, stored: Partial<SettingView> = {}): SettingView => ({
  key,
  group: SETTINGS[key].group,
  value: SETTINGS[key].default,
  default: SETTINGS[key].default,
  overridden: false,
  storedValueIgnored: false,
  input: SETTINGS[key].input,
  updatedAt: null,
  updatedBy: null,
  ...stored,
});

const STORED: Partial<Record<SettingKey, Partial<SettingView>>> = {
  'search.supplierTimeoutSeconds': {
    value: 20,
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
  'search.cacheMinutes': { storedValueIgnored: true, updatedAt: CHANGED_AT },
  'business.kgsRates': {
    value: { USD: 87.45, KZT: 0.1727 },
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
  'whatsapp.allowedNumbers': {
    value: ['996555123456'],
    overridden: true,
    updatedAt: CHANGED_AT,
    updatedBy: 'Анна',
  },
};
const LIST = { settings: SETTING_KEYS.map((key) => view(key, STORED[key])) };

const FIRST_PAGE = {
  entries: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
      key: 'search.supplierTimeoutSeconds',
      oldValue: null,
      newValue: 20,
      managerName: 'Анна',
      createdAt: CHANGED_AT,
    },
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
      key: 'business.kgsRates',
      oldValue: { USD: 86 },
      newValue: { USD: 87.45, KZT: 0.1727 },
      managerName: null,
      createdAt: EARLIER,
    },
  ],
  nextBefore: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
};
const SECOND_PAGE = {
  entries: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
      key: 'search.removedLongAgo',
      oldValue: null,
      newValue: 3,
      managerName: 'Борис',
      createdAt: '2026-10-01T05:00:00.000Z',
    },
  ],
  nextBefore: null,
};

function signedInAdmin(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: LIST });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  return api;
}

const requests = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);
/** The row of a setting in the table of its group. */
const settingRow = (group: string, label: string) =>
  within(screen.getByRole('table', { name: group })).getByRole('row', {
    name: new RegExp(label),
  });

describe('the «Настройки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and shows each setting with its value and default', async () => {
    signedInAdmin();
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Настройки' }));

    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Поиск' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Бизнес' })).toBeInTheDocument();
    const timeout = settingRow('Поиск', 'Время на запрос к поставщику');
    expect(within(timeout).getByText('20 с')).toBeInTheDocument();
    expect(within(timeout).getByText('15 с')).toBeInTheDocument();
    expect(within(timeout).getByText('Изменена')).toBeInTheDocument();
    expect(within(timeout).getByText(`${formatDateTime(CHANGED_AT)}, Анна`)).toBeInTheDocument();
    const concurrency = settingRow('Поиск', 'Одновременных запросов к поставщику');
    expect(within(concurrency).getAllByText('2')).toHaveLength(2);
    expect(within(concurrency).getByText('Как по умолчанию')).toBeInTheDocument();
    expect(within(concurrency).queryByRole('button', { name: 'Сбросить' })).toBeNull();
    expect(
      within(settingRow('Поиск', 'Срок кеша поиска')).getByText(
        'Сохранённое значение не подходит — действует значение по умолчанию',
      ),
    ).toBeInTheDocument();
    const rates = settingRow('Бизнес', 'Курс сома');
    expect(within(rates).getByText('USD 87,45 · KZT 0,1727')).toBeInTheDocument();
    expect(within(rates).getByText('не задан')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'WhatsApp' })).toBeInTheDocument();
    const allowed = settingRow('WhatsApp', 'Разрешённые номера');
    expect(within(allowed).getByText('+996555123456')).toBeInTheDocument();
    expect(within(allowed).getByText('нет — ни один чат не обрабатывается')).toBeInTheDocument();
  });

  it('is neither in the menu nor open to a manager without the admin role', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: STAFF });
    renderApp('/settings');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Настройки' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route.startsWith('GET /api/settings'))).toBe(false);
  });

  it('changes a number only within its range', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/search.supplierTimeoutSeconds', {
      status: 200,
      body: { setting: view('search.supplierTimeoutSeconds', { value: 30 }), changed: true },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Поиск', 'Время на запрос к поставщику'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Время на запрос к поставщику' });
    const field = within(dialog).getByRole('textbox', { name: 'Время на запрос к поставщику' });
    expect(field).toHaveValue('20');
    expect(within(dialog).getByText('Целое число от 3 с до 120 с')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, '200');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(within(dialog).getByText('Введите целое число от 3 до 120')).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/search.supplierTimeoutSeconds')).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '30');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(requests(api, 'PUT /api/settings/search.supplierTimeoutSeconds')[0]?.body).toEqual({
      value: 30,
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/settings').length).toBeGreaterThan(1);
    });
  });

  it('sets the som rates of some currencies, checking each one', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/business.kgsRates', {
      status: 200,
      body: { setting: view('business.kgsRates'), changed: true },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Бизнес', 'Курс сома'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Курс сома' });
    const field = (currency: string) => within(dialog).getByRole('textbox', { name: currency });
    expect(field('USD')).toHaveValue('87,45');
    expect(field('EUR')).toHaveValue('');
    expect(field('RUB')).toHaveValue('');
    expect(field('KZT')).toHaveValue('0,1727');
    await user.type(field('EUR'), '101,2');
    await user.clear(field('KZT'));
    await user.type(field('KZT'), '0,17271');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      within(dialog).getByText('Число от 0,0001 до 10 000, не больше 4 знаков после запятой'),
    ).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/business.kgsRates')).toHaveLength(0);

    await user.clear(field('KZT'));
    await user.type(field('KZT'), '0,1727');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/business.kgsRates')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/business.kgsRates')[0]?.body).toEqual({
      value: { USD: 87.45, EUR: 101.2, KZT: 0.1727 },
    });
  });

  it('sets the allowed WhatsApp numbers one per line, naming a line that is not a number', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/whatsapp.allowedNumbers', {
      status: 200,
      body: { setting: view('whatsapp.allowedNumbers'), changed: true },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('WhatsApp', 'Разрешённые номера'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Разрешённые номера' });
    const field = within(dialog).getByRole('textbox', { name: 'Номера, по одному в строке' });
    expect(field).toHaveValue('+996555123456');
    await user.type(field, '{Enter}0555 123 456{Enter}+7 (701) 234-56-78');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      within(dialog).getByText(
        'Строка 2: «0555 123 456» — не номер в международном формате (+996 555 123 456)',
      ),
    ).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '+996 555 123 456{Enter}+7 (701) 234-56-78{Enter}996555123456');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')[0]?.body).toEqual({
      value: ['996555123456', '77012345678'],
    });
  });

  it('refuses more allowed numbers than the list takes', async () => {
    const api = signedInAdmin();
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('WhatsApp', 'Разрешённые номера'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Разрешённые номера' });
    const field = within(dialog).getByRole('textbox', { name: 'Номера, по одному в строке' });
    await user.clear(field);
    // Pasted at once: typing 21 lines key by key would only make the test slow.
    await user.click(field);
    await user.paste(
      Array.from({ length: 21 }, (_, i) => `+99655500${String(i).padStart(4, '0')}`).join('\n'),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(within(dialog).getByText('Не больше 20 номеров')).toBeInTheDocument();
    expect(requests(api, 'PUT /api/settings/whatsapp.allowedNumbers')).toHaveLength(0);
  });

  it('keeps the dialog open with the reason when the server refuses the value', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/search.offersForAi', {
      status: 400,
      body: { statusCode: 400, code: 'VALIDATION_FAILED', message: 'Request validation failed' },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Поиск', 'Предложений для AI'));

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Предложений для AI' });
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Сервер не принял значение');
  });

  it('resets a changed setting to its default', async () => {
    const api = signedInAdmin();
    api.on('DELETE', '/settings/search.supplierTimeoutSeconds', {
      status: 200,
      body: { setting: view('search.supplierTimeoutSeconds'), changed: true },
    });
    const { user } = renderApp('/settings');
    const row = await waitFor(() => settingRow('Поиск', 'Время на запрос к поставщику'));

    await user.click(within(row).getByRole('button', { name: 'Сбросить' }));

    await waitFor(() => {
      expect(requests(api, 'DELETE /api/settings/search.supplierTimeoutSeconds')).toHaveLength(1);
    });
    await waitFor(() => {
      expect(requests(api, 'GET /api/settings').length).toBeGreaterThan(1);
    });
  });

  it('shows the history newest first and loads older changes on request', async () => {
    const api = signedInAdmin();
    let page = 0;
    api.on('GET', '/settings/history', () => {
      page += 1;
      return { status: 200, body: page === 1 ? FIRST_PAGE : SECOND_PAGE };
    });
    const { user } = renderApp('/settings');

    const table = await screen.findByRole('table', { name: 'Журнал изменений' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      `${formatDateTime(CHANGED_AT)}Время на запрос к поставщикупо умолчанию20 сАнна`,
      `${formatDateTime(EARLIER)}Курс сомаUSD 86USD 87,45 · KZT 0,1727—`,
    ]);

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    expect(await within(table).findByText('search.removedLongAgo')).toBeInTheDocument();
    const urls = vi
      .mocked(fetch)
      .mock.calls.map(([input]) => (typeof input === 'string' ? input : ''));
    expect(urls).toContain(`/api/settings/history?before=${FIRST_PAGE.nextBefore}`);
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('says when nothing has been changed yet', async () => {
    signedInAdmin();
    renderApp('/settings');

    expect(await screen.findByText('Изменений ещё не было.')).toBeInTheDocument();
  });

  it('offers to retry when the settings cannot be loaded, and shows them once they can', async () => {
    const api = signedInAdmin();
    api.on('GET', '/settings', { status: 502, text: '<html>Bad Gateway</html>' });
    const { user } = renderApp('/settings');

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер сейчас не отвечает');

    api.on('GET', '/settings', { status: 200, body: LIST });
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('heading', { name: 'Поиск' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  4 failed | 108 passed (112)` и `Tests  19 failed | 1592 passed (1611)`. Падают `phone-numbers.spec.ts` целиком (`Cannot find module './phone-numbers.js'`), в `settings.spec.ts` — тесты группы `whatsapp` и настройки `whatsapp.allowedNumbers` (`Cannot destructure property 'schema' of 'SETTINGS.whatsapp.allowedNumbers' as it is undefined`, `expected [ 'search', 'business' ] to deeply equal [ 'search', 'business', 'whatsapp' ]`), в `setting-text.spec.ts` — три новых теста, в `settings-page.spec.tsx` — три (`Unable to find an accessible element with the role "heading" and name "WhatsApp"`).

- [ ] **Step 4: Написать реализацию**

Создайте `packages/contracts/src/phone-numbers.ts`:

```ts
import * as z from 'zod';

/*
 * Phone numbers as the platform keeps them: the digits of the international format, without `+`
 * and without spaces (`996555123456`). WhatsApp names a chat by the same digits
 * (`996555123456@c.us`), so a stored number and a chat compare as plain strings.
 */

/** 8 to 15 digits, the first not 0 (E.164 allows 15 at most; a local number starts with 0). */
export const PhoneNumberSchema = z.string().regex(/^[1-9]\d{7,14}$/);

/** Separators people type inside a number: spaces, dashes, dots, brackets. */
const SEPARATORS = /[\s\-.()]/g;

/**
 * A number as typed (`+996 (555) 12-34-56`) in the stored form (`996555123456`); undefined for
 * anything else: letters, a local number (`0555 123 456`), too few or too many digits.
 */
export function normalizePhoneNumber(text: string): string | undefined {
  const compact = text.replace(SEPARATORS, '');
  const digits = compact.startsWith('+') ? compact.slice(1) : compact;
  return PhoneNumberSchema.safeParse(digits).success ? digits : undefined;
}

/** `996555123456` → `+996555123456`: how the admin panel shows a stored number. */
export function formatPhoneNumber(digits: string): string {
  return `+${digits}`;
}
```

Замените содержимое `packages/contracts/src/settings.ts` целиком на:

```ts
import * as z from 'zod';
import { PhoneNumberSchema } from './phone-numbers.js';

/*
 * Settings an administrator changes in the «Настройки» section, applied without a release (spec,
 * section 4 «Настройки»). Every setting is described here once, for the API and the admin panel
 * alike: its key, its group, the schema with the allowed range, the default and what the panel
 * needs to draw its input. The database keeps only the values an administrator changed and the
 * log of changes; a key without a stored value has its default.
 *
 * Adding a setting: an entry in SETTINGS built with one of the helpers below (a new group: an
 * entry in SETTING_GROUPS as well), and its label and hint in the admin panel's `ru.ts`
 * (`settings.items`, then `settings.groups` for a new group); a test of the panel checks that
 * every key and group has them. A key removed from SETTINGS leaves its stored value unused:
 * reading ignores keys it does not know.
 */

/** Groups in the order the «Настройки» section shows them. Later stages add theirs (AI, …). */
export const SETTING_GROUPS = ['search', 'business', 'whatsapp'] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** What the number of an integer setting counts; the panel names the unit. */
export const SETTING_UNITS = ['seconds', 'minutes', 'mebibytes', 'count'] as const;
export type SettingUnit = (typeof SETTING_UNITS)[number];

/**
 * Currencies a som rate can be set for: the ones the suppliers quote prices in (SAMO operators
 * of the region: US dollars, euros, roubles, tenge). Another one is a code change: the rates of
 * a currency outside this list would never be read.
 */
export const KGS_RATE_CURRENCIES = ['USD', 'EUR', 'RUB', 'KZT'] as const;
export type KgsRateCurrency = (typeof KGS_RATE_CURRENCIES)[number];
/** Som for one unit of a currency: from a hundredth of a tiyin to ten thousand som. */
export const KGS_RATE_MIN = 0.0001;
export const KGS_RATE_MAX = 10_000;
/** Decimals a rate may have: a bank publishes the rate of tenge as 0.1727. */
export const KGS_RATE_FRACTION_DIGITS = 4;
/** Som per unit of each currency that has a rate; a currency without one gets no som price. */
export type KgsRates = Partial<Record<KgsRateCurrency, number>>;

/**
 * The most numbers the allow-list of WhatsApp takes: the test numbers of stage 3, not an address
 * book (stage 3 plan, section 3).
 */
export const ALLOWED_NUMBERS_MAX = 20;

/** What the admin panel needs to draw the input of a setting; built together with its schema. */
export const SettingInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('integer'),
    min: z.int(),
    max: z.int(),
    unit: z.enum(SETTING_UNITS),
  }),
  z.object({
    kind: z.literal('rates'),
    currencies: z.array(z.enum(KGS_RATE_CURRENCIES)),
    min: z.number(),
    max: z.number(),
    fractionDigits: z.int(),
  }),
  z.object({
    kind: z.literal('phones'),
    maxItems: z.int(),
  }),
]);
export type SettingInput = z.infer<typeof SettingInputSchema>;

/** One setting: its group, what values it takes, its value until an administrator sets one. */
export interface SettingDefinition<T = unknown> {
  readonly group: SettingGroup;
  readonly schema: z.ZodType<T>;
  readonly default: T;
  readonly input: SettingInput;
}

/** A whole number from `min` to `max`, counting `unit`. */
function integerSetting(
  group: SettingGroup,
  range: { min: number; max: number; unit: SettingUnit },
  defaultValue: number,
): SettingDefinition<number> {
  return {
    group,
    schema: z.int().min(range.min).max(range.max),
    default: defaultValue,
    input: { kind: 'integer', min: range.min, max: range.max, unit: range.unit },
  };
}

/** True when `value` has at most KGS_RATE_FRACTION_DIGITS decimals (87.45 yes, 0.17271 no). */
function hasRateFractionDigits(value: number): boolean {
  return Number(value.toFixed(KGS_RATE_FRACTION_DIGITS)) === value;
}

/** Som per unit of a currency. */
export const KgsRateSchema = z
  .number()
  .min(KGS_RATE_MIN)
  .max(KGS_RATE_MAX)
  .refine(hasRateFractionDigits, {
    message: `At most ${KGS_RATE_FRACTION_DIGITS} decimals`,
  });

/** The som rates: any of KGS_RATE_CURRENCIES, nothing else. */
function kgsRatesSetting(group: SettingGroup): SettingDefinition<KgsRates> {
  return {
    group,
    schema: z.partialRecord(z.enum(KGS_RATE_CURRENCIES), KgsRateSchema),
    // No rate until an administrator sets one: a rate written into the code would go stale
    // without anyone noticing, and a wrong som price is worse than none. Frozen: every reader
    // gets this same object.
    default: Object.freeze({}),
    input: {
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: KGS_RATE_MIN,
      max: KGS_RATE_MAX,
      fractionDigits: KGS_RATE_FRACTION_DIGITS,
    },
  };
}

/** True when no number is in the list twice. */
const distinct = (numbers: readonly string[]): boolean => new Set(numbers).size === numbers.length;

/**
 * A list of phone numbers in the stored form (`PhoneNumberSchema`: digits of the international
 * format), each once, at most `maxItems`. Empty by default.
 */
function phoneListSetting(
  group: SettingGroup,
  maxItems: number,
): SettingDefinition<readonly string[]> {
  return {
    group,
    schema: z
      .array(PhoneNumberSchema)
      .max(maxItems)
      .refine(distinct, { message: 'Each number once' }),
    // Frozen: every reader gets this same list.
    default: Object.freeze([] as string[]),
    input: { kind: 'phones', maxItems },
  };
}

/**
 * Every setting, by key: `<group>.<name>`, in the order the section shows them. The defaults of
 * «Поиск» are the starting values of the stage plan (README, section 8) and of the SAMO transport
 * (`SAMO_TRANSPORT_DEFAULTS`): 15 s, 2 requests at a time, 32 MiB, 6 requests per search, 5
 * minutes of cache; the AI gets the 8 best offers (spec, section 6).
 */
export const SETTINGS = {
  /** Time for one request to a supplier, the wait for a free slot included. */
  'search.supplierTimeoutSeconds': integerSetting(
    'search',
    { min: 3, max: 120, unit: 'seconds' },
    15,
  ),
  /** Requests to one supplier at a time, per process (web and worker each). */
  'search.supplierConcurrency': integerSetting('search', { min: 1, max: 10, unit: 'count' }, 2),
  /** The longest answer of a supplier read; a longer one fails. */
  'search.supplierMaxResponseMebibytes': integerSetting(
    'search',
    { min: 1, max: 256, unit: 'mebibytes' },
    32,
  ),
  /** Requests to suppliers one search may make (date windows of every supplier together). */
  'search.maxRequestsPerSearch': integerSetting('search', { min: 1, max: 30, unit: 'count' }, 6),
  /** How long the result of a search is reused for the same request; 0 — not at all. */
  'search.cacheMinutes': integerSetting('search', { min: 0, max: 60, unit: 'minutes' }, 5),
  /** How many of the best offers of a search the AI gets. */
  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),
  /** Som per unit of a supplier's currency, for the som price shown next to it. */
  'business.kgsRates': kgsRatesSetting('business'),
  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing). A message from or to any other chat is dropped where it comes in:
   * never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
} as const;

export type SettingKey = keyof typeof SETTINGS;
/** The value of a setting, as its schema gives it. */
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K]['default'];

/** Every key, in the order of SETTINGS; frozen, as every reader shares it. */
export const SETTING_KEYS: readonly SettingKey[] = Object.freeze(
  Object.keys(SETTINGS) as SettingKey[],
);

/** True for a key of SETTINGS; never for a key every object has (`toString`, `__proto__`). */
export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key);
}

/** The description of a setting, read through its key as a plain string. */
export function settingDefinition(key: SettingKey): SettingDefinition {
  return SETTINGS[key];
}
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './phone-numbers.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

Замените содержимое `apps/admin/src/i18n/ru.ts` целиком на:

```ts
/**
 * Every text of the interface. A second language is a second file with the same keys
 * (`satisfies Messages` keeps them in step).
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
    search: 'Поиск туров',
    changePassword: 'Сменить пароль',
    managers: 'Менеджеры',
    suppliers: 'Поставщики',
    settings: 'Настройки',
    logout: 'Выйти',
    logoutFailed: 'Не удалось выйти: сеанс ещё открыт. Повторите попытку.',
    menu: 'Меню',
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
      'Сбои запросов к поставщикам за последние 30 дней и задачи, которые не выполнились. Сбои доставки сообщений и инструментов AI появятся здесь вместе с ними.',
    tabs: {
      suppliers: 'Поставщики',
      jobs: 'Задачи',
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
      search: 'Поиск',
      business: 'Бизнес',
      whatsapp: 'WhatsApp',
    },
    // One entry per setting of SETTINGS (@amin/contracts), by its key: `search.cacheMinutes` is
    // `items.search.cacheMinutes`. A test checks that every setting has its label and hint.
    items: {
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
      },
      whatsapp: {
        allowedNumbers: {
          label: 'Разрешённые номера',
          hint: 'Только с этими номерами WhatsApp платформа ведёт переписку. Сообщения других чатов, групп, статусов и каналов отбрасываются при получении: не сохраняются, не попадают в очередь и остаются без ответа. Пустой список — не обрабатывается ни один чат.',
        },
      },
    },
    units: {
      seconds: '{{value}} с',
      minutes: '{{value}} мин',
      mebibytes: '{{value}} МиБ',
      count: '{{value}}',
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
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
/** The shape every language file must have. */
export type Messages = Widen<typeof ru>;
```

Замените содержимое `apps/admin/src/settings/setting-text.ts` целиком на:

```ts
import {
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
 * A value as the section shows it: a number with its unit, the som rates of the currencies that
 * have one, the phone numbers with their plus sign. A value of another shape (stored by an older
 * release) is shown as it is.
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
} from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core';
import type { TFunction } from 'i18next';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber, readPhoneLines, settingHint, settingLabel } from './setting-text.js';
import { settingsErrorMessage } from './settings-error.js';
import { useUpdateSetting } from './use-settings.js';

type IntegerInput = Extract<SettingInput, { kind: 'integer' }>;
type PhonesInput = Extract<SettingInput, { kind: 'phones' }>;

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

/**
 * The texts of the fields for a value: `value` for a number and for a list of phone numbers (one
 * per line, with the plus sign), one per currency for the som rates (empty: no rate).
 */
function textsOf(input: SettingInput, value: unknown): Record<string, string> {
  if (input.kind === 'integer') {
    return { value: typeof value === 'number' ? numberText(value) : '' };
  }
  if (input.kind === 'phones') {
    const numbers = Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
    return { value: numbers.map(formatPhoneNumber).join('\n') };
  }
  const rates = (typeof value === 'object' && value !== null ? value : {}) as Record<
    string,
    unknown
  >;
  return Object.fromEntries(
    input.currencies.map((currency) => {
      const rate = rates[currency];
      return [currency, typeof rate === 'number' ? numberText(rate) : ''];
    }),
  );
}

/**
 * The value the texts of the fields make, for the setting's schema to check. A list of numbers is
 * read by `readPhoneLines` before this, so here its lines are numbers.
 */
function valueOf(input: SettingInput, texts: Record<string, string>): unknown {
  if (input.kind === 'integer') return parseNumber(texts['value'] ?? '');
  if (input.kind === 'phones') {
    const read = readPhoneLines(texts['value'] ?? '');
    return 'numbers' in read ? read.numbers : undefined;
  }
  return Object.fromEntries(
    input.currencies.flatMap((currency) => {
      const rate = parseNumber(texts[currency] ?? '');
      return rate === undefined ? [] : [[currency, rate]];
    }),
  );
}

/** The message of a refused field, by the kind of the setting. */
function fieldError(input: SettingInput, t: TFunction): string {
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
  /** Fields whose text the schema refused: `value`, or a currency. */
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (input.kind === 'phones') {
      const read = readPhoneLines(texts['value'] ?? '');
      setBadLine('line' in read ? t('settings.edit.phonesInvalid', read) : undefined);
      if ('line' in read) return;
    }
    const parsed = settingDefinition(setting.key).schema.safeParse(valueOf(input, texts));
    if (!parsed.success) {
      setRefused(
        new Set(
          parsed.error.issues.map((issue) =>
            input.kind === 'rates' ? String(issue.path[0] ?? '') : 'value',
          ),
        ),
      );
      return;
    }
    setRefused(new Set());
    update.mutate({ key: setting.key, value: parsed.data }, { onSuccess: onClose });
  };

  const setText = (field: string, text: string) => {
    setTexts((current) => ({ ...current, [field]: text }));
  };

  return (
    <Modal opened onClose={onClose} title={settingLabel(setting.key, t)}>
      <form onSubmit={onSubmit} noValidate>
        <Stack>
          <Text size="sm" c="dimmed">
            {settingHint(setting.key, t)}
          </Text>
          {input.kind === 'integer' && (
            <IntegerField
              input={input}
              label={settingLabel(setting.key, t)}
              text={texts['value'] ?? ''}
              error={refused.has('value') ? fieldError(input, t) : undefined}
              onChange={(text) => setText('value', text)}
            />
          )}
          {input.kind === 'phones' && (
            <PhonesField
              input={input}
              text={texts['value'] ?? ''}
              error={badLine ?? (refused.has('value') ? fieldError(input, t) : undefined)}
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
                  error={refused.has(currency) ? fieldError(input, t) : undefined}
                  onChange={(text) => setText(currency, text)}
                />
              ))}
            </>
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
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  112 passed (112)` и `Tests  1629 passed (1629)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  112 passed (112)` и `Tests  1629 passed (1629)`.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src apps/admin/src
git commit -m "feat(settings): the allow-list of WhatsApp numbers" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Таблицы диалогов

Клиенты, их идентификаторы, диалоги, сообщения, вложения и события каналов — с проверками, уникальностями, индексами и триггерами `updated_at`.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: перечни `CHANNELS`, `IDENTITY_KINDS`, `CONVERSATION_MODES`, `CONVERSATION_STATUSES`, `MESSAGE_DIRECTIONS`, `MESSAGE_AUTHORS`, `MESSAGE_TYPES`, `MESSAGE_STATUSES`, `ATTACHMENT_STATUSES`; таблицы `customers`, `customerIdentities`, `conversations`, `messages`, `attachments`, `channelEvents`; `MessageVersion`; типы строк)
- Create: `apps/api/drizzle/0012_conversations.sql`, `apps/api/drizzle/meta/0012_snapshot.json`, `apps/api/drizzle/0013_conversations_triggers.sql`, `apps/api/drizzle/meta/0013_snapshot.json` (создаёт drizzle-kit; `0013` затем пишется руками)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Test: `apps/api/test/conversation-tables.int-spec.ts`
- Test: `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (этап 1): `managers`, функция `set_updated_at()` миграции `0001`, `createdAt`/`updatedAt`.
- Produces: таблицы и перечни выше; типы `Channel`, `IdentityKind`, `ConversationMode`, `ConversationStatus`, `MessageDirection`, `MessageAuthor`, `MessageType`, `MessageStatus`, `AttachmentStatus`, `Customer`, `CustomerIdentity`, `Conversation`, `Message`, `NewMessage`, `Attachment`, `ChannelEvent`, `MessageVersion`; триггеры `customers_set_updated_at`, `conversations_set_updated_at`, `messages_set_updated_at`, `attachments_set_updated_at`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/conversation-tables.int-spec.ts`:

```ts
import { eq, inArray, like, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
  type NewMessage,
} from '../src/db/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A number of its own, so no other file's `numberOf()` (9965…, 9967…) can meet it. */
const PHONE = `9966${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** Rejections are the subject here: returns what an insert or update threw. */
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

describe('the conversation tables', () => {
  let pool: pg.Pool;
  let db: Db;
  /** Customers this file created: their conversations, messages and identities go with them. */
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, 'test-tables-%'));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newCustomer = async (phone: string | null = null) => {
    const [row] = await db.insert(customers).values({ phone }).returning();
    created.push(row!.id);
    return row!;
  };
  const newConversation = async () => {
    const customer = await newCustomer();
    const [row] = await db
      .insert(conversations)
      .values({ customerId: customer.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return row!;
  };
  const incoming = (conversationId: string, overrides: Partial<NewMessage> = {}): NewMessage => ({
    conversationId,
    channel: 'whatsapp',
    direction: 'in',
    author: 'customer',
    type: 'text',
    text: 'Здравствуйте',
    externalId: `test-tables-${crypto.randomUUID()}`,
    status: 'received',
    occurredAt: new Date(),
    ...overrides,
  });

  it('fills in the ids, the defaults and the timestamps', async () => {
    const conversation = await newConversation();
    const [message] = await db.insert(messages).values(incoming(conversation.id)).returning();

    expect(conversation).toMatchObject({
      id: expect.stringMatching(UUID) as string,
      status: 'open',
      preexisting: false,
      assignedManagerId: null,
      lastMessageAt: null,
      unreadCount: 0,
    });
    expect(conversation.createdAt).toBeInstanceOf(Date);
    expect(message).toMatchObject({
      id: expect.stringMatching(UUID) as string,
      editHistory: [],
      editedAt: null,
      deletedAt: null,
      managerId: null,
    });
  });

  it('keeps one identity per channel, kind and id, and lets the number and the LID differ', async () => {
    const customer = await newCustomer(PHONE);
    const other = await newCustomer();
    await db.insert(customerIdentities).values([
      { customerId: customer.id, channel: 'whatsapp', kind: 'phone', externalId: PHONE },
      { customerId: customer.id, channel: 'whatsapp', kind: 'lid', externalId: PHONE },
    ]);

    expect(
      await violation(
        db.insert(customerIdentities).values({
          customerId: other.id,
          channel: 'whatsapp',
          kind: 'phone',
          externalId: PHONE,
        }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'customer_identities_channel_kind_external_id_key',
    });
  });

  it('keeps a number only in the stored form', async () => {
    const customer = await newCustomer();

    expect(
      await violation(
        db.insert(customerIdentities).values({
          customerId: customer.id,
          channel: 'whatsapp',
          kind: 'phone',
          externalId: `+${PHONE}`,
        }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'customer_identities_phone_check' });
    expect(await violation(db.insert(customers).values({ phone: '0555000001' }))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'customers_phone_check',
    });
  });

  it('keeps one conversation per customer and channel', async () => {
    const conversation = await newConversation();

    expect(
      await violation(
        db
          .insert(conversations)
          .values({ customerId: conversation.customerId, channel: 'whatsapp', mode: 'human' }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversations_customer_id_channel_key',
    });
  });

  it('keeps one message per channel and id, and any number of messages without one', async () => {
    const conversation = await newConversation();
    const first = incoming(conversation.id);
    await db.insert(messages).values(first);
    const queued = {
      direction: 'out',
      author: 'ai',
      status: 'queued',
      externalId: null,
    } as const;
    await db.insert(messages).values(incoming(conversation.id, queued));
    await db.insert(messages).values(incoming(conversation.id, queued));

    expect(
      await violation(
        db.insert(messages).values(incoming(conversation.id, { externalId: first.externalId })),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'messages_channel_external_id_key',
    });
  });

  it.each([
    ['a channel the code does not have', { channel: 'instagram' }, 'messages_channel_check'],
    ['an unknown type', { type: 'sticker' }, 'messages_type_check'],
    [
      'an unknown status',
      { direction: 'out', author: 'ai', status: 'seen' },
      'messages_status_check',
    ],
    ['an incoming message by the AI', { author: 'ai' }, 'messages_direction_author_check'],
    [
      'an outgoing message by the customer',
      { direction: 'out' },
      'messages_direction_author_check',
    ],
    [
      'an incoming message with a delivery status',
      { status: 'delivered' },
      'messages_direction_status_check',
    ],
    [
      'an outgoing message marked received',
      { direction: 'out', author: 'manager' },
      'messages_direction_status_check',
    ],
  ])('refuses %s', async (_name, overrides, constraint) => {
    const conversation = await newConversation();

    expect(
      await violation(
        db.insert(messages).values(incoming(conversation.id, overrides as Partial<NewMessage>)),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint });
  });

  it('names a manager only on a message a manager wrote', async () => {
    const conversation = await newConversation();
    const [manager] = await db
      .execute<{ id: string }>(
        sql`INSERT INTO managers (email, name, password_hash, role) VALUES (${`tables-${crypto.randomUUID()}@example.com`}, 'Aiperi', 'scrypt$placeholder', 'manager') RETURNING id`,
      )
      .then((result) => result.rows);
    try {
      await db.insert(messages).values(
        incoming(conversation.id, {
          direction: 'out',
          author: 'manager',
          managerId: manager!.id,
          status: 'queued',
        }),
      );

      expect(
        await violation(
          db.insert(messages).values(
            incoming(conversation.id, {
              direction: 'out',
              author: 'ai',
              managerId: manager!.id,
              status: 'queued',
            }),
          ),
        ),
      ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'messages_manager_id_check' });
    } finally {
      await db.delete(messages).where(eq(messages.conversationId, conversation.id));
      await db.execute(sql`DELETE FROM managers WHERE id = ${manager!.id}`);
    }
  });

  it.each([
    ['a channel the code does not have', { channel: 'instagram' }, 'conversations_channel_check'],
    ['an unknown mode', { mode: 'auto' }, 'conversations_mode_check'],
    ['an unknown status', { status: 'archived' }, 'conversations_status_check'],
    ['a negative unread count', { unreadCount: -1 }, 'conversations_unread_count_check'],
  ])('refuses a conversation with %s', async (_name, overrides, constraint) => {
    const customer = await newCustomer();

    expect(
      await violation(
        db.insert(conversations).values({
          customerId: customer.id,
          channel: 'whatsapp',
          mode: 'ai',
          ...overrides,
        } as {
          customerId: string;
          channel: 'whatsapp';
          mode: 'ai';
        }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint });
  });

  it('keeps one attachment per place, and its storage key exactly when it is stored', async () => {
    const conversation = await newConversation();
    const [message] = await db.insert(messages).values(incoming(conversation.id)).returning();
    await db.insert(attachments).values({ messageId: message!.id, position: 0 });

    expect(
      await violation(db.insert(attachments).values({ messageId: message!.id, position: 0 })),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'attachments_message_id_position_key',
    });
    expect(
      await violation(
        db.insert(attachments).values({ messageId: message!.id, position: 1, status: 'stored' }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'attachments_storage_key_check' });
    expect(
      await violation(
        db
          .insert(attachments)
          .values({ messageId: message!.id, position: 1, storageKey: 'media/one' }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'attachments_storage_key_check' });
  });

  it('keeps one event per channel and event id', async () => {
    const event = {
      channel: 'whatsapp' as const,
      sourceId: 'test-tables-evt-1',
      event: 'message.any',
      payload: { id: 'test-tables-evt-1' },
    };
    const [row] = await db.insert(channelEvents).values(event).returning();

    expect(row).toMatchObject({ processedAt: null, receivedAt: expect.any(Date) as Date });
    expect(await violation(db.insert(channelEvents).values(event))).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'channel_events_channel_source_id_key',
    });
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const customer = await newCustomer();
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer.id,
        channel: 'whatsapp',
        mode: 'ai',
        createdAt: earlier,
        updatedAt: earlier,
      })
      .returning();

    const [unchanged] = await db
      .update(conversations)
      .set({ mode: 'ai' })
      .where(eq(conversations.id, conversation!.id))
      .returning();
    const [changed] = await db
      .update(conversations)
      .set({ mode: 'human' })
      .where(eq(conversations.id, conversation!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('takes the messages and attachments with a conversation, and keeps a customer who has one', async () => {
    const conversation = await newConversation();
    const [message] = await db.insert(messages).values(incoming(conversation.id)).returning();
    await db.insert(attachments).values({ messageId: message!.id, position: 0 });

    expect(
      await violation(db.delete(customers).where(eq(customers.id, conversation.customerId))),
    ).toEqual({
      code: PgErrorCode.foreignKeyViolation,
      constraint: 'conversations_customer_id_customers_id_fk',
    });

    await db.delete(conversations).where(eq(conversations.id, conversation.id));

    expect(await db.select().from(messages).where(eq(messages.id, message!.id))).toEqual([]);
    expect(
      await db.select().from(attachments).where(eq(attachments.messageId, message!.id)),
    ).toEqual([]);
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

    expect(result).toEqual({ applied: 14 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'attachments',
      'channel_events',
      'conversations',
      'customer_identities',
      'customers',
      'login_attempts',
      'manager_sessions',
      'managers',
      'messages',
      'offers',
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
    ]);
    const triggers = await query<{ tgname: string }>(
      url,
      "SELECT tgname FROM pg_trigger WHERE tgname LIKE '%_set_updated_at' ORDER BY tgname",
    );
    expect(triggers.map((row) => row.tgname)).toEqual([
      'attachments_set_updated_at',
      'conversations_set_updated_at',
      'customers_set_updated_at',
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
    const seeded = await query<{ code: string }>(
      url,
      'SELECT code FROM suppliers ORDER BY env_index',
    );
    expect(seeded.map((row) => row.code)).toEqual(['kompas', 'crystalbay']);
    expect(await appliedRows(url)).toEqual([{ count: '14' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '14' }]);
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
    expect(results).toEqual([{ applied: 14 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '14' }]);
  });
});
```

Замените содержимое `apps/api/test/schema.int-spec.ts` целиком на:

```ts
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { managers, managerSessions } from '../src/db/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Rejections are the subject here: returns what an insert or update threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('schema constraints', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    // Every table that refers to managers goes too: TRUNCATE refuses to leave a reference dangling.
    // The conversations go with their messages and attachments; customers stay, unreferenced.
    await pool.query(
      'TRUNCATE TABLE manager_sessions, settings, settings_history, offers, searches, attachments, messages, conversations, managers',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  const newManager = (email: string) => ({
    email,
    name: 'Aiperi',
    passwordHash: 'scrypt$placeholder',
    role: 'manager' as const,
  });

  it('fills in the id (time-ordered uuid v7), the flags and the timestamps', async () => {
    const [row] = await db.insert(managers).values(newManager('a@example.test')).returning();

    expect(row?.id).toMatch(UUID);
    expect(row).toMatchObject({ active: true, mustChangePassword: true });
    expect(row?.createdAt).toBeInstanceOf(Date);
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('rejects a second manager whose email differs only in case', async () => {
    await db.insert(managers).values(newManager('Aiperi@example.test'));

    const error = await rejection(db.insert(managers).values(newManager('aiperi@EXAMPLE.test')));

    expect(isUniqueViolation(error, 'managers_email_lower_key')).toBe(true);
  });

  it('rejects a role outside the allowed list', async () => {
    const error = await rejection(
      db.insert(managers).values({ ...newManager('b@example.test'), role: 'owner' as 'admin' }),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'managers_role_check',
    });
  });

  it('deletes the sessions of a manager together with the manager', async () => {
    const [manager] = await db.insert(managers).values(newManager('c@example.test')).returning();
    await db.insert(managerSessions).values({
      managerId: manager!.id,
      tokenHash: 'hash-1',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await db.delete(managers).where(eq(managers.id, manager!.id));

    expect(await db.select().from(managerSessions)).toEqual([]);
  });

  it('rejects two sessions with the same token hash', async () => {
    const [manager] = await db.insert(managers).values(newManager('d@example.test')).returning();
    const session = {
      managerId: manager!.id,
      tokenHash: 'hash-2',
      expiresAt: new Date(Date.now() + 60_000),
    };
    await db.insert(managerSessions).values(session);

    const error = await rejection(db.insert(managerSessions).values(session));

    expect(isUniqueViolation(error, 'manager_sessions_token_hash_key')).toBe(true);
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(managers)
      .values({ ...newManager('e@example.test'), createdAt: earlier, updatedAt: earlier })
      .returning();

    const [unchanged] = await db
      .update(managers)
      .set({ name: 'Aiperi' })
      .where(eq(managers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(managers)
      .set({ name: 'Aiperi A.' })
      .where(eq(managers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('has the indexes the lookups of later parts rely on', async () => {
    const indexes = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`,
    );

    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'attachments_message_id_position_key',
      'attachments_pkey',
      'channel_events_channel_source_id_key',
      'channel_events_pkey',
      'channel_events_received_at_idx',
      'conversations_customer_id_channel_key',
      'conversations_last_message_at_idx',
      'conversations_pkey',
      'customer_identities_channel_kind_external_id_key',
      'customer_identities_customer_id_idx',
      'customer_identities_pkey',
      'customers_phone_idx',
      'customers_pkey',
      'login_attempts_email_created_at_idx',
      'login_attempts_ip_created_at_idx',
      'login_attempts_pkey',
      'manager_sessions_expires_at_idx',
      'manager_sessions_manager_id_idx',
      'manager_sessions_pkey',
      'manager_sessions_token_hash_key',
      'managers_email_lower_key',
      'managers_pkey',
      'messages_channel_external_id_key',
      'messages_conversation_id_occurred_at_idx',
      'messages_pkey',
      'offers_pkey',
      'offers_search_id_rank_key',
      'searches_created_at_idx',
      'searches_pkey',
      'searches_query_hash_created_at_idx',
      'settings_history_pkey',
      'settings_pkey',
      'supplier_countries_pkey',
      'supplier_countries_supplier_id_external_id_key',
      'supplier_departures_pkey',
      'supplier_departures_supplier_id_external_id_key',
      'supplier_errors_code_occurred_at_idx',
      'supplier_errors_occurred_at_idx',
      'supplier_errors_pkey',
      'supplier_errors_supplier_id_occurred_at_idx',
      'supplier_hotels_pkey',
      'supplier_hotels_supplier_id_country_idx',
      'supplier_hotels_supplier_id_external_id_key',
      'supplier_hotels_supplier_id_resort_idx',
      'supplier_meals_pkey',
      'supplier_meals_supplier_id_external_id_key',
      'supplier_resorts_pkey',
      'supplier_resorts_supplier_id_country_idx',
      'supplier_resorts_supplier_id_external_id_key',
      'supplier_routes_pkey',
      'supplier_routes_supplier_id_country_idx',
      'supplier_routes_supplier_id_departure_country_key',
      'suppliers_code_key',
      'suppliers_env_index_key',
      'suppliers_pkey',
    ]);
  });

  it('survives a connection lost in the middle of a transaction', async () => {
    const failed = await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('f@example.test'));
        // The server closes this very connection; the transaction cannot complete.
        await tx.execute(sql`SELECT pg_terminate_backend(pg_backend_pid())`);
      }),
    );

    // Drizzle reports the rollback it could not send; the driver's message is underneath.
    expect(failed).toBeInstanceOf(Error);
    expect((failed as Error).cause).toMatchObject({
      message: 'Connection terminated unexpectedly',
    });
    // The process is still here, the pool hands out a working connection, nothing was committed.
    expect(await db.select().from(managers)).toEqual([]);
  });

  it('keeps the connection after an error thrown by the work itself', async () => {
    const removed: unknown[] = [];
    pool.on('remove', (client) => removed.push(client));

    await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('g@example.test'));
        throw new Error('business rule failed');
      }),
    );

    expect(await db.select().from(managers)).toEqual([]); // rolled back
    expect(removed).toEqual([]); // the connection went back to the pool as usable
  });

  it('returns the connection to the pool even when the transaction cannot begin', async () => {
    // A pool of one: a leaked connection would make every later query wait forever.
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl'), DATABASE_POOL_MAX: '1' });
    const single = createPool(config, 'amin-test-single', () => undefined);
    try {
      for (let round = 0; round < 3; round += 1) {
        // Open the pool's one connection, then have the server close it while it sits idle;
        // the very next transaction is handed that dead connection and fails at BEGIN.
        await single.query('SELECT 1');
        await pool.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-test-single' AND datname = current_database()",
        );
        await withTransaction(single, async (tx) => {
          await tx.execute(sql`SELECT 1`);
        }).catch(() => undefined);
      }

      expect((await single.query<{ one: number }>('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
    } finally {
      await single.end();
    }
  });
});
```

Замените содержимое `apps/api/test/database.int-spec.ts` целиком на:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase, dropStaleDatabases } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

describe('database module', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
  });

  afterAll(async () => {
    await app.close();
  });

  it('connects to the database of this run, with the schema migrated', async () => {
    const db = app.get<Db>(DATABASE);

    const current = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
    expect(current.rows[0]?.name).toBe(new URL(inject('databaseUrl')).pathname.slice(1));
    expect(current.rows[0]?.name).toMatch(/^amin_test_\d+_[0-9a-f]{6}$/);

    const tables = await db.execute<{ tablename: string }>(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    expect(tables.rows.map((row) => row.tablename)).toEqual([
      'attachments',
      'channel_events',
      'conversations',
      'customer_identities',
      'customers',
      'login_attempts',
      'manager_sessions',
      'managers',
      'messages',
      'offers',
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
    ]);
  });

  it('names the process on its connections and applies the statement timeout', async () => {
    const db = app.get<Db>(DATABASE);

    const settings = await db.execute<{ name: string; timeout: string }>(
      sql`SELECT current_setting('application_name') AS name, current_setting('statement_timeout') AS timeout`,
    );
    expect(settings.rows[0]).toEqual({ name: 'amin-web', timeout: '15s' });
  });

  it('logs a lost idle connection once, at warn level, without a request, and carries on', async () => {
    const db = app.get<Db>(DATABASE);
    await db.execute(sql`SELECT 1`); // leaves one idle connection in the pool
    const admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    try {
      await admin.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-web' AND datname = current_database()",
      );
    } finally {
      await admin.end();
    }

    const line = await vi.waitFor(() => {
      const found = capture
        .entries()
        .find((entry) => entry.msg === 'idle database connection failed');
      if (!found) throw new Error('no log line yet');
      return found;
    });
    expect(line).toMatchObject({ level: 40, context: 'DatabaseModule', err: { code: '57P01' } });
    expect(line).not.toHaveProperty('req');
    expect(capture.entries().filter((entry) => entry.level === 50)).toEqual([]);
    expect((await db.execute<{ one: number }>(sql`SELECT 1 AS one`)).rows).toEqual([{ one: 1 }]);
  });

  it('closes the pool when the application closes', async () => {
    const pool = app.get<pg.Pool>(DATABASE_POOL);
    expect(pool.ended).toBe(false);

    await app.close();

    expect(pool.ended).toBe(true);
  });

  it('survives a second close: the pool is ended once and nothing is logged as an error', async () => {
    await expect(app.close()).resolves.toBeUndefined();

    const entries = capture.entries();
    expect(entries.filter((entry) => entry.msg === 'database pool closed')).toHaveLength(1);
    expect(entries.filter((entry) => typeof entry.level === 'number' && entry.level >= 50)).toEqual(
      [],
    );
  });
});

describe('dropStaleDatabases', () => {
  it('drops only the databases of the given prefix whose timestamp is old enough', async () => {
    const adminUrl = inject('adminUrl');
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    // A prefix of this run's own: other runs on the same server must not see these names.
    const prefix = `amin_st${randomBytes(3).toString('hex')}`;
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const stale = `${prefix}_${twoHoursAgo}_abc123`;
    const recent = await createDatabase(adminUrl, prefix);
    // Names that look similar but were not made by createDatabase: never dropped.
    const lookalikes = [
      `${prefix}x_${twoHoursAgo}_abc123`,
      `${prefix}_1`,
      `${prefix}_99_abc123`,
      `${prefix}_${twoHoursAgo}_backup`,
      `${prefix}_${twoHoursAgo}_abc123_copy`,
    ];
    try {
      for (const name of [stale, ...lookalikes]) {
        await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
      }

      const dropped = await dropStaleDatabases(adminUrl, prefix, 60 * 60 * 1000);

      expect(dropped).toEqual([stale]);
      const left = await admin.query<{ datname: string }>(
        'SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY datname',
        [`${prefix}%`],
      );
      expect(left.rows.map((row) => row.datname)).toEqual([...lookalikes, recent.name].sort());
    } finally {
      await admin.end();
      for (const name of [recent.name, stale, ...lookalikes]) await dropDatabase(adminUrl, name);
    }
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  4 failed | 109 passed (113)` и `Tests  36 failed | 1614 passed (1650)`. Падают все 21 тест `conversation-tables.int-spec.ts` (`Cannot read properties of undefined (reading 'Symbol(drizzle:Columns)')` — таблиц ещё нет в схеме), в `migrate.int-spec.ts` — четыре (`expected { applied: 12 } to deeply equal { applied: 14 }`), в `schema.int-spec.ts` — десять (`relation "attachments" does not exist` в `TRUNCATE`), в `database.int-spec.ts` — один (список таблиц).

- [ ] **Step 3: Схема и миграция**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import type { SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Roles are stored as text with a named CHECK constraint, not as a pgEnum: changing the allowed
 * set is then a plain DROP/ADD CONSTRAINT that drizzle-kit generates and that runs inside the
 * usual migration transaction (a pgEnum ADD VALUE cannot be used in the same transaction).
 */
export const MANAGER_ROLES = ['manager', 'admin'] as const;
export type ManagerRole = (typeof MANAGER_ROLES)[number];

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
/**
 * Kept up to date by the BEFORE UPDATE trigger of migration 0001, so every write path (Drizzle,
 * raw SQL, psql) maintains it. Drizzle's `$onUpdate` would cover only Drizzle's own update().
 */
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const managers = pgTable(
  'managers',
  {
    // PostgreSQL 18 generates time-ordered ids natively; Drizzle has no helper for uuidv7().
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    // `enum` narrows the TypeScript type only; the CHECK below is what the database enforces.
    role: text('role', { enum: MANAGER_ROLES }).notNull(),
    active: boolean('active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Case-insensitive uniqueness. A lookup must use lower(email) = lower($1) to hit this index.
    uniqueIndex('managers_email_lower_key').on(sql`lower(${t.email})`),
    check('managers_role_check', sql`${t.role} in ('manager', 'admin')`),
  ],
);

/**
 * No `updated_at` here on purpose: the only columns that change are `last_seen_at` and
 * `expires_at`, and `last_seen_at` already says when the row was last written.
 */
export const managerSessions = pgTable(
  'manager_sessions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    // SHA-256 of the session token, hex. The token itself is never stored.
    tokenHash: text('token_hash').notNull().unique('manager_sessions_token_hash_key'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    index('manager_sessions_manager_id_idx').on(t.managerId),
    index('manager_sessions_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Every login attempt, so that the limits (per email, per address, within a window) hold across
 * web processes and restarts. Rows older than the window are useless; a cleanup job (part 4)
 * removes them.
 */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Lower-cased before insert, so the count per address ignores case like the managers index. */
    email: text('email').notNull(),
    ip: text('ip').notNull(),
    succeeded: boolean('succeeded').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_email_created_at_idx').on(t.email, t.createdAt),
    index('login_attempts_ip_created_at_idx').on(t.ip, t.createdAt),
  ],
);

/**
 * How the last catalog sync of a supplier ended (`suppliers.last_sync_outcome`): `ok`, a supplier
 * error code (`SUPPLIER_ERROR_CODES`, suppliers/supplier-error.ts), `internal` (a failure on our
 * side: the database, a bug) or `interrupted` (the job was stopped: worker shutdown, expiry). Kept
 * here as plain strings, so the schema does not depend on the supplier code; a test checks that the
 * two lists agree.
 */
export const CATALOG_SYNC_OUTCOMES = [
  'ok',
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
  'internal',
  'interrupted',
] as const;
export type CatalogSyncOutcome = (typeof CATALOG_SYNC_OUTCOMES)[number];

/** Rows of each kind of a supplier's catalog. */
export interface CatalogCounts {
  departures: number;
  countries: number;
  routes: number;
  resorts: number;
  meals: number;
  hotels: number;
}

/** What the last successful sync saw (`suppliers.last_sync_counts`). */
export interface CatalogSyncSummary extends CatalogCounts {
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: { resorts: number; meals: number; hotels: number };
  /**
   * Rows the supplier no longer listed but that stayed active: a shrink too sharp to trust at
   * once. `all` — the whole catalog (departure cities or countries fell by more than half);
   * `countries` — the countries whose resorts or hotels were kept; `departures` — the departure
   * cities whose routes were kept. The next sync that sees the same takes it as real.
   */
  held: {
    all: boolean;
    countries: string[];
    departures: string[];
    routes: number;
    resorts: number;
    hotels: number;
  };
}

/** Adapters the code has. A new one is new code plus a migration that widens the CHECK below. */
export const SUPPLIER_ADAPTERS = ['samo'] as const;
export type SupplierAdapter = (typeof SUPPLIER_ADAPTERS)[number];

/**
 * The suppliers we sell from. Rows come from migrations, not from the admin panel: a supplier is
 * adapter code plus a row. Neither its address nor its token is stored here: both live in the
 * environment under `SUPPLIER_<env_index>_*`, so a write to this table can never send the token
 * to another server. What an adapter can do is declared by its code, not stored either.
 */
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Stable machine name (`kompas`): log lines and settings refer to the supplier by it. */
    code: text('code').notNull().unique('suppliers_code_key'),
    name: text('name').notNull(),
    adapter: text('adapter', { enum: SUPPLIER_ADAPTERS }).notNull(),
    /** `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`, 1 to 9 (config.ts). */
    envIndex: smallint('env_index').notNull().unique('suppliers_env_index_key'),
    /** Switched off by an administrator: kept in the catalog, left out of searches. */
    enabled: boolean('enabled').notNull().default(true),
    /** Our commission on this supplier's prices, percent; unset until an administrator sets it. */
    commissionPercent: numeric('commission_percent', { precision: 5, scale: 2 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    // The state of the catalog sync, for the «Поставщики» section (part 5). All empty until the
    // first sync.
    /** When the last successful sync finished: the catalog is as of this moment. */
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    /** When the last sync, successful or not, started. */
    lastSyncAttemptAt: timestamp('last_sync_attempt_at', { withTimezone: true }),
    lastSyncOutcome: text('last_sync_outcome', { enum: CATALOG_SYNC_OUTCOMES }),
    /**
     * The failure of the last sync in a sentence, without the token or the request; on `ok`, what
     * it held back (see `CatalogSyncSummary.held`), or empty.
     */
    lastSyncError: text('last_sync_error'),
    /** What the last successful sync saw; a failed sync leaves it as it was. */
    lastSyncCounts: jsonb('last_sync_counts').$type<CatalogSyncSummary>(),
  },
  (t) => [
    check('suppliers_adapter_check', sql`${t.adapter} in ('samo')`),
    check('suppliers_env_index_check', sql`${t.envIndex} between 1 and 9`),
    check('suppliers_commission_percent_check', sql`${t.commissionPercent} between 0 and 100`),
    check(
      'suppliers_last_sync_outcome_check',
      sql`${t.lastSyncOutcome} in ('ok', 'auth', 'timeout', 'bad_request', 'narrow_range', 'no_results', 'unavailable', 'unknown', 'internal', 'interrupted')`,
    ),
  ],
);

/*
 * The catalog: each supplier's own departure cities, countries, routes, resorts, meal groups and
 * hotels, as its API numbers them (spec, section 4). A row is keyed by the supplier and the
 * supplier's id (`external_id`, text: SAMO's ids are numbers, another API's need not be). The
 * catalog sync (worker, `catalog.sync`) writes it; search and the admin panel read it.
 *
 * Rows are never deleted: a later offer or lead may refer to one. A row the supplier no longer
 * sends is switched off (`active = false`) by the first complete sync that does not see it, and
 * switched back on if it comes back. Which rows a sync saw is kept in the sync's memory (ids only),
 * not in a column: a "seen in sync N" column would rewrite every row on every sync, and an
 * unchanged catalog is meant to cost no writes at all.
 *
 * `name` is what we show (Russian where the supplier has it), `latin_name` the Latin spelling when
 * the supplier sends one besides (SAMO `name` next to `nameAlt`; reference, question 18).
 */
const catalogSupplierId = () =>
  uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'cascade' });
const catalogActive = () => boolean('active').notNull().default(true);

export const supplierDepartures = pgTable(
  'supplier_departures',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `TOWNFROMINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Also the index of "the departures of a supplier": its leading column is supplier_id.
  (t) => [
    uniqueIndex('supplier_departures_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

export const supplierCountries = pgTable(
  'supplier_countries',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `STATEINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_countries_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

/** Which countries a supplier sells from which departure city (SAMO: STATES of a TOWNFROMINC). */
export const supplierRoutes = pgTable(
  'supplier_routes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    departureExternalId: text('departure_external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Also the index of "the countries from a departure city".
    uniqueIndex('supplier_routes_supplier_id_departure_country_key').on(
      t.supplierId,
      t.departureExternalId,
      t.countryExternalId,
    ),
    // "Which departure cities sell this country": search picks suppliers by it (part 4).
    index('supplier_routes_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

export const supplierResorts = pgTable(
  'supplier_resorts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO town id, the search filter `TOWNS`. */
    externalId: text('external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_resorts_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    // The resorts of a country, for the search form and the AI (parts 4 and 5).
    index('supplier_resorts_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

/**
 * Meal groups (`AI`, `BB`, …): SAMO `SearchTour_MEALS` gives the groups, whose ids are what the
 * search filter `MEALS` takes; a price names its meal by another id (`mealKey`).
 */
export const supplierMeals = pgTable(
  'supplier_meals',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('supplier_meals_supplier_id_external_id_key').on(t.supplierId, t.externalId)],
);

/**
 * Hotels, from SAMO `SearchTour_HOTELS`: what search and the AI need to name, place and filter a
 * hotel. Its description, photos and attributes come later, with hotel details.
 */
export const supplierHotels = pgTable(
  'supplier_hotels',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO hotel id: the search filter `HOTELS` and `hotelKey` of a price. */
    externalId: text('external_id').notNull(),
    /** The country it was listed under: "the hotels of a country" without a join over resorts. */
    countryExternalId: text('country_external_id').notNull(),
    /** SAMO `townKey`. */
    resortExternalId: text('resort_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    /** The category as the supplier writes it (`*****`, `HV-1`, `3+`); empty when it has none. */
    stars: text('stars'),
    /** SAMO `starKey`: the id of that category. */
    starKey: text('star_key'),
    /**
     * SAMO `starGroupList`: the category groups the hotel belongs to, whose ids are what the
     * search filter `STARS` takes (part 4 filters by stars with them).
     */
    starGroupKeys: text('star_group_keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Both or neither: a hotel on the map (the AI's "near the sea", part 4). */
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_hotels_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    index('supplier_hotels_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
    index('supplier_hotels_supplier_id_resort_idx')
      .on(t.supplierId, t.resortExternalId)
      .where(sql`${t.active}`),
    check('supplier_hotels_latitude_check', sql`${t.latitude} between -90 and 90`),
    check('supplier_hotels_longitude_check', sql`${t.longitude} between -180 and 180`),
    check(
      'supplier_hotels_coordinates_check',
      sql`(${t.latitude} is null) = (${t.longitude} is null)`,
    ),
  ],
);

/**
 * The settings an administrator changed (spec, section 4 «Настройки»), and only those: a key
 * without a row has the default of its description in code (`SETTINGS`, @amin/contracts). A value
 * is checked against that description whenever it is read, so a row an older release wrote never
 * breaks a newer one: a value that no longer passes falls back to the default.
 */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  /** The administrator who stored the value; empty for a row written outside the admin panel. */
  updatedBy: uuid('updated_by').references(() => managers.id, { onDelete: 'set null' }),
  updatedAt: updatedAt(),
});

/**
 * Every change of a setting: who changed what, from what, to what. Rows are only added. The id is
 * time-ordered (uuidv7) and changes of settings are written one at a time (SettingsStore), so the
 * id gives the order of the changes; the history is read newest first by it.
 */
export const settingsHistory = pgTable('settings_history', {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  key: text('key').notNull(),
  /** The stored value before the change; NULL: there was none, the default was in force. */
  oldValue: jsonb('old_value'),
  /** The stored value after the change; NULL: it was removed, the default is in force. */
  newValue: jsonb('new_value'),
  managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/*
 * Sales (spec, section 4 «Продажа»): every search and every offer it found. An offer is a snapshot
 * of what a supplier answered at that moment — what the manager or the AI showed the customer — and
 * is never updated; a price is never kept as reference data anywhere else. Both are removed 30 days
 * after the search (the cleanup job), except, from stage 4 on, the offers a lead refers to.
 * Stage 4: `leads.offer_id` must reference `offers` with ON DELETE RESTRICT (not CASCADE or SET
 * NULL). `offers.search_id` cascades from `searches`, so only RESTRICT makes a mistaken delete of a
 * lead's offer fail loudly instead of silently taking the offer away.
 */

/**
 * One search: the request as the server read it, what each supplier did, and whether the
 * results are partial. A search whose request was a name no
 * supplier knows is not stored: nobody was asked.
 */
export const searches = pgTable(
  'searches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Who searched in the admin panel; empty for a search of the AI (stage 4 adds its conversation). */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    query: jsonb('query').$type<SearchQuery>().notNull(),
    /**
     * SHA-256 of the normalized request (hex): the cache finds an earlier search of the same request
     * by it (search/search-plan.ts, `queryHash`).
     */
    queryHash: text('query_hash').notNull(),
    /** A supplier did not answer in full (spec, section 11); such results are never reused. */
    partial: boolean('partial').notNull(),
    /** Offers stored with the search. */
    resultCount: integer('result_count').notNull(),
    /** What each supplier did: the `suppliers` of the API's answer. */
    supplierResults: jsonb('supplier_results').$type<SearchSupplierStatus[]>().notNull(),
    /** From the request to the stored results. */
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The cache: the latest search of a request.
    index('searches_query_hash_created_at_idx').on(t.queryHash, t.createdAt),
    // The cleanup: the oldest searches first.
    index('searches_created_at_idx').on(t.createdAt),
    check('searches_result_count_check', sql`${t.resultCount} >= 0`),
  ],
);

/**
 * Places left, as the search reads them: `OFFER_AVAILABILITY` of @amin/contracts (a test checks
 * that the two lists agree).
 */
export const OFFER_AVAILABILITY_VALUES = ['yes', 'few', 'request', 'no', 'unknown'] as const;
/** The same list as SQL, for the CHECK constraints of the columns: `('yes', 'few', …)`. */
const OFFER_AVAILABILITY_SQL = sql.raw(
  `(${OFFER_AVAILABILITY_VALUES.map((value) => `'${value}'`).join(', ')})`,
);

/**
 * An offer a search found, in the common model, in the order of the results (`rank`, from 1:
 * cheapest first). Everything a recheck needs to ask the supplier again is in `request`, in the
 * adapter's own form; `raw` keeps what else the supplier said of the offer that we may show later
 * (tour, placement, return date, special offer).
 */
export const offers = pgTable(
  'offers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    searchId: uuid('search_id')
      .notNull()
      .references(() => searches.id, { onDelete: 'cascade' }),
    rank: integer('rank').notNull(),
    // No cascade: suppliers are never deleted, and an offer a lead refers to must not vanish.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    /** The supplier's id of the offer (SAMO: the `id` of a price, `0x…`). */
    externalOfferId: text('external_offer_id').notNull(),
    request: jsonb('request').$type<Record<string, unknown>>().notNull(),
    hotelExternalId: text('hotel_external_id').notNull(),
    hotelName: text('hotel_name').notNull(),
    resortExternalId: text('resort_external_id').notNull(),
    resortName: text('resort_name').notNull(),
    /** 1 to 5, read from `category`; empty when it has no number. */
    stars: smallint('stars'),
    /** The category as the supplier writes it (`*****`, `HV-1`). */
    category: text('category'),
    room: text('room').notNull(),
    meal: text('meal').notNull(),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    nights: smallint('nights').notNull(),
    adults: smallint('adults').notNull(),
    childrenAges: smallint('children_ages')
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    /** The supplier's price for the whole party, in `currency`. */
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    /**
     * `price` in som by `fx_rate`, for reference; both empty when the currency had no rate. Wide
     * enough for the largest price a supplier's answer is read with (SAMO_MAX_PRICE, under 1e10)
     * at the largest rate (KGS_RATE_MAX, 1e4): under 1e14, so 16 digits with the cents. At that
     * size the som price passes 2^53 cents, so its last cent may not survive a JS number.
     */
    priceKgs: numeric('price_kgs', { precision: 16, scale: 2, mode: 'number' }),
    /** Som per unit of `currency` from the settings at the time of the search. */
    fxRate: numeric('fx_rate', { precision: 12, scale: 4, mode: 'number' }),
    hotelAvailability: text('hotel_availability', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightThere: text('flight_there', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightBack: text('flight_back', { enum: ['yes', 'few', 'request', 'no', 'unknown'] }).notNull(),
    /** Confirmed at once on booking; empty when the supplier did not say. */
    instantConfirmation: boolean('instant_confirmation'),
    raw: jsonb('raw').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A page of the results; also "the offers of a search" for the cleanup (leading column).
    uniqueIndex('offers_search_id_rank_key').on(t.searchId, t.rank),
    check('offers_rank_check', sql`${t.rank} >= 1`),
    check('offers_stars_check', sql`${t.stars} between 1 and 5`),
    check('offers_price_check', sql`${t.price} >= 0`),
    check('offers_kgs_check', sql`(${t.priceKgs} is null) = (${t.fxRate} is null)`),
    check(
      'offers_hotel_availability_check',
      sql`${t.hotelAvailability} in ${OFFER_AVAILABILITY_SQL}`,
    ),
    check('offers_flight_there_check', sql`${t.flightThere} in ${OFFER_AVAILABILITY_SQL}`),
    check('offers_flight_back_check', sql`${t.flightBack} in ${OFFER_AVAILABILITY_SQL}`),
  ],
);

/**
 * The supplier error kinds the error log records (`supplier_errors.code`): all but `no_results`,
 * an empty answer. `LOGGED_SUPPLIER_ERROR_CODES` of @amin/contracts (a test checks that the two lists
 * agree).
 */
export const SUPPLIER_ERROR_LOG_CODES = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'unavailable',
  'unknown',
] as const;
const SUPPLIER_ERROR_LOG_CODES_SQL = sql.raw(
  `(${SUPPLIER_ERROR_LOG_CODES.map((code) => `'${code}'`).join(', ')})`,
);

/**
 * Every failed request to a supplier (the «Ошибки» section, spec, section 9): what the supplier's
 * client knew of the failure — never the request, its parameters, the answer's body or the token.
 * Written in batches by `SupplierErrorLog`, never updated; kept 30 days (the cleanup job). Not the
 * spec's `supplier_requests`, the trace of every request of the AI's tools (stages 3–4).
 */
export const supplierErrors = pgTable(
  'supplier_errors',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // Suppliers are never deleted; a test's own supplier takes its errors with it.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    /** The supplier's method (`SearchTour_PRICES`). */
    action: text('action').notNull(),
    code: text('code', { enum: SUPPLIER_ERROR_LOG_CODES }).notNull(),
    /** The supplier's own error number, when it sent one. */
    samoCode: integer('samo_code'),
    httpStatus: smallint('http_status'),
    /** The client's short explanation, without the token (`SupplierError.detail`). */
    detail: text('detail'),
    durationMs: integer('duration_ms').notNull(),
    /** When the request failed; the row is written up to a few seconds later. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    // The list, newest first, and the cleanup, oldest first; `id` breaks ties of the paging.
    index('supplier_errors_occurred_at_idx').on(t.occurredAt, t.id),
    // The list of one supplier, and its count of the last day.
    index('supplier_errors_supplier_id_occurred_at_idx').on(t.supplierId, t.occurredAt, t.id),
    // The list of one code.
    index('supplier_errors_code_occurred_at_idx').on(t.code, t.occurredAt, t.id),
    check('supplier_errors_code_check', sql`${t.code} in ${SUPPLIER_ERROR_LOG_CODES_SQL}`),
    check('supplier_errors_duration_ms_check', sql`${t.durationMs} >= 0`),
  ],
);

/*
 * Conversations (spec, section 4 «Общение»; stage 3 plan, part 1): who wrote, through which channel,
 * the conversation with them and its messages. The channels write here only through
 * `ConversationsStore` (conversations/conversations-store.ts), which refuses a contact the allow-list
 * of the channel does not have (stage 3: the owner's own WhatsApp number is connected for testing).
 *
 * The allowed values of every enumeration are text with a named CHECK, as everywhere: a new channel
 * (Instagram later, or the official WhatsApp API) is a migration that widens the CHECKs, not an
 * ALTER TYPE.
 */

/** The channels the code has. Stage 3: WhatsApp through WAHA only. */
export const CHANNELS = ['whatsapp'] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * How a channel names a customer: `phone` — the digits of the international number (the stored
 * form of `PhoneNumberSchema`, @amin/contracts); `lid` — WhatsApp's hidden id of the contact
 * (`…@lid`), without the suffix.
 */
export const IDENTITY_KINDS = ['phone', 'lid'] as const;
export type IdentityKind = (typeof IDENTITY_KINDS)[number];

export const CONVERSATION_MODES = ['ai', 'human'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];
export const CONVERSATION_STATUSES = ['open', 'closed'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const MESSAGE_DIRECTIONS = ['in', 'out'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
/** Who wrote: the customer (always `in`), the AI, a manager (from the panel or the phone), us. */
export const MESSAGE_AUTHORS = ['customer', 'ai', 'manager', 'system'] as const;
export type MessageAuthor = (typeof MESSAGE_AUTHORS)[number];
/** `other` — a kind we keep but do not show yet (a sticker, a location, a contact card). */
export const MESSAGE_TYPES = ['text', 'image', 'audio', 'video', 'document', 'other'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];
/**
 * `received` — every incoming message; an outgoing one goes `queued` → `sent` → `delivered` →
 * `read`, or ends `failed` (the channel refused it after the retries) or `cancelled` (an AI reply a
 * manager overtook before it was sent: spec, section 11).
 */
export const MESSAGE_STATUSES = [
  'received',
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'cancelled',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/** An attachment is `pending` until `media.fetch` stores its file, or `failed`. */
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed'] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];

/** A list of allowed values as SQL, for a CHECK: `('a', 'b')`. */
const sqlList = (values: readonly string[]) =>
  sql.raw(`(${values.map((value) => `'${value}'`).join(', ')})`);
/** The stored form of a phone number (`PhoneNumberSchema` of @amin/contracts), for a CHECK. */
const PHONE_NUMBER_SQL = sql.raw(`'^[1-9][0-9]{7,14}$'`);

/** A customer: one person, whatever channels they wrote through. */
export const customers = pgTable(
  'customers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** As the customer gave it, or as the channel showed it; empty until known. */
    name: text('name'),
    /** Digits of the international number; empty until known (a WhatsApp LID, Instagram). */
    phone: text('phone'),
    language: text('language', { enum: ['ru', 'ky'] }),
    /** When the customer agreed to the processing of their data (spec, question 4). */
    consentAt: timestamp('consent_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Two customers with one number are merged by a manager (spec, section 4): not unique.
    index('customers_phone_idx')
      .on(t.phone)
      .where(sql`${t.phone} is not null`),
    check('customers_phone_check', sql`${t.phone} ~ ${PHONE_NUMBER_SQL}`),
    check('customers_language_check', sql`${t.language} in ('ru', 'ky')`),
  ],
);

/**
 * How a channel names a customer. A WhatsApp customer may have two: the number and the LID; a
 * message under either finds the same customer. Rows are only added (and go with the customer).
 */
export const customerIdentities = pgTable(
  'customer_identities',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    kind: text('kind', { enum: IDENTITY_KINDS }).notNull(),
    externalId: text('external_id').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('customer_identities_channel_kind_external_id_key').on(
      t.channel,
      t.kind,
      t.externalId,
    ),
    index('customer_identities_customer_id_idx').on(t.customerId),
    check('customer_identities_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('customer_identities_kind_check', sql`${t.kind} in ${sqlList(IDENTITY_KINDS)}`),
    check(
      'customer_identities_phone_check',
      sql`${t.kind} <> 'phone' or ${t.externalId} ~ ${PHONE_NUMBER_SQL}`,
    ),
  ],
);

/**
 * The conversation with a customer in one channel: one per customer and channel. Closing it is a
 * status; the customer's next message opens it again.
 */
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // No cascade: a customer with conversations is merged, not deleted.
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /** Who answers: the AI (stage 4) or a manager. */
    mode: text('mode', { enum: CONVERSATION_MODES }).notNull(),
    status: text('status', { enum: CONVERSATION_STATUSES }).notNull().default('open'),
    /** The contact existed in WhatsApp before the number was connected (spec, section 8). */
    preexisting: boolean('preexisting').notNull().default(false),
    assignedManagerId: uuid('assigned_manager_id').references(() => managers.id, {
      onDelete: 'set null',
    }),
    /** The time of the latest message either way, as the channel gave it. */
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    /** The time of the customer's latest message. */
    lastCustomerMessageAt: timestamp('last_customer_message_at', { withTimezone: true }),
    /** The customer's messages since a manager last read the conversation; kept, not counted. */
    unreadCount: integer('unread_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('conversations_customer_id_channel_key').on(t.customerId, t.channel),
    // The list of the «Диалоги» section (part 6); `id` breaks ties of the paging. Part 6 orders by
    // `last_message_at desc, id desc` (NULLS FIRST, the backward scan of this index); a conversation
    // always has a message, so the column is never null in practice.
    index('conversations_last_message_at_idx').on(t.lastMessageAt, t.id),
    check('conversations_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('conversations_mode_check', sql`${t.mode} in ${sqlList(CONVERSATION_MODES)}`),
    check('conversations_status_check', sql`${t.status} in ${sqlList(CONVERSATION_STATUSES)}`),
    check('conversations_unread_count_check', sql`${t.unreadCount} >= 0`),
  ],
);

/** One previous version of an edited message: its text, and when it was replaced. */
export interface MessageVersion {
  text: string | null;
  replacedAt: string;
}

/**
 * A message of a conversation, either way. `external_id` is the channel's own id of the message
 * (WhatsApp: the id without the chat prefix, since one chat comes now with the number, now with the
 * LID); a message comes in once whatever the channel repeats. An outgoing message may have none
 * until the channel gives one.
 */
export const messages = pgTable(
  'messages',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    direction: text('direction', { enum: MESSAGE_DIRECTIONS }).notNull(),
    author: text('author', { enum: MESSAGE_AUTHORS }).notNull(),
    /** The manager who wrote it in the panel; empty for one sent from the phone. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    type: text('type', { enum: MESSAGE_TYPES }).notNull(),
    /** The current version: the text, or the caption of an attachment; empty for none. */
    text: text('text'),
    /** The versions before the current one, oldest first. */
    editHistory: jsonb('edit_history')
      .$type<MessageVersion[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** What a voice message says (stage 5). */
    transcript: text('transcript'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    /** The customer deleted it; the text stays for the manager (spec, section 8). */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    externalId: text('external_id'),
    status: text('status', { enum: MESSAGE_STATUSES }).notNull(),
    /** Why sending failed, without the customer's data (stage 2, part 6: shown in «Ошибки»). */
    error: text('error'),
    /** When the message was written, by the channel's clock; the order of the conversation. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('messages_channel_external_id_key').on(t.channel, t.externalId),
    // A page of a conversation, by time, without OFFSET (part 6).
    index('messages_conversation_id_occurred_at_idx').on(t.conversationId, t.occurredAt, t.id),
    check('messages_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('messages_direction_check', sql`${t.direction} in ${sqlList(MESSAGE_DIRECTIONS)}`),
    check('messages_author_check', sql`${t.author} in ${sqlList(MESSAGE_AUTHORS)}`),
    check('messages_type_check', sql`${t.type} in ${sqlList(MESSAGE_TYPES)}`),
    check('messages_status_check', sql`${t.status} in ${sqlList(MESSAGE_STATUSES)}`),
    // Only the customer writes in, and an incoming message is only ever `received`.
    check(
      'messages_direction_author_check',
      sql`(${t.direction} = 'in') = (${t.author} = 'customer')`,
    ),
    check(
      'messages_direction_status_check',
      sql`(${t.direction} = 'in') = (${t.status} = 'received')`,
    ),
    check('messages_manager_id_check', sql`${t.managerId} is null or ${t.author} = 'manager'`),
  ],
);

/**
 * A file of a message. The channel keeps it for minutes only, so `media.fetch` (part 2) copies it
 * to our storage at once: `storage_key` is set exactly when it is `stored`.
 */
export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    /** Its place among the message's files, from 0: a repeated event adds none twice. */
    position: smallint('position').notNull(),
    mimeType: text('mime_type'),
    fileName: text('file_name'),
    /** Bytes; known once stored, or earlier when the channel says. */
    size: bigint('size', { mode: 'number' }),
    /** Seconds, for a voice message or a video. */
    duration: integer('duration'),
    storageKey: text('storage_key'),
    status: text('status', { enum: ATTACHMENT_STATUSES }).notNull().default('pending'),
    /** Why the file could not be fetched, without the customer's data. */
    error: text('error'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('attachments_message_id_position_key').on(t.messageId, t.position),
    check('attachments_status_check', sql`${t.status} in ${sqlList(ATTACHMENT_STATUSES)}`),
    check('attachments_position_check', sql`${t.position} >= 0`),
    check('attachments_size_check', sql`${t.size} >= 0`),
    check('attachments_duration_check', sql`${t.duration} >= 0`),
    check(
      'attachments_storage_key_check',
      sql`(${t.status} = 'stored') = (${t.storageKey} is not null)`,
    ),
  ],
);

/**
 * Every event a channel sent us, as it came, of the chats the allow-list has (part 2 writes it
 * together with the job that processes it, part 3 drops every other chat before this). The
 * channel's own id of the event makes a repeated delivery a no-op. Kept 30 days (the cleanup job).
 * `processed_at` is the only column that changes, so there is no `updated_at`.
 */
export const channelEvents = pgTable(
  'channel_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /** The channel's id of the event (WAHA: `evt_…`). */
    sourceId: text('source_id').notNull(),
    /** The kind of event (WAHA: `message.any`, `message.ack`, …). */
    event: text('event').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('channel_events_channel_source_id_key').on(t.channel, t.sourceId),
    // The cleanup, oldest first.
    index('channel_events_received_at_idx').on(t.receivedAt),
    check('channel_events_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
  ],
);

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type SupplierDepartureRow = typeof supplierDepartures.$inferSelect;
export type SupplierCountryRow = typeof supplierCountries.$inferSelect;
export type SupplierRouteRow = typeof supplierRoutes.$inferSelect;
export type SupplierResortRow = typeof supplierResorts.$inferSelect;
export type SupplierMealRow = typeof supplierMeals.$inferSelect;
export type SupplierHotelRow = typeof supplierHotels.$inferSelect;
export type Search = typeof searches.$inferSelect;
export type NewSearch = typeof searches.$inferInsert;
export type Offer = typeof offers.$inferSelect;
export type NewOffer = typeof offers.$inferInsert;
export type SupplierErrorRow = typeof supplierErrors.$inferSelect;
export type NewSupplierErrorRow = typeof supplierErrors.$inferInsert;
export type Customer = typeof customers.$inferSelect;
export type CustomerIdentity = typeof customerIdentities.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
export type Attachment = typeof attachments.$inferSelect;
export type ChannelEvent = typeof channelEvents.$inferSelect;
```

Run: `pnpm --filter @amin/api db:generate --name conversations`

Expected: код выхода 0; в выводе `21 tables`, строки `attachments 12 columns 1 indexes 1 fks`, `channel_events 7 columns 2 indexes 0 fks`, `conversations 12 columns 2 indexes 2 fks`, `customer_identities 6 columns 2 indexes 1 fks`, `customers 7 columns 1 indexes 0 fks`, `messages 18 columns 2 indexes 2 fks` и `[✓] Your SQL migration file ➜ drizzle/0012_conversations.sql 🚀`. Появились `apps/api/drizzle/0012_conversations.sql` и `apps/api/drizzle/meta/0012_snapshot.json`, в `_journal.json` — запись `0012_conversations`. Снимок и журнал остаются такими, какими их создал drizzle-kit.

Сравните `apps/api/drizzle/0012_conversations.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0012_conversations.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите.

```sql
CREATE TABLE "attachments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"message_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"mime_type" text,
	"file_name" text,
	"size" bigint,
	"duration" integer,
	"storage_key" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attachments_status_check" CHECK ("attachments"."status" in ('pending', 'stored', 'failed')),
	CONSTRAINT "attachments_position_check" CHECK ("attachments"."position" >= 0),
	CONSTRAINT "attachments_size_check" CHECK ("attachments"."size" >= 0),
	CONSTRAINT "attachments_duration_check" CHECK ("attachments"."duration" >= 0),
	CONSTRAINT "attachments_storage_key_check" CHECK (("attachments"."status" = 'stored') = ("attachments"."storage_key" is not null))
);
--> statement-breakpoint
CREATE TABLE "channel_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"channel" text NOT NULL,
	"source_id" text NOT NULL,
	"event" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "channel_events_channel_check" CHECK ("channel_events"."channel" in ('whatsapp'))
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"mode" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"preexisting" boolean DEFAULT false NOT NULL,
	"assigned_manager_id" uuid,
	"last_message_at" timestamp with time zone,
	"last_customer_message_at" timestamp with time zone,
	"unread_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_channel_check" CHECK ("conversations"."channel" in ('whatsapp')),
	CONSTRAINT "conversations_mode_check" CHECK ("conversations"."mode" in ('ai', 'human')),
	CONSTRAINT "conversations_status_check" CHECK ("conversations"."status" in ('open', 'closed')),
	CONSTRAINT "conversations_unread_count_check" CHECK ("conversations"."unread_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "customer_identities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"customer_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_identities_channel_check" CHECK ("customer_identities"."channel" in ('whatsapp')),
	CONSTRAINT "customer_identities_kind_check" CHECK ("customer_identities"."kind" in ('phone', 'lid')),
	CONSTRAINT "customer_identities_phone_check" CHECK ("customer_identities"."kind" <> 'phone' or "customer_identities"."external_id" ~ '^[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text,
	"phone" text,
	"language" text,
	"consent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_phone_check" CHECK ("customers"."phone" ~ '^[1-9][0-9]{7,14}$'),
	CONSTRAINT "customers_language_check" CHECK ("customers"."language" in ('ru', 'ky'))
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"direction" text NOT NULL,
	"author" text NOT NULL,
	"manager_id" uuid,
	"type" text NOT NULL,
	"text" text,
	"edit_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"transcript" text,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"external_id" text,
	"status" text NOT NULL,
	"error" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_channel_check" CHECK ("messages"."channel" in ('whatsapp')),
	CONSTRAINT "messages_direction_check" CHECK ("messages"."direction" in ('in', 'out')),
	CONSTRAINT "messages_author_check" CHECK ("messages"."author" in ('customer', 'ai', 'manager', 'system')),
	CONSTRAINT "messages_type_check" CHECK ("messages"."type" in ('text', 'image', 'audio', 'video', 'document', 'other')),
	CONSTRAINT "messages_status_check" CHECK ("messages"."status" in ('received', 'queued', 'sent', 'delivered', 'read', 'failed', 'cancelled')),
	CONSTRAINT "messages_direction_author_check" CHECK (("messages"."direction" = 'in') = ("messages"."author" = 'customer')),
	CONSTRAINT "messages_direction_status_check" CHECK (("messages"."direction" = 'in') = ("messages"."status" = 'received')),
	CONSTRAINT "messages_manager_id_check" CHECK ("messages"."manager_id" is null or "messages"."author" = 'manager')
);
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_assigned_manager_id_managers_id_fk" FOREIGN KEY ("assigned_manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_identities" ADD CONSTRAINT "customer_identities_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attachments_message_id_position_key" ON "attachments" USING btree ("message_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_events_channel_source_id_key" ON "channel_events" USING btree ("channel","source_id");--> statement-breakpoint
CREATE INDEX "channel_events_received_at_idx" ON "channel_events" USING btree ("received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_customer_id_channel_key" ON "conversations" USING btree ("customer_id","channel");--> statement-breakpoint
CREATE INDEX "conversations_last_message_at_idx" ON "conversations" USING btree ("last_message_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_identities_channel_kind_external_id_key" ON "customer_identities" USING btree ("channel","kind","external_id");--> statement-breakpoint
CREATE INDEX "customer_identities_customer_id_idx" ON "customer_identities" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "customers_phone_idx" ON "customers" USING btree ("phone") WHERE "customers"."phone" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "messages_channel_external_id_key" ON "messages" USING btree ("channel","external_id");--> statement-breakpoint
CREATE INDEX "messages_conversation_id_occurred_at_idx" ON "messages" USING btree ("conversation_id","occurred_at","id");
```

Run: `pnpm --filter @amin/api db:generate --custom --name conversations_triggers`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0013_conversations_triggers.sql 🚀`. Появились `apps/api/drizzle/0013_conversations_triggers.sql` (заглушка) и `apps/api/drizzle/meta/0013_snapshot.json`, в `_journal.json` — запись `0013_conversations_triggers`.

- [ ] **Step 4: Триггеры `updated_at`**

Только после команд шага 3 (иначе `--custom` встретит готовый файл):

Замените содержимое `apps/api/drizzle/0013_conversations_triggers.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand: drizzle-kit does not model
-- triggers. The conversation tables that have an updated_at keep it with the function of migration
-- 0001, like every other table; a write that changes nothing does not move it.
CREATE TRIGGER customers_set_updated_at
BEFORE UPDATE ON customers
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER conversations_set_updated_at
BEFORE UPDATE ON conversations
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER messages_set_updated_at
BEFORE UPDATE ON messages
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER attachments_set_updated_at
BEFORE UPDATE ON attachments
FOR EACH ROW
WHEN (OLD.* IS DISTINCT FROM NEW.*)
EXECUTE FUNCTION set_updated_at();
```

Снимки и журнал остаются такими, какими их создал drizzle-kit (в них случайные `id` и время создания).

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  113 passed (113)` и `Tests  1650 passed (1650)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  113 passed (113)` и `Tests  1650 passed (1650)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(conversations): tables for customers, conversations, messages, attachments and channel events" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Сообщение клиента — только для номера из списка

Допуск контакта по настройке и запись сообщения клиента: клиент, идентификаторы, диалог, сообщение и файлы — один раз.

**Files:**
- Create: `apps/api/src/conversations/data-error.ts`, `apps/api/src/conversations/contact-allow-list.ts`, `apps/api/src/conversations/conversations-store.ts`, `apps/api/src/conversations/conversations.module.ts`
- Test: `apps/api/src/conversations/contact-allow-list.spec.ts`, `apps/api/test/conversations-store.int-spec.ts`
- Modify: `apps/api/src/web.module.ts`, `apps/api/src/worker/worker.module.ts` (весь файл каждый: `ConversationsModule`)

**Interfaces:**
- Consumes (этап 2): `SettingsService.get('whatsapp.allowedNumbers')`, `withTransaction`, `DATABASE_POOL`; (Task 2): таблицы и типы.
- Produces: `ConversationsDataError`, `withoutCustomerData(operation, work)`; `ContactIdentity`, `ContactAllowList.admits(channel, identities): Promise<boolean>`; `InboundAttachment`, `InboundMessage`, `InboundOutcome`, `ConversationsStore.recordInbound(message)`; `ConversationsModule` (экспортирует `ContactAllowList`, `ConversationsStore`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/conversations/contact-allow-list.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { StoredSetting } from '../settings/settings-store.js';
import { SettingsService } from '../settings/settings.service.js';
import { ContactAllowList } from './contact-allow-list.js';

const LISTED = '996555000001';

/** The allow-list over settings read from `load` (the database, in the application). */
function allowListOver(load: () => Promise<StoredSetting[]>): ContactAllowList {
  return new ContactAllowList(new SettingsService({ load }, { warn: () => undefined }));
}
const listing = (numbers: unknown) =>
  allowListOver(() => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]));

describe('the allow-list of contacts', () => {
  it('admits a WhatsApp contact whose number is on the list, with or without its LID', async () => {
    const allowList = listing([LISTED, '77012345678']);

    expect(await allowList.admits('whatsapp', [{ kind: 'phone', externalId: LISTED }])).toBe(true);
    expect(
      await allowList.admits('whatsapp', [
        { kind: 'lid', externalId: '123456789012345' },
        { kind: 'phone', externalId: '77012345678' },
      ]),
    ).toBe(true);
  });

  it('refuses a number that is not on the list', async () => {
    expect(
      await listing([LISTED]).admits('whatsapp', [{ kind: 'phone', externalId: '996555000002' }]),
    ).toBe(false);
  });

  it('refuses a LID alone, even one spelled like a listed number', async () => {
    expect(await listing([LISTED]).admits('whatsapp', [{ kind: 'lid', externalId: LISTED }])).toBe(
      false,
    );
  });

  it('admits nobody while the list is empty, as it is by default', async () => {
    const contact = [{ kind: 'phone', externalId: LISTED }] as const;

    expect(await listing([]).admits('whatsapp', contact)).toBe(false);
    expect(await allowListOver(() => Promise.resolve([])).admits('whatsapp', contact)).toBe(false);
  });

  it('admits nobody when the settings cannot be read and none were read before', async () => {
    const allowList = allowListOver(() => Promise.reject(new Error('database down')));

    expect(await allowList.admits('whatsapp', [{ kind: 'phone', externalId: LISTED }])).toBe(false);
  });

  it('admits nobody when the stored list does not pass its schema', async () => {
    expect(
      await listing(['+996555000001']).admits('whatsapp', [{ kind: 'phone', externalId: LISTED }]),
    ).toBe(false);
  });
});
```

Создайте `apps/api/test/conversations-store.int-spec.ts`:

```ts
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import {
  ConversationsStore,
  type InboundMessage,
  type InboundOutcome,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this run: tests of other files never list it. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => String(Math.floor(Math.random() * 1e15)).padStart(15, '1');

describe('the conversations store', () => {
  let pool: pg.Pool;
  let db: Db;
  /** Customers the tests created: their conversations, messages and identities go with them. */
  const created = new Set<string>();

  /** A store whose allow-list has exactly `numbers`. */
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
  const record = async (store: ConversationsStore, message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome !== 'refused') created.add(outcome.customerId);
    return outcome;
  };
  const fromNumber = (phone: string, overrides: Partial<InboundMessage> = {}): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-store-${crypto.randomUUID()}`,
    type: 'text',
    text: 'Здравствуйте, нужен тур в Анталью',
    occurredAt: new Date('2026-10-09T08:00:00Z'),
    ...overrides,
  });
  const stored = (outcome: InboundOutcome) => {
    if (outcome.outcome === 'refused') throw new Error('the message was refused');
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('refuses a contact the allow-list does not have, and writes nothing', async () => {
    const listed = numberOf();
    const other = numberOf();
    const message = fromNumber(other, {
      identities: [
        { kind: 'phone', externalId: other },
        { kind: 'lid', externalId: lidOf() },
      ],
      attachments: [{ mimeType: 'image/jpeg' }],
    });

    expect(await record(storeListing([listed]), message)).toEqual({ outcome: 'refused' });
    expect(await record(storeListing([]), fromNumber(listed))).toEqual({ outcome: 'refused' });

    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(
          inArray(
            customerIdentities.externalId,
            message.identities.map((identity) => identity.externalId).concat(listed),
          ),
        ),
    ).toEqual([]);
    expect(
      await db.select().from(messages).where(eq(messages.externalId, message.externalId)),
    ).toEqual([]);
    expect(
      await db
        .select({ id: customers.id })
        .from(customers)
        .where(inArray(customers.phone, [other, listed])),
    ).toEqual([]);
  });

  it('stores the first message of a new contact with the customer, both identities and a conversation for the AI', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const message = fromNumber(phone, {
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'lid', externalId: lid },
      ],
      name: 'Айгерим',
    });

    const outcome = stored(await record(storeListing([phone]), message));

    expect(outcome.outcome).toBe('created');
    expect(
      (await db.select().from(customers).where(eq(customers.id, outcome.customerId)))[0],
    ).toMatchObject({ phone, name: 'Айгерим' });
    const identities = await db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, outcome.customerId))
      .orderBy(asc(customerIdentities.kind));
    expect(identities).toEqual([
      { kind: 'lid', externalId: lid },
      { kind: 'phone', externalId: phone },
    ]);
    expect(await conversationOf(outcome.conversationId)).toMatchObject({
      customerId: outcome.customerId,
      channel: 'whatsapp',
      mode: 'ai',
      status: 'open',
      preexisting: false,
      lastMessageAt: message.occurredAt,
      lastCustomerMessageAt: message.occurredAt,
      unreadCount: 1,
    });
    expect(
      (await db.select().from(messages).where(eq(messages.id, outcome.messageId)))[0],
    ).toMatchObject({
      conversationId: outcome.conversationId,
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: message.text,
      externalId: message.externalId,
      status: 'received',
      occurredAt: message.occurredAt,
    });
  });

  it('stores a message delivered twice once', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const message = fromNumber(phone, { attachments: [{ mimeType: 'image/jpeg' }] });

    const first = stored(await record(store, message));
    const again = stored(await record(store, message));

    expect(again).toEqual({ ...first, outcome: 'duplicate' });
    expect((await conversationOf(first.conversationId)).unreadCount).toBe(1);
    expect(
      await db
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.externalId, message.externalId)),
    ).toHaveLength(1);
    expect(
      await db.select().from(attachments).where(eq(attachments.messageId, first.messageId)),
    ).toHaveLength(1);
  });

  it('finds the customer by any identity it knows, and adds the one that is new', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const store = storeListing([phone]);

    const first = stored(await record(store, fromNumber(phone)));
    const second = stored(
      await record(
        store,
        fromNumber(phone, {
          identities: [
            { kind: 'lid', externalId: lid },
            { kind: 'phone', externalId: phone },
          ],
        }),
      ),
    );

    expect(second).toMatchObject({
      outcome: 'created',
      customerId: first.customerId,
      conversationId: first.conversationId,
    });
    expect(
      await db
        .select({ kind: customerIdentities.kind })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, first.customerId))
        .orderBy(asc(customerIdentities.kind)),
    ).toEqual([{ kind: 'lid' }, { kind: 'phone' }]);
    expect((await conversationOf(first.conversationId)).unreadCount).toBe(2);
  });

  it('keeps the name the customer has, and gives one to a customer who had none', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);

    const first = stored(await record(store, fromNumber(phone)));
    await record(store, fromNumber(phone, { name: 'Бакыт' }));
    await record(store, fromNumber(phone, { name: 'Бакыт Т.' }));

    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0],
    ).toMatchObject({ name: 'Бакыт', phone });
  });

  it('fills in the name of its own customer only, never of another one', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const [bystander] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.add(bystander!.id);

    const first = stored(await record(store, fromNumber(phone)));
    await record(store, fromNumber(phone, { name: 'Бакыт' }));

    expect(
      (await db.select().from(customers).where(eq(customers.id, bystander!.id)))[0],
    ).toMatchObject({ name: null, phone: null });
    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0],
    ).toMatchObject({ name: 'Бакыт', phone });
  });

  it("throws an error without the customer's number or text when the database refuses", async () => {
    const phone = numberOf();
    const message = fromNumber(phone, {
      name: 'Бакыт',
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'phone', externalId: `+${phone}` },
      ],
    });

    const error = await storeListing([phone])
      .recordInbound(message)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      'could not store a message: database error 23514 (customer_identities_phone_check)',
    );
    expect(`${(error as Error).message}\n${(error as Error).stack}`).not.toContain(phone);
    expect((error as Error).stack).not.toContain(message.text!);
  });

  it('starts the conversation of a preexisting contact with a manager, and leaves an existing one as it is', async () => {
    const preexisting = numberOf();
    const fresh = numberOf();
    const store = storeListing([preexisting, fresh]);

    const old = stored(await record(store, fromNumber(preexisting, { preexisting: true })));
    const now = stored(await record(store, fromNumber(fresh)));
    await record(store, fromNumber(fresh, { preexisting: true }));

    expect(await conversationOf(old.conversationId)).toMatchObject({
      mode: 'human',
      preexisting: true,
    });
    expect(await conversationOf(now.conversationId)).toMatchObject({
      mode: 'ai',
      preexisting: false,
    });
  });

  it('opens a closed conversation again, and moves its times forward only', async () => {
    const phone = numberOf();
    const store = storeListing([phone]);
    const later = new Date('2026-10-09T09:00:00Z');
    const earlier = new Date('2026-10-09T07:00:00Z');

    const first = stored(await record(store, fromNumber(phone, { occurredAt: later })));
    await db
      .update(conversations)
      .set({ status: 'closed', unreadCount: 0 })
      .where(eq(conversations.id, first.conversationId));
    // Delivered late: written before the message already stored.
    await record(store, fromNumber(phone, { occurredAt: earlier }));

    expect(await conversationOf(first.conversationId)).toMatchObject({
      status: 'open',
      lastMessageAt: later,
      lastCustomerMessageAt: later,
      unreadCount: 1,
    });
  });

  it('records the files of a message in their order, waiting to be fetched', async () => {
    const phone = numberOf();

    const outcome = stored(
      await record(
        storeListing([phone]),
        fromNumber(phone, {
          type: 'image',
          text: 'Вот этот отель',
          attachments: [
            { mimeType: 'image/jpeg', size: 120_000 },
            { mimeType: 'audio/ogg; codecs=opus', duration: 7, fileName: 'voice.ogg' },
          ],
        }),
      ),
    );

    expect(
      await db
        .select({
          position: attachments.position,
          mimeType: attachments.mimeType,
          fileName: attachments.fileName,
          size: attachments.size,
          duration: attachments.duration,
          status: attachments.status,
          storageKey: attachments.storageKey,
        })
        .from(attachments)
        .where(eq(attachments.messageId, outcome.messageId))
        .orderBy(asc(attachments.position)),
    ).toEqual([
      {
        position: 0,
        mimeType: 'image/jpeg',
        fileName: null,
        size: 120_000,
        duration: null,
        status: 'pending',
        storageKey: null,
      },
      {
        position: 1,
        mimeType: 'audio/ogg; codecs=opus',
        fileName: 'voice.ogg',
        size: null,
        duration: 7,
        status: 'pending',
        storageKey: null,
      },
    ]);
  });

  it('makes one customer and one conversation of two first messages that arrive at once', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const store = storeListing([phone]);
    const both = [
      { kind: 'phone', externalId: phone },
      { kind: 'lid', externalId: lid },
    ] as const;

    const [one, two] = await Promise.all([
      record(store, fromNumber(phone, { identities: both })),
      record(store, fromNumber(phone, { identities: [both[1], both[0]] })),
    ]);

    expect(stored(two).customerId).toBe(stored(one).customerId);
    expect(stored(two).conversationId).toBe(stored(one).conversationId);
    expect(
      await db
        .select({ id: customerIdentities.id })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.channel, 'whatsapp'),
            inArray(customerIdentities.externalId, [phone, lid]),
          ),
        ),
    ).toHaveLength(2);
    expect((await conversationOf(stored(one).conversationId)).unreadCount).toBe(2);
  });

  describe('in the application', () => {
    let app: NestFastifyApplication;
    const listed = numberOf();

    beforeAll(async () => {
      // Stored before the application reads its settings for the first time.
      await db.insert(settings).values({ key: 'whatsapp.allowedNumbers', value: [listed] });
      app = await createTestApp();
    });

    afterAll(async () => {
      await app.close();
      await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    });

    it('reads the allow-list from the settings', async () => {
      const store = app.get(ConversationsStore);

      expect((await record(store, fromNumber(listed))).outcome).toBe('created');
      expect(await record(store, fromNumber(numberOf()))).toEqual({ outcome: 'refused' });
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. `Test Files  2 failed | 113 passed (115)` и `Tests  1650 passed (1650)`: `contact-allow-list.spec.ts` и `conversations-store.int-spec.ts` не загружаются — `Cannot find module './contact-allow-list.js'` и `Cannot find module '../src/conversations/contact-allow-list.js'`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/conversations/data-error.ts`:

```ts
import { findPgError } from '../db/errors.js';

/**
 * A write of the conversations layer the database refused. Its message names the operation, the
 * PostgreSQL code and the constraint only: Drizzle's own error repeats the statement with its
 * parameters (the customer's number, name and text), and a job's error message is stored by pg-boss
 * and shown in «Ошибки» (stage 2, part 6).
 */
export class ConversationsDataError extends Error {
  override readonly name = 'ConversationsDataError';

  constructor(
    operation: string,
    readonly code: string | undefined,
    readonly constraint: string | undefined,
  ) {
    super(
      `could not ${operation}: database error ${code ?? 'unknown'}${constraint === undefined ? '' : ` (${constraint})`}`,
    );
  }
}

/** Runs `work`; any error it throws comes out as a ConversationsDataError, without the data. */
export async function withoutCustomerData<T>(
  operation: string,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const pgError = findPgError(error);
    throw new ConversationsDataError(operation, pgError?.code, pgError?.constraint);
  }
}
```

Создайте `apps/api/src/conversations/contact-allow-list.ts`:

```ts
import { Injectable } from '@nestjs/common';
import type { Channel, IdentityKind } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';

/** How a channel names a contact: `{ kind: 'phone', externalId: '996555123456' }`. */
export interface ContactIdentity {
  kind: IdentityKind;
  externalId: string;
}

/**
 * Which contacts the platform deals with at all (stage 3 plan, section 3: the owner's own WhatsApp
 * number is connected for testing). WhatsApp: a contact one of whose identities is a number of the
 * setting `whatsapp.allowedNumbers`; a LID alone is not enough — the channel resolves the LIDs of
 * the listed numbers itself (part 3) and names both. An empty list admits nobody.
 *
 * The list is read through SettingsService, so a change applies within a minute or two (its
 * cache); a database that cannot be read leaves the list read before, and before any read the
 * default — the empty list — is in force: the check fails closed.
 */
@Injectable()
export class ContactAllowList {
  constructor(private readonly settings: SettingsService) {}

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(channel: Channel, identities: readonly ContactIdentity[]): Promise<boolean> {
    switch (channel) {
      case 'whatsapp': {
        const allowed = await this.settings.get('whatsapp.allowedNumbers');
        return identities.some(
          (identity) => identity.kind === 'phone' && allowed.includes(identity.externalId),
        );
      }
    }
  }
}
```

Создайте `apps/api/src/conversations/conversations-store.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  messages,
  type MessageType,
} from '../db/schema.js';
import { ContactAllowList, type ContactIdentity } from './contact-allow-list.js';
import { withoutCustomerData } from './data-error.js';

/** A file of an incoming message, as the channel describes it before `media.fetch` copies it. */
export interface InboundAttachment {
  mimeType?: string;
  fileName?: string;
  /** Bytes. */
  size?: number;
  /** Seconds. */
  duration?: number;
}

/** A message a customer wrote, as a channel read it from its event. */
export interface InboundMessage {
  channel: Channel;
  /** How the channel names the sender; at least one. The first one known finds the customer. */
  identities: readonly ContactIdentity[];
  /** The name the channel shows (WhatsApp: the push name); kept only while the customer has none. */
  name?: string;
  /**
   * The contact existed in the channel before the number was connected (part 3): a conversation
   * started by this message is a manager's (`human`), not the AI's. Ignored for a conversation that
   * exists.
   */
  preexisting?: boolean;
  /** The channel's id of the message: a repeated delivery is recognised by it. */
  externalId: string;
  type: MessageType;
  /** The text, or the caption of a file; null for none. */
  text: string | null;
  /** When the customer wrote it, by the channel's clock. */
  occurredAt: Date;
  attachments?: readonly InboundAttachment[];
}

export type InboundOutcome =
  /** The allow-list does not have the contact: nothing was written. */
  | { outcome: 'refused' }
  /** `created` — stored now; `duplicate` — stored before, nothing changed. */
  | {
      outcome: 'created' | 'duplicate';
      customerId: string;
      conversationId: string;
      messageId: string;
    };

/**
 * Customers, their conversations and their messages: the only way the channels write them (spec,
 * section 3, module `conversations`). Every write is one short transaction without calls outside
 * the database; every one is safe to repeat (a job retried, an event delivered twice).
 *
 * A contact the allow-list does not have (ContactAllowList) is refused before anything is written:
 * the channel's own check where the event comes in (parts 2–3) is the first line, this the last.
 */
@Injectable()
export class ConversationsStore {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly allowList: ContactAllowList,
  ) {}

  /**
   * Stores a message a customer wrote: finds or creates the customer by any of the identities (and
   * adds the ones that are new), finds or creates the conversation with them in the channel — in
   * `ai` mode, or `human` for a preexisting contact — and adds the message with its files, once.
   * A new message opens a closed conversation, moves its times forward (never back: events come
   * in any order) and adds one to its unread count.
   */
  async recordInbound(message: InboundMessage): Promise<InboundOutcome> {
    if (message.identities.length === 0) throw new Error('an inbound message needs an identity');
    if (!(await this.allowList.admits(message.channel, message.identities))) {
      return { outcome: 'refused' };
    }
    return withoutCustomerData('store a message', () =>
      withTransaction(this.pool, async (tx) => {
        const customerId = await this.#customerOf(tx, message);
        const conversation = await this.#conversationOf(tx, message, customerId);
        const [inserted] = await tx
          .insert(messages)
          .values({
            conversationId: conversation,
            channel: message.channel,
            direction: 'in',
            author: 'customer',
            type: message.type,
            text: message.text,
            externalId: message.externalId,
            status: 'received',
            occurredAt: message.occurredAt,
          })
          .onConflictDoNothing({ target: [messages.channel, messages.externalId] })
          .returning({ id: messages.id });
        if (inserted === undefined) {
          const [existing] = await tx
            .select({ id: messages.id, conversationId: messages.conversationId })
            .from(messages)
            .where(
              and(
                eq(messages.channel, message.channel),
                eq(messages.externalId, message.externalId),
              ),
            );
          return {
            outcome: 'duplicate',
            customerId,
            conversationId: existing!.conversationId,
            messageId: existing!.id,
          };
        }
        const files = message.attachments ?? [];
        if (files.length > 0) {
          await tx.insert(attachments).values(
            files.map((file, position) => ({
              messageId: inserted.id,
              position,
              mimeType: file.mimeType,
              fileName: file.fileName,
              size: file.size,
              duration: file.duration,
            })),
          );
        }
        await tx
          .update(conversations)
          .set({
            status: 'open',
            lastMessageAt: sql`greatest(${conversations.lastMessageAt}, ${message.occurredAt})`,
            lastCustomerMessageAt: sql`greatest(${conversations.lastCustomerMessageAt}, ${message.occurredAt})`,
            unreadCount: sql`${conversations.unreadCount} + 1`,
          })
          .where(eq(conversations.id, conversation));
        return {
          outcome: 'created',
          customerId,
          conversationId: conversation,
          messageId: inserted.id,
        };
      }),
    );
  }

  /**
   * The customer one of the identities names, or a new one. The identities are locked first (a
   * transaction-level advisory lock on each, in one order), so two first messages of a new contact
   * arriving at once make one customer, not two.
   */
  async #customerOf(tx: Tx, message: InboundMessage): Promise<string> {
    const keys = [
      ...new Set(
        message.identities.map(
          (identity) => `${message.channel}:${identity.kind}:${identity.externalId}`,
        ),
      ),
    ].sort();
    for (const key of keys) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    }
    const known = await tx
      .select({
        customerId: customerIdentities.customerId,
        kind: customerIdentities.kind,
        externalId: customerIdentities.externalId,
      })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.channel, message.channel),
          inArray(
            customerIdentities.externalId,
            message.identities.map((identity) => identity.externalId),
          ),
        ),
      );
    const match = (identity: ContactIdentity) =>
      known.find((row) => row.kind === identity.kind && row.externalId === identity.externalId);
    const phone = message.identities.find((identity) => identity.kind === 'phone')?.externalId;
    // The first identity of the message that is known decides: the channel names its best first.
    const found = message.identities.map(match).find((row) => row !== undefined);
    let customerId: string;
    if (found === undefined) {
      const [created] = await tx
        .insert(customers)
        .values({ phone: phone ?? null, name: message.name ?? null })
        .returning({ id: customers.id });
      customerId = created!.id;
    } else {
      customerId = found.customerId;
      // What the customer did not have yet: a number, a name. Written only when there is one to
      // add; the condition is built here, so the statement never reaches another customer's row.
      const fill = [
        ...(phone === undefined ? [] : [isNull(customers.phone)]),
        ...(message.name === undefined ? [] : [isNull(customers.name)]),
      ];
      if (fill.length > 0) {
        await tx
          .update(customers)
          .set({
            phone: sql`coalesce(${customers.phone}, ${phone ?? null})`,
            name: sql`coalesce(${customers.name}, ${message.name ?? null})`,
          })
          .where(and(eq(customers.id, customerId), or(...fill)));
      }
    }
    const missing = message.identities.filter((identity) => match(identity) === undefined);
    if (missing.length > 0) {
      await tx
        .insert(customerIdentities)
        .values(
          missing.map((identity) => ({
            customerId,
            channel: message.channel,
            kind: identity.kind,
            externalId: identity.externalId,
          })),
        )
        .onConflictDoNothing();
    }
    return customerId;
  }

  /** The conversation with the customer in the channel, or a new one; locked until the commit. */
  async #conversationOf(tx: Tx, message: InboundMessage, customerId: string): Promise<string> {
    await tx
      .insert(conversations)
      .values({
        customerId,
        channel: message.channel,
        mode: message.preexisting === true ? 'human' : 'ai',
        preexisting: message.preexisting === true,
      })
      .onConflictDoNothing({ target: [conversations.customerId, conversations.channel] });
    const [row] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(eq(conversations.customerId, customerId), eq(conversations.channel, message.channel)),
      )
      .for('update');
    return row!.id;
  }
}
```

Создайте `apps/api/src/conversations/conversations.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { ContactAllowList } from './contact-allow-list.js';
import { ConversationsStore } from './conversations-store.js';

/**
 * Customers, conversations and messages (spec, section 3, module `conversations`), for the web
 * role (the «Диалоги» section, part 6) and the worker (the channels' jobs, parts 2–5) alike. The
 * database and the settings come from their global modules.
 */
@Module({
  providers: [ContactAllowList, ConversationsStore],
  exports: [ContactAllowList, ConversationsStore],
})
export class ConversationsModule {}
```

Замените содержимое `apps/api/src/web.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { DestinationStream } from 'pino';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import type { AppConfig } from './config/config.js';
import { ConfigModule } from './config/config.module.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { DatabaseModule } from './db/database.module.js';
import { ErrorLogModule } from './error-log/error-log.module.js';
import { HealthController } from './health/health.controller.js';
import { ReadinessService } from './health/readiness.service.js';
import { AllExceptionsFilter } from './http/all-exceptions.filter.js';
import { loggerModule } from './logging/logger.js';
import { ManagersModule } from './managers/managers.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SearchModule } from './search/search.module.js';
import { SettingsAdminModule } from './settings/settings-admin.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SuppliersAdminModule } from './suppliers/suppliers-admin.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';

export interface WebModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
}

/** Root module of the web role: the HTTP API. */
@Module({})
export class WebModule {
  static forRoot(config: AppConfig, options: WebModuleOptions = {}): DynamicModule {
    return {
      module: WebModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-web'),
        QueueModule.forRoot('web'),
        SettingsModule,
        AuthModule,
        ManagersModule,
        SettingsAdminModule,
        SuppliersModule,
        CatalogModule,
        SuppliersAdminModule,
        SearchModule,
        ErrorLogModule,
        ConversationsModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

Замените содержимое `apps/api/src/worker/worker.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import { CatalogJobs } from '../catalog/catalog-jobs.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import type { AppConfig } from '../config/config.js';
import { ConfigModule } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { loggerModule } from '../logging/logger.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import { catalogSyncAllQueue, catalogSyncQueue, cleanupQueue } from '../queue/queues.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CleanupService } from './cleanup.service.js';
import { HeartbeatService } from './heartbeat.service.js';
import {
  JOB_HANDLERS,
  JOB_RUNNER_OPTIONS,
  type JobHandler,
  jobHandler,
  JobRunner,
} from './job-runner.js';

export interface WorkerModuleOptions {
  /** Where log lines are written. Omit for stdout; integration tests pass an in-memory stream. */
  logDestination?: DestinationStream;
  /** Handlers a test adds to the application's own. */
  extraJobHandlers?: readonly JobHandler[];
  /** Between polls of an idle queue, in seconds; tests shorten it. */
  queuePollSeconds?: number;
}

/** The handlers every worker runs. Later parts add theirs here. */
function appJobHandlers(cleanup: CleanupService, catalog: CatalogJobs): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
    jobHandler(catalogSyncQueue, (job) => catalog.runSync(job)),
    jobHandler(catalogSyncAllQueue, async () => {
      await catalog.requestAll();
    }),
  ];
}

/** Root module of the worker role: background jobs. No controllers, no HTTP. */
@Module({})
export class WorkerModule {
  static forRoot(config: AppConfig, options: WorkerModuleOptions = {}): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        loggerModule(config, options.logDestination),
        // QueueModule must stay after DatabaseModule, so it shuts down before the pool closes.
        DatabaseModule.forRoot('amin-worker'),
        QueueModule.forRoot('worker'),
        SettingsModule,
        SuppliersModule,
        CatalogModule,
        ConversationsModule,
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        {
          provide: JOB_HANDLERS,
          inject: [CleanupService, CatalogJobs],
          useFactory: (cleanup: CleanupService, catalog: CatalogJobs): JobHandler[] => [
            ...appJobHandlers(cleanup, catalog),
            ...(options.extraJobHandlers ?? []),
          ],
        },
        {
          provide: JOB_RUNNER_OPTIONS,
          useValue: { queuePollSeconds: options.queuePollSeconds ?? QUEUE_POLL_SECONDS },
        },
        JobRunner,
      ],
    };
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  115 passed (115)` и `Tests  1668 passed (1668)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  115 passed (115)` и `Tests  1668 passed (1668)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(conversations): store a customer's message once, only for a contact the allow-list has" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: Правки, удаления и статусы сообщения

Что происходит с сохранённым сообщением после записи: новая версия текста, удаление клиентом, статусы доставки исходящего.

**Files:**
- Create: `apps/api/src/conversations/message-changes.ts`
- Test: `apps/api/test/message-changes.int-spec.ts`
- Modify: `apps/api/src/conversations/conversations.module.ts` (весь файл: `MessageChanges`)

**Interfaces:**
- Consumes (Task 2): `messages`, `MessageVersion`, `MessageStatus`; (этап 1): `Db`, `InjectDb`, `withTransaction`.
- Produces: `MessageRef`, `EditOutcome`, `RevokeOutcome`, `StatusOutcome`, `DeliveryStatus`, `MESSAGE_ERROR_MAX_LENGTH` (300), `MessageChanges.recordEdit(ref, text, editedAt)`, `.recordRevoke(ref, revokedAt)`, `.recordStatus(ref, status, error?)`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/message-changes.int-spec.ts`:

```ts
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import {
  MESSAGE_ERROR_MAX_LENGTH,
  MessageChanges,
  type MessageRef,
} from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, messages, type NewMessage } from '../src/db/schema.js';

describe('the changes of a stored message', () => {
  let pool: pg.Pool;
  let db: Db;
  let changes: MessageChanges;
  /** Customers the tests created: their conversations and messages go with them. */
  const created: string[] = [];

  /** A message of a conversation of its own; returns how its channel names it. */
  const seed = async (overrides: Partial<NewMessage> = {}): Promise<MessageRef> => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const externalId = `test-changes-${crypto.randomUUID()}`;
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Хотим в Анталью 12 октября',
      externalId,
      status: 'received',
      occurredAt: new Date('2026-10-09T08:00:00Z'),
      ...overrides,
    });
    return { channel: 'whatsapp', externalId };
  };
  /** An outgoing message of the AI, waiting to be sent. */
  const seedOutgoing = () =>
    seed({ direction: 'out', author: 'ai', status: 'queued', text: 'Подбираю варианты' });
  const messageOf = async (ref: MessageRef) =>
    (await db.select().from(messages).where(eq(messages.externalId, ref.externalId)))[0]!;
  const unknown: MessageRef = { channel: 'whatsapp', externalId: 'test-changes-never-stored' };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    changes = new MessageChanges(db, pool);
  });

  afterEach(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('an edit', () => {
    it('makes the new text current and keeps each earlier one with when it was replaced', async () => {
      const ref = await seed();
      const first = new Date('2026-10-09T08:01:00Z');
      const second = new Date('2026-10-09T08:02:00Z');

      expect(await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', first)).toBe('edited');
      expect(await changes.recordEdit(ref, 'Хотим в Анталью 15 октября', second)).toBe('edited');

      expect(await messageOf(ref)).toMatchObject({
        text: 'Хотим в Анталью 15 октября',
        editedAt: second,
        editHistory: [
          { text: 'Хотим в Анталью 12 октября', replacedAt: first.toISOString() },
          { text: 'Хотим в Анталью 14 октября', replacedAt: second.toISOString() },
        ],
      });
    });

    it('changes nothing for the same edit delivered again', async () => {
      const ref = await seed();
      const at = new Date('2026-10-09T08:01:00Z');
      await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', at);

      expect(await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', at)).toBe('unchanged');
      expect((await messageOf(ref)).editHistory).toHaveLength(1);
    });

    it('keeps the newest version when an older edit comes late', async () => {
      const ref = await seed();
      await changes.recordEdit(ref, 'Хотим в Анталью 15 октября', new Date('2026-10-09T08:02:00Z'));

      expect(
        await changes.recordEdit(
          ref,
          'Хотим в Анталью 14 октября',
          new Date('2026-10-09T08:01:00Z'),
        ),
      ).toBe('stale');
      expect(await messageOf(ref)).toMatchObject({
        text: 'Хотим в Анталью 15 октября',
        editHistory: [expect.objectContaining({ text: 'Хотим в Анталью 12 октября' })],
      });
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordEdit(unknown, 'текст', new Date())).toBe('missing');
    });
  });

  describe('a deletion', () => {
    it('marks the message deleted, keeps its text, and changes nothing the second time', async () => {
      const ref = await seed();
      const at = new Date('2026-10-09T08:05:00Z');

      expect(await changes.recordRevoke(ref, at)).toBe('revoked');
      expect(await changes.recordRevoke(ref, new Date('2026-10-09T08:06:00Z'))).toBe('unchanged');

      expect(await messageOf(ref)).toMatchObject({
        deletedAt: at,
        text: 'Хотим в Анталью 12 октября',
      });
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordRevoke(unknown, new Date())).toBe('missing');
    });
  });

  describe('a delivery status', () => {
    it('moves an outgoing message forward: sent, delivered, read', async () => {
      const ref = await seedOutgoing();

      expect(await changes.recordStatus(ref, 'sent')).toBe('updated');
      expect(await changes.recordStatus(ref, 'delivered')).toBe('updated');
      expect(await changes.recordStatus(ref, 'read')).toBe('updated');
      expect((await messageOf(ref)).status).toBe('read');
    });

    it('never moves it back, whatever order the statuses come in', async () => {
      const ref = await seedOutgoing();
      await changes.recordStatus(ref, 'read');

      expect(await changes.recordStatus(ref, 'delivered')).toBe('unchanged');
      expect(await changes.recordStatus(ref, 'sent')).toBe('unchanged');
      expect(await changes.recordStatus(ref, 'read')).toBe('unchanged');
      expect((await messageOf(ref)).status).toBe('read');
    });

    it('fails a message that was not delivered, with its reason cut short', async () => {
      const ref = await seedOutgoing();
      await changes.recordStatus(ref, 'sent');

      expect(await changes.recordStatus(ref, 'failed', 'x'.repeat(1_000))).toBe('updated');
      expect(await messageOf(ref)).toMatchObject({
        status: 'failed',
        error: 'x'.repeat(MESSAGE_ERROR_MAX_LENGTH),
      });
      expect(await changes.recordStatus(ref, 'delivered')).toBe('unchanged');
    });

    it('never fails a message that was delivered, nor revives a cancelled one', async () => {
      const delivered = await seedOutgoing();
      await changes.recordStatus(delivered, 'delivered');
      const cancelled = await seed({
        direction: 'out',
        author: 'ai',
        status: 'cancelled',
        text: 'Ответ, который менеджер опередил',
      });

      expect(await changes.recordStatus(delivered, 'failed', 'too late')).toBe('unchanged');
      expect(await changes.recordStatus(cancelled, 'sent')).toBe('unchanged');
      expect(await messageOf(delivered)).toMatchObject({ status: 'delivered', error: null });
      expect((await messageOf(cancelled)).status).toBe('cancelled');
    });

    it('leaves an incoming message as it is', async () => {
      const ref = await seed();

      expect(await changes.recordStatus(ref, 'read')).toBe('unchanged');
      expect((await messageOf(ref)).status).toBe('received');
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordStatus(unknown, 'delivered')).toBe('missing');
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 115 passed (116)` и `Tests  1668 passed (1668)`: `message-changes.int-spec.ts` не загружается — `Cannot find module '../src/conversations/message-changes.js'`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/conversations/message-changes.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { type Channel, type MessageStatus, type MessageVersion, messages } from '../db/schema.js';
import { withoutCustomerData } from './data-error.js';

/** Names a stored message the way its channel does. */
export interface MessageRef {
  channel: Channel;
  externalId: string;
}

/** What became of a change: `missing` — no such message is stored (yet, or ever). */
export type EditOutcome = 'edited' | 'unchanged' | 'stale' | 'missing';
export type RevokeOutcome = 'revoked' | 'unchanged' | 'missing';
export type StatusOutcome = 'updated' | 'unchanged' | 'missing';

/** The statuses a channel reports of an outgoing message. */
export type DeliveryStatus = Extract<MessageStatus, 'sent' | 'delivered' | 'read' | 'failed'>;

/** The order of the statuses of an outgoing message that is on its way. */
const PROGRESS: readonly MessageStatus[] = ['queued', 'sent', 'delivered', 'read'];
const PROGRESS_SQL = sql.raw(`ARRAY[${PROGRESS.map((status) => `'${status}'`).join(', ')}]`);

/** The longest reason of a failure kept with a message: a sentence, not a dump. */
export const MESSAGE_ERROR_MAX_LENGTH = 300;

/**
 * What happens to a stored message after it is stored, as the channel reports it (spec, section 8):
 * the author edits it, the customer deletes it, an outgoing message is sent, delivered and read.
 * Every change names the message by the channel's id and is safe to repeat; a change of a message
 * that is not stored changes nothing — it was never admitted (the allow-list), or its own event has
 * not come yet, which the caller may retry.
 */
@Injectable()
export class MessageChanges {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * A new version of the message's text, written at `editedAt`: the current text goes to the
   * history, the new one becomes current. The same text again is `unchanged`; an edit older than the
   * one in force (events come in any order) is `stale` and changes nothing, so the newest version
   * always wins. A deleted message is edited too: the manager sees both marks.
   */
  async recordEdit(ref: MessageRef, text: string, editedAt: Date): Promise<EditOutcome> {
    return withoutCustomerData('record an edit', () =>
      withTransaction(this.pool, async (tx) => {
        const [message] = await tx
          .select({
            id: messages.id,
            text: messages.text,
            editHistory: messages.editHistory,
            editedAt: messages.editedAt,
          })
          .from(messages)
          .where(and(eq(messages.channel, ref.channel), eq(messages.externalId, ref.externalId)))
          .for('update');
        if (message === undefined) return 'missing';
        if (message.editedAt !== null && editedAt.getTime() <= message.editedAt.getTime()) {
          return message.text === text ? 'unchanged' : 'stale';
        }
        if (message.text === text) return 'unchanged';
        const previous: MessageVersion = { text: message.text, replacedAt: editedAt.toISOString() };
        await tx
          .update(messages)
          .set({ text, editedAt, editHistory: [...message.editHistory, previous] })
          .where(eq(messages.id, message.id));
        return 'edited';
      }),
    );
  }

  /** The customer deleted the message at `revokedAt`: it is marked, its text stays. */
  async recordRevoke(ref: MessageRef, revokedAt: Date): Promise<RevokeOutcome> {
    return withoutCustomerData('record a deletion', async () => {
      const updated = await this.db
        .update(messages)
        .set({ deletedAt: revokedAt })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.externalId, ref.externalId),
            sql`${messages.deletedAt} is null`,
          ),
        )
        .returning({ id: messages.id });
      if (updated.length > 0) return 'revoked';
      return (await this.#exists(ref)) ? 'unchanged' : 'missing';
    });
  }

  /**
   * What the channel says of an outgoing message. Statuses only move forward — `queued` → `sent`
   * → `delivered` → `read` — whatever order they come in; `failed` (with its reason, cut to
   * MESSAGE_ERROR_MAX_LENGTH) only before delivery. A failed or cancelled message, and an incoming
   * one, never change. The reason must not carry the customer's data: the «Ошибки» section shows
   * it (stage 2, part 6).
   */
  async recordStatus(
    ref: MessageRef,
    status: DeliveryStatus,
    error?: string,
  ): Promise<StatusOutcome> {
    return withoutCustomerData('record a status', async () => {
      const allowed =
        status === 'failed'
          ? sql`${messages.status} in ('queued', 'sent')`
          : sql`array_position(${PROGRESS_SQL}, ${messages.status}::text) < array_position(${PROGRESS_SQL}, ${status}::text)`;
      const updated = await this.db
        .update(messages)
        .set({
          status,
          error: status === 'failed' ? (error?.slice(0, MESSAGE_ERROR_MAX_LENGTH) ?? null) : null,
        })
        .where(
          and(
            eq(messages.channel, ref.channel),
            eq(messages.externalId, ref.externalId),
            eq(messages.direction, 'out'),
            allowed,
          ),
        )
        .returning({ id: messages.id });
      if (updated.length > 0) return 'updated';
      return (await this.#exists(ref)) ? 'unchanged' : 'missing';
    });
  }

  async #exists(ref: MessageRef): Promise<boolean> {
    const [row] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.channel, ref.channel), eq(messages.externalId, ref.externalId)));
    return row !== undefined;
  }
}
```

Замените содержимое `apps/api/src/conversations/conversations.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { ContactAllowList } from './contact-allow-list.js';
import { ConversationsStore } from './conversations-store.js';
import { MessageChanges } from './message-changes.js';

/**
 * Customers, conversations and messages (spec, section 3, module `conversations`), for the web
 * role (the «Диалоги» section, part 6) and the worker (the channels' jobs, parts 2–5) alike. The
 * database and the settings come from their global modules.
 */
@Module({
  providers: [ContactAllowList, ConversationsStore, MessageChanges],
  exports: [ContactAllowList, ConversationsStore, MessageChanges],
})
export class ConversationsModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  116 passed (116)` и `Tests  1680 passed (1680)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  116 passed (116)` и `Tests  1680 passed (1680)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(conversations): edits, deletions and delivery statuses of a stored message" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Кто отвечает: режим диалога и сообщение с телефона

Менеджер берёт диалог, возвращает его AI, закрывает и читает; сообщение, написанное менеджером с телефона, хранится и передаёт диалог менеджеру. В обоих случаях неотправленные ответы AI отменяются.

**Files:**
- Create: `apps/api/src/conversations/conversation-modes.ts`
- Test: `apps/api/test/conversation-modes.int-spec.ts`
- Modify: `apps/api/src/conversations/conversations-store.ts` (весь файл: `PhoneMessage`, `recordFromPhone`, общий `#record`), `apps/api/src/conversations/conversations.module.ts` (весь файл: `ConversationModes`)

**Interfaces:**
- Consumes (Task 3): `ConversationsStore`, `InboundMessage`, `InboundOutcome`; (Task 2): `conversations`, `messages`.
- Produces: `cancelQueuedAiReplies(tx, conversationId): Promise<number>`; `ModeOutcome`; `ConversationModes.takeOver(conversationId, managerId): Promise<{ outcome, cancelled }>`, `.returnToAi(id)`, `.close(id)`, `.markRead(id)`; `PhoneMessage`, `ConversationsStore.recordFromPhone(message)`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/conversation-modes.int-spec.ts`:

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

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 116 passed (117)` и `Tests  1680 passed (1680)`: `conversation-modes.int-spec.ts` не загружается — `Cannot find module '../src/conversations/conversation-modes.js'`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/conversations/conversation-modes.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { conversations, messages } from '../db/schema.js';
import { withoutCustomerData } from './data-error.js';

/** What an action did: `missing` — no such conversation. */
export type ModeOutcome = 'changed' | 'unchanged' | 'missing';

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
    .set({ status: 'cancelled' })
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
 * Who answers a conversation, and the manager's marks on it (spec, section 9: «взять», «вернуть
 * AI», закрыть): each change is one short transaction that locks the conversation's row with its
 * update, so two managers acting at once are applied one after the other, and repeating an action
 * changes nothing.
 */
@Injectable()
export class ConversationModes {
  constructor(@Inject(DATABASE_POOL) private readonly pool: pg.Pool) {}

  /**
   * A manager takes the conversation: it goes to `human`, assigned to them, and the AI's replies
   * not sent yet are cancelled. Taking a conversation another manager holds reassigns it.
   */
  async takeOver(
    conversationId: string,
    managerId: string,
  ): Promise<{ outcome: ModeOutcome; cancelled: number }> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, async (tx) => {
        const outcome = await this.#change(tx, conversationId, {
          mode: 'human',
          assignedManagerId: managerId,
        });
        if (outcome === 'missing') return { outcome, cancelled: 0 };
        return { outcome, cancelled: await cancelQueuedAiReplies(tx, conversationId) };
      }),
    );
  }

  /** The AI answers the conversation again; nobody is assigned. */
  async returnToAi(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) =>
        this.#change(tx, conversationId, { mode: 'ai', assignedManagerId: null }),
      ),
    );
  }

  /** The conversation is done: closed and read. The customer's next message opens it again. */
  async close(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) =>
        this.#change(tx, conversationId, { status: 'closed', unreadCount: 0 }),
      ),
    );
  }

  /** A manager read the conversation. */
  async markRead(conversationId: string): Promise<ModeOutcome> {
    return withoutCustomerData('change a conversation', () =>
      withTransaction(this.pool, (tx) => this.#change(tx, conversationId, { unreadCount: 0 })),
    );
  }

  /**
   * Sets `values` on the conversation if any of them differs; `unchanged` when all are as given.
   * The update itself locks the row until the commit.
   */
  async #change(
    tx: Tx,
    conversationId: string,
    values: Partial<
      Pick<
        typeof conversations.$inferInsert,
        'mode' | 'status' | 'assignedManagerId' | 'unreadCount'
      >
    >,
  ): Promise<ModeOutcome> {
    const columns = Object.keys(values) as (keyof typeof values)[];
    const differs = sql.join(
      columns.map((column) => sql`${conversations[column]} is distinct from ${values[column]}`),
      sql` or `,
    );
    const updated = await tx
      .update(conversations)
      .set(values)
      .where(and(eq(conversations.id, conversationId), sql`(${differs})`))
      .returning({ id: conversations.id });
    if (updated.length > 0) return 'changed';
    const [exists] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .for('update');
    return exists === undefined ? 'missing' : 'unchanged';
  }
}
```

Замените содержимое `apps/api/src/conversations/conversations-store.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import {
  attachments,
  type Channel,
  conversations,
  customerIdentities,
  customers,
  messages,
  type MessageType,
} from '../db/schema.js';
import { ContactAllowList, type ContactIdentity } from './contact-allow-list.js';
import { cancelQueuedAiReplies } from './conversation-modes.js';
import { withoutCustomerData } from './data-error.js';

/** A file of an incoming message, as the channel describes it before `media.fetch` copies it. */
export interface InboundAttachment {
  mimeType?: string;
  fileName?: string;
  /** Bytes. */
  size?: number;
  /** Seconds. */
  duration?: number;
}

/** A message a customer wrote, as a channel read it from its event. */
export interface InboundMessage {
  channel: Channel;
  /** How the channel names the sender; at least one. The first one known finds the customer. */
  identities: readonly ContactIdentity[];
  /** The name the channel shows (WhatsApp: the push name); kept only while the customer has none. */
  name?: string;
  /**
   * The contact existed in the channel before the number was connected (part 3): a conversation
   * started by this message is a manager's (`human`), not the AI's. Ignored for a conversation that
   * exists.
   */
  preexisting?: boolean;
  /** The channel's id of the message: a repeated delivery is recognised by it. */
  externalId: string;
  type: MessageType;
  /** The text, or the caption of a file; null for none. */
  text: string | null;
  /** When the customer wrote it, by the channel's clock. */
  occurredAt: Date;
  attachments?: readonly InboundAttachment[];
}

/**
 * A message a manager wrote from the phone (WhatsApp: `fromMe` with `source: app`), as the channel
 * read it: it is already sent. The identities name the customer it was written to.
 */
export type PhoneMessage = Omit<InboundMessage, 'name' | 'preexisting'>;

export type InboundOutcome =
  /** The allow-list does not have the contact: nothing was written. */
  | { outcome: 'refused' }
  /** `created` — stored now; `duplicate` — stored before, nothing changed. */
  | {
      outcome: 'created' | 'duplicate';
      customerId: string;
      conversationId: string;
      messageId: string;
    };

/**
 * Customers, their conversations and their messages: the only way the channels write them (spec,
 * section 3, module `conversations`). Every write is one short transaction without calls outside
 * the database; every one is safe to repeat (a job retried, an event delivered twice).
 *
 * A contact the allow-list does not have (ContactAllowList) is refused before anything is written:
 * the channel's own check where the event comes in (parts 2–3) is the first line, this the last.
 */
@Injectable()
export class ConversationsStore {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly allowList: ContactAllowList,
  ) {}

  /**
   * Stores a message a customer wrote: finds or creates the customer by any of the identities (and
   * adds the ones that are new), finds or creates the conversation with them in the channel — in
   * `ai` mode, or `human` for a preexisting contact — and adds the message with its files, once.
   * A new message opens a closed conversation, moves its times forward (never back: events come
   * in any order) and adds one to its unread count.
   */
  async recordInbound(message: InboundMessage): Promise<InboundOutcome> {
    return this.#record(message, 'customer');
  }

  /**
   * Stores a message a manager wrote from the phone (spec, section 8): already sent, by a manager.
   * The manager answers from now on: the conversation goes to `human` — a conversation the phone
   * starts is a manager's from the outset — and the AI's replies not sent yet are cancelled (spec,
   * section 11). The customer's unread count and time stay as they are.
   */
  async recordFromPhone(message: PhoneMessage): Promise<InboundOutcome> {
    return this.#record(message, 'phone');
  }

  async #record(message: InboundMessage, from: 'customer' | 'phone'): Promise<InboundOutcome> {
    if (message.identities.length === 0) throw new Error('a message needs an identity');
    if (!(await this.allowList.admits(message.channel, message.identities))) {
      return { outcome: 'refused' };
    }
    return withoutCustomerData('store a message', () =>
      withTransaction(this.pool, async (tx) => {
        const customerId = await this.#customerOf(tx, message);
        const conversation = await this.#conversationOf(tx, message, customerId, from);
        const [inserted] = await tx
          .insert(messages)
          .values({
            conversationId: conversation,
            channel: message.channel,
            direction: from === 'customer' ? 'in' : 'out',
            author: from === 'customer' ? 'customer' : 'manager',
            type: message.type,
            text: message.text,
            externalId: message.externalId,
            status: from === 'customer' ? 'received' : 'sent',
            occurredAt: message.occurredAt,
          })
          .onConflictDoNothing({ target: [messages.channel, messages.externalId] })
          .returning({ id: messages.id });
        if (inserted === undefined) {
          const [existing] = await tx
            .select({ id: messages.id, conversationId: messages.conversationId })
            .from(messages)
            .where(
              and(
                eq(messages.channel, message.channel),
                eq(messages.externalId, message.externalId),
              ),
            );
          return {
            outcome: 'duplicate',
            customerId,
            conversationId: existing!.conversationId,
            messageId: existing!.id,
          };
        }
        const files = message.attachments ?? [];
        if (files.length > 0) {
          await tx.insert(attachments).values(
            files.map((file, position) => ({
              messageId: inserted.id,
              position,
              mimeType: file.mimeType,
              fileName: file.fileName,
              size: file.size,
              duration: file.duration,
            })),
          );
        }
        const latest = sql`greatest(${conversations.lastMessageAt}, ${message.occurredAt})`;
        if (from === 'customer') {
          await tx
            .update(conversations)
            .set({
              status: 'open',
              lastMessageAt: latest,
              lastCustomerMessageAt: sql`greatest(${conversations.lastCustomerMessageAt}, ${message.occurredAt})`,
              unreadCount: sql`${conversations.unreadCount} + 1`,
            })
            .where(eq(conversations.id, conversation));
        } else {
          await tx
            .update(conversations)
            .set({ status: 'open', mode: 'human', lastMessageAt: latest })
            .where(eq(conversations.id, conversation));
          await cancelQueuedAiReplies(tx, conversation);
        }
        return {
          outcome: 'created',
          customerId,
          conversationId: conversation,
          messageId: inserted.id,
        };
      }),
    );
  }

  /**
   * The customer one of the identities names, or a new one. The identities are locked first (a
   * transaction-level advisory lock on each, in one order), so two first messages of a new contact
   * arriving at once make one customer, not two.
   */
  async #customerOf(tx: Tx, message: InboundMessage | PhoneMessage): Promise<string> {
    const keys = [
      ...new Set(
        message.identities.map(
          (identity) => `${message.channel}:${identity.kind}:${identity.externalId}`,
        ),
      ),
    ].sort();
    for (const key of keys) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    }
    const known = await tx
      .select({
        customerId: customerIdentities.customerId,
        kind: customerIdentities.kind,
        externalId: customerIdentities.externalId,
      })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.channel, message.channel),
          inArray(
            customerIdentities.externalId,
            message.identities.map((identity) => identity.externalId),
          ),
        ),
      );
    const match = (identity: ContactIdentity) =>
      known.find((row) => row.kind === identity.kind && row.externalId === identity.externalId);
    const phone = message.identities.find((identity) => identity.kind === 'phone')?.externalId;
    const name = 'name' in message ? message.name : undefined;
    // The first identity of the message that is known decides: the channel names its best first.
    const found = message.identities.map(match).find((row) => row !== undefined);
    let customerId: string;
    if (found === undefined) {
      const [created] = await tx
        .insert(customers)
        .values({ phone: phone ?? null, name: name ?? null })
        .returning({ id: customers.id });
      customerId = created!.id;
    } else {
      customerId = found.customerId;
      // What the customer did not have yet: a number, a name. Written only when there is one to
      // add; the condition is built here, so the statement never reaches another customer's row.
      const fill = [
        ...(phone === undefined ? [] : [isNull(customers.phone)]),
        ...(name === undefined ? [] : [isNull(customers.name)]),
      ];
      if (fill.length > 0) {
        await tx
          .update(customers)
          .set({
            phone: sql`coalesce(${customers.phone}, ${phone ?? null})`,
            name: sql`coalesce(${customers.name}, ${name ?? null})`,
          })
          .where(and(eq(customers.id, customerId), or(...fill)));
      }
    }
    const missing = message.identities.filter((identity) => match(identity) === undefined);
    if (missing.length > 0) {
      await tx
        .insert(customerIdentities)
        .values(
          missing.map((identity) => ({
            customerId,
            channel: message.channel,
            kind: identity.kind,
            externalId: identity.externalId,
          })),
        )
        .onConflictDoNothing();
    }
    return customerId;
  }

  /**
   * The conversation with the customer in the channel, or a new one — the AI's, unless the contact
   * is preexisting or a manager starts it from the phone; locked until the commit.
   */
  async #conversationOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
    customerId: string,
    from: 'customer' | 'phone',
  ): Promise<string> {
    const preexisting = 'preexisting' in message && message.preexisting === true;
    await tx
      .insert(conversations)
      .values({
        customerId,
        channel: message.channel,
        mode: preexisting || from === 'phone' ? 'human' : 'ai',
        preexisting,
      })
      .onConflictDoNothing({ target: [conversations.customerId, conversations.channel] });
    const [row] = await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(eq(conversations.customerId, customerId), eq(conversations.channel, message.channel)),
      )
      .for('update');
    return row!.id;
  }
}
```

Замените содержимое `apps/api/src/conversations/conversations.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { ContactAllowList } from './contact-allow-list.js';
import { ConversationModes } from './conversation-modes.js';
import { ConversationsStore } from './conversations-store.js';
import { MessageChanges } from './message-changes.js';

/**
 * Customers, conversations and messages (spec, section 3, module `conversations`), for the web
 * role (the «Диалоги» section, part 6) and the worker (the channels' jobs, parts 2–5) alike. The
 * database and the settings come from their global modules.
 */
@Module({
  providers: [ContactAllowList, ConversationsStore, MessageChanges, ConversationModes],
  exports: [ContactAllowList, ConversationsStore, MessageChanges, ConversationModes],
})
export class ConversationsModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  117 passed (117)` и `Tests  1689 passed (1689)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  117 passed (117)` и `Tests  1689 passed (1689)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(conversations): who answers — take over, return to the AI, close, and a manager's message from the phone" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: Очистка событий каналов и README

События каналов старше 30 дней уходят с очисткой; README описывает слой данных и список разрешённых номеров.

**Files:**
- Create: `apps/api/src/conversations/channel-event-retention.ts`
- Test: `apps/api/test/channel-event-retention.int-spec.ts`
- Modify: `apps/api/src/worker/cleanup.service.ts` (весь файл: `channelEvents`), `README.md` (весь файл: раздел «Диалоги», группа «WhatsApp» в «Настройках», очистка в «Очереди задач»)

**Interfaces:**
- Consumes (Task 2): `channelEvents`; (этап 2): `CleanupService`.
- Produces: `CHANNEL_EVENT_RETENTION_DAYS` (30), `CHANNEL_EVENT_RETENTION_BATCH` (5 000), `CHANNEL_EVENT_RETENTION_MAX_BATCHES` (20), `removeOldChannelEvents(db, now, limits?)`; `CleanupResult.channelEvents`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/channel-event-retention.int-spec.ts`:

```ts
import { inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import {
  CHANNEL_EVENT_RETENTION_BATCH,
  CHANNEL_EVENT_RETENTION_DAYS,
  CHANNEL_EVENT_RETENTION_MAX_BATCHES,
  removeOldChannelEvents,
} from '../src/conversations/channel-event-retention.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { channelEvents } from '../src/db/schema.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('the retention of channel events', () => {
  let pool: pg.Pool;
  let db: Db;

  /** An event received `daysAgo` days before `now`; returns its id. */
  const seed = async (now: Date, daysAgo: number): Promise<string> => {
    const sourceId = `test-retention-${crypto.randomUUID()}`;
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId,
        event: 'message.any',
        payload: { id: sourceId },
        receivedAt: new Date(now.getTime() - daysAgo * DAY_MS),
      })
      .returning({ id: channelEvents.id });
    return row!.id;
  };
  const left = async (ids: string[]) =>
    (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(inArray(channelEvents.id, ids))
    ).map((row) => row.id);

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    await db.delete(channelEvents).where(like(channelEvents.sourceId, 'test-retention-%'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('removes the events received more than 30 days ago and keeps the rest', async () => {
    const now = new Date();
    const old = await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 1);
    const older = await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 40);
    const kept = await seed(now, CHANNEL_EVENT_RETENTION_DAYS - 1);
    const fresh = await seed(now, 0);

    const removed = await removeOldChannelEvents(db, now);

    expect(removed).toBe(2);
    expect((await left([old, older, kept, fresh])).sort()).toEqual([kept, fresh].sort());
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const ids: string[] = [];
    for (let day = 0; day < 5; day += 1) {
      ids.push(await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 10 - day));
    }

    expect(await removeOldChannelEvents(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    // The newest of the five is the one left for the next run.
    expect(await left(ids)).toEqual([ids[4]]);
    expect(await removeOldChannelEvents(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await left(ids)).toEqual([]);
  });

  it('pins the limits of a run', () => {
    expect(CHANNEL_EVENT_RETENTION_BATCH).toBe(5_000);
    expect(CHANNEL_EVENT_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seed(now, CHANNEL_EVENT_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await left([old])).toEqual([]);
    expect(result.channelEvents).toBeGreaterThanOrEqual(1);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. `Test Files  1 failed | 117 passed (118)` и `Tests  1689 passed (1689)`: `channel-event-retention.int-spec.ts` не загружается — `Cannot find module '../src/conversations/channel-event-retention.js'`.

- [ ] **Step 3: Написать реализацию и документацию**

Создайте `apps/api/src/conversations/channel-event-retention.ts`:

```ts
import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { channelEvents } from '../db/schema.js';

/**
 * The events of the channels are kept this long (stage 3 plan, section 7): enough to look into an
 * event and to send a job of `dead-letter` back to work within a month; the messages themselves
 * stay in `messages`.
 */
export const CHANNEL_EVENT_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: CHANNEL_EVENT_RETENTION_BATCH rows per statement, at most
 * CHANNEL_EVENT_RETENTION_MAX_BATCHES statements per run (100 000 rows). The cleanup runs every 15
 * minutes; a test number brings a few hundred events a day, a working one a few thousand.
 */
export const CHANNEL_EVENT_RETENTION_BATCH = 5_000;
export const CHANNEL_EVENT_RETENTION_MAX_BATCHES = 20;

export interface ChannelEventRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the events received more than CHANNEL_EVENT_RETENTION_DAYS ago, oldest first, in bounded
 * batches picked by `channel_events_received_at_idx`. Returns how many rows went.
 */
export async function removeOldChannelEvents(
  db: Db,
  now: Date,
  limits: ChannelEventRetentionLimits = {
    batch: CHANNEL_EVENT_RETENTION_BATCH,
    maxBatches: CHANNEL_EVENT_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - CHANNEL_EVENT_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: channelEvents.id })
      .from(channelEvents)
      .where(lt(channelEvents.receivedAt, before))
      .orderBy(asc(channelEvents.receivedAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(channelEvents).where(inArray(channelEvents.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
```

Замените содержимое `apps/api/src/worker/cleanup.service.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import { removeOldChannelEvents } from '../conversations/channel-event-retention.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { loginAttempts, managers, managerSessions } from '../db/schema.js';
import { removeOldSearches } from '../search/search-retention.js';
import { removeOldSupplierErrors } from '../suppliers/supplier-error-retention.js';

export interface CleanupResult {
  loginAttempts: number;
  sessions: number;
  /** Searches older than 30 days removed, and their offers. */
  searches: number;
  offers: number;
  /** Failed requests to suppliers older than 30 days removed. */
  supplierErrors: number;
  /** Events of the channels received more than 30 days ago removed. */
  channelEvents: number;
}

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates. Then the searches older
 * than 30 days with their offers, in bounded batches (`removeOldSearches`), the failed requests to
 * suppliers older than 30 days (`removeOldSupplierErrors`) and the events of the channels received
 * more than 30 days ago (`removeOldChannelEvents`).
 */
@Injectable()
export class CleanupService {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CleanupService.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<CleanupResult> {
    const attemptsBefore = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const createdBefore = new Date(now.getTime() - SESSION_ABSOLUTE_MS);
    const deletedAttempts = await this.db
      .delete(loginAttempts)
      .where(lt(loginAttempts.createdAt, attemptsBefore));
    const inactiveManagers = this.db
      .select({ id: managers.id })
      .from(managers)
      .where(eq(managers.active, false));
    const deletedSessions = await this.db
      .delete(managerSessions)
      .where(
        or(
          lt(managerSessions.expiresAt, now),
          lt(managerSessions.createdAt, createdBefore),
          sql`${managerSessions.managerId} IN ${inactiveManagers}`,
        ),
      );
    const removedSearches = await removeOldSearches(this.db, now);
    const removedSupplierErrors = await removeOldSupplierErrors(this.db, now);
    const removedChannelEvents = await removeOldChannelEvents(this.db, now);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result: CleanupResult = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
      ...removedSearches,
      supplierErrors: removedSupplierErrors,
      channelEvents: removedChannelEvents,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
```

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
- Новая очередь объявляется в реестре через `defineQueue<Данные>(имя, параметры)`; по умолчанию три повтора с растущей случайной задержкой (5–10 с, 10–20 с, 20–40 с), задача дольше пяти минут отзывается и повторяется, исчерпавшая повторы — копируется в очередь `dead-letter` с именем исходной очереди и ошибкой и хранится там год (`DEAD_LETTER_RETENTION_SECONDS`; в админке — раздел «Ошибки», вкладка «Задачи»: вернуть в работу — `redrive` — или удалить). `policy` и `partition` очереди задаются только при создании: изменить их — значит завести очередь под новым именем. Повторяющиеся задачи — в `APP_SCHEDULES` (cron в UTC); расписание записывает worker при старте.
- Web только ставит задачи: `QueueService.enqueue(очередь, данные, { tx })` — с `tx` задача пишется в той же транзакции, что и данные (откат убирает обе); pg-boss в web не стартует и соединений своих не открывает, поэтому web поднимается и при недоступной базе.
- Worker выполняет задачи: обработчик — `jobHandler(очередь, async (job) => …)` в списке, который возвращает `appJobHandlers()` (`apps/api/src/worker/worker.module.ts`); исключение из обработчика проваливает попытку. Задача дольше `expireInSeconds` проваливается и повторяется, пока обработчик может ещё работать: долгая работа проверяет `job.signal` и прекращается. В журнале — `job completed` / `job failed` с очередью, идентификатором задачи и номером попытки, данные задачи в журнал не пишутся. Строку `job failed` пишет только исключение из обработчика (последняя такая неудача — уровнем error); попытка, которую pg-boss провалил сам (по `expireInSeconds` или при остановке worker), получает `job failed`, только если обработчик после отмены `job.signal` бросил исключение; если он вернулся обычным образом, в журнале будет `job completed`, хотя попытка уже провалена. При остановке worker сначала ждёт текущую задачу (до 15 с, `QUEUE_STOP_TIMEOUT_MS`), потом закрывает пул; задача, не успевшая за этот срок, проваливается как попытка (`pg-boss shut down while active`): повторится, если повторы остались, иначе уйдёт в `dead-letter` — поэтому задачи идемпотентны (спецификация, раздел 10).
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут, сессии — истёкшие, старше 90 дней или деактивированных менеджеров — поиски старше 30 дней вместе с их предложениями (раздел «Поиск»), сбои запросов к поставщикам старше 30 дней (раздел «Ошибки») и события каналов, полученные больше 30 дней назад (раздел «Диалоги»).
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
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Группа «WhatsApp»: разрешённые номера (`whatsapp.allowedNumbers`) — до 20 номеров в международном формате, хранятся цифрами без `+` (`996555123456`; `PhoneNumberSchema` и `normalizePhoneNumber` в `packages/contracts/src/phone-numbers.ts`), каждый один раз; по умолчанию список пуст (раздел «Диалоги»). В форме админки номера вводятся по одному в строке, с `+`, пробелами, скобками и дефисами; повтор убирается, строка, которая не номер, называется по её номеру. Остальные группы спецификации (AI, темп ответа, сторож и другие) добавят их части и этапы.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей.

## Ошибки

- Раздел «Ошибки» админки — только для `admin`: вкладка «Поставщики» (сбои запросов к поставщикам) и вкладка «Задачи» (задачи в очереди `dead-letter`). Сбои доставки сообщений и инструментов AI добавят этапы 3–4 — своими списками рядом. Страница грузится при первом открытии, как остальные разделы (`lazySection`, раздел «Админка»).
- Сбои запросов к поставщикам — таблица `supplier_errors` (миграция `0011_supplier_errors`): поставщик, метод SAMO, код ошибки из общего набора (кроме `no_results` — это пустой ответ, а не сбой), номер ошибки SAMO, HTTP-статус, короткое пояснение транспорта без токена (`SupplierError.detail`), длительность и время. Самого запроса, его параметров и тела ответа в ней нет; управляющие символы пояснения заменяются пробелами. Не пишутся: `no_results`, вызов, отменённый вызывающим, вызов, который так и не ушёл к поставщику, и `timeout` с пометкой `busy` (время вышло в нашей очереди за свободным местом, в том числе у вызова, отправленного после ожидания, — это не сбой поставщика). Пишет `SupplierErrorLog` (`apps/api/src/suppliers/`, в web и в worker): запрос не ждёт записи — сбой кладётся в память и пишется пачкой (до 200 строк одним запросом, одна запись за раз) через секунду или сразу, когда пачка полна; оставшееся записывается при остановке процесса (ожидание — до 5 с). Если база медленная или недоступна, в памяти ждут до 2 000 сбоев, а пачка, которую база не приняла, отбрасывается: запросы к поставщикам идут как раньше, а о непопавших в журнал (в том числе пришедших после остановки журнала, пока worker дорабатывает задачу) — одна строка `supplier failures not recorded` (warn, число `lost`) не чаще раза в минуту и при остановке; строка `supplier request failed` каждого сбоя остаётся в журнале процесса. Хранятся 30 дней: `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск.
- Задачи в `dead-letter` читаются прямо из таблицы pg-boss (`DeadLetterJobs`, `apps/api/src/queue/dead-letter-jobs.ts`): очередь, откуда задача пришла, время сбоя, число попыток, ошибка последней попытки (`name` и `message`, без стека) и данные — только ключи верхнего уровня (до 10) и значения, которые являются id (id поставщика показывается его названием); остальные значения могут быть персональными и из базы не читаются. «Перезапустить» — `redrive` pg-boss: задача встаёт в свою очередь новой задачей; повторный вызов ничего не делает (`gone`). Если в очереди уже есть задача, которая может быть только одна (синхронизация того же поставщика), перезапуска нет (`conflict`): задача остаётся с пометкой, её можно перезапустить позже, а нетронутую pg-boss удаляет через 7 дней; очереди, которой больше нет, — `unroutable`. «Удалить» удаляет задачу совсем. Оба действия — после подтверждения; в журнале процесса — строки `dead-letter job redriven` и `dead-letter job deleted` с id задачи, очередью, исходом и id администратора.
- API — только для `admin`, с проверкой `Origin` и сессии: `GET /api/errors/summary` (по каждому поставщику — сбоев за сутки без `narrow_range`, его поиск сужает сам, и последний сбой; задач в `dead-letter` всего и по очередям), `GET /api/errors/suppliers?supplierId=&code=&before=&limit=` и `GET /api/errors/jobs?source=&before=&limit=` (новые первыми, по 50, до 200; `before` — `nextBefore` предыдущей страницы: время последней записи в микросекундах и её id), `POST /api/errors/jobs/:id/redrive` → 200 `{ outcome: 'redriven' | 'conflict' | 'unroutable' | 'gone' }`, `DELETE /api/errors/jobs/:id` → 200 `{ deleted }`; id не в формате UUID — 400. Контракты — `packages/contracts/src/error-log.ts`.
- Тексты кодов ошибок поставщиков (короткое название и что делать) — `errorLog.codes` в `apps/admin/src/i18n/ru.ts`. Раздел «Поставщики» (исход синхронизации каталога, `suppliers.outcomes`) и поиск (`search.errorKinds`) называют те же коды своими короткими текстами.

## Диалоги

- Клиенты, диалоги и сообщения (этап 3, часть 1; миграции `0012_conversations` и `0013_conversations_triggers` — триггеры `updated_at`): `customers` (имя, номер цифрами, язык, согласие), `customer_identities` (как канал называет клиента: `phone` — номер, `lid` — скрытый идентификатор WhatsApp; одна запись на канал, вид и значение), `conversations` (один диалог на клиента и канал; режим `ai` или `human`, `open` или `closed`, `preexisting`, ответственный менеджер, время последнего сообщения и последнего сообщения клиента, счётчик непрочитанного), `messages` (направление, автор, тип, текущий текст и прежние версии в `edit_history`, `edited_at`, `deleted_at`, идентификатор сообщения в канале `external_id` — одно сообщение на канал и идентификатор, статус, причина сбоя, `occurred_at` — время по часам канала), `attachments` (файлы сообщения по порядку; `pending`, пока `media.fetch` не скопирует файл, затем `stored` с ключом хранилища или `failed`) и `channel_events` (события каналов как пришли, одно на канал и идентификатор события; хранятся 30 дней, `cleanup.run` удаляет более старые пачками по 5 000 строк, не больше 20 пачек за запуск). Канал пока один — `whatsapp`; новый канал — миграция, расширяющая проверки (`CHECK`) столбцов `channel`.
- **Разрешённые номера.** На этапе 3 к WAHA подключён личный номер владельца, поэтому платформа имеет дело только с номерами из настройки `whatsapp.allowedNumbers` (раздел «Настройки»); пустой список — не обрабатывается ни один чат. Проверка — `ContactAllowList` (`apps/api/src/conversations/contact-allow-list.ts`): контакт WhatsApp допускается, только если среди его идентификаторов есть номер из списка; LID без номера не допускается. Список читается через `SettingsService`, поэтому изменение действует примерно через минуту; если база не ответила до первого чтения, действует пустой список. Канал проверяет список сам там, где приходит событие, до записи чего-либо (части 2–3 этапа 3: другие чаты, группы, статусы, каналы и рассылки не сохраняются, не попадают в журнал с текстом или номером, не ставятся в очередь и остаются без ответа); `ConversationsStore` проверяет ещё раз и для контакта не из списка ничего не пишет (`refused`).
- `ConversationsStore` (`apps/api/src/conversations/conversations-store.ts`, в web и в worker): `recordInbound` — сообщение клиента: клиент находится по любому известному идентификатору (новые добавляются), диалог создаётся в режиме `ai` (у контакта `preexisting` — `human`), сообщение с файлами пишется один раз (повтор события — `duplicate`, без изменений); новое сообщение открывает закрытый диалог, двигает время диалога только вперёд (события приходят в любом порядке) и прибавляет единицу к непрочитанному. `recordFromPhone` — сообщение, написанное менеджером с телефона: хранится как отправленное менеджером, диалог переходит в `human`, неотправленные ответы AI отменяются (`cancelled`); непрочитанное и время сообщения клиента не меняются; диалог, начатый с телефона, сразу менеджерский. Каждая запись — одна короткая транзакция без внешних вызовов; идентификаторы клиента блокируются (`pg_advisory_xact_lock`), поэтому два первых сообщения нового контакта одновременно дают одного клиента и один диалог.
- `MessageChanges` (`message-changes.ts`): правка — новая версия текста становится текущей, прежняя уходит в `edit_history` со временем замены; та же правка ещё раз ничего не меняет, правка старше действующей (пришла поздно) — `stale`; удаление клиентом ставит `deleted_at`, текст остаётся; статус исходящего только растёт (`queued` → `sent` → `delivered` → `read`), `failed` — только до доставки, с причиной до 300 символов; отменённое и входящее не меняются. Изменение сообщения, которого нет в базе, — `missing`, без записи. Причина сбоя будет видна в разделе «Ошибки», поэтому в ней не должно быть номера телефона и текста клиента.
- `ConversationModes` (`conversation-modes.ts`): `takeOver` (менеджер берёт диалог: `human`, назначен он, неотправленные ответы AI отменяются), `returnToAi` (`ai`, без ответственного), `close` (закрыт и прочитан; следующее сообщение клиента открывает его снова), `markRead`. Каждое действие — одна транзакция, которая блокирует строку диалога своим обновлением; повтор ничего не меняет (`unchanged`), нет диалога — `missing`.

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.{ts,tsx}` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись администратора с выданным паролем (сценарий ещё создаёт через раздел «Менеджеры» учётную запись менеджера и отключает её), адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (всё вместе — свежая база, миграции, администратор, собранный web на порту 3100 и `pnpm e2e` — делает `bash scripts/e2e-smoke.sh`, его же запускает CI). Проверка меняет выданный пароль на новый, поэтому для каждого запуска `pnpm e2e` нужна новая учётная запись из `pnpm create-admin`.

## Backend

- `apps/api/src/main.ts` — процесс web: HTTP API на `http://127.0.0.1:3000/api`. Проверка, что он жив: `GET /api/health`; что готов обслуживать запросы (база доступна): `GET /api/health/ready` — 200 или 503 с одинаковым телом `{ status, database }`.
- `apps/api/src/worker.ts` — процесс worker: порт не открывает; выполняет задачи очереди (см. выше).
- `pnpm dev` запускает оба процесса в режиме разработки (`NODE_ENV=development`) и перезапускает тот из них, чей код изменился. Останавливать только Ctrl-C: сигнал одному лишь `pnpm` оставляет дочерние процессы работать.
- Собранный код без режима разработки: после `pnpm build` — `pnpm --filter @amin/api start` (web) и `pnpm --filter @amin/api start:worker` (worker).
- Настройки берутся из переменных окружения; при `pnpm dev` они читаются из файла `.env` в корне. Список переменных и значения по умолчанию — в `.env.example`. При неверном значении процесс не стартует и пишет, какая переменная неправильная. Если `NODE_ENV` не задан, процесс работает как в production.
- Журнал — JSON-строки в stdout (при `pnpm dev` — в читаемом виде). О запросе пишется только то, что перечислено в `apps/api/src/logging/logger.ts`: идентификатор запроса, метод, путь без строки запроса, адрес клиента, статус, время и несколько заголовков; об ошибке — класс, сообщение, стек и код. Это действует для полей `req`, `res` и `err`; другие объекты (ответы библиотек, настройки запросов) в журнал не передаются. Секреты и персональные данные нельзя передавать в пути URL и добавлять в сообщения журнала и тексты ошибок.
- Тесты: модульные лежат рядом с кодом (`src/**/*.spec.ts`), интеграционные — в `apps/api/test/**/*.int-spec.ts` и поднимают настоящее приложение. Порт открывают только тесты, которым нужно настоящее соединение (остановка сервера, обрыв соединения клиентом).

## Сервер и деплой

- На сервере (Hetzner, Ubuntu 26.04) в `/opt/amin` работает `deploy/compose.yaml`: Caddy — единственный сервис, открытый наружу (HTTPS с сертификатом Let's Encrypt, HTTP только для перенаправления), web и worker из одного образа приложения, миграции отдельным шагом перед ними, PostgreSQL 18.6 с данными в томе `db`. Порт web наружу не открыт. Контейнеры приложения работают с файловой системой только для чтения (кроме `/tmp`), без привилегий Linux; журналы контейнеров ограничены 5 файлами по 10 МБ.
- Caddy (`deploy/caddy/Caddyfile`, образ из `deploy/caddy.Dockerfile` с модулем `caddy-ratelimit`) подставляет свой `X-Request-Id` и свои `X-Forwarded-*` (присланные клиентом не проходят), держит простаивающие соединения к web 60 с (меньше 72 с самого web), ждёт заголовки запроса 10 с и тело 60 с, пока web перезапускается при выкладке — до 30 с повторяет попытку соединения вместо ответа 502, и ограничивает `/api/auth/login` и `/api/auth/password` 30 запросами в минуту с одного адреса — до хеширования пароля; его ответ 429 — в формате ошибки API (`TOO_MANY_ATTEMPTS`).
- Образ приложения (`Dockerfile`) один на все роли: `node dist/main.js` (web, по умолчанию), `node dist/worker.js`, `node dist/migrate.js`, `node dist/create-admin.js`, `node dist/supplier-probe.js` (проверка поставщика, раздел «Поставщики»). Внутри только рабочие зависимости; код принадлежит root, процесс работает от `node` и изменить его не может; `NODE_ENV=production`, `HOST=0.0.0.0`, `ADMIN_DIST_DIR=/app/admin`, `UV_THREADPOOL_SIZE=8`. Пул соединений с базой ждёт ответа на запрос не дольше 20 с и проверяет соединения TCP keep-alive.
- **Первичная настройка** (один раз): скопировать `deploy/setup-server.sh` на сервер и запустить от root с доменом админки (`bash setup-server.sh admin.example.com`). Скрипт ставит Docker и Compose (пакеты Ubuntu; `live-restore` — обновление Docker не останавливает контейнеры), включает автоматические обновления безопасности с перезагрузкой при необходимости в 22:30 UTC (04:30 по Бишкеку) и межсетевой экран (SSH, 80, 443), добавляет swap, создаёт пользователя `deploy` (группа `docker` — то же, что root) и `/opt/amin/.env` со случайным паролем базы, отключает вход по паролю, если у root уже есть SSH-ключ (иначе громко предупреждает). В конце печатает, что внести в GitHub — окружение `production` (Settings → Environments; развёртывание только из `main`): переменную `DEPLOY_HOST`, секреты `DEPLOY_KNOWN_HOSTS` и `DEPLOY_SSH_KEY` (ключ печатается один раз и удаляется с сервера; если вывод потерян до конца, повторный запуск напечатает его снова; если ключ потерян уже после печати — `rm /home/deploy/.ssh/authorized_keys` и запустить скрипт снова, он выдаст новый) — и запись DNS: **только A, без AAAA** (сеть Docker — IPv4: по IPv6 все клиенты были бы для приложения одним адресом, и один мог бы заблокировать вход всем).
- **Выкладка**: каждый push запускает CI — `pnpm check` и `scripts/e2e-smoke.sh` (PostgreSQL в сервис-контейнере, Chrome раннера), сборка обоих образов и запуск образа приложения (миграции, готовность, страница админки). После успешного CI на `main` workflow «Deploy» в задаче `publish` всегда собирает образы этого коммита и публикует их в GitHub Container Registry (`ghcr.io/kubatbek-a/amintravel:<коммит>`, `ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0`); задача `deploy` (окружение `production`, токен только на чтение пакетов) выполняется, только если этот коммит всё ещё последний в `main` (иначе в журнале запуска — замечание «not deployed», поэтому повторный запуск старой выкладки не вернёт старую версию). Она сначала проверяет блокировку выкладки на сервере и, если там ещё идёт выкладка, завершается с ошибкой, ничего не загрузив (код 75 получает запущенный вручную `./deploy.sh`); иначе кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/` и запускает их `deploy.sh` с обоими образами по хешу (`<имя>:<тег>@sha256:…`): на сервер попадают ровно собранные этой задачей образы, даже если тег в реестре потом перезаписан из другой ветки; на сервере образ получает свой обычный тег, и `.env`, очистка и ручной откат работают с тегами. Вход в реестр — во временную папку настроек Docker, которая удаляется при любом исходе. Пока `DEPLOY_HOST` не задан, «Deploy» только публикует образы. Первая выкладка после настройки сервера, когда в `main` нечего пушить: Actions → Deploy → последний запуск → Re-run all jobs (выкладывает, если его коммит всё ещё последний в `main`). Выкладку, прерванную ночной перезагрузкой (22:30 UTC), — так же перезапустить. Если сервер получает от реестра `denied`: на GitHub в настройках пакета (Package settings → Manage Actions access) добавить репозиторий с правом Read.
- **`deploy.sh`**: одна выкладка за раз (вторая получает код 75); обрыв SSH её не прерывает (журнал — `/opt/amin/deploy.log`); принимает новые файлы, сохранив прежние в `previous/`; проверяет Caddyfile; скачивает недостающие образы (заданный по хешу — именно по хешу); сохраняет копию базы в `backups/` (7 последних, `pg_dump --format=custom`; отказ, если на диске нет места на две); применяет миграции; запускает новые web и worker рядом с работающими в тех же условиях, что и стек (файловая система только для чтения, без привилегий Linux, с `AMIN_RELEASE_CHECK=1`), и ждёт, пока оба станут здоровыми — сломанный релиз отклоняется на этом шаге (остановившийся — сразу), его файлы возвращаются прежними, работающий релиз не затронут; переключает web и worker и, если они не стали здоровыми, возвращает прежний образ и файлы; записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пересоздаёт Caddy, если изменились его образ или Caddyfile. Пробный worker с `AMIN_RELEASE_CHECK=1` запускает очередь и регистрирует свой экземпляр (`amin-worker-release-check`), но задач не берёт, расписаний не пишет и задач по ним не создаёт (строка журнала `release check: no jobs taken and no schedules written`): работу во время проверки делает работающий релиз. Ручной откат (`deploy.sh` с образом релиза до части 2 этапа 2): его пробный worker о флаге не знает и во время проверки работает как обычный — берёт задачи и пишет свои расписания. Сервис `db` выкладка не пересоздаёт: его изменения применяются вручную (`docker compose up -d db` в окно обслуживания).
- **Миграции только добавляют**: новая колонка, таблица, индекс. Удаление или переименование — в два релиза (сначала код перестаёт пользоваться старым, затем отдельный релиз его удаляет): так прежний релиз работает на новой схеме, и отклонённый или откатанный релиз не требует отката базы. Миграция остаётся транзакционной (раздел «База данных»). Если выкладка отклонена на шаге миграций, причина — в выводе `migrate` в `deploy.log` (чаще всего — случай с отметкой времени журнала из раздела «База данных»); база при этом не изменена.
- **Вручную**: оператор входит на сервер как root и выполняет команды в `/opt/amin` от пользователя `deploy` (`cd /opt/amin && sudo -u deploy …`), иначе в `backups/` и `previous/` остаются файлы root. Журналы — `sudo -u deploy docker compose logs -f web worker`; первый администратор — `sudo -u deploy docker compose run --rm --no-deps migrate node dist/create-admin.js --email <почта> --name "<имя>"`; откат на прежний образ — `sudo -u deploy ./deploy.sh <образ>`, где прежний образ — второй в `docker image ls ghcr.io/kubatbek-a/amintravel` или образ из предпоследней строки `done:` в `deploy.log` (на сервере хранятся только текущий и прежний образы; к более старой версии — `git revert` в `main`, и новый коммит выкладывается обычным порядком, или вход в реестр с токеном только на чтение пакетов и `./deploy.sh <образ>`); журнал выкладок — `deploy.log` (последние 5000 строк). Код выхода 3 — новая версия работает, но Caddy не поднялся с новой конфигурацией (причина — в журнале): вернуть прежнюю — `sudo -u deploy cp previous/caddy_Caddyfile caddy/Caddyfile`, вписать в `.env` прежний `CADDY_IMAGE` и выполнить `sudo -u deploy docker compose up -d --no-deps caddy`. Восстановление копии базы: сначала сохранить текущую базу (`sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'`) — иначе всё, что изменилось после копии, пропадёт без возврата; затем `sudo -u deploy docker compose stop web worker`, база пересоздаётся пустой (`sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE amin WITH (FORCE)' -c 'CREATE DATABASE amin'`) и копия загружается в неё (`sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d amin --exit-on-error < backups/<файл>.dump'`); затем миграции работающего образа — `sudo -u deploy docker compose run --rm --no-deps migrate` (копия снята до миграций той выкладки, что работает сейчас: без этого шага её код работал бы на прежней схеме и без её очередей), и только потом `sudo -u deploy docker compose start web worker`. Восстановление поверх существующей базы (`--clean`) не годится — оно спотыкается о секционированные таблицы pg-boss. Копии в `backups/` лежат на том же диске, что и база, — это защита от неудачной выкладки, а не резервное копирование (ежедневные копии во внешнее хранилище — этап 2).
- **Локальная проверка стека** без сервера: `docker build -t amin:local .`, `docker build -t amin-caddy:local -f deploy/caddy.Dockerfile deploy`, затем `docker compose -p amin-local --env-file <файл> -f deploy/compose.yaml up -d --wait` с файлом окружения `DOMAIN=localhost`, `POSTGRES_PASSWORD=<буквы и цифры>`, `APP_IMAGE=amin:local`, `CADDY_IMAGE=amin-caddy:local`, `HTTP_PORT=8080`, `HTTPS_PORT=8443`: админка открывается на https://localhost:8443 с тестовым сертификатом Caddy (для `pnpm e2e` — `E2E_IGNORE_HTTPS_ERRORS=1`). Имя проекта `amin-local`, чтобы не задеть базу разработки (проект `amin`). Проверять собранную админку локально — в Chrome: Safari по директиве CSP `upgrade-insecure-requests` переводит загрузки с `http://localhost` на HTTPS.

## Секреты

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  118 passed (118)` и `Tests  1693 passed (1693)`.

- [ ] **Step 5: Прогнать все проверки и проверку в браузере**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  118 passed (118)` и `Tests  1693 passed (1693)`.

Собранный сервер в настоящем браузере (нужен Google Chrome и запущенная база, `pnpm db:up`): сборка с новыми страницами поднимается и вход работает. Поле номеров в разделе «Настройки» проверяют тесты `settings-page.spec.tsx`; браузерный сценарий раздела «Настройки» — часть 6.

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; строки `migrate: "applied":14`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 3 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test README.md
git commit -m "feat(conversations): channel events older than 30 days go with the cleanup; docs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
