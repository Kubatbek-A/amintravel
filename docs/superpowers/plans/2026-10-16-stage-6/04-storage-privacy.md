# Этап 6, часть 4. Хранение и приватность: срок хранения файлов, «Удалить данные клиента», страница `/privacy`, ссылка в первом ответе AI — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `fe87d2c`, ветка перенесена на `0c6df90`** (там только итоги части 3 в карте) (часть 3 слита и выложена: миграция `0037_ops_indexes`, пределы памяти, очистка GHCR; до части — `Tests  3289`, `Test Files  336`; 38 миграций, последняя `0037_ops_indexes`). Рабочая ветка `stage-6-part-4` (worktree `$S/s6p4-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграция `0038_storage_privacy`.**

**Goal:** До подключения рабочего номера у платформы есть всё, что нужно для личных данных клиентов: администратор может включить срок хранения файлов (по умолчанию выключен — ничего не удаляется), может по просьбе клиента одним действием стереть его данные (необратимо, только `admin`, с подтверждением, повтор безопасен), а клиент получает в первом ответе AI ссылку на публичную страницу политики конфиденциальности на русском и кыргызском, где написано, какие данные, зачем, кому они передаются, сколько хранятся и как их удалить.

**Architecture:** База — миграция `0038` (`attachments.status` получает `expired`, `customers.erased_at`, таблица `file_removals` — очередь файлов к удалению, частичный индекс `attachments_stored_created_at_idx`). Файлы удаляются **после** фиксации строк: путь, который отпускает файл (срок хранения, стирание клиента), в той же команде или транзакции записывает его ключ в `file_removals`; после фиксации файл удаляется, строка очереди — следом; что осталось после сбоя, доделывает `cleanup.run` (`removeQueuedFiles`). Срок хранения — `expireOldAttachments` в `cleanup.run` (worker): пачками по индексу, только при `storage.attachmentDays > 0`, не в окно ночной копии 20:55–21:30 UTC; вложение становится `expired` (файл, имя файла, расшифровка и описание уходят, сообщение остаётся), фото профиля — у клиентов без сообщений за срок. Стирание клиента — `CustomerErasure` (web, `POST /api/customers/:id/erase`): одна транзакция под блокировкой доступа администратора и блокировками идентификаторов клиента (те же, что у приёма сообщения): сообщения очищаются (строки остаются — с идентификатором WhatsApp, по которому сверка не вернёт их снова), вложения — `expired`, вызовы инструментов AI и события канала с номером или LID клиента удаляются, заявки — без имени, телефона, заметки и комментариев, идентификаторы клиента удаляются, клиент — «Удалённый клиент» (`erased_at`), диалоги — `human` и закрыты; клиент без идентификаторов не допускается правилом списка ни к приёму правок, ни к ответу, ни к ходу AI. Страница — `GET /privacy` (web, вне префикса `/api`, без входа, CSP `default-src 'none'`), текст собирается из фактов системы и полей настройки `storage.privacyOperator`. Ссылка — правило кода в `AiTurn`: первый ответ диалога (`firstReply`) получает в конце строку со ссылкой `https://<DOMAIN>/privacy` на языке клиента. Админка — группа настроек «Хранение и приватность», кнопка «Удалить данные клиента» в карточке диалога (только `admin`, ввод слова «удалить»), вид стёртого клиента и файла, удалённого по сроку.

**Tech Stack:** TypeScript 6, NestJS 12 (Fastify), Drizzle ORM 0.45, PostgreSQL 18 (CTE с изменением данных, `FOR UPDATE SKIP LOCKED`, `pg_advisory_xact_lock`), React 19 + Mantine (админка), Vitest 5, Playwright (`e2e-smoke.sh`). Новых зависимостей и переменных окружения нет (`DOMAIN` у worker — с части 2).

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 2 («Файлы»), 4 («Настройки», «Хранение»), 7 (согласие при первом контакте), 12 («Персональные данные»), 13 (страница политики), 17 (вопрос 4). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — раздел 3 («Хранение: настройки», «Удалить данные клиента», «Политика конфиденциальности», «Согласие и приветствие», «OpenAI ZDR»), 3г (часть 4), 4 (строка 4), 5 («Переносы из части 1» — счёт строк и файлов копии; «из части 2» — `system_alerts` без срока; «из части 3» — порядок «сначала данные клиента», проходы без хода, «Восстановление»), 6, 7 (вопросы 5–8), 9. Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `fe87d2c` (`schema.ts` — `attachments`, `customers`, `customer_identities`, `whatsapp_contacts`, `channel_events`, `leads`, `lead_events`, `tool_calls`, `ai_runs`, `media_runs` — каскад с вложения; `conversations-store.ts` — блокировки идентификаторов и повтор по `external_id` до транзакции; `message-changes.ts` — клиент без идентификаторов не допускается; `outgoing-messages.ts` — ответ не уходит без идентификаторов, в режиме `human`, закрытому; `ai-turns.ts` — `take` без `ai_due_at` — `none`; `media-fetcher.ts`, `voice-queue.ts`, `photo-queue.ts`, транскрибер и описатель — работают только с `pending`/`stored`; `whatsapp-reconcile.ts` — сверка сравнивает по `external_id`; `whatsapp-profiles.ts` — `avatarKeyOf`; `cleanup.service.ts`, `ai-turn-retention.ts` — образец срока пачками; `settings.ts` контрактов и админки; `create-http-app.ts` — глобальный префикс, `admin-static.ts` — запасной маршрут `/*`; `ai-context.ts`, `ai-turn.ts` — `firstReply`; `deploy/backup.sh` — счёт строк и файлов перед копией); код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к рабочей ветке задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, скрипты — как написаны), коммит на задачу; строки `Tests`, `Test Files` и описания падений ниже — из этого прогона. Отступления прогона — в описании шага «Прогнать все проверки» своей задачи: план исправлен, файлы записаны из плана заново, шаг повторён.

**Решения части** (направление — карта этапа, разделы 3, 5 и 6; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Срок хранения | `storage.attachmentDays`, 0–3650 дней, **по умолчанию 0 — не удалять** (вопрос 5 раздела 7: рекомендуется 365, включает координатор по слову владельца). Включённый: вложения `stored` старше срока (по `attachments.created_at`, индекс `attachments_stored_created_at_idx`) — пачками по 200, не больше 10 пачек за запуск `cleanup.run` (раз в 15 минут); вложение — `expired`: ключ файла, имя файла, расшифровка или описание и их состояние — пусто; сообщение и его текст остаются; фото профиля — у клиентов, у которых нет диалога с сообщением за срок (одна пачка за запуск) | задачи 1, 3 |
| Файл после строки | ключ уходит в `file_removals` той же командой (CTE), что меняет строку; файл удаляется после фиксации, строка очереди — после файла. Сбой между ними оставляет строку очереди: следующий `cleanup.run` удаляет файл (удаление отсутствующего — не ошибка) и строку. Ключ, на который снова ссылается клиент (`customers.avatar_key` — профиль успел записать фото заново), не удаляется: строка очереди уходит без файла | задачи 1, 3 |
| Окно ночной копии | `backup.sh` считает строки `messages`/`attachments` и файлы тома перед `pg_dump` и `restic backup` (21:00 UTC), а `backup-check.sh` сверяет «не меньше» (перенос части 1). Строк эта часть не удаляет никогда (вложение `expired` и очищенное сообщение остаются строками) — счёт строк не меняется; файлы срок хранения и очередь удаления не трогают с 20:55 до 21:30 UTC. Стирание клиента администратором в эти минуты оставляет файлы в очереди (`CustomerErasure.erase` не вызывает `removeQueuedFiles` в окне, `inBackupWindow(now)`): их удалит первая очистка после 21:30 UTC — число файлов копии не меньше насчитанного; записано в README | задачи 3, 4 |
| Стирание: что уходит | тексты сообщений, история правок, расшифровки (`messages.transcript`), реакции, коды ошибок; файлы тома и фото профиля; имена файлов, расшифровки и описания вложений; имя, имя от менеджера, номер, язык, имена WhatsApp; идентификаторы клиента (`customer_identities`), события канала (`channel_events`), где встречается его номер или LID с `@` (за 30 дней их хранения; LID номера берётся и из `whatsapp_contacts`, но сама строка — данные списка разрешённых номеров, `whatsapp.allowedNumbers` — остаётся: задача `whatsapp.contacts` создаёт её снова, пока номер в списке); вызовы инструментов AI его диалогов (`tool_calls` — в них имя заявки); в заявках — имя (`—`), телефон, заметка и комментарии событий | задача 4 |
| Стирание: что остаётся | строки сообщений (направление, автор, тип, время, статус, идентификатор WhatsApp — случайный, без номера: по нему приём и сверка узнают старое сообщение и не создают его заново), строки вложений (`expired`), диалоги (`human`, закрыты), клиент «Удалённый клиент» (`erased_at`), заявки (тур, цены, статус, комиссия — учёт), проходы AI и расшифровок (`ai_runs`, `media_runs` — только числа: расход по дням не меняется), `ai_turns`; номер в списке разрешённых номеров (настройка `whatsapp.allowedNumbers`) и в `settings_history` — данные администратора, стирание их не трогает (в README; вопрос владельцу — чистить ли историю настроек). Новое сообщение того же человека создаёт **нового** клиента (идентификаторов нет) | задача 4 |
| Сообщения очищаются, а не удаляются | удалённая строка сообщения вернулась бы: сверка (`channel.reconcile`, окно до суток) и «Обновить» добавляют сообщение WhatsApp, которого нет в базе, а WAHA хранит переписку как связанное устройство. Удаление строки ещё каскадом унесло бы `media_runs` (расход по дням) | задача 4 |
| Стирание: одна транзакция | под `underAdminAccessLock` (только активный `admin`), затем блокировки идентификаторов клиента в порядке приёма (`lockIdentities`, общий для `ConversationsStore` и стирания) — приём сообщения этого клиента ждёт стирания или стирание ждёт приёма, затем строки диалогов `FOR UPDATE` (ответ AI или менеджера ждёт и находит закрытый диалог без идентификаторов). Файлы — после фиксации. Повтор: клиент уже стёрт — то же действие с нулями, `erased_at` первого раза | задача 4 |
| После стирания | ход AI не начинается (`ai_due_at` пусто, режим `human`; продление аренды идущего хода не проходит), ответ не уходит (`refused`), правка и реакция старого сообщения не принимаются (`refused`: у клиента нет идентификаторов), профиль WhatsApp не пишется в стёртого клиента (условие `erased_at is null`, записанное фото удаляется), имя вручную не записывается (`PUT /api/customers/:id/name` — 404); идущий ход AI не создаёт заявку и не пишет вызовы инструментов стёртому клиенту (`AiLeads` и `AiRunLog` читают строку клиента `FOR SHARE` — стирание держит её `FOR UPDATE`, поэтому они ждут его и видят `erased_at`) | задача 4 |
| Журнал | `customer erased`: `actorId`, `customerId` и числа (диалоги, сообщения, вложения, файлы, заявки, события, вызовы инструментов); отказ не-администратора — `customer erase refused` с кодом. Ни номера, ни имени, ни текста | задача 4 |
| Хранилище WAHA | **не трогается**: WAHA — связанное устройство телефона турфирмы; удалить чат в WAHA (`DELETE /chats`) значит удалить его и на телефоне. Страница политики пишет, что переписка остаётся в WhatsApp у клиента, на телефоне турфирмы и в копии WhatsApp на сервере платформы (подключённое устройство); сама копия в хранилище WAHA — в «Переносах из части 4» (решение I-1 этапа 3 пересматривается в части 5) | задачи 5, 7 |
| `/privacy` | `GET /privacy` (вне `/api`, без входа, `@Public`), HTML собирается кодом из фактов системы и настроек: `storage.privacyOperator` (название, адрес, контакт — пустое: «турфирма», адрес не пишется, контакт — этот номер WhatsApp) и `storage.attachmentDays` (срок файлов). Русский и кыргызский разделы на одной странице (ссылки-якоря `#ru`, `#ky`). CSP `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, без скриптов, картинок и внешних ресурсов; `cache-control: no-cache`. Текст — черновик автора по фактам системы, без выдуманных юридических фактов; реквизиты и проверку юристом даёт владелец (раздел 7) | задача 5 |
| Ссылка в первом ответе | правило кода, не текст администратора: `AiTurn` дописывает к первому ответу диалога (`context.firstReply`: AI ещё не отвечал и согласия нет) строку «Как мы храним и используем ваши данные: https://<DOMAIN>/privacy» (кыргызский — «Маалыматтарыңыз кантип сакталат жана колдонулат: …»), если `DOMAIN` задан и ссылки в ответе ещё нет. Инструкции и префикс запроса не меняются — кеш промпта не сбрасывается. `ai-eval` — без ссылки (нет `DOMAIN`) | задача 5 |
| OpenAI ZDR | не запрашивается (вопрос 8): страница честно пишет, что OpenAI получает переписку, голосовые и фото, не обучает на них модели и хранит запросы до 30 дней для контроля злоупотреблений | задача 5 |

**Часть готова, когда** задачи 1–7 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, `pnpm build && bash scripts/e2e-smoke.sh` — код 0, `check-files.mjs` — 0 расхождений. **Выкладка:** миграция `0038` (столбец, таблица, индекс, проверка — таблицы малы); web и worker пересоздаются выкладкой. Ничего не удаляется до слова владельца: `storage.attachmentDays` — 0, стирание — только кнопкой администратора. **После выкладки** — координатор (задача 8, только числа).

## Global Constraints

Правила этапов 1–5 и частей 1–3 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Часть добавляет к ответу AI строку кода со ссылкой; модель не получает ни новых инструментов, ни данных.
2. **Личные данные:** в журнал процесса, в ответы ошибок и в выводы шагов координатора — только id, коды и числа; ни номеров, ни имён, ни текстов, ни имён файлов. Тест журнала стирания проверяет отсутствие номера и имени.
3. **Необратимое — только по слову владельца:** срок хранения по умолчанию 0; стирание — только `admin`, подтверждение словом «удалить» на сервере (`confirm: 'удалить'`), а не только в браузере.
4. **Миграции** транзакционные и только добавляющие или ослабляющие (новое значение проверки, новый столбец, новая таблица, индекс обычным `CREATE INDEX` — до рабочего номера таблицы малы): прежний релиз работает на новой схеме — `expired` он не пишет, а встретив после отката, показывает как «файл не получен» (контракт прежнего релиза его не знает — список «Диалогов» с таким вложением отвечает 500 до повторной выкладки; при откате с включённым сроком — `storage.attachmentDays` в 0 до отката, README).
5. **Тесты** не ходят во внешний мир; базы срока хранения и таблиц — свои (`createDatabase`), чтобы срок не задел строки других файлов.

## Review Focus

1. **Стирание** (задача 4): полнота (каждый столбец с данными клиента — пусто или удалён), что остаётся (числа расхода, учёт заявок), одна транзакция и порядок блокировок (приём, ответ, ход AI, сверка, профиль), повтор, только `admin`.
2. **Файлы** (задачи 1, 3, 4): ни один путь не удаляет файл до фиксации строки; сбой между строкой и файлом доводится; ключ, на который снова ссылаются, не удаляется; окно копии.
3. **Срок хранения** (задача 3): при 0 ничего не меняется; только старше срока; сообщения целы; ход AI видит пометку, а не «не расшифровано».
4. **`/privacy`** (задача 5): без входа, без внешних ресурсов, экранирование полей настройки, текст только из фактов системы, кыргызский текст — черновик для владельца.
5. **Ссылка** (задача 5): ровно в первом ответе диалога, на языке клиента, без смены инструкций.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` этого прогона). До части — `Tests  3289`, `Test Files  336`:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3293` (`3292 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `59 passed`), `Test Files  337` |
| 2 | `Tests  3300 passed (3300)`, `Test Files  338 passed (338)` |
| 3 | `Tests  3307` (`3306 passed`, `1 failed` — то же ложное, отдельно `59 passed`), `Test Files  340` |
| 4 | `Tests  3316 passed (3316)`, `Test Files  342 passed (342)` (3313 + 3 теста исправлений проверки — арифметика) |
| 5 | `Tests  3326 passed (3326)`, `Test Files  345 passed (345)` (3323 + 3 — арифметика) |
| 6 | `Tests  3330 passed (3330)`, `Test Files  346 passed (346)` (3327 + 3 — арифметика); `e2e-smoke.sh` — `4 passed`; основной файл админки 131 488 → 132 118 байт gzip (+630 Б) |
| 7 | `Tests  3330 passed (3330)` (прогон исправлений проверки, все пройдены), `Test Files  346`; документы; `pnpm build` отдельно — код 0; `check-files.mjs` — `26 files, 0 problem(s)` |

---
### Task 1: Миграция 0038 — вложение «удалено по сроку», отметка стирания клиента, очередь файлов к удалению

Вложение получает состояние `expired`: файл удалён по сроку хранения или при стирании клиента, строка остаётся (сообщение, расход его расшифровки — `media_runs` уходят каскадом только с вложением). Клиент получает `erased_at` — когда администратор стёр его данные. Таблица `file_removals` — ключи файлов тома, которые строки уже отпустили, а файл ещё не удалён: путь, который отпускает файл, пишет ключ в ту же транзакцию, файл удаляется после фиксации. Частичный индекс `attachments_stored_created_at_idx` — хранимые файлы по возрасту (срок хранения, задача 3).

**Files:**
- Create: `apps/api/drizzle/0038_storage_privacy.sql` (drizzle-kit, затем замена целиком), `apps/api/drizzle/meta/0038_snapshot.json` (drizzle-kit)
- Modify: `apps/api/src/db/schema.ts`, `packages/contracts/src/conversations.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit) — правка скриптом
- Test: `apps/api/test/storage-privacy-tables.int-spec.ts` (новый); `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/customer-name-tables.int-spec.ts`, `apps/api/test/ops-tables.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `ATTACHMENT_STATUSES` (база и контракты) — `['pending', 'stored', 'failed', 'expired']`; `customers.erasedAt: Date | null`; таблица `fileRemovals` (`storageKey` — первичный ключ, `createdAt`); индекс `attachments_stored_created_at_idx`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом или заменяет, должны быть такими, как в `0c6df90`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
70e267069c8e635af4d8bf16a42eee4aadd7f74c apps/api/src/db/schema.ts
0a5493cf5d3b160daacadfdc273bb6562e7233a0 packages/contracts/src/conversations.ts
bf2f92a18aac399801f08b485ada504fcf1c93bd packages/contracts/src/settings.ts
bf8a2ff99683a79728dc4559793bfcbca2535ce1 packages/contracts/src/settings.spec.ts
38701366b6ddd81fb01dc021e45184d99c47d0c7 packages/contracts/src/index.ts
772515a3dcb8ff0f587ed62d916330646223b659 apps/api/test/migrate.int-spec.ts
3305b9b873fa588a64138ade6712a8cd1a68c60a apps/api/test/schema.int-spec.ts
16e0c99cdc7ba90bb92d69505abadcd103dd698f apps/api/test/database.int-spec.ts
1027120aaf0675d34c8b15f6af7082b181f12825 apps/api/test/customer-name-tables.int-spec.ts
1faf8efd489df85b8ec7ebdad9d535250135d156 apps/api/test/ops-tables.int-spec.ts
b937401c79219188daf9620f6f31e9a47db0914c apps/api/test/conversations-api.int-spec.ts
6f5ed412adb3640f2825bce9f325c71adfa7966d apps/admin/src/i18n/ru.ts
a367bc41aade5d7588addf2fce1d15d3a57c29f6 apps/admin/src/settings/edit-setting-dialog.tsx
77a572f7aff68bae046e11f49cc6cb9bb54e1e60 apps/admin/src/settings/setting-text.ts
af9630963090dd0c2a5272ae1cbffba3b18f009f apps/api/src/worker/cleanup.service.ts
9fab4c1e5957ae8c7bd0c5f19eb7b181836453ae apps/api/src/ai/ai-context.ts
42cea5cc9b216ec3e6981d6559e7f51d196fba1a apps/api/src/conversations/conversations-store.ts
819530e35574c2bba0b48d8b1f4bbfc7c44e864f apps/api/src/conversations/conversations-reader.ts
e74ee89b44db0e6ccf3a955f990b2b44ff214760 apps/api/src/conversations/conversations-admin.module.ts
f593d211af6ffb3d8d5f91c9a95db84a2a9550dc apps/api/src/channels/whatsapp/whatsapp-profiles.ts
471549533ce56730efcf05c4ddef292dea71cd76 apps/api/src/http/create-http-app.ts
eb278909aea1d0c2cc4026f49ba0198689975785 apps/api/src/web.module.ts
690c1b19dc5ae670d832c3e34ba5306d4b7bddfc apps/api/src/ai/ai-turn.ts
c80f7e9aaa2a405c2f912d4da97de2477482cb2c apps/api/src/ai/ai-turn.module.ts
3dc7e4dee43fd461a78288ee2e440340416630ff apps/admin/src/pages/conversation-page.tsx
f867224f00ddfcf6e90ff5320aa98311c1b582fa apps/admin/src/conversations/message-item.tsx
7a5a7bb3dc8968f3a79031e0883dc47440a336f2 apps/admin/src/conversations/conversation-text.ts
2810752720ce5c6ed62a5fdfd05a8fef211d659d apps/admin/src/api/conversations.ts
eab3a250c460a622a1494fa6ebcb60b9ac93e1c0 apps/admin/src/conversations/use-conversations.ts
3e894cc1133f6d1217a429af817d9bf562ae7aba apps/admin/src/test/conversations.ts
751a39ba1a3ef022d56bc6ed59a85c712f94f090 apps/api/src/ai/ai-leads.ts
fc6cce9a570d40b86adff38b7ce2bbb7dd7e0a09 apps/api/src/ai/ai-run-log.ts
020045acc14c65f7582b99c47425afe52aa5265c apps/api/src/conversations/customer-name.controller.ts
d973c0645e8b526f4daed45725232bd47603445d README.md
b1ea371ed53f2980f57363f60e69c99a4d6698a9 docs/superpowers/specs/2026-10-05-travel-platform-design.md
a0d43e4e069403e842f405400b1169c2fde4c6f0 docs/superpowers/plans/2026-10-16-stage-6/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/storage-privacy-tables.int-spec.ts`:

```ts
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ATTACHMENT_STATUSES } from '@amin/contracts';
import { runMigrations } from '../src/db/migrate.js';
import * as schema from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/**
 * What migration 0038 (stage 6, part 4) gives the storage and the privacy of the customers' data:
 * an attachment whose file went (`expired`), the mark of a customer whose data an administrator
 * erased, the queue of the files to remove after their rows, and the stored files by their age. A
 * database of its own, migrated: no row of these tests reaches another file.
 */
