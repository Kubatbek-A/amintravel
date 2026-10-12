# Этап 3, часть 7. Сквозная проверка на сервере — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Закрыть переносы частей 4–6, которые не зависят от живых форм событий, и затем на сервере, с владельцем, пройти сквозную проверку этапа 3 на личном номере — вместе с отложенной задачей 7 части 4 (шаги 2–9 `04-waha-live-check.md`; если координатор выполнил их с владельцем 2026-10-12 — задача 8 ссылается на их итоги). Код: пульс WebSocket читает сессию один раз на токен (m2 итоговой проверки части 6); вкладка, получившая 4429, подключается снова через наибольший интервал, а не никогда (m3); ожидание порядка за раньше записанным сообщением — нарастающая пауза, а не каждые 2 с (m4); `listed` в «Диалогах» — по правилу самого списка (`ContactAllowList`), а не его копии (m7 проверки плана части 6); чат аккаунта с самим собой не хранится и при чтении события, и в сверке, если владелец внесёт свой номер в список (перенос части 4); пустая сторона сообщения (`""`) читается одинаково при приёме и при чтении события (итоговая проверка части 4); ряд перезапусков, начатый сбоями отправки или тишиной, не сбрасывается падением сессии между ними, если падение случилось не позже часа после перезапуска ряда (`RESTART_ROW_MS`; перенос части 5, «Итоги»). Затем — документы и живая проверка (задача 8, без кода): сценарии спецификации (раздел 14 «Каналы» и «Режимы диалога»), ответ менеджера из админки, WebSocket через Caddy (101, 1001 при выкладке, Safari и `wss:`), формы событий GOWS, память и время приёма, `LISTEN/NOTIFY`, отброшенное на настоящем потоке личной переписки.

**Architecture:** Web: `RealtimeServer.check` (`apps/api/src/realtime/realtime-server.ts`) — одно `findActive` на токен за пульс (карта обещаний на время одного пульса). Админка: `connectRealtime` (`apps/admin/src/realtime/realtime-connection.ts`) — 4429 больше не «навсегда», а повтор через `RECONNECT_LONGEST_MS` со случайным добавком. Отправка: `orderWait(waitedMs)` (`message-sender.ts`) — 2 с, затем половина прождённого с момента записи сообщения, не больше 15 с. Список номеров: `ContactAllowList.listedContacts(channel, Map<ключ, идентификаторы>)` — то же правило, что `listedNumbers`, список читается один раз; `ConversationsReader` берёт `listed` оттуда (вместо `SettingsService`). WhatsApp: `isSelfChat(sides, contact)` (`waha-ids.ts`) — своё сообщение, у которого `from` (у GOWS — сам аккаунт) называет того же клиента, что и чат, по номеру или LID; `WahaEventReader.#customerOf(event, sides, selfChat)` (только для `message.any`) и `WhatsAppReconciler.#ofChat` его применяют; схема стороны сообщения в `waha-events.ts` принимает `""`. Сторож: `ChannelWatch.record` — перезапуск `session` внутри незавершённого ряда `send_failures`/`silence` сохраняет причину ряда, если падение случилось не позже часа после перезапуска ряда (`RESTART_ROW_MS`). Миграций нет, новых переменных окружения и зависимостей нет.

**Tech Stack:** то же, что в частях 1–6 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, pg-boss 12, Vitest 5, `ws` 8.22, React 19, Mantine 9, TanStack Query 5).

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 8 «Каналы» («Сторож канала», «Сверка», «Порядок на каждый ответ»), 9 «Админка» («WebSocket»), 11 «Сбои», 12 «Безопасность», 14 «Тестирование» («Каналы»: подпись, дубль входящего, сообщение с телефона, существующий контакт, повторы отправки, потеря сессии; «Режимы диалога»: все переходы `ai` ↔ `human`»; «Перед запуском»: push-уведомления на телефоне). Общий план этапа: `docs/superpowers/plans/2026-10-09-stage-3/README.md` — решения владельца 1–4, раздел 4 (часть 7; «Переносы из частей 4, 5, 6»), раздел 6 (решение о хранилище WAHA), раздел 7 («Приём за миллисекунды», «WebSocket», «WAHA и память»), раздел 9 (итоги частей 4 и 6). Живая проверка — продолжение `04-waha-live-check.md`, задача 7.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом, по `main` c641167 (`docs/superpowers/PROCESS.md`): файл, который план заменяет целиком, — это файл `main` c641167 с правками плана; код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к чистой копии `main` c641167 задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках кода плана, команды — как написаны); строки `Tests`, `Test Files` и описания падений ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, после задачи 7 — `pnpm build` и `bash scripts/e2e-smoke.sh` без замечаний. Отступления прогона — только поправки форматирования текста плана, поведение не менялось: (1) в задаче 2 строка `for (const code of [...])` теста `realtime-connection.spec.ts` была разбита вручную, а Prettier держит её одной строкой (100 символов) — текст плана исправлен после шага «тесты падают», файл записан из плана заново; (2) в задаче 5 импорт из `waha-ids.js` и сигнатура `#customerOf` в `waha-events.ts` были разбиты вручную — Prettier держит каждую одной строкой; первый `pnpm check` задачи 5 остановился на `format:check` (типы и линтер прошли), текст плана исправлен, файл записан из плана заново, после этого `pnpm check` — код 0. Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи (`pnpm vitest run <файлы>`), весь набор — в `pnpm check` каждой задачи. До части — `Tests  2284 passed (2284)` и `Test Files  173 passed (173)`, последняя миграция `0018_change_notifications`; шаг 1 задачи 1 проверяет, что заменяемые целиком файлы — те же. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему. Ни один шаг задач 1–7 не обращается к настоящему WAHA, WhatsApp или серверу: тесты используют подставной клиент WAHA, тестовый канал и свои номера; ключи — выдуманные строки.

**Решения части 7** (общий план задаёт направление; подробности выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | восемь задач: пульс WebSocket; 4429 в админке; ожидание порядка; `listed` в одном месте; свой чат и пустая сторона; ряд перезапусков; документы; живая проверка на сервере (координатор с владельцем, без кода). Исполнителям — пачки 1–3, 4–6, 7 | — |
| Пульс | одно `findActive` на токен сессии за пульс; ошибка чтения — одна строка журнала на токен, соединения остаются до следующего пульса (как раньше) | `realtime-server.ts` |
| 4429 | не «конец навсегда»: вкладка подключается снова через 30 с (+ до 1 с случайно), шапка — «Нет связи…»; 4401 и 4403 — по-прежнему навсегда | `realtime-connection.ts` |
| Ожидание порядка | 2 с, затем половина времени, прождённого с записи сообщения, не больше 15 с; темп диалога позже — до него, как раньше. Окно 2 часа (`ORDER_WINDOW_MS`) не меняется | `message-sender.ts` |
| `listed` | правило «номер из списка среди идентификаторов `phone`» — только в `ContactAllowList`; «Диалоги» читают все идентификаторы WhatsApp клиентов страницы и спрашивают `listedContacts` (список читается один раз на страницу) | `contact-allow-list.ts`, `conversations-reader.ts` |
| `LATERAL` в списках | **не меняется** (перенос в этап 6): на тестовом номере единицы диалогов — замер ничего не покажет; решать по `EXPLAIN (ANALYZE, BUFFERS)` на рабочих объёмах | README этапа, «Переносы из части 7» |
| Свой чат | приём отбрасывает его по `me` (`own-chat`, часть 4); чтение события и сверка, не знающие `me`, узнают его по своему сообщению, у которого `from` называет самого клиента чата (номер или его LID); ничего из него не хранится (статусы, правки и удаления к несохранённому ничего не меняют; их `from` у GOWS проверяется в задаче 8). Свой номер в настройке не запрещается | `waha-ids.ts`, `waha-events.ts`, `whatsapp-reconcile.ts` |
| Пустая сторона | `""` в `from`/`to` — как `null` и при чтении события (приём так уже читал); раньше такое событие уходило в «Ошибки» формой, которую шлюз не читает | `waha-events.ts` |
| Ряд перезапусков | перезапуск по падению сессии внутри незавершённого ряда «сбои отправки» или «тишина» сохраняет причину ряда, если падение случилось не позже часа после перезапуска ряда (`RESTART_ROW_MS`); ряд сбрасывает только принятое каналом сообщение (или событие разрешённого чата), даже если сессия между ними падала; оповещение «перезапуск» называет причину ряда | `channel-watch.ts` |
| Ключ сессии WAHA, удаление записи форм, выкладка `waha` (`healthcheck`, `cap_drop`, `read_only`, `mem_limit`), постраничная сверка, `outcomeUnknown` | **не в коде этой части**: зависят от наблюдений живой проверки — отдельный план после задачи 8 («Переносы из части 7») | README этапа |
| Журнал WAHA | живая проверка его не читает и не считает строки (`grep` по журналу запуска WAHA запрещён: пароли и идентификаторы чатов) | задача 8 |

**Вопросы владельцу** (выполнение идёт с указанным значением по умолчанию; задачи 1–7 от ответов не зависят):

1. Живая проверка (задача 8) — когда у вас будет 1–1,5 часа: личный телефон в сети, тестовый телефон с номером из списка, компьютер с админкой (Chrome) и, если есть, iPhone или Mac с Safari. По умолчанию: после выкладки части 7, в удобное вам время; без вашего «да» задача 8 не начинается.
2. Сценарий «потеря сессии» — кнопка «Перезапустить» в разделе «Каналы» один раз (сессия WAHA перезапускается на ~10–30 с; QR не нужен, номер не отвязывается). По умолчанию: да. «Отвязать номер» в проверке не нажимается никогда.
3. Повтор отправки с тем же идентификатором WhatsApp (проверить, не придёт ли тестовому номеру дубль) нарочно не вызывается: это лишняя отправка с личного номера. По умолчанию: нет — правило «исход неизвестен → не отправлять снова» остаётся строгим; наблюдаем только повторы, которые случатся сами.
4. Если вы внесёте свой номер в «Разрешённые номера», платформа по-прежнему не хранит ваш чат с самим собой («Избранное») — ни при приёме, ни при сверке. Запрещать свой номер в настройке не будем. По умолчанию: так.
5. Журнал контейнера WAHA при проверке не читается совсем (в нём пароли запуска и, возможно, идентификаторы чатов) — значит, не проверяется, пишет ли WAHA туда номера. По умолчанию: так; если хотите проверку — отдельной командой, которую вы запускаете сами.

**Сколько тестов проходит после каждой задачи.** До части — `Tests  2284 passed (2284)` и `Test Files  173 passed (173)` (`main` c641167). Числа — из прогона плана:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | 2285 и 174 |
| 2 | 2287 и 175 |
| 3 | 2289 и 176 |
| 4 | 2290 и 176 |
| 5 | 2295 и 176 |
| 6 | 2297 и 176 |
| 7 | 2297 и 176 |

**Часть готова, когда** задачи 1–7 закоммичены, `pnpm check` из корня завершается с кодом 0, а `pnpm build && bash scripts/e2e-smoke.sh` — без замечаний; после слияния, CI и выкладки координатор с владельцем выполняет задачу 8 и записывает итоги в общий план этапа.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1), этапа 2, частей 1–6 этапа 3 действуют полностью. К ним добавляются:

1. **Ничего нового не хранится и не открывается.** Части 7 не добавляют путей записи, маршрутов, миграций, настроек и переменных окружения; каждое изменение кода либо сужает (свой чат), либо реже опрашивает (пульс, порядок, 4429), либо держит правило в одном месте (`listed`), либо строже ограничивает перезапуски.
2. **Ни номера, ни чата, ни текста** — в журнале, в текстах ошибок и в выводе команд живой проверки: команды задачи 8 печатают только числа, виды, состояния и маски. `.env`, `/opt/amin/.env` и `connections.md` не читаются; журнал контейнера WAHA не читается и не фильтруется `grep`.
3. **Тесты не трогают ни WAHA, ни WhatsApp, ни сеть наружу:** подставной клиент WAHA, тестовый канал, свои номера (`9963…`, `9968…` со случайным хвостом); каждый файл убирает за собой.
4. **Живая проверка не меняет данных**, кроме включения и выключения записи форм, сообщений, которые владелец и тестовый номер пишут сами, ответов менеджера из админки и действий «Взять себе» / «Вернуть AI» / «Закрыть» / «Перезапустить» по сценарию, и 205 проверочных доставок шага 9 задачи 8 (выдуманная группа и неверная подпись — отбрасываются до записи, только считаются). «Отвязать номер» и сканирование QR — никогда.

## Review Focus

1. **Свой чат и пустая сторона.** Тесты: Task 5 (`keeps nothing of the account's chat with itself, should the owner list their own number`, `adds nothing of the account's chat with itself from what WAHA lists`, `reads an empty side as none, as the webhook does: the chat its id names`, `is no customer's message, no other contact, and none without a side`).
2. **Ряд перезапусков.** Тест: Task 6 (`keeps the count of a send-failures restart through a fall of the session after it`); прежние тесты потолка (`stops restarting a session that three restarts did not bring back, until it works again`) не меняются.
3. **Пульс и 4429.** Тесты: Task 1 (`reads each session once, however many tabs it has open`), Task 2 (`tries again after the longest wait when the server had too many tabs of the manager`).
4. **`listed`.** Тест: Task 4 (`tells which of several contacts are on the list, by the same rule, reading it once`); тесты «Диалогов» части 6 (`conversations-api.int-spec.ts`) — без изменений.
5. **Живая проверка** (Task 8): каждая команда печатает только числа и виды; журнал WAHA не читается; QR и «Отвязать» — никогда.

---


### Task 1: Пульс WebSocket — одно чтение сессии на токен

Итоговая проверка части 6, m2: раз в 30 с `RealtimeServer.check` читал сессию (`findActive`, запрос к базе) для каждого соединения — у менеджера с десятью вкладками десять одинаковых запросов. Теперь — один на токен.

**Files:**
- Modify: `apps/api/src/realtime/realtime-server.ts` (весь файл: `SessionReading`, `check` — карта чтений на пульс)
- Test: `apps/api/test/realtime-heartbeat.int-spec.ts`

**Interfaces:**
- Consumes (часть 6): `RealtimeServer.check()`, `RealtimeServer.size`, `SessionsService.findActive(token)`; `signIn`, `createTestApp` (тесты).
- Produces: ничего нового наружу; поведение `check` — одно `findActive` на токен.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в `main` c641167: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
146e6b9a87cfe1721325e1c9ace3569d99b34049 README.md
b2b522af6fdc34a30500e47d977207e51efec451 apps/admin/src/realtime/realtime-connection.ts
a5b009205c941b87eefbf7787cb9a1df032b83cc apps/api/src/channels/channel-watch.ts
cfe9535eda9b2ab2c1255253fe6f11f4774ac62f apps/api/src/channels/message-sender.ts
27f4e29836e4e2b856c9e0bc07f67f25346c76f6 apps/api/src/channels/whatsapp/waha-events.ts
a38d7e7f5ed095d47cc07bedc5b9f11480f4f97e apps/api/src/channels/whatsapp/waha-ids.spec.ts
98e72f703da369b37c2e764d923410578f40c02d apps/api/src/channels/whatsapp/waha-ids.ts
9e621f59858892e26b8e338c8d08526153047a42 apps/api/src/channels/whatsapp/whatsapp-reconcile.ts
d6e72592ad64459dcb128ea0b31516806633fef8 apps/api/src/conversations/contact-allow-list.spec.ts
8b416830b39e139d22a544bcad801d25692e2ebd apps/api/src/conversations/contact-allow-list.ts
a3504a1449d7f0b58193aa76d238c5a96f6c14da apps/api/src/conversations/conversations-reader.ts
435227c3c094d8849c2a63d6bb44d36b721ac557 apps/api/src/realtime/realtime-server.ts
c8f79d1f219d40cbd248a37478c3c0735183b8c7 apps/api/test/waha-gows-forms.int-spec.ts
30b3ab12cc1ea8da52c3f2897d0c4b5a3fc6f4a4 apps/api/test/whatsapp-watchdog.int-spec.ts
d0b8da15b3bc7923e36bd1255e93470e55763259 docs/superpowers/plans/2026-10-09-stage-3/README.md
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 7 в названных файлах нужно перенести на их действующий текст вручную (они перечислены в «Files» каждой задачи).

- [ ] **Step 2: Написать падающий тест**

Создайте `apps/api/test/realtime-heartbeat.int-spec.ts`:

```ts
import type { AddressInfo } from 'node:net';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { SessionsService } from '../src/auth/sessions.service.js';
import { RealtimeServer } from '../src/realtime/realtime-server.js';
import { signIn } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** The heartbeat of the panel's WebSocket (stage 3, part 7; m2 of the review of part 6). */
describe('the heartbeat of the live updates', () => {
  let app: NestFastifyApplication;
  let base: string;
  let origin: string;
  const open: WebSocket[] = [];

  /** Opens a tab of the session the cookie presents. */
  const connect = (cookie: string) =>
    new Promise<WebSocket>((resolve, reject) => {
      const socket = new WebSocket(`${base}/api/events`, { headers: { cookie, origin } });
      open.push(socket);
      socket.on('open', () => resolve(socket));
      socket.on('error', reject);
    });

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `ws://127.0.0.1:${port}`;
    origin = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const socket of open.splice(0)) socket.terminate();
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(0));
  });

  afterAll(async () => {
    await app.close();
  });

  it('reads each session once, however many tabs it has open', async () => {
    const staff = await signIn(app, { role: 'manager' });
    const admin = await signIn(app, { role: 'admin' });
    for (const cookie of [staff.cookie, staff.cookie, staff.cookie, admin.cookie]) {
      await connect(cookie);
    }
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(4));
    const findActive = vi.spyOn(app.get(SessionsService), 'findActive');

    await app.get(RealtimeServer).check();

    expect(findActive).toHaveBeenCalledTimes(2);
    expect(app.get(RealtimeServer).size).toBe(4);
  });
});
```

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/test/realtime-heartbeat.int-spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  1 failed (1)`: `reads each session once, however many tabs it has open` — `AssertionError: expected "findActive" to be called 2 times, but got 4 times` (четыре вкладки двух сессий — четыре чтения).

- [ ] **Step 4: Написать реализацию**

Замените содержимое `apps/api/src/realtime/realtime-server.ts` целиком на:

```ts
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  type ManagerRole,
  REALTIME_PATH,
  RealtimeCloseCode,
  type RealtimeEvent,
} from '@amin/contracts';
import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { fastifyCookie } from '@fastify/cookie';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { WebSocket, WebSocketServer } from 'ws';
import { SESSION_COOKIE } from '../auth/session-cookie.js';
import { SessionsService } from '../auth/sessions.service.js';
import { ChangeListener } from './change-listener.js';
import { comesFromSite } from './request-origin.js';

/** How often each connection is pinged and its session read again. */
export const HEARTBEAT_MS = 30_000;
/** The tabs one manager may have open at once. */
export const MAX_CONNECTIONS_PER_MANAGER = 10;
/** The most a client may send in one message: nothing is read, a close frame fits. */
const MAX_PAYLOAD_BYTES = 1_024;
/** A client that falls this far behind in reading is dropped, not buffered for. */
const MAX_BUFFERED_BYTES = 1_048_576;
/** How long the shutdown waits for clients to answer the close, before it cuts them. */
const CLOSE_WAIT_MS = 1_000;

/**
 * Who receives each kind of event. Every signed-in manager may see the conversations and the
 * alerts of the channels (stage 3, part 6; part 5: the alerts are everyone's): a kind for one role
 * only (a lead of stage 5, say) is listed here with that role.
 */
const AUDIENCE: Record<RealtimeEvent['type'], readonly ManagerRole[]> = {
  'conversation.updated': ['manager', 'admin'],
  'message.created': ['manager', 'admin'],
  'message.updated': ['manager', 'admin'],
  'message.status': ['manager', 'admin'],
  'channel.status': ['manager', 'admin'],
  resync: ['manager', 'admin'],
};

/** A connection and whose it is. */
interface Connection {
  managerId: string;
  role: ManagerRole;
  /** The session token of the cookie it was opened with: its session is read again. */
  token: string;
  /** It answered the last ping. */
  alive: boolean;
}

/** A session as one heartbeat read it; `unknown` — it could not be read (the database is away). */
type SessionReading = { active: Awaited<ReturnType<SessionsService['findActive']>> } | 'unknown';

/**
 * The WebSocket of the admin panel (spec, section 9 «WebSocket»; stage 3, part 6) at REALTIME_PATH
 * of the web role's own HTTP server: the changes the database announces (ChangeListener), passed
 * on to every open tab as they come. The upgrade is refused unless it comes from a page of this
 * site (`Origin`, as SameOriginGuard checks it) with the cookie of an active session whose manager
 * need not change the password first; at most MAX_CONNECTIONS_PER_MANAGER per manager. Every
 * HEARTBEAT_MS each connection is pinged (one that did not answer the last ping is dropped) and its
 * session is read again, once for all the tabs of one session: a session signed out, expired or
 * switched off closes it (4401), and a role changed since applies to what it receives. Nothing a
 * client sends is read: a message closes the connection. Events carry ids only; a panel reads the
 * rows through the API.
 */
@Injectable()
export class RealtimeServer implements OnApplicationBootstrap, BeforeApplicationShutdown {
  readonly #server = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
  });
  readonly #connections = new Map<WebSocket, Connection>();
  #heartbeat: NodeJS.Timeout | undefined;
  #unsubscribe: (() => void) | undefined;
  #http: Server | undefined;
  #closing = false;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly sessions: SessionsService,
    private readonly changes: ChangeListener,
    @InjectPinoLogger(RealtimeServer.name) private readonly logger: PinoLogger,
  ) {}

  onApplicationBootstrap(): void {
    this.#http = this.adapterHost.httpAdapter.getHttpServer() as Server;
    this.#http.on('upgrade', this.#onUpgrade);
    this.#unsubscribe = this.changes.subscribe((event) => this.#broadcast(event));
    this.#heartbeat = setInterval(() => void this.check(), HEARTBEAT_MS);
    this.#heartbeat.unref();
  }

  /** Every tab is told the server goes away (1001) — it connects to the next one — then cut. */
  async beforeApplicationShutdown(): Promise<void> {
    this.#closing = true;
    clearInterval(this.#heartbeat);
    this.#unsubscribe?.();
    this.#http?.off('upgrade', this.#onUpgrade);
    const open = [...this.#connections.keys()];
    for (const socket of open) socket.close(1001, 'server shutting down');
    const deadline = Date.now() + CLOSE_WAIT_MS;
    while (open.some((socket) => socket.readyState !== WebSocket.CLOSED) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    for (const socket of open) socket.terminate();
    this.#server.close();
  }

  /** How many connections are open now. */
  get size(): number {
    return this.#connections.size;
  }

  /**
   * The heartbeat: drops a connection that did not answer the last ping, pings the others, and
   * reads every session again — once for all the tabs of one session (a manager may have ten).
   * Called every HEARTBEAT_MS; a test calls it at once.
   */
  async check(): Promise<void> {
    const readings = new Map<string, Promise<SessionReading>>();
    const readingOf = (token: string): Promise<SessionReading> => {
      let reading = readings.get(token);
      if (reading === undefined) {
        reading = this.sessions.findActive(token).then(
          (active): SessionReading => ({ active }),
          (error: unknown): SessionReading => {
            // The database is away: the connections stay until the next check can tell.
            this.logger.warn({ err: error }, 'realtime session not checked');
            return 'unknown';
          },
        );
        readings.set(token, reading);
      }
      return reading;
    };
    await Promise.all(
      [...this.#connections].map(async ([socket, connection]) => {
        if (!connection.alive) {
          socket.terminate();
          return;
        }
        connection.alive = false;
        socket.ping();
        const reading = await readingOf(connection.token);
        if (reading === 'unknown') return;
        const { active } = reading;
        if (active === undefined) {
          socket.close(RealtimeCloseCode.sessionEnded, 'session ended');
        } else if (active.manager.mustChangePassword) {
          socket.close(RealtimeCloseCode.passwordChangeRequired, 'password change required');
        } else {
          connection.role = active.manager.role;
        }
      }),
    );
  }

  readonly #onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    socket.on('error', () => socket.destroy());
    void this.#upgrade(request, socket, head).catch((error: unknown) => {
      this.logger.warn({ err: error }, 'realtime connection not opened');
      refuse(socket, 503, 'Service Unavailable');
    });
  };

  async #upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    if (request.url?.split('?')[0] !== REALTIME_PATH) return refuse(socket, 404, 'Not Found');
    if (this.#closing) return refuse(socket, 503, 'Service Unavailable');
    if (!comesFromSite(request)) return refuse(socket, 403, 'Forbidden');
    const token = fastifyCookie.parse(request.headers.cookie ?? '')[SESSION_COOKIE];
    if (token === undefined || token === '') return refuse(socket, 401, 'Unauthorized');
    const active = await this.sessions.findActive(token);
    if (active === undefined) return refuse(socket, 401, 'Unauthorized');
    if (active.manager.mustChangePassword) return refuse(socket, 403, 'Forbidden');
    const open = [...this.#connections.values()].filter(
      (connection) => connection.managerId === active.manager.id,
    ).length;
    if (open >= MAX_CONNECTIONS_PER_MANAGER) return refuse(socket, 429, 'Too Many Requests');
    if (socket.destroyed || this.#closing) return;
    this.#server.handleUpgrade(request, socket, head, (ws) => {
      const opened = [...this.#connections.values()].filter(
        (connection) => connection.managerId === active.manager.id,
      ).length;
      if (opened >= MAX_CONNECTIONS_PER_MANAGER) {
        ws.close(RealtimeCloseCode.tooManyConnections, 'too many tabs');
        return;
      }
      const connection: Connection = {
        managerId: active.manager.id,
        role: active.manager.role,
        token,
        alive: true,
      };
      this.#connections.set(ws, connection);
      ws.on('pong', () => {
        connection.alive = true;
      });
      ws.on('message', () => ws.close(1003, 'nothing is read'));
      ws.on('error', () => ws.terminate());
      ws.on('close', () => this.#connections.delete(ws));
      this.logger.debug({ managerId: connection.managerId }, 'realtime connection opened');
    });
  }

  #broadcast(event: RealtimeEvent): void {
    const audience = AUDIENCE[event.type];
    const data = JSON.stringify(event);
    for (const [socket, connection] of this.#connections) {
      if (socket.readyState !== WebSocket.OPEN || !audience.includes(connection.role)) continue;
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
        socket.terminate();
        continue;
      }
      socket.send(data);
    }
  }
}

/** Answers an upgrade with a plain HTTP refusal and closes the connection. */
function refuse(socket: Duplex, status: number, text: string): void {
  if (socket.destroyed) return;
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
```

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `pnpm vitest run apps/api/test/realtime-heartbeat.int-spec.ts apps/api/test/realtime.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  9 passed (9)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  174 passed (174)` и `Tests  2285 passed (2285)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/realtime/realtime-server.ts apps/api/test/realtime-heartbeat.int-spec.ts
git commit -m "fix(realtime): the heartbeat reads a session once, however many tabs it has open" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 2: Вкладка сверх предела подключается снова, редко

Итоговая проверка части 6, m3: одиннадцатая вкладка менеджера, которую сервер закрыл кодом 4429 (больше 10 вкладок), считала это концом навсегда и больше не подключалась, даже когда другая вкладка закрывалась. Теперь 4429 — повтор через наибольший интервал (30 с и до 1 с случайно); 4401 и 4403 — по-прежнему навсегда.

**Files:**
- Modify: `apps/admin/src/realtime/realtime-connection.ts` (весь файл: `FINAL` без 4429, ветка `tooManyConnections`)
- Test: `apps/admin/src/realtime/realtime-connection.spec.ts`

**Interfaces:**
- Consumes (часть 6): `connectRealtime(handlers)`, `RECONNECT_FIRST_MS`, `RECONNECT_LONGEST_MS`, `RealtimeCloseCode`.
- Produces: ничего нового; после 4429 — `onStatus('offline')`, без `onEnded`, новое соединение через `RECONNECT_LONGEST_MS` + до `RECONNECT_FIRST_MS`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/admin/src/realtime/realtime-connection.spec.ts`:

```ts
import { RealtimeCloseCode } from '@amin/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  connectRealtime,
  RECONNECT_FIRST_MS,
  RECONNECT_LONGEST_MS,
} from './realtime-connection.js';

/** A WebSocket the test drives: it opens and drops when told. */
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

  open(): void {
    this.onopen?.(new Event('open'));
  }

  drop(code: number): void {
    this.onclose?.({ code } as CloseEvent);
  }
}

const handlers = () => ({
  onEvent: vi.fn(),
  onOpen: vi.fn(),
  onStatus: vi.fn(),
  onEnded: vi.fn(),
  onRetrying: vi.fn(),
});

/** How a tab connects again after the server closed its WebSocket (stage 3, part 7; m3). */
describe('the connection of the live updates', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('tries again after the longest wait when the server had too many tabs of the manager', () => {
    const on = handlers();
    const close = connectRealtime(on);
    FakeSocket.instances[0]!.open();

    FakeSocket.instances[0]!.drop(RealtimeCloseCode.tooManyConnections);

    expect(on.onEnded).not.toHaveBeenCalled();
    expect(on.onStatus).toHaveBeenLastCalledWith('offline');
    vi.advanceTimersByTime(RECONNECT_LONGEST_MS - 1);
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(RECONNECT_FIRST_MS);
    expect(FakeSocket.instances).toHaveLength(2);
    close();
  });

  it('does not connect again once the session ended or a password must be changed', () => {
    for (const code of [RealtimeCloseCode.sessionEnded, RealtimeCloseCode.passwordChangeRequired]) {
      FakeSocket.instances = [];
      const on = handlers();
      const close = connectRealtime(on);

      FakeSocket.instances[0]!.drop(code);
      vi.advanceTimersByTime(10 * RECONNECT_LONGEST_MS);

      expect(FakeSocket.instances).toHaveLength(1);
      expect(on.onEnded).toHaveBeenCalledWith(code);
      close();
    }
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/admin/src/realtime/realtime-connection.spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  1 failed | 1 passed (2)`: `tries again after the longest wait when the server had too many tabs of the manager` — `AssertionError: expected "vi.fn()" to not be called at all, but actually been called 1 times` (4429 сейчас — конец навсегда, `onEnded`). Второй тест проходит и до изменения: он охраняет 4401 и 4403.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/admin/src/realtime/realtime-connection.ts` целиком на:

```ts
import {
  REALTIME_PATH,
  RealtimeCloseCode,
  type RealtimeEvent,
  RealtimeEventSchema,
} from '@amin/contracts';

/** The first wait before connecting again; it doubles up to the longest. */
export const RECONNECT_FIRST_MS = 1_000;
export const RECONNECT_LONGEST_MS = 30_000;

/** `open` — updates come; `offline` — the connection is lost and is being opened again. */
export type RealtimeStatus = 'connecting' | 'open' | 'offline';

/**
 * Codes after which the server will not take the connection again as it is: the session ended, a
 * password to change. Too many tabs (4429) is not one: a tab closed meanwhile frees a place.
 */
const FINAL: readonly number[] = [
  RealtimeCloseCode.sessionEnded,
  RealtimeCloseCode.passwordChangeRequired,
];

export interface RealtimeHandlers {
  onEvent: (event: RealtimeEvent) => void;
  /** The connection opened; `again` — it was open before and was lost meanwhile. */
  onOpen: (again: boolean) => void;
  onStatus: (status: RealtimeStatus) => void;
  /** The server closed it for good (the session ended, a password to change). */
  onEnded: (code: number) => void;
  /** Three attempts in a row ended before the connection opened (a refusal shows as 1006). */
  onRetrying?: () => void;
}

/**
 * The WebSocket of the panel (`/api/events`, the panel's own origin: the session cookie goes with
 * it). A connection lost is opened again — after 1 s, then twice as long each time, 30 s at most;
 * one the server ended for good is not; one refused for too many tabs of the manager (4429) is
 * opened again after the longest wait. What comes is checked (RealtimeEventSchema): anything else
 * is ignored. Returns the function that closes it for good.
 */
