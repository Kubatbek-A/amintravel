# Этап 8, часть 9. Объединение клиентов — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

**Основа.** `main` `256b612` (части 1–8 CRM слиты). Рабочая ветка `stage-8-part-9`. **Миграция `0048_customer_merges`** (объяснение ниже). Текст плана написан по коду рабочей копии части 8 (`ba6405b`) до её слияния; при применении основа уже содержит часть 8.

**Goal:** администратор в карточке клиента объединяет две записи одного человека: все диалоги, заявки, сделки, заметки, метки и идентичности уходят к оставшейся записи, вторая удаляется. Окно объясняет, что произойдёт, и требует слова «объединить». Действие необратимо, идёт одной транзакцией. Объединяет только `admin` (решение владельца 2026-11-10).

**Решения владельца 2026-11-10** (вносятся в спецификацию как решения владельца, без пометки автора):

1. Объединять клиентов может только `admin`: `POST /customers/:id/merge`, `merge-preview`, `merge-candidates` — роль `admin`, кнопка в карточке только у `admin`; менеджер получает 403 и кнопки не видит. Это меняет ответ по умолчанию на вопрос 10 карты («обе роли»).
2. `consent_at` — более раннее из двух. В спецификации рядом отмечено: показать юристу.
3. Остальное, что было вынесено владельцу, — след `customer_merges` после стирания, заметка о непереехавших значениях, удаление файла картинки, отказ при метках сверх 20, отказы 409 — принято владельцем как предложено.

**Architecture:** `packages/contracts/src/customer-merge.ts` — контракты. `apps/api/src/customers/`: `customer-merge-rules.ts` (чистые правила), `customer-merge.ts` (транзакция), `customer-merge-reader.ts` (предпросмотр и поиск второго клиента), `merged-customers.ts` (куда ушла запись), `customer-merge.controller.ts`. Панель: ленивое окно `apps/admin/src/customers/merge-customers.tsx`, черновик ответа `conversations/reply-draft.ts`.

**Tech Stack:** TypeScript 6, NestJS, Drizzle ORM 0.45, PostgreSQL 18, React 19, React Router 8, TanStack Query 5, Mantine 9, Vitest 5, zod 4. Новых зависимостей и переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-11-09-crm-funnel-design.md` — разделы 7, 8.6, 11.3, 17; карта: `docs/superpowers/plans/2026-11-09-stage-8/README.md`, строка 9 раздела 4, раздел 3г, переносы раздела 5.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. Затем план применён один раз (`apply-step.mjs`), коммит на задачу; числа и падения ниже — из этого прогона.

**Что закрывает часть из раздела 5 карты:**

| Перенос | Где закрыт |
| --- | --- |
| Спецификация §4, §9: объединение дублей | Задачи 3 и 4 |
| Часть 2: `synced_at = null` оставшейся сделке | Задача 3, `customer-merge.ts`; тест |
| Часть 2: путь «диалог `FOR UPDATE`, затем сделка» без исключительной блокировки клиента — взаимоблокировка с задачей | Задача 3: диалоги берутся `FOR NO KEY UPDATE`, сделка — только после `FOR UPDATE` клиентов; тест |
| Часть 4: `reopen` не запрещает причину `merged` | Задача 3: 409 `DEAL_MERGED`; задача 4: кнопки нет |
| Часть 4: ожидавший `lockDeal` получит 404 по живой сделке | Задача 3: `lockDeal` читает клиента сделки снова; то же в `POST /deals`; тесты |
| Часть 6: черновик ответа теряется при смене вкладки и появлении второго диалога | Задача 5: черновик ключён по диалогу |
| Часть 8: метки двух клиентов могут превысить 20 | Задача 2: отказ 409, предпросмотр говорит об этом заранее |
| Часть 8 (раздел 8 карты): `PUT /customers/:id/name` — клиент, потом диалоги, цикл с AI и с объединением | Задача 3: две короткие записи вместо одной транзакции; тест |
| Часть 8: `key={card.customer.id}` формы и заметок | Принято без `key`: переход идёт с записи на запись того же человека, форма перестраивается по новой карточке (`rebaseDraft`), сохранение идёт по id оставшейся |

**Что ссылается на клиента** (полный список внешних ключей `customers.id` из `schema.ts`; тест `every reference to a customer is handled here` сверяет его с `pg_constraint`, новая таблица со ссылкой уронит его):

| Таблица, столбец | Удаление | Что делает объединение |
| --- | --- | --- |
| `customer_identities.customer_id` | **каскад** | `UPDATE` на оставшегося до удаления. Уникальность `(channel, kind, external_id)` глобальна, столкнуться нечему. Входит и Instagram `zernio:<conversationId>` |
| `customer_tags.customer_id` | **каскад** | Вставка объединения меток (`ON CONFLICT DO NOTHING`), строки второго удаляются. Больше 20 — отказ до любой записи |
| `conversations.customer_id` | нет | `UPDATE`; уникальность `(customer_id, channel)` держит отказ при совпадении канала. `id` диалогов не меняются, поэтому сообщения, вложения, `ai_runs`, `ai_turns`, `tool_calls`, `conversation_offers`, `deals.conversation_id`, `leads.conversation_id` остаются как есть |
| `leads.customer_id` | нет | `UPDATE`. `customer_name` и `phone` заявки — снимок, не меняются |
| `deals.customer_id` | нет | `UPDATE` всех, открытых и закрытых, после закрытия проигравшей (индекс одной открытой) |
| `customer_notes.customer_id` | нет | `UPDATE`; `deal_id` остаётся: заметка помнит сделку, и у закрытой тоже |

Нет ключа, но связано по id: файл `whatsapp/avatars/<id>` (ниже) и `customer_merges`. Задания очереди (`ai.reply`, `message.send`, `media.*`) несут id диалога и сообщения, а не клиента; `whatsapp.contacts` читает номера заново на каждом прогоне.

**Поля записи клиента** (`mergedCustomerValues`, задача 2):

| Поле | Правило |
| --- | --- |
| `name`, `manual_name`, `contact_name`, `whatsapp_name`, `phone`, `language` | У оставшегося, иначе у второго |
| `consent_at` | Раньшая из двух (`least`, пустые не считаются) — **решение владельца 2026-11-10**, показать юристу |
| `source`, `source_note` | Источник — у оставшегося, иначе у второго; уточнение идёт за источником |
| `avatar_key`, `profile_checked_at` | Файл второго удаляется после коммита (как при стирании, с окном копии); картинка записана под его id, и следующий снимок профиля записал бы новую мимо старой. Если у оставшегося картинки не было, а у второго была, `profile_checked_at` пустеет, и `whatsapp.contacts` спросит снова (принято владельцем 2026-11-10) |
| `erased_at` | Оба пусты — иначе отказ |
| Разные непустые `manual_name`, `name`, источник и уточнение второго | Не теряются молча: заметка менеджера на оставшемся, «При объединении с другой записью не перенесено: …» (стирание удаляет заметки) (принято владельцем 2026-11-10) |

**Порядок блокировок** (`identity`, `FOR NO KEY UPDATE`, `FOR UPDATE`; сверено с кодом):

1. Advisory-блокировки записей обоих клиентов (`customer:<id>`, по `id`; стирание берёт ту же для своего клиента), затем идентичностей **обоих** клиентов (`lockIdentities`) — как приём сообщения и стирание. Идентичности перечитываются и блокируются, пока новых не останется: сообщение, записанное, пока объединение ждало, могло добавить одному из них идентичность. Стирание — тем же циклом (`lockIdentitiesOfCustomers` в `identity-locks.ts`, поверх `lockIdentities`): иначе сообщение под идентичностью, добавленной, пока стирание ждало, писало бы в стёртого клиента.
2. Диалоги обоих клиентов, `FOR NO KEY UPDATE`, по `id`. Если на диалоге второй записи идёт ход AI (`ai_turns.status = 'running'`, аренда не истекла) — отказ `busy` (ниже).
3. Клиенты, `FOR UPDATE`, по `id`.
4. Сделки обоих, `FOR UPDATE`, по `id`; заявки обоих, `FOR UPDATE`, по `id`.

**Почему диалоги раньше клиентов, вопреки «как в стирании» раздела 11.3 [решение автора].** Стирание берёт клиента, затем диалог. С ответом AI (диалог, потом `UPDATE customers`) это цикл: одна из транзакций получает `deadlock detected`. Часть 2 нашла такой же цикл и признала его серьёзным. Обратный порядок нужен и не ломает остальное:

| Кто идёт рядом | Его порядок | Почему нет цикла |
| --- | --- | --- |
| Ход AI (`ai-turns.ts`), согласие и язык | диалог `FOR UPDATE` → клиент `UPDATE` | Шаг 2 ждёт диалог, клиент ещё не взят. Обратное: ход AI ждёт диалог. Уже идущий ход на диалоге второй записи — отказ `busy` |
| Очередь и отправка (`outgoing-messages.ts`, `message-sender.ts`) | диалог `FOR UPDATE`, клиента не пишут | То же. `customerId` и идентичности они читают после блокировки диалога и видят уже новые |
| Приём сообщения (`conversations-store.ts`) | идентичности → клиент → диалог | Шаг 1 ставит его в очередь до всего; после коммита сообщение находит идентичность у оставшегося клиента и его диалог |
| `deal.sweep`, `lockDeal`, `POST /deals`, заметки | клиент `FOR KEY SHARE` → сделка → диалог `FOR KEY SHARE` (внешний ключ) → заявки | `FOR NO KEY UPDATE` диалога не мешает `FOR KEY SHARE`: держащий клиента заканчивает, шаг 3 дожидается. После шага 3 новые не входят, ждут клиента |
| `AiLeads.#store`, `addToolCall` | клиент `FOR SHARE` | Шаг 3 ждёт. Заявка ссылается на диалог `FOR KEY SHARE`, не мешает |
| `PATCH /customers/:id` | клиент `FOR NO KEY UPDATE`, только метки | Шаг 3 ждёт; ожидавший видит удаление и отвечает 404 |
| `PUT /customers/:id/name` | был: клиент → диалоги | **Был бы цикл с шагом 2.** Правится: две записи, задача 3 |
| Стирание | access-lock → запись клиента (advisory) → идентичности → клиент → диалоги → сделки | Шаг 1 ставит одно за другим, и у клиента без идентичностей: обоих ставит запись клиента. После объединения стирание второго отвечает 404, первого — стирает всё перенесённое |
| Два объединения | то же | Шаг 1; близнец видит запись в `customer_merges` и отвечает `alreadyMerged` |

`UPDATE conversations SET customer_id` — обновление ключевого столбца (уникальный индекс `(customer_id, channel)`), Postgres берёт для него силу `FOR UPDATE`. Поэтому он идёт после шага 3: держателей `FOR KEY SHARE` на диалоге без блокировки клиента к этому моменту нет; одиночные вставки `messages`, `ai_runs` ждут миллисекунды и ничего больше не держат.

**Что будет с идущим ответом AI, очередью и задачей.** Ответ AI идёт вне транзакции; его следующая запись берёт диалог `FOR UPDATE` и после объединения читает нового клиента — ответ уходит в тот же диалог по тем же идентичностям, теперь принадлежащим оставшемуся. Отправка так же. Ход AI, начатый до объединения на диалоге второй записи, после шага 3 ждёт клиента `FOR SHARE` и не находит строку: `#store` бросает ошибку, весь ход заканчивается `tool_failed`, клиент получает ответ только при повторе (второй сбой подряд — передача менеджеру), строка `tool_calls` не пишется. Поэтому объединение отказывает 409 `CUSTOMER_MERGE_BUSY`, пока на диалогах второй записи идёт ход (`ai_turns.status = 'running'`, аренда не истекла); новый ход во время объединения не начнётся — он берёт диалог `FOR UPDATE`. Пути AI менять нельзя, окно — длительность одной транзакции. `deal.sweep`, начавшая строку по старому `customerId`, видит, что клиента нет, и пропускает её до следующей минуты.

**Миграция `0048_customer_merges`, почему нужна.** Объединение необратимо и удаляет строку. Без следа: (а) аудит только в журнале процесса, а кто и когда объединил нужно и позже; (б) повтор запроса (двойной клик, повтор при разрыве связи) отвечает 404, панель покажет ошибку о том, что уже сделано; (в) открытая у другого менеджера страница удалённой записи превращается в «такого клиента нет», а не ведёт к оставшейся. Таблица только добавляется, старый образ её не читает, откат безопасен. В строке — только id и числа. Ссылки на клиентов без внешних ключей: объединённая запись удалена, а цепочка должна пережить следующее объединение.

**Журнал.** `customers merged`: id менеджера, обоих клиентов, числа. `customer merge refused`: те же id и код отказа. Ни имени, ни номера, ни метки (`customer-merge-log.int-spec.ts`).

**Решения части** (спецификация их не задаёт; строкой в разделе 17 спецификации CRM, задача 6). Помеченные «принято владельцем» — **[решение автора]**, принятое владельцем 2026-11-10; остальные — **[решение автора]**:

| Что | Значение | Почему |
| --- | --- | --- |
| Кто объединяет | Только `admin` | **Решение владельца 2026-11-10**: действие необратимо |
| Кто остаётся | Запись, с карточки которой начато (`:id`), вторая (`otherId`) удаляется | Раздел 11.3 говорит «запись второго клиента удаляется»; менеджер видит это в окне |
| Подтверждение | Слово «объединить» и в окне, и в теле запроса | Как у стирания |
| Порядок блокировок | Записи клиентов (advisory) → идентичности → диалоги `FOR NO KEY UPDATE` → клиенты → сделки → заявки | Выше |
| След | Таблица `customer_merges`, только id и числа; `GET` удалённой записи отдаёт карточку оставшейся; повтор — `alreadyMerged` | Выше |
| Поиск второго клиента | `GET /customers/:id/merge-candidates?q=` — до 10 совпадений по именам и номеру, не короче 2 знаков, без стёртых | Общего списка нет, а выбирать из чего-то надо; те же данные и права, что у поиска сделок |
| Предпросмотр | `GET /customers/:id/merge-preview?otherId=` — стороны, числа, какая сделка останется, отказ | Окно должно объяснять по настоящим данным |
| Метки сверх 20 | Отказ 409 `CUSTOMER_MERGE_TAGS`, а не обрезка | Обрезка молча теряет данные; лишние убирают в карточке. Принято владельцем 2026-11-10 |
| Канал | Отказ, если каналы совпали по диалогам **или** идентичностям | Спецификация, раздел 11.3; идентичность без диалога тоже занимает канал. Принято владельцем 2026-11-10 |
| Два разных номера | Отказ 409 `CUSTOMER_MERGE_PHONE` | Номера есть только у WhatsApp, значит, это защита на случай, которого быть не должно; разные номера — разные люди. Принято владельцем 2026-11-10 |
| Согласие | Раньшая из двух дат | **Решение владельца 2026-11-10**; показать юристу |
| Картинка профиля | Файл второго удаляется, получит заново `whatsapp.contacts` | Выше. Принято владельцем 2026-11-10 |
| Потерянные значения имён и источника | Заметка на оставшемся клиенте | Выше. Принято владельцем 2026-11-10 |
| Срок оплаты и ответственный проигравшей | Переходят к оставшейся сделке, если там пусто и (для срока) она на «Бронь». Если закрываемая уже на «Брони» или дальше, окно предупреждает, что её срок оплаты и напоминание не перейдут, если оставшаяся не на «Брони» (отказывать ли — вопрос владельцу) | Иначе пропадут: это работа менеджера |
| Таймер «застряла» | У оставшейся сделки `touched_at` = время объединения: таймер «застряла» начинается заново | Объединение — движение сделки, как запись менеджера |
| Ход AI во время объединения | Отказ 409 `CUSTOMER_MERGE_BUSY`, пока на диалогах второй записи идёт ход (`ai_turns.status = 'running'`, аренда не истекла); истёкшая аренда не мешает | Иначе ход теряет заявку и падает целиком (выше) |
| История | Проигравшая — `lost` с `manager_id`; оставшаяся — запись «комментарий» с постоянным текстом | Менеджер видит, почему в сделке новые заявки |
| Возврат проигравшей сделки | `reopen` — 409 `DEAL_MERGED`, кнопки нет | Перенос части 4: её заявки ушли, вернуть её значит снова развести одного клиента |
| `customer_merges` и стирание | Строки остаются | Только случайные id и числа, как и строка стёртого клиента. Принято владельцем 2026-11-10 |

**Отступления при применении** (внесены в текст плана): (1) тест «holds a message that arrives meanwhile» сначала шёл через Instagram: правило Instagram в тестах не пускает контакт, `recordInbound` отвечал `refused` и не ждал (`Error: 1 queries wait`); тест переведён на WhatsApp — уходящая запись с номером, номер записан в `whatsapp.allowedNumbers` на время теста, проверяется ещё и `conversationId`; код продукта не менялся; (2) формат Prettier в созданных файлах задач 1–5 и в строке `merged` файла `deal-refusals.ts` — внесён в блоки плана; спецификация контракта задачи 1 переформатирована коммитом задачи 3; (3) решения владельца 2026-11-10 (только `admin`, раннее `consent_at`, принятые пункты) внесены в текст до применения; (4) строки раздела 17 скрипт пронумеровал сам: 72–86 (в основе последней была 71); (5) исправления после построчной проверки внесены точечно и в код ветки, и в этот текст: отказ `busy` при идущем ходе AI, блокировка записи клиента в объединении и стирании и перечитывание идентичностей, `updated_at` диалогов оставшейся записи, предупреждение о сроке оплаты закрываемой сделки на «Брони» и дальше, число меток в тексте отказа, перенос длинных имён в поиске, строки 87–89 раздела 17, два вопроса владельцу в карте; новые тесты сначала падали (`expected 200 to be 409`, `expected 500 to be 200` — `deadlock detected`, `updated_at` не менялся, текста о сроке оплаты нет), после кода тесты затронутых файлов — `Test Files  17 passed (17)`, `Tests  332 passed (332)`; типы, линтер, формат и `pnpm build` — код 0. (6) Итоговая проверка: стирание блокирует идентичности тем же циклом, что объединение (`lockIdentitiesOfCustomers` в `identity-locks.ts`), аренда хода — по `clock_timestamp()`. (7) Вне плана, найдено на сервере 2026-11-12: стирание клиента, которому бот отправлял фото отеля ссылкой, падало 500 (`23514`, `attachments_source_url_check`: `linked` ⇔ `source_url`) — стирание ставило `expired`, не очищая `source_url`; теперь очищает (пара правки `customer-erasure.ts` и тест «expires a photo of a hotel sent by its link» в шаге 4 задачи API). Очистка по сроку (`attachment-retention.ts`) берёт только `stored` — там упущения нет. `expired` с `source_url` ограничение не допускает, поэтому условие `where` не менялось.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build && bash scripts/e2e-smoke.sh` — зелёный, `check-files.mjs` — 0 расхождений, рост основного файла ≤ 1 000 байт `gzip -9`.

## Global Constraints

1. Файлы `apps/api/src/ai/**`, `apps/api/src/channels/message-sender.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/conversations/conversations-store.ts` не меняются.
2. В журнал, `customer_merges` и события — только id, числа и коды.
3. Действие необратимо: ни одна запись не удаляется каскадом молча; отказ решается до первой записи; всё в одной транзакции.
4. Ни одна заявка не отменяется и не меняет статус.
5. Основной файл сборки растёт не больше чем на 1 000 байт `gzip -9`; окно — отдельный ленивый файл.
6. Миграция только добавляет.

## Review Focus

1. **Таблица ссылок** и тест `pg_constraint`: ни один каскад не сработал по живой строке.
2. **Порядок блокировок** (задача 3): сценарии с настоящим ожиданием; записи клиентов, затем идентичности обоих, перечитанные до последней; отказ `busy` при идущем ходе AI.
3. **Две открытые сделки** (задачи 2 и 3): порядок «заявки → закрытие → смена клиента», выживает дальше по стадиям, при равенстве старшая, ни одна заявка не отменена.
4. **Откат**: сбой в середине не оставляет следа ни в одной таблице.
5. **Повтор и близнец**: второй запрос ничего не меняет.
6. **`lockDeal`**: 404 по живой сделке не появляется, стёртый и отсутствующий случаи прежние.
7. **Окно**: слово, тексты, отказы, ленивость; кнопка и маршруты только у `admin`.
8. **Личные данные**: журнал, `customer_merges`, заметка о потерянных значениях (её удаляет стирание), файл картинки.

---
### Task 1: Контракт, таблица следа

**Files:**
- Create: `packages/contracts/src/customer-merge.ts`, `packages/contracts/src/customer-merge.spec.ts`, `apps/api/drizzle/0048_customer_merges.sql`, `apps/api/drizzle/meta/0048_snapshot.json` (drizzle-kit)
- Modify: `packages/contracts/src/index.ts`, `packages/contracts/src/deals.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit), тесты со списками таблиц и числом миграций

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `256b612`, `apps/api/drizzle/0047_hotel_text.sql`. Настоящий вывод: `256b612`, `apps/api/drizzle/0047_hotel_text.sql`.

- [ ] **Step 2: Написать падающий тест**

Создайте `packages/contracts/src/customer-merge.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_MERGE_REFUSALS,
  CUSTOMER_MERGE_WORD,
  CustomerMergeCandidatesQuerySchema,
  CustomerMergeErrorCode,
  CustomerMergePreviewQuerySchema,
  CustomerMergeRequestSchema,
} from './customer-merge.js';

const ID = '01923D4E-0000-7000-8000-000000000000';

describe('the merge of two customers', () => {
  it('takes the word in any case, with spaces around it, and an id in lower case', () => {
    expect(
      CustomerMergeRequestSchema.parse({
        otherId: ID,
        confirm: `  ${CUSTOMER_MERGE_WORD.toUpperCase()} `,
      }),
    ).toEqual({ otherId: ID.toLowerCase(), confirm: `  ${CUSTOMER_MERGE_WORD.toUpperCase()} ` });
  });

  it('refuses another word and an id that is not one', () => {
    expect(CustomerMergeRequestSchema.safeParse({ otherId: ID, confirm: 'да' }).success).toBe(
      false,
    );
    expect(
      CustomerMergeRequestSchema.safeParse({ otherId: 'x', confirm: CUSTOMER_MERGE_WORD }).success,
    ).toBe(false);
  });

  it('asks for at least two characters of a search, and no NUL', () => {
    expect(CustomerMergeCandidatesQuerySchema.safeParse({ q: ' а ' }).success).toBe(false);
    expect(CustomerMergeCandidatesQuerySchema.safeParse({ q: 'а\0б' }).success).toBe(false);
    expect(CustomerMergeCandidatesQuerySchema.parse({ q: ' Айгуль ' })).toEqual({ q: 'Айгуль' });
  });

  it('wants the id of the other customer in the preview', () => {
    expect(CustomerMergePreviewQuerySchema.safeParse({}).success).toBe(false);
  });

  it('has a code for every refusal', () => {
    for (const refusal of CUSTOMER_MERGE_REFUSALS) {
      expect(CustomerMergeErrorCode[refusal]).toMatch(/^CUSTOMER_MERGE_[A-Z]+$/);
    }
  });
});
```

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm vitest run packages/contracts/src/customer-merge.spec.ts`

Expected: FAIL — нет файла `./customer-merge.js`. Настоящий вывод: ``Error: Cannot find module './customer-merge.js'`, `Test Files  1 failed (1)`, `Tests  no tests``.

- [ ] **Step 4: Написать контракт**

Создайте `packages/contracts/src/customer-merge.ts`:

```ts
import * as z from 'zod';
import { CONVERSATION_CHANNELS } from './conversations.js';
import { DEAL_ALL_STAGES, DEALS_SEARCH_MAX, DealCustomerSchema } from './deals.js';

/*
 * The merge of two records of one person (stage 8, part 9; the spec of the CRM, section 11.3). It
 * cannot be undone: the panel says what will happen and the word below is asked for by the server
 * too. Nothing here goes to the log.
 */

