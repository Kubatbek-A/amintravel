# Этап 6, часть 5. «Отвечать всем»: правило контактов вместо списка разрешённых номеров, исключения, `preexisting` нового контакта, LID без номера, сверка и «Обновить все» по диалогам, тишина сторожа в рабочие часы, «Отвязать и стереть данные WAHA», образы Caddy — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `6489997`** (часть 4 слита и выложена: миграция `0038_storage_privacy`, «Удалить данные клиента», `/privacy`; до части — `Tests  3330` (`3329 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`), `Test Files  346`; 39 миграций, последняя `0038_storage_privacy`). Рабочая ветка `stage-6-part-5` (worktree `$S/s6p5-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграции нет** (номер `0039` не занимается).

**Goal:** К подключению рабочего номера (часть 6) у платформы есть режим «Отвечать всем»: все личные чаты номера, кроме списка исключений, принимаются, хранятся и получают ответ AI; клиент, писавший на номер до подключения, уходит менеджеру; клиент, известный только по скрытому идентификатору WhatsApp (LID), тоже получает ответ; сверка, профили, счёт потерь и «Обновить все» работают на рабочем объёме; сторож не перезапускает сессию из-за ночной тишины; администратор может отвязать номер и стереть копию его данных в WAHA на сервере. **Режим выключен по умолчанию, и на сервере до части 6 ничего не меняется:** при выключенном всё идёт по списку разрешённых номеров ровно как до части — прежние тесты списка проходят без правок смысла. Заодно выкладка перестаёт копить образы Caddy на диске сервера.

**Architecture:** Одно правило контактов — `ContactPolicy` (было `ContactAllowList`, `apps/api/src/conversations/contact-policy.ts`): `ContactRule` = `list` (номера `whatsapp.allowedNumbers`, «Отвечать всем» выключено) или `all` (любой личный контакт, кроме `whatsapp.excludedNumbers`; контакт только с LID — тоже). Прежний интерфейс (`admits`, `listedNumbers`, `listedContacts`) остаётся у всех мест, что его спрашивали (хранение, правки и реакции, ответ, отправка, правка из админки, файлы, расшифровка, описание фото, ход AI, «Диалоги»); места, читавшие список напрямую (webhook, сверка, `whatsapp.contacts`, профили, сторож, потери, «Обновить»), получают правило через `ContactPolicy`, построенный из `SettingsService` (конструкторы и их тесты не меняются). `listedNumbers` — куда может уйти сообщение: номера по правилу или, у клиента только с LID, его чат `<lid>@lid` (шлюз и правка — `chatIdOfAddress`). Webhook (web) читает правило из кеша настроек: исключение — `excluded` (только счётчик), LID, который никто ещё не сопоставил, при «Отвечать всем» принимается. Worker при «Отвечать всем» читает событие через `WhatsAppNewContacts`: номер LID — из `whatsapp_contacts` (LID исключений), из идентификаторов известного клиента или у WAHA (`GET /api/default/lids/<lid>@lid`, ≤ 3 с); исключение — событие удаляется; первое сообщение нового контакта (ни у одного клиента нет его идентификаторов) — один вопрос WAHA о сообщениях до подключения (≤ 3 с; было или WAHA не ответил — диалог создаётся `human`). Ход AI при «Отвечать всем» не ждёт пометок `whatsapp_contacts`: `preexisting` решён до создания диалога. `whatsapp.contacts` при «Отвечать всем» держит в `whatsapp_contacts` только исключения с их LID, профили — клиентов недели; сверка — чаты диалогов за сутки; потери — по всем событиям сообщений за сутки; «Обновить все» — задача `conversation.refresh` на каждый диалог за сутки; тишина сторожа — только в рабочие часы (`workTimeBetween`). «Каналы»: «Отвязать и стереть данные WAHA» — `logout`, забыть момент подключения и LID, `DELETE /api/sessions/default` (слово «стереть», только `admin`). `deploy.sh` удаляет старые образы приложения и Caddy по id (`remove_old_images`), оставляя новый и прежний каждого.

**Tech Stack:** TypeScript 6, NestJS 12 (Fastify), Drizzle ORM 0.45, PostgreSQL 18, pg-boss, React 19 + Mantine (админка), Vitest 5, Playwright (`e2e-smoke.sh`), bash + `shellcheck` (`koalaman/shellcheck:v0.11.0`). Новых зависимостей, переменных окружения и миграций нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 («Настройки», WhatsApp), 8 («WhatsApp — шлюз WAHA»: `preexisting`, LID, исключения, сторож, сверка, сессия в копиях), 17 (вопрос 7). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — раздел 1, 2 («Список разрешённых номеров», «Хранилище WAHA»), 3 («“Отвечать всем”», «Новый контакт: `preexisting`», «LID без номера», «Сверка, профили, “Обновить все”», «Сторож и рабочие часы», «Переход на рабочий номер»), 3г (часть 5), 4 (строка 5), 5 («Переносы из части 2» — `lost_messages`, `whatsapp_unpaired` при отвязке; «из части 3» — «Образы Caddy на сервере»; «из части 4» — стёртый клиент без идентификаторов, хранилище WAHA, номер в списке и `settings_history`), 6, 7 (вопросы 10, 11, 13, 17), 9. Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `6489997` (`contact-allow-list.ts` и 16 мест, что читают список; `waha-intake.ts`, `lid-directory.ts`, `waha-events.ts`, `channel-event-processor.ts`, `channel-gateway.ts`, `waha-gateway.ts`, `waha-client.ts`, `waha-ids.ts`, `whatsapp-contacts.ts`, `whatsapp-contacts-sync.ts`, `whatsapp-profiles.ts`, `whatsapp-reconcile.ts`, `lost-messages.ts`, `conversation-refresh.ts`, `whatsapp-watchdog.ts`, `whatsapp-session-admin.ts`, `channels.controller.ts`, `conversations-store.ts` — `preexisting` у нового диалога, один диалог на клиента и канал; `ai-turns.ts` — пометки `whatsapp_contacts`; `ai-leads.ts` — телефон заявки из идентификаторов; `work-hours.ts`, `ai-run-log.ts` — время Бишкека; `settings.ts` контрактов, `edit-setting-dialog.tsx`, `channels-page.tsx`; `deploy/deploy.sh` — удаление старых образов; тесты этих мест — как образцы); код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к рабочей ветке задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, скрипты — как написаны), коммит на задачу; строки `Tests`, `Test Files` и описания падений ниже — из этого прогона. Отступления прогона — в описании шага «Прогнать все проверки» своей задачи: план исправлен, файлы записаны из плана заново, шаг повторён.

**Решения части** (направление — карта этапа, разделы 3, 5 и 7; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Выключатель | `whatsapp.answerAll` — **выключен по умолчанию**; включает администратор в «Настройки» → WhatsApp после галочки «Понимаю, включить» (выключение — без вопросов: это откат); как любая настройка — только `admin`, в `settings_history` с `actorId`. Изменение `answerAll`, `excludedNumbers` или `allowedNumbers` ставит `whatsapp.contacts` (LID исключений — сразу) | задача 1 |
| Исключения | `whatsapp.excludedNumbers` — до 200 номеров формата `allowedNumbers`; при включении пусты (вопрос 10 раздела 7). Чат исключения **не хранится вовсе**: webhook отбрасывает его по номеру и по LID, который `whatsapp.contacts` узнал заранее (`excluded` — только счётчик); если LID узнан только worker при чтении (номер внесён в исключения минуту назад), событие удаляется из `channel_events`, ничего не пишется. Группы, статусы, каналы, рассылки и свой чат — отбрасываются всегда | задачи 1, 3, 4 |
| Одно правило | `ContactPolicy.rule` — `list` или `all`; `answerAll` действует, только когда сохранён как `true` (заглушки настроек прежних тестов отвечают на любой ключ списком — для них это список, как раньше). Контакт без идентификаторов не допускается ни одним правилом: стёртый клиент части 4 обезврежен и при «Отвечать всем» (перенос части 4) | задача 2 |
| `preexisting` | Ленивая проверка вместо загрузки списка чатов (правка §8): по первому сообщению нового контакта — ни у одного клиента нет его номера или LID — WAHA спрашивается один раз, было ли сообщение в его чатах (`<номер>@c.us`, `<lid>@lid`) до момента подключения (`hasMessageBefore`, ≤ 3 с на все вопросы). Было — диалог создаётся `human` (`conversations.preexisting`); **WAHA не ответил или не настроен — тоже `human`** (вопрос 11; менеджер может включить AI вручную). История до подключения отбрасывается раньше вопроса. Пометка — у диалога: он один на клиента и канал, поэтому миграция не нужна, и `whatsapp_contacts` не получает номеров клиентов | задача 4 |
| LID без номера | webhook при «Отвечать всем» принимает LID, которого никто не сопоставил; worker берёт номер из `whatsapp_contacts`, из идентификаторов известного клиента, иначе (для сообщения) у WAHA — `GET /api/default/lids/<lid>@lid` (≤ 3 с). Не определился (или WAHA не ответил) — клиент только с LID: сообщение хранится, AI отвечает и «печатает» в чат `<lid>@lid`. **Заявка такого клиента — без телефона** (`create_lead` не меняется: телефон — канала, никогда не модели; менеджер отвечает в том же чате WhatsApp из «Диалогов» или с телефона) — решение автора по карте; AI не спрашивает телефон отдельно | задачи 2, 3, 4 |
| Ход AI | при «Отвечать всем» не ждёт пометок `whatsapp_contacts` (`unchecked`): `preexisting` решён до создания диалога; адрес «печатает…» — по правилу (номер или чат LID); номер, внесённый в исключения после начала диалога, — `not_listed` | задача 2 |
| `whatsapp.contacts` | при «Отвечать всем» в `whatsapp_contacts` — только исключения и их LID (`preexisting` не спрашивается: исключению не отвечают), номера списка забываются; профили — клиентов с сообщением за 7 дней (`refreshRecent`, по номеру, не исключений, не больше 3 за запуск, как раньше). Номер клиента в `whatsapp_contacts` не попадает — после «Удалить данные клиента» он остаётся только в WAHA (перенос части 4) | задача 5 |
| Сверка | при «Отвечать всем» — чаты диалогов с сообщением за последние сутки (номер и LID клиента; только LID — его LID), до 30 клиентов за запуск (время вышло — остальные в следующий прогон, окно не двигается), не исключений; не список чатов аккаунта: потерянное сообщение контакта без диалога сверка не найдёт (карта: так и задумано). «Обновить» одного диалога — `reconcileContact` (в том числе только LID) | задача 5 |
| Потери | при «Отвечать всем» — по всем сохранённым событиям сообщений за сутки (все они — чаты, которые платформа принимает; исключения не хранятся). Отступление от карты («по диалогам за сутки»): счёт по всем событиям видит и потерю первого сообщения нового контакта; запрос — по индексу `channel_events_received_at_idx` | задача 5 |
| «Обновить все» | при «Отвечать всем» — задача `conversation.refresh` на каждый диалог с сообщением за сутки (до 50, ключ — id диалога, как у «Обновить» одного; идут друг за другом), итог — число поставленных задач | задача 5 |
| Тишина сторожа | при «Отвечать всем» `watchdog.silenceMinutes` считает только время внутри `business.workHours` (`workTimeBetween`, Бишкек UTC+6); при выключенном — подряд, как раньше. Значение (120 на рабочем номере) ставит координатор в части 6; сейчас 0 | задача 6 |
| «Отвязать и стереть данные WAHA» | `POST /api/channels/whatsapp/erase` `{ "confirm": "стереть" }`, только `admin` (`underAdminAccessLock`): `logout` (отказ 4xx не мешает), платформа забывает момент подключения и LID, затем `DELETE /api/sessions/default` — сессия с хранилищем WAHA на сервере (сообщения, чаты, контакты номера). WAHA не ответил на отвязку — ничего не стирается. Тревога `whatsapp_unpaired` открывается (в базе есть сообщения WhatsApp) и закрывается после привязки по QR — так и задумано (перенос части 2). На телефоне всё остаётся, диалоги админки не трогаются. Решение I-1 этапа 3 — пересмотрено: на рабочем номере хранилище WAHA остаётся как есть (нужно для файлов, `preexisting`, сверки и имён), стирание — кнопкой по слову владельца (вопрос 13) | задача 7 |
| Образы Caddy | `deploy.sh` запоминает id образа Caddy, служившего до выкладки (тег один на все сборки — новый образ забирает его), и после переключения удаляет образы приложения и Caddy по одному списку id (`remove_old_images`), оставляя новый и прежний каждого; не `prune`. Первая выкладка уберёт ~45 накопленных образов Caddy | задача 8 |
| Номер в списке и `settings_history` | при «Отвечать всем» список разрешённых номеров не читается и номеров клиентов не хранит. Номера, внесённые в него на личном номере, остаются в настройке и её истории (данные администратора) — **вопрос владельцу** (раздел 7 карты, по умолчанию — список очищает координатор в части 6 перед «Отвечать всем», историю настроек не трогает) | задача 9 |

**Часть готова, когда** задачи 1–9 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, `pnpm build && bash scripts/e2e-smoke.sh` — код 0, `check-files.mjs` — 0 расхождений. **Выкладка:** миграций нет; web и worker пересоздаются выкладкой; «Отвечать всем» выключено — на личном номере всё идёт по списку разрешённых номеров, как до части. **После выкладки** — координатор (задача 10, только числа).

## Global Constraints

Правила этапов 1–5 и частей 1–4 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Часть не даёт модели ни новых инструментов, ни данных: телефон заявки — по-прежнему только канала.
2. **Личные данные:** в журнал процесса, в счётчики отбросов, в ответы ошибок и в выводы шагов координатора — только id, коды, «да/нет» и числа; ни номеров, ни LID, ни имён, ни текстов. Тесты журнала нового контакта, стирания данных WAHA и отбросов проверяют отсутствие номера.
3. **Поведение до части 6 не меняется:** `whatsapp.answerAll` — `false`; при нём каждое место идёт по списку разрешённых номеров ровно как до части (прежние тесты списка не меняются по смыслу: в них переименован только класс `ContactAllowList` → `ContactPolicy` и путь файла).
4. **Необратимое — только по слову владельца:** включение «Отвечать всем» на рабочем номере и стирание данных WAHA — решения части 6; код здесь выключен или за подтверждением словом.
5. **Тесты** не ходят во внешний мир: WAHA — подделка (функции клиента или `FakeWahaServer`), реестр образов — одноразовый контейнер только в локальной проверке задачи 8.

## Review Focus

1. **Выключено — как раньше** (задачи 2–6): каждое из 16 мест при `answerAll = false` даёт то же, что `ContactAllowList`; заглушки настроек прежних тестов; число чтений настроек в webhook не растёт (кеш).
2. **Исключения** (задачи 3, 4): чат исключения не хранится ни при каком пути (номер, известный LID, LID, узнанный worker, квитанция, правка, реакция, сверка); группы — никогда.
3. **Новый контакт** (задача 4): WAHA спрашивается один раз и только о новом контакте, не дольше 3 с; нет ответа — `human`; история — до вопроса; в журнале нет номера.
4. **LID без номера** (задачи 2, 4): сообщение хранится, ответ и «печатает» — в чат LID, правка из админки — туда же, заявка без телефона.
5. **Рабочий объём** (задача 5): сверка, профили, «Обновить все» — пачками с пределами; `whatsapp_contacts` — только исключения.
6. **Стирание данных WAHA** (задача 7): только `admin` и слово на сервере; порядок отвязка → забыть → удалить; отказ 4xx и 5xx.
7. **Выкладка** (задача 8): у приложения остаются те же образы, что раньше; у Caddy — новый и служивший; образ, который использует контейнер, не роняет выкладку; `shellcheck`.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` этого прогона). До части — `Tests  3330` (`3329 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`), `Test Files  346`:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3339 passed (3339)`, `Test Files  347 passed (347)` |
| 2 | `Tests  3354` (`3353 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `59 passed`), `Test Files  350` |
| 3 | `Tests  3371 passed (3371)`, `Test Files  352 passed (352)` |
| 4 | `Tests  3382 passed (3382)`, `Test Files  353 passed (353)` |
| 5 | `Tests  3389` (`3388 passed`, `1 failed` — то же ложное, отдельно `59 passed`), `Test Files  354` |
| 6 | `Tests  3396` (`3395 passed`, `1 failed` — ложное `waha-pipeline.int-spec.ts`, отдельно `4 passed`; после проверки фильтр теста дополнен запросами профилей — шаг 1a задачи 9), `Test Files  356` |
| 7 | `Tests  3409` (`3408 passed`, `1 failed` — ложное `samo-prices.spec.ts`, отдельно `59 passed`), `Test Files  359`; `e2e-smoke.sh` — `4 passed`; основной файл админки 132 155 → 132 750 байт (`gzip -9`, +595 Б) |
| 8 | `Tests  3414 passed (3414)`, `Test Files  360 passed (360)`; `shellcheck` — без замечаний; локально на Docker — `images before: 3, after: 2` |
| 9 | `Tests  3414 passed (3414)`, `Test Files  360`; документы; `pnpm build` отдельно — код 0; `check-files.mjs` — `16 files, 0 problem(s)` |

---
### Task 1: Настройки «Отвечать всем» и «Исключения» — выключено по умолчанию, включение с подтверждением

Две настройки группы «WhatsApp»: `whatsapp.answerAll` (выключатель, по умолчанию выключен) и `whatsapp.excludedNumbers` (список номеров формата `allowedNumbers`, до 200, по умолчанию пуст). Пока выключатель выключен, исключения не читаются и всё работает по списку разрешённых номеров — как до части. Включение в админке просит подтверждения галочкой (предупреждение о том, что AI начнёт отвечать всем); выключение — без вопросов (это откат). Изменение любой из трёх настроек правила (`allowedNumbers`, `answerAll`, `excludedNumbers`) ставит задачу `whatsapp.contacts`, как сейчас изменение списка: LID номеров-исключений узнаются сразу (задача 5).

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/api/src/settings/settings-admin.service.ts`, `apps/api/test/settings-api.int-spec.ts` — правка скриптом
- Test: `apps/admin/src/settings/setting-answer-all.spec.tsx` (новый); `packages/contracts/src/settings.spec.ts`, `apps/api/test/settings-api.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `EXCLUDED_NUMBERS_MAX = 200`; ключи `'whatsapp.answerAll'` (`boolean`, `false`) и `'whatsapp.excludedNumbers'` (`readonly string[]`, `[]`); `CONTACT_RULE_KEYS` (`settings-admin.service.ts`) — ключи, изменение которых ставит `whatsapp.contacts`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом или заменяет, должны быть такими, как в `6489997`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
cfe01ac9591b6c13cd34ccbd72ff79e0ad4abb3e packages/contracts/src/settings.ts
78f25680f7ee35ec75ea43b6cc1349dc5361eb21 packages/contracts/src/settings.spec.ts
bb83ff54c486ca48029046139763f6ef0507629d apps/admin/src/i18n/ru.ts
2d2b45799c53bc9c87065c0d9e32cf0d5f92efa9 apps/admin/src/settings/edit-setting-dialog.tsx
bc7c01fe36769598936a3d8c5c75c550e9d0c795 apps/api/src/settings/settings-admin.service.ts
3ae7776e0ca95482823d7ea6a2e5ac809b0f5319 apps/api/test/settings-api.int-spec.ts
432fc40cdc2902633bc582a89cf49c2df00c263f apps/api/src/conversations/contact-allow-list.ts
b2ec34eba3148643165050adde84eeff96a5a96d apps/api/src/conversations/contact-allow-list.spec.ts
36d51a7a127a27c0cf49221dbcba1c6bbdfd023f apps/api/src/ai/ai-turns.ts
13eb62919e65ef90efa9f1e4a31e136c27be7631 apps/api/src/channels/whatsapp/waha-ids.ts
158a9749c4e8211dfbbb0e1b03cb76dfdd54ba7b apps/api/src/channels/whatsapp/waha-gateway.ts
80003d5bfc211ed7f936c1dbc7c3493d86c6b0d7 apps/api/src/channels/message-edits.ts
5764b39dcd8f1fc97cfedbce4642f6292c112962 apps/api/src/channels/channel-gateway.ts
23b33562730d0a57f64562b82bdfb2960cd9244f apps/api/src/channels/channel-intake.ts
804fc9bfcc01de696fd146d73450699fb0c800cb apps/api/src/channels/whatsapp/waha-intake.ts
d3c312e9b61a9b16c4296672fb57aadfdc5295d3 apps/api/src/channels/whatsapp/waha-client.ts
7519f559cf82b8205a5994524bd7da13cdb35507 apps/api/src/channels/whatsapp/waha-events.ts
a949a70e534417891482103fae21837212487647 apps/api/src/channels/channel-event-processor.ts
42b0b04843a2fb1684fb9344ec133e731ff851a3 apps/api/src/channels/channels-worker.module.ts
c021a14f724547565c5eb7912bf2573ce6cde5f2 apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts
9e746f7990e26533ed79909a5554998bedaa3a47 apps/api/src/channels/whatsapp/whatsapp-profiles.ts
bed35ad2592160d8a2d629515083288077ee0734 apps/api/src/channels/whatsapp/whatsapp-reconcile.ts
c0c7278517dde8affc3ba0bf2d4648eb2b9c6396 apps/api/src/channels/whatsapp/lost-messages.ts
adcbbef7b57276cd0c7aaaafc460333205603a0e apps/api/src/channels/whatsapp/conversation-refresh.ts
cbb6d209dbf6ef68eb57a7e65a7e9f34be908ec6 apps/api/src/ai/work-hours.ts
f199550060e237dd92ee06aaeb46b1ca04cdac2a apps/api/src/channels/whatsapp/whatsapp-watchdog.ts
7b7634109d409b975a5b83fb7bae707722c38859 packages/contracts/src/channels.ts
aef2c3e4a94b8ba2e9d412babf6efb3ddc6c29d3 apps/api/src/channels/whatsapp/whatsapp-session-admin.ts
9427fe148826e0c617dd3e5b994d9ef80039b634 apps/api/src/channels/channels.controller.ts
42fce7d4abe907c03cff81287b407c4b9d3bc2c7 apps/admin/src/api/channels.ts
050f0546c85d96065d223cb487f052bddc76c2a7 apps/admin/src/channels/use-whatsapp.ts
71a40c1b07aec7014a0ce8b9850d0e30139411ef apps/admin/src/pages/channels-page.tsx
f60d26b320d6dcdbb0c1952c229160b888b2f54a deploy/deploy.sh
7503112ff3590951d01219bb9fcfed969f3c11cc README.md
ce1a5a665867101b8e1ea325734beee8c8b6ed8b docs/superpowers/specs/2026-10-05-travel-platform-design.md
57caf426399ba903fd8e857d4e4c45b7d08fab41 docs/superpowers/plans/2026-10-16-stage-6/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/admin/src/settings/setting-answer-all.spec.tsx`:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** Every setting at its default, but those of `values`. */
function listWith(values: Partial<Record<string, unknown>> = {}) {
  return {
    settings: SETTING_KEYS.map((key): SettingView => {
      const value = key in values ? values[key] : SETTINGS[key].default;
      return {
        key,
        group: SETTINGS[key].group,
        value,
        default: SETTINGS[key].default,
        overridden: key in values,
        storedValueIgnored: false,
        input: SETTINGS[key].input,
        updatedAt: null,
        updatedBy: null,
      };
    }),
  };
}

/** The settings page with `list`, and the row of «Отвечать всем» opened for a change. */
async function openAnswerAll(list: ReturnType<typeof listWith>) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: list });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  api.on('PUT', '/settings/whatsapp.answerAll', {
    status: 200,
    body: {
      setting: list.settings.find((setting) => setting.key === 'whatsapp.answerAll'),
      changed: true,
    },
  });
  const { user } = renderApp('/settings');
  const table = await screen.findByRole('table', { name: 'WhatsApp' });
  const row = within(table).getByRole('row', { name: /^Отвечать всем/ });
  expect(
    within(table).getByRole('row', { name: /^Исключения «Отвечать всем»/ }),
  ).toBeInTheDocument();
  await user.click(within(row).getByRole('button', { name: 'Изменить' }));
  const dialog = await screen.findByRole('dialog', { name: 'Отвечать всем' });
  return { api, user, dialog };
}

const puts = (api: ReturnType<typeof mockFetch>) =>
  api.calls().filter((call) => call.route === 'PUT /api/settings/whatsapp.answerAll');