describe('the tables of the storage and the privacy', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let messageId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const customer = await client.query<{ id: string }>(
      'INSERT INTO customers DEFAULT VALUES RETURNING id',
    );
    const conversation = await client.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai') RETURNING id`,
      [customer.rows[0]!.id],
    );
    const message = await client.query<{ id: string }>(
      `INSERT INTO messages (conversation_id, channel, direction, author, type, status, occurred_at)
       VALUES ($1, 'whatsapp', 'in', 'customer', 'audio', 'received', now()) RETURNING id`,
      [conversation.rows[0]!.id],
    );
    messageId = message.rows[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  let position = 0;
  const attachment = (status: string, storageKey: string | null) =>
    client.query(
      'INSERT INTO attachments (message_id, position, status, storage_key) VALUES ($1, $2, $3, $4)',
      [messageId, (position += 1), status, storageKey],
    );

  it('keeps an attachment whose file went, without a file, and the same list in the contracts', async () => {
    expect([...schema.ATTACHMENT_STATUSES]).toEqual(['pending', 'stored', 'failed', 'expired']);
    expect([...ATTACHMENT_STATUSES]).toEqual([...schema.ATTACHMENT_STATUSES]);
    expect(await brokenConstraint(attachment('expired', null))).toBeUndefined();
    expect(await brokenConstraint(attachment('expired', 'whatsapp/2026/10/a'))).toBe(
      'attachments_storage_key_check',
    );
    expect(await brokenConstraint(attachment('gone', null))).toBe('attachments_status_check');
  });

  it('indexes only the stored files, by their age', async () => {
    const { rows } = await client.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'attachments_stored_created_at_idx'",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('(created_at)');
    expect(rows[0]!.indexdef).toContain("WHERE (status = 'stored'::text)");
  });

  it('marks when the data of a customer was erased, and queues a file once', async () => {
    const erased = await client.query<{ erased_at: Date | null }>(
      'INSERT INTO customers (erased_at) VALUES (now()) RETURNING erased_at',
    );
    expect(erased.rows[0]!.erased_at).toBeInstanceOf(Date);

    await client.query("INSERT INTO file_removals (storage_key) VALUES ('whatsapp/2026/10/b')");
    const again = await client.query(
      "INSERT INTO file_removals (storage_key) VALUES ('whatsapp/2026/10/b') ON CONFLICT DO NOTHING",
    );
    expect(again.rowCount).toBe(0);
    const queued = await client.query<{ created_at: Date }>(
      "SELECT created_at FROM file_removals WHERE storage_key = 'whatsapp/2026/10/b'",
    );
    expect(queued.rows).toHaveLength(1);
  });

  it('runs 0038 again over itself, keeping the rows', async () => {
    await attachment('expired', null);

    const reopened = await reopenMigrationsFrom(client, '0038_storage_privacy');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    const kept = await client.query<{ count: string }>(
      "SELECT count(*) FROM attachments WHERE status = 'expired'",
    );
    expect(Number(kept.rows[0]!.count)).toBeGreaterThanOrEqual(2);
    expect(await brokenConstraint(attachment('gone', null))).toBe('attachments_status_check');
  });
});
```

Затем прежние тесты, которые знают число миграций и списки таблиц и индексов (скрипт; каждое место — с проверкой, сколько раз оно встречается):

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, times in pairs:
        if text.count(old) != times:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}, expected {times}')
        text = text.replace(old, new)
    p.write_text(text)

TABLES = (
    """      'customers',
      'knowledge_article_versions',
""",
    """      'customers',
      'file_removals',
      'knowledge_article_versions',
""",
    1,
)
edit('apps/api/test/migrate.int-spec.ts', [
    ("expect(result).toEqual({ applied: 38 });", "expect(result).toEqual({ applied: 39 });", 1),
    ("[{ count: '38' }]", "[{ count: '39' }]", 3),
    ("[{ applied: 38 }, { applied: 0 }]", "[{ applied: 39 }, { applied: 0 }]", 1),
    TABLES,
])
edit('apps/api/test/database.int-spec.ts', [TABLES])
edit('apps/api/test/schema.int-spec.ts', [
    (
        """      'attachments_pkey',
""",
        """      'attachments_pkey',
      'attachments_stored_created_at_idx',
""",
        1,
    ),
    (
        """      'customers_pkey',
""",
        """      'customers_pkey',
      'file_removals_pkey',
""",
        1,
    ),
])
# 0035 and 0037 run again now run 0038 after them: it is safe to run again.
edit('apps/api/test/customer-name-tables.int-spec.ts', [
    ("expect(reopened).toBe(3);", "expect(reopened).toBe(4);", 1),
    ("expect(await runMigrations(url)).toEqual({ applied: 3 });", "expect(await runMigrations(url)).toEqual({ applied: 4 });", 1),
])
edit('apps/api/test/ops-tables.int-spec.ts', [
    ("expect(reopened).toBe(1);", "expect(reopened).toBe(2);", 1),
    ("expect(await runMigrations(url)).toEqual({ applied: 1 });", "expect(await runMigrations(url)).toEqual({ applied: 2 });", 1),
])
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/storage-privacy-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts apps/api/test/ops-tables.int-spec.ts`

Expected: FAIL — `Test Files  6 failed (6)`, `Tests  11 failed | 26 passed (37)`: `migrate.int-spec.ts` — `expected { applied: 38 } to deeply equal { applied: 39 }` (и `count: '38'`, два раннера); `database.int-spec.ts` — `expected [ 'ai_runs', 'ai_turns', …(34) ] to deeply equal [ … …(35) ]`; `schema.int-spec.ts` — `expected [ …(113) ] to deeply equal [ …(115) ]`; `customer-name-tables.int-spec.ts` — `expected 3 to be 4`; `ops-tables.int-spec.ts` — `expected 1 to be 2`; `storage-privacy-tables.int-spec.ts` — `expected [ 'pending', 'stored', 'failed' ] to deeply equal [ …, 'expired' ]`, индекса нет (`expected [] to have a length of 1 but got +0`), `column "erased_at" of relation "customers" does not exist`, `violates check constraint "attachments_status_check"`.

- [ ] **Step 4: Схема и контракты**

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

edit('apps/api/src/db/schema.ts', [
    (
        """/** An attachment is `pending` until `media.fetch` stores its file, or `failed`. */
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed'] as const;
""",
        """/**
 * An attachment is `pending` until `media.fetch` stores its file, or `failed`; `expired` — its file
 * went (stage 6, part 4): past `storage.attachmentDays`, or with the customer's data erased. The
 * row stays (the message, the cost of its transcription), without the file, its name and its text.
 */
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired'] as const;
""",
    ),
    (
        """    /** When WhatsApp was last asked about the profile (a failed ask: set so it is asked again in an hour); empty until then. */
    profileCheckedAt: timestamp('profile_checked_at', { withTimezone: true }),
""",
        """    /** When WhatsApp was last asked about the profile (a failed ask: set so it is asked again in an hour); empty until then. */
    profileCheckedAt: timestamp('profile_checked_at', { withTimezone: true }),
    /**
     * When an administrator erased the customer's data («Удалить данные клиента», stage 6, part 4):
     * the names, the number, the identities, the texts and the files went, the row stays for the
     * conversations and the leads it holds. Empty — never erased.
     */
    erasedAt: timestamp('erased_at', { withTimezone: true }),
""",
    ),
    (
        """    uniqueIndex('attachments_message_id_position_key').on(t.messageId, t.position),
    check('attachments_status_check', sql`${t.status} in ${sqlList(ATTACHMENT_STATUSES)}`),
""",
        """    uniqueIndex('attachments_message_id_position_key').on(t.messageId, t.position),
    // The stored files by their age (stage 6, part 4): the cleanup expires those older than
    // `storage.attachmentDays`; the expired ones and those never stored are not in it.
    index('attachments_stored_created_at_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'stored'`),
    check('attachments_status_check', sql`${t.status} in ${sqlList(ATTACHMENT_STATUSES)}`),
""",
    ),
    (
        """/**
 * Every event a channel sent us, as it came, of the chats the allow-list has (part 2 writes it
""",
        """/**
 * The files of our storage that no row refers to any more and that are still to remove (stage 6,
 * part 4): what lets a file go (the retention of the attachments, the erasure of a customer) writes
 * its key here in the transaction that changes the row; the file is removed after the commit, then
 * the key. What a failure left between them, the cleanup removes (removeQueuedFiles).
 */
export const fileRemovals = pgTable('file_removals', {
  /** The key of the file (`whatsapp/2026/10/<attachment id>`, `whatsapp/avatars/<customer id>`). */
  storageKey: text('storage_key').primaryKey(),
  createdAt: createdAt(),
});

/**
 * Every event a channel sent us, as it came, of the chats the allow-list has (part 2 writes it
""",
    ),
])
edit('packages/contracts/src/conversations.ts', [
    (
        "export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed'] as const;\n",
        """/**
 * `expired` — the file went (stage 6, part 4): past the time files are kept, or with the customer's
 * data erased; the message stays.
 */
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired'] as const;
""",
    ),
])
print('schema.ts and conversations.ts updated')
PY
```

Expected: `schema.ts and conversations.ts updated`.

- [ ] **Step 5: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --name storage_privacy`

Expected: код выхода 0; в конце вывода — `[✓] Your SQL migration file ➜ drizzle/0038_storage_privacy.sql 🚀`; `0038_snapshot.json` — с `prevId` снимка `0037`. drizzle-kit пишет те же изменения, что шаг 6, но без `IF NOT EXISTS`/`IF EXISTS`.

Снимок `0038_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

- [ ] **Step 6: Написать миграцию**

Замените содержимое `apps/api/drizzle/0038_storage_privacy.sql` целиком на:

```sql
-- drizzle-kit (`db:generate --name storage_privacy`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 4), as every migration after 0026: the table, the column and the index are
-- made only when missing, the check is dropped when there and added again.
--
-- Before the working number, while the tables are small: a plain CREATE INDEX holds the writes to
-- `attachments` for the milliseconds it builds (CONCURRENTLY cannot run in the migrator's
-- transaction, the map of stage 6, section 6).
--
-- `file_removals`: the files of our storage no row refers to any more, still to remove — written in
-- the transaction that lets the file go, removed after the commit with the file.
CREATE TABLE IF NOT EXISTS "file_removals" (
	"storage_key" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- `customers.erased_at`: when an administrator erased the customer's data. No default: the table is
-- not rewritten.
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "erased_at" timestamp with time zone;--> statement-breakpoint
-- The stored files by their age: the retention of the attachments (`storage.attachmentDays`).
CREATE INDEX IF NOT EXISTS "attachments_stored_created_at_idx" ON "attachments" USING btree ("created_at") WHERE "attachments"."status" = 'stored';--> statement-breakpoint
-- `expired`: the file went, the attachment stays.
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_status_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_status_check" CHECK ("attachments"."status" in ('pending', 'stored', 'failed', 'expired'));
```

- [ ] **Step 7: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/storage-privacy-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts apps/api/test/ops-tables.int-spec.ts && pnpm --filter @amin/api db:check`

Expected: PASS — `Test Files  6 passed (6)`, `Tests  37 passed (37)`; `db:check` — `Everything's fine 🐶🔥`.

- [ ] **Step 8: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3293` (`3292 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `59 passed`), `Test Files  337`; `typecheck`, `eslint`, `prettier` — код 0, `pnpm build` (отдельно, после ложного падения) — код 0.

- [ ] **Step 9: Коммит**

```bash
git add apps/api/src/db/schema.ts packages/contracts/src/conversations.ts apps/api/drizzle/0038_storage_privacy.sql apps/api/drizzle/meta/0038_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/test/storage-privacy-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts apps/api/test/ops-tables.int-spec.ts
git commit -m "feat(db): an attachment whose file went, the mark of an erased customer, the queue of the files to remove (migration 0038)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Группа настроек «Хранение и приватность» — срок хранения файлов и реквизиты для `/privacy`

Две настройки администратора (спецификация §4, группа «Хранение»): `storage.attachmentDays` — сколько дней хранятся файлы сообщений (0–3650, **по умолчанию 0 — не удалять**; удаление необратимо — включает координатор по слову владельца, вопрос 5 раздела 7), и `storage.privacyOperator` — что страница политики пишет о турфирме (название, адрес, контакт; пустое поле — значение страницы по умолчанию, раздел 7: «турфирма», контакт — этот номер WhatsApp). Единица `days` — новая. В админке — название группы, подписи и подсказки, подписи трёх полей реквизитов, пустое поле в таблице — «—».

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/admin/src/settings/setting-text.ts` — правка скриптом
- Test: `apps/admin/src/settings/setting-storage.spec.tsx` (новый); `packages/contracts/src/settings.spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `SETTING_GROUPS` — `…, 'watchdog', 'storage'`; `SETTING_UNITS` — `…, 'days'`; `SETTINGS['storage.attachmentDays']` — `integer` 0–3650 `days`, по умолчанию 0; `SETTINGS['storage.privacyOperator']` — `texts` (`name`, `address`, `contact`, до 300 символов, пустое можно), по умолчанию все пустые; `PRIVACY_OPERATOR_FIELDS`, `PRIVACY_OPERATOR_MAX`, тип `PrivacyOperator`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/settings/setting-storage.spec.tsx`:

```tsx
import { SETTING_KEYS, SETTINGS, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';
import { formatSettingValue } from './setting-text.js';

const i18n = createI18n();
const t = i18n.t;

const LIST = {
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
};

/** The group «Хранение и приватность» (stage 6, part 4): the days files are kept, the agency's details. */
describe('the settings of the storage and the privacy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the days files are kept, and the empty details of the agency as dashes', () => {
    expect(formatSettingValue(SETTINGS['storage.attachmentDays'].input, 365, t)).toBe('365 дн.');
    expect(formatSettingValue(SETTINGS['storage.attachmentDays'].input, 0, t)).toBe('0 дн.');
    const { input } = SETTINGS['storage.privacyOperator'];
    expect(formatSettingValue(input, { name: '', address: '', contact: '' }, t)).toBe('— · — · —');
    expect(
      formatSettingValue(
        input,
        { name: 'ОсОО «Тур»', address: '', contact: '+996 555 000 111' },
        t,
      ),
    ).toBe('ОсОО «Тур» · — · +996 555 000 111');
  });

  it('names the fields of the details of the agency, and sends them as typed', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/settings', { status: 200, body: LIST });
    api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
    api.on('PUT', '/settings/storage.privacyOperator', {
      status: 200,
      body: LIST.settings.find((setting) => setting.key === 'storage.privacyOperator'),
    });
    const { user } = renderApp('/settings');
    const label = 'Реквизиты для страницы политики';
    const row = await waitFor(() =>
      within(screen.getByRole('table', { name: 'Хранение и приватность' })).getByRole('row', {
        name: new RegExp(label),
      }),
    );
    expect(
      within(screen.getByRole('table', { name: 'Хранение и приватность' })).getByRole('row', {
        name: /Срок хранения файлов/,
      }),
    ).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: label });
    await user.type(within(dialog).getByRole('textbox', { name: 'Название турфирмы' }), 'Тур');
    expect(within(dialog).getByRole('textbox', { name: 'Адрес' })).toHaveValue('');
    expect(within(dialog).getByRole('textbox', { name: 'Контакт по вопросам данных' })).toHaveValue(
      '',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(
        api.calls().filter((call) => call.route === 'PUT /api/settings/storage.privacyOperator'),
      ).toHaveLength(1);
    });
    expect(
      api.calls().find((call) => call.route === 'PUT /api/settings/storage.privacyOperator')?.body,
    ).toEqual({ value: { name: 'Тур', address: '', contact: '' } });
  });
});
```

Затем тест реестра настроек контрактов (скрипт; каждое место — с проверкой, сколько раз оно встречается):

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

edit('packages/contracts/src/settings.spec.ts', [
    (
        """import {
  ALLOWED_NUMBERS_MAX,
  isSettingKey,
  KGS_RATE_CURRENCIES,
""",
        """import {
  ALLOWED_NUMBERS_MAX,
  isSettingKey,
  KGS_RATE_CURRENCIES,
  PRIVACY_OPERATOR_MAX,
""",
    ),
    (
        """      'watchdog.sendFailuresBeforeRestart': 3,
    });
""",
        """      'watchdog.sendFailuresBeforeRestart': 3,
      'storage.attachmentDays': 0,
      'storage.privacyOperator': { name: '', address: '', contact: '' },
    });
""",
    ),
    (
        """      'whatsapp',
      'watchdog',
    ]);
""",
        """      'whatsapp',
      'watchdog',
      'storage',
    ]);
""",
    ),
    (
        """      'watchdog.sendFailuresBeforeRestart': { kind: 'integer', min: 1, max: 20, unit: 'count' },
    });
""",
        """      'watchdog.sendFailuresBeforeRestart': { kind: 'integer', min: 1, max: 20, unit: 'count' },
      'storage.attachmentDays': { kind: 'integer', min: 0, max: 3650, unit: 'days' },
      'storage.privacyOperator': {
        kind: 'texts',
        fields: ['name', 'address', 'contact'],
        maxLength: 300,
      },
    });
""",
    ),
    (
        """  it('allows switching the search cache off, and nothing below that', () => {
""",
        """  it('keeps files for good by default, and takes the details of the agency trimmed, empty or not', () => {
    expect(SETTINGS['storage.attachmentDays'].default).toBe(0);
    const { schema } = SETTINGS['storage.privacyOperator'];

    expect(
      schema.parse({ name: '  ОсОО «Тур»  ', address: '', contact: ' +996 555 000 111 ' }),
    ).toEqual({ name: 'ОсОО «Тур»', address: '', contact: '+996 555 000 111' });
    expect(
      schema.safeParse({ name: 'а'.repeat(PRIVACY_OPERATOR_MAX + 1), address: '', contact: '' })
        .success,
    ).toBe(false);
    expect(schema.safeParse({ name: 'Тур', address: '' }).success).toBe(false);
    expect(PRIVACY_OPERATOR_MAX).toBe(300);
  });

  it('allows switching the search cache off, and nothing below that', () => {
""",
    ),
])
print('settings.spec.ts updated')
PY
```

Expected: `settings.spec.ts updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts apps/admin/src/settings/setting-storage.spec.tsx apps/admin/src/settings/setting-text.spec.ts`

Expected: FAIL — `Test Files  2 failed | 1 passed (3)`, `Tests  6 failed | 130 passed (136)`: `settings.spec.ts` — `expected { …(34) } to deeply equal { 'ai.enabled': false, …(35) }`, `expected [ 'ai', 'media', 'pace', …(4) ] to deeply equal [ …(5) ]`, `expected { …(34) } to deeply equal { …(36) }`, `TypeError: Cannot read properties of undefined (reading 'default')`; `setting-storage.spec.tsx` — `Cannot read properties of undefined (reading 'input')`, `Unable to find role="table" and name "Хранение и приватность"`.

- [ ] **Step 3: Настройки в контрактах и в админке**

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
        """  'whatsapp',
  'watchdog',
] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];
""",
        """  'whatsapp',
  'watchdog',
  'storage',
] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];
""",
    ),
    (
        "export const SETTING_UNITS = ['seconds', 'minutes', 'mebibytes', 'count', 'dollars'] as const;\n",
        """export const SETTING_UNITS = [
  'seconds',
  'minutes',
  'mebibytes',
  'count',
  'dollars',
  'days',
] as const;
""",
    ),
    (
        """/**
 * Every setting, by key: `<group>.<name>`; the section shows the groups in the order of
""",
        """/**
 * The fields of what the page of the privacy policy (`/privacy`, stage 6, part 4) says of the
 * agency: its name, its address, a contact for questions about the data.
 */
export const PRIVACY_OPERATOR_FIELDS = ['name', 'address', 'contact'] as const;
export type PrivacyOperatorField = (typeof PRIVACY_OPERATOR_FIELDS)[number];
export type PrivacyOperator = Readonly<Record<PrivacyOperatorField, string>>;
/** The longest text of one field of the agency's details. */
export const PRIVACY_OPERATOR_MAX = 300;

/** A field of the agency's details: trimmed, at most PRIVACY_OPERATOR_MAX characters, empty allowed. */
const PrivacyOperatorTextSchema = z.string().trim().max(PRIVACY_OPERATOR_MAX);

/**
 * The agency's details on the page of the privacy policy, as the owner gives them (the map of
 * stage 6, section 7). Empty fields until then: the page names «турфирма», gives no address, and
 * names this WhatsApp number as the contact — no legal fact is made up.
 */
function privacyOperatorSetting(group: SettingGroup): SettingDefinition<PrivacyOperator> {
  return {
    group,
    schema: z.object({
      name: PrivacyOperatorTextSchema,
      address: PrivacyOperatorTextSchema,
      contact: PrivacyOperatorTextSchema,
    }),
    default: Object.freeze({ name: '', address: '', contact: '' }),
    input: { kind: 'texts', fields: [...PRIVACY_OPERATOR_FIELDS], maxLength: PRIVACY_OPERATOR_MAX },
  };
}

/**
 * Every setting, by key: `<group>.<name>`; the section shows the groups in the order of
""",
    ),
    (
        """  'media.photosPerSeries': integerSetting('media', { min: 1, max: 20, unit: 'count' }, 5),
} as const;
""",
        """  'media.photosPerSeries': integerSetting('media', { min: 1, max: 20, unit: 'count' }, 5),
  /*
   * The storage and the privacy of the customers' data (stage 6, part 4; spec, section 4
   * «Хранение»).
   */
  /**
   * Days a file of a message (a voice message, a photo, a document) is kept after it came, with its
   * transcript or description; then the file goes and the message stays. The profile pictures of
   * the customers without a message in that time go too. 0 — kept for good: the default until the
   * owner's word (the removal cannot be undone; the map of stage 6, question 5).
   */
  'storage.attachmentDays': integerSetting('storage', { min: 0, max: 3650, unit: 'days' }, 0),
  /** What the page of the privacy policy says of the agency; an empty field — the page's default. */
  'storage.privacyOperator': privacyOperatorSetting('storage'),
} as const;
""",
    ),
])

edit('apps/admin/src/i18n/ru.ts', [
    (
        """      watchdog: 'Сторож и сверка',
    },
    // One entry per setting of SETTINGS""",
        """      watchdog: 'Сторож и сверка',
      storage: 'Хранение и приватность',
    },
    // One entry per setting of SETTINGS""",
    ),
    (
        """          hint: 'Сколько отправок подряд должны не пройти, чтобы сторож перезапустил сессию. При ограничениях WhatsApp (463, 475) сессия не перезапускается.',
        },
      },
    },
""",
        """          hint: 'Сколько отправок подряд должны не пройти, чтобы сторож перезапустил сессию. При ограничениях WhatsApp (463, 475) сессия не перезапускается.',
        },
      },
      storage: {
        attachmentDays: {
          label: 'Срок хранения файлов',
          hint: 'Через сколько дней после получения удаляются файлы сообщений — голосовые, фото, документы — с их расшифровками и описаниями, а также фото профиля клиентов без сообщений за этот срок. Сами сообщения остаются. Удаление необратимо. 0 — не удалять.',
        },
        privacyOperator: {
          label: 'Реквизиты для страницы политики',
          hint: 'Что страница /privacy пишет о турфирме. Пустое название — «турфирма», пустой адрес не пишется, пустой контакт — этот номер WhatsApp.',
        },
      },
    },
""",
    ),
    (
        """      dollars: '{{value}} $',
""",
        """      dollars: '{{value}} $',
      days: '{{value}} дн.',
""",
    ),
    (
        """      replyPromise: {
        workHours: 'В рабочее время',
        offHours: 'В нерабочее время',
      },
""",
        """      replyPromise: {
        workHours: 'В рабочее время',
        offHours: 'В нерабочее время',
      },
      privacyOperator: {
        name: 'Название турфирмы',
        address: 'Адрес',
        contact: 'Контакт по вопросам данных',
      },
""",
    ),
])

edit('apps/admin/src/settings/edit-setting-dialog.tsx', [
    (
        """        settingKey === 'business.replyPromise' && (field === 'workHours' || field === 'offHours')
          ? t(`settings.edit.replyPromise.${field}`)
          : field
""",
        """        settingKey === 'business.replyPromise' && (field === 'workHours' || field === 'offHours')
          ? t(`settings.edit.replyPromise.${field}`)
          : settingKey === 'storage.privacyOperator' &&
              (field === 'name' || field === 'address' || field === 'contact')
            ? t(`settings.edit.privacyOperator.${field}`)
            : field
""",
    ),
])

edit('apps/admin/src/settings/setting-text.ts', [
    (
        """    if (texts.every((text): text is string => typeof text === 'string')) return texts.join(' · ');
""",
        """    // An empty field (the agency's details not given yet) shows as a dash.
    if (texts.every((text): text is string => typeof text === 'string')) {
      return texts.map((text) => (text.trim() === '' ? '—' : text)).join(' · ');
    }
""",
    ),
])
print('settings updated')
PY
```