export function connectRealtime(handlers: RealtimeHandlers): () => void {
  const url = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${REALTIME_PATH}`;
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let opened = false;
  let stopped = false;

  const open = () => {
    if (stopped) return;
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      if (socket !== current) return;
      failures = 0;
      handlers.onStatus('open');
      handlers.onOpen(opened);
      opened = true;
    };
    current.onmessage = (message: MessageEvent) => {
      if (socket !== current || typeof message.data !== 'string') return;
      let data: unknown;
      try {
        data = JSON.parse(message.data);
      } catch {
        return;
      }
      const parsed = RealtimeEventSchema.safeParse(data);
      if (parsed.success) handlers.onEvent(parsed.data);
    };
    current.onclose = (event: CloseEvent) => {
      if (socket !== current || stopped) return;
      socket = undefined;
      handlers.onStatus('offline');
      if (FINAL.includes(event.code)) {
        handlers.onEnded(event.code);
        return;
      }
      if (event.code === RealtimeCloseCode.tooManyConnections) {
        // Too many tabs of the manager: this one asks again, rarely, until another one closes.
        retry = setTimeout(
          open,
          RECONNECT_LONGEST_MS + Math.floor(Math.random() * RECONNECT_FIRST_MS),
        );
        return;
      }
      const wait =
        Math.min(RECONNECT_LONGEST_MS, RECONNECT_FIRST_MS * 2 ** failures) +
        Math.floor(Math.random() * RECONNECT_FIRST_MS);
      failures += 1;
      // Refused before it opened again and again (the session ended meanwhile: HTTP 401, which a
      // browser shows only as 1006): the panel asks who is signed in.
      if (failures === 3) handlers.onRetrying?.();
      retry = setTimeout(open, wait);
    };
  };

  open();
  return () => {
    stopped = true;
    clearTimeout(retry);
    const current = socket;
    socket = undefined;
    current?.close(1000);
  };
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/admin/src/realtime`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  9 passed (9)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  175 passed (175)` и `Tests  2287 passed (2287)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/admin/src/realtime/realtime-connection.ts apps/admin/src/realtime/realtime-connection.spec.ts
git commit -m "fix(admin): a tab over the limit of tabs connects again after the longest wait" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 3: Ожидание порядка — нарастающая пауза

Итоговая проверка части 6, m4: сообщение, за которым в диалоге стоит раньше записанное исходящее, ещё не начатое (например, его задача потерялась), смотрело снова каждые 2 с — до 2 часов (`ORDER_WINDOW_MS`), то есть до 3 600 задач. Теперь пауза растёт: 2 с, затем половина времени, прождённого с записи сообщения, не больше 15 с. Два ответа менеджера подряд по-прежнему уходят с паузой в 2 с.

**Files:**
- Modify: `apps/api/src/channels/message-sender.ts` (весь файл: `ORDER_WAIT_LONGEST_MS`, `orderWait`, `createdAt` в захвате)
- Test: `apps/api/src/channels/message-sender-order.spec.ts`; без изменений проходит `apps/api/test/message-sender-pace.int-spec.ts` (`sends the replies of a conversation in the order they were written`)

**Interfaces:**
- Consumes (часть 6): `ORDER_WAIT_MS`, захват `MessageSender.#claim`.
- Produces: `ORDER_WAIT_LONGEST_MS` (15 с), `orderWait(waitedMs): number`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/channels/message-sender-order.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ORDER_WAIT_LONGEST_MS, ORDER_WAIT_MS, orderWait } from './message-sender.js';

/** How often a reply looks again for an earlier one of its conversation (stage 3, part 7; m4). */
describe('the wait for the order of a conversation', () => {
  it('looks again in 2 s while a reply has waited little', () => {
    expect(orderWait(0)).toBe(ORDER_WAIT_MS);
    expect(orderWait(3_000)).toBe(ORDER_WAIT_MS);
    expect(ORDER_WAIT_MS).toBe(2_000);
  });

  it('looks again less often the longer it waited, and at least every 15 s', () => {
    expect(orderWait(10_000)).toBe(5_000);
    expect(orderWait(20_000)).toBe(10_000);
    expect(orderWait(2 * 60 * 60_000)).toBe(ORDER_WAIT_LONGEST_MS);
    expect(ORDER_WAIT_LONGEST_MS).toBe(15_000);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/channels/message-sender-order.spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  2 failed (2)`: оба теста — `TypeError: orderWait is not a function`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/message-sender.ts` целиком на:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import { MESSAGE_ERROR_MAX_LENGTH } from '../conversations/message-changes.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { conversations, customerIdentities, messages } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  type ChannelGateway,
  ChannelSendError,
  type OutgoingMessage,
} from './channel-gateway.js';
import { type HoldReason, holdOf, restrictChannel } from './channel-watch.js';
import { nextSendAt, paceLockName, type SendPace, typingTime } from './send-pace.js';

/**
 * The longest the calls to the channel of one job take, together (a new id, typing, a send): within
 * the worker's 20 s to stop (stage 2, part 5). A slower call is tried again by the job's next
 * attempt.
 */
export const CHANNEL_CALL_TIMEOUT_MS = 10_000;

/**
 * How long one attempt holds the message while it sends it (`sending_until`): longer than the
 * attempt can take (CHANNEL_CALL_TIMEOUT_MS, then one write), as long as pg-boss lets a job run
 * before it retries it (`expireInSeconds` of message.send). No other attempt sends the message
 * before this time.
 */
export const SEND_LEASE_MS = 60_000;

/** A pause shorter than this is not worth a job of its own: the attempt goes on at once. */
const WAIT_TOLERANCE_MS = 1_000;

/** Why a message whose attempt ended without a word is not sent again (stored, shown). */
export const UNKNOWN_OUTCOME =
  'an attempt to send it ended without an answer; it is not sent again';

/** Why a message the channel's library failed to send (not a refusal it explains) is stored as failed. */
export const CHANNEL_NOT_TAKEN = 'the channel did not take the message';

/** Why a message to a contact taken off the allow-list is not sent (stored, shown). */
export const NOT_LISTED = 'the contact is not on the allow-list';

/**
 * The pace message.send keeps: the settings of the «WhatsApp» group, read for each message
 * (paceOfSettings, stage 3 part 6), or a fixed one (the tests).
 */
export const PACE_OF_SENDING = Symbol('PACE_OF_SENDING');
export type PaceSource = SendPace | (() => Promise<SendPace>);

/**
 * How long a message waits for an earlier one of its conversation that is still to go: the
 * messages of a conversation go one by one, in the order they were written (a manager who sends two
 * replies in a row; part 5 «Переносы»: held messages given back at once). The first wait.
 */
export const ORDER_WAIT_MS = 2_000;
/** The longest wait between two looks for an earlier message that does not go. */
export const ORDER_WAIT_LONGEST_MS = 15_000;

/**
 * How long a message that waited `waitedMs` since it was written waits before it looks again for
 * an earlier one of its conversation: ORDER_WAIT_MS at first, then half as long as it has waited so
 * far, ORDER_WAIT_LONGEST_MS at most — behind an earlier message whose job was lost (it holds the
 * others back for ORDER_WINDOW_MS) a few looks a minute, not one every 2 s (part 6, m4).
 */
export function orderWait(waitedMs: number): number {
  return Math.min(ORDER_WAIT_LONGEST_MS, Math.max(ORDER_WAIT_MS, Math.floor(waitedMs / 2)));
}
/**
 * An earlier message still to go counts only this long after it was written: one that hangs longer
 * (its job lost) holds back nothing — the conversation is not stuck for ever behind it.
 */
const ORDER_WINDOW_MS = 2 * 60 * 60_000;
/**
 * A reply cancelled while the customer sees "typing…" (a manager took the conversation): its job
 * that comes at the end of the typing stops it, if it comes within this time.
 */
const ABANDON_WITHIN_MS = 60_000;

/** What the claim decided: type, send, wait, hold for the channel, or nothing (the reason is logged). */
type Claim =
  | { type: OutgoingMessage }
  | { send: OutgoingMessage; typeFirst: boolean }
  | {
      skip: 'not-queued' | 'cancelled' | 'refused' | 'missing' | 'unknown-outcome';
      /** The customer saw "typing…" for it: the channel stops showing it. */
      abandon?: boolean;
    }
  | { deferred: Date }
  | { held: HoldReason };

/**
 * `message.send` (spec, section 8 «Общее» and «Порядок на каждый ответ»): sends one outgoing message
 * through its channel, once, as a person would — the chat read and "typing…" first, the reply after
 * a pause that grows with its length.
 *
 * 1. The channel's id of the message comes first and is stored before anything is sent
 *    (`external_id`): every attempt sends the same id, and the channel's echo of our own message
 *    finds it stored — a repeat, not a message a manager wrote from the phone.
 * 2. The claim, one short transaction: the conversation's row is locked first, then the message's
 *    — the order of ConversationModes and of a message from the phone. Only a message still
 *    `queued` goes on; an AI reply to a conversation a manager took is cancelled; a contact whose
 *    numbers are all off the allow-list (read as stored now) gets nothing (`failed`), and the
 *    channel gets only the listed numbers.
 * 3. Typing: the first claim waits for an earlier message of the conversation still to go (the
 *    order of writing; less often the longer it waits, orderWait), keeps the pace (SendPace, read
 *    from the settings: a later job if needed) —
 *    under a lock of the channel's pace, so two workers count each other's messages — marks the
 *    message typed until a moment (`typing_until`; it counts for the pace from now on) and puts the
 *    job of the send in the queue for that moment; then the channel shows "typing…". The worker
 *    never sleeps: a pause is the start time of a job. A reply cancelled meanwhile (a manager took
 *    the conversation) has its typing stopped by that job (ChannelGateway.abandon).
 * 4. The send: the claim takes a lease (`sending_until`) — no other attempt sends the message
 *    until it ends, so two attempts that overlap (a job retried while it still runs, a second
 *    worker) send it once — and puts a guard job in the queue for when it ends. Outside the
 *    transaction the message is read once more (a manager who took the conversation a moment ago
 *    cancelled it), then sent, then `sent`. An attempt that ended without a word (the worker
 *    killed, the database gone between the send and the record) leaves its lease behind: the next
 *    claim — the retry, or the guard — fails the message instead of sending it a second time.
 *
 * A message the channel cannot take now is held, not failed (stage 3, part 5; spec, section 11):
 * while its session does not work as the watchdog last saw it, or while WhatsApp restricts messages
 * to new contacts and this one goes to a new contact (also when a send runs into errors 463 and 475:
 * the restriction is recorded for the channel). A held message keeps its status `queued` and has no
 * job; the watchdog gives it back (ChannelWatch.releaseHeld) once the channel can take it.
 *
 * A failure the channel calls lasting fails the message and goes to «Ошибки» at once; any other is
 * retried, and the last attempt fails the message (spec: up to five retries). The reason stored
 * and shown is the channel's sentence, never the customer's number or the text.
 */
@Injectable()
export class MessageSender {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    private readonly allowList: ContactAllowList,
    private readonly queue: QueueService,
    @Inject(PACE_OF_SENDING) private readonly pace: PaceSource,
    @InjectPinoLogger(MessageSender.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /**
   * `lastAttempt`: no retry follows a failure of this one. `guard`: the job the end of a lease
   * left in the queue — it never sends, it only fails a message whose attempt ended without a word.
   */
  async send(messageId: string, lastAttempt: boolean, guard = false): Promise<void> {
    const [message] = await this.db
      .select({
        channel: messages.channel,
        status: messages.status,
        externalId: messages.externalId,
        typingUntil: messages.typingUntil,
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.direction, 'out')));
    if (message === undefined) {
      this.logger.warn({ messageId }, 'message not sent: no such outgoing message');
      return;
    }
    const gateway = this.#gateways.get(message.channel);
    if (message.status !== 'queued') {
      // A reply cancelled while the customer saw "typing…": this job came at the end of the typing.
      if (!guard && gateway !== undefined && message.status === 'cancelled') {
        const typed = message.typingUntil;
        if (typed !== null && Date.now() - typed.getTime() < ABANDON_WITHIN_MS) {
          await this.#abandon(messageId, gateway);
        }
      }
      return;
    }
    if (guard) {
      await this.#checkLease(messageId);
      return;
    }
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${message.channel} has no gateway`));
    }
    // Read before the claim, not inside its transaction: the settings come from the cache.
    const pace = typeof this.pace === 'function' ? await this.pace() : this.pace;
    const deadline = AbortSignal.timeout(CHANNEL_CALL_TIMEOUT_MS);
    if (message.externalId === null) {
      try {
        await this.#giveId(messageId, gateway, deadline);
      } catch (error) {
        if (lastAttempt) await this.#fail(messageId, 'the channel gave no id for the message');
        throw error;
      }
    }

    const claim = await withoutCustomerData('claim a message', () =>
      withTransaction(this.pool, (tx) => this.#claim(tx, messageId, pace)),
    );
    if ('skip' in claim) {
      // An unknown outcome is a failure the manager must see: it is logged as `#fail` logs one.
      const log = claim.skip === 'unknown-outcome' ? 'warn' : 'info';
      this.logger[log]({ messageId, outcome: claim.skip }, 'message not sent');
      if (claim.abandon === true) await this.#abandon(messageId, gateway);
      return;
    }
    if ('deferred' in claim) {
      this.logger.info({ messageId, until: claim.deferred.toISOString() }, 'message deferred');
      return;
    }
    if ('held' in claim) {
      this.logger.info({ messageId, reason: claim.held }, 'message held');
      return;
    }
    if ('type' in claim) {
      await this.#prepare(gateway, claim.type, deadline);
      this.logger.info({ messageId }, 'message typing');
      return;
    }
    if (claim.typeFirst) await this.#prepare(gateway, claim.send, deadline);
    if (!(await this.#stillToSend(messageId))) {
      await this.#release(messageId);
      this.logger.info({ messageId, outcome: 'cancelled' }, 'message not sent');
      await this.#abandon(messageId, gateway);
      return;
    }
    try {
      await gateway.send(claim.send, deadline);
    } catch (error) {
      if (error instanceof ChannelSendError && error.restriction !== undefined) {
        // WhatsApp refused it for now, not for good: held until the restriction ends.
        // The restriction first: a watchdog run between the two never finds the message free to go.
        await restrictChannel(this.db, message.channel, error.restriction);
        await this.#hold(messageId);
        this.logger.warn({ messageId, reason: error.restriction }, 'message held');
        return;
      }
      if (error instanceof ChannelSendError && error.outcomeUnknown) {
        // Sent or not, nobody knows: never sent a second time blindly (owner question 1).
        await this.#fail(messageId, UNKNOWN_OUTCOME);
        throw new TerminalJobError(error);
      }
      const lasting = error instanceof ChannelSendError && !error.retryable;
      if (lasting || lastAttempt) {
        await this.#fail(
          messageId,
          error instanceof ChannelSendError ? error.message : CHANNEL_NOT_TAKEN,
        );
      } else {
        // The channel did not take it: the next attempt may send it at once.
        await this.#release(messageId).catch(() => undefined);
      }
      if (lasting) throw new TerminalJobError(error);
      // The error of the channel's library may repeat the chat or the text it was given.
      throw error instanceof ChannelSendError
        ? error
        : new ChannelCallError('send the message', error);
    }
    await withoutCustomerData('record a sent message', () =>
      this.db
        .update(messages)
        .set({ status: 'sent', error: null, sendingUntil: null })
        .where(and(eq(messages.id, messageId), inArray(messages.status, ['queued', 'cancelled']))),
    );
    this.logger.info({ messageId }, 'message sent');
  }

  /** Asks the channel for the message's id and stores it, unless another attempt stored one. */
  async #giveId(messageId: string, gateway: ChannelGateway, signal: AbortSignal): Promise<void> {
    let externalId: string;
    try {
      externalId = await gateway.newMessageId(signal);
    } catch (error) {
      // The error of the channel's library may repeat what it was asked about.
      throw new ChannelCallError('get an id for the message', error);
    }
    await withoutCustomerData('store the id of a message', () =>
      this.db
        .update(messages)
        .set({ externalId })
        .where(and(eq(messages.id, messageId), isNull(messages.externalId))),
    );
  }

  async #claim(tx: Tx, messageId: string, pace: SendPace): Promise<Claim> {
    const [owner] = await tx
      .select({ conversationId: messages.conversationId })
      .from(messages)
      .where(eq(messages.id, messageId));
    if (owner === undefined) return { skip: 'missing' };
    // The conversation first, then the message: the order of every other writer of both.
    const [conversation] = await tx
      .select({
        mode: conversations.mode,
        customerId: conversations.customerId,
        channel: conversations.channel,
      })
      .from(conversations)
      .where(eq(conversations.id, owner.conversationId))
      .for('update');
    const [message] = await tx
      .select({
        status: messages.status,
        author: messages.author,
        externalId: messages.externalId,
        text: messages.text,
        typingUntil: messages.typingUntil,
        sendingUntil: messages.sendingUntil,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .for('update');
    if (conversation === undefined || message === undefined) return { skip: 'missing' };
    if (message.status !== 'queued' || message.externalId === null) return { skip: 'not-queued' };
    if (message.author === 'ai' && conversation.mode === 'human') {
      await tx
        .update(messages)
        .set({ status: 'cancelled', sendingUntil: null, heldAt: null })
        .where(eq(messages.id, messageId));
      return {
        skip: 'cancelled',
        abandon:
          message.typingUntil !== null &&
          Date.now() - message.typingUntil.getTime() < ABANDON_WITHIN_MS,
      };
    }
    const identities = await tx
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.customerId, conversation.customerId),
          eq(customerIdentities.channel, conversation.channel),
        ),
      );
    // Through this transaction: not a second connection of the pool while this one is held.
    const numbers = await this.allowList.listedNumbers(conversation.channel, identities, tx);
    if (numbers.length === 0) {
      await tx
        .update(messages)
        .set({
          status: 'failed',
          error: NOT_LISTED,
          sendingUntil: null,
        })
        .where(eq(messages.id, messageId));
      return { skip: 'refused' };
    }
    const now = new Date();
    if (message.sendingUntil === null) {
      // The channel cannot take it now: it waits, without a job, for the watchdog to give it back.
      const held = await holdOf(tx, conversation.channel, owner.conversationId, now);
      if (held !== null) {
        await tx.update(messages).set({ heldAt: now }).where(eq(messages.id, messageId));
        return { held };
      }
    }
    if (message.sendingUntil !== null) {
      if (message.sendingUntil.getTime() > now.getTime()) {
        // Another attempt is sending it: this one looks again once that one's lease is over.
        return this.#deferTo(tx, messageId, new Date(message.sendingUntil.getTime() + 1_000));
      }
      // An attempt took the lease and never said how it ended: the channel may have the message.
      await tx
        .update(messages)
        .set({ status: 'failed', error: UNKNOWN_OUTCOME, sendingUntil: null })
        .where(eq(messages.id, messageId));
      return { skip: 'unknown-outcome' };
    }
    const outgoing: OutgoingMessage = {
      messageId,
      externalId: message.externalId,
      numbers,
      text: message.text ?? '',
    };
    let typeFirst = false;
    if (message.typingUntil === null) {
      // The messages of a conversation go in the order they were written: an earlier one still to
      // go (not typed yet, not held for the channel) goes first.
      const [earlier] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, owner.conversationId),
            eq(messages.direction, 'out'),
            eq(messages.status, 'queued'),
            isNull(messages.typingUntil),
            isNull(messages.heldAt),
            gt(messages.createdAt, new Date(now.getTime() - ORDER_WINDOW_MS)),
            sql`(${messages.createdAt}, ${messages.id}) < (SELECT m.created_at, m.id FROM messages m WHERE m.id = ${messageId}::uuid)`,
          ),
        )
        .limit(1);
      if (earlier !== undefined) {
        // It cannot go before the pace lets the conversation's next message go either: one look
        // then, not one every 2 s meanwhile (a reply over the hourly limit waits long).
        const paceAt = await nextSendAt(tx, owner.conversationId, pace, now);
        const wait = orderWait(now.getTime() - message.createdAt.getTime());
        const at = Math.max(now.getTime() + wait, paceAt?.getTime() ?? 0);
        return this.#deferTo(tx, messageId, new Date(at));
      }
      // One claim of the channel reads and takes the pace at a time, whichever worker runs it:
      // otherwise two would both find the minute free and go out together.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${paceLockName(conversation.channel)}, 0))`,
      );
      const paced = new Date();
      const deferred = await nextSendAt(tx, owner.conversationId, pace, paced);
      if (deferred !== null) return this.#deferTo(tx, messageId, deferred);
      const typing = typingTime(outgoing.text, pace);
      const until = new Date(paced.getTime() + typing);
      // From now on the message counts for the pace, at the time it will go.
      await tx
        .update(messages)
        .set({ typingUntil: until, occurredAt: until })
        .where(eq(messages.id, messageId));
      if (typing > WAIT_TOLERANCE_MS) {
        await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: until });
        return { type: outgoing };
      }
      typeFirst = typing > 0;
    } else if (message.typingUntil.getTime() - now.getTime() > WAIT_TOLERANCE_MS) {
      // A job that came before the typing is over (a retry, the guard): it waits for its time.
      return this.#deferTo(tx, messageId, message.typingUntil);
    }
    const leaseEnd = new Date(now.getTime() + SEND_LEASE_MS);
    // The time of the message is when it goes out: the conversation shows it there, and the pace
    // counts it from then.
    await tx
      .update(messages)
      .set({ sendingUntil: leaseEnd, occurredAt: now })
      .where(eq(messages.id, messageId));
    await tx
      .update(conversations)
      .set({ lastMessageAt: sql`greatest(${conversations.lastMessageAt}, ${now})` })
      .where(eq(conversations.id, owner.conversationId));
    // The guard: once the lease is over it finds the message `sent`, or tells an attempt that
    // ended without a word — also after the last attempt, when no retry would come.
    await this.queue.enqueue(
      messageSendQueue,
      { messageId, guard: true },
      { tx, startAfter: new Date(leaseEnd.getTime() + 5_000) },
    );
    return { send: outgoing, typeFirst };
  }

  async #deferTo(tx: Tx, messageId: string, at: Date): Promise<Claim> {
    await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: at });
    return { deferred: at };
  }

  /** "Typing…" for the customer: a failure is logged without its text, and sending goes on. */
  async #prepare(
    gateway: ChannelGateway,
    message: OutgoingMessage,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      await gateway.prepare(message, signal);
    } catch (error) {
      this.logger.warn(
        { messageId: message.messageId, reason: describeError(error) },
        'message typing not shown',
      );
    }
  }

  /**
   * Whether the message is still to be sent right before it goes: a manager who took the
   * conversation after the claim cancelled it. Read without locks, a moment before the call.
   */
  async #stillToSend(messageId: string): Promise<boolean> {
    const [row] = await withoutCustomerData('read a message', () =>
      this.db.select({ status: messages.status }).from(messages).where(eq(messages.id, messageId)),
    );
    return row?.status === 'queued';
  }

  /**
   * The guard's whole work: a message still `queued` whose lease is over was taken by an attempt
   * that never said how it ended, so it is failed, not sent. A guard never sends — a guard job
   * that found a message the failed attempt gave back would otherwise send it with retries of its
   * own, each leaving a guard of its own.
   */
  async #checkLease(messageId: string): Promise<void> {
    const failed = await withoutCustomerData('check the lease of a message', () =>
      this.db
        .update(messages)
        .set({ status: 'failed', error: UNKNOWN_OUTCOME, sendingUntil: null })
        .where(
          and(
            eq(messages.id, messageId),
            eq(messages.status, 'queued'),
            lt(messages.sendingUntil, sql`now()`),
          ),
        )
        .returning({ id: messages.id }),
    );
    if (failed.length > 0) {
      this.logger.warn({ messageId, reason: UNKNOWN_OUTCOME }, 'message failed');
    }
  }

  /**
   * Stops the "typing…" the customer sees for a reply that will not go (stage 3, part 6): the
   * conversation was taken by a manager while it was typed. Only to the contact's listed numbers,
   * as stored now — none, nothing is called. A courtesy: a failure is logged, nothing more.
   */
  async #abandon(messageId: string, gateway: ChannelGateway): Promise<void> {
    if (gateway.abandon === undefined) return;
    try {
      const [owner] = await this.db
        .select({
          conversationId: conversations.id,
          customerId: conversations.customerId,
          channel: conversations.channel,
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(eq(messages.id, messageId));
      if (owner === undefined) return;
      // Another reply of the conversation is typed or sent now: its "typing…" stays.
      const [busy] = await this.db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, owner.conversationId),
            eq(messages.direction, 'out'),
            eq(messages.status, 'queued'),
            sql`${messages.typingUntil} is not null and ${messages.id} <> ${messageId}::uuid`,
          ),
        )
        .limit(1);
      if (busy !== undefined) return;
      const identities = await this.db
        .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, owner.customerId),
            eq(customerIdentities.channel, owner.channel),
          ),
        );
      const numbers = await this.allowList.listedNumbers(owner.channel, identities);
      if (numbers.length === 0) return;
      await gateway.abandon({ messageId, numbers }, AbortSignal.timeout(CHANNEL_CALL_TIMEOUT_MS));
      this.logger.info({ messageId }, 'message typing stopped');
    } catch (error) {
      this.logger.warn({ messageId, reason: describeError(error) }, 'message typing not stopped');
    }
  }

  /** Holds the message for the channel, giving its lease back: it was not taken. */
  async #hold(messageId: string): Promise<void> {
    await withoutCustomerData('hold a message', () =>
      this.db
        .update(messages)
        .set({ heldAt: sql`now()`, sendingUntil: null })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
  }

  /** Gives the lease back: the message was not handed to the channel. */
  async #release(messageId: string): Promise<void> {
    await withoutCustomerData('release a message', () =>
      this.db.update(messages).set({ sendingUntil: null }).where(eq(messages.id, messageId)),
    );
  }

  async #fail(messageId: string, reason: string): Promise<void> {
    await withoutCustomerData('record a failed message', () =>
      this.db
        .update(messages)
        .set({
          status: 'failed',
          error: reason.slice(0, MESSAGE_ERROR_MAX_LENGTH),
          sendingUntil: null,
        })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
    this.logger.warn({ messageId, reason }, 'message failed');
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/channels/message-sender-order.spec.ts apps/api/test/message-sender-pace.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  10 passed (10)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  176 passed (176)` и `Tests  2289 passed (2289)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/message-sender.ts apps/api/src/channels/message-sender-order.spec.ts
git commit -m "fix(channels): a reply behind an earlier one that does not go looks again less often" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 4: `listed` — по правилу самого списка

Проверка плана части 6, m7: «Диалоги» решали, в списке ли номер клиента, своей копией правила `ContactAllowList.listedNumbers` (идентификаторы `phone`, номер в списке). Изменение правила (например, LID) пришлось бы делать в двух местах. Теперь правило — только в `ContactAllowList`: новый `listedContacts` проверяет сразу клиентов всей страницы, читая список один раз.

**Files:**
- Modify: `apps/api/src/conversations/contact-allow-list.ts` (весь файл: `listedContacts`, `#list`, `listedIn`), `apps/api/src/conversations/conversations-reader.ts` (весь файл: `ContactAllowList` вместо `SettingsService`, `listed` из `listedContacts`)
- Test: `apps/api/src/conversations/contact-allow-list.spec.ts` (весь файл: новый тест); без изменений проходит `apps/api/test/conversations-api.int-spec.ts`

**Interfaces:**
- Consumes (части 1, 6): `ContactAllowList`, `ContactIdentity`, `SettingsService.current(key, executor?)`, `ConversationsReader.#views`.
- Produces: `ContactAllowList.listedContacts<K>(channel, contacts: ReadonlyMap<K, readonly ContactIdentity[]>, executor?): Promise<Set<K>>`; `ConversationsReader` получает `ContactAllowList` (из `ConversationsModule`, уже импортирован `ConversationsAdminModule`).

- [ ] **Step 1: Написать падающий тест**

Замените содержимое `apps/api/src/conversations/contact-allow-list.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import type { StoredSetting } from '../settings/settings-store.js';
import { SettingsService } from '../settings/settings.service.js';
import { ContactAllowList, type ContactIdentity } from './contact-allow-list.js';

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

  it('fails rather than admit when the settings cannot be read', async () => {
    const allowList = allowListOver(() => Promise.reject(new Error('database down')));

    await expect(
      allowList.admits('whatsapp', [{ kind: 'phone', externalId: LISTED }]),
    ).rejects.toThrow('database down');
  });

  it('reads the list stored now for every check: a number taken off it is refused at once', async () => {
    let numbers: string[] = [LISTED];
    const allowList = allowListOver(() =>
      Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]),
    );
    const contact = [{ kind: 'phone', externalId: LISTED }] as const;
    expect(await allowList.admits('whatsapp', contact)).toBe(true);

    numbers = [];

    expect(await allowList.admits('whatsapp', contact)).toBe(false);
  });

  it('names only the listed numbers of a contact, once each, never a LID', async () => {
    const allowList = listing([LISTED, '77012345678']);

    expect(
      await allowList.listedNumbers('whatsapp', [
        { kind: 'phone', externalId: '996555000002' },
        { kind: 'lid', externalId: LISTED },
        { kind: 'phone', externalId: '77012345678' },
        { kind: 'phone', externalId: '77012345678' },
      ]),
    ).toEqual(['77012345678']);
  });

  it('tells which of several contacts are on the list, by the same rule, reading it once', async () => {
    let reads = 0;
    const allowList = allowListOver(() => {
      reads += 1;
      return Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [LISTED] }]);
    });

    const listed = await allowList.listedContacts(
      'whatsapp',
      new Map<string, ContactIdentity[]>([
        ['by number', [{ kind: 'phone', externalId: LISTED }]],
        ['by a LID alone', [{ kind: 'lid', externalId: LISTED }]],
        ['not listed', [{ kind: 'phone', externalId: '996555000002' }]],
        ['nothing known', []],
      ]),
    );

    expect([...listed]).toEqual(['by number']);
    expect(reads).toBe(1);
  });

  it('admits nobody when the stored list does not pass its schema', async () => {
    expect(
      await listing(['+996555000001']).admits('whatsapp', [{ kind: 'phone', externalId: LISTED }]),
    ).toBe(false);
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/src/conversations/contact-allow-list.spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  1 failed | 8 passed (9)`: `tells which of several contacts are on the list, by the same rule, reading it once` — `TypeError: allowList.listedContacts is not a function`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/conversations/contact-allow-list.ts` целиком на:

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
 * Which contacts the platform deals with at all (stage 3 plan, section 3: the owner's own WhatsApp
 * number is connected for testing). WhatsApp: a contact one of whose identities is a number of the
 * setting `whatsapp.allowedNumbers`; a LID alone is not enough — the channel resolves the LIDs of
 * the listed numbers itself and names both. An empty list admits nobody.
 *
 * The list is the one stored now (SettingsService.current), read for every check: a number taken
 * off it gets nothing more from the next check on, in every process (stage 3, part 3; before, the
 * cache let it through for up to a minute). A database that cannot be read is an error, never the
 * list read before: the caller writes and sends nothing, and its job is retried. A caller inside a
 * transaction passes it (`executor`): the list is read through it, not through a second connection
 * of the pool (SettingsService.current).
 */
@Injectable()
export class ContactAllowList {
  constructor(private readonly settings: SettingsService) {}

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    return (await this.listedNumbers(channel, identities, executor)).length > 0;
  }

  /**
   * The numbers of the contact that are on the list, in the order given: the only ones a message
   * may be sent to (a customer may have another number, not listed). None: the contact is refused.
   */
  async listedNumbers(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<string[]> {
    return listedIn(identities, await this.#list(channel, executor));
  }

  /**
   * Which of several contacts are on the list, by the rule of listedNumbers, the list read once:
   * the keys of `contacts` (the ids of customers, say) with a listed number. The «Диалоги» section
   * tells by it whether a reply can go to a conversation (stage 3, part 7: one rule, one place).
   */
  async listedContacts<K>(
    channel: Channel,
    contacts: ReadonlyMap<K, readonly ContactIdentity[]>,
    executor?: Db | Tx,
  ): Promise<Set<K>> {
    const list = await this.#list(channel, executor);
    return new Set(
      [...contacts]
        .filter(([, identities]) => listedIn(identities, list).length > 0)
        .map(([key]) => key),
    );
  }

  /** The list of the channel as it is stored now. */
  #list(channel: Channel, executor?: Db | Tx): Promise<readonly string[]> {
    switch (channel) {
      case 'whatsapp':
        return this.settings.current('whatsapp.allowedNumbers', executor);
    }
  }
}

/** The numbers among the identities that are on the list, in the order given, once each; no LID. */
function listedIn(identities: readonly ContactIdentity[], list: readonly string[]): string[] {
  return [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'phone')
        .map((identity) => identity.externalId)
        .filter((number) => list.includes(number)),
    ),
  ];
}
```

Замените содержимое `apps/api/src/conversations/conversations-reader.ts` целиком на:

```ts
import {
  CONVERSATIONS_PAGE_SIZE,
  type ConversationFilter,
  type ConversationSummary,
  type ConversationsResponse,
  MESSAGES_PAGE_SIZE,
  type MessagesResponse,
  type MessageView,
  PREVIEW_MAX_LENGTH,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  managers,
  messages,
} from '../db/schema.js';
import { microsOf, olderThan, readTimeCursor, writeTimeCursor } from '../db/time-cursor.js';
import { ContactAllowList, type ContactIdentity } from './contact-allow-list.js';
import { withoutCustomerData } from './data-error.js';

const iso = (date: Date) => date.toISOString();
const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;

/** The columns of a conversation the section shows, with its customer and assigned manager. */
const SUMMARY = {
  id: conversations.id,
  channel: conversations.channel,
  customerId: customers.id,
  customerName: customers.name,
  customerPhone: customers.phone,
  mode: conversations.mode,
  status: conversations.status,
  preexisting: conversations.preexisting,
  assignedId: managers.id,
  assignedName: managers.name,
  unreadCount: conversations.unreadCount,
  attention: conversations.attention,
  attentionAt: conversations.attentionAt,
  lastMessageAt: conversations.lastMessageAt,
  createdAt: conversations.createdAt,
  cursorMicros: microsOf(conversations.lastMessageAt),
};

/** Conversations with their customer and assigned manager, newest first by the latest message. */
function summariesOf(db: Db, where: SQL | undefined, limit: number) {
  return db
    .select(SUMMARY)
    .from(conversations)
    .innerJoin(customers, eq(customers.id, conversations.customerId))
    .leftJoin(managers, eq(managers.id, conversations.assignedManagerId))
    .where(where)
    .orderBy(desc(conversations.lastMessageAt), desc(conversations.id))
    .limit(limit);
}
type SummaryRow = Awaited<ReturnType<typeof summariesOf>>[number];

/**
 * What the «Диалоги» section reads (stage 3, part 6): the lists of conversations, newest first by
 * the latest message, and the messages of one, newest first — both page by page by a cursor of the
 * time and the id, without OFFSET, by the indexes of migrations 0012 and 0017. Only what the
 * platform stored: the conversations of the WhatsApp allow-list (nothing else is ever stored); a
 * contact taken off the list keeps its conversation, shown as not listed (no reply goes to it).
 * Nothing here calls WAHA.
 */
@Injectable()
export class ConversationsReader {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly allowList: ContactAllowList,
  ) {}

  /** A page of a list; `mine` is the open conversations assigned to `managerId`. */
  async list(
    filter: ConversationFilter,
    managerId: string,
    before?: string,
  ): Promise<ConversationsResponse> {
    const of: Record<ConversationFilter, SQL | undefined> = {
      open: eq(conversations.status, 'open'),
      mine: and(eq(conversations.status, 'open'), eq(conversations.assignedManagerId, managerId)),
      attention: isNotNull(conversations.attention),
      closed: eq(conversations.status, 'closed'),
    };
    const rows = await withoutCustomerData('read the conversations', () =>
      summariesOf(
        this.db,
        and(
          of[filter],
          isNotNull(conversations.lastMessageAt),
          before === undefined
            ? undefined
            : olderThan(conversations.lastMessageAt, conversations.id, readTimeCursor(before)),
        ),
        // One more than a page: whether an older page exists, without counting.
        CONVERSATIONS_PAGE_SIZE + 1,
      ),
    );
    const page = rows.slice(0, CONVERSATIONS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      conversations: await this.#views(page),
      nextBefore:
        rows.length > CONVERSATIONS_PAGE_SIZE && last !== undefined
          ? writeTimeCursor({ micros: last.cursorMicros, id: last.id })
          : null,
    };
  }

  /** One conversation; undefined when there is none. */
  async get(id: string): Promise<ConversationSummary | undefined> {
    const rows = await withoutCustomerData('read a conversation', () =>
      summariesOf(this.db, eq(conversations.id, id), 1),
    );
    const [view] = await this.#views(rows);
    return view;
  }

  /** A page of the messages of a conversation, newest first; undefined when there is none. */
  async messages(conversationId: string, before?: string): Promise<MessagesResponse | undefined> {
    return withoutCustomerData('read the messages', async () => {
      const [exists] = await this.db
        .select({ id: conversations.id })
        .from(conversations)
        .where(eq(conversations.id, conversationId));
      if (exists === undefined) return undefined;
      const rows = await this.db
        .select({
          message: messages,
          managerName: managers.name,
          cursorMicros: microsOf(messages.occurredAt),
        })
        .from(messages)
        .leftJoin(managers, eq(managers.id, messages.managerId))
        .where(
          and(
            eq(messages.conversationId, conversationId),
            before === undefined
              ? undefined
              : olderThan(messages.occurredAt, messages.id, readTimeCursor(before)),
          ),
        )
        .orderBy(desc(messages.occurredAt), desc(messages.id))
        .limit(MESSAGES_PAGE_SIZE + 1);
      const page = rows.slice(0, MESSAGES_PAGE_SIZE);
      const files =
        page.length === 0
          ? []
          : await this.db
              .select()
              .from(attachments)
              .where(
                inArray(
                  attachments.messageId,
                  page.map((row) => row.message.id),
                ),
              )
              .orderBy(asc(attachments.messageId), asc(attachments.position));
      const last = page.at(-1);
      return {
        messages: page.map(({ message, managerName }): MessageView => ({
          id: message.id,
          direction: message.direction,
          author: message.author,
          managerName,
          type: message.type,
          text: message.text,
          editHistory: message.editHistory.map((version) => ({
            text: version.text,
            replacedAt: version.replacedAt,
          })),
          editedAt: isoOrNull(message.editedAt),
          deletedAt: isoOrNull(message.deletedAt),
          status: message.status,
          error: message.error,
          heldAt: isoOrNull(message.heldAt),
          reaction: message.reaction,
          occurredAt: iso(message.occurredAt),
          attachments: files
            .filter((file) => file.messageId === message.id)
            .map((file) => ({
              id: file.id,
              mimeType: file.mimeType,
              fileName: file.fileName,
              size: file.size,
              duration: file.duration,
              status: file.status,
            })),
        })),
        nextBefore:
          rows.length > MESSAGES_PAGE_SIZE && last !== undefined
            ? writeTimeCursor({ micros: last.cursorMicros, id: last.message.id })
            : null,
      };
    });
  }

  /**
   * The rows as the section shows them: with the latest message of each (one query, by the index
   * of a conversation's messages) and whether its contact is on the allow-list as stored now — by
   * the rule of the allow-list itself (ContactAllowList.listedContacts).
   */
  async #views(rows: readonly SummaryRow[]): Promise<ConversationSummary[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const [latest, identities] = await withoutCustomerData('read the conversations', () =>
      Promise.all([
        this.db
          .selectDistinctOn([messages.conversationId], {
            conversationId: messages.conversationId,
            author: messages.author,
            type: messages.type,
            text: sql<string | null>`left(${messages.text}, ${PREVIEW_MAX_LENGTH})`,
            deletedAt: messages.deletedAt,
          })
          .from(messages)
          .where(inArray(messages.conversationId, ids))
          .orderBy(messages.conversationId, desc(messages.occurredAt), desc(messages.id)),
        this.db
          .select({
            customerId: customerIdentities.customerId,
            kind: customerIdentities.kind,
            externalId: customerIdentities.externalId,
          })
          .from(customerIdentities)
          .where(
            and(
              inArray(
                customerIdentities.customerId,
                rows.map((row) => row.customerId),
              ),
              eq(customerIdentities.channel, 'whatsapp'),
            ),
          ),
      ]),
    );
    const contacts = new Map<string, ContactIdentity[]>();
    for (const { customerId, kind, externalId } of identities) {
      contacts.set(customerId, [...(contacts.get(customerId) ?? []), { kind, externalId }]);
    }
    const listed = await this.allowList.listedContacts('whatsapp', contacts);
    return rows.map((row) => {
      const message = latest.find((entry) => entry.conversationId === row.id);
      return {
        id: row.id,
        channel: row.channel,
        customer: { id: row.customerId, name: row.customerName, phone: row.customerPhone },
        mode: row.mode,
        status: row.status,
        preexisting: row.preexisting,
        assignedManager:
          row.assignedId === null || row.assignedName === null
            ? null
            : { id: row.assignedId, name: row.assignedName },
        unreadCount: row.unreadCount,
        attention: row.attention,
        attentionAt: isoOrNull(row.attentionAt),
        lastMessageAt: iso(row.lastMessageAt ?? row.createdAt),
        lastMessage:
          message === undefined
            ? null
            : {
                author: message.author,
                type: message.type,
                text: message.text,
                deleted: message.deletedAt !== null,
              },
        listed: listed.has(row.customerId),
      };
    });
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/conversations/contact-allow-list.spec.ts apps/api/test/conversations-api.int-spec.ts`

Expected: PASS. `Test Files  2 passed (2)` и `Tests  20 passed (20)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  176 passed (176)` и `Tests  2290 passed (2290)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/conversations
git commit -m "refactor(conversations): whether a conversation's contact is listed, by the rule of the allow-list itself" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 5: Свой чат и пустая сторона сообщения

Два переноса части 4. **Свой чат:** приём отбрасывает чат аккаунта с самим собой по `me` конверта (`own-chat`), но чтение события и сверка `me` не знают; если владелец внесёт свой номер в список, сверка прочитает чат `<свой номер>@c.us` и сохранит его заметки себе как сообщения «с телефона». Теперь своё сообщение, у которого `from` (у GOWS — сам аккаунт) называет того же клиента, что и чат (номер или его LID), — чат с самим собой (`isSelfChat`): ни чтение события (`message.any`), ни сверка не берут из него сообщений; статусы, правки и удаления читаются как есть — их `from` у GOWS ещё не видели (задача 8, шаг 7), а изменение несохранённого сообщения ничего не меняет. **Пустая сторона:** приём считал `""` в `from`/`to` отсутствующей стороной и брал чат из идентификатора, а чтение события отвергало такую строку (схема `min(1)`) — событие уходило в «Ошибки». Теперь `""` читается одинаково.

**Files:**
- Modify: `apps/api/src/channels/whatsapp/waha-ids.ts` (весь файл: `ChatContact`, `isSelfChat`), `apps/api/src/channels/whatsapp/waha-events.ts` (весь файл: `ChatIdSchema` без `min(1)`, `#customerOf(event, sides, selfChat)` — `isSelfChat` только для `message.any`), `apps/api/src/channels/whatsapp/whatsapp-reconcile.ts` (весь файл: `#ofChat` с `isSelfChat`)
- Test: `apps/api/src/channels/whatsapp/waha-ids.spec.ts`, `apps/api/test/waha-gows-forms.int-spec.ts` (весь файл каждый: новые тесты)

**Interfaces:**
- Consumes (части 3–5): `MessageSides`, `chatOf`, `chatIdOf`, `WahaEventReader`, `WhatsAppReconciler`, `WahaMessageSchema`.
- Produces: `ChatContact { number; lid? }`, `isSelfChat(sides: MessageSides, contact: ChatContact): boolean`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/channels/whatsapp/waha-ids.spec.ts` целиком на:

```ts
import { describe, expect, it } from 'vitest';
import { canonicalMessageId, chatIdOf, chatOf, isOwnChat, isSelfChat } from './waha-ids.js';

describe('WhatsApp chat ids', () => {
  it('reads a person by number, with either server and with a device', () => {
    expect(chatOf('996555123456@c.us')).toEqual({ kind: 'phone', number: '996555123456' });
    expect(chatOf('996555123456@s.whatsapp.net')).toEqual({
      kind: 'phone',
      number: '996555123456',
    });
    expect(chatOf('996555123456:12@s.whatsapp.net')).toEqual({
      kind: 'phone',
      number: '996555123456',
    });
  });

  it('reads a person by LID', () => {
    expect(chatOf('123456789012345@lid')).toEqual({ kind: 'lid', lid: '123456789012345' });
    expect(chatOf('123456789012345:3@lid')).toEqual({ kind: 'lid', lid: '123456789012345' });
  });

  it.each([
    ['120363012345678901@g.us', 'group'],
    ['996555123456-1600000000@g.us', 'group'],
    ['status@broadcast', 'status'],
    ['120363012345678901@newsletter', 'newsletter'],
    ['1600000000@broadcast', 'broadcast'],
  ] as const)('never takes %s for a person', (chatId, kind) => {
    expect(chatOf(chatId)).toEqual({ kind });
  });

  it.each([
    '0555123456@c.us',
    '996@c.us',
    '9965551234567890@c.us',
    '996555123456',
    '996555123456@c.us ',
    '+996555123456@c.us',
    'abc@c.us',
    '',
  ])('does not take %j for a number', (chatId) => {
    expect(chatOf(chatId)).toEqual({ kind: 'unknown' });
  });
});

describe('the canonical id of a WhatsApp message', () => {
  it('cuts the chat off the serialized id, whichever chat names it', () => {
    expect(canonicalMessageId('false_996555123456@c.us_3EB0C431C2E4D5F6A7B8')).toBe(
      '3EB0C431C2E4D5F6A7B8',
    );
    expect(canonicalMessageId('false_123456789012345@lid_3EB0C431C2E4D5F6A7B8')).toBe(
      '3EB0C431C2E4D5F6A7B8',
    );
  });

  it('gives our own message, which comes back as true_…, the id it was sent with', () => {
    expect(canonicalMessageId('true_996555123456@c.us_3EB0AABBCCDDEEFF0011')).toBe(
      '3EB0AABBCCDDEEFF0011',
    );
    expect(canonicalMessageId('3EB0AABBCCDDEEFF0011')).toBe('3EB0AABBCCDDEEFF0011');
  });

  it('cuts the participant of a group message too', () => {
    expect(canonicalMessageId('false_120363012345678901@g.us_3EB0C431_996555123456@c.us')).toBe(
      '3EB0C431',
    );
  });

  it.each([
    '',
    'true_',
    'maybe_996555123456@c.us_3EB0C431',
    'false_996555123456@c.us_',
    'false_996555123456_3EB0C431',
    'false_996555123456@c.us_3EB0-C431',
    '3EB0 C431',
    'x'.repeat(129),
  ])('knows no canonical form of %j', (id) => {
    expect(canonicalMessageId(id)).toBeUndefined();
  });
});

describe('the chat of a message', () => {
  it("is the other party: `from` of the customer's message, `to` of ours", () => {
    expect(
      chatIdOf({ id: '3EB0AA', from: '996555123456@c.us', to: '996700000001@c.us', fromMe: false }),
    ).toBe('996555123456@c.us');
    expect(
      chatIdOf({ id: '3EB0AA', from: '996700000001@c.us', to: '996555123456@c.us', fromMe: true }),
    ).toBe('996555123456@c.us');
  });

  it('is the chat the id names where GOWS leaves the side empty, never the account', () => {
    expect(
      chatIdOf({
        id: 'true_996555123456@c.us_3EB0AA',
        from: '996700000001@c.us',
        to: null,
        fromMe: true,
      }),
    ).toBe('996555123456@c.us');
    expect(chatIdOf({ id: 'false_123456789012345@lid_3EB0AA', from: null, fromMe: false })).toBe(
      '123456789012345@lid',
    );
    expect(
      chatIdOf({ id: 'true_120363012345678901@g.us_3EB0AA_996555123456@c.us', fromMe: true }),
    ).toBe('120363012345678901@g.us');
  });

  it('is none when neither a side nor the id names it', () => {
    expect(
      chatIdOf({ id: '3EB0AA', from: '996700000001@c.us', to: null, fromMe: true }),
    ).toBeUndefined();
    expect(chatIdOf({ to: '', fromMe: true })).toBeUndefined();
    expect(chatIdOf({ id: null, from: null, fromMe: false })).toBeUndefined();
  });
});

describe("the connected account's own chat", () => {
  const me = { id: '996700000001@c.us', lid: '100000000000009@lid' };

  it('is its number and its LID, with or without a device', () => {
    expect(isOwnChat(chatOf('996700000001@c.us'), me)).toBe(true);
    expect(isOwnChat(chatOf('996700000001:3@s.whatsapp.net'), me)).toBe(true);
    expect(isOwnChat(chatOf('100000000000009@lid'), me)).toBe(true);
    expect(isOwnChat(chatOf('996700000001@c.us'), { id: '996700000001:12@s.whatsapp.net' })).toBe(
      true,
    );
  });

  it('is no other chat, and none when the event does not name the account', () => {
    expect(isOwnChat(chatOf('996555123456@c.us'), me)).toBe(false);
    expect(isOwnChat(chatOf('123456789012345@lid'), me)).toBe(false);
    expect(isOwnChat(chatOf('120363012345678901@g.us'), me)).toBe(false);
    expect(isOwnChat(chatOf('996700000001@c.us'), undefined)).toBe(false);
    expect(isOwnChat(chatOf('996700000001@c.us'), { id: null, lid: null })).toBe(false);
  });
});

describe("the account's chat with itself, by a message of it", () => {
  const contact = { number: '996700000001', lid: '100000000000009' };
  const ours = (from: string | null) => ({ fromMe: true, from });

  it('is our own message from the very contact of the chat, by number or by LID', () => {
    expect(isSelfChat(ours('996700000001@c.us'), contact)).toBe(true);
    expect(isSelfChat(ours('996700000001:3@s.whatsapp.net'), contact)).toBe(true);
    expect(isSelfChat(ours('100000000000009@lid'), contact)).toBe(true);
  });

  it("is no customer's message, no other contact, and none without a side", () => {
    expect(isSelfChat({ fromMe: false, from: '996700000001@c.us' }, contact)).toBe(false);
    expect(isSelfChat(ours('996555123456@c.us'), contact)).toBe(false);
    expect(isSelfChat(ours('100000000000009@lid'), { number: '996700000001' })).toBe(false);
    expect(isSelfChat(ours('100000000000009@lid'), { ...contact, lid: null })).toBe(false);
    expect(isSelfChat(ours(''), contact)).toBe(false);
    expect(isSelfChat(ours(null), contact)).toBe(false);
  });
});
```

Замените содержимое `apps/api/test/waha-gows-forms.int-spec.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, like, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ChannelEventShapeError } from '../src/channels/channel-gateway.js';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { WahaEventReader } from '../src/channels/whatsapp/waha-events.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RECONCILE_SOURCE_PREFIX,
  WhatsAppReconciler,
} from '../src/channels/whatsapp/whatsapp-reconcile.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  channelEvents,
  channelWatch,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import {
  ME,
  messageAck,
  messageAny,
  messageEdited,
  messageIdOf,
  messageReaction,
  messageRevoked,
  wamessage,
} from './support/waha-events.js';