/** «Отвечать всем» (stage 6, part 5): switched on only after the administrator confirms it. */
describe('the switch «Отвечать всем»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is off by default, and its exceptions are empty and take up to 200 numbers', () => {
    expect(SETTINGS['whatsapp.answerAll'].default).toBe(false);
    expect(SETTINGS['whatsapp.excludedNumbers'].default).toEqual([]);
    expect(SETTINGS['whatsapp.excludedNumbers'].input).toEqual({ kind: 'phones', maxItems: 200 });
  });

  it('asks to confirm before it is switched on, and sends it on once confirmed', async () => {
    const { api, user, dialog } = await openAnswerAll(listWith());

    await user.click(within(dialog).getByRole('switch', { name: 'Отвечать всем' }));
    expect(within(dialog).getByText(/AI начнёт отвечать всем/)).toBeInTheDocument();
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(puts(api)).toHaveLength(0);

    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Понимаю, включить «Отвечать всем»' }),
    );
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toEqual({ value: true });
  });

  it('switches it off without a question: that is the way back', async () => {
    const { api, user, dialog } = await openAnswerAll(listWith({ 'whatsapp.answerAll': true }));

    await user.click(within(dialog).getByRole('switch', { name: 'Отвечать всем' }));
    expect(within(dialog).queryByText(/AI начнёт отвечать всем/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toEqual({ value: false });
  });
});
```

Затем тесты контрактов и API — правкой скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/settings.spec.ts', [
    (
        """import {
  ALLOWED_NUMBERS_MAX,
""",
        """import {
  ALLOWED_NUMBERS_MAX,
  EXCLUDED_NUMBERS_MAX,
""",
    ),
    (
        """      'whatsapp.allowedNumbers': [],
      'whatsapp.maxReplyAgeMinutes': 30,
""",
        """      'whatsapp.allowedNumbers': [],
      'whatsapp.answerAll': false,
      'whatsapp.excludedNumbers': [],
      'whatsapp.maxReplyAgeMinutes': 30,
""",
    ),
    (
        """      'whatsapp.allowedNumbers': { kind: 'phones', maxItems: 20 },
      'whatsapp.maxReplyAgeMinutes': { kind: 'integer', min: 1, max: 1440, unit: 'minutes' },
""",
        """      'whatsapp.allowedNumbers': { kind: 'phones', maxItems: 20 },
      'whatsapp.answerAll': { kind: 'switch' },
      'whatsapp.excludedNumbers': { kind: 'phones', maxItems: 200 },
      'whatsapp.maxReplyAgeMinutes': { kind: 'integer', min: 1, max: 1440, unit: 'minutes' },
""",
    ),
    (
        """  it.each([
    ['a number with its plus sign', ['+996555123456']],
""",
        """  it('takes the exceptions of «Отвечать всем» in the same form, up to two hundred', () => {
    const { schema, input } = SETTINGS['whatsapp.excludedNumbers'];
    const numbers = (count: number) =>
      Array.from({ length: count }, (_, i) => `99655500${String(i).padStart(4, '0')}`);

    expect(input).toEqual({ kind: 'phones', maxItems: EXCLUDED_NUMBERS_MAX });
    expect(EXCLUDED_NUMBERS_MAX).toBe(200);
    expect(schema.safeParse(numbers(EXCLUDED_NUMBERS_MAX)).success).toBe(true);
    expect(schema.safeParse(numbers(EXCLUDED_NUMBERS_MAX + 1)).success).toBe(false);
    expect(schema.safeParse(['+996555123456']).success).toBe(false);
    expect(schema.safeParse(['996555123456', '996555123456']).success).toBe(false);
    expect(Object.isFrozen(SETTINGS['whatsapp.excludedNumbers'].default)).toBe(true);
    expect(SETTINGS['whatsapp.answerAll'].schema.safeParse('on').success).toBe(false);
  });

  it.each([
    ['a number with its plus sign', ['+996555123456']],
""",
    ),
])
edit('apps/api/test/settings-api.int-spec.ts', [
    (
        """      // One job waits at a time, however many changes come.
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });
""",
        """      // One job waits at a time, however many changes come.
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });

    it('asks it too when «Отвечать всем» or its exceptions change (stage 6, part 5)', async () => {
      const contactJobs = async () =>
        (
          await db.execute<{ count: number }>(
            sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'whatsapp.contacts' AND state = 'created'`,
          )
        ).rows[0]!.count;
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);

      await put('whatsapp.excludedNumbers', ['996555000003']);
      expect(await contactJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
      await put('whatsapp.answerAll', true);
      expect(await contactJobs()).toBe(1);
      await put('whatsapp.answerAll', false);
      await put('whatsapp.excludedNumbers', []);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'whatsapp.contacts'`);
    });
""",
    ),
])
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/settings/setting-answer-all.spec.tsx packages/contracts/src/settings.spec.ts apps/api/test/settings-api.int-spec.ts`

Expected: FAIL — `Test Files  3 failed (3)`, `Tests  7 failed | 118 passed (125)`: `settings.spec.ts` — `expected { …(36) } to deeply equal { …(38) }` (два теста) и `Cannot destructure property 'schema' of 'SETTINGS.whatsapp.excludedNumbers' as it is undefined`; `setting-answer-all.spec.tsx` — `Cannot read properties of undefined (reading 'default')` и `Unable to find an accessible element with the role "row" and name /^Отвечать всем/` (два теста); `settings-api.int-spec.ts` — `expected +0 to be 1`.

- [ ] **Step 4: Настройки, тексты, подтверждение, задача `whatsapp.contacts`**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/settings.ts', [
    (
        """export const ALLOWED_NUMBERS_MAX = 20;
""",
        """export const ALLOWED_NUMBERS_MAX = 20;
/**
 * The most numbers the exceptions of «Отвечать всем» take (stage 6, part 5): the agency's staff,
 * partners and family — not an address book.
 */
export const EXCLUDED_NUMBERS_MAX = 200;
""",
    ),
    (
        """  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing). A message from or to any other chat is dropped where it comes in:
   * never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
""",
        """  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing) while «Отвечать всем» is off. A message from or to any other chat is
   * dropped where it comes in: never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
  /**
   * «Отвечать всем» (stage 6, part 5; spec, section 8): on — every person's chat of the number is
   * the platform's but those of `whatsapp.excludedNumbers`, and the allowed numbers are not read;
   * off — only the allowed numbers. Off until the working number is connected (part 6): an
   * administrator switches it on, confirming it in the panel.
   */
  'whatsapp.answerAll': switchSetting('whatsapp', false),
  /**
   * The numbers «Отвечать всем» leaves out (the agency's staff, partners, family): their chats are
   * dropped where they come in, as a chat off the allowed numbers is — never stored, never
   * answered. Read only while «Отвечать всем» is on.
   */
  'whatsapp.excludedNumbers': phoneListSetting('whatsapp', EXCLUDED_NUMBERS_MAX),
""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    (
        """        allowedNumbers: {
          label: 'Разрешённые номера',
          hint: 'Только с этими номерами WhatsApp платформа ведёт переписку. Сообщения других чатов, групп, статусов и каналов отбрасываются при получении: не сохраняются, не попадают в очередь и остаются без ответа. Пустой список — не обрабатывается ни один чат.',
        },
""",
        """        allowedNumbers: {
          label: 'Разрешённые номера',
          hint: 'Пока «Отвечать всем» выключено, платформа ведёт переписку только с этими номерами WhatsApp. Сообщения других чатов, групп, статусов и каналов отбрасываются при получении: не сохраняются, не попадают в очередь и остаются без ответа. Пустой список — не обрабатывается ни один чат.',
        },
        answerAll: {
          label: 'Отвечать всем',
          hint: 'Включено — платформа принимает, хранит и ведёт все личные чаты номера, кроме номеров из «Исключений»; список разрешённых номеров не действует. Клиент, который писал на номер до подключения, уходит менеджеру. Группы, статусы и каналы отбрасываются всегда. Выключено — только разрешённые номера. Включается вместе с рабочим номером турфирмы.',
        },
        excludedNumbers: {
          label: 'Исключения «Отвечать всем»',
          hint: 'Номера сотрудников, партнёров и родных: при включённом «Отвечать всем» их чаты отбрасываются при получении — не сохраняются и остаются без ответа. При выключенном не действуют.',
        },
""",
    ),
    (
        """      phonesTooMany: 'Не больше {{max}} номеров',
""",
        """      phonesTooMany: 'Не больше {{max}} номеров',
      answerAllWarning:
        'AI начнёт отвечать всем, кто пишет на этот номер, кроме исключений: новым клиентам — сразу, клиентам, писавшим до подключения, — нет (их диалоги уходят менеджеру). Включайте в рабочие часы, когда менеджеры на месте; выключить можно в любой момент.',
      answerAllConfirm: 'Понимаю, включить «Отвечать всем»',
""",
    ),
])
edit('apps/admin/src/settings/edit-setting-dialog.tsx', [
    (
        """/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again.
 */
""",
        """/**
 * Changes one setting. The value is checked with the setting's own schema (the same the server
 * applies) before anything is sent; the server checks it again. Switching «Отвечать всем» on asks
 * the administrator to confirm it first (stage 6, part 5): the AI then answers every chat of the
 * number; switching it off asks nothing — that is the way back.
 */
""",
    ),
    (
        """  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();
  const label = settingLabel(setting.key, t);
""",
        """  /** The line of a list of numbers that is not a number, as the message says it. */
  const [badLine, setBadLine] = useState<string>();
  /** «Отвечать всем» is being switched on: the administrator ticked that they understand. */
  const [confirmed, setConfirmed] = useState(false);
  const confirming =
    setting.key === 'whatsapp.answerAll' && setting.value !== true && texts['value'] === 'on';
  const label = settingLabel(setting.key, t);
""",
    ),
    (
        """  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (input.kind === 'phones') {
""",
        """  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (confirming && !confirmed) return;
    if (input.kind === 'phones') {
""",
    ),
    (
        """              onChange={(event) => setText('value', event.currentTarget.checked ? 'on' : '')}
              data-autofocus
            />
          )}
""",
        """              onChange={(event) => setText('value', event.currentTarget.checked ? 'on' : '')}
              data-autofocus
            />
          )}
          {confirming && (
            <>
              <Alert color="orange">{t('settings.edit.answerAllWarning')}</Alert>
              <Checkbox
                label={t('settings.edit.answerAllConfirm')}
                checked={confirmed}
                onChange={(event) => setConfirmed(event.currentTarget.checked)}
              />
            </>
          )}
""",
    ),
    (
        """            <Button type="submit" loading={update.isPending}>
              {t('settings.edit.submit')}
            </Button>
""",
        """            <Button type="submit" loading={update.isPending} disabled={confirming && !confirmed}>
              {t('settings.edit.submit')}
            </Button>
""",
    ),
])
edit('apps/api/src/settings/settings-admin.service.ts', [
    (
        """/** The setting as the section shows it, from its description and what is stored for it. */
""",
        """/**
 * The settings of the rule of WhatsApp's contacts (ContactPolicy, stage 6, part 5): a change of any
 * of them has `whatsapp.contacts` learn the LIDs of the numbers the rule now names at once.
 */
export const CONTACT_RULE_KEYS: readonly SettingKey[] = [
  'whatsapp.allowedNumbers',
  'whatsapp.answerAll',
  'whatsapp.excludedNumbers',
];

/** The setting as the section shows it, from its description and what is stored for it. */
""",
    ),
    (
        """  /**
   * The LIDs of a new number are learnt at once, not at the next run of `whatsapp.contacts`: its
   * chat by LID is dropped until then. The change is stored either way; a job that cannot be queued
   * now waits for the schedule (ten minutes).
   */
""",
        """  /**
   * The LIDs of a new number — allowed, or excluded while «Отвечать всем» is on — are learnt at
   * once, not at the next run of `whatsapp.contacts`: until then a chat by LID of an allowed number
   * is dropped, and one of an excluded number is told only when the worker reads it. The change is
   * stored either way; a job that cannot be queued now waits for the schedule (ten minutes).
   */
""",
    ),
    (
        """      if (key === 'whatsapp.allowedNumbers') await this.#resolveContacts();
""",
        """      if (CONTACT_RULE_KEYS.includes(key)) await this.#resolveContacts();
""",
    ),
])
print('settings updated')
PY
```

Expected: `settings updated`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/settings/setting-answer-all.spec.tsx packages/contracts/src/settings.spec.ts apps/api/test/settings-api.int-spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  127 passed (127)` (два новых ключа добавляют по тесту в `it.each(SETTING_KEYS)`).

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3339 passed (3339)`, `Test Files  347 passed (347)`; `typecheck`, `eslint`, `prettier`, `pnpm build` — код 0. Отступление прогона: `prettier` уложил кнопку «Сохранить» с `disabled` в одну строку — план исправлен, правка шага 4 применена заново.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts apps/admin/src/i18n/ru.ts apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/settings/setting-answer-all.spec.tsx apps/api/src/settings/settings-admin.service.ts apps/api/test/settings-api.int-spec.ts
git commit -m "feat(settings): «Отвечать всем» (off by default, switched on only after the administrator confirms it) and its exceptions, up to 200 numbers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: `ContactPolicy` — одно правило контактов вместо списка разрешённых во всех местах

`ContactAllowList` становится `ContactPolicy` с прежним интерфейсом (`admits`, `listedNumbers`, `listedContacts`) и одним правилом в одном месте (`ContactRule`): «Отвечать всем» выключено — правило `list` (номера `whatsapp.allowedNumbers`, ровно как до части); включено — правило `all` (любой личный контакт, кроме номеров `whatsapp.excludedNumbers`, в том числе известный только по LID). Контакт без идентификаторов (стёртый клиент, часть 4) не допускается ни одним правилом. `listedNumbers` — куда может уйти сообщение: номера по правилу, а у контакта, известного только по LID (только `all`), — его чат `<lid>@lid`; шлюз WhatsApp и правка сообщения отправляют туда (`chatIdOfAddress`). Ход AI берёт правило один раз и при `all` не ждёт пометки `preexisting` в `whatsapp_contacts`: её в режиме «Отвечать всем» решает приём первого сообщения (задача 4), до создания диалога. Все места, читавшие список через `ContactAllowList`, переименованы механически (класс, файл, поле `allowList` → `policy` в коде; в тестах — класс и путь); места, читавшие `whatsapp.allowedNumbers` напрямую, переходят на правило в задачах 3–6.

**Files:**
- Rename: `apps/api/src/conversations/contact-allow-list.ts` → `contact-policy.ts` (затем замена целиком), `apps/api/src/conversations/contact-allow-list.spec.ts` → `contact-policy.spec.ts` (переименование класса)
- Create: `apps/api/src/conversations/contact-policy-answer-all.spec.ts`, `apps/api/src/channels/whatsapp/waha-lid-address.spec.ts`, `apps/api/test/ai-turns-answer-all.int-spec.ts`
- Modify (скриптом): `apps/api/src/ai/ai-turns.ts`, `apps/api/src/channels/whatsapp/waha-ids.ts`, `apps/api/src/channels/whatsapp/waha-gateway.ts`, `apps/api/src/channels/message-edits.ts`, `apps/api/src/channels/channel-gateway.ts`; переименование класса и пути — во всех файлах `apps/api`, где они встречаются (`git grep`)

**Interfaces:**
- Produces: `ContactRule` (`{ kind: 'list'; numbers }` | `{ kind: 'all'; excluded }`), `ruleAdmits`, `ruleAddresses`, `ruleAdmitsNumber`, `ruleHasChats`; `ContactPolicy.rule(channel, executor?)` (из базы, `current`), `ContactPolicy.cachedRule(channel)` (из кеша настроек, `get` — для webhook); `chatIdOfAddress(address)` (`waha-ids.ts`).
- Consumes: `whatsapp.answerAll`, `whatsapp.excludedNumbers` (задача 1).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/conversations/contact-policy-answer-all.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { StoredSetting } from '../settings/settings-store.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  type ContactIdentity,
  ContactPolicy,
  ruleAddresses,
  ruleAdmits,
  ruleAdmitsNumber,
  ruleHasChats,
} from './contact-policy.js';

const CUSTOMER = '996555000001';
const EXCLUDED = '996555000002';
const LID = '123456789012345';

/** The policy over settings read from `load` (the database, in the application). */
function policyOver(load: () => Promise<StoredSetting[]>): ContactPolicy {
  return new ContactPolicy(new SettingsService({ load }, { warn: () => undefined }));
}
/** «Отвечать всем» on, with these exceptions (and an allow-list that is no longer read). */
const answeringAll = (excluded: string[], allowed: string[] = []) =>
  policyOver(() =>
    Promise.resolve([
      { key: 'whatsapp.answerAll', value: true },
      { key: 'whatsapp.excludedNumbers', value: excluded },
      { key: 'whatsapp.allowedNumbers', value: allowed },
    ]),
  );
const byNumber = (number: string): ContactIdentity[] => [{ kind: 'phone', externalId: number }];

/** «Отвечать всем» (stage 6, part 5): every person's chat but the exceptions. */
describe('the policy of contacts while «Отвечать всем» is on', () => {
  it('admits any contact, by its number or by its LID alone, whatever the allow-list says', async () => {
    const policy = answeringAll([EXCLUDED], [EXCLUDED]);

    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(true);
    expect(await policy.admits('whatsapp', [{ kind: 'lid', externalId: LID }])).toBe(true);
    expect(
      await policy.admits('whatsapp', [
        { kind: 'phone', externalId: CUSTOMER },
        { kind: 'lid', externalId: LID },
      ]),
    ).toBe(true);
  });

  it('refuses an excluded number, also with its LID, and a contact without any identity', async () => {
    const policy = answeringAll([EXCLUDED]);

    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);
    expect(
      await policy.admits('whatsapp', [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: EXCLUDED },
      ]),
    ).toBe(false);
    // An erased customer has no identities (stage 6, part 4): nothing goes to it.
    expect(await policy.admits('whatsapp', [])).toBe(false);
    expect(await policy.listedNumbers('whatsapp', [])).toEqual([]);
  });

  it('sends to the numbers of a contact, or to the chat of its LID when it has no number', async () => {
    const policy = answeringAll([EXCLUDED]);

    expect(
      await policy.listedNumbers('whatsapp', [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: CUSTOMER },
        { kind: 'phone', externalId: CUSTOMER },
      ]),
    ).toEqual([CUSTOMER]);
    expect(await policy.listedNumbers('whatsapp', [{ kind: 'lid', externalId: LID }])).toEqual([
      `${LID}@lid`,
    ]);
    expect(await policy.listedNumbers('whatsapp', byNumber(EXCLUDED))).toEqual([]);
  });

  it('tells which of several contacts it deals with, reading the settings once per key', async () => {
    let reads = 0;
    const policy = policyOver(() => {
      reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]);
    });

    const listed = await policy.listedContacts(
      'whatsapp',
      new Map<string, ContactIdentity[]>([
        ['by number', byNumber(CUSTOMER)],
        ['by a LID alone', [{ kind: 'lid', externalId: LID }]],
        ['excluded', byNumber(EXCLUDED)],
        ['nothing known', []],
      ]),
    );

    expect([...listed]).toEqual(['by number', 'by a LID alone']);
    expect(reads).toBe(2);
  });

  it('reads the rule stored now for every check: switched off, only the allow-list counts', async () => {
    let answerAll = true;
    const policy = policyOver(() =>
      Promise.resolve([
        { key: 'whatsapp.answerAll', value: answerAll },
        { key: 'whatsapp.allowedNumbers', value: [EXCLUDED] },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]),
    );
    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(true);
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);

    answerAll = false;

    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(false);
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(true);
    expect(await policy.rule('whatsapp')).toEqual({ kind: 'list', numbers: [EXCLUDED] });
  });

  it('takes «Отвечать всем» as on only when it is stored as true', async () => {
    // A stand-in of the settings that answers every key with a list (tests of earlier stages).
    const policy = new ContactPolicy({
      current: () => Promise.resolve([CUSTOMER]),
    } as unknown as SettingsService);

    expect(await policy.rule('whatsapp')).toEqual({ kind: 'list', numbers: [CUSTOMER] });
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);
  });

  it('gives the webhook the same rule from the cache of the settings', async () => {
    let reads = 0;
    const policy = policyOver(() => {
      reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]);
    });

    expect(await policy.cachedRule('whatsapp')).toEqual({ kind: 'all', excluded: [EXCLUDED] });
    expect(await policy.cachedRule('whatsapp')).toEqual({ kind: 'all', excluded: [EXCLUDED] });
    expect(reads).toBe(1);
  });
});

describe('the rule of contacts', () => {
  it('admits a number by the list, or unless excluded', () => {
    expect(ruleAdmitsNumber({ kind: 'list', numbers: [CUSTOMER] }, CUSTOMER)).toBe(true);
    expect(ruleAdmitsNumber({ kind: 'list', numbers: [CUSTOMER] }, EXCLUDED)).toBe(false);
    expect(ruleAdmitsNumber({ kind: 'all', excluded: [EXCLUDED] }, CUSTOMER)).toBe(true);
    expect(ruleAdmitsNumber({ kind: 'all', excluded: [EXCLUDED] }, EXCLUDED)).toBe(false);
  });

  it('has chats with a listed number, or answering all, and none with an empty list', () => {
    expect(ruleHasChats({ kind: 'list', numbers: [] })).toBe(false);
    expect(ruleHasChats({ kind: 'list', numbers: [CUSTOMER] })).toBe(true);
    expect(ruleHasChats({ kind: 'all', excluded: [] })).toBe(true);
  });

  it('never names a LID by the list, as before «Отвечать всем»', () => {
    const rule = { kind: 'list', numbers: [CUSTOMER] } as const;

    expect(ruleAdmits(rule, [{ kind: 'lid', externalId: LID }])).toBe(false);
    expect(
      ruleAddresses(rule, [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: CUSTOMER },
      ]),
    ).toEqual([CUSTOMER]);
  });
});
```

Создайте `apps/api/src/channels/whatsapp/waha-lid-address.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { QueueService } from '../../queue/queue.module.js';
import type { WahaClient } from './waha-client.js';
import type { WahaEventReader } from './waha-events.js';
import { WahaGateway } from './waha-gateway.js';
import { chatIdOfAddress } from './waha-ids.js';
import type { WhatsAppContacts } from './whatsapp-contacts.js';

const LID = '123456789012345';

/** A customer known by its LID alone («Отвечать всем», stage 6, part 5): its chat is the LID's. */
describe('the chat of an address', () => {
  it('is <number>@c.us for a number, and the chat of a LID as it is', () => {
    expect(chatIdOfAddress('996555000111')).toBe('996555000111@c.us');
    expect(chatIdOfAddress(`${LID}@lid`)).toBe(`${LID}@lid`);
  });

  it('is where the gateway reads, types and sends to', async () => {
    const calls: [string, unknown][] = [];
    const client = new Proxy(
      {},
      {
        get:
          (_target, name: string) =>
          (...args: unknown[]) => {
            calls.push([name, args[0]]);
            return Promise.resolve(undefined);
          },
      },
    ) as WahaClient;
    const gateway = new WahaGateway(
      client,
      {} as WahaEventReader,
      {} as WhatsAppContacts,
      {} as QueueService,
    );
    const message = {
      messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
      externalId: '3EB0AABBCCDDEEFF0011',
      numbers: [`${LID}@lid`],
      text: 'Есть тур в Анталью',
    };

    await gateway.prepare(message, AbortSignal.timeout(5_000));
    await gateway.send(message, AbortSignal.timeout(5_000));

    expect(calls.map(([name, chat]) => [name, typeof chat === 'string' ? chat : 'text'])).toEqual([
      ['sendSeen', `${LID}@lid`],
      ['startTyping', `${LID}@lid`],
      ['stopTyping', `${LID}@lid`],
      ['sendText', 'text'],
      ['presence', 'offline'],
    ]);
    expect((calls[3]![1] as { chatId: string }).chatId).toBe(`${LID}@lid`);
  });
});
```

Создайте `apps/api/test/ai-turns-answer-all.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { type ContactIdentity, ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelWatchRow,
  channelWatch,
  conversations,
  customers,
  whatsappContacts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9962${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => `77${String(Math.floor(Math.random() * 1e13)).padStart(13, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};

/**
 * The turns of the AI while «Отвечать всем» is on (stage 6, part 5): whether the contact is
 * preexisting was decided before its conversation was made, so the turn waits for no mark of
 * `whatsapp_contacts`; a contact known by its LID alone gets "typing…" and the reply at its LID.
 */
describe('the turns of the AI answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let turns: AiTurns;
  let policy: ContactPolicy;
  const excluded: string[] = [];
  const created = new Set<string>();
  let watch: ChannelWatchRow | undefined;

  /** A conversation of the AI whose customer, named so, wrote a moment ago; its turn due now. */
  const due = async (identities: ContactIdentity[]) => {
    const at = new Date(Date.now() - 1_000);
    const outcome = await new ConversationsStore(pool, policy).recordInbound({
      channel: 'whatsapp',
      identities,
      externalId: `test-ai-turns-all-${randomUUID()}`,
      type: 'text',
      text: 'Нужен тур в Анталью',
      occurredAt: at,
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    await db
      .update(conversations)
      .set({ aiDueAt: new Date(Date.now() - 500), aiSeriesStartedAt: at })
      .where(eq(conversations.id, outcome.conversationId));
    return outcome.conversationId;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    policy = new ContactPolicy(
      new SettingsService(
        {
          load: () =>
            Promise.resolve([
              { key: 'whatsapp.answerAll', value: true },
              { key: 'whatsapp.excludedNumbers', value: excluded },
            ]),
        },
        { warn: () => undefined },
      ),
    );
    turns = new AiTurns(
      pool,
      policy,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
    // What another file left of the watch of the channel (a restriction) must not hold the turns.
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    excluded.length = 0;
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await pool.end();
  });

  it('takes the turn of a new contact at once: no mark of whatsapp_contacts is waited for', async () => {
    const phone = numberOf();
    const conversationId = await due([{ kind: 'phone', externalId: phone }]);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toMatchObject({ kind: 'taken', turn: { numbers: [phone] } });
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, phone)),
    ).toEqual([]);
  });

  it('shows "typing…" to a contact known by its LID alone at the chat of its LID', async () => {
    const lid = lidOf();
    const conversationId = await due([{ kind: 'lid', externalId: lid }]);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toMatchObject({ kind: 'taken', turn: { numbers: [`${lid}@lid`] } });
  });

  it('starts no turn for a number excluded after its conversation began', async () => {
    const phone = numberOf();
    const conversationId = await due([{ kind: 'phone', externalId: phone }]);
    excluded.push(phone);

    const outcome = await turns.take(conversationId, CONDITIONS);

    expect(outcome).toEqual({ kind: 'skipped', reason: 'not_listed' });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/conversations/contact-policy-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-lid-address.spec.ts apps/api/test/ai-turns-answer-all.int-spec.ts`

Expected: FAIL — `Test Files  3 failed (3)`, `Tests  2 failed (2)`: `contact-policy-answer-all.spec.ts` и `ai-turns-answer-all.int-spec.ts` — `Cannot find module './contact-policy.js'`; `waha-lid-address.spec.ts` — `chatIdOfAddress is not a function` и `expected [ [ 'sendSeen', …(1) ], …(4) ] to deeply equal [ … ]` (шлюз шлёт в `<lid>@lid@c.us`).

- [ ] **Step 3: Переименовать `ContactAllowList` в `ContactPolicy` во всех местах**

Run:

```bash
git mv apps/api/src/conversations/contact-allow-list.ts apps/api/src/conversations/contact-policy.ts
git mv apps/api/src/conversations/contact-allow-list.spec.ts apps/api/src/conversations/contact-policy.spec.ts
python3 - <<'PY'
import subprocess
from pathlib import Path

files = subprocess.run(
    ['git', 'grep', '-l', '-e', 'ContactAllowList', '-e', 'contact-allow-list', '--', 'apps/api'],
    check=True, capture_output=True, text=True,
).stdout.split()
for name in files:
    p = Path(name)
    text = p.read_text()
    text = text.replace('ContactAllowList', 'ContactPolicy').replace('contact-allow-list.js', 'contact-policy.js')
    if '/test/' not in name and not name.endswith('.spec.ts'):
        # The field of the code that held the allow-list holds the policy now.
        text = text.replace('private readonly allowList: ContactPolicy', 'private readonly policy: ContactPolicy')
        text = text.replace('this.allowList.', 'this.policy.')
    p.write_text(text)
# The shorter name makes some lines fit on one: formatted as the check wants them.
subprocess.run(['pnpm', 'exec', 'prettier', '--log-level', 'warn', '--write', *files], check=True)
left = subprocess.run(
    ['git', 'grep', '-n', '-e', 'ContactAllowList', '-e', 'contact-allow-list', '-e', 'this.allowList', '--', 'apps/api'],
    capture_output=True, text=True,
).stdout
if left:
    raise SystemExit(left)
print(f'{len(files)} files renamed')
PY
```

Expected: `47 files renamed`.

- [ ] **Step 4: Правило контактов, адрес LID, ход AI**

Замените содержимое `apps/api/src/conversations/contact-policy.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import type { Db, Tx } from '../db/client.js';
import type { Channel, IdentityKind } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';

/** How a channel names a contact: `{ kind: 'phone', externalId: '996555123456' }`. */
export interface ContactIdentity {
  kind: IdentityKind;
  externalId: string;
}

/**
 * The rule of a channel's contacts, as the settings give it (stage 6, part 5): `list` — only the
 * numbers of `whatsapp.allowedNumbers` («Отвечать всем» off: the owner's personal number, stages
 * 3–6); `all` — every person's chat but the numbers of `whatsapp.excludedNumbers` («Отвечать всем»
 * on: the agency's working number).
 */
export type ContactRule =
  { kind: 'list'; numbers: readonly string[] } | { kind: 'all'; excluded: readonly string[] };

/** Whether the rule has any chat at all: a list with a number in it, or «Отвечать всем». */
export function ruleHasChats(rule: ContactRule): boolean {
  return rule.kind === 'all' || rule.numbers.length > 0;
}

/** Whether a person's chat by this number is the platform's: listed, or not excluded. */
export function ruleAdmitsNumber(rule: ContactRule, number: string): boolean {
  return rule.kind === 'list' ? rule.numbers.includes(number) : !rule.excluded.includes(number);
}

/**
 * Where a message to the contact may go, in the order given, once each; none — the contact is
 * refused. The list: its numbers that are listed — never a LID (the channel resolves the LIDs of
 * the listed numbers itself and names both). «Отвечать всем»: its numbers, none of them excluded
 * (one excluded number refuses the contact), or — for a contact known by its LID alone (spec,
 * section 8: a customer without a number) — the chat of its LID as WhatsApp names it (`<lid>@lid`).
 * A contact without any identity has nowhere to go under either rule: an erased customer has none
 * (stage 6, part 4).
 */
export function ruleAddresses(rule: ContactRule, identities: readonly ContactIdentity[]): string[] {
  const numbers = [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'phone')
        .map((identity) => identity.externalId),
    ),
  ];
  if (rule.kind === 'list') return numbers.filter((number) => rule.numbers.includes(number));
  if (numbers.some((number) => rule.excluded.includes(number))) return [];
  if (numbers.length > 0) return numbers;
  return [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'lid')
        .map((identity) => `${identity.externalId}@lid`),
    ),
  ];
}

/** Whether the platform deals with the contact at all: it has somewhere to go (ruleAddresses). */
export function ruleAdmits(rule: ContactRule, identities: readonly ContactIdentity[]): boolean {
  return ruleAddresses(rule, identities).length > 0;
}

/**
 * Which contacts the platform deals with at all — one rule in one place (stage 6, part 5; before,
 * the allow-list of stage 3, `ContactAllowList`): ContactRule. Every place that stores, queues,
 * fetches, transcribes, describes, answers or sends anything of a contact asks it.
 *
 * The rule is the one stored now (SettingsService.current), read for every check: a number taken
 * off the list, an exception added or «Отвечать всем» switched off gets nothing more from the next
 * check on, in every process (stage 3, part 3). A database that cannot be read is an error, never
 * the rule read before: the caller writes and sends nothing, and its job is retried. A caller inside
 * a transaction passes it (`executor`): the rule is read through it, not through a second
 * connection of the pool. «Отвечать всем» is on only when it is stored as `true`.
 *
 * The webhook alone reads the rule from the cache of the settings (`cachedRule`, within the cache
 * period of SettingsService): it answers WAHA at once and must not ask the database per event; the
 * worker checks every event it stores again by the rule stored now.
 */
@Injectable()
export class ContactPolicy {
  constructor(private readonly settings: SettingsService) {}

  /** The rule of the channel as it is stored now. */
  async rule(channel: Channel, executor?: Db | Tx): Promise<ContactRule> {
    switch (channel) {
      case 'whatsapp':
        return (await this.settings.current('whatsapp.answerAll', executor)) === true
          ? {
              kind: 'all',
              excluded: await this.settings.current('whatsapp.excludedNumbers', executor),
            }
          : {
              kind: 'list',
              numbers: await this.settings.current('whatsapp.allowedNumbers', executor),
            };
    }
  }

  /** The rule of the channel as the cache of the settings has it: for the webhook only. */
  async cachedRule(channel: Channel): Promise<ContactRule> {
    switch (channel) {
      case 'whatsapp':
        return (await this.settings.get('whatsapp.answerAll')) === true
          ? { kind: 'all', excluded: await this.settings.get('whatsapp.excludedNumbers') }
          : { kind: 'list', numbers: await this.settings.get('whatsapp.allowedNumbers') };
    }
  }

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    return ruleAdmits(await this.rule(channel, executor), identities);
  }

  /**
   * Where a message to the contact may go (ruleAddresses): its numbers the rule admits — a
   * customer may have another number, not listed — or the chat of its LID for a contact known by
   * its LID alone while «Отвечать всем» is on. None: the contact is refused.
   */
  async listedNumbers(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<string[]> {
    return ruleAddresses(await this.rule(channel, executor), identities);
  }

  /**
   * Which of several contacts the platform deals with, the rule read once: the keys of `contacts`
   * (the ids of customers, say) it admits. The «Диалоги» section tells by it whether a reply can go
   * to a conversation (stage 3, part 7: one rule, one place).
   */
  async listedContacts<K>(
    channel: Channel,
    contacts: ReadonlyMap<K, readonly ContactIdentity[]>,
    executor?: Db | Tx,
  ): Promise<Set<K>> {
    const rule = await this.rule(channel, executor);
    return new Set(
      [...contacts].filter(([, identities]) => ruleAdmits(rule, identities)).map(([key]) => key),
    );
  }
}
```

Затем правка скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/conversations/contact-policy.spec.ts', [
    (
        """    expect([...listed]).toEqual(['by number']);
    expect(reads).toBe(1);