Expected: `settings updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/settings.spec.ts apps/admin/src/settings/setting-storage.spec.tsx apps/admin/src/settings/setting-text.spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  140 passed (140)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3300 passed (3300)`, `Test Files  338 passed (338)`. Отступление прогона (план исправлен, правка внесена тем же текстом, шаг повторён): первый полный прогон упал на `typecheck` админки — `edit-setting-dialog.tsx(501,17): error TS2345` (ключ ``settings.edit.privacyOperator.${string}`` не из словаря): подпись поля реквизитов — только для `name`, `address`, `contact` (условие в правке шага 3).

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts apps/admin/src/i18n/ru.ts apps/admin/src/settings/edit-setting-dialog.tsx apps/admin/src/settings/setting-text.ts apps/admin/src/settings/setting-storage.spec.tsx
git commit -m "feat(settings): the group of the storage and the privacy — the days files are kept (0: for good) and the agency's details for the privacy page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Срок хранения файлов в `cleanup.run` и очередь удаления файлов

`cleanup.run` (worker, раз в 15 минут) при `storage.attachmentDays > 0` переводит вложения `stored` старше срока в `expired` пачками по индексу (ключ файла уходит в `file_removals` той же командой), фото профиля клиентов без сообщений за срок — тоже, затем удаляет файлы из очереди (`removeQueuedFiles`): файл — после фиксации строки, строка очереди — после файла; ключ, на который снова ссылается клиент, не удаляется. При 0 ничего не меняется. С 20:55 до 21:30 UTC (ночная копия считает и копирует файлы) — ни срока, ни удаления файлов. Ход AI видит вложение `expired` пометкой «файл удалён по сроку хранения», а не «не расшифровано» (иначе AI просил бы клиента переписать голосовое годовой давности).

**Files:**
- Create: `apps/api/src/files/file-removals.ts`, `apps/api/src/conversations/attachment-retention.ts`
- Modify: `apps/api/src/worker/cleanup.service.ts` (замена целиком), `apps/api/src/ai/ai-context.ts` (правка скриптом)
- Test: `apps/api/test/attachment-retention.int-spec.ts`, `apps/api/src/ai/ai-context-expired.spec.ts` (новые)

**Interfaces:**
- Consumes: `fileRemovals`, `attachments_stored_created_at_idx` (задача 1); `storage.attachmentDays` (задача 2).
- Produces: `queueFileRemovals(executor, keys)`, `removeQueuedFiles(db, storage, { keys?, limit? }) → { removed, failed }`, `FILE_REMOVALS_PER_RUN`; `expireOldFiles(db, now, days, limits?) → { attachments, avatars }`, `FILE_RETENTION_BATCH` (200), `FILE_RETENTION_MAX_BATCHES` (10), `inBackupWindow(now)`, `BACKUP_WINDOW_UTC`; `CleanupResult` — `expiredAttachments`, `expiredAvatars`, `removedFiles`, `failedFiles`; `CleanupService` — четвёртый необязательный параметр `settings`; `VOICE_MARKS.expired`, `PHOTO_MARKS.expired`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/attachment-retention.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import {
  BACKUP_WINDOW_UTC,
  expireOldFiles,
  inBackupWindow,
} from '../src/conversations/attachment-retention.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { attachments, conversations, customers, fileRemovals, messages } from '../src/db/schema.js';
import type { FileStorage } from '../src/files/file-storage.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { CleanupService } from '../src/worker/cleanup.service.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A run of the cleanup outside the window of the nightly backup (20:55–21:30 UTC). */
const NOON = new Date('2026-10-20T06:00:00Z');

/**
 * The days files of messages are kept (`storage.attachmentDays`, stage 6, part 4): what is older
 * goes in batches, the file after its row, the messages stay; 0 keeps everything; the window of the
 * nightly backup is left alone. A database of its own: the retention reads every attachment, so no
 * file of another test may be in it.
 */
describe('the retention of the files of messages', () => {
  const databases: string[] = [];
  let pool: pg.Pool;
  let db: Db;
  let mediaDir: string;
  let storage: LocalFileStorage;
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
  const keeping = (days: number) =>
    ({ current: () => Promise.resolve(days) }) as unknown as SettingsService;
  const cleanup = (days: number, files: FileStorage = storage) =>
    new CleanupService(db, logger, files, keeping(days));

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_retention');
    databases.push(database.name);
    await runMigrations(database.url);
    pool = createPool(loadConfig({ DATABASE_URL: database.url }), 'amin-test', () => undefined);
    db = createDb(pool);
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-retention-'));
    storage = new LocalFileStorage(mediaDir);
  });

  afterEach(async () => {
    await db.delete(conversations);
    await db.delete(customers);
    await db.delete(fileRemovals);
  });

  afterAll(async () => {
    await pool.end();
    await rm(mediaDir, { recursive: true, force: true });
    await Promise.all(databases.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const exists = (key: string) =>
    access(join(mediaDir, key)).then(
      () => true,
      () => false,
    );
  const fileOf = async (key: string) => {
    await mkdir(dirname(join(mediaDir, key)), { recursive: true });
    await writeFile(join(mediaDir, key), 'bytes');
  };
  /** A customer with a conversation whose latest message is `daysAgo` days before `now`. */
  const conversationOf = async (now: Date, daysAgo: number) => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(now.getTime() - daysAgo * DAY_MS),
      })
      .returning({ id: conversations.id });
    return { customerId: customer!.id, conversationId: conversation!.id };
  };
  /** A voice message with its stored file and transcript, `daysAgo` days before `now`. */
  const voiceOf = async (now: Date, daysAgo: number) => {
    const { conversationId } = await conversationOf(now, daysAgo);
    const at = new Date(now.getTime() - daysAgo * DAY_MS);
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'audio',
        text: 'подпись',
        status: 'received',
        occurredAt: at,
      })
      .returning({ id: messages.id });
    const key = `whatsapp/2026/01/${randomUUID()}`;
    await fileOf(key);
    const [attachment] = await db
      .insert(attachments)
      .values({
        messageId: message!.id,
        position: 0,
        fileName: 'voice.ogg',
        status: 'stored',
        storageKey: key,
        extractStatus: 'done',
        extractedText: 'Хочу в Турцию',
        extractLanguage: 'ru',
        extractedAt: at,
        createdAt: at,
      })
      .returning({ id: attachments.id });
    return { key, attachmentId: attachment!.id, messageId: message!.id };
  };
  const attachmentRow = async (id: string) =>
    (await db.select().from(attachments).where(eq(attachments.id, id)))[0]!;
  const queued = async () =>
    (await db.select({ key: fileRemovals.storageKey }).from(fileRemovals)).map((row) => row.key);

  it('keeps every file while the days are 0', async () => {
    const old = await voiceOf(NOON, 400);

    const result = await cleanup(0).run(NOON);

    expect(result).toMatchObject({ expiredAttachments: 0, expiredAvatars: 0, removedFiles: 0 });
    expect((await attachmentRow(old.attachmentId)).status).toBe('stored');
    expect(await exists(old.key)).toBe(true);
  });

  it('expires only the files older than the days, the file after its row; the messages stay', async () => {
    const old = await voiceOf(NOON, 31);
    const young = await voiceOf(NOON, 29);

    const result = await cleanup(30).run(NOON);

    expect(result).toMatchObject({ expiredAttachments: 1, removedFiles: 1, failedFiles: 0 });
    expect(await attachmentRow(old.attachmentId)).toMatchObject({
      status: 'expired',
      storageKey: null,
      fileName: null,
      extractStatus: null,
      extractedText: null,
      extractLanguage: null,
      extractedAt: null,
    });
    expect(await exists(old.key)).toBe(false);
    expect((await attachmentRow(young.attachmentId)).status).toBe('stored');
    expect(await exists(young.key)).toBe(true);
    const [message] = await db
      .select({ text: messages.text })
      .from(messages)
      .where(eq(messages.id, old.messageId));
    expect(message).toEqual({ text: 'подпись' });
    expect(await queued()).toEqual([]);

    // Again: nothing left to do.
    expect(await cleanup(30).run(NOON)).toMatchObject({ expiredAttachments: 0, removedFiles: 0 });
  });

  it('finishes what a failure left between the row and the file, on the next run', async () => {
    const old = await voiceOf(NOON, 40);
    const failing: FileStorage = {
      put: () => Promise.reject(new Error('not here')),
      read: () => {
        throw new Error('not here');
      },
      remove: () => Promise.reject(new Error('the disk said no')),
    };
    // A file gone already whose key is still queued: the worker stopped between the two.
    await db.insert(fileRemovals).values({ storageKey: 'whatsapp/2026/01/gone-already' });

    const first = await cleanup(30, failing).run(NOON);

    expect(first).toMatchObject({ expiredAttachments: 1, removedFiles: 0, failedFiles: 2 });
    expect((await attachmentRow(old.attachmentId)).status).toBe('expired');
    expect(await exists(old.key)).toBe(true);
    expect((await queued()).sort()).toEqual([old.key, 'whatsapp/2026/01/gone-already'].sort());

    const second = await cleanup(30).run(NOON);

    expect(second).toMatchObject({ expiredAttachments: 0, removedFiles: 2, failedFiles: 0 });
    expect(await exists(old.key)).toBe(false);
    expect(await queued()).toEqual([]);
  });

  it('leaves the files alone while the nightly backup counts and copies them', async () => {
    const night = new Date('2026-10-20T21:00:00Z');
    const old = await voiceOf(night, 40);
    await db.insert(fileRemovals).values({ storageKey: 'whatsapp/2026/01/queued' });

    expect(BACKUP_WINDOW_UTC).toEqual({ from: 20 * 60 + 55, to: 21 * 60 + 30 });
    expect([
      inBackupWindow(new Date('2026-10-20T20:54:59Z')),
      inBackupWindow(new Date('2026-10-20T20:55:00Z')),
      inBackupWindow(new Date('2026-10-20T21:29:59Z')),
      inBackupWindow(new Date('2026-10-20T21:30:00Z')),
    ]).toEqual([false, true, true, false]);
    expect(await cleanup(30).run(night)).toMatchObject({
      expiredAttachments: 0,
      removedFiles: 0,
    });
    expect((await attachmentRow(old.attachmentId)).status).toBe('stored');
    expect(await queued()).toEqual(['whatsapp/2026/01/queued']);

    const after = await cleanup(30).run(new Date('2026-10-20T21:30:00Z'));

    expect(after).toMatchObject({ expiredAttachments: 1, removedFiles: 2 });
  });

  it('removes the profile pictures of the customers without a message in the days, not a picture in use', async () => {
    const quiet = await conversationOf(NOON, 40);
    const active = await conversationOf(NOON, 2);
    const quietKey = `whatsapp/avatars/${quiet.customerId}`;
    const activeKey = `whatsapp/avatars/${active.customerId}`;
    await fileOf(quietKey);
    await fileOf(activeKey);
    await db
      .update(customers)
      .set({ avatarKey: quietKey })
      .where(eq(customers.id, quiet.customerId));
    await db
      .update(customers)
      .set({ avatarKey: activeKey })
      .where(eq(customers.id, active.customerId));
    // A key queued once that the customer's profile wrote again since: the picture is in use.
    await db.insert(fileRemovals).values({ storageKey: activeKey });

    const result = await cleanup(30).run(NOON);

    expect(result).toMatchObject({ expiredAvatars: 1, removedFiles: 1 });
    const rows = await db
      .select({ id: customers.id, avatarKey: customers.avatarKey })
      .from(customers)
      .where(inArray(customers.id, [quiet.customerId, active.customerId]));
    expect(new Map(rows.map((row) => [row.id, row.avatarKey]))).toEqual(
      new Map([
        [quiet.customerId, null],
        [active.customerId, activeKey],
      ]),
    );
    expect(await exists(quietKey)).toBe(false);
    expect(await exists(activeKey)).toBe(true);
    expect(await queued()).toEqual([]);
  });

  it('goes in batches, oldest first, and stops at the most batches of a run', async () => {
    const files: Awaited<ReturnType<typeof voiceOf>>[] = [];
    for (let day = 0; day < 5; day += 1) files.push(await voiceOf(NOON, 100 - day));

    const done = await expireOldFiles(db, NOON, 30, { batch: 2, maxBatches: 2 });

    expect(done).toEqual({ attachments: 4, avatars: 0 });
    const statuses = await Promise.all(
      files.map(async (file) => (await attachmentRow(file.attachmentId)).status),
    );
    expect(statuses).toEqual(['expired', 'expired', 'expired', 'expired', 'stored']);
    expect((await queued()).length).toBe(4);
    expect(await expireOldFiles(db, NOON, 0)).toEqual({ attachments: 0, avatars: 0 });
  });
});
```

Создайте `apps/api/src/ai/ai-context-expired.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { historyText, PHOTO_MARKS, VOICE_MARKS, type VoiceState } from './ai-context.js';

const expired: VoiceState = { file: 'expired', extract: null, text: null, error: null };