/** Numbers of this file: tests of other files never list them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9963${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

/** An event as the webhook stored it: the envelope without `me` and `environment`. */
function stored(envelope: Record<string, unknown> & { event: string }) {
  const kept: Record<string, unknown> = { ...envelope };
  delete kept['me'];
  delete kept['environment'];
  return { id: randomUUID(), event: envelope.event, payload: kept };
}

/**
 * The documented event as GOWS gave it on the live number (2026-10-11): `to` is null either way —
 * the chat of our own message is only in its id — and our own message is `from` the account itself.
 */
function gows<T extends { payload: Record<string, unknown> }>(envelope: T): T {
  return { ...envelope, payload: { ...envelope.payload, to: null } };
}

/** A deletion as GOWS gives it: the message that replaced the deleted one has no `to`. */
function gowsRevoked<T extends { payload: Record<string, unknown> }>(envelope: T): T {
  const after = envelope.payload['after'] as Record<string, unknown>;
  return { ...envelope, payload: { ...envelope.payload, after: { ...after, to: null } } };
}

describe('the events of WAHA in the forms GOWS gives (seen on the live number, 2026-10-11)', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  let reader: WahaEventReader;
  let queue: QueueService;
  let watch: ChannelWatch;
  const numbers: string[] = [];

  /** A listed number WAHA resolved, with its LID. */
  const listed = async () => {
    const number = numberOf();
    const lid = lidOf();
    numbers.push(number);
    await contacts.save({ number, lid, preexisting: false });
    return { number, lid };
  };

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
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it("reads the customer's message by the LID of a listed number, with no `to`: the message the webhook dropped live", async () => {
    const { number, lid } = await listed();
    const id = messageIdOf();

    const updates = await reader.read(
      stored(gows(messageAny({ chat: `${lid}@lid`, id, body: 'Здравствуйте' }))),
    );

    expect(updates).toMatchObject([
      {
        kind: 'inbound',
        message: {
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
          externalId: id,
          text: 'Здравствуйте',
        },
      },
    ]);
  });

  it("reads a message from the phone as the listed customer's, by the chat its id names, never the account's", async () => {
    const { number, lid } = await listed();

    for (const chat of [`${number}@c.us`, `${lid}@lid`]) {
      const id = messageIdOf();
      const [update] = await reader.read(
        stored(gows(messageAny({ chat, id, fromMe: true, body: 'Ответ с телефона' }))),
      );
      expect(update).toMatchObject({
        kind: 'from-phone',
        message: {
          externalId: id,
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      });
      expect(JSON.stringify(update)).not.toContain(ME.id.split('@')[0]);
    }
  });

  it('reads the receipt, the edit, the deletion and the reaction with no `to`', async () => {
    const { number, lid } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const ref = { channel: 'whatsapp', externalId: id };

    expect(await reader.read(stored(gows(messageAck(chat, id, 3))))).toEqual([
      { kind: 'status', ref, status: 'read' },
    ]);
    expect(
      await reader.read(
        stored(
          gows(
            messageEdited({
              chat: `${lid}@lid`,
              editedId: id,
              body: 'Нужен тур на двоих',
              timestamp: 1_791_619_260,
            }),
          ),
        ),
      ),
    ).toEqual([
      { kind: 'edit', ref, text: 'Нужен тур на двоих', editedAt: new Date(1_791_619_260_000) },
    ]);
    expect(
      await reader.read(
        stored(gowsRevoked(messageRevoked({ chat, revokedId: id, timestamp: 1_791_619_300 }))),
      ),
    ).toEqual([{ kind: 'revoke', ref, revokedAt: new Date(1_791_619_300_000) }]);
    expect(
      await reader.read(
        stored(
          gows(
            messageReaction({
              chat: `${lid}@lid`,
              emoji: '👍',
              reactedTo: `true_${chat}_${id}`,
              timestamp: 1_791_619_400,
            }),
          ),
        ),
      ),
    ).toEqual([{ kind: 'reaction', ref, emoji: '👍', reactedAt: new Date(1_791_619_400_000) }]);
  });

  it('refuses a message from the phone whose id names no chat, naming only our id of the event', async () => {
    const { number } = await listed();
    const event = stored(gows(messageAny({ chat: `${number}@c.us`, fromMe: true })));
    (event.payload['payload'] as { id: string }).id = messageIdOf();

    const failure = await reader.read(event).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ChannelEventShapeError);
    expect((failure as Error).message).toBe(
      `the channel event ${event.id} has a form its gateway does not read`,
    );
  });

  // A number not on the list is the data layer's to refuse (ContactAllowList), as in part 3.
  it('means nothing for a group, the statuses or a channel, either way', async () => {
    for (const chat of [
      '120363000000000000@g.us',
      'status@broadcast',
      '120363000000000001@newsletter',
    ]) {
      for (const fromMe of [false, true]) {
        expect(
          await reader.read(stored(gows(messageAny({ chat, fromMe, body: 'текст' })))),
        ).toEqual([]);
      }
    }
  });

  it("adds a message from the phone that WAHA lists with no `to`, read as the customer's", async () => {
    const { number, lid } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const message = {
      ...wamessage({ chat, id, fromMe: true, body: 'Ответ с телефона' }),
      to: null,
    };
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string) => Promise.resolve(chatId === chat ? [message] : []),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
    const settings = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );

    await new WhatsAppReconciler(client, db, watch, contacts, settings, queue, logger).run();

    const [event] = await db
      .select()
      .from(channelEvents)
      .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`));
    expect(event).toBeDefined();
    expect(
      await reader.read({ id: event!.id, event: event!.event, payload: event!.payload }),
    ).toMatchObject([
      {
        kind: 'from-phone',
        message: {
          externalId: id,
          identities: [
            { kind: 'phone', externalId: number },
            { kind: 'lid', externalId: lid },
          ],
        },
      },
    ]);
  });

  it('reads an empty side as none, as the webhook does: the chat its id names', async () => {
    const { number } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const message = stored(messageAny({ chat, id, fromMe: true, body: 'Ответ с телефона' }));
    (message.payload['payload'] as Record<string, unknown>)['to'] = '';
    const receipt = stored(messageAck(chat, id, 3));
    Object.assign(receipt.payload['payload'] as Record<string, unknown>, { from: '', to: '' });

    expect(await reader.read(message)).toMatchObject([
      { kind: 'from-phone', message: { externalId: id } },
    ]);
    expect(await reader.read(receipt)).toEqual([
      { kind: 'status', ref: { channel: 'whatsapp', externalId: id }, status: 'read' },
    ]);
  });

  it("keeps nothing of the account's chat with itself, should the owner list their own number", async () => {
    const { number, lid } = await listed();
    const own = `${number}@c.us`;

    for (const chat of [own, `${lid}@lid`]) {
      const note = stored(gows(messageAny({ chat, fromMe: true, body: 'Заметка себе' })));
      (note.payload['payload'] as Record<string, unknown>)['from'] = own;
      expect(await reader.read(note)).toEqual([]);
    }
    // A receipt is read as it is, whatever its `from` names (a GOWS receipt's is not seen yet):
    // the status of a message never stored changes nothing.
    const receipt = stored(gows(messageAck(own, messageIdOf(), 3)));
    (receipt.payload['payload'] as Record<string, unknown>)['from'] = own;
    expect(await reader.read(receipt)).toMatchObject([{ kind: 'status', status: 'read' }]);
  });

  it("adds nothing of the account's chat with itself from what WAHA lists", async () => {
    const { number } = await listed();
    const chat = `${number}@c.us`;
    const id = messageIdOf();
    const note = {
      ...wamessage({ chat, id, fromMe: true, body: 'Заметка себе' }),
      from: chat,
      to: null,
    };
    const client = {
      session: () => Promise.resolve({ status: 'WORKING' }),
      recentMessages: (chatId: string) => Promise.resolve(chatId === chat ? [note] : []),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
    const settings = new SettingsService(
      { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [number] }]) },
      { warn: () => undefined },
    );

    await new WhatsAppReconciler(client, db, watch, contacts, settings, queue, logger).run();

    expect(
      await db
        .select()
        .from(channelEvents)
        .where(eq(channelEvents.sourceId, `${RECONCILE_SOURCE_PREFIX}${id}`)),
    ).toEqual([]);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/channels/whatsapp/waha-ids.spec.ts apps/api/test/waha-gows-forms.int-spec.ts`

Expected: FAIL. `Test Files  2 failed (2)` и `Tests  5 failed | 37 passed (42)`. В `waha-ids.spec.ts` — `TypeError: isSelfChat is not a function` (два теста). В `waha-gows-forms.int-spec.ts`: `reads an empty side as none, as the webhook does: the chat its id names` — `ChannelEventShapeError: the channel event <uuid> has a form its gateway does not read` (схема стороны отвергает `""`); `keeps nothing of the account's chat with itself, should the owner list their own number` — `AssertionError: expected [ { kind: 'from-phone', …(1) } ] to deeply equal []`; `adds nothing of the account's chat with itself from what WAHA lists` — `AssertionError: expected [ { …(7) } ] to deeply equal []` (сверка добавила событие).

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/whatsapp/waha-ids.ts` целиком на:

```ts
import { PhoneNumberSchema } from '@amin/contracts';

/**
 * What a WhatsApp chat id names (WAHA, docs/discovery/07-channels-refresh.md, section 3.4):
 * `phone` — a person by number (`<digits>@c.us`, GOWS also `<digits>@s.whatsapp.net`); `lid` — a
 * person by WhatsApp's hidden id (`<digits>@lid`); the rest are never a customer: a group
 * (`@g.us`), the statuses (`status@broadcast`), a channel (`@newsletter`), a broadcast list
 * (`@broadcast`), or a form we do not know.
 */
export type WhatsAppChat =
  | { kind: 'phone'; number: string }
  | { kind: 'lid'; lid: string }
  | { kind: 'group' | 'status' | 'newsletter' | 'broadcast' | 'unknown' };

/** A person's chat: digits, an optional device (`:12`), the server. */
const PERSON = /^(\d{1,20})(?::\d{1,5})?@(c\.us|s\.whatsapp\.net|lid)$/;

/** Reads a chat id. Anything that is not plainly a person's chat is not one. */
export function chatOf(chatId: string): WhatsAppChat {
  if (chatId === 'status@broadcast') return { kind: 'status' };
  const person = PERSON.exec(chatId);
  if (person !== null) {
    const [, digits, server] = person as unknown as [string, string, string];
    if (server === 'lid') return { kind: 'lid', lid: digits };
    return PhoneNumberSchema.safeParse(digits).success
      ? { kind: 'phone', number: digits }
      : { kind: 'unknown' };
  }
  if (chatId.endsWith('@g.us')) return { kind: 'group' };
  if (chatId.endsWith('@newsletter')) return { kind: 'newsletter' };
  if (chatId.endsWith('@broadcast')) return { kind: 'broadcast' };
  return { kind: 'unknown' };
}

/** WhatsApp's own id of a message: letters and digits (`3EB0C431C2E4D5F6A7B8`). */
const BARE_ID = /^[0-9A-Za-z]{1,128}$/;
/**
 * The serialized form WAHA gives a message id: `<fromMe>_<chat>_<id>`, and in a group
 * `<fromMe>_<chat>_<id>_<participant>`.
 */
const SERIALIZED_ID =
  /^(?:true|false)_([^_\s]+@[^_\s]+)_([0-9A-Za-z]{1,128})(?:_[^_\s]+@[^_\s]+)?$/;

/**
 * The one form a message id is stored in (`messages.external_id`): WhatsApp's own id without the
 * `true_/false_<chat>_` prefix, since one message comes now with the number, now with the LID, and
 * our own message comes back as `true_…`. Undefined for a form we do not know.
 */
export function canonicalMessageId(id: string): string | undefined {
  if (BARE_ID.test(id)) return id;
  return SERIALIZED_ID.exec(id)?.[2];
}

/** The chat a serialized message id names (`<fromMe>_<chat>_<id>`); none for a bare id. */
export function chatOfMessageId(id: string): string | undefined {
  return SERIALIZED_ID.exec(id)?.[1];
}

/** What names the chat of a message as WAHA gives it: its sides and its id. */
export interface MessageSides {
  id?: string | null | undefined;
  from?: string | null | undefined;
  to?: string | null | undefined;
  fromMe: boolean;
}

/**
 * The chat of a message: the other party, whichever way it went — `from` of the customer's
 * message, `to` of ours. Where the engine leaves that side empty (GOWS leaves `to` null either
 * way: seen on the live number, 2026-10-11), the chat the serialized id names
 * (`true_<chat>_<id>`). `from` of our own message is the account itself, never the chat. None
 * when neither names it.
 */
export function chatIdOf(sides: MessageSides): string | undefined {
  const side = sides.fromMe ? sides.to : sides.from;
  if (side !== undefined && side !== null && side !== '') return side;
  return sides.id === undefined || sides.id === null ? undefined : chatOfMessageId(sides.id);
}

/** The connected account as an event names it (`me`): its number and its LID. */
export interface OwnAccount {
  id?: string | null | undefined;
  lid?: string | null | undefined;
}

/**
 * Whether a chat is the connected account itself — by its number or by its LID, with or without
 * a device — which is never a customer. False when the event does not name the account.
 */
export function isOwnChat(chat: WhatsAppChat, me: OwnAccount | undefined): boolean {
  for (const own of [me?.id, me?.lid]) {
    if (own === undefined || own === null) continue;
    const mine = chatOf(own);
    if (chat.kind === 'phone' && mine.kind === 'phone' && mine.number === chat.number) return true;
    if (chat.kind === 'lid' && mine.kind === 'lid' && mine.lid === chat.lid) return true;
  }
  return false;
}

/** A contact a chat is with: its number, and the LID WAHA gave for it, if any. */
export interface ChatContact {
  number: string;
  lid?: string | null | undefined;
}

/**
 * Whether a message is in the account's chat with itself: it is ours (`fromMe`), and its `from` —
 * the account itself in GOWS — names the very contact the chat is with, by number or by LID. It is
 * never a customer's. The webhook drops that chat by `me` (`own-chat`); the event reader and the
 * reconcile, which do not know `me`, tell it by this — should the owner list their own number.
 */
export function isSelfChat(sides: MessageSides, contact: ChatContact): boolean {
  if (!sides.fromMe || sides.from === undefined || sides.from === null || sides.from === '') {
    return false;
  }
  const from = chatOf(sides.from);
  if (from.kind === 'phone') return from.number === contact.number;
  if (from.kind === 'lid') return contact.lid !== undefined && contact.lid === from.lid;
  return false;
}
```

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
import { canonicalMessageId, chatIdOf, chatOf, isSelfChat, type MessageSides } from './waha-ids.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/*
 * The events of WAHA as the OpenAPI of 2026.9.2 documents them (`WAHAWebhookMessageAny`,
 * `…MessageAck`, `…MessageEdited`, `…MessageRevoked`, `…MessageReaction`, `…SessionStatus`): only
 * the documented fields that are read here, with limits; the rest of an event — `_data` of the
 * engine above all, which "may be changed anytime" — is never read. A field of another type is a
 * form this gateway does not read (ChannelEventShapeError: «Ошибки», by our id of the event).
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
});
const MessageSchema = WahaMessageSchema;
export type WahaMessage = z.infer<typeof WahaMessageSchema>;

/** `WAMessageAckBody`: −1 ERROR, 0 PENDING, 1 SERVER, 2 DEVICE, 3 READ, 4 PLAYED. */
const AckSchema = z.looseObject({
  id: MessageIdSchema,
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
  fromMe: z.boolean(),
  ack: z.number().int().min(-1).max(4),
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

/** What a file's MIME type makes of a message. */
function typeOf(message: WahaMessage): MessageType {
  if (!message.hasMedia) return 'text';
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
 * not read. `from` of our own message is the account itself. A chat by number is that
 * number; a chat by LID is the listed number the LID was resolved for (`whatsapp_contacts`) — or
 * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first. A message of the account's chat with
 * itself is no customer's: our own message there is `from` the very contact of the chat
 * (isSelfChat). Only `message.any` is asked so: what `from` is in a receipt, an edit or a deletion
 * of GOWS is not seen yet, and a change of a message never stored changes nothing.
 *
 * - `message.any`: a message of the customer, or ours (`fromMe`) — from the phone, or the echo of
 *   one the platform sent, which the conversations layer finds stored. A message older than the
 *   first connection of the number is never added (spec, section 8: history is not imported).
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
    const customer = await this.#customerOf(event, message, true);
    if (customer === undefined) return [];
    // The form of the id is checked first: a message WhatsApp could not have sent is refused at
    // once, whether or not the moment of the connection is known yet.
    const { externalId } = this.#ref(event, message.id);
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
    const common = {
      channel: 'whatsapp' as const,
      identities: customer.identities,
      externalId,
      type: typeOf(message),
      text:
        message.body === undefined || message.body === null || message.body === ''
          ? null
          : message.body,
      occurredAt,
      attachments,
    };
    if (message.fromMe) return [{ kind: 'from-phone', message: common }];
    return [
      {
        kind: 'inbound',
        message: { ...common, ...(customer.preexisting ? { preexisting: true } : {}) },
      },
    ];
  }

  /**
   * The listed customer behind the chat of a message, or undefined for any chat that is not one.
   * `selfChat` — a whole message (`message.any`): the account's chat with itself is none either
   * (isSelfChat: an owner who listed their own number).
   */
  async #customerOf(
    event: StoredChannelEvent,
    sides: MessageSides,
    selfChat = false,
  ): Promise<Customer | undefined> {
    const chat = chatOf(this.#chatOf(event, sides));
    let number: string | undefined;
    if (chat.kind === 'phone') number = chat.number;
    else if (chat.kind === 'lid') number = await this.contacts.numberOfLid(chat.lid);
    if (number === undefined) return undefined;
    const known = await this.contacts.contactOf(number);
    const lid = chat.kind === 'lid' ? chat.lid : known?.lid;
    if (selfChat && isSelfChat(sides, { number, lid })) return undefined;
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
import { type WahaMessage, WahaMessageSchema } from './waha-events.js';
import { canonicalMessageId, chatIdOf, chatOf, isSelfChat } from './waha-ids.js';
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
    const counts = { chats: 0, found: 0, added: 0 };
    let failed = 0;
    let full = false;
    for (const number of numbers) {
      try {
        const own = AbortSignal.any([signal, AbortSignal.timeout(RECONCILE_NUMBER_TIMEOUT_MS)]);
        const lid = known.get(number) ?? null;
        for (const chatId of [`${number}@c.us`, ...(lid === null ? [] : [`${lid}@lid`])]) {
          counts.chats += 1;
          const items = await client.recentMessages(chatId, from, RECENT_MESSAGES_MAX, own);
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
            if (await this.#add(message, externalId, now)) counts.added += 1;
          }
          if (items.length >= RECENT_MESSAGES_MAX) full = true;
        }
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
   * The message, when WAHA gave one of the form the gateway reads, of this number's chat (by the
   * number, or by its LID): anything else in an answer is not read further. The chat of a message
   * is read as the webhook reads it (chatIdOf: GOWS leaves `to` null). The account's chat with
   * itself, should the owner list their own number, is never a customer's (isSelfChat).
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
    return ours && !isSelfChat(parsed.data, { number, lid }) ? parsed.data : undefined;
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
   * gateway reads of a `message.any`: never `_data`. False when the reconcile added it before and
   * it is still on its way.
   */
  async #add(message: WahaMessage, externalId: string, now: Date): Promise<boolean> {
    const payload = {
      id: message.id,
      timestamp: message.timestamp,
      from: message.from ?? null,
      to: message.to ?? null,
      fromMe: message.fromMe,
      body: message.body ?? null,
      hasMedia: message.hasMedia,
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
        if (event === undefined) return false;
        await this.queue.enqueue(webhookProcessQueue, { eventId: event.id }, { tx });
        return true;
      }),
    );
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/channels/whatsapp apps/api/test/waha-gows-forms.int-spec.ts apps/api/test/waha-events.int-spec.ts apps/api/test/whatsapp-reconcile.int-spec.ts`

Expected: PASS. `Test Files  13 passed (13)` и `Tests  192 passed (192)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  176 passed (176)` и `Tests  2295 passed (2295)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/whatsapp apps/api/test/waha-gows-forms.int-spec.ts
git commit -m "fix(whatsapp): the account's chat with itself is no customer's in the events and the reconcile; an empty side reads as none" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 6: Ряд перезапусков не сбрасывается падением сессии

Перенос части 5 («Итоги», не закрыт частью 4): ряд перезапусков, начатый сбоями отправки (или тишиной), сбрасывает только то, ради чего он начат, — принятое каналом сообщение (или событие разрешённого чата). Но если между перезапусками сессия падала и сторож перезапускал её по причине `session`, следующий `WORKING` обнулял счётчик — и сбои отправки снова получали `RESTARTS_MAX` перезапусков, без конца (раз в 10 минут). Теперь перезапуск `session` внутри незавершённого ряда сохраняет причину ряда (если падение случилось не позже часа после перезапуска ряда — `RESTART_ROW_MS`; позднее — свой ряд); счётчик обнуляет только то, ради чего ряд начат.

**Files:**
- Modify: `apps/api/src/channels/channel-watch.ts` (весь файл: `unfinished` в `record`)
- Test: `apps/api/test/whatsapp-watchdog.int-spec.ts` (весь файл: новый тест)

**Interfaces:**
- Consumes (часть 5): `ChannelWatch.record(channel, state, now)`, `WhatsAppWatchdog.run(now)`, `RESTARTS_MAX`, `RESTART_INTERVAL_MS`.
- Produces: ничего нового; `channel_watch.restart_reason` ряда, начатого `send_failures` или `silence`, не меняется на `session`, пока ряд не сброшен.

- [ ] **Step 1: Написать падающий тест**

Замените содержимое `apps/api/test/whatsapp-watchdog.int-spec.ts` целиком на:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelWatch, RESTART_ROW_MS, restrictChannel } from '../src/channels/channel-watch.js';
import { NOT_LISTED } from '../src/channels/message-sender.js';
import type { WahaClient, WahaLimit } from '../src/channels/whatsapp/waha-client.js';
import { WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import {
  RESTART_INTERVAL_MS,
  RESTARTS_MAX,
  STARTING_TOO_LONG_MS,
  WhatsAppWatchdog,
} from '../src/channels/whatsapp/whatsapp-watchdog.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  type ChannelSessionState,
  channelWatch,
  conversations,
  customers,
  messages,
  whatsappContacts,
  whatsappSession,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';

const MINUTE = 60_000;
const NONE: WahaLimit = { active: false, until: null };

/** WAHA as the watchdog sees it: a session's state, its limits, what it was asked. */
function fakeWaha(options: {
  status?: ChannelSessionState | 'down';
  timelock?: WahaLimit | 'down';
  capping?: WahaLimit;
  restart?: 'refuse';
}) {
  const asked: string[] = [];
  const client = {
    session: () => {
      asked.push('session');
      const status = options.status ?? 'WORKING';
      if (status === 'down') return Promise.reject(new Error('fetch failed http://waha:3000'));
      return Promise.resolve(status === 'none' ? null : { status });
    },
    timelock: () => {
      asked.push('timelock');
      const limit = options.timelock ?? NONE;
      return limit === 'down' ? Promise.reject(new Error('boom')) : Promise.resolve(limit);
    },
    capping: () => {
      asked.push('capping');
      return Promise.resolve(options.capping ?? NONE);
    },
    sessionAction: (action: string) => {
      asked.push(action);
      return options.restart === 'refuse'
        ? Promise.reject(new Error('HTTP 422'))
        : Promise.resolve();
    },
  };
  return { client: client as unknown as WahaClient, asked };
}

describe('the watchdog of WhatsApp (channel.watchdog)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let contacts: WhatsAppContacts;
  let stored: { key: string; value: unknown }[] = [];
  const created = new Set<string>();
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as PinoLogger;

  const watchdog = (client: WahaClient | null) =>
    new WhatsAppWatchdog(
      client,
      db,
      watch,
      contacts,
      new SettingsService({ load: () => Promise.resolve(stored) }, { warn: () => undefined }),
      queue,
      logger,
    );
  const watched = () => watch.read('whatsapp');
  const reconcileJobs = async () =>
    (
      await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'channel.reconcile' AND state = 'created'`,
      )
    ).rows.length;
  /** An outgoing message of a conversation of its own, in `status`, `at` minutes ago. */
  const outgoing = async (
    status: 'sent' | 'failed' | 'queued',
    minutesAgo: number,
    values: Partial<typeof messages.$inferInsert> = {},
  ) => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.add(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const [row] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Ответ',
        status,
        externalId: `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
        occurredAt: new Date(Date.now() - minutesAgo * MINUTE),
        ...(status === 'failed' ? { error: 'WAHA did not answer' } : {}),
        ...values,
      })
      .returning({ id: messages.id });
    return row!.id;
  };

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
    // What a worker of another file recorded (its watchdog runs every minute), and the jobs it
    // asked for, are not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name IN ('channel.reconcile', 'message.send')`,
    );
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    stored = [];
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('watches nothing while WAHA is not configured', async () => {
    await watchdog(null).run();

    expect(await watched()).toBeUndefined();
  });

  it('records the state of the session, and keeps its time while it stays', async () => {
    const first = new Date(Date.now() - MINUTE);
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run(first);
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run();

    expect(await watched()).toMatchObject({
      session: 'SCAN_QR_CODE',
      sessionSince: first,
      restriction: null,
      restartedAt: null,
    });
    expect(lines.filter((line) => line.message === 'whatsapp session changed')).toEqual([
      { message: 'whatsapp session changed', fields: { from: null, to: 'SCAN_QR_CODE' } },
    ]);
  });

  it('takes WAHA that does not answer for a state, not a failure, and restarts nothing', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    const waha = fakeWaha({ status: 'down' });

    await watchdog(waha.client).run();

    expect(await watched()).toMatchObject({ session: 'unavailable' });
    expect(waha.asked).toEqual(['session']);
    expect(JSON.stringify(lines)).not.toContain('waha:3000');
  });

  describe("WhatsApp's limits on new contacts", () => {
    it('records a reachout timelock with its end, and the quota of new chats used up', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();
      expect(await watched()).toMatchObject({ restriction: 'timelock', restrictedUntil: until });

      await watchdog(fakeWaha({ capping: { active: true, until: null } }).client).run();
      expect(await watched()).toMatchObject({ restriction: 'capping', restrictedUntil: until });
      expect(lines.filter((line) => line.message === 'whatsapp restriction changed')).toHaveLength(
        2,
      );
    });

    it('lifts a restriction WhatsApp no longer has, or whose end passed', async () => {
      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + MINUTE) } }).client,
      ).run();

      await watchdog(fakeWaha({ status: 'STARTING' }).client).run(
        new Date(Date.now() + 2 * MINUTE),
      );
      expect(await watched()).toMatchObject({ restriction: null, restrictedUntil: null });
    });

    it('keeps what it knew when WAHA cannot say', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();

      await watchdog(fakeWaha({ timelock: 'down' }).client).run();

      expect(await watched()).toMatchObject({ restriction: 'timelock', restrictedUntil: until });
    });
  });

  describe('restarts', () => {
    it.each(['FAILED', 'STOPPED'] as const)('a linked session %s', async (status) => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const waha = fakeWaha({ status });

      await watchdog(waha.client).run();

      expect(waha.asked).toContain('restart');
      expect(await watched()).toMatchObject({ session: status, restartReason: 'session' });
      expect(lines).toContainEqual({
        message: 'whatsapp session restarted',
        fields: { session: status, reason: 'session' },
      });
    });

    it('a session starting too long, not one that has just begun', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const start = new Date(Date.now() - STARTING_TOO_LONG_MS - MINUTE);
      const early = fakeWaha({ status: 'STARTING' });
      await watchdog(early.client).run(start);
      expect(early.asked).not.toContain('restart');

      const late = fakeWaha({ status: 'STARTING' });
      await watchdog(late.client).run();

      expect(late.asked).toContain('restart');
    });

    it('not a session that never worked with a number, nor one waiting for a QR code', async () => {
      const failed = fakeWaha({ status: 'FAILED' });
      await watchdog(failed.client).run();
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      const unpaired = fakeWaha({ status: 'SCAN_QR_CODE' });
      await watchdog(unpaired.client).run();

      expect([...failed.asked, ...unpaired.asked]).not.toContain('restart');
    });

    it('not twice within its interval', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await watchdog(fakeWaha({ status: 'FAILED' }).client).run(
        new Date(Date.now() - RESTART_INTERVAL_MS + MINUTE),
      );
      const again = fakeWaha({ status: 'FAILED' });

      await watchdog(again.client).run();

      expect(again.asked).not.toContain('restart');
    });

    it('never while WhatsApp restricts the number', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + 60 * MINUTE) } }).client,
      ).run();
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      const waha = fakeWaha({ status: 'FAILED' });

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('a session whose sends failed in a row since the last one taken, counting no refusal of the list', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      await outgoing('failed', 20);
      await outgoing('sent', 10);
      await outgoing('failed', 3);
      await outgoing('failed', 2, { error: NOT_LISTED });
      await outgoing('failed', 1);
      const two = fakeWaha({});
      await watchdog(two.client).run();
      expect(two.asked).not.toContain('restart');

      await outgoing('failed', 0);
      const three = fakeWaha({});
      await watchdog(three.client).run();

      expect(three.asked).toContain('restart');
      expect(await watched()).toMatchObject({ session: 'WORKING', restartReason: 'send_failures' });
    });

    it('counts no message WhatsApp did not deliver among the failures', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      for (let i = 0; i < 3; i += 1) {
        await outgoing('failed', 1, { error: 'WhatsApp did not deliver the message' });
      }
      const waha = fakeWaha({});

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('counts no lasting refusal of one chat: three rejected replies restart nothing', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
      for (let i = 0; i < 3; i += 1) {
        await outgoing('failed', 1, { error: 'WAHA refused the message: HTTP 400' });
      }
      const waha = fakeWaha({});

      await watchdog(waha.client).run();

      expect(waha.asked).not.toContain('restart');
    });

    it('stops restarting for send failures at the ceiling, though the session works', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      const base = Date.now();
      for (let n = 0; n < RESTARTS_MAX + 1; n += 1) {
        const at = new Date(base + (n + 1) * (RESTART_INTERVAL_MS + MINUTE));
        for (let i = 0; i < 3; i += 1) {
          await outgoing('failed', 0, { occurredAt: new Date(at.getTime() - 1_000) });
        }
        const waha = fakeWaha({});
        await watchdog(waha.client).run(at);
        expect(waha.asked.includes('restart')).toBe(n < RESTARTS_MAX);
      }
      expect(await watched()).toMatchObject({ session: 'WORKING', restartsInRow: RESTARTS_MAX });
    });

    it('clears the count of a send-failures restart once a message was taken after it', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      await watchdog(fakeWaha({}).client).run();
      expect(await watched()).toMatchObject({ restartsInRow: 1 });
      await outgoing('sent', 0);

      await watchdog(fakeWaha({}).client).run(new Date(Date.now() + MINUTE));

      expect(await watched()).toMatchObject({ restartsInRow: 0 });
    });

    it('keeps the count of a send-failures restart through a fall of the session after it', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      await watchdog(fakeWaha({}).client).run();
      const start = Date.now();
      const later = (n: number) => new Date(start + n * (RESTART_INTERVAL_MS + MINUTE));
      const fell = fakeWaha({ status: 'FAILED' });
      await watchdog(fell.client).run(later(1));
      expect(fell.asked).toContain('restart');

      await watchdog(fakeWaha({}).client).run(later(2));

      expect(await watched()).toMatchObject({
        session: 'WORKING',
        restartReason: 'send_failures',
        restartsInRow: 2,
      });
      await outgoing('sent', 0, { occurredAt: later(2) });
      await watchdog(fakeWaha({}).client).run(later(3));
      expect(await watched()).toMatchObject({ restartsInRow: 0 });
    });

    it('starts a row of its own when the session falls long after a send-failures restart', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      for (let i = 0; i < 3; i += 1) await outgoing('failed', 1);
      await watchdog(fakeWaha({}).client).run();
      const fell = fakeWaha({ status: 'FAILED' });

      await watchdog(fell.client).run(new Date(Date.now() + RESTART_ROW_MS + MINUTE));

      expect(fell.asked).toContain('restart');
      expect(await watched()).toMatchObject({ restartReason: 'session' });
    });

    it('stops restarting for silence at the ceiling, though the session works', async () => {
      await contacts.markConnected(new Date(Date.now() - 120 * MINUTE));
      stored = [
        { key: 'watchdog.silenceMinutes', value: 30 },
        { key: 'whatsapp.allowedNumbers', value: ['996700000001'] },
      ];
      const later = Date.now() + 100 * 24 * 60 * MINUTE;
      for (let n = 0; n < RESTARTS_MAX + 1; n += 1) {
        const waha = fakeWaha({});
        await watchdog(waha.client).run(new Date(later + n * 31 * MINUTE));
        expect(waha.asked.includes('restart')).toBe(n < RESTARTS_MAX);
      }
      expect(await watched()).toMatchObject({
        restartReason: 'silence',
        restartsInRow: RESTARTS_MAX,
      });
    });

    it('a session quiet longer than the setting allows, and never by default', async () => {
      await contacts.markConnected(new Date(Date.now() - 120 * MINUTE));
      // Events of other files may be stored: a run in the future is past all of them.
      const later = new Date(Date.now() + 100 * 24 * 60 * MINUTE);
      const byDefault = fakeWaha({});
      await watchdog(byDefault.client).run(later);
      expect(byDefault.asked).not.toContain('restart');

      stored = [
        { key: 'watchdog.silenceMinutes', value: 30 },
        { key: 'whatsapp.allowedNumbers', value: ['996700000001'] },
      ];
      const quiet = fakeWaha({});
      await watchdog(quiet.client).run(later);

      expect(quiet.asked).toContain('restart');
      expect(await watched()).toMatchObject({ restartReason: 'silence' });
    });

    it('stops restarting a session that three restarts did not bring back, until it works again', async () => {
      await contacts.markConnected(new Date(Date.now() - 600 * MINUTE));
      const at = (n: number) => new Date(Date.now() + n * (RESTART_INTERVAL_MS + MINUTE));
      for (let n = 0; n < RESTARTS_MAX; n += 1) {
        const waha = fakeWaha({ status: 'FAILED' });
        await watchdog(waha.client).run(at(n));
        expect(waha.asked).toContain('restart');
      }

      const refused = fakeWaha({ status: 'FAILED' });
      await watchdog(refused.client).run(at(RESTARTS_MAX));

      expect(refused.asked).not.toContain('restart');
      expect(await watched()).toMatchObject({ session: 'FAILED', restartsInRow: RESTARTS_MAX });
      await watchdog(fakeWaha({}).client).run(at(RESTARTS_MAX + 1));
      expect(await watched()).toMatchObject({ session: 'WORKING', restartsInRow: 0 });
      const again = fakeWaha({ status: 'FAILED' });
      await watchdog(again.client).run(at(RESTARTS_MAX + 2));
      expect(again.asked).toContain('restart');
    });

    it('records no restart WAHA refused', async () => {
      await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));

      await watchdog(fakeWaha({ status: 'FAILED', restart: 'refuse' }).client).run();

      expect(await watched()).toMatchObject({ restartedAt: null, restartReason: null });
      expect(lines).toContainEqual({
        message: 'whatsapp session not restarted: WAHA refused',
        fields: { session: 'FAILED', reason: 'session' },
      });
    });
  });

  it('forgets what it knew of a number unlinked from the phone', async () => {
    await contacts.markConnected(new Date(Date.now() - 60 * MINUTE));
    await contacts.save({ number: '996800000001', lid: null, preexisting: true });

    // The row's time is the database's clock, the run's is Node's: a second ahead, so the row is
    // older than the run however close the two clocks are.
    await watchdog(fakeWaha({ status: 'SCAN_QR_CODE' }).client).run(new Date(Date.now() + 1_000));

    expect(await contacts.connectedAt()).toBeUndefined();
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, '996800000001')),
    ).toEqual([]);
  });

  describe('a session that works', () => {
    it('gives the held messages back, and asks for the reconcile once it came back', async () => {
      await watchdog(fakeWaha({ status: 'FAILED' }).client).run();
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({}).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeNull();
      expect(await reconcileJobs()).toBe(1);
      expect(lines).toContainEqual({
        message: 'held messages given back',
        fields: { released: 1 },
      });
    });

    it('gives back no message held for a refused send within the hour, even when WAHA reports no restriction', async () => {
      await restrictChannel(db, 'whatsapp', 'timelock');
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({ timelock: NONE, capping: NONE }).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
      expect(await watched()).toMatchObject({ restriction: 'timelock' });
      const jobs = await db.execute<{ id: string }>(
        sql`SELECT id FROM pgboss.job WHERE name = 'message.send' AND data->>'messageId' = ${held}`,
      );
      expect(jobs.rows).toHaveLength(0);
    });

    it('does not shorten a restriction a send recorded: an earlier end, or none, from WAHA', async () => {
      await restrictChannel(db, 'whatsapp', 'timelock');
      const held = await outgoing('queued', 1, { heldAt: new Date() });
      const sixMinutes = new Date(Date.now() + 6 * MINUTE);

      await watchdog(
        fakeWaha({ timelock: { active: true, until: new Date(Date.now() + 5 * MINUTE) } }).client,
      ).run();
      await watchdog(fakeWaha({ timelock: NONE }).client).run(sixMinutes);
      let [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);

      await watchdog(fakeWaha({ capping: { active: true, until: null } }).client).run(sixMinutes);
      await watchdog(fakeWaha({}).client).run(new Date(Date.now() + 10 * MINUTE));
      [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
      expect((await watched())!.restrictedUntil!.getTime()).toBeGreaterThan(
        Date.now() + 50 * MINUTE,
      );
    });

    it('keeps holding the messages to new contacts while WhatsApp restricts the number', async () => {
      const until = new Date(Date.now() + 60 * MINUTE);
      const held = await outgoing('queued', 1, { heldAt: new Date() });

      await watchdog(fakeWaha({ timelock: { active: true, until } }).client).run();

      const [row] = await db.select().from(messages).where(eq(messages.id, held));
      expect(row!.heldAt).toBeInstanceOf(Date);
    });

    it('asks for the reconcile every period, not more often', async () => {
      await watchdog(fakeWaha({}).client).run();
      expect(await reconcileJobs()).toBe(1);
      await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'channel.reconcile'`);
      await watch.markReconciled('whatsapp', new Date());

      await watchdog(fakeWaha({}).client).run();
      expect(await reconcileJobs()).toBe(0);

      await watchdog(fakeWaha({}).client).run(new Date(Date.now() + 5 * MINUTE));
      expect(await reconcileJobs()).toBe(1);
    });
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run apps/api/test/whatsapp-watchdog.int-spec.ts`

Expected: FAIL. `Test Files  1 failed (1)` и `Tests  2 failed | 27 passed (29)`: `keeps the count of a send-failures restart through a fall of the session after it` — `AssertionError: expected { channel: 'whatsapp', …(9) } to match object { session: 'WORKING', …(2) }`: получено `"restartReason": "session"` и `"restartsInRow": 0` вместо `"send_failures"` и `2`. Второй — `starts a row of its own when the session falls long after a send-failures restart`: `ConversationsDataError: could not record the watch of a channel: RangeError` — `RESTART_ROW_MS` ещё не экспортирован (`undefined`), время запуска — `Invalid Date`; после шага 3 проходит.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/channels/channel-watch.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { type AnyColumn, and, eq, inArray, isNotNull, type SQL, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db, Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type Channel,
  type ChannelRestriction,
  type ChannelSessionState,
  type ChannelWatchRow,
  channelWatch,
  conversations,
  messages,
  type RestartReason,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';

/** Why message.send holds a message instead of sending it. */
export type HoldReason = 'session' | 'restriction';

/**
 * A fall of the session this soon after a restart for send failures or silence continues that row
 * of restarts (ChannelWatch.record); a later one starts a row of its own.
 */
export const RESTART_ROW_MS = 60 * 60_000;

/** What the watchdog saw of a channel, to record. */
export interface WatchedState {
  session: ChannelSessionState;
  restriction: ChannelRestriction | null;
  restrictedUntil: Date | null;
  /** A restart the watchdog made now, and why. */
  restart?: RestartReason;
  /** The restart made earlier for send failures or silence has done its work (see record). */
  recovered?: boolean;
}

/**
 * A conversation with a new contact, in WhatsApp's sense: one the account had no chat with before
 * it was connected (`preexisting`), and that none of our messages reached yet. WhatsApp's limits of
 * errors 463 and 475 are on messages to such contacts (stage 3, part 5: checked on the live number
 * in part 4).
 */
function isNewContact(conversationId: AnyColumn | string): SQL {
  return sql`not exists (
    select 1 from ${conversations} c
    where c.id = ${conversationId} and (c.preexisting or exists (
      select 1 from ${messages} m
      where m.conversation_id = c.id and m.direction = 'out'
        and m.status in ('sent', 'delivered', 'read')
    ))
  )`;
}

/** Whether a restriction is in force at `now`: no end known, or an end still to come. */
export function isRestricted(
  row: Pick<ChannelWatchRow, 'restriction' | 'restrictedUntil'>,
  now: Date,
): boolean {
  return (
    row.restriction !== null &&
    (row.restrictedUntil === null || row.restrictedUntil.getTime() > now.getTime())
  );
}

/**
 * Whether message.send holds the message of a conversation now, and why: the channel's session
 * does not work (as the watchdog last saw it), or WhatsApp restricts messages to new contacts and
 * the conversation is with one. Null: it goes. A channel the watchdog never saw is taken as working.
 * Read in the claim's transaction; nothing is locked.
 */
export async function holdOf(
  tx: Tx,
  channel: Channel,
  conversationId: string,
  now: Date,
): Promise<HoldReason | null> {
  const [row] = await tx
    .select({
      session: channelWatch.session,
      restriction: channelWatch.restriction,
      restrictedUntil: channelWatch.restrictedUntil,
    })
    .from(channelWatch)
    .where(eq(channelWatch.channel, channel));
  if (row === undefined) return null;
  if (row.session !== 'WORKING') return 'session';
  if (!isRestricted(row, now)) return null;
  const { rows } = await tx.execute<{ fresh: boolean }>(
    sql`select ${isNewContact(conversationId)} as fresh`,
  );
  return rows[0]?.fresh === true ? 'restriction' : null;
}

/**
 * A send ran into a restriction of WhatsApp: it is in force for an hour at least
 * (RESTRICTION_AFTER_SEND), longer when the watchdog reads a later end. A restriction of the same
 * kind or the other keeps the end already known when it is later.
 */
export async function restrictChannel(
  db: Db,
  channel: Channel,
  restriction: ChannelRestriction,
): Promise<void> {
  await withoutCustomerData('record a restriction of a channel', () =>
    db
      .insert(channelWatch)
      .values({
        channel,
        session: 'WORKING',
        sessionSince: sql`now()`,
        restriction,
        // WhatsApp refused a send: held for an hour at least, whatever /timelock and /capping say
        // meanwhile (they are informational) — a 463/475 is never retried blindly.
        restrictedUntil: sql`now() + interval '1 hour'`,
        checkedAt: sql`now()`,
      })
      .onConflictDoUpdate({
        target: channelWatch.channel,
        set: {
          restriction,
          restrictedUntil: sql`greatest(case when ${channelWatch.restrictedUntil} > now() then ${channelWatch.restrictedUntil} end, now() + interval '1 hour')`,
        },
      }),
  );
}

/**
 * What the watchdog knows of each channel (`channel_watch`, stage 3 part 5) and the messages held
 * for it. The watchdog records what it saw; message.send records a restriction a send ran into
 * (restrictChannel); the reconcile records how far it read; the alerts of the admin panel read it. Errors of the
 * database say nothing of the customers (withoutCustomerData).
 */
@Injectable()
export class ChannelWatch {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly queue: QueueService,
  ) {}

  /** What the watchdog last saw of the channel; undefined before its first run. */
  async read(channel: Channel): Promise<ChannelWatchRow | undefined> {
    const [row] = await withoutCustomerData('read the watch of a channel', () =>
      this.db.select().from(channelWatch).where(eq(channelWatch.channel, channel)),
    );
    return row;
  }

  /**
   * Records what the watchdog saw at `now`: the session (its time kept while it stays the same), a
   * restriction, a restart made now. Gives the row as written.
   */
  async record(channel: Channel, state: WatchedState, now: Date): Promise<ChannelWatchRow> {
    return withoutCustomerData('record the watch of a channel', () =>
      this.db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(channelWatch)
          .where(eq(channelWatch.channel, channel))
          .for('update');
        // A restriction recorded meanwhile (a send ran into 463/475 while WAHA was asked) whose end
        // is still ahead is not lifted by a reading that says none.
        const aheadEnd =
          before?.restrictedUntil != null && before.restrictedUntil.getTime() > now.getTime()
            ? before.restrictedUntil
            : null;
        const kept = state.restriction === null && aheadEnd !== null && before !== undefined;
        // A reading never shortens an end still ahead (a send's, or one recorded earlier).
        const later =
          state.restrictedUntil !== null &&
          (aheadEnd === null || state.restrictedUntil.getTime() >= aheadEnd.getTime())
            ? state.restrictedUntil
            : aheadEnd;
        // A session that works again clears the count of restarts in a row, unless the last restart
        // was for send failures or silence: those are made while it works, and are cleared only by
        // what they were for (state.recovered) — otherwise RESTARTS_MAX would not bound them.
        const reset =
          state.session === 'WORKING' &&
          state.restart === undefined &&
          (before?.restartReason === undefined ||
            before.restartReason === null ||
            before.restartReason === 'session' ||
            state.recovered === true);
        // A restart for the session's sake within a row that began for send failures or silence
        // keeps that reason: the row is cleared only by what it began for, not by the session
        // working again after it fell meanwhile (part 5 «Итоги», part 7) — otherwise every fall
        // would start RESTARTS_MAX anew while the sends still fail. The alert names that reason.
        const unfinished =
          before !== undefined &&
          (before.restartReason === 'send_failures' || before.restartReason === 'silence') &&
          before.restartsInRow > 0 &&
          before.restartedAt !== null &&
          now.getTime() - before.restartedAt.getTime() < RESTART_ROW_MS;
        const values = {
          session: state.session,
          sessionSince:
            before !== undefined && before.session === state.session ? before.sessionSince : now,
          restriction: kept ? before.restriction : state.restriction,
          restrictedUntil: kept
            ? before.restrictedUntil
            : state.restriction === null
              ? null
              : later,
          restartedAt: state.restart === undefined ? (before?.restartedAt ?? null) : now,
          restartReason:
            state.restart === undefined || (state.restart === 'session' && unfinished)
              ? (before?.restartReason ?? null)
              : state.restart,
          restartsInRow: reset
            ? 0
            : (before?.restartsInRow ?? 0) + (state.restart === undefined ? 0 : 1),
          checkedAt: now,
        };
        await tx
          .insert(channelWatch)
          .values({ channel, ...values })
          .onConflictDoUpdate({ target: channelWatch.channel, set: values });
        return { channel, ...values, reconciledAt: before?.reconciledAt ?? null };
      }),
    );
  }

  /** The reconcile read everything up to `at`. */
  async markReconciled(channel: Channel, at: Date): Promise<void> {
    await withoutCustomerData('record the reconcile of a channel', () =>
      this.db
        .update(channelWatch)
        .set({ reconciledAt: at })
        .where(eq(channelWatch.channel, channel)),
    );
  }

  /**
   * Gives the held messages of the channel back to message.send (spec, section 11: the queue is
   * sent once the session works again): a job each, in the transaction that clears their mark.
   * `exceptNewContacts`: WhatsApp still restricts messages to new contacts — theirs stay held.
   * Returns how many were given back.
   */
  async releaseHeld(channel: Channel, exceptNewContacts: boolean): Promise<number> {
    return withoutCustomerData('release the held messages', () =>
      this.db.transaction(async (tx) => {
        const released = await tx
          .update(messages)
          .set({ heldAt: null, typingUntil: null, sendingUntil: null })
          .where(
            and(
              isNotNull(messages.heldAt),
              eq(messages.channel, channel),
              eq(messages.status, 'queued'),
              exceptNewContacts ? sql`not ${isNewContact(messages.conversationId)}` : undefined,
            ),
          )
          .returning({ id: messages.id });
        // In the order they were written: the update gives its rows in no order.
        const ordered = await tx
          .select({ id: messages.id })
          .from(messages)
          .where(
            inArray(
              messages.id,
              released.map((m) => m.id),
            ),
          )
          .orderBy(messages.occurredAt, messages.id);
        for (const message of ordered) {
          await this.queue.enqueue(messageSendQueue, { messageId: message.id }, { tx });
        }
        return released.length;
      }),
    );
  }

  /** How many messages of the channel are held now. */
  async heldCount(channel: Channel): Promise<number> {
    const [row] = await withoutCustomerData('count the held messages', () =>
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            isNotNull(messages.heldAt),
            eq(messages.channel, channel),
            eq(messages.status, 'queued'),
          ),
        ),
    );
    return row?.count ?? 0;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/whatsapp-watchdog.int-spec.ts apps/api/test/channel-watch-tables.int-spec.ts apps/api/test/alerts-api.int-spec.ts`

Expected: PASS. `Test Files  3 passed (3)` и `Tests  54 passed (54)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  176 passed (176)` и `Tests  2297 passed (2297)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/channel-watch.ts apps/api/test/whatsapp-watchdog.int-spec.ts
git commit -m "fix(watchdog): a fall of the session does not clear a row of restarts begun for send failures or silence" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 7: Документы

README — ожидание порядка, ряд перезапусков, пульс и 4429, свой чат, пустая сторона, `listed`. Общий план этапа — строка части 7 в разделе 4 и подраздел «Переносы из части 7 (план)»: что закрыто кодом, что ушло в этап 6 (`LATERAL`), что ждёт наблюдений живой проверки (ключ сессии, удаление записи форм, выкладка `waha`, постраничная сверка, `outcomeUnknown`). Этот план — в папку этапа.

**Files:**
- Modify: `README.md` (весь файл), `docs/superpowers/plans/2026-10-09-stage-3/README.md` (весь файл: строка части 7, «Переносы из части 7 (план)»)
- Create: `docs/superpowers/plans/2026-10-09-stage-3/07-end-to-end.md` (этот план; кладёт координатор до выполнения задачи — исправленный после проверки текст)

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
- Задачи каналов (раздел «Диалоги»): `webhook.process` — прочитать сохранённое событие канала (минута на попытку, повторы по умолчанию), `media.fetch` — скопировать файл вложения (одна задача на файл за раз: `policy: 'exclusive'` по id вложения), `message.send` — отправить исходящее (до пяти повторов, от 10–20 с до 160–320 с), `whatsapp.contacts` — узнать у WAHA LID разрешённых номеров и `preexisting` (раз в 10 минут, при включении сессии и при изменении списка; одна выполняется и одна ждёт — `stately`, у расписания и у постановки из кода один ключ), `channel.watchdog` — сторож канала (раз в минуту, без повторов), `channel.reconcile` — сверка (её ставит сторож; одна за раз, повторы по умолчанию). Данные этих задач — только UUID записей или ничего.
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
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Группа «WhatsApp»: разрешённые номера (`whatsapp.allowedNumbers`) — до 20 номеров в международном формате, хранятся цифрами без `+` (`996555123456`; `PhoneNumberSchema` и `normalizePhoneNumber` в `packages/contracts/src/phone-numbers.ts`), каждый один раз; по умолчанию список пуст (раздел «Диалоги»). В форме админки номера вводятся по одному в строке, с `+`, пробелами, скобками и дефисами; повтор убирается, строка, которая не номер, называется по её номеру. Там же — возраст сообщения, старше которого AI не отвечает (`whatsapp.maxReplyAgeMinutes`, 1–1440 мин, по умолчанию 30), и темп номера (часть 6, раздел «Диалоги»): исходящих в минуту (`whatsapp.sendsPerMinute`, 1–30, 6), сообщений одному клиенту в час (`whatsapp.sendsPerContactHour`, 1–120, 20), пауза между исходящими одного диалога (`whatsapp.pauseSeconds`, 0–600 с, 5) и случайная добавка к ней (`whatsapp.pauseJitterSeconds`, 0–600 с, 5), минимум и предел «печатает» (`whatsapp.typingMinSeconds`, 0–30 с, 2; `whatsapp.typingMaxSeconds`, 0–60 с, 8; предел 0 — ответы без «печатает»). Группа «Сторож и сверка» (раздел «Диалоги»): порог тишины канала (0–1440 мин, по умолчанию 0 — не перезапускать из-за тишины), период сверки (1–60 мин, 5), сбоев отправки подряд до перезапуска сессии (1–20, 3). Остальные группы спецификации (AI, темп ответа и другие) добавят их части и этапы.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей.

## Ошибки

- Раздел «Ошибки» админки — только для `admin`: вкладка «Поставщики» (сбои запросов к поставщикам), вкладка «Задачи» (задачи в очереди `dead-letter`) и вкладка «Доставка» (сообщения клиентам, которые не ушли, — этап 3, часть 6). Сбои инструментов AI добавит этап 4 — своим списком рядом. Страница грузится при первом открытии, как остальные разделы (`lazySection`, раздел «Админка»).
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
- `ConversationModes` (`conversation-modes.ts`): `takeOver` (менеджер берёт диалог: `human`, назначен он, неотправленные ответы AI отменяются), `returnToAi` (`ai`, без ответственного), `close` (закрыт и прочитан; следующее сообщение клиента открывает его снова), `markRead`. Каждое действие — одна транзакция, которая блокирует строку диалога своим обновлением; повтор ничего не меняет (`unchanged`), нет диалога — `missing`.

- **Каналы (этап 3, части 2–3): общий конвейер.** Канал — это `ChannelIntake` в web (приём webhook: подпись, конверт, допуск чата) и `ChannelGateway` в worker (что значит сохранённое событие, новый идентификатор исходящего, «печатает», отправка, файл вложения), `apps/api/src/channels/`. WhatsApp — только через WAHA (`apps/api/src/channels/whatsapp/`): приём — `WahaIntake`, шлюз — `WahaGateway` над `WahaClient` (вызовы API WAHA 2026.9.2 с ключом в заголовке `X-Api-Key`, без перенаправлений — ключ не уходит туда, куда они ведут; ошибка называет операцию и HTTP-статус, но не адрес, чат или текст). Шлюз есть у worker, когда заданы `WAHA_URL` и `WAHA_API_KEY`; без них WhatsApp не подключён. Интеграционные тесты подключают свой канал (`apps/api/test/support/test-channel.ts`) или поддельный WAHA (`fake-waha-server.ts`, формы событий — `waha-events.ts` по OpenAPI).
- **WAHA.** Одна сессия `default`; её конфигурация — в коде (`waha-session-config.ts`): имя устройства `Chrome (Amin)`, `ignore` для статусов, групп, каналов и рассылок (первый фильтр; приём отбрасывает их и сам), хранилище GOWS — сообщения, чаты, контакты (без групп и меток), один webhook на `WAHA_WEBHOOK_URL` с событиями `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`, подписью `WAHA_WEBHOOK_HMAC_KEY` и повторами `exponential` (2 с, 5 попыток). LID разрешённых номеров и пометку `preexisting` хранит `whatsapp_contacts` (только номера из списка; задача `whatsapp.contacts` — `GET /lids/pn/{номер}` и одно сообщение чата до момента подключения), момент первого подключения — `whatsapp_session` (по событию `session.status` = `WORKING`; миграция `0015_whatsapp_channel`). Отвязка номера стирает оба.
- **Приём.** `POST /api/webhooks/:channel` (сейчас — `whatsapp`; другой канал — 404) без сессии и без проверки `Origin` (`@AnyOrigin()`): его защищает подпись. Тело JSON на этом маршруте приходит в обработчик байтами, как пришло (`@RouteConfig({ rawBody: true })`; разборщики тела — в `create-http-app.ts`, на остальных маршрутах разбор прежний), предел — 1 МиБ. Порядок: подпись WAHA (`X-Webhook-Hmac` — HMAC-SHA512 тела в hex, `X-Webhook-Hmac-Algorithm: sha512`, ключ — `WAHA_WEBHOOK_HMAC_KEY`; нет ключа, нет подписи или она неверна — 401, ничего не хранится) → конверт (`id`, `event`, `session`, `payload`) → сессия `default` → вид события (хранятся `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction` и `session.status` — последний без чата; доставка старше 7 дней — `stale`) → чат: собеседник — `from`, у своих сообщений `to`, а где движок оставляет его пустым (GOWS: `to` всегда `null`, проверено на живом номере 2026-10-11), — чат из идентификатора сообщения `true_<чат>_<id>` (`chatIdOf`; `from` своего сообщения — сам аккаунт и чатом не бывает); у удаления — из сообщения `after`. Чат с самим аккаунтом (номер или LID из `me` конверта) отбрасывается всегда (`own-chat`), даже если номер в списке; чтение события и сверка, которые `me` не знают, узнают этот чат по своему сообщению, у которого `from` (сам аккаунт) называет того же клиента, что и чат (`isSelfChat`), и ничего из него не хранят (часть 7). Чат должен быть номером из `whatsapp.allowedNumbers` (`@c.us` или `@s.whatsapp.net`). Чат по LID допускается, только если это LID разрешённого номера (`LidDirectory` читает `whatsapp_contacts` не чаще раза в 30 с на все события) и номер всё ещё в списке. Группы, статусы, каналы, рассылки, неизвестный LID, чат неизвестного вида и номер не из списка **отбрасываются**: ответ тот же — 200 `{ ok: true }`, в базе, очереди и журнале ничего, только счётчик `DroppedChannelEvents` — раз в минуту строка `channel events dropped` со счётами по каналу, виду события и причине, без номеров, чатов и текста. Отброшенное событие не стоит ни одного запроса к базе: список читается из кеша настроек. Принятое — одна транзакция: строка `channel_events` (конверт без `me` — номера самого аккаунта — и `environment`; повтор того же `id` события ничего не пишет) и задача `webhook.process`; в журнале — `channel event stored` с нашим id события и видом.
- **Запись форм событий** (этап 3, часть 4; `EventShapes`, `apps/api/src/channels/whatsapp/event-shapes.ts`): временная диагностика проверки на живом номере — какие поля и каких типов на самом деле приходят в webhook WAHA (формы OpenAPI и GOWS расходятся). По умолчанию выключена. Включается на сервере командой внутри контейнера web: `cd /opt/amin && sudo -u deploy docker compose exec -T web node dist/waha-shapes.js on [минуты]` (по умолчанию 15, не больше 60, потом выключается сама); `… show` — что записано, `… off` — выключить и забыть. Хранится только в памяти процесса web: не больше 100 разных форм (события остальных только считаются), форма забывается через час после последнего появления, всё — при `off` и перезапуске web. Форма — имена полей, типы значений, «да/нет», слова закрытых наборов (вид события, движок, `source`, MIME-тип) и идентификаторы чатов и сообщений, где каждая цифра заменена на `9`, а каждая буква — на `x` (кроме `true`/`false` и сервера после `@`); ни номера, ни имени, ни текста, ни адреса файла; рядом — что стало с событием (принято или причина отбрасывания) и сколько таких пришло. Команда — `POST /api/webhooks/whatsapp/shapes`: только с адреса самого контейнера (127.0.0.1; другой адрес — 404), с подписью ключом `WAHA_WEBHOOK_HMAC_KEY`, как у webhook (иначе 401), и не старше минуты; из интернета маршрут закрыт Caddy (`/api/webhooks/…`), в журнал запрос не пишется.
- **Чтение события** (`webhook.process`, `ChannelEventProcessor`): шлюз канала переводит событие в изменения (сообщение клиента, сообщение с телефона, правка, удаление, статус, реакция клиента, «сессия работает»); у WhatsApp — `WahaEventReader` по схемам OpenAPI (только документированные поля, `_data` движка не читается; `from` и `to` могут быть пустыми — `null`, без поля или `""` (GOWS), — чат берётся так же, как при приёме, `chatIdOf`, а событие без чата — форма, которую шлюз не читает): клиент — номер и его LID, номер первым; сообщение старше первого подключения номера не добавляется (история не импортируется); контакт с перепиской до подключения начинает диалог в режиме `human` (`preexisting`); файл описывается по `media.mimetype` (WAHA сам медиа не скачивает); статусы — только наших сообщений; реакция с телефона не хранится. Если номер — одного клиента, а LID — другого, в журнал пишется предупреждение с UUID клиентов, их записывает слой данных — со своей проверкой списка (вторая линия). Идентификатор сообщения — в одной форме: `canonicalMessageId` (`apps/api/src/channels/whatsapp/waha-ids.ts`) отрезает приставку `true_/false_<чат>_` и участника группы. Сообщению с файлами — задача `media.fetch` на каждый ещё не сохранённый файл. Изменение сообщения, которого ещё нет (правка, удаление, статус или реакция обогнали своё сообщение), повторяется, пока событию меньше 2 минут (`ChannelEventNotReadyError`), но не на последней попытке; потом ничего не меняет (`missing` в журнале). Сообщение клиента старше `whatsapp.maxReplyAgeMinutes` к моменту записи (WAHA доставил поздно, нашла сверка) — «позднее»: диалог в режиме `ai` получает пометку `attention = 'late_message'`, ответ AI в него не ставится (`late`), пометку снимает менеджер — взяв диалог, вернув его AI, закрыв или ответив из админки. Сообщение с телефона старше последней смены режима (`conversations.mode_changed_at`: менеджер вернул диалог AI позже) записывается, но режим не меняет и ответы AI не отменяет. Повтор сообщения (повтор доставки, эхо нашей отправки, сверка) узнаётся по `external_id` без блокировок. Событие формы, которой шлюз не знает, сразу уходит в «Ошибки» с нашим id события; `session.status` = `SCAN_QR_CODE` (номер отвязан, в том числе с телефона) стирает момент подключения и LID, известные до этого события. Событие отмечается `processed_at` в конце: повтор до этого применяет его ещё раз, ничего не удваивая.
- **Файлы** (`media.fetch`, `MediaFetcher`): файл копируется из канала сразу, потоком, в хранилище `FileStorage` (`apps/api/src/files/`); пока S3 нет — каталог `MEDIA_DIR` на сервере (`LocalFileStorage`: запись во временный файл и переименование; ключ — `<канал>/<год>/<месяц>/<id вложения>`, без данных клиента). Не больше 25 МиБ (`MEDIA_MAX_BYTES`) и 15 с на попытку. У WhatsApp файл запрашивается у WAHA для этого сообщения (`GET /api/default/chats/{чат}/messages/{id}?downloadMedia=true`), затем скачивается по его адресу — только с адреса самого WAHA (`<WAHA_URL>/api/files/…`), ключ другому хосту не уходит. Файл, которого у канала уже нет, и слишком большой — вложение `failed` с причиной; другой сбой повторяется, последняя попытка тоже отмечает `failed`; без `MEDIA_DIR` — `failed` и задача в «Ошибках». Для контакта не из списка файл не забирается.
- **Исходящие.** `OutgoingMessages.queueReply` (ответ AI — этап 4, ответ менеджера — часть 6): под блокировкой строки диалога, только контакту из списка и только в существующий диалог (система не пишет первой) — сообщение `queued` и задача `message.send` в одной транзакции. Ответ менеджера переводит диалог в `human` и отменяет неотправленные ответы AI; ответ AI в диалог `human` не ставится. `message.send` (`MessageSender`) сначала берёт у канала идентификатор сообщения и сохраняет его в `external_id`: каждая попытка отправляет тот же, а эхо нашей отправки от WAHA (`true_…`) находит его и считается повтором, а не сообщением с телефона. Затем короткая транзакция захвата — строка диалога, потом строка сообщения (тот же порядок, что у `ConversationModes` и сообщения с телефона): дальше идёт только сообщение, всё ещё `queued`; ответ AI в диалоге, который взял менеджер, — `cancelled`; клиент без номеров из списка — `failed`, а канал получает только номера клиента из списка. Ответ идёт как у человека: первая задача (после темпа) отмечает `typing_until` и показывает «прочитано» и «печатает…» (`sendSeen`, `startTyping`), вторая — в момент `typing_until` (пауза по длине ответа, 2–8 с и до 1,5 с случайно) — `stopTyping`, `sendText` с заранее выданным `id` и присутствие `offline`. Перед отправкой захват берёт аренду `sending_until` (60 с): вторая задача того же сообщения в это время ждёт её конца, поэтому пересекающиеся задачи отправляют один раз; в той же транзакции ставится задача-сторож на конец аренды. Сразу перед вызовом канала сообщение перечитывается: если менеджер взял диалог после захвата, ответ AI не уходит. Затем `sent` (и тогда, когда менеджер отменил ответ во время вызова: канал его уже получил). Аренда, оставшаяся после попытки, которая не сообщила исхода (worker убит, база недоступна между отправкой и записью), — `failed` с причиной «an attempt to send it ended without an answer; it is not sent again»: второй раз сообщение вслепую не уходит (повтор с тем же `id` в WAHA проверяется в части 4). Отказ канала навсегда — `failed` и задача сразу в «Ошибках»; другой сбой повторяется, последняя попытка отмечает `failed`. Причина сбоя — фраза о канале, без номера и текста. **Удержание** (часть 5): пока сессия по последней проверке сторожа не работает — или WhatsApp ограничил номер (ошибки 463, 475, `/timelock`, `/capping`), а диалог с новым контактом (не `preexisting` и ни одно наше сообщение до него не дошло), — сообщение не отправляется и не проваливается: остаётся `queued` с `held_at` и без задачи; ответ WAHA 463 или 475 на отправку тоже удерживает сообщение и записывает ограничение. Сторож возвращает удержанные сообщения в очередь, когда канал снова может их принять (спецификация, раздел 11: «после нового QR-кода очередь отправляется»).
- **Темп** (`send-pace.ts`; ответ, который «печатается», считается ушедшим в момент отправки): настройки группы «WhatsApp» (часть 6; `paceOfSettings`, из кеша настроек для каждого сообщения) — по умолчанию не больше 6 исходящих номера в минуту, 20 одному контакту в час, пауза 5–10 с между исходящими одного диалога и «печатает» 2–8 с по длине ответа и до 1,5 с случайно (стартовые значения `SEND_PACE`, вопрос 7 спецификации). Темп читается и занимается под блокировкой канала (`pg_advisory_xact_lock`, `paceLockName`): несколько worker считают сообщения друг друга. Сообщения одного диалога уходят по порядку записи: более позднее ждёт, пока раньше записанное, ещё не начатое и не удержанное, не начнёт «печататься», — смотрит снова через 2 с, а чем дольше ждёт, тем реже (половина прождённого, не реже раза в 15 с; `orderWait`). Сообщение сверх предела не ждёт внутри задачи: в той же транзакции захвата ставится новая задача `message.send` со временем старта, когда предел позволит. Ответ AI, который менеджер забрал, пока клиент видел «печатает…», — задача конца «печати» снимает индикатор (`ChannelGateway.abandon`: `stopTyping` и `offline`). Список номеров в захвате читается через его же транзакцию (`SettingsService.current(ключ, tx)`), а не вторым соединением пула. Время исходящего (`occurred_at`) — момент отправки. Запросы темпа и отмены ответов AI идут по индексам миграции `0014_messages_send_indexes` (`messages (status, occurred_at) WHERE direction = 'out'` и `messages (conversation_id) WHERE status = 'queued'`).
- **Раздел «Каналы»** (только `admin`; `GET /api/channels/whatsapp`, `GET …/qr`, `POST …/start`, `…/restart`, `…/logout`; `WhatsAppSessionAdmin`): состояние сессии WAHA и момент подключения — без номера и имени аккаунта; QR-код (PNG, пока сессия ждёт его; обновляется сам); «Подключить» создаёт сессию или заново записывает её конфигурацию из кода и запускает её; «Перезапустить»; «Отвязать номер» (`logout`, с подтверждением) стирает момент подключения и LID — и тогда, когда WAHA отказал в отвязке (4xx). Каждое действие — после проверки администратора под блокировкой доступа (`underAdminAccessLock`), вызов WAHA — вне транзакции; в журнале — кто и что, без ключей и номера. WAHA не ответил — 424 `CHANNEL_UNAVAILABLE`, не настроен — 409 `CHANNEL_NOT_CONFIGURED`.
- **Сторож** (`channel.watchdog`, `WhatsAppWatchdog`, раз в минуту): спрашивает у WAHA состояние сессии, а когда она работает — ограничения WhatsApp на новые контакты (`GET /api/sessions/default/timelock` и `…/capping`), и записывает увиденное в `channel_watch` (миграция `0016_channel_watch`: состояние и с какого момента, ограничение и время его снятия, последний перезапуск и причина, докуда дошла сверка). WAHA не ответил — состояние `unavailable`, не сбой задачи. Сессию привязанного номера перезапускает (`restart`), если она `STOPPED` или `FAILED`, запускается дольше 3 минут, отправки не прошли подряд `watchdog.sendFailuresBeforeRestart` раз после последней принятой (отказ из-за списка номеров не считается) или событий разрешённых чатов нет дольше `watchdog.silenceMinutes` (0 — никогда); не чаще раза в 10 минут, никогда при ограничении WhatsApp и никогда в ожидании QR-кода (это работа для человека с телефоном). После 3 перезапусков подряд, не вернувших сессию, сторож только оповещает, пока она не заработает; ряд, начатый перезапуском по сбоям отправки или по тишине, сбрасывает только то, ради чего он начат (канал принял сообщение, пришло событие разрешённого чата), — и тогда, когда сессия между ними падала и перезапускалась (оповещение называет причину ряда). Сессия в ожидании QR-кода при известном моменте подключения — номер отвязан: момент подключения и LID стираются. Пока сессия работает, сторож возвращает удержанные сообщения (новым контактам — только без ограничения) и ставит сверку: сразу после восстановления и раз в `watchdog.reconcileMinutes`. В журнале — состояния, причины и счёты, без номеров.
- **Сверка** (`channel.reconcile`, `WhatsAppReconciler`): читает последние сообщения только чатов номеров из списка — `<номер>@c.us` и `<LID>@lid`, если WAHA дал номеру LID (`GET /api/default/chats/{чат}/messages`, до 100, по времени, без файлов), за окно от конца прошлой сверки минус 10 минут (первая — час назад), не раньше первого подключения номера и не дальше суток. Сообщение, которого нет в базе (сравнение по `external_id` без блокировок), становится событием `message.any` с `source_id` `reconcile:<id>` (только читаемые поля, без `_data`) и задачей `webhook.process` в одной транзакции — дальше оно читается как любое: снова список, история до подключения не добавляется, «позднее» получает пометку для менеджера, файл забирается. Сверка только добавляет: правки и удаления во время разрыва не восстанавливаются. Сбой одного номера не мешает остальным; задача проваливается в конце и повторяется, окно не сдвигается.
- **Оповещения** (`GET /api/alerts`, любой вошедший менеджер; `ChannelAlerts`): из `channel_watch`, без вызова WAHA и без данных аккаунта — WAHA не отвечает, сессия не работает (остановлена, сбой, запускается дольше 3 минут), номер не привязан, ограничение WhatsApp со временем снятия, перезапуск сторожем за последние 15 минут с причиной, сторож не проверял дольше 3 минут; плюс число удержанных сообщений. Админка показывает их над каждой страницей и перечитывает, когда живые обновления говорят, что они изменились, и раз в 5 минут (раздел «Админка»).
- **Раздел «Диалоги»** (часть 6; любой вошедший менеджер, `apps/api/src/conversations/conversations.controller.ts`, `ConversationsReader`; контракты — `packages/contracts/src/conversations.ts`): только то, что хранится, то есть диалоги номеров из списка; WAHA не спрашивается. `GET /api/conversations?filter=open|mine|attention|closed&before=` — новые первыми по последнему сообщению, по 50, без `OFFSET` (индексы миграции `0017_conversation_lists`: по статусу, по ответственному, ждущие менеджера): клиент (имя, номер), режим, статус, ответственный, непрочитанное, пометка `attention`, последнее сообщение (до 120 символов) и `listed` — в списке ли номер сейчас, по правилу самого списка (`ContactAllowList.listedContacts`; номер, убранный из списка, оставляет свой диалог, но ответить ему нельзя). `GET /api/conversations/:id`, `GET /api/conversations/:id/messages?before=` — новые первыми, по 50: текст, прежние версии, «изменено», «удалено клиентом», статус и причина сбоя, удержание (`heldAt`), реакция, файлы. `POST /api/conversations/:id/messages` `{ text }` (до 4 096 символов) — ответ менеджера: через `OutgoingMessages` и очередь `message.send` с её темпом, арендой и проверкой списка; диалог переходит к менеджеру (назначается он, если никто не назначен), неотправленные ответы AI отменяются; номер не из списка — 409 `CONVERSATION_NOT_LISTED`, WhatsApp не настроен — 409 `CONVERSATION_CHANNEL_NOT_CONFIGURED`. `POST /api/conversations/:id/takeover`, `…/return-to-ai`, `…/close`, `…/read` — ответ: диалог как есть после действия; нет диалога — 404. Файлы — `GET /api/attachments/:id` (только сохранённый файл): картинки JPEG, PNG, WebP, GIF — на месте (`inline`), известные виды (аудио, видео, PDF) — своим типом и только скачиванием, остальное — `application/octet-stream` скачиванием; всегда `X-Content-Type-Options: nosniff` и `Content-Security-Policy: default-src 'none'; sandbox`; тип — из списков, а не из события канала как есть. Web читает файлы из того же `MEDIA_DIR`.
- **Живые обновления** (часть 6): база сама объявляет каждое изменение того, что показывают «Диалоги» и оповещения, — триггеры миграции `0018_change_notifications` на `conversations`, `messages`, `attachments`, `channel_watch` шлют `pg_notify('amin_changes', …)` при фиксации транзакции, какой бы процесс её ни сделал; в объявлении — только вид и UUID (`conversation.updated`, `message.created`, `message.updated`, `message.status`, `channel.status`), без номеров и текста. Web слушает их своим отдельным соединением (`ChangeListener`, `apps/api/src/realtime/`; соединение потеряно — снова через 1 с, потом реже, до 30 с, после восстановления всем вкладкам `resync`) и передаёт по WebSocket `/api/events` (`RealtimeServer`, библиотека `ws`): соединение принимается только со страницы своего сайта (`Origin`, как у `SameOriginGuard`, с учётом заголовков доверенного прокси) и с cookie действующей сессии менеджера, которому не нужно сменить пароль; не больше 10 вкладок одного менеджера. Раз в 30 с каждое соединение пингуется и его сессия перечитывается (один запрос на сессию, сколько бы вкладок у неё ни было): сессия кончилась — закрытие с кодом 4401. Клиент ничего не присылает (сообщение закрывает соединение). Работает с любым числом процессов web.
- Переменные (`.env.example`): `WAHA_URL` и `WAHA_API_KEY` — вместе или ни одной (адрес — только схема, хост и порт); `WAHA_WEBHOOK_URL` — куда WAHA шлёт webhook (по умолчанию `http://web:3000/api/webhooks/whatsapp`, мимо Caddy); `WAHA_WEBHOOK_HMAC_KEY` — не меньше 32 символов без пробелов (`openssl rand -hex 32`); `MEDIA_DIR` — абсолютный путь. На сервере их задаёт `deploy/compose.yaml` (раздел «Сервер и деплой»).

## Админка

- `apps/admin` — одностраничное приложение на React 19 и Mantine 9. Все тексты интерфейса — в `apps/admin/src/i18n/ru.ts`; второй язык добавляется вторым файлом с теми же ключами. Клиент API (`src/api/client.ts`) ходит на `/api` того же сайта с cookie сессии и любую неудачу превращает в `ApiRequestError` с `code` — в том числе ответ не в формате API (страница прокси, обрыв связи), поэтому страницы обрабатывают один тип ошибки. Ответ 401 на любой запрос — сессия кончилась: админка забывает менеджера и показывает форму входа, а после входа возвращает на ту же страницу. Ответ 403 `PASSWORD_CHANGE_REQUIRED` или `FORBIDDEN` заставляет заново спросить сервер о менеджере (и перейти к смене пароля или показать «Нет доступа»); разделы только для администратора скрыты из меню остальных и открываются им страницей «Нет доступа». Выход считается выполненным, только когда сервер его подтвердил: при сбое сеанс остаётся открытым, и админка говорит об этом.
- Разделы («Диалоги», «Поиск туров», «Менеджеры», «Поставщики», «Настройки», «Каналы», «Ошибки») загружаются отдельными файлами при первом открытии (`lazySection` в `apps/admin/src/app.tsx`; пока файл идёт — индикатор загрузки): вход и главная страница их не ждут, а новый раздел не утяжеляет основной файл. Раздел, который не открылся, не гасит админку (`SectionBoundary` в `apps/admin/src/layout/section-boundary.tsx`): меню остаётся, а на месте раздела — «Админка обновилась — обновите страницу.» с кнопкой «Обновить страницу», если его файла уже нет (вкладка, открытая до выкладки, просит файлы прежней сборки), или короткое сообщение при любой другой ошибке; другой пункт меню открывается заново. Основной файл сборки — около 390 КБ, сборка предупреждает о файле больше 1024 КБ.
- Над каждой страницей — оповещения каналов (`apps/admin/src/alerts/channel-alerts.tsx`, `GET /api/alerts` по живым обновлениям и раз в 5 минут): WhatsApp не работает — отвечайте с телефона, номер не привязан, ограничение WhatsApp с временем снятия, перезапуск сторожем, число исходящих, ждущих канала; администратору — ссылка на «Каналы». Пока всё в порядке или оповещения не прочитались — ничего; менеджеру, который должен сменить пароль, оповещения не запрашиваются.
- Раздел «Диалоги» (`apps/admin/src/pages/conversations-page.tsx`, `conversation-page.tsx`, `apps/admin/src/conversations/`) — у всех менеджеров: списки «Открытые», «Мои», «Ждут менеджера», «Закрытые» с непрочитанным, режимом, ответственным и пометками; диалог — сообщения сверху вниз с подгрузкой ранних, пометки «изменено» (прежние версии раскрываются), «удалено клиентом», реакция, файлы (картинки на месте, голосовые — проигрыватель, остальное — ссылка), статусы исходящих, «ждёт канала» и причина сбоя; «Взять себе», «Вернуть AI», «Закрыть диалог»; ответ менеджера. Открытый диалог отмечается прочитанным. Номер не из списка — поле ответа выключено.
- Живые обновления (`apps/admin/src/realtime/`): одна WebSocket на вкладку (`/api/events`) у вошедшего менеджера; событие заставляет перечитать то, что оно называет, через API; после разрыва — переподключение (1 с, дальше реже, до 30 с) и перечитывание всего; сервер закрыл соединение навсегда (сессия кончилась) — админка заново спрашивает, кто вошёл; вкладка сверх 10 у одного менеджера (код 4429) подключается снова через 30 с. Пока связи нет, в шапке — «Нет связи: обновления придут, когда она вернётся». Уведомления браузера (кнопка «Включить уведомления» в «Диалогах») — о новом сообщении клиента и о новом оповещении канала, только пока вкладка в фоне, без имени и текста клиента.
- В разработке (`pnpm dev`) админку отдаёт Vite на http://127.0.0.1:5173 и передаёт запросы `/api` (и WebSocket `/api/events`) на backend (порт 3000) с исходным заголовком `Host` — для браузера это один сайт, как в production, поэтому cookie и проверка `Origin` работают без исключений. Открывайте админку в разработке только по адресу http://127.0.0.1:5173: backend на порту 3000 может отдавать старую сборку из `apps/admin/dist`, оставшуюся от прежнего `pnpm build`, — на неё не смотрите. Войти можно учётной записью из `pnpm create-admin`.
- В production админку отдаёт сам web-процесс: собранная `apps/admin/dist` (`pnpm build`) раздаётся рядом с API — файлы из `assets/` с кешем на год (в имени хеш содержимого), `index.html` без кеша, любой другой путь вне `/api` (`/managers`, перезагрузка страницы) получает `index.html`, а неизвестный путь под `/api` и отсутствующий файл — ошибку 404 в формате API. Каталог задаёт `ADMIN_DIST_DIR`; без неё используется `apps/admin/dist`, если она собрана. Файлы сборки web находит при старте: после новой сборки админки перезапустите web. Файлы, чьё имя начинается с точки, не раздаются; карты исходников в сборку не попадают.
- Тесты админки — `apps/admin/src/**/*.spec.{ts,tsx}` в happy-dom, входят в `pnpm test`. Проверка в настоящем браузере — `pnpm e2e` (Playwright в установленном Google Chrome): нужен запущенный собранный сервер и учётная запись администратора с выданным паролем (сценарий ещё создаёт через раздел «Менеджеры» учётную запись менеджера и отключает её), адрес и данные передаются через `E2E_BASE_URL`, `E2E_EMAIL`, `E2E_PASSWORD` (всё вместе — свежая база, миграции, администратор, собранный web на порту 3100 и `pnpm e2e` — делает `bash scripts/e2e-smoke.sh`, его же запускает CI). Проверка меняет выданный пароль на новый, поэтому для каждого запуска `pnpm e2e` нужна новая учётная запись из `pnpm create-admin`.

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

Файлы `.env` и `connections.md` не попадают в Git. Реальные токены и ключи нельзя вставлять в код, тесты, документы и сообщения коммитов.
```

Замените содержимое `docs/superpowers/plans/2026-10-09-stage-3/README.md` целиком на:

```markdown
# Этап 3. Каналы и диалоги — общий план

> **Порядок работы изменён:** для всех частей и этапов действует `docs/superpowers/PROCESS.md` (план применяется один раз, без черновой сборки и повторных прогонов). Где этот документ описывает иначе — верен `PROCESS.md`.

Дата: 2026-10-09. Спецификация: `docs/superpowers/specs/2026-10-05-travel-platform-design.md` (этап 3 из раздела 16; разделы 3 «Устройство системы», 4 «Общение», 8 «Каналы», 9 «Админка», 10 «Задачи очереди», 11 «Сбои», 12 «Безопасность», 17 «Открытые вопросы»). Факты о WAHA — `docs/discovery/07-channels-refresh.md` (разделы 2–4, 6) и `04-waha-research.md`.

Этот документ заменяет черновик `stage-3-draft/README.md` (2026-10-08): этап 2 слит (`main` 3504a5b), его итоговый код известен, и владелец принял решения, которые меняют состав этапа.

**Решения владельца (2026-10-09), обязательные для этапа:**

1. **Instagram отложен** и из этапа 3 убран целиком: ни кода, ни маршрутов, ни задач документации, ни шагов владельца. Интерфейс канала остаётся общим, чтобы Instagram (или официальный API WhatsApp) добавлялся позже новым адаптером и миграцией, без переделки остального.
2. **WhatsApp — только через WAHA** (неофициальный шлюз, привязка по QR). Meta Business API в этапе не используется.
3. **Тестовый номер — личный WhatsApp владельца.** Обязательное условие — **список разрешённых номеров** (настройка администратора, по умолчанию пуст). Обрабатываются и хранятся только сообщения от этих номеров и к ним. Всё остальное — другие чаты, группы, статусы, каналы и рассылки — отбрасывается при получении: не сохраняется, не пишется в журнал с текстом или номером в открытом виде, не ставится в очередь, остаётся без ответа. Проверка списка идёт до любой записи. То же — для `message.ack`, `message.edited`, `message.revoked` и `message.reaction` чатов не из списка. Рабочий номер турфирмы подключается только на этапе 6.
4. **Риск блокировки.** Осторожный темп и пределы из спецификации остаются. **Владелец принял риск блокировки своего личного номера на время проверки** (2026-10-09).

Порядок подготовки и выполнения частей — как в этапе 2 (`../2026-10-07-stage-2/README.md`, вводная часть; `../2026-10-06-stage-1/README.md`, разделы 6–8): план пишется сразу с полным кодом; автор один раз применяет его к чистой копии `main` задача за задачей (настоящие выводы команд — в плане); затем построчная проверка; исправления по ней вносятся только правкой текста плана, без повторного прогона; затем выполнение.

## 1. Результат этапа

В конце этапа 3:

- в Compose (локально и на сервере) работает шлюз WAHA: движок GOWS, образ закреплён по хешу, порт не опубликован, обращение — только из внутренней сети; к нему один раз по QR привязан личный номер владельца;
- в разделе «Настройки» администратор ведёт список разрешённых номеров WhatsApp; пока список пуст, не обрабатывается ни один чат;
- события чатов не из списка (личная переписка владельца, группы, статусы, каналы, рассылки, а также подтверждения, правки, удаления и реакции в таких чатах) отбрасываются при получении — в базе, очереди и журналах от них остаётся только счётчик по видам событий без номеров и текста;
- сообщения разрешённых номеров сохраняются: клиенты, их идентификаторы (номер и LID), диалоги, сообщения, вложения; повтор события не создаёт второе сообщение;
- менеджер в разделе «Диалоги» видит список диалогов и переписку в реальном времени (WebSocket), отвечает из админки, берёт диалог на себя, возвращает его AI, закрывает;
- исходящие уходят через очередь в порядке «прочитано → печатает → пауза → ответ → не в сети», с темпом и повторами — и только на разрешённые номера; статусы доставки и прочтения приходят событиями и видны в переписке;
- сообщение, отправленное владельцем с телефона в разрешённый чат, сохраняется и переводит диалог в режим `human`; правки и удаления отображаются;
- раздел «Каналы» (только `admin`) показывает состояние WhatsApp, QR-код для привязки, перезапуск и отвязку сессии;
- сторож канала замечает потерю сессии и ограничения WhatsApp и оповещает администраторов в админке; сверка добирает пропущенные webhook сообщения — только разрешённых чатов.

В этап 3 не входят: Instagram (отложен владельцем), Meta Business API, ответы AI (этап 4: режим `ai` существует, диалог новых контактов создаётся в нём, но ответа нет), расшифровка голосовых и понимание фото (этап 5: вложения только сохраняются и показываются), рабочий номер турфирмы, список номеров-исключений спецификации и режим «все чаты» (этап 6).

## 2. Что известно до плана

- **Этап 2 слит** (`main` 3504a5b, 1596 тестов): реестр настроек в коде с журналом и кешем (`SETTINGS`, `SettingsService`), раздел «Ошибки» с задачами `dead-letter`, режим проверки worker при выкладке (`AMIN_RELEASE_CHECK`), ленивые разделы админки (`lazySection`), очистка `cleanup.run` раз в 15 минут.
- **WAHA проверен запуском** (`07`, раздел 4): `gows-arm-2026.9.2` стартует за ~3 с, всё бесплатно (`tier: CORE`), сессия доходит до `SCAN_QR_CODE` за ~1 с, QR меняется каждые ~20 с, без сканирования через ~2,5 мин — `FAILED`. Память в покое — 250–390 МиБ. Номер не привязывался.
- **Новое в WAHA, полезное этапу:** API ограничений (`/capping`, `/timelock`, `me.reachoutTimelock`); заранее заданный идентификатор исходящего (`id` в запросах отправки, `GET /api/{session}/new-message-id`); ключи API на сессию с областями действия.
- **Хранение сессии в PostgreSQL:** WAHA создаёт базу на каждую сессию и требует права на создание баз (`07`, раздел 3.6).
- **Что меняет личный номер владельца.** Это не «чистый» тестовый номер, а аккаунт с личной перепиской, группами и контактами. Отсюда:
  - WAHA присылает webhook по **всем** чатам аккаунта; фильтр по номеру на стороне WAHA нет. Отбрасывать нужно в нашем обработчике, до записи (решения в разделе 3);
  - у WAHA есть своё хранилище: при привязке GOWS по умолчанию синхронизирует всю доступную историю, чаты и контакты (`07`, раздел 3.2). Для личного номера глубина синхронизации ставится минимальной, хранилище сообщений GOWS выключается, если сверке оно не нужно; что WAHA всё же хранит — проверяется в части 4 и записывается;
  - по умолчанию WAHA сам скачивает медиа всех чатов во временный каталог (`WAHA_EVENTS_DOWNLOAD_MEDIA`); для личного номера автоматическое скачивание выключается или ограничивается — способ выбирается в части 3 по OpenAPI и подтверждается в части 4;
  - журнал контейнера WAHA может содержать идентификаторы чатов — уровень журнала WAHA снижается, содержимое журнала проверяется в части 4;
  - пометка `preexisting` (спецификация, раздел 8: «backend загружает список уже существующих чатов») для личного номера означает весь список контактов владельца. Поэтому список чатов целиком не загружается: проверяются только чаты разрешённых номеров;
  - в каждом событии WAHA есть поле `me` — номер самого владельца; конверт события сохраняется без `me` и `environment`.
- **LID.** Входящее может прийти от `…@lid` вместо номера. Список разрешённых — номера; поэтому LID каждого разрешённого номера узнаётся заранее (`GET /api/{session}/lids/pn/{номер}`, worker, при изменении списка и при переходе сессии в `WORKING`) и хранится рядом. Событие с LID, которого нет среди известных, отбрасывается (проверка «закрыта по умолчанию»).
- **Сервер:** `amin-prod`, IP 23.88.122.57, адрес `23-88-122-57.sslip.io`. Архитектура процессора определяет тег WAHA; проверяется по `uname -m`.

## 3. Технические решения этапа

| Что | Решение | Почему |
| --- | --- | --- |
| Каналы этапа | Только WhatsApp через WAHA. Перечень каналов в коде — `CHANNELS = ['whatsapp']`, в базе — `text` с проверкой; новый канал — адаптер за общим интерфейсом и миграция, расширяющая проверки | Решения владельца 1 и 2; общий интерфейс — спецификация, раздел 8 |
| Список разрешённых номеров | Настройка `whatsapp.allowedNumbers` (группа «WhatsApp»): до 20 номеров цифрами международного формата, без `+`; по умолчанию пуст — не обрабатывается ни один чат. Появляется в части 1 вместе с полем в разделе «Настройки» | Решение владельца 3. В части 1, а не в части первого приёма: список должен существовать, проверяться тестами и быть заполнен владельцем до того, как появится любой путь записи; слой данных сам отказывает контактам не из списка (`ConversationsStore`), и это вторая линия на случай ошибки в приёме, сверке или импорте `preexisting` |
| Проверка списка | Две линии. Первая — обработчик webhook (части 2–3): подпись по сырому телу → разбор конверта (вид события, идентификаторы чата из `payload`) → сравнение с номерами списка и известными LID этих номеров → только после этого запись события и задачи. Вторая — `ContactAllowList` в слое данных: клиент, диалог и сообщение создаются только для контакта с номером из списка. Список и LID читаются из кеша процесса (не запрос к базе на каждое событие); изменение списка действует примерно через минуту | Проверка до любой записи; ошибка одной линии не открывает хранение |
| Отброшенное событие | Ответ 200 (иначе WAHA повторяет), ничего не пишется ни в базу, ни в очередь; в журнал — раз в минуту одна строка со счётчиками по видам событий, без номеров, идентификаторов чатов и текста. Тело запроса не попадает ни в журнал, ни в текст ошибки | Решение владельца 3 |
| Виды событий | Подписка — `message.any`, `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `session.status`. На уровне WAHA игнорируются статусы, группы, каналы и рассылки (`ignore` в конфигурации сессии) — первый фильтр; наш — второй, он отбрасывает `@g.us`, `@newsletter`, `@broadcast` и `status@broadcast` сам | Защита в глубину: настройка WAHA может не сработать или измениться при обновлении |
| Шлюз WhatsApp | WAHA `gows-<версия>` под архитектуру сервера, закреплён по хешу; обновление вручную | Спецификация, раздел 8; правило выкладки этапа 1 |
| Сеть WAHA | Без опубликованных портов; backend → `http://waha:3000`; webhook WAHA → `web` по внутренней сети, мимо Caddy | Спецификация, раздел 12 |
| Конфигурация WAHA | `WAHA_PRINT_QR=false`; `WAHA_PRESENCE_AUTO_ONLINE=False`; уровень журнала — `warn`; глубина синхронизации истории GOWS минимальная; автоматическое скачивание медиа выключено или ограничено (часть 3); имя устройства — по названию турфирмы (`config.client`) | QR в журнале позволяет привязать устройство; push-уведомления на телефоне; личная переписка не копируется в WAHA сверх необходимого |
| Ключ WAHA | Ключ с наименьшими правами для backend (сессия и нужные области), если создание сессии это позволяет; главный ключ — только в `.env` для обслуживания | `/api/server/environment` и `heapsnapshot` отдают секреты владельцу главного ключа |
| Сессия WAHA | Одна сессия `default`, создаётся backend по кнопке администратора с конфигурацией в коде (проверяется тестами): `client`, `ignore`, `webhooks` (HMAC, повторы), ограничение истории | Конфигурация не настраивается руками в панели WAHA |
| Хранение сессии | PostgreSQL: отдельная роль `waha` с `CREATEDB`, без суперпользователя, с пределом соединений; база сессии не входит в копии `deploy.sh` (в ней ключи привязанного устройства личного номера). Если WAHA упирается в предел соединений — том `/app/.sessions` | `07`, раздел 3.6; потеря сессии на этапе 3 — только повторное сканирование QR |
| Приём webhook | Отдельный публичный маршрут, без проверки `Origin`; подпись HMAC SHA-512 по сырому телу до разбора JSON; предел тела; затем проверка списка; затем в одной транзакции — сырое событие (`channel_events`, без `me` и `environment`) и задача `webhook.process`; ответ 200 | Спецификация, раздел 8 «Общее»; обработчик не делает внешних вызовов |
| Разбор событий | Схемы zod на каждое используемое событие, только документированные поля; неизвестное поле или форма — запись в «Ошибки» по id события, без текста и номера | Правило этапа 2 для ответов поставщиков; `_data` движка меняется без предупреждения |
| Идентичность клиента | `customer_identities` (`phone`, `lid`); клиент находится по любому из них; LID разрешённых номеров известен заранее | Спецификация, раздел 4 |
| Ключ сообщения | `messages.external_id` — идентификатор сообщения WhatsApp без приставки чата; уникальность по (`channel`, `external_id`) | Один чат приходит то с номером, то с LID |
| Исходящие | Запись `queued` и задача `message.send` в одной транзакции; идентификатор WAHA берётся заранее (`new-message-id`) и передаётся при каждом повторе. Перед отправкой — повторная проверка: номер всё ещё в списке, сообщение всё ещё `queued`, диалог в нужном режиме | Повтор задачи не создаёт второе сообщение; номер, удалённый из списка, перестаёт получать ответы |
| Темп | Паузы «печатает» и интервалы между сообщениями — временем старта задачи (`startAfter`), не ожиданием внутри; пределы в минуту и на контакт в час — настройками группы «WhatsApp»; стартовые значения консервативные (спецификация, вопрос 7) | Задача не держит worker и укладывается в `stop_grace_period` 20 с |
| Порядок | События и отправки одного диалога — по одной (ключ — чат), разные диалоги — параллельно | Сообщения клиента и ответы не перемешиваются |
| Режим диалога | `ai` ↔ `human` — функциями `ConversationModes` с блокировкой строки диалога; сообщение менеджера (из админки или с телефона) переводит в `human` и отменяет неотправленный ответ AI (`cancelled`) | Спецификация, раздел 11 |
| Обновления в админке | WebSocket в web; worker сообщает об изменениях через `LISTEN/NOTIFY`; после переподключения админка перечитывает данные | Без внешнего брокера |
| Вложения | `media.fetch` сразу по событию, потоком в хранилище, с пределом размера и таймаутом; ссылка в админке — короткоживущая | WAHA хранит файл минуты |
| Сторож и сверка | `channel.watchdog` раз в минуту (статус сессии, `/capping`, `/timelock`, время последнего события); `channel.reconcile` — последние сообщения **только чатов разрешённых номеров**, ограниченное окно | Спецификация, раздел 8; общий список чатов личного номера не запрашивается |

## 4. Части этапа

| № | Часть | Что появится | Подробный план |
| --- | --- | --- | --- |
| 1 | Диалоги: данные и разрешённые номера | Настройка `whatsapp.allowedNumbers` и её поле в разделе «Настройки»; таблицы `customers`, `customer_identities`, `conversations`, `messages`, `attachments`, `channel_events`; `ContactAllowList`; `ConversationsStore` (сообщение клиента и сообщение с телефона без дублей, только для номеров из списка); `MessageChanges` (правка с историей, удаление, статусы только вперёд); `ConversationModes` (взять, вернуть AI, закрыть, прочитано; отмена неотправленных ответов AI); очистка `channel_events` старше 30 дней | `01-conversations-data.md` — готов |
| 2 | Конвейер каналов | Интерфейс канала (приём, проверка допуска, отправка, статусы, медиа); публичный маршрут webhook с подписью по сырому телу и проверкой допуска до записи; счётчик отброшенного; задачи `webhook.process`, `message.send` (повторы до 5, затем `failed` и «Ошибки»), `media.fetch`; хранилище файлов; тестовый канал для интеграционных тестов. **Обязательно для части 2 (из части 1):** `message.send` записывает заранее полученный идентификатор WAHA в `messages.external_id` в той же транзакции, что ставит сообщение в очередь, — иначе эхо собственной отправки (`message.any` с `fromMe`) примет вид сообщения с телефона и передаст диалог менеджеру, а ответы AI будут отменены; в транзакции захвата `message.send` блокирует сначала строку диалога, потом строку сообщения — в том же порядке, что `ConversationModes` и `recordFromPhone` (иначе возможна взаимная блокировка); ошибки задач и слоя данных — без номеров и текстов: ошибку базы слой данных заменяет `ConversationsDataError` (операция, код PostgreSQL, ограничение) | `02-channel-pipeline.md` |
| 3 | Адаптер WhatsApp (WAHA) | WAHA в Compose (локально и на сервере) с конфигурацией раздела 3; роль PostgreSQL; создание сессии из кода; разбор событий по OpenAPI 2026.9.2; проверка допуска по номеру и LID; LID разрешённых номеров (таблица и задача worker); отправка в порядке seen → typing → пауза → stop → send → `offline`; `preexisting` только для разрешённых номеров; раздел «Каналы»: состояние, QR, перезапуск, отвязка | `03-whatsapp-adapter.md` |
| 4 | Проверка WAHA на личном номере | Привязка личного номера владельца по QR; список из 1–3 тестовых номеров; прогон: формы событий GOWS, `source`, LID, правки, удаления, голосовое и фото, повтор с тем же `id`, push-уведомления на телефоне, память, соединения с базой, `/capping` и `/timelock`; проверка, что события других чатов отброшены (счётчики растут, в базе, очереди и журналах — ничего), что хранит сам WAHA и что пишет его журнал. Обезличенные образцы — только из разрешённых чатов. Исправление расхождений адаптера, решение GOWS или NOWEB | `04-waha-live-check.md` (номер привязан 2026-10-11) |
| 5 | Сторож и сверка | `channel.watchdog`, `channel.reconcile` (только разрешённые чаты), реакция на 463/475 и ограничения из API, оповещения администраторам в админке, отправка очереди после восстановления, сообщения старше срока — без ответа и с пометкой для менеджера | `05-whatsapp-watchdog.md` |
| 6 | Админка: диалоги | WebSocket и `LISTEN/NOTIFY`; раздел «Диалоги» (список с непрочитанным, переписка с подгрузкой, ответ менеджера, взять / вернуть AI / закрыть, пометки «изменено» и «удалено клиентом», вложения, статусы); настройки групп «WhatsApp» (темп, пределы) и «Сторож и сверка»; сбои доставки во вкладке «Ошибки»; оповещения в браузере | `06-admin-conversations.md` |
| 7 | Сквозная проверка на сервере | Переносы частей 4–6, не зависящие от живых форм событий (пульс WebSocket, 4429, ожидание порядка, `listed` в одном месте, свой чат и пустая сторона сообщения, ряд перезапусков); затем — вместе с отложенной задачей 7 части 4 — личный номер и список на сервере, сценарии спецификации (раздел 14, «Каналы» и «Режимы диалога»), ответ менеджера из админки, WebSocket через Caddy, замер памяти и времени приёма, `LISTEN/NOTIFY`, проверка отброшенного на настоящем потоке личных сообщений | `07-end-to-end.md` |

Порядок: части 1 и 2 не требуют номера и начинаются сразу. Часть 3 — после части 2: адаптер пишется по OpenAPI и проверяется на образцах из документации. **Проверка на личном номере (часть 4) идёт после части 3, а не до адаптера, как в черновике:** к личному номеру нельзя подключиться, пока приём не отбрасывает чужие чаты, — без этого первое же событие из личной переписки было бы записано. Части 5 и 6 — после части 4 (сторож и сверка опираются на настоящие формы событий; часть 6 может начаться после части 2). Часть 7 — последняя.

### Переносы из части 1 (итоговая проверка)

Решения, принятые при итоговой проверке части 1 и отнесённые к более поздним частям:

- **Часть 2.** `messages.external_id` содержит идентификатор чата (номер или LID): не писать его в журналы, данные задач и тексты ошибок. Нужна одна каноническая форма — только часть `<id>` без приставки `true_/false_<чат>_` (одно сообщение приходит то с `@lid`, то с `@c.us`); нормализовать в адаптере для входящих, сообщений с телефона, ack, правок, удалений и заранее выданного идентификатора исходящего; тест эха с настоящей формой `true_…`.
- **Часть 2.** `message.send` перед отправкой проверяет, что сообщение всё ещё `queued`; эхо собственной отправки приходит как дубликат (`duplicate`), а не как сообщение с телефона.
- **Часть 2 (до этапа 6).** Индексы для запросов части 2: темп («исходящих в минуту», «на контакт в час») — например `messages (status, occurred_at) WHERE direction = 'out'`; отмена ответов AI — `messages (conversation_id) WHERE status = 'queued'`. Обычный `CREATE INDEX` после этапа 6 заблокирует запись в `messages`. Тесты одновременных событий с одним `externalId` и одновременных правок — вместе с тестами webhook.
- **Часть 3.** Телефон и LID разных клиентов: сейчас побеждает первый известный; обнаружить и писать в журнал предупреждение без данных (только UUID клиентов).
- **Часть 5.** Повтор старого сообщения с телефона (сверка) переводит диалог в `human` и отменяет ответы AI, отменяя возврат менеджером: добавить `mode_changed_at` и менять режим, только если `occurredAt > mode_changed_at`. Сверка берёт блокировку диалога на каждое повторённое сообщение: перед транзакцией — проверка дубликата без блокировок (`SELECT id … WHERE channel AND external_id`), транзакционный путь остаётся запасным.
- **Часть 6.** `conversations.last_message_at` по сути `NOT NULL` и индексирован по возрастанию: сортировать `DESC, id DESC` без `NULLS LAST` либо сделать столбец `NOT NULL`; индексы под фильтры по статусу и ответственному — тогда же. Ошибка «неверная строка» в диалоге настройки остаётся до следующей отправки (только интерфейс).

### Переносы из части 2 (проверка плана)

Решения, принятые при проверке плана части 2 и отнесённые к более поздним частям:

- **Часть 3.** Шлюз WAHA: любая ошибка `interpret`, `newMessageId`, `send` и `fetchMedia` не содержит номера, чата, текста и адресов WAHA (конвейер оборачивает чужие ошибки в `ChannelCallError`, но свои классы `ChannelEventShapeError`, `ChannelSendError` и `MediaUnavailableError` пропускает как есть — их тексты пишет шлюз). Тест на тексты ошибок шлюза.
- **Часть 3 (проверка остановки).** Вызовы канала одной задачи `message.send` делят один срок 10 с, а запрос файла — 15 с; полный срок задачи вместе с базой и порядок остановки с `stop_grace_period` 20 с измерить на настоящем шлюзе.
- **Часть 3 (маршрут).** Защиты от повтора старой подписанной доставки нет: повтор отсекается только по `channel_events (channel, source_id)`, а очистка через 30 дней удаляет строку. Вред небольшой (правки сравниваются по времени, сообщения — по `external_id`). Либо отбрасывать конверт со `timestamp` старше 7 суток причиной `stale`, либо закрыть маршрут снаружи в Caddy.
- **Часть 4.** Если канал взял сообщение, а запись `sent` не прошла (база недоступна, worker убит между вызовами), сообщение остаётся `queued` и уйдёт снова с тем же `external_id`. Проверить на живом номере, что повтор `send` с тем же id не даёт второго сообщения; если даёт — состояние `sending` до вызова канала.
- **Часть 5.** События одного сообщения могут обгонять друг друга: временный сбой `message.any` откладывает событие на 5–40 с, а правка или статус за это время получают `missing` и больше не повторяются. Сверка части 5 их не восстанавливает — либо повторять `missing` один раз, если событие моложе 2 минут.
- **Часть 5 (или этап с решением о сроке хранения).** Очистка `*.part` старше суток в `MEDIA_DIR` (остаются после SIGKILL во время записи) и удаление файла вместе со строкой `attachments`; `remove` хранилища пока нигде не вызывается.
- **Часть 6.** Файлы вложений отдаются с `X-Content-Type-Options: nosniff` и `Content-Disposition: attachment` (кроме изображений из белого списка); тип — из белого списка, а не из `mimeType` события или шлюза как есть.
- **Часть 3, ОБЯЗАТЕЛЬНО до подключения отправки через WAHA (итоговая проверка части 2).**
  - **I1: две перекрывающиеся задачи `message.send` отправляют сообщение дважды** (заявка не помечает сообщение «в отправке», статус остаётся `queued` до ответа канала). Нужны статус `sending` или колонка-аренда плюс тест двух одновременных `send()`. Исключающая очередь pg-boss не подходит из-за отсрочек.
  - **Сбой между `gateway.send` и записью `sent`** повторит отправку, если WAHA не отсекает повтор по id — проверить в части 4. Сбой записи `sent` на последней попытке не должен оставлять сообщение `queued` навсегда (`#fail`).
  - **Передача диалога менеджеру после заявки** всё ещё пропускает ответ ИИ (окно до 10 с).
  - **M1: удаление номера из списка действует до ~1 мин** (кэш настроек в каждом процессе) — ужесточить до части 4 (сброс кэша после записи; для worker — уведомление или без устаревшего значения для `whatsapp.allowedNumbers`).
  - **M4: `send` получает только номера клиента из списка**, а не все его идентификаторы; тест.
- **Часть 5.** Очистка `*.part` (см. выше).
- **Часть 6.** Тип и заголовки скачивания (см. выше); темп отправки точен только при одном worker — при нескольких общий темп.
- **Этап 4.** ИИ не отвечает в закрытом диалоге (`OutgoingMessages` этого не проверяет).
- **Этап 4 / часть 7 (m-8).** Пока `preexisting` не проверен, он читается как `false`: номер списка, написавший раньше проверки, открывает диалог в режиме `ai`, хотя история есть. До реальных клиентов или ответов AI: считать неизвестное `human` либо повторять `webhook.process` до проверки (как `WhatsAppNotConnectedYetError`).

### Переносы из части 3 (проверка плана)

- **Часть 4 (проверка на живом номере).**
  - Образ и ключ: проверить `uname -m`; заменить ключ администратора WAHA у приложения ключом сессии с областями **до** сканирования QR (сессия есть уже после «Подключить», ключ можно создать заранее). Ключ администратора открывает `/api/server/environment`, а там `WAHA_DB_PASSWORD`.
  - Исход отправки: повторяет ли WAHA отправку с тем же `id` без дубля. Если не создаёт дубль — ослабить правило «исход неизвестен → `failed`» (`ChannelSendError.outcomeUnknown`); отказ до отправки байта (ECONNREFUSED, `WahaCallError.cause`) можно считать повторяемым.
  - Хранилище: отвечает ли `lids/pn` при `contacts: false`; если нет — вернуть `true` и записать причину. Уважает ли GOWS `INITIAL_SYNC_MAX_MESSAGES_PER_CHAT=1`; какое из имён `WHATSAPP_RESTART_ALL_SESSIONS` / `WAHA_RESTART_ALL_SESSIONS` читает 2026.9.2 (оставить одно).
  - `preexisting`: хранит ли GOWS чат собеседника под `@lid` (проверяются оба имени чата); момент подключения, записанный задачей `whatsapp.contacts`, а не событием, может быть чуть позже настоящего — сообщения между ними считаются историей.
  - Выкладка: `healthcheck` у `waha` (`wget` в образе?) и `up -d --no-deps --wait waha`, чтобы код выхода 4 означал «WAHA не поднялся»; `REVOKE CONNECT ON DATABASE amin FROM PUBLIC` для роли `waha` (проверить, что другие роли не потеряют доступ); `docker compose --profile whatsapp stop waha` в README на случай удаления ключей из `.env`.
  - «Отвязать» оставляет чаты и сообщения отвязанного номера в базах роли `waha`: после `logout` — `DELETE /api/sessions/default` (конфигурация пишется заново при «Подключить») либо сказать об этом в диалоге.
  - Итоговая проверка части 3 (m-3, m-4, m-5, m-6): `lids/pn` спрашивается для каждого номера списка каждые 10 минут (до 2880 запросов в сутки) — выяснить, ходит ли он в сеть WhatsApp; если да, спрашивать только номера без LID, с паузами, и после `WORKING` и изменения списка. `redirect: 'error'` в обоих `fetch` клиента WAHA. `cap_drop: [ALL]` и, если GOWS пишет только в `/tmp` и базу, `read_only: true` у `waha`. Пароль роли `waha` убран из ошибок psql и журнала базы (`\set VERBOSITY terse`, `log_min_error_statement = panic`) — проверить на первой выкладке с ключами, что при сбое его нет в `deploy.log`.
- **Часть 5 (сторож, сверка).**
  - Повтор `missing` и сверка; охват `@lid` у чата; 463/475, `/capping`, `/timelock`.
  - Задача `whatsapp.contacts`: политика `stately` (одна в очереди и одна в работе) вместо `exclusive` и один и тот же `singletonKey` у расписания и у постановки при изменении списка: сейчас изменение списка во время запуска ждёт до 10 минут, а расписание без ключа может пересечься с запуском по ключу.
  - Итоговая проверка части 3 (m-1, m-2, m-7): `whatsapp.contacts` читает список один раз за запуск, и номер, снятый с него во время запуска, записывается обратно до следующего запуска (перечитать список в `save` или повторить `keepOnly` в конце; вместе со `stately`). «Отвязать»: `forget` выполнять и когда WAHA отвечает 4xx на `logout`; `connected_at` сбрасывать, когда сессия возвращается из `SCAN_QR_CODE` (устройство отвязано с телефона). Если ключи заданы, а WAHA не отвечает, каждый запуск `whatsapp.contacts` попадает в «Ошибки» (раз в ~10 минут) — считать «WAHA недоступен» как «сессия не работает»; о самом WAHA сообщает сторож.
  - `recordReaction`: реакция, снятая в ту же секунду, теряется (`reacted_at < reactedAt` в секундах) — `<=` с выбором более нового события; `CHECK (char_length(reaction) <= 100)`.
- **Часть 6 (админка и настройки).**
  - Темп «печатает» настройками; `unavailable` в разделе «Каналы» опрашивается так же часто, как «запускается» (при необходимости — реже).
  - `SettingsService.current(key, executor?)` и чтение списка через `tx` в захвате `MessageSender`/`ConversationsStore`/`MessageChanges`/`OutgoingMessages`: сейчас второй запрос идёт к пулу, пока транзакция держит соединение (безопасно при `localConcurrency` 1 и пуле 10, но это скрытая взаимная блокировка пула).
  - Взятие диалога между фазами «печатает» и отправки отменяет ответ без `stopTyping`: клиент видит «печатает…» до ~25 с (нужен `ChannelGateway.abandon?`).
  - Тест: два первых захвата одновременно при включённом «печатает» дают один `prepare` и одну отправку (`sends once and types once when two first attempts run at once`).

### Переносы из части 5 (план)

Решения, принятые при подготовке плана части 5 (`05-whatsapp-watchdog.md`) и отнесённые к более поздним частям:

- **Часть 4 (проверка на живом номере).**
  - Проходит ли привязанная сессия при перезапуске (`restart`, перезапуск контейнера) через `SCAN_QR_CODE`. Если да — `unpaired` (событие) и сторож сотрут момент подключения и LID работающего номера: тогда признавать отвязку только по `SCAN_QR_CODE` дольше минуты или по ответу `GET /api/sessions/default` без `me`.
  - Кого WhatsApp считает «новым контактом» для 463 и 475. Сейчас новый — диалог не `preexisting`, в котором ни одно наше сообщение не дошло (`isNewContact`, `channel-watch.ts`); клиент, написавший первым, тоже новый. По итогам проверки — сузить или расширить.
  - Формы `/timelock` и `/capping` на живом номере (`isActive`, `timeEnforcementEnds`, `cappingStatus`, `cycleEnd`), уходят ли эти запросы и `GET /api/sessions/default` в сеть WhatsApp (сторож спрашивает их раз в минуту; если да — `/capping` реже).
  - `GET /api/default/chats/{чат}/messages` у GOWS: соблюдает ли `filter.timestamp.gte`, `sortBy=timestamp`, `sortOrder=asc`; не отдаёт ли один и тот же чат под `@c.us` и `@lid` дважды (сверка отсекает повтор по `external_id`).
  - Что отвечает WAHA на `sendText`, когда сессия не `WORKING`: между проверками сторожа (до минуты) такое сообщение уходит в `failed`, а не удерживается. Если ответ узнаваем — удерживать и его (признак в `ChannelSendError`).
- **Часть 6 (админка).** Оповещения через WebSocket (`channel.status` спецификации) и в браузере вместо опроса `GET /api/alerts` раз в минуту; в «Диалогах» — пометка `attention` («ждёт менеджера: сообщение пришло поздно») и удержанные сообщения (`held_at`) в переписке.
- **Этап 4 (AI).** `ai.reply` не создаётся для диалога с `attention`; ответ AI, удержанный дольше `whatsapp.maxReplyAgeMinutes`, после восстановления отменять с пометкой для менеджера (сейчас очередь уходит после восстановления целиком — спецификация, раздел 11); при ограничении WhatsApp не начинать ход для нового контакта (сейчас его ответ удерживается до снятия).
- **Этап 6 (рабочий номер).** Порог тишины по умолчанию 0: включать вместе с часами работы менеджеров (группа «Бизнес»; спецификация считает тишину только в рабочие часы). Оповещения сейчас видят все вошедшие; разделить по ролям (ограничения — администратору) — когда менеджеров станет больше.
- **Из проверки плана части 5 (без готовой замены в плане).**
  - Ограничения WhatsApp. `/timelock` и `/capping` остаются «для сведения»: ответ «нет» не снимает ограничение, записанное отправкой, раньше часа (`restrictChannel`). После проверки части 4 формы на живом номере — решить, можно ли снимать его по их ответу раньше.
  - Потолок перезапусков (`RESTARTS_MAX`, 3 подряд). Счётчик сбрасывает только сессия в `WORKING`; ручной «Перезапустить» в «Каналах» его не трогает. Подобрать число по проверке части 4.
  - Сверка (`whatsapp-reconcile.ts`): чат, заполнивший ответ в 100 сообщений, не двигает окно, но всплеск больше 100 внутри одного окна читается, только когда окно сдвинется. Настоящее постраничное чтение — часть 4.
  - Сбои отправки для перезапуска (`#sendFailures`): текст «WhatsApp did not deliver the message» задан в `waha-events.ts` (часть 3) и повторён константой в `whatsapp-watchdog.ts`; вынести одну экспортируемую константу. Постоянные отказы одного чата (4xx) тоже не лечатся перезапуском — считать их отдельно.
  - `ConversationsStore.#stored`: быстрый путь повтора не добавляет идентификаторы и не сообщает `otherCustomers` (первое событие сообщения это сделало). Если сверка будет находить новые LID в чатах `@lid` — проверять и идентификаторы (`#stored` только когда все уже известны).
  - Порядок удержанных сообщений: `releaseHeld` ставит задачи по порядку записи, но темп считается по заявке; «по одному на чат» — часть 6.
  - `watchdog.silenceMinutes`: `integerSetting` не выражает «0 или не меньше 60»; сейчас это только подсказка в `ru.ts`. Потолок перезапусков (`RESTARTS_MAX`) теперь ограничивает и перезапуски по тишине и сбоям отправки: счётчик сбрасывается только после того, как канал принял сообщение (сбои) или пришло событие разрешённого чата (тишина).
- **Из итогового обзора части 5 (отложено).**
  - Сверка (`m2`): повторяется каждую минуту, пока `reconciled_at` не обновился, если запуск падает или упирается в 100 сообщений; дросселировать по последнему запросу (`reconcile_requested_at` или `singletonSeconds`) — часть 4 (с проверкой GOWS).
  - Сверка (`m3`): чат со 100 и более сообщений в окне читает одни и те же старые 100 — постраничное чтение по последней метке времени — часть 4.
  - `LocalFileStorage.sweep` (`m4`): раз в час перечисляет всё дерево `MEDIA_DIR` в память; обходить только `канал/год/месяц` последних двух месяцев — вместе с решением о сроке хранения вложений.
  - Выход из сессии (`m6`): отказ WAHA (5xx/таймаут) оставляет `connected_at`, и сторож может перезапустить сессию, которую администратор хотел отвязать; забывать номер при любом отказе, если сессия не `WORKING`, или не перезапускать вскоре после выхода — часть 4 (с проверками restart и `SCAN_QR_CODE`).
  - Миграция очереди `whatsapp.contacts` (`m5`): при выкладке перезапустить воркер сразу после миграции — замечание для развёртывания, кода не требуется.
- **Решение о сроке хранения вложений.** Удаление файла вместе со строкой `attachments` (`FileStorage.remove` по-прежнему нигде не вызывается: строки не удаляются); `*.part` старше суток уже убирает `cleanup.run`.

### Переносы из части 4 (план)

Решения, принятые при подготовке плана части 4 (`04-waha-live-check.md`) и отнесённые к более поздним частям или к итогам проверки на живом номере (задача 7 плана):

- **По итогам записи форм (задача 7).** Формы `message.ack`, `message.edited`, `message.revoked` и `message.reaction` у GOWS на живом номере до части ещё не видены (известны `message.any` входящего и сообщения с телефона: `to` — `null`, чат своего сообщения — только в его `id`). Если у них нет `fromMe`, `id` без чата, другой тип `timestamp` или `hasMedia` — исправление разбора отдельной правкой с образцами из записи форм (обезличенными). Если конверт webhook не несёт `me.lid`, свой чат по LID узнаётся только по номеру: брать LID аккаунта из `GET /api/sessions/default/me` (кешем в web, как LID разрешённых номеров).
- **Часть 7 (часть 6 уже выполняется без этого пункта).** Свой чат (`own-chat`) отбрасывается только при приёме. Если владелец внесёт свой номер в список, сверка прочитает чат `<свой номер>@c.us`, а `WahaEventReader` и `ConversationsStore` своего номера не знают: запретить свой номер в настройке `whatsapp.allowedNumbers` (проверка при сохранении по `me` сессии) либо передавать `me` в событие сверки. Простейшее закрытие без `me`: сообщение с `fromMe`, у которого `from` (сам аккаунт у GOWS) называет тот же чат, что `chatIdOf`, — чат с самим собой; пропускать его в `WhatsAppReconciler.#ofChat` и `WahaEventReader.#message`.
- **Часть 7 (или раньше — по итогам задачи 7).**
  - Ключ сессии с областями вместо главного ключа WAHA у приложения (перенос части 3): QR уже отсканирован, замена ключа новой привязки не требует.
  - Повтор `sendText` с тем же `id` — на первой настоящей отправке (ответ менеджера, часть 6); если дубля нет — ослабить `ChannelSendError.outcomeUnknown` (перенос частей 2 и 3).
  - Выкладка WAHA: `healthcheck` и `up -d --no-deps --wait waha` (есть ли `wget` в образе — задача 7), `cap_drop: [ALL]` и `read_only: true` (куда пишет GOWS — задача 7), `REVOKE CONNECT ON DATABASE amin FROM PUBLIC` для роли `waha`, `docker compose --profile whatsapp stop waha` в README; оставить одно из `WHATSAPP_RESTART_ALL_SESSIONS` / `WAHA_RESTART_ALL_SESSIONS`; `mem_limit` — по замеру задачи 7.
  - Сверка: постраничное чтение и пауза между запросами (m2, m3 итоговой проверки части 5) — после проверки, соблюдает ли GOWS `sortBy`, `sortOrder` и `filter.timestamp.gte`.
  - Перезапуск сессии через `SCAN_QR_CODE` и «Отвязать» при отказе WAHA (m6 части 5): пересоздание `waha` при выкладке этой части — первый настоящий перезапуск привязанной сессии, итог — в задаче 7.
  - `lids/pn` раз в 10 минут на каждый номер: уходит ли запрос в сеть WhatsApp, с сервера не видно; спрашивать только номера без LID — вместе с ключом сессии.
  - `RESTARTS_MAX`, «новый контакт» для 463/475, формы `/timelock` и `/capping` — по наблюдениям частей 6–7.
  - Запись форм событий (`EventShapes`, `dist/waha-shapes.js`) временная: убрать после сквозной проверки, когда формы всех видов событий GOWS записаны в `docs/discovery` (обезличенными).
- **Слияние с частью 6 (M4 проверки).** Части 4 и 6 заменяют `README.md` и этот общий план целиком, обе с основы a20789ab… / e631552a…. Часть 4 сливается первой; при слиянии части 6 оба файла берутся из `main`, в них заново вносятся только изменения части 6, затем проверяется, что строки части 4 (раздел 6 «I-1», эти «Переносы из части 4», строка части 4 в разделе 4, абзацы README о формах, `own-chat`, паролях WAHA и перенаправлениях) остались. Часть 6 не выкладывается во время шагов 2–6 задачи 7: перезапуск web стирает записанные формы.
- **Журнал WAHA с паролями (m3 проверки).** Если в шаге 1 задачи 7 строк с `password`/`credential` больше 0 — проверить имена переменных паролей в `deploy/compose.yaml` по документации WAHA 2026.9.2.
- **`me.lid` конверта (m6 проверки).** `me.lid` в конверте webhook GOWS никто не видел (живой факт — из `GET /api/sessions/default/me`); при записи форм (задача 7, шаг 6) прочитать форму `me` явно.
- **До этапа 6 (решение владельца 2026-10-11).** Хранилище WAHA — как есть (раздел 6): срок хранения, `chats: false` и удаление данных WAHA при «Отвязать» — до подключения рабочего номера.

### Переносы из части 6 (план)

Решения, принятые при подготовке плана части 6 (`06-admin-conversations.md`) и отнесённые к более поздним частям:

- **Часть 4 (проверка на живом номере).**
  - `abandon` (`stopTyping` и `offline`) снимает ли «печатает…» на телефоне клиента у GOWS; как выглядит ответ менеджера из админки в темпе настроек (пауза, «печатает», порядок двух ответов подряд).
  - Отвечает ли WAHA на `stopTyping` для чата, где «печатает» не показывалось (ответ AI, забранный до начала «печати», `abandon` не вызывает; забранный во время — вызывает однажды).
- **Часть 7 (сквозная проверка на сервере).**
  - WebSocket `/api/events` через Caddy: соединение живёт дольше `idle 2m` (пинг сервера раз в 30 с), при выкладке web вкладки получают 1001 и подключаются к новому процессу, во время замены — «Нет связи…» в шапке до 30 с; `encode zstd gzip` Caddy не трогает ответ `101 Switching Protocols`; Caddy при перезагрузке конфигурации закрывает WebSocket (без `stream_close_delay`) — вкладки переподключаются.
  - Нагрузка `LISTEN/NOTIFY`: объявление на каждую строку `messages` и `conversations` (в одной транзакции одинаковые объявления сливаются); замер вместе с временем приёма webhook.
- **Этап 4 (AI).**
  - Системное сообщение о каждой смене режима диалога (спецификация, раздел 7 «Передача менеджеру»: «Каждая смена режима записывается системным сообщением»): сейчас смена видна только по режиму и ответственному в «Диалогах». Автор `system` в переписке админка уже показывает («Система»).
  - Звук уведомления (спецификация, раздел 9: «звук и уведомление браузера»): сейчас только уведомление браузера, пока вкладка в фоне. Уведомления о заявках (`lead.created`, `lead.updated`) и о передаче диалога — новыми видами событий `RealtimeEvent` с их ролями в `AUDIENCE` (`realtime-server.ts`).
  - Трассировка хода AI (`GET /messages/:id/trace`) в переписке.
- **Этап 5.** Расшифровка голосовых (`messages.transcript`) в переписке: столбец есть, админка его не показывает; запросы с диапазоном (`Range`) для перемотки аудио и видео в `GET /api/attachments/:id`.
- **Этап 6 (рабочий номер).**
  - Миграция `0017_conversation_lists` создаёт индексы обычным `CREATE INDEX` (запись в `conversations` ждёт построения); на рабочих данных новые индексы — `CONCURRENTLY`, отдельной миграцией вне транзакции.
  - Диалоги номеров, убранных из списка, видны в «Диалогах» с пометкой «Номер не в списке» (ответ из админки закрыт): владельцу решить, показывать ли их вовсе (вопрос владельцу 2 части 6).
  - Уведомления и события сейчас видят все вошедшие менеджеры; разделить по ролям и по ответственному — когда менеджеров станет больше (`AUDIENCE`).
- **Часть 7 (по итогам проверки плана части 6).**
  - Последнее сообщение в списках диалогов — `LATERAL (… ORDER BY occurred_at desc, id desc LIMIT 1)` (`innerJoinLateral` Drizzle 0.45) вместо `DISTINCT ON` в `#views` (PostgreSQL читает все сообщения 50 диалогов страницы; списки перечитываются при каждом `conversation.updated`), если замер покажет (m6).
  - `listed` в `#views` повторяет правило `ContactAllowList.listedNumbers` (`kind === 'phone'` и `includes`); при изменении правила (LID, часть 4) менять в обоих местах либо передать список в `ContactAllowList` (m7).
  - Тесты `waitForPaceWaiter` (глобальный ключ темпа) и `resync` (обрыв всех `amin-web-listen` тестовой базы) могут задеть только другой процесс на той же тестовой базе (файлы интеграционных тестов и так идут по одному, `fileParallelism: false`) (m9).
- **Из подготовки плана части 6 (без готовой замены в плане).**
  - Порядок сообщений диалога: более позднее ждёт раньше записанное, пока то не начнёт «печататься», если оно записано не раньше 2 часов назад (`ORDER_WINDOW_MS`): сообщение, чья задача потерялась, держит остальные не дольше. Удержанные (`held_at`) не держат: они возвращаются сторожем вместе.
  - Сессия вкладки перечитывается раз в 30 с: после выхода или отключения менеджера его открытая вкладка до 30 с получает события (только виды и UUID; данные — через API, который уже отвечает 401).
  - Отклонённое подключение WebSocket (401, 403, 429) браузер видит как обрыв (1006) и подключается снова — 1 с, затем реже, до 30 с (с небольшим случайным добавком, чтобы вкладки не подключались разом); после трёх отказов подряд админка спрашивает, кто вошёл (`onRetrying`), и узнаёт о конце сессии по 401.

### Переносы из части 7 (план)

Решения, принятые при подготовке плана части 7 (`07-end-to-end.md`):

- **Закрыто кодом части 7 (задачи 1–6).** Пульс WebSocket — одно чтение сессии на токен (m2 итоговой проверки части 6); вкладка после 4429 подключается снова через 30 с (m3); ожидание порядка за раньше записанным — 2 с, затем реже, до 15 с (m4); `listed` — по правилу `ContactAllowList` (`listedContacts`, m7 проверки плана части 6); свой чат при чтении события и в сверке (`isSelfChat`; перенос части 4 — свой номер в списке); пустая сторона сообщения (`""`) читается как отсутствующая и при чтении события (итоговая проверка части 4); ряд перезапусков, начатый сбоями отправки или тишиной, не сбрасывается падением сессии между ними, если падение случилось не позже часа после перезапуска ряда (`RESTART_ROW_MS`; перенос части 5, «Итоги»).
- **Этап 6 (рабочий номер).** `LATERAL` вместо `DISTINCT ON` в `ConversationsReader.#views` (m6 проверки плана части 6) — по замеру `EXPLAIN (ANALYZE, BUFFERS)` на рабочих объёмах: на тестовом номере в базе единицы диалогов, замер ничего не скажет. Запрет своего номера в `whatsapp.allowedNumbers` (проверка при сохранении по `me` сессии) не вводится: свой чат и так не хранится ни одним путём.
- **После живой проверки (задача 8), отдельным планом** — всё, что зависит от её наблюдений: ключ сессии с областями вместо ключа администратора WAHA у приложения (какие области даёт 2026.9.2 и отвечают ли с ним `lids/pn`, `/capping`, `/timelock`, отправка); удаление записи форм (`EventShapes`, `dist/waha-shapes.js`) — после того, как формы всех видов событий GOWS записаны обезличенными в `docs/discovery`; правки разбора по записанным формам (`message.ack`, `message.edited`, `message.revoked`, `message.reaction`, `me.lid`; входящий чат против чата в id — форма группы GOWS); выкладка `waha` — `healthcheck`, `cap_drop: [ALL]`, `read_only: true`, `mem_limit` по замеру, `REVOKE CONNECT ON DATABASE amin FROM PUBLIC`, одно из `WHATSAPP_RESTART_ALL_SESSIONS` / `WAHA_RESTART_ALL_SESSIONS`; постраничная сверка и её дросселирование (m2, m3 части 5) — если GOWS соблюдает `sortBy`, `sortOrder` и `filter.timestamp.gte`; `ChannelSendError.outcomeUnknown` — если повтор `sendText` с тем же id не даёт дубля; `RESTARTS_MAX`, «новый контакт» для 463/475, снятие ограничения по ответу `/timelock` и `/capping`; перезапуск через `SCAN_QR_CODE` и «Отвязать» при отказе WAHA (m6 части 5).
- **Известный риск (сомнение автора 1, принято в виде `RESTART_ROW_MS`).** Ряд перезапусков продолжается только падением сессии не позже часа после перезапуска ряда; более позднее падение начинает свой ряд, поэтому потолок `RESTARTS_MAX` без исходящих наступает только от падений в пределах часа.
- **Живая проверка не читает журнал WAHA** (решение координатора части 7): ни `grep`, ни подсчёт строк — в нём могут быть пароли запуска и идентификаторы чатов. Пункты частей 3–4 о паролях и идентификаторах в журнале WAHA (m3 проверки части 4) проверяются отдельно, по решению владельца.

## 5. Учесть из этапов 1 и 2

- **Публичные маршруты и массивы.** Схемы публичных запросов без массивов (этап 1, часть 3); у webhook WAHA массивы бывают (`messageIds`, вложения) — длина ограничивается до проверки элементов (`z.array(z.unknown()).max(N).pipe(...)`), исключение записывается явно.
- **Сырое тело** для HMAC — отдельный разборщик содержимого Fastify на маршруте webhook; **проверка `Origin`** от маршрута снимается явно, защищает подпись; **размер тела** — предел 1 МиБ этапа 1 (медиа WAHA приходит ссылкой).
- **Новые маршруты закрыты по умолчанию;** webhook — `@Public()`, «Каналы» — `@Roles('admin')`.
- **Журнал.** Ошибка — только под ключом `err`; текст сообщений, номера телефонов, идентификаторы чатов и тела событий в журнал не пишутся — ни для разрешённых, ни для отброшенных чатов. Тексты ошибок адаптера WAHA не содержат адресов с ключом.
- **Этап 2, часть 6: `Error.message` задачи показывается в разделе «Ошибки».** Все задачи этапа (`webhook.process`, `message.send`, `media.fetch`, `channel.*`) бросают ошибки без номеров, текстов и идентификаторов чатов — только UUID записей; данные задач — только UUID (`dead-letter` показывает ключи и UUID). Тесты каждой задачи проверяют текст её ошибок. Причина сбоя в `messages.error` — тоже без личных данных.
- **Этап 2, часть 6: личные данные в тексте ошибки поставщика** хранятся 30 дней. Этап 3 не передаёт поставщикам данных клиентов; правило «пояснение без параметров запроса» нужно проверить заново на этапе 4, когда поиск начнёт вызывать AI по запросу клиента.
- **Этап 2, часть 6:** сбои в worker во время мягкой остановки очереди считаются, но не пишутся — для `message.send` это значит, что сбой при остановке виден только в журнале процесса; задача повторится.
- **Этап 2, часть 3:** общий помощник «блокировка доступа + проверка администратора» — при действиях раздела «Каналы» (отвязка сессии меняет доступ к каналу): через `underAdminAccessLock`, с записью в журнал.
- **Этап 2, части 1 и 5: переменные окружения** перечислены явно в Compose и `deploy.sh`; переменные WAHA (адрес, ключ, секрет HMAC) нужны и web (приём, QR), и worker (отправка, сторож) — строки в обоих местах.
- **Режим проверки worker** (`AMIN_RELEASE_CHECK=1`): новые расписания (`channel.watchdog`, `channel.reconcile`, обновление LID) при нём не регистрируются; пробный worker не отправляет сообщений.
- **`stop_grace_period` 20 с:** ни одна задача канала не ждёт дольше; паузы — через время старта задачи; все задачи идемпотентны.
- **Настройки:** группы «WhatsApp» (темп и пределы — часть 6) и «Сторож и сверка» добавляются в реестр со схемой и диапазоном, тексты — в `ru.ts`.
- **Транзакции** короткие, без внешних вызовов; вставки `ON CONFLICT DO NOTHING`; миграции транзакционные, значения перечислений — `text` с проверкой; триггеры `updated_at` — custom-миграцией.
- **Образы по хешу** — и для WAHA; **`mem_limit`** для `waha` нужен уже в этапе 3.
- **Резервные копии во внешнее хранилище** отложены на этап 6; база сессии WAHA в копии `deploy.sh` не входит (раздел 3).
- **Сборка админки** делится по страницам; раздел «Диалоги» — самый тяжёлый.

## 6. Что нужно от владельца

| Когда | Что | Зачем |
| --- | --- | --- |
| Сейчас, одной строкой | Какое приложение на личном номере — WhatsApp или WhatsApp Business | Поведение связанного устройства и push-уведомлений проверяется на нём |
| До части 4 | **Список тестовых номеров** — 1–3 номера людей, которые согласны получать тестовые сообщения (второй телефон, родственник, коллега). Номера вносятся в «Настройки» → «WhatsApp» → «Разрешённые номера» (вы сами или по вашему списку) | Только с этими номерами платформа будет вести переписку; пустой список — ничего не обрабатывается |
| В день части 4 | **Личный телефон в сети** на время проверки (1–2 часа) и **одно сканирование QR**: WhatsApp → «Связанные устройства» → «Привязка устройства» | Привязка WAHA к номеру; повторное сканирование — только если сессия потеряна |
| Во время частей 4–7 | Телефон остаётся в сети (связанное устройство работает и без телефона до 14 дней, но push-уведомления и восстановление сессии проверяются с телефоном) | Сторож и сквозная проверка |
| До части 2 | Хранилище файлов S3 (провайдер, бакет, ключи — строками в `/opt/amin/.env`; команду пришлю, ключи я не читаю). Если его нет к началу части 2, вложения пишутся в том на сервере за тем же интерфейсом | `media.fetch` забирает файл сразу |
| Записано 2026-10-09 | Согласие с риском блокировки личного номера на время проверки | Решение владельца 4 |
| До этапа 6 | Рабочий номер турфирмы, письменное согласие турфирмы с риском, список номеров-исключений | Подключение рабочего номера (спецификация, вопрос 5) |

Для Instagram сейчас ничего не нужно: верификация Meta, приложение, тестовые аккаунты и домен для App Review отложены вместе с каналом.

**Часть 3: вопросы владельцу 1–8 — принято по умолчанию, владелец может изменить** (подробности — `03-whatsapp-adapter.md`, «Вопросы владельцу»):

1. Сообщение с неизвестным исходом отправки — `failed`, не пересылается (пересылка — после проверки части 4).
2. Имя связанного устройства — `Chrome (Amin)` (другое — `WAHA_DEVICE_NAME`).
3. История GOWS при привязке — 30 дней, 1 сообщение на чат.
4. Пока `preexisting` номера не проверен, его первое сообщение открывает диалог в режиме `ai` (номера списка — тестовые).
5. Ключ WAHA у приложения — ключ администратора; в части 4 заменить ключом сессии с областями.
6. Время «печати» — 2–8 с по длине и до 1,5 с случайно (настройкой — в части 6).
7. Хранится только последняя реакция клиента; реакции владельца с телефона не хранятся.
8. WAHA хранит у себя новые сообщения и список чатов личного номера (`messages: true`, `chats: true`); контакты не хранятся.

**Решение владельца о хранилище WAHA (I-1), 2026-10-11: «оставь как есть пока что».** WAHA хранит в базах роли `waha` то, что задано в части 3 (вопрос 8: новые сообщения и список чатов личного номера — `messages: true`, `chats: true`; контакты — нет), без срока хранения; «Отвязать» эти данные не удаляет; база сессии — вне копий `deploy.sh`. Срок хранения, `chats: false` и удаление данных WAHA при «Отвязать» (`DELETE /api/sessions/default` после `logout`) не вводятся до нового решения владельца; пересмотреть до подключения рабочего номера (этап 6). Номер привязан по QR 2026-10-11.

## 7. Скорость, оптимизация и масштабирование

Правила этапов 1 (раздел 10) и 2 (раздел 7) действуют. Для каналов добавляется:

- **Приём за миллисекунды.** Обработчик webhook проверяет подпись, разбирает конверт, сверяет чат со списком из кеша процесса и только для разрешённого чата пишет сырое событие и задачу в одной транзакции; ответ 200. Никаких запросов к WAHA, S3 или модели внутри обработчика. Отброшенное событие не стоит ни одного запроса к базе. Цель — ответ быстрее 100 мс под нагрузкой для принятого события и единицы миллисекунд для отброшенного; замер — в части 7 на настоящем потоке личных сообщений.
- **Через очередь.** Всё, что дольше записи, — в задачах worker: разбор события (`webhook.process`), отправка (`message.send`), медиа (`media.fetch`), сторож и сверка. Задачи одного чата — по одной (ключ — чат), разных — параллельно, с пределом одновременных задач на очередь.
- **Идемпотентность на трёх уровнях.** Сырое событие уникально по (`channel`, `source_id` — `id` события WAHA); сообщение — по (`channel`, `external_id`); исходящее — по своему `id` и заранее заданному идентификатору WAHA. Повторы WAHA, pg-boss и сверка не создают дублей; клиент и диалог создаются под блокировкой идентификаторов (часть 1).
- **Повторы с потолком.** `webhook.process` и `media.fetch` — с нарастающей задержкой и пределом попыток; `message.send` — до 5, затем `failed`. Ошибки 463/475 и ограничения из `/timelock` и `/capping` не повторяются вслепую: отправка новым контактам приостанавливается до времени снятия. Повторы самого WAHA — `exponential`, несколько попыток; потерянное после них добирает сверка.
- **Темп.** Общий предел исходящих в минуту, предел на контакт в час, пауза между сообщениями одного диалога со случайным разбросом, время «печатает» по длине ответа — всё через время старта задачи (`startAfter`), worker не спит внутри задачи. Стартовые значения — консервативные (WAHA советует 30–60 с между первым и вторым сообщением и не больше 4 в час контакту, который ответил); меняются в настройках после проверки.
- **Медиа потоком**, с пределом размера и таймаутом; автоматическое скачивание медиа в WAHA для чужих чатов выключено (раздел 3).
- **Рост таблиц.** `channel_events` хранится 30 дней и чистится пачками (часть 1). `messages` и `attachments` — по сроку из закона КР (спецификация, вопрос 4); до решения не удаляются.
- **Запросы админки.** Список диалогов — по индексу (`last_message_at`, `id`); переписка — по (`conversation_id`, `occurred_at`, `id`) без `OFFSET`; непрочитанное хранится в диалоге (часть 1).
- **WebSocket.** Одно соединение на вкладку, в сообщениях — идентификаторы и короткие поля; рассылка из worker через `LISTEN/NOTIFY` работает и с несколькими экземплярами web.
- **WAHA и память.** `mem_limit` по замеру части 4; глубина синхронизации истории минимальная — это и память, и приватность личного номера.

## 8. Риски этапа

- **Блокировка личного номера владельца.** Связанное устройство на сервере в Германии и автоматические ответы — повышенный риск ограничений; при блокировке владелец теряет свой личный WhatsApp, возможно надолго. **Риск принят владельцем 2026-10-09.** Меры: только ответы на входящие и только разрешённым номерам, темп и пределы спецификации, малый объём, никаких рассылок и первых сообщений; при 463/475 сессия не перезапускается и QR не сканируется заново.
- **Приватность личной переписки.** WAHA видит все чаты аккаунта. Меры: отбрасывание при приёме до записи (две линии, тесты на каждый вид события), минимальная синхронизация и журнал WAHA, база сессии вне копий. Остаётся: само связанное устройство имеет доступ ко всей переписке — это свойство WhatsApp, а не нашего кода; часть 4 записывает, что именно хранит WAHA.
- **Ошибка в списке.** Неверно внесённый номер открывает обработку чужого чата. Меры: список короткий (до 20), каждое изменение — в журнале настроек с автором; пустой список закрывает всё.
- **LID без номера.** Если WAHA не сопоставит LID разрешённого номера, его сообщения будут отброшены (проверка закрыта по умолчанию) — это видно по счётчику отброшенного; решается в части 4.
- **Формы событий GOWS отличаются от OpenAPI.** Используем только документированные поля, проверяем схемами; адаптер пишется по OpenAPI и сверяется на живом номере в части 4.
- **Push-уведомления на телефоне владельца** могут пропасть при работе сессии; проверка — в части 4.
- **Потерянные события.** После исчерпания повторов WAHA событие не присылает; сверка добирает только последние сообщения разрешённых чатов, правки и удаления во время разрыва не восстанавливаются.
- **Память 4 ГБ.** WAHA 250–390 МиБ в покое без номера; с личным аккаунтом больше. Если не хватит — сервер с 8 ГБ (спецификация, вопрос 8).
- **Instagram отложен.** Спецификация (раздел 16) считает этап 3 готовым, когда «менеджеры ведут WhatsApp и Instagram из админки»; после решения владельца — только WhatsApp. Instagram — отдельная часть или этап позже, за тем же интерфейсом канала.
- **Переход на рабочий номер (этап 6).** Список разрешённых номеров — режим проверки. Для рабочего номера нужен явный режим «все чаты, кроме исключений», импорт `preexisting` по всему списку чатов и список исключений спецификации; это решение этапа 6, а не изменение смысла пустого списка.

## 9. Итоги частей

Заполняется по мере выполнения, как в этапе 2.

### Часть 1 — диалоги: данные и разрешённые номера (2026-10-09)

- Шесть задач по плану `01-conversations-data.md`, коммиты 3066863…ef2f0a3. План перед выполнением прошёл построчную проверку с применением; исправлены ошибка приоритета `or` в обновлении клиента (имя и номер уходили в чужие карточки) и утечка номера и текста через ошибки Drizzle в pg-boss.
- Итоговая проверка: 0 критичных, 1 важное — правки, удаления и статусы не проверяли список номеров; исправлено в 17fca96 вместе с понятным текстом не-базовых ошибок. Остальные замечания — в «Переносы из части 1».
- `pnpm check`: 119 файлов, 1699 тестов; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Миграция 0012 только создаёт таблицы.

### Часть 2 — конвейер каналов (2026-10-10)

- Девять задач по плану `02-channel-pipeline.md`, коммиты 023e93e…b7c9468. План перед выполнением прошёл построчную проверку с применением; исправлены запись каждого запроса webhook в журнал запросов и сырые ошибки шлюза (адрес чата — номер) в pg-boss.
- Итоговая проверка: 0 критичных, 1 важное — пересекающиеся запуски `message.send` отправляют дважды; отложено в часть 3 как обязательное до подключения отправки WAHA (на сервере отправлять пока нечем). Исправлены в 50d5a84: лишний файл при сбое записи вложения, тест удалённого из списка номера. Остальное — в «Переносы из части 2».
- `pnpm check`: 132 файла, 1841 тест; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Без ключа подписи webhook отвечает 401 на любой запрос.

### Часть 3 — адаптер WhatsApp через WAHA (2026-10-10)

- Десять задач по плану `03-whatsapp-adapter.md`, коммиты 951b33c…ee3402e и коммит задачи 10 (последний). Список разрешённых номеров — до любой записи и до любого вызова WAHA о контакте; решения владельца по вопросам 1–8 — в разделе 6.
- `pnpm check`: 144 файла, 2002 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Compose с ключами WAHA и без них, `bash -n deploy/deploy.sh`, `caddy validate` — проверены без запуска контейнеров.

### Часть 3 — адаптер WhatsApp (WAHA) (2026-10-10)

- Десять задач по плану `03-whatsapp-adapter.md`, коммиты 3df7875…39637b8. Исправления по проверке плана внесены правкой текста без повторного прогона; при выполнении найдены и исправлены две ошибки плана (порядок проверок в `waha-events.ts`, ожидание теста синхронизации контактов). Отдельных проверок задач не было: сверка файлов с планом — без расхождений.
- Итоговая проверка: 0 критичных, 2 важных. Исправлены в 0311412: одна ошибка WAHA больше не останавливает синхронизацию контактов; пароль роли WAHA не попадает в `deploy.log` и журнал базы. Обязательные пункты части 2 закрыты. Хранение WAHA (I-1) — решение владельца до сканирования QR в части 4 (раздел 6).
- `pnpm check`: 144 файла, 2003 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Без ключей WAHA стек запускается как раньше, без сервиса `waha`.

### Часть 5 — сторож и сверка (2026-10-10)

- Двенадцать задач по плану `05-watchdog-reconcile.md`, коммиты 2ec4242…f056709, по `docs/superpowers/PROCESS.md`: автор применил план один раз (до записи порядка — с отдельной сборкой; второй прогон остановлен), построчная проверка в копии автора, исправления — правкой текста. При выполнении найдены и исправлены три ошибки плана (тип в тесте, форматирование, ожидание порядка шагов); отдельных проверок задач не было — сверка файлов с планом без расхождений.
- Итоговая проверка: 0 критичных, 2 важных (предел перезапусков не покрывал перезапуски по сбоям отправки и тишине; срок ограничения можно было сократить) — исправлены в 0a05daa вместе с темпом отпущенных сообщений. Перенос в часть 4: перезапуск по сбоям отправки, за которым следует настоящее падение сессии, сбрасывает счётчик при следующем WORKING (перезапуски не чаще раза в 10 минут).
- `pnpm check`: 153 файла, 2132 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Без WAHA новые задачи ничего не делают.

### Часть 4 — WAHA на личном номере: код (2026-10-12)

- Задачи 1–6 плана `04-waha-live-check.md`, коммиты 65272f9…2d59d6e, по `docs/superpowers/PROCESS.md`. Причина: на живом номере каждое сообщение отбрасывалось как `no-chat` — GOWS присылает `to: null`, входящее — от `<LID>@lid`, своё — только в id `true_<чат>_<id>`. Исправлено во всех путях (приём, события, сверка); свой номер и LID — не клиент. Безопасная запись форм webhook (выключена, только память, только с сервера). Пароли панели WAHA создаёт `deploy.sh`, в журнал не попадают.
- Итоговая проверка: 0 критичных, 0 важных. Мелкие — в часть 7: сверка своего чата, если владелец внесёт свой номер в список; входящий чат не сверяется с чатом в id (проверить форму группы GOWS в задаче 7); запись форм оставляет служебные слова и имена ключей (перед шагом 6 задачи 7 проверить и латиницу); пустая сторона сообщения; список слов в README.
- `pnpm check`: 158 файлов, 2180 тестов; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Задача 7 (проверка на живом номере) — после выкладки, без выкладки части 6 в это время.

### Часть 6 — раздел «Диалоги» в админке (2026-10-12)

- Двенадцать задач по плану `06-admin-conversations.md`, коммиты 2860497…7d3c780, по `docs/superpowers/PROCESS.md`: план применён один раз автором, построчная проверка в копии автора, исправления — правкой текста; сверка файлов с планом без расхождений. В ветку влита часть 4 (62f657c, обе записи README сохранены). Закрыты переносы части 5 в часть 6: индексы `last_message_at` по статусу и ответственному (миграция 0017), общий темп отправки при нескольких worker (блокировка темпа).
- Итоговая проверка: 0 критичных, 0 важных, 8 мелких. Исправлено: нестабильный тест сторожа (время базы против времени Node, 50693dc), README (m8). В часть 7: чтение сессий пульсом WebSocket — одно на токен (m2); 11-я вкладка после отказа 4429 подключается снова с наибольшим интервалом (m3); ожидание порядка за ответом без задачи — реже 2 с (m4); на сервере — панель подключается к `wss:` в Safari, иначе `connect-src 'self' wss://<host>` (m7). Без изменений: `abandon` и «печатает» следующего ответа (m5, проверка на живом номере); уведомления о старых сообщениях из сверки — вместе со звуком этапа 4 (m6).
- `pnpm check`: 173 файла, 2284 теста; `pnpm build && bash scripts/e2e-smoke.sh` — без ошибок. Новых переменных окружения нет; миграции только добавляют.
- Выложена до проверки на живом номере части 4 (задача 7, шаги 3–9) по решению владельца 2026-10-12 («пока нет времени»): проверка — позже, запись форм включается заново перед ней.
```

- [ ] **Step 2: План части лежит в папке этапа**

Run: `test -s docs/superpowers/plans/2026-10-09-stage-3/07-end-to-end.md && grep -c '^### Task [1-8]:' docs/superpowers/plans/2026-10-09-stage-3/07-end-to-end.md`

Expected: `8`. Иначе остановитесь и сообщите: файл плана кладёт координатор (текст после исправлений проверки).

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  176 passed (176)` и `Tests  2297 passed (2297)`.

- [ ] **Step 4: Сборка и проверка в браузере**

Run: `pnpm build && bash scripts/e2e-smoke.sh`

Expected: код выхода 0; строки `migrate: "applied":19`, `admin served: 1`, `page: 200 text/html; charset=utf-8`, `api 404: 404 application/json; charset=utf-8`, `e2e exit: 0 3 passed`, `web exit: 0`, `error lines: 0`.

- [ ] **Step 5: Коммит**

```bash
git add README.md docs/superpowers/plans/2026-10-09-stage-3/README.md docs/superpowers/plans/2026-10-09-stage-3/07-end-to-end.md
git commit -m "docs: the order wait, the row of restarts, the heartbeat, the own chat; stage 3 part 7 plan and its carry-overs" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.


### Task 8: Сквозная проверка на сервере (координатор с владельцем, после слияния и выкладки)

**Выполняет координатор вместе с владельцем, не исполнитель задач 1–7, и только после «да» владельца (вопрос 1).** После слияния ветки части в `main`, зелёного CI и успешной выкладки (`Deploy`). Это и отложенная задача 7 части 4 (шаги 2–9 `04-waha-live-check.md`, владелец отложил 2026-10-12): её шаги вошли сюда с изменениями — журнал WAHA не читается, добавлены сценарии спецификации, ответ менеджера из админки, WebSocket через Caddy, время приёма и `LISTEN/NOTIFY`. **Если задача 7 части 4 уже выполнена** (итоги — в README §9 «Итоги частей», пункт «Часть 4 — проверка WAHA на личном номере»), задача 8 ссылается на них и не повторяет: шаг 3 — только числа «до», без включения записи форм; шаг 4 — пп. 8–16, а пп. 1–7 — по желанию владельца; шаг 6 — как есть (код части 7 изменил чтение событий); шаг 7 — только если в итогах части 4 нет обезличенных форм `message.ack`, `message.edited`, `message.revoked`, `message.reaction` или групп; шаг 8 — только `docker stats` (с открытыми вкладками админки) и соединения; шаг 10 — как есть. Шаги 1, 2, 5, 9, 11 — всегда. Нужны: личный телефон владельца (номер, привязанный к WAHA) в сети; телефон с номером из списка «Разрешённые номера» (тестовый); компьютер владельца с админкой в Chrome; если есть — Safari (Mac или iPhone).

Каждая команда печатает только числа, имена видов событий, причин и состояний, коды ответов и обезличенные формы — **никогда номер, LID, текст, имя, пароль или ключ**. `.env`, `/opt/amin/.env` и `connections.md` не читаются. **Журнал контейнера WAHA не читается совсем** — ни `grep`, ни `wc`, ни `logs` (в журнале запуска — пароли и, возможно, идентификаторы чатов). Ни одна команда не меняет данные, кроме включения и выключения записи форм и подписанных проверочных доставок шага 9 (чат группы с выдуманным номером — отбрасывается и только считается). QR не сканируется, «Отвязать номер» не нажимается — ни при каком расхождении: расхождение записывается, решение — владельца. Итоги — шаг 12.

**Files:** нет (наблюдения; итоги записывает координатор отдельным коммитом документации, шаг 12).

Во всех шагах:

```bash
on_server() { ssh -o BatchMode=yes root@23.88.122.57 "cd /opt/amin && $1"; }
psql_server() { ssh -o BatchMode=yes root@23.88.122.57 'cd /opt/amin && sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -F " " -v ON_ERROR_STOP=1'; }
SITE=https://23-88-122-57.sslip.io
```

- [ ] **Step 1: Выкладка: WebSocket при замене web (1001), сервисы, сессия**

**До слияния** попросить владельца открыть админку в Chrome на разделе «Диалоги» и не закрывать вкладку до конца выкладки. Во время выкладки (замена web) владелец видит в шапке «Нет связи: обновления придут, когда она вернётся», и не дольше чем через 30 с после конца выкладки надпись пропадает сама, без перезагрузки страницы (вкладка получила 1001 и подключилась к новому процессу). Часть 7 не меняет `deploy/compose.yaml`: `waha` при этой выкладке не пересоздаётся.

После выкладки run:

```bash
on_server 'tail -n 1 deploy.log | grep -c "deploy: done:"; sudo -u deploy docker compose --profile whatsapp ps --format "{{.Service}} {{.State}}"'
psql_server <<'SQL'
select 'session', session, (now() - checked_at) < interval '3 minutes' from channel_watch where channel = 'whatsapp';
select 'restarts', restarts_in_row, coalesce(restart_reason, '-') from channel_watch where channel = 'whatsapp';
select 'connected', count(*) from whatsapp_session where connected_at is not null;
select 'lids', count(*) from whatsapp_contacts where lid is not null;
select 'migrations', count(*) from drizzle.__drizzle_migrations;
SQL
```

Expected: `1`; `caddy running`, `db running`, `waha running`, `web running`, `worker running` (порядок может отличаться); `session WORKING t`; `restarts 0 -` (или число и причина — записать); `connected 1`; `lids` — по числу номеров списка (обычно `1`); `migrations 19`. Владелец подтвердил: «Нет связи» появилось при выкладке и ушло само. Если `connected 0` или `lids 0` — записать, QR **не** сканировать; сообщения номера будут отброшены как `unknown-lid` до следующего запуска `whatsapp.contacts` (до 10 минут).

- [ ] **Step 2: WebSocket через Caddy, политика содержимого, Safari**

Run (с компьютера координатора):

```bash
ws_status() { curl -s -o /dev/null -w '%{http_code}\n' --http1.1 -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' "$@" "$SITE/api/events"; }
ws_status -H "Origin: $SITE"
ws_status
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Content-Type: application/json' -d '{}' "$SITE/api/webhooks/whatsapp"
curl -sI "$SITE/" | grep -i '^content-security-policy:' | tr ';' '\n' | grep -o -E '(default|connect)-src [^;]*' | sed 's/[[:space:]]*$//'
```

Expected: `401` (Caddy передаёт `Upgrade` в web, тот отказывает без сессии — не `404` Caddy и не `502`); `403` (без `Origin`); `404` (webhook из интернета закрыт Caddy); строка `default-src 'self'` и, если есть, `connect-src …`.

Затем владелец в Chrome, на открытой вкладке «Диалоги»: Инструменты разработчика → Network → фильтр `WS` → обновить страницу → запрос `events` со статусом `101 Switching Protocols`; вкладку оставить открытой на 3 минуты (дольше `idle 2m` Caddy): «Нет связи» не появляется, соединение в Network не закрыто. Владелец говорит: `101` — да/нет; через 3 минуты связь есть — да/нет.

Если есть Safari (m7 итоговой проверки части 6): владелец входит в админку в Safari и открывает «Диалоги»; с тестового номера — одно сообщение (оно же — п. 1 шага 4); список в Safari обновляется сам, без перезагрузки — да/нет. Если нет и в шапке «Нет связи…» — Safari не пускает `wss:` по `default-src 'self'`: записать; исправление (`connect-src 'self' wss://<host>`) — в план после проверки. Если Safari нет — записать «не проверено».

- [ ] **Step 3: Включить запись форм и снять исходные числа**

Run:

```bash
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js on 60 | grep -c "\"capturing\": true"'
psql_server <<'SQL'
select 'events', count(*) from channel_events;
select 'messages', count(*) from messages;
select 'attachments', count(*) from attachments;
select 'customers', count(*) from customers;
select 'identities', kind, count(*) from customer_identities group by kind order by kind;
select 'conversations', mode, status, preexisting, count(*) from conversations group by mode, status, preexisting order by 2, 3, 4;
SQL
```

Expected: `1`; затем строки чисел — записать как «до».

- [ ] **Step 4: Владелец и тестовый номер выполняют сценарий**

Между действиями — 10–20 секунд, не быстрее. Координатор отмечает время начала (для окон 2 часа в следующих шагах). После каждого пункта, где сказано «админка», владелец смотрит раздел «Диалоги» в Chrome.

Сообщения и изменения (спецификация, раздел 14 «Каналы»):

1. С тестового номера — текст личному номеру владельца. Админка: диалог появился или поднялся наверх сам, с непрочитанным.
2. С тестового номера — фото с подписью. Админка: фото видно в переписке.
3. С тестового номера — голосовое на несколько секунд. Админка: файл есть.
4. С тестового номера — изменить текст из п. 1. Админка: пометка «изменено».
5. С тестового номера — удалить у всех фото из п. 2. Админка: «удалено клиентом».
6. С телефона владельца — ответить тестовому номеру текстом (сообщение с телефона). Админка: сообщение менеджера, диалог — «менеджер» (`human`).
7. С тестового номера — реакция на ответ из п. 6; с телефона владельца — реакция на сообщение из п. 3.

Режимы диалога (раздел 14 «Режимы диалога»; все переходы `ai` ↔ `human`), в админке:

8. «Вернуть AI» — режим `ai`, без ответственного. С тестового номера — текст: ответа нет (AI — этап 4), диалог остаётся `ai`.
9. «Взять себе» — `human`, ответственный — владелец.
10. Ответ из админки — короткий текст. На тестовом телефоне сначала «печатает…», потом сообщение; в админке статус доходит до «доставлено» или «прочитано» (тестовый телефон открыл чат).
11. Два ответа из админки подряд (второй — сразу после первого). На тестовом телефоне — в том же порядке, с паузой (темп «WhatsApp»).
12. «Вернуть AI», затем сообщение с телефона владельца тестовому номеру — диалог снова `human` (сообщение с телефона забирает диалог).
13. «Закрыть диалог». С тестового номера — текст: диалог открыт снова, с непрочитанным.

Потеря сессии (вопрос владельцу 2; по умолчанию — да):

14. Раздел «Каналы» → «Перезапустить». Ручной перезапуск сторож видит только при своём запуске (раз в минуту): ответ из админки тестовому номеру — **только после того, как над страницами появилось оповещение о сессии** (сторож записал, что она не `WORKING`). Тогда у ответа — «ждёт канала»; после `WORKING` (до минуты — сторож) ответ уходит сам, оповещение пропадает. Если сессия вернулась раньше, чем появилось оповещение, ответ не отправлять и записать «удержание не воспроизведено»: в секунды перезапуска ответ ушёл бы в WAHA и мог стать `failed`.

Отброшенное и свой чат:

15. Обычная личная переписка владельца за это время (личные чаты, группы) — это и есть проверка отброшенного; специально ничего отправлять не нужно. Если удобно — владелец пишет себе в «Избранное» (чат с самим собой): ожидается причина `own-chat`.

16. Владелец говорит: приходили ли на телефон push-уведомления о сообщениях тестового номера и личной переписки (да/нет); остался ли телефон «в сети».

Подождать 5 минут после п. 14: за это время пройдёт сверка (`channel.reconcile`, раз в 5 минут) — повтор тех же сообщений.

- [ ] **Step 5: Что сохранено — только числа**

Run:

```bash
psql_server <<'SQL'
select 'events', event, count(*) from channel_events where received_at > now() - interval '2 hours' group by event order by event;
select 'messages', direction, author, type, status, count(*) from messages where occurred_at > now() - interval '2 hours' group by 1, 2, 3, 4, 5 order by 1, 2, 3, 4, 5;
select 'changes', count(*) filter (where edited_at is not null), count(*) filter (where deleted_at is not null), count(*) filter (where reaction is not null) from messages where occurred_at > now() - interval '2 hours';
select 'held now', count(*) from messages where status = 'queued' and held_at is not null;
select 'attachments', a.status, count(*) from attachments a join messages m on m.id = a.message_id where m.occurred_at > now() - interval '2 hours' group by a.status order by a.status;
select 'repeats', count(*) from (select external_id from messages where channel = 'whatsapp' and external_id is not null group by external_id having count(*) > 1) d;
select 'customers', count(*) from customers;
select 'identities', kind, count(*) from customer_identities group by kind order by kind;
select 'conversations', mode, status, preexisting, (assigned_manager_id is not null), count(*) from conversations group by 2, 3, 4, 5 order by 2, 3, 4, 5;
select 'jobs', name, state, count(*) from pgboss.job where name in ('webhook.process', 'media.fetch', 'message.send') and created_on > now() - interval '2 hours' group by name, state order by name, state;
select 'dead letters', count(*) from pgboss.job where name = 'dead-letter' and created_on > now() - interval '2 hours';
SQL
```

Expected: события `message.any` (≥ 8), `message.edited` (≥ 1), `message.revoked` (≥ 1), `message.reaction` (≥ 1), `message.ack` — сколько пришло, `session.status` (≥ 2 — п. 14); сообщения: `in customer text`, `in customer image`, `in customer audio`, `out manager text` с телефона (п. 6, 12) и из админки (п. 10, 11, 14) — статусы `delivered` или `read`, ни одного `failed` (если п. 14 пропущен или не воспроизведён — ответа п. 14 нет), `cancelled` только если в сценарии был ответ AI (не было — 0); `changes` — правок ≥ 1, удалений ≥ 1, реакций ≥ 1; `held now 0`; вложения `stored` — 2 (фото, голосовое); `repeats 0`; клиентов больше на 1 или столько же (тестовый номер писал раньше), `identities lid` и `phone` — по одному на тестового клиента; диалог тестового клиента — `human open` с ответственным (после ответа из админки в п. 14; если п. 14 не было — без ответственного: п. 12 его снял); задачи — `completed` (и `created` — отложенные «печатает» не бывают старше минуты), ни одной `failed`; `dead letters 0`. Любая `failed`, удержанное сообщение или нулевое число там, где ждали больше нуля, — расхождение: смотреть шаг 7 (формы) и записать.

Если тестовый номер переписывался с владельцем раньше подключения — его диалог `preexisting t` и начался в `human` (спецификация, «существующий контакт»): записать, `t` или `f`.

- [ ] **Step 6: Отброшенное считается, но не хранится; журналы приложения без номеров**

Run:

```bash
on_server 'sudo -u deploy docker compose logs --no-color --since 2h web 2>&1 | grep "channel events dropped" | grep -o "\"whatsapp [a-z.]* [a-z-]*\":[0-9]*" | awk -F"\":" "{s[\$1]+=\$2} END {for (k in s) print s[k], k\"\\\"\"}" | sort -rn | head -30'
on_server 'sudo -u deploy docker compose logs --no-color --since 2h web worker 2>&1 | grep -c -E "(^|[^0-9])([0-9]{11,12}|[0-9]{14,15})([^0-9]|$)|@lid|@c\.us|@s\.whatsapp\.net"'
```

Expected: строки `K "whatsapp message.any not-listed"` — сумма за 2 часа по каждому виду и причине (и `group`, `status`, `own-chat`, … — сколько пришло личной переписки), **ни одной** `no-chat` для `message.any`; `0` строк журнала web и worker с номером или идентификатором чата. Число клиентов в шаге 5 выросло не больше чем на тестового. Журнал WAHA не читается (Global Constraints, 2).

- [ ] **Step 7: Формы событий — проверить обезличенность, сохранить, выключить**

Run:

```bash
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -c "\"outcome\""'
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -v -E "^ *\"(count|secondsLeft|overflow|.array|.more)\": [0-9]+,?$" | grep -c "[0-8]"'
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -c "[А-Яа-яЁё]"'
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -o ": \"[^\"]*[@_][^\"]*\"" | sed -E "s/^: \"status@broadcast\"/: \"\"/; s/@(c\.us|lid|g\.us|s\.whatsapp\.net|newsletter|broadcast)//g; s/^: \"(true|false)_/: \"_/" | grep -c "[A-Za-wyz]"'
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show | grep -o "\"[^\"]*\":" | sort -u | grep -c -v -E "^\"[\$A-Za-z9][A-Za-z9_]*\":$"'
```

Expected: число записанных форм (больше 0), затем `0`, `0`, `0`, `0`: ни одной цифры, кроме `9`, вне счётчиков; ни одной кириллической буквы; ни одной буквы, кроме `x`, в значениях-идентификаторах (с `@` или `_`), не считая `true`/`false` и сервера после `@`; ни одного имени поля, которое не похоже на имя поля (пробел, точка, `@`, `+`, другие знаки — так выглядело бы имя или номер, ставшее ключом; перенос итоговой проверки части 4 «проверить и латиницу»). Если хоть одно из четырёх чисел не `0` — **не** сохранять формы: выключить запись (`… waha-shapes.js off`) и записать расхождение (только число, не вывод).

Только если все четыре числа `0` — сохранить формы в рабочий каталог координатора (они обезличены) и выключить запись:

```bash
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js show' >"$S/s3p7-live-shapes.json"
on_server 'sudo -u deploy docker compose exec -T web node dist/waha-shapes.js off | grep -c "\"capturing\": false"'
```

(`$S` — рабочий каталог координатора вне репозитория.)

Expected: `1`. Координатор просматривает имена полей в `$S/s3p7-live-shapes.json` (латиница — имена полей WAHA и GOWS: `Info`, `Message`, `pushName`, …); имя поля, похожее на имя человека, — удалить файл и записать расхождение. Сравнить формы `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, групп (`@g.us`: чат входящего против чата в id) и конверта (`me.lid`) с тестами частей 3–4 и 7 (`waha-gows-forms.int-spec.ts`); расхождения — в план после проверки.

- [ ] **Step 8: Память, соединения, что хранит WAHA, что есть в образе**

Run:

```bash
on_server 'docker stats --no-stream --format "{{.Name}} {{.MemUsage}} {{.CPUPerc}}" | sort'
psql_server <<'SQL'
select 'connections', coalesce(usename, '-'), count(*) from pg_stat_activity group by usename order by usename;
select 'waha databases', count(*), pg_size_pretty(coalesce(sum(pg_database_size(datname)), 0)::bigint) from pg_database where datname not in ('amin', 'postgres', 'template0', 'template1');
select 'amin database', pg_size_pretty(pg_database_size('amin'));
SQL
on_server 'sudo -u deploy docker compose --profile whatsapp exec -T waha sh -c "for c in wget curl node; do command -v \$c >/dev/null && echo has-\$c; done; true"'
on_server 'docker diff $(sudo -u deploy docker compose --profile whatsapp ps -q waha) | awk "{print \$2}" | cut -d/ -f1-3 | sed -E "s/[0-9]{5,}/N/g; s/@[a-z.]+/@x/g" | sort | uniq -c | sort -rn | head -10'
```

Expected: память и процессор каждого контейнера (у `waha` — для `mem_limit`, сейчас 1 ГиБ; у `web` — с открытыми вкладками); соединения по ролям (`amin`, `waha`; у `waha` не больше 40); число и размер баз WAHA и базы `amin`; какие из `wget`, `curl`, `node` есть в образе WAHA (для `healthcheck`); каталоги, в которые WAHA писал внутри контейнера (для `read_only: true`). Всё — в итоги и в план после проверки.

- [ ] **Step 9: Время приёма и `LISTEN/NOTIFY`**

Принятое событие: от создания события в WAHA (`timestamp` конверта, миллисекунды) до записи в базу — верхняя граница времени приёма (включает отправку WAHA).

Run:

```bash
psql_server <<'SQL'
select 'admitted ms', count(*), round(percentile_cont(0.5) within group (order by d)::numeric, 1), round(percentile_cont(0.95) within group (order by d)::numeric, 1), round(max(d)::numeric, 1) from (select extract(epoch from received_at) * 1000 - (payload ->> 'timestamp')::numeric as d from channel_events where received_at > now() - interval '2 hours' and source_id not like 'reconcile:%' and payload ? 'timestamp') t;
SQL
```

Expected: `admitted ms N p50 p95 max` — записать; цель раздела 7 общего плана — ответ быстрее 100 мс под нагрузкой (здесь граница сверху, с задержкой WAHA).

Отброшенное событие (цель — единицы миллисекунд) и подпись: 200 подписанных доставок чата группы с выдуманным номером (`120363000000000000@g.us` — не чат человека; отбрасывается причиной `group` и только считается) и 5 доставок с неверной подписью, изнутри контейнера web на его же порт. Ключ берётся из окружения процесса и не печатается.

Run:

```bash
on_server 'sudo -u deploy docker compose exec -T web node --input-type=module -' <<'JS'
import { createHmac } from 'node:crypto';
const key = process.env.WAHA_WEBHOOK_HMAC_KEY;
if (key === undefined || key === '') {
  console.log('no webhook key');
  process.exit(0);
}
const ENDPOINT = 'http://127.0.0.1:3000/api/webhooks/whatsapp';
const chat = '120363000000000000@g.us';
const send = async (body, signature) => {
  const started = performance.now();
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-webhook-hmac': signature,
      'x-webhook-hmac-algorithm': 'sha512',
    },
    body,
  });
  await response.arrayBuffer();
  return { status: response.status, ms: performance.now() - started };
};
const bodyOf = (i) =>
  JSON.stringify({
    id: `evt_e2echeck${Date.now()}${i}`,
    timestamp: Date.now(),
    session: 'default',
    event: 'message.any',
    engine: 'GOWS',
    payload: {
      id: `false_${chat}_3EB0E2E${i}`,
      timestamp: Math.floor(Date.now() / 1000),
      from: chat,
      to: null,
      fromMe: false,
      body: '',
      hasMedia: false,
    },
  });
const times = [];
const statuses = {};
for (let i = 0; i < 200; i += 1) {
  const body = bodyOf(i);
  const { status, ms } = await send(body, createHmac('sha512', key).update(body).digest('hex'));
  times.push(ms);
  statuses[status] = (statuses[status] ?? 0) + 1;
}
const refused = {};
for (let i = 0; i < 5; i += 1) {
  const { status } = await send(bodyOf(1000 + i), '0'.repeat(128));
  refused[status] = (refused[status] ?? 0) + 1;
}
times.sort((a, b) => a - b);
const at = (q) => times[Math.min(times.length - 1, Math.floor(q * times.length))].toFixed(1);
console.log('dropped', JSON.stringify(statuses), 'p50', at(0.5), 'p95', at(0.95), 'max', times.at(-1).toFixed(1));
console.log('bad signature', JSON.stringify(refused));
JS
```

Expected: `dropped {"200":200} p50 … p95 … max …` (миллисекунды; цель — единицы мс, включая HTTP внутри контейнера); `bad signature {"401":5}`. Через минуту в журнале web — строка `channel events dropped` с `"whatsapp message.any group":200` (шаг 6, первая команда).

`LISTEN/NOTIFY`: владелец в течение минуты пишет с тестового номера 2–3 сообщения и отвечает одним из админки; координатор в это время:

```bash
psql_server <<'SQL' | grep -c "Asynchronous notification"
LISTEN amin_changes;
SELECT pg_sleep(60);
SELECT 1;
SQL
psql_server <<'SQL'
select 'notify queue', pg_notification_queue_usage();
SQL
```

Expected: число объявлений за минуту (единицы–десятки: каждое сообщение — `message.created`/`message.status` и `conversation.updated`); `notify queue 0` (или близко к 0: очередь не копится). Записать вместе со временем приёма.

- [ ] **Step 10: Повтор — одно сообщение один раз**

Сверка за шаги 4–5 уже прошла хотя бы раз и нашла те же сообщения.

Run:

```bash
on_server 'sudo -u deploy docker compose logs --no-color --since 2h worker 2>&1 | grep "whatsapp reconciled" | grep -o "\"found\":[0-9]*,\"added\":[0-9]*" | sort | uniq -c'
```

Expected: строки `N "found":K,"added":0` (сверка видит сообщения, но ничего не добавляет: все уже есть); `"added"` больше 0 означает, что webhook что-то потерял, — записать. Вместе с `repeats 0` шага 5 это проверка «дубль входящего не создаёт второе сообщение».

- [ ] **Step 11: Сторож после сценария**

Run:

```bash
psql_server <<'SQL'
select 'watch', session, restriction is not null, restarts_in_row, coalesce(restart_reason, '-'), (now() - checked_at) < interval '3 minutes' from channel_watch where channel = 'whatsapp';
SQL
```

Expected: `watch WORKING f 0 - t` или `… 0 session t` (ручной «Перезапустить» п. 14 сторож не считает; если сторож сам перезапускал сессию — число и причину записать). Ограничение (`t`) — записать время и не повторять отправки до снятия.

- [ ] **Step 12: Записать итоги**

В `docs/superpowers/plans/2026-10-09-stage-3/README.md`, раздел 9 «Итоги частей», — пункт «Часть 7 — сквозная проверка на сервере (дата)»: коммиты, числа `pnpm check`, итог каждого шага 1–11 (числами и да/нет владельца), ответы владельца о push-уведомлениях, Safari и «Нет связи» при выкладке, память и соединения, время приёма (принятое и отброшенное), объявления в минуту, формы GOWS для `message.ack`, `message.edited`, `message.revoked`, `message.reaction`, группы и `me` (обезличенные, по `$S/s3p7-live-shapes.json`; сами формы — в `docs/discovery/08-gows-shapes.md`, только если шаг 7 дал четыре `0`), решение по каждому пункту «Переносов из части 7 (план)», который закрыли наблюдения, и список задач плана после проверки. Если задача 7 части 4 не была выполнена отдельно — там же отметка, что она выполнена этим шагом; иначе — ссылка на её итоги, а числа, которые повторять не стали, не переписываются. Коммит документации с подписью `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, push.

Проверка до коммита:

```bash
git diff --cached | grep -c -E "^\+.*(([0-9]{11,12}|[0-9]{14,15})|[0-8][0-9]*@(c\.us|lid|s\.whatsapp\.net))"
```

Expected: `0` — ни одного номера, LID или идентификатора чата в коммите (и просмотр текста перед коммитом).