""",
        """    expect([...listed]).toEqual(['by number']);
    // Once for all the contacts: the switch «Отвечать всем», then the list (stage 6, part 5).
    expect(reads).toBe(2);
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-ids.ts', [
    (
        """/** WhatsApp's own id of a message: letters and digits (`3EB0C431C2E4D5F6A7B8`). */
""",
        """/**
 * The chat a message goes to, by where the contact's rule sends it (ContactPolicy.listedNumbers):
 * a number's chat is `<number>@c.us`; the chat of a LID (`<lid>@lid`: a customer known by its LID
 * alone while «Отвечать всем» is on, stage 6 part 5) is itself.
 */
export function chatIdOfAddress(address: string): string {
  return /^\\d{1,20}@lid$/.test(address) ? address : `${address}@c.us`;
}

/** WhatsApp's own id of a message: letters and digits (`3EB0C431C2E4D5F6A7B8`). */
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-gateway.ts', [
    (
        "import { canonicalMessageId, chatIdOf } from './waha-ids.js';\n",
        "import { canonicalMessageId, chatIdOf, chatIdOfAddress } from './waha-ids.js';\n",
    ),
    (
        """ * Only to the first listed number of the customer, as `<number>@c.us`; a reply that answers a
""",
        """ * Only to the first address the contact's rule gives (ContactPolicy.listedNumbers): a number as
 * `<number>@c.us`, or the chat of a LID as it is (chatIdOfAddress); a reply that answers a
""",
    ),
    (
        """/** The chat a reply goes to: the first listed number of the customer. */
function chatOf(message: Pick<OutgoingMessage, 'numbers'>): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return `${number}@c.us`;
}
""",
        """/** The chat a reply goes to: the first address of the customer (chatIdOfAddress). */
function chatOf(message: Pick<OutgoingMessage, 'numbers'>): string {
  const [number] = message.numbers;
  if (number === undefined) throw new ChannelSendError('the message has no number to go to', false);
  return chatIdOfAddress(number);
}
""",
    ),
])
edit('apps/api/src/channels/channel-gateway.ts', [
    (
        """  /**
   * The customer's numbers that are on the allow-list, at least one — never another of the
   * customer's ids (stage 3, part 3): the gateway sends to the first.
   */
  numbers: readonly string[];
""",
        """  /**
   * Where the message may go, by the contact's rule (ContactPolicy.listedNumbers), at least one:
   * the customer's numbers the rule admits — never another of the customer's ids (stage 3, part 3)
   * — or, for a customer known by its LID alone while «Отвечать всем» is on, the chat of that LID
   * (`<lid>@lid`, stage 6, part 5). The gateway sends to the first.
   */
  numbers: readonly string[];
""",
    ),
    (
        """ * error or a log line may give — and the customer's numbers that are on the allow-list, at least
 * one: the gateway shows it to the first, as a reply goes.
""",
        """ * error or a log line may give — and where a reply may go (OutgoingMessage.numbers), at least
 * one: the gateway shows it to the first, as a reply goes.
""",
    ),
])
edit('apps/api/src/channels/message-edits.ts', [
    (
        "import type { WahaClient } from './whatsapp/waha-client.js';\n",
        "import type { WahaClient } from './whatsapp/waha-client.js';\nimport { chatIdOfAddress } from './whatsapp/waha-ids.js';\n",
    ),
    (
        """      const chatId = `${number}@c.us`;
""",
        """      const chatId = chatIdOfAddress(number);
""",
    ),
])
edit('apps/api/src/ai/ai-turns.ts', [
    (
        "import { ContactPolicy } from '../conversations/contact-policy.js';\n",
        "import { ContactPolicy, ruleAddresses } from '../conversations/contact-policy.js';\n",
    ),
    (
        """  /** The customer's numbers on the allow-list: whom "typing…" is shown to. */
  numbers: readonly string[];
""",
        """  /** Where the reply may go (ContactPolicy.listedNumbers): whom "typing…" is shown to. */
  numbers: readonly string[];
""",
    ),
    (
        """    // Through this transaction: not a second connection of the pool while this one is held.
    const numbers = await this.policy.listedNumbers(conversation.channel, identities, tx);
    if (numbers.length === 0) return { kind: 'skip', reason: 'not_listed' };
""",
        """    // Through this transaction: not a second connection of the pool while this one is held.
    const rule = await this.policy.rule(conversation.channel, tx);
    const numbers = ruleAddresses(rule, identities);
    if (numbers.length === 0) return { kind: 'skip', reason: 'not_listed' };
""",
    ),
    (
        """    if (conversation.channel === 'whatsapp') {
      const contacts = await tx
        .select({ preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(inArray(whatsappContacts.number, numbers));
      // A manager gave the conversation to the AI (or it began as a manager's): theirs to decide.
      const handedByManager = conversation.preexisting || conversation.modeChangedAt !== null;
      if (!handedByManager && contacts.some((contact) => contact.preexisting === true)) {
        return { kind: 'skip', reason: 'preexisting' };
      }
      if (
        !handedByManager &&
        (contacts.length < numbers.length ||
          contacts.some((contact) => contact.preexisting === null))
      ) {
        return { kind: 'later', at: until(UNCHECKED_WAIT_MS), reason: 'unchecked' };
      }
""",
        """    // While «Отвечать всем» is on (stage 6, part 5) whether the contact is preexisting was asked
    // when its first message came, before its conversation was made: a preexisting one began as a
    // manager's. The marks of `whatsapp_contacts` are those of the allowed numbers only.
    if (conversation.channel === 'whatsapp' && rule.kind === 'list') {
      const contacts = await tx
        .select({ preexisting: whatsappContacts.preexisting })
        .from(whatsappContacts)
        .where(inArray(whatsappContacts.number, numbers));
      // A manager gave the conversation to the AI (or it began as a manager's): theirs to decide.
      const handedByManager = conversation.preexisting || conversation.modeChangedAt !== null;
      if (!handedByManager && contacts.some((contact) => contact.preexisting === true)) {
        return { kind: 'skip', reason: 'preexisting' };
      }
      if (
        !handedByManager &&
        (contacts.length < numbers.length ||
          contacts.some((contact) => contact.preexisting === null))
      ) {
        return { kind: 'later', at: until(UNCHECKED_WAIT_MS), reason: 'unchecked' };
      }
    }
    if (conversation.channel === 'whatsapp') {
""",
    ),
])
print('policy wired')
PY
```

Expected: `policy wired`.

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/conversations/contact-policy-answer-all.spec.ts apps/api/src/conversations/contact-policy.spec.ts apps/api/src/channels/whatsapp/waha-lid-address.spec.ts apps/api/src/channels/whatsapp/waha-gateway.spec.ts apps/api/test/ai-turns-answer-all.int-spec.ts apps/api/test/ai-turns.int-spec.ts`

Expected: PASS — `Test Files  6 passed (6)`, `Tests  71 passed (71)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3354` (`3353 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `59 passed`), `Test Files  350`; `pnpm build` (отдельно) — код 0. Отступления прогона: (1) прежний тест `contact-policy.spec.ts` «reading it once» насчитал 2 чтения настроек (выключатель и список — один раз на все контакты, смысл тот же): ожидание 1 → 2 с комментарием — правкой шага 4; (2) `prettier`: тип `ContactRule` — в одну строку, а после переименования в `conversations.module.ts` и `message-changes.ts` строки поместились в одну — шаг 3 форматирует переименованные файлы (`prettier --write`). План исправлен, задача применена заново с чистого `HEAD`.

- [ ] **Step 7: Коммит**

```bash
git add -A apps/api
git commit -m "refactor(conversations): ContactPolicy — one rule of the contacts in every place: the allowed numbers while «Отвечать всем» is off (as before), every chat but the exceptions while on, a contact known by its LID alone answered at its LID

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Приём webhook по правилу — исключения отбрасываются, LID без номера принимается

Webhook (роль web) решает по правилу из кеша настроек (`ContactPolicy.cachedRule`, тот же кеш, что и раньше у списка): при выключенном «Отвечать всем» — ровно как до части (`not-listed`, `unknown-lid`); при включённом — принимается личный чат любого номера, кроме исключений (новая причина отброса `excluded` — только счётчик, ни номера, ни события в базе), а чат по LID, которого никто ещё не сопоставил с номером, принимается: номер у WAHA спросит worker при чтении события (задача 4) и отбросит его, если номер окажется исключением. Группы, статусы, каналы, рассылки, свой чат аккаунта и чаты неизвестной формы отбрасываются всегда. Клиент WAHA получает запрос номера по LID (`GET /api/default/lids/<lid>@lid`) — для задачи 4.

**Files:**
- Create: `apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts`, `apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts`
- Modify (скриптом): `apps/api/src/channels/channel-intake.ts`, `apps/api/src/channels/whatsapp/waha-intake.ts`, `apps/api/src/channels/whatsapp/waha-client.ts`

**Interfaces:**
- Produces: причина отброса `excluded` (`DROP_REASONS`); `WahaClient.numberOfLid(lid, signal): Promise<string | null>`.
- Consumes: `ContactPolicy.cachedRule`, `ruleAdmitsNumber` (задача 2).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts`:

```ts
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { Reception } from '../channel-intake.js';
import { LidDirectory } from './lid-directory.js';
import { WahaIntake } from './waha-intake.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';
const CUSTOMER = '996555000333';
const EXCLUDED = '996555000444';
/** The LID WAHA gave for EXCLUDED (whatsapp.contacts resolves the exceptions' LIDs). */
const EXCLUDED_LID = '323456789012345';
/** A LID nobody resolved yet. */
const NEW_LID = '423456789012345';
const OWNER = '996700000001';
const OWNER_LID = '100000000000009';
const NOW = Date.now();

/** An intake answering all but `excluded`; how many times it read the settings. */
function intakeAnsweringAll(excluded: string[], answerAll: unknown = true) {
  const source = {
    reads: 0,
    load() {
      source.reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: answerAll },
        { key: 'whatsapp.excludedNumbers', value: excluded },
        { key: 'whatsapp.allowedNumbers', value: [EXCLUDED] },
      ]);
    },
  };
  const config = loadConfig({
    DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
    WAHA_WEBHOOK_HMAC_KEY: KEY,
  });
  const lids = {
    lids: () =>
      Promise.resolve(
        new Map([
          [EXCLUDED_LID, EXCLUDED],
          [OWNER_LID, OWNER],
        ]),
      ),
  };
  const intake = new WahaIntake(
    config,
    new SettingsService(source, { warn: () => undefined }),
    new LidDirectory(lids),
  );
  return { intake, source };
}

function delivery(body: string) {
  const bytes = Buffer.from(body);
  const headers: Record<string, string> = {
    'x-webhook-hmac': createHmac('sha512', KEY).update(bytes).digest('hex'),
    'x-webhook-hmac-algorithm': 'sha512',
  };
  return { body: bytes, header: (name: string) => headers[name] };
}

function event(name: string, payload: Record<string, unknown>) {
  return JSON.stringify({
    id: 'evt_01K8TESTANSWERALL000000000',
    timestamp: NOW,
    session: 'default',
    metadata: {},
    engine: 'GOWS',
    event: name,
    payload,
    me: { id: `${OWNER}@c.us`, lid: `${OWNER_LID}@lid`, pushName: 'Owner' },
    environment: { version: '2026.9.2', engine: 'GOWS', tier: 'CORE' },
  });
}

const incoming = (from: string) => ({
  id: `false_${from}_3EB0C431C2E4D5F6A7B8`,
  timestamp: 1_760_000_000,
  from,
  to: `${OWNER}@c.us`,
  fromMe: false,
  body: 'Здравствуйте',
  hasMedia: false,
});
const outgoing = (to: string) => ({
  id: `true_${to}_3EB0AABBCCDDEEFF0011`,
  timestamp: 1_760_000_000,
  from: `${OWNER}@c.us`,
  to,
  fromMe: true,
  source: 'app',
  body: 'Добрый день',
});

const droppedAs = (event: string, reason: string): Reception => ({
  outcome: 'dropped',
  event,
  reason: reason as never,
});

/** The webhook while «Отвечать всем» is on (stage 6, part 5). */
describe('the WAHA intake answering all', () => {
  it('admits a person of any number, either way, whatever the allow-list says', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED]);

    for (const name of ['message.any', 'message.ack', 'message.edited', 'message.reaction']) {
      for (const message of [incoming(`${CUSTOMER}@c.us`), outgoing(`${CUSTOMER}@c.us`)]) {
        expect((await intake.receive(delivery(event(name, message)))).outcome).toBe('admitted');
      }
    }
  });

  it.each(['message.any', 'message.ack', 'message.edited', 'message.reaction'])(
    'drops %s of an excluded number as `excluded`, by its number or its known LID',
    async (name) => {
      const { intake } = intakeAnsweringAll([EXCLUDED]);

      for (const chat of [
        `${EXCLUDED}@c.us`,
        `${EXCLUDED}@s.whatsapp.net`,
        `${EXCLUDED_LID}@lid`,
      ]) {
        expect(await intake.receive(delivery(event(name, incoming(chat))))).toEqual(
          droppedAs(name, 'excluded'),
        );
        expect(await intake.receive(delivery(event(name, outgoing(chat))))).toEqual(
          droppedAs(name, 'excluded'),
        );
      }
    },
  );

  it('admits a LID nobody resolved yet: the worker asks WAHA for its number', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED]);

    expect(
      (await intake.receive(delivery(event('message.any', incoming(`${NEW_LID}@lid`))))).outcome,
    ).toBe('admitted');
  });

  it.each([
    ['a group', '120363012345678901@g.us', 'group'],
    ['the statuses', 'status@broadcast', 'status'],
    ['a channel', '120363012345678901@newsletter', 'newsletter'],
    ['a broadcast list', '1600000000@broadcast', 'broadcast'],
    ['a chat id of an unknown form', `${CUSTOMER}@example`, 'unknown-chat'],
    ['the account itself', `${OWNER}@c.us`, 'own-chat'],
    ['the LID of the account itself', `${OWNER_LID}@lid`, 'own-chat'],
  ])('still drops a message of %s', async (_name, chat, reason) => {
    const { intake } = intakeAnsweringAll([]);

    expect(await intake.receive(delivery(event('message.any', incoming(chat))))).toEqual(
      droppedAs('message.any', reason),
    );
  });

  it('reads the rule from the cache of the settings, once for many events', async () => {
    const { intake, source } = intakeAnsweringAll([EXCLUDED]);

    for (const chat of [`${CUSTOMER}@c.us`, `${EXCLUDED}@c.us`, `${NEW_LID}@lid`]) {
      await intake.receive(delivery(event('message.any', incoming(chat))));
    }

    expect(source.reads).toBe(1);
  });

  it('keeps the allow-list while «Отвечать всем» is not stored as true', async () => {
    const { intake } = intakeAnsweringAll([EXCLUDED], 'yes');

    expect(
      await intake.receive(delivery(event('message.any', incoming(`${CUSTOMER}@c.us`)))),
    ).toEqual(droppedAs('message.any', 'not-listed'));
    expect(
      await intake.receive(delivery(event('message.any', incoming(`${NEW_LID}@lid`)))),
    ).toEqual(droppedAs('message.any', 'unknown-lid'));
    expect(
      (await intake.receive(delivery(event('message.any', incoming(`${EXCLUDED}@c.us`))))).outcome,
    ).toBe('admitted');
  });
});
```

Создайте `apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const LID = '123456789012345';
const signal = AbortSignal.timeout(5_000);

/** WAHA as a function of the order of its answers, recording the addresses asked. */
function fakeWaha(answers: Response[]) {
  const urls: string[] = [];
  const fetchStub = ((input: string | URL | Request) => {
    urls.push(input instanceof Request ? input.url : input.toString());
    return Promise.resolve(answers.shift()!);
  }) as typeof fetch;
  const client = new WahaClient({
    baseUrl: BASE,
    apiKey: new Secret('test-waha-api-key-0123456789abcdef01234'),
    fetch: fetchStub,
  });
  return { client, urls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The number of a LID (stage 6, part 5: a customer «Отвечать всем» admits by a LID alone). */
describe('the number of a LID', () => {
  it('is the number WAHA gives for it, or none when WAHA knows none', async () => {
    const { client, urls } = fakeWaha([
      json({ lid: `${LID}@lid`, pn: '996555000111@c.us' }),
      json({ lid: `${LID}@lid`, pn: null }),
      json({}, 404),
      json({ lid: `${LID}@lid`, pn: '120363012345678901@g.us' }),
    ]);

    expect(await client.numberOfLid(LID, signal)).toBe('996555000111');
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    // Anything but a person's number is none.
    expect(await client.numberOfLid(LID, signal)).toBeNull();
    expect(urls[0]).toBe(`${BASE}/api/default/lids/${LID}%40lid`);
  });

  it('fails without the LID in its message when WAHA does not answer', async () => {
    const { client } = fakeWaha([json({ message: `no ${LID}` }, 500)]);

    await expect(client.numberOfLid(LID, signal)).rejects.toThrow(
      'WAHA could not find the number of a LID: HTTP 500',
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts`

Expected: FAIL — `Test Files  2 failed (2)`, `Tests  8 failed | 9 passed (17)`: `client.numberOfLid is not a function` (два теста); исключение — `expected { outcome: 'admitted', …(3) } to deeply equal { outcome: 'dropped', …(2) }` (четыре события); любой номер и LID без сопоставления — `expected 'dropped' to be 'admitted'`.

- [ ] **Step 3: Причина `excluded`, приём по правилу, номер LID у WAHA**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/channel-intake.ts', [
    (
        """  /** A person's chat by a LID that is not one of a listed number. */
  'unknown-lid',
""",
        """  /** A person's chat by a LID that is not one of a listed number. */
  'unknown-lid',
  /** A person's chat whose number is an exception of «Отвечать всем» (stage 6, part 5). */
  'excluded',
""",
    ),
    (
        """ * kept at all — before anything is written, and without a call outside the process: the allow-list
 * comes from the settings' cache. The rest of the channel (what an event means, sending, files) is
 * its ChannelGateway, in the worker.
""",
        """ * kept at all — before anything is written, and without a call outside the process: the rule of
 * the contacts (ContactPolicy.cachedRule) comes from the settings' cache. The rest of the channel
 * (what an event means, sending, files) is its ChannelGateway, in the worker.
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-intake.ts', [
    (
        "import type { AppConfig } from '../../config/config.js';\nimport { InjectConfig } from '../../config/config.module.js';\n",
        "import type { AppConfig } from '../../config/config.js';\nimport { InjectConfig } from '../../config/config.module.js';\nimport { ContactPolicy, ruleAdmitsNumber } from '../../conversations/contact-policy.js';\n",
    ),
    (
        """ * The WhatsApp webhook as WAHA delivers it: the signature over the body as it came, the envelope,
 * and the chat — which must be a person whose number is on the allow-list (`whatsapp.allowedNumbers`)
 * for anything of the event to be kept. Everything else — the owner's other chats, groups,
 * statuses, channels, broadcast lists, and their receipts, edits, deletions and reactions — is
 * dropped here and only counted (stage 3, the owner's decision 3). The session's own configuration
 * filters statuses, groups, channels and broadcasts too (part 3); this check does not rely on it.
""",
        """ * The WhatsApp webhook as WAHA delivers it: the signature over the body as it came, the envelope,
 * and the chat — which must be a person the rule of the contacts admits (ContactPolicy, from the
 * settings' cache) for anything of the event to be kept: while «Отвечать всем» is off, a number on
 * the allow-list (`whatsapp.allowedNumbers`); while it is on (stage 6, part 5), any number but the
 * exceptions (`whatsapp.excludedNumbers`, dropped as `excluded`). Everything else — the owner's
 * other chats while the list is in force, groups, statuses, channels, broadcast lists, and their
 * receipts, edits, deletions and reactions — is dropped here and only counted (stage 3, the owner's
 * decision 3; groups never, 2026-10-12). The session's own configuration filters statuses, groups,
 * channels and broadcasts too (part 3); this check does not rely on it.
""",
    ),
    (
        """ * A chat by LID is admitted when it is the LID WAHA gave for a listed number (LidDirectory: the
 * worker resolves them, `whatsapp.contacts`) and that number is still on the list; a LID nobody
 * resolved is never admitted (closed by default). The session's status has no chat: it is kept
""",
        """ * A chat by LID is admitted when it is the LID WAHA gave for a listed number (LidDirectory: the
 * worker resolves them, `whatsapp.contacts`) and that number is still on the list; a LID nobody
 * resolved is never admitted while the list is in force (closed by default). While «Отвечать всем»
 * is on, the LID of an exception is dropped (the worker resolves the exceptions' LIDs the same
 * way), and a LID nobody resolved is admitted: the worker asks WAHA for its number when it reads
 * the event and drops the chat of an exception then (WahaEventReader). The session's status has no
 * chat: it is kept
""",
    ),
    (
        """export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly lids: LidDirectory,
    @Optional() @Inject(EventShapes) private readonly shapes?: EventShapes,
  ) {}
""",
        """export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;
  readonly #policy: ContactPolicy;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    settings: SettingsService,
    private readonly lids: LidDirectory,
    @Optional() @Inject(EventShapes) private readonly shapes?: EventShapes,
  ) {
    this.#policy = new ContactPolicy(settings);
  }
""",
    ),
    (
        """      case 'lid': {
        const resolved = await this.lids.numberOf(chat.lid);
        if (resolved === undefined) return dropped(label, 'unknown-lid');
        number = resolved;
        break;
      }
""",
        """      case 'lid': {
        const resolved = await this.lids.numberOf(chat.lid);
        if (resolved === undefined) {
          // «Отвечать всем»: a LID nobody resolved yet may be anyone's — the worker asks WAHA.
          if ((await this.#policy.cachedRule('whatsapp')).kind === 'all') {
            return admitted({ ...envelope.data, id, event });
          }
          return dropped(label, 'unknown-lid');
        }
        number = resolved;
        break;
      }
""",
    ),
    (
        """    const allowed = await this.settings.get('whatsapp.allowedNumbers');
    if (!allowed.includes(number)) return dropped(label, 'not-listed');
    return admitted({ ...envelope.data, id, event });
""",
        """    const rule = await this.#policy.cachedRule('whatsapp');
    if (!ruleAdmitsNumber(rule, number)) {
      return dropped(label, rule.kind === 'all' ? 'excluded' : 'not-listed');
    }
    return admitted({ ...envelope.data, id, event });
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-client.ts', [
    (
        "import { WAHA_SESSION } from './waha-intake.js';\n",
        "import { chatOf } from './waha-ids.js';\nimport { WAHA_SESSION } from './waha-intake.js';\n",
    ),
    (
        """  /**
   * Whether the chat (`<number>@c.us`, or `<lid>@lid`: GOWS stores some 1:1 chats under the LID)
""",
        """  /**
   * The number WAHA knows for a LID (`GET /api/{session}/lids/{lid}@lid`), or null when it knows
   * none, or gives anything but a person's number (stage 6, part 5: a customer «Отвечать всем»
   * admits by a LID nobody resolved yet).
   */
  async numberOfLid(lid: string, signal: AbortSignal): Promise<string | null> {
    const answer = await this.#json('find the number of a LID', LidSchema, {
      path: ['api', WAHA_SESSION, 'lids', `${lid}@lid`],
      signal,
      notFound: 'null',
    });
    const pn = answer?.pn ?? undefined;
    const chat = pn === undefined ? undefined : chatOf(pn);
    return chat?.kind === 'phone' ? chat.number : null;
  }

  /**
   * Whether the chat (`<number>@c.us`, or `<lid>@lid`: GOWS stores some 1:1 chats under the LID)
""",
    ),
])
print('intake follows the rule')
PY
```

Expected: `intake follows the rule`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts apps/api/src/channels/whatsapp/waha-intake.spec.ts apps/api/src/channels/whatsapp/waha-client.spec.ts`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  81 passed (81)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3371 passed (3371)`, `Test Files  352 passed (352)`; `typecheck`, `eslint`, `prettier`, `pnpm build` — код 0. Отступление прогона: `eslint` (`require-await`) — подделка `fetch` в `waha-client-lid-number.spec.ts` без `async` (`Promise.resolve`); то же исправлено в `waha-client-delete.spec.ts` задачи 7 до её применения. План исправлен, тест записан из плана заново.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/channel-intake.ts apps/api/src/channels/whatsapp/waha-intake.ts apps/api/src/channels/whatsapp/waha-client.ts apps/api/src/channels/whatsapp/waha-intake-answer-all.spec.ts apps/api/src/channels/whatsapp/waha-client-lid-number.spec.ts
git commit -m "feat(whatsapp): the webhook follows the rule of the contacts — while «Отвечать всем» is on any person's chat but the exceptions (counted as excluded), a LID nobody resolved left to the worker; the number of a LID from WAHA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Чтение события при «Отвечать всем» — новый контакт, `preexisting`, LID без номера, исключение не хранится

Worker читает принятое событие по правилу, сохранённому сейчас. При выключенном «Отвечать всем» — ровно как до части (`whatsapp_contacts`, списочные номера). При включённом (`WhatsAppNewContacts`): чат по номеру — этот номер; чат по LID — номер из `whatsapp_contacts` (LID исключений), из идентификаторов уже известного клиента или, для сообщения, — у WAHA (`numberOfLid`, ≤ 3 с; не ответил или не знает — клиент только по LID). Номер-исключение — событие отбрасывается (`excluded`) и **удаляется** из `channel_events`: чат исключения не хранится вовсе, даже если webhook не мог его узнать. Первое сообщение нового контакта (ни у одного клиента нет его идентификаторов) — один вопрос WAHA, было ли сообщение до подключения (`hasMessageBefore` по чатам номера и LID, ≤ 3 с на все): было — `preexisting`, диалог создаётся `human`; WAHA не ответил — тоже `preexisting` (лучше менеджер, чем бот старому клиенту). История до подключения отбрасывается раньше вопроса. `whatsapp_contacts` при этом не пишется: там остаются только номера настроек. Журнал — id события и «да/нет», без номера.

**Files:**
- Create: `apps/api/src/channels/whatsapp/whatsapp-new-contacts.ts`, `apps/api/test/answer-all-reading.int-spec.ts`
- Modify (скриптом): `apps/api/src/channels/whatsapp/waha-events.ts`, `apps/api/src/channels/channel-event-processor.ts`, `apps/api/src/channels/channel-gateway.ts`, `apps/api/src/channels/channels-worker.module.ts`

**Interfaces:**
- Produces: `WhatsAppNewContacts` (`rule()`, `contactOf(chat, excluded, resolve)`, `preexisting(identities, connectedAt, eventId)`), `NEW_CONTACT_TIMEOUT_MS = 3_000`; причина `dropped` `excluded` у `ChannelUpdate`; `WahaEventReader` принимает `WhatsAppNewContacts` необязательным вторым аргументом (без него — правило списка, как в прежних тестах).
- Consumes: `WahaClient.numberOfLid` (задача 3), `ContactPolicy.rule` (задача 2).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/answer-all-reading.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventProcessor } from '../src/channels/channel-event-processor.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WahaGateway } from '../src/channels/whatsapp/waha-gateway.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppNewContacts } from '../src/channels/whatsapp/whatsapp-new-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { envelope, messageAck, messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers and LIDs of this file: tests of other files never use them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(event: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...event };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: event.event, payload: kept };
}

/** WAHA as a new contact makes the worker ask it: the number of a LID, and the history of a chat. */
function fakeWaha(
  options: {
    numbers?: Map<string, string>;
    history?: Set<string>;
    down?: boolean;
    lidDown?: boolean;
  } = {},
) {
  const asked: string[] = [];
  const client = {
    numberOfLid: (lid: string) => {
      asked.push(`number ${lid}`);
      if (options.down === true || options.lidDown === true) {
        return Promise.reject(new Error(`fetch failed ${lid}`));
      }
      return Promise.resolve(options.numbers?.get(lid) ?? null);
    },
    hasMessageBefore: (chatId: string) => {
      asked.push(`history ${chatId}`);
      if (options.down === true) return Promise.reject(new Error(`fetch failed ${chatId}`));
      return Promise.resolve(options.history?.has(chatId) ?? false);
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

/**
 * The worker's reading of the events while «Отвечать всем» is on (stage 6, part 5): whom a chat
 * belongs to, whether a new contact is preexisting, and the chat of an exception kept nowhere.
 */
describe('reading the events of WhatsApp answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let queue: QueueService;
  let settings: SettingsService;
  let store: ConversationsStore;
  let answerAll = true;
  let excluded: string[] = [];
  /** The numbers and the LIDs a test used: their customers go after it. */
  const used: string[] = [];
  const events: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const readerOf = (client: WahaClient) =>
    new WahaEventReader(contacts, new WhatsAppNewContacts(db, client, contacts, settings, logger));
  const number = () => {
    const created = numberOf();
    used.push(created);
    return created;
  };
  const lid = () => {
    const created = lidOf();
    used.push(created);
    return created;
  };
  /** The one update of a message the customer wrote in `chat` now. */
  const readMessage = async (reader: WahaEventReader, chat: string) => {
    const updates = await reader.read(
      stored(envelope('message.any', wamessage({ chat, body: 'Здравствуйте' }))),
    );
    expect(updates).toHaveLength(1);
    return updates[0]!;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    settings = new SettingsService(
      {
        load: () =>
          Promise.resolve([
            { key: 'whatsapp.answerAll', value: answerAll },
            { key: 'whatsapp.excludedNumbers', value: excluded },
            { key: 'whatsapp.allowedNumbers', value: [] },
          ]),
      },
      { warn: () => undefined },
    );
    store = new ConversationsStore(pool, new ContactPolicy(settings));
  });

  // The account was connected long ago.
  beforeEach(async () => {
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
  });

  afterEach(async () => {
    if (events.length > 0) {
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
      events.length = 0;
    }
    if (used.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, used))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      used.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    answerAll = true;
    excluded = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('asks once whether a new contact wrote before the connection, and keeps nothing of it in whatsapp_contacts', async () => {
    const phone = number();
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'phone', externalId: phone }] },
    });
    expect(update.kind === 'inbound' && update.message.preexisting).toBeFalsy();
    expect(waha.asked).toEqual([`history ${phone}@c.us`]);
    expect(lines).toContainEqual({
      message: 'whatsapp new contact checked',
      fields: { eventId: expect.any(String) as unknown, preexisting: false },
    });
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, phone)),
    ).toEqual([]);
  });

  it('gives a contact that wrote before the connection to a manager', async () => {
    const phone = number();
    const waha = fakeWaha({ history: new Set([`${phone}@c.us`]) });

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);
    if (update.kind !== 'inbound') throw new Error(`read as ${update.kind}`);
    expect(update.message.preexisting).toBe(true);
    const outcome = await store.recordInbound(update.message);
    if (outcome.outcome === 'refused') throw new Error('refused');

    expect(
      await db
        .select({ mode: conversations.mode, preexisting: conversations.preexisting })
        .from(conversations)
        .where(eq(conversations.id, outcome.conversationId)),
    ).toEqual([{ mode: 'human', preexisting: true }]);
  });

  it('gives a new contact to a manager when WAHA does not answer, and logs no number', async () => {
    const phone = number();
    const waha = fakeWaha({ down: true });

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({ kind: 'inbound', message: { preexisting: true } });
    expect(lines).toContainEqual({
      message: 'whatsapp new contact not checked: WAHA did not answer',
      fields: { eventId: expect.any(String) as unknown },
    });
    expect(JSON.stringify(lines)).not.toContain(phone);
  });

  it('asks nothing about a customer it knows', async () => {
    const phone = number();
    await store.recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: messageIdOf(),
      type: 'text',
      text: 'Первое',
      occurredAt: new Date(),
    });
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${phone}@c.us`);

    expect(update).toMatchObject({ kind: 'inbound' });
    expect(update.kind === 'inbound' && update.message.preexisting).toBeFalsy();
    expect(waha.asked).toEqual([]);
  });

  it('asks WAHA for the number of a LID nobody resolved, and names the customer by both', async () => {
    const [phone, hidden] = [number(), lid()];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: {
        identities: [
          { kind: 'phone', externalId: phone },
          { kind: 'lid', externalId: hidden },
        ],
      },
    });
    expect(waha.asked).toEqual([
      `number ${hidden}`,
      `history ${phone}@c.us`,
      `history ${hidden}@lid`,
    ]);
  });

  it('keeps a customer WAHA has no number for by its LID alone, and its message is stored', async () => {
    const hidden = lid();
    const waha = fakeWaha();

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);
    if (update.kind !== 'inbound') throw new Error(`read as ${update.kind}`);
    expect(update.message.identities).toEqual([{ kind: 'lid', externalId: hidden }]);
    const outcome = await store.recordInbound(update.message);

    expect(outcome.outcome).toBe('created');
    if (outcome.outcome !== 'created') return;
    expect(
      await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, outcome.customerId)),
    ).toEqual([{ phone: null }]);
  });

  it('gives a new contact to a manager when WAHA does not tell the number of its LID: it may be an exception', async () => {
    const hidden = lid();
    const waha = fakeWaha({ lidDown: true });

    const update = await readMessage(readerOf(waha.client), `${hidden}@lid`);

    expect(update).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'lid', externalId: hidden }], preexisting: true },
    });
    expect(waha.asked).toEqual([`number ${hidden}`]);
    expect(lines).toContainEqual({
      message: 'whatsapp lid not resolved: WAHA did not answer',
      fields: {},
    });
    expect(JSON.stringify(lines)).not.toContain(hidden);
  });

  it('keeps nothing of an exception the webhook could not tell by its LID: the event goes too', async () => {
    const [phone, hidden] = [number(), lid()];
    excluded = [phone];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });
    const reader = readerOf(waha.client);
    const processor = new ChannelEventProcessor(
      db,
      [new WahaGateway(waha.client, reader, contacts, queue)],
      store,
      new MessageChanges(db, pool, new ContactPolicy(settings)),
      queue,
      settings,
      logger,
    );
    const { payload } = stored(
      envelope('message.any', wamessage({ chat: `${hidden}@lid`, body: 'Привет' })),
    );
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload,
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);

    await processor.process(row!.id);

    expect(await db.select().from(channelEvents).where(eq(channelEvents.id, row!.id))).toEqual([]);
    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(
          or(eq(customerIdentities.externalId, phone), eq(customerIdentities.externalId, hidden)),
        ),
    ).toEqual([]);
    expect(lines).toContainEqual({
      message: 'channel event applied',
      fields: { eventId: row!.id, update: 'dropped', outcome: 'excluded' },
    });
    expect(waha.asked).toEqual([`number ${hidden}`]);
  });

  it('drops a receipt of an exception too, without asking WAHA', async () => {
    const phone = number();
    excluded = [phone];
    const waha = fakeWaha();

    const updates = await readerOf(waha.client).read(
      stored(messageAck(`${phone}@c.us`, messageIdOf(), 3)),
    );

    expect(updates).toEqual([{ kind: 'dropped', reason: 'excluded' }]);
    expect(waha.asked).toEqual([]);
  });

  it('drops history the account had before the connection before WAHA is asked', async () => {
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await contacts.markConnected(new Date());
    const phone = number();
    const waha = fakeWaha();
    const old = Math.floor(Date.now() / 1000) - 24 * 60 * 60;

    const updates = await readerOf(waha.client).read(
      stored(envelope('message.any', wamessage({ chat: `${phone}@c.us`, timestamp: old }))),
    );

    expect(updates).toEqual([{ kind: 'dropped', reason: 'before-connection' }]);
    expect(waha.asked).toEqual([]);
  });

  it('reads by the allow-list while «Отвечать всем» is off: no WAHA, a LID nobody resolved is no customer', async () => {
    answerAll = false;
    const [phone, hidden] = [number(), lid()];
    const waha = fakeWaha({ numbers: new Map([[hidden, phone]]) });
    const reader = readerOf(waha.client);

    expect(await readMessage(reader, `${hidden}@lid`)).toEqual({
      kind: 'dropped',
      reason: 'unknown-chat',
    });
    expect(await readMessage(reader, `${phone}@c.us`)).toMatchObject({
      kind: 'inbound',
      message: { identities: [{ kind: 'phone', externalId: phone }] },
    });
    expect(waha.asked).toEqual([]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/answer-all-reading.int-spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  no tests`: `Cannot find module '../src/channels/whatsapp/whatsapp-new-contacts.js'`.