/** A file that went past the days files are kept (stage 6, part 4), as a turn of the AI reads it. */
describe('a file of the customer that went in the history of a turn', () => {
  it('is marked as gone by the time files are kept, not as one to write again', () => {
    expect(VOICE_MARKS.expired).toBe('[голосовое сообщение, файл удалён по сроку хранения]');
    expect(PHOTO_MARKS.expired).toBe('[фото, файл удалён по сроку хранения]');
    expect(historyText({ type: 'audio', text: null, voice: expired })).toBe(VOICE_MARKS.expired);
    expect(historyText({ type: 'image', text: null, photo: expired })).toBe(PHOTO_MARKS.expired);
    expect(historyText({ type: 'image', text: 'Вот такой отель', photo: expired })).toBe(
      `${PHOTO_MARKS.expired}\n${PHOTO_MARKS.caption} Вот такой отель`,
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/attachment-retention.int-spec.ts apps/api/src/ai/ai-context-expired.spec.ts`

Expected: FAIL — `Test Files  2 failed (2)`, `Tests  1 failed (1)`: `attachment-retention.int-spec.ts` — `Cannot find module '../src/conversations/attachment-retention.js'`; `ai-context-expired.spec.ts` — `expected undefined to be '[голосовое сообщение, файл удалён по …'`.

- [ ] **Step 3: Очередь удаления, срок хранения, очистка, пометка для AI**

Создайте `apps/api/src/files/file-removals.ts`:

```ts
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { customers, fileRemovals } from '../db/schema.js';
import type { FileStorage } from './file-storage.js';

/** The most queued files one run of the cleanup removes. */
export const FILE_REMOVALS_PER_RUN = 500;

/** What a removal of queued files did: files removed (or gone already), and failures left queued. */
export interface FileRemovalOutcome {
  removed: number;
  failed: number;
}

/**
 * Queues the files of `keys` for removal (stage 6, part 4), in the transaction that lets them go:
 * the file is removed after the commit (removeQueuedFiles), so no file is lost before its row
 * changed, and a failure between them leaves the key here for the next cleanup. A key queued twice
 * is queued once.
 */
export async function queueFileRemovals(executor: Db | Tx, keys: readonly string[]): Promise<void> {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return;
  await executor
    .insert(fileRemovals)
    .values(unique.map((storageKey) => ({ storageKey })))
    .onConflictDoNothing();
}

/**
 * Removes the queued files — `keys` only, or the oldest `limit` of them — then their keys: a file
 * gone already counts as removed (the worker stopped between the two). A key a customer refers to
 * again (`customers.avatar_key`: the profile wrote the picture again since it was queued) leaves the
 * queue without its file. A file that cannot be removed stays queued for the next run; its key is
 * not logged here (the caller logs counts). Without a storage nothing is removed and nothing leaves
 * the queue.
 */
export async function removeQueuedFiles(
  db: Db,
  storage: FileStorage | null,
  options: { keys?: readonly string[]; limit?: number } = {},
): Promise<FileRemovalOutcome> {
  const outcome: FileRemovalOutcome = { removed: 0, failed: 0 };
  if (storage === null || options.keys?.length === 0) return outcome;
  const rows = await db
    .select({
      storageKey: fileRemovals.storageKey,
      inUse: sql<boolean>`exists (select 1 from ${customers} c where c.avatar_key = ${fileRemovals.storageKey})`,
    })
    .from(fileRemovals)
    .where(
      options.keys === undefined ? undefined : inArray(fileRemovals.storageKey, [...options.keys]),
    )
    .orderBy(asc(fileRemovals.createdAt), asc(fileRemovals.storageKey))
    .limit(options.limit ?? FILE_REMOVALS_PER_RUN);
  for (const row of rows) {
    try {
      if (!row.inUse) await storage.remove(row.storageKey);
      await db.delete(fileRemovals).where(eq(fileRemovals.storageKey, row.storageKey));
      if (!row.inUse) outcome.removed += 1;
    } catch {
      outcome.failed += 1;
    }
  }
  return outcome;
}
```

Создайте `apps/api/src/conversations/attachment-retention.ts`:

```ts
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';

/**
 * How much one cleanup expires: FILE_RETENTION_BATCH attachments per statement, at most
 * FILE_RETENTION_MAX_BATCHES statements per run (2 000 files every 15 minutes — a working number
 * gets 60–100 a day), and one batch of profile pictures.
 */
export const FILE_RETENTION_BATCH = 200;
export const FILE_RETENTION_MAX_BATCHES = 10;

export interface FileRetentionLimits {
  batch: number;
  maxBatches: number;
}

/** What one run expired: attachments, and profile pictures of quiet customers. */
export interface FileRetentionResult {
  attachments: number;
  avatars: number;
}

/**
 * The minutes of the day, UTC, when files are neither expired nor removed: the nightly backup
 * (deploy/backup.sh, 21:00 UTC) counts the files of the volume before it copies them, and the
 * weekly restore check expects the snapshot to have at least as many (the map of stage 6, «Переносы
 * из части 1»). From five minutes before the backup until it is surely done.
 */
export const BACKUP_WINDOW_UTC = { from: 20 * 60 + 55, to: 21 * 60 + 30 } as const;

/** True in the window of the nightly backup (BACKUP_WINDOW_UTC). */
export function inBackupWindow(now: Date): boolean {
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  return minute >= BACKUP_WINDOW_UTC.from && minute < BACKUP_WINDOW_UTC.to;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The days files of messages are kept (`storage.attachmentDays`, stage 6, part 4; 0 — for good,
 * nothing is done). An attachment stored more than `days` days ago becomes `expired`: its key, the
 * name of its file, its transcript or description and their state go; the message and its text
 * stay. A customer whose conversations have no message in those days loses the profile picture.
 * Each batch is one statement — the oldest first, by `attachments_stored_created_at_idx`, rows
 * another transaction holds skipped — that changes the rows and queues their files
 * (`file_removals`) together: the files themselves go after it (removeQueuedFiles), never before.
 * No row is deleted: the counts of the nightly backup stay true.
 */
export async function expireOldFiles(
  db: Db,
  now: Date,
  days: number,
  limits: FileRetentionLimits = {
    batch: FILE_RETENTION_BATCH,
    maxBatches: FILE_RETENTION_MAX_BATCHES,
  },
): Promise<FileRetentionResult> {
  if (days <= 0) return { attachments: 0, avatars: 0 };
  const before = new Date(now.getTime() - days * DAY_MS);
  let attachments = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const { rows } = await db.execute<{ count: number }>(sql`
      WITH picked AS (
        SELECT id, storage_key FROM attachments
        WHERE status = 'stored' AND created_at < ${before}
        ORDER BY created_at
        LIMIT ${limits.batch}
        FOR UPDATE SKIP LOCKED
      ), queued AS (
        INSERT INTO file_removals (storage_key)
        SELECT storage_key FROM picked
        ON CONFLICT DO NOTHING
      ), expired AS (
        UPDATE attachments a
        SET status = 'expired', storage_key = NULL, file_name = NULL, extract_status = NULL,
          extracted_text = NULL, extract_language = NULL, extract_error = NULL, extracted_at = NULL
        FROM picked
        WHERE a.id = picked.id
        RETURNING a.id
      )
      SELECT count(*)::int AS count FROM expired`);
    const count = rows[0]?.count ?? 0;
    attachments += count;
    if (count < limits.batch) break;
  }
  const { rows } = await db.execute<{ count: number }>(sql`
    WITH picked AS (
      SELECT c.id, c.avatar_key FROM customers c
      WHERE c.avatar_key IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM conversations v
          WHERE v.customer_id = c.id AND v.last_message_at >= ${before}
        )
      ORDER BY c.id
      LIMIT ${limits.batch}
      FOR UPDATE OF c SKIP LOCKED
    ), queued AS (
      INSERT INTO file_removals (storage_key)
      SELECT avatar_key FROM picked
      ON CONFLICT DO NOTHING
    ), cleared AS (
      UPDATE customers c SET avatar_key = NULL
      FROM picked
      WHERE c.id = picked.id
      RETURNING c.id
    )
    SELECT count(*)::int AS count FROM cleared`);
  return { attachments, avatars: rows[0]?.count ?? 0 };
}
```

Замените содержимое `apps/api/src/worker/cleanup.service.ts` целиком на:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import { removeOldAiTurns } from '../ai/ai-turn-retention.js';
import { removeOldToolCalls } from '../ai/tool-call-retention.js';
import { expireOldFiles, inBackupWindow } from '../conversations/attachment-retention.js';
import { removeOldChannelEvents } from '../conversations/channel-event-retention.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { loginAttempts, managers, managerSessions } from '../db/schema.js';
import { removeOldSearches } from '../search/search-retention.js';
import { SettingsService } from '../settings/settings.service.js';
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
  /** Calls of the AI's tools made more than 90 days ago removed. */
  toolCalls: number;
  /** Turns of the AI started more than 180 days ago (and over) removed (their passes stay). */
  aiTurns: number;
  /**
   * Files of messages stored more than `storage.attachmentDays` ago expired, and profile pictures
   * of customers without a message in those days (stage 6, part 4); none while the days are 0.
   */
  expiredAttachments: number;
  expiredAvatars: number;
  /** Queued files removed after their rows let them go; those that failed stay queued. */
  removedFiles: number;
  failedFiles: number;
  /** Files of messages left half-written more than a day ago removed. */
  partialFiles: number;
}

/** A half-written file older than this belongs to no write still under way. */
export const PARTIAL_FILE_MAX_AGE_MS = 24 * 60 * 60_000;

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates. Then the customer's data
 * first, so no later step that fails puts it off: the calls of the AI's tools made more than 90 days
 * ago (`removeOldToolCalls`: their input has the customer's name), the files of messages older than
 * `storage.attachmentDays` (`expireOldFiles`, stage 6, part 4: none while the days are 0) and the
 * queued files of the storage (`removeQueuedFiles`: after their rows, what this run expired and
 * what a failure or the erasure of a customer left) — neither in the window of the nightly backup
 * nor without a storage. Then the searches older than 30 days with their offers, in bounded batches
 * (`removeOldSearches`; a lead made meanwhile on one of their offers puts its search off, not the
 * cleanup), the failed requests to suppliers older than 30 days (`removeOldSupplierErrors`), the
 * events of the channels received more than 30 days ago (`removeOldChannelEvents`), the turns of
 * the AI started more than 180 days ago and over (`removeOldAiTurns`; their passes stay), and the
 * files of messages a killed worker left half-written more than a day ago (FileStorage.sweep; none
 * without a storage; in the first quarter of every hour only).
 */
@Injectable()
export class CleanupService {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CleanupService.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
    @Optional()
    @Inject(SettingsService)
    private readonly settings: Pick<SettingsService, 'current'> | null = null,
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
    // The customer's data first: a step that fails after it does not put it off.
    const removedToolCalls = await removeOldToolCalls(this.db, now);
    // Files go neither while the nightly backup counts and copies them nor without a storage.
    const filesStill = this.storage === null || inBackupWindow(now);
    const days =
      filesStill || this.settings === null
        ? 0
        : await this.settings.current('storage.attachmentDays');
    const expired = await expireOldFiles(this.db, now, days);
    const files = filesStill
      ? { removed: 0, failed: 0 }
      : await removeQueuedFiles(this.db, this.storage);
    const removedSearches = await removeOldSearches(this.db, now);
    const removedSupplierErrors = await removeOldSupplierErrors(this.db, now);
    const removedChannelEvents = await removeOldChannelEvents(this.db, now);
    const removedAiTurns = await removeOldAiTurns(this.db, now);
    // Once an hour is enough for files a day old: the tree is not walked every 15 minutes.
    const partialFiles =
      now.getUTCMinutes() < 15
        ? ((await this.storage?.sweep?.(new Date(now.getTime() - PARTIAL_FILE_MAX_AGE_MS))) ?? 0)
        : 0;
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result: CleanupResult = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
      ...removedSearches,
      supplierErrors: removedSupplierErrors,
      channelEvents: removedChannelEvents,
      toolCalls: removedToolCalls,
      aiTurns: removedAiTurns,
      expiredAttachments: expired.attachments,
      expiredAvatars: expired.avatars,
      removedFiles: files.removed,
      failedFiles: files.failed,
      partialFiles,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
```

Затем пометка файла, удалённого по сроку, в истории хода AI (скрипт):

Run:

```bash
python3 - <<'PY'
from pathlib import Path

p = Path('apps/api/src/ai/ai-context.ts')
text = p.read_text()
for old, new in [
    (
        """  failed: '[голосовое сообщение, не расшифровано]',
} as const;
""",
        """  failed: '[голосовое сообщение, не расшифровано]',
  /** The file went past the days files are kept, with its transcript (stage 6, part 4). */
  expired: '[голосовое сообщение, файл удалён по сроку хранения]',
} as const;
""",
    ),
    (
        """  if (voice === null || voice === undefined) return undefined;
""",
        """  if (voice === null || voice === undefined) return undefined;
  if (voice.file === 'expired') return VOICE_MARKS.expired;
""",
    ),
    (
        """  sticker: '[стикер]',
} as const;
""",
        """  sticker: '[стикер]',
  /** The file went past the days files are kept, with its description (stage 6, part 4). */
  expired: '[фото, файл удалён по сроку хранения]',
} as const;
""",
    ),
    (
        """  if (photo === null || photo === undefined) return undefined;
""",
        """  if (photo === null || photo === undefined) return undefined;
  if (photo.file === 'expired') return PHOTO_MARKS.expired;
""",
    ),
]:
    if text.count(old) != 1:
        raise SystemExit(f'ai-context.ts: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('ai-context.ts updated')
PY
```

Expected: `ai-context.ts updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/attachment-retention.int-spec.ts apps/api/src/ai/ai-context-expired.spec.ts apps/api/test/cleanup.int-spec.ts apps/api/test/media-cleanup.int-spec.ts`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  11 passed (11)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3307` (`3306 passed`, `1 failed` — ложное `samo-prices.spec.ts › a large answer`, отдельно `59 passed`), `Test Files  340`; `pnpm build` отдельно — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/files/file-removals.ts apps/api/src/conversations/attachment-retention.ts apps/api/src/worker/cleanup.service.ts apps/api/src/ai/ai-context.ts apps/api/test/attachment-retention.int-spec.ts apps/api/src/ai/ai-context-expired.spec.ts
git commit -m "feat(cleanup): the files of messages past storage.attachmentDays expire in batches (0: kept), the file after its row through the queue of removals, never in the window of the nightly backup

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: «Удалить данные клиента» — `POST /api/customers/:id/erase`

Право клиента на удаление (карта, раздел 3; закон КР — вопрос 7 раздела 7). Одна транзакция под блокировкой доступа администратора: идентификаторы клиента блокируются так же, как при приёме его сообщения (`lockIdentities` — общий для `ConversationsStore` и стирания), затем строки клиента и его диалогов; тексты, правки, расшифровки, реакции и ошибки сообщений — пусто (строки остаются: по их идентификатору WhatsApp сверка и приём узнают сообщение и не создают его заново), вложения — `expired` без файла, имени и текста (ключи файлов и фото профиля — в `file_removals`), вызовы инструментов AI его диалогов, события канала с его номером или LID (в том числе LID номера из `whatsapp_contacts`; сама строка — данные списка разрешённых номеров, остаётся) и идентификаторы — удаляются; заявки — имя `—`, без телефона, заметки и комментариев; клиент — без имён, номера и языка, `erased_at`; диалоги — `human`, закрыты, без ожидания хода AI. После фиксации — файлы (`removeQueuedFiles`); не удалённые доделывает `cleanup.run`. Профиль WhatsApp, прочитанный во время стирания, в стёртого клиента не пишется. Сводка диалога получает `customer.erasedAt`.

**Files:**
- Create: `packages/contracts/src/customer-erase.ts`, `apps/api/src/conversations/identity-locks.ts`, `apps/api/src/conversations/customer-erasure.ts`, `apps/api/src/conversations/customer-erase.controller.ts`
- Modify: `packages/contracts/src/index.ts`, `apps/api/src/conversations/conversations-admin.module.ts` (замена целиком); `packages/contracts/src/conversations.ts`, `apps/api/src/conversations/conversations-store.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/api/src/channels/whatsapp/whatsapp-profiles.ts`, `apps/admin/src/test/conversations.ts`, `apps/api/src/ai/ai-leads.ts`, `apps/api/src/ai/ai-run-log.ts`, `apps/api/src/conversations/customer-name.controller.ts` — правка скриптом
- Test: `apps/api/test/customer-erase-api.int-spec.ts`, `packages/contracts/src/customer-erase.spec.ts` (новые); `apps/api/test/conversations-api.int-spec.ts` (правка скриптом)

**Interfaces:**
- Consumes: `customers.erasedAt`, `ATTACHMENT_STATUSES` с `expired`, `fileRemovals` (задача 1); `queueFileRemovals`, `removeQueuedFiles` (задача 3).
- Produces: `CUSTOMER_ERASE_WORD` (`удалить`), `CustomerEraseRequestSchema` (`{ confirm }` — слово без учёта регистра и пробелов по краям), `CustomerEraseResponseSchema` (`{ erasedAt }`), `ERASED_LEAD_NAME` (`—`); `ConversationSummary.customer.erasedAt: string | null`; `lockIdentities(tx, identities)`; `CustomerErasure.erase(actorId, customerId, now = new Date()) → { erasedAt } | undefined` (в окне ночной копии файлы остаются в очереди); `AiLeads` и `AiRunLog.addToolCall` не пишут стёртому клиенту; `PUT /api/customers/:id/name` стёртому — 404.

- [ ] **Step 1: Написать падающие тесты**

Создайте `packages/contracts/src/customer-erase.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_ERASE_WORD,
  CustomerEraseRequestSchema,
  CustomerEraseResponseSchema,
} from './customer-erase.js';

/** «Удалить данные клиента» (stage 6, part 4): confirmed by a word the administrator types. */
describe('the erasure of a customer', () => {
  it('takes only the word, in any case and with spaces around it', () => {
    expect(CUSTOMER_ERASE_WORD).toBe('удалить');
    expect(CustomerEraseRequestSchema.safeParse({ confirm: 'удалить' }).success).toBe(true);
    expect(CustomerEraseRequestSchema.safeParse({ confirm: '  Удалить ' }).success).toBe(true);
    expect(CustomerEraseRequestSchema.safeParse({ confirm: 'удали' }).success).toBe(false);
    expect(CustomerEraseRequestSchema.safeParse({ confirm: '' }).success).toBe(false);
    expect(CustomerEraseRequestSchema.safeParse({}).success).toBe(false);
  });

  it('answers when the data was erased', () => {
    expect(CustomerEraseResponseSchema.parse({ erasedAt: '2026-10-20T06:00:00.000Z' })).toEqual({
      erasedAt: '2026-10-20T06:00:00.000Z',
    });
    expect(CustomerEraseResponseSchema.safeParse({ erasedAt: 'вчера' }).success).toBe(false);
  });
});
```

Создайте `apps/api/test/customer-erase-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { ConversationSummarySchema, CustomerEraseResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AiLeads } from '../src/ai/ai-leads.js';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns } from '../src/ai/ai-turns.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { avatarKeyOf, WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { CustomerErasure, ERASED_LEAD_NAME } from '../src/conversations/customer-erasure.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  aiRuns,
  aiTurns,
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  fileRemovals,
  leadEvents,
  leads,
  mediaRuns,
  messages,
  suppliers,
  toolCalls,
  whatsappContacts,
} from '../src/db/schema.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { QueueService } from '../src/queue/queue.module.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import { createLogCapture } from './support/log-capture.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => String(Math.floor(Math.random() * 1e14) + 1e14);
const PAST = new Date('2026-01-10T06:00:00Z');
/** An erasure outside the window of the nightly backup (20:55–21:30 UTC), whatever the clock says. */
const NOON = new Date('2026-10-20T06:00:00Z');

/**
 * «Удалить данные клиента» (stage 6, part 4): an administrator erases a customer's data at the
 * customer's request — in one transaction, the files after it; the leads and the counts of the
 * cost stay; nothing of the customer is left to the AI, the replies, the edits or the profiles.
 */
describe('the erasure of a customer', () => {
  const capture = createLogCapture();
  const runId = randomUUID().slice(0, 8);
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let fixtures: LeadFixtures;
  let supplierId: string;
  let mediaDir: string;
  const events: string[] = [];

  const erase = (customerId: string, body: unknown, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'POST',
      url: `/api/customers/${customerId}/erase`,
      headers: as === null ? {} : { cookie: as.cookie },
      payload: body as object,
    });
  const exists = (key: string) =>
    access(join(mediaDir, key)).then(
      () => true,
      () => false,
    );
  const fileOf = async (key: string) => {
    await mkdir(dirname(join(mediaDir, key)), { recursive: true });
    await writeFile(join(mediaDir, key), 'bytes');
  };
  const eventOf = async (payload: Record<string, unknown>) => {
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_erase_${randomUUID()}`,
        event: 'message.any',
        payload,
      })
      .returning({ id: channelEvents.id });
    events.push(event!.id);
    return event!.id;
  };

  /** A customer with everything the platform keeps of one: names, files, a lead, a turn of the AI. */
  const customerWithEverything = async () => {
    const phone = numberOf();
    const lid = lidOf();
    // The LID that only the list of the allowed numbers knows (the messages came by the number).
    const listedLid = lidOf();
    const conversation = await fixtures.conversation({ phone, name: 'Асель Маматова' });
    const customerId = conversation.customerId;
    const avatarKey = avatarKeyOf(customerId);
    await fileOf(avatarKey);
    await db
      .update(customers)
      .set({
        manualName: 'Асель (Анталья)',
        contactName: 'Асель',
        whatsappName: 'Asel',
        language: 'ru',
        avatarKey,
        consentAt: PAST,
      })
      .where(eq(customers.id, customerId));
    await db.insert(customerIdentities).values([
      { customerId, channel: 'whatsapp', kind: 'phone', externalId: phone },
      { customerId, channel: 'whatsapp', kind: 'lid', externalId: lid },
    ]);
    await db.insert(whatsappContacts).values({ number: phone, lid: listedLid, preexisting: false });
    await db
      .update(conversations)
      .set({
        aiDueAt: new Date(),
        aiSeriesStartedAt: new Date(),
        unreadCount: 2,
        lastMessageAt: new Date(),
      })
      .where(eq(conversations.id, conversation.id));
    const externalId = `ERASE${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
    const [text] = await db
      .insert(messages)
      .values({
        conversationId: conversation.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: 'Хочу в Анталью, паспорт AN123',
        editHistory: [{ text: 'Хочу в Анталью', replacedAt: PAST.toISOString() }],
        editedAt: PAST,
        reaction: '👍',
        reactedAt: PAST,
        externalId,
        status: 'received',
        occurredAt: PAST,
      })
      .returning({ id: messages.id });
    const [voice] = await db
      .insert(messages)
      .values({
        conversationId: conversation.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'audio',
        status: 'received',
        occurredAt: PAST,
      })
      .returning({ id: messages.id });
    const fileKey = `whatsapp/2026/01/${randomUUID()}`;
    await fileOf(fileKey);
    const [file] = await db
      .insert(attachments)
      .values({
        messageId: voice!.id,
        position: 0,
        fileName: 'Асель.ogg',
        status: 'stored',
        storageKey: fileKey,
        extractStatus: 'done',
        extractedText: 'Меня зовут Асель',
        extractLanguage: 'ru',
        extractedAt: PAST,
      })
      .returning({ id: attachments.id });
    await db.insert(messages).values({
      conversationId: conversation.id,
      channel: 'whatsapp',
      direction: 'out',
      author: 'ai',
      type: 'text',
      text: 'Асель, вот туры',
      status: 'queued',
      occurredAt: PAST,
    });
    const [turn] = await db
      .insert(aiTurns)
      .values({
        conversationId: conversation.id,
        status: 'done',
        leaseUntil: PAST,
        createdAt: PAST,
        finishedAt: PAST,
      })
      .returning({ id: aiTurns.id });
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation.id,
        model: 'gpt-6-luna',
        effort: 'low',
        status: 'replied',
        costUsd: 0.0004,
        createdAt: PAST,
        finishedAt: PAST,
      })
      .returning({ id: aiRuns.id });
    await db.insert(toolCalls).values({
      aiRunId: run!.id,
      step: 1,
      name: 'create_lead',
      input: { name: 'Асель Маматова' },
      output: { status: 'created' },
      status: 'ok',
      durationMs: 5,
    });
    await db.insert(mediaRuns).values({
      attachmentId: file!.id,
      conversationId: conversation.id,
      kind: 'transcribe',
      model: 'gpt-transcribe',
      status: 'done',
      costUsd: 0.0045,
      createdAt: PAST,
      finishedAt: PAST,
    });
    const [offerId] = await fixtures.offers(supplierId);
    const leadId = await fixtures.lead(conversation, offerId!, {
      customerName: 'Асель Маматова',
      phone,
      note: 'паспорт AN123',
      status: 'in_progress',
      commissionAmount: 50,
    });
    await db
      .insert(leadEvents)
      .values({ leadId, toStatus: 'in_progress', fromStatus: 'new', comment: 'позвонить Асель' });
    const byNumber = await eventOf({ payload: { from: `${phone}@c.us`, body: 'Хочу в Анталью' } });
    const byLid = await eventOf({ payload: { from: `${lid}@lid`, pushName: 'Asel' } });
    const byListedLid = await eventOf({ payload: { from: `${listedLid}@lid`, pushName: 'Asel' } });
    // Another customer whose number ends with this one's digits is not touched.
    const other = await eventOf({ payload: { from: `7${phone}@c.us`, body: 'Другой' } });
    return {
      phone,
      lid,
      customerId,
      conversationId: conversation.id,
      externalId,
      textId: text!.id,
      fileId: file!.id,
      fileKey,
      avatarKey,
      runId: run!.id,
      leadId,
      byNumber,
      byLid,
      byListedLid,
      other,
    };
  };

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-erase-'));
    app = await createTestApp({
      logLevel: 'info',
      logDestination: capture.destination,
      env: { MEDIA_DIR: mediaDir },
    });
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
    // The erasures through HTTP happen at NOON: in the window of the nightly backup the files would
    // wait in the queue, and the tests would depend on the time of day. An explicit time is kept.
    const erasure = app.get(CustomerErasure);
    const eraseAt = erasure.erase.bind(erasure);
    vi.spyOn(erasure, 'erase').mockImplementation((actorId, customerId, now = NOON) =>
      eraseAt(actorId, customerId, now),
    );
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
    fixtures = new LeadFixtures(db, `test-erase-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    supplierId = kompas!.id;
  });

  afterAll(async () => {
    if (events.length > 0) await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    await fixtures.clear();
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('is an administrator’s alone, confirmed by the word, of a customer that is there', async () => {
    const seeded = await customerWithEverything();

    expect((await erase(seeded.customerId, { confirm: 'удалить' }, manager)).statusCode).toBe(403);
    expect((await erase(seeded.customerId, { confirm: 'удалить' }, null)).statusCode).toBe(401);
    expect((await erase(seeded.customerId, {})).statusCode).toBe(400);
    expect((await erase(seeded.customerId, { confirm: 'да' })).statusCode).toBe(400);
    expect((await erase(randomUUID(), { confirm: 'удалить' })).statusCode).toBe(404);
    expect((await erase('not-an-id', { confirm: 'удалить' })).statusCode).toBe(400);
    const [kept] = await db
      .select({ name: customers.name, erasedAt: customers.erasedAt })
      .from(customers)
      .where(eq(customers.id, seeded.customerId));
    expect(kept).toEqual({ name: 'Асель Маматова', erasedAt: null });
  });

  it('erases the texts, the files, the names, the number and the identities; keeps the lead and the counts', async () => {
    const seeded = await customerWithEverything();

    const res = await erase(seeded.customerId, { confirm: ' Удалить ' });

    expect(res.statusCode).toBe(200);
    const { erasedAt } = CustomerEraseResponseSchema.parse(res.json());
    const [customer] = await db.select().from(customers).where(eq(customers.id, seeded.customerId));
    expect(customer).toMatchObject({
      name: null,
      manualName: null,
      phone: null,
      contactName: null,
      whatsappName: null,
      language: null,
      avatarKey: null,
      profileCheckedAt: null,
    });
    expect(customer!.erasedAt?.toISOString()).toBe(erasedAt);
    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, seeded.customerId)),
    ).toEqual([]);
    // The row of the list of the allowed numbers is the administrator's data: it stays.
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, seeded.phone)),
    ).toHaveLength(1);

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, seeded.conversationId));
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({ text: null, editHistory: [], transcript: null, reaction: null });
    }
    expect(rows.map((row) => row.status).sort()).toEqual(['cancelled', 'received', 'received']);
    expect(rows.find((row) => row.id === seeded.textId)?.externalId).toBe(seeded.externalId);
    const [file] = await db.select().from(attachments).where(eq(attachments.id, seeded.fileId));
    expect(file).toMatchObject({
      status: 'expired',
      storageKey: null,
      fileName: null,
      extractStatus: null,
      extractedText: null,
    });
    expect(await exists(seeded.fileKey)).toBe(false);
    expect(await exists(seeded.avatarKey)).toBe(false);
    expect(
      await db
        .select()
        .from(fileRemovals)
        .where(inArray(fileRemovals.storageKey, [seeded.fileKey, seeded.avatarKey])),
    ).toEqual([]);

    expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, seeded.runId))).toEqual(
      [],
    );
    const [run] = await db.select().from(aiRuns).where(eq(aiRuns.id, seeded.runId));
    expect(run?.costUsd).toBe(0.0004);
    const spent = await db
      .select({ costUsd: mediaRuns.costUsd })
      .from(mediaRuns)
      .where(eq(mediaRuns.attachmentId, seeded.fileId));
    expect(spent).toEqual([{ costUsd: 0.0045 }]);

    const [lead] = await db.select().from(leads).where(eq(leads.id, seeded.leadId));
    expect(lead).toMatchObject({
      customerName: ERASED_LEAD_NAME,
      phone: null,
      note: null,
      status: 'in_progress',
      commissionAmount: 50,
    });
    expect(
      (await db.select().from(leadEvents).where(eq(leadEvents.leadId, seeded.leadId))).map(
        (event) => event.comment,
      ),
    ).toEqual([null]);

    const left = await db
      .select({ id: channelEvents.id })
      .from(channelEvents)
      .where(
        inArray(channelEvents.id, [
          seeded.byNumber,
          seeded.byLid,
          seeded.byListedLid,
          seeded.other,
        ]),
      );
    expect(left).toEqual([{ id: seeded.other }]);

    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, seeded.conversationId));
    expect(conversation).toMatchObject({
      mode: 'human',
      status: 'closed',
      aiDueAt: null,
      aiSeriesStartedAt: null,
      attention: null,
      unreadCount: 0,
    });
    const summary = await app.inject({
      method: 'GET',
      url: `/api/conversations/${seeded.conversationId}`,
      headers: { cookie: manager.cookie },
    });
    expect(ConversationSummarySchema.parse(summary.json()).customer).toMatchObject({
      name: null,
      phone: null,
      avatarUrl: null,
      erasedAt,
    });

    const line = capture
      .entries()
      .find(
        (entry) => entry['msg'] === 'customer erased' && entry['customerId'] === seeded.customerId,
      );
    expect(line).toMatchObject({
      actorId: admin.manager.id,
      conversations: 1,
      // The voice message had nothing to clear but its file (the attachment).
      messages: 2,
      attachments: 1,
      leads: 1,
      channelEvents: 3,
      toolCalls: 1,
      filesRemoved: 2,
      filesFailed: 0,
    });
    const logged = capture.text();
    expect(logged).not.toContain(seeded.phone);
    expect(logged).not.toContain(seeded.lid);
    expect(logged).not.toContain('Асель');
    expect(logged).not.toContain('AN123');
  });

  it('leaves nothing to the AI, the replies or the edits; a repeat changes nothing', async () => {
    const seeded = await customerWithEverything();
    const first = CustomerEraseResponseSchema.parse(
      (await erase(seeded.customerId, { confirm: 'удалить' })).json(),
    );

    const turns = new AiTurns(pool, app.get(ContactAllowList), app.get(QueueService), {} as never);
    expect(
      await turns.take(seeded.conversationId, {
        enabled: true,
        keyed: true,
        dailyBudgetUsd: 5,
        maxReplyAgeMinutes: 30,
      }),
    ).toEqual({ kind: 'none' });
    expect(
      await app.get(OutgoingMessages).queueReply({
        conversationId: seeded.conversationId,
        author: 'manager',
        managerId: admin.manager.id,
        text: 'Здравствуйте',
      }),
    ).toEqual({ outcome: 'refused' });
    expect(
      await app
        .get(MessageChanges)
        .recordEdit(
          { channel: 'whatsapp', externalId: seeded.externalId },
          'Новый текст',
          new Date(),
        ),
    ).toBe('refused');
    const [text] = await db
      .select({ text: messages.text })
      .from(messages)
      .where(eq(messages.id, seeded.textId));
    expect(text).toEqual({ text: null });

    const again = await erase(seeded.customerId, { confirm: 'удалить' });

    expect(again.statusCode).toBe(200);
    expect(CustomerEraseResponseSchema.parse(again.json())).toEqual(first);
    const line = capture
      .entries()
      .filter(
        (entry) => entry['msg'] === 'customer erased' && entry['customerId'] === seeded.customerId,
      )
      .at(-1);
    expect(line).toMatchObject({
      messages: 0,
      attachments: 0,
      leads: 0,
      channelEvents: 0,
      toolCalls: 0,
    });
  });

  it('writes no profile of WhatsApp into a customer erased while it was read', async () => {
    const seeded = await customerWithEverything();
    await db
      .update(customers)
      .set({ contactName: null, whatsappName: null, profileCheckedAt: null })
      .where(eq(customers.id, seeded.customerId));
    const client = {
      contact: async () => {
        // The administrator erases the customer while WAHA answers.
        expect((await erase(seeded.customerId, { confirm: 'удалить' })).statusCode).toBe(200);
        return { name: 'Асель', pushName: 'Asel' };
      },
      profilePictureUrl: () => Promise.resolve('https://pps.whatsapp.net/v/t61/1_n.jpg'),
      picture: () => Promise.resolve({ stream: Readable.from([Buffer.from('jpeg')]) }),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
    const profiles = new WhatsAppProfiles(db, client, new LocalFileStorage(mediaDir), logger);

    await profiles.refresh([seeded.phone], new Date(), true);

    const [customer] = await db.select().from(customers).where(eq(customers.id, seeded.customerId));
    expect(customer).toMatchObject({ contactName: null, whatsappName: null, avatarKey: null });
    expect(customer!.erasedAt).not.toBeNull();
    expect(await exists(seeded.avatarKey)).toBe(false);
  });

  it('lets the AI turn under way write neither a lead with the name nor a call of a tool', async () => {
    const seeded = await customerWithEverything();
    const [offerId] = await fixtures.offers(supplierId);
    await new ConversationOffers(db, pool).number(seeded.conversationId, [offerId!]);
    await db.delete(leads).where(eq(leads.id, seeded.leadId));
    expect((await erase(seeded.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

    await new AiRunLog(db).addToolCall({
      aiRunId: seeded.runId,
      step: 2,
      name: 'create_lead',
      input: { customerName: 'Асель' },
      output: null,
      durationMs: 1,
    });
    const recheck = {
      recheck: (id: string) =>
        Promise.resolve({
          offerId: id,
          status: 'same',
          price: 1_000,
          currency: 'USD',
          newPrice: 1_000,
          newCurrency: 'USD',
          newPriceKgs: null,
          kgsRate: null,
          error: null,
          checkedAt: new Date().toISOString(),
        }),
    };
    const outcome = await new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      recheck as never,
      {
        info: () => undefined,
      },
    ).create({
      conversationId: seeded.conversationId,
      offer: 'T1',
      customerName: 'Асель',
      acceptedPrice: null,
    });

    expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, seeded.runId))).toEqual(
      [],
    );
    expect(outcome).toEqual({ kind: 'unavailable' });
    expect(await db.select().from(leads).where(eq(leads.customerId, seeded.customerId))).toEqual(
      [],
    );
  });

  it('does not give a name to an erased customer again', async () => {
    const seeded = await customerWithEverything();
    expect((await erase(seeded.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

    const res = await app.inject({
      method: 'PUT',
      url: `/api/customers/${seeded.customerId}/name`,
      headers: { cookie: admin.cookie },
      payload: { name: 'Асель' },
    });

    expect(res.statusCode).toBe(404);
    const [customer] = await db
      .select({ manualName: customers.manualName })
      .from(customers)
      .where(eq(customers.id, seeded.customerId));
    expect(customer).toEqual({ manualName: null });
  });

  it('leaves the files in the queue in the window of the nightly backup', async () => {
    const seeded = await customerWithEverything();

    const done = await app
      .get(CustomerErasure)
      .erase(admin.manager.id, seeded.customerId, new Date('2026-10-20T21:00:00Z'));

    expect(done?.erasedAt).toBeInstanceOf(Date);
    const [file] = await db.select().from(attachments).where(eq(attachments.id, seeded.fileId));
    expect(file).toMatchObject({ status: 'expired', storageKey: null });
    expect(await exists(seeded.fileKey)).toBe(true);
    expect(await exists(seeded.avatarKey)).toBe(true);
    expect(
      (
        await db
          .select({ key: fileRemovals.storageKey })
          .from(fileRemovals)
          .where(inArray(fileRemovals.storageKey, [seeded.fileKey, seeded.avatarKey]))
      )
        .map((row) => row.key)
        .sort(),
    ).toEqual([seeded.avatarKey, seeded.fileKey].sort());
  });
});
```

Затем прежние места, которые знают сводку клиента (скрипт):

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

edit('apps/api/test/conversations-api.int-spec.ts', [
    (
        """        whatsappName: null,
        avatarUrl: null,
      },
""",
        """        whatsappName: null,
        avatarUrl: null,
        erasedAt: null,
      },
""",
    ),
])
print('conversations-api.int-spec.ts updated')
PY
```

Expected: `conversations-api.int-spec.ts updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/customer-erase.spec.ts apps/api/test/customer-erase-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts`

Expected: FAIL — `Test Files  3 failed (3)`, `Tests  1 failed | 13 passed (14)`: `customer-erase.spec.ts` — `Cannot find module './customer-erase.js'`; `customer-erase-api.int-spec.ts` — `Cannot find module '../src/conversations/customer-erasure.js'`; `conversations-api.int-spec.ts` — `expected { …(13) } to deeply equal { …(13) }` (нет `erasedAt`).

Тесты исправлений проверки (`customer-erase-api.int-spec.ts`: ход AI после стирания, имя стёртому, файлы в окне копии; LID из `whatsapp_contacts` в событиях) против кода без исправлений падали: `Tests  4 failed | 3 passed (7)` (в прогоне исправлений; запись вызова инструмента и заявка создавались, `PUT …/name` отвечал 200, файлы уходили).

Итоговая проверка: стирания через HTTP в этом файле идут со временем `NOON` (`vi.spyOn` на `CustomerErasure.erase`, явное время третьего аргумента сохраняется) — иначе в окне ночной копии (20:55–21:30 UTC) файлы остаются в очереди и тест зависит от времени суток. Без этого с часами стирания 21:00 UTC падало: `Tests  1 failed | 6 passed (7)` (`expected true to be false` — файл на месте); с ним — `Tests  7 passed (7)` и при 21:00, и при настоящем времени.

- [ ] **Step 3: Контракт, блокировки идентификаторов, стирание, маршрут**

Создайте `packages/contracts/src/customer-erase.ts`:

```ts
import * as z from 'zod';

/**
 * The word an administrator types to confirm «Удалить данные клиента» (stage 6, part 4): the
 * erasure cannot be undone, so the server asks for it too, not only the panel.
 */
export const CUSTOMER_ERASE_WORD = 'удалить';

/** Body of `POST /api/customers/:id/erase`: the word, in any case, spaces around it allowed. */
export const CustomerEraseRequestSchema = z.object({
  confirm: z.string().refine((typed) => typed.trim().toLowerCase() === CUSTOMER_ERASE_WORD, {
    message: `Type «${CUSTOMER_ERASE_WORD}» to confirm`,
  }),
});
export type CustomerEraseRequest = z.infer<typeof CustomerEraseRequestSchema>;

/** Response of the erasure: when the customer's data was erased (the first time, on a repeat). */
export const CustomerEraseResponseSchema = z.object({
  erasedAt: z.iso.datetime({ offset: true }),
});
export type CustomerEraseResponse = z.infer<typeof CustomerEraseResponseSchema>;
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
export * from './customer-erase.js';
export * from './deliveries.js';
export * from './error-log.js';
export * from './errors.js';
export * from './health.js';
export * from './knowledge.js';
export * from './leads.js';
export * from './managers.js';
export * from './media.js';
export * from './offer-details.js';
export * from './phone-numbers.js';
export * from './prompts.js';
export * from './realtime.js';
export * from './search-options.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
export * from './suppliers.js';
```

Создайте `apps/api/src/conversations/identity-locks.ts`:

```ts
import { sql } from 'drizzle-orm';
import type { Tx } from '../db/client.js';
import type { Channel } from '../db/schema.js';

/** How a channel names a customer, as the locks of the identities take it. */
export interface LockedIdentity {
  channel: Channel;
  kind: string;
  externalId: string;
}

/**
 * Locks the identities until the end of the transaction: a transaction-level advisory lock on each
 * `<channel>:<kind>:<external id>`, in one order. The store of a message (ConversationsStore) and
 * the erasure of a customer (CustomerErasure, stage 6, part 4) take the same locks: two first
 * messages of a new contact make one customer, and a message of a customer being erased is stored
 * either before the erasure (and erased with the rest) or after it (and finds no customer).
 */
export async function lockIdentities(tx: Tx, identities: readonly LockedIdentity[]): Promise<void> {
  const keys = [
    ...new Set(
      identities.map((identity) => `${identity.channel}:${identity.kind}:${identity.externalId}`),
    ),
  ].sort();
  for (const key of keys) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }
}
```

Создайте `apps/api/src/conversations/customer-erasure.ts`:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { avatarKeyOf } from '../channels/whatsapp/whatsapp-profiles.js';
import type { Db, Tx } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  aiRuns,
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  leadEvents,
  leads,
  messages,
  toolCalls,
  whatsappContacts,
} from '../db/schema.js';
import { queueFileRemovals, removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import { ActorNotAdminError, underAdminAccessLock } from '../managers/manager-accounts.service.js';
import { inBackupWindow } from './attachment-retention.js';
import { withoutCustomerData } from './data-error.js';
import { lockIdentities } from './identity-locks.js';

/** The name a lead of an erased customer keeps: the column takes no empty name. */
export const ERASED_LEAD_NAME = '—';

/** How much of a customer one erasure changed: numbers only, for the log. */
interface ErasureCounts {
  conversations: number;
  messages: number;
  attachments: number;
  leads: number;
  channelEvents: number;
  toolCalls: number;
}

interface Erased {
  erasedAt: Date;
  keys: string[];
  counts: ErasureCounts;
}

/** A number or a LID of WhatsApp as the events name the chat: digits before `@`. */
const DIGITS = /^[0-9]{1,20}$/;

/**
 * «Удалить данные клиента» (stage 6, part 4; the map of stage 6, section 3): an administrator erases
 * what the platform keeps of a customer, at the customer's request. One transaction, under the
 * access lock of the administrators (only an active administrator acts), then the locks of the
 * customer's identities (lockIdentities: a message of the customer being stored waits, or is
 * erased with the rest), then the rows of the customer and the conversations (a reply of the AI or
 * a manager being queued waits, then finds the conversation closed and the contact without
 * identities):
 *
 * - the messages stay as rows — their direction, author, type, time, status and the channel's id
 *   (a random id without the number: by it the reconcile and the store know the message and never
 *   add it again) — without their text, the versions of it, the transcript, the reaction, the code
 *   of a failure; a reply still queued is cancelled;
 * - the attachments become `expired`: without the file, its name, the transcript or description;
 *   the files of the volume and the profile picture go after the commit (file_removals), not in
 *   the window of the nightly backup (they wait in the queue for the cleanup after it);
 * - the calls of the AI's tools of the conversations go (the name of a lead is in them), the passes
 *   stay (`ai_runs`, `media_runs`: counts and cost, by day);
 * - the events of the channel whose payload names the customer's number or LID (`<digits>@…`) go,
 *   and so do the customer's identities (the LIDs the list of the allowed numbers knows for the
 *   customer's number are searched too; its rows are the administrator's data and stay);
 * - the leads stay for the accounts of the agency, named ERASED_LEAD_NAME, without the phone, the
 *   note and the comments of their history;
 * - the customer stays as «Удалённый клиент» (`erased_at`, the first one on a repeat), without the
 *   names, the number and the language; the conversations go to a manager, closed, with no turn of
 *   the AI due.
 *
 * Done again it changes nothing more (zeros in the log). The log names the administrator, the
 * customer and the counts — never a number, a name or a text.
 */
@Injectable()
export class CustomerErasure {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CustomerErasure.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
  ) {}

  /** Erases the customer's data; undefined when there is no such customer. */
  async erase(
    actorId: string,
    customerId: string,
    now: Date = new Date(),
  ): Promise<{ erasedAt: Date } | undefined> {
    let erased: Erased | undefined;
    try {
      erased = await underAdminAccessLock(this.pool, actorId, (tx) =>
        withoutCustomerData('erase a customer', () => this.#erase(tx, customerId)),
      );
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn({ actorId, customerId, reason: error.name }, 'customer erase refused');
      }
      throw error;
    }
    if (erased === undefined) return undefined;
    // After the commit: no file goes while its row could still be rolled back. In the window of the
    // nightly backup they wait in the queue: the cleanup after it removes them (BACKUP_WINDOW_UTC),
    // so the restore check never counts fewer files than the backup did.
    const files = inBackupWindow(now)
      ? { removed: 0, failed: 0 }
      : await removeQueuedFiles(this.db, this.storage, { keys: erased.keys });
    this.logger.info(
      {
        actorId,
        customerId,
        ...erased.counts,
        filesRemoved: files.removed,
        filesFailed: files.failed,
      },
      'customer erased',
    );
    return { erasedAt: erased.erasedAt };
  }

  async #erase(tx: Tx, customerId: string): Promise<Erased | undefined> {
    const identitiesOf = () =>
      tx
        .select({
          channel: customerIdentities.channel,
          kind: customerIdentities.kind,
          externalId: customerIdentities.externalId,
        })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, customerId));
    // The identities first, the rows after: the order in which a message is stored.
    await lockIdentities(tx, await identitiesOf());
    const [customer] = await tx
      .select({ id: customers.id, phone: customers.phone, avatarKey: customers.avatarKey })
      .from(customers)
      .where(eq(customers.id, customerId))
      .for('update');
    if (customer === undefined) return undefined;
    const conversationIds = (
      await tx
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.customerId, customerId))
        .for('update')
    ).map((row) => row.id);
    const identities = await identitiesOf();
    const whatsapp = identities.filter((identity) => identity.channel === 'whatsapp');
    const phones = [
      ...new Set([
        ...whatsapp
          .filter((identity) => identity.kind === 'phone')
          .map((identity) => identity.externalId),
        ...(customer.phone === null ? [] : [customer.phone]),
      ]),
    ].filter((digits) => DIGITS.test(digits));
    // The LIDs of the number the list of the allowed numbers knows, too: the events may name the
    // chat by a LID the customer's identities do not have (the messages came by the number).
    const listed =
      phones.length === 0
        ? []
        : await tx
            .select({ lid: whatsappContacts.lid })
            .from(whatsappContacts)
            .where(inArray(whatsappContacts.number, phones));
    const lids = [
      ...new Set([
        ...whatsapp
          .filter((identity) => identity.kind === 'lid')
          .map((identity) => identity.externalId),
        ...listed.flatMap((row) => (row.lid === null ? [] : [row.lid])),
      ]),
    ].filter((digits) => DIGITS.test(digits));

    const ofConversations = tx
      .select({ id: messages.id })
      .from(messages)
      .where(inArray(messages.conversationId, conversationIds));
    const stored =
      conversationIds.length === 0
        ? []
        : await tx
            .select({ key: attachments.storageKey })
            .from(attachments)
            .where(
              and(
                inArray(attachments.messageId, ofConversations),
                isNotNull(attachments.storageKey),
              ),
            );
    const keys = [
      ...stored.flatMap((row) => (row.key === null ? [] : [row.key])),
      ...(customer.avatarKey === null ? [] : [customer.avatarKey]),
      // The picture of the profile may be on the volume without the row knowing it (a profile
      // written while the row was cleared): its key is the customer's own.
      avatarKeyOf(customerId),
    ];
    await queueFileRemovals(tx, keys);

    const counts: ErasureCounts = {
      conversations: conversationIds.length,
      messages: 0,
      attachments: 0,
      leads: 0,
      channelEvents: 0,
      toolCalls: 0,
    };
    if (conversationIds.length > 0) {
      counts.attachments =
        (
          await tx
            .update(attachments)
            .set({
              status: 'expired',
              storageKey: null,
              fileName: null,
              error: null,
              extractStatus: null,
              extractedText: null,
              extractLanguage: null,
              extractError: null,
              extractedAt: null,
            })
            .where(
              and(
                inArray(attachments.messageId, ofConversations),
                or(
                  sql`${attachments.status} <> 'expired'`,
                  isNotNull(attachments.fileName),
                  isNotNull(attachments.extractStatus),
                ),
              ),
            )
        ).rowCount ?? 0;
      counts.messages =
        (
          await tx
            .update(messages)
            .set({
              text: null,
              editHistory: [],
              transcript: null,
              reaction: null,
              reactedAt: null,
              error: null,
              heldAt: null,
              status: sql`case when ${messages.status} = 'queued' then 'cancelled' else ${messages.status} end`,
            })
            .where(
              and(
                inArray(messages.conversationId, conversationIds),
                or(
                  isNotNull(messages.text),
                  sql`${messages.editHistory} <> '[]'::jsonb`,
                  isNotNull(messages.transcript),
                  isNotNull(messages.reaction),
                  isNotNull(messages.error),
                  eq(messages.status, 'queued'),
                ),
              ),
            )
        ).rowCount ?? 0;
      counts.toolCalls =
        (
          await tx
            .delete(toolCalls)
            .where(
              inArray(
                toolCalls.aiRunId,
                tx
                  .select({ id: aiRuns.id })
                  .from(aiRuns)
                  .where(inArray(aiRuns.conversationId, conversationIds)),
              ),
            )
        ).rowCount ?? 0;
    }
    const digits = [...phones, ...lids];
    if (digits.length > 0) {
      // `<digits>@` with no digit before: the number or the LID of a chat, never a longer number
      // that ends with these digits.
      const pattern = `(^|[^0-9])(${digits.join('|')})@`;
      counts.channelEvents =
        (
          await tx
            .delete(channelEvents)
            .where(
              and(
                eq(channelEvents.channel, 'whatsapp'),
                sql`${channelEvents.payload}::text ~ ${pattern}`,
              ),
            )
        ).rowCount ?? 0;
    }
    const erasedLeads = await tx
      .update(leads)
      .set({ customerName: ERASED_LEAD_NAME, phone: null, note: null })
      .where(
        and(
          eq(leads.customerId, customerId),
          or(
            sql`${leads.customerName} <> ${ERASED_LEAD_NAME}`,
            isNotNull(leads.phone),
            isNotNull(leads.note),
          ),
        ),
      )
      .returning({ id: leads.id });
    counts.leads = erasedLeads.length;
    await tx
      .update(leadEvents)
      .set({ comment: null })
      .where(
        and(
          inArray(
            leadEvents.leadId,
            tx.select({ id: leads.id }).from(leads).where(eq(leads.customerId, customerId)),
          ),
          isNotNull(leadEvents.comment),
        ),
      );
    await tx.delete(customerIdentities).where(eq(customerIdentities.customerId, customerId));
    const [done] = await tx
      .update(customers)
      .set({
        name: null,
        manualName: null,
        phone: null,
        language: null,
        contactName: null,
        whatsappName: null,
        avatarKey: null,
        profileCheckedAt: null,
        erasedAt: sql`coalesce(${customers.erasedAt}, now())`,
      })
      .where(eq(customers.id, customerId))
      .returning({ erasedAt: customers.erasedAt });
    if (conversationIds.length > 0) {
      await tx
        .update(conversations)
        .set({
          mode: 'human',
          status: 'closed',
          modeChangedAt: sql`now()`,
          attention: null,
          attentionAt: null,
          aiDueAt: null,
          aiSeriesStartedAt: null,
          aiFailures: 0,
          unreadCount: 0,
        })
        .where(inArray(conversations.id, conversationIds));
    }
    return { erasedAt: done!.erasedAt!, keys, counts };
  }
}
```

Создайте `apps/api/src/conversations/customer-erase.controller.ts`:

```ts
import {
  type CustomerEraseRequest,
  CustomerEraseRequestSchema,
  type CustomerEraseResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../managers/manager-accounts.service.js';
import { CustomerErasure } from './customer-erasure.js';

/**
 * `POST /api/customers/:id/erase` (stage 6, part 4): «Удалить данные клиента» — an administrator's
 * alone, confirmed by the word CUSTOMER_ERASE_WORD in the body; it cannot be undone. 200 with when
 * the data was erased (a repeat answers the first time), 404 for no such customer, 403 for a
 * manager (or an administrator switched off meanwhile).
 */
@Controller('customers')
@Roles('admin')
export class CustomerEraseController {
  constructor(private readonly erasure: CustomerErasure) {}

  @Post(':id/erase')
  @HttpCode(200)
  async erase(
    @Param('id', new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()))) id: string,
    @Body(new ZodValidationPipe(CustomerEraseRequestSchema)) _confirmed: CustomerEraseRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerEraseResponse> {
    let erased: { erasedAt: Date } | undefined;
    try {
      erased = await this.erasure.erase(auth.manager.id, id);
    } catch (error) {
      if (error instanceof ActorNotAdminError) throw new ForbiddenException(error.message);
      throw error;
    }
    if (erased === undefined) throw new NotFoundException('No such customer');
    return { erasedAt: erased.erasedAt.toISOString() };
  }
}
```

Замените содержимое `apps/api/src/conversations/conversations-admin.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { MessageEdits } from '../channels/message-edits.js';
import { OutgoingMessages } from '../channels/outgoing-messages.js';
import { wahaClientProvider } from '../channels/whatsapp/waha.providers.js';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { AttachmentsController } from './attachments.controller.js';
import { ConversationRefreshes } from './conversation-refreshes.js';
import { ConversationsController } from './conversations.controller.js';
import { ConversationsModule } from './conversations.module.js';
import { ConversationsReader } from './conversations-reader.js';
import { CustomerAvatarController } from './customer-avatar.controller.js';
import { CustomerEraseController } from './customer-erase.controller.js';
import { CustomerErasure } from './customer-erasure.js';
import { CustomerNameController } from './customer-name.controller.js';

/**
 * The «Диалоги» section (stage 3, part 6), in the web role only: the conversations and their
 * messages as stored, the files of the messages (the storage of `MEDIA_DIR`), a manager's reply put
 * in the queue of message.send (OutgoingMessages), the manager's actions (ConversationModes), a
 * manager's edit of their own message, sent to WAHA at once (MessageEdits), the customers' WhatsApp
 * profile pictures as our storage keeps them (CustomerAvatarController), the name a manager gives a
 * customer (CustomerNameController, stage 5, part 6c), «Обновить» — a job of `conversation.refresh`
 * for the worker, and how it went (ConversationRefreshes), and «Удалить данные клиента» — an
 * administrator's erasure of a customer's data, the files of the storage removed after it
 * (CustomerErasure, stage 6, part 4). The database, the queue and the settings come from their
 * global modules.
 */
@Module({
  imports: [ConversationsModule],
  controllers: [
    ConversationsController,
    AttachmentsController,
    CustomerAvatarController,
    CustomerNameController,
    CustomerEraseController,
  ],
  providers: [
    ConversationsReader,
    OutgoingMessages,
    fileStorageProvider,
    wahaClientProvider,
    MessageEdits,
    ConversationRefreshes,
    CustomerErasure,
  ],
})
export class ConversationsAdminModule {}
```

Затем приём сообщения — через общие блокировки, сводка — с отметкой стирания, профиль — не в стёртого клиента, образец сводки админки (скрипт):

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

edit('apps/api/src/conversations/conversations-store.ts', [
    (
        """import { withoutCustomerData } from './data-error.js';
""",
        """import { withoutCustomerData } from './data-error.js';
import { lockIdentities } from './identity-locks.js';
""",
    ),
    (
        """    const keys = [
      ...new Set(
        message.identities.map(
          (identity) => `${message.channel}:${identity.kind}:${identity.externalId}`,
        ),
      ),
    ].sort();
    for (const key of keys) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    }
""",
        """    // The same locks as the erasure of a customer (stage 6, part 4): lockIdentities.
    await lockIdentities(
      tx,
      message.identities.map((identity) => ({ channel: message.channel, ...identity })),
    );
""",
    ),
])
edit('apps/api/src/conversations/conversations-reader.ts', [
    (
        """  profileCheckedAt: customers.profileCheckedAt,
""",
        """  profileCheckedAt: customers.profileCheckedAt,
  erasedAt: customers.erasedAt,
""",
    ),
    (
        """          avatarUrl: avatarUrlOf(row.customerId, row.avatarKey, row.profileCheckedAt),
""",
        """          avatarUrl: avatarUrlOf(row.customerId, row.avatarKey, row.profileCheckedAt),
          erasedAt: isoOrNull(row.erasedAt),
""",
    ),
])
edit('packages/contracts/src/conversations.ts', [
    (
        """    avatarUrl: z.string().nullable(),
  }),
""",
        """    avatarUrl: z.string().nullable(),
    /**
     * When an administrator erased the customer's data (stage 6, part 4): the conversation keeps
     * its messages without texts and files, the customer without names and number; null — never.
     */
    erasedAt: Iso.nullable(),
  }),
""",
    ),
])
edit('apps/api/src/channels/whatsapp/whatsapp-profiles.ts', [
    (
        """    await withoutCustomerData('store a WhatsApp profile', () =>
      this.db
        .update(customers)
        .set({
          contactName: sql`coalesce(${contact?.name ?? null}, ${customers.contactName})`,
          whatsappName: sql`coalesce(${contact?.pushName ?? null}, ${customers.whatsappName})`,
          avatarKey,
          profileCheckedAt: pictureFailed
            ? new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS)
            : now,
        })
        .where(eq(customers.id, profile.customerId)),
    );
""",
        """    const kept = await withoutCustomerData('store a WhatsApp profile', () =>
      this.db
        .update(customers)
        .set({
          contactName: sql`coalesce(${contact?.name ?? null}, ${customers.contactName})`,
          whatsappName: sql`coalesce(${contact?.pushName ?? null}, ${customers.whatsappName})`,
          avatarKey,
          profileCheckedAt: pictureFailed
            ? new Date(now.getTime() - PROFILE_REFRESH_MS + PROFILE_RETRY_MS)
            : now,
        })
        .where(and(eq(customers.id, profile.customerId), isNull(customers.erasedAt)))
        .returning({ id: customers.id }),
    );
    // An administrator erased the customer while WhatsApp was asked (stage 6, part 4): nothing of
    // the profile is kept, the picture just written goes too.
    if (kept.length === 0 && avatarKey !== null) await this.storage?.remove(avatarKey);
""",
    ),
])
edit('apps/admin/src/test/conversations.ts', [
    (
        """    avatarUrl: null,
  },
""",
        """    avatarUrl: null,
    erasedAt: null,
  },
""",
    ),
])
edit('apps/api/src/ai/ai-leads.ts', [
    (
        """          phone: customers.phone,
        })
        .from(conversations)
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .where(eq(conversations.id, request.conversationId));
      if (conversation === undefined) throw new Error('the conversation of a shown offer is gone');
""",
        """          phone: customers.phone,
          erasedAt: customers.erasedAt,
        })
        .from(conversations)
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .where(eq(conversations.id, request.conversationId))
        .for('share', { of: customers });
      if (conversation === undefined) throw new Error('the conversation of a shown offer is gone');
      // An administrator erased the customer's data while the offer was rechecked (stage 6,
      // part 4; the erasure holds the customer's row `FOR UPDATE`, so this waited for it): no
      // lead keeps a name of theirs again.
      if (conversation.erasedAt !== null) return { kind: 'unavailable' };
""",
    ),
])
edit('apps/api/src/ai/ai-run-log.ts', [
    (
        "import { aiRuns, type PromptKey, toolCalls } from '../db/schema.js';",
        "import { aiRuns, type PromptKey } from '../db/schema.js';",
    ),
    (
        """  async addToolCall(call: ToolCallRecord): Promise<void> {
    await this.db.insert(toolCalls).values({
      aiRunId: call.aiRunId,
      step: call.step,
      name: call.name,
      input: call.input,
      output: call.output,
      status: call.error === undefined ? 'ok' : 'error',
      error: call.error === undefined ? null : call.error.slice(0, TOOL_ERROR_MAX),
      durationMs: Math.max(0, Math.round(call.durationMs)),
    });
""",
        """  /**
   * Records a call of a tool; nothing for a customer whose data an administrator erased (stage 6,
   * part 4: a turn under way when it happened goes on calling tools until its lease is renewed).
   * One statement: the customer's row is read `FOR SHARE`, so an erasure under way (it holds the
   * row `FOR UPDATE`) is waited for and its `erased_at` seen.
   */
  async addToolCall(call: ToolCallRecord): Promise<void> {
    const status = call.error === undefined ? 'ok' : 'error';
    const error = call.error === undefined ? null : call.error.slice(0, TOOL_ERROR_MAX);
    const output = call.output === null ? null : JSON.stringify(call.output);
    await this.db.execute(sql`
      insert into tool_calls (ai_run_id, step, name, input, output, status, error, duration_ms)
      select r.id, ${call.step}::smallint, ${call.name}, ${JSON.stringify(call.input)}::jsonb,
        ${output}::jsonb, ${status}, ${error}, ${Math.max(0, Math.round(call.durationMs))}::integer
      from ai_runs r
      join conversations c on c.id = r.conversation_id
      join customers u on u.id = c.customer_id
      where r.id = ${call.aiRunId} and u.erased_at is null
      for share of u`);
""",
    ),
])
edit('apps/api/src/conversations/customer-name.controller.ts', [
    (
        "import { eq, sql } from 'drizzle-orm';",
        "import { and, eq, isNull, sql } from 'drizzle-orm';",
    ),
    (
        " * of migration 0018). The log names who did it and whether the name was taken away — never the name.",
        " * of migration 0018). A customer an administrator erased (stage 6, part 4) is given no name again: 404,\n * as for one that is not there. The log names who did it and whether the name was taken away — never the name.",
    ),
    (
        "          .where(eq(customers.id, id))",
        "          .where(and(eq(customers.id, id), isNull(customers.erasedAt)))",
    ),
])
print('store, reader, contracts, profiles, the admin sample, the AI leads and run log and the name route updated')
PY
```

Expected: `store, reader, contracts, profiles, the admin sample, the AI leads and run log and the name route updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/customer-erase.spec.ts apps/api/test/customer-erase-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts apps/api/test/whatsapp-profiles.int-spec.ts apps/api/test/conversations-store.int-spec.ts`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  45 passed (45)` (42 + 3 теста исправлений проверки: ход AI после стирания, имя стёртому, файлы в окне копии)

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3316 passed (3316)` (3313 + 3, арифметика), `Test Files  342 passed (342)`.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/customer-erase.ts packages/contracts/src/customer-erase.spec.ts packages/contracts/src/index.ts packages/contracts/src/conversations.ts apps/api/src/conversations/identity-locks.ts apps/api/src/conversations/customer-erasure.ts apps/api/src/conversations/customer-erase.controller.ts apps/api/src/conversations/conversations-admin.module.ts apps/api/src/conversations/conversations-store.ts apps/api/src/conversations/conversations-reader.ts apps/api/src/channels/whatsapp/whatsapp-profiles.ts apps/admin/src/test/conversations.ts apps/api/src/ai/ai-leads.ts apps/api/src/ai/ai-run-log.ts apps/api/src/conversations/customer-name.controller.ts apps/api/test/customer-erase-api.int-spec.ts apps/api/test/conversations-api.int-spec.ts
git commit -m "feat(customers): an administrator erases a customer's data in one transaction (texts, files, names, number, identities, events, tool calls; the leads and the costs stay), the files after the commit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Страница `/privacy` на русском и кыргызском и ссылка на неё в первом ответе AI

Публичная страница политики конфиденциальности (спецификация §13; карта, раздел 3): `GET /privacy` — вне префикса `/api`, без входа, без скриптов, картинок и внешних ресурсов (CSP `default-src 'none'`), раньше запасного маршрута админки (`/*` отдал бы её страницу). Текст собирается кодом из фактов системы — какие данные, зачем, кому (OpenAI, туроператоры, WhatsApp), где сервер, сроки (переписка, файлы — по `storage.attachmentDays`, копии — до 60 дней), как удалить, согласие — и реквизитов турфирмы из `storage.privacyOperator` (экранируются); юридических фактов, которых нет в системе, страница не пишет. Ссылка — правило кода: первый ответ AI в диалоге получает в конце строку со ссылкой `https://<DOMAIN>/privacy` на языке клиента; инструкции модели не меняются.

**Files:**
- Create: `apps/api/src/privacy/privacy-link.ts`, `apps/api/src/privacy/privacy-page.ts`, `apps/api/src/privacy/privacy.controller.ts`, `apps/api/src/privacy/privacy.module.ts`
- Modify: `apps/api/src/ai/ai-turn.module.ts` (замена целиком); `apps/api/src/web.module.ts`, `apps/api/src/http/create-http-app.ts`, `apps/api/src/ai/ai-turn.ts` — правка скриптом
- Test: `apps/api/src/privacy/privacy-page.spec.ts`, `apps/api/src/ai/ai-turn-privacy.spec.ts`, `apps/api/test/privacy-page.int-spec.ts` (новые)

**Interfaces:**
- Consumes: `storage.attachmentDays`, `storage.privacyOperator` (задача 2); `DOMAIN` у worker (часть 2 этапа 6).
- Produces: `PRIVACY_PATH` (`/privacy`), `PRIVACY_PAGE_URL` (токен Nest; `https://<DOMAIN>/privacy` или null), `privacyPageUrl(domain)`, `PRIVACY_LINK_LEADS`, `withPrivacyLink(text, url, language)`; `renderPrivacyPage({ operator, attachmentDays })`, `PRIVACY_CSP`, `PRIVACY_EDITION`; `AiTurn` — седьмой необязательный параметр `privacyUrl`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/privacy/privacy-page.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PRIVACY_CSP, renderPrivacyPage } from './privacy-page.js';

const NOBODY = { name: '', address: '', contact: '' };

/** The page of the privacy policy (stage 6, part 4): the facts of the system and the agency's details. */
describe('the page of the privacy policy', () => {
  it('has a Russian and a Kyrgyz part, and loads nothing from anywhere', () => {
    const page = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });

    expect(page.startsWith('<!doctype html>')).toBe(true);
    expect(page).toContain('<section id="ru" lang="ru">');
    expect(page).toContain('<section id="ky" lang="ky">');
    expect(page).toContain('Политика конфиденциальности');
    expect(page).toContain('Купуялуулук саясаты');
    for (const outside of ['<script', '<img', '<link', '<iframe', 'src=', 'http://', 'https://']) {
      expect(page).not.toContain(outside);
    }
    expect(PRIVACY_CSP).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
  });

  it('names who gets the data and for how long, as the system keeps it', () => {
    const page = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });

    expect(page).toContain('OpenAI (США)');
    expect(page).toContain('OpenAI (АКШ)');
    expect(page).toContain('до 30 дней');
    // The copies: 14 daily snapshots, the weekly prune, the hidden versions of the outside storage.
    expect(page).toContain('не позже чем через 60 дней');
    expect(page).toContain('60 күндөн кечиктирилбей');
    // The copy of WhatsApp on the server of the platform stays after an erasure.
    expect(page).toContain('Администратор турфирмы удалит');
    expect(page).toContain('подключённое устройство');
    expect(page).toContain('туташкан түзмөгү');
    expect(page).toContain('Германии');
    expect(page).toContain('Германияда');
    // The files are kept as the conversation while the days are 0.
    expect(page).toContain('так же, как переписка');
    expect(page).toContain('кат алышуу сыяктуу эле');
  });

  it('says how many days the files are kept once a term is set', () => {
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 365 })).toContain(
      '365 дней после получения',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 365 })).toContain(
      'алынгандан кийин 365 күн',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 1 })).toContain(
      '1 день после получения',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 3 })).toContain(
      '3 дня после получения',
    );
    expect(renderPrivacyPage({ operator: NOBODY, attachmentDays: 11 })).toContain(
      '11 дней после получения',
    );
  });

  it('names the agency by its details, or by the defaults while there are none', () => {
    const empty = renderPrivacyPage({ operator: NOBODY, attachmentDays: 0 });
    expect(empty).toContain('<strong>Турфирма</strong>.');
    expect(empty).toContain('Вопросы о данных: напишите в этот чат WhatsApp.');
    expect(empty).toContain('ушул WhatsApp чатына жазыңыз');

    const given = renderPrivacyPage({
      operator: { name: 'ОсОО «Тур»', address: 'Бишкек, Чуй 1', contact: '+996 555 000 111' },
      attachmentDays: 0,
    });
    expect(given).toContain('<strong>ОсОО «Тур»</strong>, Бишкек, Чуй 1.');
    expect(given).toContain('Вопросы о данных: +996 555 000 111.');
  });

  it('escapes the details an administrator typed', () => {
    const page = renderPrivacyPage({
      operator: { name: '<script>alert(1)</script>', address: 'a & "b"', contact: "c'd" },
      attachmentDays: 0,
    });

    expect(page).not.toContain('<script');
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(page).toContain('a &amp; &quot;b&quot;');
    expect(page).toContain('c&#39;d');
  });
});
```

Создайте `apps/api/src/ai/ai-turn-privacy.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { PRIVACY_LINK_LEADS, privacyPageUrl, withPrivacyLink } from '../privacy/privacy-link.js';
import type { AiContext } from './ai-context.js';
import type { AiRunLog } from './ai-run-log.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import { modelText, ScriptedModelClient } from './scripted-model-client.js';