/** The word that confirms a merge. */
export const CUSTOMER_MERGE_WORD = 'объединить';

/** How many customers the search of the merge offers. */
export const CUSTOMER_MERGE_CANDIDATES = 10;

/** Body of `POST /api/customers/:id/merge`: `:id` stays, `otherId` goes. */
export const CustomerMergeRequestSchema = z.object({
  otherId: z.uuid().transform((id) => id.toLowerCase()),
  confirm: z.string().refine((typed) => typed.trim().toLowerCase() === CUSTOMER_MERGE_WORD, {
    message: `Type «${CUSTOMER_MERGE_WORD}» to confirm`,
  }),
});
export type CustomerMergeRequest = z.infer<typeof CustomerMergeRequestSchema>;

/** Response of the merge. A repeat answers the customer that stayed, with `alreadyMerged`. */
export const CustomerMergeResponseSchema = z.object({
  customerId: z.uuid(),
  alreadyMerged: z.boolean(),
});
export type CustomerMergeResponse = z.infer<typeof CustomerMergeResponseSchema>;

/**
 * Why two customers are not merged: the same record, an erased one, a channel both have, two
 * different numbers, more tags together than a customer can have, a turn of the AI under way on a
 * conversation of the record that goes.
 */
export const CUSTOMER_MERGE_REFUSALS = [
  'same',
  'erased',
  'channel',
  'phone',
  'tags',
  'busy',
] as const;
export type CustomerMergeRefusal = (typeof CUSTOMER_MERGE_REFUSALS)[number];

/** By the refusal: 400 for `same`, 409 for the rest. */
export const CustomerMergeErrorCode = {
  same: 'CUSTOMER_MERGE_SAME',
  erased: 'CUSTOMER_MERGE_ERASED',
  channel: 'CUSTOMER_MERGE_CHANNEL',
  phone: 'CUSTOMER_MERGE_PHONE',
  tags: 'CUSTOMER_MERGE_TAGS',
  busy: 'CUSTOMER_MERGE_BUSY',
} as const satisfies Record<CustomerMergeRefusal, string>;

/** Query of `GET /api/customers/:id/merge-preview`. */
export const CustomerMergePreviewQuerySchema = z.object({
  otherId: z.uuid().transform((id) => id.toLowerCase()),
});
export type CustomerMergePreviewQuery = z.infer<typeof CustomerMergePreviewQuerySchema>;

/** One of the two customers as the window of the merge shows them. */
const MergePartySchema = z.object({
  customer: DealCustomerSchema,
  channels: z.array(z.enum(CONVERSATION_CHANNELS)),
  conversations: z.number().int(),
  leads: z.number().int(),
  deals: z.number().int(),
  notes: z.number().int(),
  tags: z.number().int(),
});

/** Which deal stays when both customers have an open one. */
const MergeOpenDealsSchema = z.object({
  keptId: z.uuid(),
  keptStage: z.enum(DEAL_ALL_STAGES),
  closedId: z.uuid(),
  closedStage: z.enum(DEAL_ALL_STAGES),
});

/** Response of the preview: what the merge would do now. */
export const CustomerMergePreviewSchema = z.object({
  survivor: MergePartySchema,
  other: MergePartySchema,
  refusal: z.enum(CUSTOMER_MERGE_REFUSALS).nullable(),
  tagsAfter: z.number().int(),
  openDeals: MergeOpenDealsSchema.nullable(),
});
export type CustomerMergePreview = z.infer<typeof CustomerMergePreviewSchema>;

/** Query of `GET /api/customers/:id/merge-candidates`: part of a name or of a number. */
export const CustomerMergeCandidatesQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2)
    .max(DEALS_SEARCH_MAX)
    .refine((text) => !text.includes('\0'), { message: 'NUL is not allowed' }),
});
export type CustomerMergeCandidatesQuery = z.infer<typeof CustomerMergeCandidatesQuerySchema>;

/** Response of the search: never the erased, never the customer itself. */
export const CustomerMergeCandidatesSchema = z.object({
  items: z.array(
    z.object({
      customer: DealCustomerSchema,
      channels: z.array(z.enum(CONVERSATION_CHANNELS)),
    }),
  ),
});
export type CustomerMergeCandidates = z.infer<typeof CustomerMergeCandidatesSchema>;
```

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

edit('packages/contracts/src/index.ts', [
    ("export * from './customer-erase.js';\n",
     "export * from './customer-erase.js';\nexport * from './customer-merge.js';\n"),
])
edit('packages/contracts/src/deals.ts', [
    ("  /** 403: only its author or an administrator deletes a note. */\n  noteForbidden: 'DEAL_NOTE_FORBIDDEN',\n",
     "  /** 403: only its author or an administrator deletes a note. */\n  noteForbidden: 'DEAL_NOTE_FORBIDDEN',\n"
     "  /** 409: `reopen` of a deal closed by a merge of its customers: its leads went to the other. */\n  merged: 'DEAL_MERGED',\n"),
])
edit('apps/api/src/db/schema.ts', [
    ("/** A manager's saved filters of the deals. Never the search text: it may hold a name or a number. */\n",
     "/**\n"
     " * What a merge of two customers left (stage 8, part 9): the record that went, the one that stayed,\n"
     " * who did it, how many rows moved. Ids and numbers only. The two ids have no foreign key: the row\n"
     " * of the first is gone, and the second may go in a merge after this one.\n"
     " */\n"
     "export const customerMerges = pgTable('customer_merges', {\n"
     "  mergedCustomerId: uuid('merged_customer_id').primaryKey(),\n"
     "  intoCustomerId: uuid('into_customer_id').notNull(),\n"
     "  managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),\n"
     "  counts: jsonb('counts').$type<Record<string, number>>().notNull(),\n"
     "  createdAt: createdAt(),\n"
     "});\n\n"
     "/** A manager's saved filters of the deals. Never the search text: it may hold a name or a number. */\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 5: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --name customer_merges`

Expected: код 0, файл `drizzle/0048_customer_merges.sql`; `0048_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

- [ ] **Step 6: Написать миграцию**

Замените содержимое `apps/api/drizzle/0048_customer_merges.sql`:

```sql
-- drizzle-kit (`db:generate --name customer_merges`) by schema.ts, then made safe to run again by
-- hand (stage 8, part 9). What a merge of two customers left: ids and numbers, no name, no number.
-- A table of its own, used by nothing old: the image before this one runs over it unchanged.
CREATE TABLE IF NOT EXISTS "customer_merges" (
	"merged_customer_id" uuid PRIMARY KEY NOT NULL,
	"into_customer_id" uuid NOT NULL,
	"manager_id" uuid,
	"counts" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "customer_merges" DROP CONSTRAINT IF EXISTS "customer_merges_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "customer_merges" ADD CONSTRAINT "customer_merges_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;
```

- [ ] **Step 7: Поправить тесты со списками таблиц и числом миграций**

```bash
python3 - <<'PY'
import re
from pathlib import Path

for path in ['apps/api/test/migrate.int-spec.ts', 'apps/api/test/database.int-spec.ts']:
    file = Path(path)
    text = file.read_text()
    old = "      'customer_identities',\n      'customer_notes',\n"
    if text.count(old) != 1:
        raise SystemExit(f'{path}: no single list of tables')
    file.write_text(text.replace(old, "      'customer_identities',\n      'customer_merges',\n      'customer_notes',\n"))

file = Path('apps/api/test/migrate.int-spec.ts')
text = file.read_text()
text, applied = re.subn(r'applied: 48\b', 'applied: 49', text)
text, counted = re.subn(r"count: '48'", "count: '49'", text)
if applied != 2 or counted != 3:
    raise SystemExit(f'migrate.int-spec: {applied} applied, {counted} counted')
file.write_text(text)

file = Path('apps/api/test/deals-transfer.int-spec.ts')
text = file.read_text()
old = "    // 0046 and what came after it (stage 6, part 5l: 0047).\n    expect(await runMigrations(url)).toEqual({ applied: 2 });\n"
if text.count(old) != 1:
    raise SystemExit('deals-transfer: no single place')
file.write_text(text.replace(old, "    // 0046 and what came after it (stage 6, part 5l: 0047; stage 8, part 9: 0048).\n    expect(await runMigrations(url)).toEqual({ applied: 3 });\n"))

file = Path('apps/api/test/hotel-tables.int-spec.ts')
text = file.read_text()
old = "    const reopened = await reopenMigrationsFrom(client, '0040_hotels');\n    expect(reopened).toBe(8);\n"
if text.count(old) != 1:
    raise SystemExit('hotel-tables: no single place')
file.write_text(text.replace(old, "    const reopened = await reopenMigrationsFrom(client, '0040_hotels');\n    expect(reopened).toBe(9);\n"))
text = file.read_text()
old = "    expect(again).toEqual({ applied: 8 });\n"
if text.count(old) != 1:
    raise SystemExit('hotel-tables: no single place for the second count')
file.write_text(text.replace(old, "    expect(again).toEqual({ applied: 9 });\n"))

file = Path('apps/api/test/schema.int-spec.ts')
text = file.read_text()
old = "      'customer_identities_pkey',\n"
if text.count(old) != 1:
    raise SystemExit('schema: no single place')
file.write_text(text.replace(old, "      'customer_identities_pkey',\n      'customer_merges_pkey',\n"))
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 8: Убедиться, что тесты проходят, схема совпадает с миграцией, типы**

Run: `pnpm vitest run packages/contracts/src/customer-merge.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/schema.int-spec.ts && pnpm --filter @amin/api db:generate --name check && pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: тесты проходят; `No schema changes, nothing to migrate`; типы без ошибок. Настоящий вывод: ``Test Files  4 passed (4)`, `Tests  41 passed (41)`; `No schema changes, nothing to migrate 😴`; типы обоих пакетов — код 0`.

- [ ] **Step 9: Коммит**

```bash
git add packages/contracts apps/api
git commit -m "feat(crm): the contracts of a merge of customers and what a merge leaves

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Чистые правила объединения

**Files:**
- Create: `apps/api/src/customers/customer-merge-rules.ts`, `apps/api/src/customers/customer-merge-rules.spec.ts`

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/src/customers/customer-merge-rules.spec.ts`:

```ts
import { CUSTOMER_TAGS_MAX, type DealStage } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  keptDeal,
  mergedCustomerValues,
  mergeNoteText,
  mergeRefusal,
  type MergeProfile,
  type MergeSide,
  type OpenDealRank,
} from './customer-merge-rules.js';

const side = (overrides: Partial<MergeSide> = {}): MergeSide => ({
  id: 'a',
  erasedAt: null,
  phone: null,
  channels: [],
  tags: [],
  ...overrides,
});

const profile = (overrides: Partial<MergeProfile> = {}): MergeProfile => ({
  name: null,
  manualName: null,
  phone: null,
  language: null,
  consentAt: null,
  contactName: null,
  whatsappName: null,
  avatarKey: null,
  profileCheckedAt: null,
  source: null,
  sourceNote: null,
  ...overrides,
});

const TAGS = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}${index}`);

describe('why two customers are not merged', () => {
  const other = (overrides: Partial<MergeSide>) => side({ id: 'b', ...overrides });

  it('says nothing against two different people in different channels', () => {
    expect(
      mergeRefusal(side({ channels: ['whatsapp'] }), other({ channels: ['instagram'] })),
    ).toBeNull();
  });

  it('refuses one and the same record', () => {
    expect(mergeRefusal(side(), side())).toBe('same');
  });

  it('refuses an erased customer on either side', () => {
    expect(mergeRefusal(side({ erasedAt: new Date() }), other({}))).toBe('erased');
    expect(mergeRefusal(side(), other({ erasedAt: new Date() }))).toBe('erased');
  });

  it('refuses a channel both have', () => {
    expect(
      mergeRefusal(
        side({ channels: ['whatsapp', 'instagram'] }),
        other({ channels: ['instagram'] }),
      ),
    ).toBe('channel');
  });

  it('refuses two different numbers, and takes one number twice', () => {
    expect(mergeRefusal(side({ phone: '1' }), other({ phone: '2' }))).toBe('phone');
    expect(mergeRefusal(side({ phone: '1' }), other({ phone: '1' }))).toBeNull();
    expect(mergeRefusal(side({ phone: '1' }), other({}))).toBeNull();
  });

  it('counts the tags together, each once, against the limit', () => {
    expect(
      mergeRefusal(
        side({ tags: TAGS('a', CUSTOMER_TAGS_MAX) }),
        other({ tags: TAGS('a', CUSTOMER_TAGS_MAX) }),
      ),
    ).toBeNull();
    expect(mergeRefusal(side({ tags: TAGS('a', CUSTOMER_TAGS_MAX) }), other({ tags: ['z'] }))).toBe(
      'tags',
    );
  });
});

describe('which open deal stays', () => {
  const EARLY = new Date('2026-01-01T00:00:00Z');
  const LATE = new Date('2026-02-01T00:00:00Z');
  const deal = (id: string, stage: DealStage, createdAt: Date): OpenDealRank => ({
    id,
    stage,
    createdAt,
  });
  const a = deal('a', 'lead', LATE);

  it('keeps the one further along the stages, either way round', () => {
    const b = deal('b', 'booked', LATE);
    expect(keptDeal(a, b)).toBe(b);
    expect(keptDeal(b, a)).toBe(b);
  });

  it('keeps the older one on the same stage', () => {
    const b = deal('b', 'lead', EARLY);
    expect(keptDeal(a, b)).toBe(b);
    expect(keptDeal(b, a)).toBe(b);
  });

  it('decides by the id when the moments are the same too', () => {
    const b = deal('b', 'lead', LATE);
    expect(keptDeal(a, b)).toBe(a);
    expect(keptDeal(b, a)).toBe(a);
  });
});

describe('the record that stays', () => {
  it('fills what it does not have from the other', () => {
    expect(
      mergedCustomerValues(
        profile({ name: 'Instagram-имя' }),
        profile({
          name: 'WhatsApp-имя',
          manualName: 'Айгуль',
          phone: '996555123456',
          language: 'ky',
          contactName: 'Из книги',
          whatsappName: 'Push',
        }),
      ),
    ).toMatchObject({
      name: 'Instagram-имя',
      manualName: 'Айгуль',
      phone: '996555123456',
      language: 'ky',
      contactName: 'Из книги',
      whatsappName: 'Push',
    });
  });

  it('keeps what it has', () => {
    expect(
      mergedCustomerValues(
        profile({ manualName: 'Своё', language: 'ru', source: 'ad', sourceNote: 'Весна' }),
        profile({ manualName: 'Чужое', language: 'ky', source: 'other', sourceNote: 'Осень' }),
      ),
    ).toMatchObject({ manualName: 'Своё', language: 'ru', source: 'ad', sourceNote: 'Весна' });
  });

  it('takes the words about the source with the source, or when the source is the same', () => {
    expect(
      mergedCustomerValues(profile(), profile({ source: 'ad', sourceNote: 'Весна' })),
    ).toMatchObject({ source: 'ad', sourceNote: 'Весна' });
    expect(
      mergedCustomerValues(
        profile({ source: 'ad' }),
        profile({ source: 'ad', sourceNote: 'Весна' }),
      ),
    ).toMatchObject({ source: 'ad', sourceNote: 'Весна' });
    expect(
      mergedCustomerValues(
        profile({ source: 'ad' }),
        profile({ source: 'referral', sourceNote: 'Сестра' }),
      ),
    ).toMatchObject({ source: 'ad', sourceNote: null });
  });

  it('keeps the earlier consent, and either one alone', () => {
    const early = new Date('2026-01-01T00:00:00Z');
    const late = new Date('2026-02-01T00:00:00Z');
    const consentOf = (a: Date | null, b: Date | null) =>
      mergedCustomerValues(profile({ consentAt: a }), profile({ consentAt: b })).consentAt;
    expect(consentOf(late, early)).toEqual(early);
    expect(consentOf(early, late)).toEqual(early);
    expect(consentOf(null, late)).toEqual(late);
    expect(consentOf(late, null)).toEqual(late);
    expect(consentOf(null, null)).toBeNull();
  });

  it('asks for the picture again only when the other had one and this one has not', () => {
    const checked = new Date('2026-01-01T00:00:00Z');
    expect(
      mergedCustomerValues(
        profile({ profileCheckedAt: checked }),
        profile({ avatarKey: 'whatsapp/avatars/b' }),
      ),
    ).toMatchObject({ profileCheckedAt: null });
    expect(
      mergedCustomerValues(
        profile({ avatarKey: 'whatsapp/avatars/a', profileCheckedAt: checked }),
        profile({ avatarKey: 'whatsapp/avatars/b' }),
      ),
    ).toMatchObject({ profileCheckedAt: checked });
  });
});

describe('the note of what did not move', () => {
  const textOf = (survivor: MergeProfile, other: MergeProfile) =>
    mergeNoteText(survivor, other, mergedCustomerValues(survivor, other));

  it('is not written when nothing is left behind', () => {
    expect(textOf(profile({ name: 'А' }), profile({ name: 'А', phone: '1' }))).toBeNull();
    expect(
      textOf(profile(), profile({ manualName: 'Б', source: 'ad', sourceNote: 'В' })),
    ).toBeNull();
  });

  it('names the names, the source and the words that did not move', () => {
    expect(
      textOf(
        profile({ name: 'А', manualName: 'Б', source: 'ad', sourceNote: 'В' }),
        profile({ name: 'Г', manualName: 'Д', source: 'referral', sourceNote: 'Е' }),
      ),
    ).toBe(
      'При объединении с другой записью не перенесено: имя в панели — Д; имя клиента — Г; источник — Рекомендация; уточнение источника — Е.',
    );
  });

  it('stays within the limit of a note, however long the values are', () => {
    const long = 'я'.repeat(1_000);
    const text = textOf(
      profile({ name: 'А', manualName: 'Б', source: 'ad', sourceNote: 'В' }),
      profile({ name: long, manualName: long, source: 'ad', sourceNote: long }),
    );
    expect(text).not.toBeNull();
    expect(text!.length).toBeLessThanOrEqual(2_000);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/src/customers/customer-merge-rules.spec.ts`

Expected: FAIL — нет файла. Настоящий вывод: ``Test Files  1 failed (1)`, `Tests  no tests``.

- [ ] **Step 3: Написать правила**

Создайте `apps/api/src/customers/customer-merge-rules.ts`:

```ts
import {
  CUSTOMER_TAGS_MAX,
  type CustomerMergeRefusal,
  DEAL_STAGES,
  type DealStage,
} from '@amin/contracts';
import type { customers } from '../db/schema.js';

/*
 * What a merge of two customers decides (stage 8, part 9; the spec of the CRM, section 11.3), with
 * nothing but values: the preview and the transaction ask the same questions.
 */

/** A customer as the refusals need it. */
export interface MergeSide {
  id: string;
  erasedAt: Date | null;
  phone: string | null;
  /** Of the conversations and of the identities both. */
  channels: readonly string[];
  tags: readonly string[];
}

/** Why these two are not merged; null — they may be. Checked again under the locks. */
export function mergeRefusal(survivor: MergeSide, other: MergeSide): CustomerMergeRefusal | null {
  if (survivor.id === other.id) return 'same';
  if (survivor.erasedAt !== null || other.erasedAt !== null) return 'erased';
  if (survivor.channels.some((channel) => other.channels.includes(channel))) return 'channel';
  if (survivor.phone !== null && other.phone !== null && survivor.phone !== other.phone) {
    return 'phone';
  }
  if (new Set([...survivor.tags, ...other.tags]).size > CUSTOMER_TAGS_MAX) return 'tags';
  return null;
}

/** An open deal as the choice needs it. */
export interface OpenDealRank {
  id: string;
  stage: DealStage;
  createdAt: Date;
}

const rankOf = (stage: DealStage) => DEAL_STAGES.indexOf(stage as (typeof DEAL_STAGES)[number]);

/** The open deal that stays (section 11.3): further along the stages, then older, then by id. */
export function keptDeal<T extends OpenDealRank>(a: T, b: T): T {
  const rank = rankOf(a.stage) - rankOf(b.stage);
  if (rank !== 0) return rank > 0 ? a : b;
  const age = a.createdAt.getTime() - b.createdAt.getTime();
  if (age !== 0) return age < 0 ? a : b;
  return a.id < b.id ? a : b;
}

/** The fields of a record that a merge reads. */
export type MergeProfile = Pick<
  typeof customers.$inferSelect,
  | 'name'
  | 'manualName'
  | 'phone'
  | 'language'
  | 'consentAt'
  | 'contactName'
  | 'whatsappName'
  | 'avatarKey'
  | 'profileCheckedAt'
  | 'source'
  | 'sourceNote'
>;

/** What the record that stays is written with. The picture stays its own (the plan of part 9). */
export type MergedValues = Omit<MergeProfile, 'avatarKey'>;

function earlierOf(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b;
  if (b === null) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

/** The record that stays: what it has, then what the other has. */
export function mergedCustomerValues(survivor: MergeProfile, other: MergeProfile): MergedValues {
  const sameSource = survivor.source === null || survivor.source === other.source;
  return {
    name: survivor.name ?? other.name,
    manualName: survivor.manualName ?? other.manualName,
    phone: survivor.phone ?? other.phone,
    language: survivor.language ?? other.language,
    consentAt: earlierOf(survivor.consentAt, other.consentAt),
    contactName: survivor.contactName ?? other.contactName,
    whatsappName: survivor.whatsappName ?? other.whatsappName,
    // The other's picture is a file under its id: the job asks WhatsApp again for this customer.
    profileCheckedAt:
      survivor.avatarKey === null && other.avatarKey !== null ? null : survivor.profileCheckedAt,
    source: survivor.source ?? other.source,
    sourceNote: sameSource ? (survivor.sourceNote ?? other.sourceNote) : survivor.sourceNote,
  };
}

/** The same words as the panel's. */
const SOURCE_WORDS: Record<NonNullable<MergeProfile['source']>, string> = {
  ad: 'Реклама',
  referral: 'Рекомендация',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  repeat: 'Повторный',
  other: 'Другое',
};

/** Any value of a customer in the note: the note keeps within its own limit of 2 000. */
const NOTE_VALUE_MAX = 300;

const cut = (value: string) => value.slice(0, NOTE_VALUE_MAX);

/**
 * The note of what the merge did not move: a manager's name, a name, a source or its words the
 * other had and the record does not take. Null when nothing is left behind. An erasure removes it
 * with the other notes.
 */
export function mergeNoteText(
  survivor: MergeProfile,
  other: MergeProfile,
  merged: MergedValues,
): string | null {
  const left: string[] = [];
  const differs = (mine: string | null, theirs: string | null): theirs is string =>
    theirs !== null && mine !== theirs;
  if (differs(merged.manualName, other.manualName)) {
    left.push(`имя в панели — ${cut(other.manualName)}`);
  }
  if (differs(merged.name, other.name)) left.push(`имя клиента — ${cut(other.name)}`);
  if (other.source !== null && merged.source !== other.source) {
    left.push(`источник — ${SOURCE_WORDS[other.source]}`);
  }
  if (differs(merged.sourceNote, other.sourceNote)) {
    left.push(`уточнение источника — ${cut(other.sourceNote)}`);
  }
  return left.length === 0
    ? null
    : `При объединении с другой записью не перенесено: ${left.join('; ')}.`;
}
```