- [ ] **Step 3: Новые контакты, чтение события, удаление события исключения**

Создайте `apps/api/src/channels/whatsapp/whatsapp-new-contacts.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  type ContactIdentity,
  ContactPolicy,
  type ContactRule,
} from '../../conversations/contact-policy.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { customerIdentities } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { WahaClient } from './waha-client.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest WAHA is asked about a new contact, per question (the map of stage 6: ≤ 3 s). */
export const NEW_CONTACT_TIMEOUT_MS = 3_000;

/** A person's chat, by its number or by its LID. */
export type PersonChat = { kind: 'phone'; number: string } | { kind: 'lid'; lid: string };

/** A person's chat while «Отвечать всем» is on: who it is, as far as is known. */
export interface AnsweredContact {
  /** Its number first, then its LID; at least one. */
  identities: ContactIdentity[];
  /** A customer has one of these identities already: not a new contact. */
  known: boolean;
  /**
   * WAHA was asked the number of its LID and did not answer: whose chat it is — an exception's
   * too — is not known; a new contact then begins as a manager's (WahaEventReader).
   */
  unresolved?: true;
}

/**
 * Who writes while «Отвечать всем» is on (stage 6, part 5; spec, section 8): the worker's side of
 * a person's chat the webhook admitted (WahaEventReader asks it). No contact is imported when the
 * number is linked: what the platform needs of a contact is asked when its first message comes.
 *
 * - The number of a chat by LID: the one `whatsapp_contacts` has for it (the LIDs of the
 *   exceptions, which `whatsapp.contacts` resolves), else that of the customer the LID is known
 *   for, else — for a message, not a receipt — WAHA's (`numberOfLid`, NEW_CONTACT_TIMEOUT_MS). A
 *   LID WAHA has no number for, or WAHA that does not answer: the customer is known by its LID
 *   alone; the AI answers it at its LID (ContactPolicy), its lead has no phone — but a new contact
 *   WAHA did not answer about begins as a manager's (`unresolved`: it may be an exception).
 * - An exception (`whatsapp.excludedNumbers`): `excluded` — the reader drops the event and the
 *   pipeline deletes it (the chat of an exception is kept nowhere).
 * - Whether a new contact — none of its identities is a customer's — talked to the account before
 *   it was connected (`preexisting`, spec, section 8): one question about its chats (`<number>@c.us`
 *   and `<lid>@lid`) within NEW_CONTACT_TIMEOUT_MS. WAHA that does not answer or is not
 *   configured: preexisting too — better a manager than the AI to an old client of the agency.
 *
 * Nothing is written here: the identities go to the customer with the message (ConversationsStore),
 * the mark to its conversation. The log names our id of the event and a yes or a no — never a
 * number, a LID or an error of WAHA (it may carry the address asked).
 */
@Injectable()
export class WhatsAppNewContacts {
  readonly #policy: ContactPolicy;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    settings: SettingsService,
    @InjectPinoLogger(WhatsAppNewContacts.name) private readonly logger: PinoLogger,
  ) {
    this.#policy = new ContactPolicy(settings);
  }

  /** The rule of the contacts as it is stored now. */
  rule(): Promise<ContactRule> {
    return this.#policy.rule('whatsapp');
  }

  /**
   * The contact behind a person's chat, or `excluded`. `resolve`: a LID no row names is asked of
   * WAHA (a message); otherwise (a receipt, an edit, a reaction) it stays a LID.
   */
  async contactOf(
    chat: PersonChat,
    excluded: readonly string[],
    resolve: boolean,
  ): Promise<AnsweredContact | 'excluded'> {
    const lid = chat.kind === 'lid' ? chat.lid : undefined;
    let number = chat.kind === 'phone' ? chat.number : undefined;
    let unresolved = false;
    if (lid !== undefined) {
      number = (await this.contacts.numberOfLid(lid)) ?? (await this.#numberOfCustomerLid(lid));
      if (number === undefined && resolve) {
        const asked = await this.#askNumber(lid);
        number = asked.number;
        unresolved = asked.failed;
      }
    }
    if (number !== undefined && excluded.includes(number)) return 'excluded';
    const identities: ContactIdentity[] = [
      ...(number === undefined ? [] : [{ kind: 'phone' as const, externalId: number }]),
      ...(lid === undefined ? [] : [{ kind: 'lid' as const, externalId: lid }]),
    ];
    return {
      identities,
      known: await this.#known(identities),
      ...(unresolved ? { unresolved: true as const } : {}),
    };
  }

  /** Whether a new contact talked to the account before `connectedAt`; true when WAHA cannot say. */
  async preexisting(
    identities: readonly ContactIdentity[],
    connectedAt: Date,
    eventId: string,
  ): Promise<boolean> {
    if (this.client === null) {
      this.logger.warn({ eventId }, 'whatsapp new contact not checked: WAHA is not configured');
      return true;
    }
    const signal = AbortSignal.timeout(NEW_CONTACT_TIMEOUT_MS);
    try {
      for (const identity of identities) {
        const chat =
          identity.kind === 'phone' ? `${identity.externalId}@c.us` : `${identity.externalId}@lid`;
        if (await this.client.hasMessageBefore(chat, connectedAt, signal)) {
          this.logger.info({ eventId, preexisting: true }, 'whatsapp new contact checked');
          return true;
        }
      }
    } catch {
      this.logger.warn({ eventId }, 'whatsapp new contact not checked: WAHA did not answer');
      return true;
    }
    this.logger.info({ eventId, preexisting: false }, 'whatsapp new contact checked');
    return false;
  }

  /** The number of the customer a LID is known for (its oldest), if it has one. */
  async #numberOfCustomerLid(lid: string): Promise<string | undefined> {
    const byLid = alias(customerIdentities, 'by_lid');
    const [row] = await withoutCustomerData('read the number of a LID', () =>
      this.db
        .select({ number: customerIdentities.externalId })
        .from(byLid)
        .innerJoin(
          customerIdentities,
          and(
            eq(customerIdentities.customerId, byLid.customerId),
            eq(customerIdentities.channel, 'whatsapp'),
            eq(customerIdentities.kind, 'phone'),
          ),
        )
        .where(and(eq(byLid.channel, 'whatsapp'), eq(byLid.kind, 'lid'), eq(byLid.externalId, lid)))
        .orderBy(asc(customerIdentities.createdAt))
        .limit(1),
    );
    return row?.number;
  }

  /**
   * The number WAHA knows for a LID — none when it knows none; `failed` when WAHA did not answer or
   * is not configured (who the contact is is not known then).
   */
  async #askNumber(lid: string): Promise<{ number?: string; failed: boolean }> {
    if (this.client === null) return { failed: true };
    try {
      const number = await this.client.numberOfLid(
        lid,
        AbortSignal.timeout(NEW_CONTACT_TIMEOUT_MS),
      );
      return number === null ? { failed: false } : { number, failed: false };
    } catch {
      this.logger.warn({}, 'whatsapp lid not resolved: WAHA did not answer');
      return { failed: true };
    }
  }

  /** Whether a customer has one of the identities already. */
  async #known(identities: readonly ContactIdentity[]): Promise<boolean> {
    const [row] = await withoutCustomerData('find a customer', () =>
      this.db
        .select({ id: customerIdentities.customerId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.channel, 'whatsapp'),
            or(
              ...identities.map((identity) =>
                and(
                  eq(customerIdentities.kind, identity.kind),
                  eq(customerIdentities.externalId, identity.externalId),
                ),
              ),
            ),
          ),
        )
        .limit(1),
    );
    return row !== undefined;
  }
}
```