const PAGE = 'https://amin.example.com/privacy';
const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Салам' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
  language: 'ky',
  firstReply: true,
};

/** A pass of the AI that answers at once with `said`, over `context`. */
async function replyOf(context: AiContext, privacyUrl: string | null, said = 'Саламатсызбы!') {
  const model = new ScriptedModelClient([modelText(said)]);
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: () => Promise.resolve(),
    replied: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  } as unknown as AiRunLog;
  const settings = {
    get: (key: string) =>
      Promise.resolve(
        (
          {
            'ai.model': 'gpt-6-luna',
            'ai.effort': 'low',
            'ai.maxToolSteps': 6,
            'ai.contextMessages': 40,
            'ai.dailyBudgetUsd': 5,
          } as Record<string, unknown>
        )[key],
      ),
  };
  const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
  const turn = new AiTurn(
    model,
    { build: () => Promise.resolve(context) },
    { definitions: [], call: () => Promise.reject(new Error('no tool')) },
    runs,
    settings as never,
    logger,
    privacyUrl,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return { text: reply.text, instructions: model.requests[0]?.instructions };
}

/** The link to the privacy policy in the first reply of a conversation (stage 6, part 4). */
describe('the privacy policy in the first reply', () => {
  it('is the address of the page at the domain of the panel, or none without one', () => {
    expect(privacyPageUrl('amin.example.com')).toBe(PAGE);
    expect(privacyPageUrl(undefined)).toBeNull();
  });

  it('ends the first reply, in the language of the customer, once', async () => {
    const first = await replyOf(CONTEXT, PAGE);

    expect(first.text).toBe(`Саламатсызбы!\n\n${PRIVACY_LINK_LEADS.ky} ${PAGE}`);
    expect(PRIVACY_LINK_LEADS).toEqual({
      ru: 'Как мы храним и используем ваши данные:',
      ky: 'Маалыматтарыңыз кантип сакталат жана колдонулат:',
    });
    // The instructions of the model stay as they were: the cache of the prompt is not reset.
    expect(first.instructions).toBe('Правила');
    expect((await replyOf({ ...CONTEXT, language: null }, PAGE)).text).toBe(
      `Саламатсызбы!\n\n${PRIVACY_LINK_LEADS.ru} ${PAGE}`,
    );
  });

  it('is not added to a later reply, without the domain, or where the reply has it already', async () => {
    expect((await replyOf({ ...CONTEXT, firstReply: false }, PAGE)).text).toBe('Саламатсызбы!');
    expect((await replyOf(CONTEXT, null)).text).toBe('Саламатсызбы!');
    expect((await replyOf(CONTEXT, PAGE, `Политика: ${PAGE}`)).text).toBe(`Политика: ${PAGE}`);
    expect(withPrivacyLink('Здравствуйте!', PAGE, 'ru')).toBe(
      `Здравствуйте!\n\n${PRIVACY_LINK_LEADS.ru} ${PAGE}`,
    );
  });
});
```

Создайте `apps/api/test/privacy-page.int-spec.ts`:

```ts
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { settings } from '../src/db/schema.js';
import { PRIVACY_CSP } from '../src/privacy/privacy-page.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { createTestApp } from './support/create-test-app.js';