- [ ] **Step 4: Убедиться, что тесты проходят, типы**

Run: `pnpm vitest run apps/api/src/customers/customer-merge-rules.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: тесты проходят, типы без ошибок. Настоящий вывод: ``Test Files  1 passed (1)`, `Tests  17 passed (17)`, типы — код 0`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api
git commit -m "feat(api): what a merge of customers decides

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Маршруты объединения

**Files:**
- Create: `apps/api/src/customers/customer-merge.ts`, `apps/api/src/customers/customer-merge-reader.ts`, `apps/api/src/customers/merged-customers.ts`, `apps/api/src/customers/customer-merge.controller.ts`, `apps/api/test/customer-merge-api.int-spec.ts`, `apps/api/test/customer-merge-log.int-spec.ts`
- Modify: `apps/api/src/customers/customers-admin.module.ts`, `apps/api/src/customers/customers-reader.ts`, `apps/api/src/deals/deal-links.ts`, `apps/api/src/deals/deals-store.ts`, `apps/api/src/deals/deal-refusals.ts`, `apps/api/src/deals/deals-reader.ts`, `apps/api/src/conversations/customer-name.controller.ts`, `apps/api/src/conversations/customer-erasure.ts`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/customer-merge-api.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import {
  CUSTOMER_ERASE_WORD,
  CUSTOMER_MERGE_WORD,
  CUSTOMER_TAGS_MAX,
  CustomerCardSchema,
  CustomerErrorCode,
  CustomerMergeCandidatesSchema,
  CustomerMergeErrorCode,
  CustomerMergePreviewSchema,
  CustomerMergeResponseSchema,
  DealErrorCode,
} from '@amin/contracts';
import { asc, eq, inArray, isNull } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import {
  aiTurns,
  conversations,
  customerIdentities,
  customerMerges,
  customerNotes,
  customers,
  customerTags,
  deals,
  fileRemovals,
  leads,
  offers,
  settings,
} from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

const SOME_ID = '01923d4e-0000-7000-8000-000000000000';

type Person = { customerId: string; conversation: { id: string; customerId: string } };
type Named = Person & { externalId: string };

/** `POST /customers/:id/merge`, its preview and its search (stage 8, part 9). */
describe('the merge of two customers', () => {
  let world: DealWorld;
  let sweep: DealSweep;
  let serial = 0;
  let listener: pg.PoolClient;
  const received: Record<string, unknown>[] = [];

  /** An administrator's (the owner's decision of 2026-11-10), unless `as` says otherwise. */
  const merge = (id: string, otherId: string, as: SignedInManager | null = world.admin) =>
    world.call('POST', `/customers/${id}/merge`, {
      as,
      body: { otherId, confirm: CUSTOMER_MERGE_WORD },
    });
  /** The reads of the window, as an administrator. */
  const asAdmin = (path: string) => world.call('GET', path, { as: world.admin });
  const answerOf = (response: { json: () => unknown }) =>
    CustomerMergeResponseSchema.parse(response.json());
  const erase = (id: string) =>
    world.call('POST', `/customers/${id}/erase`, {
      as: world.admin,
      body: { confirm: CUSTOMER_ERASE_WORD },
    });

  const nextPhone = () => {
    serial += 1;
    return `99655500${String(serial).padStart(4, '0')}`;
  };
  const bare = async (): Promise<Person> => {
    const conversation = await world.fixtures.conversation({});
    return { customerId: conversation.customerId, conversation };
  };
  /** The customer's only conversation is of WhatsApp, under a number of their own. */
  const onWhatsapp = async <T extends Person>(person: T): Promise<T & Named> => {
    const phone = nextPhone();
    await world.db.update(customers).set({ phone }).where(eq(customers.id, person.customerId));
    await world.db.insert(customerIdentities).values({
      customerId: person.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: phone,
    });
    return { ...person, externalId: phone };
  };
  /** The customer's only conversation is of Instagram, as Zernio names it, with no number. */
  const onInstagram = async <T extends Person>(person: T): Promise<T & Named> => {
    const externalId = `zernio:${randomUUID()}`;
    await world.db
      .update(conversations)
      .set({ channel: 'instagram' })
      .where(eq(conversations.id, person.conversation.id));
    await world.db
      .update(customers)
      .set({ phone: null })
      .where(eq(customers.id, person.customerId));
    await world.db.insert(customerIdentities).values({
      customerId: person.customerId,
      channel: 'instagram',
      kind: 'instagram',
      externalId,
    });
    return { ...person, externalId };
  };
  const pair = async () => ({
    survivor: await onWhatsapp(await bare()),
    other: await onInstagram(await bare()),
  });
  const note = (customerId: string, text: string) =>
    world.db.insert(customerNotes).values({ customerId, text });
  const tag = (customerId: string, ...tags: string[]) =>
    world.db.insert(customerTags).values(tags.map((value) => ({ customerId, tag: value })));
  const customerRow = async (id: string) => {
    const [row] = await world.db.select().from(customers).where(eq(customers.id, id));
    return row;
  };
  const dealsOf = (customerId: string) =>
    world.db.select().from(deals).where(eq(deals.customerId, customerId)).orderBy(asc(deals.id));
  const tagsOf = async (customerId: string) =>
    (await world.db.select().from(customerTags).where(eq(customerTags.customerId, customerId)))
      .map((row) => row.tag)
      .sort();

  /** Every table the merge writes, in full: compared before and after a refusal or a failure. */
  const state = async () => {
    const out: Record<string, unknown[]> = {};
    for (const table of [
      'customers',
      'customer_identities',
      'customer_tags',
      'customer_notes',
      'customer_merges',
      'conversations',
      'leads',
      'lead_events',
      'deals',
      'deal_events',
      'file_removals',
    ]) {
      const { rows } = await world.pool.query(`SELECT * FROM ${table} ORDER BY 1, 2`);
      out[table] = rows;
    }
    return out;
  };
  const queriesWait = (count: number) =>
    vi.waitFor(
      async () => {
        const { rows } = await world.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        if (rows[0]!.n !== count) throw new Error(`${rows[0]!.n} queries wait`);
      },
      { timeout: 5_000, interval: 20 },
    );
  /** Runs `work` inside a transaction of its own, the way another process would hold its locks. */
  const inOwnTransaction = async <T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    const client = await world.pool.connect();
    try {
      await client.query('BEGIN');
      return await work(client);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;
    sweep = new DealSweep(world.db, world.pool, settingsStub({}), logger);
    listener = await world.pool.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  }, 60_000);

  afterAll(async () => {
    await listener.query('UNLISTEN *');
    listener.release();
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers, customer_merges, file_removals CASCADE');
    received.length = 0;
  });

  describe('access and the word', () => {
    it('is closed without a session', async () => {
      for (const [method, path] of [
        ['POST', `/customers/${SOME_ID}/merge`],
        ['GET', `/customers/${SOME_ID}/merge-preview?otherId=${SOME_ID}`],
        ['GET', `/customers/${SOME_ID}/merge-candidates?q=ab`],
      ] as const) {
        const body = method === 'GET' ? {} : { body: {} };
        expect((await world.call(method, path, { as: null, ...body })).statusCode).toBe(401);
      }
    });

    it('is an administrator’s alone: a manager gets 403 and nothing changes', async () => {
      const { survivor, other } = await pair();
      const before = await state();
      for (const [method, path] of [
        ['POST', `/customers/${survivor.customerId}/merge`],
        ['GET', `/customers/${survivor.customerId}/merge-preview?otherId=${other.customerId}`],
        ['GET', `/customers/${survivor.customerId}/merge-candidates?q=ab`],
      ] as const) {
        const body =
          method === 'GET'
            ? {}
            : { body: { otherId: other.customerId, confirm: CUSTOMER_MERGE_WORD } };
        expect((await world.call(method, path, { as: world.manager, ...body })).statusCode).toBe(
          403,
        );
      }
      expect(await state()).toEqual(before);
      expect((await merge(survivor.customerId, other.customerId, world.admin)).statusCode).toBe(
        200,
      );
    });

    it('needs the word', async () => {
      const { survivor, other } = await pair();
      const response = await world.call('POST', `/customers/${survivor.customerId}/merge`, {
        as: world.admin,
        body: { otherId: other.customerId, confirm: 'да' },
      });
      expect(response.statusCode).toBe(400);
      expect(await customerRow(other.customerId)).toBeDefined();
    });

    it('answers 404 for a customer not there, on either side', async () => {
      const { survivor } = await pair();
      for (const [id, otherId] of [
        [SOME_ID, survivor.customerId],
        [survivor.customerId, SOME_ID],
      ] as const) {
        const response = await merge(id, otherId);
        expect(response.statusCode).toBe(404);
        expect(world.codeOf(response)).toBe(CustomerErrorCode.notFound);
      }
    });
  });

  describe('what moves', () => {
    it('every reference to a customer is handled here', async () => {
      const { rows } = await world.pool.query<{ tbl: string; col: string }>(
        `SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
           FROM pg_constraint c
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
          WHERE c.contype = 'f' AND c.confrelid = 'customers'::regclass
          ORDER BY 1, 2`,
      );
      expect(rows).toEqual([
        { tbl: 'conversations', col: 'customer_id' },
        { tbl: 'customer_identities', col: 'customer_id' },
        { tbl: 'customer_notes', col: 'customer_id' },
        { tbl: 'customer_tags', col: 'customer_id' },
        { tbl: 'deals', col: 'customer_id' },
        { tbl: 'leads', col: 'customer_id' },
      ]);
    });

    it('moves the conversations, the leads, all the deals, the notes, the tags and the identities', async () => {
      const survivor = await onWhatsapp(await world.deal('returned', ['paid']));
      const other = await onInstagram(await world.deal('lead', ['new', 'in_progress']));
      await world.db.insert(deals).values({
        customerId: other.customerId,
        conversationId: other.conversation.id,
        stage: 'returned',
        factsSince: HOUR_AGO,
        closedAt: HOUR_AGO,
      });
      await note(survivor.customerId, 'Своя');
      await note(other.customerId, 'Чужая');
      await tag(survivor.customerId, 'общая', 'своя');
      await tag(other.customerId, 'общая', 'чужая');

      const response = await merge(survivor.customerId, other.customerId);

      expect(response.statusCode).toBe(200);
      expect(answerOf(response)).toEqual({
        customerId: survivor.customerId,
        alreadyMerged: false,
      });
      expect(await customerRow(other.customerId)).toBeUndefined();
      const chats = await world.db
        .select()
        .from(conversations)
        .where(eq(conversations.customerId, survivor.customerId));
      expect(chats.map((chat) => chat.id).sort()).toEqual(
        [survivor.conversation.id, other.conversation.id].sort(),
      );
      const leadRows = await world.db
        .select()
        .from(leads)
        .where(eq(leads.customerId, survivor.customerId));
      expect(leadRows).toHaveLength(3);
      expect(await dealsOf(survivor.customerId)).toHaveLength(3);
      const identities = await world.db
        .select()
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, survivor.customerId));
      expect(identities.map((row) => row.externalId).sort()).toEqual(
        [survivor.externalId, other.externalId].sort(),
      );
      const notes = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.customerId, survivor.customerId));
      expect(notes.map((row) => row.text).sort()).toEqual(['Своя', 'Чужая']);
      expect(await tagsOf(survivor.customerId)).toEqual(['общая', 'своя', 'чужая']);
      const [trace] = await world.db.select().from(customerMerges);
      expect(trace).toMatchObject({
        mergedCustomerId: other.customerId,
        intoCustomerId: survivor.customerId,
        managerId: world.admin.manager.id,
      });
      expect(trace!.counts).toMatchObject({ conversations: 1, leads: 2, deals: 2, notes: 1 });
    });

    it('leaves the rest of a customer with no number and fills the number from the other', async () => {
      const instagram = await onInstagram(await bare());
      const whatsapp = await onWhatsapp(await bare());
      const consent = new Date('2026-01-01T00:00:00Z');
      await world.db
        .update(customers)
        .set({ language: 'ky', consentAt: consent, manualName: 'Айгуль', source: 'ad' })
        .where(eq(customers.id, whatsapp.customerId));

      await merge(instagram.customerId, whatsapp.customerId);

      expect(await customerRow(instagram.customerId)).toMatchObject({
        phone: whatsapp.externalId,
        language: 'ky',
        consentAt: consent,
        manualName: 'Айгуль',
        source: 'ad',
      });
    });

    it('notes what did not move, in the name of the manager who merged', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ manualName: 'Своё' })
        .where(eq(customers.id, survivor.customerId));
      await world.db
        .update(customers)
        .set({ manualName: 'Чужое' })
        .where(eq(customers.id, other.customerId));

      await merge(survivor.customerId, other.customerId);

      const notes = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.customerId, survivor.customerId));
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({
        managerId: world.admin.manager.id,
        text: 'При объединении с другой записью не перенесено: имя в панели — Чужое.',
      });
    });

    it('asks for the picture again and leaves the file of the other behind', async () => {
      const { survivor, other } = await pair();
      const key = `whatsapp/avatars/${other.customerId}`;
      await world.db
        .update(customers)
        .set({ avatarKey: key, profileCheckedAt: HOUR_AGO })
        .where(eq(customers.id, other.customerId));
      await world.db
        .update(customers)
        .set({ profileCheckedAt: HOUR_AGO })
        .where(eq(customers.id, survivor.customerId));

      await merge(survivor.customerId, other.customerId);

      expect(await customerRow(survivor.customerId)).toMatchObject({
        avatarKey: null,
        profileCheckedAt: null,
      });
      // No storage in the tests: the key waits in the queue, as it would in the backup window.
      expect(
        await world.db
          .select({ key: fileRemovals.storageKey })
          .from(fileRemovals)
          .where(eq(fileRemovals.storageKey, key)),
      ).toEqual([{ key }]);
    });

    it('tells the panels of the conversations of the customer that stayed', async () => {
      const { survivor, other } = await pair();
      // A trigger keeps updated_at: the time before is the time of the row's last write.
      const updatedAtOf = async (id: string) => {
        const [row] = await world.db
          .select({ updatedAt: conversations.updatedAt })
          .from(conversations)
          .where(eq(conversations.id, id));
        return row!.updatedAt.getTime();
      };
      const before = await updatedAtOf(survivor.conversation.id);

      await merge(survivor.customerId, other.customerId);

      expect(await updatedAtOf(survivor.conversation.id)).toBeGreaterThan(before);
    });

    it('announces both customers, by id', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      await vi.waitFor(() => {
        const named = received
          .filter((event) => event['type'] === 'customer.updated')
          .map((event) => event['customerId']);
        expect(named).toEqual(expect.arrayContaining([survivor.customerId, other.customerId]));
      });
    });

    it('takes the reader of the merged record to the record that stayed', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);

      const response = await world.call('GET', `/customers/${other.customerId}`);

      expect(response.statusCode).toBe(200);
      expect(CustomerCardSchema.parse(response.json()).customer.id).toBe(survivor.customerId);
      const patched = await world.call('PATCH', `/customers/${other.customerId}`, {
        body: { tags: ['x'] },
      });
      expect(patched.statusCode).toBe(404);
    });
  });

  describe('what it refuses', () => {
    const refused = async (id: string, otherId: string, code: string, status = 409) => {
      const before = await state();
      const response = await merge(id, otherId);
      expect(response.statusCode).toBe(status);
      expect(world.codeOf(response)).toBe(code);
      expect(await state()).toEqual(before);
    };

    it('a customer merged with themselves', async () => {
      const { survivor } = await pair();
      await refused(survivor.customerId, survivor.customerId, CustomerMergeErrorCode.same, 400);
    });

    it('two customers of one channel', async () => {
      const first = await onWhatsapp(await world.deal('lead', ['new']));
      const second = await onWhatsapp(await world.deal('lead', ['new']));
      await refused(first.customerId, second.customerId, CustomerMergeErrorCode.channel);
    });

    it('a channel only the identities of the customer name', async () => {
      const whatsapp = await onWhatsapp(await bare());
      const [lonely] = await world.db.insert(customers).values({}).returning({ id: customers.id });
      await world.db.insert(customerIdentities).values({
        customerId: lonely!.id,
        channel: 'whatsapp',
        kind: 'lid',
        externalId: '123456',
      });
      await refused(whatsapp.customerId, lonely!.id, CustomerMergeErrorCode.channel);
    });

    it('an erased customer, on either side', async () => {
      const { survivor, other } = await pair();
      expect((await erase(other.customerId)).statusCode).toBe(200);
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.erased);
      await refused(other.customerId, survivor.customerId, CustomerMergeErrorCode.erased);
    });

    it('two different numbers', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ phone: nextPhone() })
        .where(eq(customers.id, other.customerId));
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.phone);
    });

    it('more tags together than a customer can have, and counts each once', async () => {
      const { survivor, other } = await pair();
      const shared = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, index) => `метка-${index}`);
      await tag(survivor.customerId, ...shared);
      await tag(other.customerId, ...shared, 'лишняя');
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.tags);

      await world.db.delete(customerTags).where(eq(customerTags.tag, 'лишняя'));
      expect((await merge(survivor.customerId, other.customerId)).statusCode).toBe(200);
      expect(await tagsOf(survivor.customerId)).toHaveLength(CUSTOMER_TAGS_MAX);
    });

    it('while a turn of the AI is under way on a conversation of the record that goes', async () => {
      const { survivor, other } = await pair();
      await world.db.insert(aiTurns).values({
        conversationId: other.conversation.id,
        leaseUntil: new Date(Date.now() + 60_000),
      });
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.busy);
    });

    it('not for a turn whose lease ran out', async () => {
      const { survivor, other } = await pair();
      await world.db.insert(aiTurns).values({
        conversationId: other.conversation.id,
        leaseUntil: HOUR_AGO,
      });
      expect((await merge(survivor.customerId, other.customerId)).statusCode).toBe(200);
    });
  });

  describe('two open deals', () => {
    const open = async (
      survivorStage: Parameters<DealWorld['deal']>[0],
      survivorLeads: Parameters<DealWorld['deal']>[1],
      otherStage: Parameters<DealWorld['deal']>[0],
      otherLeads: Parameters<DealWorld['deal']>[1],
      survivorValues: Parameters<DealWorld['deal']>[2] = {},
      otherValues: Parameters<DealWorld['deal']>[2] = {},
    ) => ({
      survivor: await onWhatsapp(await world.deal(survivorStage, survivorLeads, survivorValues)),
      other: await onInstagram(await world.deal(otherStage, otherLeads, otherValues)),
    });

    it('keeps the deal further along the stages, even the other customer’s', async () => {
      const { survivor, other } = await open('lead', ['new', 'in_progress'], 'booked', ['booked']);

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(other.id)).toMatchObject({
        customerId: survivor.customerId,
        stage: 'booked',
        lostReason: null,
      });
      expect(await world.row(survivor.id)).toMatchObject({
        customerId: survivor.customerId,
        stage: 'lost',
        lostReason: 'merged',
        lostFromStage: 'lead',
      });
      expect((await world.row(survivor.id)).closedAt).not.toBeNull();
    });

    it('keeps the older one on the same stage', async () => {
      const older = new Date(HOUR_AGO.getTime() - 86_400_000);
      const { survivor, other } = await open('lead', [], 'lead', [], {}, { createdAt: older });

      await merge(survivor.customerId, other.customerId);

      expect((await world.row(other.id)).stage).toBe('lead');
      expect((await world.row(survivor.id)).stage).toBe('lost');
    });

    it('moves the leads of the deal that closes first, and cancels none', async () => {
      const { survivor, other } = await open('booked', ['booked'], 'lead', ['new', 'in_progress']);
      const statuses = await Promise.all(
        other.leadIds.map(async (id) => (await world.lead(id)).status),
      );

      await merge(survivor.customerId, other.customerId);

      expect((await world.row(other.id)).lostReason).toBe('merged');
      for (const [index, id] of other.leadIds.entries()) {
        expect(await world.lead(id)).toMatchObject({
          dealId: survivor.id,
          customerId: survivor.customerId,
          status: statuses[index],
        });
        expect(await world.leadEvents(id)).toEqual([]);
      }
    });

    it('writes the closing and the merge in the history, with the manager', async () => {
      const { survivor, other } = await open('booked', [], 'lead', []);

      await merge(survivor.customerId, other.customerId);

      expect(await world.events(other.id)).toEqual([
        expect.objectContaining({
          kind: 'lost',
          actor: 'manager',
          managerId: world.admin.manager.id,
          fromStage: 'lead',
          toStage: 'lost',
          comment: null,
        }),
      ]);
      expect(await world.events(survivor.id)).toEqual([
        expect.objectContaining({
          kind: 'comment',
          actor: 'manager',
          comment: 'Объединены две записи клиента',
        }),
      ]);
    });

    it('recalculates the main lead, the sum and the dates: a paid lead that came over is main', async () => {
      const { survivor, other } = await open('booked', ['booked'], 'lead', ['paid']);
      const paid = other.leadIds[0]!;
      const [offer] = await world.db
        .select({ checkIn: offers.checkIn, price: leads.priceAtRecheck, currency: leads.currency })
        .from(leads)
        .innerJoin(offers, eq(offers.id, leads.offerId))
        .where(eq(leads.id, paid));

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(survivor.id)).toMatchObject({
        amount: offer!.price,
        currency: offer!.currency,
        tripFrom: offer!.checkIn,
      });
    });

    it('leaves a sum a manager wrote', async () => {
      const { survivor, other } = await open('booked', ['booked'], 'lead', ['paid'], {
        detailsByManager: true,
        amount: 5,
        currency: 'USD',
      });

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(survivor.id)).toMatchObject({ amount: 5, currency: 'USD' });
    });

    it('takes the holder and the term of payment of the deal that closes, when empty', async () => {
      const { survivor, other } = await open(
        'booked',
        [],
        'booked',
        [],
        { createdAt: new Date(HOUR_AGO.getTime() - 86_400_000) },
        { assignedManagerId: world.manager.manager.id, paymentDueOn: '2026-12-01' },
      );

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(survivor.id)).toMatchObject({
        assignedManagerId: world.manager.manager.id,
        paymentDueOn: '2026-12-01',
      });
    });

    it('leaves the deal for the job to read again', async () => {
      const { survivor, other } = await open('booked', [], 'lead', [], { syncedAt: HOUR_AGO });

      await merge(survivor.customerId, other.customerId);

      expect((await world.row(survivor.id)).syncedAt).toBeNull();
    });

    it('refuses to bring the closed deal back', async () => {
      const { survivor, other } = await open('booked', [], 'lead', []);
      await merge(survivor.customerId, other.customerId);

      const response = await world.call('POST', `/deals/${other.id}/reopen`, {
        body: { stage: 'lead' },
      });

      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.merged);
    });
  });

  describe('all or nothing', () => {
    it('leaves no trace when a step in the middle fails', async () => {
      const survivor = await onWhatsapp(await world.deal('booked', ['booked']));
      const other = await onInstagram(await world.deal('lead', ['new']));
      await tag(other.customerId, 'метка');
      await note(other.customerId, 'Заметка');
      await world.pool.query(
        `CREATE FUNCTION merge_fails() RETURNS trigger LANGUAGE plpgsql AS
           $$ BEGIN RAISE EXCEPTION 'a failure in the middle'; END $$;
         CREATE TRIGGER merge_fails BEFORE DELETE ON customers
           FOR EACH ROW EXECUTE FUNCTION merge_fails();`,
      );
      try {
        const before = await state();
        const response = await merge(survivor.customerId, other.customerId);
        expect(response.statusCode).toBe(500);
        expect(await state()).toEqual(before);
      } finally {
        await world.pool.query(
          'DROP TRIGGER merge_fails ON customers; DROP FUNCTION merge_fails();',
        );
      }
    });
  });

  describe('a repeat', () => {
    it('changes nothing and says it was done', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      const before = await state();

      const response = await merge(survivor.customerId, other.customerId);

      expect(response.statusCode).toBe(200);
      expect(answerOf(response)).toEqual({ customerId: survivor.customerId, alreadyMerged: true });
      expect(await state()).toEqual(before);
    });

    it('two at once make one merge', async () => {
      const { survivor, other } = await pair();

      const answers = await Promise.all([
        merge(survivor.customerId, other.customerId),
        merge(survivor.customerId, other.customerId),
      ]);

      expect(answers.map((answer) => answer.statusCode)).toEqual([200, 200]);
      expect(answers.map((answer) => answerOf(answer).alreadyMerged).sort()).toEqual([false, true]);
      expect(await world.db.select().from(customerMerges)).toHaveLength(1);
    });

    it('merges that cross, at once: one record each, no orphans, one open deal a customer', async () => {
      const withIdentities = async () => ({
        a: await onWhatsapp(await world.deal('lead', ['new'])),
        b: await onInstagram(await world.deal('booked', ['booked'])),
      });
      const without = async () => {
        const a = await world.deal('lead', ['new']);
        const b = await world.deal('booked', ['booked']);
        await world.db
          .update(conversations)
          .set({ channel: 'instagram' })
          .where(eq(conversations.id, b.conversation.id));
        return { a, b };
      };
      for (const make of [withIdentities, without]) {
        for (let round = 0; round < 4; round += 1) {
          await world.pool.query('TRUNCATE customers, customer_merges, file_removals CASCADE');
          const { a, b } = await make();
          const [c] = await world.db.insert(customers).values({}).returning({ id: customers.id });
          await note(c!.id, 'Заметка');
          const answers = await Promise.all(
            round % 2 === 0
              ? [merge(a.customerId, b.customerId), merge(b.customerId, c!.id)]
              : [merge(a.customerId, b.customerId), merge(b.customerId, a.customerId)],
          );
          const codes = answers.map((answer) => answer.statusCode);
          expect(codes.every((code) => code === 200 || code === 404)).toBe(true);
          expect(codes).toContain(200);
          const left = await world.db.select({ id: customers.id }).from(customers);
          const ids = new Set(left.map((row) => row.id));
          for (const table of [conversations, deals, leads, customerNotes, customerIdentities]) {
            const rows = await world.db.select({ customerId: table.customerId }).from(table);
            for (const row of rows) expect(ids.has(row.customerId)).toBe(true);
          }
          expect(await world.db.select().from(conversations)).toHaveLength(2);
          expect(await world.db.select().from(customerNotes)).toHaveLength(1);
          const open = await world.db
            .select({ customerId: deals.customerId })
            .from(deals)
            .where(isNull(deals.closedAt));
          expect(new Set(open.map((row) => row.customerId)).size).toBe(open.length);
        }
      }
    }, 60_000);

    it('follows the record through a later merge', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      const [last] = await world.db.insert(customers).values({}).returning({ id: customers.id });
      await merge(last!.id, survivor.customerId);

      const response = await merge(survivor.customerId, other.customerId);

      expect(answerOf(response)).toEqual({ customerId: last!.id, alreadyMerged: true });
      const card = await world.call('GET', `/customers/${other.customerId}`);
      expect(CustomerCardSchema.parse(card.json()).customer.id).toBe(last!.id);
    });
  });

  describe('the order of the locks', () => {
    it('does not deadlock with a reply of the AI: its conversation locked, then the customer written', async () => {
      const { survivor, other } = await pair();
      await inOwnTransaction(async (turn) => {
        await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
          other.conversation.id,
        ]);
        const done = merge(survivor.customerId, other.customerId);
        await world.oneQueryWaits();
        await turn.query('UPDATE customers SET language = $1 WHERE id = $2', [
          'ru',
          other.customerId,
        ]);
        await turn.query('COMMIT');
        expect((await done).statusCode).toBe(200);
      });
      expect((await customerRow(survivor.customerId))?.language).toBe('ru');
    });

    it('does not deadlock with the job: its customer held, then a reference to the conversation', async () => {
      const { survivor, other } = await pair();
      await inOwnTransaction(async (job) => {
        await job.query('SELECT 1 FROM customers WHERE id = $1 FOR KEY SHARE', [other.customerId]);
        const done = merge(survivor.customerId, other.customerId);
        await world.oneQueryWaits();
        // What a change of the deal's conversation takes through its foreign key: must not wait.
        await job.query('SELECT 1 FROM conversations WHERE id = $1 FOR KEY SHARE', [
          other.conversation.id,
        ]);
        await job.query('COMMIT');
        expect((await done).statusCode).toBe(200);
      });
    });

    it('holds a message that arrives meanwhile: it lands in the same conversation, of the customer that stayed', async () => {
      // The customer that goes has the number: a message of WhatsApp the allow-list admits.
      const survivor = await onInstagram(await bare());
      const other = await onWhatsapp(await bare());
      await world.db
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [other.externalId] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [other.externalId] } });
      const store = world.app.get(ConversationsStore, { strict: false });
      const externalId = `merge-${randomUUID()}`;
      try {
        await inOwnTransaction(async (turn) => {
          await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
            other.conversation.id,
          ]);
          const done = merge(survivor.customerId, other.customerId);
          await world.oneQueryWaits();
          const stored = store.recordInbound({
            channel: 'whatsapp',
            identities: [{ kind: 'phone', externalId: other.externalId }],
            externalId,
            type: 'text',
            text: 'Привет',
            occurredAt: new Date(),
          });
          await queriesWait(2);
          await turn.query('COMMIT');
          expect((await done).statusCode).toBe(200);
          expect(await stored).toMatchObject({
            customerId: survivor.customerId,
            conversationId: other.conversation.id,
          });
        });
      } finally {
        await world.db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
      }
      expect(await world.db.select({ id: customers.id }).from(customers)).toHaveLength(1);
    });

    it('with an erasure of the customer that goes: one after the other, and nothing is lost', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { survivor, other } = await pair();
        const [merged, erased] = await Promise.all([
          merge(survivor.customerId, other.customerId),
          erase(other.customerId),
        ]);
        // Either the merge came first (the record is gone) or the erasure did (a refusal).
        expect([
          [200, 404],
          [409, 200],
        ]).toContainEqual([merged.statusCode, erased.statusCode]);
      }
    }, 30_000);

    it('with an erasure of the customer that stays: everything moved is erased', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { survivor, other } = await pair();
        await note(other.customerId, 'Заметка');
        const [merged, erased] = await Promise.all([
          merge(survivor.customerId, other.customerId),
          erase(survivor.customerId),
        ]);
        expect(erased.statusCode).toBe(200);
        expect([200, 409]).toContain(merged.statusCode);
        if (merged.statusCode === 200) {
          expect(
            await world.db
              .select()
              .from(customerNotes)
              .where(eq(customerNotes.customerId, survivor.customerId)),
          ).toEqual([]);
          expect(
            await world.db
              .select()
              .from(customerIdentities)
              .where(eq(customerIdentities.customerId, survivor.customerId)),
          ).toEqual([]);
        }
      }
    }, 30_000);

    it('with an erasure of a customer without identities: the erasure first, then the merge', async () => {
      const survivor = await bare();
      const other = await bare();
      await world.db
        .update(conversations)
        .set({ channel: 'instagram' })
        .where(eq(conversations.id, other.conversation.id));
      await inOwnTransaction(async (erasure) => {
        // The order of the erasure: the record, the customer, then the conversations.
        await erasure.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
          `customer:${other.customerId}`,
        ]);
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [other.customerId]);
        const done = merge(survivor.customerId, other.customerId);
        await world.oneQueryWaits();
        await erasure.query('SELECT 1 FROM conversations WHERE customer_id = $1 FOR UPDATE', [
          other.customerId,
        ]);
        await erasure.query('COMMIT');
        expect((await done).statusCode).toBe(200);
      });
    });

    it('a change of a deal that waited for the merge goes on, on the customer that stayed', async () => {
      const survivor = await onWhatsapp(await bare());
      const other = await onInstagram(await world.deal('lead'));
      await inOwnTransaction(async (mergeLike) => {
        await mergeLike.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [
          other.customerId,
        ]);
        const change = world.call('PATCH', `/deals/${other.id}`, { body: { stage: 'booked' } });
        await world.oneQueryWaits();
        for (const statement of [
          'UPDATE conversations SET customer_id = $1 WHERE customer_id = $2',
          'UPDATE deals SET customer_id = $1 WHERE customer_id = $2',
        ]) {
          await mergeLike.query(statement, [survivor.customerId, other.customerId]);
        }
        await mergeLike.query('DELETE FROM customers WHERE id = $1', [other.customerId]);
        await mergeLike.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      });
      expect(await world.row(other.id)).toMatchObject({
        customerId: survivor.customerId,
        stage: 'booked',
      });
    });

    it('a new deal that waited for the merge opens on the customer that stayed', async () => {
      const survivor = await onWhatsapp(await bare());
      const other = await onInstagram(await bare());
      await inOwnTransaction(async (mergeLike) => {
        await mergeLike.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [
          other.customerId,
        ]);
        const opened = world.call('POST', '/deals', {
          body: { conversationId: other.conversation.id },
        });
        await world.oneQueryWaits();
        await mergeLike.query('UPDATE conversations SET customer_id = $1 WHERE customer_id = $2', [
          survivor.customerId,
          other.customerId,
        ]);
        await mergeLike.query('DELETE FROM customers WHERE id = $1', [other.customerId]);
        await mergeLike.query('COMMIT');
        expect((await opened).statusCode).toBe(201);
      });
      expect(await dealsOf(survivor.customerId)).toHaveLength(1);
    });

    it('naming a customer does not hold them while the conversations wait', async () => {
      const { other } = await pair();
      await inOwnTransaction(async (locked) => {
        await locked.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
          other.conversation.id,
        ]);
        const named = world.call('PUT', `/customers/${other.customerId}/name`, {
          body: { name: 'Айгуль' },
        });
        await world.oneQueryWaits();
        expect((await customerRow(other.customerId))?.manualName).toBe('Айгуль');
        await locked.query('COMMIT');
        expect((await named).statusCode).toBe(200);
      });
    });
  });

  describe('after the merge, the work goes on', () => {
    it('a reply finds the identities of its conversation under the customer that stayed', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);

      // What outgoing-messages.ts and message-sender.ts read under the lock of the conversation.
      const [conversation] = await world.db
        .select({ customerId: conversations.customerId, channel: conversations.channel })
        .from(conversations)
        .where(eq(conversations.id, other.conversation.id));
      const identities = await world.db
        .select()
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, conversation!.customerId));
      expect(
        identities
          .filter((row) => row.channel === conversation!.channel)
          .map((row) => row.externalId),
      ).toEqual([other.externalId]);
    });

    it('the job moves the deal to the conversation the customer wrote to last', async () => {
      const survivor = await onWhatsapp(await world.deal('new_contact'));
      const other = await onInstagram(await bare());
      await world.db
        .update(conversations)
        .set({ lastCustomerMessageAt: new Date() })
        .where(eq(conversations.id, other.conversation.id));

      await merge(survivor.customerId, other.customerId);
      const outcome = await sweep.run();

      expect(outcome.failed).toBe(0);
      expect((await world.row(survivor.id)).conversationId).toBe(other.conversation.id);
    });

    it('the job links a lead that had no deal to the deal that stayed', async () => {
      const survivor = await onWhatsapp(await world.deal('lead'));
      const other = await onInstagram(await world.deal('lead', ['new']));
      const leadId = other.leadIds[0]!;
      await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, leadId));
      await world.db.delete(deals).where(eq(deals.id, other.id));

      await merge(survivor.customerId, other.customerId);
      await sweep.run();

      expect(await world.lead(leadId)).toMatchObject({
        dealId: survivor.id,
        customerId: survivor.customerId,
      });
    });

    it('the job runs clean after a merge', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      expect((await sweep.run()).failed).toBe(0);
    });
  });

  describe('the preview', () => {
    const preview = async (id: string, otherId: string) => {
      const response = await asAdmin(`/customers/${id}/merge-preview?otherId=${otherId}`);
      expect(response.statusCode).toBe(200);
      return CustomerMergePreviewSchema.parse(response.json());
    };

    it('says what will move, which deal stays, and changes nothing', async () => {
      const survivor = await onWhatsapp(await world.deal('booked', ['booked']));
      const other = await onInstagram(await world.deal('lead', ['new', 'in_progress']));
      await note(other.customerId, 'Заметка');
      await tag(other.customerId, 'метка');
      await tag(survivor.customerId, 'метка', 'своя');
      const before = await state();

      const answer = await preview(survivor.customerId, other.customerId);

      expect(answer).toMatchObject({
        refusal: null,
        tagsAfter: 2,
        openDeals: {
          keptId: survivor.id,
          keptStage: 'booked',
          closedId: other.id,
          closedStage: 'lead',
        },
        survivor: { channels: ['whatsapp'], leads: 1, deals: 1 },
        other: { channels: ['instagram'], conversations: 1, leads: 2, deals: 1, notes: 1, tags: 1 },
      });
      expect(await state()).toEqual(before);
    });

    it('says why not', async () => {
      const first = await onWhatsapp(await bare());
      const second = await onWhatsapp(await bare());
      expect((await preview(first.customerId, second.customerId)).refusal).toBe('channel');
    });

    it('answers 404 for a customer not there', async () => {
      const { survivor } = await pair();
      const response = await asAdmin(
        `/customers/${survivor.customerId}/merge-preview?otherId=${SOME_ID}`,
      );
      expect(response.statusCode).toBe(404);
    });
  });

  describe('the search of the other customer', () => {
    const candidates = async (id: string, q: string) => {
      const response = await asAdmin(
        `/customers/${id}/merge-candidates?q=${encodeURIComponent(q)}`,
      );
      expect(response.statusCode).toBe(200);
      return CustomerMergeCandidatesSchema.parse(response.json()).items;
    };

    it('finds by a name and by a number, with the channels, never the customer itself', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ name: 'Айгуль' })
        .where(inArray(customers.id, [survivor.customerId, other.customerId]));

      expect(await candidates(survivor.customerId, 'Айгу')).toEqual([
        expect.objectContaining({
          customer: expect.objectContaining({ id: other.customerId }) as unknown,
          channels: ['instagram'],
        }),
      ]);
      expect(await candidates(other.customerId, survivor.externalId.slice(-6))).toEqual([
        expect.objectContaining({
          customer: expect.objectContaining({ id: survivor.customerId }) as unknown,
        }),
      ]);
    });

    it('does not offer an erased customer', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ name: 'Бермет' })
        .where(eq(customers.id, other.customerId));
      await erase(other.customerId);
      await world.db
        .update(customers)
        .set({ name: 'Бермет' })
        .where(eq(customers.id, other.customerId));

      expect(await candidates(survivor.customerId, 'Бермет')).toEqual([]);
    });

    it('takes %, _ and a backslash as themselves', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ name: 'Иван' })
        .where(eq(customers.id, other.customerId));
      expect(await candidates(survivor.customerId, '%%')).toEqual([]);
    });

    it('refuses a search of one character', async () => {
      const { survivor } = await pair();
      const response = await asAdmin(`/customers/${survivor.customerId}/merge-candidates?q=я`);
      expect(response.statusCode).toBe(400);
    });
  });
});
```