Затем правка скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/whatsapp/waha-events.ts', [
    (
        "import { Injectable } from '@nestjs/common';\n",
        "import { Injectable, Optional } from '@nestjs/common';\n",
    ),
    (
        "import { WhatsAppContacts } from './whatsapp-contacts.js';\n",
        "import { WhatsAppContacts } from './whatsapp-contacts.js';\nimport { WhatsAppNewContacts } from './whatsapp-new-contacts.js';\n",
    ),
    (
        """/** The customer behind a chat: the listed number and the LID WAHA gave for it, if any. */
interface Customer {
  number: string;
  identities: ContactIdentity[];
  preexisting: boolean;
}
""",
        """/**
 * The customer behind a chat: its identities (the number first, then the LID), whether it is known
 * to be preexisting, and — while «Отвечать всем» is on — whether none of its identities is a
 * customer's yet (a new contact: WAHA is asked whether it is preexisting).
 */
interface Customer {
  identities: ContactIdentity[];
  preexisting: boolean;
  isNew?: boolean;
}
""",
    ),
    (
        """ * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first.
""",
        """ * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first. While «Отвечать всем» is on (stage 6, part
 * 5; WhatsAppNewContacts) any person's chat is a customer's but an exception's — every event of an
 * exception is `dropped` as `excluded`, and its stored event goes (ChannelEventProcessor); a LID no
 * row names is asked of WAHA for a message (≤ 3 s), and a new contact's first message, once it is
 * no history, makes WAHA say whether it is preexisting (≤ 3 s; no answer — preexisting).
""",
    ),
    (
        """export class WahaEventReader {
  constructor(private readonly contacts: WhatsAppContacts) {}
""",
        """export class WahaEventReader {
  constructor(
    private readonly contacts: WhatsAppContacts,
    /** «Отвечать всем»; none — the allow-list only (the tests of stages 3–5). */
    @Optional() private readonly answering?: WhatsAppNewContacts,
  ) {}
""",
    ),
    (
        """        if ((await this.#customerOf(event, ack)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, ack);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """        if ((await this.#customerOf(event, edited)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, edited);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """        if ((await this.#customerOf(event, sides)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, sides);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """        if ((await this.#customerOf(event, reaction)) === undefined) return [];
""",
        """        const known = await this.#customerOf(event, reaction);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """    const customer = await this.#customerOf(event, message);
    if (customer === undefined) return [{ kind: 'dropped', reason: 'unknown-chat' }];
""",
        """    const customer = await this.#customerOf(event, message, true);
    if (customer === undefined) return [{ kind: 'dropped', reason: 'unknown-chat' }];
    if (customer === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
""",
    ),
    (
        """    if (isHistory(occurredAt, connectedAt, event.receivedAt ?? new Date())) {
      return [{ kind: 'dropped', reason: 'before-connection' }];
    }
""",
        """    if (isHistory(occurredAt, connectedAt, event.receivedAt ?? new Date())) {
      return [{ kind: 'dropped', reason: 'before-connection' }];
    }
    // «Отвечать всем»: the customer's first message of a new contact — did the account talk to it
    // before it was connected? Asked once, now, before its conversation is made.
    const preexisting =
      customer.preexisting ||
      (customer.isNew === true &&
        !message.fromMe &&
        this.answering !== undefined &&
        (await this.answering.preexisting(customer.identities, connectedAt, event.id)));
""",
    ),
    (
        """        message: { ...common, ...(customer.preexisting ? { preexisting: true } : {}) },
""",
        """        message: { ...common, ...(preexisting ? { preexisting: true } : {}) },
""",
    ),
    (
        """  /** The listed customer behind the chat of a message, or undefined for any chat that is not one. */
  async #customerOf(event: StoredChannelEvent, sides: MessageSides): Promise<Customer | undefined> {
    const chat = chatOf(this.#chatOf(event, sides));
    let number: string | undefined;
""",
        """  /**
   * The customer behind the chat of a message. By the allow-list: the listed customer, or undefined
   * for any chat that is not one. While «Отвечать всем» is on: any person (WhatsAppNewContacts) —
   * `excluded` for an exception; `resolve` — a LID no row names is asked of WAHA (a message).
   */
  async #customerOf(
    event: StoredChannelEvent,
    sides: MessageSides,
    resolve = false,
  ): Promise<Customer | 'excluded' | undefined> {
    const chat = chatOf(this.#chatOf(event, sides));
    if (this.answering !== undefined && (chat.kind === 'phone' || chat.kind === 'lid')) {
      const rule = await this.answering.rule();
      if (rule.kind === 'all') {
        const contact = await this.answering.contactOf(chat, rule.excluded, resolve);
        if (contact === 'excluded') return 'excluded';
        // A new contact whose LID WAHA did not resolve may be an exception's: a manager's.
        return {
          identities: contact.identities,
          preexisting: contact.unresolved === true && !contact.known,
          isNew: !contact.known,
        };
      }
    }
    let number: string | undefined;
""",
    ),
    (
        """    return {
      number,
      identities: [
        { kind: 'phone', externalId: number },
""",
        """    return {
      identities: [
        { kind: 'phone', externalId: number },
""",
    ),
])
edit('apps/api/src/channels/channel-gateway.ts', [
    (
        """ * id of the event and nothing of the message): `before-connection` — history the account had before
 * the number was linked (spec, section 8); `unknown-chat` — a chat that is no listed customer's.
 */
export type DropReason = 'before-connection' | 'unknown-chat';
""",
        """ * id of the event and nothing of the message): `before-connection` — history the account had before
 * the number was linked (spec, section 8); `unknown-chat` — a chat that is no listed customer's;
 * `excluded` — the chat of an exception of «Отвечать всем» (stage 6, part 5): its event is deleted.
 */
export type DropReason = 'before-connection' | 'unknown-chat' | 'excluded';
""",
    ),
    (
        """   * What the event means; none for an event that changes nothing. Reads the payload and what the
   * platform knows of the channel's contacts (WhatsApp: the LIDs of the listed numbers) — no call
   * outside the process and the database. Throws ChannelEventShapeError for a form it does not read.
""",
        """   * What the event means; none for an event that changes nothing. Reads the payload and what the
   * platform knows of the channel's contacts (WhatsApp: the LIDs of the listed numbers) — no call
   * outside the process and the database, but WhatsApp's about the first message of a new contact
   * while «Отвечать всем» is on (stage 6, part 5: its number, whether it is preexisting; ≤ 3 s
   * each, a failure is an answer, never an error). Throws ChannelEventShapeError for a form it does
   * not read.
""",
    ),
])
edit('apps/api/src/channels/channel-event-processor.ts', [
    (
        """      case 'dropped':
        // Nothing is written: the line of the log says why.
        return update.reason;
""",
        """      case 'dropped':
        // Nothing is written: the line of the log says why. The chat of an exception of «Отвечать
        // всем» is kept nowhere (stage 6, part 5): its event goes too.
        if (update.reason === 'excluded') {
          await this.db.delete(channelEvents).where(eq(channelEvents.id, eventId));
        }
        return update.reason;
""",
    ),
])
edit('apps/api/src/channels/channels-worker.module.ts', [
    (
        "import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';\n",
        "import { WhatsAppContactsSync } from './whatsapp/whatsapp-contacts-sync.js';\nimport { WhatsAppNewContacts } from './whatsapp/whatsapp-new-contacts.js';\n",
    ),
    (
        """        WhatsAppContacts,
        WahaEventReader,
""",
        """        WhatsAppContacts,
        // «Отвечать всем» (stage 6, part 5): who a new contact is, as the reader asks it.
        WhatsAppNewContacts,
        WahaEventReader,
""",
    ),
])
print('reading answers all')
PY
```

Expected: `reading answers all`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/answer-all-reading.int-spec.ts apps/api/test/waha-events.int-spec.ts apps/api/test/waha-pipeline.int-spec.ts apps/api/test/channel-event-processor.int-spec.ts`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  53 passed (53)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3382 passed (3382)`, `Test Files  353 passed (353)`; `typecheck`, `eslint`, `prettier`, `pnpm build` — код 0. Отступление прогона: `eslint` — `beforeAll` без `await` не `async`, `expect.any(String) as unknown` в ожидаемых строках журнала (`no-unsafe-assignment`). План исправлен, тест записан из плана заново.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/whatsapp/whatsapp-new-contacts.ts apps/api/src/channels/whatsapp/waha-events.ts apps/api/src/channels/channel-event-processor.ts apps/api/src/channels/channel-gateway.ts apps/api/src/channels/channels-worker.module.ts apps/api/test/answer-all-reading.int-spec.ts
git commit -m "feat(whatsapp): while «Отвечать всем» is on the worker asks WAHA once about a new contact (preexisting, else a manager's; the number of a LID), keeps a customer by its LID alone and deletes the event of an exception

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Задачи worker по правилу — LID исключений, профили недавних клиентов, сверка по диалогам за сутки, потери, «Обновить все» задачей на диалог

Места worker, читавшие `whatsapp.allowedNumbers` напрямую, переходят на правило (`ContactPolicy`), при выключенном «Отвечать всем» — ровно как до части:

- `whatsapp.contacts`: при включённом — в `whatsapp_contacts` только исключения и их LID (по ним webhook отбрасывает чат исключения по LID); `preexisting` для них не спрашивается; профили — клиентов с сообщением за 7 дней (`refreshRecent`, не больше 3 за запуск, как раньше), не исключений, только по номеру;
- сверка (`channel.reconcile`): при включённом — чаты диалогов с сообщением за последние сутки (номер и LID клиента; клиент только с LID — его LID), до 30 клиентов за запуск (время вышло — остальные в следующий прогон, окно не двигается), кроме исключений; «Обновить» одного диалога сверяет его контакт (`reconcileContact`, в том числе клиента только с LID);
- счёт потерянных сообщений (полоса «Каналов», тревога `lost_messages`): при включённом — по всем событиям сообщений за сутки (все они — чаты, которые платформа принимает: исключения не хранятся);
- «Обновить все»: при включённом — по задаче `conversation.refresh` на каждый диалог с сообщением за сутки (ключ — id диалога, до 50; они идут друг за другом, как «Обновить» одного), результат — сколько задач поставлено.

**Files:**
- Create: `apps/api/test/answer-all-jobs.int-spec.ts`
- Modify (скриптом): `apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts`, `apps/api/src/channels/whatsapp/whatsapp-profiles.ts`, `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts`, `apps/api/src/channels/whatsapp/lost-messages.ts`, `apps/api/src/channels/whatsapp/conversation-refresh.ts`

**Interfaces:**
- Produces: `WhatsAppProfiles.refreshRecent(excluded, now?)`, `PROFILE_RECENT_DAYS = 7`, `PROFILE_RECENT_MAX = 500`; `WhatsAppReconciler.reconcileContact({ number, lid }, now?)` (`reconcileNumber(number)` — то же для номера), `RECONCILE_CONTACTS_MAX = 30`; `LostMessages.count(chats | null, …)` (`null` — все чаты); `REFRESH_RECENT_MS` (сутки); `ConversationRefresher` принимает `QueueService` необязательным последним аргументом.
- Consumes: `ContactPolicy`, `ruleAdmits`, `ruleAddresses` (задача 2).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/answer-all-jobs.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import { ConversationRefresher } from '../src/channels/whatsapp/conversation-refresh.js';
import { LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import {
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { type ContactIdentity, ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelWatchRow,
  channelEvents,
  channelWatch,
  conversations,
  customerIdentities,
  customers,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { CONVERSATION_REFRESH_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers and LIDs of this file: tests of other files never use them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9964${tail()}`;
const lidOf = () => `55${tail()}${tail()}`.slice(0, 15);
const DAY = 24 * 60 * 60_000;

/**
 * The jobs of the worker while «Отвечать всем» is on (stage 6, part 5): the LIDs of the exceptions,
 * the profiles of recent customers, the reconcile of the conversations of the last day, the lost
 * messages of every chat, «Обновить все» as a job per conversation.
 */
describe('the jobs of WhatsApp answering all', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let contacts: WhatsAppContacts;
  let settings: SettingsService;
  let store: ConversationsStore;
  let answerAll = true;
  let excluded: string[] = [];
  let watch: ChannelWatchRow | undefined;
  let startedAt: Date;
  /** The numbers and the LIDs a test used: their customers and contacts go after it. */
  const used: string[] = [];
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const number = () => {
    const created = numberOf();
    used.push(created);
    return created;
  };
  const lid = () => {
    const created = lidOf();
    used.push(created);
    return created;
  };
  /** A customer named so who wrote `daysAgo` ago: its conversation. */
  const customer = async (identities: ContactIdentity[], daysAgo = 0) => {
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities,
      externalId: messageIdOf(),
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(Date.now() - daysAgo * DAY),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    if (daysAgo > 0) {
      const at = new Date(Date.now() - daysAgo * DAY);
      await db
        .update(conversations)
        .set({ lastMessageAt: at, lastCustomerMessageAt: at })
        .where(eq(conversations.id, outcome.conversationId));
    }
    return outcome.conversationId;
  };
  /** WAHA as the jobs ask it: a working session, the LIDs of numbers, the messages of chats. */
  const fakeWaha = (options: { lids?: Map<string, string>; chats?: Record<string, unknown[]> }) => {
    const asked: string[] = [];
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      lidOf: (phone: string) => {
        asked.push(`lid ${phone}`);
        return Promise.resolve(options.lids?.get(phone) ?? null);
      },
      hasMessageBefore: (chatId: string) => {
        asked.push(`history ${chatId}`);
        return Promise.resolve(false);
      },
      recentMessages: (chatId: string) => {
        asked.push(`messages ${chatId}`);
        return Promise.resolve(options.chats?.[chatId] ?? []);
      },
    };
    return { client: client as unknown as WahaClient, asked };
  };
  const reconciler = (client: WahaClient) =>
    new WhatsAppReconciler(
      client,
      db,
      new ChannelWatch(db, queue),
      contacts,
      settings,
      queue,
      logger,
    );

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    contacts = new WhatsAppContacts(db);
    settings = new SettingsService(
      {
        load: () =>
          Promise.resolve([
            { key: 'whatsapp.answerAll', value: answerAll },
            { key: 'whatsapp.excludedNumbers', value: excluded },
            { key: 'whatsapp.allowedNumbers', value: [] },
          ]),
      },
      { warn: () => undefined },
    );
    store = new ConversationsStore(pool, new ContactPolicy(settings));
    // The window of the reconcile is this file's: what another file recorded is put back after.
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  beforeEach(async () => {
    startedAt = new Date();
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
  });

  afterEach(async () => {
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN (${CONVERSATION_REFRESH_QUEUE}, 'webhook.process') AND created_on >= ${startedAt}`,
    );
    await db
      .delete(channelEvents)
      .where(
        and(
          sql`${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`}`,
          gte(channelEvents.receivedAt, startedAt),
        ),
      );
    if (used.length > 0) {
      const owners = (
        await db
          .select({ id: customerIdentities.customerId })
          .from(customerIdentities)
          .where(inArray(customerIdentities.externalId, used))
      ).map((row) => row.id);
      if (owners.length > 0) {
        await db.delete(conversations).where(inArray(conversations.customerId, owners));
        await db.delete(customers).where(inArray(customers.id, owners));
      }
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, used));
      used.length = 0;
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    answerAll = true;
    excluded = [];
    lines.length = 0;
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await pool.end();
  });

  it('keeps the exceptions and their LIDs in whatsapp_contacts, asks nothing of their history, and refreshes the recent profiles', async () => {
    const [allowed, first, second] = [number(), number(), number()];
    const firstLid = lid();
    await contacts.save({ number: allowed, lid: null, preexisting: false });
    excluded = [first, second];
    const waha = fakeWaha({ lids: new Map([[first, firstLid]]) });
    const recent: (readonly string[])[] = [];
    const profiles = {
      refresh: () => Promise.reject(new Error('the allow-list is not read')),
      refreshRecent: (numbers: readonly string[]) => {
        recent.push(numbers);
        return Promise.resolve({ checked: 0, failed: 0 });
      },
    } as unknown as WhatsAppProfiles;

    await new WhatsAppContactsSync(waha.client, contacts, settings, logger, profiles).run();

    expect(await contacts.contactOf(first)).toEqual({ lid: firstLid, preexisting: false });
    expect(await contacts.contactOf(second)).toEqual({ lid: undefined, preexisting: false });
    expect(
      (await db.select().from(whatsappContacts).where(inArray(whatsappContacts.number, used))).map(
        (row) => [row.number, row.preexisting],
      ),
    ).toEqual(
      expect.arrayContaining([
        [first, null],
        [second, null],
      ]),
    );
    expect(await contacts.contactOf(allowed)).toBeUndefined();
    expect(waha.asked.filter((call) => call.startsWith('history'))).toEqual([]);
    expect(recent).toEqual([[first, second]]);
  });

  it('asks about the profiles of the customers who wrote within a week, by number, never of an exception', async () => {
    const [fresh, old, out] = [number(), number(), number()];
    const hidden = lid();
    await customer([{ kind: 'phone', externalId: fresh }], 1);
    await customer([{ kind: 'phone', externalId: old }], 10);
    await customer([{ kind: 'phone', externalId: out }]);
    await customer([{ kind: 'lid', externalId: hidden }]);
    const profiles = new WhatsAppProfiles(db, fakeWaha({}).client, null, logger);
    const asked: (readonly string[])[] = [];
    profiles.refresh = (numbers: readonly string[]) => {
      asked.push(numbers);
      return Promise.resolve({ checked: 0, failed: 0 });
    };

    await profiles.refreshRecent([out]);

    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(fresh);
    expect(asked[0]).not.toContain(old);
    expect(asked[0]).not.toContain(out);
    expect(asked[0]).not.toContain(hidden);
  });

  it('reconciles the chats of the conversations of the last day — by number and LID, a LID alone too — but no exception', async () => {
    const [both, stale, out] = [number(), number(), number()];
    const [bothLid, alone] = [lid(), lid()];
    await customer([
      { kind: 'phone', externalId: both },
      { kind: 'lid', externalId: bothLid },
    ]);
    await customer([{ kind: 'lid', externalId: alone }]);
    await customer([{ kind: 'phone', externalId: stale }], 2);
    await customer([{ kind: 'phone', externalId: out }]);
    excluded = [out];
    const lost = messageIdOf();
    const waha = fakeWaha({
      chats: {
        [`${alone}@lid`]: [
          {
            ...wamessage({
              chat: `${alone}@lid`,
              id: lost,
              body: 'Потерянное',
              timestamp: Math.floor(Date.now() / 1000) - 300,
            }),
            to: null,
          },
        ],
      },
    });

    await reconciler(waha.client).run();

    expect(waha.asked).toEqual(
      expect.arrayContaining([
        `messages ${both}@c.us`,
        `messages ${bothLid}@lid`,
        `messages ${alone}@lid`,
      ]),
    );
    expect(waha.asked).not.toContain(`messages ${stale}@c.us`);
    expect(waha.asked).not.toContain(`messages ${out}@c.us`);
    expect(
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${lost}`)),
    ).toHaveLength(1);
  });

  it('stops reading when the time of its run is spent, without failing, and the window stays', async () => {
    await customer([{ kind: 'phone', externalId: number() }]);
    await customer([{ kind: 'phone', externalId: number() }]);
    const asked: string[] = [];
    const slow = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string, _from: Date, _limit: number, signal: AbortSignal) => {
        asked.push(chatId);
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        });
      },
    } as unknown as WahaClient;

    await expect(reconciler(slow).run(new Date(), 300)).resolves.toBeUndefined();

    expect(asked).toHaveLength(1);
    const [row] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    expect(row?.reconciledAt ?? null).toBeNull();
    expect(lines.map((line) => line.message)).toContain('whatsapp reconcile ran out of time');
  });

  it('reconciles one contact known by its LID alone for «Обновить», and never an exception', async () => {
    const out = number();
    const alone = lid();
    excluded = [out];
    const waha = fakeWaha({});

    expect(await reconciler(waha.client).reconcileContact({ number: null, lid: alone })).toEqual(
      [],
    );
    expect(await reconciler(waha.client).reconcileContact({ number: out, lid: null })).toEqual([]);

    expect(waha.asked).toEqual([`messages ${alone}@lid`]);
  });

  it('queues «Обновить все» as a job per conversation of the last day, keyed by the conversation', async () => {
    const recent = await customer([{ kind: 'phone', externalId: number() }]);
    const alone = await customer([{ kind: 'lid', externalId: lid() }]);
    const stale = await customer([{ kind: 'phone', externalId: number() }], 2);
    const refresher = new ConversationRefresher(
      db,
      new ContactPolicy(settings),
      settings,
      contacts,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      logger,
      queue,
    );

    const counts = await refresher.refresh({});

    const keys = (
      await db.execute<{ key: string }>(
        sql`SELECT singleton_key AS key FROM pgboss.job WHERE name = ${CONVERSATION_REFRESH_QUEUE} AND created_on >= ${startedAt}`,
      )
    ).rows.map((row) => row.key);
    expect(keys).toEqual(expect.arrayContaining([recent, alone]));
    expect(keys).not.toContain(stale);
    expect(counts).toMatchObject({ events: 0, messages: 0, files: 0, failed: 0 });
    expect(counts.conversations).toBe(keys.length);
    expect(lines).toContainEqual({
      message: 'conversation refreshes queued',
      fields: { queued: keys.length, all: true },
    });
  });

  it('counts the lost messages of every chat, and of none by an empty allow-list', async () => {
    const lost = new LostMessages(db, settings, contacts);
    const before = await lost.countListed();
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `${RECONCILE_SOURCE_PREFIX}${randomUUID()}`,
        event: 'message.any',
        payload: {
          timestamp: Date.now(),
          payload: wamessage({ chat: `${number()}@c.us`, body: 'Не сохранено' }),
        },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });

    expect(await lost.countListed()).toBe(before + 1);
    answerAll = false;
    expect(await lost.countListed()).toBe(0);
    await db.delete(channelEvents).where(eq(channelEvents.id, row!.id));
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/answer-all-jobs.int-spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  6 failed (6)`: `Error: the allow-list is not read` (синхронизация читала список); `profiles.refreshRecent is not a function`; `reconciler(...).reconcileContact is not a function`; сверка — `expected [] to deeply equal ArrayContaining{…}` (чаты диалогов не читались); «Обновить все» — `expected [] to deeply equal ArrayContaining{…}`; потери — `expected +0 to be 1`.

- [ ] **Step 3: Задачи по правилу**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts', [
    (
        "import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';\n",
        "import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';\nimport { ContactPolicy, type ContactRule } from '../../conversations/contact-policy.js';\n",
    ),
    (
        """/**
 * `whatsapp.contacts` (stage 3, part 3): learns from WAHA what the listed numbers need, and only
""",
        """/**
 * The numbers `whatsapp_contacts` holds by the rule of the contacts: the allowed ones, or — while
 * «Отвечать всем» is on — the exceptions, whose chats the webhook drops by their LIDs too.
 */
function numbersOf(rule: ContactRule): readonly string[] {
  return rule.kind === 'list' ? rule.numbers : rule.excluded;
}

/**
 * `whatsapp.contacts` (stage 3, part 3): learns from WAHA what the listed numbers need, and only
""",
    ),
    (
        """ * is one line of the log with the count (the «Каналы» section shows it too); never a failure of the
 * run.
 */
""",
        """ * is one line of the log with the count (the «Каналы» section shows it too); never a failure of the
 * run.
 *
 * While «Отвечать всем» is on (stage 6, part 5) the numbers are the exceptions: their LIDs only —
 * never whether they are preexisting (no exception is answered); the allowed numbers are forgotten.
 * The profiles then are those of the customers who wrote within a week (WhatsAppProfiles
 * .refreshRecent): a new contact is asked about when its first message comes (WhatsAppNewContacts).
 */
""",
    ),
    (
        """export class WhatsAppContactsSync {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    @InjectPinoLogger(WhatsAppContactsSync.name) private readonly logger: PinoLogger,
    @Optional() private readonly profiles?: WhatsAppProfiles,
    @Optional() private readonly lost?: LostMessages,
  ) {}

  async run(): Promise<void> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    let removed = await this.contacts.keepOnly(numbers);
""",
        """export class WhatsAppContactsSync {
  readonly #policy: ContactPolicy;

  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    private readonly contacts: WhatsAppContacts,
    settings: SettingsService,
    @InjectPinoLogger(WhatsAppContactsSync.name) private readonly logger: PinoLogger,
    @Optional() private readonly profiles?: WhatsAppProfiles,
    @Optional() private readonly lost?: LostMessages,
  ) {
    this.#policy = new ContactPolicy(settings);
  }

  async run(): Promise<void> {
    const rule = await this.#policy.rule('whatsapp');
    const numbers = numbersOf(rule);
    let removed = await this.contacts.keepOnly(numbers);
""",
    ),
    (
        """        let preexisting = known.get(number)?.preexisting ?? null;
        if (preexisting === null && connectedAt !== undefined) {
""",
        """        let preexisting = known.get(number)?.preexisting ?? null;
        // An exception of «Отвечать всем» is never answered: whether it is preexisting is not asked.
        if (rule.kind === 'list' && preexisting === null && connectedAt !== undefined) {
""",
    ),
    (
        """    const current = await this.settings.current('whatsapp.allowedNumbers');
    removed += await this.contacts.keepOnly(current);
    await this.profiles?.refresh(current);
""",
        """    const current = await this.#policy.rule('whatsapp');
    removed += await this.contacts.keepOnly(numbersOf(current));
    if (current.kind === 'list') await this.profiles?.refresh(current.numbers);
    else await this.profiles?.refreshRecent(current.excluded);
""",
    ),
])
edit('apps/api/src/channels/whatsapp/whatsapp-profiles.ts', [
    (
        "import { and, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';\n",
        "import { and, desc, eq, gte, inArray, isNull, lt, max, or, sql } from 'drizzle-orm';\n",
    ),
    (
        "import { customerIdentities, customers, whatsappContacts } from '../../db/schema.js';\n",
        "import { conversations, customerIdentities, customers, whatsappContacts } from '../../db/schema.js';\n",
    ),
    (
        """/** A profile whose refresh failed is asked about again after this, not on every run. */
""",
        """/** «Отвечать всем»: the profiles kept fresh are those of the customers who wrote within this many days. */
export const PROFILE_RECENT_DAYS = 7;
/** The most numbers of recent customers one run looks through (those who wrote last first). */
export const PROFILE_RECENT_MAX = 500;

/** A profile whose refresh failed is asked about again after this, not on every run. */
""",
    ),
    (
        """  async #refreshOne(
    client: WahaClient,
""",
        """  /**
   * While «Отвечать всем» is on (stage 6, part 5; the numbers of the allow-list are not read then):
   * refreshes, as `refresh` does, the due profiles of the customers who wrote within
   * PROFILE_RECENT_DAYS — by their numbers (PROFILE_RECENT_MAX, those who wrote last first), never
   * an exception's (`excluded`); a customer known by its LID alone has no profile asked about.
   * Never throws.
   */
  async refreshRecent(
    excluded: readonly string[],
    now = new Date(),
  ): Promise<{ checked: number; failed: number }> {
    let numbers: string[];
    try {
      const rows = await withoutCustomerData('read the recent customers', () =>
        this.db
          .select({ number: customerIdentities.externalId })
          .from(conversations)
          .innerJoin(
            customerIdentities,
            and(
              eq(customerIdentities.customerId, conversations.customerId),
              eq(customerIdentities.channel, 'whatsapp'),
              eq(customerIdentities.kind, 'phone'),
            ),
          )
          .where(
            and(
              eq(conversations.channel, 'whatsapp'),
              gte(
                conversations.lastCustomerMessageAt,
                new Date(now.getTime() - PROFILE_RECENT_DAYS * 24 * 60 * 60_000),
              ),
            ),
          )
          .groupBy(customerIdentities.externalId)
          .orderBy(desc(max(conversations.lastCustomerMessageAt)))
          .limit(PROFILE_RECENT_MAX),
      );
      numbers = rows.map((row) => row.number).filter((number) => !excluded.includes(number));
    } catch {
      this.logger.warn({ checked: 0, failed: 1 }, 'whatsapp profiles refreshed');
      return { checked: 0, failed: 1 };
    }
    return this.refresh(numbers, now);
  }

  async #refreshOne(
    client: WahaClient,
""",
    ),
])
edit('apps/api/src/channels/whatsapp/whatsapp-reconcile.ts', [
    (
        "import { and, eq } from 'drizzle-orm';\n",
        "import { and, asc, desc, eq, gte } from 'drizzle-orm';\n",
    ),
    (
        "import { withoutCustomerData } from '../../conversations/data-error.js';\n",
        "import {\n  type ContactIdentity,\n  ContactPolicy,\n  type ContactRule,\n  ruleAdmits,\n} from '../../conversations/contact-policy.js';\nimport { withoutCustomerData } from '../../conversations/data-error.js';\n",
    ),
    (
        "import { channelEvents, messages } from '../../db/schema.js';\n",
        "import { channelEvents, conversations, customerIdentities, messages } from '../../db/schema.js';\n",
    ),
    (
        """/** What one run found: chats asked, messages found, events added. */
""",
        """/**
 * «Отвечать всем»: the most customers one run reads the chats of (the latest first) — two chats
 * each, one by one, within RECONCILE_TIMEOUT_MS: ≈ 250 ms a call.
 */
export const RECONCILE_CONTACTS_MAX = 30;

/** The chats of one contact: its number and its LID, either of them none. */
interface ReconcileTarget {
  number: string | null;
  lid: string | null;
}

/** What one run found: chats asked, messages found, events added. */
""",
    ),
    (
        """ * caller reads the event itself.
 */
@Injectable()
export class WhatsAppReconciler {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppReconciler.name) private readonly logger: PinoLogger,
  ) {}
""",
        """ * caller reads the event itself.
 *
 * While «Отвечать всем» is on (stage 6, part 5) the chats read are those of the conversations with
 * a message within the last day (RECONCILE_MAX_WINDOW_MS; RECONCILE_CONTACTS_MAX customers, the
 * latest first; a run whose time is spent leaves the rest for the next one, and its window stays): a
 * customer's first number and LID — a LID alone for a customer known by it — but an exception's;
 * never the list of the account's chats (a message lost of a contact with no conversation yet is
 * not found). `reconcileContact` reads one contact so (a LID alone too).
 */
@Injectable()
export class WhatsAppReconciler {
  readonly #policy: ContactPolicy;

  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppReconciler.name) private readonly logger: PinoLogger,
  ) {
    this.#policy = new ContactPolicy(settings);
  }
""",
    ),
    (
        """    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    const known = new Map((await this.contacts.all()).map((row) => [row.number, row.lid]));
    const seen = new Set<string>();
    const counts: Counts = { chats: 0, found: 0, added: 0 };
    let failed = 0;
    let full = false;
    for (const number of numbers) {
      try {
        const own = AbortSignal.any([signal, AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS)]);
        const read = await this.#readChats(client, {
          number,
          lid: known.get(number) ?? null,
          from,
""",
        """    const rule = await this.#policy.rule('whatsapp');
    const numbers =
      rule.kind === 'list' ? await this.#listed(rule.numbers) : await this.#recent(rule, now);
    const seen = new Set<string>();
    const counts: Counts = { chats: 0, found: 0, added: 0 };
    let failed = 0;
    let full = false;
    /** «Отвечать всем»: the customers left for the next run when the time of this one is spent. */
    let skipped = 0;
    for (const { number, lid } of numbers) {
      if (rule.kind === 'all' && signal.aborted) {
        skipped += 1;
        continue;
      }
      try {
        const own = AbortSignal.any([signal, AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS)]);
        const read = await this.#readChats(client, {
          number,
          lid,
          from,
""",
    ),
    (
        """  /**
   * Reads the chats of one listed number over the last day and adds what is not stored, as `run`
   * does, without moving the window of the reconcile (stage 3, part 4c). Our ids of the events it
   * added; none while WAHA is not configured, the session does not work, the moment of the
   * connection is not known or the number is not on the list. A failure of WAHA is thrown (without
   * the number).
   */
  async reconcileNumber(number: string, now = new Date()): Promise<string[]> {
    if (this.client === null) return [];
""",
        """  /** The listed numbers, each with the LID WAHA gave it. */
  async #listed(numbers: readonly string[]): Promise<ReconcileTarget[]> {
    const known = new Map((await this.contacts.all()).map((row) => [row.number, row.lid]));
    return numbers.map((number) => ({ number, lid: known.get(number) ?? null }));
  }

  /**
   * «Отвечать всем»: the customers of the conversations with a message within the last day, the
   * latest first — each by its first number and its first LID — but those the rule refuses.
   */
  async #recent(rule: ContactRule, now: Date): Promise<ReconcileTarget[]> {
    const rows = await withoutCustomerData('read the recent conversations', () =>
      this.db
        .select({
          customerId: conversations.customerId,
          kind: customerIdentities.kind,
          externalId: customerIdentities.externalId,
        })
        .from(conversations)
        .innerJoin(
          customerIdentities,
          and(
            eq(customerIdentities.customerId, conversations.customerId),
            eq(customerIdentities.channel, 'whatsapp'),
          ),
        )
        .where(
          and(
            eq(conversations.channel, 'whatsapp'),
            gte(conversations.lastMessageAt, new Date(now.getTime() - RECONCILE_MAX_WINDOW_MS)),
          ),
        )
        .orderBy(
          desc(conversations.lastMessageAt),
          conversations.id,
          asc(customerIdentities.createdAt),
        )
        .limit(RECONCILE_CONTACTS_MAX * 4),
    );
    const byCustomer = new Map<string, ContactIdentity[]>();
    for (const row of rows) {
      const identities = byCustomer.get(row.customerId) ?? [];
      identities.push({ kind: row.kind, externalId: row.externalId });
      byCustomer.set(row.customerId, identities);
    }
    return [...byCustomer.values()]
      .filter((identities) => ruleAdmits(rule, identities))
      .map((identities) => ({
        number: identities.find((identity) => identity.kind === 'phone')?.externalId ?? null,
        lid: identities.find((identity) => identity.kind === 'lid')?.externalId ?? null,
      }))
      .slice(0, RECONCILE_CONTACTS_MAX);
  }

  /** reconcileContact of a number, with the LID WAHA gave it (stage 3, part 4c). */
  reconcileNumber(number: string, now = new Date()): Promise<string[]> {
    return this.reconcileContact({ number, lid: null }, now);
  }

  /**
   * Reads the chats of one contact over the last day — its number, and its LID (given, or the one
   * WAHA gave the number) — and adds what is not stored, as `run` does, without moving the window
   * of the reconcile (stage 3, part 4c; a LID alone, stage 6, part 5). Our ids of the events it
   * added; none while WAHA is not configured, the session does not work, the moment of the
   * connection is not known or the rule of the contacts refuses the contact. A failure of WAHA is
   * thrown (without the number).
   */
  async reconcileContact(contact: ReconcileTarget, now = new Date()): Promise<string[]> {
    if (this.client === null) return [];
""",
    ),
    (
        """    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    if (!numbers.includes(number)) return [];
    const from = new Date(
      Math.max(connectedAt.getTime(), now.getTime() - RECONCILE_NUMBER_WINDOW_MS),
    );
    const added: string[] = [];
    await this.#readChats(client, {
      number,
      lid: (await this.contacts.contactOf(number))?.lid ?? null,
      from,
""",
        """    const identities: ContactIdentity[] = [
      ...(contact.number === null ? [] : [{ kind: 'phone' as const, externalId: contact.number }]),
      ...(contact.lid === null ? [] : [{ kind: 'lid' as const, externalId: contact.lid }]),
    ];
    if (!(await this.#policy.admits('whatsapp', identities))) return [];
    const from = new Date(
      Math.max(connectedAt.getTime(), now.getTime() - RECONCILE_NUMBER_WINDOW_MS),
    );
    const added: string[] = [];
    await this.#readChats(client, {
      number: contact.number,
      lid:
        contact.lid ??
        (contact.number === null
          ? null
          : ((await this.contacts.contactOf(contact.number))?.lid ?? null)),
      from,
""",
    ),
    (
        """    chats: {
      number: string;
      lid: string | null;
      from: Date;
""",
        """    chats: {
      number: string | null;
      lid: string | null;
      from: Date;
""",
    ),
    (
        """    for (const chatId of [`${number}@c.us`, ...(lid === null ? [] : [`${lid}@lid`])]) {
""",
        """    const chatIds = [
      ...(number === null ? [] : [`${number}@c.us`]),
      ...(lid === null ? [] : [`${lid}@lid`]),
    ];
    for (const chatId of chatIds) {
""",
    ),
    (
        """  #ofChat(item: unknown, number: string, lid: string | null): WahaMessage | undefined {
""",
        """  #ofChat(item: unknown, number: string | null, lid: string | null): WahaMessage | undefined {
""",
    ),
    (
        """      (chat.kind === 'phone' && chat.number === number) ||
""",
        """      (chat.kind === 'phone' && number !== null && chat.number === number) ||
""",
    ),
    (
        """  async run(now = new Date()): Promise<void> {
    if (this.client === null) return;
    const client = this.client;
    const signal = AbortSignal.timeout(RECONCILE_TIMEOUT_MS);
""",
        """  async run(now = new Date(), timeoutMs = RECONCILE_TIMEOUT_MS): Promise<void> {
    if (this.client === null) return;
    const client = this.client;
    const signal = AbortSignal.timeout(timeoutMs);
""",
    ),
    (
        """        // Neither the number nor the error (it may carry the address asked) is logged.
        failed += 1;
      }
    }
""",
        """        // Neither the number nor the error (it may carry the address asked) is logged.
        if (rule.kind === 'all' && signal.aborted) skipped += 1;
        else failed += 1;
      }
    }
""",
    ),
    (
        """      throw new Error(`whatsapp reconcile: ${failed} of ${numbers.length} numbers failed`);
    }
""",
        """      throw new Error(`whatsapp reconcile: ${failed} of ${numbers.length} numbers failed`);
    }
    // «Отвечать всем»: the time of the run is spent — the window does not move, the next run reads
    // the latest conversations again; not a failure of WAHA.
    if (skipped > 0) {
      this.logger.warn(
        { numbers: numbers.length, ...counts, skipped },
        'whatsapp reconcile ran out of time',
      );
      return;
    }
""",
    ),
])
edit('apps/api/src/channels/whatsapp/lost-messages.ts', [
    (
        "import { withoutCustomerData } from '../../conversations/data-error.js';\n",
        "import { ContactPolicy } from '../../conversations/contact-policy.js';\nimport { withoutCustomerData } from '../../conversations/data-error.js';\n",
    ),
    (
        """export class LostMessages {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly contacts: WhatsAppContacts,
  ) {}
""",
        """export class LostMessages {
  readonly #policy: ContactPolicy;

  constructor(
    @InjectDb() private readonly db: Db,
    settings: SettingsService,
    private readonly contacts: WhatsAppContacts,
  ) {
    this.#policy = new ContactPolicy(settings);
  }
""",
    ),
    (
        """  /**
   * How many messages of `chats` written since `connectedAt` were lost within the last
   * LOST_COUNT_WINDOW_MS: their event was processed and the message is not stored. Only `message.any`
   * counts — receipts, edits, deletions and reactions never bring a message — and only a message
   * written after the connection (history is never added, by design).
   */
  async count(chats: readonly string[], connectedAt: Date, now = new Date()): Promise<number> {
    if (chats.length === 0) return 0;
""",
        """  /**
   * How many messages of `chats` (null: of every chat) written since `connectedAt` were lost within
   * the last LOST_COUNT_WINDOW_MS: their event was processed and the message is not stored. Only
   * `message.any` counts — receipts, edits, deletions and reactions never bring a message — and only
   * a message written after the connection (history is never added, by design).
   */
  async count(
    chats: readonly string[] | null,
    connectedAt: Date,
    now = new Date(),
  ): Promise<number> {
    if (chats !== null && chats.length === 0) return 0;
""",
    ),
    (
        """        where ${ofChats(chats)}
          and ${channelEvents.receivedAt} > ${since}
""",
        """        where ${
          chats === null
            ? sql`${channelEvents.channel} = 'whatsapp' and ${channelEvents.event} = 'message.any'`
            : ofChats(chats)
        }
          and ${channelEvents.receivedAt} > ${since}
""",
    ),
    (
        """  /**
   * The count of lost messages of every number on the allow-list as stored now (by the number and
   * by the LID WAHA gave it); 0 before the first connection or for an empty list.
   */
  async countListed(now = new Date()): Promise<number> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    const connectedAt = await this.contacts.connectedAt();
    if (numbers.length === 0 || connectedAt === undefined) return 0;
""",
        """  /**
   * The count of lost messages of every number on the allow-list as stored now (by the number and
   * by the LID WAHA gave it); 0 before the first connection or for an empty list. While «Отвечать
   * всем» is on (stage 6, part 5), of every chat: the stored events of messages are those of the
   * chats the platform admits (an exception's are never kept).
   */
  async countListed(now = new Date()): Promise<number> {
    const rule = await this.#policy.rule('whatsapp');
    const connectedAt = await this.contacts.connectedAt();
    if (connectedAt === undefined) return 0;
    if (rule.kind === 'all') return this.count(null, connectedAt, now);
    const numbers = rule.numbers;
    if (numbers.length === 0) return 0;
""",
    ),
])
edit('apps/api/src/channels/whatsapp/conversation-refresh.ts', [
    (
        "import { Injectable } from '@nestjs/common';\nimport { and, desc, eq, inArray, isNull, like, lt, not, or, sql } from 'drizzle-orm';\n",
        "import { Injectable, Optional } from '@nestjs/common';\nimport { and, desc, eq, gte, inArray, isNull, like, lt, not, or, sql } from 'drizzle-orm';\n",
    ),
    (
        "import { ContactPolicy } from '../../conversations/contact-policy.js';\n",
        "import { ContactPolicy, ruleAddresses } from '../../conversations/contact-policy.js';\n",
    ),
    (
        "import type { ConversationRefreshJob } from '../../queue/queues.js';\n",
        "import { QueueService } from '../../queue/queue.module.js';\nimport { type ConversationRefreshJob, conversationRefreshQueue } from '../../queue/queues.js';\n",
    ),
    (
        """/** A file waiting longer than this has lost its job (a worker fell meanwhile): fetched again. */
""",
        """/** «Отвечать всем»: «Обновить все» refreshes the conversations with a message within this. */
export const REFRESH_RECENT_MS = 24 * 60 * 60_000;
/** A file waiting longer than this has lost its job (a worker fell meanwhile): fetched again. */
""",
    ),
    (
        """ * database does. A refresh of all stops between conversations when its job is aborted (`signal`). The
 * result and the log are counts only — never a number, a LID, a text or anything of WAHA.
 */
""",
        """ * database does. A refresh of all stops between conversations when its job is aborted (`signal`). The
 * result and the log are counts only — never a number, a LID, a text or anything of WAHA.
 *
 * While «Отвечать всем» is on (stage 6, part 5) a conversation is refreshed when the rule of the
 * contacts admits its customer — one known by its LID alone too (its chat is its LID's) — and a
 * refresh of all is a job of its own for each conversation with a message within REFRESH_RECENT_MS
 * (REFRESH_ALL_MAX, the latest first; keyed by the conversation, as «Обновить» of one): its result
 * counts the jobs queued. Without the queue (the tests of stage 3) they are refreshed in turn.
 */
""",
    ),
    (
        """    private readonly profiles: WhatsAppProfiles,
    @InjectPinoLogger(ConversationRefresher.name) private readonly logger: PinoLogger,
  ) {}
""",
        """    private readonly profiles: WhatsAppProfiles,
    @InjectPinoLogger(ConversationRefresher.name) private readonly logger: PinoLogger,
    @Optional() private readonly queue?: QueueService,
  ) {}
""",
    ),
    (
        """    const counts: RefreshCounts = { conversations: 0, events: 0, messages: 0, files: 0, failed: 0 };
    const ids = job.conversationId === undefined ? await this.#listed() : [job.conversationId];
""",
        """    const counts: RefreshCounts = { conversations: 0, events: 0, messages: 0, files: 0, failed: 0 };
    if (job.conversationId === undefined && this.queue !== undefined) {
      if ((await this.policy.rule('whatsapp')).kind === 'all') {
        return this.#queueEach(this.queue, now, counts);
      }
    }
    const ids = job.conversationId === undefined ? await this.#listed(now) : [job.conversationId];
""",
    ),
    (
        """  /** The WhatsApp conversations of the customers with a number on the list, the latest first. */
  async #listed(): Promise<string[]> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    if (numbers.length === 0) return [];
""",
        """  /**
   * «Обновить все» while «Отвечать всем» is on: a job for each conversation of the last day, keyed
   * by it — a conversation whose refresh waits already gets no second one and is not counted.
   */
  async #queueEach(queue: QueueService, now: Date, counts: RefreshCounts): Promise<RefreshCounts> {
    for (const id of await this.#recent(now)) {
      const queued = await queue.enqueue(
        conversationRefreshQueue,
        { conversationId: id },
        { singletonKey: id },
      );
      if (queued !== null) counts.conversations += 1;
    }
    this.logger.info({ queued: counts.conversations, all: true }, 'conversation refreshes queued');
    return counts;
  }

  /** The WhatsApp conversations with a message within REFRESH_RECENT_MS, the latest first. */
  async #recent(now: Date): Promise<string[]> {
    const rows = await withoutCustomerData('read the recent conversations', () =>
      this.db
        .select({ id: conversations.id })
        .from(conversations)
        .where(
          and(
            eq(conversations.channel, 'whatsapp'),
            gte(conversations.lastMessageAt, new Date(now.getTime() - REFRESH_RECENT_MS)),
          ),
        )
        .orderBy(desc(conversations.lastMessageAt), conversations.id)
        .limit(REFRESH_ALL_MAX),
    );
    return rows.map((row) => row.id);
  }

  /**
   * The WhatsApp conversations of the customers with a number on the list, the latest first; while
   * «Отвечать всем» is on, those of the last day (#recent).
   */
  async #listed(now: Date): Promise<string[]> {
    const rule = await this.policy.rule('whatsapp');
    if (rule.kind === 'all') return this.#recent(now);
    const numbers = rule.numbers;
    if (numbers.length === 0) return [];
""",
    ),
    (
        """    const numbers = await this.policy.listedNumbers('whatsapp', identities);
    if (numbers.length === 0) return;
    counts.conversations += 1;
""",
        """    const rule = await this.policy.rule('whatsapp');
    const addresses = ruleAddresses(rule, identities);
    if (addresses.length === 0) return;
    counts.conversations += 1;
    // A customer known by its LID alone («Отвечать всем») has no number: its chat is its LID's.
    const numbers = addresses.filter((address) => !address.endsWith('@lid'));
""",
    ),
    (
        """    // 1. What WhatsApp has of the last day that is not stored becomes events (read just below).
    const added: string[] = [];
    for (const number of numbers) {
      try {
        added.push(...(await this.reconciler.reconcileNumber(number, now)));
""",
        """    // 1. What WhatsApp has of the last day that is not stored becomes events (read just below).
    const added: string[] = [];
    const [firstLid] = [...lids];
    const targets =
      numbers.length > 0
        ? numbers.map((number) => ({
            number,
            lid: rule.kind === 'all' ? (firstLid ?? null) : null,
          }))
        : [...lids].map((lid) => ({ number: null, lid }));
    for (const target of targets) {
      try {
        added.push(...(await this.reconciler.reconcileContact(target, now)));
""",
    ),
])
print('jobs follow the rule')
PY
```

Expected: `jobs follow the rule`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/answer-all-jobs.int-spec.ts apps/api/test/whatsapp-contacts-sync.int-spec.ts apps/api/test/whatsapp-profiles.int-spec.ts apps/api/test/whatsapp-reconcile.int-spec.ts apps/api/test/whatsapp-losses.int-spec.ts apps/api/test/conversation-refresh.int-spec.ts apps/api/test/event-replay.int-spec.ts apps/api/test/channel-event-chats.int-spec.ts`

Expected: PASS — `Test Files  8 passed (8)`, `Tests  59 passed (59)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3389` (`3388 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `59 passed`), `Test Files  354`; `pnpm build` (отдельно) — код 0. Отступление прогона: `prettier` — импорт схемы в `whatsapp-profiles.ts` в одну строку. План исправлен, правка шага 3 применена заново.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/whatsapp/whatsapp-contacts-sync.ts apps/api/src/channels/whatsapp/whatsapp-profiles.ts apps/api/src/channels/whatsapp/whatsapp-reconcile.ts apps/api/src/channels/whatsapp/lost-messages.ts apps/api/src/channels/whatsapp/conversation-refresh.ts apps/api/test/answer-all-jobs.int-spec.ts
git commit -m "feat(whatsapp): the jobs follow the rule of the contacts — the LIDs of the exceptions, the profiles of the customers of the week, the reconcile of the conversations of the last day, the lost messages of every chat, «Обновить все» as a job per conversation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Тишина сторожа — только в рабочие часы при «Отвечать всем»

Порог тишины (`watchdog.silenceMinutes`, по умолчанию 0 — не считается) при включённом «Отвечать всем» считает только время внутри `business.workHours` (пн–сб 09:00–18:00 по Бишкеку): ночью и в выходной клиенты молчат, перезапуск сессии из-за этого вреден. При выключенном — ровно как до части (подряд, по часам, только если в списке есть номер). Время рабочих часов между двумя моментами — `workTimeBetween` (Бишкек — UTC+6 без перехода на летнее время, как у дневного предела расходов).

**Files:**
- Create: `apps/api/src/ai/work-time.spec.ts`, `apps/api/test/whatsapp-watchdog-hours.int-spec.ts`
- Modify (скриптом): `apps/api/src/ai/work-hours.ts`, `apps/api/src/channels/whatsapp/whatsapp-watchdog.ts`, `packages/contracts/src/settings.ts`, `apps/admin/src/i18n/ru.ts`

**Interfaces:**
- Produces: `workTimeBetween(hours, from, to): number` (миллисекунды рабочего времени между `from` и `to`).
- Consumes: `ContactPolicy`, `ruleHasChats` (задача 2).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/ai/work-time.spec.ts`:

```ts
import { type SettingValue, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { workTimeBetween } from './work-hours.js';

const HOURS = settingDefinition('business.workHours').default as SettingValue<'business.workHours'>;
const HOUR = 60 * 60_000;
/** A moment in Bishkek (UTC+6): `2026-10-19T10:00` is Monday 10:00 there. */
const bishkek = (local: string) => new Date(`${local}:00+06:00`);

/** The time of work between two moments (stage 6, part 5: the silence of the watchdog). */
describe('the time of work between two moments', () => {
  it('counts the hours of work of one day only', () => {
    expect(workTimeBetween(HOURS, bishkek('2026-10-19T08:00'), bishkek('2026-10-19T12:00'))).toBe(
      3 * HOUR,
    );
    expect(workTimeBetween(HOURS, bishkek('2026-10-19T19:00'), bishkek('2026-10-19T23:00'))).toBe(
      0,
    );
  });

  it('leaves out the night and the days off', () => {
    // Saturday 17:00 to Monday 10:00: an hour on Saturday, none on Sunday, an hour on Monday.
    expect(workTimeBetween(HOURS, bishkek('2026-10-17T17:00'), bishkek('2026-10-19T10:00'))).toBe(
      2 * HOUR,
    );
    expect(workTimeBetween(HOURS, bishkek('2026-10-18T00:00'), bishkek('2026-10-18T23:59'))).toBe(
      0,
    );
  });

  it('counts a whole week as six days of nine hours', () => {
    expect(workTimeBetween(HOURS, bishkek('2026-10-19T00:00'), bishkek('2026-10-26T00:00'))).toBe(
      54 * HOUR,
    );
  });

  it('is nothing for a moment that is not later', () => {
    const at = bishkek('2026-10-19T12:00');

    expect(workTimeBetween(HOURS, at, at)).toBe(0);
    expect(workTimeBetween(HOURS, at, bishkek('2026-10-19T11:00'))).toBe(0);
  });

  it('reads the days in Bishkek, not in UTC', () => {
    const night = { days: [1], from: '00:00', to: '01:00' };

    // Sunday 18:00 UTC is Monday 00:00 in Bishkek.
    expect(
      workTimeBetween(night, new Date('2026-10-18T17:00:00Z'), new Date('2026-10-18T20:00:00Z')),
    ).toBe(HOUR);
  });
});
```

Создайте `apps/api/test/whatsapp-watchdog-hours.int-spec.ts`:

```ts
import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient, WahaLimit } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppWatchdog } from '../src/channels/whatsapp/whatsapp-watchdog.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { type ChannelWatchRow, channelWatch, whatsappSession } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

const NONE: WahaLimit = { active: false, until: null };
/** Moments in Bishkek (UTC+6), in a week no event of any test reaches. */
const bishkek = (local: string) => new Date(`${local}:00+06:00`);
/** Saturday 18:00: the hours of work of the week end; the number was linked then. */
const LINKED = bishkek('2027-01-02T18:00');

/** WAHA whose session works, without limits: what the watchdog asked of it. */
function fakeWaha() {
  const asked: string[] = [];
  const client = {
    session: () => Promise.resolve({ status: 'WORKING' }),
    timelock: () => Promise.resolve(NONE),
    capping: () => Promise.resolve(NONE),
    sessionAction: (action: string) => {
      asked.push(action);
      return Promise.resolve();
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

/**
 * The silence of the channel while «Отвечать всем» is on (stage 6, part 5; spec, section 8
 * «Сторож канала»): only the hours of work count — Monday to Saturday 09:00–18:00 in Bishkek.
 */
describe('the silence of WhatsApp within the hours of work', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let contacts: WhatsAppContacts;
  let before: ChannelWatchRow | undefined;
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  /** A watchdog over these stored settings: a silence of 120 minutes. */
  const watchdog = (client: WahaClient, answerAll: boolean) =>
    new WhatsAppWatchdog(
      client,
      db,
      watch,
      contacts,
      new SettingsService(
        {
          load: () =>
            Promise.resolve([
              { key: 'watchdog.silenceMinutes', value: 120 },
              { key: 'whatsapp.answerAll', value: answerAll },
              { key: 'whatsapp.allowedNumbers', value: ['996700000001'] },
            ]),
        },
        { warn: () => undefined },
      ),
      queue,
      logger,
    );

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    contacts = new WhatsAppContacts(db);
    [before] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
  });

  afterAll(async () => {
    if (before !== undefined) await db.insert(channelWatch).values(before);
    await pool.end();
  });

  it('keeps a session quiet through the night and the day off, and restarts it two hours into Monday', async () => {
    await contacts.markConnected(LINKED);

    for (const at of ['2027-01-03T23:00', '2027-01-04T10:00', '2027-01-04T10:59']) {
      const waha = fakeWaha();
      await watchdog(waha.client, true).run(bishkek(at));
      expect(waha.asked).toEqual([]);
    }
    const waha = fakeWaha();
    await watchdog(waha.client, true).run(bishkek('2027-01-04T11:01'));

    expect(waha.asked).toEqual(['restart']);
    expect(await watch.read('whatsapp')).toMatchObject({ restartReason: 'silence' });
  });

  it('counts every minute while «Отвечать всем» is off, as before', async () => {
    await contacts.markConnected(LINKED);
    const waha = fakeWaha();

    await watchdog(waha.client, false).run(bishkek('2027-01-03T23:00'));

    expect(waha.asked).toEqual(['restart']);
    expect(await watch.read('whatsapp')).toMatchObject({ restartReason: 'silence' });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/ai/work-time.spec.ts apps/api/test/whatsapp-watchdog-hours.int-spec.ts`

Expected: FAIL — `Test Files  2 failed (2)`, `Tests  6 failed | 1 passed (7)`: `workTimeBetween is not a function` (пять тестов); сторож — `expected [ 'restart' ] to deeply equal []` (ночью воскресенья тишина считалась подряд); тест выключенного режима проходит и до правки.

- [ ] **Step 3: Время работы и тишина сторожа**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/ai/work-hours.ts', [
    (
        """/**
 * What the AI tells a customer of the manager's answer once a lead is made (spec, section 7
""",
        """/** Bishkek's offset from UTC: +06:00 all year (no summer time since 2005), as bishkekDayStart. */
const BISHKEK_OFFSET_MS = 6 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
/** Minutes since midnight of `HH:MM`. */
const minutesOf = (time: string): number =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * How much of the time from `from` to `to` lies within the hours of work (`business.workHours`,
 * by Bishkek time), in milliseconds; 0 when `to` is not later. Day by day in Bishkek: a day of work
 * gives the part of `from`–`to` within its hours (stage 6, part 5: the silence of the watchdog on
 * the working number counts only the hours of work).
 */
export function workTimeBetween(hours: WorkHours, from: Date, to: Date): number {
  const start = minutesOf(hours.from) * 60_000;
  const end = minutesOf(hours.to) * 60_000;
  let total = 0;
  // The days in Bishkek since 1970, from the day of `from`; `midnight` — when each begins.
  const first = Math.floor((from.getTime() + BISHKEK_OFFSET_MS) / DAY_MS);
  for (let day = first; day * DAY_MS - BISHKEK_OFFSET_MS < to.getTime(); day += 1) {
    const midnight = day * DAY_MS - BISHKEK_OFFSET_MS;
    // 1970-01-01 was a Thursday (4).
    const weekday = ((day + 3) % 7) + 1;
    if (!hours.days.includes(weekday)) continue;
    const begins = Math.max(midnight + start, from.getTime());
    const ends = Math.min(midnight + end, to.getTime());
    if (ends > begins) total += ends - begins;
  }
  return total;
}

/**
 * What the AI tells a customer of the manager's answer once a lead is made (spec, section 7
""",
    ),
])
edit('apps/api/src/channels/whatsapp/whatsapp-watchdog.ts', [
    (
        "import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';\n",
        "import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';\nimport { workTimeBetween } from '../../ai/work-hours.js';\nimport { ContactPolicy, ruleHasChats } from '../../conversations/contact-policy.js';\n",
    ),
    (
        """ *   took; no event of a listed chat for `watchdog.silenceMinutes` (0 — never). Never a session
""",
        """ *   took; no event of a listed chat for `watchdog.silenceMinutes` (0 — never; while «Отвечать
 *   всем» is on, only the time within `business.workHours` counts — stage 6, part 5). Never a session
""",
    ),
    (
        """export class WhatsAppWatchdog {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppWatchdog.name) private readonly logger: PinoLogger,
  ) {}
""",
        """export class WhatsAppWatchdog {
  readonly #policy: ContactPolicy;

  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectDb() private readonly db: Db,
    private readonly watch: ChannelWatch,
    private readonly contacts: WhatsAppContacts,
    private readonly settings: SettingsService,
    private readonly queue: QueueService,
    @InjectPinoLogger(WhatsAppWatchdog.name) private readonly logger: PinoLogger,
  ) {
    this.#policy = new ContactPolicy(settings);
  }
""",
    ),
    (
        """    if (silence > 0) {
      const quietSince = new Date(now.getTime() - silence * 60_000);
      const last = Math.max(
        (await this.#lastEventAt())?.getTime() ?? 0,
        connectedAt.getTime(),
        restartedAt?.getTime() ?? 0,
      );
      const listed = await this.settings.current('whatsapp.allowedNumbers');
      if (listed.length > 0 && last < quietSince.getTime()) return 'silence';
    }
""",
        """    if (silence > 0) {
      const last = Math.max(
        (await this.#lastEventAt())?.getTime() ?? 0,
        connectedAt.getTime(),
        restartedAt?.getTime() ?? 0,
      );
      const rule = await this.#policy.rule('whatsapp');
      // «Отвечать всем» (the agency's working number, stage 6, part 5): only the hours of work
      // count — at night and on a day off the customers are quiet, and a restart for it does harm.
      const quiet =
        rule.kind === 'all'
          ? workTimeBetween(await this.settings.get('business.workHours'), new Date(last), now)
          : now.getTime() - last;
      if (ruleHasChats(rule) && quiet > silence * 60_000) return 'silence';
    }
""",
    ),
])
edit('packages/contracts/src/settings.ts', [
    (
        """  /**
   * How long the channel may stay without an event of a listed chat before the watchdog restarts
   * the session; 0 — never (stage 3: the owner's personal number with a few test numbers is quiet
   * for hours; spec, section 8 «Сторож канала»).
   */
""",
        """  /**
   * How long the channel may stay without an event of a listed chat before the watchdog restarts
   * the session; 0 — never (stage 3: the owner's personal number with a few test numbers is quiet
   * for hours; spec, section 8 «Сторож канала»). While «Отвечать всем» is on, only the time within
   * `business.workHours` counts (stage 6, part 5; 120 on the working number).
   */
""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    (
        """          hint: 'Если столько минут не приходит ни одного события разрешённых чатов, сторож перезапускает сессию WhatsApp. 0 — не перезапускать из-за тишины (с тестовыми номерами тишина — обычное дело). Меньше 60 минут не ставьте: перезапуск — лишний риск для номера.',
""",
        """          hint: 'Если столько минут не приходит ни одного события разрешённых чатов, сторож перезапускает сессию WhatsApp. При включённом «Отвечать всем» считаются только рабочие часы (Бизнес → «Часы работы»): ночью и в выходной тишина — обычное дело. 0 — не перезапускать из-за тишины. Меньше 60 минут не ставьте: перезапуск — лишний риск для номера.',
""",
    ),
])
print('silence within the hours of work')
PY
```

Expected: `silence within the hours of work`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/ai/work-time.spec.ts apps/api/src/ai/work-hours.spec.ts apps/api/test/whatsapp-watchdog-hours.int-spec.ts apps/api/test/whatsapp-watchdog.int-spec.ts`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  45 passed (45)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3396` (`3395 passed`, `1 failed` — ложное `waha-pipeline.int-spec.ts › answers in the order of a person`, отдельно `4 passed`; после проверки фильтр теста дополнен запросами профилей — шаг 1a задачи 9), `Test Files  356`; `pnpm build` (отдельно) — код 0. Отступлений нет.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/ai/work-hours.ts apps/api/src/ai/work-time.spec.ts apps/api/src/channels/whatsapp/whatsapp-watchdog.ts apps/api/test/whatsapp-watchdog-hours.int-spec.ts packages/contracts/src/settings.ts apps/admin/src/i18n/ru.ts
git commit -m "feat(watchdog): while «Отвечать всем» is on the silence of the channel counts only the hours of work

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: «Отвязать и стереть данные WAHA» в «Каналах»

Действие администратора (решение I-1 этапа 3 пересмотрено): номер отвязывается (`logout`; отказ 4xx — номер уже отвязан или сессии нет — не мешает), платформа забывает момент подключения и LID (как «Отвязать»), затем сессия удаляется вместе с хранилищем WAHA на сервере — сообщениями, чатами и контактами номера (`DELETE /api/sessions/default`; сессии уже нет — тоже удачно). На телефоне всё остаётся; диалоги админки не трогаются. Подтверждение — словом «стереть» и в окне, и на сервере (`confirm`); только `admin` под `underAdminAccessLock`, в журнал — `actorId` и `action: 'erase'`. После действия сессии нет: «Подключить» создаёт новую; тревога `whatsapp_unpaired` открывается, если в базе есть сообщения WhatsApp (так и задумано, часть 2), и закрывается после привязки по QR. Тексты «Каналов» говорят и о режиме «Отвечать всем».

**Files:**
- Create: `apps/api/test/channels-erase-api.int-spec.ts`, `apps/admin/src/pages/channels-erase.spec.tsx`, `apps/api/src/channels/whatsapp/waha-client-delete.spec.ts`
- Modify (скриптом): `packages/contracts/src/channels.ts`, `apps/api/src/channels/whatsapp/waha-client.ts`, `apps/api/src/channels/whatsapp/whatsapp-session-admin.ts`, `apps/api/src/channels/channels.controller.ts`, `apps/admin/src/api/channels.ts`, `apps/admin/src/channels/use-whatsapp.ts`, `apps/admin/src/pages/channels-page.tsx`, `apps/admin/src/i18n/ru.ts`

**Interfaces:**
- Produces: `WHATSAPP_ERASE_WORD = 'стереть'`, `WhatsAppEraseRequestSchema` (контракты); `POST /api/channels/whatsapp/erase` (`{ confirm }` → `WhatsAppChannel`); `WahaClient.deleteSession(signal)`; `SessionAction` — ещё `'erase'`; админка — `eraseWhatsApp(confirm)`, `useWhatsAppErase()`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/whatsapp/waha-client-delete.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const signal = AbortSignal.timeout(5_000);

function fakeWaha(answers: Response[]) {
  const seen: { method: string; url: string }[] = [];
  const fetchStub = ((input: string | URL | Request, init: RequestInit = {}) => {
    seen.push({
      method: init.method ?? 'GET',
      url: input instanceof Request ? input.url : input.toString(),
    });
    return Promise.resolve(answers.shift()!);
  }) as typeof fetch;
  const client = new WahaClient({
    baseUrl: BASE,
    apiKey: new Secret('test-waha-api-key-0123456789abcdef01234'),
    fetch: fetchStub,
  });
  return { client, seen };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The deletion of the session with WAHA's data of the number (stage 6, part 5). */
describe('the deletion of the session', () => {
  it('deletes the session, and takes one WAHA does not have for deleted', async () => {
    const { client, seen } = fakeWaha([json({}), json({ message: 'not found' }, 404)]);

    await client.deleteSession(signal);
    await client.deleteSession(signal);

    expect(seen).toEqual([
      { method: 'DELETE', url: `${BASE}/api/sessions/default` },
      { method: 'DELETE', url: `${BASE}/api/sessions/default` },
    ]);
  });

  it('fails by its operation and status when WAHA refuses', async () => {
    const { client } = fakeWaha([json({}, 500)]);

    await expect(client.deleteSession(signal)).rejects.toThrow(
      'WAHA could not delete the session: HTTP 500',
    );
  });
});
```

Создайте `apps/api/test/channels-erase-api.int-spec.ts`:

```ts
import { ApiErrorSchema, ChannelsErrorCode, WhatsAppChannelSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { createLogCapture } from './support/log-capture.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
const HMAC_KEY = 'test-webhook-key-0123456789abcdef0123';
const NUMBER = `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** «Отвязать и стереть данные WAHA» (stage 6, part 5): `POST /api/channels/whatsapp/erase`. */
describe('the erasure of the data of WAHA', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  const erase = (cookie: string | undefined, confirm: unknown = 'стереть') =>
    app.inject({
      method: 'POST',
      url: '/api/channels/whatsapp/erase',
      headers: cookie === undefined ? {} : { cookie },
      payload: { confirm },
    });
  const requests = () => waha.requests.map((request) => `${request.method} ${request.url}`);
  const forgotten = async () =>
    (await db.select().from(whatsappSession).where(eq(whatsappSession.name, 'default'))).length ===
      0 &&
    (await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, NUMBER))).length ===
      0;

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({
      env: {
        WAHA_URL: base,
        WAHA_API_KEY: API_KEY,
        WAHA_WEBHOOK_HMAC_KEY: HMAC_KEY,
        WAHA_WEBHOOK_URL: 'http://web:3000/api/webhooks/whatsapp',
      },
      logLevel: 'info',
      logDestination: capture.destination,
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  beforeEach(async () => {
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });
    await db
      .insert(whatsappContacts)
      .values({ number: NUMBER, lid: '123456789', preexisting: true });
    waha.on('POST /api/sessions/default/logout', {
      status: 201,
      json: { name: 'default', status: 'STOPPED' },
    });
    waha.on('DELETE /api/sessions/default', { json: {} });
  });

  afterEach(async () => {
    waha.requests.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, NUMBER));
  });

  afterAll(async () => {
    await app.close();
    await waha.stop();
  });

  it('unlinks the number, forgets it and deletes the session with its data, once confirmed by the word', async () => {
    const res = await erase(admin.cookie, ' Стереть ');

    expect(res.statusCode).toBe(200);
    expect(WhatsAppChannelSchema.parse(res.json())).toEqual({
      configured: true,
      session: 'none',
      connectedAt: null,
    });
    expect(requests()).toEqual([
      'POST /api/sessions/default/logout',
      'DELETE /api/sessions/default',
      'GET /api/sessions/default',
    ]);
    expect(await forgotten()).toBe(true);
    expect(
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'whatsapp session changed')
        .at(-1),
    ).toMatchObject({ actorId: admin.manager.id, action: 'erase' });
    const written = capture.text();
    for (const secret of [API_KEY, HMAC_KEY, NUMBER]) expect(written).not.toContain(secret);
  });

  it.each([['удалить'], [''], [null]])('erases nothing without the word (%s)', async (confirm) => {
    const res = await erase(admin.cookie, confirm);

    expect(res.statusCode).toBe(400);
    expect(requests()).toEqual([]);
    expect(await forgotten()).toBe(false);
  });

  it('is refused to a manager and to nobody signed in', async () => {
    const manager = await signIn(app, { role: 'manager' });

    expect((await erase(manager.cookie)).statusCode).toBe(403);
    expect((await erase(undefined)).statusCode).toBe(401);
    expect(requests()).toEqual([]);
    expect(await forgotten()).toBe(false);
  });

  it('deletes the session of a number WAHA refuses to unlink — it was unlinked already', async () => {
    waha.on('POST /api/sessions/default/logout', { status: 422, json: { message: 'no session' } });

    const res = await erase(admin.cookie);

    expect(res.statusCode).toBe(200);
    expect(requests()).toContain('DELETE /api/sessions/default');
    expect(await forgotten()).toBe(true);
  });

  it('says WAHA did not delete the session, by its operation and status, the number forgotten all the same', async () => {
    waha.on('DELETE /api/sessions/default', { status: 500, json: { url: NUMBER } });

    const res = await erase(admin.cookie);

    expect(res.statusCode).toBe(424);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({
      code: ChannelsErrorCode.unavailable,
      message: 'WAHA could not delete the session: HTTP 500',
    });
    expect(await forgotten()).toBe(true);
  });

  it('deletes nothing when WAHA does not answer the unlinking', async () => {
    waha.on('POST /api/sessions/default/logout', { status: 502, json: {} });

    expect((await erase(admin.cookie)).statusCode).toBe(424);

    expect(requests()).toEqual(['POST /api/sessions/default/logout']);
    expect(await forgotten()).toBe(false);
  });
});
```

Создайте `apps/admin/src/pages/channels-erase.spec.tsx`:

```tsx
import type { WhatsAppChannel } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const state = (overrides: Partial<WhatsAppChannel> = {}): WhatsAppChannel => ({
  configured: true,
  session: 'WORKING',
  connectedAt: '2026-10-10T08:00:00.000Z',
  ...overrides,
});

function signedInAdmin(channel: WhatsAppChannel): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/channels/whatsapp', { status: 200, body: channel });
  return api;
}

const erasures = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'POST /api/channels/whatsapp/erase');

/** «Отвязать и стереть данные WAHA» (stage 6, part 5): confirmed by typing «стереть». */
describe('the erasure of the data of WAHA in «Каналы»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('erases only once the word is typed, and shows the session gone', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/whatsapp/erase', {
      status: 200,
      body: state({ session: 'none', connectedAt: null }),
    });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Отвязать и стереть данные WAHA' }));
    const dialog = await screen.findByRole('dialog', { name: 'Стереть данные WAHA?' });
    expect(within(dialog).getByText(/На телефоне переписка остаётся/)).toBeInTheDocument();
    const submit = within(dialog).getByRole('button', { name: 'Стереть' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox'), 'удалить');
    expect(submit).toBeDisabled();
    await user.clear(within(dialog).getByRole('textbox'));
    await user.type(within(dialog).getByRole('textbox'), 'Стереть');
    await user.click(submit);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(erasures(api).map((call) => call.body)).toEqual([{ confirm: 'Стереть' }]);
    expect(await screen.findByText('Не подключён')).toBeInTheDocument();
  });

  it('says WAHA did not erase, and keeps the dialog open', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/whatsapp/erase', {
      status: 424,
      body: {
        statusCode: 424,
        code: 'CHANNEL_UNAVAILABLE',
        message: 'WAHA could not delete the session: HTTP 500',
      },
    });
    const { user } = renderApp('/channels');

    await user.click(await screen.findByRole('button', { name: 'Отвязать и стереть данные WAHA' }));
    const dialog = await screen.findByRole('dialog', { name: 'Стереть данные WAHA?' });
    await user.type(within(dialog).getByRole('textbox'), 'стереть');
    await user.click(within(dialog).getByRole('button', { name: 'Стереть' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Шлюз WAHA не выполнил действие',
    );
    expect(erasures(api)).toHaveLength(1);
  });

  it('offers no erasure while WhatsApp has no session', async () => {
    signedInAdmin(state({ session: 'none', connectedAt: null }));
    renderApp('/channels');

    expect(await screen.findByText('Не подключён')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Отвязать и стереть данные WAHA' }),
    ).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-client-delete.spec.ts apps/api/test/channels-erase-api.int-spec.ts apps/admin/src/pages/channels-erase.spec.tsx`

Expected: FAIL — `Test Files  3 failed (3)`, `Tests  12 failed | 1 passed (13)`: `deleteSession is not a function` (два теста); маршрута нет — `expected 404 to be 200` / `400` / `403` / `424`; админка — `Unable to find role="button" and name "Отвязать и стереть данные WAHA"`.

- [ ] **Step 3: Контракт, клиент WAHA, действие, маршрут, админка**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/channels.ts', [
    (
        """/** The codes of the section's refusals, for the panel's messages. */
""",
        """/**
 * The word an administrator types to confirm «Отвязать и стереть данные WAHA» (stage 6, part 5):
 * WAHA's copy of the number's messages, chats and contacts on the server cannot be brought back, so
 * the server asks for it too, not only the panel.
 */
export const WHATSAPP_ERASE_WORD = 'стереть';

/** Body of `POST /api/channels/whatsapp/erase`: the word, in any case, spaces around it allowed. */
export const WhatsAppEraseRequestSchema = z.object({
  confirm: z.string().refine((typed) => typed.trim().toLowerCase() === WHATSAPP_ERASE_WORD, {
    message: `Type «${WHATSAPP_ERASE_WORD}» to confirm`,
  }),
});
export type WhatsAppEraseRequest = z.infer<typeof WhatsAppEraseRequestSchema>;

/** The codes of the section's refusals, for the panel's messages. */
""",
    ),
])
edit('apps/api/src/channels/whatsapp/waha-client.ts', [
    (
        """  /** The QR code to pair the number, as a PNG in base64. */
""",
        """  /**
   * Deletes the session with what WAHA keeps of its number — the messages, the chats, the contacts
   * (`DELETE /api/sessions/{session}`; stage 6, part 5). A session WAHA does not have is deleted.
   */
  async deleteSession(signal: AbortSignal): Promise<void> {
    await this.#do('delete the session', {
      method: 'DELETE',
      path: ['api', 'sessions', WAHA_SESSION],
      signal,
      notFound: 'null',
    });
  }

  /** The QR code to pair the number, as a PNG in base64. */
""",
    ),
])
edit('apps/api/src/channels/whatsapp/whatsapp-session-admin.ts', [
    (
        "export type SessionAction = 'start' | 'restart' | 'logout';\n",
        "export type SessionAction = 'start' | 'restart' | 'logout' | 'erase';\n",
    ),
    (
        """ * the number is unlinked and what the platform knew of it is forgotten — the moment of connection
 * and the LIDs, also when WAHA refuses the unlinking; a next number starts afresh).
""",
        """ * the number is unlinked and what the platform knew of it is forgotten — the moment of connection
 * and the LIDs, also when WAHA refuses the unlinking; a next number starts afresh), and erase
 * («Отвязать и стереть данные WAHA», stage 6, part 5: unlinked, forgotten, and the session deleted
 * with WAHA's copy of the number's messages, chats and contacts on the server; the phone keeps
 * them, the conversations of the panel stay).
""",
    ),
    (
        """        case 'restart':
          return this.#restart(client, signal);
        case 'logout':
""",
        """        case 'restart':
          return this.#restart(client, signal);
        case 'erase':
          return this.#erase(client, signal);
        case 'logout':
""",
    ),
    (
        """  /** Creates the session, or writes its configuration again, and has it start. */
""",
        """  /**
   * Unlinks the number — WAHA's refusal (4xx: unlinked already, no session) does not stop it —
   * forgets what the platform knew of it, and deletes the session with WAHA's data of the number.
   * WAHA that does not answer the unlinking deletes nothing and forgets nothing.
   */
  async #erase(client: WahaClient, signal: AbortSignal): Promise<void> {
    try {
      await client.sessionAction('logout', signal);
    } catch (error) {
      const status = error instanceof WahaCallError ? error.status : undefined;
      if (status === undefined || status < 400 || status >= 500) throw error;
    }
    await this.contacts.forget();
    await client.deleteSession(signal);
  }

  /** Creates the session, or writes its configuration again, and has it start. */
""",
    ),
])
edit('apps/api/src/channels/channels.controller.ts', [
    (
        """import {
  ChannelsErrorCode,
  type WhatsAppChannel,
  type WhatsAppLosses,
  type WhatsAppQr,
} from '@amin/contracts';
import {
  Controller,
""",
        """import {
  ChannelsErrorCode,
  type WhatsAppChannel,
  type WhatsAppEraseRequest,
  WhatsAppEraseRequestSchema,
  type WhatsAppLosses,
  type WhatsAppQr,
} from '@amin/contracts';
import {
  Body,
  Controller,
""",
    ),
    (
        "import { CurrentAuth, Roles } from '../auth/auth.decorators.js';\n",
        "import { CurrentAuth, Roles } from '../auth/auth.decorators.js';\nimport { ZodValidationPipe } from '../http/zod-validation.pipe.js';\n",
    ),
    (
        """  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'logout');
  }
""",
        """  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@CurrentAuth() auth: AuthContext): Promise<WhatsAppChannel> {
    return this.#act(auth, 'logout');
  }

  /**
   * «Отвязать и стереть данные WAHA» (stage 6, part 5): confirmed by the word WHATSAPP_ERASE_WORD in
   * the body — WAHA's copy of the number's data on the server cannot be brought back.
   */
  @Post('erase')
  @HttpCode(HttpStatus.OK)
  erase(
    @Body(new ZodValidationPipe(WhatsAppEraseRequestSchema)) _confirmed: WhatsAppEraseRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<WhatsAppChannel> {
    return this.#act(auth, 'erase');
  }
""",
    ),
])
edit('apps/admin/src/api/channels.ts', [
    (
        """/** How many messages of the listed chats were lost within the last day. */
""",
        """/**
 * Unlinks the number and erases WAHA's data of it on the server (stage 6, part 5), confirmed by the
 * word typed.
 */
export function eraseWhatsApp(confirm: string): Promise<WhatsAppChannel> {
  return apiRequest('/channels/whatsapp/erase', {
    method: 'POST',
    body: { confirm },
    schema: WhatsAppChannelSchema,
  });
}

/** How many messages of the listed chats were lost within the last day. */
""",
    ),
])
edit('apps/admin/src/channels/use-whatsapp.ts', [
    (
        """import {
  actOnWhatsApp,
""",
        """import {
  actOnWhatsApp,
  eraseWhatsApp,
""",
    ),
    (
        """/** The messages of the listed chats lost within the last day (stage 3, part 4c). */
""",
        """/** «Отвязать и стереть данные WAHA» (stage 6, part 5), with the word typed. */
export function useWhatsAppErase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (confirm: string) => eraseWhatsApp(confirm),
    onSuccess: (state) => {
      client.setQueryData(WHATSAPP_KEY, state);
    },
  });
}

/** The messages of the listed chats lost within the last day (stage 3, part 4c). */
""",
    ),
])
edit('apps/admin/src/pages/channels-page.tsx', [
    (
        "import type { WhatsAppChannel, WhatsAppSessionState } from '@amin/contracts';\n",
        "import {\n  WHATSAPP_ERASE_WORD,\n  type WhatsAppChannel,\n  type WhatsAppSessionState,\n} from '@amin/contracts';\n",
    ),
    (
        """  Text,
  Title,
} from '@mantine/core';
""",
        """  Text,
  TextInput,
  Title,
} from '@mantine/core';
""",
    ),
    (
        """  useWhatsAppAction,
  useWhatsAppLosses,
""",
        """  useWhatsAppAction,
  useWhatsAppErase,
  useWhatsAppLosses,
""",
    ),
    (
        """/**
 * Messages of the listed chats lost within the last day (stage 3, part 4c): «Обновить» in the
""",
        """/**
 * «Отвязать и стереть данные WAHA» (stage 6, part 5) is confirmed by typing the word: WAHA's copy of
 * the number's messages, chats and contacts on the server cannot be brought back. The server checks
 * the word too.
 */
function EraseDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const erase = useWhatsAppErase();
  const [typed, setTyped] = useState('');
  const confirmed = typed.trim().toLowerCase() === WHATSAPP_ERASE_WORD;
  return (
    <Modal opened onClose={onClose} title={t('channels.erase.title')}>
      <Stack>
        <Text>{t('channels.erase.message')}</Text>
        <TextInput
          label={t('channels.erase.confirmLabel', { word: WHATSAPP_ERASE_WORD })}
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
          data-autofocus
        />
        {erase.error && (
          <Alert color="red" role="alert">
            {channelsErrorMessage(erase.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('channels.erase.cancel')}
          </Button>
          <Button
            color="red"
            disabled={!confirmed}
            loading={erase.isPending}
            onClick={() => erase.mutate(typed, { onSuccess: onClose })}
          >
            {t('channels.erase.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * Messages of the listed chats lost within the last day (stage 3, part 4c): «Обновить» in the
""",
    ),
    (
        """  const [unlinking, setUnlinking] = useState(false);
""",
        """  const [unlinking, setUnlinking] = useState(false);
  const [erasing, setErasing] = useState(false);
""",
    ),
    (
        """              {EXISTING.includes(session) && (
                <Button color="red" variant="light" onClick={() => setUnlinking(true)}>
                  {t('channels.actions.unlink')}
                </Button>
              )}
""",
        """              {EXISTING.includes(session) && (
                <Button color="red" variant="light" onClick={() => setUnlinking(true)}>
                  {t('channels.actions.unlink')}
                </Button>
              )}
              {EXISTING.includes(session) && (
                <Button color="red" variant="outline" onClick={() => setErasing(true)}>
                  {t('channels.actions.erase')}
                </Button>
              )}
""",
    ),
    (
        """      {unlinking && <UnlinkDialog onClose={() => setUnlinking(false)} />}
""",
        """      {unlinking && <UnlinkDialog onClose={() => setUnlinking(false)} />}
      {erasing && <EraseDialog onClose={() => setErasing(false)} />}
""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    (
        """    intro:
      'Платформа обрабатывает только чаты номеров из списка «Разрешённые номера» (Настройки → WhatsApp). Остальные чаты аккаунта отбрасываются при получении.',
""",
        """    intro:
      'Пока «Отвечать всем» выключено (Настройки → WhatsApp), платформа обрабатывает только чаты номеров из списка «Разрешённые номера»; включено — все личные чаты номера, кроме «Исключений». Остальные чаты, группы, статусы и каналы отбрасываются при получении.',
""",
    ),
    (
        """      WORKING: 'Номер привязан, сообщения разрешённых номеров принимаются.',
""",
        """      WORKING: 'Номер привязан, сообщения принимаются.',
""",
    ),
    (
        """      unlink: 'Отвязать номер',
    },
""",
        """      unlink: 'Отвязать номер',
      erase: 'Отвязать и стереть данные WAHA',
    },
    erase: {
      title: 'Стереть данные WAHA?',
      message:
        'Номер отвяжется, а шлюз WAHA удалит с сервера свою копию переписки, чатов и контактов этого номера — вернуть её нельзя. На телефоне переписка остаётся; диалоги в админке не удаляются. Чтобы подключить номер снова, понадобится новый QR-код.',
      confirmLabel: 'Чтобы подтвердить, введите «{{word}}»',
      submit: 'Стереть',
      cancel: 'Отмена',
    },
""",
    ),
])
print('erase wired')
PY
```

Expected: `erase wired`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-client-delete.spec.ts apps/api/test/channels-erase-api.int-spec.ts apps/api/test/channels-api.int-spec.ts apps/admin/src/pages/channels-erase.spec.tsx apps/admin/src/pages/channels-page.spec.tsx`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  46 passed (46)`.

- [ ] **Step 5: Прогнать все проверки, сборку и проверку в браузере**

Run: `pnpm check && bash scripts/e2e-smoke.sh`

Expected: код 0; `Tests  3409` (`3408 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `59 passed`), `Test Files  359`; `pnpm build` (отдельно) — код 0; `e2e-smoke.sh` — `4 passed`. Отступления прогона: (1) в тесте без слова `undefined` подставлял значение по умолчанию («стереть») — `null` вместо `undefined`; (2) `prettier` уложил `it.each(...)` этого теста в одну строку. План исправлен, тест записан из плана заново.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/channels.ts apps/api/src/channels/whatsapp/waha-client.ts apps/api/src/channels/whatsapp/whatsapp-session-admin.ts apps/api/src/channels/channels.controller.ts apps/api/src/channels/whatsapp/waha-client-delete.spec.ts apps/api/test/channels-erase-api.int-spec.ts apps/admin/src/api/channels.ts apps/admin/src/channels/use-whatsapp.ts apps/admin/src/pages/channels-page.tsx apps/admin/src/pages/channels-erase.spec.tsx apps/admin/src/i18n/ru.ts
git commit -m "feat(channels): «Отвязать и стереть данные WAHA» for an administrator, confirmed by the word — the number unlinked and the session deleted with WAHA's copy of its data on the server

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 8: Выкладка оставляет у Caddy, как у приложения, только текущий и прежний образ

Перенос «Образы Caddy на сервере» (из части 3): тег образа Caddy не меняется от сборки к сборке (`amintravel-caddy:2.11.7-ratelimit-0.1.0`), каждая выкладка привязывает тег к новому образу, а прежний остаётся без тега, но с хешем реестра — его не удаляют ни список тегов (только образы приложения), ни `prune` (на сервере 47 таких образов, 3,3 ГБ). Теперь `deploy.sh` до перепривязки тега запоминает id образа Caddy, который был текущим, и после переключения удаляет образы обоих репозиториев по одному списку id (`remove_old_images`): у приложения остаются новый и прежний (как раньше), у Caddy — новый и тот, что служил до выкладки. Не `prune`: ничего другого на сервере не трогается; образ, который ещё использует контейнер, Docker удалить не даёт — выкладку это не роняет. Первая выкладка с этой правкой уберёт накопленные образы Caddy (координатор считает до и после, задача 10).

**Files:**
- Create: `deploy/test/old-images.spec.ts`
- Modify (скриптом): `deploy/deploy.sh`

**Interfaces:**
- Produces: функция `remove_old_images REPOSITORY KEEP…` в `deploy.sh`; `PREVIOUS_CADDY_IMAGE`, `PREVIOUS_CADDY_ID`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `deploy/test/old-images.spec.ts`:

```ts
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const DEPLOY = join(import.meta.dirname, '..');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
const APP = 'ghcr.io/kubatbek-a/amintravel';
const CADDY = 'ghcr.io/kubatbek-a/amintravel-caddy';

/**
 * docker as remove_old_images needs it: `image inspect` answers by the lines `<ref> <id>` of
 * $FAKE/refs, `image ls` by the lines `<repository> <id>` of $FAKE/images, `image rm` writes each
 * id it removes to $FAKE/removed — but refuses those of $FAKE/in-use, as Docker does.
 */
const FAKE_DOCKER = `#!/usr/bin/env bash
set -u
case "$1 $2" in
  'image inspect')
    id=$(awk -v r="\${!#}" '$1 == r { print $2 }' "$FAKE/refs")
    [ -n "$id" ] || exit 1
    echo "$id"
    ;;
  'image ls')
    awk -v r="\${!#}" '$1 == r { print $2 }' "$FAKE/images"
    ;;
  'image rm')
    shift 2
    status=0
    for id in "$@"; do
      if grep -qx "$id" "$FAKE/in-use"; then
        echo "conflict: $id is used by a container" >&2
        status=1
        continue
      fi
      echo "$id" >>"$FAKE/removed"
    done
    exit "$status"
    ;;
  *) exit 1 ;;
esac
`;

/** remove_old_images as deploy.sh defines it, run against the fake docker. */
function removeOldImages(
  options: { refs: string[]; images: string[]; inUse?: string[] },
  ...args: string[]
) {
  const root = mkdtempSync(join(tmpdir(), 'amin-images-'));
  roots.push(root);
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'docker'), FAKE_DOCKER);
  chmodSync(join(bin, 'docker'), 0o755);
  writeFileSync(join(root, 'refs'), options.refs.map((line) => `${line}\n`).join(''));
  writeFileSync(join(root, 'images'), options.images.map((line) => `${line}\n`).join(''));
  writeFileSync(join(root, 'in-use'), (options.inUse ?? []).map((id) => `${id}\n`).join(''));
  writeFileSync(join(root, 'removed'), '');
  const definition = /^remove_old_images\(\) \{\n[\s\S]*?^\}\n/m.exec(deploySh)?.[0];
  if (definition === undefined) throw new Error('deploy.sh defines no remove_old_images');
  const run = spawnSync(
    'bash',
    ['-c', `set -euo pipefail\n${definition}remove_old_images "$@"`, 'bash', ...args],
    {
      env: { ...process.env, PATH: `${bin}:${process.env['PATH']}`, FAKE: root },
      encoding: 'utf8',
    },
  );
  const removed = readFileSync(join(root, 'removed'), 'utf8').split('\n').filter(Boolean);
  return { status: run.status, removed };
}
const roots: string[] = [];

/** The old images on the server (stage 6, part 5: the images of Caddy piled up — 47 of them). */
describe('the old images a deploy removes', () => {
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  it('keeps of Caddy the new image and the one that served, though they share one tag', () => {
    const { status, removed } = removeOldImages(
      {
        refs: [`${CADDY}:2.11.7-ratelimit-0.1.0 sha256:new`, 'sha256:served sha256:served'],
        images: [
          `${CADDY} sha256:new`,
          `${CADDY} sha256:served`,
          `${CADDY} sha256:old1`,
          `${CADDY} sha256:old2`,
          `${CADDY} sha256:old1`,
          `${APP} sha256:app`,
        ],
      },
      CADDY,
      `${CADDY}:2.11.7-ratelimit-0.1.0`,
      'sha256:served',
    );

    expect(status).toBe(0);
    expect(removed.sort()).toEqual(['sha256:old1', 'sha256:old2']);
  });

  it('keeps of the application its new and its previous image, as before', () => {
    const { removed } = removeOldImages(
      {
        refs: [`${APP}:new sha256:n`, `${APP}:previous sha256:p`],
        images: [`${APP} sha256:n`, `${APP} sha256:p`, `${APP} sha256:o`, `${CADDY} sha256:c`],
      },
      APP,
      `${APP}:new`,
      `${APP}:previous`,
    );

    expect(removed).toEqual(['sha256:o']);
  });

  it('keeps only what exists of what it is told to keep: the first deploy has no previous image', () => {
    const { removed } = removeOldImages(
      { refs: [`${APP}:new sha256:n`], images: [`${APP} sha256:n`, `${APP} sha256:o`] },
      APP,
      `${APP}:new`,
      '',
    );

    expect(removed).toEqual(['sha256:o']);
  });

  it('never fails the deploy for an image a container still uses', () => {
    const { status, removed } = removeOldImages(
      {
        refs: [`${CADDY}:tag sha256:new`],
        images: [`${CADDY} sha256:new`, `${CADDY} sha256:running`, `${CADDY} sha256:old`],
        inUse: ['sha256:running'],
      },
      CADDY,
      `${CADDY}:tag`,
    );

    expect(status).toBe(0);
    expect(removed).toEqual(['sha256:old']);
  });

  it('is what deploy.sh does after the switch, with the Caddy image that served taken before its tag moves', () => {
    const taken = deploySh.indexOf('PREVIOUS_CADDY_ID=$(');
    const retagged = deploySh.indexOf('use_image "$CADDY_IMAGE"');

    expect(deploySh).toMatch(/^PREVIOUS_CADDY_IMAGE=\$\{CADDY_IMAGE:-\}$/m);
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThan(retagged);
    expect(deploySh).toContain(
      'remove_old_images "${NEW_IMAGE%:*}" "$NEW_IMAGE" "${PREVIOUS_IMAGE:-}"',
    );
    expect(deploySh).toContain(
      'remove_old_images "${CADDY_IMAGE%:*}" "$CADDY_IMAGE" "$PREVIOUS_CADDY_ID"',
    );
    expect(deploySh).not.toMatch(/image prune\b[^\n]*(-a\b|--all\b)/);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run deploy/test/old-images.spec.ts`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  5 failed (5)`: `deploy.sh defines no remove_old_images` (четыре теста) и `expected '#!/usr/bin/env bash\n# Deploys one re…' to match /^PREVIOUS_CADDY_IMAGE=…/m`.

- [ ] **Step 3: Список образов к удалению по id**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('deploy/deploy.sh', [
    (
        """#      configuration changed, removes old images (the new and the previous one stay, for a manual
#      rollback);
""",
        """#      configuration changed, removes old images of the application and of Caddy (the new and the
#      previous one of each stay, for a manual rollback; by id, never `prune`);
""",
    ),
    (
        """PREVIOUS_IMAGE=${APP_IMAGE:-}
CADDY_IMAGE=${NEW_CADDY_IMAGE:-${CADDY_IMAGE:?CADDY_IMAGE is not set in .env and not given}}
""",
        """PREVIOUS_IMAGE=${APP_IMAGE:-}
PREVIOUS_CADDY_IMAGE=${CADDY_IMAGE:-}
CADDY_IMAGE=${NEW_CADDY_IMAGE:-${CADDY_IMAGE:?CADDY_IMAGE is not set in .env and not given}}
""",
    ),
    (
        """use_image "$NEW_IMAGE"
NEW_IMAGE=${NEW_IMAGE%@*}
use_image "$CADDY_IMAGE"
CADDY_IMAGE=${CADDY_IMAGE%@*}
""",
        """# remove_old_images REPOSITORY KEEP…: removes every image of REPOSITORY — tagged or not: the tag
# of Caddy stays the same from build to build, so the image it replaced loses it — but those KEEP
# names (a name:tag or an id each; one that names no image keeps nothing). By id, in one list,
# never `prune`: nothing else on the server is touched, and an image a container still uses stays
# (Docker refuses to remove it; the deploy goes on).
remove_old_images() {
  local repository=$1 keep=() ref id
  shift
  for ref in "$@"; do
    if [ -n "$ref" ] && id=$(docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null); then
      keep+=("$id")
    fi
  done
  docker image ls --no-trunc --format '{{.ID}}' "$repository" | sort -u |
    while read -r id; do
      case " ${keep[*]} " in
        *" $id "*) ;;
        *) printf '%s\\n' "$id" ;;
      esac
    done | xargs -r docker image rm >/dev/null 2>&1 || true
}

use_image "$NEW_IMAGE"
NEW_IMAGE=${NEW_IMAGE%@*}
# The Caddy image that serves now, by its id: the new one takes its tag over just below (stage 6,
# part 5: it stays as the previous one, as the application's does).
PREVIOUS_CADDY_ID=$(docker image inspect --format '{{.Id}}' "${PREVIOUS_CADDY_IMAGE%@*}" 2>/dev/null || true)
use_image "$CADDY_IMAGE"
CADDY_IMAGE=${CADDY_IMAGE%@*}
""",
    ),
    (
        """repository=${NEW_IMAGE%:*}
docker image ls "$repository" --format '{{.Repository}}:{{.Tag}}' |
  grep -v -x -F -e "$NEW_IMAGE" -e "${PREVIOUS_IMAGE:-none}" | xargs -r docker image rm >/dev/null 2>&1 || true
# Untagged leftovers (a Caddy image replaced by a newer build of the same tag).
docker image prune -f >/dev/null 2>&1 || true
""",
        """remove_old_images "${NEW_IMAGE%:*}" "$NEW_IMAGE" "${PREVIOUS_IMAGE:-}"
remove_old_images "${CADDY_IMAGE%:*}" "$CADDY_IMAGE" "$PREVIOUS_CADDY_ID"
# Untagged leftovers of other images (no tag and no digest).
docker image prune -f >/dev/null 2>&1 || true
""",
    ),
])
print('old images by id')
PY
bash -n deploy/deploy.sh && docker run --rm -v "$PWD/deploy:/mnt:ro" koalaman/shellcheck:v0.11.0 /mnt/deploy.sh && echo shellcheck ok
```

Expected: `old images by id`, затем `shellcheck ok`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run deploy/test/old-images.spec.ts deploy/test/runtime.spec.ts deploy/test/release-files.spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  14 passed (14)`; локальная проверка шага 5 — `images before: 3, after: 2, the served and the new kept: yes`.

- [ ] **Step 5: Проверить на настоящем Docker (локально)**

Функция из `deploy.sh` против настоящего Docker — так, как копятся образы Caddy на сервере: три сборки одного тега, каждая отправлена в реестр (у образа появляется хеш реестра), следующая забирает тег, прежняя остаётся без тега, но с хешем — `docker image ls <репозиторий>` её показывает. Реестр — одноразовый контейнер `registry:2.8.3` на `127.0.0.1:5099`; ничего, кроме репозитория `127.0.0.1:5099/amin-images-check`, не трогается.

Run:

```bash
set -euo pipefail
dir=$(mktemp -d)
repo=127.0.0.1:5099/amin-images-check
docker run -d --rm --name amin-images-registry -p 127.0.0.1:5099:5000 registry:2.8.3 >/dev/null
trap 'docker stop amin-images-registry >/dev/null; rm -rf "$dir"' EXIT
until curl -sf http://127.0.0.1:5099/v2/ >/dev/null; do :; done
ids=()
for n in 1 2 3; do
  echo "$n" >"$dir/n"
  printf 'FROM scratch\nCOPY n /n\n' >"$dir/Dockerfile"
  docker build -q -t "$repo:tag" "$dir" >/dev/null
  docker push -q "$repo:tag" >/dev/null
  ids+=("$(docker image inspect --format '{{.Id}}' "$repo:tag")")
done
listed() { docker image ls --no-trunc --format '{{.ID}}' "$repo" | sort -u; }
before=$(listed | wc -l | tr -d ' ')
bash -c "set -euo pipefail
$(sed -n '/^remove_old_images() {$/,/^}$/p' deploy/deploy.sh)
remove_old_images $repo $repo:tag ${ids[1]}"
after=$(listed | wc -l | tr -d ' ')
kept=$(listed | tr '\n' ' ')
[ "$kept" = "$(printf '%s\n' "${ids[1]}" "${ids[2]}" | sort | tr '\n' ' ')" ] && same=yes || same=no
echo "images before: $before, after: $after, the served and the new kept: $same"
listed | xargs -r docker image rm -f >/dev/null
```

Expected: `images before: 3, after: 2, the served and the new kept: yes`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3414 passed (3414)`, `Test Files  360 passed (360)`; `typecheck`, `eslint`, `prettier`, `pnpm build` — код 0; `shellcheck` (шаг 3) — без замечаний. Отступлений нет.

- [ ] **Step 7: Коммит**

```bash
git add deploy/deploy.sh deploy/test/old-images.spec.ts
git commit -m "fix(deploy): keep of Caddy, as of the application, only the new and the previous image — removed by id after the switch, never prune

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: Документы — README (правило контактов, «Отвечать всем», «Каналы», сторож, «Обновить», выкладка), спецификация (§4, §8, §17), карта этапа (строка 5, вопрос 20, «Переносы из части 5», «Итоги»), план

**Files:**
- Modify (скриптом): `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md`
- Modify: `apps/api/test/waha-pipeline.int-spec.ts` (фильтр запросов расписания; шаг 1a)
- Create: `docs/superpowers/plans/2026-10-16-stage-6/05-answer-all.md` (этот план)

- [ ] **Step 1: Обновить документы**

Run:

```bash
python3 - <<'PY'
from pathlib import Path
import re

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('README.md', [
    (
        """- **Разрешённые номера.** На этапе 3 к WAHA подключён личный номер владельца, поэтому платформа имеет дело только с номерами из настройки `whatsapp.allowedNumbers` (раздел «Настройки»); пустой список — не обрабатывается ни один чат. Проверка — `ContactAllowList` (`apps/api/src/conversations/contact-allow-list.ts`): контакт WhatsApp допускается, только если среди его идентификаторов есть номер из списка; LID без номера не допускается. Список читается таким, какой хранится сейчас, при каждой проверке (`SettingsService.current`): номер, убранный из списка, не получает больше ничего — ни в web, ни в worker; база не ответила — проверка завершается ошибкой, задача повторится (закрыто по умолчанию). Приём webhook читает список из кеша, который сбрасывается при изменении настройки в этом же процессе (`SettingsService.invalidate`). Канал проверяет список сам там, где приходит событие, до записи чего-либо (части 2–3 этапа 3: другие чаты, группы, статусы, каналы и рассылки не сохраняются, не попадают в журнал с текстом или номером, не ставятся в очередь и остаются без ответа); `ConversationsStore` проверяет ещё раз и для контакта не из списка ничего не пишет (`refused`).
""",
        """- **Правило контактов** (`ContactPolicy`, `apps/api/src/conversations/contact-policy.ts`; до этапа 6 — `ContactAllowList`). Пока «Отвечать всем» выключено (`whatsapp.answerAll`, по умолчанию; на этапах 3–6 к WAHA подключён личный номер владельца), платформа имеет дело только с номерами из настройки `whatsapp.allowedNumbers` (раздел «Настройки»); пустой список — не обрабатывается ни один чат; контакт WhatsApp допускается, только если среди его идентификаторов есть номер из списка; LID без номера не допускается. Включено (этап 6, часть 5; рабочий номер турфирмы) — допускается любой личный чат номера, кроме номеров `whatsapp.excludedNumbers` (до 200: сотрудники, партнёры, родные), в том числе клиент, известный только по LID; список разрешённых номеров не читается. Контакт без идентификаторов (стёртый клиент) не допускается ни в каком режиме. Правило читается таким, каким хранится сейчас, при каждой проверке (`SettingsService.current`): номер, убранный из списка или внесённый в исключения, и выключенный режим действуют сразу — ни web, ни worker не пишут и не отправляют больше ничего; база не ответила — проверка завершается ошибкой, задача повторится (закрыто по умолчанию). Приём webhook читает правило из кеша, который сбрасывается при изменении настройки в этом же процессе (`SettingsService.invalidate`). Канал проверяет правило сам там, где приходит событие, до записи чего-либо (части 2–3 этапа 3: другие чаты, группы, статусы, каналы и рассылки не сохраняются, не попадают в журнал с текстом или номером, не ставятся в очередь и остаются без ответа; номер-исключение — счётчик `excluded`); `ConversationsStore` проверяет ещё раз и для контакта, которого правило не допускает, ничего не пишет (`refused`).
- **«Отвечать всем»** (этап 6, часть 5; включает администратор в «Настройки» → WhatsApp, подтвердив галочкой; изменение `answerAll`, `excludedNumbers` или `allowedNumbers` ставит `whatsapp.contacts`). Webhook принимает личный чат любого номера, кроме исключений (по номеру и по LID исключения, который заранее узнаёт `whatsapp.contacts`), и чат по LID, который никто ещё не сопоставил с номером. Worker (`WhatsAppNewContacts`) берёт номер LID из `whatsapp_contacts`, из идентификаторов известного клиента или, для сообщения, у WAHA (`GET /api/default/lids/<lid>@lid`, до 3 с); номер-исключение — событие удаляется из `channel_events`. Первое сообщение нового контакта (ни у одного клиента нет его номера или LID), если оно не история до подключения, — один вопрос WAHA, было ли в его чатах сообщение до момента подключения (до 3 с): было или WAHA не ответил — диалог создаётся `human` (`preexisting`), менеджер может включить AI вручную; список чатов при подключении не загружается. Клиент, номер которого не определился, хранится только с LID: AI отвечает и «печатает» в чат `<lid>@lid`, правка из админки идёт туда же, заявка — без телефона (менеджер отвечает в том же чате WhatsApp). Ход AI не ждёт пометок `whatsapp_contacts`. `whatsapp.contacts` держит в `whatsapp_contacts` только исключения с их LID (без `preexisting`); профили — клиентов с сообщением за 7 дней (по номеру, не больше 3 за запуск); сверка — чаты диалогов с сообщением за сутки (до 30 клиентов за запуск (время вышло — остальные в следующий прогон, окно не двигается), кроме исключений); счёт потерянных сообщений («Каналы», тревога `lost_messages`) — по всем событиям сообщений за сутки; «Обновить все» — задача `conversation.refresh` на каждый диалог за сутки (до 50, ключ — id диалога; итог — число поставленных задач); тишина сторожа — только в рабочие часы. В журнале — id события и «да/нет» (`whatsapp new contact checked`, `whatsapp new contact not checked: WAHA did not answer`), без номера. Номер клиента в `whatsapp_contacts` не попадает: после «Удалить данные клиента» он остаётся только в хранилище WAHA.
""",
    ),
    (
        """(только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`; `WhatsAppSessionAdmin`)""",
        """(только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`, `…/erase`; `WhatsAppSessionAdmin`)""",
    ),
    (
        """«Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID — и тогда, когда WAHA отказал в отвязке (4xx).""",
        """«Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID — и тогда, когда WAHA отказал в отвязке (4xx). «Отвязать и стереть данные WAHA» (этап 6, часть 5; `POST …/erase`, тело `{"confirm":"стереть"}`, ввод слова в окне): отвязка (отказ 4xx не мешает), момент подключения и LID забываются, затем `DELETE /api/sessions/default` — сессия удаляется вместе с хранилищем WAHA на сервере (сообщения, чаты, контакты номера); WAHA не ответил на отвязку — ничего не стирается. На телефоне всё остаётся, диалоги админки не трогаются; «Подключить» создаёт новую сессию. После стирания открыта тревога `whatsapp_unpaired` (в базе есть сообщения WhatsApp) — до привязки номера.""",
    ),
    (
        """или событий разрешённых чатов нет дольше `watchdog.silenceMinutes` (0 — никогда);""",
        """или событий разрешённых чатов нет дольше `watchdog.silenceMinutes` (0 — никогда; при «Отвечать всем» считается только время внутри `business.workHours` — ночью и в выходной тишина сессию не перезапускает);""",
    ),
    (
        """(любой вошедший менеджер; диалог — только с номером из списка разрешённых, иначе 409 `CONVERSATION_NOT_LISTED`;""",
        """(любой вошедший менеджер; диалог — только с контактом, которого допускает правило контактов, иначе 409 `CONVERSATION_NOT_LISTED`;""",
    ),
    (
        """сверка его номеров с WhatsApp за сутки (`WhatsAppReconciler.reconcileNumber`, окно и отметка общей сверки не меняются)""",
        """сверка его чатов с WhatsApp за сутки (`WhatsAppReconciler.reconcileContact`: номер и его LID, у клиента только с LID — LID; окно и отметка общей сверки не меняются)""",
    ),
    (
        """вывод задачи (обработчик возвращает объект — `JobRunner` сохраняет его как `output`) и одна строка журнала `conversations refreshed`.""",
        """вывод задачи (обработчик возвращает объект — `JobRunner` сохраняет его как `output`) и одна строка журнала `conversations refreshed`. При «Отвечать всем» «Обновить все» ставит по задаче на каждый диалог с сообщением за сутки (до 50, ключ — id диалога; идут друг за другом) — итог задачи «все» — число поставленных задач, строка журнала `conversation refreshes queued`.""",
    ),
    (
        """платформа их не читает, а «Отвязать» их не стирает.""",
        """платформа их не читает, а «Отвязать» их не стирает (стирает «Отвязать и стереть данные WAHA» в «Каналах», этап 6, часть 5).""",
    ),
    (
        """пересоздаёт Caddy, если изменились его образ или Caddyfile.""",
        """пересоздаёт Caddy, если изменились его образ или Caddyfile; удаляет старые образы приложения и Caddy по id (`remove_old_images`, этап 6, часть 5): остаются новый и прежний образ каждого (тег Caddy один на все сборки — прежним считается образ, служивший до выкладки), не `prune` — ничего другого на сервере не трогается, образ, который использует контейнер, остаётся.""",
    ),
])

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    (
        """| WhatsApp | предел исходящих в минуту, предел сообщений контакту в час, список номеров-исключений, возраст сообщения, старше которого AI не отвечает |""",
        """| WhatsApp | «Отвечать всем» (`whatsapp.answerAll`, выключено до рабочего номера; выключено — только список разрешённых номеров), список номеров-исключений (`whatsapp.excludedNumbers`, до 200), предел исходящих в минуту, предел сообщений контакту в час, возраст сообщения, старше которого AI не отвечает |""",
    ),
    (
        """- При первом подключении backend загружает из WAHA список уже существующих чатов и помечает их как `preexisting`. Старая переписка в базу не импортируется.""",
        """- Список чатов при подключении не загружается: по первому сообщению нового контакта (ни у одного клиента нет его номера или LID) backend один раз спрашивает WAHA, было ли в его чатах сообщение до момента подключения (до 3 с); было или WAHA не ответил — контакт `preexisting` (этап 6, часть 5). Старая переписка в базу не импортируется.""",
    ),
    (
        """- Входящее может прийти от скрытого идентификатора (`@lid`) вместо номера. Адаптер запрашивает у WAHA сопоставление LID → номер; в `customer_identities` хранятся оба значения. Если номер не определился, AI спрашивает телефон у клиента, как в Instagram.""",
        """- Входящее может прийти от скрытого идентификатора (`@lid`) вместо номера. Адаптер запрашивает у WAHA сопоставление LID → номер при приёме (до 3 с); в `customer_identities` хранятся оба значения. Если номер не определился, клиент хранится по LID, AI отвечает в его чат; заявка такого клиента — без телефона, менеджер отвечает в том же чате (этап 6, часть 5: телефон заявки — только канала, модель его не получает).""",
    ),
    (
        """- Сессия WAHA хранится в отдельной базе нашего PostgreSQL и входит в резервные копии.""",
        """- Сессия WAHA хранится в отдельной базе нашего PostgreSQL и входит в резервные копии. «Отвязать и стереть данные WAHA» в «Каналах» (только администратор, ввод слова) удаляет сессию вместе с её хранилищем на сервере; на телефоне всё остаётся.""",
    ),
    (
        """- AI никогда не отвечает номерам из списка в настройках и в группах; группы не сохраняются.""",
        """- Режим «Отвечать всем» (`whatsapp.answerAll`; включается вместе с рабочим номером): все личные чаты номера, кроме списка номеров-исключений, — исключения не сохраняются вовсе; выключен — только номера списка разрешённых. AI никогда не отвечает исключениям и в группах; группы не сохраняются.""",
    ),
    (
        """или событий нет дольше порога в рабочие часы — сессия перезапускается""",
        """или событий нет дольше порога в рабочие часы (`business.workHours`; на рабочем номере — 120 минут) — сессия перезапускается""",
    ),
    (
        """backend запрашивает у WAHA последние сообщения по недавним чатам и добавляет в базу те, которых там нет;""",
        """backend запрашивает у WAHA последние сообщения по чатам диалогов с сообщением за последние сутки (не список чатов аккаунта) и добавляет в базу те, которых там нет;""",
    ),
    (
        """7. Темп ответов в WhatsApp: документация WAHA советует 30–60 секунд между сообщениями и не более 4 в час на контакт, что для живого диалога мало; значения подбираются на тестовом номере.""",
        """7. Темп ответов в WhatsApp: документация WAHA советует 30–60 секунд между сообщениями и не более 4 в час на контакт, что для живого диалога мало; значения подбираются на тестовом номере. Этап 6: значения этапа 3 оставлены (6 исходящих в минуту, 20 одному клиенту в час), при первом ограничении WhatsApp снижаются вдвое.""",
    ),
])

MAP = 'docs/superpowers/plans/2026-10-16-stage-6/README.md'
p = Path(MAP)
text = p.read_text()
row = re.compile(r'^\| 5 \| «Отвечать всем» \|.*$', re.M)
if len(row.findall(text)) != 1:
    raise SystemExit('the row of part 5 is not there once')
text = row.sub(
    lambda _: """| 5 | «Отвечать всем» (план `05-answer-all.md`) | `whatsapp.answerAll` (выкл.; включение — с подтверждением) и `whatsapp.excludedNumbers` (до 200); `ContactPolicy` вместо `ContactAllowList` во всех местах, что читали список (выключено — ровно как раньше); webhook: исключение — `excluded`, LID без сопоставления принимается; worker (`WhatsAppNewContacts`): номер LID у WAHA при приёме (≤ 3 с), исключение — событие удаляется, `preexisting` нового контакта по первому сообщению (WAHA не ответил — `human`), клиент только с LID — ответ в чат LID, заявка без телефона; `whatsapp_contacts` — только исключения; сверка — диалоги за сутки (≤ 30; время вышло — остальные в следующий прогон), профили — клиенты недели (≤ 3), потери — все чаты, «Обновить все» — задача на диалог; тишина сторожа — рабочие часы; «Отвязать и стереть данные WAHA» (`logout` + `DELETE` сессии, слово «стереть», только `admin`); `deploy.sh` — старые образы Caddy по id (перенос части 3); шаг документации (3г) | 4 | Тесты: выключено — прежние тесты списка проходят (переименован только класс); включено — чат не из исключений принят и получает ход, исключение не хранится (и по LID, узнанному worker), группа отброшена всегда; старый контакт и WAHA без ответа — `human`; LID без номера принят и получает ответ; сверка, профили и «Обновить все» — по диалогам с пределами; стирание WAHA — порядок и отказы; `remove_old_images` на подделке и настоящем Docker; `pnpm build && e2e-smoke.sh`. После выкладки (личный номер, режим выключен): поведение не изменилось — `whatsapp_contacts`, отбросы, журнал нового режима — как до выкладки; образов Caddy — 1–2 | нет (номер `0039` не занят: пометка `preexisting` — у диалога) | L, 8 задач кода + документы |""",
    text,
)
p.write_text(text)

edit(MAP, [
    (
        """
## 6. Учесть из этапов 1–5
""",
        """
#### Из части 5 (план `05-answer-all.md`)

- **Часть 6 (переход на рабочий номер), по шагам раздела 3:** до QR — «Отвязать и стереть данные WAHA» личного номера кнопкой в «Каналах» (вопрос 13; тревога `whatsapp_unpaired` откроется и закроется после привязки рабочего номера — так и задумано); после стирания координатор сверяет счётом, что базы WAHA опустели (`select count(*) from pg_database where datdba = (select oid from pg_roles where rolname = 'waha')` и размеры — до и после: живьём `DELETE /api/sessions/default` на GOWS с хранилищем в PostgreSQL не проверялся); в 09:00 — исключения (номера владельца, вопрос 10; по умолчанию пусто), `watchdog.silenceMinutes` 120, затем «Отвечать всем» галочкой и `ai.enabled`. Список разрешённых номеров при «Отвечать всем» не читается — его чистит координатор перед включением (вопрос 20).
- **Первая неделя (3в), счётный SQL нового режима:** новых диалогов за сутки и из них `preexisting` (`select preexisting, count(*) from conversations where created_at > now() - interval '1 day' group by 1`); клиентов только с LID (`select count(*) from customers c where not exists (select 1 from customer_identities i where i.customer_id = c.id and i.kind = 'phone') and c.erased_at is null`); строки журнала worker `whatsapp new contact not checked` и `whatsapp lid not resolved` (WAHA не ответил — диалог ушёл менеджеру); отбросы `excluded`. Живьём не проверено: форма ответа `GET /api/default/lids/<lid>@lid` (поле `pn`) — первый клиент только с LID покажет, сопоставляет ли WAHA; если нет — все такие клиенты остаются по LID (ответ идёт, телефона у заявки нет).
- **Два клиента на одного человека:** клиент, которого WAHA не сопоставил (только LID), напишет позже с чата по номеру — получится второй клиент (идентификаторы не связаны); менеджер объединяет вручную (спецификация §4). Счёт — в первую неделю.
- **Потери при «Отвечать всем»** считаются по всем событиям сообщений за сутки (отступление от карты «по диалогам за сутки», план части 5): видна и потеря первого сообщения нового контакта; сверка её не вернёт (контакта без диалога она не читает) — «Обновить» его диалога тоже, пока диалога нет.
- **Нагрузка на WAHA:** новый контакт — до 3 вопросов (номер LID, история по номеру и по LID) в пределах 3 с каждый; сверка — до 30 клиентов × 2 чата раз в `watchdog.reconcileMinutes` (5 мин), не уложилась в 15 с — строка `whatsapp reconcile ran out of time`, окно не двигается; «Обновить все» — до 50 задач подряд. Время сверки и строки `whatsapp reconcile ran out of time` — замер первой недели; часто — уменьшить `RECONCILE_CONTACTS_MAX`.
- **Клиент только с LID и исключения:** правило контактов не видит LID исключений (`whatsapp_contacts`) — если номер клиента, известного только по LID, позже внесут в исключения, новые события его чата отбрасываются, а уже поставленные ответы и ответы менеджера уходят. Если в первую неделю появятся такие клиенты — передавать в `ContactRule` при `all` и LID исключений.
- **Чтения настроек в worker:** читатель событий берёт правило контактов из базы на каждое событие человека (2 запроса); если на рабочем объёме это заметно в `pg_stat_statements` — кеш с инвалидацией при изменении настроек.
- **«Обновить все» при «Отвечать всем»** показывает число поставленных задач, не найденных сообщений.
- **Номер стёртого клиента (перенос части 4):** при «Отвечать всем» номера клиентов не попадают в `whatsapp_contacts` и в настройки — после стирания номер остаётся только в хранилище WAHA (и в его ночной копии). На личном номере — в `whatsapp.allowedNumbers` и `settings_history`, пока координатор не очистит список (вопрос 20); историю настроек стирание не трогает.
- **Образы Caddy (перенос части 3):** сделано (`remove_old_images`); первая выкладка части 5 уберёт накопленные — числа в «Итоги» (задача 10 плана).

## 6. Учесть из этапов 1–5
""",
    ),
    (
        """19. **Instagram.** *По умолчанию:* после этапа 6, отдельным планом, когда вы вернётесь к Meta.
""",
        """19. **Instagram.** *По умолчанию:* после этапа 6, отдельным планом, когда вы вернётесь к Meta.
20. **Список разрешённых номеров и его история при переходе** (перенос части 4: номер стёртого клиента остаётся в `whatsapp.allowedNumbers` и `settings_history`). *По умолчанию:* перед включением «Отвечать всем» координатор очищает список разрешённых номеров (при «Отвечать всем» он не читается); историю настроек не чистим — это записи действий администратора; если юрист потребует — отдельное решение.
""",
    ),
])
p = Path(MAP)
text = p.read_text().rstrip('\n')
text += '\n' + '''- **Часть 5** — план `05-answer-all.md` (8 задач кода, задача документов и шаги координатора после выкладки): настройки `whatsapp.answerAll` (выкл.; включение — с подтверждением) и `whatsapp.excludedNumbers` (до 200); `ContactPolicy` вместо `ContactAllowList` во всех местах (правило `list`/`all`; выключено — как раньше); webhook — исключение `excluded`, LID без сопоставления — worker; `WhatsAppNewContacts` — номер LID у WAHA, `preexisting` нового контакта по первому сообщению (WAHA не ответил — `human`), событие исключения удаляется; клиент только с LID — ответ в чат LID, заявка без телефона; `whatsapp.contacts`, профили, сверка, потери и «Обновить все» — по правилу; тишина сторожа — рабочие часы (`workTimeBetween`); «Отвязать и стереть данные WAHA» (`POST /api/channels/whatsapp/erase`); `deploy.sh` — старые образы Caddy по id (`remove_old_images`). Основа — `main` 6489997. Миграций нет. Тесты: 3330 → 3414 (файлов 346 → 360). Основной файл админки: 132 155 → 132 750 байт (`gzip -9`, +595 Б). `e2e-smoke.sh` — `4 passed`. Отступления прогона (каждое — в плане у своего шага): прежний тест `contact-policy.spec.ts` — 2 чтения настроек вместо 1 (выключатель и список, один раз на все контакты); `prettier` (тип правила, импорты, кнопка; переименованные файлы форматирует шаг 3 задачи 2; блоки тестов задач 3–8 отформатированы до их применения); `eslint` (`require-await`, `expect.any(String) as unknown`); `null` вместо `undefined` в тесте слова стирания; ложное падение `samo-prices.spec.ts › a large answer` — отдельно проходит; `waha-pipeline.int-spec.ts` — ложное падение (задача по расписанию `whatsapp.contacts` кончает профилями, и их запросы попадали между `startTyping` и `stopTyping`): после проверки фильтр теста дополнен запросами `/api/contacts…`. Ничего не включено: «Отвечать всем» выключено, исключений нет, данные WAHA не стёрты. Построчная проверка (opus): CRITICAL 0, IMPORTANT 2 (новый контакт, чей LID WAHA не назвал из-за сбоя, мог оказаться исключением и получить ответ AI — теперь `unresolved` и диалог у менеджера; сверка при «Отвечать всем» не успевала за 15 с на рабочем объёме и падала каждый раз — теперь ≤ 30 клиентов, истёкшее время не сбой и окно не двигается), MEDIUM 3 (клиент только с LID и LID исключений; чтение правила из базы на каждое событие worker; фильтр `waha-pipeline.int-spec.ts` дополнен запросами профилей), MINOR 3 (скрипт карты после переноса на `main` 0c2f9e3; «Обновить все» показывает число поставленных задач; повторное чтение LID у клиента с двумя номерами — без правки) — внесены коммитами 7e0c97b, e68a8fc и 5e8a00a. Итоговая проверка (opus): правок нет — исправления I1 (новый контакт, чей LID WAHA не назвал из-за сбоя или без настроенного WAHA, — `unresolved`, диалог у менеджера; контакт, о котором WAHA ответил «номера нет», — клиент по LID, как было) и I2 (сверка при «Отвечать всем» — ≤ 30 клиентов; истёкшее время — строка `whatsapp reconcile ran out of time`, не сбой, `markReconciled` не вызывается) верны; при выключенном режиме код ветки ведёт себя как `main` (обе правки — только при `rule.kind === 'all'`, `run()` задачи вызывается без срока); скрипты задач 4 и 5 плана, применённые к ветке до этих задач, дают файлы ветки байт в байт; числа тестов задач 4–9 сходятся (+1 и +1). Итог ветки: `pnpm check` — `Tests  3414 passed (3414)`, `Test Files  360 passed (360)` (ложное `samo-prices.spec.ts › a large answer` — отдельно `59 passed`); `pnpm build` и `e2e-smoke.sh` — `4 passed`; `check-files` — `16 files, 0 problem(s)`.''' + '\n'
p.write_text(text)
print('documents updated')
PY
```

Expected: `documents updated`.

Затем скопировать план в репозиторий (он уже лежит в `docs/superpowers/plans/2026-10-16-stage-6/05-answer-all.md` рабочей ветки).

- [ ] **Step 1a: Фильтр профилей в `waha-pipeline.int-spec.ts`** (построчная проверка M3: задача по расписанию `whatsapp.contacts` кончает обновлением профилей, и под нагрузкой полного прогона запросы `/api/contacts…` попадали между `startTyping` и `stopTyping`)

Заменить в `apps/api/test/waha-pipeline.int-spec.ts`

```ts
    // The scheduled whatsapp.contacts job may ask WAHA about the session and LIDs meanwhile: only
    // the calls of the reply are compared here.
    const calls = waha.requests
      .slice(before)
      .filter((call) => !/^\/api\/(sessions\/|default\/lids\/|default\/chats\/)/.test(call.url));
```

на

```ts
    // The scheduled whatsapp.contacts job may ask WAHA about the session, the LIDs and the profile
    // meanwhile: only the calls of the reply are compared here.
    const calls = waha.requests
      .slice(before)
      .filter(
        (call) => !/^\/api\/(sessions\/|default\/lids\/|default\/chats\/|contacts)/.test(call.url),
      );
```

Expected: `pnpm vitest run apps/api/test/waha-pipeline.int-spec.ts` — `4 passed`. Падение было гонкой с расписанием (отдельно файл проходил), поэтому «тест падает» не воспроизводится.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3414 passed (3414)`, `Test Files  360`; `pnpm build` (отдельно) — код 0. Отступлений нет.

- [ ] **Step 3: Коммит**

```bash
git add README.md apps/api/test/waha-pipeline.int-spec.ts docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/05-answer-all.md
git commit -m "docs(stage-6): «Отвечать всем» — README, spec (sections 4, 8, 17), the map of stage 6 (row 5, question 20, carry-overs of part 5, outcomes), the plan of part 5

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 10: После выкладки — координатор (на сервере, только числа и коды)

Выполняет координатор после слияния и выкладки. Ни номеров, ни имён, ни текстов: только числа, «да/нет» и коды. Команды — от пользователя `deploy` в `/opt/amin` (`cd /opt/amin && sudo -u deploy …`).

- [ ] **Step 1: До выкладки — образы и отбросы**

Run (на сервере, до слияния):

```bash
cd /opt/amin
echo "caddy images: $(sudo -u deploy docker image ls ghcr.io/kubatbek-a/amintravel-caddy --no-trunc --format '{{.ID}}' | sort -u | wc -l)"
echo "app images: $(sudo -u deploy docker image ls ghcr.io/kubatbek-a/amintravel --no-trunc --format '{{.ID}}' | sort -u | wc -l)"
df --output=avail,pcent / | tail -1
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from whatsapp_contacts"
sudo -u deploy docker compose logs --since 24h web | grep -c '"msg":"channel events dropped"'
```

Expected: числа — образов Caddy (на 2026-10-17 — 47), образов приложения (2), свободное место, строк `whatsapp_contacts` (номера списка разрешённых), строк отбросов за сутки — записать в «Итоги».

- [ ] **Step 2: Выкладка**

Run: `tail -n 3 /opt/amin/deploy.log` и `sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from settings where key in ('whatsapp.answerAll', 'whatsapp.excludedNumbers')"`

Expected: `deploy: done: … <коммит> serves`; `0` — обе новые настройки по умолчанию: «Отвечать всем» выключено, исключений нет.

- [ ] **Step 3: Образы после выкладки**

Run: те же три первые строки шага 1.

Expected: образов Caddy — 1 или 2 (новый и служивший до выкладки; один, если сборка дала тот же образ), образов приложения — 2; свободного места больше примерно на 3 ГБ. Числа — в «Итоги». Если образов Caddy больше двух — в журнале выкладки нет ошибки (удаление молчит): `docker image ls` с `--digests` (только хеши) — координатору для разбора, перенос в «Итоги».

- [ ] **Step 4: Поведение не изменилось (через час)**

Run:

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from whatsapp_contacts"
sudo -u deploy docker compose logs --since 1h web | grep '"msg":"channel events dropped"' | grep -c '"whatsapp [a-z.]* excluded"'
sudo -u deploy docker compose logs --since 1h worker | grep -c -e 'whatsapp new contact' -e 'conversation refreshes queued' -e 'whatsapp lid not resolved'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from customers where created_at > now() - interval '1 hour' and erased_at is null"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select session from channel_watch where channel = 'whatsapp'"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from system_alerts where status = 'open'"
sudo -u deploy docker compose logs --since 1h web worker | grep -c '"level":[5-6][0-9]'
```

Expected: строк `whatsapp_contacts` — столько же, сколько в шаге 1 (номера списка); отбросов `excluded` — 0; строк нового режима в журнале worker — 0; новых клиентов за час — только с номерами списка (как до выкладки: 0, если тестовые номера не писали); сессия — `WORKING`; открытых тревог — 0; ошибок уровня 50+ — 0. Числа — в «Итоги».

- [ ] **Step 5: Записать итоги**

Числа шагов 1–4 — в «Итоги частей» карты этапа (`docs/superpowers/plans/2026-10-16-stage-6/README.md`, строка «После выкладки» части 5), коммит в `main`.