/**
 * `GET /privacy` (stage 6, part 4): the page of the privacy policy, public, outside `/api`, before
 * the pages of the admin panel, with the agency's details of the settings.
 */
describe('the page of the privacy policy over HTTP', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let adminDir: string;

  beforeAll(async () => {
    adminDir = await mkdtemp(join(tmpdir(), 'amin-privacy-admin-'));
    await writeFile(join(adminDir, 'index.html'), '<!doctype html><title>admin</title>');
    app = await createTestApp({ adminDistDir: adminDir });
    db = app.get<Db>(DATABASE);
  });

  afterAll(async () => {
    await db.delete(settings).where(eq(settings.key, 'storage.privacyOperator'));
    await app.close();
    await rm(adminDir, { recursive: true, force: true });
  });

  it('is open without a session, as HTML that loads nothing from anywhere', async () => {
    const res = await app.inject({ method: 'GET', url: '/privacy' });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['content-security-policy']).toBe(PRIVACY_CSP);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.body).toContain('Политика конфиденциальности');
    expect(res.body).toContain('Купуялуулук саясаты');
    expect(res.body).not.toContain('<title>admin</title>');
    expect((await app.inject({ method: 'GET', url: '/api/privacy' })).statusCode).toBe(404);
  });

  it('names the agency by the details an administrator gave', async () => {
    await db
      .insert(settings)
      .values({
        key: 'storage.privacyOperator',
        value: { name: 'ОсОО «Тур»', address: 'Бишкек', contact: 'tur@example.com' },
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: { name: 'ОсОО «Тур»', address: 'Бишкек', contact: 'tur@example.com' } },
      });
    app.get(SettingsService).invalidate();

    const res = await app.inject({ method: 'GET', url: '/privacy' });

    expect(res.body).toContain('<strong>ОсОО «Тур»</strong>, Бишкек.');
    expect(res.body).toContain('Вопросы о данных: tur@example.com.');
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/privacy/privacy-page.spec.ts apps/api/src/ai/ai-turn-privacy.spec.ts apps/api/test/privacy-page.int-spec.ts`

Expected: FAIL — `Test Files  3 failed (3)`, `Tests  no tests`: `Cannot find module '../privacy/privacy-link.js'`, `Cannot find module './privacy-page.js'`, `Cannot find module '../src/privacy/privacy-page.js'`.

- [ ] **Step 3: Страница, маршрут и ссылка**

Создайте `apps/api/src/privacy/privacy-link.ts`:

```ts
/** Where the page of the privacy policy is served (web, outside `/api`; stage 6, part 4). */
export const PRIVACY_PATH = '/privacy';

/** The address of the page the first reply of the AI links: `https://<DOMAIN>/privacy`, or null. */
export const PRIVACY_PAGE_URL = Symbol('PRIVACY_PAGE_URL');

/** The page at the domain of the panel (`DOMAIN`); none without it (the tests, `ai-eval`). */
export function privacyPageUrl(domain: string | undefined): string | null {
  return domain === undefined ? null : `https://${domain}${PRIVACY_PATH}`;
}

/** What comes before the link, in the customer's language. */
export const PRIVACY_LINK_LEADS = {
  ru: 'Как мы храним и используем ваши данные:',
  ky: 'Маалыматтарыңыз кантип сакталат жана колдонулат:',
} as const;

/**
 * The reply with the link to the privacy policy at its end (the map of stage 6: the greeting of
 * the AI links the policy; a rule of the code, not a text an administrator edits). Russian unless
 * the customer writes Kyrgyz; a reply that has the link already is left as it is.
 */
export function withPrivacyLink(text: string, url: string, language: 'ru' | 'ky' | null): string {
  if (text.includes(url)) return text;
  return `${text}\n\n${PRIVACY_LINK_LEADS[language ?? 'ru']} ${url}`;
}
```

Создайте `apps/api/src/privacy/privacy-page.ts`:

```ts
import type { PrivacyOperator } from '@amin/contracts';

/**
 * What the page may load: nothing but its own inline style — no script, no picture, no font, no
 * frame, no form, nothing from another address.
 */
export const PRIVACY_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** The edition of the text: changed with the text. */
export const PRIVACY_EDITION = '2026-10-20';

/** What the page says that is not fixed: the agency's details, the days files are kept. */
export interface PrivacyFacts {
  operator: PrivacyOperator;
  /** `storage.attachmentDays`: 0 — the files are kept as the conversation is. */
  attachmentDays: number;
}

const ESCAPED: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** A text an administrator typed, safe inside HTML. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPED[char] ?? char);
}

/** `1 день`, `3 дня`, `11 дней`, `365 дней`. */
function russianDays(days: number): string {
  const tens = days % 100;
  const ones = days % 10;
  if (ones === 1 && tens !== 11) return `${days} день`;
  if (ones >= 2 && ones <= 4 && (tens < 12 || tens > 14)) return `${days} дня`;
  return `${days} дней`;
}

const STYLE = `
:root { color-scheme: light dark; }
body { margin: 0; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 48px; }
nav { font-size: 15px; }
h1 { font-size: 26px; line-height: 1.25; margin: 32px 0 12px; }
h2 { font-size: 19px; margin: 24px 0 8px; }
ul { padding-left: 22px; }
li { margin: 4px 0; }
section + section { border-top: 1px solid #8884; margin-top: 40px; }
.edition { color: #888; font-size: 14px; }
`;

function russian({ operator, attachmentDays }: PrivacyFacts): string {
  const name = operator.name === '' ? 'Турфирма' : escapeHtml(operator.name);
  const address = operator.address === '' ? '' : `, ${escapeHtml(operator.address)}`;
  const contact =
    operator.contact === '' ? 'напишите в этот чат WhatsApp' : escapeHtml(operator.contact);
  const files =
    attachmentDays > 0
      ? `${russianDays(attachmentDays)} после получения, затем удаляются; сами сообщения остаются`
      : 'так же, как переписка';
  return `<section id="ru" lang="ru">
<h1>Политика конфиденциальности</h1>
<p>${name} отвечает клиентам в WhatsApp вместе с ассистентом на основе искусственного интеллекта (AI) — он подбирает туры и отвечает на вопросы, а менеджеры турфирмы ведут заявки. Здесь написано, какие ваши данные мы получаем, зачем, кому их передаём, сколько храним и как их удалить.</p>
<h2>Кто обрабатывает данные</h2>
<p><strong>${name}</strong>${address}. Вопросы о данных: ${contact}.</p>
<h2>Какие данные</h2>
<ul>
<li>номер телефона WhatsApp, имя и фото профиля WhatsApp;</li>
<li>имя, которое вы назвали, или имя, под которым вас записал менеджер;</li>
<li>переписка: сообщения, голосовые, фото, документы и другие файлы, которые вы прислали, а также расшифровки голосовых и описания фото, которые делает система;</li>
<li>условия подбора тура (направление, даты, число туристов) и данные заявки: имя, телефон, выбранный тур и его цена.</li>
</ul>
<h2>Зачем</h2>
<p>Чтобы подобрать тур, ответить на ваши вопросы, оформить заявку и связаться с вами по ней. Данные не продаются и не используются для рекламы.</p>
<h2>Кому передаются</h2>
<ul>
<li>OpenAI (США) — сервис AI, который пишет ответы, расшифровывает голосовые и описывает фото. Он получает текст переписки, голосовые и фото. По условиям OpenAI для API эти данные не используются для обучения моделей и хранятся у OpenAI до 30 дней для контроля злоупотреблений.</li>
<li>Туроператоры — при поиске тура получают только условия подбора, без вашего имени и номера. При бронировании менеджер передаёт туроператору данные туристов, нужные для брони.</li>
<li>WhatsApp доставляет сообщения по своим правилам.</li>
</ul>
<p>Сервер платформы находится в Германии.</p>
<h2>Сколько хранятся</h2>
<ul>
<li>переписка и данные клиента — пока вы не попросите их удалить;</li>
<li>файлы (голосовые, фото, документы) с расшифровками и описаниями — ${files};</li>
<li>резервные копии зашифрованы и хранятся на сервере и во внешнем хранилище в ЕС: удалённые данные исчезают из копий не позже чем через 60 дней;</li>
<li>учёт заявок (тур, цена, статус) остаётся и после удаления данных — без имени и телефона.</li>
</ul>
<h2>Как удалить данные</h2>
<p>Напишите в этот чат «удалите мои данные»${operator.contact === '' ? '' : ' или обратитесь по контакту выше'}. Администратор турфирмы удалит переписку, файлы, расшифровки, описания, ваше имя и номер. Переписка остаётся в самом WhatsApp — у вас и на телефоне турфирмы, как в любом чате WhatsApp, а также в копии WhatsApp на сервере платформы, которая работает как подключённое устройство этого телефона.</p>
<h2>Согласие</h2>
<p>В первом ответе ассистент сообщает, что данные используются для подбора тура, и даёт ссылку на эту страницу. Продолжая переписку, вы соглашаетесь на обработку данных по этой политике. Если вы не согласны, не продолжайте переписку и попросите удалить данные.</p>
<p class="edition">Редакция от 20 октября 2026 года.</p>
</section>`;
}