Создайте `apps/api/test/customer-merge-log.int-spec.ts`:

```ts
import { CUSTOMER_MERGE_WORD } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  customerMerges,
  customerNotes,
  customers,
  customerIdentities,
  customerTags,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

describe('the log of a merge of customers', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let survivorId: string;
  let otherId: string;

  const post = (id: string, other: string) =>
    app.inject({
      method: 'POST',
      url: `/api/customers/${id}/merge`,
      headers: { cookie: manager.cookie },
      payload: { otherId: other, confirm: CUSTOMER_MERGE_WORD },
    });

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'admin' });
    const [survivor] = await db
      .insert(customers)
      .values({ name: 'секретное-имя-1', phone: '996555987651' })
      .returning({ id: customers.id });
    const [other] = await db
      .insert(customers)
      .values({ name: 'секретное-имя-2', manualName: 'секретное-имя-3' })
      .returning({ id: customers.id });
    survivorId = survivor!.id;
    otherId = other!.id;
    await db.insert(customerTags).values({ customerId: otherId, tag: 'секретная-метка' });
    await db.insert(customerIdentities).values({
      customerId: otherId,
      channel: 'instagram',
      kind: 'instagram',
      externalId: 'zernio:секретный-диалог',
    });
  });

  afterAll(async () => {
    await db.delete(customerNotes).where(eq(customerNotes.customerId, survivorId));
    await db.delete(customerMerges).where(eq(customerMerges.intoCustomerId, survivorId));
    await db.delete(customers).where(inArray(customers.id, [survivorId, otherId]));
    await app.close();
  });

  it('names who, which records and how many rows: never a name, a number or a tag', async () => {
    const response = await post(survivorId, otherId);
    expect(response.statusCode).toBe(200);

    const line = capture.entries().find((entry) => entry['msg'] === 'customers merged');
    expect(line).toMatchObject({
      managerId: manager.manager.id,
      customerId: survivorId,
      mergedCustomerId: otherId,
      tags: 1,
      identities: 1,
    });
    expect(capture.text()).not.toContain('секретн');
    expect(capture.text()).not.toContain('996555987651');
  });

  it('writes a refusal with its code and no data', async () => {
    const response = await post(survivorId, survivorId);
    expect(response.statusCode).toBe(400);
    const line = capture.entries().find((entry) => entry['msg'] === 'customer merge refused');
    expect(line).toMatchObject({ managerId: manager.manager.id, reason: 'same' });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/customer-merge-api.int-spec.ts apps/api/test/customer-merge-log.int-spec.ts`

Expected: FAIL — маршрутов нет. Настоящий вывод: ``Test Files  2 failed (2)`, `Tests  46 failed | 5 passed (51)``.

- [ ] **Step 3: Написать чтение следа и предпросмотр**

Создайте `apps/api/src/customers/merged-customers.ts`:

```ts
import { eq } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { customerMerges } from '../db/schema.js';

/** Longer than any chain of merges of one person. */
const CHAIN_MAX = 20;

/** The record `id` lives on as (stage 8, part 9): itself, unless it was merged into another. */
export async function survivorOf(executor: Db | Tx, id: string): Promise<string> {
  let current = id;
  for (let step = 0; step < CHAIN_MAX; step += 1) {
    const [row] = await executor
      .select({ into: customerMerges.intoCustomerId })
      .from(customerMerges)
      .where(eq(customerMerges.mergedCustomerId, current));
    if (row === undefined) return current;
    current = row.into;
  }
  return current;
}
```

Создайте `apps/api/src/customers/customer-merge-reader.ts`:

```ts
import {
  CUSTOMER_MERGE_CANDIDATES,
  type CustomerMergeCandidates,
  type CustomerMergePreview,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { avatarUrlOf } from '../conversations/conversations-reader.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type Channel,
  conversations,
  customerIdentities,
  customerNotes,
  customers,
  customerTags,
  DEAL_IS_OPEN,
  deals,
  leads,
} from '../db/schema.js';
import { searchOf } from '../deals/deals-reader.js';
import { keptDeal, mergeRefusal } from './customer-merge-rules.js';

type CustomerRow = typeof customers.$inferSelect;

const viewOf = (row: CustomerRow) => ({
  id: row.id,
  name: row.name,
  manualName: row.manualName,
  phone: row.phone,
  contactName: row.contactName,
  whatsappName: row.whatsappName,
  avatarUrl: avatarUrlOf(row.id, row.avatarKey, row.profileCheckedAt),
  erasedAt: row.erasedAt?.toISOString() ?? null,
});

/**
 * What the window of a merge shows (stage 8, part 9): nothing is locked, the merge checks it all
 * again. The search offers what the search of the deals finds already, to the same people.
 */
@Injectable()
export class CustomerMergeReader {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Undefined when either customer is not there. */
  async preview(id: string, otherId: string): Promise<CustomerMergePreview | undefined> {
    return withoutCustomerData('read a merge of customers', async () => {
      const [survivor, other] = await Promise.all([this.#party(id), this.#party(otherId)]);
      if (survivor === undefined || other === undefined) return undefined;
      const [mine, theirs] = await Promise.all([this.#openDeal(id), this.#openDeal(otherId)]);
      const kept = mine !== undefined && theirs !== undefined ? keptDeal(mine, theirs) : undefined;
      const closed = kept === undefined ? undefined : kept === mine ? theirs : mine;
      return {
        survivor: survivor.party,
        other: other.party,
        refusal: mergeRefusal(survivor.side, other.side),
        tagsAfter: new Set([...survivor.side.tags, ...other.side.tags]).size,
        openDeals:
          kept === undefined || closed === undefined
            ? null
            : {
                keptId: kept.id,
                keptStage: kept.stage,
                closedId: closed.id,
                closedStage: closed.stage,
              },
      };
    });
  }

  /** Who the other customer can be: never the erased, never the customer itself. */
  async candidates(id: string, q: string): Promise<CustomerMergeCandidates> {
    return withoutCustomerData('search for a customer to merge', async () => {
      const rows = await this.db
        .select()
        .from(customers)
        .where(and(ne(customers.id, id), isNull(customers.erasedAt), searchOf(q)))
        .orderBy(desc(customers.updatedAt), asc(customers.id))
        .limit(CUSTOMER_MERGE_CANDIDATES);
      if (rows.length === 0) return { items: [] };
      const chats = await this.db
        .select({ customerId: conversations.customerId, channel: conversations.channel })
        .from(conversations)
        .where(
          inArray(
            conversations.customerId,
            rows.map((row) => row.id),
          ),
        );
      return {
        items: rows.map((row) => ({
          customer: viewOf(row),
          channels: [
            ...new Set(
              chats.filter((chat) => chat.customerId === row.id).map((chat) => chat.channel),
            ),
          ].sort(),
        })),
      };
    });
  }

  async #openDeal(customerId: string) {
    const [open] = await this.db
      .select({ id: deals.id, stage: deals.stage, createdAt: deals.createdAt })
      .from(deals)
      .where(and(eq(deals.customerId, customerId), DEAL_IS_OPEN))
      .limit(1);
    return open;
  }

  async #party(id: string) {
    const [row] = await this.db.select().from(customers).where(eq(customers.id, id));
    if (row === undefined) return undefined;
    const [chats, identities, tags, leadCount, dealCount, noteCount] = await Promise.all([
      this.db
        .select({ channel: conversations.channel })
        .from(conversations)
        .where(eq(conversations.customerId, id)),
      this.db
        .select({ channel: customerIdentities.channel })
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, id)),
      this.db
        .select({ tag: customerTags.tag })
        .from(customerTags)
        .where(eq(customerTags.customerId, id)),
      this.db.$count(leads, eq(leads.customerId, id)),
      this.db.$count(deals, eq(deals.customerId, id)),
      this.db.$count(customerNotes, eq(customerNotes.customerId, id)),
    ]);
    const channels: Channel[] = [
      ...new Set([...chats, ...identities].map((item) => item.channel)),
    ].sort();
    return {
      side: {
        id: row.id,
        erasedAt: row.erasedAt,
        phone: row.phone,
        channels,
        tags: tags.map((item) => item.tag),
      },
      party: {
        customer: viewOf(row),
        channels,
        conversations: chats.length,
        leads: leadCount,
        deals: dealCount,
        notes: noteCount,
        tags: tags.length,
      },
    };
  }
}
```

- [ ] **Step 4: Написать объединение**

Создайте `apps/api/src/customers/customer-merge.ts`:

```ts
import type { CustomerMergeRefusal } from '@amin/contracts';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { avatarKeyOf } from '../channels/whatsapp/whatsapp-profiles.js';
import { inBackupWindow } from '../conversations/attachment-retention.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { lockIdentitiesOfCustomers } from '../conversations/identity-locks.js';
import { announce } from '../db/change-notifications.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  aiTurns,
  conversations,
  type DealRow,
  customerIdentities,
  customerMerges,
  customerNotes,
  customers,
  customerTags,
  dealEvents,
  deals,
  leads,
  type NewDeal,
} from '../db/schema.js';
import {
  isClosedStage,
  leadsOfDeal,
  lostValues,
  type NewDealEvent,
  recomputedDetails,
  type SettableStage,
} from '../deals/deal-links.js';
import { queueFileRemovals, removeQueuedFiles } from '../files/file-removals.js';
import { FILE_STORAGE, type FileStorage } from '../files/file-storage.js';
import {
  keptDeal,
  mergedCustomerValues,
  mergeNoteText,
  mergeRefusal,
  type MergeSide,
} from './customer-merge-rules.js';
import { survivorOf } from './merged-customers.js';

export type CustomerMergeOutcome =
  | { kind: 'merged'; customerId: string }
  | { kind: 'already'; customerId: string }
  | { kind: 'missing' }
  | { kind: 'refused'; refusal: CustomerMergeRefusal };

/** How many rows a merge moved: numbers only, for the log and the trace. */
interface MergeCounts {
  conversations: number;
  leads: number;
  deals: number;
  notes: number;
  tags: number;
  identities: number;
  leadsMovedToKeptDeal: number;
  dealsClosed: number;
}

type Done = Exclude<CustomerMergeOutcome, { kind: 'merged' }>;
type Merged = { kind: 'merged'; customerId: string; counts: MergeCounts; files: string[] };

/** The entry of the history of the deal that stays. */
const MERGE_EVENT_COMMENT = 'Объединены две записи клиента';

/**
 * The merge of two customers (stage 8, part 9; the spec of the CRM, section 11.3): `survivorId`
 * stays, `otherId` goes, and it cannot be undone. One transaction; a refusal is decided before the
 * first write. The order of the locks is this part's own (its plan says why): the records of both
 * (an erasure waits), the identities of both (a message of either waits), the conversations
 * `FOR NO KEY UPDATE` (no turn of the AI may be under way on those of `otherId`; a reply of the
 * AI, which locks one and then writes the customer, waits or finishes first; the job's reference
 * to a conversation is not stopped), the customers `FOR UPDATE`, the deals, the leads. The deal
 * that closes hands over its leads before it closes, so `merged` cancels none of them (section
 * 5.6).
 * The log names the manager, the two ids and the counts — never a name, a number or a tag.
 */
@Injectable()
export class CustomerMerge {
  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CustomerMerge.name) private readonly logger: PinoLogger,
    @Optional() @Inject(FILE_STORAGE) private readonly storage: FileStorage | null = null,
  ) {}

  async merge(
    survivorId: string,
    otherId: string,
    managerId: string,
    now: Date = new Date(),
  ): Promise<CustomerMergeOutcome> {
    const done = await withoutCustomerData('merge two customers', () =>
      withTransaction(this.pool, (tx) => this.#merge(tx, survivorId, otherId, managerId)),
    );
    if (done.kind !== 'merged') {
      if (done.kind === 'refused') {
        this.logger.warn(
          { managerId, customerId: survivorId, mergedCustomerId: otherId, reason: done.refusal },
          'customer merge refused',
        );
      }
      return done;
    }
    // After the commit: as an erasure, no file goes while its row could still be rolled back, and
    // in the window of the nightly backup the files wait for the cleanup after it.
    const files = inBackupWindow(now)
      ? { removed: 0, failed: 0 }
      : await removeQueuedFiles(this.db, this.storage, { keys: done.files });
    this.logger.info(
      {
        managerId,
        customerId: survivorId,
        mergedCustomerId: otherId,
        ...done.counts,
        filesRemoved: files.removed,
        filesFailed: files.failed,
      },
      'customers merged',
    );
    return { kind: 'merged', customerId: done.customerId };
  }

  /** A merge done before: the customer the record lives on as. */
  async #already(tx: Tx, survivorId: string, otherId: string): Promise<string | undefined> {
    const [trace] = await tx
      .select({ into: customerMerges.intoCustomerId })
      .from(customerMerges)
      .where(eq(customerMerges.mergedCustomerId, otherId));
    return trace?.into === survivorId ? survivorOf(tx, survivorId) : undefined;
  }

  async #merge(
    tx: Tx,
    survivorId: string,
    otherId: string,
    managerId: string,
  ): Promise<Done | Merged> {
    if (survivorId === otherId) return { kind: 'refused', refusal: 'same' };
    const before = await this.#already(tx, survivorId, otherId);
    if (before !== undefined) return { kind: 'already', customerId: before };

    const both = [survivorId, otherId];
    // The two records first: a customer without identities has nothing else that puts an erasure
    // and a merge one after the other.
    for (const id of [...both].sort()) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`customer:${id}`}, 0))`);
    }
    await lockIdentitiesOfCustomers(tx, both);
    await tx
      .select({ id: conversations.id })
      .from(conversations)
      .where(inArray(conversations.customerId, both))
      .orderBy(asc(conversations.id))
      .for('no key update');
    // A turn of the AI under way on a conversation of the record that goes would lose the lead it
    // makes (ai-leads.ts reads that customer `FOR SHARE` and finds the row gone: the turn fails).
    // No turn starts meanwhile: taking one locks the conversation, held here.
    const [busy] = await tx
      .select({ id: aiTurns.id })
      .from(aiTurns)
      .innerJoin(conversations, eq(conversations.id, aiTurns.conversationId))
      .where(
        and(
          eq(conversations.customerId, otherId),
          eq(aiTurns.status, 'running'),
          gt(aiTurns.leaseUntil, sql`clock_timestamp()`),
        ),
      )
      .limit(1);
    if (busy !== undefined) return { kind: 'refused', refusal: 'busy' };
    const rows = await tx
      .select()
      .from(customers)
      .where(inArray(customers.id, both))
      .orderBy(asc(customers.id))
      .for('update');
    const survivor = rows.find((row) => row.id === survivorId);
    const other = rows.find((row) => row.id === otherId);
    if (survivor === undefined || other === undefined) {
      // The same merge, sent twice at once, finished while this one waited.
      const twin = await this.#already(tx, survivorId, otherId);
      return twin === undefined ? { kind: 'missing' } : { kind: 'already', customerId: twin };
    }

    const refusal = mergeRefusal(
      await this.#side(tx, survivorId, survivor),
      await this.#side(tx, otherId, other),
    );
    if (refusal !== null) return { kind: 'refused', refusal };

    const allDeals = await tx
      .select()
      .from(deals)
      .where(inArray(deals.customerId, both))
      .orderBy(asc(deals.id))
      .for('update');
    await tx
      .select({ id: leads.id })
      .from(leads)
      .where(inArray(leads.customerId, both))
      .orderBy(asc(leads.id))
      .for('update');

    const at = new Date();
    const open = allDeals.filter((deal) => !isClosedStage(deal.stage));
    const [first, second] = open;
    const kept = first !== undefined && second !== undefined ? keptDeal(first, second) : first;
    const closing = open.find((deal) => deal.id !== kept?.id);

    const counts: MergeCounts = {
      conversations: 0,
      leads: 0,
      deals: 0,
      notes: 0,
      tags: 0,
      identities: 0,
      leadsMovedToKeptDeal: 0,
      dealsClosed: 0,
    };
    // In this order: the leads leave the deal before it closes, it closes before it changes hands
    // (one open deal per customer), and the other rows follow.
    if (kept !== undefined && closing !== undefined) {
      counts.leadsMovedToKeptDeal =
        (await tx.update(leads).set({ dealId: kept.id }).where(eq(leads.dealId, closing.id)))
          .rowCount ?? 0;
      await tx
        .update(deals)
        .set({
          ...lostValues(closing.stage as SettableStage, 'merged', null, at),
          touchedAt: at,
        })
        .where(eq(deals.id, closing.id));
      await tx.insert(dealEvents).values({
        dealId: closing.id,
        at,
        kind: 'lost',
        actor: 'manager',
        managerId,
        fromStage: closing.stage,
        toStage: 'lost',
      });
      counts.dealsClosed = 1;
    }

    counts.conversations =
      (
        await tx
          .update(conversations)
          .set({ customerId: survivorId })
          .where(eq(conversations.customerId, otherId))
      ).rowCount ?? 0;
    // The panels read the name of a conversation from its customer: all of them show the new one.
    await tx
      .update(conversations)
      .set({ updatedAt: sql`now()` })
      .where(eq(conversations.customerId, survivorId));
    counts.leads =
      (await tx.update(leads).set({ customerId: survivorId }).where(eq(leads.customerId, otherId)))
        .rowCount ?? 0;
    counts.deals =
      (await tx.update(deals).set({ customerId: survivorId }).where(eq(deals.customerId, otherId)))
        .rowCount ?? 0;
    counts.notes =
      (
        await tx
          .update(customerNotes)
          .set({ customerId: survivorId })
          .where(eq(customerNotes.customerId, otherId))
      ).rowCount ?? 0;
    // Both have the same tag often: one row each, and the cascade below finds none of the other's.
    await tx.execute(sql`
      insert into customer_tags (customer_id, tag)
      select ${survivorId}::uuid, tag from customer_tags where customer_id = ${otherId}::uuid
      on conflict do nothing`);
    counts.tags =
      (await tx.delete(customerTags).where(eq(customerTags.customerId, otherId))).rowCount ?? 0;
    counts.identities =
      (
        await tx
          .update(customerIdentities)
          .set({ customerId: survivorId })
          .where(eq(customerIdentities.customerId, otherId))
      ).rowCount ?? 0;

    if (kept !== undefined) await this.#settleKeptDeal(tx, kept, closing, managerId, at);

    const merged = mergedCustomerValues(survivor, other);
    const note = mergeNoteText(survivor, other, merged);
    if (note !== null) {
      await tx.insert(customerNotes).values({ customerId: survivorId, managerId, text: note });
    }
    await tx
      .update(customers)
      .set({ ...merged, updatedAt: sql`now()` })
      .where(eq(customers.id, survivorId));

    // The picture of the other is a file named after it, whether its row knew of it or not.
    const files = [
      ...new Set([avatarKeyOf(otherId), ...(other.avatarKey === null ? [] : [other.avatarKey])]),
    ];
    await queueFileRemovals(tx, files);
    await tx.insert(customerMerges).values({
      mergedCustomerId: otherId,
      intoCustomerId: survivorId,
      managerId,
      counts: { ...counts },
    });
    await tx.delete(customers).where(eq(customers.id, otherId));
    await announce(tx, { type: 'customer.updated', customerId: survivorId });
    await announce(tx, { type: 'customer.updated', customerId: otherId });
    return { kind: 'merged', customerId: survivorId, counts, files };
  }

  async #side(tx: Tx, id: string, row: { erasedAt: Date | null; phone: string | null }) {
    // One after the other: a transaction has one connection.
    const chats = await tx
      .select({ channel: conversations.channel })
      .from(conversations)
      .where(eq(conversations.customerId, id));
    const identities = await tx
      .select({ channel: customerIdentities.channel })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, id));
    const tags = await tx
      .select({ tag: customerTags.tag })
      .from(customerTags)
      .where(eq(customerTags.customerId, id));
    const side: MergeSide = {
      id,
      erasedAt: row.erasedAt,
      phone: row.phone,
      channels: [...new Set([...chats, ...identities].map((item) => item.channel))],
      tags: tags.map((item) => item.tag),
    };
    return side;
  }

  /**
   * The deal that stays: the main lead, the sum and the dates again (4.1 and 5.3, unless a manager
   * wrote them), what the closing deal alone knew, and the job reads it afresh (its conversations
   * and leads have changed).
   */
  async #settleKeptDeal(
    tx: Tx,
    kept: DealRow,
    closing: DealRow | undefined,
    managerId: string,
    at: Date,
  ): Promise<void> {
    const values: Partial<NewDeal> = {
      ...recomputedDetails(kept, await leadsOfDeal(tx, kept.id)),
      syncedAt: null,
      touchedAt: at,
    };
    const events: NewDealEvent[] = [
      {
        dealId: kept.id,
        at,
        kind: 'comment',
        actor: 'manager',
        managerId,
        comment: MERGE_EVENT_COMMENT,
      },
    ];
    if (closing !== undefined) {
      if (kept.assignedManagerId === null && closing.assignedManagerId !== null) {
        values.assignedManagerId = closing.assignedManagerId;
        events.push({
          dealId: kept.id,
          at,
          kind: 'assigned',
          actor: 'manager',
          managerId: closing.assignedManagerId,
        });
      }
      if (kept.stage === 'booked' && kept.paymentDueOn === null) {
        values.paymentDueOn = closing.paymentDueOn;
      }
    }
    await tx.update(deals).set(values).where(eq(deals.id, kept.id));
    await tx.insert(dealEvents).values(events);
  }
}
```

Создайте `apps/api/src/customers/customer-merge.controller.ts`:

```ts
import {
  type CustomerMergeCandidates,
  type CustomerMergeCandidatesQuery,
  CustomerMergeCandidatesQuerySchema,
  CustomerMergeErrorCode,
  type CustomerMergePreview,
  type CustomerMergePreviewQuery,
  CustomerMergePreviewQuerySchema,
  type CustomerMergeRefusal,
  type CustomerMergeRequest,
  CustomerMergeRequestSchema,
  type CustomerMergeResponse,
  CustomerErrorCode,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { CustomerMerge } from './customer-merge.js';
import { CustomerMergeReader } from './customer-merge-reader.js';

const idPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

function customerMissing(): HttpException {
  return new HttpException('No such customer', HttpStatus.NOT_FOUND, {
    errorCode: CustomerErrorCode.notFound,
  });
}

function refused(refusal: CustomerMergeRefusal): HttpException {
  return new HttpException(
    'These customers cannot be merged',
    refusal === 'same' ? HttpStatus.BAD_REQUEST : HttpStatus.CONFLICT,
    { errorCode: CustomerMergeErrorCode[refusal] },
  );
}

/**
 * The merge of two customers (stage 8, part 9; the spec of the CRM, section 11.3): an administrator's
 * alone, the search and the preview too (the owner's decision of 2026-11-10). `:id` stays, `otherId`
 * goes; the word of the body confirms it. 200 on a repeat.
 */
@Controller('customers')
@Roles('admin')
export class CustomerMergeController {
  constructor(
    private readonly merges: CustomerMerge,
    private readonly reader: CustomerMergeReader,
  ) {}

  @Get(':id/merge-candidates')
  async candidates(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(CustomerMergeCandidatesQuerySchema))
    query: CustomerMergeCandidatesQuery,
  ): Promise<CustomerMergeCandidates> {
    return this.reader.candidates(id, query.q);
  }

  @Get(':id/merge-preview')
  async preview(
    @Param('id', idPipe) id: string,
    @Query(new ZodValidationPipe(CustomerMergePreviewQuerySchema)) query: CustomerMergePreviewQuery,
  ): Promise<CustomerMergePreview> {
    const preview = await this.reader.preview(id, query.otherId);
    if (preview === undefined) throw customerMissing();
    return preview;
  }

  @Post(':id/merge')
  @HttpCode(HttpStatus.OK)
  async merge(
    @Param('id', idPipe) id: string,
    @Body(new ZodValidationPipe(CustomerMergeRequestSchema)) body: CustomerMergeRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<CustomerMergeResponse> {
    const outcome = await this.merges.merge(id, body.otherId, auth.manager.id);
    if (outcome.kind === 'missing') throw customerMissing();
    if (outcome.kind === 'refused') throw refused(outcome.refusal);
    return { customerId: outcome.customerId, alreadyMerged: outcome.kind === 'already' };
  }
}
```

Замените содержимое `apps/api/src/customers/customers-admin.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { fileStorageProvider } from '../files/file-storage.provider.js';
import { CrmTagsController } from './crm-tags.controller.js';
import { CustomerMerge } from './customer-merge.js';
import { CustomerMergeController } from './customer-merge.controller.js';
import { CustomerMergeReader } from './customer-merge-reader.js';
import { CustomersController } from './customers.controller.js';
import { CustomersReader } from './customers-reader.js';
import { CustomersStore } from './customers-store.js';

/**
 * The card of a customer (stage 8, part 8) and the merge of two customers (part 9), in the web role
 * only. The name stays in `customer-name.controller.ts`, the erasure in `customer-erasure.ts`: they
 * belong to the conversations, this is what the CRM adds. The database comes from its global module;
 * the storage is for the picture of a merged customer.
 */
@Module({
  controllers: [CustomersController, CrmTagsController, CustomerMergeController],
  providers: [
    CustomersReader,
    CustomersStore,
    CustomerMerge,
    CustomerMergeReader,
    fileStorageProvider,
  ],
})
export class CustomersAdminModule {}
```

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

edit('apps/api/src/deals/deals-reader.ts', [
    ("function searchOf(q: string): SQL {\n", "export function searchOf(q: string): SQL {\n"),
])
edit('apps/api/src/customers/customers-reader.ts', [
    ("} from '../db/schema.js';\n\nconst managerOf",
     "} from '../db/schema.js';\nimport { survivorOf } from './merged-customers.js';\n\nconst managerOf"),
    ("  /** The card; undefined when there is no such customer. */\n",
     "  /**\n   * The card; undefined when there is no such customer. Of a record merged into another (part 9)\n   * — the card of the one that stayed: the panel goes on to its address.\n   */\n"),
    ("      if (customer === undefined) return undefined;\n      const erased = customer.erasedAt !== null;\n",
     "      if (customer === undefined) {\n"
     "        const survivor = await survivorOf(this.db, id);\n"
     "        return survivor === id ? undefined : this.card(survivor);\n"
     "      }\n"
     "      const erased = customer.erasedAt !== null;\n"),
])
edit('apps/api/src/deals/deal-links.ts', [
    ("/** The customer and then the deal. Undefined when either is gone. */\n"
     "export async function lockDeal(\n"
     "  tx: Tx,\n"
     "  dealId: string,\n"
     "): Promise<{ deal: DealRow; erased: boolean } | undefined> {\n"
     "  const [seen] = await tx\n"
     "    .select({ customerId: deals.customerId })\n"
     "    .from(deals)\n"
     "    .where(eq(deals.id, dealId));\n"
     "  if (seen === undefined) return undefined;\n"
     "  const customer = await lockCustomer(tx, seen.customerId);\n"
     "  if (customer === undefined) return undefined;\n"
     "  const [deal] = await tx.select().from(deals).where(eq(deals.id, dealId)).for('update');\n"
     "  return deal === undefined ? undefined : { deal, erased: customer.erasedAt !== null };\n"
     "}\n",
     "/** How many merges of one customer a lock can wait through: a chain, not a loop. */\n"
     "const MERGES_WAITED_FOR = 3;\n"
     "\n"
     "/**\n"
     " * The customer and then the deal. Undefined when either is gone. A merge (part 9) gives the deal\n"
     " * to another customer and deletes the one this waited for: a customer gone means reading the\n"
     " * deal's customer again, not «no such deal». A customer locked here cannot be merged away.\n"
     " */\n"
     "export async function lockDeal(\n"
     "  tx: Tx,\n"
     "  dealId: string,\n"
     "): Promise<{ deal: DealRow; erased: boolean } | undefined> {\n"
     "  for (let attempt = 0; attempt <= MERGES_WAITED_FOR; attempt += 1) {\n"
     "    const [seen] = await tx\n"
     "      .select({ customerId: deals.customerId })\n"
     "      .from(deals)\n"
     "      .where(eq(deals.id, dealId));\n"
     "    if (seen === undefined) return undefined;\n"
     "    const customer = await lockCustomer(tx, seen.customerId);\n"
     "    if (customer === undefined) continue;\n"
     "    const [deal] = await tx.select().from(deals).where(eq(deals.id, dealId)).for('update');\n"
     "    return deal === undefined ? undefined : { deal, erased: customer.erasedAt !== null };\n"
     "  }\n"
     "  return undefined;\n"
     "}\n"
     "\n"
     "/** The customer of a conversation, locked as `lockCustomer` does, through a merge too. */\n"
     "export async function lockCustomerOfConversation(tx: Tx, conversationId: string) {\n"
     "  for (let attempt = 0; attempt <= MERGES_WAITED_FOR; attempt += 1) {\n"
     "    const [conversation] = await tx\n"
     "      .select({ customerId: conversations.customerId, channel: conversations.channel })\n"
     "      .from(conversations)\n"
     "      .where(eq(conversations.id, conversationId));\n"
     "    if (conversation === undefined) return undefined;\n"
     "    const customer = await lockCustomer(tx, conversation.customerId);\n"
     "    if (customer !== undefined) return { ...conversation, erasedAt: customer.erasedAt };\n"
     "  }\n"
     "  return undefined;\n"
     "}\n"),
    ("import {\n  customers,\n  type DealRow,\n", "import {\n  conversations,\n  customers,\n  type DealRow,\n"),
])
edit('apps/api/src/deals/deals-store.ts', [
    ("        const [conversation] = await tx\n"
     "          .select({ customerId: conversations.customerId, channel: conversations.channel })\n"
     "          .from(conversations)\n"
     "          .where(eq(conversations.id, conversationId));\n"
     "        if (conversation === undefined) return 'conversation_missing' as const;\n"
     "        const customer = await lockCustomer(tx, conversation.customerId);\n"
     "        if (customer === undefined) return 'conversation_missing' as const;\n"
     "        if (customer.erasedAt !== null) return 'customer_erased' as const;\n",
     "        const conversation = await lockCustomerOfConversation(tx, conversationId);\n"
     "        if (conversation === undefined) return 'conversation_missing' as const;\n"
     "        if (conversation.erasedAt !== null) return 'customer_erased' as const;\n"),
    ("  lockCustomer,\n  lockDeal,\n", "  lockCustomerOfConversation,\n  lockDeal,\n"),
    ("import {\n  conversations,\n  customerNotes,\n", "import {\n  customerNotes,\n"),
    ("export type DealReopenOutcome =\n  'reopened' | 'missing' | 'not_closed' | 'customer_erased' | 'open_exists';\n",
     "export type DealReopenOutcome =\n  'reopened' | 'missing' | 'not_closed' | 'customer_erased' | 'open_exists' | 'merged';\n"),
    ("          if (!isClosedStage(deal.stage)) return 'not_closed';\n          if (erased) return 'customer_erased';\n",
     "          if (!isClosedStage(deal.stage)) return 'not_closed';\n"
     "          // Its leads went to the deal that stayed; back in work it would split one customer again.\n"
     "          if (deal.lostReason === 'merged') return 'merged';\n"
     "          if (erased) return 'customer_erased';\n"),
])
edit('apps/api/src/deals/deal-refusals.ts', [
    ("  not_closed: [HttpStatus.CONFLICT, DealErrorCode.notClosed, 'The deal is open'],\n",
     "  not_closed: [HttpStatus.CONFLICT, DealErrorCode.notClosed, 'The deal is open'],\n"
     "  merged: [\n    HttpStatus.CONFLICT,\n    DealErrorCode.merged,\n    'The deal closed in a merge of its customers',\n  ],\n"),
])
edit('apps/api/src/conversations/customer-erasure.ts', [
    ("    // The identities first, the rows after: the order in which a message is stored.\n"
     "    await lockIdentities(tx, await identitiesOf());\n",
     "    // The record first, as a merge takes it (stage 8, part 9): a customer without identities has\n"
     "    // nothing else that puts the two one after the other.\n"
     "    await tx.execute(\n"
     "      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`customer:${customerId}`}, 0))`,\n"
     "    );\n"
     "    // The identities first, the rows after: the order in which a message is stored.\n"
     "    await lockIdentitiesOfCustomers(tx, [customerId]);\n"),
    ("import { lockIdentities } from './identity-locks.js';\n",
     "import { lockIdentitiesOfCustomers } from './identity-locks.js';\n"),
    ("              status: 'expired',\n              storageKey: null,\n              fileName: null,\n",
     "              status: 'expired',\n              storageKey: null,\n"
     "              // A photo of a hotel sent by its link (`linked`): the check of the table wants no link\n"
     "              // without that status.\n"
     "              sourceUrl: null,\n              fileName: null,\n"),
])
edit('apps/api/src/conversations/identity-locks.ts', [
    ("import { sql } from 'drizzle-orm';\n"
     "import type { Tx } from '../db/client.js';\n"
     "import type { Channel } from '../db/schema.js';\n",
     "import { inArray, sql } from 'drizzle-orm';\n"
     "import type { Tx } from '../db/client.js';\n"
     "import { type Channel, customerIdentities } from '../db/schema.js';\n"),
    ('    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);\n'
     '  }\n'
     '}\n',
     '    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);\n'
     '  }\n'
     '}\n'
     '\n'
     '/**\n'
     ' * The identities of the customers, locked; read again until none is new: a message stored while the\n'
     ' * first read waited may have given one of them an identity more. The merge of two customers and the\n'
     ' * erasure of one (stage 8, part 9) take them so.\n'
     ' */\n'
     'export async function lockIdentitiesOfCustomers(\n'
     '  tx: Tx,\n'
     '  customerIds: readonly string[],\n'
     '): Promise<void> {\n'
     '  const locked = new Set<string>();\n'
     '  for (;;) {\n'
     '    const identities = await tx\n'
     '      .select({\n'
     '        channel: customerIdentities.channel,\n'
     '        kind: customerIdentities.kind,\n'
     '        externalId: customerIdentities.externalId,\n'
     '      })\n'
     '      .from(customerIdentities)\n'
     '      .where(inArray(customerIdentities.customerId, [...customerIds]));\n'
     '    const fresh = identities.filter(\n'
     '      (identity) => !locked.has(`${identity.channel}:${identity.kind}:${identity.externalId}`),\n'
     '    );\n'
     '    if (fresh.length === 0) return;\n'
     '    await lockIdentities(tx, fresh);\n'
     '    for (const identity of fresh) {\n'
     '      locked.add(`${identity.channel}:${identity.kind}:${identity.externalId}`);\n'
     '    }\n'
     '  }\n'
     '}\n'),
])
edit('apps/api/test/customer-erase-api.int-spec.ts', [
    ("import { CustomerErasure, ERASED_LEAD_NAME } from '../src/conversations/customer-erasure.js';\n",
     "import { CustomerErasure, ERASED_LEAD_NAME } from '../src/conversations/customer-erasure.js';\n"
     "import { ConversationsStore } from '../src/conversations/conversations-store.js';\n"),
    ("  it('erases the events of Instagram that name the customer’s IGSID, and no other', async () => {\n",
     "  it('locks the identity a message gave the customer while the erasure waited: the next message under it makes a new customer', async () => {\n"
     '    const phone = numberOf();\n'
     '    const lid = lidOf();\n'
     "    const seeded = await fixtures.conversation({ phone, name: 'Асель' });\n"
     '    await db.insert(customerIdentities).values({\n'
     '      customerId: seeded.customerId,\n'
     "      channel: 'whatsapp',\n"
     "      kind: 'phone',\n"
     '      externalId: phone,\n'
     '    });\n'
     '    const store = new ConversationsStore(pool, {\n'
     '      admits: () => Promise.resolve(true),\n'
     '    } as unknown as ContactPolicy);\n'
     '    const text = `Паспорт AN${randomUUID().slice(0, 6)}`;\n'
     '    let created: string | undefined;\n'
     '    // M1: a message under the number and the LID holds the number and gives the customer the LID.\n'
     '    const first = await pool.connect();\n'
     '    // Stops the erasure at the conversation: the identities and the record are locked already.\n'
     '    const stopper = await pool.connect();\n'
     '    const free = await pool.connect();\n'
     '    const pidOf = async (client: pg.PoolClient) =>\n'
     "      (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;\n"
     '    const blockedBy = (pid: number) =>\n'
     '      vi.waitFor(\n'
     '        async () => {\n'
     '          const blocked = await free.query(\n'
     "            'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',\n"
     '            [pid],\n'
     '          );\n'
     '          expect(blocked.rows.length).toBeGreaterThan(0);\n'
     '        },\n'
     '        { timeout: 5_000, interval: 25 },\n'
     '      );\n'
     '    try {\n'
     "      await first.query('BEGIN');\n"
     "      await first.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [\n"
     '        `whatsapp:phone:${phone}`,\n'
     '      ]);\n'
     '      await first.query(\n'
     '        `INSERT INTO customer_identities (customer_id, channel, kind, external_id)\n'
     "         VALUES ($1, 'whatsapp', 'lid', $2)`,\n"
     '        [seeded.customerId, lid],\n'
     '      );\n'
     "      await stopper.query('BEGIN');\n"
     "      await stopper.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [seeded.id]);\n"
     "      const erasing = erase(seeded.customerId, { confirm: 'удалить' });\n"
     '      await blockedBy(await pidOf(first));\n'
     "      await first.query('COMMIT');\n"
     '      await blockedBy(await pidOf(stopper));\n'
     '      // M2: under the LID alone, while the erasure is under way.\n'
     '      const second = store.recordInbound({\n'
     "        channel: 'whatsapp',\n"
     "        identities: [{ kind: 'lid', externalId: lid }],\n"
     "        name: 'Asel',\n"
     "        externalId: `ERASE${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,\n"
     "        type: 'text',\n"
     '        text,\n'
     '        occurredAt: new Date(),\n'
     '      });\n'
     "      // M2 waits for the erasure: the LID (locked by it) or the customer's row.\n"
     '      const stopperPid = await pidOf(stopper);\n'
     '      await vi.waitFor(\n'
     '        async () => {\n'
     '          const waiting = await free.query(\n'
     '            `SELECT 1 FROM pg_stat_activity a JOIN pg_stat_activity b\n'
     '               ON b.pid = ANY(pg_blocking_pids(a.pid))\n'
     '             WHERE $1 = ANY(pg_blocking_pids(b.pid))`,\n'
     '            [stopperPid],\n'
     '          );\n'
     '          expect(waiting.rows.length).toBeGreaterThan(0);\n'
     '        },\n'
     '        { timeout: 5_000, interval: 25 },\n'
     '      );\n'
     "      await stopper.query('ROLLBACK');\n"
     '      expect((await erasing).statusCode).toBe(200);\n'
     '      const outcome = await second;\n'
     "      if (outcome.outcome !== 'refused') created = outcome.customerId;\n"
     '\n'
     "      expect(outcome).toMatchObject({ outcome: 'created' });\n"
     '      expect(created).not.toBe(seeded.customerId);\n'
     '      const [customer] = await db\n'
     '        .select({ name: customers.name, erasedAt: customers.erasedAt })\n'
     '        .from(customers)\n'
     '        .where(eq(customers.id, seeded.customerId));\n'
     '      expect(customer!.name).toBeNull();\n'
     '      expect(customer!.erasedAt).not.toBeNull();\n'
     '      const texts = await db\n'
     '        .select({ text: messages.text })\n'
     '        .from(messages)\n'
     '        .innerJoin(conversations, eq(conversations.id, messages.conversationId))\n'
     '        .where(eq(conversations.customerId, seeded.customerId));\n'
     '      expect(texts.map((row) => row.text)).not.toContain(text);\n'
     '    } finally {\n'
     "      await first.query('ROLLBACK').catch(() => undefined);\n"
     "      await stopper.query('ROLLBACK').catch(() => undefined);\n"
     '      first.release();\n'
     '      stopper.release();\n'
     '      free.release();\n'
     '      if (created !== undefined && created !== seeded.customerId) {\n'
     '        await db.delete(conversations).where(eq(conversations.customerId, created));\n'
     '        await db.delete(customers).where(eq(customers.id, created));\n'
     '      }\n'
     '    }\n'
     '  });\n'
     '\n'
     "  it('erases the events of Instagram that name the customer’s IGSID, and no other', async () => {\n"),
    ("  it('erases the events of Instagram that name the customer’s IGSID, and no other', async () => {\n",
     "  it('expires a photo of a hotel sent by its link, and clears the link', async () => {\n"
     "    const conversation = await fixtures.conversation({ phone: numberOf(), name: 'Асель' });\n"
     '    const [reply] = await db\n'
     '      .insert(messages)\n'
     '      .values({\n'
     '        conversationId: conversation.id,\n'
     "        channel: 'whatsapp',\n"
     "        direction: 'out',\n"
     "        author: 'ai',\n"
     "        type: 'image',\n"
     "        status: 'sent',\n"
     '        occurredAt: PAST,\n'
     '      })\n'
     '      .returning({ id: messages.id });\n'
     '    const [photo] = await db\n'
     '      .insert(attachments)\n'
     '      .values({\n'
     '        messageId: reply!.id,\n'
     '        position: 0,\n'
     "        status: 'linked',\n"
     "        sourceUrl: 'https://img.example.com/hotels/1.jpg',\n"
     '      })\n'
     '      .returning({ id: attachments.id });\n'
     '\n'
     "    expect((await erase(conversation.customerId, { confirm: 'удалить' })).statusCode).toBe(200);\n"
     '\n'
     '    const [left] = await db\n'
     '      .select({ status: attachments.status, sourceUrl: attachments.sourceUrl })\n'
     '      .from(attachments)\n'
     '      .where(eq(attachments.id, photo!.id));\n'
     "    expect(left).toEqual({ status: 'expired', sourceUrl: null });\n"
     '  });\n'
     '\n'
     "  it('erases the events of Instagram that name the customer’s IGSID, and no other', async () => {\n"),
])
edit('apps/api/src/conversations/customer-name.controller.ts', [
    ("    const found = await withoutCustomerData('name a customer', () =>\n"
     "      this.db.transaction(async (tx) => {\n"
     "        const named = await tx\n"
     "          .update(customers)\n"
     "          .set({ manualName, updatedAt: sql`now()` })\n"
     "          .where(and(eq(customers.id, id), isNull(customers.erasedAt)))\n"
     "          .returning({ id: customers.id });\n"
     "        if (named.length === 0) return false;\n"
     "        await tx\n"
     "          .update(conversations)\n"
     "          .set({ updatedAt: sql`now()` })\n"
     "          .where(eq(conversations.customerId, id));\n"
     "        await announce(tx, { type: 'customer.updated', customerId: id });\n"
     "        return true;\n"
     "      }),\n"
     "    );\n",
     "    // Two writes, not one transaction: holding the customer while waiting for a conversation is\n"
     "    // the opposite of a reply of the AI and of a merge (part 9). The second only tells the panels.\n"
     "    const found = await withoutCustomerData('name a customer', async () => {\n"
     "      const named = await this.db.transaction(async (tx) => {\n"
     "        const rows = await tx\n"
     "          .update(customers)\n"
     "          .set({ manualName, updatedAt: sql`now()` })\n"
     "          .where(and(eq(customers.id, id), isNull(customers.erasedAt)))\n"
     "          .returning({ id: customers.id });\n"
     "        if (rows.length === 0) return false;\n"
     "        await announce(tx, { type: 'customer.updated', customerId: id });\n"
     "        return true;\n"
     "      });\n"
     "      if (named) {\n"
     "        await this.db\n"
     "          .update(conversations)\n"
     "          .set({ updatedAt: sql`now()` })\n"
     "          .where(eq(conversations.customerId, id));\n"
     "      }\n"
     "      return named;\n"
     "    });\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 5: Убедиться, что тесты проходят, и прежние тесты сделок, заявок, имени и стирания**

Run: `pnpm vitest run apps/api/test/customer-merge-api.int-spec.ts apps/api/test/customer-merge-log.int-spec.ts apps/api/test/customers-api.int-spec.ts apps/api/test/customer-name-api.int-spec.ts apps/api/test/customer-erase-api.int-spec.ts apps/api/test/deal-changes-api.int-spec.ts apps/api/test/lead-deal-links.int-spec.ts apps/api/test/deal-sweep.int-spec.ts`

Expected: все проходят. Настоящий вывод: ``Test Files  8 passed (8)`, `Tests  235 passed (235)` (после правки теста сообщения, см. «Отступления»; до неё — `Tests  1 failed | 50 passed (51)` в двух файлах объединения)`.

- [ ] **Step 6: Типы и коммит**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: без ошибок. Настоящий вывод: `код 0`.

```bash
git add apps/api
git commit -m "feat(api): the merge of two customers, its preview and its search; a lock that waited for a merge reads the deal again

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Кнопка и окно (только `admin`)

**Files:**
- Create: `apps/admin/src/customers/use-merge.ts`, `apps/admin/src/customers/merge-customers.tsx`, `apps/admin/src/pages/customer-merge.spec.tsx`
- Modify: `apps/admin/src/api/customers.ts`, `apps/admin/src/pages/customer-page.tsx`, `apps/admin/src/i18n/ru-deals.ts`, `apps/admin/src/deals/deals-error.ts`, `apps/admin/src/deals/deal-controls.tsx`

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/customer-merge.spec.tsx`:

```tsx
import {
  CUSTOMER_MERGE_WORD,
  CustomerMergeErrorCode,
  type CustomerMergePreview,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, customer, signedIn, STAFF } from '../test/conversations.js';
import { MANAGER } from '../test/render-app.js';
import {
  CUSTOMER,
  customerCard,
  customerCalls,
  customerRoute,
  withCustomer,
} from '../test/customers.js';
import { DEAL, dealCard, renderAt, withDrawer } from '../test/deals.js';

const OTHER_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f99';
const OTHER_PERSON = customer({ id: OTHER_ID, name: 'Aigul IG', phone: null });
const page = `/customers/${CUSTOMER}`;
const OPEN_BUTTON = 'Объединить с другим клиентом';

const party = (overrides: Partial<CustomerMergePreview['survivor']> = {}) => ({
  customer: customer(),
  channels: ['whatsapp' as const],
  conversations: 1,
  leads: 1,
  deals: 1,
  notes: 0,
  tags: 0,
  ...overrides,
});

const previewOf = (overrides: Partial<CustomerMergePreview> = {}): CustomerMergePreview => ({
  survivor: party(),
  other: party({
    customer: OTHER_PERSON,
    channels: ['instagram'],
    conversations: 1,
    leads: 2,
    deals: 1,
    notes: 3,
    tags: 2,
  }),
  refusal: null,
  tagsAfter: 2,
  openDeals: {
    keptId: DEAL,
    keptStage: 'booked',
    closedId: OTHER_ID,
    closedStage: 'lead',
  },
  ...overrides,
});

function withMerge(api: ReturnType<typeof signedIn>, preview = previewOf()): void {
  withCustomer(api);
  api.on('GET', `${customerRoute}/merge-candidates`, {
    status: 200,
    body: { items: [{ customer: OTHER_PERSON, channels: ['instagram'] }] },
  });
  api.on('GET', `${customerRoute}/merge-preview`, { status: 200, body: preview });
}

/** Opens the window and chooses the other customer. */
async function chooseOther(user: ReturnType<typeof renderAt>['user']) {
  await user.click(await screen.findByRole('button', { name: OPEN_BUTTON }));
  const dialog = await screen.findByRole('dialog', { name: 'Объединить клиентов' });
  await user.type(within(dialog).getByRole('textbox', { name: 'Найти клиента' }), 'Aigul');
  await user.click(await within(dialog).findByRole('button', { name: /Aigul IG/ }));
  return dialog;
}

/** The button and the window of a merge (stage 8, part 9; the spec of the CRM, section 11.3). */
describe('the merge of two customers', () => {
  beforeAll(() => import('./customer-page.js'));

  it('says what will happen, and which record goes, before anything is done', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(await within(dialog).findByText('Эта запись останется')).toBeInTheDocument();
    expect(within(dialog).getByText('Эта запись будет удалена')).toBeInTheDocument();
    expect(within(dialog).getByText('Aigul IG')).toBeInTheDocument();
    expect(within(dialog).getByText(/Объединение нельзя отменить/)).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Перейдёт: диалогов — 1, заявок — 2, сделок — 1, заметок — 3, меток — 2.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Останется сделка на стадии «Бронь»/)).toBeInTheDocument();
    expect(
      api.calls().some((call) => call.route.includes('/merge') && call.route.startsWith('POST')),
    ).toBe(false);
  });

  it('warns that the term of payment of a booked deal that closes may not move', async () => {
    const api = signedIn(MANAGER);
    withMerge(
      api,
      previewOf({
        openDeals: { keptId: DEAL, keptStage: 'paid', closedId: OTHER_ID, closedStage: 'booked' },
      }),
    );
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(
      await within(dialog).findByText(
        'Закрываемая сделка уже на стадии «Бронь»: её срок оплаты и напоминание о нём не перейдут, если оставшаяся сделка не на «Брони».',
      ),
    ).toBeInTheDocument();
  });

  it('says nothing of a term of payment when the deal that closes is not booked yet', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(await within(dialog).findByText(/Останется сделка/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/срок оплаты/)).not.toBeInTheDocument();
  });

  it('merges only once the word is typed, and says it is done', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    api.on('POST', `${customerRoute}/merge`, {
      status: 200,
      body: { customerId: CUSTOMER, alreadyMerged: false },
    });
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);
    const submit = await within(dialog).findByRole('button', { name: 'Объединить' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /Напишите/ }), CUSTOMER_MERGE_WORD);
    await user.click(submit);

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `POST /api${customerRoute}/merge`)?.body,
      ).toEqual({
        otherId: OTHER_ID,
        confirm: CUSTOMER_MERGE_WORD,
      }),
    );
    expect(await screen.findByText('Записи объединены.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Объединить клиентов' })).not.toBeInTheDocument(),
    );
  });

  it('says why two customers cannot be merged, and gives no way to do it', async () => {
    const api = signedIn(MANAGER);
    withMerge(api, previewOf({ refusal: 'channel', openDeals: null }));
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(
      await within(dialog).findByText(/у обоих клиентов есть один и тот же канал/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: /Напишите/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Объединить' })).not.toBeInTheDocument();
  });

  it('shows the refusal of the server when things changed in between', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    api.on('POST', `${customerRoute}/merge`, {
      status: 409,
      body: { statusCode: 409, code: CustomerMergeErrorCode.tags, message: 'No' },
    });
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);
    await user.type(within(dialog).getByRole('textbox', { name: /Напишите/ }), CUSTOMER_MERGE_WORD);
    await user.click(await within(dialog).findByRole('button', { name: 'Объединить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/больше 20 меток/);
  });

  it('asks for at least two letters before searching', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    const { user } = renderAt(page);
    await user.click(await screen.findByRole('button', { name: OPEN_BUTTON }));
    const dialog = await screen.findByRole('dialog', { name: 'Объединить клиентов' });

    await user.type(within(dialog).getByRole('textbox', { name: 'Найти клиента' }), 'A');

    expect(api.calls().filter((call) => call.route.endsWith('/merge-candidates'))).toEqual([]);
  });

  it('gives a manager no button: merging is an administrator’s', async () => {
    const api = signedIn(STAFF);
    withMerge(api);
    renderAt(page);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: OPEN_BUTTON })).not.toBeInTheDocument();
  });

  it('gives an erased customer no button', async () => {
    const api = signedIn(MANAGER);
    withCustomer(
      api,
      customerCard({ customer: customer({ erasedAt: AT, name: null, phone: null }) }),
    );
    renderAt(page);

    expect(
      await screen.findByText('Данные клиента удалены. Остался учёт сделок.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: OPEN_BUTTON })).not.toBeInTheDocument();
  });

  it('goes on to the record that stayed from the address of the one that went', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('GET', `/customers/${OTHER_ID}`, { status: 200, body: customerCard() });
    renderAt(`/customers/${OTHER_ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    await waitFor(() => expect(customerCalls(api).length).toBeGreaterThan(0));
  });

  it('offers no way back for a deal closed by a merge', async () => {
    const api = signedIn(STAFF);
    withDrawer(
      api,
      dealCard({ stage: 'lost', lostReason: 'merged', lostFromStage: 'lead', closedAt: AT }),
    );
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await screen.findByRole('dialog', { name: 'Сделка' });
    expect(await within(panel).findByText('Объединена с другой')).toBeInTheDocument();
    expect(
      within(panel).queryByRole('button', { name: 'Вернуть в работу' }),
    ).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/customer-merge.spec.tsx`

Expected: FAIL — кнопки нет. Настоящий вывод: ``Test Files  1 failed (1)`, `Tests  7 failed | 2 passed (9)` (прошли два теста, где кнопки и не должно быть)`.

- [ ] **Step 3: Написать окно**

Создайте `apps/admin/src/customers/use-merge.ts`:

```ts
import type { CustomerMergeRequest } from '@amin/contracts';
import { useDebouncedValue } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getMergeCandidates, getMergePreview, mergeCustomer } from '../api/customers.js';
import {
  customerCardKey,
  dealCardsKey,
  dealCountsKey,
  dealListsKey,
  todayKey,
} from '../deals/deals-keys.js';

/** How long the input settles before the search is asked. */
const SEARCH_DEBOUNCE_MS = 300;
/** The shortest search the API takes. */
const SEARCH_MIN = 2;

/** Under the card, so the live updates of the customer read them again. */
const mergeCandidatesKey = (id: string, q: string) =>
  [...customerCardKey(id), 'merge-candidates', q] as const;
const mergePreviewKey = (id: string, otherId: string) =>
  [...customerCardKey(id), 'merge-preview', otherId] as const;

export function useMergeCandidates(id: string, typed: string) {
  const [q] = useDebouncedValue(typed.trim(), SEARCH_DEBOUNCE_MS);
  return useQuery({
    queryKey: mergeCandidatesKey(id, q),
    queryFn: ({ signal }) => getMergeCandidates(id, q, signal),
    enabled: q.length >= SEARCH_MIN,
  });
}

export function useMergePreview(id: string, otherId: string | undefined) {
  return useQuery({
    queryKey: mergePreviewKey(id, otherId ?? ''),
    queryFn: ({ signal }) => getMergePreview(id, otherId ?? '', signal),
    enabled: otherId !== undefined,
  });
}

export function useMergeCustomers(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CustomerMergeRequest) => mergeCustomer(id, body),
    onSuccess: () => {
      for (const queryKey of [
        customerCardKey(id),
        dealListsKey(),
        dealCountsKey(),
        dealCardsKey(),
        todayKey(),
      ]) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
}
```

Создайте `apps/admin/src/customers/merge-customers.tsx`:

```tsx
import {
  CUSTOMER_MERGE_WORD,
  CUSTOMER_TAGS_MAX,
  type CustomerMergePreview,
  CustomerMergeErrorCode,
  CUSTOMER_MERGE_REFUSALS,
  type DealStage,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  List,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useMergeCandidates, useMergeCustomers, useMergePreview } from './use-merge.js';

type Party = CustomerMergePreview['survivor'];

/** The stages of a deal with a term of payment: the one that closes loses it (part 9). */
const BOOKED_ON: readonly DealStage[] = ['booked', 'paid', 'in_trip'];

/** The text for a refused merge, by the API's code. */
function mergeError(error: unknown, t: TFunction<'deals'>, common: TFunction): string {
  const refusal = CUSTOMER_MERGE_REFUSALS.find((name) =>
    isApiRequestError(error, CustomerMergeErrorCode[name]),
  );
  return refusal === undefined
    ? errorMessage(error, common)
    : t(`customer.merge.refusals.${refusal}`, { max: CUSTOMER_TAGS_MAX });
}

function PartyCard({ party, heading }: { party: Party; heading: string }) {
  const { t, common } = useDealsTranslation();
  const { customer } = party;
  const title = customerTitle(customer, common);
  return (
    <Paper withBorder p="sm">
      <Stack gap={4}>
        <Text size="xs" c="dimmed">
          {heading}
        </Text>
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {title}
        </Text>
        {customer.phone !== null && title !== formatPhoneNumber(customer.phone) && (
          <Text size="sm">{formatPhoneNumber(customer.phone)}</Text>
        )}
        <Group gap={4}>
          {party.channels.map((channel) => (
            <Badge key={channel} variant="light" color="gray">
              {common(`conversations.channels.${channel}`)}
            </Badge>
          ))}
        </Group>
        <Text size="xs" c="dimmed">
          {t('customer.merge.has', {
            conversations: party.conversations,
            leads: party.leads,
            deals: party.deals,
          })}
        </Text>
      </Stack>
    </Paper>
  );
}

/** What the merge will do, in words, and the confirmation of it. */
function Confirm({
  preview,
  otherId,
  survivorId,
  onDone,
}: {
  preview: CustomerMergePreview;
  otherId: string;
  survivorId: string;
  onDone: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const merge = useMergeCustomers(survivorId);
  const [typed, setTyped] = useState('');
  const confirmed = typed.trim().toLowerCase() === CUSTOMER_MERGE_WORD;
  const { other, refusal, openDeals } = preview;
  return (
    <Stack
      component="form"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed) merge.mutate({ otherId, confirm: typed }, { onSuccess: onDone });
      }}
    >
      <Group grow align="stretch">
        <PartyCard party={preview.survivor} heading={t('customer.merge.stays')} />
        <PartyCard party={other} heading={t('customer.merge.goes')} />
      </Group>
      {refusal !== null ? (
        <Alert color="orange" role="alert">
          {t(`customer.merge.refusals.${refusal}`, { max: CUSTOMER_TAGS_MAX })}
        </Alert>
      ) : (
        <>
          <List size="sm" spacing={4}>
            <List.Item>{t('customer.merge.moves')}</List.Item>
            <List.Item>
              {t('customer.merge.counts', {
                conversations: other.conversations,
                leads: other.leads,
                deals: other.deals,
                notes: other.notes,
                tags: other.tags,
              })}
            </List.Item>
            <List.Item>{t('customer.merge.fills')}</List.Item>
            {openDeals !== null && (
              <List.Item>
                {t('customer.merge.openDeals', {
                  kept: t(`stages.${openDeals.keptStage}`),
                  closed: t(`stages.${openDeals.closedStage}`),
                })}
              </List.Item>
            )}
            {openDeals !== null && BOOKED_ON.includes(openDeals.closedStage) && (
              <List.Item>
                {t('customer.merge.closedBooked', {
                  closed: t(`stages.${openDeals.closedStage}`),
                })}
              </List.Item>
            )}
            <List.Item>
              <Text fw={600} span size="sm">
                {t('customer.merge.final')}
              </Text>
            </List.Item>
          </List>
          <TextInput
            label={t('customer.merge.wordLabel', { word: CUSTOMER_MERGE_WORD })}
            value={typed}
            onChange={(event) => setTyped(event.currentTarget.value)}
            data-autofocus
          />
          {merge.error && (
            <Alert color="red" role="alert">
              {mergeError(merge.error, t, common)}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button type="submit" color="red" disabled={!confirmed} loading={merge.isPending}>
              {t('customer.merge.submit')}
            </Button>
          </Group>
        </>
      )}
    </Stack>
  );
}

/**
 * «Объединить с другим клиентом» (stage 8, part 9; the spec of the CRM, section 11.3): find the
 * other record, see what will happen on the real numbers, type the word. It cannot be undone, so
 * the window closes only by its own button, and nothing is sent before the word.
 */
export function MergeCustomersDialog({
  survivorId,
  onClose,
  onMerged,
}: {
  survivorId: string;
  onClose: () => void;
  onMerged: () => void;
}) {
  const { t, common } = useDealsTranslation();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string>();
  const candidates = useMergeCandidates(survivorId, query);
  const preview = useMergePreview(survivorId, chosen);
  return (
    <Modal
      opened
      onClose={onClose}
      title={t('customer.merge.title')}
      closeOnClickOutside={false}
      size="lg"
    >
      {chosen === undefined ? (
        <Stack>
          <Text size="sm">{t('customer.merge.intro')}</Text>
          <TextInput
            label={t('customer.merge.search')}
            description={t('customer.merge.searchHint')}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            data-autofocus
          />
          {candidates.isError && (
            <Alert color="red" role="alert">
              {errorMessage(candidates.error, common)}
            </Alert>
          )}
          {candidates.data?.items.length === 0 && (
            <Text c="dimmed" size="sm">
              {t('customer.merge.nothingFound')}
            </Text>
          )}
          {candidates.data?.items.map(({ customer, channels }) => {
            const title = customerTitle(customer, common);
            return (
              <Button
                key={customer.id}
                variant="default"
                justify="flex-start"
                fullWidth
                h="auto"
                py={6}
                styles={{
                  label: { whiteSpace: 'normal', overflowWrap: 'anywhere', textAlign: 'start' },
                }}
                onClick={() => setChosen(customer.id)}
              >
                {`${title}${customer.phone === null || title === formatPhoneNumber(customer.phone) ? '' : `, ${formatPhoneNumber(customer.phone)}`} · ${channels.map((channel) => common(`conversations.channels.${channel}`)).join(', ')}`}
              </Button>
            );
          })}
        </Stack>
      ) : (
        <Stack>
          {preview.isError && (
            <Alert color="red" role="alert">
              {errorMessage(preview.error, common)}
            </Alert>
          )}
          {preview.isPending && (
            <Center py="md">
              <Loader aria-label={common('app.loading')} />
            </Center>
          )}
          {preview.data !== undefined && (
            <Confirm
              preview={preview.data}
              otherId={chosen}
              survivorId={survivorId}
              onDone={() => {
                onMerged();
                onClose();
              }}
            />
          )}
          <Group>
            <Button variant="subtle" size="compact-sm" onClick={() => setChosen(undefined)}>
              {t('customer.merge.chooseAnother')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
```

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

edit('apps/admin/src/api/customers.ts', [
    ("  CustomerCardSchema,\n  type CustomerUpdate,\n",
     "  CustomerCardSchema,\n"
     "  type CustomerMergeCandidates,\n"
     "  CustomerMergeCandidatesSchema,\n"
     "  type CustomerMergePreview,\n"
     "  CustomerMergePreviewSchema,\n"
     "  type CustomerMergeRequest,\n"
     "  type CustomerMergeResponse,\n"
     "  CustomerMergeResponseSchema,\n"
     "  type CustomerUpdate,\n"),
    ("/** The tags to suggest for what is being typed. */\n",
     "/** Who the other customer of a merge can be. */\n"
     "export function getMergeCandidates(\n"
     "  id: string,\n"
     "  q: string,\n"
     "  signal?: AbortSignal,\n"
     "): Promise<CustomerMergeCandidates> {\n"
     "  return apiRequest(`${customerPath(id)}/merge-candidates?q=${encodeURIComponent(q)}`, {\n"
     "    schema: CustomerMergeCandidatesSchema,\n"
     "    signal,\n"
     "  });\n"
     "}\n\n"
     "/** What a merge with this customer would do now. */\n"
     "export function getMergePreview(\n"
     "  id: string,\n"
     "  otherId: string,\n"
     "  signal?: AbortSignal,\n"
     "): Promise<CustomerMergePreview> {\n"
     "  return apiRequest(`${customerPath(id)}/merge-preview?otherId=${encodeURIComponent(otherId)}`, {\n"
     "    schema: CustomerMergePreviewSchema,\n"
     "    signal,\n"
     "  });\n"
     "}\n\n"
     "/** `id` stays, `otherId` goes. It cannot be undone. */\n"
     "export function mergeCustomer(\n"
     "  id: string,\n"
     "  body: CustomerMergeRequest,\n"
     "): Promise<CustomerMergeResponse> {\n"
     "  return apiRequest(`${customerPath(id)}/merge`, {\n"
     "    method: 'POST',\n"
     "    body,\n"
     "    schema: CustomerMergeResponseSchema,\n"
     "  });\n"
     "}\n\n"
     "/** The tags to suggest for what is being typed. */\n"),
])
edit('apps/admin/src/i18n/ru-deals.ts', [
    ("      save: 'Сохранить',\n    },\n",
     "      save: 'Сохранить',\n    },\n"
     "    // The merge of two customers (stage 8, part 9).\n"
     "    merge: {\n"
     "      open: 'Объединить с другим клиентом',\n"
     "      done: 'Записи объединены.',\n"
     "      title: 'Объединить клиентов',\n"
     "      intro:\n"
     "        'Если один человек записан дважды (например, написал и в WhatsApp, и в Instagram), найдите вторую запись. Эта карточка останется, вторая запись будет удалена.',\n"
     "      search: 'Найти клиента',\n"
     "      searchHint: 'Имя или номер, не меньше двух знаков.',\n"
     "      nothingFound: 'Никого не нашлось.',\n"
     "      chooseAnother: 'Выбрать другого',\n"
     "      stays: 'Эта запись останется',\n"
     "      goes: 'Эта запись будет удалена',\n"
     "      has: 'Диалогов: {{conversations}}, заявок: {{leads}}, сделок: {{deals}}',\n"
     "      moves:\n"
     "        'Диалоги, заявки, сделки, заметки, метки и каналы связи второй записи перейдут к оставшейся. Клиент продолжит переписку там же.',\n"
     "      counts:\n"
     "        'Перейдёт: диалогов — {{conversations}}, заявок — {{leads}}, сделок — {{deals}}, заметок — {{notes}}, меток — {{tags}}.',\n"
     "      fills:\n"
     "        'Номер, имя, язык и источник возьмутся у второй записи, если у оставшейся их нет. Отличающиеся имена и источник будут записаны заметкой.',\n"
     "      openDeals:\n"
     "        'Останется сделка на стадии «{{kept}}». Вторая открытая сделка («{{closed}}») закроется с причиной «Объединена с другой»; её заявки перейдут к оставшейся и не будут отменены.',\n"
     "      closedBooked:\n"
     "        'Закрываемая сделка уже на стадии «{{closed}}»: её срок оплаты и напоминание о нём не перейдут, если оставшаяся сделка не на «Брони».',\n"
     "      final: 'Объединение нельзя отменить: разделить клиентов обратно будет невозможно.',\n"
     "      wordLabel: 'Напишите «{{word}}», чтобы подтвердить',\n"
     "      submit: 'Объединить',\n"
     "      refusals: {\n"
     "        same: 'Это одна и та же запись.',\n"
     "        erased: 'Данные одного из клиентов удалены: такую запись объединить нельзя.',\n"
     "        channel:\n"
     "          'Объединить нельзя: у обоих клиентов есть один и тот же канал. У одного клиента в канале может быть только один диалог.',\n"
     "        phone: 'Объединить нельзя: у клиентов разные номера телефона.',\n"
     "        tags: 'Объединить нельзя: вместе получится больше {{max}} меток. Уберите лишние в одной из карточек.',\n"
     "        busy: 'Сейчас AI отвечает этому клиенту. Попробуйте через минуту.',\n"
     "      },\n"
     "    },\n"),
    ("      noteForbidden: 'Удалить заметку может её автор или администратор',\n",
     "      noteForbidden: 'Удалить заметку может её автор или администратор',\n"
     "      merged: 'Сделка закрыта при объединении клиентов: её заявки перешли к другой сделке',\n"),
])
edit('apps/admin/src/deals/deals-error.ts', [
    ("  'noteForbidden',\n] as const", "  'noteForbidden',\n  'merged',\n] as const"),
])
edit('apps/admin/src/deals/deal-controls.tsx', [
    ("          {!erased && (\n            <Button size=\"compact-sm\" variant=\"default\" onClick={() => setReopening(true)}>\n",
     "          {!erased && card.lostReason !== 'merged' && (\n            <Button size=\"compact-sm\" variant=\"default\" onClick={() => setReopening(true)}>\n"),
])
edit('apps/admin/src/pages/customer-page.tsx', [
    ("import { Link, useParams, useSearchParams } from 'react-router';\n",
     "import { Link, Navigate, useParams, useSearchParams } from 'react-router';\n"),
    ("import { isApiRequestError } from '../api/client.js';\n",
     "import { isApiRequestError } from '../api/client.js';\nimport { useCurrentManager } from '../auth/session.js';\n"),
    ("/** The card of a deal: the conversation with it is heavy, a file of its own. */\n",
     "/** The window of a merge: rarely opened, a file of its own. */\n"
     "const MergeCustomersDialog = lazySection(() =>\n"
     "  import('../customers/merge-customers.js').then((module) => module.MergeCustomersDialog),\n"
     ");\n\n"
     "/** The card of a deal: the conversation with it is heavy, a file of its own. */\n"),
    ("  if (selected !== null && !drawerWanted) setDrawerWanted(true);\n",
     "  if (selected !== null && !drawerWanted) setDrawerWanted(true);\n"
     "  const me = useCurrentManager();\n"
     "  const [merging, setMerging] = useState(false);\n"
     "  const [merged, setMerged] = useState(false);\n"),
    ("  const card = customer.data;\n  const erased = card.customer.erasedAt !== null;\n  return (\n    <Stack>\n      {back}\n      <Profile card={card} />\n",
     "  const card = customer.data;\n"
     "  // A record merged into another: its address goes on to the one that stayed (part 9).\n"
     "  if (card.customer.id !== id) {\n"
     "    return <Navigate replace to={`/customers/${card.customer.id}`} />;\n"
     "  }\n"
     "  const erased = card.customer.erasedAt !== null;\n"
     "  return (\n"
     "    <Stack>\n"
     "      {back}\n"
     "      <Profile card={card} />\n"
     "      {merged && <Alert color=\"green\">{t('customer.merge.done')}</Alert>}\n"
     "      {!erased && me.data?.role === 'admin' && (\n"
     "        <Group>\n"
     "          <Button variant=\"default\" size=\"compact-sm\" onClick={() => setMerging(true)}>\n"
     "            {t('customer.merge.open')}\n"
     "          </Button>\n"
     "        </Group>\n"
     "      )}\n"
     "      {merging && (\n"
     "        <Suspense fallback={null}>\n"
     "          <MergeCustomersDialog\n"
     "            survivorId={card.customer.id}\n"
     "            onClose={() => setMerging(false)}\n"
     "            onMerged={() => setMerged(true)}\n"
     "          />\n"
     "        </Suspense>\n"
     "      )}\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тесты проходят, и прежние тесты карточек**

Run: `pnpm vitest run apps/admin/src/pages/customer-merge.spec.tsx apps/admin/src/pages/customer-page.spec.tsx apps/admin/src/pages/deal-drawer.spec.tsx apps/admin/src/realtime/realtime-customer.spec.tsx`

Expected: все проходят. Настоящий вывод: ``Test Files  4 passed (4)`, `Tests  45 passed (45)``.

- [ ] **Step 5: Типы и коммит**

Run: `pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json`

Expected: без ошибок. Настоящий вывод: `код 0`.

```bash
git add apps/admin
git commit -m "feat(admin): the merge of two customers in the card of a customer, confirmed by a word

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Черновик ответа по диалогу

Объединение делает вторую вкладку канала в карточке сделки: ветка дерева меняется, форма ответа создаётся заново. Черновик хранится вне формы.

Состояние держится в `useState` формы: через кеш запросов значение приходило бы в поле с задержкой и каретка прыгала бы в конец. Кеш запросов — только место, где черновик живёт, пока формы нет: его очищает выход из панели (`dropPreviousManagerData`), и в `localStorage` текст клиента не попадает.

**Files:**
- Create: `apps/admin/src/conversations/reply-draft.ts`, `apps/admin/src/pages/reply-draft.spec.tsx`
- Modify: `apps/admin/src/conversations/reply-form.tsx`

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/admin/src/pages/reply-draft.spec.tsx`:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  conversation,
  ID,
  message,
  OTHER,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { DEAL, dealCard, renderAt, withDrawer } from '../test/deals.js';
import { renderApp } from '../test/render-app.js';
import { dealCardKey } from '../deals/deals-keys.js';

const twoChannels = dealCard({
  conversations: [
    { id: ID, channel: 'whatsapp', status: 'open' },
    { id: OTHER, channel: 'instagram', status: 'open' },
  ],
});

const panelOf = () => screen.findByRole('dialog', { name: 'Сделка' });
const fieldIn = (panel: HTMLElement) =>
  within(panel).findByRole('textbox', { name: 'Ответ клиенту' });

/** The draft of a reply belongs to its conversation (stage 8, part 9; a carry-over of part 6). */
describe('the draft of a reply', () => {
  beforeAll(() => import('./deals-page.js'));

  function withTwo(api: ReturnType<typeof signedIn>) {
    withDrawer(api, twoChannels);
    withConversation(api, conversation({ id: OTHER, channel: 'instagram' }), [
      message({ text: 'Из Instagram' }),
    ]);
  }

  it('stays when the tab of the channel changes and comes back', async () => {
    const api = signedIn(STAFF);
    withTwo(api);
    const { user } = renderAt(`/deals?deal=${DEAL}`);
    const panel = await panelOf();

    await user.type(await fieldIn(panel), 'Почти готово');
    await user.click(within(panel).getByRole('tab', { name: 'Instagram' }));
    expect(await within(panel).findByText('Из Instagram')).toBeInTheDocument();
    expect(await fieldIn(panel)).toHaveValue('');

    await user.click(within(panel).getByRole('tab', { name: 'WhatsApp' }));

    await waitFor(async () => expect(await fieldIn(panel)).toHaveValue('Почти готово'));
  });

  it('stays when a second conversation appears', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    withConversation(api, conversation({ id: OTHER, channel: 'instagram' }), [
      message({ text: 'Из Instagram' }),
    ]);
    const { user, queryClient } = renderApp(`/deals?deal=${DEAL}`);
    const panel = await panelOf();
    await user.type(await fieldIn(panel), 'Черновик');

    // What a merge does: the card now has two conversations, and the tree goes another way.
    api.on('GET', `/deals/${DEAL}`, { status: 200, body: twoChannels });
    await queryClient.invalidateQueries({ queryKey: dealCardKey(DEAL) });
    await within(panel).findByRole('tab', { name: 'WhatsApp' });

    expect(await fieldIn(panel)).toHaveValue('Черновик');
  });

  it('is empty after the reply goes', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderAt(`/deals?deal=${DEAL}`);
    const panel = await panelOf();

    await user.type(await fieldIn(panel), 'Готово');
    await user.click(within(panel).getByRole('button', { name: 'Отправить' }));

    await waitFor(async () => expect(await fieldIn(panel)).toHaveValue(''));
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/admin/src/pages/reply-draft.spec.tsx`

Expected: FAIL — черновик пропадает при смене вкладки. Настоящий вывод: ``Test Files  1 failed (1)`, `Tests  2 failed | 1 passed (3)`: поле после смены вкладки и после появления второго диалога пустое (`Received:` пусто)`.

- [ ] **Step 3: Написать черновик**

Создайте `apps/admin/src/conversations/reply-draft.ts`:

```ts
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

const DRAFTS = ['reply-draft'] as const;
const draftKey = (conversationId: string) => [...DRAFTS, conversationId] as const;

/**
 * The text of a reply being written, per conversation (stage 8, part 9): it outlives the form,
 * which the tabs of the card of a deal and a second conversation of the customer create anew. The
 * form's own state answers each key at once; the cache of the queries only keeps the text while
 * there is no form, and signing out drops it with everything else.
 */
export function useReplyDraft(conversationId: string): [string, (text: string) => void] {
  const client = useQueryClient();
  const stored = () => client.getQueryData<string>(draftKey(conversationId)) ?? '';
  const [draft, setDraft] = useState(() => ({ conversationId, text: stored() }));
  const current =
    draft.conversationId === conversationId ? draft : { conversationId, text: stored() };
  if (current !== draft) setDraft(current);
  const setText = (text: string) => {
    setDraft({ conversationId, text });
    if (text === '') {
      client.removeQueries({ queryKey: draftKey(conversationId), exact: true });
      return;
    }
    // A query nobody watches would be collected in minutes; a draft waits as long as it takes.
    client.setQueryDefaults(DRAFTS, { gcTime: Number.POSITIVE_INFINITY });
    client.setQueryData(draftKey(conversationId), text);
  };
  return [current.text, setText];
}
```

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

edit('apps/admin/src/conversations/reply-form.tsx', [
    ("  const [text, setText] = useState('');\n", "  const [text, setText] = useReplyDraft(conversationId);\n"),
    ("import { EmojiPicker } from './emoji-picker.js';\n",
     "import { EmojiPicker } from './emoji-picker.js';\nimport { useReplyDraft } from './reply-draft.js';\n"),
])
print('edited')
PY
```

Expected: `edited`.

- [ ] **Step 4: Убедиться, что тесты проходят, и все тесты страницы диалога**

Run: `pnpm vitest run apps/admin/src/pages/reply-draft.spec.tsx apps/admin/src/pages/conversation-composer.spec.tsx apps/admin/src/pages/conversation-reply.spec.tsx apps/admin/src/pages/conversation-emoji.spec.tsx apps/admin/src/pages/deal-drawer.spec.tsx`

Expected: все проходят. Настоящий вывод: ``Test Files  5 passed (5)`, `Tests  25 passed (25)``.

- [ ] **Step 5: Типы и коммит**

Run: `pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json`

Expected: без ошибок. Настоящий вывод: `код 0`.

```bash
git add apps/admin
git commit -m "fix(admin): the draft of a reply belongs to its conversation: it stays through the tabs and a second conversation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Документы и итоговая сверка

**Files:**
- Modify: `docs/superpowers/specs/2026-11-09-crm-funnel-design.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-09-stage-8/README.md`
- Create: `docs/superpowers/plans/2026-11-09-stage-8/09-merge.md` (этот план)

Номера строк раздела 17 считает сам скрипт шага 1: строки идут после последней пронумерованной строки таблицы решений автора в основе, какой бы ни был её номер; он печатает, какие номера вышли (`section 17: rows …`).

- [ ] **Step 1: Документы**

```bash
python3 - <<'PY'
import re
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

def after_line(path, start, added):
    file = Path(path)
    lines = file.read_text().split('\n')
    found = [index for index, line in enumerate(lines) if line.startswith(start)]
    if len(found) != 1:
        raise SystemExit(f'{path}: no single line for: {start}')
    lines[found[0] + 1:found[0] + 1] = added
    file.write_text('\n'.join(lines))

CRM = 'docs/superpowers/specs/2026-11-09-crm-funnel-design.md'
edit(CRM, [
    ("| `POST /customers/:id/merge` | Объединение (часть 9, раздел 11.3) |\n",
     "| `POST /customers/:id/merge` | Объединение (часть 9, раздел 11.3): `{ otherId, confirm }`, `:id` остаётся; только `admin` (решение владельца 2026-11-10) |\n"
     "| `GET /customers/:id/merge-preview`, `GET /customers/:id/merge-candidates` | Что сделает объединение; поиск второго клиента по имени и номеру **[решение автора]** |\n"),
    ("`POST /customers/:id/merge { otherId }`, оба клиента не стёрты, клиенты не совпадают. Блокировки — как в стирании (`lockIdentities`, клиенты в порядке id). Двух диалогов в одном канале у клиента быть не может: при совпадении канала — отказ 409.",
     "`POST /customers/:id/merge { otherId, confirm }`, оба клиента не стёрты, клиенты не совпадают. `:id` остаётся, `otherId` удаляется **[решение автора]**. Блокировки **[решение автора]**: записи обоих (advisory-блокировка `customer:<id>` по id; стирание берёт её же для своего клиента) → идентичности обоих (`lockIdentities`; перечитываются, пока не останется новых) → диалоги обоих `FOR NO KEY UPDATE` по id (пока на диалогах второй записи идёт ход AI — отказ 409 `CUSTOMER_MERGE_BUSY`) → клиенты `FOR UPDATE` по id → сделки → заявки. Порядок «диалог раньше клиента» обратен стиранию намеренно: ответ AI держит диалог и пишет клиента, а `FOR NO KEY UPDATE` не мешает внешним ключам задачи `deal.sweep` (план части 9). Двух диалогов в одном канале у клиента быть не может: при совпадении канала по диалогам или идентичностям — отказ 409 (по идентичностям — **[решение автора]**, принято владельцем 2026-11-10)."),
    ("Основная заявка, сумма и даты оставшейся сделки пересчитываются по обычному правилу (разделы 4.1 и 5.3).\n",
     "Основная заявка, сумма и даты оставшейся сделки пересчитываются по обычному правилу (разделы 4.1 и 5.3).\n\n"
     "Решения владельца 2026-11-10: объединяет только `admin` (маршрут, предпросмотр, поиск, кнопка; менеджеру 403); `consent_at` — более раннее из двух (**показать юристу**: согласие одной записи переходит к объединённой).\n\n"
     "Уточнения части 9 **[решение автора]**; отказы 409, след после стирания, заметка о непереехавших значениях, удаление картинки и отказ при метках сверх 20 приняты владельцем 2026-11-10:\n\n"
     "- След — таблица `customer_merges` (миграция `0048`): какая запись ушла, в какую, кто, числа; ни имён, ни номеров, стирание её не трогает. Повтор отвечает 200 с `alreadyMerged`; `GET /customers/:id` ушедшей записи отдаёт карточку оставшейся, панель переходит на её адрес.\n"
     "- Подтверждение — слово «объединить» в окне и в теле запроса.\n"
     "- Запись клиента: имена, номер, язык — у оставшегося, иначе у второго; источник — у оставшегося, иначе у второго, уточнение идёт за источником. Значения второго, которые не перешли, — заметкой менеджера на оставшемся.\n"
     "- Два разных номера — 409; метки вместе больше 20 — 409, без обрезки; ход AI на диалогах второй записи — 409 `CUSTOMER_MERGE_BUSY`.\n"
     "- Картинка профиля второго удаляется после коммита; если у оставшегося её не было, `whatsapp.contacts` спросит заново.\n"
     "- Оставшаяся сделка берёт ответственного и (на `booked`) срок оплаты закрытой, если у неё пусто; если закрываемая уже на «Брони» или дальше, окно предупреждает, что её срок оплаты может не перейти; `touched_at` — время объединения (таймер «застряла» начинается заново); `synced_at` пустеет; проигравшая — запись `lost`, оставшаяся — запись `comment`.\n"
     "- Сделку с причиной `merged` нельзя вернуть в работу: 409 `DEAL_MERGED`.\n"
     "- Поиск второго клиента: до 10 совпадений, не короче двух знаков, стёртых нет.\n"
     "- Черновик ответа ключён по диалогу и живёт до отправки или выхода из панели.\n"),
])
# Section 17: the rows go after the last numbered one, whatever its number is in the base.
ROWS = [
    ("Объединение клиентов — только `admin`: маршрут, предпросмотр, поиск и кнопка; менеджеру 403 (**решение владельца 2026-11-10**, вопрос 10 карты)", "10, 11.3"),
    ("`consent_at` при объединении — более раннее из двух (**решение владельца 2026-11-10**; показать юристу)", "11.3"),
    ("Объединение: `:id` остаётся, `otherId` удаляется; подтверждение словом и в запросе", "11.3"),
    ("Порядок блокировок объединения: записи клиентов (advisory, их же берёт стирание) → идентичности → диалоги `FOR NO KEY UPDATE` → клиенты → сделки → заявки", "11.3"),
    ("След `customer_merges`: только id и числа, остаётся после стирания; повтор — `alreadyMerged`; адрес ушедшей записи ведёт к оставшейся (принято владельцем 2026-11-10)", "11.3"),
    ("`GET /customers/:id/merge-preview` и `merge-candidates` для окна объединения", "7, 11.3"),
    ("Отказ 409 при совпадении канала и по идентичностям; разные номера — отказ 409 (принято владельцем 2026-11-10)", "11.3"),
    ("Метки вместе больше 20 — отказ 409, не обрезка (принято владельцем 2026-11-10)", "11.3"),
    ("Поля клиента: у оставшегося, иначе у второго; уточнение за источником", "11.3"),
    ("Не перешедшие имя и источник записываются заметкой на оставшемся (принято владельцем 2026-11-10)", "11.3"),
    ("Файл картинки второго удаляется; профиль спрашивается заново (принято владельцем 2026-11-10)", "11.3"),
    ("Оставшаяся сделка берёт ответственного и срок оплаты проигравшей, если пусто", "11.3"),
    ("Сделку с причиной `merged` вернуть нельзя", "5.7, 11.3"),
    ("Запись имени клиента и обновление диалогов — две записи, не одна транзакция", "11.3"),
    ("Черновик ответа ключён по диалогу, не хранится вне вкладки", "8.4"),
    ("Ход AI на диалогах второй записи (`ai_turns.status = 'running'`, аренда не истекла) — отказ 409 `CUSTOMER_MERGE_BUSY`: иначе ход теряет заявку и падает целиком", "11.3"),
    ("Закрываемая сделка на «Брони» или дальше: окно предупреждает, что её срок оплаты и напоминание не перейдут, если оставшаяся не на «Брони»; отказывать ли — вопрос владельцу", "11.3"),
    ("Объединение и стирание сначала берут advisory-блокировку записи клиента (`customer:<id>`): у клиента без идентичностей иначе ничто не ставит их одно за другим", "11.3, 13"),
    ("Объединение и стирание блокируют идентичности циклом перечитывания (`lockIdentitiesOfCustomers`), пока новых не останется: сообщение, записанное, пока они ждали, могло добавить клиенту идентичность, и следующее сообщение под ней иначе писало бы в стёртого клиента", "11.3, 13"),
]
crm = Path(CRM)
lines = crm.read_text().split('\n')
head = lines.index('## 17. Сводка решений автора')
coordinator = next(i for i in range(head, len(lines)) if lines[i].startswith('Решения координатора'))
numbered = [i for i in range(head, coordinator) if re.match(r'^\| \d+ \|', lines[i])]
last = numbered[-1]
first = int(re.match(r'^\| (\d+) \|', lines[last]).group(1)) + 1
lines[last + 1:last + 1] = [f'| {first + k} | {what} | {where} |' for k, (what, where) in enumerate(ROWS)]
crm.write_text('\n'.join(lines))
print('section 17: rows', first, 'to', first + len(ROWS) - 1)
MAIN = 'docs/superpowers/specs/2026-10-05-travel-platform-design.md'
edit(MAIN, [
    ("иначе это две записи, которые менеджер может объединить вручную.",
     "иначе это две записи, которые администратор может объединить вручную (этап 8, часть 9: только вручную, с подтверждением; при совпадении канала — отказ)."),
    ("| `POST /customers/:id/merge` | Объединение дублей (этап 8, часть 9) |\n",
     "| `POST /customers/:id/merge`, `GET /customers/:id/merge-preview`, `GET /customers/:id/merge-candidates` | Объединение дублей (этап 8, часть 9): только `admin` (решение владельца 2026-11-10), подтверждение словом «объединить», необратимо; `:id` остаётся. Предпросмотр и поиск второго клиента |\n"),
])
after_line(MAIN, '- Стирание и CRM (этап 8):', [
    "- Объединение клиентов (этап 8, часть 9): только действием администратора (`admin`), с подтверждением; необратимо. Всё переходит к оставшейся записи одной транзакцией, след — `customer_merges` (id и числа). Стирание оставшейся записи стирает перенесённое.",
])
MAP = 'docs/superpowers/plans/2026-11-09-stage-8/README.md'
edit(MAP, [
    ("| 10 | Кто может объединять клиентов? | **Обе роли**, как в основной спецификации; действие необратимо, с подтверждением | 9 |\n",
     "| 10 | Кто может объединять клиентов? | **Только `admin`** (решение владельца 2026-11-10); действие необратимо, с подтверждением | 9 |\n"),
    ("Разнести запись клиента и обновление диалогов на две транзакции | Раздел 8 карты |\n",
     "Разнести запись клиента и обновление диалогов на две транзакции | Закрыто в части 9 (две записи) |\n"),
    ("| Часть 8 | Объединение: метки двух клиентов вместе могут превысить 20 — обрезать или отказать; `PATCH /customers/:id` держит клиента `FOR NO KEY UPDATE` | Часть 9 |\n",
     "| Часть 8 | Объединение: метки двух клиентов вместе могут превысить 20 — обрезать или отказать; `PATCH /customers/:id` держит клиента `FOR NO KEY UPDATE` | Часть 9 |\n"
     "| Часть 9 | Панели, открытые в момент объединения: у карточки второй записи перечитывание уводит на оставшуюся; форма правки, начатая на удалённой записи, получит 404 | Принято |\n"
     "| Часть 9 | Стирание читает идентичности один раз до блокировок | Закрыто в части 9: стирание и объединение берут блокировку записи `customer:<id>` и блокируют идентичности циклом перечитывания (`lockIdentitiesOfCustomers`); гонка стирания с сообщением под новой идентичностью (с этапа 6) закрыта тестом |\n"
     "| Часть 9 | Закрываемая сделка на «Брони» или дальше: сейчас только предупреждение в окне; отказывать ли в объединении | Вопрос владельцу |\n"
     "| Часть 9 | Основная заявка после объединения — самая новая неотменённая (4.1): у сделки на «Брони» и дальше может стать основной заявка «в работе» вместо забронированной; считать ли основную среди забронированных и оплаченных | Вопрос владельцу |\n"
     "| Часть 9 | Второй круг блокировок идентичностей (объединение и стирание) может встретить сообщение под двумя идентичностями: 40P01, одна транзакция снимается — сообщение обработчик повторит, объединение или стирание вернёт 500 и администратор повторит (проба 2026-11-12). Вариант: со второго круга `pg_try_advisory_xact_lock`, при неудаче — отказ `busy` | Раздел 8 карты |\n"
     "| Часть 9 | Предупреждение о сроке оплаты показывается и для закрываемой сделки на «Оплате» и «В поездке», где срока обычно нет; уточнить вместе с ответом владельца | Вопрос владельцу |\n"
     "| Часть 9 | Стирание клиента, которому бот отправлял фото отеля ссылкой, падало 500 (`23514`, `attachments_source_url_check`): вложение получало `expired`, но сохраняло `source_url` (найдено на сервере 2026-11-12) | Закрыто в части 9: стирание очищает `source_url`, тест |\n"
     ),
    ("(следующие части добавляются по мере слияния)\n",
     "**Часть 9 (объединение клиентов), не слита: ждёт проверки.** План `09-merge.md`, 6 задач, миграция `0048_customer_merges`. Применена автором один раз на `256b612`; полный `pnpm check`: 3 падения из 4543, `samo-prices` под нагрузкой и два ожидания числа миграций и индексов (исправлены); `pnpm build` — 0, основной файл 136 660 байт (+412), `e2e-smoke.sh` — `4 passed`. Объединяет только `admin` (решение владельца 2026-11-10). Итоги проверки дописываются при слиянии.\n\n(следующие части добавляются по мере слияния)\n"),
])
print('edited')
PY
```

Expected: `section 17: rows N to N+17` и `edited`. Настоящий вывод: ``section 17: rows 72 to 86`, `edited`` (до исправлений проверки; три строки 87–89 внесены правкой исправлений).

- [ ] **Step 2: Пустой diff по путям AI**

Run: `git diff main -- apps/api/src/ai apps/api/src/channels/message-sender.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/conversations/conversations-store.ts | wc -l`

Expected: `0`. Настоящий вывод: `0`.

- [ ] **Step 3: Полная проверка**

Run: `pnpm check`

Expected: код 0 или разобранные падения только под нагрузкой. Настоящий результат: (один полный прогон, на `a3e3ff1` с правками документов задачи 6) типы, линтер и формат прошли; `Test Files  3 failed | 451 passed (454)`, `Tests  3 failed | 4540 passed (4543)`. `samo-prices.spec.ts › a large answer` — из списка падений под нагрузкой, отдельно с `--maxWorkers=2` `Tests  60 passed (60)`. Два настоящих: `hotel-tables.int-spec.ts` (миграции от `0040` — 9, а не 8) и `schema.int-spec.ts` (индекс `customer_merges_pkey`) — ожидания про число миграций и индексов; правка внесена в шаг 7 задачи 1 и отдельным коммитом `9380cf0`, оба файла — `Tests  18 passed (18)`. Полный прогон не повторялся, его делает CI. Полный прогон не повторяется (`PROCESS.md`, один раз у автора), его делает CI.

- [ ] **Step 4: Сборка, размер основного файла, e2e**

```bash
pnpm build > /dev/null && main=$(grep -o 'assets/index-[^"]*\.js' apps/admin/dist/index.html) && echo "$main $(gzip -9 -c "apps/admin/dist/$main" | wc -c)"; ls apps/admin/dist/assets | grep -E 'merge-customers|customer-page'; grep -l 'Объединение нельзя отменить' apps/admin/dist/assets/*.js; bash scripts/e2e-smoke.sh
```

Expected: основной файл — не больше чем на 1 000 байт `gzip -9` больше числа до части (`136248`, сборка `main` перед задачей 1); есть отдельный файл `merge-customers-…js`; `grep -l` не называет `index-…js` (окно и тексты ленивые); `e2e-smoke` зелёный, `migrate: "applied":49`. Настоящий вывод: `pnpm build` — код 0; `assets/index-DzNwQqdc.js   136660` (+412 байт при пределе 1 000); отдельный файл `merge-customers-vvumzeVG.js`, 1 991 байт `gzip -9`; текст окна только в ленивом `deals-i18n-…js`; `migrate: "applied":49`, `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 5: Сверка файлов с планом**

Run: `node "/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools/check-files.mjs" docs/superpowers/plans/2026-11-09-stage-8/09-merge.md .`

Expected: `0 problem(s)`. Настоящий вывод: `17 files, 0 problem(s)`.

- [ ] **Step 6: Коммит**

```bash
git add docs apps packages
git commit -m "docs(crm): the merge of customers in the specs, the carry-overs of part 9, the numbers of the plan

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
