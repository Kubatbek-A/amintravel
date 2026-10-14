# Этап 4, часть 7. Замечания владельца после живой проверки — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` ca72618** (части 1–6 этапа 4 слиты и выложены; живая проверка части 6 прошла с владельцем). План написан по ca72618 и один раз применён к рабочей ветке `stage-4-part-7` от ca72618 (`PROCESS.md`, шаг 1).

**Goal:** Исправить четыре замечания владельца после живой проверки (2026-10-14; диагностика координатора — с файлами и счётными запросами к серверу). (1) «Когда клиент отправляет сразу несколько фото, первым выходит пустое сообщение»: шапка альбома GOWS не сохраняется как сообщение и не запускает ни ход AI, ни счётчик непрочитанных; геолокация, контакт, опрос, событие — `other` с заглушкой в админке; 5 уже сохранённых пустых строк исправляет миграция данных. (2) «Не видно, прочитаны сообщения или нет»: галочки у исходящих (✓, ✓✓, синие ✓✓, ⚠); сообщение с телефона сохраняется со статусом из `ack` события; 21 застрявшее «отправлено» исправляет та же миграция. (5) «Нет модалки с подробными деталями тура»: «Подробнее о туре» в поиске, в заявке и в диалоге — из того, что уже хранится, плюс поля, которые SAMO уже присылает в ответе цен. (6) «Фильтрация по валюте не работает, неправильно конвертирует»: конвертация проверена на настоящих числах — верна; ошибка в том, что без курса бюджет молча не применялся — теперь об этом говорят ответ поиска, AI и админка, а в списке валют бюджета — только применимые. Замечания 3 и 4 (инструкции и база знаний AI) — этап 5, ждут ответа владельца.

**Architecture:** API: `waha-events.ts` — `isAlbumHead` (узкое чтение `_data.Info.MediaType`/`_data.Message.albumMessage`), `typeOf` → `other` без текста и файла, `receiptOf` (`ack` → `delivered`/`read`), `PhoneMessage.status` в `ConversationsStore`; сверка пропускает шапку альбома и хранит `ack`. Рукописная миграция данных `0028_message_repair`. SAMO: `PriceSchema` читает `hnights`, `hotelUrl`/`tourUrl` (только `https`), `attributes`, примечания, СПО, отмену, `partnerIncoming`, `flightData` → `details` (`offers.raw`). `GET /api/offers/:id` (`toOfferDetails`: `raw` узкой схемой по полю) и `GET /api/conversations/:id/offers` (`ShownOffersController` над `ConversationOffers.latest`). Бюджет: `missingBudgetRates` (по `SearchStore.currencies` — `GROUP BY currency` предложений поиска) в `SearchService.#results` → `SearchResults.budgetMissingRates` и `budget_missing_rates` у `search_tours`; `budgetCurrenciesOf` → `GET /api/search/budget-currencies`. Админка: галочки в `StatusLine`, заглушка в `message-item.tsx`; `offer-details.tsx` (`OfferCard`, `OfferDetailsView`, `OfferDetailsModal`), `shown-offers.tsx` («Предложения клиенту»), предупреждение о бюджете в `search-results.tsx`, валюты в `search-form.tsx`, разряды бюджета в `search-form-values.ts`.

**Tech Stack:** то же, что в частях 1–6 (Node.js 24, TypeScript 6, NestJS 12, zod 4.6, Drizzle 0.45, drizzle-kit 0.31, PostgreSQL 18, React 19, Mantine 9, TanStack Query 5, Vitest 5, happy-dom, Playwright). Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 5–6 («Поиск»: курс сома, бюджет), 8 («Каналы»: формы сообщений, статусы), 9 («Админка»: «Диалоги», «Поиск туров», «Заявки»). Карта этапа: `docs/superpowers/plans/2026-10-13-stage-4/README.md` — разделы 4, 5, 10. Образец — `06-live-check.md` и `../2026-10-09-stage-3/04b-live-fixes.md`. Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по ca72618: файл, который план заменяет целиком, — это файл ca72618 (или предыдущей задачи плана) с правками плана; код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к рабочей ветке `stage-4-part-7` от ca72618 задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, команды — как написаны), коммит на задачу; строки `Tests`, `Test Files`, описания падений и вывод drizzle-kit ниже — из этого прогона (прогон дважды прерывался обрывом сети — продолжен с того же места, рабочие правки сверены с планом `check-files.mjs`, 0 расхождений; второго прогона нет). Перед прогоном блоки выровнены Prettier (только переносы строк). Отступления прогона — исправлены в тексте плана, файлы записаны из плана заново (`apply-step.mjs` того же шага): (1) задача 4: тест `samo-prices.spec.ts › a large answer` (2 000 цен) отдельно дал ~500 мс вместо ~70 — схема особенностей отеля строилась на каждый элемент, а ссылка `http://` разбиралась как URL; теперь имя особенности читается без схемы (`featureName`), а ссылка сначала проверяется на `https://` как текст — ~110 мс (предел теста — 250); (2) задача 6, `pnpm lint` (`no-unsafe-assignment`): ответ `budget-currencies` в тесте читается через схему; (3) задача 7: `pnpm lint` (`no-irregular-whitespace`) — пробелы в регулярном выражении `budgetText` записаны экранами `\u00A0`, `\u202F` (и в тесте); полный `pnpm check` уронил `search-form-values.spec.ts › refuses a budget that is not a number` (`1 000` теперь число) — файл вошёл в задачу 7 с отказом на `10 00`, его хэш — в сверку основы. Ложные падения полного `pnpm check` на медленной машине (отдельно проходят, затем `pnpm build` — код 0): `samo-prices.spec.ts › a large answer` в задачах 1, 2, 4–7 (269–359 мс под нагрузкой всего набора; падал и на коде ca72618 — задача 1), `search-page.spec.tsx › shows a loader …` в задаче 7. В таблице ниже — числа полного прогона без ложных падений. Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи, весь набор — в `pnpm check` каждой задачи. Документы (задача 8) — правкой скриптом с точными строками.

**Решения части** (направление — задание координатора; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | восемь задач: формы WhatsApp и статус с телефона (API); миграция данных; галочки и заглушка; поля SAMO; API карточки и предложений диалога; бюджет без курса (API и AI); админка карточки и бюджета; документы | — |
| Альбом | шапка альбома — **не сообщение** (как неинтересное событие); `_data` читается только ради её признака, узкой схемой, без отказа события; документированного признака нет | задача 1 |
| Пустое без файла | `other` для любой формы без текста и без файла (геолокация, контакт, опрос, событие, будущие формы) | задачи 1, 3 |
| Статус с телефона | вариант А диагностики: документированное поле `ack` (`delivered`/`read`; меньше — `sent`), без поиска квитанций по `jsonb` при каждом сообщении | задача 1 |
| Разовая правка | **миграция данных `0028_message_repair`** (рукописная, схема не меняется): по сохранённым событиям самих сообщений — шапка альбома удаляется, прочие пустые тексты — `other`, `sent` с сохранённой квитанцией — `delivered`/`read`; тест на настоящих формах | задача 2 |
| Галочки | 🕓 ✓ ✓✓ синие ✓✓, ⚠ перед причиной ошибки; слово статуса — `aria-label` и подсказка; в списке диалогов — нет (перенос) | задача 3 |
| Поля SAMO | в `offers.raw`, без миграции схемы и новых методов; ссылки — только `https://`; примечания — до 1 000 знаков; AI их не получает (перенос) | задача 4 |
| Карточка тура | отдельный маршрут `GET /api/offers/:id` (страница результатов не растёт); `raw` — узкой схемой по полю; список предложений диалога — `GET /api/conversations/:id/offers`, последние 50 | задачи 5, 7 |
| Бюджет без курса | `budgetMissingRates` в ответе поиска (считается при чтении, и из кеша), `budget_missing_rates` у AI, предупреждение в админке; валюты бюджета — сом, доллар и валюты с курсом | задачи 6, 7 |
| Конвертация | проверена на настоящих числах — **ошибки нет**; тесты проходят и до правки | задача 6 |
| Миграция | `0028_message_repair` — только данные (номер — от координатора) | задача 2 |

**Вопросы владельцу** (координатор передаёт после слияния; записаны в «Переносы из части 7 (план)»): (1) включены ли «Отчёты о прочтении» на номере турфирмы и у тестового клиента — иначе синих галочек не будет (на сервере ни одной квитанции прочтения наших сообщений); (2) задать ли курсы USD, EUR, KZT, RUB в «Настройки → Бизнес» и нужен ли автокурс НБКР; (3) что ещё нужно в «полной информации» тура (рейсы и время, трансфер, страховка, фото и описание отеля — в ответе цен SAMO этого нет); (4) показывать ли новые поля карточки AI. Решения автора, о которых стоит знать владельцу: шапки альбомов удалены из базы (а не превращены в заглушку); бюджет в валюте без курса по-прежнему не отбрасывает туры, но об этом теперь говорят.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2765 passed (2765)` и `Test Files  252 passed (252)` (`main` ca72618; полный прогон этой машины дал одно ложное падение — `manager-actions.spec.tsx`, `1 failed | 2764 passed (2765)`, известное по частям 5–6). Числа — из прогона плана:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 2776 и 253 |
| 2 | 2777 и 254 |
| 3 | 2780 и 255 |
| 4 | 2783 и 255 |
| 5 | 2787 и 256 |
| 6 | 2801 и 258 |
| 7 | 2812 и 260 |
| 8 | 2812 и 260 |

**Часть готова, когда** задачи 1–8 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, `pnpm --filter @amin/api db:check` — без замечаний, `pnpm build && bash scripts/e2e-smoke.sh` — все строки как ожидаются, `check-files.mjs` — 0 расхождений. Выкладка не меняется: новых переменных и сервисов нет; миграция `0028` применяется при выкладке как обычно.

## Global Constraints

Правила этапов 1–3 и частей 1–6 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Карточка тура ничего не спрашивает у поставщика; ссылки поставщика — только `https://`, открываются в новой вкладке с `rel="noopener noreferrer"`.
2. **Тесты не обращаются к OpenAI, WAHA и поставщикам** и к сети наружу; `.env`, `/opt/amin/.env` и `connections.md` не читаются.
3. **`_data` WAHA** читается только ради признака шапки альбома, узкой схемой; ни одно событие не отвергается из-за `_data` или `ack`.
4. **Миграция `0028` меняет только строки, которые сделал старый код**, по сохранённым событиям самих сообщений; схема не меняется; повторный запуск ничего не находит.
5. **Журналы и ответы — без текстов клиента и номеров**, как раньше.

## Review Focus

1. **Альбом и формы** (Task 1): `keeps no message for the head of an album…`, `reads a location, a contact, a poll and an event as other…`; сверка не добавляет шапку (`adds no event for the head of an album…`).
2. **Статус с телефона** (Task 1): `ack` другой формы не отвергает сообщение; статус только растёт.
3. **Миграция данных** (Task 2): удаление только шапок альбома с сохранённым событием; `sent` → `delivered`/`read` только по нашим квитанциям (`fromMe = true`); `failed` не трогается.
4. **Ссылки поставщика** (Tasks 4, 5, 7): только `https://`, `rel="noopener noreferrer"`.
5. **Бюджет** (Task 6): `budgetMissingRates` и для результата из кеша; направление пересчёта и округление.
6. **Админка** (Tasks 3, 7): галочки по `aria-label`; карточка читается только при открытии.

---
### Task 1: WhatsApp: шапка альбома не сохраняется, сообщение без текста и файла — `other`, сообщение с телефона — со статусом, который у него уже есть

Замечания владельца 1 и 2 (диагностика 2026-10-14). **Альбом.** Когда клиент отправляет сразу несколько фото, GOWS сначала присылает сообщение-шапку альбома: `hasMedia = false`, пустой `body`, а в `_data` (собственное сообщение движка) — `Info.MediaType = collection` и `Message.albumMessage` (сколько фото и видео придёт следом); сами фото приходят следом отдельными `message.any`. Шлюз читал шапку как пустой `text`: она сохранялась, давала +1 к непрочитанным, запускала ход AI с пустой репликой клиента и в «Диалогах» была пустым пузырём перед фото. Теперь шапка альбома — не сообщение (`isAlbumHead`, единственное место, где читается `_data`, узкой схемой с пределами; документированного признака альбома у WAHA нет): шлюз отдаёт ничего, как для неинтересного события, сверка (`channel.reconcile`) её тоже не добавляет, и проверка потерянных сообщений (`LostMessages`, «Каналы» и «Обновить») её событие не считает потерянным. **Прочие виды без медиа и без текста** — геолокация, контакт, опрос, событие и любая будущая форма — сохраняются как `other` (без текста), а не как пустой `text`: админка покажет заглушку (задача 3), AI уже читает `[вложение]`. **Статус сообщения с телефона.** 21 сообщение менеджера с телефона навсегда осталось «отправлено»: квитанция DEVICE пришла и была применена к ничему раньше, чем сообщение попало в базу (сверка или «Обновить» добавили его после окна повторов `MISSING_RETRY_WINDOW_MS`). Документированное поле `ack` у `WAMessage` есть и в `message.any`, и в списке сообщений WAHA, которым пользуется сверка: сообщение с телефона теперь сохраняется сразу со статусом `delivered` или `read`, если `ack` его уже говорит (`receiptOf`; `ack` другой формы не читается и не делает сообщение формой, которую шлюз отвергает), иначе — `sent`, как раньше. Сверка сохраняет `ack` в своём событии. Квитанции после этого применяются как раньше (статус только растёт).

**Files:**
- Modify: `apps/api/src/channels/whatsapp/waha-events.ts` (весь файл), `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts` (весь файл), `apps/api/src/conversations/conversations-store.ts` (весь файл), `apps/api/src/channels/whatsapp/lost-messages.ts` (весь файл)
- Test: `apps/api/test/waha-message-forms.int-spec.ts` (новый), `apps/api/test/whatsapp-losses.int-spec.ts` (весь файл)

**Interfaces:**
- Produces: `isAlbumHead(message: WahaMessage): boolean` (`waha-events.ts`); `PhoneMessage.status?: 'delivered' | 'read'` (`conversations-store.ts`).

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` ca72618: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
87f2b977f1bb8e9b41f1feebd7abce048e2416d1 apps/api/src/channels/whatsapp/waha-events.ts
a2ed650a37f8dc5aed829ae17322b5196f94e1fa apps/api/src/conversations/conversations-store.ts
9d2cdc3b5a57de995bb826a47534d53b1100048b apps/api/src/channels/whatsapp/whatsapp-reconcile.ts
5bf4afc654002345fec3a1cdff789078fc851f13 apps/api/src/channels/whatsapp/lost-messages.ts
140e4c7ba1e3bb1e7714c5fe16389c9b4542b3e4 apps/api/test/whatsapp-losses.int-spec.ts
1e37c7fe14e9cf7d21a158e29eb6a22ffc05f2f4 apps/api/test/migrate.int-spec.ts
8e4be4f1232a598621181ffae1a8f1faaec7120e apps/admin/src/pages/conversations-page.spec.tsx
99353717f290d07acf69cbe8775289ae508daa47 apps/admin/src/conversations/message-item.tsx
5ddf28bbb303d6d0259c9368bb8aed774bfaf53c apps/admin/src/i18n/ru.ts
9b323a7df8e31e9ca20162b80f404ff0eafb7296 apps/api/src/suppliers/samo/samo-prices.spec.ts
825c9801e90884dfca12476100cacc5b418b9519 apps/api/src/suppliers/travel-supplier.ts
c53fb40f40ef75cfb1f217e3e231fcedb228a4f0 apps/api/src/suppliers/samo/samo-prices.ts
66aad249d5e5650c2c35affb207e911ec222bfe4 packages/contracts/src/index.ts
ae8b0cf6ff937c229f12cc4c693c92632fd490a4 apps/api/src/search/search-store.ts
c569fafb8410d482468c2e209ca8bd720a539e8d apps/api/src/search/search.controller.ts
63bd447c5499f613a98b090c9d25033bf72a8e16 apps/api/src/ai/ai-admin.module.ts
f0b6e18b8ed63ef35fa518acbbae6ba8b717d48f apps/api/src/ai/ai-tools.spec.ts
5cfed395549cbf29bebffa854ec100612c2e0c43 packages/contracts/src/search.ts
24a419886e07bfbf9609f8ab47b6b908ddfe6f27 apps/api/src/search/search-results.ts
aec5eb9915c0608e22014410f106e811bd02f980 apps/api/src/search/search.service.ts
1559a6a619fbe526f9efbe7ade8ed4f564c36a10 apps/api/src/search/search-options.controller.ts
fccd52dd6539e54e498980c0840712cd8c513942 apps/api/src/ai/ai-tools.ts
a0f661dab5b665e24980e02b96892ccc4b25f0c9 apps/admin/src/api/search.ts
c1c677098e93060fc424eaf9b67adad681be736a apps/admin/src/search/use-search.ts
47f71971af81138f3fe655468e458dd25d9bf70b apps/admin/src/api/conversations.ts
ff65df595ab24e872e76106e1381502ea15b1aea apps/admin/src/conversations/use-conversations.ts
f1157773d47bd9a50373804834e4300d56bd5059 apps/admin/src/search/search-results.tsx
b193ec9e4f98bedb7d4d6f4c9d7d0d5a47527b14 apps/admin/src/search/search-form-values.ts
73c5c9b333ce9c7d5ccc6045c01ab7e24eb5a3c0 apps/admin/src/search/search-form-values.spec.ts
9681691877c163300baeb7a305e748dd1b27ece7 apps/admin/src/search/search-form.tsx
15bcd357a4531118e53fd2727e6950321ef09c7c apps/admin/src/pages/lead-page.tsx
ea04ccc87e20e5539640458e6ea460b5fcddc390 apps/admin/src/pages/conversation-page.tsx
6103456d3a0f7fe919bf248bf2dbb0b8c517b859 README.md
8b81fc7292bccf9b2df0193f13b8eb4c84433530 docs/superpowers/plans/2026-10-13-stage-4/README.md
c44d0d63d6e591079af3a3f64e086e75a1ae5a2c apps/api/drizzle/meta/_journal.json
EOF2
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающие тесты**

Создайте `apps/api/test/waha-message-forms.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  channelWatch,
  conversations,
  customers as customersTable,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { envelope, type MessageOptions, messageIdOf, wamessage } from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9958${tail()}`;
const lidOf = () => `88${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(event: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...event };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: event.event, payload: kept };
}

/**
 * `WAMessage` as GOWS gives it on the live number (2026-10-14): `to` null, and in `_data` the
 * engine's kind of it — `Info.MediaType` and the one key of `Message` (`kind`). `extra`: the
 * documented fields of such a message (`location`, `vCards`).
 */
function gowsMessage(
  options: MessageOptions & {
    mediaType: string;
    kind: string;
    content?: Record<string, unknown>;
    extra?: Record<string, unknown>;
  },
) {
  const message = wamessage(options);
  return {
    ...message,
    to: null,
    ...options.extra,
    _data: {
      Info: { ...message._data.Info, MediaType: options.mediaType },
      Message: { [options.kind]: options.content ?? {}, messageContextInfo: {} },
    },
  };
}

/** The head of an album of three photos: no text, no file of its own. */
const albumHead = (options: MessageOptions) =>
  gowsMessage({
    ...options,
    mediaType: 'collection',
    kind: 'albumMessage',
    content: { expectedImageCount: 3, expectedVideoCount: 0 },
  });

describe('the forms of a WhatsApp message without text or file, and the status of one from the phone', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let reader: WahaEventReader;
  let queue: QueueService;
  let watch: ChannelWatch;
  const numbers: string[] = [];
  /** The customers a test stored. */
  const customers = new Set<string>();

  /** A listed number WAHA resolved, with its LID. */
  const listed = async () => {
    const number = numberOf();
    numbers.push(number);
    await contacts.save({ number, lid: lidOf(), preexisting: false });
    return number;
  };
  const settingsOf = (number: string) =>
    new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
    reader = new WahaEventReader(contacts);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    // What a worker of another file recorded (its watchdog runs every minute) is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  // The account was connected long ago.
  beforeEach(async () => {
    await contacts.markConnected(new Date('2020-01-01T00:00:00Z'));
  });

  afterEach(async () => {
    const events = (
      await db
        .select({ id: channelEvents.id })
        .from(channelEvents)
        .where(like(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}%`))
    ).map((row) => row.id);
    if (events.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'webhook.process' AND data ->> 'eventId' IN ${events}`,
      );
      await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    }
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    if (customers.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...customers]));
      await db.delete(customersTable).where(inArray(customersTable.id, [...customers]));
      customers.clear();
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps no message for the head of an album, from the customer or from the phone, and reads its photos', async () => {
    const chat = `${await listed()}@c.us`;

    for (const fromMe of [false, true]) {
      expect(
        await reader.read(stored(envelope('message.any', albumHead({ chat, fromMe })))),
      ).toEqual([]);
    }
    const [photo] = await reader.read(
      stored(envelope('message.any', wamessage({ chat, media: { mimetype: 'image/jpeg' } }))),
    );
    expect(photo).toMatchObject({ kind: 'inbound', message: { type: 'image', text: null } });
  });

  it('knows the head of an album by its MediaType alone, or by `albumMessage` alone', async () => {
    const chat = `${await listed()}@c.us`;
    const head = albumHead({ chat });
    const byMediaType = { ...head, _data: { Info: { MediaType: 'collection' } } };
    const byMessage = { ...head, _data: { Message: { albumMessage: { expectedImageCount: 2 } } } };

    for (const message of [byMediaType, byMessage]) {
      expect(await reader.read(stored(envelope('message.any', message)))).toEqual([]);
    }
  });

  it.each([
    [
      'a location',
      'location',
      'locationMessage',
      { location: { latitude: 42.87, longitude: 74.59 } },
    ],
    ['a contact', 'vcard', 'contactMessage', { vCards: ['BEGIN:VCARD\nFN:Тест\nEND:VCARD'] }],
    ['a poll', 'poll', 'pollCreationMessageV3', {}],
    ['an event', 'event', 'eventMessage', {}],
  ])(
    'reads %s as `other` without text, never as an empty text',
    async (_name, mediaType, kind, extra) => {
      const chat = `${await listed()}@c.us`;

      const updates = await reader.read(
        stored(envelope('message.any', gowsMessage({ chat, mediaType, kind, extra }))),
      );

      expect(updates).toMatchObject([
        { kind: 'inbound', message: { type: 'other', text: null, attachments: [] } },
      ]);
    },
  );

  it('reads a message without text or file of a form nobody knows as `other`, and a text as a text', async () => {
    const chat = `${await listed()}@c.us`;

    const [unknown] = await reader.read(stored(envelope('message.any', wamessage({ chat }))));
    const [text] = await reader.read(
      stored(envelope('message.any', wamessage({ chat, body: 'Здравствуйте' }))),
    );

    expect(unknown).toMatchObject({ kind: 'inbound', message: { type: 'other', text: null } });
    expect(text).toMatchObject({
      kind: 'inbound',
      message: { type: 'text', text: 'Здравствуйте' },
    });
  });

  it('reads how far WhatsApp had brought a message from the phone: delivered or read, nothing less', async () => {
    const chat = `${await listed()}@c.us`;
    const read = async (ack: unknown) => {
      const message = { ...wamessage({ chat, fromMe: true, body: 'Ответ с телефона' }), ack };
      const [update] = await reader.read(stored(envelope('message.any', message)));
      if (update?.kind !== 'from-phone') throw new Error(`read as ${update?.kind}`);
      return update.message;
    };

    expect((await read(2)).status).toBe('delivered');
    expect((await read(3)).status).toBe('read');
    expect((await read(4)).status).toBe('read');
    for (const ack of [-1, 0, 1, null, 'DEVICE', 2.5]) {
      expect(await read(ack)).not.toHaveProperty('status');
    }
  });

  it('stores a message from the phone with the status WhatsApp gave it, and `sent` without one', async () => {
    const number = await listed();
    const chat = `${number}@c.us`;
    const store = new ConversationsStore(pool, new ContactAllowList(settingsOf(number)));

    const statuses = [];
    for (const ack of [2, 1]) {
      const message = { ...wamessage({ chat, fromMe: true, body: 'Ответ с телефона' }), ack };
      const [update] = await reader.read(stored(envelope('message.any', message)));
      if (update?.kind !== 'from-phone') throw new Error(`read as ${update?.kind}`);
      const outcome = await store.recordFromPhone(update.message);
      if (outcome.outcome === 'refused') throw new Error('refused');
      customers.add(outcome.customerId);
      const [row] = await db
        .select({ status: messages.status })
        .from(messages)
        .where(eq(messages.id, outcome.messageId));
      statuses.push(row?.status);
    }

    expect(statuses).toEqual(['delivered', 'sent']);
  });

  it('adds no event for the head of an album, and keeps the status of a message from the phone', async () => {
    const number = await listed();
    const chat = `${number}@c.us`;
    const [headId, phoneId] = [messageIdOf(), messageIdOf()];
    const seconds = Math.floor(Date.now() / 1000) - 60;
    const items = [
      albumHead({ chat, id: headId, timestamp: seconds }),
      {
        ...wamessage({ chat, id: phoneId, fromMe: true, body: 'Ответ', timestamp: seconds }),
        to: null,
        ack: 2,
      },
    ];
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string) => Promise.resolve(chatId === chat ? items : []),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

    await new WhatsAppReconciler(
      client,
      db,
      watch,
      contacts,
      settingsOf(number),
      queue,
      logger,
    ).run();

    const eventOf = (id: string) =>
      db
        .select()
        .from(channelEvents)
        .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`));
    expect(await eventOf(headId)).toEqual([]);
    const [event] = await eventOf(phoneId);
    expect(
      await reader.read({ id: event!.id, event: event!.event, payload: event!.payload }),
    ).toMatchObject([
      { kind: 'from-phone', message: { externalId: phoneId, status: 'delivered' } },
    ]);
  });
});
```

Замените содержимое `apps/api/test/whatsapp-losses.int-spec.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import { WhatsAppLossesSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { LostMessages } from '../src/channels/whatsapp/lost-messages.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { WhatsAppContactsSync } from '../src/channels/whatsapp/whatsapp-contacts-sync.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelEvents, settings, whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { wamessage } from './support/waha-events.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `22${tail()}${tail()}`.slice(0, 15);

/** The messages of the listed chats lost within the last day (stage 3, part 4c). */
describe('the lost messages of the listed chats', () => {
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let contacts: WhatsAppContacts;
  const events: string[] = [];
  const numbers: string[] = [];

  /** A listed number with one message from the phone, by its LID, that came to nothing. */
  const lostMessage = async () => {
    const number = numberOf();
    const lid = lidOf();
    numbers.push(number);
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [number] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [number] } });
    await contacts.save({ number, lid, preexisting: false });
    await contacts.markConnected(new Date(Date.now() - 60 * 60_000));
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload: {
          timestamp: Date.now(),
          payload: { ...wamessage({ chat: `${lid}@lid`, fromMe: true }), to: null },
        },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);
    return { number, lid };
  };

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({ env: { WAHA_URL: base, WAHA_API_KEY: API_KEY } });
    db = app.get<Db>(DATABASE);
    contacts = new WhatsAppContacts(db);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (events.length > 0) await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    }
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
    events.length = 0;
    numbers.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await waha.stop();
  });

  it('counts them for the «Каналы» section, to administrators only', async () => {
    const get = (as: SignedInManager) =>
      app.inject({
        method: 'GET',
        url: '/api/channels/whatsapp/losses',
        headers: { cookie: as.cookie },
      });
    expect(WhatsAppLossesSchema.parse((await get(admin)).json())).toEqual({ lostMessages: 0 });

    await lostMessage();

    expect((await get(admin)).json()).toEqual({ lostMessages: 1 });
    expect((await get(manager)).statusCode).toBe(403);
  });

  it('never counts the head of an album: it brings no message by design (stage 4, part 7)', async () => {
    const { lid } = await lostMessage();
    const head = {
      ...wamessage({ chat: `${lid}@lid` }),
      _data: { Info: { MediaType: 'collection' }, Message: { albumMessage: {} } },
    };
    const [row] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_${randomUUID()}`,
        event: 'message.any',
        payload: { timestamp: Date.now(), payload: head },
        processedAt: new Date(),
      })
      .returning({ id: channelEvents.id });
    events.push(row!.id);

    const res = await app.inject({
      method: 'GET',
      url: '/api/channels/whatsapp/losses',
      headers: { cookie: admin.cookie },
    });

    expect(res.json()).toEqual({ lostMessages: 1 });
  });

  it('writes one line with their count when whatsapp.contacts runs, and nothing of the chat', async () => {
    const { number, lid } = await lostMessage();
    const lines: { fields: Record<string, unknown>; message: string }[] = [];
    const logger = {
      info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
      warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;
    const current = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );
    const sync = new WhatsAppContactsSync(
      null,
      contacts,
      current,
      logger,
      undefined,
      new LostMessages(db, current, contacts),
    );

    await sync.run();

    expect(lines.filter((line) => line.message === 'whatsapp messages not stored')).toEqual([
      { message: 'whatsapp messages not stored', fields: { lost: 1 } },
    ]);
    expect(JSON.stringify(lines)).not.toContain(number);
    expect(JSON.stringify(lines)).not.toContain(lid);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/waha-message-forms.int-spec.ts apps/api/test/whatsapp-losses.int-spec.ts`

Expected: FAIL. Все 10 тестов: шапка альбома — `AssertionError: expected [ { kind: 'inbound', …(1) } ] to deeply equal []` (два теста); геолокация, контакт, опрос, событие и неизвестная форма — `expected { kind: 'inbound', … } to match object { … type: 'other' … }`; `ack` — `AssertionError: expected undefined to be 'delivered'`; хранение — `expected [ 'sent', 'sent' ] to deeply equal [ 'delivered', 'sent' ]`; сверка — `expected [ { …(7) } ] to deeply equal []` (событие шапки добавлено); потерянные сообщения — `expected { lostMessages: 2 } to deeply equal { lostMessages: 1 }` (шапка альбома посчитана потерянной; два других теста файла проходят); `Test Files  2 failed (2)`, `Tests  11 failed | 2 passed (13)`.

- [ ] **Step 4: Написать реализацию**

Замените содержимое `apps/api/src/channels/whatsapp/waha-events.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { ContactIdentity } from '../../conversations/contact-allow-list.js';
import type { InboundAttachment } from '../../conversations/conversations-store.js';
import type { DeliveryStatus, MessageRef } from '../../conversations/message-changes.js';
import type { MessageType } from '../../db/schema.js';
import {
  ChannelEventShapeError,
  type ChannelUpdate,
  type StoredChannelEvent,
} from '../channel-gateway.js';
import { WAHA_SESSION_STATUSES } from './waha-client.js';
import { canonicalMessageId, chatIdOf, chatOf, type MessageSides } from './waha-ids.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/*
 * The events of WAHA as the OpenAPI of 2026.9.2 documents them (`WAHAWebhookMessageAny`,
 * `…MessageAck`, `…MessageEdited`, `…MessageRevoked`, `…MessageReaction`, `…SessionStatus`): only
 * the documented fields that are read here, with limits; the rest of an event — `_data` of the
 * engine above all, which "may be changed anytime" — is never read, but for one sign: the head of
 * an album has no documented one, so its kind is read from `_data` by a narrow schema that never
 * refuses an event (isAlbumHead, stage 4 part 7). A field of another type is a form this gateway
 * does not read (ChannelEventShapeError: «Ошибки», by our id of the event).
 *
 * GOWS differs from the OpenAPI in one documented field (seen on the live number, 2026-10-11):
 * `to` is null either way, so the chat of our own message is only in its id (chatIdOf). A side
 * that is an empty string is read as none, as the webhook reads it (stage 3, part 7).
 */

/** What a message WhatsApp did not deliver (ack −1) stores; no restart mends it. */
export const NOT_DELIVERED = 'WhatsApp did not deliver the message';

/** A side of a message: a chat id, or empty where the engine leaves it so (`""`, null, none). */
const ChatIdSchema = z.string().max(200);
const MessageIdSchema = z.string().min(1).max(300);
/** Seconds since 1970, as WAHA dates a message. */
const SecondsSchema = z.number().nonnegative().max(1e11);
/** `ack` of a message and of a receipt: −1 ERROR, 0 PENDING, 1 SERVER, 2 DEVICE, 3 READ, 4 PLAYED. */
const AckValueSchema = z.number().int().min(-1).max(4);

const MediaSchema = z
  .looseObject({
    mimetype: z.string().max(200).nullish(),
    filename: z.string().max(500).nullish(),
  })
  .nullish();

/**
 * `WAMessage`. `body` is the text or the caption; empty for a file without one. The reconcile reads
 * the messages WAHA lists with it too (part 5).
 */
export const WahaMessageSchema = z.looseObject({
  id: MessageIdSchema,
  timestamp: SecondsSchema,
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
  fromMe: z.boolean(),
  body: z.string().max(65_536).nullish(),
  hasMedia: z.boolean(),
  media: MediaSchema,
  /** The message it quotes: read by replyToOf, never a reason to refuse the message. */
  replyTo: z.unknown().optional(),
  /**
   * How far WhatsApp had brought the message when WAHA gave it: read by receiptOf, never a reason
   * to refuse the message.
   */
  ack: z.unknown().optional(),
  /** The engine's own message: only its kind is read (isAlbumHead), never a reason to refuse. */
  _data: z.unknown().optional(),
});
const MessageSchema = WahaMessageSchema;
export type WahaMessage = z.infer<typeof WahaMessageSchema>;

/** `WAMessageAckBody`. */
const AckSchema = z.looseObject({
  id: MessageIdSchema,
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
  fromMe: z.boolean(),
  ack: AckValueSchema,
});

/** `WAMessageEditedBody`: the message with its new text, and the id of the one it replaces. */
const EditedSchema = MessageSchema.extend({ editedMessageId: MessageIdSchema });

/** `WAMessageRevokedBody`: the id of the deleted message, and the message that replaced it. */
const RevokedSchema = z.looseObject({
  revokedMessageId: MessageIdSchema.nullish(),
  after: MessageSchema.partial().nullish(),
  before: MessageSchema.partial().nullish(),
});

/** `WAMessageReaction`: an emoji, or an empty string for a reaction taken back. */
const ReactionSchema = z.looseObject({
  id: MessageIdSchema,
  timestamp: SecondsSchema,
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
  fromMe: z.boolean(),
  reaction: z.looseObject({ text: z.string().max(100), messageId: MessageIdSchema }),
});

/** `WASessionStatusBody`. */
const SessionStatusSchema = z.looseObject({ status: z.enum(WAHA_SESSION_STATUSES) });

/** The envelope as it was stored (without `me` and `environment`): the time is in milliseconds. */
const EnvelopeSchema = z.looseObject({
  timestamp: z.number().nonnegative(),
  payload: z.record(z.string(), z.unknown()),
});

/**
 * The message a message quotes, as WAHA gives it (`replyTo` of `WAMessage`, `ReplyToMessage`: the
 * id of the quoted message, with its sender and text, which are not read).
 */
const ReplyToSchema = z.looseObject({ id: MessageIdSchema });

/**
 * The canonical id of the message a message quotes; none for no quote, or one of a form not read —
 * a quote is only a link, it never makes the message a form the gateway refuses.
 */
function replyToOf(message: WahaMessage): string | undefined {
  const parsed = ReplyToSchema.safeParse(message.replyTo);
  return parsed.success ? canonicalMessageId(parsed.data.id) : undefined;
}

/** The text of a message, or the caption of its file; null for none. */
function textOf(message: WahaMessage): string | null {
  return message.body === undefined || message.body === null || message.body === ''
    ? null
    : message.body;
}

/**
 * What GOWS says of the kind of a message in `_data` (seen on the live number, 2026-10-14): the
 * head of an album has `Info.MediaType` `collection` and `Message.albumMessage` (how many photos
 * and videos follow); nothing else of `_data` is read.
 */
const GowsKindSchema = z.looseObject({
  Info: z.looseObject({ MediaType: z.string().max(60).nullish() }).nullish(),
  Message: z.looseObject({ albumMessage: z.unknown().optional() }).nullish(),
});

/**
 * Whether the message is the head of an album — several photos or videos sent at once: no text and
 * no file of its own, only the announcement of those that follow as messages of their own. It is
 * never stored (stage 4, part 7: it was an empty message before the photos, counted unread and
 * answered by the AI). A `_data` of another form is not the head of an album.
 */
export function isAlbumHead(message: WahaMessage): boolean {
  if (message.hasMedia || textOf(message) !== null) return false;
  const kind = GowsKindSchema.safeParse(message._data);
  if (!kind.success) return false;
  const album = kind.data.Message?.albumMessage;
  return kind.data.Info?.MediaType === 'collection' || (album !== undefined && album !== null);
}

/**
 * What a message is: by the MIME type of its file; without a file — a text, or, with no text
 * either, `other`: a location, a contact, a poll, an event, or a form not known yet (stage 4, part
 * 7: these were stored as empty texts). The «Диалоги» section says so; the AI reads `[вложение]`.
 */
function typeOf(message: WahaMessage): MessageType {
  if (!message.hasMedia) return textOf(message) === null ? 'other' : 'text';
  const mimeType = message.media?.mimetype ?? '';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return mimeType === '' ? 'other' : 'document';
}

const STATUS_OF_ACK: Record<number, DeliveryStatus | undefined> = {
  [-1]: 'failed',
  0: undefined,
  1: 'sent',
  2: 'delivered',
  3: 'read',
  4: 'read',
};

/**
 * How far WhatsApp had brought our own message when WAHA gave it (`ack`): `delivered` or `read`;
 * none for less, or for an `ack` of another form. A message from the phone stored after its receipt
 * (the reconcile, «Обновить»: the receipt was applied to nothing) starts with it.
 */
function receiptOf(message: WahaMessage): 'delivered' | 'read' | undefined {
  const ack = AckValueSchema.safeParse(message.ack);
  if (!ack.success) return undefined;
  const status = STATUS_OF_ACK[ack.data];
  return status === 'delivered' || status === 'read' ? status : undefined;
}

/**
 * The time of an event WhatsApp dates in `seconds`: that second, with the milliseconds of `ms` (the
 * envelope's time) when `ms` falls in it — two reactions of one second keep their order.
 */
function withinSecond(seconds: number, ms: number): Date {
  const start = seconds * 1000;
  return new Date(ms >= start && ms < start + 1000 ? ms : start);
}

/**
 * A message came before the moment the platform was connected is known. A plain error, so the
 * pipeline wraps it (ChannelCallError) and `webhook.process` retries it: history is never added,
 * so the message waits for the moment instead of being stored as a new one.
 */
export class WhatsAppNotConnectedYetError extends Error {
  override readonly name = 'WhatsAppNotConnectedYetError';

  constructor() {
    super('the moment the account was connected is not known yet');
  }
}

/** The customer behind a chat: the listed number and the LID WAHA gave for it, if any. */
interface Customer {
  number: string;
  identities: ContactIdentity[];
  preexisting: boolean;
}

/**
 * What a stored WAHA event means for the conversations (the `interpret` of WhatsApp's gateway).
 * The chat is the other party: `from`, or `to` for our own message — or, where GOWS leaves `to`
 * empty, the chat its id names (chatIdOf); an event that names no chat is a form this gateway does
 * not read. `from` of our own message is not read: GOWS gives the chat itself there (the live
 * number, 2026-10-12), so it tells nothing of the account's chat with itself — the webhook drops
 * that chat by `me` (`own-chat`), the only place that knows the account. A chat by number is that
 * number; a chat by LID is the listed number the LID was resolved for (`whatsapp_contacts`) — or
 * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first.
 *
 * - `message.any`: a message of the customer, or ours (`fromMe`) — from the phone, or the echo of
 *   one the platform sent, which the conversations layer finds stored. A message older than the
 *   first connection of the number is never added (spec, section 8: history is not imported).
 *   The head of an album is no message (isAlbumHead); a message without text or file is `other`;
 *   one from the phone starts with the status its `ack` gives (receiptOf).
 * - `message.ack`: the status of our own message (the customer's receipts of theirs are not kept).
 * - `message.edited`, `message.revoked`: the change of the message they name.
 * - `message.reaction`: the customer's; ours from the phone is not kept. WhatsApp dates it in
 *   seconds; the milliseconds of the envelope within that second order two of one second.
 * - `session.status`: WORKING is `connected`; SCAN_QR_CODE — the number was unlinked — `unpaired`;
 *   the other statuses are the watchdog's (part 5).
 */
@Injectable()
export class WahaEventReader {
  constructor(private readonly contacts: WhatsAppContacts) {}

  async read(event: StoredChannelEvent): Promise<ChannelUpdate[]> {
    const envelope = this.#parse(event, EnvelopeSchema, event.payload);
    const payload = envelope.payload;
    switch (event.event) {
      case 'message.any':
        return this.#message(event, this.#parse(event, MessageSchema, payload));
      case 'message.ack': {
        const ack = this.#parse(event, AckSchema, payload);
        const status = STATUS_OF_ACK[ack.ack];
        if (!ack.fromMe || status === undefined) return [];
        if ((await this.#customerOf(event, ack)) === undefined) return [];
        return [
          {
            kind: 'status',
            ref: this.#ref(event, ack.id),
            status,
            ...(status === 'failed' ? { error: NOT_DELIVERED } : {}),
          },
        ];
      }
      case 'message.edited': {
        const edited = this.#parse(event, EditedSchema, payload);
        if ((await this.#customerOf(event, edited)) === undefined) return [];
        return [
          {
            kind: 'edit',
            ref: this.#ref(event, edited.editedMessageId),
            text: edited.body ?? '',
            editedAt: new Date(edited.timestamp * 1000),
          },
        ];
      }
      case 'message.revoked': {
        const revoked = this.#parse(event, RevokedSchema, payload);
        const message = revoked.after ?? revoked.before;
        const id = revoked.revokedMessageId ?? revoked.before?.id;
        if (message === undefined || message === null || id === undefined) {
          throw new ChannelEventShapeError(event.id);
        }
        const sides = { ...message, fromMe: message.fromMe ?? false };
        if ((await this.#customerOf(event, sides)) === undefined) return [];
        const at = revoked.after?.timestamp;
        return [
          {
            kind: 'revoke',
            ref: this.#ref(event, id),
            revokedAt: new Date(at === undefined ? envelope.timestamp : at * 1000),
          },
        ];
      }
      case 'message.reaction': {
        const reaction = this.#parse(event, ReactionSchema, payload);
        if (reaction.fromMe) return [];
        if ((await this.#customerOf(event, reaction)) === undefined) return [];
        return [
          {
            kind: 'reaction',
            ref: this.#ref(event, reaction.reaction.messageId),
            emoji: reaction.reaction.text === '' ? null : reaction.reaction.text,
            reactedAt: withinSecond(reaction.timestamp, envelope.timestamp),
          },
        ];
      }
      case 'session.status': {
        const { status } = this.#parse(event, SessionStatusSchema, payload);
        const at = new Date(envelope.timestamp);
        if (status === 'WORKING') return [{ kind: 'connected', at }];
        if (status === 'SCAN_QR_CODE') return [{ kind: 'unpaired', at }];
        return [];
      }
      default:
        throw new ChannelEventShapeError(event.id);
    }
  }

  async #message(event: StoredChannelEvent, message: WahaMessage): Promise<ChannelUpdate[]> {
    const customer = await this.#customerOf(event, message);
    if (customer === undefined) return [];
    // The form of the id is checked first: a message WhatsApp could not have sent is refused at
    // once, whether or not the moment of the connection is known yet.
    const { externalId } = this.#ref(event, message.id);
    // The head of an album announces the photos that follow as messages of their own: nothing to
    // store, nothing unread, no turn of the AI.
    if (isAlbumHead(message)) return [];
    const occurredAt = new Date(message.timestamp * 1000);
    const connectedAt = await this.contacts.connectedAt();
    // History the account had before the platform was connected is never added (spec, 8). Until
    // the moment is known, nothing is added either: the job is retried (the session's WORKING, or
    // whatsapp.contacts, records the moment within minutes).
    if (connectedAt === undefined) throw new WhatsAppNotConnectedYetError();
    // WAHA dates a message in whole seconds: compare in seconds, so a message of the very second
    // of the connection is kept.
    if (Math.floor(occurredAt.getTime() / 1000) < Math.floor(connectedAt.getTime() / 1000)) {
      return [];
    }
    const attachments: InboundAttachment[] = message.hasMedia
      ? [
          {
            ...(message.media?.mimetype ? { mimeType: message.media.mimetype } : {}),
            ...(message.media?.filename ? { fileName: message.media.filename } : {}),
          },
        ]
      : [];
    const replyTo = replyToOf(message);
    const common = {
      channel: 'whatsapp' as const,
      identities: customer.identities,
      externalId,
      type: typeOf(message),
      text: textOf(message),
      occurredAt,
      attachments,
      ...(replyTo === undefined ? {} : { replyTo }),
    };
    if (message.fromMe) {
      const status = receiptOf(message);
      return [
        { kind: 'from-phone', message: { ...common, ...(status === undefined ? {} : { status }) } },
      ];
    }
    return [
      {
        kind: 'inbound',
        message: { ...common, ...(customer.preexisting ? { preexisting: true } : {}) },
      },
    ];
  }

  /** The listed customer behind the chat of a message, or undefined for any chat that is not one. */
  async #customerOf(event: StoredChannelEvent, sides: MessageSides): Promise<Customer | undefined> {
    const chat = chatOf(this.#chatOf(event, sides));
    let number: string | undefined;
    if (chat.kind === 'phone') number = chat.number;
    else if (chat.kind === 'lid') number = await this.contacts.numberOfLid(chat.lid);
    if (number === undefined) return undefined;
    const known = await this.contacts.contactOf(number);
    const lid = chat.kind === 'lid' ? chat.lid : known?.lid;
    return {
      number,
      identities: [
        { kind: 'phone', externalId: number },
        ...(lid === undefined ? [] : [{ kind: 'lid' as const, externalId: lid }]),
      ],
      preexisting: known?.preexisting ?? false,
    };
  }

  /** The chat of a message (chatIdOf); an event that names none is not one this gateway reads. */
  #chatOf(event: StoredChannelEvent, sides: MessageSides): string {
    const chat = chatIdOf(sides);
    if (chat === undefined) throw new ChannelEventShapeError(event.id);
    return chat;
  }

  #ref(event: StoredChannelEvent, id: string): MessageRef {
    const externalId = canonicalMessageId(id);
    if (externalId === undefined) throw new ChannelEventShapeError(event.id);
    return { channel: 'whatsapp', externalId };
  }

  #parse<T>(event: StoredChannelEvent, schema: z.ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ChannelEventShapeError(event.id);
    return parsed.data;
  }
}
```

Замените содержимое `apps/api/src/conversations/conversations-store.ts` целиком на:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createDb, type Db, type Tx, withTransaction } from '../db/client.js';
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
import { AiTurnSchedule, type TurnPace } from './ai-turn-schedule.js';
import { ContactAllowList, type ContactIdentity } from './contact-allow-list.js';
import { cancelHandoffReplies, cancelQueuedAiReplies, modeBefore } from './conversation-modes.js';
import { withoutCustomerData } from './data-error.js';
import { addModeNote } from './system-notes.js';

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
  /**
   * The channel's id of the message this one quotes (stage 3, live fixes): linked when that one is
   * stored, in the same conversation; otherwise the message is stored without the link.
   */
  replyTo?: string;
  /**
   * The message came too late for the AI to answer it (older than `whatsapp.maxReplyAgeMinutes`
   * when it is stored: the reconcile found it after an outage). A conversation the AI answers is
   * marked for a manager (`attention`); the AI answers none of its messages until a manager acts.
   */
  late?: boolean;
}

/**
 * A message a manager wrote from the phone (WhatsApp: `fromMe` with `source: app`), as the channel
 * read it: it is already sent. The identities name the customer it was written to.
 */
export type PhoneMessage = Omit<InboundMessage, 'name' | 'preexisting' | 'late'> & {
  /**
   * How far WhatsApp had brought it when the channel read it (stage 4, part 7): `delivered` or
   * `read`; none — `sent`. A receipt that came before the message was stored changed nothing, so
   * the message starts with what the channel says of it.
   */
  status?: 'delivered' | 'read';
};

export type InboundOutcome =
  /** The allow-list does not have the contact: nothing was written. */
  | { outcome: 'refused' }
  /** `created` — stored now; `duplicate` — stored before, nothing changed. */
  | {
      outcome: 'created' | 'duplicate';
      customerId: string;
      conversationId: string;
      messageId: string;
      /**
       * Other customers the message's identities name (the number one customer's, the LID
       * another's): the first known decided, the rest are only reported — a manager merges them.
       */
      otherCustomers?: string[];
    };

/**
 * Customers, their conversations and their messages: the only way the channels write them (spec,
 * section 3, module `conversations`). Every write is one short transaction without calls outside
 * the database; every one is safe to repeat (a job retried, an event delivered twice).
 *
 * A contact the allow-list does not have (ContactAllowList) is refused before anything is written:
 * the channel's own check where the event comes in (parts 2–3) is the first line, this the last.
 *
 * The customer's new message sets when the AI's turn is due and queues it, in the transaction that
 * stores it (AiTurnSchedule, stage 4 part 4): a store built without the schedule (the tests of
 * stage 3) starts no turn.
 */
@Injectable()
export class ConversationsStore {
  readonly #db: Db;

  constructor(
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly allowList: ContactAllowList,
    @Optional() private readonly turns?: AiTurnSchedule,
  ) {
    this.#db = createDb(pool);
  }

  /**
   * Stores a message a customer wrote: finds or creates the customer by any of the identities (and
   * adds the ones that are new), finds or creates the conversation with them in the channel — in
   * `ai` mode, or `human` for a preexisting contact — and adds the message with its files, once.
   * A new message opens a closed conversation, moves its times forward (never back: events come
   * in any order) and adds one to its unread count. A late message (`late`) marks a conversation
   * the AI answers for a manager; any other new one of a conversation of the AI sets when its turn
   * is due (AiTurnSchedule).
   */
  async recordInbound(message: InboundMessage): Promise<InboundOutcome> {
    return this.#record(message, 'customer');
  }

  /**
   * Stores a message a manager wrote from the phone (spec, section 8): already sent, by a manager.
   * The manager answers from now on: the conversation goes to `human` — a conversation the phone
   * starts is a manager's from the outset — and the AI's replies not sent yet are cancelled (spec,
   * section 11). The customer's unread count and time stay as they are. A message older than the
   * conversation's last change of mode (`mode_changed_at`: a manager gave it back to the AI after
   * it; the reconcile brings old messages) is stored and changes neither the mode nor the replies.
   * Taking the conversation from the AI writes a note of the system at the message's time, right
   * after it (stage 4, part 3).
   */
  async recordFromPhone(message: PhoneMessage): Promise<InboundOutcome> {
    return this.#record(message, 'phone');
  }

  async #record(
    message: InboundMessage | PhoneMessage,
    from: 'customer' | 'phone',
  ): Promise<InboundOutcome> {
    if (message.identities.length === 0) throw new Error('a message needs an identity');
    if (!(await this.allowList.admits(message.channel, message.identities))) {
      return { outcome: 'refused' };
    }
    // A repeat — the channel's retry, the echo of our own message, the reconcile finding what the
    // webhook brought — is told without a lock: the transaction below locks the identities and the
    // conversation, which a repeat need not wait for. It stays the fallback for a race.
    const stored = await this.#stored(message);
    if (stored !== undefined) return stored;
    // Read before the transaction (the settings' cache): the pace of the AI's answer, or null.
    const late = 'late' in message && message.late === true;
    const pace: TurnPace | null =
      from === 'customer' && !late && this.turns !== undefined ? await this.turns.pace() : null;
    return withoutCustomerData('store a message', () =>
      withTransaction(this.pool, async (tx) => {
        const { customerId, otherCustomers } = await this.#customerOf(tx, message);
        const conversation = await this.#conversationOf(tx, message, customerId, from);
        const replyToId =
          message.replyTo === undefined
            ? null
            : await this.#messageOf(tx, conversation, message.channel, message.replyTo);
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
            status:
              from === 'customer'
                ? 'received'
                : (('status' in message ? message.status : undefined) ?? 'sent'),
            occurredAt: message.occurredAt,
            replyToId,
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
            ...(otherCustomers.length > 0 ? { otherCustomers } : {}),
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
          if (late) {
            await tx
              .update(conversations)
              .set({ attention: 'late_message', attentionAt: sql`now()` })
              .where(
                and(
                  eq(conversations.id, conversation),
                  eq(conversations.mode, 'ai'),
                  isNull(conversations.attention),
                ),
              );
          }
          if (pace !== null && this.turns !== undefined) {
            await this.turns.schedule(tx, conversation, pace);
          }
        } else {
          // The manager's decision of this moment, unless the mode changed after it.
          const handed = await tx
            .update(conversations)
            .set({
              status: 'open',
              mode: 'human',
              modeChangedAt: message.occurredAt,
              lastMessageAt: latest,
            })
            .where(
              and(
                eq(conversations.id, conversation),
                sql`(${conversations.modeChangedAt} is null or ${conversations.modeChangedAt} < ${message.occurredAt})`,
              ),
            )
            .returning({ before: modeBefore });
          if (handed[0] !== undefined) {
            if (handed[0].before === 'ai') {
              await addModeNote(tx, conversation, { reason: 'phone' }, message.occurredAt);
            }
            await cancelQueuedAiReplies(tx, conversation);
          } else {
            await tx
              .update(conversations)
              .set({ lastMessageAt: latest })
              .where(eq(conversations.id, conversation));
            // The AI's last reply before a manager does not go after a manager's message.
            await cancelHandoffReplies(tx, conversation);
          }
        }
        return {
          outcome: 'created',
          customerId,
          conversationId: conversation,
          messageId: inserted.id,
          ...(otherCustomers.length > 0 ? { otherCustomers } : {}),
        };
      }),
    );
  }

  /**
   * The message as stored before, with its conversation and customer; undefined when it is new.
   * A repeat found here adds no identity and reports no other customer: the first event of the
   * message did.
   */
  async #stored(message: InboundMessage | PhoneMessage): Promise<InboundOutcome | undefined> {
    const [row] = await withoutCustomerData('find a message', () =>
      this.#db
        .select({
          messageId: messages.id,
          conversationId: messages.conversationId,
          customerId: conversations.customerId,
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(
          and(eq(messages.channel, message.channel), eq(messages.externalId, message.externalId)),
        ),
    );
    return row === undefined ? undefined : { outcome: 'duplicate', ...row };
  }

  /**
   * The customer one of the identities names, or a new one. The identities are locked first (a
   * transaction-level advisory lock on each, in one order), so two first messages of a new contact
   * arriving at once make one customer, not two.
   */
  async #customerOf(
    tx: Tx,
    message: InboundMessage | PhoneMessage,
  ): Promise<{ customerId: string; otherCustomers: string[] }> {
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
    const otherCustomers = [
      ...new Set(
        message.identities
          .map(match)
          .filter((row) => row !== undefined && row.customerId !== customerId)
          .map((row) => row!.customerId),
      ),
    ];
    return { customerId, otherCustomers };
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

  /** Our id of the message of the conversation the channel names so; null when none is stored. */
  async #messageOf(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    externalId: string,
  ): Promise<string | null> {
    const [row] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.channel, channel),
          eq(messages.externalId, externalId),
          eq(messages.conversationId, conversationId),
        ),
      );
    return row?.id ?? null;
  }
}
```

Замените содержимое `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { channelEvents, messages } from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { webhookProcessQueue } from '../../queue/queues.js';
import { SettingsService } from '../../settings/settings.service.js';
import { ChannelWatch } from '../channel-watch.js';
import { RECENT_MESSAGES_MAX, type WahaClient } from './waha-client.js';
import { isAlbumHead, type WahaMessage, WahaMessageSchema } from './waha-events.js';
import { canonicalMessageId, chatIdOf, chatOf } from './waha-ids.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest one run asks WAHA for: within the worker's 20 s to stop. */
export const RECONCILE_TIMEOUT_MS = 15_000;
/** What the chats of one listed number may take: a slow one does not eat the others' time. */
export const RECONCILE_NUMBER_TIMEOUT_MS = 8_000;
/** The window starts this much before the end of the last one: a message stored late is found. */
export const RECONCILE_MARGIN_MS = 10 * 60_000;
/** The first window (none read before) goes back this far. */
export const RECONCILE_FIRST_WINDOW_MS = 60 * 60_000;
/** A window never goes further back than this: the reconcile is not an import of history. */
export const RECONCILE_MAX_WINDOW_MS = 24 * 60 * 60_000;
/** The `source_id` of an event the reconcile adds: its prefix, then the id of the message. */
export const RECONCILE_SOURCE_PREFIX = 'reconcile:';
/** The window of the reconcile of one number for «Обновить» (stage 3, part 4c): the last day. */
export const RECONCILE_NUMBER_WINDOW_MS = 24 * 60 * 60_000;
/**
 * The job of an event the reconcile of one number adds waits this long, in seconds: «Обновить»
 * reads the event itself at once; the job is there in case it could not.
 */
export const RECONCILE_NUMBER_JOB_DELAY_SECONDS = 60;

/** What one run found: chats asked, messages found, events added. */
interface Counts {
  chats: number;
  found: number;
  added: number;
}

/**
 * `channel.reconcile` (spec, section 8 «Сверка»; stage 3, part 5): adds the messages of the listed
 * chats that the webhook lost (WAHA gave up its retries, the platform was down). Only the chats of
 * the numbers on the allow-list as stored now are read — `<number>@c.us`, and `<lid>@lid` where
 * WAHA gave the number a LID (GOWS may keep a chat under it) — never a list of the account's chats.
 * The window is limited: from the end of the last complete reconcile less RECONCILE_MARGIN_MS (the
 * first one: an hour back), never before the first connection of the number, never more than a day.
 *
 * A message found is compared with what is stored by its WhatsApp id without the chat prefix (one
 * chat comes now with the number, now with the LID), without a lock; one not stored becomes an
 * event of its own (`message.any`, `reconcile:<id>`, only the fields the gateway reads) with its
 * `webhook.process` job, in one transaction: from there it is read as any message — the allow-list
 * again, nothing older than the connection, `late` when the AI is not to answer it, its file
 * fetched. The reconcile only adds: stored messages, edits and deletions are left as they are.
 *
 * Nothing is asked while WAHA is not configured, the session does not work or the moment of the
 * connection is not known. One number failing fails that number only; the run fails at the end so
 * the job is retried, and the window does not move. The log names counts only.
 *
 * `reconcileNumber` reads the chats of one listed number over the last day (RECONCILE_NUMBER_WINDOW_MS,
 * never before the connection) for «Обновить» of the «Диалоги» section (stage 3, part 4c): the same
 * comparison and the same events, but the window of the reconcile and its mark (`channel_watch`)
 * stay as they are, and the job of an added event waits (RECONCILE_NUMBER_JOB_DELAY_SECONDS) — the
 * caller reads the event itself.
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

  async run(now = new Date()): Promise<void> {
    if (this.client === null) return;
    const client = this.client;
    const signal = AbortSignal.timeout(RECONCILE_TIMEOUT_MS);
    let session: string;
    try {
      session = (await client.session(signal))?.status ?? 'none';
    } catch {
      session = 'unavailable';
    }
    if (session !== 'WORKING') {
      this.logger.info({ session }, 'whatsapp not reconciled: the session does not work');
      return;
    }
    const connectedAt = await this.contacts.connectedAt();
    if (connectedAt === undefined) {
      this.logger.info({}, 'whatsapp not reconciled: the moment of connection is not known');
      return;
    }
    const watched = await this.watch.read('whatsapp');
    const last = watched?.reconciledAt?.getTime() ?? now.getTime() - RECONCILE_FIRST_WINDOW_MS;
    const from = new Date(
      Math.max(
        connectedAt.getTime(),
        last - RECONCILE_MARGIN_MS,
        now.getTime() - RECONCILE_MAX_WINDOW_MS,
      ),
    );
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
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
          connectedAt,
          signal: own,
          seen,
          counts,
          now,
        });
        if (read.full) full = true;
      } catch {
        // Neither the number nor the error (it may carry the address asked) is logged.
        failed += 1;
      }
    }
    if (failed > 0) {
      this.logger.warn(
        { numbers: numbers.length, ...counts, failed },
        'whatsapp partly reconciled',
      );
      throw new Error(`whatsapp reconcile: ${failed} of ${numbers.length} numbers failed`);
    }
    // A chat that filled its answer has more: the window does not move, the next run reads on.
    if (!full) await this.watch.markReconciled('whatsapp', now);
    else
      this.logger.warn({ numbers: numbers.length, ...counts }, 'whatsapp reconcile hit its limit');
    this.logger.info({ numbers: numbers.length, ...counts }, 'whatsapp reconciled');
  }

  /**
   * Reads the chats of one listed number over the last day and adds what is not stored, as `run`
   * does, without moving the window of the reconcile (stage 3, part 4c). Our ids of the events it
   * added; none while WAHA is not configured, the session does not work, the moment of the
   * connection is not known or the number is not on the list. A failure of WAHA is thrown (without
   * the number).
   */
  async reconcileNumber(number: string, now = new Date()): Promise<string[]> {
    if (this.client === null) return [];
    const client = this.client;
    const signal = AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS);
    let session: string | undefined;
    try {
      session = (await client.session(signal))?.status;
    } catch {
      session = undefined;
    }
    if (session !== 'WORKING') return [];
    const connectedAt = await this.contacts.connectedAt();
    if (connectedAt === undefined) return [];
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    if (!numbers.includes(number)) return [];
    const from = new Date(
      Math.max(connectedAt.getTime(), now.getTime() - RECONCILE_NUMBER_WINDOW_MS),
    );
    const added: string[] = [];
    await this.#readChats(client, {
      number,
      lid: (await this.contacts.contactOf(number))?.lid ?? null,
      from,
      connectedAt,
      signal,
      seen: new Set(),
      counts: { chats: 0, found: 0, added: 0 },
      now,
      added,
    });
    return added;
  }

  /**
   * The chats of one number (`<number>@c.us`, and `<lid>@lid` where WAHA gave it a LID) from
   * `from`: each message not stored becomes an event of its own. `full`: a chat filled its answer.
   * `added`: where the ids of the added events go — their jobs then wait (reconcileNumber).
   */
  async #readChats(
    client: WahaClient,
    chats: {
      number: string;
      lid: string | null;
      from: Date;
      connectedAt: Date;
      signal: AbortSignal;
      seen: Set<string>;
      counts: Counts;
      now: Date;
      added?: string[];
    },
  ): Promise<{ full: boolean }> {
    const { number, lid, from, connectedAt, signal, seen, counts, now, added } = chats;
    let full = false;
    for (const chatId of [`${number}@c.us`, ...(lid === null ? [] : [`${lid}@lid`])]) {
      counts.chats += 1;
      const items = await client.recentMessages(chatId, from, RECENT_MESSAGES_MAX, signal);
      for (const item of items) {
        const message = this.#ofChat(item, number, lid);
        if (message === undefined) continue;
        const externalId = canonicalMessageId(message.id);
        if (externalId === undefined || seen.has(externalId)) continue;
        // History the account had before the platform was connected is never added.
        if (message.timestamp < Math.floor(connectedAt.getTime() / 1000)) continue;
        seen.add(externalId);
        counts.found += 1;
        if (await this.#stored(externalId)) continue;
        const eventId = await this.#add(message, externalId, now, added !== undefined);
        if (eventId === undefined) continue;
        counts.added += 1;
        added?.push(eventId);
      }
      if (items.length >= RECENT_MESSAGES_MAX) full = true;
    }
    return { full };
  }

  /**
   * The message, when WAHA gave one of the form the gateway reads, of this number's chat (by the
   * number, or by its LID): anything else in an answer is not read further. The chat of a message
   * is read as the webhook reads it (chatIdOf: GOWS leaves `to` null). Only the chats of the listed
   * numbers are read; the account's chat with itself is one only if the owner lists their own
   * number, which the reconcile cannot tell (`from` of our own message is the chat itself in GOWS).
   * The head of an album is no message (isAlbumHead, stage 4 part 7): the event the reconcile adds
   * keeps no `_data`, so it is left out here, where the sign is still there.
   */
  #ofChat(item: unknown, number: string, lid: string | null): WahaMessage | undefined {
    const parsed = WahaMessageSchema.safeParse(item);
    if (!parsed.success) return undefined;
    const chatId = chatIdOf(parsed.data);
    if (chatId === undefined) return undefined;
    const chat = chatOf(chatId);
    const ours =
      (chat.kind === 'phone' && chat.number === number) ||
      (chat.kind === 'lid' && lid !== null && chat.lid === lid);
    return ours && !isAlbumHead(parsed.data) ? parsed.data : undefined;
  }

  /** Whether the message is stored, read without a lock. */
  async #stored(externalId: string): Promise<boolean> {
    const [row] = await withoutCustomerData('find a message', () =>
      this.db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.channel, 'whatsapp'), eq(messages.externalId, externalId))),
    );
    return row !== undefined;
  }

  /**
   * Stores the message as an event of its own with its job. The payload keeps only what the
   * gateway reads of a `message.any`: never `_data`; `ack` — a message from the phone starts with
   * the status WhatsApp gave it (stage 4, part 7). Our id of the event; undefined when the
   * reconcile added it before. `delayed`: its job waits RECONCILE_NUMBER_JOB_DELAY_SECONDS.
   */
  async #add(
    message: WahaMessage,
    externalId: string,
    now: Date,
    delayed: boolean,
  ): Promise<string | undefined> {
    const payload = {
      id: message.id,
      timestamp: message.timestamp,
      from: message.from ?? null,
      to: message.to ?? null,
      fromMe: message.fromMe,
      body: message.body ?? null,
      hasMedia: message.hasMedia,
      ack: typeof message.ack === 'number' ? message.ack : null,
      media:
        message.media === undefined || message.media === null
          ? null
          : { mimetype: message.media.mimetype ?? null, filename: message.media.filename ?? null },
    };
    return withoutCustomerData('store a reconciled message', () =>
      this.db.transaction(async (tx) => {
        const [event] = await tx
          .insert(channelEvents)
          .values({
            channel: 'whatsapp',
            sourceId: `${RECONCILE_SOURCE_PREFIX}${externalId}`,
            event: 'message.any',
            payload: { timestamp: now.getTime(), payload },
          })
          .onConflictDoNothing({ target: [channelEvents.channel, channelEvents.sourceId] })
          .returning({ id: channelEvents.id });
        if (event === undefined) return undefined;
        await this.queue.enqueue(
          webhookProcessQueue,
          { eventId: event.id },
          { tx, ...(delayed ? { startAfter: RECONCILE_NUMBER_JOB_DELAY_SECONDS } : {}) },
        );
        return event.id;
      }),
    );
  }
}
```

Замените содержимое `apps/api/src/channels/whatsapp/lost-messages.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { channelEvents, messages } from '../../db/schema.js';
import { SettingsService } from '../../settings/settings.service.js';
import { RECONCILE_SOURCE_PREFIX } from './whatsapp-reconcile.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The most events one refresh of a conversation reads again (the oldest first). */
export const LOST_EVENTS_MAX = 200;
/**
 * An event not processed yet is left to its own job while it is younger than this: its job runs
 * within seconds and retries for about a minute. An older one waits for nothing (its job is gone).
 */
export const LOST_SETTLE_MS = 15 * 60_000;
/** The check of lost messages counts the events of this last stretch of time. */
export const LOST_COUNT_WINDOW_MS = 24 * 60 * 60_000;

/**
 * The chats of a customer as the stored events name them (the SQL function `waha_event_chat`,
 * migration 0021): `<number>@c.us` for each listed number, `<lid>@lid` for each LID, once each.
 */
export function chatsOf(numbers: readonly string[], lids: readonly string[]): string[] {
  return [...new Set([...numbers.map((n) => `${n}@c.us`), ...lids.map((l) => `${l}@lid`)])];
}

/** The chat of a stored message event, as the index `channel_events_message_chat_idx` has it. */
const chatOfEvent = sql`waha_event_chat(${channelEvents.payload})`;
/** WhatsApp's id of the message a stored event brings, as `messages.external_id` keeps it. */
const messageIdOfEvent = sql`waha_event_message_id(${channelEvents.payload})`;
/** A stored WhatsApp message event of one of `chats` (by the index). */
const ofChats = (chats: readonly string[]) =>
  sql`${channelEvents.channel} = 'whatsapp' and ${channelEvents.event} = 'message.any'
    and ${chatOfEvent} in ${chats}`;
/**
 * The event is the head of an album (isAlbumHead, stage 4 part 7): it brings no message by
 * design, so it is never lost. The same sign isAlbumHead reads, from the stored `_data` of GOWS.
 */
const albumHead = sql`(coalesce(${channelEvents.payload} #>> '{payload,hasMedia}', 'false') <> 'true'
    and coalesce(${channelEvents.payload} #>> '{payload,body}', '') = ''
    and (coalesce(${channelEvents.payload} #>> '{payload,_data,Info,MediaType}', '') = 'collection'
      or coalesce(jsonb_typeof(${channelEvents.payload} #> '{payload,_data,Message,albumMessage}'), 'null') <> 'null'))`;
/** The message the event brings is not stored (by `messages_channel_external_id_key`). */
const noMessage = sql`${messageIdOfEvent} is not null and not ${albumHead} and not exists (
    select 1 from ${messages}
    where ${messages.channel} = 'whatsapp' and ${messages.externalId} = ${messageIdOfEvent}
  )`;

/**
 * The stored WhatsApp message events whose message is not in the conversations (stage 3, part
 * 4c): the webhook or the reconcile stored the event, it was processed, and no message came of it
 * (a fault of the code, like the own chat of part 7 on 2026-10-12, or a LID not known yet). Found
 * by the chat (`waha_event_chat`, an index of migration 0021) and the message's id against
 * `messages` — one statement, no row read twice, never the whole table. Nothing of an event leaves
 * here but our ids and counts.
 */
@Injectable()
export class LostMessages {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly contacts: WhatsAppContacts,
  ) {}

  /**
   * Our ids of the events of `chats` whose message is not stored, one per message (the webhook's
   * event before the reconcile's), the oldest first, LOST_EVENTS_MAX at most. An event not
   * processed yet is taken once it is older than LOST_SETTLE_MS.
   */
  async events(chats: readonly string[], now = new Date()): Promise<string[]> {
    if (chats.length === 0) return [];
    const settled = new Date(now.getTime() - LOST_SETTLE_MS);
    const { rows } = await withoutCustomerData('find the lost messages', () =>
      this.db.execute<{ id: string }>(sql`
        select id from (
          select distinct on (${messageIdOfEvent}) ${channelEvents.id} as id,
            ${channelEvents.receivedAt} as received_at
          from ${channelEvents}
          where ${ofChats(chats)}
            and (${channelEvents.processedAt} is not null or ${channelEvents.receivedAt} < ${settled})
            and ${noMessage}
          order by ${messageIdOfEvent},
            ${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`},
            ${channelEvents.receivedAt}
        ) as lost
        order by received_at, id
        limit ${LOST_EVENTS_MAX}`),
    );
    return rows.map((row) => row.id);
  }

  /**
   * Our id of the event that brought the message `externalId` of `chats` — the webhook's before
   * the reconcile's (its payload is the whole message) — or undefined when none is stored.
   */
  async eventOf(chats: readonly string[], externalId: string): Promise<string | undefined> {
    if (chats.length === 0) return undefined;
    const { rows } = await withoutCustomerData('find the event of a message', () =>
      this.db.execute<{ id: string }>(sql`
        select ${channelEvents.id} as id from ${channelEvents}
        where ${ofChats(chats)} and ${messageIdOfEvent} = ${externalId}
        order by ${channelEvents.sourceId} like ${`${RECONCILE_SOURCE_PREFIX}%`},
          ${channelEvents.receivedAt}
        limit 1`),
    );
    return rows[0]?.id;
  }

  /**
   * How many messages of `chats` written since `connectedAt` were lost within the last
   * LOST_COUNT_WINDOW_MS: their event was processed and the message is not stored. Only `message.any`
   * counts — receipts, edits, deletions and reactions never bring a message — and only a message
   * written after the connection (history is never added, by design).
   */
  async count(chats: readonly string[], connectedAt: Date, now = new Date()): Promise<number> {
    if (chats.length === 0) return 0;
    const since = new Date(now.getTime() - LOST_COUNT_WINDOW_MS);
    const seconds = Math.floor(connectedAt.getTime() / 1000);
    const { rows } = await withoutCustomerData('count the lost messages', () =>
      this.db.execute<{ count: number }>(sql`
        select count(distinct ${messageIdOfEvent})::int as count from ${channelEvents}
        where ${ofChats(chats)}
          and ${channelEvents.receivedAt} > ${since}
          and ${channelEvents.processedAt} is not null
          and ${channelEvents.payload} -> 'payload' -> 'timestamp' >= to_jsonb(${seconds}::bigint)
          and ${noMessage}`),
    );
    return rows[0]?.count ?? 0;
  }

  /**
   * The count of lost messages of every number on the allow-list as stored now (by the number and
   * by the LID WAHA gave it); 0 before the first connection or for an empty list.
   */
  async countListed(now = new Date()): Promise<number> {
    const numbers = await this.settings.current('whatsapp.allowedNumbers');
    const connectedAt = await this.contacts.connectedAt();
    if (numbers.length === 0 || connectedAt === undefined) return 0;
    const lids = (await this.contacts.all())
      .filter((row) => numbers.includes(row.number) && row.lid !== null)
      .map((row) => row.lid!);
    return this.count(chatsOf(numbers, lids), connectedAt, now);
  }
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/waha-message-forms.int-spec.ts apps/api/test/whatsapp-losses.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  13 passed (13)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  253 passed (253)` и `Tests  2776 passed (2776)`. Полный прогон на медленной машине: одно ложное падение — `samo-prices.spec.ts › a large answer` (время чтения большого ответа под нагрузкой всего набора); отдельно файл проходит. В прогоне плана: `1 failed | 2775 passed (2776)`, затем `pnpm build` — код 0.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/channels/whatsapp/waha-events.ts apps/api/src/channels/whatsapp/whatsapp-reconcile.ts apps/api/src/conversations/conversations-store.ts apps/api/src/channels/whatsapp/lost-messages.ts apps/api/test/waha-message-forms.int-spec.ts apps/api/test/whatsapp-losses.int-spec.ts
git commit -m "fix(whatsapp): the head of an album is no message, a message without text or file is other, a message from the phone starts with the status WhatsApp gave it" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 2: Разовая правка сохранённых сообщений (миграция данных 0028)

Решение автора по разовой правке (координатор оставил на усмотрение): **миграция данных `0028_message_repair`**, рукописная (`drizzle-kit generate --custom`), а не скрипт на сервере. Почему: правка нужна одна и та же на каждой базе, где жил старый код (сервер — 5 пустых строк и 21 «застрявшее» сообщение), выполняется выкладкой в той же транзакции миграций, записана в журнале миграций и проверяется тестом; на новой базе и при повторном запуске она ничего не находит. Схема не меняется (`drizzle-kit` пишет пустой файл и копию снимка). Что делает — только то, что подтверждают сохранённые события самих сообщений (`channel_events` хранятся 30 дней; события сервера — 2026-10-12…14):

1. **Шапка альбома** (1 строка на сервере): удаляется сообщение без текста и без файлов, если его событие `message.any` — шапка альбома (`_data.Info.MediaType = collection` или объект `_data.Message.albumMessage`). Сообщение без содержания: на него ссылаются только `reply_to_id`, `ai_runs.trigger_message_id`/`reply_message_id` (`ON DELETE SET NULL`) и файлы (их нет). На сервере одно исходящее менеджера цитирует шапку — цитата пропадёт (она была на пустой пузырь); ходов AI с этой шапкой — 0. Удаление, а не `other`: иначе перед фото осталась бы заглушка вместо пустого пузыря — то, на что жаловался владелец. Счётчик непрочитанных диалога не пересчитывается: лишняя единица, если была, сбросится при открытии диалога.
2. **Остальные пустые тексты** (4 строки: геолокация, контакт, опрос, событие): `type = 'other'` — сообщение без текста и без файлов, кроме записок системы (их пишет не канал). Админка покажет заглушку (задача 3).
3. **Сообщения, оставшиеся «отправлено»** (21 строка менеджера с телефона): исходящее `sent` получает `delivered`, а если была квитанция прочтения — `read`, если на его id есть сохранённая квитанция нашего сообщения (`message.ack`, `fromMe = true`, `ack` 2…4). Id квитанции приводится к форме `messages.external_id` функцией `waha_event_message_id` (миграция 0021: та же форма, что `canonicalMessageId`). Статус только растёт: трогаются только строки `sent`.

**Откат образа:** не нужен — миграция только чинит данные, старый код читает `other` и `delivered`/`read` как раньше.

**Files:**
- Create: `apps/api/drizzle/0028_message_repair.sql`, `apps/api/drizzle/meta/0028_snapshot.json` (drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (drizzle-kit)
- Test: `apps/api/test/message-repair.int-spec.ts` (новый), `apps/api/test/migrate.int-spec.ts` (весь файл: миграций 29)

**Interfaces:** нет (данные).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/message-repair.int-spec.ts`:

```ts
import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { MIGRATIONS_SCHEMA, MIGRATIONS_TABLE, runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/**
 * Migration 0028 (stage 4, part 7): the messages the old reading of WhatsApp's forms stored, once.
 * The database is migrated, the rows are written as the old code wrote them, and 0028 runs again.
 */
describe('the repair of the stored messages (migration 0028)', () => {
  const created: string[] = [];

  afterAll(async () => {
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('removes the heads of albums, makes the other empty texts `other` and gives a message from the phone the receipt it missed', async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    const client = new pg.Client({ connectionString: database.url });
    await client.connect();
    try {
      await client.query(
        `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE id = (SELECT max(id) FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE})`,
      );
      const customer = await client.query<{ id: string }>(
        'INSERT INTO customers DEFAULT VALUES RETURNING id',
      );
      const conversation = await client.query<{ id: string }>(
        "INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'human') RETURNING id",
        [customer.rows[0]!.id],
      );
      const chat = '996555000111@c.us';
      /** A message as the old code stored it: `in` — the customer's, `out` — from the phone. */
      const message = async (
        externalId: string,
        direction: 'in' | 'out',
        fields: { type?: string; text?: string | null; status?: string } = {},
      ) => {
        const row = await client.query<{ id: string }>(
          `INSERT INTO messages (conversation_id, channel, direction, author, type, text, status, external_id, occurred_at)
           VALUES ($1, 'whatsapp', $2, $3, $4, $5, $6, $7, now()) RETURNING id`,
          [
            conversation.rows[0]!.id,
            direction,
            direction === 'in' ? 'customer' : 'manager',
            fields.type ?? 'text',
            fields.text === undefined ? null : fields.text,
            fields.status ?? (direction === 'in' ? 'received' : 'sent'),
            externalId,
          ],
        );
        return row.rows[0]!.id;
      };
      /** An event of WAHA as the webhook stored it. */
      const event = (name: string, payload: Record<string, unknown>) =>
        client.query(
          `INSERT INTO channel_events (channel, source_id, event, payload, processed_at)
           VALUES ('whatsapp', $1, $2, $3, now())`,
          [`evt_${String(Math.random()).slice(2)}`, name, { timestamp: Date.now(), payload }],
        );
      const any = (id: string, fromMe: boolean, data: Record<string, unknown>) =>
        event('message.any', {
          id: `${fromMe}_${chat}_${id}`,
          fromMe,
          body: '',
          hasMedia: false,
          _data: data,
        });
      const ack = (id: string, value: number, fromMe = true) =>
        event('message.ack', { id: `${fromMe}_${chat}_${id}`, fromMe, ack: value });

      await message('3EB0ALBUM0001', 'in');
      await any('3EB0ALBUM0001', false, { Info: { MediaType: 'collection' } });
      await message('3EB0ALBUM0002', 'out');
      await any('3EB0ALBUM0002', true, { Message: { albumMessage: { expectedImageCount: 2 } } });
      await message('3EB0PLACE0001', 'in');
      await any('3EB0PLACE0001', false, { Info: { MediaType: 'location' } });
      await message('3EB0CARD00001', 'in');
      const photo = await message('3EB0PHOTO0001', 'in', { type: 'text' });
      await client.query(
        "INSERT INTO attachments (message_id, position, mime_type) VALUES ($1, 0, 'image/jpeg')",
        [photo],
      );
      await message('3EB0HELLO0001', 'in', { text: 'Здравствуйте' });
      await message('3EB0PHONE0001', 'out', { text: 'Ответ' });
      await ack('3EB0PHONE0001', 2);
      await message('3EB0PHONE0002', 'out', { text: 'Ответ' });
      await ack('3EB0PHONE0002', 2);
      await ack('3EB0PHONE0002', 3);
      // The customer's own receipt of a message of the same id is not ours.
      await message('3EB0PHONE0003', 'out', { text: 'Ответ' });
      await ack('3EB0PHONE0003', 3, false);
      await message('3EB0PHONE0004', 'out', { text: 'Ответ', status: 'failed' });
      await ack('3EB0PHONE0004', 2);
      await message('3EB0PHONE0005', 'out', { text: 'Ответ' });

      expect(await runMigrations(database.url)).toEqual({ applied: 1 });

      const { rows } = await client.query<{ external_id: string; type: string; status: string }>(
        'SELECT external_id, type, status FROM messages ORDER BY external_id',
      );
      expect(rows.map((row) => [row.external_id, row.type, row.status])).toEqual([
        ['3EB0CARD00001', 'other', 'received'],
        ['3EB0HELLO0001', 'text', 'received'],
        ['3EB0PHONE0001', 'text', 'delivered'],
        ['3EB0PHONE0002', 'text', 'read'],
        ['3EB0PHONE0003', 'text', 'sent'],
        ['3EB0PHONE0004', 'text', 'failed'],
        ['3EB0PHONE0005', 'text', 'sent'],
        ['3EB0PHOTO0001', 'text', 'received'],
        ['3EB0PLACE0001', 'other', 'received'],
      ]);
    } finally {
      await client.end();
    }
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

    expect(result).toEqual({ applied: 29 });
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
    expect(await appliedRows(url)).toEqual([{ count: '29' }]);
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
    expect(await appliedRows(url)).toEqual([{ count: '29' }]);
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
    expect(results).toEqual([{ applied: 29 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '29' }]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/message-repair.int-spec.ts apps/api/test/migrate.int-spec.ts`

Expected: FAIL. `migrate.int-spec.ts` — три теста: `AssertionError: expected { applied: 28 } to deeply equal { applied: 29 }`, `expected [ { count: '28' } ] to deeply equal [ { count: '29' } ]`, `expected [ { applied: 28 }, { applied: +0 } ] to deeply equal [ { applied: 29 }, { applied: +0 } ]`; `message-repair.int-spec.ts` — `AssertionError: expected [ …(11) ] to deeply equal [ …(9) ]` (без 0028 тест заново применяет 0027, строки не исправлены); `Test Files  2 failed (2)`, `Tests  4 failed | 5 passed (9)`.

- [ ] **Step 3: Создать файл миграции**

Run: `pnpm --filter @amin/api db:generate --custom --name message_repair`

Expected: код выхода 0; `Prepared empty file for your custom SQL migration!` и `[✓] Your SQL migration file ➜ drizzle/0028_message_repair.sql 🚀`.

- [ ] **Step 4: Написать миграцию**

Замените содержимое `apps/api/drizzle/0028_message_repair.sql` целиком на:

```sql
-- Custom migration (`drizzle-kit generate --custom`), written by hand (stage 4, part 7): the
-- messages the old reading of WhatsApp's forms stored, once. Only what the stored events of the
-- messages themselves say is changed (`channel_events` are kept 30 days); a new database has no
-- such rows, and a second run finds none.
--
-- 1. The head of an album (several photos sent at once) was an empty message before the photos:
--    removed. Its event `message.any` names an album in `_data` of GOWS (`Info.MediaType` or
--    `Message.albumMessage`); its id in the canonical form of `messages.external_id`
--    (`waha_event_message_id`, migration 0021).
WITH heads AS (
  SELECT waha_event_message_id(payload) AS external_id
  FROM channel_events
  WHERE channel = 'whatsapp' AND event = 'message.any'
    AND (payload #>> '{payload,_data,Info,MediaType}' = 'collection'
      OR jsonb_typeof(payload #> '{payload,_data,Message,albumMessage}') = 'object')
)
DELETE FROM messages m
USING heads h
WHERE m.channel = 'whatsapp' AND m.external_id = h.external_id
  AND m.type = 'text' AND m.text IS NULL
  AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.message_id = m.id);
--> statement-breakpoint
-- 2. Any other message without text or file was a location, a contact, a poll or an event: `other`.
--    A note of the system is never one (the channel never writes it).
UPDATE messages m SET type = 'other'
WHERE m.type = 'text' AND m.text IS NULL AND m.author IN ('customer', 'manager')
  AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.message_id = m.id);
--> statement-breakpoint
-- 3. A message from the phone whose receipt came before it was stored stayed `sent`: it gets the
--    furthest receipt of our own message stored for its id (2 DEVICE — delivered, 3 READ and
--    4 PLAYED — read). Statuses only move forward: only `sent` changes.
WITH receipts AS (
  SELECT waha_event_message_id(payload) AS external_id,
    max((payload #>> '{payload,ack}')::int) AS ack
  FROM channel_events
  WHERE channel = 'whatsapp' AND event = 'message.ack'
    AND payload #>> '{payload,fromMe}' = 'true'
    AND payload #>> '{payload,ack}' IN ('2', '3', '4')
  GROUP BY 1
)
UPDATE messages m
SET status = CASE WHEN r.ack >= 3 THEN 'read' ELSE 'delivered' END
FROM receipts r
WHERE m.channel = 'whatsapp' AND m.direction = 'out' AND m.status = 'sent'
  AND m.external_id = r.external_id;
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/message-repair.int-spec.ts apps/api/test/migrate.int-spec.ts && pnpm --filter @amin/api db:check`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  9 passed (9)`; `db:check` — `Everything's fine 🐶🔥`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  254 passed (254)` и `Tests  2777 passed (2777)`. Полный прогон на медленной машине: одно ложное падение — `samo-prices.spec.ts › a large answer` (время чтения большого ответа под нагрузкой всего набора); отдельно файл проходит. В прогоне плана: `1 failed | 2776 passed (2777)`, затем `pnpm build` — код 0.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/drizzle/0028_message_repair.sql apps/api/drizzle/meta/0028_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/test/message-repair.int-spec.ts apps/api/test/migrate.int-spec.ts
git commit -m "fix(whatsapp): migration 0028 removes the stored heads of albums, makes the other empty texts other and gives a message from the phone the receipt it missed" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 3: «Диалоги»: галочки у исходящих, заглушка у сообщения, которое панель не показывает

Замечание владельца 2 («не видно прочитаны сообщения или нет») и последняя часть замечания 1. У исходящего сообщения вместо мелкого слова «Отправлено / Доставлено / Прочитано» — галочки, как в WhatsApp: 🕓 — в очереди, ✓ — отправлено, ✓✓ — доставлено, синие ✓✓ — прочитано; слово статуса — их название (`aria-label`) и подсказка (`title`). Ошибка — красный значок ⚠ перед прежним текстом с причиной; «Ждёт канала» и «Отменено» — словами, как раньше. Сообщение без текста и без файлов (`other` задачи 1 — геолокация, контакт, опрос, событие; и любое такое из прошлого) больше не пустой пузырь: «Сообщение этого вида (геолокация, контакт, опрос) пока не показывается — откройте его в телефоне». Синие галочки появятся, только если WhatsApp присылает отчёт о прочтении: на сервере ни одного READ на наши сообщения ещё не было — у тестового клиента или на номере турфирмы, вероятно, выключены «Отчёты о прочтении» (вопрос владельцу, см. карту этапа).

**Files:**
- Modify: `apps/admin/src/conversations/message-item.tsx` (весь файл), `apps/admin/src/i18n/ru.ts` (весь файл)
- Test: `apps/admin/src/pages/conversation-ticks.spec.tsx` (новый), `apps/admin/src/pages/conversations-page.spec.tsx` (весь файл: «Прочитано» — название галочек)

**Interfaces:**
- Produces: текст `conversations.message.notShown` (`ru.ts`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/conversation-ticks.spec.tsx`:

```tsx
import type { MessageView } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { conversation, ID, message, signedIn, withConversation } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

/** A message of ours with `text` and the given status. */
const outgoing = (n: number, text: string, fields: Partial<MessageView> = {}) =>
  message({
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e${String(n).padStart(2, '0')}`,
    direction: 'out',
    author: 'manager',
    managerName: 'Анна',
    text,
    status: 'sent',
    ...fields,
  });

/** The article of the message whose text is `text`. */
const articleOf = async (text: string) =>
  (await screen.findByText(text)).closest('article') as HTMLElement;

describe('the ticks and the marks of a message in a conversation (stage 4, part 7)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows ticks, as in WhatsApp, named by the status: a clock, one, two, two blue', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      outgoing(10, 'Прочитано клиентом', { status: 'read' }),
      outgoing(11, 'Дошло до телефона', { status: 'delivered' }),
      outgoing(12, 'Ушло в WhatsApp', { status: 'sent' }),
      outgoing(13, 'Ещё не ушло', { status: 'queued' }),
    ]);
    renderApp(`/conversations/${ID}`);

    const ticks = async (text: string, name: string) =>
      within(await articleOf(text)).getByRole('img', { name });
    expect(await ticks('Ещё не ушло', 'В очереди')).toHaveTextContent('🕓');
    expect(await ticks('Ушло в WhatsApp', 'Отправлено')).toHaveTextContent(/^✓$/);
    const delivered = await ticks('Дошло до телефона', 'Доставлено');
    const read = await ticks('Прочитано клиентом', 'Прочитано');
    expect(delivered).toHaveTextContent('✓✓');
    expect(read).toHaveTextContent('✓✓');
    expect(delivered).toHaveAttribute('data-status', 'delivered');
    expect(read).toHaveAttribute('data-status', 'read');
    expect(read).toHaveAttribute('title', 'Прочитано');
  });

  it('marks a failed message with a sign before its reason, and gives an incoming one no ticks', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      outgoing(20, 'Не дошло', { status: 'failed', error: 'WAHA refused the message: HTTP 422' }),
      message({ text: 'Здравствуйте' }),
    ]);
    renderApp(`/conversations/${ID}`);

    const failed = within(await articleOf('Не дошло'));
    expect(failed.getByText('⚠')).toBeInTheDocument();
    expect(
      failed.getByText('Не отправлено. Причина: WAHA refused the message: HTTP 422'),
    ).toBeInTheDocument();
    expect(within(await articleOf('Здравствуйте')).queryByRole('img')).toBeNull();
  });

  it('says what it does not show instead of an empty message: a location, a contact, a poll', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({ id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e31', type: 'other', text: null }),
      message({ id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e32', type: 'text', text: null }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e33',
        type: 'image',
        text: null,
        attachments: [
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a31',
            mimeType: 'image/jpeg',
            fileName: null,
            size: 2048,
            duration: null,
            status: 'stored',
          },
        ],
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    const articles = await screen.findAllByRole('article');
    const notShown =
      'Сообщение этого вида (геолокация, контакт, опрос) пока не показывается — откройте его в телефоне.';
    expect(articles).toHaveLength(3);
    expect(within(articles[0]!).queryByText(notShown)).toBeNull();
    expect(within(articles[1]!).getByText(notShown)).toBeInTheDocument();
    expect(within(articles[2]!).getByText(notShown)).toBeInTheDocument();
  });
});
```

Замените содержимое `apps/admin/src/pages/conversations-page.spec.tsx` целиком на:

```tsx
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import {
  AT,
  CURSOR,
  calls,
  conversation,
  customer,
  ID,
  message,
  OTHER,
  STAFF,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

describe('the «Диалоги» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of every manager and lists the open conversations with what to see first', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', {
      status: 200,
      body: {
        conversations: [
          conversation({ unreadCount: 2 }),
          conversation({
            id: OTHER,
            customer: customer({ id: OTHER, name: null, phone: '77012345678' }),
            mode: 'human',
            assignedManager: { id: MANAGER.id, name: 'Анна' },
            attention: 'late_message',
            attentionAt: AT,
            lastMessage: { author: 'ai', type: 'image', text: null, deleted: false },
            listed: false,
          }),
        ],
        nextBefore: null,
      },
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Диалоги' }));

    expect(await screen.findByRole('heading', { name: 'Диалоги' })).toBeInTheDocument();
    const first = (await screen.findByRole('link', { name: 'Айгуль' })).closest(
      'div.mantine-Paper-root',
    );
    expect(within(first as HTMLElement).getByText('+996555123456')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText('Хочу в Турцию')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByLabelText('Непрочитанных: 2')).toHaveTextContent('2');
    expect(within(first as HTMLElement).getByText('Отвечает AI')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText(formatDateTime(AT))).toBeInTheDocument();
    const second = screen
      .getByRole('link', { name: '+77012345678' })
      .closest('div.mantine-Paper-root');
    expect(within(second as HTMLElement).getByText('AI: Фото')).toBeInTheDocument();
    for (const badge of [
      'Отвечает менеджер',
      'Ждёт менеджера',
      'Ведёт: Анна',
      'Номер не в списке',
    ]) {
      expect(within(second as HTMLElement).getByText(badge)).toBeInTheDocument();
    }
    expect(calls(api, 'GET /api/conversations')[0]!.search).toBe('?filter=open');
  });

  it('switches between the lists and goes page by page', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? {
            conversations: [
              conversation({
                id: OTHER,
                customer: customer({ id: OTHER, name: 'Бакыт', phone: null }),
              }),
            ],
            nextBefore: null,
          }
        : { conversations: [conversation()], nextBefore: CURSOR },
    }));
    const { user } = renderApp('/conversations');

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));
    expect(await screen.findByRole('link', { name: 'Бакыт' })).toBeInTheDocument();
    expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe(
      `?filter=open&before=${CURSOR}`,
    );

    await user.click(screen.getByText('Мои'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=mine'),
    );
    await user.click(screen.getByText('Ждут менеджера'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=attention'),
    );
  });

  it('says when a list is empty', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
    renderApp('/conversations?filter=closed');

    expect(await screen.findByText('Закрытых диалогов нет.')).toBeInTheDocument();
  });

  it('opens a conversation with its messages, oldest at the top, and marks it read', async () => {
    const api = signedIn();
    const current = conversation({ unreadCount: 1 });
    withConversation(api, current, [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
        direction: 'out',
        author: 'manager',
        managerName: 'Анна',
        text: 'Добрый день!',
        status: 'read',
        occurredAt: '2026-10-10T08:05:00.000Z',
      }),
      message(),
    ]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    const articles = await screen.findAllByRole('article');
    expect(articles.map((article) => article.getAttribute('aria-label'))).toEqual([
      `Клиент, ${formatDateTime(AT)}`,
      `Анна, ${formatDateTime('2026-10-10T08:05:00.000Z')}`,
    ]);
    expect(within(articles[1]!).getByRole('img', { name: 'Прочитано' })).toHaveTextContent('✓✓');
    await waitFor(() => expect(calls(api, `POST /api/conversations/${ID}/read`)).toHaveLength(1));
  });

  it('shows the marks of the messages: edited, deleted, a reaction, files, held, failed with its reason', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e05',
        direction: 'out',
        author: 'ai',
        text: 'Есть тур',
        status: 'failed',
        error: 'WAHA refused the message: HTTP 422',
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e04',
        direction: 'out',
        author: 'manager',
        managerName: null,
        text: 'Сейчас уточню',
        status: 'queued',
        heldAt: AT,
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
        type: 'image',
        text: 'Хочу в Анталью',
        editHistory: [{ text: 'Хочу в Турцию', replacedAt: AT }],
        editedAt: AT,
        deletedAt: AT,
        reaction: '👍',
        attachments: [
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
            mimeType: 'image/jpeg',
            fileName: null,
            size: 2048,
            duration: null,
            status: 'stored',
          },
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
            mimeType: 'application/pdf',
            fileName: 'путёвка.pdf',
            size: 4096,
            duration: null,
            status: 'stored',
          },
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a03',
            mimeType: 'audio/ogg',
            fileName: null,
            size: null,
            duration: 7,
            status: 'pending',
          },
        ],
      }),
    ]);
    const { user } = renderApp(`/conversations/${ID}`);

    const [edited, held, failed] = await screen.findAllByRole('article');
    const inside = within(edited!);
    expect(inside.getByText('изменено')).toBeInTheDocument();
    expect(inside.getByText('удалено клиентом')).toBeInTheDocument();
    expect(inside.getByText('Реакция клиента: 👍')).toBeInTheDocument();
    expect(inside.getByRole('img', { name: 'Фото клиента' })).toHaveAttribute(
      'src',
      '/api/attachments/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
    );
    expect(inside.getByRole('link', { name: 'Скачать: путёвка.pdf' })).toHaveAttribute(
      'href',
      '/api/attachments/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
    );
    expect(inside.getByText('Файл загружается…')).toBeInTheDocument();
    await user.click(inside.getByRole('button', { name: 'Прежние версии: 1' }));
    expect(inside.getByText(`${formatDateTime(AT)}: Хочу в Турцию`)).toBeInTheDocument();
    expect(within(held!).getByText('Менеджер с телефона')).toBeInTheDocument();
    expect(within(held!).getByText(/Ждёт канала/)).toBeInTheDocument();
    expect(
      within(failed!).getByText('Не отправлено. Причина: WAHA refused the message: HTTP 422'),
    ).toBeInTheDocument();
  });

  it('loads the earlier messages on demand', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/messages`, (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? { messages: [message({ id: OTHER, text: 'Самое первое' })], nextBefore: null }
        : { messages: [message()], nextBefore: CURSOR },
    }));
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Показать ранние сообщения' }));

    expect(await screen.findByText('Самое первое')).toBeInTheDocument();
    const texts = screen.getAllByRole('article').map((article) => article.textContent);
    expect(texts[0]).toContain('Самое первое');
    expect(
      screen.queryByRole('button', { name: 'Показать ранние сообщения' }),
    ).not.toBeInTheDocument();
  });

  it('sends a reply and clears the field, and refuses an empty one', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const field = await screen.findByRole('textbox', { name: 'Ответ клиенту' });

    await user.click(screen.getByRole('button', { name: 'Отправить' }));
    expect(screen.getByText('Введите текст сообщения')).toBeInTheDocument();
    await user.type(field, '  Добрый день!  ');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => expect(field).toHaveValue(''));
    expect(calls(api, `POST /api/conversations/${ID}/messages`).map((call) => call.body)).toEqual([
      { text: 'Добрый день!' },
    ]);
  });

  it('says why the server refused a reply', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 409,
      body: { statusCode: 409, code: 'CONVERSATION_NOT_LISTED', message: 'Not listed' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.type(await screen.findByRole('textbox', { name: 'Ответ клиенту' }), 'Да');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Номера клиента нет в списке разрешённых: ответ не отправлен.',
    );
  });

  it('offers no reply to a contact off the allow-list', async () => {
    const api = signedIn();
    withConversation(api, conversation({ listed: false }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('textbox', { name: 'Ответ клиенту' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Отправить' })).toBeDisabled();
    expect(screen.getByText(/ответить из админки нельзя/)).toBeInTheDocument();
  });

  it('takes the conversation, gives it back to the AI and closes it', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    const taken = conversation({
      mode: 'human',
      assignedManager: { id: STAFF.id, name: 'Анна' },
    });
    api.on('POST', `/conversations/${ID}/takeover`, { status: 200, body: taken });
    api.on('POST', `/conversations/${ID}/return-to-ai`, { status: 200, body: conversation() });
    api.on('POST', `/conversations/${ID}/close`, {
      status: 200,
      body: conversation({ status: 'closed' }),
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Взять себе' }));
    expect(await screen.findByText('Отвечает менеджер')).toBeInTheDocument();
    // Theirs now: nothing to take, the AI can have it back.
    expect(screen.queryByRole('button', { name: 'Взять себе' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Вернуть AI' }));
    expect(await screen.findByText('Отвечает AI')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Закрыть диалог' }));

    expect(await screen.findByText('Закрыт')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Закрыть диалог' })).not.toBeInTheDocument();
  });

  it('says a conversation is not there', async () => {
    const api = signedIn();
    api.on('GET', `/conversations/${ID}`, {
      status: 404,
      body: { statusCode: 404, code: 'NOT_FOUND', message: 'No such conversation' },
    });
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Такого диалога нет: возможно, ссылка устарела.',
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/conversation-ticks.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx`

Expected: FAIL. `conversation-ticks.spec.tsx` — `Unable to find an accessible element with the role "img" and name "В очереди"`, `Unable to find an element with the text: ⚠`, `Unable to find an element with the text: Сообщение этого вида …`; `conversations-page.spec.tsx › opens a conversation …` — `Unable to find an accessible element with the role "img" and name "Прочитано"`; `Test Files  2 failed (2)`, `Tests  4 failed | 10 passed (14)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/admin/src/conversations/message-item.tsx` целиком на:

```tsx
import {
  type AttachmentView,
  EDIT_WINDOW_MINUTES,
  type MessageStatus,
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

/**
 * The ticks of an outgoing message, as in WhatsApp (stage 4, part 7): a clock while it waits, one
 * tick sent, two delivered, two blue read. Blue ticks need the customer's and the agency's read
 * receipts on: WhatsApp sends none otherwise.
 */
const TICKS: Partial<Record<MessageStatus, { mark: string; color: string }>> = {
  queued: { mark: '🕓', color: 'dimmed' },
  sent: { mark: '✓', color: 'dimmed' },
  delivered: { mark: '✓✓', color: 'dimmed' },
  read: { mark: '✓✓', color: 'blue' },
};

/**
 * What became of an outgoing message: its ticks, named by the status in words (`aria-label`, the
 * hint); held for the channel, failed with its reason, or cancelled — in words. Nothing for an
 * incoming one.
 */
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
      <Group gap={4} wrap="nowrap">
        <Text size="xs" c="red" aria-hidden>
          ⚠
        </Text>
        <Text size="xs" c="red">
          {t('conversations.message.statuses.failed')}
          {message.error !== null &&
            ` ${t('conversations.message.reason', { reason: message.error })}`}
        </Text>
      </Group>
    );
  }
  const word = t(`conversations.message.statuses.${message.status}`);
  const ticks = TICKS[message.status];
  if (ticks === undefined) {
    return (
      <Text size="xs" c="dimmed">
        {word}
      </Text>
    );
  }
  return (
    <Text
      size="xs"
      fw={700}
      c={ticks.color}
      role="img"
      aria-label={word}
      title={word}
      data-status={message.status}
      style={{ letterSpacing: '-0.2em' }}
    >
      {ticks.mark}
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
        {!editing && (message.text ?? '') === '' && message.attachments.length === 0 && (
          <Text size="sm" c="dimmed" fs="italic">
            {t('conversations.message.notShown')}
          </Text>
        )}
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
      ai_failed: 'Ждёт менеджера: AI не смог ответить',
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
      // A message without text or file: a location, a contact, a poll (stage 4, part 7).
      notShown:
        'Сообщение этого вида (геолокация, контакт, опрос) пока не показывается — откройте его в телефоне.',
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
        ai_failed:
          'AI не смог ответить, а передать диалог менеджеру не получилось из-за сбоя сервера. Клиент ответа не получил — ответьте сами или верните диалог AI.',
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/conversation-ticks.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  14 passed (14)`.

- [ ] **Step 5: Прогнать все проверки, сборку и проверку админки**

Run: `pnpm check && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; `Test Files  255 passed (255)` и `Tests  2780 passed (2780)`; `e2e-smoke.sh`: `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/conversations/message-item.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/conversation-ticks.spec.tsx apps/admin/src/pages/conversations-page.spec.tsx
git commit -m "feat(admin): ticks of an outgoing message, and a message the panel does not show says so" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 4: SAMO: что ещё о туре уже приходит в ответе цен — в `offers.raw`

Замечание владельца 5, часть «данные». В ответе `SearchTour_PRICES` уже приходит больше, чем адаптер читал (диагностика, `apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.json`). Без новых методов SAMO и без миграции схемы (`offers.raw` — `jsonb`) адаптер теперь сохраняет в `details` (→ `offers.raw`): ночи в отеле (`hnights` → `hotelNights`: могут отличаться от ночей тура), ссылку на страницу отеля и тура у поставщика (`hotelUrl`, `tourUrl` — только `https://`, до 500 знаков: ссылка `http://` или с другой схемой, в том числе адрес внутренней сети из примера документации, не сохраняется), особенности отеля (`attributes[].name` → `hotelAttributes`, до 20 названий по 100 знаков), примечания к номеру, питанию, СПО и туру (`roomNote`, `mealNote`, `spoNote` → `specialOfferNote`, `note`; до 1 000 знаков, длиннее — обрезаются), раннее бронирование (`spoEarlyBooking` → `earlyBooking: true`), срок СПО (`spoDateEnd` → `specialOfferUntil`), условия отмены (`externalCancelDate` → `cancelBefore`, `externalCancelPenalty` → `cancelPenalty`, `externalCancelPenaltyCurr` → `cancelPenaltyCurrency`), принимающую сторону (`partnerIncoming` → `receivingParty`), данные перелёта, если поставщик их даёт строкой (`flightData` → `flight`, до 500 знаков; в ответах Kompas пока пусто). Пустое, `null` и поле другой формы — просто отсутствует (как остальные необязательные поля: неправильное примечание не стоит предложения). Описание и фото отеля (`Hotels_DETAILS`) — не в этой части (перенос). Старые предложения просто без новых полей.

**Files:**
- Modify: `apps/api/src/suppliers/samo/samo-prices.ts` (весь файл), `apps/api/src/suppliers/travel-supplier.ts` (весь файл: в `details` — и список строк)
- Test: `apps/api/src/suppliers/samo/samo-prices.spec.ts` (весь файл: новые поля в двух образцах и тесты формы)

**Interfaces:**
- Produces: ключи `offers.raw` — `hotelNights`, `hotelUrl`, `tourUrl`, `hotelAttributes` (`string[]`), `roomNote`, `mealNote`, `specialOfferNote`, `note`, `earlyBooking`, `specialOfferUntil`, `cancelBefore`, `cancelPenalty`, `cancelPenaltyCurrency`, `receivingParty`, `flight`; `SupplierOffer.details: Readonly<Record<string, string | number | boolean | readonly string[]>>`; `SAMO_LINK_MAX_LENGTH`, `SAMO_NOTE_MAX_LENGTH`, `SAMO_ATTRIBUTES_MAX` (`samo-prices.ts`).

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/suppliers/samo/samo-prices.spec.ts` целиком на:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SupplierError } from '../supplier-error.js';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import { readPrices } from './samo-adapter.js';
import {
  availabilityOf,
  findRechecked,
  flightAvailabilityOf,
  hotelAvailabilityOf,
  PricesAnswerSchema,
  PricesPageSchema,
  recheckParams,
  type SamoOfferRequest,
  type SamoPriceContext,
  searchParams,
} from './samo-prices.js';

/** The derived answers of the fake SAMO server (`apps/api/test/fixtures/samo`, see its README). */
const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo');
const fixtureText = readFileSync(path.join(FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8');
const fixture = JSON.parse(fixtureText) as { SearchTour_PRICES: { prices: object[] } };
/** The one price of the documentation's example, as the fixture carries it. */
const PRICE = fixture.SearchTour_PRICES.prices[0] as Record<string, unknown>;
/** The live answer of Kompas: page 1 of a search, three prices of a hundred (`kompas/`). */
const live = JSON.parse(
  readFileSync(path.join(FIXTURES_DIR, 'kompas', 'SearchTour_PRICES.json'), 'utf8'),
) as { SearchTour_PRICES: { prices: Record<string, unknown>[] } };
const LIVE_PRICE = live.SearchTour_PRICES.prices[0]!;

const CONTEXT: SamoPriceContext = {
  departureId: '2',
  countryId: '6',
  adults: 1,
  childrenAges: [],
  currencyId: '1',
};

const QUERY: SupplierSearchQuery = {
  departureId: '2',
  countryId: '6',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
};

const offersOf = (prices: unknown[], context = CONTEXT) => readPrices(prices, context).items;
const one = (fields: Record<string, unknown> = {}): SupplierOffer =>
  offersOf([{ ...PRICE, ...fields }])[0]!;

describe('a SAMO price as an offer', () => {
  it('reads the example of the documentation', () => {
    const answer = PricesAnswerSchema.parse(fixture.SearchTour_PRICES);

    expect(readPrices(answer, CONTEXT)).toEqual({
      items: [
        {
          externalId:
            '0x0100167AA20000000200000006A2D3000000000003000000000000000D00004093000000040000000500000073000000000000000000000001',
          hotelExternalId: '16531',
          hotelName: 'Adora Golf Resort',
          resortExternalId: '5',
          resortName: 'Antalya',
          category: '*****',
          room: 'STD ROOM',
          meal: 'UAI',
          checkIn: '2014-02-15',
          nights: 13,
          price: 601,
          currency: 'USD',
          // `YYFR`: a quarter of the stay on request.
          hotelAvailability: 'request',
          flightThere: 'yes',
          flightBack: 'yes',
          // `<momentConfirm></momentConfirm>`: an empty flag is "no".
          instantConfirmation: false,
          stopSale: false,
          request: {
            departureId: '2',
            countryId: '6',
            hotelId: '16531',
            checkIn: '2014-02-15',
            nights: 13,
            adults: 1,
            childrenAges: [],
            currencyId: '1',
            roomKey: '4',
            mealKey: '115',
            placementKey: '5',
            tourKey: '3',
            programTypeKey: '1',
          },
          details: {
            tour: 'Antalya for online',
            programType: 'Стандарт',
            placement: 'SNGL',
            checkOut: '2014-02-28',
            hotelAvailability: 'YYFR',
            // `<bron>1</bron>`: kept, not acted on.
            bookable: true,
            // `hotelUrl` of the example is `http://192.168.0.38/…`: not a link that is kept.
            hotelAttributes: ['Рекомендуем', 'Семейный', 'Молодежный', 'Активный'],
            roomNote: 'Прекрасный двухместный номер',
            receivingParty: 'Travel Profi',
          },
        },
      ],
      skipped: 0,
      problems: [],
    });
  });

  it('reads a live price of Kompas', () => {
    const context: SamoPriceContext = {
      departureId: '912',
      countryId: '23',
      adults: 2,
      childrenAges: [],
      currencyId: '2',
    };

    const listing = readPrices(PricesAnswerSchema.parse(live.SearchTour_PRICES), context);

    expect(listing).toMatchObject({ skipped: 0, problems: [] });
    expect(listing.items).toHaveLength(3);
    // The id is 270 characters, all of it kept.
    expect(listing.items[0]!.externalId).toHaveLength(270);
    expect(listing.items[0]).toEqual({
      externalId: LIVE_PRICE['id'],
      hotelExternalId: '33820',
      hotelName: 'Red Castle Hotel*',
      resortExternalId: '121',
      resortName: 'Sharjah',
      category: '4*',
      room: 'DELUXE SUITE',
      meal: 'ROOM ONLY',
      checkIn: '2026-10-16',
      nights: 7,
      price: 1524.2,
      currency: 'USD',
      // `RRRR`: every quarter on request.
      hotelAvailability: 'request',
      flightThere: 'yes',
      flightBack: 'yes',
      // `"momentConfirm": ""`.
      instantConfirmation: false,
      stopSale: false,
      request: {
        departureId: '912',
        countryId: '23',
        hotelId: '33820',
        checkIn: '2026-10-16',
        nights: 7,
        adults: 2,
        childrenAges: [],
        currencyId: '2',
        roomKey: '83',
        mealKey: '8',
        placementKey: '4962',
        tourKey: '1288',
        programTypeKey: '1',
      },
      details: {
        tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
        programType: 'Стандарт',
        placement: '2ADL',
        checkOut: '2026-10-23',
        hotelAvailability: 'RRRR',
        specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
        // `"bron": true`.
        bookable: true,
        hotelNights: 7,
        hotelUrl:
          'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
        hotelAttributes: ['Family', '2-я береговая линия'],
        // `"spoEarlyBooking": 0`, empty notes and `"externalCancelDate": null` are not kept.
        specialOfferUntil: '2027-03-31',
        receivingParty: 'TOUROPERATOR KOMPAS TOO',
      },
    });
  });

  it('keeps the notes, the special offer, the cancellation and the flights when the supplier gives them', () => {
    const offer = one({
      hnights: '6',
      tourUrl: 'https://kompastour.com/tours/1288',
      roomNote: '  Вид на море  ',
      mealNote: 'Завтрак шведский стол',
      spoNote: 'Только для новых бронирований',
      note: 'Трансфер включён',
      spoEarlyBooking: 1,
      spoDateEnd: '20270331',
      externalCancelDate: '20261101',
      externalCancelPenalty: '150.5',
      externalCancelPenaltyCurr: 'USD',
      flightData: 'FZ 1660 FRU-DXB 05:40',
    });

    expect(offer.details).toMatchObject({
      hotelNights: 6,
      tourUrl: 'https://kompastour.com/tours/1288',
      roomNote: 'Вид на море',
      mealNote: 'Завтрак шведский стол',
      specialOfferNote: 'Только для новых бронирований',
      note: 'Трансфер включён',
      earlyBooking: true,
      specialOfferUntil: '2027-03-31',
      cancelBefore: '2026-11-01',
      cancelPenalty: 150.5,
      cancelPenaltyCurrency: 'USD',
      flight: 'FZ 1660 FRU-DXB 05:40',
    });
  });

  it('keeps a link to the supplier only when it is https, and nothing of a field of another form', () => {
    for (const url of [
      'javascript:alert(1)',
      'http://192.168.0.38/tour/hotels',
      'ftp://kompastour.com/a',
      'kompastour.com/hotel',
      `https://kompastour.com/${'a'.repeat(500)}`,
      42,
    ]) {
      expect(one({ hotelUrl: url, tourUrl: url }).details).not.toHaveProperty('hotelUrl');
      expect(one({ hotelUrl: url, tourUrl: url }).details).not.toHaveProperty('tourUrl');
    }
    const offer = one({
      hnights: 'seven',
      attributes: 'Family',
      spoEarlyBooking: 'maybe',
      spoDateEnd: '2027-03-31',
      externalCancelDate: '01.11.2026',
      externalCancelPenalty: 'free',
      flightData: { in: 'FZ 1660' },
      partnerIncoming: '',
    });
    for (const key of [
      'hotelNights',
      'hotelAttributes',
      'earlyBooking',
      'specialOfferUntil',
      'cancelBefore',
      'cancelPenalty',
      'flight',
      'receivingParty',
    ]) {
      expect(offer.details).not.toHaveProperty(key);
    }
  });

  it('keeps each feature of a hotel once, by its name, at most twenty, and cuts a long note', () => {
    const features = [
      { id: 1, name: ' Family ' },
      { id: 2, name: 'Family' },
      { id: 3, name: '' },
      { id: 4 },
      'Wi-Fi',
      ...Array.from({ length: 30 }, (_, index) => ({ id: 10 + index, name: `Feature ${index}` })),
    ];

    const offer = one({ attributes: features, note: 'н'.repeat(1_500) });

    const kept = offer.details['hotelAttributes'] as string[];
    expect(kept).toHaveLength(20);
    expect(kept.slice(0, 2)).toEqual(['Family', 'Feature 0']);
    expect(offer.details['note']).toBe('н'.repeat(1_000));
  });

  it('keeps an id of up to 1 000 characters', () => {
    const id = `0x${'A'.repeat(998)}`;

    expect(one({ id }).externalId).toBe(id);
  });

  it('reads numbers and flags in every form SAMO sends them', () => {
    expect(
      one({ nights: 7, price: 2753.72, hotelKey: 16531, momentConfirm: true, stopSale: false }),
    ).toMatchObject({
      nights: 7,
      price: 2753.72,
      hotelExternalId: '16531',
      instantConfirmation: true,
    });
    expect(one({ momentConfirm: '1', stopSale: '1' })).toMatchObject({
      instantConfirmation: true,
      stopSale: true,
    });
    expect(one({ stopSpog: 1 }).stopSale).toBe(true);
  });

  it('reads a stop flag of an unexpected form as stopped, and an absent one as not', () => {
    expect(one({ stopSale: 'maybe' }).stopSale).toBe(true);
    expect(one({ stopSpog: '2' }).stopSale).toBe(true);
    expect(one({ stopSale: null, stopSpog: undefined }).stopSale).toBe(false);
  });

  it('leaves out what it keeps but does not need when it is missing or malformed', () => {
    const offer = one({
      star: '',
      room: null,
      roomKey: 'four',
      momentConfirm: 'maybe',
      checkOut: '2014-02',
      freights: 'none',
      hotelAvailability: undefined,
    });

    expect(offer.category).toBeUndefined();
    expect(offer.room).toBe('');
    expect(offer.request).not.toHaveProperty('roomKey');
    expect(offer).not.toHaveProperty('instantConfirmation');
    expect(offer.details).not.toHaveProperty('checkOut');
    expect(offer).toMatchObject({
      flightThere: 'unknown',
      flightBack: 'unknown',
      hotelAvailability: 'unknown',
    });
  });

  it.each([
    ['an object with its prices', { prices: [PRICE] }, 1],
    ['a plain list of prices', [PRICE], 1],
    ['an object with an empty list', { prices: [] }, 0],
    ['an object whose list is an empty element', { prices: '' }, 0],
    ['an object without prices', { part: true }, 0],
  ])('takes the answer as %s', (_form, value, count) => {
    expect(PricesAnswerSchema.parse(value)).toHaveLength(count);
  });

  it.each([
    [
      'an object with its pager',
      { prices: [PRICE], pager: { current: 1, total: 6 } },
      { current: 1, total: 6 },
    ],
    [
      'the pager of an error',
      { prices: [], pager: { current: '1', total: '0' } },
      { current: 1, total: 0 },
    ],
    ['an absurd page count', { prices: [PRICE], pager: { current: 1, total: 1e12 } }, undefined],
    ['a malformed pager', { prices: [PRICE], pager: { current: 'one' } }, undefined],
    ['an object without a pager', { prices: [PRICE] }, undefined],
    ['a plain list of prices', [PRICE], undefined],
  ])('reads the pages of %s', (_form, value, pages) => {
    expect(PricesPageSchema.parse(value).pages).toEqual(pages);
  });

  it('refuses an answer that is neither a list nor an object with a list', () => {
    expect(PricesAnswerSchema.safeParse({ prices: { price: PRICE } }).success).toBe(false);
    expect(PricesAnswerSchema.safeParse('no prices').success).toBe(false);
  });

  it('leaves out a price without a field an offer needs, saying where, and keeps the rest', () => {
    const prices: Record<string, unknown>[] = Array.from({ length: 150 }, (_, index) => ({
      ...PRICE,
      id: `0x${index}`,
    }));
    prices[3] = { ...PRICE, hotelKey: '' };

    const listing = readPrices(prices, CONTEXT);

    expect(listing.items).toHaveLength(149);
    expect(listing).toMatchObject({ skipped: 1, problems: ['[3].hotelKey'] });
  });

  it.each([
    ['without an id', { id: '' }, '[0].id'],
    ['without a price', { price: '' }, '[0].price'],
    ['with a negative price', { price: '-1' }, '[0].price'],
    ['without a currency', { currency: '' }, '[0].currency'],
    ['with a date out of the calendar', { checkIn: '20140231' }, '[0].checkIn'],
    ['without nights', { nights: '0' }, '[0].nights'],
    ['with a price over what an offer can hold', { price: '10000000000' }, '[0].price'],
    ['with more nights than a year', { nights: '367' }, '[0].nights'],
    ['with an id over 1 000 characters', { id: `0x${'A'.repeat(999)}` }, '[0].id'],
  ])('fails with unknown when every price is %s', (_case, fields, where) => {
    let error: unknown;
    try {
      readPrices(
        [
          { ...PRICE, ...fields },
          { ...PRICE, ...fields },
        ],
        CONTEXT,
      );
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_PRICES' });
    expect((error as SupplierError).detail).toContain(`SearchTour_PRICES${where}`);
  });
});

describe('places', () => {
  it.each([
    ['Y', 'yes'],
    ['F', 'few'],
    ['R', 'request'],
    ['N', 'no'],
    ['y', 'yes'],
    ['', 'unknown'],
    ['4', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the code %j as %s', (code, availability) => {
    expect(availabilityOf(code)).toBe(availability);
  });

  it.each([
    ['YYYY', 'yes'],
    ['YYFY', 'few'],
    ['YFRY', 'request'],
    ['YYYN', 'no'],
    ['YX?N', 'no'],
    ['YYXY', 'unknown'],
    ['   R', 'request'],
    ['Y  F', 'few'],
    ['    ', 'unknown'],
    ['', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the hotel quarters %j as %s', (codes, availability) => {
    expect(hotelAvailabilityOf(codes)).toBe(availability);
  });

  it('reads the flights of the economy class, there and back', () => {
    const freights = { econom: { in: 'F', out: 'N' }, busines: { in: 'Y', out: 'Y' } };

    expect(flightAvailabilityOf(freights, 'in')).toBe('few');
    expect(flightAvailabilityOf(freights, 'out')).toBe('no');
    expect(flightAvailabilityOf({ busines: { in: 'Y' } }, 'in')).toBe('unknown');
    expect(flightAvailabilityOf(undefined, 'in')).toBe('unknown');
  });
});

describe('the parameters of a price request', () => {
  it('asks for the cheapest price of each hotel, cheapest first, with every flag set', () => {
    expect(searchParams(QUERY, 1, '2')).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261101',
      CHECKIN_END: '20261107',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 10,
      ADULT: 2,
      CHILD: 0,
      CURRENCY: '2',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 32,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });

  it('adds the ages of children and the filters a query has', () => {
    const params = searchParams(
      {
        ...QUERY,
        childrenAges: [3, 12],
        resortIds: ['5', '4302'],
        mealIds: ['126'],
        starGroupIds: ['4', '484'],
      },
      2,
      '2',
    );

    expect(params).toMatchObject({
      CHILD: 2,
      AGES: '3,12',
      TOWNS: '5,4302',
      MEALS: '126',
      STARS: '4,484',
      PRICEPAGE: 2,
    });
  });

  it('rechecks an offer on its own date, nights, hotel and party, grouped by its variants', () => {
    const request: SamoOfferRequest = {
      departureId: '2',
      countryId: '6',
      hotelId: '16531',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      currencyId: '1',
    };

    expect(recheckParams(request)).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261103',
      CHECKIN_END: '20261103',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 7,
      ADULT: 2,
      CHILD: 1,
      AGES: '5',
      CURRENCY: '1',
      HOTELS: '16531',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 63,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });
});

describe('the offer of a recheck', () => {
  const original = one();
  const request = original.request as SamoOfferRequest;

  it('is the price with the same id', () => {
    const offers = [one({ id: '0xother', price: '500' }), one({ price: '650' })];

    expect(findRechecked(offers, original.externalId, request)?.price).toBe(650);
  });

  it('is the cheapest price with the same keys when the id is not there', () => {
    const offers = [
      one({ id: '0xa', price: '700' }),
      one({ id: '0xb', price: '640' }),
      one({ id: '0xc', price: '500', mealKey: '116' }),
      one({ id: '0xd', price: '400', checkIn: '20140216' }),
    ];

    expect(findRechecked(offers, original.externalId, request)?.externalId).toBe('0xb');
  });

  it('does not take a key the original lacks for any value', () => {
    const withoutRoom = one({ roomKey: 'four' });
    const offers = [
      one({ id: '0xa', price: '500' }),
      one({ id: '0xb', price: '700', roomKey: '' }),
    ];

    expect(
      findRechecked(offers, withoutRoom.externalId, withoutRoom.request as SamoOfferRequest)
        ?.externalId,
    ).toBe('0xb');
  });

  it('is nothing when no price has the same keys', () => {
    const offers = [one({ id: '0xa', roomKey: '9' }), one({ id: '0xb', nights: '12' })];

    expect(findRechecked(offers, original.externalId, request)).toBeUndefined();
  });
});

/**
 * Stage 2 plan, section 7: reading a large answer must not block the process for long — at most a
 * few tens of milliseconds per page. 2 000 prices of the documentation's example (about 5 MB) are
 * parsed from text, checked and turned into offers; the best of three runs counts (the first one
 * warms the code up).
 */
describe('a large answer', () => {
  it('is read within a few tens of milliseconds', () => {
    const PRICES = 2_000;
    const text = JSON.stringify({
      SearchTour_PRICES: {
        prices: Array.from({ length: PRICES }, (_, index) => ({
          ...PRICE,
          id: `0x${index.toString(16)}`,
          hotelKey: String(16_000 + index),
          price: String(500 + index),
        })),
      },
    });
    const runs: { parseMs: number; readMs: number }[] = [];
    let offers = 0;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      const body = JSON.parse(text) as { SearchTour_PRICES: unknown };
      const parsed = performance.now();
      offers = readPrices(PricesAnswerSchema.parse(body.SearchTour_PRICES), CONTEXT).items.length;
      runs.push({ parseMs: parsed - started, readMs: performance.now() - parsed });
    }
    const best = runs.reduce((fastest, run) =>
      fastest.parseMs + fastest.readMs <= run.parseMs + run.readMs ? fastest : run,
    );

    expect(offers).toBe(PRICES);
    // The bound leaves room for a slow CI machine; the numbers are printed for the record.
    expect(best.parseMs + best.readMs).toBeLessThan(250);
    console.info(
      `SearchTour_PRICES, ${PRICES} prices, ${Math.round(text.length / 1024)} KiB: JSON.parse ${best.parseMs.toFixed(1)} ms, schema and offers ${best.readMs.toFixed(1)} ms`,
    );
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts`

Expected: FAIL. `reads the example of the documentation` и `reads a live price of Kompas` — `AssertionError: expected { … } to deeply equal { … }` (новых полей в `details` нет); `keeps the notes, the special offer, the cancellation and the flights …` — `expected { tour: 'Antalya for online', …(5) } to match object { hotelNights: 6, …(11) }`; `keeps each feature of a hotel once …` — `AssertionError: Target cannot be null or undefined.`; `Test Files  1 failed (1)`, `Tests  4 failed | 55 passed (59)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/suppliers/travel-supplier.ts` целиком на:

```ts
import type { OfferAvailability } from '@amin/contracts';

/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: parts 1 and
 * 2 have `reference` and `hotels` (hotel details, `getHotel`, come with the first hotel card),
 * part 4 `search` and `recheck`. `booking` is optional and no adapter of v1 has it: its
 * methods, when they come, are optional members (`createBooking?`), present only on an adapter
 * that declares `booking`.
 */
export const SUPPLIER_CAPABILITIES = [
  'reference',
  'hotels',
  'search',
  'recheck',
  'booking',
] as const;
export type SupplierCapability = (typeof SUPPLIER_CAPABILITIES)[number];

export interface SupplierCallOptions {
  /** Cancels the call: the method rejects with the signal's reason. */
  signal?: AbortSignal;
}

/**
 * Names as a supplier gives them. `name` is the one to show: Russian where the supplier has it;
 * `latinName` is the Latin one, when the supplier sends one besides the Russian.
 */
interface SupplierNames {
  name: string;
  latinName?: string;
}

/** A city tours depart from, as the supplier names and numbers it. */
export interface SupplierDeparture extends SupplierNames {
  /** The supplier's id, as text (SAMO: `TOWNFROMINC`). */
  externalId: string;
}

/** A country the supplier sells tours to from a departure city. */
export interface SupplierCountry extends SupplierNames {
  /** SAMO: `STATEINC`. */
  externalId: string;
}

/** A resort (SAMO: a town) of a country. */
export interface SupplierResort extends SupplierNames {
  /** SAMO: the town id, the search filter `TOWNS`. */
  externalId: string;
  countryExternalId: string;
}

/** A meal group (`AI`, `BB`): what a search filters meals by. */
export interface SupplierMeal extends SupplierNames {
  /** SAMO: the meal group id, the search filter `MEALS`. */
  externalId: string;
}

/** A hotel of a country: what is needed to name, place and filter it. */
export interface SupplierHotel extends SupplierNames {
  /** SAMO: the hotel id, the search filter `HOTELS` and `hotelKey` of a price. */
  externalId: string;
  /** The country it was listed under. */
  countryExternalId: string;
  resortExternalId: string;
  /** The category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  stars?: string;
  /** The id of that category. */
  starKey?: string;
  /** The category groups it belongs to (SAMO: the search filter `STARS`); may be empty. */
  starGroupKeys: string[];
  /** Both or neither, within the ranges of the globe. */
  latitude?: number;
  longitude?: number;
}

/**
 * A large directory as read: the rows that could be read, and how many could not. A row without a
 * field we need (an id, a name, a hotel's resort) is left out rather than failing the whole
 * directory; too many such rows fail the call (`unknown`): then it is our reading that is wrong.
 */
export interface SupplierListing<T> {
  items: T[];
  /** Rows left out. */
  skipped: number;
  /** Where the first few left-out rows went wrong (`[3].townKey`), without their values. */
  problems: string[];
  /**
   * A list that comes in pages (the offers of a search): this is page `current` of `total`, as the
   * supplier says; absent when it does not say.
   */
  pages?: { current: number; total: number };
}

/**
 * A search as one supplier is asked: the names of the request already turned into this supplier's
 * ids by its catalog, and one window of departure dates. Empty lists filter nothing.
 */
export interface SupplierSearchQuery {
  departureId: string;
  countryId: string;
  /** Resorts (SAMO: `TOWNS`). */
  resortIds: readonly string[];
  /** Meal groups (SAMO: `MEALS`). */
  mealIds: readonly string[];
  /** Hotel category groups (SAMO: `STARS`). */
  starGroupIds: readonly string[];
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
  checkIn: { from: string; to: string };
  nights: { from: number; to: number };
  adults: number;
  childrenAges: readonly number[];
}

/**
 * What an adapter needs to ask for an offer again (`recheckOffer`): its own parameters, plain JSON,
 * kept with the offer as they came. The core stores it and gives it back, never reads it.
 */
export type SupplierOfferRequest = Readonly<Record<string, unknown>>;

/**
 * An offer in the common model (spec, section 4 «Продажа», `offers`): one tour of one hotel, as
 * the supplier priced it for the party of the request.
 */
export interface SupplierOffer {
  /** The supplier's id of the offer (SAMO: the `id` of a price). */
  externalId: string;
  hotelExternalId: string;
  hotelName: string;
  resortExternalId: string;
  resortName: string;
  /** The hotel's category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  category?: string;
  room: string;
  meal: string;
  /** The departure date, ISO `YYYY-MM-DD`. */
  checkIn: string;
  nights: number;
  /** The price for the whole party, in `currency` as the supplier names it (`USD`). */
  price: number;
  currency: string;
  hotelAvailability: OfferAvailability;
  flightThere: OfferAvailability;
  flightBack: OfferAvailability;
  /** Confirmed at once on booking; absent when the supplier does not say. */
  instantConfirmation?: boolean;
  /** The supplier stopped selling it (stop-sale). */
  stopSale: boolean;
  request: SupplierOfferRequest;
  /**
   * What else the supplier said of the offer that is worth keeping with it (`offers.raw`): words,
   * numbers, flags and lists of words (the features of a hotel), never an object.
   */
  details: Readonly<Record<string, string | number | boolean | readonly string[]>>;
}

/** An offer as it was found, for a recheck: the supplier's id, the price and the request. */
export interface SupplierOfferSnapshot {
  externalId: string;
  price: number;
  currency: string;
  request: SupplierOfferRequest;
}

/**
 * What a recheck found (spec, section 5): `same` and `changed` carry the offer as it is now (the
 * new price with `changed`); `unavailable` — it is gone, out of places or stopped.
 */
export type SupplierRecheck =
  | { status: 'same'; offer: SupplierOffer }
  | { status: 'changed'; offer: SupplierOffer }
  | { status: 'unavailable' };

/**
 * An offer that can be sold: places in the hotel and on both flights are not known to be gone, and
 * it is not stopped (spec, section 6, step 7). Places on request and unknown places count as
 * places: the manager asks.
 */
export function isSellable(offer: SupplierOffer): boolean {
  return (
    !offer.stopSale &&
    offer.hotelAvailability !== 'no' &&
    offer.flightThere !== 'no' &&
    offer.flightBack !== 'no'
  );
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * A list method answers an empty list when the supplier reports that nothing matches
 * (`no_results`). The departure cities and the countries are read strictly (a bad row fails the
 * call: they decide what the rest of the catalog is); the large directories of a country are read
 * row by row (`SupplierListing`), and so are the offers of a search. Later parts add methods here,
 * one group per capability; the shape stays.
 *
 * The lists of a country take the departure city too: SAMO answers them only for a pair of
 * departure city and country (`TOWNFROMINC` and `STATEINC` are both required), so the spec's
 * `listResorts(country)` and `listMeals()` became `(departure, country)`.
 */
export interface TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability>;

  /** `reference`: the cities tours depart from. */
  listDepartures(options?: SupplierCallOptions): Promise<SupplierDeparture[]>;

  /** `reference`: the countries sold from a departure city (the routes). */
  listCountries(departureId: string, options?: SupplierCallOptions): Promise<SupplierCountry[]>;

  /** `reference`: the resorts of a country, as sold from a departure city. */
  listResorts(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierResort>>;

  /** `reference`: the meal groups of a country, as sold from a departure city. */
  listMeals(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierMeal>>;

  /** `hotels`: the hotels of a country, as sold from a departure city; one answer, no pages. */
  listHotels(
    departureId: string,
    countryId: string,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierHotel>>;

  /**
   * `search`: page `page` (from 1) of the offers matching the query, cheapest first, as the
   * supplier sorts them, with how many pages there are when the supplier says (`pages`); nothing
   * matches, or a page after the last — an empty listing. Every offer comes as the supplier gave
   * it: one without places or stopped is the caller's to drop (`isSellable`).
   */
  searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierOffer>>;

  /**
   * `recheck`: asks for the offer again — the same request narrowed to its hotel, date, nights and
   * party — and finds it in the answer.
   */
  recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options?: SupplierCallOptions,
  ): Promise<SupplierRecheck>;
}
```

Замените содержимое `apps/api/src/suppliers/samo/samo-prices.ts` целиком на:

```ts
import type { OfferAvailability } from '@amin/contracts';
import * as z from 'zod';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import {
  samoBoolean,
  samoDate,
  samoDecimal,
  samoInteger,
  samoList,
  samoOptional,
  samoOptionalBoolean,
} from './samo-codecs.js';

/*
 * `SearchTour_PRICES`: its parameters, its answer and how a price becomes an offer of the common
 * model (`docs/discovery/06-samo-api-reference.md`, section 3). The answer is the form the live API
 * of Kompas sends (`apps/api/test/fixtures/samo/kompas/SearchTour_PRICES.json`):
 * `{"SearchTour_PRICES":{"prices":[{…}],"pager":{"current":1,"total":6},"part":…,"searchKey":…}}`,
 * a hundred prices a page; ids, keys and nights as numbers, prices as strings. A plain list of
 * prices is read too.
 */

/**
 * `PARTITION_PRICE` of a search: the cheapest price of each hotel (32), so a page has one row per
 * hotel, cheapest first (`SORT=ASC`). The variants of a hotel are another request.
 */
export const SAMO_SEARCH_GROUPING = 32;

/**
 * `PARTITION_PRICE` of a recheck: the cheapest price of each combination of hotel (32), meal
 * (16), tour (8), placement (4), room (2) and program type (1), so the offer of the search is the
 * cheapest of its own group and comes back among the others. A sum of codes groups by each of
 * them: at Kompas the narrowed request answers a row per variant of the hotel (4 or 8 rows where
 * 32 alone gives one), and the offer of the search is among them (reference, section 7, question
 * 10).
 */
export const SAMO_RECHECK_GROUPING = 63;

/**
 * The flags of a price request, sent explicitly: their defaults are not documented and come from
 * the operator's search form (reference, section 3). `FREIGHT` and `FILTER` leave out tours whose
 * flights have no seats and hotels in stop-sale — the search drops those anyway (spec, section 6,
 * step 7), so the one page read holds more that can be sold; the rest restrict nothing: offers
 * confirmed later, promo programs, extra beds and the economy class are all for sale. `DYN_SEPARATE`
 * off: the two-step search of external tours is not used in v1.
 */
export const SAMO_PRICE_FLAGS = {
  FREIGHT: true,
  FILTER: true,
  MOMENT_CONFIRM: false,
  WITHOUT_PROMO: false,
  CHILD_IN_BED: false,
  COMFORTABLE_SEATS: false,
  DYN_SEPARATE: false,
} as const;

/**
 * The largest price and the most nights an offer can have: what the columns of `offers` hold
 * (`numeric(12,2)`, `smallint`), well above anything real. A price beyond is an unreadable row,
 * not a failed write of the whole search.
 */
export const SAMO_MAX_PRICE = 9_999_999_999;
export const SAMO_MAX_NIGHTS = 366;

/**
 * The longest offer id read. The live ids of Kompas are 270 characters (`0x` and hex): SAMO
 * encodes the offer's keys into it, so another installation with more keys may send a longer one;
 * a thousand leaves room for that and still stops a runaway value (the id is stored with every
 * offer and sent back by no request).
 */
export const SAMO_MAX_OFFER_ID_LENGTH = 1_000;

/** The longest link to a page of the supplier kept (`hotelUrl`, `tourUrl`). */
export const SAMO_LINK_MAX_LENGTH = 500;
/** A note (of the room, the meal, the special offer, the tour) is cut to this many characters. */
export const SAMO_NOTE_MAX_LENGTH = 1_000;
/** The features of a hotel kept (`attributes`), and the longest name of one. */
export const SAMO_ATTRIBUTES_MAX = 20;
export const SAMO_ATTRIBUTE_MAX_LENGTH = 100;

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we keep but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed room note must not cost the offer).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/** A flag we keep but do not need: a value of an unexpected form reads as not said. */
const extraFlag = samoOptionalBoolean.catch(undefined);

/**
 * A link to a page of the supplier, shown to a manager (stage 4, part 7): only `https://`, so
 * neither a script (`javascript:`) nor a page of the operator's own network (the example of the
 * documentation has `http://192.168.0.38/…`) ever becomes a link.
 */
const link = extra(
  z
    .string()
    .trim()
    .max(SAMO_LINK_MAX_LENGTH)
    // Checked as text first: a link of another scheme is not parsed as a URL at all (a page of
    // prices has a hundred of them, a large answer thousands).
    .startsWith('https://')
    .pipe(z.url({ protocol: /^https$/ })),
);

/** A note of the supplier: one text, cut to SAMO_NOTE_MAX_LENGTH. */
const note = extra(
  z
    .string()
    .trim()
    .transform((text) => text.slice(0, SAMO_NOTE_MAX_LENGTH)),
);

/** The name of a feature of a hotel, when it is a text; read without a schema (a hot loop). */
function featureName(item: unknown): string {
  if (!isRecord(item)) return '';
  const name = item['name'];
  return typeof name === 'string' ? name.trim() : '';
}

/**
 * The names of a hotel's features (`attributes`: `[{id, name, icon, note}]` — «Family», «2-я
 * береговая линия»), each once, at most SAMO_ATTRIBUTES_MAX; a feature without a name is left out.
 */
const attributes = extra(
  z.array(z.unknown()).transform((list) => {
    const names = new Set<string>();
    for (const item of list) {
      const text = featureName(item);
      if (text !== '') names.add(text.slice(0, SAMO_ATTRIBUTE_MAX_LENGTH));
      if (names.size === SAMO_ATTRIBUTES_MAX) break;
    }
    return [...names];
  }),
);

/**
 * A stop flag (`stopSale`, `stopSpog`): it decides whether the offer can be sold, so a value of an
 * unexpected form reads as stopped — an offer we cannot be sure of is not offered.
 */
const stopFlag = samoOptionalBoolean.catch(true);

/**
 * One price, read leniently: required are the fields an offer cannot do without — its id, the
 * departure date and nights, the hotel and its resort, the price and its currency; every other
 * field, of any form, is optional; fields not listed here are let through unread.
 */
export const PriceSchema = z.object({
  id: z.string().trim().min(1).max(SAMO_MAX_OFFER_ID_LENGTH),
  checkIn: samoDate,
  nights: samoInteger.pipe(z.int().min(1).max(SAMO_MAX_NIGHTS)),
  townKey: samoId,
  town: extra(z.string().trim()),
  hotelKey: samoId,
  hotel: z.string().trim().min(1),
  star: extra(z.string().trim()),
  room: extra(z.string().trim()),
  roomKey: extra(samoId),
  meal: extra(z.string().trim()),
  mealKey: extra(samoId),
  htPlace: extra(z.string().trim()),
  htPlaceKey: extra(samoId),
  tour: extra(z.string().trim()),
  tourKey: extra(samoId),
  programType: extra(z.string().trim()),
  programTypeKey: extra(samoId),
  checkOut: extra(samoDate),
  /** Nights in the hotel: may differ from the nights of the tour (a night flight). */
  hnights: extra(samoInteger.pipe(z.int().min(1).max(SAMO_MAX_NIGHTS))),
  hotelUrl: link,
  tourUrl: link,
  attributes,
  roomNote: note,
  mealNote: note,
  spoNote: note,
  note,
  spoEarlyBooking: extraFlag,
  /** The last day the special offer is sold. */
  spoDateEnd: extra(samoDate),
  /** The terms of cancellation, when the supplier gives them. */
  externalCancelDate: extra(samoDate),
  externalCancelPenalty: extra(samoDecimal.pipe(z.number().nonnegative().max(SAMO_MAX_PRICE))),
  externalCancelPenaltyCurr: extra(z.string().trim().min(1).max(10)),
  /** The operator's partner at the destination. */
  partnerIncoming: extra(z.string().trim().max(200)),
  /** The flights, when the supplier writes them as a text. */
  flightData: extra(z.string().trim().max(500)),
  price: samoDecimal.pipe(z.number().nonnegative().max(SAMO_MAX_PRICE)),
  currency: z.string().trim().min(1).max(10),
  hotelAvailability: extra(z.string().trim()),
  freights: z.unknown().optional(),
  stopSale: stopFlag,
  stopSpog: stopFlag,
  momentConfirm: extraFlag,
  bron: extraFlag,
  spo: extra(z.string().trim()),
});
export type SamoPrice = z.output<typeof PriceSchema>;

/**
 * `pager` of an answer: page `current` of `total` (`total` 0 with an error, 1 or more otherwise). A
 * malformed one is not said: the prices are what matters.
 */
/** The most pages a pager may claim; a larger number is not believed, and the pager is dropped. */
export const SAMO_MAX_PAGES = 100_000;

const PagerSchema = z
  .object({
    current: samoInteger.pipe(z.int().min(0)),
    total: samoInteger.pipe(z.int().min(0).max(SAMO_MAX_PAGES)),
  })
  .optional()
  .catch(undefined);

/** A page of prices as the answer gives it, and which page of how many it is, when it says. */
export interface SamoPricesPage {
  prices: unknown[];
  pages?: { current: number; total: number };
}

/**
 * The answer: `{prices: [...], pager: {current, total}}` (`prices` empty, `""` or absent is no
 * prices — the page after the last one comes as `{"prices":[],"searchKey":""}`) or a plain list.
 * Each price is checked on its own (`PriceSchema`): an unreadable one is left out and counted.
 */
export const PricesPageSchema = z
  .union([
    samoList(z.unknown()),
    z.looseObject({ prices: samoOptional(samoList(z.unknown())), pager: PagerSchema }),
  ])
  .transform((answer): SamoPricesPage => {
    if (Array.isArray(answer)) return { prices: answer };
    const page: SamoPricesPage = { prices: answer.prices ?? [] };
    if (answer.pager) page.pages = answer.pager;
    return page;
  });

/** The prices of an answer (PricesPageSchema), without the pages. */
export const PricesAnswerSchema = PricesPageSchema.transform((page) => page.prices);

/** SAMO's code of places (`Y`, `F`, `R`, `N`) in the common model; anything else is unknown. */
export function availabilityOf(code: unknown): OfferAvailability {
  switch (typeof code === 'string' ? code.trim().toUpperCase() : undefined) {
    case 'Y':
      return 'yes';
    case 'F':
      return 'few';
    case 'R':
      return 'request';
    case 'N':
      return 'no';
    default:
      return 'unknown';
  }
}

/**
 * `hotelAvailability`: a code per quarter of the stay (`YYFR`). A space is a quarter the supplier
 * says nothing of (the live answers of Kompas have `   R`). Rooms run out in any quarter — `no`;
 * otherwise the least certain quarter tells: on request, then few, then yes. A character that is
 * not a code, or no code at all, makes it `unknown` (unless a quarter says `N`).
 */
export function hotelAvailabilityOf(codes: string | undefined): OfferAvailability {
  const quarters = [...(codes ?? '')].filter((code) => code.trim() !== '').map(availabilityOf);
  if (quarters.includes('no')) return 'no';
  if (quarters.length === 0 || quarters.includes('unknown')) return 'unknown';
  if (quarters.includes('request')) return 'request';
  if (quarters.includes('few')) return 'few';
  return 'yes';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Seats on the flight there (`in`) or back (`out`) in the economy class, which the price is for;
 * the other classes cost a surcharge. No `econom` in `freights` — not said.
 */
export function flightAvailabilityOf(
  freights: unknown,
  direction: 'in' | 'out',
): OfferAvailability {
  if (!isRecord(freights)) return 'unknown';
  const econom = freights['econom'];
  return isRecord(econom) ? availabilityOf(econom[direction]) : 'unknown';
}

/**
 * The request of an offer kept for its recheck (`SupplierOffer.request`): the search's party and
 * currency, the offer's hotel, date and nights, and the keys that tell it from the other variants
 * of the hotel. Read back with this schema, so a request stored by an older release that lacks a
 * field fails the recheck clearly instead of asking for something else.
 */
export const SamoOfferRequestSchema = z.object({
  departureId: z.string().regex(/^\d+$/),
  countryId: z.string().regex(/^\d+$/),
  hotelId: z.string().regex(/^\d+$/),
  checkIn: z.iso.date(),
  nights: z.int().min(1),
  adults: z.int().min(1),
  childrenAges: z.array(z.int().min(0)),
  /** `CURRENCY` of the search: the same currency, so the same `convertedPrice` (not used). */
  currencyId: z.string().regex(/^\d+$/),
  roomKey: z.string().optional(),
  mealKey: z.string().optional(),
  placementKey: z.string().optional(),
  tourKey: z.string().optional(),
  programTypeKey: z.string().optional(),
});
export type SamoOfferRequest = z.infer<typeof SamoOfferRequestSchema>;

/** The search a price was found by: what its request repeats. */
export interface SamoPriceContext {
  departureId: string;
  countryId: string;
  adults: number;
  childrenAges: readonly number[];
  currencyId: string;
}

/** A price as an offer of the common model. */
export function toSupplierOffer(price: SamoPrice, context: SamoPriceContext): SupplierOffer {
  const request: SamoOfferRequest = {
    departureId: context.departureId,
    countryId: context.countryId,
    hotelId: price.hotelKey,
    checkIn: price.checkIn,
    nights: price.nights,
    adults: context.adults,
    childrenAges: [...context.childrenAges],
    currencyId: context.currencyId,
  };
  if (price.roomKey !== undefined) request.roomKey = price.roomKey;
  if (price.mealKey !== undefined) request.mealKey = price.mealKey;
  if (price.htPlaceKey !== undefined) request.placementKey = price.htPlaceKey;
  if (price.tourKey !== undefined) request.tourKey = price.tourKey;
  if (price.programTypeKey !== undefined) request.programTypeKey = price.programTypeKey;
  const details: Record<string, string | number | boolean | readonly string[]> = {};
  if (price.tour) details['tour'] = price.tour;
  if (price.programType) details['programType'] = price.programType;
  if (price.htPlace) details['placement'] = price.htPlace;
  if (price.checkOut !== undefined) details['checkOut'] = price.checkOut;
  if (price.hotelAvailability) details['hotelAvailability'] = price.hotelAvailability;
  if (price.spo) details['specialOffer'] = price.spo;
  // `bron` (can be booked) is kept, not acted on: every price of the live answers of Kompas has
  // `true`, so what an operator's "no" would mean for a price the search shows is still unseen.
  if (price.bron !== undefined) details['bookable'] = price.bron;
  // What a manager reads in the card of the tour (stage 4, part 7); the AI is not given these.
  if (price.hnights !== undefined) details['hotelNights'] = price.hnights;
  if (price.hotelUrl !== undefined) details['hotelUrl'] = price.hotelUrl;
  if (price.tourUrl !== undefined) details['tourUrl'] = price.tourUrl;
  if (price.attributes !== undefined && price.attributes.length > 0) {
    details['hotelAttributes'] = price.attributes;
  }
  if (price.roomNote) details['roomNote'] = price.roomNote;
  if (price.mealNote) details['mealNote'] = price.mealNote;
  if (price.spoNote) details['specialOfferNote'] = price.spoNote;
  if (price.note) details['note'] = price.note;
  if (price.spoEarlyBooking === true) details['earlyBooking'] = true;
  if (price.spoDateEnd !== undefined) details['specialOfferUntil'] = price.spoDateEnd;
  if (price.externalCancelDate !== undefined) details['cancelBefore'] = price.externalCancelDate;
  if (price.externalCancelPenalty !== undefined) {
    details['cancelPenalty'] = price.externalCancelPenalty;
  }
  if (price.externalCancelPenaltyCurr !== undefined) {
    details['cancelPenaltyCurrency'] = price.externalCancelPenaltyCurr;
  }
  if (price.partnerIncoming) details['receivingParty'] = price.partnerIncoming;
  if (price.flightData) details['flight'] = price.flightData;
  const offer: SupplierOffer = {
    externalId: price.id,
    hotelExternalId: price.hotelKey,
    hotelName: price.hotel,
    resortExternalId: price.townKey,
    resortName: price.town ?? '',
    room: price.room ?? '',
    meal: price.meal ?? '',
    checkIn: price.checkIn,
    nights: price.nights,
    price: price.price,
    currency: price.currency,
    hotelAvailability: hotelAvailabilityOf(price.hotelAvailability),
    flightThere: flightAvailabilityOf(price.freights, 'in'),
    flightBack: flightAvailabilityOf(price.freights, 'out'),
    // `stopSpog`: the special offer the price comes from is stopped; the price cannot be booked.
    stopSale: price.stopSale === true || price.stopSpog === true,
    request,
    details,
  };
  if (price.star) offer.category = price.star;
  if (price.momentConfirm !== undefined) offer.instantConfirmation = price.momentConfirm;
  return offer;
}

/** The flags as request parameters: `1`/`0`, as the flag codec encodes them. */
function flagParams(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(SAMO_PRICE_FLAGS).map(([name, on]) => [name, Number(z.encode(samoBoolean, on))]),
  );
}

/** The party: `ADULT`, `CHILD` and, with children, their ages (`AGES=3,12`). */
function partyParams(
  adults: number,
  childrenAges: readonly number[],
): Record<string, string | number> {
  return {
    ADULT: adults,
    CHILD: childrenAges.length,
    ...(childrenAges.length > 0 ? { AGES: childrenAges.join(',') } : {}),
  };
}

/** The parameters of a search for page `page` of a query, in currency `currencyId`. */
export function searchParams(
  query: SupplierSearchQuery,
  page: number,
  currencyId: string,
): Record<string, string | number> {
  return {
    TOWNFROMINC: query.departureId,
    STATEINC: query.countryId,
    CHECKIN_BEG: z.encode(samoDate, query.checkIn.from),
    CHECKIN_END: z.encode(samoDate, query.checkIn.to),
    NIGHTS_FROM: query.nights.from,
    NIGHTS_TILL: query.nights.to,
    ...partyParams(query.adults, query.childrenAges),
    CURRENCY: currencyId,
    ...(query.resortIds.length > 0 ? { TOWNS: query.resortIds.join(',') } : {}),
    ...(query.mealIds.length > 0 ? { MEALS: query.mealIds.join(',') } : {}),
    ...(query.starGroupIds.length > 0 ? { STARS: query.starGroupIds.join(',') } : {}),
    ...flagParams(),
    PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: page,
  };
}

/** The parameters of a recheck: the offer's hotel, date, nights and party, its variants apart. */
export function recheckParams(request: SamoOfferRequest): Record<string, string | number> {
  const date = z.encode(samoDate, request.checkIn);
  return {
    TOWNFROMINC: request.departureId,
    STATEINC: request.countryId,
    CHECKIN_BEG: date,
    CHECKIN_END: date,
    NIGHTS_FROM: request.nights,
    NIGHTS_TILL: request.nights,
    ...partyParams(request.adults, request.childrenAges),
    CURRENCY: request.currencyId,
    HOTELS: request.hotelId,
    ...flagParams(),
    PARTITION_PRICE: SAMO_RECHECK_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: 1,
  };
}

/**
 * The offer of a recheck among the prices of its answer: by the supplier's id; when the id is not
 * there — at Kompas the id of the same offer differs from one request to the next in two hex
 * digits, so it is usually not (reference, section 7, question 13) — the cheapest price whose
 * hotel, date, nights and keys (room, meal, placement, tour, program type) are the same; a key the
 * original lacks is not a wildcard — the price must lack it too, or a recheck could answer for
 * another room or meal of the hotel. The flight and the special offer (`spoKey`) are not keys: at
 * Kompas the airline is part of the tour and the fare rule of the program, so `PARTITION_PRICE=63`
 * gives one row per meal; were an installation to split a variant further, the cheapest match is
 * taken — a recheck may then say `changed` or find a lower price, never `same` for a dearer offer.
 */
export function findRechecked(
  offers: readonly SupplierOffer[],
  externalId: string,
  request: SamoOfferRequest,
): SupplierOffer | undefined {
  const byId = offers.find((offer) => offer.externalId === externalId);
  if (byId) return byId;
  const same = (offer: SupplierOffer) => {
    const other = SamoOfferRequestSchema.safeParse(offer.request);
    if (!other.success) return false;
    const keys = ['roomKey', 'mealKey', 'placementKey', 'tourKey', 'programTypeKey'] as const;
    return (
      offer.hotelExternalId === request.hotelId &&
      offer.checkIn === request.checkIn &&
      offer.nights === request.nights &&
      keys.every((key) => other.data[key] === request[key])
    );
  };
  return offers.filter(same).sort((one, other) => one.price - other.price)[0];
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  59 passed (59)`; в выводе — `SearchTour_PRICES, 2000 prices, 5036 KiB: JSON.parse ~31 ms, schema and offers ~110 ms` (было ~70 ms — см. «Откуда взят код плана»).

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  255 passed (255)` и `Tests  2783 passed (2783)`. Полный прогон на медленной машине: одно ложное падение — `samo-prices.spec.ts › a large answer` (время чтения большого ответа под нагрузкой всего набора); отдельно файл проходит. В прогоне плана: `1 failed | 2782 passed (2783)`, затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/suppliers/samo/samo-prices.ts apps/api/src/suppliers/travel-supplier.ts apps/api/src/suppliers/samo/samo-prices.spec.ts
git commit -m "feat(suppliers): keep what else a SAMO price says of the tour: hotel nights, links, hotel features, notes, special offer, cancellation" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 5: API: карточка тура (`GET /api/offers/:id`) и предложения, показанные диалогу (`GET /api/conversations/:id/offers`)

Замечание владельца 5, часть «API». Карточка тура собирается из того, что уже хранится: краткие поля предложения (`OfferSummary`), поставщик, когда найдено, и всё, что поставщик сказал о туре (`offers.raw`: дата возвращения, ночи в отеле, тур и перелёт как есть в данных, тип программы, размещение, СПО и его срок, раннее бронирование, особенности отеля, примечания, условия отмены, принимающая сторона, ссылки на страницы поставщика, «можно бронировать»). Поставщику ничего не отправляется; `raw` читается узкой схемой по каждому полю: поле, которого нет (предложение прежнего выпуска), или поле другой формы — `null` (ссылка — только `https://`, как пишет адаптер). Отдельный маршрут, а не поля в каждой строке результатов: страница результатов (50 предложений) не растёт, карточка читается одна по первичному ключу, когда её открыли. Второй маршрут — предложения, которые AI показал диалогу, с их номерами (`T1`, `T2`, …): последние 50 по номеру, одним запросом по индексу `conversation_offers`, чтобы менеджер в «Диалогах» видел, что именно клиенту предлагали, и открывал карточку. Оба — любому вошедшему менеджеру (как поиск и диалоги); id не UUID — 400; предложения нет — 404 `OFFER_NOT_FOUND`; у диалога без показанных предложений (или без такого диалога) — пустой список.

**Files:**
- Create: `packages/contracts/src/offer-details.ts`, `apps/api/src/search/offer-details.ts`, `apps/api/src/ai/shown-offers.controller.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл), `apps/api/src/search/search-store.ts` (весь файл), `apps/api/src/search/search.controller.ts` (весь файл), `apps/api/src/ai/ai-admin.module.ts` (весь файл)
- Test: `apps/api/test/offer-card-api.int-spec.ts` (новый)

**Interfaces:**
- Produces: `OfferDetailsSchema`/`OfferDetails`, `ShownOffersResponseSchema`/`ShownOffersResponse`, `SHOWN_OFFERS_MAX` (`@amin/contracts`); `toOfferDetails(offer: OfferCardRow): OfferDetails` (`offer-details.ts`); `SearchStore.findOfferCard(id): Promise<OfferCardRow | undefined>`, `OfferCardRow` (`search-store.ts`); маршруты `GET /api/offers/:id`, `GET /api/conversations/:id/offers`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/offer-card-api.int-spec.ts`:

```ts
import { randomBytes, randomUUID } from 'node:crypto';
import { OfferDetailsSchema, ShownOffersResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversationOffers, offers, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');

/** What the adapter of SAMO keeps of a live price of Kompas (samo-prices.ts, `details`). */
const RAW = {
  tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
  programType: 'Стандарт',
  placement: '2ADL',
  checkOut: '2026-11-10',
  hotelAvailability: 'RRRR',
  specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
  bookable: true,
  hotelNights: 7,
  hotelUrl: 'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
  hotelAttributes: ['Family', '2-я береговая линия'],
  roomNote: 'Вид на море',
  earlyBooking: true,
  specialOfferUntil: '2027-03-31',
  cancelBefore: '2026-11-01',
  cancelPenalty: 150.5,
  cancelPenaltyCurrency: 'USD',
  receivingParty: 'TOUROPERATOR KOMPAS TOO',
};

/** `GET /api/offers/:id` and `GET /api/conversations/:id/offers` (stage 4, part 7). */
describe('the card of a tour and the offers the AI showed a conversation', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompas: { id: string; name: string };
  let manager: SignedInManager;

  const get = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-offer-card-${runId}-`);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives any manager everything stored of an offer, with what the supplier said of it', async () => {
    const [offerId] = await fixtures.offers(kompas.id);
    await db.update(offers).set({ raw: RAW }).where(eq(offers.id, offerId!));

    const res = await get(`/offers/${offerId!.toUpperCase()}`);

    expect(res.statusCode).toBe(200);
    const card = OfferDetailsSchema.parse(res.json());
    expect(card).toMatchObject({
      id: offerId,
      supplier: 'kompas',
      supplierName: kompas.name,
      hotel: 'Hotel 1',
      resort: 'Кемер',
      checkIn: '2026-11-03',
      nights: 7,
      price: 1_000,
      currency: 'USD',
      checkOut: '2026-11-10',
      hotelNights: 7,
      tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
      programType: 'Стандарт',
      placement: '2ADL',
      specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
      specialOfferUntil: '2027-03-31',
      earlyBooking: true,
      flight: null,
      hotelAttributes: ['Family', '2-я береговая линия'],
      roomNote: 'Вид на море',
      mealNote: null,
      cancelBefore: '2026-11-01',
      cancelPenalty: 150.5,
      cancelPenaltyCurrency: 'USD',
      receivingParty: 'TOUROPERATOR KOMPAS TOO',
      hotelUrl: RAW.hotelUrl,
      tourUrl: null,
      bookable: true,
    });
    expect(Date.parse(card.foundAt)).toBeGreaterThan(Date.now() - 60_000);
  });

  it('reads what an older release stored, and a field of another form, as not said', async () => {
    const [older, odd] = await fixtures.offers(kompas.id, 2);
    await db
      .update(offers)
      .set({
        raw: {
          tour: 'Antalya for online',
          checkOut: 'soon',
          hotelUrl: 'javascript:alert(1)',
          tourUrl: 'http://192.168.0.38/tour',
          hotelAttributes: 'Family',
          cancelPenalty: '150',
          earlyBooking: 'yes',
          note: '',
        },
      })
      .where(eq(offers.id, odd!));

    const plain = OfferDetailsSchema.parse((await get(`/offers/${older!}`)).json());
    const malformed = OfferDetailsSchema.parse((await get(`/offers/${odd!}`)).json());

    expect(plain).toMatchObject({
      checkOut: null,
      tour: null,
      hotelAttributes: [],
      earlyBooking: false,
      bookable: null,
    });
    expect(malformed).toMatchObject({
      tour: 'Antalya for online',
      checkOut: null,
      hotelUrl: null,
      tourUrl: null,
      hotelAttributes: [],
      cancelPenalty: null,
      earlyBooking: false,
      note: null,
    });
  });

  it('answers 404 for an offer not stored, 400 for an id that is not one, 401 without a session', async () => {
    const missing = await get(`/offers/${randomUUID()}`);

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: 'OFFER_NOT_FOUND' });
    expect((await get('/offers/not-an-id')).statusCode).toBe(400);
    expect((await get(`/offers/${randomUUID()}`, null)).statusCode).toBe(401);
  });

  it('lists the offers the AI showed a conversation by their numbers, and nothing of another', async () => {
    const conversation = await fixtures.conversation();
    const other = await fixtures.conversation();
    const ids = await fixtures.offers(kompas.id, 3);
    await db.insert(conversationOffers).values([
      { conversationId: conversation.id, offerId: ids[2]!, number: 2 },
      { conversationId: conversation.id, offerId: ids[0]!, number: 1 },
      { conversationId: other.id, offerId: ids[1]!, number: 1 },
    ]);

    const res = await get(`/conversations/${conversation.id}/offers`);

    expect(res.statusCode).toBe(200);
    const body = ShownOffersResponseSchema.parse(res.json());
    expect(body.offers.map((shown) => [shown.label, shown.offer.id, shown.offer.hotel])).toEqual([
      ['T1', ids[0], 'Hotel 1'],
      ['T2', ids[2], 'Hotel 3'],
    ]);
    expect(
      ShownOffersResponseSchema.parse((await get(`/conversations/${randomUUID()}/offers`)).json()),
    ).toEqual({ offers: [] });
    expect((await get('/conversations/not-an-id/offers')).statusCode).toBe(400);
    expect((await get(`/conversations/${conversation.id}/offers`, null)).statusCode).toBe(401);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/offer-card-api.int-spec.ts`

Expected: FAIL. `expected 404 to be 200` (маршрутов нет, два теста), `TypeError: Cannot read properties of undefined (reading 'parse')` (`OfferDetailsSchema` ещё нет), `expected { statusCode: 404, …(3) } to match object { code: 'OFFER_NOT_FOUND' }`; `Test Files  1 failed (1)`, `Tests  4 failed (4)`.

- [ ] **Step 3: Написать реализацию**

Создайте `packages/contracts/src/offer-details.ts`:

```ts
import * as z from 'zod';
import { OfferSummarySchema } from './search.js';

/*
 * The card of a tour (stage 4, part 7, the owner's remark 5): everything stored of an offer — the
 * short fields of the results, and what else the supplier said of it when it was found
 * (`offers.raw`). Nothing is asked of the supplier for it; what the supplier did not say is null.
 * The description and the photos of the hotel are not stored yet (a later part).
 */

/** Response of `GET /api/offers/:id`. */
export const OfferDetailsSchema = OfferSummarySchema.extend({
  /** The supplier's name (`Kompas`). */
  supplierName: z.string(),
  /** When the search found it, the price as it was then. ISO 8601 with time zone. */
  foundAt: z.iso.datetime({ offset: true }),
  /** The day the tour ends: the flight back. */
  checkOut: z.iso.date().nullable(),
  /** Nights in the hotel, when the supplier says: they may differ from `nights` (a night flight). */
  hotelNights: z.int().nullable(),
  /** The tour as the supplier names it; at Kompas it names the airline (`GDS: Flydubai`). */
  tour: z.string().nullable(),
  /** The type of the program (`Стандарт`). */
  programType: z.string().nullable(),
  /** The placement in the room (`2ADL`: two adults). */
  placement: z.string().nullable(),
  /** The special offer (СПО) the price comes from, and the last day it is sold. */
  specialOffer: z.string().nullable(),
  specialOfferUntil: z.iso.date().nullable(),
  /** The price is one of early booking. */
  earlyBooking: z.boolean(),
  /** The flights, when the supplier writes them. */
  flight: z.string().nullable(),
  /** The features of the hotel («Family», «2-я береговая линия»). */
  hotelAttributes: z.array(z.string()),
  /** The supplier's notes: of the room, the meal, the special offer, the tour. */
  roomNote: z.string().nullable(),
  mealNote: z.string().nullable(),
  specialOfferNote: z.string().nullable(),
  note: z.string().nullable(),
  /** The terms of cancellation, when the supplier gives them. */
  cancelBefore: z.iso.date().nullable(),
  cancelPenalty: z.number().nullable(),
  cancelPenaltyCurrency: z.string().nullable(),
  /** The operator's partner at the destination. */
  receivingParty: z.string().nullable(),
  /** The pages of the hotel and of the tour at the supplier: `https://` only. */
  hotelUrl: z.url().nullable(),
  tourUrl: z.url().nullable(),
  /** The supplier said it can be booked; null when it did not say. */
  bookable: z.boolean().nullable(),
});
export type OfferDetails = z.infer<typeof OfferDetailsSchema>;

/** The offers the AI showed a conversation one list holds: the latest by number. */
export const SHOWN_OFFERS_MAX = 50;

/** An offer the AI showed a conversation, under the number the customer knows it by (`T3`). */
export const ShownOfferSchema = z.object({
  label: z.string(),
  offer: OfferSummarySchema,
});
export type ShownOffer = z.infer<typeof ShownOfferSchema>;

/** Response of `GET /api/conversations/:id/offers`: by number, at most SHOWN_OFFERS_MAX. */
export const ShownOffersResponseSchema = z.object({
  offers: z.array(ShownOfferSchema),
});
export type ShownOffersResponse = z.infer<typeof ShownOffersResponseSchema>;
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

Создайте `apps/api/src/search/offer-details.ts`:

```ts
import type { OfferDetails } from '@amin/contracts';
import * as z from 'zod';
import { type OfferCardRow, toOfferSummary } from './search-store.js';

/** A field of `offers.raw`: absent, or of another form (an older release, a supplier) — not said. */
const said = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
/** A text of the supplier, as the adapter keeps it. */
const text = said(z.string().trim().min(1).max(1_000));
const day = said(z.iso.date());
/** A page of the supplier: `https://` only, as the adapter keeps it (read again all the same). */
const link = said(z.url({ protocol: /^https$/ }).max(500));

/**
 * What the card of a tour reads of `offers.raw` (the adapter's `details`: samo-prices.ts). Each
 * field on its own: one of another form is not said, the rest stay.
 */
const RawSchema = z.object({
  checkOut: day,
  hotelNights: said(z.int().min(1)),
  tour: text,
  programType: text,
  placement: text,
  specialOffer: text,
  specialOfferUntil: day,
  earlyBooking: said(z.boolean()),
  flight: text,
  hotelAttributes: said(z.array(z.string().max(100)).max(20)),
  roomNote: text,
  mealNote: text,
  specialOfferNote: text,
  note: text,
  cancelBefore: day,
  cancelPenalty: said(z.number().nonnegative()),
  cancelPenaltyCurrency: text,
  receivingParty: text,
  hotelUrl: link,
  tourUrl: link,
  bookable: said(z.boolean()),
});

/**
 * The card of a tour (stage 4, part 7): the short fields of the offer, its supplier, when it was
 * found, and what else the supplier said of it — null for what it did not say.
 */
export function toOfferDetails(offer: OfferCardRow): OfferDetails {
  const parsed = RawSchema.safeParse(offer.raw);
  const raw: Partial<z.output<typeof RawSchema>> = parsed.success ? parsed.data : {};
  return {
    ...toOfferSummary(offer),
    supplierName: offer.supplierName,
    foundAt: offer.createdAt.toISOString(),
    checkOut: raw.checkOut ?? null,
    hotelNights: raw.hotelNights ?? null,
    tour: raw.tour ?? null,
    programType: raw.programType ?? null,
    placement: raw.placement ?? null,
    specialOffer: raw.specialOffer ?? null,
    specialOfferUntil: raw.specialOfferUntil ?? null,
    earlyBooking: raw.earlyBooking ?? false,
    flight: raw.flight ?? null,
    hotelAttributes: raw.hotelAttributes ?? [],
    roomNote: raw.roomNote ?? null,
    mealNote: raw.mealNote ?? null,
    specialOfferNote: raw.specialOfferNote ?? null,
    note: raw.note ?? null,
    cancelBefore: raw.cancelBefore ?? null,
    cancelPenalty: raw.cancelPenalty ?? null,
    cancelPenaltyCurrency: raw.cancelPenaltyCurrency ?? null,
    receivingParty: raw.receivingParty ?? null,
    hotelUrl: raw.hotelUrl ?? null,
    tourUrl: raw.tourUrl ?? null,
    bookable: raw.bookable ?? null,
  };
}
```

Замените содержимое `apps/api/src/search/search-store.ts` целиком на:

```ts
import type { OfferSummary, SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq, getTableColumns, gt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type NewOffer,
  type Offer,
  offers,
  type Search,
  searches,
  suppliers,
} from '../db/schema.js';

/**
 * Offers per INSERT. An offer is 26 parameters, so a batch stays far below PostgreSQL's 65 535
 * parameters per statement; a search of a few thousand offers is a handful of statements.
 */
export const SEARCH_WRITE_BATCH = 1_000;

/** An offer to store: everything but the ids and the order, which the store gives it. */
export type OfferRecord = Omit<NewOffer, 'id' | 'searchId' | 'rank' | 'createdAt'>;

/** A search to store with its offers, in the order of the results. */
export interface SearchRecord {
  managerId?: string;
  /** The conversation whose AI searched (stage 4). */
  conversationId?: string;
  query: SearchQuery;
  queryHash: string;
  partial: boolean;
  supplierResults: SearchSupplierStatus[];
  durationMs: number;
  offers: readonly OfferRecord[];
}

/** An offer as read back, with its supplier's code. */
export type StoredOffer = Offer & { supplierCode: string };
/** An offer with its supplier's name too: the card of the tour (stage 4, part 7). */
export type OfferCardRow = StoredOffer & { supplierName: string };

/** The short fields of an offer for a list of results. */
export function toOfferSummary(offer: StoredOffer): OfferSummary {
  return {
    id: offer.id,
    supplier: offer.supplierCode,
    hotel: offer.hotelName,
    resort: offer.resortName,
    stars: offer.stars,
    category: offer.category,
    room: offer.room,
    meal: offer.meal,
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    childrenAges: offer.childrenAges,
    price: offer.price,
    currency: offer.currency,
    priceKgs: offer.priceKgs,
    kgsRate: offer.fxRate,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation,
  };
}

/**
 * Searches and their offers in the database. A search is written once, with all its offers, in one
 * short transaction after every supplier has answered (no supplier is waited for inside it), and
 * never changed; reads are by the indexes of the tables.
 */
@Injectable()
export class SearchStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** Stores the search and its offers (`rank` 1, 2, … in the given order). */
  async save(record: SearchRecord): Promise<Search> {
    return withTransaction(this.pool, async (tx) => {
      const [search] = await tx
        .insert(searches)
        .values({
          managerId: record.managerId ?? null,
          conversationId: record.conversationId ?? null,
          query: record.query,
          queryHash: record.queryHash,
          partial: record.partial,
          resultCount: record.offers.length,
          supplierResults: record.supplierResults,
          durationMs: record.durationMs,
        })
        .returning();
      for (let start = 0; start < record.offers.length; start += SEARCH_WRITE_BATCH) {
        const batch = record.offers.slice(start, start + SEARCH_WRITE_BATCH);
        await tx.insert(offers).values(
          batch.map((offer, index) => ({
            ...offer,
            searchId: search!.id,
            rank: start + index + 1,
          })),
        );
      }
      return search!;
    });
  }

  /**
   * The latest complete search of the request (by `queryHash`) made within `maxAgeMs`, counted by
   * the database's clock; undefined when there is none. A partial one is never reused.
   */
  async findReusable(queryHash: string, maxAgeMs: number): Promise<Search | undefined> {
    const [search] = await this.db
      .select()
      .from(searches)
      .where(
        and(
          eq(searches.queryHash, queryHash),
          eq(searches.partial, false),
          gt(searches.createdAt, sql`now() - make_interval(secs => ${maxAgeMs / 1_000})`),
        ),
      )
      .orderBy(desc(searches.createdAt))
      .limit(1);
    return search;
  }

  async findSearch(id: string): Promise<Search | undefined> {
    const [search] = await this.db.select().from(searches).where(eq(searches.id, id)).limit(1);
    return search;
  }

  /** Page `page` (from 1) of a search's offers, `size` to a page, cheapest first. */
  async page(searchId: string, page: number, size: number): Promise<StoredOffer[]> {
    if (!(page >= 1 && size >= 1)) {
      throw new RangeError(`a page and its size start at 1 (page ${page}, size ${size})`);
    }
    const first = (page - 1) * size + 1;
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(eq(offers.searchId, searchId), between(offers.rank, first, first + size - 1)))
      .orderBy(asc(offers.rank));
  }

  /** The offer with its supplier's code and name, by its id: the card of the tour. */
  async findOfferCard(id: string): Promise<OfferCardRow | undefined> {
    const [offer] = await this.db
      .select({
        ...getTableColumns(offers),
        supplierCode: suppliers.code,
        supplierName: suppliers.name,
      })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(offers.id, id))
      .limit(1);
    return offer;
  }

  async findOffer(id: string): Promise<StoredOffer | undefined> {
    const [offer] = await this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(offers.id, id))
      .limit(1);
    return offer;
  }
}
```

Замените содержимое `apps/api/src/search/search.controller.ts` целиком на:

```ts
import {
  type OfferDetails,
  type RecheckResponse,
  SearchErrorCode,
  type SearchOffersQuery,
  SearchOffersQuerySchema,
  type SearchOffersResponse,
  type SearchQuery,
  SearchQuerySchema,
  type SearchResponse,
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
import { RequestValidationException } from '../http/request-validation.exception.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { toOfferDetails } from './offer-details.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchStore } from './search-store.js';
import { SearchQueryError, SearchService } from './search.service.js';

/** An id that is not a UUID is a malformed request (400), not a missing search or offer. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());

const notFound = (message: string, errorCode: string) =>
  new HttpException(message, HttpStatus.NOT_FOUND, { errorCode });

/**
 * The search of tours for the admin panel: every signed-in manager, administrators too (spec,
 * section 9, `POST /search`).
 */
@Controller()
@Roles('manager', 'admin')
export class SearchController {
  constructor(
    private readonly searches: SearchService,
    private readonly rechecks: OfferRecheck,
    private readonly store: SearchStore,
  ) {}

  /**
   * Searches, or answers with the names that would work in place of an unknown one. Takes up to
   * about 30 seconds: the suppliers are asked while the request waits.
   */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  async search(
    @Body(new ZodValidationPipe(SearchQuerySchema)) query: SearchQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SearchResponse> {
    try {
      return await this.searches.search(query, { managerId: auth.manager.id });
    } catch (error) {
      if (error instanceof SearchQueryError) throw new RequestValidationException(error.issues);
      throw error;
    }
  }

  /** A further page of a search's offers. */
  @Get('searches/:id/offers')
  async offers(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Query(new ZodValidationPipe(SearchOffersQuerySchema)) query: SearchOffersQuery,
  ): Promise<SearchOffersResponse> {
    const page = await this.searches.offersPage(id, query.page);
    if (!page) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return page;
  }

  /**
   * The card of a tour (stage 4, part 7): everything stored of the offer. Nothing is asked of the
   * supplier.
   */
  @Get('offers/:id')
  async offer(@Param('id', new ZodValidationPipe(IdSchema)) id: string): Promise<OfferDetails> {
    const offer = await this.store.findOfferCard(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    return toOfferDetails(offer);
  }

  /** Asks the supplier for the offer's price again. */
  @Post('offers/:id/recheck')
  @HttpCode(HttpStatus.OK)
  async recheck(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<RecheckResponse> {
    const result = await this.rechecks.recheck(id);
    if (!result) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    return result;
  }
}
```

Создайте `apps/api/src/ai/shown-offers.controller.ts`:

```ts
import { SHOWN_OFFERS_MAX, type ShownOffersResponse } from '@amin/contracts';
import { Controller, Get, Param } from '@nestjs/common';
import * as z from 'zod';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { toOfferSummary } from '../search/search-store.js';
import { ConversationOffers, offerLabel } from './conversation-offers.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const ConversationIdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * `GET /api/conversations/:id/offers` (stage 4, part 7): the offers the AI showed the conversation,
 * under the numbers the customer knows them by, the latest SHOWN_OFFERS_MAX by number — one read
 * by the index of `conversation_offers`. Every signed-in manager, of either role, as the
 * conversation itself; a conversation shown none (or none at all) has an empty list.
 */
@Controller('conversations')
@Roles('manager', 'admin')
export class ShownOffersController {
  constructor(private readonly shown: ConversationOffers) {}

  @Get(':id/offers')
  async list(
    @Param('id', new ZodValidationPipe(ConversationIdSchema)) id: string,
  ): Promise<ShownOffersResponse> {
    const offers = await this.shown.latest(id, SHOWN_OFFERS_MAX);
    return {
      offers: offers.map((offer) => ({
        label: offerLabel(offer.number),
        offer: toOfferSummary(offer),
      })),
    };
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
import { ConversationOffers } from './conversation-offers.js';
import { ModelsController } from './models.controller.js';
import { PromptsAdmin } from './prompts-admin.js';
import { PromptsController } from './prompts.controller.js';
import { ShownOffersController } from './shown-offers.controller.js';
import { UsageController } from './usage.controller.js';

/**
 * What the admin panel reads and changes of the AI: web only. The models (part 1), the prompts
 * (part 5, from AiModule's store) and the costs (part 5) for administrators; the traces of the
 * turns (part 5) and the offers the AI showed a conversation (part 7) for every manager: each
 * controller says who.
 */
@Module({
  imports: [AiModule],
  controllers: [
    ModelsController,
    AiTraceController,
    PromptsController,
    UsageController,
    ShownOffersController,
  ],
  providers: [AiTraces, PromptsAdmin, AiUsage, ConversationOffers],
})
export class AiAdminModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/offer-card-api.int-spec.ts`

Expected: PASS. `Test Files  1 passed (1)` и `Tests  4 passed (4)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  256 passed (256)` и `Tests  2787 passed (2787)`. Полный прогон на медленной машине: одно ложное падение — `samo-prices.spec.ts › a large answer` (время чтения большого ответа под нагрузкой всего набора); отдельно файл проходит. В прогоне плана: `1 failed | 2786 passed (2787)`, затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/offer-details.ts packages/contracts/src/index.ts apps/api/src/search/offer-details.ts apps/api/src/search/search-store.ts apps/api/src/search/search.controller.ts apps/api/src/ai/shown-offers.controller.ts apps/api/src/ai/ai-admin.module.ts apps/api/test/offer-card-api.int-spec.ts
git commit -m "feat(search): the card of a tour from what is stored of an offer, and the offers the AI showed a conversation" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 6: Бюджет в валюте без курса больше не «молча не применяется»: признак в ответе поиска и для AI, список валют бюджета

Замечание владельца 6 («фильтрация по валюте не работает, неправильно конвертирует»). **Конвертация проверена** на настоящих числах (`search-budget.spec.ts`): цена предложения × курс его валюты ÷ курс валюты бюджета (оба — сомов за единицу из `business.kgsRates`, у сома — 1), до тыйына, половина — вверх; 1 524,20 USD при 87,45 — 133 291,29 сом и 1 317,11 EUR при 101,2; 450 000 KZT при 0,1727 — 888,68 USD. Ошибки в ней нет — эти тесты проходят и до правки. **Ошибка — в другом:** на сервере не задан ни один курс, и бюджет в валюте, отличной от валюты тура (сом при турах в USD — 1 поиск из 11 с бюджетом), не применялся ни к одному предложению, а ни менеджер, ни AI об этом не узнавали. Теперь ответ поиска говорит, курса каких валют не хватило: `budgetMissingRates` — валюты предложений без курса (их предложения оставлены при любой цене) и валюта бюджета, если курса нет у неё; поле есть, только когда бюджет применён не ко всем. Считается при чтении результатов — и свежего поиска, и взятого из кеша — одним запросом `GROUP BY currency` по предложениям поиска (индекс `offers_search_id_rank_key`), только если у поиска есть бюджет. AI получает то же полем `budget_missing_rates` ответа `search_tours` (описание инструмента говорит, что такие туры могут быть дороже бюджета). Для формы поиска — `GET /api/search/budget-currencies`: валюты, в которых бюджет применится сейчас, — сом, доллар (в нём поставщики SAMO ищут и называют цены большинства туров: `SAMO_SEARCH_CURRENCY`) и валюты с заданным курсом, в порядке `BUDGET_CURRENCIES`. Автоматический курс НБКР — не в этой части (перенос).

**Files:**
- Modify: `packages/contracts/src/search.ts` (весь файл), `apps/api/src/search/search-results.ts` (весь файл), `apps/api/src/search/search-store.ts` (весь файл, после задачи 5), `apps/api/src/search/search.service.ts` (весь файл), `apps/api/src/search/search-options.controller.ts` (весь файл), `apps/api/src/ai/ai-tools.ts` (весь файл)
- Test: `apps/api/src/search/search-budget.spec.ts` (новый), `apps/api/test/search-budget.int-spec.ts` (новый), `apps/api/src/ai/ai-tools.spec.ts` (весь файл)

**Interfaces:**
- Produces: `SearchResults.budgetMissingRates?: string[]`, `BudgetCurrenciesResponseSchema`/`BudgetCurrenciesResponse` (`@amin/contracts`); `missingBudgetRates(budget, currencies, rates): string[]`, `budgetCurrenciesOf(rates): BudgetCurrency[]`, `SUPPLIER_PRICE_CURRENCY` (`search-results.ts`); `SearchStore.currencies(searchId)`; маршрут `GET /api/search/budget-currencies`; поле `budget_missing_rates` ответа `search_tours`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/search/search-budget.spec.ts`:

```ts
import type { Budget, KgsRates } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { SAMO_SEARCH_CURRENCY } from '../suppliers/samo/samo-adapter.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import {
  budgetCurrenciesOf,
  keepsOffer,
  missingBudgetRates,
  priceInBudgetCurrency,
  SUPPLIER_PRICE_CURRENCY,
  toOfferRecord,
} from './search-results.js';

/** Som per unit as the National Bank publishes them, four decimals at most (October 2026). */
const RATES: KgsRates = { USD: 87.45, EUR: 101.2, RUB: 1.08, KZT: 0.1727 };

const KGS = (max: number): Budget => ({ max, currency: 'KGS' });
const USD = (max: number): Budget => ({ max, currency: 'USD' });
const EUR = (max: number): Budget => ({ max, currency: 'EUR' });

/** A live price of Kompas (`kompas/SearchTour_PRICES.json`): 1 524,20 USD for two. */
const OFFER: SupplierOffer = {
  externalId: '0x430A',
  hotelExternalId: '33820',
  hotelName: 'Red Castle Hotel*',
  resortExternalId: '121',
  resortName: 'Sharjah',
  category: '4*',
  room: 'DELUXE SUITE',
  meal: 'ROOM ONLY',
  checkIn: '2026-10-16',
  nights: 7,
  price: 1524.2,
  currency: 'USD',
  hotelAvailability: 'request',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: {},
};

const kept = (budget: Budget, offer: Partial<SupplierOffer> = {}, rates = RATES) => {
  const one = { ...OFFER, ...offer };
  const record = toOfferRecord(one, 'kompas', { adults: 2, childrenAges: [] }, rates);
  return keepsOffer(one, record, { stars: [], budget }, rates);
};

describe('a budget in another currency, in real numbers (stage 4, part 7)', () => {
  it('converts the price by the rate of its currency over the rate of the budget, to the tyiyn', () => {
    // 1 524,20 × 87,45 = 133 291,29 сом; ÷ 101,2 = 1 317,1076… → 1 317,11 EUR.
    expect(priceInBudgetCurrency({ price: 1524.2, currency: 'USD' }, KGS(1), RATES)).toBe(
      133_291.29,
    );
    expect(priceInBudgetCurrency({ price: 1524.2, currency: 'USD' }, EUR(1), RATES)).toBe(1_317.11);
    // 450 000 тенге × 0,1727 = 77 715 сом; ÷ 87,45 = 888,679… → 888,68 USD.
    expect(priceInBudgetCurrency({ price: 450_000, currency: 'KZT' }, USD(1), RATES)).toBe(888.68);
    // 90 000 рублей × 1,08 = 97 200 сом; 87 450 сом ÷ 87,45 = 1 000 USD.
    expect(priceInBudgetCurrency({ price: 90_000, currency: 'RUB' }, KGS(1), RATES)).toBe(97_200);
    expect(priceInBudgetCurrency({ price: 87_450, currency: 'KGS' }, USD(1), RATES)).toBe(1_000);
  });

  it('keeps a tour within the budget and drops one over it, in som, euros and dollars', () => {
    expect(kept(KGS(133_291.29))).toBe(true);
    expect(kept(KGS(133_291.28))).toBe(false);
    expect(kept(KGS(130_000))).toBe(false);
    expect(kept(EUR(1_317.11))).toBe(true);
    expect(kept(EUR(1_317.1))).toBe(false);
    expect(kept(USD(1_000), { price: 450_000, currency: 'KZT' })).toBe(true);
    expect(kept(USD(800), { price: 450_000, currency: 'KZT' })).toBe(false);
  });

  it('keeps every tour when a rate is missing — what the results then say', () => {
    expect(kept(KGS(1), {}, {})).toBe(true);
    expect(kept(EUR(1), {}, { USD: 87.45 })).toBe(true);
  });
});

describe('the rates a budget missed', () => {
  const usd = { currency: 'USD', rated: false };

  it('names the currency of the offers that had no rate, never the currency of the budget itself', () => {
    expect(missingBudgetRates(KGS(100_000), [usd], {})).toEqual(['USD']);
    expect(
      missingBudgetRates(
        KGS(100_000),
        [usd, { currency: 'eur', rated: false }, { currency: 'KZT', rated: true }],
        {},
      ),
    ).toEqual(['EUR', 'USD']);
    expect(missingBudgetRates(USD(1_000), [usd], {})).toEqual([]);
    expect(missingBudgetRates(USD(1_000), [{ currency: ' usd ', rated: false }], {})).toEqual([]);
  });

  it('names the currency of the budget when it has no rate and the offers are in another', () => {
    expect(missingBudgetRates(EUR(1_000), [{ currency: 'USD', rated: true }], RATES)).toEqual([]);
    expect(
      missingBudgetRates(EUR(1_000), [{ currency: 'USD', rated: true }], { USD: 87.45 }),
    ).toEqual(['EUR']);
    expect(
      missingBudgetRates(EUR(1_000), [{ currency: 'KGS', rated: true }], { USD: 87.45 }),
    ).toEqual(['EUR']);
    expect(missingBudgetRates(EUR(1_000), [{ currency: 'USD', rated: false }], {})).toEqual([
      'EUR',
      'USD',
    ]);
  });

  it('names nothing when the budget applied to all', () => {
    expect(missingBudgetRates(KGS(100_000), [{ currency: 'USD', rated: true }], RATES)).toEqual([]);
    expect(missingBudgetRates(KGS(100_000), [], {})).toEqual([]);
  });
});

describe('the currencies a budget applies in', () => {
  it('offers som, the dollar of the suppliers and the currencies with a rate, in their order', () => {
    expect(budgetCurrenciesOf({})).toEqual(['KGS', 'USD']);
    expect(budgetCurrenciesOf({ KZT: 0.1727, EUR: 101.2 })).toEqual(['KGS', 'USD', 'EUR', 'KZT']);
    expect(budgetCurrenciesOf(RATES)).toEqual(['KGS', 'USD', 'EUR', 'RUB', 'KZT']);
  });

  it('takes the dollar for the currency SAMO searches in', () => {
    expect(SUPPLIER_PRICE_CURRENCY).toBe(SAMO_SEARCH_CURRENCY);
  });
});
```

Создайте `apps/api/test/search-budget.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import {
  type Budget,
  BudgetCurrenciesResponseSchema,
  type KgsRates,
  type SearchQuery,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { offers, searches, suppliers } from '../src/db/schema.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { queryHash } from '../src/search/search-plan.js';
import { budgetCurrenciesOf } from '../src/search/search-results.js';
import { SearchStore } from '../src/search/search-store.js';
import { type SearchLogger, SearchService } from '../src/search/search.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { daysFromToday } from './support/search-catalog.js';

const runId = randomBytes(3).toString('hex');
const quiet: SearchLogger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/**
 * Whether the results say which som rates kept their budget from applying (stage 4, part 7). The
 * searches are stored as a search would store them and come back from the cache: no supplier is
 * asked, and the rates are the test's own, never the shared settings.
 */
describe('a budget the results could not apply', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let kompasId: string;
  let manager: SignedInManager;
  const searchIds: string[] = [];

  const queryOf = (budget: Budget | undefined, n: number): SearchQuery => ({
    departure: 'Бишкек',
    country: `Бюджет ${runId} ${n}`,
    resorts: [],
    checkIn: { from: daysFromToday(30), to: daysFromToday(32) },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...(budget === undefined ? {} : { budget }),
  });

  /** A complete search of `query` stored a moment ago, with offers in `currencies`. */
  const stored = async (
    query: SearchQuery,
    currencies: { currency: string; rate: number | null }[],
  ) => {
    const [search] = await db
      .insert(searches)
      .values({
        query,
        queryHash: queryHash(query),
        partial: false,
        resultCount: currencies.length,
        supplierResults: [],
        durationMs: 10,
      })
      .returning({ id: searches.id });
    searchIds.push(search!.id);
    if (currencies.length === 0) return;
    await db.insert(offers).values(
      currencies.map(({ currency, rate }, index) => ({
        searchId: search!.id,
        rank: index + 1,
        supplierId: kompasId,
        externalOfferId: `0x${index}`,
        request: {},
        hotelExternalId: '1',
        hotelName: `Hotel ${index + 1}`,
        resortExternalId: '2',
        resortName: 'Шарджа',
        room: 'STD',
        meal: 'RO',
        checkIn: daysFromToday(30),
        nights: 7,
        adults: 2,
        price: 1_524.2,
        currency,
        priceKgs: rate === null ? null : Math.round(1_524.2 * rate * 100) / 100,
        fxRate: rate,
        hotelAvailability: 'yes' as const,
        flightThere: 'yes' as const,
        flightBack: 'yes' as const,
        raw: {},
      })),
    );
  };

  /** The search with the cache on and `rates` for som rates. */
  const search = (query: SearchQuery, rates: KgsRates) => {
    const settings = {
      get: (key: string) =>
        Promise.resolve(
          key === 'business.kgsRates' ? rates : key === 'search.cacheMinutes' ? 5 : 0,
        ),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      settings,
      quiet,
      1_000,
    ).search(query);
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    searchIds.length = 0;
  });

  afterAll(async () => {
    await app.close();
  });

  it('says a budget in som was not applied to tours in dollars when the dollar has no rate', async () => {
    const query = queryOf({ max: 100_000, currency: 'KGS' }, 1);
    await stored(query, [
      { currency: 'USD', rate: null },
      { currency: 'USD', rate: null },
    ]);

    const found = await search(query, {});

    expect(found).toMatchObject({ kind: 'results', cached: true, budgetMissingRates: ['USD'] });
  });

  it('names the currency of the budget when it has no rate, and every currency of the offers without one', async () => {
    const euros = queryOf({ max: 1_000, currency: 'EUR' }, 2);
    await stored(euros, [{ currency: 'USD', rate: 87.45 }]);
    const mixed = queryOf({ max: 100_000, currency: 'KGS' }, 3);
    await stored(mixed, [
      { currency: 'USD', rate: 87.45 },
      { currency: 'KZT', rate: null },
      { currency: 'EUR', rate: null },
    ]);

    expect(await search(euros, { USD: 87.45 })).toMatchObject({ budgetMissingRates: ['EUR'] });
    expect(await search(mixed, { USD: 87.45 })).toMatchObject({
      budgetMissingRates: ['EUR', 'KZT'],
    });
  });

  it('says nothing when the budget applied to every offer, or there is no budget', async () => {
    const dollars = queryOf({ max: 2_000, currency: 'USD' }, 4);
    await stored(dollars, [{ currency: 'USD', rate: null }]);
    const rated = queryOf({ max: 200_000, currency: 'KGS' }, 5);
    await stored(rated, [{ currency: 'USD', rate: 87.45 }]);
    const none = queryOf(undefined, 6);
    await stored(none, [{ currency: 'USD', rate: null }]);

    for (const [query, rates] of [
      [dollars, {}],
      [rated, { USD: 87.45 }],
      [none, {}],
    ] as const) {
      const found = await search(query, rates);
      expect(found.kind).toBe('results');
      expect(found).not.toHaveProperty('budgetMissingRates');
    }
  });

  it('gives any manager the currencies a budget applies in now; nobody without a session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/search/budget-currencies',
      headers: { cookie: manager.cookie },
    });
    const anonymous = await app.inject({ method: 'GET', url: '/api/search/budget-currencies' });

    expect(res.statusCode).toBe(200);
    const body = BudgetCurrenciesResponseSchema.parse(res.json());
    expect(body).toEqual({
      currencies: budgetCurrenciesOf(await app.get(SettingsService).get('business.kgsRates')),
    });
    expect(body.currencies.slice(0, 2)).toEqual(['KGS', 'USD']);
    expect(anonymous.statusCode).toBe(401);
  });
});
```

Замените содержимое `apps/api/src/ai/ai-tools.spec.ts` целиком на:

```ts
import {
  type OfferSummary,
  type SearchOptionsResponse,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The tools with the catalog's lists given by the test: nothing else is asked. */
const toolsWith = (options: SearchOptionsResponse) =>
  new AiTools(
    { search: unused },
    { options: () => Promise.resolve(options) },
    { number: unused, find: unused },
    settings,
    { create: unused },
    { active: unused },
  );

/** An offer of the results in dollars, without a som rate. */
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Red Castle Hotel',
  resort: 'Шарджа',
  stars: 4,
  category: '4*',
  room: 'DELUXE SUITE',
  meal: 'RO',
  checkIn: '2026-11-03',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1524.2,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
};

/** The tools with the results of a search given by the test. */
const toolsFinding = (results: SearchResults) =>
  new AiTools(
    { search: () => Promise.resolve(results) },
    { options: unused },
    {
      number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
      find: unused,
    },
    settings,
    { create: unused },
    { active: unused },
  );

const SEARCH = {
  departure: null,
  country: 'ОАЭ',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: 100_000,
  budget_currency: 'KGS',
};

describe('the tool search_tours and a budget it could not apply (stage 4, part 7)', () => {
  const results: SearchResults = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: 1,
    offers: [OFFER],
  };
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

  it('tells the model which rates were missing, so it does not call the tours within the budget', async () => {
    const tools = toolsFinding({ ...results, budgetMissingRates: ['USD'] });

    const result = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({
      status: 'found',
      budget_missing_rates: ['USD'],
      offers: [{ offer: 'T1', price: '1 524,20 USD', price_kgs: null }],
    });
    const search = tools.definitions.find((definition) => definition.name === 'search_tours');
    expect(search?.description).toContain('budget_missing_rates');
  });

  it('says nothing of the budget when it applied to every offer', async () => {
    const result = await toolsFinding(results).call(
      'search_tours',
      JSON.stringify(SEARCH),
      context,
    );

    expect(result.output).not.toHaveProperty('budget_missing_rates');
  });
});

describe('the tool get_search_options', () => {
  it('gives the names of the catalog on one line, 100 characters at most', async () => {
    const long = 'Н'.repeat(150);
    const tools = toolsWith({
      departures: ['Бишкек\nи ещё строка'],
      countries: [long, 'Турция'],
      resorts: ['Кемер\u0007'],
      meals: ['  AI  '],
      stars: [4, 5],
      unavailable: null,
    });

    const result = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: 'Турция' }),
      { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' },
    );

    expect(result.error).toBeUndefined();
    expect(result.output).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
      departures: ['Бишкек и ещё строка'],
      countries: [`${'Н'.repeat(100)}…`, 'Турция'],
      resorts: ['Кемер'],
      meals: ['AI'],
      stars: [4, 5],
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/search/search-budget.spec.ts apps/api/test/search-budget.int-spec.ts apps/api/src/ai/ai-tools.spec.ts`

Expected: FAIL. `search-budget.spec.ts` — `TypeError: missingBudgetRates is not a function` (три теста), `TypeError: budgetCurrenciesOf is not a function`, `AssertionError: expected undefined to be 'USD'`; три теста конвертации на настоящих числах **проходят** (ошибки в ней нет); `search-budget.int-spec.ts` — `expected { kind: 'results', …(7) } to match object { … budgetMissingRates … }` (два теста), `expected 404 to be 200` (маршрута нет); `ai-tools.spec.ts` — `expected { status: 'found', found: 1, …(2) } to match object { status: 'found', …(2) }`; `Test Files  3 failed (3)`, `Tests  9 failed | 6 passed (15)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `packages/contracts/src/search.ts` целиком на:

```ts
import * as z from 'zod';
import { KGS_RATE_CURRENCIES } from './settings.js';

/*
 * The search of tours in the common model (spec, sections 5 and 6): a request names places as
 * people do — a departure city, a country, resorts, meal groups — and each supplier's catalog
 * turns the names into its own ids. The same request comes from the «Поиск туров» section (part
 * 5) and, in stage 4, from the AI.
 */

/** Longest name of a place or a meal group in a request. */
export const SEARCH_NAME_MAX_LENGTH = 100;
/** Resorts one request may name. */
export const SEARCH_MAX_RESORTS = 20;
/** Meal groups one request may name (`AI`, `UAI`, `BB`, …). */
export const SEARCH_MAX_MEALS = 10;
/** Adults of a party: one to nine. */
export const SEARCH_MAX_ADULTS = 9;
/** Children of a party: SAMO takes the ages of three at most (`AGES`). */
export const SEARCH_MAX_CHILDREN = 3;
/** A child is 0 to 17 years old; an older traveller is an adult. */
export const SEARCH_MAX_CHILD_AGE = 17;
/** Nights of a tour: one to thirty. */
export const SEARCH_MAX_NIGHTS = 30;
/**
 * Departure dates one request may span, both ends included: a month. A wider range would be
 * split into more date windows than a search may ask a supplier for.
 */
export const SEARCH_MAX_CHECK_IN_DAYS = 31;
/**
 * How far ahead the first departure date may be: eighteen months. Checked by the server with the
 * date that has passed; operators do not sell further ahead.
 */
export const SEARCH_MAX_DAYS_AHEAD = 548;
/** The largest budget accepted, in any currency. */
export const SEARCH_MAX_BUDGET = 100_000_000;
/** Currencies a budget may be given in: som and the currencies that have a som rate. */
export const BUDGET_CURRENCIES = ['KGS', ...KGS_RATE_CURRENCIES] as const;
export type BudgetCurrency = (typeof BUDGET_CURRENCIES)[number];

/** Offers in a page of a search's results (`POST /api/search`, `GET /api/searches/:id/offers`). */
export const SEARCH_PAGE_SIZE = 50;
/** Pages of a search's results one can ask for: a thousand pages are 50 000 offers. */
export const SEARCH_MAX_PAGE = 1_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days from the ISO date `from` to the ISO date `to`: 0 for the same day. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/**
 * A list a client sends: its length is checked before its elements, so a request with a huge
 * list of bad values costs nothing to refuse (stage 1 plan, section 10, «Входные данные»).
 */
export function boundedList<T extends z.ZodType>(item: T, max: number) {
  return z.array(z.unknown()).max(max).pipe(z.array(item));
}

/** A name as a person writes it; matched against the catalogs without regard to case. */
export const SearchNameSchema = z.string().trim().min(1).max(SEARCH_NAME_MAX_LENGTH);

/** Departure dates, both ends included. */
export const CheckInRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((range) => range.to >= range.from, {
    path: ['to'],
    message: 'The last date comes before the first',
  })
  .refine((range) => daysBetween(range.from, range.to) < SEARCH_MAX_CHECK_IN_DAYS, {
    path: ['to'],
    message: `At most ${SEARCH_MAX_CHECK_IN_DAYS} days of departure dates`,
  });

const NightsSchema = z.int().min(1).max(SEARCH_MAX_NIGHTS);

/** Nights of the tour, both ends included. */
export const NightsRangeSchema = z
  .object({ from: NightsSchema, to: NightsSchema })
  .refine((range) => range.to >= range.from, {
    path: ['to'],
    message: 'The longest stay is shorter than the shortest',
  });

/** The most to pay for the tour, in som or in a currency that has a som rate. */
export const BudgetSchema = z.object({
  max: z.number().positive().max(SEARCH_MAX_BUDGET),
  currency: z.enum(BUDGET_CURRENCIES),
});
export type Budget = z.infer<typeof BudgetSchema>;

/**
 * Body of `POST /api/search`: a request in the common model (spec, section 6). Places and meal
 * groups by name; stars as numbers (a hotel of `****` has 4); the optional lists may be left out.
 * Whether the first departure date is still ahead is checked by the server, which knows the date.
 */
export const SearchQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
  resorts: boundedList(SearchNameSchema, SEARCH_MAX_RESORTS).default([]),
  checkIn: CheckInRangeSchema,
  nights: NightsRangeSchema,
  adults: z.int().min(1).max(SEARCH_MAX_ADULTS),
  childrenAges: boundedList(z.int().min(0).max(SEARCH_MAX_CHILD_AGE), SEARCH_MAX_CHILDREN).default(
    [],
  ),
  meals: boundedList(SearchNameSchema, SEARCH_MAX_MEALS).default([]),
  stars: boundedList(z.int().min(1).max(5), 5).default([]),
  budget: BudgetSchema.optional(),
});
/** A request as the server reads it: the lists are always there. */
export type SearchQuery = z.infer<typeof SearchQuerySchema>;
/** A request as a client writes it: the lists may be left out. */
export type SearchQueryInput = z.input<typeof SearchQuerySchema>;

/**
 * The error kinds of a supplier (spec, section 5; the API's `suppliers/supplier-error.ts` has the
 * same list, a test checks that the two agree).
 */
export const SUPPLIER_ERROR_KINDS = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
] as const;
export type SupplierErrorKind = (typeof SUPPLIER_ERROR_KINDS)[number];

/**
 * Places left: `yes` — there are, `few` — few, `request` — on request, `no` — none, `unknown` —
 * the supplier did not say (SAMO: `Y`, `F`, `R`, `N`).
 */
export const OFFER_AVAILABILITY = ['yes', 'few', 'request', 'no', 'unknown'] as const;
export type OfferAvailability = (typeof OFFER_AVAILABILITY)[number];

/** An offer as a list of results shows it: the short fields (spec, section 6, step 8). */
export const OfferSummarySchema = z.object({
  id: z.uuid(),
  /** The supplier's code (`kompas`). */
  supplier: z.string(),
  hotel: z.string(),
  resort: z.string(),
  /** 1 to 5, read from the supplier's category; null when it has no number (`HV-1`, a villa). */
  stars: z.int().nullable(),
  /** The category as the supplier writes it (`*****`, `4+`); null when it gave none. */
  category: z.string().nullable(),
  room: z.string(),
  meal: z.string(),
  checkIn: z.iso.date(),
  nights: z.int(),
  adults: z.int(),
  childrenAges: z.array(z.int()),
  /** The supplier's price for the whole party, in the supplier's currency. */
  price: z.number(),
  currency: z.string(),
  /**
   * The same price in som, for reference: by the rate of the settings at the time of the search;
   * null when that currency had no rate.
   */
  priceKgs: z.number().nullable(),
  /** Som per unit of `currency` used for `priceKgs`; null with it. */
  kgsRate: z.number().nullable(),
  hotelAvailability: z.enum(OFFER_AVAILABILITY),
  /** Seats on the flight there and back. */
  flightThere: z.enum(OFFER_AVAILABILITY),
  flightBack: z.enum(OFFER_AVAILABILITY),
  /** Confirmed at once on booking; null when the supplier did not say. */
  instantConfirmation: z.boolean().nullable(),
});
export type OfferSummary = z.infer<typeof OfferSummarySchema>;

/**
 * How a supplier took part in a search: `ok` — every request answered (`no_results` is an answer:
 * nothing matches); `partial` — some of its requests failed, or a range it refused as too wide
 * was searched narrower (`narrowed`); `failed` — all of its requests failed; `not_searched` —
 * nothing was asked (see `skipReason`).
 */
export const SEARCH_SUPPLIER_OUTCOMES = ['ok', 'partial', 'failed', 'not_searched'] as const;
export type SearchSupplierOutcome = (typeof SEARCH_SUPPLIER_OUTCOMES)[number];

/**
 * Why a supplier was not asked: `resorts` — none of the resorts, `meals` — none of the meal groups
 * of the request are in its catalog; `request_cap` — the limit of requests per search was smaller
 * than the number of suppliers.
 */
export const SEARCH_SKIP_REASONS = ['resorts', 'meals', 'request_cap'] as const;
export type SearchSkipReason = (typeof SEARCH_SKIP_REASONS)[number];

export const SearchSupplierStatusSchema = z.object({
  supplier: z.string(),
  name: z.string(),
  outcome: z.enum(SEARCH_SUPPLIER_OUTCOMES),
  /** Requests sent to it, a narrowed repeat included. */
  requests: z.int(),
  /** Its offers in the results. */
  offers: z.int(),
  /**
   * The supplier refused a range as too wide, and the repeat asked for a narrower one: part of
   * the dates or nights was not searched at this supplier.
   */
  narrowed: z.boolean(),
  /**
   * The kind of its first failure, a failure of the supplier's own first; null when nothing
   * failed.
   */
  error: z.enum(SUPPLIER_ERROR_KINDS).nullable(),
  /**
   * Every failure was a `timeout` of ours: the requests waited for a free slot, held by our own
   * other requests to this supplier (other searches at the same time), and the supplier never got
   * the whole time. Shown as «занято нашими запросами», not «не ответил»; not the supplier's
   * failure, so the error journal (part 6) leaves it out.
   */
  busy: z.boolean(),
  skipReason: z.enum(SEARCH_SKIP_REASONS).nullable(),
});
export type SearchSupplierStatus = z.infer<typeof SearchSupplierStatusSchema>;

/**
 * A search that ran (or one that ran a few minutes ago with the same request: `cached`). Offers
 * come sorted by price, cheapest first: by the price in som; those without one after them.
 */
export const SearchResultsSchema = z.object({
  kind: z.literal('results'),
  searchId: z.uuid(),
  /**
   * A supplier did not answer in full, or answered for a narrower range than asked: the results
   * may lack offers (spec, section 11). Partial results are never reused by the cache.
   */
  partial: z.boolean(),
  /** These are the results of an earlier search with the same request. */
  cached: z.boolean(),
  /** When the search ran. ISO 8601 with time zone. */
  searchedAt: z.iso.datetime({ offset: true }),
  suppliers: z.array(SearchSupplierStatusSchema),
  /** Offers found in all; `offers` is the first page of them. */
  total: z.int(),
  offers: z.array(OfferSummarySchema),
  /**
   * The budget was not applied to every offer (stage 4, part 7): the som rate of these currencies
   * is not set («Настройки → Бизнес»), so the offers they concern are kept whatever their price.
   * Currency codes, sorted; absent when the budget applied to all, or there is none.
   */
  budgetMissingRates: z.array(z.string()).optional(),
});
export type SearchResults = z.infer<typeof SearchResultsSchema>;

/**
 * Response of `GET /api/search/budget-currencies` (stage 4, part 7): the currencies a budget is
 * applied in now — som, the currency the suppliers price most tours in, and every currency with a
 * som rate — in the order of BUDGET_CURRENCIES.
 */
export const BudgetCurrenciesResponseSchema = z.object({
  currencies: z.array(z.enum(BUDGET_CURRENCIES)),
});
export type BudgetCurrenciesResponse = z.infer<typeof BudgetCurrenciesResponseSchema>;

/** The field of a request whose names no supplier knows. */
export const SEARCH_UNKNOWN_FIELDS = ['departure', 'country', 'resorts', 'meals'] as const;
export type SearchUnknownField = (typeof SEARCH_UNKNOWN_FIELDS)[number];

/** Longest list of options an unknown name is answered with. */
export const SEARCH_MAX_OPTIONS = 500;

/**
 * A request with a name no supplier that can be searched knows (spec, section 6, step 1): no
 * supplier was asked; `options` are the names that would work in that field, sorted.
 */
export const SearchUnknownSchema = z.object({
  kind: z.literal('unknown'),
  field: z.enum(SEARCH_UNKNOWN_FIELDS),
  /** The names of the request that matched nothing. */
  values: z.array(z.string()),
  options: z.array(z.string()),
});
export type SearchUnknown = z.infer<typeof SearchUnknownSchema>;

/**
 * Why nobody can be searched at all: `no_suppliers` — no supplier is switched on and configured
 * (its address and token are not set, say); `no_catalog` — those that are have no departure city
 * in their catalogs yet (the first sync has not run or found nothing).
 */
export const SEARCH_UNAVAILABLE_REASONS = ['no_suppliers', 'no_catalog'] as const;
export type SearchUnavailableReason = (typeof SEARCH_UNAVAILABLE_REASONS)[number];

/**
 * The search cannot be made now, whatever the request (spec, section 11: a technical problem, not
 * "no tours"): nobody was asked and nothing is stored.
 */
export const SearchUnavailableSchema = z.object({
  kind: z.literal('unavailable'),
  reason: z.enum(SEARCH_UNAVAILABLE_REASONS),
});
export type SearchUnavailable = z.infer<typeof SearchUnavailableSchema>;

/** Response of `POST /api/search`. */
export const SearchResponseSchema = z.discriminatedUnion('kind', [
  SearchResultsSchema,
  SearchUnknownSchema,
  SearchUnavailableSchema,
]);
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

/** Query of `GET /api/searches/:id/offers`: the page, from 1. */
export const SearchOffersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(SEARCH_MAX_PAGE).default(1),
});
export type SearchOffersQuery = z.infer<typeof SearchOffersQuerySchema>;

/** Response of `GET /api/searches/:id/offers`: a page of the sorted results. */
export const SearchOffersResponseSchema = z.object({
  searchId: z.uuid(),
  page: z.int(),
  pageSize: z.int(),
  total: z.int(),
  offers: z.array(OfferSummarySchema),
});
export type SearchOffersResponse = z.infer<typeof SearchOffersResponseSchema>;

/**
 * What a recheck of the price found (spec, section 5): `same` — the offer is there at the same
 * price; `changed` — at another price (`newPrice`); `unavailable` — it is gone, out of places or
 * stopped; `unconfirmed` — the supplier could not be asked or did not answer (`error`), nothing is
 * known.
 */
export const RECHECK_STATUSES = ['same', 'changed', 'unavailable', 'unconfirmed'] as const;
export type RecheckStatus = (typeof RECHECK_STATUSES)[number];

/** Response of `POST /api/offers/:id/recheck`. Nothing is stored: the offer stays as it was. */
export const RecheckResponseSchema = z.object({
  offerId: z.uuid(),
  status: z.enum(RECHECK_STATUSES),
  /** The price of the offer when it was found. */
  price: z.number(),
  currency: z.string(),
  /** The price now: with `same` and `changed`; null otherwise. */
  newPrice: z.number().nullable(),
  /** The currency of `newPrice` (it may differ from `currency`); null without a new price. */
  newCurrency: z.string().nullable(),
  /** `newPrice` in som by today's rate of the settings; null without a rate or a new price. */
  newPriceKgs: z.number().nullable(),
  kgsRate: z.number().nullable(),
  /** With `unconfirmed`: the kind of the supplier's failure, null when it was not asked. */
  error: z.enum(SUPPLIER_ERROR_KINDS).nullable(),
  /** ISO 8601 with time zone. */
  checkedAt: z.iso.datetime({ offset: true }),
});
export type RecheckResponse = z.infer<typeof RecheckResponseSchema>;

/** `code` values of ApiError the search routes answer with. The admin panel translates by code. */
export const SearchErrorCode = {
  /** 404: no search with this id (a wrong id, or one removed after 30 days). */
  searchNotFound: 'SEARCH_NOT_FOUND',
  /** 404: no offer with this id. */
  offerNotFound: 'OFFER_NOT_FOUND',
} as const;
```

Замените содержимое `apps/api/src/search/search-results.ts` целиком на:

```ts
import {
  BUDGET_CURRENCIES,
  type Budget,
  type BudgetCurrency,
  KGS_RATE_CURRENCIES,
  type KgsRateCurrency,
  type KgsRates,
  type SearchQuery,
} from '@amin/contracts';
import { convertToCents, multiplyToCents, toCents } from '../money/money.js';
import { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';
import type { OfferRecord } from './search-store.js';

/*
 * The offers of a search after the suppliers answered (spec, section 6, steps 6–7): in the common
 * model with the som price, without what cannot be sold or does not fit the request, cheapest
 * first. Pure functions.
 */

/**
 * Stars of a category as a supplier writes it: `*****` — 5, `4*`, `4 *`, `4+`, `4` — 4; anything
 * else (`HV-1`, `Apart`, more than five) — none.
 */
export function starsOf(category: string | undefined): number | null {
  const text = category?.trim() ?? '';
  if (/^\*{1,5}$/.test(text)) return text.length;
  const digit = /^([1-5])(?:\s*[*+]|\s*$)/.exec(text)?.[1];
  return digit === undefined ? null : Number(digit);
}

export { toCents };

/** The som price of `price` at `rate` som per unit, to the tyiyn, half up: one rule for the search and the recheck. */
export const kgsPriceOf = (price: number, rate: number): number => multiplyToCents(price, rate);

/** The code of a currency as a supplier may write it: without spaces around, upper case. */
const currencyCode = (currency: string): string => currency.trim().toUpperCase();

const isKgsRateCurrency = (code: string): code is KgsRateCurrency =>
  (KGS_RATE_CURRENCIES as readonly string[]).includes(code);

/**
 * Som per unit of a currency: 1 for som itself, the rate of the settings for a currency that has
 * one; undefined otherwise. The supplier's name of the currency is compared without case.
 */
export function kgsRateOf(currency: string, rates: KgsRates): number | undefined {
  const code = currencyCode(currency);
  if (code === 'KGS') return 1;
  return isKgsRateCurrency(code) ? rates[code] : undefined;
}

/**
 * An offer in the form it is stored (spec, section 4, `offers`): the supplier's offer, the party of
 * the request, the stars read from the category, the price to the cent and the som price by the
 * rates of the settings (both empty without a rate for its currency).
 */
export function toOfferRecord(
  offer: SupplierOffer,
  supplierId: string,
  query: Pick<SearchQuery, 'adults' | 'childrenAges'>,
  rates: KgsRates,
): OfferRecord {
  const price = toCents(offer.price);
  const rate = kgsRateOf(offer.currency, rates);
  return {
    supplierId,
    externalOfferId: offer.externalId,
    request: offer.request,
    hotelExternalId: offer.hotelExternalId,
    hotelName: offer.hotelName,
    resortExternalId: offer.resortExternalId,
    resortName: offer.resortName,
    stars: starsOf(offer.category),
    category: offer.category ?? null,
    room: offer.room,
    meal: offer.meal,
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: query.adults,
    childrenAges: [...query.childrenAges],
    price,
    currency: offer.currency,
    // Fits `numeric(16, 2)` only while prices and rates are bounded: SAMO_MAX_PRICE (samo-prices.ts)
    // times KGS_RATE_MAX (settings) stays under 10^14. A supplier without such a cap needs its own.
    priceKgs: rate === undefined ? null : kgsPriceOf(price, rate),
    fxRate: rate ?? null,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation ?? null,
    raw: { ...offer.details },
  };
}

/**
 * The price of an offer in the currency of a budget: as it is when the currencies are the same,
 * through som otherwise, to the cent; undefined when a rate is missing — such an offer is kept, as nobody can
 * tell that it is over the budget.
 */
export function priceInBudgetCurrency(
  offer: Pick<OfferRecord, 'price' | 'currency'>,
  budget: Budget,
  rates: KgsRates,
): number | undefined {
  if (currencyCode(offer.currency) === budget.currency) return offer.price;
  const offerRate = kgsRateOf(offer.currency, rates);
  const budgetRate = kgsRateOf(budget.currency, rates);
  if (offerRate === undefined || budgetRate === undefined || !(budgetRate > 0)) return undefined;
  return convertToCents(offer.price, offerRate, budgetRate);
}

/**
 * The currency the suppliers price most tours in (SAMO: `SAMO_SEARCH_CURRENCY`, a test checks): a
 * budget in it applies to those tours without a rate.
 */
export const SUPPLIER_PRICE_CURRENCY = 'USD';

/**
 * The currencies a budget is applied in now (stage 4, part 7): som, SUPPLIER_PRICE_CURRENCY and
 * every currency with a som rate, in the order of BUDGET_CURRENCIES.
 */
export function budgetCurrenciesOf(rates: KgsRates): BudgetCurrency[] {
  return BUDGET_CURRENCIES.filter(
    (currency) =>
      currency === 'KGS' || currency === SUPPLIER_PRICE_CURRENCY || rates[currency] !== undefined,
  );
}

/**
 * The currencies whose missing som rate kept a budget from applying to some offers (stage 4, part
 * 7), by the currencies of the offers kept (`rated`: its offers had a rate when they were found):
 * an offer's currency other than the budget's that had none, and the budget's own when it has none
 * now (it is needed for any other currency). Codes, sorted; empty when the budget applied to all.
 */
export function missingBudgetRates(
  budget: Budget,
  currencies: readonly { currency: string; rated: boolean }[],
  rates: KgsRates,
): string[] {
  const missing = new Set<string>();
  for (const { currency, rated } of currencies) {
    const code = currencyCode(currency);
    if (code === budget.currency) continue;
    if (!rated) missing.add(code);
    if (kgsRateOf(budget.currency, rates) === undefined) missing.add(budget.currency);
  }
  return [...missing].sort();
}

/**
 * Whether an offer stays in the results: it can be sold (places, no stop-sale: `isSellable`), it
 * has the stars asked for (an offer whose stars are not known has not), and it is not over the
 * budget.
 */
export function keepsOffer(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): boolean {
  if (!isSellable(offer)) return false;
  const stars = record.stars ?? null;
  if (query.stars.length > 0 && (stars === null || !query.stars.includes(stars))) return false;
  if (query.budget) {
    const price = priceInBudgetCurrency(record, query.budget, rates);
    if (price !== undefined && price > query.budget.max) return false;
  }
  return true;
}

/**
 * The order of the results: by the som price, cheapest first; offers without one after all that
 * have one, by currency and price; then by hotel, date, supplier and the supplier's id, so the
 * order of equal prices does not depend on which supplier answered first.
 */
export function compareOffers(one: OfferRecord, other: OfferRecord): number {
  const oneKgs = one.priceKgs ?? null;
  const otherKgs = other.priceKgs ?? null;
  if (oneKgs !== null && otherKgs !== null && oneKgs !== otherKgs) return oneKgs - otherKgs;
  if ((oneKgs === null) !== (otherKgs === null)) return oneKgs === null ? 1 : -1;
  if (oneKgs === null) {
    const byCurrency = compareText(currencyCode(one.currency), currencyCode(other.currency));
    if (byCurrency !== 0) return byCurrency;
  }
  if (oneKgs === null && one.price !== other.price) return one.price - other.price;
  return (
    compareText(one.hotelName, other.hotelName) ||
    compareText(one.checkIn, other.checkIn) ||
    compareText(one.supplierId, other.supplierId) ||
    compareText(one.externalOfferId, other.externalOfferId)
  );
}

const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;
```

Замените содержимое `apps/api/src/search/search-store.ts` целиком на:

```ts
import type { OfferSummary, SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq, getTableColumns, gt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type NewOffer,
  type Offer,
  offers,
  type Search,
  searches,
  suppliers,
} from '../db/schema.js';

/**
 * Offers per INSERT. An offer is 26 parameters, so a batch stays far below PostgreSQL's 65 535
 * parameters per statement; a search of a few thousand offers is a handful of statements.
 */
export const SEARCH_WRITE_BATCH = 1_000;

/** An offer to store: everything but the ids and the order, which the store gives it. */
export type OfferRecord = Omit<NewOffer, 'id' | 'searchId' | 'rank' | 'createdAt'>;

/** A search to store with its offers, in the order of the results. */
export interface SearchRecord {
  managerId?: string;
  /** The conversation whose AI searched (stage 4). */
  conversationId?: string;
  query: SearchQuery;
  queryHash: string;
  partial: boolean;
  supplierResults: SearchSupplierStatus[];
  durationMs: number;
  offers: readonly OfferRecord[];
}

/** An offer as read back, with its supplier's code. */
export type StoredOffer = Offer & { supplierCode: string };
/** An offer with its supplier's name too: the card of the tour (stage 4, part 7). */
export type OfferCardRow = StoredOffer & { supplierName: string };

/** The short fields of an offer for a list of results. */
export function toOfferSummary(offer: StoredOffer): OfferSummary {
  return {
    id: offer.id,
    supplier: offer.supplierCode,
    hotel: offer.hotelName,
    resort: offer.resortName,
    stars: offer.stars,
    category: offer.category,
    room: offer.room,
    meal: offer.meal,
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    childrenAges: offer.childrenAges,
    price: offer.price,
    currency: offer.currency,
    priceKgs: offer.priceKgs,
    kgsRate: offer.fxRate,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation,
  };
}

/**
 * Searches and their offers in the database. A search is written once, with all its offers, in one
 * short transaction after every supplier has answered (no supplier is waited for inside it), and
 * never changed; reads are by the indexes of the tables.
 */
@Injectable()
export class SearchStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** Stores the search and its offers (`rank` 1, 2, … in the given order). */
  async save(record: SearchRecord): Promise<Search> {
    return withTransaction(this.pool, async (tx) => {
      const [search] = await tx
        .insert(searches)
        .values({
          managerId: record.managerId ?? null,
          conversationId: record.conversationId ?? null,
          query: record.query,
          queryHash: record.queryHash,
          partial: record.partial,
          resultCount: record.offers.length,
          supplierResults: record.supplierResults,
          durationMs: record.durationMs,
        })
        .returning();
      for (let start = 0; start < record.offers.length; start += SEARCH_WRITE_BATCH) {
        const batch = record.offers.slice(start, start + SEARCH_WRITE_BATCH);
        await tx.insert(offers).values(
          batch.map((offer, index) => ({
            ...offer,
            searchId: search!.id,
            rank: start + index + 1,
          })),
        );
      }
      return search!;
    });
  }

  /**
   * The latest complete search of the request (by `queryHash`) made within `maxAgeMs`, counted by
   * the database's clock; undefined when there is none. A partial one is never reused.
   */
  async findReusable(queryHash: string, maxAgeMs: number): Promise<Search | undefined> {
    const [search] = await this.db
      .select()
      .from(searches)
      .where(
        and(
          eq(searches.queryHash, queryHash),
          eq(searches.partial, false),
          gt(searches.createdAt, sql`now() - make_interval(secs => ${maxAgeMs / 1_000})`),
        ),
      )
      .orderBy(desc(searches.createdAt))
      .limit(1);
    return search;
  }

  async findSearch(id: string): Promise<Search | undefined> {
    const [search] = await this.db.select().from(searches).where(eq(searches.id, id)).limit(1);
    return search;
  }

  /**
   * The currencies of a search's offers, each with whether its offers had a som rate when they were
   * found (stage 4, part 7): one read by the index of the offers of a search.
   */
  async currencies(searchId: string): Promise<{ currency: string; rated: boolean }[]> {
    return this.db
      .select({
        currency: offers.currency,
        rated: sql<boolean>`bool_and(${offers.fxRate} is not null)`,
      })
      .from(offers)
      .where(eq(offers.searchId, searchId))
      .groupBy(offers.currency);
  }

  /** Page `page` (from 1) of a search's offers, `size` to a page, cheapest first. */
  async page(searchId: string, page: number, size: number): Promise<StoredOffer[]> {
    if (!(page >= 1 && size >= 1)) {
      throw new RangeError(`a page and its size start at 1 (page ${page}, size ${size})`);
    }
    const first = (page - 1) * size + 1;
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(eq(offers.searchId, searchId), between(offers.rank, first, first + size - 1)))
      .orderBy(asc(offers.rank));
  }

  /** The offer with its supplier's code and name, by its id: the card of the tour. */
  async findOfferCard(id: string): Promise<OfferCardRow | undefined> {
    const [offer] = await this.db
      .select({
        ...getTableColumns(offers),
        supplierCode: suppliers.code,
        supplierName: suppliers.name,
      })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(offers.id, id))
      .limit(1);
    return offer;
  }

  async findOffer(id: string): Promise<StoredOffer | undefined> {
    const [offer] = await this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(offers.id, id))
      .limit(1);
    return offer;
  }
}
```

Замените содержимое `apps/api/src/search/search.service.ts` целиком на:

```ts
import {
  type ApiErrorIssue,
  SEARCH_MAX_DAYS_AHEAD,
  SEARCH_PAGE_SIZE,
  type SearchOffersResponse,
  type SearchQuery,
  type SearchResponse,
  type SearchResults,
  type SearchSupplierStatus,
  type SupplierErrorKind,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Search } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { SearchCatalog, type SupplierPlan } from './search-catalog.js';
import {
  addDays,
  dateIn,
  type DateWindow,
  narrowRange,
  planRequests,
  queryHash,
  type RequestRange,
  SEARCH_TIME_ZONE,
  splitDates,
} from './search-plan.js';
import { compareOffers, keepsOffer, missingBudgetRates, toOfferRecord } from './search-results.js';
import { type OfferRecord, SearchStore, toOfferSummary } from './search-store.js';

/**
 * How long the suppliers of a search are waited for, all together (stage 2 plan, section 3: a
 * search answers within 30 seconds; the rest of the 30 s is for reading the catalog and storing
 * the results). A request still running then is cancelled and counts as `timeout`.
 */
export const SEARCH_DEADLINE_MS = 25_000;
/** The token of the deadline, so a test can shorten it. */
export const SEARCH_DEADLINE = Symbol('SEARCH_DEADLINE');

/** A request the server refuses after reading it (a date that has passed): an HTTP 400. */
export class SearchQueryError extends Error {
  override readonly name = 'SearchQueryError';
  constructor(readonly issues: ApiErrorIssue[]) {
    super('the search request cannot be searched');
  }
}

/** Where SearchService writes its lines. PinoLogger fits it. */
export interface SearchLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
  error(fields: Record<string, unknown>, message: string): void;
}

export interface SearchOptions {
  /** The manager who searches; none for the AI. */
  managerId?: string;
  /**
   * The conversation whose AI searches (stage 4); none in the admin panel. Stored with a search
   * that runs; results the cache gives back stay the earlier search's.
   */
  conversationId?: string;
  /** Offers in the answer; the rest are read by page. */
  pageSize?: number;
}

/** What one request to a supplier ended with. */
interface RequestOutcome {
  offers: SupplierOffer[];
  /** Requests sent: 2 when a refused range was asked again narrower. */
  requests: number;
  narrowed: boolean;
  error?: SupplierErrorKind;
  /** The `timeout` was ours: the request waited for a free slot held by our other requests. */
  busy?: boolean;
}

/** What one supplier gave a search. */
interface SupplierOutcome {
  plan: SupplierPlan;
  requests: RequestOutcome[];
}

/**
 * The search of tours (spec, section 6): checks the request against the catalogs, picks the
 * suppliers, splits the dates into windows within the limit of requests per search (no more
 * windows than a supplier takes at a time), asks every supplier at once (each request with its
 * supplier's time limit, all of them within SEARCH_DEADLINE_MS), asks again once over a narrower
 * range when a supplier says the range is too wide (the results are then partial: part of the
 * range was not searched), leaves a failing supplier out and marks the results partial, turns
 * the answers into offers with som prices, drops what cannot be sold or does not fit, sorts by
 * price and stores the search with every offer. A complete result is reused for the same request
 * for `search.cacheMinutes`.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly suppliers: SuppliersService,
    private readonly catalog: SearchCatalog,
    private readonly store: SearchStore,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(SearchService.name) private readonly logger: SearchLogger,
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number,
  ) {}

  async search(query: SearchQuery, options: SearchOptions = {}): Promise<SearchResponse> {
    const started = performance.now();
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    if (query.checkIn.from < today) {
      throw new SearchQueryError([
        { path: ['checkIn', 'from'], code: 'too_small', message: 'The first date has passed' },
      ]);
    }
    if (query.checkIn.from > addDays(today, SEARCH_MAX_DAYS_AHEAD)) {
      throw new SearchQueryError([
        {
          path: ['checkIn', 'from'],
          code: 'too_big',
          message: 'The first date is more than 18 months ahead',
        },
      ]);
    }
    const pageSize = options.pageSize ?? SEARCH_PAGE_SIZE;
    const hash = queryHash(query);
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
    if (cacheMinutes > 0) {
      const earlier = await this.store.findReusable(hash, cacheMinutes * 60_000);
      if (earlier) return this.#results(earlier, true, pageSize);
    }

    const match = await this.catalog.match(query, await this.suppliers.searchable());
    if (match.kind !== 'matched') return match;
    const [limit, concurrency, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.supplierConcurrency'),
      this.settings.get('business.kgsRates'),
    ]);
    const asked = match.plans.filter((plan) => plan.skipReason === undefined);
    const share = planRequests(query.checkIn, asked.length, limit, concurrency);
    const windows = splitDates(query.checkIn, share.windows);
    const spare = { left: share.spare };
    const deadline = AbortSignal.timeout(this.deadlineMs);
    const outcomes = await Promise.all(
      asked
        .slice(0, share.suppliers)
        .map((one) => this.#askSupplier(one, query, windows, spare, deadline)),
    );

    const records: OfferRecord[] = [];
    const kept = new Map<string, number>();
    for (const outcome of outcomes) {
      for (const request of outcome.requests) {
        for (const offer of request.offers) {
          const record = toOfferRecord(offer, outcome.plan.supplier.id, query, rates);
          if (!keepsOffer(offer, record, query, rates)) continue;
          records.push(record);
          kept.set(outcome.plan.supplier.id, (kept.get(outcome.plan.supplier.id) ?? 0) + 1);
        }
      }
    }
    records.sort(compareOffers);
    const withoutRate = [
      ...new Set(
        records.filter((record) => record.fxRate === null).map((record) => record.currency),
      ),
    ];
    if (withoutRate.length > 0) {
      this.logger.warn(
        { currencies: withoutRate },
        'no som rate for a currency of the offers: they are kept without a som price',
      );
    }

    const statuses = match.plans.map((one) =>
      statusOf(
        one,
        outcomes.find((outcome) => outcome.plan === one),
        kept.get(one.supplier.id) ?? 0,
      ),
    );
    const partial = statuses.some(
      (status) =>
        status.outcome === 'partial' ||
        status.outcome === 'failed' ||
        status.skipReason === 'request_cap',
    );
    const search = await this.store.save({
      ...(options.managerId === undefined ? {} : { managerId: options.managerId }),
      ...(options.conversationId === undefined ? {} : { conversationId: options.conversationId }),
      query,
      queryHash: hash,
      partial,
      supplierResults: statuses,
      durationMs: Math.round(performance.now() - started),
      offers: records,
    });
    this.logger.info(
      {
        searchId: search.id,
        durationMs: search.durationMs,
        partial,
        offers: records.length,
        suppliers: statuses.map((status) => ({
          supplier: status.supplier,
          outcome: status.outcome,
          requests: status.requests,
          error: status.error,
          busy: status.busy,
        })),
      },
      'search done',
    );
    return this.#results(search, false, pageSize);
  }

  /** Page `page` of a search's offers; undefined when there is no such search. */
  async offersPage(searchId: string, page: number): Promise<SearchOffersResponse | undefined> {
    const search = await this.store.findSearch(searchId);
    if (!search) return undefined;
    const offers = await this.store.page(search.id, page, SEARCH_PAGE_SIZE);
    return {
      searchId: search.id,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: search.resultCount,
      offers: offers.map(toOfferSummary),
    };
  }

  /** Every window of the dates at one supplier, at once (its transport keeps them in line). */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
  ): Promise<SupplierOutcome> {
    const requests = await Promise.all(
      windows.map((checkIn) =>
        this.#ask(plan, query, { checkIn, nights: query.nights }, spare, deadline),
      ),
    );
    return { plan, requests };
  }

  /**
   * One window at one supplier: the first page of its offers. A range refused as too wide is
   * asked once more, narrower, if the limit of requests has room left; any other failure is the
   * window's outcome.
   */
  async #ask(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    spare: { left: number },
    deadline: AbortSignal,
  ): Promise<RequestOutcome> {
    const first = await this.#request(plan, query, range, deadline);
    if (first.error !== 'narrow_range') return { ...first, requests: 1, narrowed: false };
    const narrower = narrowRange(range);
    if (narrower === undefined || spare.left === 0)
      return { ...first, requests: 1, narrowed: false };
    spare.left -= 1;
    const second = await this.#request(plan, query, narrower, deadline);
    return { ...second, requests: 2, narrowed: true };
  }

  async #request(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    deadline: AbortSignal,
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind; busy?: boolean }> {
    try {
      const listing = await plan.adapter.searchOffers(
        {
          departureId: plan.departureId,
          countryId: plan.countryId,
          resortIds: plan.resortIds,
          mealIds: plan.mealIds,
          starGroupIds: plan.starGroupIds,
          checkIn: range.checkIn,
          nights: range.nights,
          adults: query.adults,
          childrenAges: query.childrenAges,
        },
        1,
        { signal: deadline },
      );
      return { offers: listing.items };
    } catch (error) {
      if (error instanceof SupplierError) {
        // An adapter answers "nothing matches" with no offers; one that throws it is no failure.
        if (error.code === 'no_results') return { offers: [] };
        return { offers: [], error: error.code, ...(error.busy ? { busy: true } : {}) };
      }
      if (deadline.aborted) return { offers: [], error: 'timeout' };
      // Not the supplier's failure: ours. The search goes on without this window, and says so.
      this.logger.error(
        { err: error, supplier: plan.supplier.code },
        'search request failed on our side',
      );
      return { offers: [], error: 'unknown' };
    }
  }

  async #results(search: Search, cached: boolean, pageSize: number): Promise<SearchResults> {
    const [offers, missing] = await Promise.all([
      this.store.page(search.id, 1, pageSize),
      this.#missingRates(search),
    ]);
    return {
      kind: 'results',
      searchId: search.id,
      partial: search.partial,
      cached,
      searchedAt: search.createdAt.toISOString(),
      suppliers: search.supplierResults,
      total: search.resultCount,
      offers: offers.map(toOfferSummary),
      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
    };
  }

  /**
   * The som rates whose absence kept the search's budget from applying to some offers (stage 4,
   * part 7): read with the results, of a search from the cache too; nothing is read for a search
   * without a budget or without offers.
   */
  async #missingRates(search: Search): Promise<string[]> {
    const budget = search.query.budget;
    if (budget === undefined || search.resultCount === 0) return [];
    const [currencies, rates] = await Promise.all([
      this.store.currencies(search.id),
      this.settings.get('business.kgsRates'),
    ]);
    return missingBudgetRates(budget, currencies, rates);
  }
}

/** How one supplier took part, for the answer and the stored search. */
function statusOf(
  plan: SupplierPlan,
  outcome: SupplierOutcome | undefined,
  offers: number,
): SearchSupplierStatus {
  const base = { supplier: plan.supplier.code, name: plan.supplier.name, offers };
  if (outcome === undefined) {
    return {
      ...base,
      outcome: 'not_searched',
      requests: 0,
      narrowed: false,
      error: null,
      busy: false,
      skipReason: plan.skipReason ?? 'request_cap',
    };
  }
  const failed = outcome.requests.filter((request) => request.error !== undefined);
  // The supplier's own failures first: a request that only waited for our slots blames nobody.
  const own = failed.filter((request) => request.busy !== true);
  const narrowed = outcome.requests.some((request) => request.narrowed);
  // A narrowed repeat answered for part of the range only: as partial as a failed window.
  const complete = failed.length === 0 && !narrowed;
  return {
    ...base,
    outcome: complete ? 'ok' : failed.length === outcome.requests.length ? 'failed' : 'partial',
    requests: outcome.requests.reduce((sum, request) => sum + request.requests, 0),
    narrowed,
    error: (own[0] ?? failed[0])?.error ?? null,
    busy: failed.length > 0 && own.length === 0,
    skipReason: null,
  };
}
```

Замените содержимое `apps/api/src/search/search-options.controller.ts` целиком на:

```ts
import {
  type BudgetCurrenciesResponse,
  type SearchOptionsQuery,
  SearchOptionsQuerySchema,
  type SearchOptionsResponse,
} from '@amin/contracts';
import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { SettingsService } from '../settings/settings.service.js';
import { SearchOptionsService } from './search-options.js';
import { budgetCurrenciesOf } from './search-results.js';

/** The lists of the «Поиск туров» form: whoever may search (spec, section 9). */
@Controller('search')
@Roles('manager', 'admin')
export class SearchOptionsController {
  constructor(
    private readonly options: SearchOptionsService,
    private readonly settings: SettingsService,
  ) {}

  /** `?departure=…&country=…`: the lists for the city and the country chosen so far. */
  @Get('options')
  list(
    @Query(new ZodValidationPipe(SearchOptionsQuerySchema)) query: SearchOptionsQuery,
  ): Promise<SearchOptionsResponse> {
    return this.options.options(query);
  }

  /**
   * The currencies the budget of the form is applied in now (stage 4, part 7): a budget in another
   * one would not filter, since its som rate is not set. From the settings' cache.
   */
  @Get('budget-currencies')
  async budgetCurrencies(): Promise<BudgetCurrenciesResponse> {
    return { currencies: budgetCurrenciesOf(await this.settings.get('business.kgsRates')) };
  }
}
```

Замените содержимое `apps/api/src/ai/ai-tools.ts` целиком на:

```ts
import {
  BUDGET_CURRENCIES,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_MEALS,
  SEARCH_MAX_NIGHTS,
  SEARCH_MAX_RESORTS,
  SEARCH_NAME_MAX_LENGTH,
  type SearchQueryInput,
  SearchQuerySchema,
  type SearchResponse,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import type { FunctionTool } from 'openai/resources/responses/responses';
import * as z from 'zod';
import {
  type AiHandoff,
  HANDOFF_SUMMARY_MAX,
  HANDOFF_TOPICS,
} from '../conversations/system-notes.js';
import { SearchOptionsService } from '../search/search-options.js';
import { toOfferSummary } from '../search/search-store.js';
import { SearchQueryError, SearchService } from '../search/search.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { formatKgs, formatMoney, offerView, plain } from './ai-format.js';
import { AiLeads, LEAD_NAME_MAX } from './ai-leads.js';
import { ConversationOffers } from './conversation-offers.js';
import { PromptsStore } from './prompts-store.js';
import { functionTool } from './tool-schema.js';
import { replyPromiseAt } from './work-hours.js';

/** The city a search departs from when the customer named none (the owner's answer 9). */
export const DEFAULT_DEPARTURE = 'Бишкек';
/** Names of one list of `get_search_options` the model gets at most. */
export const OPTIONS_FOR_AI = 100;
/** Names that would work, given with a name nobody knows, at most. */
export const UNKNOWN_OPTIONS_FOR_AI = 30;
/** The longest tool name and error code `tool_calls` keeps (its checks). */
const TOOL_NAME_MAX = 64;
const TOOL_ERROR_MAX = 200;

/**
 * What a tool call is about: the conversation of the turn; `pricesTold` — the new prices
 * `create_lead` told the model in this pass (the customer agrees to one in a message of their own,
 * never in the pass that told it). AiTurn gives one per pass.
 */
export interface ToolContext {
  conversationId: string;
  pricesTold?: Set<string>;
}

/**
 * What a tool gave back: `output` — what the model reads (and `tool_calls.output` keeps); `error`
 * — the code of a failure (`tool_calls.error`), only ever ours: never a supplier's text or what the
 * model wrote; `handoff` — the conversation goes to a manager once the turn's reply is queued (a
 * lead was made, or the model asked for a manager: part 3).
 */
export interface ToolOutcome {
  output: Record<string, unknown>;
  error?: string;
  handoff?: AiHandoff;
}

/** A call of a tool as the turn records it. */
export interface ToolCallResult extends ToolOutcome {
  /** The name the model called, as far as `tool_calls` keeps it. */
  name: string;
  /** What the model gave it, parsed. */
  input: Record<string, unknown>;
}

interface ToolSpec<S extends z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (input: z.output<S>, context: ToolContext) => Promise<ToolOutcome>;
}

/** The spec of one tool, its input type forgotten: the registry checks the input with `schema`. */
const tool = <S extends z.ZodType>(spec: ToolSpec<S>): ToolSpec<z.ZodType> => spec;

const failed = (error: string, details: Record<string, unknown> = {}): ToolOutcome => ({
  output: { error, ...details },
  error,
});

/** A request the model got wrong: which field, and why (zod's message, which never has the value). */
const badRequest = (field: string, message: string): ToolOutcome => ({
  output: { error: 'bad_request', field, message },
  error: `bad_request: ${field}`,
});

/** The fields of the common model as the tool `search_tours` names them. */
const SEARCH_FIELDS: Record<string, string> = {
  departure: 'departure',
  country: 'country',
  resorts: 'resorts',
  'checkIn.from': 'check_in_from',
  'checkIn.to': 'check_in_to',
  checkIn: 'check_in_from',
  'nights.from': 'nights_from',
  'nights.to': 'nights_to',
  nights: 'nights_from',
  adults: 'adults',
  childrenAges: 'children_ages',
  meals: 'meals',
  stars: 'stars',
  budget: 'budget_max',
  'budget.max': 'budget_max',
  'budget.currency': 'budget_currency',
};

/** The tool's field of a path of the common model (`checkIn.to` → `check_in_to`). */
function searchField(path: readonly PropertyKey[]): string {
  const named = path.filter((part) => typeof part === 'string').join('.');
  return SEARCH_FIELDS[named] ?? SEARCH_FIELDS[String(path[0])] ?? 'arguments';
}

const Name = z.string().max(SEARCH_NAME_MAX_LENGTH);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const SearchOptionsInput = z.object({
  departure: Name.nullable().describe('Город вылета; null — Бишкек'),
  country: Name.nullable().describe(
    'Страна: в ответе будут её курорты и звёзды отелей; null — только города и страны',
  ),
});

const SearchToursInput = z.object({
  departure: Name.nullable().describe('Город вылета; null — Бишкек'),
  country: Name.describe('Страна, как её называет клиент или get_search_options'),
  resorts: z
    .array(Name)
    .max(SEARCH_MAX_RESORTS)
    .describe('Курорты страны; пустой список — все курорты'),
  check_in_from: IsoDate.describe('Первая подходящая дата вылета, ГГГГ-ММ-ДД'),
  check_in_to: IsoDate.describe(
    'Последняя подходящая дата вылета, ГГГГ-ММ-ДД; не дальше 30 дней от первой',
  ),
  nights_from: z.int().min(1).max(SEARCH_MAX_NIGHTS).describe('Ночей не меньше'),
  nights_to: z.int().min(1).max(SEARCH_MAX_NIGHTS).describe('Ночей не больше'),
  adults: z.int().min(1).max(SEARCH_MAX_ADULTS).describe('Взрослых'),
  children_ages: z
    .array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE))
    .max(SEARCH_MAX_CHILDREN)
    .describe('Возраст каждого ребёнка, полных лет; пустой список — без детей'),
  meals: z
    .array(Name)
    .max(SEARCH_MAX_MEALS)
    .describe('Питание (AI, UAI, BB, HB, FB, RO); пустой список — любое'),
  stars: z.array(z.int().min(1).max(5)).max(5).describe('Звёзды отеля; пустой список — любые'),
  budget_max: z.number().positive().nullable().describe('Бюджет на всех; null — без бюджета'),
  budget_currency: z
    .enum(BUDGET_CURRENCIES)
    .nullable()
    .describe('Валюта бюджета; null — без бюджета'),
});

const OfferDetailsInput = z.object({
  offer: z
    .string()
    .max(20)
    .describe('Номер предложения из search_tours этого диалога, например T3'),
});

const KnowledgeInput = z.object({
  question: z.string().max(500).describe('Вопрос клиента своими словами'),
});

const CreateLeadInput = z.object({
  offer: z
    .string()
    .max(20)
    .describe(
      'Номер предложения, которое выбрал клиент, из search_tours этого диалога, например T3',
    ),
  customer_name: z
    .string()
    .max(LEAD_NAME_MAX)
    .describe('Имя и фамилия, на которые оформить заявку, как их назвал клиент'),
  accepted_price: z
    .string()
    .max(40)
    .nullable()
    .describe(
      'Новая цена, с которой клиент согласился, ровно как её дал create_lead в new_price; null — цена не менялась или клиент ещё не согласился',
    ),
});

const HandoffInput = z.object({
  reason: z
    .enum(HANDOFF_TOPICS)
    .describe(
      'customer_asked — клиент просит менеджера; cannot_help — ты не можешь помочь (скидка, оплата, документы, особые условия); complaint — клиент недоволен; suppliers_failed — поиск туров не работает; other — другое',
    ),
  summary: z
    .string()
    .max(HANDOFF_SUMMARY_MAX)
    .describe('Кратко для менеджера: что хочет клиент и что уже выяснено'),
});

/** What the model is told of a lead made, or made before. */
const LEAD_DONE =
  'Заявка оформлена, диалог переходит к менеджеру. Ответь клиенту по instructions; срок ответа менеджера — reply_promise.';
const LEAD_CANCELLED =
  'Заявку на это предложение менеджер раньше отменил. Скажи клиенту, что менеджер свяжется с ним здесь и всё уточнит.';
const PRICE_NOT_ANSWERED =
  'Клиент ещё не ответил на новую цену. Назови её клиенту и спроси, согласен ли он; create_lead с accepted_price — только после его ответа.';
/** A price as the customer and the model may write it: no spaces, one case (as AiLeads compares). */
const moneyKey = (price: string): string => price.replace(/\s/g, '').toUpperCase();

/**
 * The tools the model may call (spec, section 7 «Инструменты»): methods of our backend over our own
 * services, never a supplier's API, address or token (the owner's decision). A tool's input is
 * checked against its schema before it runs; its output is what the model reads — offers by their
 * numbers in the conversation, prices written out, no id, no supplier's answer (`offers.raw`,
 * `offers.request`, `external_offer_id`), no phone. The list, its order, the descriptions and the
 * schemas never change between requests (the cache of the prompt). `create_lead` and
 * `handoff_to_human` (part 3) come last, so adding them reset the cache once; neither changes the
 * mode at once: the conversation goes to a manager with the turn's reply (`handoff`).
 *
 * Its services come by the little of them it uses: the test dialogues of `ai-eval` (stage 4, part
 * 6) run these very tools over data of their own, without the database or a supplier.
 */
@Injectable()
export class AiTools {
  /** The tools as the Responses API takes them, in their fixed order. */
  readonly definitions: readonly FunctionTool[];
  readonly #tools: ReadonlyMap<string, ToolSpec<z.ZodType>>;

  constructor(
    @Inject(SearchService) private readonly search: Pick<SearchService, 'search'>,
    @Inject(SearchOptionsService) private readonly options: Pick<SearchOptionsService, 'options'>,
    @Inject(ConversationOffers) private readonly shown: Pick<ConversationOffers, 'number' | 'find'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(AiLeads) private readonly leads: Pick<AiLeads, 'create'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
  ) {
    const specs = [
      this.#getSearchOptions(),
      this.#searchTours(),
      this.#getOfferDetails(),
      this.#searchKnowledgeBase(),
      this.#createLead(),
      this.#handoffToHuman(),
    ];
    this.#tools = new Map(specs.map((spec) => [spec.name, spec]));
    this.definitions = Object.freeze(
      specs.map((spec) => Object.freeze(functionTool(spec.name, spec.description, spec.schema))),
    );
  }

  /**
   * Runs the tool `name` with the arguments the model wrote (a JSON string). Arguments that are not
   * JSON, an unknown tool and an input its schema refuses are answered to the model as errors;
   * a failure of our own code throws.
   */
  async call(name: string, args: string, context: ToolContext): Promise<ToolCallResult> {
    const shortName = name.slice(0, TOOL_NAME_MAX) || 'unnamed';
    let parsed: unknown;
    try {
      parsed = JSON.parse(args);
    } catch {
      return {
        name: shortName,
        input: {},
        ...failed('bad_arguments', { message: 'The arguments are not JSON' }),
      };
    }
    const input =
      typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : { value: parsed };
    const spec = this.#tools.get(name);
    if (spec === undefined) return { name: shortName, input, ...failed('unknown_tool') };
    const checked = spec.schema.safeParse(parsed);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      const field = issue?.path.map(String).join('.') || 'arguments';
      return { name: shortName, input, ...badRequest(field, issue?.message ?? 'Invalid input') };
    }
    const outcome = await spec.run(checked.data, context);
    return {
      name: shortName,
      input,
      output: outcome.output,
      ...(outcome.error === undefined ? {} : { error: outcome.error.slice(0, TOOL_ERROR_MAX) }),
      ...(outcome.handoff === undefined ? {} : { handoff: outcome.handoff }),
    };
  }

  #getSearchOptions() {
    return tool({
      name: 'get_search_options',
      description:
        'Что можно искать сейчас: города вылета, страны из города вылета, курорты страны, питание и звёзды отелей — из каталога поставщика. Вызывай, когда клиент не знает, куда хочет, или search_tours не нашёл название.',
      schema: SearchOptionsInput,
      run: async (input) => {
        const departure = input.departure?.trim() || DEFAULT_DEPARTURE;
        const country = input.country?.trim() || undefined;
        const found = await this.options.options({
          departure,
          ...(country === undefined ? {} : { country }),
        });
        if (found.unavailable !== null) return failed('search_unavailable');
        const lists = {
          departures: found.departures,
          countries: found.countries,
          resorts: found.resorts,
          meals: found.meals,
        };
        const truncated = Object.values(lists).some((list) => list.length > OPTIONS_FOR_AI);
        // The catalog's names as the offers' names: one line, of a bounded length (stage 4, part 6).
        const names = (list: readonly string[]) =>
          list.slice(0, OPTIONS_FOR_AI).map((name) => plain(name, SEARCH_NAME_MAX_LENGTH));
        return {
          output: {
            departure,
            ...(country === undefined ? {} : { country }),
            departures: names(lists.departures),
            countries: names(lists.countries),
            resorts: names(lists.resorts),
            meals: names(lists.meals),
            stars: found.stars,
            ...(truncated ? { truncated: true } : {}),
          },
        };
      },
    });
  }

  #searchTours() {
    return tool({
      name: 'search_tours',
      description:
        'Ищет пакетные туры у поставщика. Отдаёт несколько самых дешёвых подходящих предложений с номерами (T1, T2, …): называй их клиенту этими номерами, а цену — как написано в price. partial: true — поставщик ответил не полностью, туров может быть больше. budget_missing_rates — бюджет не применён к ценам в этих валютах (не задан курс): такие туры могут быть дороже бюджета, не называй их подходящими по бюджету и скажи об этом клиенту.',
      schema: SearchToursInput,
      run: async (input, context) => {
        if (input.budget_max !== null && input.budget_currency === null) {
          return badRequest('budget_currency', 'A budget needs its currency');
        }
        const request: SearchQueryInput = {
          departure: input.departure?.trim() || DEFAULT_DEPARTURE,
          country: input.country,
          resorts: input.resorts,
          checkIn: { from: input.check_in_from, to: input.check_in_to },
          nights: { from: input.nights_from, to: input.nights_to },
          adults: input.adults,
          childrenAges: input.children_ages,
          meals: input.meals,
          stars: input.stars,
          ...(input.budget_max === null || input.budget_currency === null
            ? {}
            : { budget: { max: input.budget_max, currency: input.budget_currency } }),
        };
        const query = SearchQuerySchema.safeParse(request);
        if (!query.success) {
          const issue = query.error.issues[0]!;
          return badRequest(searchField(issue.path), issue.message);
        }
        const pageSize = await this.settings.get('search.offersForAi');
        let found: SearchResponse;
        try {
          found = await this.search.search(query.data, {
            conversationId: context.conversationId,
            pageSize,
          });
        } catch (error) {
          if (!(error instanceof SearchQueryError)) throw error;
          const issue = error.issues[0];
          return badRequest(searchField(issue?.path ?? []), issue?.message ?? 'Invalid request');
        }
        if (found.kind === 'unavailable') return failed('search_unavailable');
        if (found.kind === 'unknown') {
          return {
            output: {
              status: 'unknown_name',
              field: searchField([found.field]),
              values: found.values,
              options: found.options.slice(0, UNKNOWN_OPTIONS_FOR_AI),
              ...(found.options.length > UNKNOWN_OPTIONS_FOR_AI
                ? { more_options: found.options.length - UNKNOWN_OPTIONS_FOR_AI }
                : {}),
            },
          };
        }
        const asked = found.suppliers.filter((supplier) => supplier.outcome !== 'not_searched');
        if (asked.length > 0 && asked.every((supplier) => supplier.outcome === 'failed')) {
          return failed('all_suppliers_failed');
        }
        const numbers = await this.shown.number(
          context.conversationId,
          found.offers.map((offer) => offer.id),
        );
        return {
          output: {
            status: found.total === 0 ? 'nothing_found' : 'found',
            found: found.total,
            partial: found.partial,
            ...(found.budgetMissingRates === undefined
              ? {}
              : { budget_missing_rates: found.budgetMissingRates }),
            offers: found.offers.map((offer) => offerView(offer, numbers.get(offer.id)!)),
          },
        };
      },
    });
  }

  #getOfferDetails() {
    return tool({
      name: 'get_offer_details',
      description:
        'Всё, что известно о предложении, показанном этому клиенту, по его номеру (T3): отель, номер, питание, даты, места, цена на момент подбора.',
      schema: OfferDetailsInput,
      run: async (input, context) => {
        const offer = await this.shown.find(context.conversationId, input.offer);
        if (offer === undefined) {
          return failed('unknown_offer', {
            message: 'Этому клиенту не показывали предложение с таким номером',
          });
        }
        return {
          output: {
            status: 'found',
            ...offerView(toOfferSummary(offer), offer.number),
            instant_confirmation: offer.instantConfirmation,
            found_on: offer.createdAt.toISOString().slice(0, 10),
          },
        };
      },
    });
  }

  #searchKnowledgeBase() {
    return tool({
      name: 'search_knowledge_base',
      description:
        'Ищет ответ в базе знаний турфирмы: визы, документы, правила, оплата, услуги. Вызывай на такие вопросы клиента.',
      schema: KnowledgeInput,
      // Stage 5 fills the knowledge base; until then nothing is found.
      run: () =>
        Promise.resolve({
          output: { status: 'empty', articles: [], message: 'База знаний пока пуста' },
        }),
    });
  }

  #createLead() {
    return tool({
      name: 'create_lead',
      description:
        'Оформляет заявку на предложение, которое клиент выбрал, по его номеру (T3): поставщик перепроверяет цену. created — заявка есть, диалог переходит к менеджеру; price_changed — цена изменилась, заявки нет; unavailable — предложение пропало, заявки нет. Вызывай, когда клиент ясно сказал, что берёт тур, и назвал имя. Телефон не нужен: его знает система.',
      schema: CreateLeadInput,
      run: async (input, context) => {
        const customerName = input.customer_name.trim();
        if (customerName === '') return badRequest('customer_name', 'The name is empty');
        const acceptedPrice = input.accepted_price?.trim() || null;
        if (acceptedPrice !== null && context.pricesTold?.has(moneyKey(acceptedPrice))) {
          return failed('price_not_answered', { message: PRICE_NOT_ANSWERED });
        }
        const outcome = await this.leads.create({
          conversationId: context.conversationId,
          offer: input.offer,
          customerName,
          acceptedPrice,
        });
        switch (outcome.kind) {
          case 'unknown_offer':
            return failed('unknown_offer', {
              message: 'Этому клиенту не показывали предложение с таким номером',
            });
          case 'unavailable':
            return {
              output: {
                status: 'unavailable',
                message:
                  'Предложение больше недоступно у поставщика, заявки нет. Предложи клиенту похожие варианты (search_tours) или менеджера.',
              },
            };
          case 'other_currency':
            return {
              output: {
                status: 'price_changed',
                message:
                  'Цена у поставщика изменилась, заявки нет. Скажи клиенту, что менеджер уточнит цену и ответит здесь; цену не называй.',
              },
              handoff: {
                reason: 'asked',
                topic: 'cannot_help',
                summary: `Клиент выбрал ${input.offer}; поставщик назвал новую цену в другой валюте — уточнить цену.`,
              },
            };
          case 'price_changed': {
            const newPrice = formatMoney(outcome.newPrice, outcome.currency);
            context.pricesTold?.add(moneyKey(newPrice));
            return {
              output: {
                status: 'price_changed',
                price: formatMoney(outcome.price, outcome.currency),
                new_price: newPrice,
                new_price_kgs: formatKgs(outcome.newPriceKgs),
                message:
                  'Цена у поставщика изменилась, заявки нет. Назови клиенту новую цену и спроси, согласен ли он; если согласится — вызови create_lead снова с accepted_price, равным new_price.',
              },
            };
          }
          case 'created':
          case 'exists': {
            const handoff: AiHandoff = {
              reason: 'lead',
              leadId: outcome.leadId,
              ...(outcome.kind === 'exists' ? { again: true } : {}),
            };
            if (outcome.status === 'cancelled') {
              return {
                output: { status: outcome.kind, lead_status: 'cancelled', message: LEAD_CANCELLED },
                handoff,
              };
            }
            const [hours, promise, prompts] = await Promise.all([
              this.settings.get('business.workHours'),
              this.settings.get('business.replyPromise'),
              this.prompts.active(),
            ]);
            return {
              output: {
                status: outcome.kind,
                lead_status: outcome.status,
                price: formatMoney(outcome.price, outcome.currency),
                price_kgs: formatKgs(outcome.priceKgs),
                confirmed: outcome.recheck !== 'unconfirmed',
                ...(outcome.recheck === 'unconfirmed'
                  ? {
                      note: 'Поставщик не подтвердил цену: менеджер проверит её при бронировании.',
                    }
                  : {}),
                reply_promise: replyPromiseAt(hours, promise, new Date()),
                instructions: prompts.get('service.after_lead')?.content ?? LEAD_DONE,
                message: LEAD_DONE,
              },
              handoff,
            };
          }
        }
      },
    });
  }

  #handoffToHuman() {
    return tool({
      name: 'handoff_to_human',
      description:
        'Передаёт диалог менеджеру: после твоего ответа клиенту отвечает человек. Вызывай, когда клиент просит менеджера, недоволен, или ты не можешь помочь.',
      schema: HandoffInput,
      run: (input) =>
        Promise.resolve<ToolOutcome>({
          output: {
            status: 'handed_over',
            message:
              'Диалог перейдёт к менеджеру после твоего ответа. Коротко скажи клиенту, что менеджер скоро ответит здесь; новых вопросов не задавай.',
          },
          handoff: { reason: 'asked', topic: input.reason, summary: input.summary },
        }),
    });
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/search/search-budget.spec.ts apps/api/test/search-budget.int-spec.ts apps/api/src/ai/ai-tools.spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  15 passed (15)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  258 passed (258)` и `Tests  2801 passed (2801)`. Полный прогон на медленной машине: одно ложное падение — `samo-prices.spec.ts › a large answer` (время чтения большого ответа под нагрузкой всего набора); отдельно файл проходит. В прогоне плана: `1 failed | 2800 passed (2801)`, затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add packages/contracts/src/search.ts apps/api/src/search/search-results.ts apps/api/src/search/search-store.ts apps/api/src/search/search.service.ts apps/api/src/search/search-options.controller.ts apps/api/src/ai/ai-tools.ts apps/api/src/search/search-budget.spec.ts apps/api/test/search-budget.int-spec.ts apps/api/src/ai/ai-tools.spec.ts
git commit -m "fix(search): say which som rates kept a budget from applying, to the panel and to the AI; the currencies a budget applies in" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 7: Админка: «Подробнее о туре» в поиске, заявке и диалоге; бюджет без курса — предупреждение и только применимые валюты

Замечания владельца 5 и 6, часть «админка». **Карточка тура** (`OfferDetailsModal`, `GET /api/offers/:id` задачи 5) открывается кнопкой «Подробнее» в строке результатов «Поиска туров», кнопкой «Подробнее о туре» в карточке заявки и в «Диалоге» — кнопкой «Предложения клиенту»: список предложений, которые AI показал клиенту, с их номерами (`T1`, `T2`, …), у каждого «Подробнее» (`GET /api/conversations/:id/offers`); в трассировке хода номера остаются как были — список диалога называет, что за ними. В карточке: отель с категорией и особенностями, курорт, вылет — возвращение, ночи (и в отеле, если их другое число), номер, размещение, питание, состав, тур и программа, перелёт (у Kompas — в названии тура), места, СПО и его срок, раннее бронирование, мгновенное подтверждение, цена и ≈ сом по курсу (или «в сомах — нет курса»), когда найдено, условия отмены, примечания, поставщик и принимающая сторона, «можно бронировать», ссылки на страницы поставщика (новая вкладка, `rel="noopener noreferrer"`). Чего поставщик не сказал — нет. Карточка читается, когда её открыли (кеш запросов — бессрочно: предложение не меняется). **Бюджет.** Если в ответе поиска есть `budgetMissingRates` (задача 6) — над результатами оранжевое предупреждение «Бюджет применён не ко всем предложениям: нет курса сома для: USD…»; администратору — ссылка «Настройки → Бизнес». В списке «Валюта бюджета» — только валюты из `GET /api/search/budget-currencies` (сом, доллар и валюты с курсом) и подсказка, откуда берутся остальные; пока список не пришёл или не пришёл вовсе — все валюты, как раньше (бюджет тогда всё равно не потеряется молча: предупреждение покажет результат). Бюджет можно писать с пробелами между разрядами («130 000»): раньше это была ошибка формы.

**Files:**
- Create: `apps/admin/src/search/offer-details.tsx`, `apps/admin/src/conversations/shown-offers.tsx`
- Modify: `apps/admin/src/api/search.ts` (весь файл), `apps/admin/src/search/use-search.ts` (весь файл), `apps/admin/src/api/conversations.ts` (весь файл), `apps/admin/src/conversations/use-conversations.ts` (весь файл), `apps/admin/src/search/search-results.tsx` (весь файл), `apps/admin/src/search/search-form.tsx` (весь файл), `apps/admin/src/search/search-form-values.ts` (весь файл), `apps/admin/src/pages/lead-page.tsx` (весь файл), `apps/admin/src/pages/conversation-page.tsx` (весь файл), `apps/admin/src/i18n/ru.ts` (весь файл, после задачи 3)
- Test: `apps/admin/src/pages/offer-card.spec.tsx` (новый), `apps/admin/src/pages/search-budget.spec.tsx` (новый), `apps/admin/src/search/search-form-values.spec.ts` (весь файл: `1 000` теперь число — отказ проверяется на `10 00`)

**Interfaces:**
- Consumes: `GET /api/offers/:id`, `GET /api/conversations/:id/offers` (задача 5), `GET /api/search/budget-currencies`, `SearchResults.budgetMissingRates` (задача 6).
- Produces: `OfferCard`, `OfferDetailsView`, `OfferDetailsModal` (`offer-details.tsx`); `ShownOffersButton` (`shown-offers.tsx`); `getOfferDetails`, `getBudgetCurrencies` (`api/search.ts`); `useOfferDetails`, `useBudgetCurrencies` (`use-search.ts`); `getShownOffers` (`api/conversations.ts`); `useShownOffers` (`use-conversations.ts`); тексты `search.card.*`, `search.results.more`, `search.results.budgetMissing*`, `search.form.budgetCurrencyHint`, `conversations.shown.*` (`ru.ts`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/pages/offer-card.spec.tsx`:

```tsx
import type {
  LeadDetails,
  OfferDetails,
  OfferSummary,
  SearchOptionsResponse,
  SearchResults,
} from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchMock } from '../test/fetch-mock.js';
import { formatDateTime, formatDay } from '../format.js';
import { bishkekDate } from '../search/search-form-values.js';
import { AT, calls, conversation, ID, signedIn, withConversation } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const OFFER_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const CHECK_IN = bishkekDate(30);
const CHECK_OUT = bishkekDate(37);
const FOUND_AT = '2026-10-14T05:00:00.000Z';

const summary: OfferSummary = {
  id: OFFER_ID,
  supplier: 'kompas',
  hotel: 'Red Castle Hotel',
  resort: 'Шарджа',
  stars: 4,
  category: '4*',
  room: 'DELUXE SUITE',
  meal: 'ROOM ONLY',
  checkIn: CHECK_IN,
  nights: 7,
  adults: 2,
  childrenAges: [5],
  price: 1524.2,
  currency: 'USD',
  priceKgs: 133_291.29,
  kgsRate: 87.45,
  hotelAvailability: 'yes',
  flightThere: 'few',
  flightBack: 'request',
  instantConfirmation: null,
};

/** The card of the live price of Kompas as `GET /api/offers/:id` gives it. */
const CARD: OfferDetails = {
  ...summary,
  supplierName: 'Kompas',
  foundAt: FOUND_AT,
  checkOut: CHECK_OUT,
  hotelNights: 6,
  tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
  programType: 'Стандарт',
  placement: '2ADL',
  specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
  specialOfferUntil: '2027-03-31',
  earlyBooking: true,
  flight: null,
  hotelAttributes: ['Family', '2-я береговая линия'],
  roomNote: 'Вид на море',
  mealNote: null,
  specialOfferNote: null,
  note: null,
  cancelBefore: '2026-11-01',
  cancelPenalty: 150.5,
  cancelPenaltyCurrency: 'USD',
  receivingParty: 'TOUROPERATOR KOMPAS TOO',
  hotelUrl: 'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
  tourUrl: null,
  bookable: true,
};

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: FOUND_AT,
  suppliers: [],
  total: 1,
  offers: [summary],
};

const LISTS: SearchOptionsResponse = {
  departures: ['Бишкек'],
  countries: ['ОАЭ'],
  resorts: [],
  meals: [],
  stars: [],
  unavailable: null,
};

/** The card in its dialog says everything the supplier said, and nothing it did not. */
async function expectCard(api: FetchMock) {
  const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
  expect(await dialog.findByText('Red Castle Hotel 4*')).toBeInTheDocument();
  expect(dialog.getByText(`${formatDay(CHECK_IN)} — ${formatDay(CHECK_OUT)}`)).toBeInTheDocument();
  expect(dialog.getByText('7, в отеле — 6')).toBeInTheDocument();
  expect(dialog.getByText('2ADL')).toBeInTheDocument();
  expect(dialog.getByText('Взрослых: 2, дети: 5')).toBeInTheDocument();
  expect(dialog.getByText('AE: Дубай из Бишкека (GDS: Flydubai)')).toBeInTheDocument();
  expect(dialog.getByText('как в названии тура')).toBeInTheDocument();
  expect(dialog.getByText('отель: есть, туда: мало, обратно: под запрос')).toBeInTheDocument();
  expect(dialog.getByText('1 524,2 USD')).toBeInTheDocument();
  expect(dialog.getByText('≈ 133 291 сом по курсу 87,45')).toBeInTheDocument();
  expect(
    dialog.getByText(`Цена на момент подбора: ${formatDateTime(FOUND_AT)}`),
  ).toBeInTheDocument();
  expect(
    dialog.getByText(`DXB_BSZ_578-FZ-G+ GDS, до ${formatDay('2027-03-31')}`),
  ).toBeInTheDocument();
  expect(
    dialog.getByText(`дата: ${formatDay('2026-11-01')}, штраф: 150,5 USD`),
  ).toBeInTheDocument();
  expect(dialog.getByText('Раннее бронирование')).toBeInTheDocument();
  expect(dialog.getByText('2-я береговая линия')).toBeInTheDocument();
  expect(dialog.getByText('К номеру: Вид на море')).toBeInTheDocument();
  expect(dialog.getByText('TOUROPERATOR KOMPAS TOO')).toBeInTheDocument();
  expect(dialog.getByText('поставщик принимает бронь')).toBeInTheDocument();
  const page = dialog.getByRole('link', { name: 'Страница отеля у поставщика' });
  expect(page).toHaveAttribute('href', CARD.hotelUrl);
  expect(page).toHaveAttribute('target', '_blank');
  expect(page).toHaveAttribute('rel', 'noopener noreferrer');
  expect(dialog.queryByText('Страница тура у поставщика')).toBeNull();
  expect(dialog.queryByText(/К питанию/)).toBeNull();
  expect(calls(api, `GET /api/offers/${OFFER_ID}`)).toHaveLength(1);
}

describe('«Подробнее о туре» (stage 4, part 7)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the card of a tour from a row of the results of the search', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('GET', `/offers/${OFFER_ID}`, { status: 200, body: CARD });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
    await user.click(screen.getByRole('button', { name: 'Искать' }));

    const table = await screen.findByRole('table', { name: 'Предложения' });
    const row = within(table).getByRole('row', { name: /Red Castle Hotel/ });
    expect(calls(api, `GET /api/offers/${OFFER_ID}`)).toHaveLength(0);
    await user.click(within(row).getByRole('button', { name: 'Подробнее' }));

    await expectCard(api);
  });

  it('says when the offer is gone', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('GET', `/offers/${OFFER_ID}`, {
      status: 404,
      body: { statusCode: 404, code: 'OFFER_NOT_FOUND', message: 'Offer not found' },
    });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
    await user.click(screen.getByRole('button', { name: 'Искать' }));
    await user.click(await screen.findByRole('button', { name: 'Подробнее' }));

    const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
    expect(await dialog.findByRole('alert')).toBeInTheDocument();
  });

  it('opens the card of the tour of a lead', async () => {
    const api = signedIn();
    const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
    const lead: LeadDetails = {
      id: LEAD,
      conversationId: ID,
      customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
      source: 'ai',
      status: 'new',
      customerName: 'Айгуль',
      phone: '996555123456',
      hotel: summary.hotel,
      resort: summary.resort,
      checkIn: CHECK_IN,
      nights: 7,
      priceAtSearch: 1524.2,
      priceAtRecheck: 1524.2,
      recheckStatus: 'same',
      currency: 'USD',
      assignedManager: null,
      createdAt: AT,
      updatedAt: AT,
      offer: summary,
      supplierBookingRef: null,
      commissionAmount: null,
      note: null,
      events: [],
    };
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: lead });
    api.on('GET', `/offers/${OFFER_ID}`, { status: 200, body: CARD });
    const { user } = renderApp(`/leads/${LEAD}`);

    await user.click(await screen.findByRole('button', { name: 'Подробнее о туре' }));

    await expectCard(api);
  });

  it('lists the offers the AI showed the customer in a conversation, and opens the card of one', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/offers`, {
      status: 200,
      body: {
        offers: [
          { label: 'T1', offer: summary },
          {
            label: 'T2',
            offer: { ...summary, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', hotel: 'Royal Tulip' },
          },
        ],
      },
    });
    api.on('GET', `/offers/${OFFER_ID}`, { status: 200, body: CARD });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Предложения клиенту' }));

    const list = within(
      await screen.findByRole('dialog', { name: 'Предложения, которые AI показал клиенту' }),
    );
    const first = within(await list.findByLabelText('T1'));
    expect(first.getByText('T1 — Red Castle Hotel 4*')).toBeInTheDocument();
    expect(
      first.getByText(`Шарджа, вылет ${formatDay(CHECK_IN)}, 7 ноч., 1 524,2 USD`),
    ).toBeInTheDocument();
    expect(list.getByText('T2 — Royal Tulip 4*')).toBeInTheDocument();
    await user.click(first.getByRole('button', { name: 'Подробнее' }));
    await expectCard(api);
    await user.click(screen.getByRole('button', { name: '← К списку' }));
    expect(await screen.findByText('T2 — Royal Tulip 4*')).toBeInTheDocument();
  });

  it('says when the AI has shown the customer nothing yet', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/offers`, { status: 200, body: { offers: [] } });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Предложения клиенту' }));

    expect(await screen.findByText('AI ещё не показывал клиенту предложений.')).toBeInTheDocument();
  });
});
```

Создайте `apps/admin/src/pages/search-budget.spec.tsx`:

```tsx
import type { SearchOptionsResponse, SearchResults } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { budgetText } from '../search/search-form-values.js';
import { calls, signedIn } from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const LISTS: SearchOptionsResponse = {
  departures: ['Бишкек'],
  countries: ['ОАЭ'],
  resorts: [],
  meals: [],
  stars: [],
  unavailable: null,
};

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [],
  total: 0,
  offers: [],
};

/** Chooses Bishkek and the Emirates, a budget of `budget` in `currency`, and searches. */
async function search(user: ReturnType<typeof renderApp>['user'], budget = '', currency = '') {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
  if (budget !== '') {
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), budget);
  }
  if (currency !== '') {
    await user.selectOptions(screen.getByRole('combobox', { name: /^Валюта бюджета/ }), currency);
  }
  await user.click(screen.getByRole('button', { name: 'Искать' }));
}

const currencyOptions = () =>
  within(screen.getByRole('combobox', { name: /^Валюта бюджета/ }))
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('a budget in the «Поиск туров» section (stage 4, part 7)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('warns that the budget was not applied for want of a rate, and tells a manager who sets it', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, budgetMissingRates: ['USD'] },
    });
    const { user } = renderApp('/search');

    await search(user, '130000', 'KGS');

    expect(await screen.findByText('Бюджет применён не ко всем предложениям')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Нет курса сома для: USD. Предложения в этих валютах показаны без учёта бюджета и могут быть дороже его.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Курс задаёт администратор в «Настройки → Бизнес».'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Задать курс/ })).toBeNull();
  });

  it('gives an administrator the way to the rates', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, budgetMissingRates: ['EUR', 'USD'] },
    });
    const { user } = renderApp('/search');

    await search(user);

    expect(
      await screen.findByRole('link', { name: 'Задать курс: «Настройки → Бизнес»' }),
    ).toHaveAttribute('href', '/settings');
    expect(screen.getByText(/Нет курса сома для: EUR, USD\./)).toBeInTheDocument();
  });

  it('says nothing of the budget when it applied to every offer', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', { status: 200, body: RESULTS });
    const { user } = renderApp('/search');

    await search(user);

    expect(await screen.findByText(/Ничего не найдено/)).toBeInTheDocument();
    expect(screen.queryByText('Бюджет применён не ко всем предложениям')).toBeNull();
  });

  it('offers only the currencies a budget applies in, and says where the others come from', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('GET', '/search/budget-currencies', {
      status: 200,
      body: { currencies: ['KGS', 'USD'] },
    });
    renderApp('/search');

    await screen.findByText(
      'Другие валюты — когда администратор задаст их курс сома в «Настройки → Бизнес».',
    );
    expect(currencyOptions()).toEqual(['KGS', 'USD']);
    expect(calls(api, 'GET /api/search/budget-currencies')).toHaveLength(1);
  });

  it('offers every currency while it cannot tell which apply', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('GET', '/search/budget-currencies', {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL', message: 'Internal server error' },
    });
    renderApp('/search');

    await screen.findByRole('combobox', { name: /^Валюта бюджета/ });
    expect(currencyOptions()).toEqual(['KGS', 'USD', 'EUR', 'RUB', 'KZT']);
    expect(screen.queryByText(/Другие валюты/)).toBeNull();
  });

  it('reads a budget written with its thousands apart', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', { status: 200, body: RESULTS });
    const { user } = renderApp('/search');

    await search(user, '130 000', 'KGS');

    await screen.findByText(/Ничего не найдено/);
    expect(calls(api, 'POST /api/search')[0]?.body).toMatchObject({
      budget: { max: 130_000, currency: 'KGS' },
    });
    expect(budgetText('1 500 000,50')).toBe('1500000,50');
    expect(budgetText('1\u00A0500\u202F000')).toBe('1500000');
    expect(budgetText('12 34')).toBe('12 34');
  });
});
```

Замените содержимое `apps/admin/src/search/search-form-values.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import {
  bishkekDate,
  formErrorsOf,
  initialSearchForm,
  type SearchFormValues,
  toSearchQuery,
} from './search-form-values.js';

/** 00:30 on 7 October in Bishkek: already the 7th there, still the 6th in UTC. */
const NOW = new Date('2026-10-06T18:30:00Z');

const FILLED: SearchFormValues = {
  ...initialSearchForm(NOW),
  departure: 'Бишкек',
  country: 'Турция',
};

describe('bishkekDate', () => {
  it('counts days from today in Bishkek', () => {
    expect(bishkekDate(0, NOW)).toBe('2026-10-07');
    expect(bishkekDate(1, NOW)).toBe('2026-10-08');
    expect(bishkekDate(30, NOW)).toBe('2026-11-06');
  });
});

describe('toSearchQuery', () => {
  it('starts with departures from tomorrow for a week, 7 to 10 nights and two adults', () => {
    expect(toSearchQuery(FILLED)).toEqual({
      query: {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: [],
        checkIn: { from: '2026-10-08', to: '2026-10-14' },
        nights: { from: 7, to: 10 },
        adults: 2,
        childrenAges: [],
        meals: [],
        stars: [],
      },
    });
  });

  it('reads the numbers, the children, the stars and a budget with a comma', () => {
    const result = toSearchQuery({
      ...FILLED,
      resorts: ['Кемер'],
      childrenAges: ['0', '12'],
      meals: ['AI'],
      stars: ['4', '5'],
      budget: '1500,50',
      budgetCurrency: 'EUR',
    });

    expect(result).toMatchObject({
      query: {
        resorts: ['Кемер'],
        childrenAges: [0, 12],
        meals: ['AI'],
        stars: [4, 5],
        budget: { max: 1500.5, currency: 'EUR' },
      },
    });
  });

  it.each<[string, Partial<SearchFormValues>, ReturnType<typeof formErrorsOf>]>([
    [
      'no city and no country',
      { departure: null, country: null },
      { departure: 'departure', country: 'country' },
    ],
    ['the last date before the first', { checkInTo: '2026-10-01' }, { checkIn: 'checkIn' }],
    ['a cleared date', { checkInFrom: '' }, { checkIn: 'checkIn' }],
    ['more nights first than last', { nightsFrom: '12' }, { nights: 'nights' }],
    ['nights that are not a number', { nightsTo: 'десять' }, { nights: 'nights' }],
    ['a child without an age', { childrenAges: ['5', ''] }, { children: 'children' }],
    ['a budget of zero', { budget: '0' }, { budget: 'budget' }],
    // Thousands apart (`1 000`) are a number since stage 4, part 7; digits apart otherwise are not.
    ['a budget that is not a number', { budget: '10 00' }, { budget: 'budget' }],
  ])('refuses %s', (_name, change, errors) => {
    expect(toSearchQuery({ ...FILLED, ...change })).toEqual({ errors });
  });
});

describe('formErrorsOf', () => {
  it('names the first date that has passed or is too far ahead, as the server says', () => {
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_small' }])).toEqual({
      checkIn: 'checkInPassed',
    });
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_big' }])).toEqual({
      checkIn: 'checkInTooFar',
    });
  });

  it('keeps the first issue of a field and puts what it does not know under «other»', () => {
    expect(
      formErrorsOf([
        { path: ['nights', 'to'], code: 'custom' },
        { path: ['nights', 'from'], code: 'too_big' },
        { path: ['resorts'], code: 'too_big' },
      ]),
    ).toEqual({ nights: 'nights', other: 'other' });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/pages/offer-card.spec.tsx apps/admin/src/pages/search-budget.spec.tsx apps/admin/src/search/search-form-values.spec.ts`

Expected: FAIL. `offer-card.spec.tsx` — `Unable to find an accessible element with the role "button" and name "Подробнее"`, `… "Подробнее о туре"`, `… "Предложения клиенту"` (все пять); `search-budget.spec.tsx` — `Unable to find an element with the text: Бюджет применён не ко всем предложениям`, `Unable to find role="link" and name "Задать курс: «Настройки → Бизнес»"`, `… text: Другие валюты — …`, `… text: /Ничего не найдено/` (бюджет `130 000` — ошибка формы); `search-form-values.spec.ts` проходит (отказ `10 00` был и раньше); `Test Files  2 failed | 1 passed (3)`, `Tests  9 failed | 15 passed (24)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/admin/src/api/search.ts` целиком на:

```ts
import {
  type BudgetCurrenciesResponse,
  BudgetCurrenciesResponseSchema,
  type OfferDetails,
  OfferDetailsSchema,
  type RecheckResponse,
  RecheckResponseSchema,
  type SearchOffersResponse,
  SearchOffersResponseSchema,
  type SearchOptionsQuery,
  type SearchOptionsResponse,
  SearchOptionsResponseSchema,
  type SearchQueryInput,
  type SearchResponse,
  SearchResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** The lists of the search form for the city and the country chosen so far. */
export function getSearchOptions(
  query: SearchOptionsQuery,
  signal?: AbortSignal,
): Promise<SearchOptionsResponse> {
  const params = new URLSearchParams();
  if (query.departure !== undefined) params.set('departure', query.departure);
  if (query.country !== undefined) params.set('country', query.country);
  const search = params.size === 0 ? '' : `?${params.toString()}`;
  return apiRequest(`/search/options${search}`, { schema: SearchOptionsResponseSchema, signal });
}

/** Searches: up to about 30 seconds, the suppliers are asked while the request waits. */
export function searchTours(body: SearchQueryInput): Promise<SearchResponse> {
  return apiRequest('/search', { method: 'POST', body, schema: SearchResponseSchema });
}

/** A further page of a search's offers. */
export function getSearchOffers(
  searchId: string,
  page: number,
  signal?: AbortSignal,
): Promise<SearchOffersResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/offers?page=${page}`, {
    schema: SearchOffersResponseSchema,
    signal,
  });
}

/** The card of a tour: everything stored of the offer (stage 4, part 7). */
export function getOfferDetails(offerId: string, signal?: AbortSignal): Promise<OfferDetails> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}`, {
    schema: OfferDetailsSchema,
    signal,
  });
}

/** The currencies a budget is applied in now: som, the dollar and those with a som rate. */
export function getBudgetCurrencies(signal?: AbortSignal): Promise<BudgetCurrenciesResponse> {
  return apiRequest('/search/budget-currencies', {
    schema: BudgetCurrenciesResponseSchema,
    signal,
  });
}

/** Asks the supplier for the offer's price again; nothing is stored. */
export function recheckOffer(offerId: string): Promise<RecheckResponse> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}/recheck`, {
    method: 'POST',
    schema: RecheckResponseSchema,
  });
}
```

Замените содержимое `apps/admin/src/search/use-search.ts` целиком на:

```ts
import type { SearchQueryInput } from '@amin/contracts';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import {
  getBudgetCurrencies,
  getOfferDetails,
  getSearchOffers,
  getSearchOptions,
  recheckOffer,
  searchTours,
} from '../api/search.js';

/** The server keeps the lists a minute; the panel does not ask again sooner. */
const OPTIONS_STALE_MS = 60_000;

/** The lists of the form for the city and the country chosen so far (null: not chosen). */
export function useSearchOptions(departure: string | null, country: string | null) {
  return useQuery({
    queryKey: ['search', 'options', departure, country],
    queryFn: ({ signal }) =>
      getSearchOptions(
        {
          ...(departure === null ? {} : { departure }),
          ...(departure === null || country === null ? {} : { country }),
        },
        signal,
      ),
    staleTime: OPTIONS_STALE_MS,
    // The lists of the previous choice stay on screen while the next ones load.
    placeholderData: keepPreviousData,
  });
}

/** A search. Its result is kept by the page; nothing is cached by the panel. */
export function useSearchTours() {
  return useMutation({ mutationFn: (query: SearchQueryInput) => searchTours(query) });
}

/** Page `page` of a search's offers; page 1 comes with the search, so it is never asked for. */
export function useSearchOffersPage(searchId: string, page: number) {
  return useQuery({
    queryKey: ['search', 'offers', searchId, page],
    queryFn: ({ signal }) => getSearchOffers(searchId, page, signal),
    enabled: page > 1,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
}

/** The recheck of one offer's price. */
export function useRecheckOffer() {
  return useMutation({ mutationFn: (offerId: string) => recheckOffer(offerId) });
}

/** The card of a tour, read when it is shown; an offer never changes, so it is not read again. */
export function useOfferDetails(offerId: string) {
  return useQuery({
    queryKey: ['search', 'offer', offerId],
    queryFn: ({ signal }) => getOfferDetails(offerId, signal),
    staleTime: Infinity,
  });
}

/**
 * The currencies the budget of the form applies in (stage 4, part 7): read with the form, again
 * after a minute at most — an administrator may set a rate meanwhile.
 */
export function useBudgetCurrencies() {
  return useQuery({
    queryKey: ['search', 'budget-currencies'],
    queryFn: ({ signal }) => getBudgetCurrencies(signal),
    staleTime: OPTIONS_STALE_MS,
    retry: false,
  });
}
```

Замените содержимое `apps/admin/src/api/conversations.ts` целиком на:

```ts
import {
  type ConversationFilter,
  type ConversationSummary,
  ConversationSummarySchema,
  type ConversationsResponse,
  ConversationsResponseSchema,
  type EditResponse,
  EditResponseSchema,
  type MessagesResponse,
  MessagesResponseSchema,
  type RefreshResponse,
  RefreshResponseSchema,
  type RefreshStatus,
  RefreshStatusSchema,
  type ReplyResponse,
  ReplyResponseSchema,
  type ShownOffersResponse,
  ShownOffersResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** What a manager does to a conversation besides replying. */
export type ConversationAction = 'takeover' | 'return-to-ai' | 'close' | 'read';

/** `?a=1&b=2` of the values that are set; empty when none is. */
function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** A page of a list, newest first; `before`: the `nextBefore` of the previous page. */
export function listConversations(
  filter: ConversationFilter,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<ConversationsResponse> {
  return apiRequest(`/conversations${queryString({ filter, before })}`, {
    schema: ConversationsResponseSchema,
    signal,
  });
}

export function getConversation(id: string, signal?: AbortSignal): Promise<ConversationSummary> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}`, {
    schema: ConversationSummarySchema,
    signal,
  });
}

/** A page of the messages, newest first. */
export function listMessages(
  id: string,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<MessagesResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/messages${queryString({ before })}`, {
    schema: MessagesResponseSchema,
    signal,
  });
}

/** A manager's reply; `replyToId`: the message of the conversation it quotes. */
export function sendReply(id: string, text: string, replyToId?: string): Promise<ReplyResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    body: replyToId === undefined ? { text } : { text, replyToId },
    schema: ReplyResponseSchema,
  });
}

/** A manager's new text of their own message; WhatsApp takes it at once, or the call fails. */
export function editMessage(id: string, messageId: string, text: string): Promise<EditResponse> {
  return apiRequest(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'PATCH', body: { text }, schema: EditResponseSchema },
  );
}

/** Answers with the conversation as it is after the action. */
export function actOnConversation(
  id: string,
  action: ConversationAction,
): Promise<ConversationSummary> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    schema: ConversationSummarySchema,
  });
}

/** «Обновить»: of one conversation, or (no id) of all of them; the refresh runs in the background. */
export function startRefresh(id: string | undefined): Promise<RefreshResponse> {
  return apiRequest(
    id === undefined
      ? '/conversations/refresh'
      : `/conversations/${encodeURIComponent(id)}/refresh`,
    { method: 'POST', schema: RefreshResponseSchema },
  );
}

/** How a refresh went. */
export function getRefresh(refreshId: string, signal?: AbortSignal): Promise<RefreshStatus> {
  return apiRequest(`/conversations/refresh/${encodeURIComponent(refreshId)}`, {
    schema: RefreshStatusSchema,
    signal,
  });
}

/** The offers the AI showed the conversation, by their numbers (stage 4, part 7). */
export function getShownOffers(id: string, signal?: AbortSignal): Promise<ShownOffersResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/offers`, {
    schema: ShownOffersResponseSchema,
    signal,
  });
}

/** Where the file of an attachment is served (the session cookie goes with it). */
export function attachmentUrl(id: string): string {
  return `/api/attachments/${encodeURIComponent(id)}`;
}
```

Замените содержимое `apps/admin/src/conversations/use-conversations.ts` целиком на:

```ts
import type { ConversationFilter } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  actOnConversation,
  type ConversationAction,
  editMessage,
  getConversation,
  getRefresh,
  getShownOffers,
  listConversations,
  listMessages,
  sendReply,
  startRefresh,
} from '../api/conversations.js';

/**
 * Cache keys of the «Диалоги» section: the lists (by filter), one conversation, its messages. The
 * live updates (realtime/) refresh them by these keys.
 */
export const CONVERSATIONS_KEY = ['conversations'] as const;
export const conversationListsKey = () => [...CONVERSATIONS_KEY, 'list'] as const;
export const conversationKey = (id: string) => [...CONVERSATIONS_KEY, 'one', id] as const;
export const messagesKey = (id: string) => [...CONVERSATIONS_KEY, 'messages', id] as const;
/** How a refresh went: not under CONVERSATIONS_KEY, so the end of one does not ask it again. */
export const refreshKey = (refreshId: string) => ['conversation-refresh', refreshId] as const;

/** While a refresh runs, the panel asks how it goes this often. */
export const REFRESH_POLL_MS = 1_500;

/** A list of conversations, page by page, newest first. */
export function useConversations(filter: ConversationFilter) {
  return useInfiniteQuery({
    queryKey: [...conversationListsKey(), filter],
    queryFn: ({ pageParam, signal }) => listConversations(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

export function useConversation(id: string) {
  return useQuery({
    queryKey: conversationKey(id),
    queryFn: ({ signal }) => getConversation(id, signal),
  });
}

/** The messages of a conversation, page by page, newest first. */
export function useMessages(id: string) {
  return useInfiniteQuery({
    queryKey: messagesKey(id),
    queryFn: ({ pageParam, signal }) => listMessages(id, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/**
 * The offers the AI showed the conversation (stage 4, part 7): read each time the list is opened,
 * since the AI may show more at any moment.
 */
export function useShownOffers(id: string) {
  return useQuery({
    queryKey: [...CONVERSATIONS_KEY, 'offers', id],
    queryFn: ({ signal }) => getShownOffers(id, signal),
    staleTime: 0,
  });
}

/** After a reply or an action: the conversation, its messages and the lists load again. */
function useRefresh(id: string) {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: conversationKey(id) });
    void client.invalidateQueries({ queryKey: messagesKey(id) });
    void client.invalidateQueries({ queryKey: conversationListsKey() });
  };
}

export function useReply(id: string) {
  const refresh = useRefresh(id);
  return useMutation({
    mutationFn: ({ text, replyToId }: { text: string; replyToId?: string }) =>
      sendReply(id, text, replyToId),
    onSuccess: refresh,
  });
}

/** A manager's edit of their own message: the messages load again once WhatsApp took it. */
export function useEditMessage(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, text }: { messageId: string; text: string }) =>
      editMessage(id, messageId, text),
    onSuccess: () => void client.invalidateQueries({ queryKey: messagesKey(id) }),
  });
}

/**
 * An action answers with the conversation as it is now: it is kept as is, and the lists load
 * again; the messages too, unless the action was only reading it (taking a conversation cancels the
 * AI's replies not sent yet).
 */
export function useConversationAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: ConversationAction) => actOnConversation(id, action),
    onSuccess: (conversation, action) => {
      client.setQueryData(conversationKey(id), conversation);
      void client.invalidateQueries({ queryKey: conversationListsKey() });
      if (action !== 'read') void client.invalidateQueries({ queryKey: messagesKey(id) });
    },
  });
}

/**
 * «Обновить» (stage 3, part 4c): of one conversation (`id`), or of all of them. `start` puts the
 * refresh in the background; while it runs, how it goes is asked every REFRESH_POLL_MS; once it
 * is done, everything of the section loads again (what the live updates did not bring already).
 * The refresh is this tab's: another conversation opened starts afresh.
 */
export function useConversationsRefresh(id: string | undefined) {
  const client = useQueryClient();
  const [refreshId, setRefreshId] = useState<{ of: string | undefined; id: string }>();
  const current = refreshId !== undefined && refreshId.of === id ? refreshId.id : undefined;
  const start = useMutation({
    mutationFn: () => startRefresh(id),
    onSuccess: (response) => setRefreshId({ of: id, id: response.refreshId }),
  });
  const status = useQuery({
    queryKey: refreshKey(current ?? ''),
    queryFn: ({ signal }) => getRefresh(current!, signal),
    enabled: current !== undefined,
    refetchInterval: (query) => (query.state.data?.state === 'running' ? REFRESH_POLL_MS : false),
  });
  const state = current === undefined ? undefined : status.data?.state;
  useEffect(() => {
    if (state === 'done') void client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  }, [state, client]);
  return {
    start: () => start.mutate(),
    running:
      start.isPending ||
      (current !== undefined && !status.isError && (state === undefined || state === 'running')),
    result: state === 'done' ? (status.data?.result ?? null) : null,
    failed: state === 'failed' || (current !== undefined && status.isError),
    error: start.error,
  };
}
```

Создайте `apps/admin/src/search/offer-details.tsx`:

```tsx
import { type OfferDetails, SearchErrorCode } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDay, formatDecimal } from '../format.js';
import { priceText } from './search-text.js';
import { useOfferDetails } from './use-search.js';

/** A line of the card: what, and its value; nothing when the supplier did not say. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" component="div" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </Stack>
  );
}

/** The days of the tour: there and back, or only there when the supplier did not say. */
function datesText(offer: OfferDetails): string {
  return offer.checkOut === null
    ? formatDay(offer.checkIn)
    : `${formatDay(offer.checkIn)} — ${formatDay(offer.checkOut)}`;
}

/** The nights, and the nights in the hotel when they differ (a night flight). */
function nightsText(offer: OfferDetails, t: TFunction): string {
  return offer.hotelNights === null || offer.hotelNights === offer.nights
    ? t('search.card.nightsValue', { nights: offer.nights })
    : t('search.card.hotelNights', { nights: offer.nights, hotel: offer.hotelNights });
}

/** The terms of cancellation the supplier gave: the date and the penalty, as far as said. */
function cancelText(offer: OfferDetails, t: TFunction): string | null {
  const parts = [
    ...(offer.cancelBefore === null
      ? []
      : [t('search.card.cancelBefore', { date: formatDay(offer.cancelBefore) })]),
    ...(offer.cancelPenalty === null
      ? []
      : [
          t('search.card.cancelPenalty', {
            price: priceText(offer.cancelPenalty, offer.cancelPenaltyCurrency ?? offer.currency),
          }),
        ]),
  ];
  return parts.length === 0 ? null : parts.join(', ');
}

/** A link to a page of the supplier, opened in a new tab without telling it where from. */
function SupplierLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Anchor href={href} target="_blank" rel="noopener noreferrer" size="sm">
      {children}
    </Anchor>
  );
}

/**
 * Everything stored of a tour (stage 4, part 7, the owner's remark 5): the hotel and its features,
 * the days there and back, the room, the meal, the party, the tour and its flight as the supplier
 * writes them, the places, the special offer, the price with its som price and when it was found,
 * the terms of cancellation, the notes, the supplier and its pages. What the supplier did not say
 * is left out.
 */
export function OfferCard({ offer }: { offer: OfferDetails }) {
  const { t } = useTranslation();
  const availability = (value: OfferDetails['hotelAvailability']) =>
    t(`search.availability.${value}`);
  const notes = [
    offer.roomNote === null ? null : t('search.card.roomNote', { text: offer.roomNote }),
    offer.mealNote === null ? null : t('search.card.mealNote', { text: offer.mealNote }),
    offer.specialOfferNote === null
      ? null
      : t('search.card.specialOfferNote', { text: offer.specialOfferNote }),
    offer.note === null ? null : t('search.card.note', { text: offer.note }),
  ].filter((note) => note !== null);
  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Fact label={t('search.card.hotel')}>
          {offer.category === null ? offer.hotel : `${offer.hotel} ${offer.category}`}
        </Fact>
        <Fact label={t('search.card.resort')}>{offer.resort}</Fact>
        <Fact label={t('search.card.dates')}>{datesText(offer)}</Fact>
        <Fact label={t('search.card.nights')}>{nightsText(offer, t)}</Fact>
        <Fact label={t('search.card.room')}>{offer.room}</Fact>
        <Fact label={t('search.card.placement')}>{offer.placement}</Fact>
        <Fact label={t('search.card.meal')}>{offer.meal}</Fact>
        <Fact label={t('search.card.party')}>
          {offer.childrenAges.length === 0
            ? t('search.card.adults', { adults: offer.adults })
            : t('search.card.adultsChildren', {
                adults: offer.adults,
                ages: offer.childrenAges.join(', '),
              })}
        </Fact>
        <Fact label={t('search.card.tour')}>{offer.tour}</Fact>
        <Fact label={t('search.card.program')}>{offer.programType}</Fact>
        <Fact label={t('search.card.flight')}>
          {offer.flight ?? (offer.tour === null ? null : t('search.card.flightInTour'))}
        </Fact>
        <Fact label={t('search.card.places')}>
          {t('search.card.placesValue', {
            hotel: availability(offer.hotelAvailability),
            there: availability(offer.flightThere),
            back: availability(offer.flightBack),
          })}
        </Fact>
        <Fact label={t('search.card.price')}>
          <Stack gap={0}>
            <Text size="sm" fw={500}>
              {priceText(offer.price, offer.currency)}
            </Text>
            <Text size="xs" c="dimmed">
              {offer.priceKgs === null || offer.kgsRate === null
                ? t('search.card.noKgs')
                : t('search.card.priceKgs', {
                    value: formatDecimal(offer.priceKgs, 0),
                    rate: formatDecimal(offer.kgsRate, 4),
                  })}
            </Text>
            <Text size="xs" c="dimmed">
              {t('search.card.foundAt', { date: formatDateTime(offer.foundAt) })}
            </Text>
          </Stack>
        </Fact>
        <Fact label={t('search.card.specialOffer')}>
          {offer.specialOffer === null
            ? null
            : offer.specialOfferUntil === null
              ? offer.specialOffer
              : t('search.card.specialOfferUntil', {
                  code: offer.specialOffer,
                  date: formatDay(offer.specialOfferUntil),
                })}
        </Fact>
        <Fact label={t('search.card.cancel')}>{cancelText(offer, t)}</Fact>
        <Fact label={t('search.card.supplier')}>{offer.supplierName}</Fact>
        <Fact label={t('search.card.receivingParty')}>{offer.receivingParty}</Fact>
        <Fact label={t('search.card.bookable')}>
          {offer.bookable === null
            ? null
            : t(offer.bookable ? 'search.card.bookableYes' : 'search.card.bookableNo')}
        </Fact>
      </SimpleGrid>
      {(offer.hotelAttributes.length > 0 ||
        offer.earlyBooking ||
        offer.instantConfirmation === true) && (
        <Group gap={6}>
          {offer.instantConfirmation === true && (
            <Badge color="green" variant="light">
              {t('search.results.instant')}
            </Badge>
          )}
          {offer.earlyBooking && (
            <Badge color="grape" variant="light">
              {t('search.card.earlyBooking')}
            </Badge>
          )}
          {offer.hotelAttributes.map((name) => (
            <Badge key={name} color="gray" variant="outline">
              {name}
            </Badge>
          ))}
        </Group>
      )}
      {notes.length > 0 && (
        <Stack gap={2}>
          <Text size="xs" c="dimmed">
            {t('search.card.notes')}
          </Text>
          {notes.map((note) => (
            <Text key={note} size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {note}
            </Text>
          ))}
        </Stack>
      )}
      {(offer.hotelUrl !== null || offer.tourUrl !== null) && (
        <Group gap="md">
          {offer.hotelUrl !== null && (
            <SupplierLink href={offer.hotelUrl}>{t('search.card.hotelPage')}</SupplierLink>
          )}
          {offer.tourUrl !== null && (
            <SupplierLink href={offer.tourUrl}>{t('search.card.tourPage')}</SupplierLink>
          )}
        </Group>
      )}
    </Stack>
  );
}

/** The card of the offer `offerId`, read when shown: while it loads, and when it cannot be read. */
export function OfferDetailsView({ offerId }: { offerId: string }) {
  const { t } = useTranslation();
  const details = useOfferDetails(offerId);
  if (details.data !== undefined) return <OfferCard offer={details.data} />;
  if (!details.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  return (
    <Stack align="flex-start">
      <Alert color="red" role="alert">
        {isApiRequestError(details.error, SearchErrorCode.offerNotFound)
          ? t('search.errors.offerNotFound')
          : errorMessage(details.error, t)}
      </Alert>
      <Button onClick={() => void details.refetch()}>{t('errors.retry')}</Button>
    </Stack>
  );
}

/** «Подробнее о туре»: the card of `offerId` in a dialog; none — closed. */
export function OfferDetailsModal({
  offerId,
  onClose,
}: {
  offerId: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      opened={offerId !== undefined}
      onClose={onClose}
      title={t('search.card.title')}
      size="xl"
    >
      {offerId !== undefined && <OfferDetailsView offerId={offerId} />}
    </Modal>
  );
}
```

Создайте `apps/admin/src/conversations/shown-offers.tsx`:

```tsx
import { Alert, Button, Center, Group, Loader, Modal, Paper, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDay } from '../format.js';
import { OfferDetailsView } from '../search/offer-details.js';
import { priceText } from '../search/search-text.js';
import { useShownOffers } from './use-conversations.js';

/** The offers the AI showed, by number, each with «Подробнее»; read when the dialog opens. */
function ShownOffersList({
  conversationId,
  onOpen,
}: {
  conversationId: string;
  onOpen: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  const shown = useShownOffers(conversationId);
  if (shown.data === undefined && !shown.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (shown.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(shown.error, t)}
        </Alert>
        <Button onClick={() => void shown.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  if (shown.data.offers.length === 0) return <Text>{t('conversations.shown.empty')}</Text>;
  return (
    <Stack gap="xs">
      {shown.data.offers.map(({ label, offer }) => (
        <Paper key={offer.id} withBorder p="xs" aria-label={label}>
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Stack gap={0}>
              <Text size="sm" fw={600}>
                {`${label} — ${offer.category === null ? offer.hotel : `${offer.hotel} ${offer.category}`}`}
              </Text>
              <Text size="xs" c="dimmed">
                {t('conversations.shown.line', {
                  resort: offer.resort,
                  date: formatDay(offer.checkIn),
                  nights: offer.nights,
                  price: priceText(offer.price, offer.currency),
                })}
              </Text>
            </Stack>
            <Button size="compact-sm" variant="light" onClick={() => onOpen(offer.id)}>
              {t('conversations.shown.more')}
            </Button>
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}

/**
 * «Предложения клиенту» (stage 4, part 7): the offers the AI showed the customer, under the numbers
 * the customer knows them by, and the card of each («Подробнее о туре»), in one dialog.
 */
export function ShownOffersButton({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [offerId, setOfferId] = useState<string>();
  const close = () => {
    setOpened(false);
    setOfferId(undefined);
  };
  return (
    <>
      <Button variant="default" onClick={() => setOpened(true)}>
        {t('conversations.shown.open')}
      </Button>
      <Modal
        opened={opened}
        onClose={close}
        title={offerId === undefined ? t('conversations.shown.title') : t('search.card.title')}
        size="xl"
      >
        {offerId === undefined ? (
          opened && <ShownOffersList conversationId={conversationId} onOpen={setOfferId} />
        ) : (
          <Stack>
            <Group>
              <Button size="compact-sm" variant="subtle" onClick={() => setOfferId(undefined)}>
                {t('conversations.shown.back')}
              </Button>
            </Group>
            <OfferDetailsView offerId={offerId} />
          </Stack>
        )}
      </Modal>
    </>
  );
}
```

Замените содержимое `apps/admin/src/search/search-results.tsx` целиком на:

```tsx
import {
  type OfferSummary,
  SEARCH_PAGE_SIZE,
  SearchErrorCode,
  type SearchResults,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  Pagination,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime, formatDay, formatDecimal } from '../format.js';
import { OfferDetailsModal } from './offer-details.js';
import { priceText, recheckText, supplierStatusText } from './search-text.js';
import { useRecheckOffer, useSearchOffersPage } from './use-search.js';

/** The text of a failed request of the results: a search or an offer that is gone has its own. */
function resultsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, SearchErrorCode.offerNotFound)) {
    return t('search.errors.offerNotFound');
  }
  if (isApiRequestError(error, SearchErrorCode.searchNotFound)) {
    return t('search.errors.searchNotFound');
  }
  return errorMessage(error, t);
}

/** Places in the hotel and on the flights, and an instant confirmation. */
function PlacesCell({ offer }: { offer: OfferSummary }) {
  const { t } = useTranslation();
  const place = (key: 'hotelPlaces' | 'flightThere' | 'flightBack', value: string) => (
    <Text size="xs">{t(`search.results.${key}`, { value })}</Text>
  );
  return (
    <Stack gap={0}>
      {place('hotelPlaces', t(`search.availability.${offer.hotelAvailability}`))}
      {place('flightThere', t(`search.availability.${offer.flightThere}`))}
      {place('flightBack', t(`search.availability.${offer.flightBack}`))}
      {offer.instantConfirmation === true && (
        <Badge size="xs" color="green" variant="light">
          {t('search.results.instant')}
        </Badge>
      )}
    </Stack>
  );
}

/** «Перепроверить цену» and what it found. Each offer has its own. */
function RecheckCell({ offer }: { offer: OfferSummary }) {
  const { t } = useTranslation();
  const recheck = useRecheckOffer();
  const found = recheck.data === undefined ? undefined : recheckText(recheck.data, t);
  return (
    <Stack gap={4} align="flex-start">
      <Button
        size="xs"
        variant="light"
        loading={recheck.isPending}
        onClick={() => recheck.mutate(offer.id)}
      >
        {t('search.recheck.open')}
      </Button>
      {found && (
        <Text size="xs" c={found.color}>
          {found.text}
        </Text>
      )}
      {recheck.error && (
        <Text size="xs" c="red" role="alert">
          {resultsErrorMessage(recheck.error, t)}
        </Text>
      )}
    </Stack>
  );
}

function OfferRow({
  offer,
  supplierName,
  onOpen,
}: {
  offer: OfferSummary;
  supplierName: string;
  /** «Подробнее»: the card of the tour. */
  onOpen: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        <Text fw={500}>{offer.hotel}</Text>
        <Text size="xs" c="dimmed">
          {offer.category ?? t('search.results.noStars')}
        </Text>
        <Button size="compact-xs" variant="subtle" px={0} onClick={() => onOpen(offer.id)}>
          {t('search.results.more')}
        </Button>
      </Table.Td>
      <Table.Td>{offer.resort}</Table.Td>
      <Table.Td>
        <Text size="sm">{offer.room}</Text>
        <Text size="xs" c="dimmed">
          {offer.meal}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text size="sm">{formatDay(offer.checkIn)}</Text>
        <Text size="xs" c="dimmed">
          {t('search.results.nights', { value: offer.nights })}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text fw={500}>{priceText(offer.price, offer.currency)}</Text>
        <Text size="xs" c="dimmed">
          {offer.priceKgs === null
            ? t('search.results.noKgs')
            : t('search.results.priceKgs', { value: formatDecimal(offer.priceKgs, 0) })}
        </Text>
      </Table.Td>
      <Table.Td>
        <PlacesCell offer={offer} />
      </Table.Td>
      <Table.Td>{supplierName}</Table.Td>
      <Table.Td>
        <RecheckCell offer={offer} />
      </Table.Td>
    </Table.Tr>
  );
}

/**
 * The budget was not applied to every offer (stage 4, part 7): which som rates were missing, and,
 * for an administrator, where they are set.
 */
function BudgetMissingAlert({ currencies }: { currencies: readonly string[] }) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  return (
    <Alert color="orange" title={t('search.results.budgetMissingTitle')}>
      <Stack gap={4}>
        <Text size="sm">
          {t('search.results.budgetMissing', { currencies: currencies.join(', ') })}
        </Text>
        {me.data?.role === 'admin' ? (
          <Anchor component={Link} to="/settings" size="sm">
            {t('search.results.budgetMissingSettings')}
          </Anchor>
        ) : (
          <Text size="sm">{t('search.results.budgetMissingAsk')}</Text>
        )}
      </Stack>
    </Alert>
  );
}

/**
 * The results of a search: whether they may be incomplete and how each supplier answered, whether
 * the budget applied to every offer, then the offers by price, a page at a time (the first came
 * with the search, the others are asked for), each with its recheck and its card.
 */
export function SearchResultsView({ results }: { results: SearchResults }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState<string>();
  const later = useSearchOffersPage(results.searchId, page);
  const pages = Math.max(1, Math.ceil(results.total / SEARCH_PAGE_SIZE));
  const changing = page > 1 && (later.isPending || later.isPlaceholderData);
  const offers = page === 1 ? results.offers : (later.data?.offers ?? []);
  const names = new Map(results.suppliers.map((status) => [status.supplier, status.name]));

  return (
    <Stack>
      {results.partial && (
        <Alert color="yellow" title={t('search.results.partial')}>
          <Stack gap={2}>
            {results.suppliers.map((status) => (
              <Text key={status.supplier} size="sm">
                {supplierStatusText(status, t)}
              </Text>
            ))}
          </Stack>
        </Alert>
      )}
      {!results.partial && (
        <Stack gap={2}>
          {results.suppliers.map((status) => (
            <Text key={status.supplier} size="sm" c="dimmed">
              {supplierStatusText(status, t)}
            </Text>
          ))}
        </Stack>
      )}
      {results.budgetMissingRates !== undefined && results.budgetMissingRates.length > 0 && (
        <BudgetMissingAlert currencies={results.budgetMissingRates} />
      )}
      {results.cached && (
        <Text size="sm" c="dimmed">
          {t('search.results.cached', { date: formatDateTime(results.searchedAt) })}
        </Text>
      )}
      {results.total === 0 ? (
        <Text>{t('search.results.empty')}</Text>
      ) : (
        <>
          <Text fw={500}>{t('search.results.found', { value: results.total })}</Text>
          {later.isError && page > 1 && (
            <Alert color="red" role="alert">
              {resultsErrorMessage(later.error, t)}
            </Alert>
          )}
          {changing ? (
            <Group justify="center" py="xl">
              <Loader aria-label={t('app.loading')} />
            </Group>
          ) : (
            <Table.ScrollContainer minWidth={1100}>
              <Table striped aria-label={t('search.results.title')}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('search.results.hotel')}</Table.Th>
                    <Table.Th>{t('search.results.resort')}</Table.Th>
                    <Table.Th>{t('search.results.room')}</Table.Th>
                    <Table.Th>{t('search.results.dates')}</Table.Th>
                    <Table.Th>{t('search.results.price')}</Table.Th>
                    <Table.Th>{t('search.results.places')}</Table.Th>
                    <Table.Th>{t('search.results.supplier')}</Table.Th>
                    <Table.Th>{t('search.results.recheck')}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {offers.map((offer) => (
                    <OfferRow
                      key={offer.id}
                      offer={offer}
                      supplierName={names.get(offer.supplier) ?? offer.supplier}
                      onOpen={setOpened}
                    />
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          {pages > 1 && (
            <Group justify="center">
              <Pagination total={pages} value={page} onChange={setPage} />
            </Group>
          )}
        </>
      )}
      <OfferDetailsModal offerId={opened} onClose={() => setOpened(undefined)} />
    </Stack>
  );
}
```

Замените содержимое `apps/admin/src/search/search-form-values.ts` целиком на:

```ts
import { type BudgetCurrency, type SearchQuery, SearchQuerySchema } from '@amin/contracts';
import { parseDecimal, TIME_ZONE } from '../format.js';
import type { Messages } from '../i18n/ru.js';

/** What the form holds, as the fields have it: texts and choices. */
export interface SearchFormValues {
  departure: string | null;
  country: string | null;
  resorts: string[];
  /** ISO dates, `YYYY-MM-DD`; empty when cleared. */
  checkInFrom: string;
  checkInTo: string;
  nightsFrom: string;
  nightsTo: string;
  adults: string;
  /** One age per child, as text. */
  childrenAges: string[];
  meals: string[];
  /** The stars chosen, as text (`4`). */
  stars: string[];
  /** Empty: no budget. */
  budget: string;
  budgetCurrency: BudgetCurrency;
}

/** The fields a refusal can point at; each has one message (`search.invalid.*`). */
export type SearchFormField =
  'departure' | 'country' | 'checkIn' | 'nights' | 'adults' | 'children' | 'budget' | 'other';

/** The key of a message under `search.invalid`. */
export type SearchInvalidMessage = keyof Messages['search']['invalid'];

/** The fields refused, each with its message. */
export type SearchFormErrors = Partial<Record<SearchFormField, SearchInvalidMessage>>;

const isoDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today in Bishkek, `days` later: `YYYY-MM-DD`. */
export function bishkekDate(days: number, now = new Date()): string {
  const today = isoDayFormat.format(now);
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** A fresh form: departures from tomorrow for a week, 7 to 10 nights, two adults. */
export function initialSearchForm(now = new Date()): SearchFormValues {
  return {
    departure: null,
    country: null,
    resorts: [],
    checkInFrom: bishkekDate(1, now),
    checkInTo: bishkekDate(7, now),
    nightsFrom: '7',
    nightsTo: '10',
    adults: '2',
    childrenAges: [],
    meals: [],
    stars: [],
    budget: '',
    budgetCurrency: 'USD',
  };
}

/** A whole number as typed; NaN for anything else, so the schema refuses it. */
function integerOf(text: string): number {
  return /^\s*\d+\s*$/.test(text) ? Number(text) : Number.NaN;
}

/** The field of the form an issue of the request points at (`["checkIn", "to"]` → `checkIn`). */
function fieldOf(path: readonly PropertyKey[]): SearchFormField {
  switch (path[0]) {
    case 'departure':
    case 'country':
    case 'checkIn':
    case 'nights':
    case 'adults':
    case 'budget':
      return path[0];
    case 'childrenAges':
      return 'children';
    default:
      return 'other';
  }
}

/**
 * The message key of each refused field (under `search.invalid`), from the issues of the schema or
 * of the server's 400. A first date the server refuses (`too_small`: it has passed; `too_big`: too
 * far ahead) has a message of its own.
 */
export function formErrorsOf(
  issues: readonly { path: readonly PropertyKey[]; code: string }[],
): SearchFormErrors {
  const errors: SearchFormErrors = {};
  for (const issue of issues) {
    const field = fieldOf(issue.path);
    if (errors[field] !== undefined) continue;
    const firstDate = issue.path[0] === 'checkIn' && issue.path[1] === 'from';
    errors[field] =
      firstDate && issue.code === 'too_small'
        ? 'checkInPassed'
        : firstDate && issue.code === 'too_big'
          ? 'checkInTooFar'
          : field;
  }
  return errors;
}

/**
 * The request the form makes, read by the schema the server applies (names trimmed, lists always
 * there); or the fields it refuses. An empty budget is no budget.
 */
export function toSearchQuery(
  values: SearchFormValues,
): { query: SearchQuery } | { errors: SearchFormErrors } {
  const budget = parseDecimal(budgetText(values.budget));
  const parsed = SearchQuerySchema.safeParse({
    departure: values.departure ?? '',
    country: values.country ?? '',
    resorts: values.resorts,
    checkIn: { from: values.checkInFrom, to: values.checkInTo },
    nights: { from: integerOf(values.nightsFrom), to: integerOf(values.nightsTo) },
    adults: integerOf(values.adults),
    childrenAges: values.childrenAges.map(integerOf),
    meals: values.meals,
    stars: values.stars.map(integerOf),
    ...(budget === undefined ? {} : { budget: { max: budget, currency: values.budgetCurrency } }),
  });
  return parsed.success ? { query: parsed.data } : { errors: formErrorsOf(parsed.error.issues) };
}

/**
 * The budget as typed, its thousands apart or not (`130 000`, `1 500 000,50`; stage 4, part 7): a
 * space between digits before a group of three is dropped, anything else is read as it is.
 */
export function budgetText(text: string): string {
  return text.replace(/(?<=\d)[ \u00A0\u202F](?=\d{3}(?!\d))/g, '');
}
```

Замените содержимое `apps/admin/src/search/search-form.tsx` целиком на:

```tsx
import {
  BUDGET_CURRENCIES,
  type BudgetCurrency,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_MEALS,
  SEARCH_MAX_RESORTS,
  type SearchQuery,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  MultiSelect,
  NativeSelect,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import {
  initialSearchForm,
  type SearchFormErrors,
  type SearchFormField,
  type SearchFormValues,
  toSearchQuery,
} from './search-form-values.js';
import { useBudgetCurrencies, useSearchOptions } from './use-search.js';

/** `0` to `n` as the options of a native select. */
const numbers = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, index) => String(from + index));

/**
 * The search form. Its lists come from the catalogs (`GET /api/search/options`): the departure
 * cities and meal groups at once, the countries once a city is chosen, the resorts and the stars
 * once a country is. Choosing another city clears the country and what depends on it. The request
 * is checked with the server's schema before it is sent; `serverErrors` are the fields the server
 * refused all the same (a first date that has passed meanwhile).
 */
export function SearchForm({
  pending,
  serverErrors,
  onSearch,
}: {
  pending: boolean;
  serverErrors: SearchFormErrors;
  onSearch: (query: SearchQuery) => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<SearchFormValues>(() => initialSearchForm());
  const [errors, setErrors] = useState<SearchFormErrors>({});
  const options = useSearchOptions(values.departure, values.country);
  const lists = options.data;
  // The currencies a budget applies in now (stage 4, part 7); every one until they are known.
  const applicable = useBudgetCurrencies().data?.currencies;
  const currencies: readonly BudgetCurrency[] = applicable ?? BUDGET_CURRENCIES;
  // While the lists of a new choice load, the previous ones stay (keepPreviousData): the cities and
  // the meal groups do not depend on the choice, the countries, resorts and stars do — those wait.
  const chosenLists = options.isPlaceholderData ? undefined : lists;
  const shown = { ...serverErrors, ...errors };
  const errorOf = (field: SearchFormField) => {
    const key = shown[field];
    return key === undefined ? undefined : t(`search.invalid.${key}`);
  };

  const set = (change: Partial<SearchFormValues>) => {
    setValues((current) => ({ ...current, ...change }));
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // One search at a time: the button is off while one runs, and Enter in a field must not start
    // a second one either.
    if (pending) return;
    const result = toSearchQuery(values);
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSearch(result.query);
  };

  return (
    <form onSubmit={onSubmit} noValidate aria-label={t('search.title')}>
      <Stack>
        {options.isError && lists === undefined && (
          <Group>
            <Alert color="red" role="alert">
              {errorMessage(options.error, t)}
            </Alert>
            <Button variant="default" onClick={() => void options.refetch()}>
              {t('errors.retry')}
            </Button>
          </Group>
        )}
        {lists?.unavailable != null && (
          <Alert color="yellow">{t(`search.unavailable.${lists.unavailable}`)}</Alert>
        )}
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <Select
            label={t('search.form.departure')}
            data={lists?.departures ?? []}
            value={values.departure}
            onChange={(departure) => set({ departure, country: null, resorts: [], stars: [] })}
            searchable
            required
            error={errorOf('departure')}
          />
          <Select
            label={t('search.form.country')}
            data={values.departure === null ? [] : (chosenLists?.countries ?? [])}
            value={values.country}
            onChange={(country) => set({ country, resorts: [], stars: [] })}
            disabled={values.departure === null}
            searchable
            required
            error={errorOf('country')}
          />
          <MultiSelect
            label={t('search.form.resorts')}
            placeholder={values.resorts.length === 0 ? t('search.form.anyResort') : undefined}
            data={values.country === null ? [] : (chosenLists?.resorts ?? [])}
            value={values.resorts}
            onChange={(resorts) => set({ resorts })}
            maxValues={SEARCH_MAX_RESORTS}
            disabled={values.country === null}
            searchable
          />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <TextInput
            type="date"
            label={t('search.form.checkInFrom')}
            value={values.checkInFrom}
            onChange={(event) => set({ checkInFrom: event.currentTarget.value })}
            error={errorOf('checkIn')}
          />
          <TextInput
            type="date"
            label={t('search.form.checkInTo')}
            value={values.checkInTo}
            onChange={(event) => set({ checkInTo: event.currentTarget.value })}
          />
          <TextInput
            label={t('search.form.nightsFrom')}
            inputMode="numeric"
            value={values.nightsFrom}
            onChange={(event) => set({ nightsFrom: event.currentTarget.value })}
            error={errorOf('nights')}
          />
          <TextInput
            label={t('search.form.nightsTo')}
            inputMode="numeric"
            value={values.nightsTo}
            onChange={(event) => set({ nightsTo: event.currentTarget.value })}
          />
        </SimpleGrid>
        <Group align="flex-start">
          <NativeSelect
            label={t('search.form.adults')}
            data={numbers(1, SEARCH_MAX_ADULTS)}
            value={values.adults}
            onChange={(event) => set({ adults: event.currentTarget.value })}
            error={errorOf('adults')}
          />
          <NativeSelect
            label={t('search.form.children')}
            data={numbers(0, SEARCH_MAX_CHILDREN)}
            value={String(values.childrenAges.length)}
            onChange={(event) => {
              const count = Number(event.currentTarget.value);
              set({
                childrenAges: Array.from(
                  { length: count },
                  (_, index) => values.childrenAges[index] ?? '',
                ),
              });
            }}
            error={errorOf('children')}
          />
          {values.childrenAges.map((age, index) => (
            <NativeSelect
              // A child is its place in the list: the list grows and shrinks only at its end.
              key={index}
              label={t('search.form.childAge', { number: index + 1 })}
              data={[{ value: '', label: '—' }, ...numbers(0, SEARCH_MAX_CHILD_AGE)]}
              value={age}
              onChange={(event) => {
                const childrenAges = [...values.childrenAges];
                childrenAges[index] = event.currentTarget.value;
                set({ childrenAges });
              }}
            />
          ))}
        </Group>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <MultiSelect
            label={t('search.form.meals')}
            placeholder={values.meals.length === 0 ? t('search.form.anyMeal') : undefined}
            data={lists?.meals ?? []}
            value={values.meals}
            onChange={(meals) => set({ meals })}
            maxValues={SEARCH_MAX_MEALS}
            searchable
          />
          <TextInput
            label={t('search.form.budget')}
            inputMode="decimal"
            value={values.budget}
            onChange={(event) => set({ budget: event.currentTarget.value })}
            error={errorOf('budget')}
          />
          <NativeSelect
            label={t('search.form.budgetCurrency')}
            description={
              currencies.length < BUDGET_CURRENCIES.length
                ? t('search.form.budgetCurrencyHint')
                : undefined
            }
            data={[...currencies]}
            value={values.budgetCurrency}
            onChange={(event) => {
              const chosen = event.currentTarget.value;
              set({
                budgetCurrency: currencies.find((currency) => currency === chosen) ?? 'USD',
              });
            }}
          />
        </SimpleGrid>
        {values.country !== null && (chosenLists?.stars.length ?? 0) > 0 && (
          <Checkbox.Group
            label={t('search.form.stars')}
            value={values.stars}
            onChange={(stars) => set({ stars })}
          >
            <Group mt="xs">
              {chosenLists?.stars.map((stars) => (
                <Checkbox
                  key={stars}
                  value={String(stars)}
                  label={t('search.form.star', { value: stars })}
                />
              ))}
            </Group>
          </Checkbox.Group>
        )}
        {shown.other !== undefined && (
          <Text c="red" size="sm">
            {t('search.invalid.other')}
          </Text>
        )}
        <Group>
          <Button type="submit" loading={pending} disabled={pending || lists?.unavailable != null}>
            {t('search.form.submit')}
          </Button>
          {pending && <Text c="dimmed">{t('search.form.searching')}</Text>}
        </Group>
      </Stack>
    </form>
  );
}
```

Замените содержимое `apps/admin/src/pages/lead-page.tsx` целиком на:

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
import { OfferDetailsModal } from '../search/offer-details.js';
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
 * part 5): what the AI took from the customer, the offer as it was found (all of it in «Подробнее
 * о туре», part 7), the way to the conversation, a change of status with a comment, the fields a
 * manager fills, and the history. The customer's number is shown here in full: a lead is where a
 * manager calls back.
 */
export function LeadPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const lead = useLead(id);
  const [card, setCard] = useState<string>();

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
        <Group justify="space-between" align="center">
          <Text size="xs" c="dimmed">
            {t('leads.card.priceNote')}
          </Text>
          <Button variant="light" size="compact-sm" onClick={() => setCard(offer.id)}>
            {t('search.card.title')}
          </Button>
        </Group>
        <OfferDetailsModal offerId={card} onClose={() => setCard(undefined)} />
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
import { ShownOffersButton } from '../conversations/shown-offers.js';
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
 * close it — and the reply; «Обновить» reads it again (stage 3, part 4c); «Предложения клиенту» —
 * what the AI showed the customer, with the card of each tour (stage 4, part 7). Opening it marks
 * it read, and so does every new message of the customer while it is open in a tab in front. It
 * keeps itself up to date (realtime/).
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
            <ShownOffersButton conversationId={current.id} />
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
      // Only som, the dollar and the currencies with a som rate (stage 4, part 7).
      budgetCurrencyHint:
        'Другие валюты — когда администратор задаст их курс сома в «Настройки → Бизнес».',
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
      more: 'Подробнее',
      // A budget the results could not apply: a som rate was missing (stage 4, part 7).
      budgetMissingTitle: 'Бюджет применён не ко всем предложениям',
      budgetMissing:
        'Нет курса сома для: {{currencies}}. Предложения в этих валютах показаны без учёта бюджета и могут быть дороже его.',
      budgetMissingSettings: 'Задать курс: «Настройки → Бизнес»',
      budgetMissingAsk: 'Курс задаёт администратор в «Настройки → Бизнес».',
    },
    // «Подробнее о туре»: everything stored of an offer (stage 4, part 7).
    card: {
      title: 'Подробнее о туре',
      hotel: 'Отель',
      resort: 'Курорт',
      dates: 'Вылет — возвращение',
      nights: 'Ночей',
      nightsValue: '{{nights}}',
      hotelNights: '{{nights}}, в отеле — {{hotel}}',
      room: 'Номер',
      placement: 'Размещение',
      meal: 'Питание',
      party: 'Состав',
      adults: 'Взрослых: {{adults}}',
      adultsChildren: 'Взрослых: {{adults}}, дети: {{ages}}',
      tour: 'Тур',
      program: 'Программа',
      flight: 'Перелёт',
      flightInTour: 'как в названии тура',
      places: 'Места',
      placesValue: 'отель: {{hotel}}, туда: {{there}}, обратно: {{back}}',
      price: 'Цена за всех',
      priceKgs: '≈ {{value}} сом по курсу {{rate}}',
      noKgs: 'в сомах — нет курса',
      foundAt: 'Цена на момент подбора: {{date}}',
      specialOffer: 'СПО',
      specialOfferUntil: '{{code}}, до {{date}}',
      earlyBooking: 'Раннее бронирование',
      cancel: 'Условия отмены у поставщика',
      cancelBefore: 'дата: {{date}}',
      cancelPenalty: 'штраф: {{price}}',
      notes: 'Примечания поставщика',
      roomNote: 'К номеру: {{text}}',
      mealNote: 'К питанию: {{text}}',
      specialOfferNote: 'К СПО: {{text}}',
      note: 'К туру: {{text}}',
      supplier: 'Поставщик',
      receivingParty: 'Принимающая сторона',
      bookable: 'Бронирование',
      bookableYes: 'поставщик принимает бронь',
      bookableNo: 'поставщик бронь не принимает',
      hotelPage: 'Страница отеля у поставщика',
      tourPage: 'Страница тура у поставщика',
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
      ai_failed: 'Ждёт менеджера: AI не смог ответить',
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
      // A message without text or file: a location, a contact, a poll (stage 4, part 7).
      notShown:
        'Сообщение этого вида (геолокация, контакт, опрос) пока не показывается — откройте его в телефоне.',
      reaction: 'Реакция клиента: {{emoji}}',
      // A manager's own message, edited from the panel (WhatsApp lets it within 15 minutes).
      edit: 'Изменить',
      editLabel: 'Новый текст сообщения',
      save: 'Сохранить',
      cancel: 'Отмена',
      // A reply to this very message, quoted in WhatsApp.
      reply: 'Ответить',
    },
    // The offers the AI showed the customer, by their numbers (stage 4, part 7).
    shown: {
      open: 'Предложения клиенту',
      title: 'Предложения, которые AI показал клиенту',
      empty: 'AI ещё не показывал клиенту предложений.',
      line: '{{resort}}, вылет {{date}}, {{nights}} ноч., {{price}}',
      more: 'Подробнее',
      back: '← К списку',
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
        ai_failed:
          'AI не смог ответить, а передать диалог менеджеру не получилось из-за сбоя сервера. Клиент ответа не получил — ответьте сами или верните диалог AI.',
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

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/pages/offer-card.spec.tsx apps/admin/src/pages/search-budget.spec.tsx apps/admin/src/search/search-form-values.spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  24 passed (24)`.

- [ ] **Step 5: Прогнать все проверки, сборку и проверку админки**

Run: `pnpm check && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; `Test Files  260 passed (260)` и `Tests  2812 passed (2812)`; `e2e-smoke.sh`: `e2e exit: 0 4 passed`, `web exit: 0`, `error lines: 0`. В прогоне плана — ложные падения медленной машины: `samo-prices.spec.ts › a large answer` и `search-page.spec.tsx › shows a loader … while another page is read` (тайм-аут 5 с), `2 failed | 2810 passed (2812)`; отдельно оба файла — `Tests  78 passed (78)`, затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/search/offer-details.tsx apps/admin/src/conversations/shown-offers.tsx apps/admin/src/api/search.ts apps/admin/src/search/use-search.ts apps/admin/src/api/conversations.ts apps/admin/src/conversations/use-conversations.ts apps/admin/src/search/search-results.tsx apps/admin/src/search/search-form.tsx apps/admin/src/search/search-form-values.ts apps/admin/src/pages/lead-page.tsx apps/admin/src/pages/conversation-page.tsx apps/admin/src/i18n/ru.ts apps/admin/src/pages/offer-card.spec.tsx apps/admin/src/pages/search-budget.spec.tsx apps/admin/src/search/search-form-values.spec.ts
git commit -m "feat(admin): the card of a tour in the search, a lead and a conversation; a budget that could not apply says so, and only the currencies it applies in" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

---
### Task 8: Документы

Корневой README — разделы «Поиск» (карточка тура, бюджет без курса, валюты бюджета) и «Диалоги» (шапка альбома, `other`, статус сообщения с телефона, галочки, миграция `0028`); карта этапа — строка части 7 в таблице «Части этапа», план части 7 в списке планов и «Переносы из части 7 (план)» с вопросами владельцу; этот план — в папку этапа (копия с числами прогона; исправления проверок вносятся в него вместе с кодом). Оба README велики и меняются на несколько строк, поэтому шаг вносит правки скриптом с точными строками — каждая находит своё место ровно один раз, иначе скрипт останавливается и ничего не пишет.

**Files:**
- Create: `docs/superpowers/plans/2026-10-13-stage-4/07-owner-fixes.md` (этот план, копией)
- Modify: `README.md` (правка скриптом), `docs/superpowers/plans/2026-10-13-stage-4/README.md` (правка скриптом)

**Interfaces:** нет (документы).

- [ ] **Step 1: Обновить документы**

Run:

```bash
node --input-type=module - <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';

/** Each edit: the text found exactly once, and what it becomes. Nothing is written on a miss. */
const edit = (path, edits) => {
  let text = readFileSync(path, 'utf8');
  for (const [from, to] of edits) {
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${path}: ${count} places for «${from.slice(0, 60)}»`);
    text = text.replace(from, () => to);
  }
  return () => writeFileSync(path, text);
};

const writes = [
  edit('README.md', [
    [
      '\n\n## Настройки\n',
      '\n- **Карточка тура и бюджет без курса** (этап 4, часть 7). `GET /api/offers/:id` (менеджерам и администраторам) — всё, что хранится о предложении: краткие поля, поставщик, когда найдено и что поставщик сказал о туре в ответе цен (`offers.raw`: дата возвращения, ночи в отеле, тур — у Kompas в нём перелёт, программа, размещение, СПО и его срок, раннее бронирование, особенности отеля, примечания, условия отмены, принимающая сторона, ссылки на страницы поставщика — только `https://`); поставщику ничего не отправляется, чего он не сказал — `null`. Адаптер SAMO сохраняет эти поля из `SearchTour_PRICES` (без новых методов и без миграции; старые предложения — без них). В админке — «Подробнее» в строке результатов, «Подробнее о туре» в карточке заявки, «Предложения клиенту» в диалоге (`GET /api/conversations/:id/offers`: предложения, которые AI показал клиенту, с номерами `T1`, `T2`, …, последние 50). Описания и фото отеля нет: метод `Hotels_DETAILS` не вызывается. **Бюджет.** Фильтр бюджета пересчитывает цену через сом: цена × курс её валюты ÷ курс валюты бюджета (`business.kgsRates`, сом — 1), до тыйына. Если курса нет у валюты предложения или у валюты бюджета, такие предложения остаются при любой цене — и ответ поиска говорит об этом: `budgetMissingRates` (коды валют без курса; считается при чтении результатов, и из кеша тоже), AI получает то же полем `budget_missing_rates` ответа `search_tours`, админка показывает предупреждение «Бюджет применён не ко всем предложениям» (администратору — со ссылкой на «Настройки»). В списке валют бюджета — `GET /api/search/budget-currencies`: сом, доллар (в нём поставщики называют цены большинства туров) и валюты с заданным курсом. Бюджет можно писать с пробелами между разрядами.\n\n## Настройки\n',
    ],
    [
      '\n\n## AI\n',
      '\n- **Формы сообщений WhatsApp и галочки** (этап 4, часть 7). Шапка альбома (несколько фото сразу: `hasMedia = false`, пустой текст, в `_data` GOWS — `Info.MediaType = collection` или `Message.albumMessage`) — не сообщение: не сохраняется, не прибавляет непрочитанных, не запускает ход AI; сверка её не добавляет, потерянной она не считается. Это единственное чтение `_data` — узкой схемой, которая никогда не отвергает событие. Сообщение без текста и без файла (геолокация, контакт, опрос, событие, неизвестная форма) — `other`, в «Диалогах» — «Сообщение этого вида … пока не показывается — откройте его в телефоне», AI видит `[вложение]`. Сообщение с телефона сохраняется сразу со статусом `delivered`/`read`, если документированное поле `ack` его уже говорит (сверка тоже сохраняет `ack`): квитанция, пришедшая раньше сообщения, иначе пропадала. Миграция данных `0028_message_repair` один раз удалила сохранённые шапки альбомов, сделала `other` остальные пустые тексты и дала сообщениям с телефона, оставшимся `sent`, их сохранённые квитанции. У исходящих в «Диалогах» — галочки: 🕓 в очереди, ✓ отправлено, ✓✓ доставлено, синие ✓✓ прочитано, ⚠ с причиной — не отправлено; слово статуса — в подсказке и `aria-label`. Синие галочки приходят, только если «Отчёты о прочтении» включены и у клиента, и на номере турфирмы.\n\n## AI\n',
    ],
  ]),
  edit('docs/superpowers/plans/2026-10-13-stage-4/README.md', [
    [
      'стоимость хода и время ответа записаны в «Итоги частей» | M, 4–5 задач + время владельца |',
      'стоимость хода и время ответа записаны в «Итоги частей» | M, 4–5 задач + время владельца |\n| 7 | Замечания владельца после живой проверки | WhatsApp: шапка альбома не сохраняется, сообщение без текста и файла — `other`, сообщение с телефона — со статусом из `ack`; миграция данных `0028_message_repair`; галочки у исходящих и заглушка в «Диалогах»; SAMO: доп. поля цены в `offers.raw`; `GET /api/offers/:id` и `GET /api/conversations/:id/offers`, «Подробнее о туре» в поиске, заявке и диалоге; бюджет без курса — `budgetMissingRates` в ответе поиска и `budget_missing_rates` у AI, предупреждение и `GET /api/search/budget-currencies` | 6 | Тесты на каждое изменение; `pnpm check`, `pnpm build && e2e-smoke.sh`, `check-files` — 0 расхождений | L, 8 задач |',
    ],
    [
      'миграция `0027_ai_failed_attention`).',
      'миграция `0027_ai_failed_attention`); часть 7 — `07-owner-fixes.md` (8 задач: замечания владельца 1, 2, 5, 6 после живой проверки; основа — `main` ca72618; миграция данных `0028_message_repair`; замечания 3 и 4 — инструкции и база знаний AI — этап 5).',
    ],
    [
      '\n## 6. Учесть из этапов 1–3\n',
      `
### Переносы из части 7 (план)

Замечания владельца после живой проверки (2026-10-14; диагностика — в задании координатора). Сделаны 1, 2, 5, 6; 3 и 4 (инструкции и база знаний AI) — этап 5, ждут ответа владельца.

**Сделано кодом:** шапка альбома не сохраняется, прочие формы без текста и файла — \`other\` (задача 1); статус сообщения с телефона из \`ack\` (задача 1); разовая правка сохранённого — миграция данных \`0028_message_repair\` (задача 2: 1 шапка альбома удалена (у одного ответа менеджера пропала цитата на неё), 4 пустых текста — \`other\`, 21 сообщение \`sent\` получает квитанцию); галочки и заглушка (задача 3); доп. поля SAMO (задача 4); карточка тура и предложения диалога (задачи 5, 7); бюджет без курса — признак, предупреждение, список валют, проверка конвертации на настоящих числах — ошибки в ней нет (задачи 6, 7).

**Оставлено, с причиной:**

- Описание и фото отеля (\`Hotels_DETAILS\`): сначала живая проверка, отдаёт ли метод Kompas и Crystal Bay нашему ключу; затем кеш в каталоге — миграция. Отдельная часть.
- Автоматический курс НБКР раз в день: внешний запрос и выбор источника — отдельная задача; пока курсы вводит администратор.
- Плитка из фото альбома в «Диалогах» — по слову владельца (сейчас фото идут подряд, как пришли).
- Галочки последнего исходящего в списке «Диалоги» — по желанию владельца.
- AI получает в \`get_offer_details\` прежние поля; дата возвращения, ночи в отеле, СПО, особенности отеля и примечания — пока только менеджеру. Дать их AI — после ответа владельца, что именно клиенту говорить (меняет описание инструмента — кеш промпта сбрасывается один раз).
- Номера \`T…\` в трассировке хода не открывают карточку: что за ними — список «Предложения клиенту» диалога.
- \`budgetMissingRates\` берёт курс валюты бюджета на момент чтения, а цена в сомах результата из кеша — курс на момент поиска: после ввода курса не дольше \`search.cacheMinutes\` (5 мин) старый результат может говорить по-старому.
- Ссылка поставщика не \`https://\` не сохраняется; формы \`externalCancelDate\`/\`externalCancelPenalty\` в образцах Kompas пустые — проверить на живых предложениях (счётным запросом по ключам \`offers.raw\`).
- Форма поиска: если валюта бюджета выбрана до того, как пришёл список применимых валют, и её в списке нет, выбор показывает другую валюту, а в запрос уходит выбранная; результат тогда предупреждает, что бюджет применён не ко всем предложениям. Исправить при следующей правке формы (сбрасывать валюту на \`USD\`, если её нет в списке).
- \`budgetMissingRates\` называет и валюту предложения, курс которой в «Настройки → Бизнес» задать нельзя (не из \`KGS_RATE_CURRENCIES\`); у SAMO все цены в USD — проверить, когда появится поставщик с другой валютой.
- Живая проверка: что \`GET /chats/{id}/messages\` WAHA (GOWS) отдаёт \`_data\` у шапки альбома. Если нет — сверка добавит шапку как \`other\` с заглушкой (и ходом AI). Счётным запросом после первого альбома: событий \`reconcile:\` с пустым \`body\`, \`hasMedia=false\` и без \`_data\`.
- Живая проверка, что \`message.any\` с телефона действительно несёт \`ack\` ≥ 2 (иначе статус по-прежнему придёт только квитанцией).

**Вопросы владельцу:** (1) включены ли «Настройки → Конфиденциальность → Отчёты о прочтении» на номере турфирмы и на телефоне тестового клиента — без них синих галочек не будет (на сервере не пришло ни одной квитанции прочтения наших сообщений); (2) задать ли курсы USD, EUR, KZT, RUB в «Настройки → Бизнес» (сейчас не задан ни один — бюджет в сомах не применяется, теперь об этом предупреждение); нужен ли автокурс НБКР; (3) что ещё нужно в «полной информации» тура: рейсы и время, трансфер, страховка, фото и описание отеля — в ответе цен SAMO этого нет; (4) показывать ли AI новые поля карточки клиенту.

## 6. Учесть из этапов 1–3
`,
    ],
  ]),
];
for (const write of writes) write();
console.log('docs updated');
JS
```

Expected: `docs updated`.

Скопируйте этот план в `docs/superpowers/plans/2026-10-13-stage-4/07-owner-fixes.md`.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  260 passed (260)` и `Tests  2812 passed (2812)` (документы тестов не меняют). В прогоне плана — то же ложное падение `samo-prices.spec.ts › a large answer` (`1 failed | 2811 passed (2812)`); отдельно — проходит, затем `pnpm build` — код 0.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/plans/2026-10-13-stage-4/README.md docs/superpowers/plans/2026-10-13-stage-4/07-owner-fixes.md
git commit -m "docs(stage-4): part 7 plan, the owner's fixes in the README, the carry-overs and the questions" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