function kyrgyz({ operator, attachmentDays }: PrivacyFacts): string {
  const name = operator.name === '' ? 'Турфирма' : escapeHtml(operator.name);
  const address = operator.address === '' ? '' : `, ${escapeHtml(operator.address)}`;
  const contact =
    operator.contact === '' ? 'ушул WhatsApp чатына жазыңыз' : escapeHtml(operator.contact);
  const files =
    attachmentDays > 0
      ? `алынгандан кийин ${attachmentDays} күн сакталат, андан соң өчүрүлөт; билдирүүлөрдүн өзү калат`
      : 'кат алышуу сыяктуу эле';
  return `<section id="ky" lang="ky">
<h1>Купуялуулук саясаты</h1>
<p>${name} WhatsApp'та кардарларга жасалма интеллектке (AI) негизделген жардамчы менен бирге жооп берет — ал тур тандап, суроолорго жооп берет, ал эми турфирманын менеджерлери өтүнмөлөрдү жүргүзөт. Бул жерде сиздин кандай маалыматтарыңызды алабыз, эмне үчүн, кимге беребиз, канча убакыт сактайбыз жана аларды кантип өчүрүүгө болору жазылган.</p>
<h2>Маалыматтарды ким иштетет</h2>
<p><strong>${name}</strong>${address}. Маалыматтар боюнча суроолор: ${contact}.</p>
<h2>Кандай маалыматтар</h2>
<ul>
<li>WhatsApp телефон номери, WhatsApp профилиндеги аты жана сүрөтү;</li>
<li>сиз айткан атыңыз же менеджер сизди жазып алган ат;</li>
<li>кат алышуу: сиз жөнөткөн билдирүүлөр, үн билдирүүлөр, сүрөттөр, документтер жана башка файлдар, ошондой эле система жасаган үн билдирүүлөрдүн тексти жана сүрөттөрдүн сүрөттөмөсү;</li>
<li>тур тандоонун шарттары (багыт, даталар, туристтердин саны) жана өтүнмөнүн маалыматтары: аты, телефону, тандалган тур жана анын баасы.</li>
</ul>
<h2>Эмне үчүн</h2>
<p>Тур тандап берүү, суроолоруңузга жооп берүү, өтүнмө тариздөө жана ал боюнча сиз менен байланышуу үчүн. Маалыматтар сатылбайт жана жарнама үчүн колдонулбайт.</p>
<h2>Кимге берилет</h2>
<ul>
<li>OpenAI (АКШ) — жоопторду жазган, үн билдирүүлөрдү текстке которгон жана сүрөттөрдү сүрөттөгөн AI кызматы. Ал кат алышуунун текстин, үн билдирүүлөрдү жана сүрөттөрдү алат. OpenAI'дын API шарттары боюнча бул маалыматтар моделдерди үйрөтүүгө колдонулбайт жана кыянаттыктарды көзөмөлдөө үчүн OpenAI'да 30 күнгө чейин сакталат.</li>
<li>Туроператорлор — тур издөөдө тандоонун шарттарын гана алышат, атыңыз жана номериңиз берилбейт. Брондоодо менеджер туроператорго брондоо үчүн керектүү туристтердин маалыматтарын берет.</li>
<li>WhatsApp билдирүүлөрдү өз эрежелери боюнча жеткирет.</li>
</ul>
<p>Платформанын сервери Германияда жайгашкан.</p>
<h2>Канча убакыт сакталат</h2>
<ul>
<li>кат алышуу жана кардардын маалыматтары — сиз өчүрүүнү сурамайынча;</li>
<li>файлдар (үн билдирүүлөр, сүрөттөр, документтер) тексти жана сүрөттөмөсү менен — ${files};</li>
<li>камдык көчүрмөлөр шифрленген жана серверде жана ЕБдеги тышкы сактагычта сакталат: өчүрүлгөн маалыматтар көчүрмөлөрдөн 60 күндөн кечиктирилбей жоголот;</li>
<li>өтүнмөлөрдүн эсеби (тур, баа, абалы) маалыматтар өчүрүлгөндөн кийин да калат — атыңыз жана телефонуңуз жок.</li>
</ul>
<h2>Маалыматтарды кантип өчүрүү керек</h2>
<p>Ушул чатка «маалыматтарымды өчүрүңүз» деп жазыңыз${operator.contact === '' ? '' : ' же жогорудагы байланыш аркылуу кайрылыңыз'}. Турфирманын администратору кат алышууну, файлдарды, тексттерди, сүрөттөмөлөрдү, атыңызды жана номериңизди өчүрөт. Кат алышуу WhatsApp'тын өзүндө — сизде жана турфирманын телефонунда — каалаган WhatsApp чаты сыяктуу калат, ошондой эле ушул телефондун туташкан түзмөгү катары иштеген платформанын сервериндеги WhatsApp көчүрмөсүндө калат.</p>
<h2>Макулдук</h2>
<p>Биринчи жоопто жардамчы маалыматтар тур тандоо үчүн колдонуларын айтып, ушул баракчага шилтеме берет. Кат алышууну улантуу менен сиз маалыматтарыңыздын ушул саясат боюнча иштетилишине макулдук бересиз. Макул болбосоңуз, кат алышууну улантпаңыз жана маалыматтарыңызды өчүрүүнү сураныңыз.</p>
<p class="edition">2026-жылдын 20-октябрындагы редакция.</p>
</section>`;
}

/**
 * The page of the privacy policy (spec, section 13; the map of stage 6, section 3), Russian then
 * Kyrgyz: who processes the data, which, what for, who gets them (OpenAI, the tour operators,
 * WhatsApp), where the server is, how long they are kept (the files by `storage.attachmentDays`,
 * the backups up to 60 days: 14 daily snapshots, the weekly prune, the hidden versions of the outside storage), how to have them erased, the consent. Everything it says is a fact of the
 * system; the agency's details come from the settings, escaped. A draft for the owner's lawyer (the
 * map, question 7): no legal fact the system does not know is written here.
 */
export function renderPrivacyPage(facts: PrivacyFacts): string {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Политика конфиденциальности · Купуялуулук саясаты</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<nav><a href="#ru">Русский</a> · <a href="#ky">Кыргызча</a></nav>
${russian(facts)}
${kyrgyz(facts)}
</main>
</body>
</html>
`;
}
```

Создайте `apps/api/src/privacy/privacy.controller.ts`:

```ts
import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Public } from '../auth/auth.decorators.js';
import { SettingsService } from '../settings/settings.service.js';
import { PRIVACY_CSP, renderPrivacyPage } from './privacy-page.js';

/**
 * `GET /privacy` (stage 6, part 4): the page of the privacy policy the first reply of the AI links.
 * Public, outside the prefix `/api` (create-http-app.ts), before the pages of the admin panel. The
 * settings are read through their cache (30 s): a change of the details shows within a minute.
 */
@Controller('privacy')
@Public()
export class PrivacyController {
  constructor(@Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>) {}

  @Get()
  async page(@Res({ passthrough: true }) reply: FastifyReply): Promise<string> {
    const [operator, attachmentDays] = await Promise.all([
      this.settings.get('storage.privacyOperator'),
      this.settings.get('storage.attachmentDays'),
    ]);
    reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('content-security-policy', PRIVACY_CSP)
      .header('cache-control', 'no-cache');
    return renderPrivacyPage({ operator, attachmentDays });
  }
}
```

Создайте `apps/api/src/privacy/privacy.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { PrivacyController } from './privacy.controller.js';

/** The page of the privacy policy, in the web role (stage 6, part 4); the settings are global. */
@Module({ controllers: [PrivacyController] })
export class PrivacyModule {}
```

Замените содержимое `apps/api/src/ai/ai-turn.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { KnowledgeSearch } from '../knowledge/knowledge-search.js';
import { PRIVACY_PAGE_URL, privacyPageUrl } from '../privacy/privacy-link.js';
import { SearchCoreModule } from '../search/search-core.module.js';
import { AiContextBuilder } from './ai-context.js';
import { AiLeads } from './ai-leads.js';
import { AiRunLog } from './ai-run-log.js';
import { AiTools } from './ai-tools.js';
import { AiTurn } from './ai-turn.js';
import { AiModule } from './ai.module.js';
import { ConversationOffers } from './conversation-offers.js';
import { MODEL_CLIENT, type ModelClient, NoKeyModelClient } from './model-client.js';
import { OpenAiModelClient } from './openai-model-client.js';

export interface AiTurnModuleOptions {
  /** The model instead of OpenAI's: the tests' ScriptedModelClient. */
  modelClient?: ModelClient;
}

/**
 * The AI's turn, for the worker alone: only the worker asks the model, and only it gets the key
 * (stage 4 plan, section 3). The client of the model is built from the configuration's key and
 * nothing else; without a key every request fails with `no_key` (the worker still starts). The
 * search is the worker's own (SearchCoreModule): the same services, cache and limits as the panel's;
 * so is the recheck of a lead (AiLeads, part 3) and the search of the knowledge base (stage 5,
 * part 2: KnowledgeSearch, one query to the database). The first reply of a conversation links the
 * privacy policy at the domain of the panel (stage 6, part 4: PRIVACY_PAGE_URL; none without
 * `DOMAIN`).
 */
@Module({})
export class AiTurnModule {
  static forRoot(options: AiTurnModuleOptions = {}): DynamicModule {
    return {
      module: AiTurnModule,
      imports: [AiModule, SearchCoreModule],
      providers: [
        {
          provide: MODEL_CLIENT,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): ModelClient =>
            options.modelClient ??
            (config.OPENAI_API_KEY === undefined
              ? new NoKeyModelClient()
              : new OpenAiModelClient({ apiKey: config.OPENAI_API_KEY })),
        },
        {
          provide: PRIVACY_PAGE_URL,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): string | null => privacyPageUrl(config.DOMAIN),
        },
        ConversationOffers,
        AiLeads,
        AiContextBuilder,
        KnowledgeSearch,
        AiTools,
        AiRunLog,
        AiTurn,
      ],
      exports: [AiTurn, AiRunLog, MODEL_CLIENT],
    };
  }
}
```

Затем маршрут вне `/api`, модуль в web и ссылка в `AiTurn` (скрипт):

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

edit('apps/api/src/http/create-http-app.ts', [
    (
        "import { NestFactory } from '@nestjs/core';\n",
        "import { RequestMethod } from '@nestjs/common';\nimport { NestFactory } from '@nestjs/core';\n",
    ),
    (
        """  app.setGlobalPrefix(API_PREFIX);
""",
        """  // Every route is under `/api` but the page of the privacy policy (stage 6, part 4): its address
  // is the one the AI gives the customers, `/privacy`.
  app.setGlobalPrefix(API_PREFIX, {
    exclude: [{ path: 'privacy', method: RequestMethod.GET }],
  });
""",
    ),
])
edit('apps/api/src/web.module.ts', [
    (
        "import { ManagersModule } from './managers/managers.module.js';\n",
        "import { ManagersModule } from './managers/managers.module.js';\nimport { PrivacyModule } from './privacy/privacy.module.js';\n",
    ),
    (
        """        LeadsAdminModule,
      ],
""",
        """        LeadsAdminModule,
        // The page of the privacy policy (stage 6, part 4): public, outside `/api`.
        PrivacyModule,
      ],
""",
    ),
])
edit('apps/api/src/ai/ai-turn.ts', [
    (
        "import { Inject, Injectable } from '@nestjs/common';\n",
        "import { Inject, Injectable, Optional } from '@nestjs/common';\n",
    ),
    (
        "import { SettingsService } from '../settings/settings.service.js';\n",
        "import { PRIVACY_PAGE_URL, withPrivacyLink } from '../privacy/privacy-link.js';\nimport { SettingsService } from '../settings/settings.service.js';\n",
    ),
    (
        """    @InjectPinoLogger(AiTurn.name) private readonly logger: AiTurnLogger,
  ) {}
""",
        """    @InjectPinoLogger(AiTurn.name) private readonly logger: AiTurnLogger,
    /** The page of the privacy policy the first reply links (stage 6, part 4); none — no link. */
    @Optional()
    @Inject(PRIVACY_PAGE_URL)
    private readonly privacyUrl: string | null = null,
  ) {}
""",
    ),
    (
        """          return {
            runId,
            text,
            triggerMessageId: context.triggerMessageId,
""",
        """          return {
            runId,
            // The first reply of the conversation links the privacy policy (stage 6, part 4): a
            // rule of the code, once, in the customer's language; the instructions stay the same.
            text:
              context.firstReply && this.privacyUrl !== null
                ? withPrivacyLink(text, this.privacyUrl, context.language)
                : text,
            triggerMessageId: context.triggerMessageId,
""",
    ),
])
print('route, module and link updated')
PY
```

Expected: `route, module and link updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/privacy/privacy-page.spec.ts apps/api/src/ai/ai-turn-privacy.spec.ts apps/api/test/privacy-page.int-spec.ts apps/api/test/admin-static.int-spec.ts apps/api/src/ai/ai-turn-stop.spec.ts`

Expected: PASS — `Test Files  5 passed (5)`, `Tests  35 passed (35)`

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3326 passed (3326)` (3323 + 3, арифметика), `Test Files  345 passed (345)`. Отступление прогона (план исправлен, файл записан из плана заново, шаг повторён): первый полный прогон упал на `eslint` — `ai-turn-privacy.spec.ts` 49:5 и 50:5 `@typescript-eslint/no-unnecessary-type-assertion` (`as unknown as AiContextBuilder`/`AiTools`: конструктор `AiTurn` принимает `Pick`) — приведения и их импорты убраны.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/privacy/privacy-link.ts apps/api/src/privacy/privacy-page.ts apps/api/src/privacy/privacy.controller.ts apps/api/src/privacy/privacy.module.ts apps/api/src/ai/ai-turn.module.ts apps/api/src/web.module.ts apps/api/src/http/create-http-app.ts apps/api/src/ai/ai-turn.ts apps/api/src/privacy/privacy-page.spec.ts apps/api/src/ai/ai-turn-privacy.spec.ts apps/api/test/privacy-page.int-spec.ts
git commit -m "feat(privacy): the public page of the privacy policy in Russian and Kyrgyz (/privacy, no outside resources) and its link at the end of the first reply of the AI

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Админка — «Удалить данные клиента», стёртый клиент, файл, удалённый по сроку

В карточке диалога администратор видит «Удалить данные клиента» (менеджер — нет): окно объясняет, что уходит и что остаётся, кнопка удаления доступна только после ввода слова «удалить». После стирания диалог называет клиента «Удалённый клиент» (и в списках), вместо переписки и поля ответа — пояснение; «Изменить имя» и кнопка стирания не показываются. Вложение `expired` — «Файл удалён по сроку хранения».

**Files:**
- Create: `apps/admin/src/conversations/erase-customer.tsx`
- Modify: `apps/admin/src/api/conversations.ts`, `apps/admin/src/conversations/use-conversations.ts`, `apps/admin/src/pages/conversation-page.tsx`, `apps/admin/src/conversations/message-item.tsx`, `apps/admin/src/conversations/conversation-text.ts`, `apps/admin/src/i18n/ru.ts` — правка скриптом
- Test: `apps/admin/src/pages/conversation-erase.spec.tsx` (новый)

**Interfaces:**
- Consumes: `POST /api/customers/:id/erase`, `CUSTOMER_ERASE_WORD`, `CustomerEraseResponseSchema`, `ConversationSummary.customer.erasedAt` (задача 4); `ATTACHMENT_STATUSES` с `expired` (задача 1).
- Produces: `eraseCustomer(customerId)`, `useEraseCustomer(conversationId)`, `EraseCustomerButton`; `customerTitle` — `erasedAt` даёт «Удалённый клиент».

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/conversation-erase.spec.tsx`:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AT,
  calls,
  conversation,
  customer,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const CUSTOMER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11';
const ERASE_ROUTE = `POST /api/customers/${CUSTOMER}/erase`;

/** «Удалить данные клиента» and the files that went by the time they are kept (stage 6, part 4). */
describe('the erasure of a customer in the panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is offered to an administrator only', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Удалить данные клиента' }),
    ).not.toBeInTheDocument();
  });

  it('erases once the word is typed, then names the customer as erased and shows no messages', async () => {
    const api = signedIn(MANAGER);
    let current = conversation();
    withConversation(api, current, [message({ text: 'Хочу в Турцию' })]);
    api.on('GET', `/conversations/${ID}`, () => ({ status: 200, body: current }));
    api.on('POST', `/customers/${CUSTOMER}/erase`, () => {
      current = conversation({
        status: 'closed',
        mode: 'human',
        customer: customer({ name: null, phone: null, erasedAt: AT }),
        listed: false,
      });
      return { status: 200, body: { erasedAt: AT } };
    });
    const { user } = renderApp(`/conversations/${ID}`);
    expect(await screen.findByText('Хочу в Турцию')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить данные клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Удалить данные клиента' });
    const submit = within(dialog).getByRole('button', { name: 'Удалить данные' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Введите слово «удалить»'), ' Удалить ');
    expect(submit).toBeEnabled();
    await user.click(submit);

    expect(await screen.findByRole('heading', { name: 'Удалённый клиент' })).toBeInTheDocument();
    expect(calls(api, ERASE_ROUTE).map((call) => call.body)).toEqual([{ confirm: 'удалить' }]);
    expect(screen.getByText(/Данные клиента удалены по его просьбе/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Хочу в Турцию')).not.toBeInTheDocument();
    });
    expect(
      screen.queryByRole('button', { name: 'Удалить данные клиента' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Изменить имя' })).not.toBeInTheDocument();
  });

  it('says why the erasure did not go, and keeps the dialog open', async () => {
    const api = signedIn(MANAGER);
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/customers/${CUSTOMER}/erase`, {
      status: 403,
      body: { statusCode: 403, code: 'FORBIDDEN', message: 'This action needs another role' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Удалить данные клиента' }));
    const dialog = await screen.findByRole('dialog', { name: 'Удалить данные клиента' });
    await user.type(within(dialog).getByLabelText('Введите слово «удалить»'), 'удалить');
    await user.click(within(dialog).getByRole('button', { name: 'Удалить данные' }));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
  });

  it('shows a file that went by the time files are kept', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        type: 'audio',
        text: null,
        attachments: [
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
            mimeType: 'audio/ogg',
            fileName: null,
            size: null,
            duration: 5,
            status: 'expired',
            extract: null,
          },
        ],
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByText('Файл удалён по сроку хранения')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/conversation-erase.spec.tsx`

Expected: FAIL — `Test Files  1 failed (1)`, `Tests  3 failed | 1 passed (4)`: `Unable to find … role "button" and name "Удалить данные клиента"` (дважды), `Unable to find an element with the text: Файл удалён по сроку хранения`.

- [ ] **Step 3: Кнопка, окно, вид стёртого клиента и файла**

Создайте `apps/admin/src/conversations/erase-customer.tsx`:

```tsx
import { CUSTOMER_ERASE_WORD } from '@amin/contracts';
import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { useEraseCustomer } from './use-conversations.js';

/**
 * «Удалить данные клиента» (stage 6, part 4): an administrator's, at the customer's request. It
 * cannot be undone, so the dialog says what goes and what stays, and the button erases only once
 * the word CUSTOMER_ERASE_WORD is typed (the server asks for it too). Once erased, the conversation
 * loads again and shows the customer as erased.
 */
export function EraseCustomerButton({
  conversationId,
  customerId,
}: {
  conversationId: string;
  customerId: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const erase = useEraseCustomer(conversationId);
  const confirmed = typed.trim().toLowerCase() === CUSTOMER_ERASE_WORD;
  const close = () => {
    setOpen(false);
    setTyped('');
    erase.reset();
  };
  return (
    <>
      <Group>
        <Button variant="subtle" color="red" size="compact-sm" onClick={() => setOpen(true)}>
          {t('conversations.customer.erase.open')}
        </Button>
      </Group>
      {open && (
        <Modal opened onClose={close} title={t('conversations.customer.erase.title')}>
          <Stack
            component="form"
            onSubmit={(event) => {
              event.preventDefault();
              if (confirmed) erase.mutate(customerId, { onSuccess: close });
            }}
          >
            <Text>{t('conversations.customer.erase.message')}</Text>
            <TextInput
              label={t('conversations.customer.erase.label')}
              value={typed}
              onChange={(event) => setTyped(event.currentTarget.value)}
              data-autofocus
            />
            {erase.error && (
              <Alert color="red" role="alert">
                {errorMessage(erase.error, t)}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" disabled={erase.isPending} onClick={close}>
                {t('conversations.customer.erase.cancel')}
              </Button>
              <Button type="submit" color="red" disabled={!confirmed} loading={erase.isPending}>
                {t('conversations.customer.erase.submit')}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </>
  );
}
```

Затем запрос, хук, страница диалога, вложение, имя и тексты (скрипт):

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

edit('apps/admin/src/api/conversations.ts', [
    (
        """  type CustomerNameResponse,
  CustomerNameResponseSchema,
""",
        """  CUSTOMER_ERASE_WORD,
  type CustomerEraseResponse,
  CustomerEraseResponseSchema,
  type CustomerNameResponse,
  CustomerNameResponseSchema,
""",
    ),
    (
        """/** Where the file of an attachment is served (the session cookie goes with it). */
""",
        """/**
 * «Удалить данные клиента» (stage 6, part 4): an administrator's, confirmed by the word the
 * dialog asked to type; cannot be undone.
 */
export function eraseCustomer(customerId: string): Promise<CustomerEraseResponse> {
  return apiRequest(`/customers/${encodeURIComponent(customerId)}/erase`, {
    method: 'POST',
    body: { confirm: CUSTOMER_ERASE_WORD },
    schema: CustomerEraseResponseSchema,
  });
}

/** Where the file of an attachment is served (the session cookie goes with it). */
""",
    ),
])
edit('apps/admin/src/conversations/use-conversations.ts', [
    (
        """  editMessage,
  getConversation,
""",
        """  editMessage,
  eraseCustomer,
  getConversation,
""",
    ),
    (
        """/** After a reply or an action: the conversation, its messages and the lists load again. */
""",
        """/** «Удалить данные клиента» (stage 6, part 4): then the conversation shows the customer erased. */
export function useEraseCustomer(conversationId: string) {
  const refresh = useRefresh(conversationId);
  return useMutation({
    mutationFn: (customerId: string) => eraseCustomer(customerId),
    onSuccess: refresh,
  });
}

/** After a reply or an action: the conversation, its messages and the lists load again. */
""",
    ),
])
edit('apps/admin/src/pages/conversation-page.tsx', [
    (
        """import { CustomerNameEditor } from '../conversations/customer-name.js';
""",
        """import { CustomerNameEditor } from '../conversations/customer-name.js';
import { EraseCustomerButton } from '../conversations/erase-customer.js';
""",
    ),
    (
        """    const actions = actionsOf(current, me.data?.id);
""",
        """    const actions = actionsOf(current, me.data?.id);
    // The customer's data was erased (stage 6, part 4): nothing of them is left to show or edit.
    const erased = current.customer.erasedAt !== null;
""",
    ),
    (
        """              <CustomerNameEditor conversationId={current.id} customer={current.customer} />
""",
        """              {!erased && (
                <CustomerNameEditor conversationId={current.id} customer={current.customer} />
              )}
              {!erased && me.data?.role === 'admin' && (
                <EraseCustomerButton conversationId={current.id} customerId={current.customer.id} />
              )}
""",
    ),
    (
        """        <Messages conversationId={current.id} onReply={current.listed ? setReplyTo : undefined} />
        <ReplyForm
          conversationId={current.id}
          blocked={current.listed ? undefined : t('conversations.reply.notListed')}
          replyTo={current.listed ? replyTo : undefined}
          onCancelReply={() => setReplyTo(undefined)}
        />
""",
        """        {erased ? (
          <Alert color="gray">{t('conversations.customer.erase.done')}</Alert>
        ) : (
          <>
            <Messages
              conversationId={current.id}
              onReply={current.listed ? setReplyTo : undefined}
            />
            <ReplyForm
              conversationId={current.id}
              blocked={current.listed ? undefined : t('conversations.reply.notListed')}
              replyTo={current.listed ? replyTo : undefined}
              onCancelReply={() => setReplyTo(undefined)}
            />
          </>
        )}
""",
    ),
])
edit('apps/admin/src/conversations/message-item.tsx', [
    (
        """  if (file.status === 'failed') {
    return (
      <Text size="sm" c="red">
        {t('conversations.files.failed')}
      </Text>
    );
  }
""",
        """  if (file.status === 'failed') {
    return (
      <Text size="sm" c="red">
        {t('conversations.files.failed')}
      </Text>
    );
  }
  if (file.status === 'expired') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.files.expired')}
      </Text>
    );
  }
""",
    ),
])
edit('apps/admin/src/conversations/conversation-text.ts', [
    (
        """    whatsappName?: string | null;
  },
  t: TFunction,
): string {
""",
        """    whatsappName?: string | null;
    /** When the customer's data was erased (stage 6, part 4): named as erased, nothing else. */
    erasedAt?: string | null;
  },
  t: TFunction,
): string {
  if (customer.erasedAt !== undefined && customer.erasedAt !== null) {
    return t('conversations.erasedName');
  }
""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    (
        """    noName: 'Без имени',
""",
        """    noName: 'Без имени',
    erasedName: 'Удалённый клиент',
""",
    ),
    (
        """        cancel: 'Отмена',
      },
    },
    preview: {
""",
        """        cancel: 'Отмена',
      },
      // «Удалить данные клиента» (stage 6, part 4): an administrator's, cannot be undone.
      erase: {
        open: 'Удалить данные клиента',
        title: 'Удалить данные клиента',
        message:
          'Удаляются тексты сообщений, файлы, расшифровки и описания, имя и номер клиента. Заявки остаются без имени и телефона, расход AI — как был. Отменить нельзя; из резервных копий данные уйдут не позже чем через 60 дней, копия переписки в WhatsApp (телефон турфирмы и WAHA на сервере) остаётся.',
        label: 'Введите слово «удалить»',
        submit: 'Удалить данные',
        cancel: 'Отмена',
        done: 'Данные клиента удалены по его просьбе: тексты, файлы, имя и номер стёрты, заявки сохранены без имени и телефона.',
      },
    },
    preview: {
""",
    ),
    (
        """      failed: 'Файл не получен',
""",
        """      failed: 'Файл не получен',
      expired: 'Файл удалён по сроку хранения',
""",
    ),
])
print('admin updated')
PY
```

Expected: `admin updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/conversation-erase.spec.tsx apps/admin/src/pages/conversation-name.spec.tsx apps/admin/src/pages/conversation-profile.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx`

Expected: PASS — `Test Files  4 passed (4)`, `Tests  20 passed (20)`

- [ ] **Step 5: Прогнать все проверки, сборку и проверку в браузере**

Run: `pnpm check && bash scripts/e2e-smoke.sh`

Expected: код 0; `Tests  3330 passed (3330)` (3327 + 3, арифметика; полный прогон исправлений — `3330 passed`, `346 files`), `Test Files  346 passed (346)`; сборка админки — основной файл `index-*.js` 133,70 kB gzip (до части — 133,07 kB; `gzip -9` — 131 488 → 132 118 байт, +630 Б); `e2e-smoke.sh` — `page: 200`, `api 404: 404`, `e2e exit: 0 4 passed`, `error lines: 0`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/conversations/erase-customer.tsx apps/admin/src/api/conversations.ts apps/admin/src/conversations/use-conversations.ts apps/admin/src/pages/conversation-page.tsx apps/admin/src/conversations/message-item.tsx apps/admin/src/conversations/conversation-text.ts apps/admin/src/i18n/ru.ts apps/admin/src/pages/conversation-erase.spec.tsx
git commit -m "feat(admin): «Удалить данные клиента» for an administrator, confirmed by the word; the erased customer and the file gone by the time files are kept

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: Документы — README («Хранение и приватность», очистка, копии), спецификация (§2, §4, §7, §9, §12, §17), карта этапа (строка 4, «Переносы из части 4», «Итоги»), план

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md` — правка скриптом; `docs/superpowers/plans/2026-10-16-stage-6/04-storage-privacy.md` (этот план, с числами прогона)

- [ ] **Step 1: Обновить документы**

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

edit('README.md', [
    (
        "ходы AI старше 180 дней (их проходы остаются, раздел «AI»), и недописанные файлы сообщений",
        "ходы AI старше 180 дней (их проходы остаются, раздел «AI»), файлы сообщений старше `storage.attachmentDays` и файлы очереди удаления (раздел «Хранение и приватность»; не с 20:55 до 21:30 UTC), и недописанные файлы сообщений",
    ),
    (
        "\n- В базе — только изменённые значения",
        "\n- Группа «Хранение и приватность» (этап 6, часть 4): срок хранения файлов (`storage.attachmentDays`, 0–3650 дней, по умолчанию 0 — не удалять; удаление необратимо — включается по слову владельца, рекомендовано 365) и реквизиты турфирмы для страницы `/privacy` (`storage.privacyOperator`: название, адрес, контакт; пустое поле — «турфирма», адрес не пишется, контакт — этот номер WhatsApp).\n- В базе — только изменённые значения",
    ),
    (
        "\n## Админка\n",
        """
## Хранение и приватность

Этап 6, часть 4 (план `docs/superpowers/plans/2026-10-16-stage-6/04-storage-privacy.md`; миграция `0038_storage_privacy`).

- **Файлы после строк.** Путь, который отпускает файл тома (срок хранения, стирание клиента), в той же команде или транзакции пишет его ключ в `file_removals`; файл удаляется после фиксации (`removeQueuedFiles`), строка очереди — после файла. Сбой между ними оставляет строку: следующий `cleanup.run` доделывает (удаление отсутствующего файла — не ошибка). Ключ, на который снова ссылается клиент (`customers.avatar_key` — профиль записал фото заново), уходит из очереди без файла.
- **Срок хранения** (`storage.attachmentDays` > 0): `cleanup.run` переводит вложения `stored` старше срока (по `attachments.created_at`, индекс `attachments_stored_created_at_idx`) в `expired` — пачками по 200, не больше 10 пачек за запуск; уходят файл, имя файла, расшифровка или описание; сообщение и его текст остаются; у вложений `failed` (файл не скачался) имя файла остаётся; в истории хода AI — «[голосовое сообщение, файл удалён по сроку хранения]» / «[фото, файл удалён по сроку хранения]», в админке — «Файл удалён по сроку хранения». Фото профиля — у клиентов без сообщений за срок (на личном номере сторож профилей вернёт фото номера из списка разрешённых через сутки). При 0 ничего не меняется. С 20:55 до 21:30 UTC (ночная копия считает и копирует файлы) — ни срока, ни удаления файлов из очереди.
- **«Удалить данные клиента»** — `POST /api/customers/:id/erase`, только `admin`, тело `{"confirm":"удалить"}` (кнопка в карточке диалога, ввод слова). Одна транзакция под блокировкой доступа администраторов, затем блокировки идентификаторов клиента (`lockIdentities`, те же, что у приёма сообщения), затем строки клиента и диалогов: тексты, правки, расшифровки, реакции и ошибки сообщений — пусто (строки остаются с идентификатором WhatsApp — по нему сверка и приём не создают сообщение снова), вложения — `expired`, удаляются вызовы инструментов AI его диалогов, события канала с его номером или LID (`<цифры>@`), события с LID из `whatsapp_contacts` (сама строка — данные списка разрешённых номеров, остаётся) и идентификаторы; заявки — имя `—`, без телефона, заметки и комментариев; клиент — «Удалённый клиент» (`customers.erased_at`), без имён, номера и языка; диалоги — `human`, закрыты. Остаются: проходы AI и расшифровок (расход по дням), учёт заявок, ходы. Файлы — после фиксации. Повтор — без изменений, `erased_at` первого раза. Новое сообщение этого человека создаёт нового клиента. В журнале — `customer erased` с `actorId`, `customerId` и числами. Хранилище WAHA (связанное устройство) не трогается — копия переписки остаётся в WhatsApp на телефоне турфирмы и в сессии WAHA; в копиях — до 60 дней (14 снимков, `prune` раз в неделю, скрытые версии B2 — 30 дней). Номер остаётся в списке разрешённых номеров («Настройки» → WhatsApp) и в его истории — убрать его из списка администратор решает сам. Ход AI, который шёл во время стирания, не создаёт заявку и не пишет вызовы инструментов стёртому клиенту (`AiLeads`, `AiRunLog`: строка клиента `FOR SHARE`); имя стёртому клиенту не записывается (`PUT /api/customers/:id/name` — 404). Стирание в окне ночной копии оставляет файлы в очереди до первой очистки после 21:30 UTC.
- **`/privacy`** — публичная страница (web, вне `/api`, без входа, CSP `default-src 'none'`), русский и кыргызский разделы; текст — из фактов системы (`apps/api/src/privacy/privacy-page.ts`, редакция `PRIVACY_EDITION`) и `storage.privacyOperator`. Черновик для юриста владельца. Первый ответ AI в диалоге заканчивается строкой со ссылкой `https://<DOMAIN>/privacy` на языке клиента (`AiTurn`, правило кода; без `DOMAIN` — без ссылки).
- **Откат** на релиз до части 4: прежний контракт не знает вложения `expired` — список сообщений с таким вложением админка прежнего релиза не покажет. Перед откатом — `storage.attachmentDays` в 0; вложения, которые уже стали `expired`, остаются.

## Админка
""",
    ),
    (
        "\n## Тревоги\n",
        "\n- Срок хранения файлов (`storage.attachmentDays`, раздел «Хранение и приватность») не удаляет строк — счёт `messages` и `attachments` копии не меняется; файлов он не трогает с 20:55 до 21:30 UTC. «Удалить данные клиента» в эти минуты оставляет файлы в очереди до первой очистки после 21:30 UTC — число файлов в копии не меньше насчитанного.\n\n## Тревоги\n",
    ),
])

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    (
        "| Файлы | S3-совместимое хранилище у другого провайдера |",
        "| Файлы | Том на сервере; ежедневная зашифрованная копия во внешнее S3-хранилище у другого провайдера (этап 6) |",
    ),
    (
        "| `customers` | `name`, `phone`, `language` (`ru`, `ky`), `consent_at`, `manual_name` (имя, которое дал менеджер в админке; показывается первым — этап 5, часть 6c) |",
        "| `customers` | `name`, `phone`, `language` (`ru`, `ky`), `consent_at`, `manual_name` (имя, которое дал менеджер в админке; показывается первым — этап 5, часть 6c), `erased_at` (администратор удалил данные клиента — этап 6, часть 4) |",
    ),
    (
        "| `attachments` | `message_id`, `storage_key`, `mime_type`, `size`, `duration`, `status`; расшифровка",
        "| `attachments` | `message_id`, `storage_key`, `mime_type`, `size`, `duration`, `status` (`pending`, `stored`, `failed`, `expired` — файл удалён по сроку хранения или при удалении данных клиента, этап 6); расшифровка",
    ),
    (
        "| Хранение | срок хранения вложений |",
        "| Хранение и приватность | срок хранения вложений (`storage.attachmentDays`, 0 — не удалять; файлы удаляются после строк через очередь `file_removals`), реквизиты турфирмы для страницы политики конфиденциальности |",
    ),
    (
        "- При первом контакте AI сообщает, что он ассистент, и что данные используются для подбора тура; `consent_at` фиксируется по продолжению диалога.",
        "- При первом контакте AI сообщает, что он ассистент, и что данные используются для подбора тура; `consent_at` фиксируется по продолжению диалога. Первый ответ AI в диалоге заканчивается ссылкой на страницу политики `https://<домен>/privacy` на языке клиента — правило кода (этап 6, часть 4).",
    ),
    (
        "| `GET /customers`, `GET /customers/:id`, `POST /customers/:id/merge` | Клиенты, объединение дублей |",
        "| `GET /customers`, `GET /customers/:id`, `POST /customers/:id/merge` | Клиенты, объединение дублей |\n| `POST /customers/:id/erase` | «Удалить данные клиента» по его просьбе: только `admin`, подтверждение словом «удалить», необратимо (этап 6, часть 4) |\n| `GET /privacy` (вне префикса `/api`) | Страница политики конфиденциальности на русском и кыргызском, без входа (этап 6, часть 4) |",
    ),
    (
        "- Персональные данные: имя, телефон, переписка, вложения. Паспортов нет.",
        "- Персональные данные: имя, телефон, переписка, вложения. Паспортов нет. Страница политики конфиденциальности `/privacy` (ru, ky) называет данные, цели, получателей (OpenAI, туроператоры, WhatsApp), сроки и порядок удаления; «Удалить данные клиента» — действие администратора по просьбе клиента; срок хранения вложений — настройка, по умолчанию без удаления. OpenAI ZDR не запрашивается: данные API не используются для обучения и хранятся у OpenAI до 30 дней для контроля злоупотреблений (этап 6, часть 4).",
    ),
    (
        "4. Закон КР о персональных данных: согласие, место хранения, срок хранения переписки и вложений.",
        "4. Закон КР о персональных данных: согласие, место хранения, срок хранения переписки и вложений. Принято по умолчанию этапа 6: согласие — приветствие AI со ссылкой на `/privacy` и продолжение диалога; сервер в Германии; переписка — без срока до просьбы клиента; вложения — по настройке (рекомендовано 365 дней). Проверяет юрист владельца.",
    ),
])

MAP = 'docs/superpowers/plans/2026-10-16-stage-6/README.md'
edit(MAP, [
    (
        "| 4 | Хранение и приватность | Группа «Хранение» (`storage.attachmentDays`, по умолчанию 0);",
        "| 4 | Хранение и приватность (план `04-storage-privacy.md`) | Группа «Хранение и приватность» (`storage.attachmentDays`, по умолчанию 0; реквизиты для `/privacy` — `storage.privacyOperator`);",
    ),
    (
        "\n## 6. Учесть из этапов 1–5\n",
        """
#### Из части 4 (план `04-storage-privacy.md`)

- **Часть 5 («Отвечать всем»):** стёртый клиент обезврежен тем, что у него нет идентификаторов: правило списка не допускает контакт без идентификаторов ни к ответу (`OutgoingMessages`), ни к правке и реакции (`MessageChanges`), ни к загрузке файла (`MediaFetcher`). `ContactPolicy` в режиме «Отвечать всем» должна сохранить это: `admits(channel, [])` — `false`. Приём сообщения стёртого клиента создаёт нового клиента (идентификаторов нет) — так и задумано. Сверка по диалогам за сутки: диалоги стёртого клиента закрыты, `human`, без идентификаторов — сверке их чатов не найти. Блокировки идентификаторов — `lockIdentities` (`conversations/identity-locks.ts`), общий для приёма и стирания: новый путь приёма (LID без номера) — через него же.
- **Часть 5 (хранилище WAHA, решение I-1):** «Удалить данные клиента» не трогает хранилище WAHA — WAHA связанное устройство телефона турфирмы, удалить чат там (`DELETE /chats`) значит удалить его на телефоне. Копия переписки стёртого клиента остаётся в сессии WAHA на сервере (и в её ночной копии — до 60 дней); страница `/privacy` пишет, что переписка остаётся в WhatsApp. Если юрист владельца потребует — отдельное решение владельца.
- **Часть 5 (список разрешённых номеров):** при «Отвечать всем» список разрешённых номеров не хранит номеров клиентов — проверить, что после стирания номер не остаётся нигде, кроме WAHA. Пока работает личный номер, номер стёртого клиента остаётся в `whatsapp.allowedNumbers` и в `settings_history` (настройка администратора, стирание её не трогает; README). Вопрос владельцу: нужно ли чистить `settings_history`.
- **Часть 6 (владелец, раздел 7):** реквизиты для `/privacy` — `storage.privacyOperator` (вписывает администратор в «Настройки» → «Хранение и приватность»; до того страница пишет «Турфирма» и «напишите в этот чат WhatsApp»); проверка текста юристом, особенно кыргызского раздела (черновик автора плана); срок хранения файлов — `storage.attachmentDays` 0 до слова владельца (рекомендовано 365).
- **Копии (перенос части 1):** часть 4 не удаляет ни одной строки `messages` и `attachments` (срок и стирание только очищают их), поэтому счёт строк копии не меняется; файлы срок и очередь удаления не трогают с 20:55 до 21:30 UTC; стирание администратором в эти минуты оставляет файлы в очереди до первой очистки после 21:30 UTC (README).
- **Профили на личном номере:** срок хранения убирает фото профиля клиента без сообщений за срок, а сторож профилей обновляет номера списка разрешённых раз в сутки — фото номера из списка вернётся. На рабочем номере (часть 5: профили только недавних клиентов) — не вернётся.
- **Стирание и события канала:** события ищутся по `payload::text ~ '(^|[^0-9])(<цифры>)@'` по всей `channel_events` (30 дней) — на рабочем объёме это сотни тысяч строк, одно действие администратора; если стирание станет дольше `statement_timeout` (15 с) — индекс или пачки.
- **Восстановление (перенос части 3):** `backup.sh` часть 4 не меняла — `REVOKE CONNECT` после восстановления остаётся ручным шагом README.

## 6. Учесть из этапов 1–5
""",
    ),
    (
        "репозиторий 45 МБ, свободно 27 ГБ.",
        "репозиторий 45 МБ, свободно 27 ГБ.\n- **Часть 4** — план `04-storage-privacy.md` (6 задач кода, задача документов и шаги координатора после выкладки): миграция `0038_storage_privacy` (`attachments.status` — `expired`, `customers.erased_at`, очередь `file_removals`, индекс `attachments_stored_created_at_idx`); группа настроек «Хранение и приватность» (`storage.attachmentDays` — 0, `storage.privacyOperator`); срок хранения файлов в `cleanup.run` (`expireOldFiles`, `removeQueuedFiles`, окно копии 20:55–21:30 UTC); «Удалить данные клиента» (`POST /api/customers/:id/erase`, `CustomerErasure`, `lockIdentities`); страница `/privacy` (ru, ky) и ссылка в первом ответе AI; админка — кнопка стирания, стёртый клиент, файл по сроку. Основа — `main` fe87d2c (перенесена на 0c6df90 — итоги части 3 в карте). Тесты: 3289 → 3330 (файлов 336 → 346). Основной файл админки: 131 488 → 132 118 байт gzip (+630 Б), окно стирания — в отдельном файле страницы диалога. `e2e-smoke.sh` — `4 passed`. Отступления прогона (каждое — в плане у своего шага): подпись поля реквизитов в окне настройки — только для `name`, `address`, `contact` (`typecheck`); лишние приведения типов в тесте ссылки (`eslint`); ложное падение `samo-prices.spec.ts › a large answer` — в задачах 1 и 3, отдельно проходит. Ничего не включено и ничего не стёрто: `storage.attachmentDays` — 0, стирание — только кнопкой администратора по слову владельца. Построчная проверка (opus): CRITICAL 0, IMPORTANT 3 (правка карты в плане после переноса на `main` 0c6df90; ход AI, который шёл во время стирания, создавал заявку с именем и писал `tool_calls` — теперь строка клиента `FOR SHARE` в `AiLeads` и `AiRunLog.addToolCall`; `/privacy` и окно стирания обещали 14 дней в копиях — теперь «не позже чем через 60 дней» и копия WhatsApp на сервере), MEDIUM 2 (LID из `whatsapp_contacts` в поиске событий, строка списка остаётся; номер в списке разрешённых номеров — в README), MINOR 4 (имя стёртому через `PUT …/name` — 404; файлы стирания в окне копии ждут в очереди; имя файла у `failed`; без правки) — внесены коммитом e43217d. Итоговая проверка (opus): 1 правка одним коммитом — тест стирания через HTTP зависел от времени суток (в окне копии 20:55–21:30 UTC файлы остаются в очереди): стирания теста идут со временем `NOON` (`vi.spyOn` на `CustomerErasure.erase`); с часами 21:00 UTC падало `Tests  1 failed | 6 passed (7)`, теперь `7 passed`. Итог ветки: `pnpm check` — `Tests  3330 passed (3330)`, `Test Files  346 passed (346)`; `pnpm build` и `e2e-smoke.sh` — `4 passed`; `db:check` — `Everything's fine`; `check-files` — `26 files, 0 problem(s)`.",
    ),
])
print('documents updated')
PY
```

Expected: `documents updated`.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3330 passed (3330)`, `Test Files  346 passed (346)`; документы; `pnpm build` отдельно — код 0; `check-files.mjs` — `26 files, 0 problem(s)`.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/04-storage-privacy.md
git commit -m "docs(stage-6): storage and privacy — README, spec (sections 2, 4, 7, 9, 12, 17), the map of stage 6 (row 4, carry-overs of part 4, outcomes), the plan of part 4

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 8: После выкладки — координатор (на сервере, только числа и коды)

Ничего не включается и ничего не стирается: срок хранения остаётся 0, кнопку стирания координатор не нажимает (необратимо — только по слову владельца). Только счётные запросы, коды HTTP и строки журнала без данных.

- [ ] **Step 1: Выкладка и миграция**

Run (на сервере, `cd /opt/amin`):

```bash
docker compose exec -T db psql -U amin -d amin -Atc "select count(*) from drizzle.__drizzle_migrations"
docker compose exec -T db psql -U amin -d amin -Atc "select (select count(*) from file_removals), (select count(*) from attachments where status = 'expired'), (select count(*) from customers where erased_at is not null), (select count(*) from settings where key like 'storage.%')"
```

Expected: `39`; `0|0|0|0` (очередь пуста, ничего не удалено, настройки — по умолчанию).

- [ ] **Step 2: Страница политики**

Run (на сервере, `cd /opt/amin`; адрес — переменная `DOMAIN` контейнера worker, `.env` не читается):

```bash
docker compose exec -T worker node -e "fetch('https://' + process.env.DOMAIN + '/privacy').then(async (r) => console.log(r.status, r.headers.get('content-type'), String(r.headers.get('content-security-policy')).startsWith(\"default-src 'none'\"), (await r.text()).includes('id=\"ky\" lang=\"ky\"')))"
```

Expected: `200 text/html; charset=utf-8 true true`.

- [ ] **Step 3: Очистка и ссылка**

Run (через 20 минут после выкладки):

```bash
docker compose logs worker --since 20m 2>&1 | grep '"msg":"cleanup done"' | grep -c '"expiredAttachments":0,"expiredAvatars":0,"removedFiles":0,"failedFiles":0'
docker compose exec -T db psql -U amin -d amin -Atc "select count(*) from messages m where m.author = 'ai' and m.created_at > now() - interval '1 day' and m.text like '%/privacy' and not exists (select 1 from messages p where p.conversation_id = m.conversation_id and p.author = 'ai' and p.created_at < m.created_at)"
```

Expected: первая команда — не меньше `1`; вторая — число первых ответов AI за сутки со ссылкой (на личном номере обычно `0`: новых диалогов нет; записать число в «Итоги»).
