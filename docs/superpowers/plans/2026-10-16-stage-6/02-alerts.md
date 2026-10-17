# Этап 6, часть 2. Тревоги и внешний сторож: `system_alerts`, задача `system.watch`, полоса тревог администратора, Healthchecks.io — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `5d7b0cb`**; перед проверкой ветка перенесена на `main` 7023c85 (запись координатора о первой копии в «Итогах» части 1; конфликт в «Итогах» — обе строки) (часть 1 слита: копии restic, `status.json`; `Tests  3192 passed (3192)`, `Test Files  317 passed (317)`; 36 миграций, последняя `0035_customer_name`). Рабочая ветка `stage-6-part-2` (worktree `$S/s6p2-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграция `0036_system_alerts`.**

**Goal:** Раз в минуту worker сам проверяет то, без чего платформа молча перестаёт работать — WhatsApp, OpenAI (деньги и ключ), дневной предел AI, сбои ходов AI, поставщиков, очередь, доставку, потерянные сообщения, диск, свежесть копий и доступность админки снаружи; найденное дважды подряд становится тревогой (одна запись на вид), трижды подряд чистое — закрывает её. Открытые тревоги администратор видит полосой над каждой страницей админки; если владелец задал ключ Healthchecks.io, тревоги уходят ему письмом или в Telegram (вид и код — без номеров, имён и текстов), а молчание сервера целиком даёт тревогу «пульс пропал».

**Architecture:** Пять частей в `apps/api/src/system/`: `SystemReadings` (одно чтение на группу: дешёвые счётные запросы по индексам, файл итога копий, `statfs` тома `media`, `GET https://<DOMAIN>/api/health/ready`), `evaluate` + `Streaks` (`system-rules.ts`: чистые функции правил раздела 3б карты и гистерезис «открыть после 2, закрыть после 3»), `SystemAlertsStore` (таблица `system_alerts`, одна открытая запись на вид — частичный уникальный индекс), `MonitorPinger` (пинг Healthchecks.io, только с ключом) и `SystemWatch` (задача `system.watch`: прочитать → оценить → записать → пинговать). Web отдаёт открытые тревоги в `GET /api/alerts` (поле `system`) только администратору; триггер `system_alerts` шлёт `system.alerts` в живые обновления (только `admin`). Копия итога копий для worker — `status/backups.json` (каталог 755, монтируется только для чтения), её пишет `backup-lib.sh` рядом с `backups/status.json`. `node dist/alert-probe.js` открывает и закрывает тревогу `probe` и пингует сторожа — проверка пути целиком; `deploy/monitor-setup.sh` один раз создаёт 9 проверок Healthchecks.io по `MONITOR_API_KEY`.

**Tech Stack:** TypeScript 6, NestJS 12, Drizzle ORM 0.45, PostgreSQL 18, pg-boss 12.36 (таблица `pgboss.job`, индекс `job_i11`), React 19 + Mantine + TanStack Query, i18next; Node.js 24 (`fetch`, `fs.statfs`); bash; тесты — Vitest 5 (поддельный приёмник пингов и поддельный адрес проверки — `node:http` на 127.0.0.1). Новых зависимостей нет. Новые переменные окружения (все необязательные): `DOMAIN` у worker (есть в `.env` для Caddy), `MONITOR_PING_KEY` у worker, `BACKUP_STATUS_FILE` (ставит `compose.yaml`), `MONITOR_API_KEY` (только `monitor-setup.sh`).

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 9 (уведомления), 10 (задачи очереди), 11 (сбои), 13 (наблюдаемость). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — разделы 3 («Внешний сторож», «Sentry», «Тревоги: данные/задача/показ»), 3б, 3г, 4 (строка 2), 5 («Из части 1»), 6, 7. Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `5d7b0cb` (`channel-alerts.ts`, `channel-watch.ts` — `isRestricted`, `daily-spend.ts` и `ai-run-log.ts` — `spentSince`, `bishkekDayStart`, `lost-messages.ts` — `countListed`, `queues.ts`, `job-runner.ts` — режим проверки выкладки не берёт задач, `worker.module.ts`, `config.ts`, `schema.ts` — индексы `ai_runs_created_at_idx`, `media_runs_created_at_idx`, `supplier_errors_code_occurred_at_idx`, `messages_out_status_occurred_at_idx`, миграция `0003_pgboss.sql` — `job_i11 (name, priority, created_on, start_after) WHERE state < 'active' AND NOT blocked`, `0018_change_notifications.sql` — образец триггера, `backup-lib.sh` — `write_status`, `compose.yaml`, `deploy.sh`, админка — `channel-alerts.tsx`, `knowledge-i18n.ts` — пространство текстов, которое приходит с файлом своего блока); код отдельно не собирался и не запускался до плана. Затем план применён **один раз** к рабочей ветке задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, скрипты — как написаны), коммит на задачу; строки `Tests`, `Test Files` и описания падений ниже — из этого прогона. Блоки TypeScript выровнены Prettier до прогона (только переносы строк). Отступления прогона — в описании шага «Прогнать все проверки» своей задачи: план исправлен, файлы записаны из плана заново, шаг повторён.

**Решения части** (направление — карта этапа, разделы 3 и 3б; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Таблица | `system_alerts`: `kind` (`text` + проверка, 18 видов — 17 правил и `probe`), `status` `open`/`resolved`, `code` (`^[a-z0-9_.:+-]{1,64}$`), `value` (число правила), `opened_at`, `last_seen_at`, `resolved_at`; одна открытая на вид — `system_alerts_kind_open_key` (частичный уникальный); история — `system_alerts_opened_at_idx`. Столбец карты `count` назван `value`: это не счётчик, а число правила (заданий, сбоев, процент свободного места) | задача 1 |
| Живые обновления | триггер `system_alerts_notify_change` → `{"type":"system.alerts"}` при открытии, закрытии и смене кода (не при ежеминутном `last_seen_at`); получатели — только `admin` | задачи 1, 6 |
| Гистерезис | в памяти worker (`Streaks`): открыть — 2 проверки подряд нашли (`public_down` — 3), закрыть — 3 чистых подряд (`public_down` — 2). Перезапуск worker начинает счёт заново: открытая тревога остаётся в базе и закрывается после 3 чистых. Группа, которую не удалось прочитать, счёт не меняет (журнал `system watch could not read` — группа и имя ошибки) | задачи 3, 5 |
| Нагрузка | одна задача в минуту (`exclusive`, ключ `system`, без повторов, 60 с): ~8 запросов — каждый по индексу и окну времени (сутки, час, 15 минут); потерянные сообщения (`LostMessages.countListed`, тяжелее других) — раз в 10 минут; без ключа — ни одного запроса наружу, кроме проверки своего домена | задачи 4, 5 |
| `openai_quota`, `openai_key` | открывается по отказу (`model_quota_exceeded`, `stt_…`, `describe_…`; `…unauthorized`) за 10 минут, если после него не было удачного вызова модели (`ai_runs.cost_usd > 0` или `media_runs.status = 'done'`); открытая держится, пока удачного вызова нет (окно — сутки) | задача 3 |
| `ai_failing`, `delivery_failed` | открыть — ≥ 3 за окно (15 минут, час); открытая закрывается, когда за окно их 0 | задача 3 |
| `disk_low` | открыть — < 15 % или < 5 ГБ свободно; открытая закрывается при > 20 % и > 6 ГБ (`statfs` тома `media`); `value` — процент свободного | задача 3 |
| Копии | `status/backups.json`: `backup` нет или файла нет — `backup_stale` `missing`; `off` — `backup_stale` `off` (выключенные копии не молчат); `failed` — код ошибки скрипта; `lastOkAt` старше 26 ч — `stale`; то же для `check` с 8 днями (при `off` у копии проверку не ждём); файл не читается или не по форме — `unreadable` | задачи 3, 4, 7 |
| `public_down` | `https://<DOMAIN>/api/health/ready`, 10 с, без перехода по редиректу; код — `http_<статус>`, `timeout`, `tls`, `no_answer`; при `DOMAIN` пустом или `localhost` (локальный стек) не проверяется | задачи 4, 5 |
| Пинги | `MONITOR_PING_KEY` есть: `amin-heartbeat` — каждую минуту (`open N`); области worker (`amin-whatsapp`, `amin-openai`, `amin-suppliers`, `amin-queue`, `amin-disk`, `amin-public`) — `/fail` с телом «вид код» на строку, пока в области открыта тревога, иначе обычный пинг; при смене и раз в 10 минут. `amin-backup` и `amin-backup-check` пингуют **только скрипты копий** (часть 1): пинг worker «всё хорошо» каждую минуту перебивал бы `/fail` скрипта. Адрес с ключом не попадает в журнал | задачи 2, 5 |
| Итог копий для worker | `backup-lib.sh` пишет копию `status/backups.json` (каталог 755, файл 644, замена переименованием) — монтируется в worker каталогом `./status:/var/lib/amin/status:ro`: файл, смонтированный сам по себе, после переименования остался бы старым, а `backups/` (750, дампы) worker не открыт. `deploy.sh` создаёт `status/` до запуска стека (Docker создал бы его от root) и заполняет из `backups/status.json` | задача 7 |
| Показ | `GET /api/alerts` — поле `system` только у `admin` (менеджеру его нет вовсе); полоса — `SystemAlerts` в общем файле, список и тексты (`alertsSystem`) — отдельным файлом, который грузится, только когда тревога есть; у каждой — что делать | задача 6 |
| `alert-probe` | `docker compose exec -T worker node dist/alert-probe.js`: открывает `probe`, пингует `amin-heartbeat/fail` («probe»), через 5 с закрывает и пингует `amin-heartbeat`; печатает «да/нет» и `monitor: yes / no_key / failed`; код 1 — если не закрылась или пинг не прошёл | задача 7 |
| `monitor-setup.sh` | 9 проверок (`unique: ["name"]` — повтор обновляет), `channels: "*"`; сроки: пульс 60 + 300 с, области — сутки + час, `amin-backup` — сутки + 2 ч, `amin-backup-check` — 7 суток + 4 ч; ключ — заголовком через стандартный ввод curl | задача 7 |

**Часть готова, когда** задачи 1–8 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, `pnpm build && bash scripts/e2e-smoke.sh` — код 0, `check-files.mjs` — 0 расхождений; основной файл админки вырос не больше чем на 1 kB gzip. **Выкладка:** миграция `0036` (только добавляет); worker получает `DOMAIN`, `MONITOR_PING_KEY`, каталог `status/`; пробный запуск `deploy.sh` получает `DOMAIN` и `MONITOR_PING_KEY` по имени (неверное значение — отказ до переключения). **После выкладки** — координатор (задача 9): тревог 0, задачи `system.watch` идут, `alert-probe` открыл и закрыл `probe`; после ключей владельца — `monitor-setup.sh` и пинги.

## Global Constraints

Правила этапов 1–5 и части 1 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Часть не касается AI.
2. **Личные данные:** в `system_alerts`, в журнал, в тело и адрес пинга, в событие живых обновлений — только вид, код (из правил, а не из данных) и число; ни номера, ни имени, ни текста, ни пути файла. Тест на тело пинга и на журнал.
3. **Секреты:** `MONITOR_PING_KEY` — `Secret`; адрес пинга (в нём ключ) не попадает ни в журнал, ни в ошибку; `MONITOR_API_KEY` читает только `monitor-setup.sh`, передаёт curl через стандартный ввод.
4. **Без ключа** — ни одного запроса к сторожу (тест). Тесты не ходят во внешний мир: сторож и «свой домен» — `node:http` на 127.0.0.1.
5. **База:** `system.watch` только читает рабочие таблицы и пишет `system_alerts`; каждый запрос — по индексу и с окном времени; транзакций с внешними вызовами нет.
6. **Сервер:** автор на сервер не ходит; шаги после выкладки — координатор (задача 9), только числа и коды в выводе.

## Review Focus

1. **Правила и гистерезис** (задачи 3, 5): каждое правило раздела 3б, пороги открытия и закрытия, «не прочитано» ≠ «чисто», одна запись на вид при гонке (`ON CONFLICT DO NOTHING`).
2. **Нагрузка** (задача 4): каждый запрос попадает в индекс (`EXPLAIN` тех же условий, что у запросов, в задаче 4), окна времени, `LostMessages` раз в 10 минут.
3. **Пинги и данные** (задачи 2, 5, 7): без ключа — ничего; адрес с ключом не в журнале; тело — вид и код; области копий пингуют только скрипты.
4. **Доступ** (задача 6): `system` только у `admin`; событие `system.alerts` — только `admin`.
5. **Выкладка** (задача 7): `status/` до запуска стека, права, монтирование каталогом, `-e DOMAIN -e MONITOR_PING_KEY` в пробном запуске, `RELEASE_FILES` и workflow.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` этого прогона). До части — `Tests  3192 passed (3192)`, `Test Files  317 passed (317)`:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3201 passed (3201)`, `Test Files  319 passed (319)` |
| 2 | `Tests  3210 passed (3210)`, `Test Files  321 passed (321)` |
| 3 | `Tests  3228 passed (3228)`, `Test Files  322 passed (322)` |
| 4 | `Tests  3238 passed (3238)`, `Test Files  323 passed (323)` |
| 5 | `Tests  3247 passed (3247)`, `Test Files  326 passed (326)` |
| 6 | `Tests  3253 passed (3253)`, `Test Files  328 passed (328)` |
| 7 | `Tests  3261 passed (3261)`, `Test Files  330 passed (330)` |
| 8 | `Tests  3261 passed (3261)`, `Test Files  330 passed (330)` (документы) |

После исправлений проверки (+3 теста в `system-readings.int-spec.ts`: C1, M1, M5) измерен только итог полного прогона: `Tests  3260 passed | 1 failed (3261)` (ложное падение `samo-prices.spec.ts`, отдельно `59 passed (59)`), `Test Files  330`; числа задач 4–7 в таблице — арифметика (+3 к прежним).

---
### Task 1: Миграция 0036 — `system_alerts`, событие `system.alerts`, контракты тревог

Таблица тревог платформы и то, что о ней знают обе роли: виды и форма тревоги в `@amin/contracts` (`SYSTEM_ALERT_KINDS`, `SystemAlertSchema`, поле `system` ответа `GET /api/alerts` — необязательное: менеджеру его нет), событие живых обновлений `system.alerts` (получатели — только `admin`), триггер, который его шлёт. Одна открытая тревога вида — частичный уникальный индекс; закрытые остаются историей.

**Files:**
- Create: `apps/api/drizzle/0036_system_alerts.sql` (drizzle-kit, затем замена целиком), `apps/api/drizzle/meta/0036_snapshot.json` (drizzle-kit)
- Modify: `packages/contracts/src/alerts.ts` (замена целиком), `packages/contracts/src/realtime.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/realtime/realtime-server.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit) — правка скриптом
- Test: `packages/contracts/src/system-alerts.spec.ts`, `apps/api/test/system-alerts-tables.int-spec.ts` (новые); `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/customer-name-tables.int-spec.ts` (правка скриптом)

**Interfaces:**
- Produces: `SYSTEM_ALERT_KINDS`, `SystemAlertKind`, `SYSTEM_ALERT_CODE_PATTERN`, `SystemAlertSchema`/`SystemAlert`, `AlertsResponse.system?` (`@amin/contracts`); событие `{ type: 'system.alerts' }`; `systemAlerts`, `SYSTEM_ALERT_KINDS`, `SystemAlertKind`, `SYSTEM_ALERT_STATUSES`, `SystemAlertRow` (`schema.ts`).

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом или заменяет, должны быть такими, как в `5d7b0cb`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
71279469facc9ca5f525362046cd64bcf1e0ff8c packages/contracts/src/alerts.ts
376c0f10db9bf553e2df4eaa5d7df96d2c29d5fa packages/contracts/src/realtime.ts
2944b4dc6a9b5d81456eaf12c54b769a10e4b515 apps/api/src/db/schema.ts
459c9b4c90fe87bb00d82da9aba59468eccd0727 apps/api/src/realtime/realtime-server.ts
b7d96d7adea5e41108586a1e16d26f2813bfa751 apps/api/test/migrate.int-spec.ts
46b0ab567f1d9717729535a8f085b2490ee27e9c apps/api/test/database.int-spec.ts
7f64d4226ef8f102e50efe8fd4686716f1fe5119 apps/api/test/customer-name-tables.int-spec.ts
a5b2ccae24ceae0960ee652d2fa7cc684346e7a4 apps/api/test/schema.int-spec.ts
d5cd622b7879e100f997775c39fb8b2936ae0c54 apps/api/src/config/config.ts
44ff5c5a72cb74f3e186b6e6db95c527186634d8 apps/api/src/queue/queues.ts
792f35034e6c47c7709d47698a9d70a7bab2b63b apps/api/src/worker/worker.module.ts
8fc80c8ab9b159d8bb90394792072d0d9ccf0db7 apps/api/src/channels/channels-worker.module.ts
200965e15ffe998cdcabffe4133522cb01f52513 apps/api/test/worker-release-check.int-spec.ts
253ba4f65487c184e29eb0839ff3b5d12c57beab apps/api/test/worker-queue.int-spec.ts
0ffd006a91272c84ed039ca08214c6f9c007894c apps/api/src/channels/alerts.controller.ts
323f2dc08882ce3ef022eb36b0878b3580916376 apps/api/src/channels/channels-web.module.ts
1a10fc2f0f97a7a89e33b69dfa67762d5df98d53 apps/admin/src/i18n/i18n.ts
68cc90adfcd344d0cb315c652d9e7fd7b59b8111 apps/admin/src/layout/app-layout.tsx
f70de3617a884908d9cfc3300f89e6de0e455217 apps/admin/src/realtime/use-realtime.ts
f767f84e028676b4e58602a1b747461e5bd60262 deploy/compose.yaml
71ffc1d1e8eae011623086457417c4224e86a382 deploy/deploy.sh
7c565d59a3bba7d232b4032554dd055f89672573 deploy/backup-lib.sh
d7e806bd7aca7e27971f1429e7347c8944d28188 deploy/env.example
1d1d24b02a1a7e9eaa21a639f7b1a2ae50ad299a deploy/test/fakes/curl
d30f1fd788a9a8a442a1344ddac49ec6e8cd0c98 deploy/test/server.ts
2fec4c334ca21c1b33ddedb717a73e7227de77d2 deploy/test/backup.spec.ts
8c703874c3274781f8cbf9d01bca17abe6ec2339 deploy/test/release-files.spec.ts
562122f72d45c50d03f15ce812e790efd278d6a8 .github/workflows/deploy.yml
bebed1559a63395a58adf5dd0492d2ead4610f01 .gitignore
d2bfd8c6c58e3bd44612e051961c92438cd526ac README.md
630e1eb3c13590455381a0314394d8e4530e0c58 docs/superpowers/specs/2026-10-05-travel-platform-design.md
c80ff3f34b4424cbc3f7f17a25e51ebdaa585b6e docs/superpowers/plans/2026-10-16-stage-6/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/system-alerts.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { AlertsResponseSchema, SYSTEM_ALERT_KINDS, SystemAlertSchema } from './alerts.js';
import { RealtimeEventSchema } from './realtime.js';

const OPENED = '2026-10-17T08:00:00.000Z';
const SEEN = '2026-10-17T08:05:00.000Z';

/** The alerts of the platform (stage 6, part 2): a kind, a code, a number and times. */
describe('the alerts of the platform', () => {
  it('knows the seventeen rules of system.watch and the probe of the monitor', () => {
    expect(SYSTEM_ALERT_KINDS).toHaveLength(18);
    expect(SYSTEM_ALERT_KINDS).toContain('openai_quota');
    expect(SYSTEM_ALERT_KINDS).toContain('backup_check_stale');
    expect(SYSTEM_ALERT_KINDS).toContain('probe');
  });

  it('takes a kind, a code and a number, and nothing of a customer', () => {
    expect(
      SystemAlertSchema.parse({
        kind: 'queue_stuck',
        code: 'ai.reply',
        value: 3,
        since: OPENED,
        lastSeen: SEEN,
        phone: '996700000000',
      }),
    ).toEqual({ kind: 'queue_stuck', code: 'ai.reply', value: 3, since: OPENED, lastSeen: SEEN });
  });

  it('refuses a kind nobody knows, and a code that is not a word of the rules', () => {
    const alert = { code: null, value: null, since: OPENED, lastSeen: SEEN };
    expect(SystemAlertSchema.safeParse({ ...alert, kind: 'banned' }).success).toBe(false);
    for (const code of ['Quota', 'two words', 'а', '']) {
      expect(SystemAlertSchema.safeParse({ ...alert, kind: 'disk_low', code }).success).toBe(false);
    }
  });

  it('gives the alerts of the platform to an administrator, and leaves them out for a manager', () => {
    const channels = { alerts: [], heldMessages: 0 };
    expect(AlertsResponseSchema.parse(channels)).toEqual(channels);
    const system = [{ kind: 'disk_low', code: null, value: 12, since: OPENED, lastSeen: SEEN }];
    expect(AlertsResponseSchema.parse({ ...channels, system })).toEqual({ ...channels, system });
  });

  it('tells the panels that the alerts of the platform changed, by the kind of the event alone', () => {
    expect(RealtimeEventSchema.parse({ type: 'system.alerts', kind: 'disk_low' })).toEqual({
      type: 'system.alerts',
    });
  });
});
```

Создайте `apps/api/test/system-alerts-tables.int-spec.ts`:

```ts
import { setTimeout as sleep } from 'node:timers/promises';
import { SYSTEM_ALERT_KINDS as CONTRACT_KINDS } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { SYSTEM_ALERT_KINDS } from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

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
 * The alerts of the platform in the tables (migration 0036, stage 6, part 2): one open alert of a
 * kind, the closed ones kept, a kind, a code and a number only, and the event of the live updates.
 * A database of its own, migrated: no row of these tests reaches another file.
 */
describe('the alerts of the platform in the tables', () => {
  const created: string[] = [];
  const events: string[] = [];
  let client: pg.Client;
  let listener: pg.Client;

  const insert = (kind: string, values: { status?: string; code?: string | null } = {}) =>
    client.query(
      `INSERT INTO system_alerts (kind, status, code, resolved_at) VALUES ($1, $2, $3, $4)`,
      [
        kind,
        values.status ?? 'open',
        values.code ?? null,
        values.status === 'resolved' ? new Date() : null,
      ],
    );

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    listener = new pg.Client({ connectionString: database.url });
    await listener.connect();
    listener.on('notification', (message) => events.push(message.payload ?? ''));
    await listener.query('LISTEN amin_changes');
  });

  beforeEach(async () => {
    await client.query('DELETE FROM system_alerts');
    await sleep(100);
    events.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('knows the same kinds as the contracts', () => {
    expect([...SYSTEM_ALERT_KINDS]).toEqual([...CONTRACT_KINDS]);
  });

  it('keeps one open alert of a kind, and as many closed ones as there were', async () => {
    await insert('disk_low');
    expect(await brokenConstraint(insert('disk_low'))).toBe('system_alerts_kind_open_key');
    await client.query(
      `UPDATE system_alerts SET status = 'resolved', resolved_at = now() WHERE kind = 'disk_low'`,
    );
    await insert('disk_low');
    await insert('disk_low', { status: 'resolved' });
    await insert('queue_stuck', { code: 'ai.reply' });

    const { rows } = await client.query<{ kind: string; status: string; count: number }>(
      `SELECT kind, status, count(*)::int AS count FROM system_alerts
       GROUP BY kind, status ORDER BY kind, status`,
    );
    expect(rows).toEqual([
      { kind: 'disk_low', status: 'open', count: 1 },
      { kind: 'disk_low', status: 'resolved', count: 2 },
      { kind: 'queue_stuck', status: 'open', count: 1 },
    ]);
  });

  it('refuses a kind nobody knows, a code of anything but the rules, and an end without its time', async () => {
    expect(await brokenConstraint(insert('banned'))).toBe('system_alerts_kind_check');
    expect(await brokenConstraint(insert('disk_low', { code: 'Айгуль' }))).toBe(
      'system_alerts_code_check',
    );
    expect(await brokenConstraint(insert('disk_low', { code: 'two words' }))).toBe(
      'system_alerts_code_check',
    );
    expect(
      await brokenConstraint(
        client.query(`INSERT INTO system_alerts (kind, status) VALUES ('disk_low', 'resolved')`),
      ),
    ).toBe('system_alerts_resolved_at_check');
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO system_alerts (kind, status, resolved_at) VALUES ('disk_low', 'muted', now())`,
        ),
      ),
    ).toBe('system_alerts_status_check');
  });

  it('tells the panels when an alert opens, changes its code or closes — not when it is seen again', async () => {
    await insert('queue_stuck', { code: 'ai.reply' });
    await client.query(
      `UPDATE system_alerts SET last_seen_at = now(), value = 4 WHERE kind = 'queue_stuck'`,
    );
    await client.query(`UPDATE system_alerts SET code = 'message.send' WHERE kind = 'queue_stuck'`);
    await client.query(
      `UPDATE system_alerts SET status = 'resolved', resolved_at = now() WHERE kind = 'queue_stuck'`,
    );
    await sleep(200);

    expect(events.map((event) => JSON.parse(event) as unknown)).toEqual([
      { type: 'system.alerts' },
      { type: 'system.alerts' },
      { type: 'system.alerts' },
    ]);
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/test/migrate.int-spec.ts', [
    ('{ applied: 36 }', '{ applied: 37 }', 2),
    ("{ count: '36' }", "{ count: '37' }", 3),
    (
        """      'suppliers',
      'tool_calls',
""",
        """      'suppliers',
      'system_alerts',
      'tool_calls',
""",
        1,
    ),
    (
        """      'messages_notify_change',
    ]);
""",
        """      'messages_notify_change',
      'system_alerts_notify_change',
    ]);
""",
        1,
    ),
])
edit('apps/api/test/database.int-spec.ts', [(
    """      'suppliers',
      'tool_calls',
""",
    """      'suppliers',
      'system_alerts',
      'tool_calls',
""",
    1,
)])
# 0035 runs again with every later migration: 0036 too, itself safe to run again.
edit('apps/api/test/customer-name-tables.int-spec.ts', [
    ('    expect(reopened).toBe(1);\n', '    expect(reopened).toBe(2);\n', 1),
    ('    expect(await runMigrations(url)).toEqual({ applied: 1 });\n', '    expect(await runMigrations(url)).toEqual({ applied: 2 });\n', 1),
])
edit('apps/api/test/schema.int-spec.ts', [(
    """      'suppliers_pkey',
""",
    """      'suppliers_pkey',
      'system_alerts_kind_open_key',
      'system_alerts_opened_at_idx',
      'system_alerts_pkey',
""",
    1,
)])
print('tests updated')
PY
```

Expected: `tests updated`.

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run packages/contracts/src/system-alerts.spec.ts apps/api/test/system-alerts-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts`

Expected: FAIL — 13 из 28: `system-alerts.spec.ts` — все пять (`TypeError: Cannot read properties of undefined (reading 'parse')` и `'safeParse'` — нет `SystemAlertSchema`, `AssertionError: Target cannot be null or undefined` — нет `SYSTEM_ALERT_KINDS`, ответ без `system` — `expected { alerts: [], heldMessages: +0 } to deeply equal { …(1) }`, событие `system.alerts` не читается — `ZodError`); `system-alerts-tables.int-spec.ts` — все четыре (`error: relation "system_alerts" does not exist`, виды схемы не найдены); `migrate.int-spec.ts` — три (`expected { applied: 36 } to deeply equal { applied: 37 }`, `expected [ { count: '36' } ] to deeply equal [ { count: '37' } ]`, `expected [ { applied: 36 }, { applied: +0 } ] to deeply equal [ { applied: 37 }, { applied: +0 } ]`); `schema.int-spec.ts` — список индексов (`expected [ …(108) ] to deeply equal [ …(111) ]`). `Test Files  4 failed (4)`, `Tests  13 failed | 15 passed (28)`.

- [ ] **Step 4: Контракты тревог платформы и событие `system.alerts`**

Замените содержимое `packages/contracts/src/alerts.ts` целиком на:

```ts
import * as z from 'zod';

/*
 * The alerts of the admin panel (spec, sections 8 and 11; stage 3, part 5): what the watchdog of a
 * channel found that the people answering customers must know — WhatsApp does not work, answer from
 * the phone; WhatsApp restricts the number. Every signed-in manager sees them; nothing of the
 * account or of a chat is in them.
 */

/**
 * - `waha_unavailable` — the WhatsApp gateway (WAHA) does not answer;
 * - `session_down` — the session stopped, failed or does not start: nothing comes in or goes out;
 * - `session_unpaired` — the session waits for a QR code: the number is not linked;
 * - `restricted` — WhatsApp restricts messages to new contacts (errors 463, 475): until `until`;
 * - `restarted` — the watchdog restarted the session lately, for `reason`;
 * - `watchdog_silent` — the watchdog itself has not looked for a while (the worker is down).
 */
export const ALERT_KINDS = [
  'waha_unavailable',
  'session_down',
  'session_unpaired',
  'restricted',
  'restarted',
  'watchdog_silent',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** Why the watchdog restarted the session (`restarted`). */
export const ALERT_RESTART_REASONS = ['session', 'send_failures', 'silence'] as const;
export type AlertRestartReason = (typeof ALERT_RESTART_REASONS)[number];

/** One alert. Times are ISO 8601. */
export const AlertSchema = z.object({
  channel: z.literal('whatsapp'),
  kind: z.enum(ALERT_KINDS),
  /** Since when it holds; null when not known. */
  since: z.iso.datetime({ offset: true }).nullable(),
  /** `restricted`: when WhatsApp lifts it; null when it did not say, and for other kinds. */
  until: z.iso.datetime({ offset: true }).nullable(),
  /** `restarted`: why; null for other kinds. */
  reason: z.enum(ALERT_RESTART_REASONS).nullable(),
});
export type Alert = z.infer<typeof AlertSchema>;

/*
 * The alerts of the platform itself (stage 6, part 2): what the job `system.watch` of the worker
 * found, once a minute — WhatsApp, OpenAI, the suppliers, the queue, the disk, the backups, the
 * panel from outside. An administrator's only: the managers see the alerts of the channels above.
 * A kind, a code and a number — never a number of a customer, a name or a text.
 */

/**
 * - `whatsapp_down` — WAHA does not answer or the session does not work for 5 minutes, or the
 *   watchdog of the channel is silent;
 * - `whatsapp_unpaired` — the number was unlinked;
 * - `whatsapp_restricted` — WhatsApp restricts messages to new contacts;
 * - `openai_quota` — OpenAI refused for the money or the limit of the project;
 * - `openai_key` — OpenAI refused the key;
 * - `ai_budget` — the daily limit of the AI is spent;
 * - `ai_failing` — the passes of the AI's turns fail (3 within 15 minutes);
 * - `supplier_auth` — a supplier refused our token or address (`auth`) within the hour;
 * - `catalog_stale` — a supplier's catalog was not synced for 48 hours;
 * - `queue_stuck` — a job of the messages, the AI or the files has waited for more than 5 minutes;
 * - `dead_letter` — jobs failed for good within the hour;
 * - `delivery_failed` — 3 outgoing messages failed within the hour;
 * - `lost_messages` — messages of the listed chats were lost within the day;
 * - `disk_low` — the disk of the files is almost full;
 * - `backup_stale` — no successful backup for 26 hours, or the last one failed, or none is made;
 * - `backup_check_stale` — no successful restore check for 8 days, or the last one failed;
 * - `public_down` — the panel does not answer from outside;
 * - `probe` — the check of the way to the external monitor (`alert-probe`): opened and closed at once.
 */
export const SYSTEM_ALERT_KINDS = [
  'whatsapp_down',
  'whatsapp_unpaired',
  'whatsapp_restricted',
  'openai_quota',
  'openai_key',
  'ai_budget',
  'ai_failing',
  'supplier_auth',
  'catalog_stale',
  'queue_stuck',
  'dead_letter',
  'delivery_failed',
  'lost_messages',
  'disk_low',
  'backup_stale',
  'backup_check_stale',
  'public_down',
  'probe',
] as const;
export type SystemAlertKind = (typeof SYSTEM_ALERT_KINDS)[number];

/** A code of an alert: a word of the rules (`quota_exceeded`, `ai.reply`, `http_503`). */
export const SYSTEM_ALERT_CODE_PATTERN = /^[a-z0-9_.:+-]{1,64}$/;

/** One open alert of the platform. Times are ISO 8601. */
export const SystemAlertSchema = z.object({
  kind: z.enum(SYSTEM_ALERT_KINDS),
  /** What exactly: the state of the session, the code of a failure, a queue; null — nothing more. */
  code: z.string().regex(SYSTEM_ALERT_CODE_PATTERN).nullable(),
  /** The number of the rule at the last check (jobs, failures, percent of the disk free). */
  value: z.int().nullable(),
  /** Since when it is open. */
  since: z.iso.datetime({ offset: true }),
  /** When `system.watch` found it last. */
  lastSeen: z.iso.datetime({ offset: true }),
});
export type SystemAlert = z.infer<typeof SystemAlertSchema>;

/**
 * `GET /api/alerts`: the alerts in force, and how many outgoing messages wait for the channel;
 * `system` — the open alerts of the platform, for an administrator only (a manager's answer has
 * no such field).
 */
export const AlertsResponseSchema = z.object({
  alerts: z.array(AlertSchema).max(20),
  heldMessages: z.int().min(0),
  system: z.array(SystemAlertSchema).max(SYSTEM_ALERT_KINDS.length).optional(),
});
export type AlertsResponse = z.infer<typeof AlertsResponseSchema>;
```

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

edit('packages/contracts/src/realtime.ts', [
    (
        """ * - `resync` — the server may have missed changes""",
        """ * - `system.alerts` — an alert of the platform opened, closed or changed its code (stage 6, part
 *   2): administrators only;
 * - `resync` — the server may have missed changes""",
    ),
    (
        """  z.object({ type: z.literal('resync') }),
]);""",
        """  z.object({ type: z.literal('system.alerts') }),
  z.object({ type: z.literal('resync') }),
]);""",
    ),
])
edit('apps/api/src/realtime/realtime-server.ts', [(
    """  'conversation.handoff': ['manager', 'admin'],
""",
    """  'conversation.handoff': ['manager', 'admin'],
  // The alerts of the platform are an administrator's (stage 6, part 2).
  'system.alerts': ['admin'],
""",
)])
print('contracts updated')
PY
```

Expected: `contracts updated`.

- [ ] **Step 5: Таблица в схеме**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

SCHEMA = Path('apps/api/src/db/schema.ts')
edits = [
    (
        """    check('channel_watch_restarts_in_row_check', sql`${t.restartsInRow} >= 0`),
  ],
);
""",
        """    check('channel_watch_restarts_in_row_check', sql`${t.restartsInRow} >= 0`),
  ],
);

/**
 * The kinds of the alerts of the platform (stage 6, part 2): what `system.watch` checks once a
 * minute, and `probe` — the check of the way to the external monitor (`alert-probe`). The same list
 * as SYSTEM_ALERT_KINDS of @amin/contracts (a test checks that they agree).
 */
export const SYSTEM_ALERT_KINDS = [
  'whatsapp_down',
  'whatsapp_unpaired',
  'whatsapp_restricted',
  'openai_quota',
  'openai_key',
  'ai_budget',
  'ai_failing',
  'supplier_auth',
  'catalog_stale',
  'queue_stuck',
  'dead_letter',
  'delivery_failed',
  'lost_messages',
  'disk_low',
  'backup_stale',
  'backup_check_stale',
  'public_down',
  'probe',
] as const;
export type SystemAlertKind = (typeof SYSTEM_ALERT_KINDS)[number];
/** `open` — in force; `resolved` — over, kept as the history of the alerts. */
export const SYSTEM_ALERT_STATUSES = ['open', 'resolved'] as const;
export type SystemAlertStatus = (typeof SYSTEM_ALERT_STATUSES)[number];
/** The form of a code (SYSTEM_ALERT_CODE_PATTERN of @amin/contracts), for a CHECK. */
const SYSTEM_ALERT_CODE_SQL = sql.raw(`'^[a-z0-9_.:+-]{1,64}$'`);

/**
 * The alerts of the platform (stage 6, part 2): a row per alert from its opening to its end, one
 * open row of a kind at most (the partial unique index); the closed ones are the history.
 * `system.watch` opens a row after two checks in a row found the problem and closes it after three
 * that did not (`public_down`: three and two); the administrators see the open ones above every
 * page, and the external monitor (Healthchecks.io) gets the kind and the code. A kind, a code, a
 * number and times — nothing of a customer.
 */
export const systemAlerts = pgTable(
  'system_alerts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    kind: text('kind', { enum: SYSTEM_ALERT_KINDS }).notNull(),
    status: text('status', { enum: SYSTEM_ALERT_STATUSES }).notNull().default('open'),
    /** What exactly (`quota_exceeded`, `ai.reply`, the code of a failed backup); empty — nothing. */
    code: text('code'),
    /** The number of the rule at the last check: jobs, failures, percent of the disk free. */
    value: integer('value'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    /** The last check that found it. */
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    /** When it was closed; empty while it is open. */
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    // One open alert of a kind: a second opening finds it (ON CONFLICT DO NOTHING); also the read
    // of the open ones every minute — a few rows, whatever the history.
    uniqueIndex('system_alerts_kind_open_key')
      .on(t.kind)
      .where(sql`${t.status} = 'open'`),
    // The history, newest first.
    index('system_alerts_opened_at_idx').on(t.openedAt),
    check('system_alerts_kind_check', sql`${t.kind} in ${sqlList(SYSTEM_ALERT_KINDS)}`),
    check('system_alerts_status_check', sql`${t.status} in ${sqlList(SYSTEM_ALERT_STATUSES)}`),
    check('system_alerts_code_check', sql`${t.code} ~ ${SYSTEM_ALERT_CODE_SQL}`),
    check(
      'system_alerts_resolved_at_check',
      sql`(${t.status} = 'open') = (${t.resolvedAt} is null)`,
    ),
  ],
);
""",
    ),
    (
        """export type MediaRun = typeof mediaRuns.$inferSelect;
""",
        """export type MediaRun = typeof mediaRuns.$inferSelect;
export type SystemAlertRow = typeof systemAlerts.$inferSelect;
""",
    ),
]
text = SCHEMA.read_text()
for old, new in edits:
    if text.count(old) != 1:
        raise SystemExit(f'schema.ts: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
SCHEMA.write_text(text)
print('schema.ts updated')
PY
```

Expected: `schema.ts updated`.

- [ ] **Step 6: Создать миграцию**

Run: `pnpm --filter @amin/api db:generate --name system_alerts`

Expected: код выхода 0; в конце вывода — `[✓] Your SQL migration file ➜ drizzle/0036_system_alerts.sql 🚀`; `0036_snapshot.json` — с `prevId` снимка `0035`. drizzle-kit пишет те же таблицу и два индекса, что шаг 7, но без `IF NOT EXISTS`, без функции и триггера.

Снимок `0036_snapshot.json` и `_journal.json` остаются как их написал drizzle-kit.

- [ ] **Step 7: Написать миграцию**

Замените содержимое `apps/api/drizzle/0036_system_alerts.sql` целиком на:

```sql
-- drizzle-kit (`db:generate --name system_alerts`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 2), as every migration after 0026: the table and its indexes are made only
-- when missing, the function and the trigger of the live updates are replaced.
--
-- `system_alerts`: the alerts of the platform (`system.watch`, once a minute): a row per alert from
-- its opening to its end, one open row of a kind at most; the closed ones are the history. A kind,
-- a code, a number and times — nothing of a customer.
CREATE TABLE IF NOT EXISTS "system_alerts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"code" text,
	"value" integer,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "system_alerts_kind_check" CHECK ("system_alerts"."kind" in ('whatsapp_down', 'whatsapp_unpaired', 'whatsapp_restricted', 'openai_quota', 'openai_key', 'ai_budget', 'ai_failing', 'supplier_auth', 'catalog_stale', 'queue_stuck', 'dead_letter', 'delivery_failed', 'lost_messages', 'disk_low', 'backup_stale', 'backup_check_stale', 'public_down', 'probe')),
	CONSTRAINT "system_alerts_status_check" CHECK ("system_alerts"."status" in ('open', 'resolved')),
	CONSTRAINT "system_alerts_code_check" CHECK ("system_alerts"."code" ~ '^[a-z0-9_.:+-]{1,64}$'),
	CONSTRAINT "system_alerts_resolved_at_check" CHECK (("system_alerts"."status" = 'open') = ("system_alerts"."resolved_at" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "system_alerts_kind_open_key" ON "system_alerts" USING btree ("kind") WHERE "system_alerts"."status" = 'open';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "system_alerts_opened_at_idx" ON "system_alerts" USING btree ("opened_at");--> statement-breakpoint
-- The live updates (migration 0018): an alert opened or closed, or its code changed, is announced
-- to the open panels (`system.alerts`, administrators only); a look that found it again (its
-- `last_seen_at` and `value`, every minute) is not.
CREATE OR REPLACE FUNCTION notify_system_alert_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (OLD.status, OLD.code) IS NOT DISTINCT FROM (NEW.status, NEW.code) THEN
      RETURN NULL;
    END IF;
  END IF;
  PERFORM pg_notify('amin_changes', json_build_object('type', 'system.alerts')::text);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS system_alerts_notify_change ON system_alerts;--> statement-breakpoint
CREATE TRIGGER system_alerts_notify_change
AFTER INSERT OR UPDATE ON system_alerts
FOR EACH ROW
EXECUTE FUNCTION notify_system_alert_change();
```

- [ ] **Step 8: Убедиться, что тесты проходят**

Run: `pnpm vitest run packages/contracts/src/system-alerts.spec.ts packages/contracts/src/realtime.spec.ts apps/api/test/system-alerts-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/realtime.int-spec.ts && pnpm --filter @amin/api db:check`

Expected: PASS — `Test Files  6 passed (6)`, `Tests  46 passed (46)`; `db:check` — `Everything's fine 🐶🔥`.

- [ ] **Step 9: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3201 passed (3201)`, `Test Files  319 passed (319)`; `prettier`, `eslint` и `pnpm build` — код 0. Отступления прогона (план исправлен, файлы тестов взяты из коммита заново, скрипт шага 2 повторён; шаг 3 повторён с убранным кодом задачи): (1) `migrate.int-spec.ts` содержит `{ applied: 36 }` дважды, а `{ count: '36' }` трижды — у скрипта шага 2 своё число мест на каждую замену; (2) шаг 8 нашёл в том же тесте ещё два списка — таблиц (`system_alerts`) и триггеров (`system_alerts_notify_change`); (3) тест «refuses …»: строка `status = 'muted'` без `resolved_at` нарушала сначала `system_alerts_resolved_at_check` — вставка с `resolved_at`; (4) первый полный прогон нашёл список таблиц в `database.int-spec.ts` и `customer-name-tables.int-spec.ts › runs 0035 again over itself` (`expected 2 to be 1`: повтор 0035 теперь проходит и 0036 — она тоже безопасна для повтора) — обе правки добавлены в скрипт шага 2; второй полный прогон — без падений.

- [ ] **Step 10: Коммит**

```bash
git add packages/contracts/src/alerts.ts packages/contracts/src/realtime.ts packages/contracts/src/system-alerts.spec.ts apps/api/src/db/schema.ts apps/api/src/realtime/realtime-server.ts apps/api/drizzle/0036_system_alerts.sql apps/api/drizzle/meta/0036_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/test/system-alerts-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/customer-name-tables.int-spec.ts
git commit -m "feat(db): system_alerts keeps the alerts of the platform, one open of a kind; the event system.alerts tells the administrators (migration 0036)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Переменные тревог и пинг внешнего сторожа — `DOMAIN`, `MONITOR_PING_KEY`, `BACKUP_STATUS_FILE`, `MonitorPinger`

Три необязательные переменные worker: имя домена админки (для проверки снаружи), ключ пинга Healthchecks.io (`Secret`) и путь к копии итога копий. `SystemWatchOptions` собирает из них то, что нужно задаче, — тесты подменяют адреса. `MonitorPinger` пингует проверку сторожа (`POST <base>/<key>/<slug>[/fail]`, тело — строки «вид код»), 10 секунд на запрос; без ключа не делает ничего; в журнал — проверка и HTTP-статус или имя ошибки, никогда адрес (в нём ключ).

**Files:**
- Create: `apps/api/src/system/system-watch-options.ts`, `apps/api/src/system/monitor-pinger.ts`
- Modify: `apps/api/src/config/config.ts` (правка скриптом)
- Test: `apps/api/src/config/monitor-config.spec.ts`, `apps/api/src/system/monitor-pinger.spec.ts`

**Interfaces:**
- Consumes: `Secret`, `describeError`.
- Produces: `AppConfig.DOMAIN`, `AppConfig.MONITOR_PING_KEY`, `AppConfig.BACKUP_STATUS_FILE`; `SYSTEM_WATCH_OPTIONS`, `SystemWatchOptions`, `systemWatchOptions(config)`, `MONITOR_PING_BASE`; `MonitorPinger` (`enabled`, `ping(slug, failing, body)`), `MONITOR_SLUGS`, `MonitorSlug`, `MONITOR_PING_TIMEOUT_MS`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/config/monitor-config.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { systemWatchOptions } from '../system/system-watch-options.js';
import { loadConfig } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
const PING_KEY = 'pingkey_0123456789';

/** The variables of the alerts of the platform (stage 6, part 2): all three may be left out. */
describe('the variables of the alerts', () => {
  it('takes the host name of the panel in lower case; unset or empty — none', () => {
    expect(loadConfig({ DATABASE_URL, DOMAIN: 'Admin.Example.com' }).DOMAIN).toBe(
      'admin.example.com',
    );
    expect(loadConfig({ DATABASE_URL, DOMAIN: '' }).DOMAIN).toBeUndefined();
    expect(loadConfig({ DATABASE_URL }).DOMAIN).toBeUndefined();
  });

  it('refuses a host name with a scheme, a path, a port or a space', () => {
    for (const value of [
      'https://admin.example.com',
      'admin.example.com/api',
      'admin.example.com:443',
      'admin example.com',
    ]) {
      expect(() => loadConfig({ DATABASE_URL, DOMAIN: value })).toThrow(/DOMAIN/);
    }
  });

  it('holds the ping key as a secret, and never names its value', () => {
    const key = loadConfig({ DATABASE_URL, MONITOR_PING_KEY: PING_KEY }).MONITOR_PING_KEY;
    expect(key).toBeInstanceOf(Secret);
    expect(key?.reveal()).toBe(PING_KEY);
    expect(JSON.stringify({ key })).not.toContain(PING_KEY);
    expect(loadConfig({ DATABASE_URL, MONITOR_PING_KEY: '' }).MONITOR_PING_KEY).toBeUndefined();
    let message = '';
    try {
      loadConfig({ DATABASE_URL, MONITOR_PING_KEY: 'a key/with=odd&signs' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/MONITOR_PING_KEY/);
    expect(message).not.toContain('a key/with=odd&signs');
  });

  it('takes the status of the backups by an absolute path', () => {
    expect(
      loadConfig({ DATABASE_URL, BACKUP_STATUS_FILE: '/var/lib/amin/status/backups.json' })
        .BACKUP_STATUS_FILE,
    ).toBe('/var/lib/amin/status/backups.json');
    expect(() => loadConfig({ DATABASE_URL, BACKUP_STATUS_FILE: 'status/backups.json' })).toThrow(
      /BACKUP_STATUS_FILE/,
    );
  });

  it('watches the panel from outside by its domain, never the local stack', () => {
    const options = (env: Record<string, string>) =>
      systemWatchOptions(loadConfig({ DATABASE_URL, ...env }));
    expect(options({ DOMAIN: 'admin.example.com' }).publicUrl).toBe(
      'https://admin.example.com/api/health/ready',
    );
    expect(options({ DOMAIN: 'localhost' }).publicUrl).toBeUndefined();
    expect(options({}).publicUrl).toBeUndefined();
    expect(options({}).pingKey).toBeUndefined();
    expect(options({}).pingBaseUrl).toBe('https://hc-ping.com');
    expect(
      options({
        SUPPLIER_2_BASE_URL: 'https://booking.example.com',
        SUPPLIER_2_API_TOKEN: 'token',
        MEDIA_DIR: '/var/lib/amin/media',
      }),
    ).toMatchObject({ suppliers: [2], mediaDir: '/var/lib/amin/media', whatsapp: false });
  });
});
```

Создайте `apps/api/src/system/monitor-pinger.spec.ts`:

```ts
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Secret } from '../config/secret.js';
import { MonitorPinger } from './monitor-pinger.js';

const KEY = 'pingkey_0123456789';

/** A request the fake monitor got. */
interface Received {
  method: string;
  path: string;
  body: string;
}

/**
 * The ping of the external monitor (Healthchecks.io; stage 6, part 2), against a fake monitor on
 * this machine: nothing without a key; the check's address with the key, `/fail` for a failure;
 * the body as given; a refusal or no answer — one line of the log, never the key.
 */
describe('the ping of the external monitor', () => {
  const received: Received[] = [];
  const warnings: Record<string, unknown>[] = [];
  const logger = {
    warn: (fields: Record<string, unknown>, msg: string) => warnings.push({ ...fields, msg }),
  } as unknown as PinoLogger;
  let answer = 200;
  let server: Server;
  let base: string;

  const pinger = (key: string | undefined, url = base) =>
    new MonitorPinger(
      { pingKey: key === undefined ? undefined : new Secret(key), pingBaseUrl: url },
      logger,
    );

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => (body += chunk));
      request.on('end', () => {
        received.push({ method: request.method ?? '', path: request.url ?? '', body });
        response.statusCode = answer;
        response.end('OK');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    received.length = 0;
    warnings.length = 0;
    answer = 200;
  });

  it('sends nothing without a key', async () => {
    const off = pinger(undefined);
    expect(off.enabled).toBe(false);
    expect(await off.ping('amin-queue', true, 'dead_letter -')).toBe(false);
    expect(received).toEqual([]);
  });

  it('pings a check, well or failing, with the body it is given', async () => {
    const on = pinger(KEY);
    expect(on.enabled).toBe(true);
    expect(await on.ping('amin-heartbeat', false, 'open 0')).toBe(true);
    expect(await on.ping('amin-queue', true, 'dead_letter -\nqueue_stuck ai.reply')).toBe(true);

    expect(received).toEqual([
      { method: 'POST', path: `/${KEY}/amin-heartbeat`, body: 'open 0' },
      {
        method: 'POST',
        path: `/${KEY}/amin-queue/fail`,
        body: 'dead_letter -\nqueue_stuck ai.reply',
      },
    ]);
  });

  it('says when the monitor refused: the check and the status, never the key', async () => {
    answer = 404;
    expect(await pinger(KEY).ping('amin-disk', true, 'disk_low -')).toBe(false);

    expect(warnings).toEqual([{ slug: 'amin-disk', status: 404, msg: 'monitor ping refused' }]);
    expect(JSON.stringify(warnings)).not.toContain(KEY);
  });

  it('gives up on a monitor that does not answer, without its address in the log', async () => {
    expect(await pinger(KEY, 'http://127.0.0.1:9').ping('amin-public', false, 'ok')).toBe(false);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ slug: 'amin-public', msg: 'monitor ping failed' });
    expect(JSON.stringify(warnings)).not.toContain(KEY);
    expect(JSON.stringify(warnings)).not.toContain('127.0.0.1');
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/config/monitor-config.spec.ts apps/api/src/system/monitor-pinger.spec.ts`

Expected: FAIL — оба файла не загружаются: `Error: Cannot find module '../system/system-watch-options.js'` и `Error: Cannot find module './monitor-pinger.js'`. `Test Files  2 failed (2)`, `Tests  no tests`.

- [ ] **Step 3: Переменные, настройки задачи и пинг**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

CONFIG = Path('apps/api/src/config/config.ts')
old = """    NODE_USE_ENV_PROXY: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: requests go straight to their services; remove it',
      }),
    ),
"""
new = old + """    /**
     * The host name of the panel (`admin.example.com`), the one Caddy has its certificate for: the
     * worker asks `https://<DOMAIN>/api/health/ready` once a minute, from outside, as a visitor
     * would (stage 6, part 2: the alert `public_down`). Unset, or `localhost` (the local stack): not
     * asked.
     */
    DOMAIN: unsetWhenEmpty(
      z
        .string()
        .refine(
          (value) =>
            /^[A-Za-z0-9.-]{1,253}$/.test(value) &&
            URL.canParse(`https://${value}/`) &&
            new URL(`https://${value}/`).hostname === value.toLowerCase(),
          { error: 'must be a host name: letters, digits, dots and hyphens' },
        )
        .transform((value) => value.toLowerCase()),
    ),
    /**
     * The ping key of the project of the external monitor (Healthchecks.io): the worker pings its
     * checks with it (`https://hc-ping.com/<key>/<slug>`, stage 6, part 2), and the alerts reach the
     * owner by mail or Telegram. Held as a Secret: the address of a ping holds it. Unset: nothing
     * is pinged, the alerts stay in the admin panel.
     */
    MONITOR_PING_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^[A-Za-z0-9_-]{8,64}$/, {
          error: 'must be a ping key: 8 to 64 letters, digits, - or _',
        })
        .transform((value) => new Secret(value)),
    ),
    /**
     * The status of the nightly backups (`deploy/backup.sh`, stage 6, part 1) as the worker reads
     * it: the copy the scripts keep in `/opt/amin/status/`, mounted read-only (stage 6, part 2). An
     * absolute path. Unset: the backups are not watched.
     */
    BACKUP_STATUS_FILE: unsetWhenEmpty(
      z.string().refine((value) => isAbsolute(value), { error: 'must be an absolute path' }),
    ),
"""
text = CONFIG.read_text()
if text.count(old) != 1:
    raise SystemExit(f'config.ts: {text.count(old)} places for the last variable')
CONFIG.write_text(text.replace(old, new))
print('config.ts updated')
PY
```

Expected: `config.ts updated`.

Создайте `apps/api/src/system/system-watch-options.ts`:

```ts
import type { AppConfig } from '../config/config.js';
import type { Secret } from '../config/secret.js';

/** The provider of SystemWatchOptions in the worker. */
export const SYSTEM_WATCH_OPTIONS = Symbol('SYSTEM_WATCH_OPTIONS');

/** Healthchecks.io's address of pings: `<base>/<ping key>/<slug>`, `/fail` for a failure. */
export const MONITOR_PING_BASE = 'https://hc-ping.com';

/** How the disk is read: node's `statfs`; a test gives its own. */
export type DiskStat = (path: string) => Promise<{ bavail: number; bsize: number; blocks: number }>;

/**
 * What `system.watch` watches here (stage 6, part 2), from the configuration of the worker; the
 * tests put their own addresses in.
 */
export interface SystemWatchOptions {
  /** WhatsApp is configured (WAHA_URL): its alerts are watched. */
  whatsapp: boolean;
  /** The `env_index` of each configured supplier: their catalogs are watched. */
  suppliers: readonly number[];
  /** The directory of the files (MEDIA_DIR): its disk is watched. */
  mediaDir: string | undefined;
  /** The status of the backups (BACKUP_STATUS_FILE). */
  backupStatusFile: string | undefined;
  /** The readiness of the panel from outside: `https://<DOMAIN>/api/health/ready`. */
  publicUrl: string | undefined;
  /** The ping key of the external monitor (MONITOR_PING_KEY); none — nothing is pinged. */
  pingKey: Secret | undefined;
  pingBaseUrl: string;
  /** How the disk is read; node's `statfs` when unset. */
  statfs?: DiskStat;
}

/** The options of the worker's configuration. `localhost` (the local stack) is not asked from outside. */
export function systemWatchOptions(config: AppConfig): SystemWatchOptions {
  const domain = config.DOMAIN;
  return {
    whatsapp: config.WAHA_URL !== undefined,
    suppliers: [...config.suppliers.keys()].sort((a, b) => a - b),
    mediaDir: config.MEDIA_DIR,
    backupStatusFile: config.BACKUP_STATUS_FILE,
    publicUrl:
      domain === undefined || domain === 'localhost'
        ? undefined
        : `https://${domain}/api/health/ready`,
    pingKey: config.MONITOR_PING_KEY,
    pingBaseUrl: MONITOR_PING_BASE,
  };
}
```

Создайте `apps/api/src/system/monitor-pinger.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Secret } from '../config/secret.js';
import { describeError } from '../conversations/data-error.js';
import { SYSTEM_WATCH_OPTIONS, type SystemWatchOptions } from './system-watch-options.js';

/** A ping waits this long at most: the job of the minute does not wait on the monitor. */
export const MONITOR_PING_TIMEOUT_MS = 10_000;
/** The longest body of a ping: kinds and codes, a line each. */
export const MONITOR_PING_BODY_MAX = 2_000;

/**
 * The checks of the external monitor (stage 6, part 2; `deploy/monitor-setup.sh` makes them):
 * the worker's heartbeat, the areas of its alerts, and the backups' (pinged by their scripts).
 */
export const MONITOR_SLUGS = [
  'amin-heartbeat',
  'amin-whatsapp',
  'amin-openai',
  'amin-suppliers',
  'amin-queue',
  'amin-disk',
  'amin-public',
  'amin-backup',
  'amin-backup-check',
] as const;
export type MonitorSlug = (typeof MONITOR_SLUGS)[number];

/**
 * The pings of the external monitor (Healthchecks.io; stage 6, part 2): a check well, or failing
 * (`/fail`) with what is open. Without a ping key nothing is ever sent. A ping that fails is one
 * line of the log — the check and the HTTP status, or the name of the error — never the address,
 * which holds the key.
 */
@Injectable()
export class MonitorPinger {
  readonly #key: Secret | undefined;
  readonly #base: string;

  constructor(
    @Inject(SYSTEM_WATCH_OPTIONS) options: Pick<SystemWatchOptions, 'pingKey' | 'pingBaseUrl'>,
    @InjectPinoLogger(MonitorPinger.name) private readonly logger: PinoLogger,
  ) {
    this.#key = options.pingKey;
    this.#base = options.pingBaseUrl.replace(/\/+$/, '');
  }

  /** Whether a key is set: without one, nothing is sent. */
  get enabled(): boolean {
    return this.#key !== undefined;
  }

  /** Pings `slug` well, or failing with `body`. True when the monitor took the ping. */
  async ping(slug: MonitorSlug, failing: boolean, body: string): Promise<boolean> {
    if (this.#key === undefined) return false;
    const url = `${this.#base}/${encodeURIComponent(this.#key.reveal())}/${slug}${failing ? '/fail' : ''}`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        body: body.slice(0, MONITOR_PING_BODY_MAX),
        redirect: 'error',
        signal: AbortSignal.timeout(MONITOR_PING_TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.ok) return true;
      this.logger.warn({ slug, status: response.status }, 'monitor ping refused');
      return false;
    } catch (error) {
      this.logger.warn({ slug, reason: describeError(error) }, 'monitor ping failed');
      return false;
    }
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/config/monitor-config.spec.ts apps/api/src/system/monitor-pinger.spec.ts apps/api/src/config/config.spec.ts`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  82 passed (82)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3210 passed (3210)`, `Test Files  321 passed (321)`; `prettier`, `eslint` и `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/config/config.ts apps/api/src/config/monitor-config.spec.ts apps/api/src/system/system-watch-options.ts apps/api/src/system/monitor-pinger.ts apps/api/src/system/monitor-pinger.spec.ts
git commit -m "feat(system): DOMAIN, MONITOR_PING_KEY and BACKUP_STATUS_FILE for the worker; the ping of Healthchecks.io, nothing without a key and never the key in the log

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Правила тревог и гистерезис — `evaluate`, `Streaks`, итог копий

Чистые функции без базы и сети: что значит каждое прочитанное число (раздел 3б карты), когда открыть и когда закрыть (2 и 3 подряд; `public_down` — 3 и 2), в какую проверку сторожа уходит вид и что идёт в тело пинга. Группа, которую не удалось прочитать (`undefined`), не даёт ни «есть», ни «нет»: её тревоги остаются как были. `null` — нечего смотреть здесь (WhatsApp, диск, файл копий или домен не настроены): тревоги группы чистые.

**Files:**
- Create: `apps/api/src/system/backup-status.ts`, `apps/api/src/system/system-rules.ts`
- Test: `apps/api/src/system/system-rules.spec.ts`

**Interfaces:**
- Consumes: `isRestricted` (`channel-watch.ts`), `MonitorSlug`, `SystemAlertKind`.
- Produces: `parseBackupStatus`, `BackupStatus`; `Readings` и чтения групп (`ChannelReading`, `OpenAiReading`, `BudgetReading`, `SuppliersReading`, `QueueReading`, `DiskReading`, `BackupReading`, `PublicReading`), `Finding`, `Verdicts`, `evaluate(readings, open, now)`, `Streaks.step(kind, firing, isOpen)`, `THRESHOLDS`, `AREA_OF`, `WORKER_AREAS`, `pingBody`, `alertCode`, `WATCHED_KINDS`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/system/system-rules.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { SystemAlertKind } from '../db/schema.js';
import { type BackupStatus, parseBackupStatus } from './backup-status.js';
import {
  AREA_OF,
  alertCode,
  type ChannelReading,
  evaluate,
  pingBody,
  type Readings,
  Streaks,
  WATCHED_KINDS,
  WORKER_AREAS,
} from './system-rules.js';

const NOW = new Date('2026-10-17T08:00:00.000Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GB = 1024 ** 3;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const iso = (ms: number) => ago(ms).toISOString();
const NONE: ReadonlySet<SystemAlertKind> = new Set();
const open = (...kinds: SystemAlertKind[]): ReadonlySet<SystemAlertKind> => new Set(kinds);

const WORKING: ChannelReading = {
  session: 'WORKING',
  sessionSince: ago(HOUR),
  checkedAt: ago(30_000),
  restriction: null,
  restrictedUntil: null,
  connected: true,
};

const verdict = (readings: Readings, kind: SystemAlertKind, isOpen = NONE) =>
  evaluate(readings, isOpen, NOW).get(kind);

const status = (
  backup: Partial<BackupStatus['backup']> | null,
  check?: Partial<BackupStatus['check']> | null,
): BackupStatus => ({
  version: 1,
  backup:
    backup === null
      ? null
      : { outcome: 'ok', target: 'local', lastOkAt: iso(2 * HOUR), error: null, ...backup },
  check:
    check === null
      ? null
      : { outcome: 'ok', target: 'local', lastOkAt: iso(24 * HOUR), error: null, ...check },
});

/** The rules of system.watch (stage 6, part 2; the map of stage 6, section 3б). */
describe('the rules of the alerts', () => {
  it('reads every rule of the map, and the probe only by hand', () => {
    expect(WATCHED_KINDS).toHaveLength(17);
    expect(WATCHED_KINDS).not.toContain('probe');
  });

  it('WhatsApp: down for five minutes, a silent watchdog, unlinked, restricted', () => {
    expect(verdict({ channel: WORKING }, 'whatsapp_down')).toBeNull();
    expect(
      verdict(
        { channel: { ...WORKING, session: 'FAILED', sessionSince: ago(4 * MINUTE) } },
        'whatsapp_down',
      ),
    ).toBeNull();
    expect(
      verdict(
        { channel: { ...WORKING, session: 'unavailable', sessionSince: ago(6 * MINUTE) } },
        'whatsapp_down',
      ),
    ).toEqual({ code: 'unavailable', value: 6 });
    expect(
      verdict({ channel: { ...WORKING, checkedAt: ago(4 * MINUTE) } }, 'whatsapp_down'),
    ).toEqual({
      code: 'watchdog_silent',
      value: 4,
    });
    expect(
      verdict({ channel: { ...WORKING, session: 'SCAN_QR_CODE' } }, 'whatsapp_unpaired'),
    ).toEqual({ code: 'scan_qr_code', value: null });
    // Never linked yet: waiting for the first QR code is no alert.
    expect(
      verdict(
        { channel: { ...WORKING, session: 'SCAN_QR_CODE', connected: false } },
        'whatsapp_unpaired',
      ),
    ).toBeNull();
    expect(
      verdict(
        {
          channel: {
            ...WORKING,
            restriction: 'timelock',
            restrictedUntil: new Date(NOW.getTime() + 30 * MINUTE),
          },
        },
        'whatsapp_restricted',
      ),
    ).toEqual({ code: 'timelock', value: 30 });
    // No WAHA here, or the watchdog never looked: all clean.
    for (const kind of ['whatsapp_down', 'whatsapp_unpaired', 'whatsapp_restricted'] as const) {
      expect(verdict({ channel: null }, kind)).toBeNull();
    }
  });

  it('OpenAI: a refusal within 10 minutes with no success after it; open until a success', () => {
    const openai = {
      lastQuotaAt: ago(3 * MINUTE),
      lastKeyAt: null,
      lastOkAt: ago(HOUR),
      failedRuns: 0,
    };
    expect(verdict({ openai }, 'openai_quota')).toEqual({ code: 'quota_exceeded', value: null });
    expect(verdict({ openai }, 'openai_key')).toBeNull();
    const later = { ...openai, lastQuotaAt: ago(40 * MINUTE) };
    expect(verdict({ openai: later }, 'openai_quota')).toBeNull();
    expect(verdict({ openai: later }, 'openai_quota', open('openai_quota'))).toEqual({
      code: 'quota_exceeded',
      value: null,
    });
    const healed = { ...openai, lastOkAt: ago(MINUTE) };
    expect(verdict({ openai: healed }, 'openai_quota', open('openai_quota'))).toBeNull();
    expect(
      verdict({ openai: { ...openai, lastQuotaAt: null, lastKeyAt: ago(MINUTE) } }, 'openai_key'),
    ).toEqual({ code: 'unauthorized', value: null });
  });

  it('the AI fails: 3 passes within 15 minutes open it, none closes it', () => {
    const runs = (failedRuns: number) => ({
      openai: { lastQuotaAt: null, lastKeyAt: null, lastOkAt: null, failedRuns },
    });
    expect(verdict(runs(2), 'ai_failing')).toBeNull();
    expect(verdict(runs(3), 'ai_failing')).toEqual({ code: null, value: 3 });
    expect(verdict(runs(1), 'ai_failing', open('ai_failing'))).toEqual({ code: null, value: 1 });
    expect(verdict(runs(0), 'ai_failing', open('ai_failing'))).toBeNull();
  });

  it('the daily limit of the AI: spent or not', () => {
    expect(verdict({ budget: { spentUsd: 4.99, budgetUsd: 5 } }, 'ai_budget')).toBeNull();
    expect(verdict({ budget: { spentUsd: 5.01, budgetUsd: 5 } }, 'ai_budget')).toEqual({
      code: null,
      value: 501,
    });
  });

  it('the suppliers: an auth within the hour, a catalog not synced for 48 hours', () => {
    const suppliers = {
      authErrors: 2,
      authSupplier: 'kompas',
      staleCatalogs: 0,
      staleSupplier: null,
    };
    expect(verdict({ suppliers }, 'supplier_auth')).toEqual({ code: 'kompas', value: 2 });
    expect(verdict({ suppliers }, 'catalog_stale')).toBeNull();
    expect(
      verdict(
        { suppliers: { ...suppliers, staleCatalogs: 1, staleSupplier: 'crystalbay' } },
        'catalog_stale',
      ),
    ).toEqual({ code: 'crystalbay', value: 1 });
  });

  it('the queue: a waiting job, dead letters, failed deliveries, lost messages', () => {
    const queue = { stuckJobs: 0, stuckQueue: null, deadLetters: 0, failedDeliveries: 2 };
    expect(verdict({ queue }, 'queue_stuck')).toBeNull();
    expect(
      verdict({ queue: { ...queue, stuckJobs: 4, stuckQueue: 'ai.reply' } }, 'queue_stuck'),
    ).toEqual({
      code: 'ai.reply',
      value: 4,
    });
    expect(verdict({ queue: { ...queue, deadLetters: 1 } }, 'dead_letter')).toEqual({
      code: null,
      value: 1,
    });
    expect(verdict({ queue }, 'delivery_failed')).toBeNull();
    expect(verdict({ queue: { ...queue, failedDeliveries: 3 } }, 'delivery_failed')).toEqual({
      code: null,
      value: 3,
    });
    expect(
      verdict(
        { queue: { ...queue, failedDeliveries: 1 } },
        'delivery_failed',
        open('delivery_failed'),
      ),
    ).toEqual({
      code: null,
      value: 1,
    });
    expect(verdict({ lostMessages: 2 }, 'lost_messages')).toEqual({ code: null, value: 2 });
    expect(verdict({ lostMessages: 0 }, 'lost_messages')).toBeNull();
    expect(verdict({ lostMessages: null }, 'lost_messages')).toBeNull();
  });

  it('the disk: below 15 % or 5 GB opens it, above 20 % and 6 GB closes it', () => {
    const disk = (freeGb: number, totalGb: number) => ({
      disk: { freeBytes: freeGb * GB, totalBytes: totalGb * GB },
    });
    expect(verdict(disk(14, 100), 'disk_low')).toEqual({ code: null, value: 14 });
    expect(verdict(disk(4, 20), 'disk_low')).toEqual({ code: null, value: 20 });
    expect(verdict(disk(18, 100), 'disk_low')).toBeNull();
    expect(verdict(disk(18, 100), 'disk_low', open('disk_low'))).toEqual({ code: null, value: 18 });
    expect(verdict(disk(21, 100), 'disk_low', open('disk_low'))).toBeNull();
    expect(verdict({ disk: null }, 'disk_low')).toBeNull();
  });

  it('the backups: missing, off, failed, stale — and the restore check the same way', () => {
    const backup = (reading: Readings['backup'], kind: SystemAlertKind) =>
      verdict({ backup: reading }, kind);
    expect(backup(status({}), 'backup_stale')).toBeNull();
    expect(backup(status({}), 'backup_check_stale')).toBeNull();
    expect(backup('missing', 'backup_stale')).toEqual({ code: 'missing', value: null });
    expect(backup('unreadable', 'backup_stale')).toEqual({ code: 'unreadable', value: null });
    expect(backup(status(null), 'backup_stale')).toEqual({ code: 'missing', value: null });
    expect(backup(status({ outcome: 'off', lastOkAt: null }), 'backup_stale')).toEqual({
      code: 'off',
      value: null,
    });
    expect(
      backup(status({ outcome: 'off', lastOkAt: null }, null), 'backup_check_stale'),
    ).toBeNull();
    expect(backup(status({ outcome: 'failed', error: 'disk_space' }), 'backup_stale')).toEqual({
      code: 'disk_space',
      value: 2,
    });
    expect(backup(status({ lastOkAt: iso(27 * HOUR) }), 'backup_stale')).toEqual({
      code: 'stale',
      value: 27,
    });
    expect(backup(status({}, null), 'backup_check_stale')).toEqual({
      code: 'missing',
      value: null,
    });
    expect(backup(status({}, { lastOkAt: iso(9 * 24 * HOUR) }), 'backup_check_stale')).toEqual({
      code: 'stale',
      value: 216,
    });
    expect(
      backup(status({}, { outcome: 'failed', error: 'repo_check' }), 'backup_check_stale'),
    ).toEqual({
      code: 'repo_check',
      value: 24,
    });
    expect(backup(null, 'backup_stale')).toBeNull();
  });

  it('the panel from outside: down with its code', () => {
    expect(verdict({ public: { ok: true, code: null } }, 'public_down')).toBeNull();
    expect(verdict({ public: { ok: false, code: 'http_502' } }, 'public_down')).toEqual({
      code: 'http_502',
      value: null,
    });
    expect(verdict({ public: null }, 'public_down')).toBeNull();
  });

  it('says nothing of a group it could not read', () => {
    const verdicts = evaluate({ budget: { spentUsd: 0, budgetUsd: 5 } }, NONE, NOW);
    expect([...verdicts.keys()]).toEqual(['ai_budget']);
  });
});

describe('the status of the backups', () => {
  it('reads what backup.sh writes, and nothing else', () => {
    const text =
      '{"version":1,"backup":{"outcome":"ok","target":"local","startedAt":"2026-10-16T21:00:01Z","finishedAt":"2026-10-16T21:00:22Z","durationSeconds":21,"lastOkAt":"2026-10-16T21:00:22Z","error":null,"messages":12},"check":null}\n';
    expect(parseBackupStatus(text)).toEqual({
      version: 1,
      backup: { outcome: 'ok', target: 'local', lastOkAt: '2026-10-16T21:00:22Z', error: null },
      check: null,
    });
    expect(parseBackupStatus('{"version":2}')).toBe('unreadable');
    expect(parseBackupStatus('not json')).toBe('unreadable');
  });
});

describe('the hysteresis of the alerts', () => {
  it('opens after two findings in a row, closes after three clean checks in a row', () => {
    const streaks = new Streaks();
    expect(streaks.step('dead_letter', true, false)).toBe('none');
    expect(streaks.step('dead_letter', false, false)).toBe('none');
    expect(streaks.step('dead_letter', true, false)).toBe('none');
    expect(streaks.step('dead_letter', true, false)).toBe('open');
    expect(streaks.step('dead_letter', true, true)).toBe('seen');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', true, true)).toBe('seen');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', false, true)).toBe('none');
    expect(streaks.step('dead_letter', false, true)).toBe('resolve');
  });

  it('the panel from outside: three to open, two to close', () => {
    const streaks = new Streaks();
    expect(streaks.step('public_down', true, false)).toBe('none');
    expect(streaks.step('public_down', true, false)).toBe('none');
    expect(streaks.step('public_down', true, false)).toBe('open');
    expect(streaks.step('public_down', false, true)).toBe('none');
    expect(streaks.step('public_down', false, true)).toBe('resolve');
  });

  it('keeps the count of each kind apart', () => {
    const streaks = new Streaks();
    expect(streaks.step('disk_low', true, false)).toBe('none');
    expect(streaks.step('dead_letter', true, false)).toBe('none');
    expect(streaks.step('disk_low', true, false)).toBe('open');
  });
});

describe('what goes to the monitor', () => {
  it('names each kind by its area; the backups are pinged by their scripts', () => {
    expect(AREA_OF.openai_key).toBe('amin-openai');
    expect(AREA_OF.queue_stuck).toBe('amin-queue');
    expect(AREA_OF.backup_stale).toBe('amin-backup');
    expect(WORKER_AREAS).not.toContain('amin-backup');
    expect(WORKER_AREAS).not.toContain('amin-backup-check');
    expect(WORKER_AREAS).not.toContain('amin-heartbeat');
  });

  it('puts the kind and the code of each alert in the body, sorted, and nothing else', () => {
    expect(
      pingBody([
        { kind: 'queue_stuck', code: 'ai.reply' },
        { kind: 'dead_letter', code: null },
      ]),
    ).toBe('dead_letter -\nqueue_stuck ai.reply');
    expect(pingBody([])).toBe('ok');
  });

  it('keeps a code to the words of the rules', () => {
    expect(alertCode('SCAN_QR_CODE')).toBe('scan_qr_code');
    expect(alertCode('ai.reply')).toBe('ai.reply');
    expect(alertCode('two words')).toBe('other');
    expect(alertCode(null)).toBeNull();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/system/system-rules.spec.ts`

Expected: FAIL — файл не загружается: `Error: Cannot find module './backup-status.js'`. `Test Files  1 failed (1)`, `Tests  no tests`.

- [ ] **Step 3: Итог копий и правила**

Создайте `apps/api/src/system/backup-status.ts`:

```ts
import * as z from 'zod';

/**
 * One kind of the status of the backups (`deploy/backup-lib.sh`, stage 6, part 1): how its last
 * run ended and when it last went well. The numbers of the run are not read.
 */
const BackupPartSchema = z.object({
  outcome: z.enum(['ok', 'failed', 'off']),
  target: z.string().nullable(),
  lastOkAt: z.iso.datetime({ offset: true }).nullable(),
  error: z.string().nullable(),
});

/** `status.json` of the backups: the nightly backup and the weekly restore check. */
export const BackupStatusSchema = z.object({
  version: z.literal(1),
  backup: BackupPartSchema.nullable(),
  check: BackupPartSchema.nullable(),
});
export type BackupStatus = z.infer<typeof BackupStatusSchema>;
export type BackupPart = z.infer<typeof BackupPartSchema>;

/** The status as its file says it; `unreadable` — not JSON, or not of this form. */
export function parseBackupStatus(text: string): BackupStatus | 'unreadable' {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return 'unreadable';
  }
  const parsed = BackupStatusSchema.safeParse(value);
  return parsed.success ? parsed.data : 'unreadable';
}
```

Создайте `apps/api/src/system/system-rules.ts`:

```ts
import { SYSTEM_ALERT_CODE_PATTERN } from '@amin/contracts';
import { isRestricted } from '../channels/channel-watch.js';
import type { ChannelRestriction, ChannelSessionState, SystemAlertKind } from '../db/schema.js';
import type { BackupPart, BackupStatus } from './backup-status.js';
import type { MonitorSlug } from './monitor-pinger.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GB = 1024 ** 3;

/** The session does not work this long before WhatsApp is down. */
export const WHATSAPP_DOWN_AFTER_MS = 5 * MINUTE;
/** The watchdog of the channel looks every minute: silent this long, it does not run. */
export const WATCHDOG_SILENT_AFTER_MS = 3 * MINUTE;
/** A refusal of OpenAI this recent opens its alert. */
export const OPENAI_REFUSAL_WINDOW_MS = 10 * MINUTE;
/** Failed passes of the AI's turns within their window (15 minutes) that open `ai_failing`. */
export const AI_FAILING_MIN = 3;
/** Failed outgoing messages within the hour that open `delivery_failed`. */
export const DELIVERY_FAILED_MIN = 3;
/** No successful backup for this long: `backup_stale`. */
export const BACKUP_STALE_MS = 26 * HOUR;
/** No successful restore check for this long: `backup_check_stale`. */
export const BACKUP_CHECK_STALE_MS = 8 * 24 * HOUR;
/** The disk of the files: below either opens `disk_low`, above both closes it. */
export const DISK_LOW = { percent: 15, bytes: 5 * GB } as const;
export const DISK_CLEAR = { percent: 20, bytes: 6 * GB } as const;

/** What the watchdog of the channel last recorded (`channel_watch`), and whether a number was linked. */
export interface ChannelReading {
  session: ChannelSessionState;
  sessionSince: Date;
  checkedAt: Date;
  restriction: ChannelRestriction | null;
  restrictedUntil: Date | null;
  /**
   * A number was linked here: the moment of its connection is known (`whatsapp_session`), or
   * messages of WhatsApp are stored — the watchdog forgets the moment as soon as it is unlinked.
   */
  connected: boolean;
}

/** The calls of the model of the last day: the last refusals, the last success, the failed passes. */
export interface OpenAiReading {
  lastQuotaAt: Date | null;
  lastKeyAt: Date | null;
  lastOkAt: Date | null;
  /** Failed passes of the AI's turns within 15 minutes, other than these two refusals. */
  failedRuns: number;
}

export interface BudgetReading {
  spentUsd: number;
  budgetUsd: number;
}

export interface SuppliersReading {
  /** `auth` errors within the hour, and the code of the supplier of the latest. */
  authErrors: number;
  authSupplier: string | null;
  /** Enabled, configured suppliers not synced for 48 hours, and the first of them by code. */
  staleCatalogs: number;
  staleSupplier: string | null;
}

export interface QueueReading {
  /** Jobs of the watched queues ready for more than 5 minutes, and the queue of the oldest. */
  stuckJobs: number;
  stuckQueue: string | null;
  /** Jobs that came to the dead-letter queue within the hour. */
  deadLetters: number;
  /** Outgoing messages `failed` within the hour. */
  failedDeliveries: number;
}

export interface DiskReading {
  freeBytes: number;
  totalBytes: number;
}

/** The status of the backups; `missing` — no file yet; `unreadable` — not of its form. */
export type BackupReading = BackupStatus | 'missing' | 'unreadable';

export interface PublicReading {
  ok: boolean;
  /** `http_<status>`, `timeout`, `tls` (handshake or certificate) or `no_answer` when not ok. */
  code: string | null;
}

/**
 * What one run of `system.watch` read. Each group: its reading; `null` — nothing to watch here
 * (WAHA, the files, the status of the backups or the domain not configured), its alerts are clean;
 * `undefined` — it could not be read this time, its alerts stay as they are.
 */
export interface Readings {
  channel?: ChannelReading | null;
  openai?: OpenAiReading;
  budget?: BudgetReading;
  suppliers?: SuppliersReading;
  queue?: QueueReading;
  lostMessages?: number | null;
  disk?: DiskReading | null;
  backup?: BackupReading | null;
  public?: PublicReading | null;
}

/** A problem a rule found: what exactly, and its number. */
export interface Finding {
  code: string | null;
  value: number | null;
}

/** Per kind: the problem found, or `null` — none. A kind left out was not read. */
export type Verdicts = Map<SystemAlertKind, Finding | null>;

/** The kinds `system.watch` reads, in the order of its rules: every one but `probe`. */
export const WATCHED_KINDS: readonly SystemAlertKind[] = [
  'whatsapp_down',
  'whatsapp_unpaired',
  'whatsapp_restricted',
  'openai_quota',
  'openai_key',
  'ai_failing',
  'ai_budget',
  'supplier_auth',
  'catalog_stale',
  'queue_stuck',
  'dead_letter',
  'delivery_failed',
  'lost_messages',
  'disk_low',
  'backup_stale',
  'backup_check_stale',
  'public_down',
];

const DOWN: ReadonlySet<ChannelSessionState> = new Set([
  'unavailable',
  'STOPPED',
  'STARTING',
  'FAILED',
]);
const UNPAIRED: ReadonlySet<ChannelSessionState> = new Set([
  'none',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
]);

/** A code kept to the words of the rules: lower case; anything else — `other`. */
export function alertCode(code: string | null): string | null {
  if (code === null) return null;
  const lower = code.toLowerCase();
  return SYSTEM_ALERT_CODE_PATTERN.test(lower) ? lower : 'other';
}

/** What every rule of the map (section 3б) makes of the readings, at `now`. */
export function evaluate(
  readings: Readings,
  open: ReadonlySet<SystemAlertKind>,
  now: Date,
): Verdicts {
  const verdicts: Verdicts = new Map();
  const at = now.getTime();
  const minutes = (ms: number) => Math.floor(ms / MINUTE);
  const set = (kind: SystemAlertKind, finding: Finding | null) => verdicts.set(kind, finding);

  const channel = readings.channel;
  if (channel !== undefined) {
    let down: Finding | null = null;
    if (channel !== null && at - channel.checkedAt.getTime() > WATCHDOG_SILENT_AFTER_MS) {
      down = { code: 'watchdog_silent', value: minutes(at - channel.checkedAt.getTime()) };
    } else if (
      channel !== null &&
      DOWN.has(channel.session) &&
      at - channel.sessionSince.getTime() >= WHATSAPP_DOWN_AFTER_MS
    ) {
      down = {
        code: channel.session.toLowerCase(),
        value: minutes(at - channel.sessionSince.getTime()),
      };
    }
    set('whatsapp_down', down);
    set(
      'whatsapp_unpaired',
      channel !== null && channel.connected && UNPAIRED.has(channel.session)
        ? { code: channel.session.toLowerCase(), value: null }
        : null,
    );
    set(
      'whatsapp_restricted',
      channel !== null && isRestricted(channel, now)
        ? {
            code: channel.restriction,
            value:
              channel.restrictedUntil === null
                ? null
                : Math.ceil((channel.restrictedUntil.getTime() - at) / MINUTE),
          }
        : null,
    );
  }

  const openai = readings.openai;
  if (openai !== undefined) {
    // A refusal after the last success; new, or its alert already open (closed by a success).
    const refused = (refusedAt: Date | null, kind: SystemAlertKind) =>
      refusedAt !== null &&
      (openai.lastOkAt === null || openai.lastOkAt.getTime() < refusedAt.getTime()) &&
      (open.has(kind) || at - refusedAt.getTime() <= OPENAI_REFUSAL_WINDOW_MS);
    set(
      'openai_quota',
      refused(openai.lastQuotaAt, 'openai_quota') ? { code: 'quota_exceeded', value: null } : null,
    );
    set(
      'openai_key',
      refused(openai.lastKeyAt, 'openai_key') ? { code: 'unauthorized', value: null } : null,
    );
    const failing = open.has('ai_failing')
      ? openai.failedRuns > 0
      : openai.failedRuns >= AI_FAILING_MIN;
    set('ai_failing', failing ? { code: null, value: openai.failedRuns } : null);
  }

  const budget = readings.budget;
  if (budget !== undefined) {
    set(
      'ai_budget',
      budget.spentUsd >= budget.budgetUsd
        ? { code: null, value: Math.round(budget.spentUsd * 100) }
        : null,
    );
  }

  const suppliers = readings.suppliers;
  if (suppliers !== undefined) {
    set(
      'supplier_auth',
      suppliers.authErrors > 0
        ? { code: suppliers.authSupplier, value: suppliers.authErrors }
        : null,
    );
    set(
      'catalog_stale',
      suppliers.staleCatalogs > 0
        ? { code: suppliers.staleSupplier, value: suppliers.staleCatalogs }
        : null,
    );
  }

  const queue = readings.queue;
  if (queue !== undefined) {
    set(
      'queue_stuck',
      queue.stuckJobs > 0 ? { code: queue.stuckQueue, value: queue.stuckJobs } : null,
    );
    set('dead_letter', queue.deadLetters > 0 ? { code: null, value: queue.deadLetters } : null);
    const failed = open.has('delivery_failed')
      ? queue.failedDeliveries > 0
      : queue.failedDeliveries >= DELIVERY_FAILED_MIN;
    set('delivery_failed', failed ? { code: null, value: queue.failedDeliveries } : null);
  }

  const lost = readings.lostMessages;
  if (lost !== undefined) {
    set('lost_messages', lost !== null && lost > 0 ? { code: null, value: lost } : null);
  }

  const disk = readings.disk;
  if (disk !== undefined) {
    if (disk === null || disk.totalBytes <= 0) {
      set('disk_low', null);
    } else {
      const percent = Math.floor((disk.freeBytes * 100) / disk.totalBytes);
      const low = percent < DISK_LOW.percent || disk.freeBytes < DISK_LOW.bytes;
      const clear = percent > DISK_CLEAR.percent && disk.freeBytes > DISK_CLEAR.bytes;
      set(
        'disk_low',
        (open.has('disk_low') ? !clear : low) ? { code: null, value: percent } : null,
      );
    }
  }

  const backup = readings.backup;
  if (backup !== undefined) {
    const [made, checked] = backupFindings(backup, now);
    set('backup_stale', made);
    set('backup_check_stale', checked);
  }

  const reached = readings.public;
  if (reached !== undefined) {
    set('public_down', reached === null || reached.ok ? null : { code: reached.code, value: null });
  }
  return verdicts;
}

/** The backup and the restore check: missing, off, failed or stale. */
function backupFindings(
  reading: BackupReading | null,
  now: Date,
): [Finding | null, Finding | null] {
  if (reading === null) return [null, null];
  if (reading === 'missing' || reading === 'unreadable') {
    return [{ code: reading, value: null }, null];
  }
  if (reading.backup === null) return [{ code: 'missing', value: null }, null];
  // Switched off by the owner: said, never silent; no restore check is waited for.
  if (reading.backup.outcome === 'off') return [{ code: 'off', value: null }, null];
  const check =
    reading.check === null
      ? { code: 'missing', value: null }
      : reading.check.outcome === 'off'
        ? null
        : partFinding(reading.check, BACKUP_CHECK_STALE_MS, now);
  return [partFinding(reading.backup, BACKUP_STALE_MS, now), check];
}

/** One kind of the backups: its failure, or no success for `staleMs`; the hours since the last. */
function partFinding(part: BackupPart, staleMs: number, now: Date): Finding | null {
  const lastOk = part.lastOkAt === null ? null : new Date(part.lastOkAt).getTime();
  const hours = lastOk === null ? null : Math.floor((now.getTime() - lastOk) / HOUR);
  if (part.outcome === 'failed') return { code: part.error ?? 'failed', value: hours };
  if (lastOk === null || now.getTime() - lastOk > staleMs) return { code: 'stale', value: hours };
  return null;
}

/** How many checks in a row open an alert, and how many clean ones close it. */
export interface Threshold {
  open: number;
  close: number;
}
const DEFAULT_THRESHOLD: Threshold = { open: 2, close: 3 };
/** The panel from outside: three misses to open (one may be a restart), two answers to close. */
export const THRESHOLDS: Partial<Record<SystemAlertKind, Threshold>> = {
  public_down: { open: 3, close: 2 },
};

/** What a check means for the alert of its kind. */
export type Step = 'open' | 'seen' | 'resolve' | 'none';

/**
 * The hysteresis of the alerts (stage 6, part 2): an alert opens after its rule found the problem
 * in so many checks in a row, and closes after so many clean ones in a row — no mail for one
 * failed request. Kept in the memory of the worker: a restart counts anew (an open alert stays
 * open in the table and closes after its clean checks).
 */
export class Streaks {
  readonly #found = new Map<SystemAlertKind, number>();
  readonly #clean = new Map<SystemAlertKind, number>();

  step(kind: SystemAlertKind, firing: boolean, isOpen: boolean): Step {
    const threshold = THRESHOLDS[kind] ?? DEFAULT_THRESHOLD;
    if (firing) {
      this.#clean.delete(kind);
      const found = (this.#found.get(kind) ?? 0) + 1;
      this.#found.set(kind, found);
      if (isOpen) return 'seen';
      return found >= threshold.open ? 'open' : 'none';
    }
    this.#found.delete(kind);
    if (!isOpen) {
      this.#clean.delete(kind);
      return 'none';
    }
    const clean = (this.#clean.get(kind) ?? 0) + 1;
    if (clean >= threshold.close) {
      this.#clean.delete(kind);
      return 'resolve';
    }
    this.#clean.set(kind, clean);
    return 'none';
  }
}

/** The check of the external monitor each kind belongs to. */
export const AREA_OF: Record<SystemAlertKind, MonitorSlug> = {
  whatsapp_down: 'amin-whatsapp',
  whatsapp_unpaired: 'amin-whatsapp',
  whatsapp_restricted: 'amin-whatsapp',
  openai_quota: 'amin-openai',
  openai_key: 'amin-openai',
  ai_budget: 'amin-openai',
  ai_failing: 'amin-openai',
  supplier_auth: 'amin-suppliers',
  catalog_stale: 'amin-suppliers',
  queue_stuck: 'amin-queue',
  dead_letter: 'amin-queue',
  delivery_failed: 'amin-queue',
  lost_messages: 'amin-queue',
  disk_low: 'amin-disk',
  backup_stale: 'amin-backup',
  backup_check_stale: 'amin-backup-check',
  public_down: 'amin-public',
  probe: 'amin-heartbeat',
};

/**
 * The areas the worker pings (failing while an alert of the area is open). The backups' are
 * pinged by their scripts alone (part 1): a ping of the worker "all well" every minute would undo
 * the `/fail` of a failed backup.
 */
export const WORKER_AREAS: readonly MonitorSlug[] = [
  'amin-whatsapp',
  'amin-openai',
  'amin-suppliers',
  'amin-queue',
  'amin-disk',
  'amin-public',
];

/** The body of a ping: a line per open alert — its kind and code — sorted; `ok` for none. */
export function pingBody(
  alerts: readonly { kind: SystemAlertKind; code: string | null }[],
): string {
  if (alerts.length === 0) return 'ok';
  return alerts
    .map((alert) => `${alert.kind} ${alertCode(alert.code) ?? '-'}`)
    .sort()
    .join('\n');
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/src/system/system-rules.spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  18 passed (18)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3228 passed (3228)`, `Test Files  322 passed (322)`; `prettier`, `eslint` и `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/system/backup-status.ts apps/api/src/system/system-rules.ts apps/api/src/system/system-rules.spec.ts
git commit -m "feat(system): the rules of the alerts of the platform, the hysteresis (open after 2, close after 3) and what goes to the monitor

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Что читает `system.watch` — `SystemReadings` и `SystemAlertsStore`

Одно чтение на группу правил, каждое — счётный запрос по индексу с окном времени: `channel_watch` и `whatsapp_session`; вызовы модели за сутки (`ai_runs_created_at_idx`, `media_runs_created_at_idx`) и сбои ходов за 15 минут; расход за день (`spentSince`); ошибки `auth` поставщиков за час (`supplier_errors_code_occurred_at_idx`) и каталоги старше 48 часов; задания очереди, ждущие дольше 5 минут, и новые в `dead-letter` за час (`pgboss.job`, `job_i11`); исходящие `failed` за час (`messages_out_status_occurred_at_idx`); потерянные сообщения — раз в 10 минут; `statfs` тома `media`; файл итога копий; `GET https://<DOMAIN>/api/health/ready`. Ошибка одной группы — строка журнала с её именем и именем ошибки, группа «не прочитана». Хранилище тревог открывает (одна открытая на вид: `ON CONFLICT DO NOTHING`), отмечает и закрывает записи.

**Files:**
- Create: `apps/api/src/system/system-readings.ts`, `apps/api/src/system/system-alerts-store.ts`
- Test: `apps/api/test/system-readings.int-spec.ts`

**Interfaces:**
- Consumes: `SystemWatchOptions`, `SettingsService.get('ai.dailyBudgetUsd')`, `spentSince`, `bishkekDayStart`, `LostMessages.countListed`, `parseBackupStatus`, `alertCode`, `withoutCustomerData`.
- Produces: `SystemReadings.read(now)`, `WATCHED_QUEUES`, `LOST_MESSAGES_EVERY_MS`, `PUBLIC_TIMEOUT_MS`; `SystemAlertsStore` (`openAlerts()`, `open(kind, finding, now)`, `seen(kind, finding, now)`, `resolve(kind, now)`, `list()`), `OpenSystemAlert`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/system-readings.int-spec.ts`:

```ts
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  aiRuns,
  attachments,
  channelWatch,
  conversations,
  customers,
  mediaRuns,
  messages,
  supplierErrors,
  suppliers,
  whatsappSession,
} from '../src/db/schema.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { SystemAlertsStore } from '../src/system/system-alerts-store.js';
import { SystemReadings, TLS_FAILURE } from '../src/system/system-readings.js';
import type { SystemWatchOptions } from '../src/system/system-watch-options.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

const NOW = new Date();
const MINUTE = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

/**
 * What system.watch reads (stage 6, part 2), from a database of its own with rows of every group:
 * the channel, the calls of the model, the suppliers, the queue, the deliveries; the disk, the
 * status of the backups and the panel from outside as the options give them. And the table of the
 * alerts: one open of a kind.
 */
describe('what system.watch reads', () => {
  const created: string[] = [];
  const warnings: Record<string, unknown>[] = [];
  const logger = {
    warn: (fields: Record<string, unknown>, msg: string) => warnings.push({ ...fields, msg }),
  } as unknown as PinoLogger;
  let pool: pg.Pool;
  let db: Db;
  let dir: string;
  let server: Server;
  let answer = 200;
  let publicUrl: string;

  const readings = (options: Partial<SystemWatchOptions> = {}, lost?: number) =>
    new SystemReadings(
      db,
      settingsStub({ 'ai.dailyBudgetUsd': 5 }),
      {
        whatsapp: true,
        suppliers: [1, 2],
        mediaDir: undefined,
        backupStatusFile: undefined,
        publicUrl: undefined,
        pingKey: undefined,
        pingBaseUrl: 'http://127.0.0.1:9',
        ...options,
      },
      logger,
      lost === undefined ? undefined : { countListed: () => Promise.resolve(lost) },
    );

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    dir = mkdtempSync(join(tmpdir(), 'amin-watch-'));
    server = createServer((_request, response) => {
      response.statusCode = answer;
      response.end('{}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    publicUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/health/ready`;

    // The channel: the session stopped 7 minutes ago, a number was linked.
    await db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'STOPPED',
      sessionSince: ago(7 * MINUTE),
      checkedAt: ago(20_000),
    });
    await db.insert(whatsappSession).values({ name: 'default', connectedAt: ago(60 * MINUTE) });
    // The model: a refusal for the money 3 minutes ago, a success an hour ago, a refused key of a
    // voice message, four failed passes within 15 minutes and one an hour ago.
    const [customer] = await db.insert(customers).values({ name: 'Айгуль' }).returning();
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    const fixtures = new AiRunFixtures(db);
    const turn = await fixtures.turn(conversation!.id);
    const run = (values: Partial<typeof aiRuns.$inferInsert>) =>
      fixtures.run(turn, conversation!.id, values);
    await run({ status: 'replied', costUsd: 0.0004, createdAt: ago(60 * MINUTE) });
    await run({ status: 'failed', error: 'model_quota_exceeded', createdAt: ago(3 * MINUTE) });
    // A pass whose first step was paid for and whose second step the model refused for the money:
    // one row, both a call that went through and a refusal, with the same moment.
    await run({
      status: 'failed',
      error: 'model_quota_exceeded',
      costUsd: 0.0002,
      createdAt: ago(2 * MINUTE),
    });
    for (const minutes of [2, 4, 6, 8]) {
      await run({ status: 'failed', error: 'model_timeout', createdAt: ago(minutes * MINUTE) });
    }
    await run({ status: 'failed', error: 'model_timeout', createdAt: ago(60 * MINUTE) });
    const [voice] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'audio',
        status: 'received',
        occurredAt: ago(5 * MINUTE),
      })
      .returning();
    const [file] = await db
      .insert(attachments)
      .values({
        messageId: voice!.id,
        position: 0,
        status: 'stored',
        storageKey: `whatsapp/2026/10/${voice!.id}`,
      })
      .returning();
    await db.insert(mediaRuns).values({
      attachmentId: file!.id,
      conversationId: conversation!.id,
      kind: 'transcribe',
      model: 'gpt-4o-mini-transcribe',
      status: 'failed',
      error: 'stt_unauthorized',
      finishedAt: ago(4 * MINUTE),
      createdAt: ago(4 * MINUTE),
    });
    // The suppliers: two auth errors of kompas within the hour, one two hours ago; crystalbay
    // synced three days ago, kompas an hour ago.
    const [kompas] = await db
      .select()
      .from(suppliers)
      .where(sql`${suppliers.code} = 'kompas'`);
    await db
      .update(suppliers)
      .set({ lastSyncAt: ago(60 * MINUTE) })
      .where(sql`${suppliers.code} = 'kompas'`);
    await db
      .update(suppliers)
      .set({ lastSyncAt: ago(3 * 24 * 60 * MINUTE) })
      .where(sql`${suppliers.code} = 'crystalbay'`);
    for (const minutes of [10, 20, 120]) {
      await db.insert(supplierErrors).values({
        supplierId: kompas!.id,
        action: 'SearchTour_PRICES',
        code: 'auth',
        durationMs: 100,
        occurredAt: ago(minutes * MINUTE),
      });
    }
    // The queue: an ai.reply ready for 6 minutes, a message.send for 1 minute, one due later; two
    // dead letters within the hour, one two hours ago.
    const job = (name: string, startAfter: Date, createdOn = startAfter) =>
      pool.query(
        `INSERT INTO pgboss.job (name, data, state, start_after, created_on) VALUES ($1, '{}', 'created', $2, $3)`,
        [name, startAfter, createdOn],
      );
    await job('ai.reply', ago(6 * MINUTE));
    await job('message.send', ago(MINUTE));
    await job('ai.reply', new Date(NOW.getTime() + 10 * MINUTE), ago(20 * MINUTE));
    await job('dead-letter', ago(10 * MINUTE));
    await job('dead-letter', ago(30 * MINUTE));
    await job('dead-letter', ago(120 * MINUTE));
    // The deliveries: three failed within the hour, one two hours ago, one sent.
    for (const [minutes, status] of [
      [5, 'failed'],
      [15, 'failed'],
      [25, 'failed'],
      [120, 'failed'],
      [5, 'sent'],
    ] as const) {
      await db.insert(messages).values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Нашёл два тура',
        status,
        occurredAt: ago(minutes * MINUTE),
      });
    }
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('reads the channel, the calls of the model, the budget, the suppliers and the queue', async () => {
    const read = await readings().read(NOW);

    expect(read.channel).toMatchObject({ session: 'STOPPED', connected: true });
    expect(read.channel?.sessionSince.getTime()).toBe(ago(7 * MINUTE).getTime());
    expect(read.openai).toEqual({
      lastQuotaAt: ago(2 * MINUTE),
      lastKeyAt: ago(4 * MINUTE),
      lastOkAt: ago(60 * MINUTE),
      failedRuns: 4,
    });
    // The spending of the day by Bishkek: the run of an hour ago may be of yesterday there.
    expect(read.budget?.budgetUsd).toBe(5);
    expect(read.budget?.spentUsd).toBeGreaterThanOrEqual(0);
    expect(read.suppliers).toEqual({
      authErrors: 2,
      authSupplier: 'kompas',
      staleCatalogs: 1,
      staleSupplier: 'crystalbay',
    });
    expect(read.queue).toEqual({
      stuckJobs: 1,
      stuckQueue: 'ai.reply',
      deadLetters: 2,
      failedDeliveries: 3,
    });
    expect(warnings).toEqual([]);
  });

  it('knows a number was linked here after the watchdog forgot its session: its messages stay', async () => {
    await db.delete(whatsappSession);
    try {
      expect((await readings().read(NOW)).channel).toMatchObject({ connected: true });
    } finally {
      await db.insert(whatsappSession).values({ name: 'default', connectedAt: ago(60 * MINUTE) });
    }
  });

  it('does not call a supplier that never synced stale until it is 48 hours old', async () => {
    const set = (createdAt: Date) =>
      db
        .update(suppliers)
        .set({ lastSyncAt: null, createdAt })
        .where(sql`${suppliers.code} = 'kompas'`);
    try {
      await set(NOW);
      expect((await readings().read(NOW)).suppliers).toMatchObject({ staleCatalogs: 1 });
      await set(ago(3 * 24 * 60 * MINUTE));
      expect((await readings().read(NOW)).suppliers).toMatchObject({ staleCatalogs: 2 });
    } finally {
      await db
        .update(suppliers)
        .set({ lastSyncAt: ago(60 * MINUTE) })
        .where(sql`${suppliers.code} = 'kompas'`);
    }
  });

  it('watches only what is configured here: no WAHA, no supplier, no disk, no status, no domain', async () => {
    const read = await readings({ whatsapp: false, suppliers: [] }).read(NOW);

    expect(read.channel).toBeNull();
    expect(read.lostMessages).toBeNull();
    expect(read.suppliers).toMatchObject({ staleCatalogs: 0, staleSupplier: null });
    expect(read.disk).toBeNull();
    expect(read.backup).toBeNull();
    expect(read.public).toBeNull();
  });

  it('counts the lost messages once in 10 minutes', async () => {
    let calls = 0;
    const counting = new SystemReadings(
      db,
      settingsStub({}),
      {
        whatsapp: true,
        suppliers: [],
        mediaDir: undefined,
        backupStatusFile: undefined,
        publicUrl: undefined,
        pingKey: undefined,
        pingBaseUrl: 'http://127.0.0.1:9',
      },
      logger,
      { countListed: () => Promise.resolve((calls += 1)) },
    );

    expect((await counting.read(NOW)).lostMessages).toBe(1);
    expect((await counting.read(new Date(NOW.getTime() + 9 * MINUTE))).lostMessages).toBe(1);
    expect((await counting.read(new Date(NOW.getTime() + 10 * MINUTE))).lostMessages).toBe(2);
    expect(calls).toBe(2);
  });

  it('reads the disk, the status of the backups and the panel from outside', async () => {
    const statusFile = join(dir, 'backups.json');
    const options = {
      mediaDir: dir,
      backupStatusFile: statusFile,
      publicUrl,
      statfs: () => Promise.resolve({ bavail: 30, bsize: 4096, blocks: 100 }),
    };

    let read = await readings(options).read(NOW);
    expect(read.disk).toEqual({ freeBytes: 30 * 4096, totalBytes: 100 * 4096 });
    expect(read.backup).toBe('missing');
    expect(read.public).toEqual({ ok: true, code: null });

    writeFileSync(statusFile, 'not json');
    answer = 503;
    read = await readings(options).read(NOW);
    expect(read.backup).toBe('unreadable');
    expect(read.public).toEqual({ ok: false, code: 'http_503' });

    writeFileSync(
      statusFile,
      '{"version":1,"backup":{"outcome":"ok","target":"local","lastOkAt":"2026-10-16T21:00:22Z","error":null},"check":null}',
    );
    read = await readings({ ...options, publicUrl: 'http://127.0.0.1:9/api/health/ready' }).read(
      NOW,
    );
    expect(read.backup).toMatchObject({ version: 1, backup: { outcome: 'ok' }, check: null });
    expect(read.public).toEqual({ ok: false, code: 'no_answer' });
    answer = 200;
  });

  it('names a failed handshake of TLS apart from silence', async () => {
    const secure = publicUrl.replace('http://', 'https://');
    expect((await readings({ publicUrl: secure }).read(NOW)).public).toEqual({
      ok: false,
      code: 'tls',
    });
    // The codes of node's TLS and of OpenSSL alone: not a socket's EPROTONOSUPPORT, nor a refusal.
    for (const code of [
      'CERT_HAS_EXPIRED',
      'ERR_TLS_CERT_ALTNAME_INVALID',
      'ERR_SSL_PACKET_LENGTH_TOO_LONG',
      'EPROTO',
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
      'DEPTH_ZERO_SELF_SIGNED_CERT',
      'SELF_SIGNED_CERT_IN_CHAIN',
    ]) {
      expect(TLS_FAILURE.test(code)).toBe(true);
    }
    for (const code of [
      'EPROTONOSUPPORT',
      'EPROTOTYPE',
      'ECONNREFUSED',
      'ECONNRESET',
      'ENOTFOUND',
      'UND_ERR_CONNECT_TIMEOUT',
    ]) {
      expect(TLS_FAILURE.test(code)).toBe(false);
    }
  });

  it('leaves out a group it cannot read, naming the group and the error alone', async () => {
    const read = await readings({
      mediaDir: dir,
      statfs: () => Promise.reject(new Error(`no disk at ${dir}`)),
    }).read(NOW);

    expect(read.disk).toBeUndefined();
    expect(read.queue).toBeDefined();
    expect(warnings).toEqual([
      { group: 'disk', reason: 'Error', msg: 'system watch could not read' },
    ]);
    warnings.length = 0;
  });

  it('keeps one open alert of a kind, sees it again, closes it', async () => {
    const store = new SystemAlertsStore(db);
    const finding = { code: 'ai.reply', value: 3 };

    expect(await store.open('queue_stuck', finding, ago(2 * MINUTE))).toBe(true);
    expect(await store.open('queue_stuck', finding, ago(MINUTE))).toBe(false);
    await store.seen('queue_stuck', { code: 'MESSAGE.SEND', value: 5 }, NOW);
    expect(await store.openAlerts()).toEqual([
      {
        kind: 'queue_stuck',
        code: 'message.send',
        value: 5,
        openedAt: ago(2 * MINUTE),
        lastSeenAt: NOW,
      },
    ]);
    expect(await store.list()).toEqual([
      {
        kind: 'queue_stuck',
        code: 'message.send',
        value: 5,
        since: ago(2 * MINUTE).toISOString(),
        lastSeen: NOW.toISOString(),
      },
    ]);

    expect(await store.resolve('queue_stuck', NOW)).toBe(true);
    expect(await store.resolve('queue_stuck', NOW)).toBe(false);
    expect(await store.openAlerts()).toEqual([]);
    expect(await store.open('queue_stuck', finding, NOW)).toBe(true);
  });

  it('reads the open alerts and the counts by their indexes', async () => {
    const plans: string[] = [];
    for (const statement of [
      `SELECT count(*) FROM ai_runs WHERE created_at > now() - interval '1 day' AND error = 'model_quota_exceeded'`,
      `SELECT count(*) FROM supplier_errors WHERE code = 'auth' AND occurred_at > now() - interval '1 hour'`,
      `SELECT count(*) FROM messages WHERE direction = 'out' AND status = 'failed' AND occurred_at > now() - interval '1 hour'`,
      `SELECT count(*) FROM pgboss.job WHERE name IN ('ai.reply', 'message.send') AND state < 'active' AND NOT blocked AND start_after < now() - interval '5 minutes'`,
      `SELECT kind FROM system_alerts WHERE status = 'open'`,
    ]) {
      const client = await pool.connect();
      try {
        await client.query('SET enable_seqscan = off');
        const { rows } = await client.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`);
        plans.push(rows.map((row) => row['QUERY PLAN']).join('\n'));
      } finally {
        await client.query('RESET enable_seqscan');
        client.release();
      }
    }

    expect(plans[0]).toMatch(/ai_runs_created_at_idx/);
    expect(plans[1]).toMatch(/supplier_errors_(code_)?occurred_at_idx/);
    expect(plans[2]).toMatch(/messages_out_status_occurred_at_idx/);
    // pg-boss names the index of each table of jobs after it: job_common_i11.
    expect(plans[3]).toMatch(/_i11\b/);
    expect(plans[4]).toMatch(/system_alerts_kind_open_key/);
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/system-readings.int-spec.ts`

Expected: FAIL — файл не загружается: `Error: Cannot find module '../src/system/system-alerts-store.js'`. `Test Files  1 failed (1)`, `Tests  no tests`.

- [ ] **Step 3: Чтения и хранилище тревог**

Создайте `apps/api/src/system/system-readings.ts`:

```ts
import { readFile, stat, statfs } from 'node:fs/promises';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { eq, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { bishkekDayStart } from '../ai/ai-run-log.js';
import { spentSince } from '../ai/daily-spend.js';
import { LostMessages } from '../channels/whatsapp/lost-messages.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  aiRuns,
  channelWatch,
  mediaRuns,
  messages,
  supplierErrors,
  suppliers,
  whatsappSession,
} from '../db/schema.js';
import { PGBOSS_SCHEMA } from '../queue/pgboss-sql.js';
import {
  AI_REPLY_QUEUE,
  DEAD_LETTER_QUEUE,
  MEDIA_DESCRIBE_QUEUE,
  MEDIA_FETCH_QUEUE,
  MEDIA_TRANSCRIBE_QUEUE,
  MESSAGE_SEND_QUEUE,
  WEBHOOK_PROCESS_QUEUE,
} from '../queue/queues.js';
import { SettingsService } from '../settings/settings.service.js';
import { parseBackupStatus } from './backup-status.js';
import type {
  BackupReading,
  BudgetReading,
  ChannelReading,
  DiskReading,
  OpenAiReading,
  PublicReading,
  QueueReading,
  Readings,
  SuppliersReading,
} from './system-rules.js';
import { SYSTEM_WATCH_OPTIONS, type SystemWatchOptions } from './system-watch-options.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The queues on the way of a message, a reply and a file: a job waiting there is felt at once. */
export const WATCHED_QUEUES = [
  WEBHOOK_PROCESS_QUEUE,
  AI_REPLY_QUEUE,
  MESSAGE_SEND_QUEUE,
  MEDIA_FETCH_QUEUE,
  MEDIA_TRANSCRIBE_QUEUE,
  MEDIA_DESCRIBE_QUEUE,
] as const;
/** A job of WATCHED_QUEUES ready for longer than this is stuck. */
export const QUEUE_STUCK_AFTER_MS = 5 * MINUTE;
/** The failed passes of the AI's turns are counted over this window. */
export const AI_FAILING_WINDOW_MS = 15 * MINUTE;
/** A supplier's catalog not synced for this long is stale (the sync runs every night). */
export const CATALOG_STALE_MS = 48 * HOUR;
/** The lost messages are counted this often: their count reads the stored events of the chats. */
export const LOST_MESSAGES_EVERY_MS = 10 * MINUTE;
/** The panel from outside answers within this, or it is down. */
export const PUBLIC_TIMEOUT_MS = 10_000;
/** The status of the backups is a few hundred bytes; a larger file is not read. */
export const BACKUP_STATUS_MAX_BYTES = 64 * 1024;
/**
 * The codes of a failed handshake or a bad certificate (node's TLS, OpenSSL's): `public_down` says
 * `tls`. `EPROTO` whole — not a socket's EPROTONOSUPPORT or EPROTOTYPE.
 */
export const TLS_FAILURE =
  /^(?:CERT_|ERR_TLS_|ERR_SSL_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_|EPROTO$)/;

/** pg-boss's job table (migration 0003); the schema name is a constant of ours. */
const JOB_TABLE = sql.raw(`${PGBOSS_SCHEMA}.job`);
/** A time of the database as milliseconds since 1970 (a number), or null. */
const epochMs = (value: SQL) => sql`floor(extract(epoch from ${value}) * 1000)::float8`;
const dateOf = (ms: number | null): Date | null => (ms === null ? null : new Date(ms));

/** What `LostMessages` gives the watch: the count of the listed chats within the day. */
type LostCount = Pick<LostMessages, 'countListed'>;

/**
 * What `system.watch` reads once a minute (stage 6, part 2): one reading per group of rules, each
 * a count by an index over a window of time — never a whole table; the lost messages once in 10
 * minutes. A group that fails is one line of the log (its name and the error's) and is left out:
 * its alerts stay as they are. Nothing of a customer is read but counts and the codes of the
 * suppliers and queues.
 */
@Injectable()
export class SystemReadings {
  #lost: { at: number; count: number } | undefined;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(SYSTEM_WATCH_OPTIONS) private readonly options: SystemWatchOptions,
    @InjectPinoLogger(SystemReadings.name) private readonly logger: PinoLogger,
    @Optional() @Inject(LostMessages) private readonly lost?: LostCount,
  ) {}

  async read(now: Date): Promise<Readings> {
    const [channel, openai, budget, supplierState, queue, lostMessages, disk, backup, reached] =
      await Promise.all([
        this.#group('channel', () => this.#channel()),
        this.#group('openai', () => this.#openai(now)),
        this.#group('budget', () => this.#budget(now)),
        this.#group('suppliers', () => this.#suppliers(now)),
        this.#group('queue', () => this.#queue(now)),
        this.#group('lost', () => this.#lostMessages(now)),
        this.#group('disk', () => this.#disk()),
        this.#group('backup', () => this.#backup()),
        this.#group('public', () => this.#public()),
      ]);
    return {
      channel,
      openai,
      budget,
      suppliers: supplierState,
      queue,
      lostMessages,
      disk,
      backup,
      public: reached,
    };
  }

  /** One group: its reading, or undefined when it failed (a line of the log, no data). */
  async #group<T>(group: string, read: () => Promise<T>): Promise<T | undefined> {
    try {
      return await read();
    } catch (error) {
      this.logger.warn({ group, reason: describeError(error) }, 'system watch could not read');
      return undefined;
    }
  }

  async #channel(): Promise<ChannelReading | null> {
    if (!this.options.whatsapp) return null;
    const [row] = await withoutCustomerData('read the watch of the channel', () =>
      this.db
        .select({
          session: channelWatch.session,
          sessionSince: channelWatch.sessionSince,
          checkedAt: channelWatch.checkedAt,
          restriction: channelWatch.restriction,
          restrictedUntil: channelWatch.restrictedUntil,
          // The watchdog forgets the session the moment the number is unlinked (forgetBefore):
          // the stored messages of WhatsApp say a number was linked here (by the index
          // messages_channel_external_id_key).
          connected: sql<boolean>`exists (select 1 from ${whatsappSession})
            or exists (select 1 from ${messages} where ${messages.channel} = 'whatsapp')`,
        })
        .from(channelWatch)
        .where(eq(channelWatch.channel, 'whatsapp')),
    );
    return row ?? null;
  }

  async #openai(now: Date): Promise<OpenAiReading> {
    const day = new Date(now.getTime() - DAY).toISOString();
    const window = new Date(now.getTime() - AI_FAILING_WINDOW_MS).toISOString();
    const last = (aiRunsWhere: SQL, mediaRunsWhere: SQL) =>
      sql`(select ${epochMs(sql`max(at)`)} from (
        select ${aiRuns.createdAt} as at from ${aiRuns}
          where ${aiRuns.createdAt} > ${day}::timestamptz and ${aiRunsWhere}
        union all
        select ${mediaRuns.createdAt} as at from ${mediaRuns}
          where ${mediaRuns.createdAt} > ${day}::timestamptz and ${mediaRunsWhere}
      ) as calls)`;
    const { rows } = await withoutCustomerData('read the calls of the model', () =>
      this.db.execute<{
        last_quota: number | null;
        last_key: number | null;
        last_ok: number | null;
        failed_runs: number;
      }>(sql`select
        ${last(
          sql`${aiRuns.error} = 'model_quota_exceeded'`,
          sql`${mediaRuns.error} in ('stt_quota_exceeded', 'describe_quota_exceeded')`,
        )} as last_quota,
        ${last(
          sql`${aiRuns.error} = 'model_unauthorized'`,
          sql`${mediaRuns.error} in ('stt_unauthorized', 'describe_unauthorized')`,
        )} as last_key,
        ${last(
          sql`${aiRuns.costUsd} > 0
            and coalesce(${aiRuns.error}, '') not in ('model_quota_exceeded', 'model_unauthorized')`,
          sql`${mediaRuns.status} = 'done'`,
        )} as last_ok,
        (select count(*)::int from ${aiRuns}
          where ${aiRuns.createdAt} > ${window}::timestamptz and ${aiRuns.status} = 'failed'
            and coalesce(${aiRuns.error}, '') not in ('model_quota_exceeded', 'model_unauthorized')
        ) as failed_runs`),
    );
    const row = rows[0];
    return {
      lastQuotaAt: dateOf(row?.last_quota ?? null),
      lastKeyAt: dateOf(row?.last_key ?? null),
      lastOkAt: dateOf(row?.last_ok ?? null),
      failedRuns: row?.failed_runs ?? 0,
    };
  }

  async #budget(now: Date): Promise<BudgetReading> {
    const spentUsd = await withoutCustomerData('read the spending of the day', () =>
      spentSince(this.db, bishkekDayStart(now)),
    );
    return { spentUsd, budgetUsd: await this.settings.get('ai.dailyBudgetUsd') };
  }

  async #suppliers(now: Date): Promise<SuppliersReading> {
    const hour = new Date(now.getTime() - HOUR).toISOString();
    const stale = new Date(now.getTime() - CATALOG_STALE_MS).toISOString();
    const configured = [...this.options.suppliers];
    const watched =
      configured.length === 0
        ? sql`false`
        : sql`${suppliers.enabled} and ${suppliers.envIndex} in ${configured}
            and coalesce(${suppliers.lastSyncAt}, ${suppliers.createdAt}) < ${stale}::timestamptz`;
    const auth = sql`${supplierErrors.code} = 'auth' and ${supplierErrors.occurredAt} > ${hour}::timestamptz`;
    const { rows } = await withoutCustomerData('read the state of the suppliers', () =>
      this.db.execute<{
        auth_errors: number;
        auth_supplier: string | null;
        stale_catalogs: number;
        stale_supplier: string | null;
      }>(sql`select
        (select count(*)::int from ${supplierErrors} where ${auth}) as auth_errors,
        (select ${suppliers.code} from ${supplierErrors}
          join ${suppliers} on ${suppliers.id} = ${supplierErrors.supplierId}
          where ${auth} order by ${supplierErrors.occurredAt} desc limit 1) as auth_supplier,
        (select count(*)::int from ${suppliers} where ${watched}) as stale_catalogs,
        (select ${suppliers.code} from ${suppliers} where ${watched}
          order by ${suppliers.code} limit 1) as stale_supplier`),
    );
    const row = rows[0];
    return {
      authErrors: row?.auth_errors ?? 0,
      authSupplier: row?.auth_supplier ?? null,
      staleCatalogs: row?.stale_catalogs ?? 0,
      staleSupplier: row?.stale_supplier ?? null,
    };
  }

  async #queue(now: Date): Promise<QueueReading> {
    const stuck = new Date(now.getTime() - QUEUE_STUCK_AFTER_MS).toISOString();
    const hour = new Date(now.getTime() - HOUR).toISOString();
    // Ready and waiting — `state < 'active' and not blocked`, the condition of pg-boss's own index
    // of the jobs to fetch (job_i11), so the count reads the waiting jobs only.
    const waiting = sql`name in ${[...WATCHED_QUEUES]} and state < 'active' and not blocked
      and start_after < ${stuck}::timestamptz`;
    const { rows } = await withoutCustomerData('read the state of the queue', () =>
      this.db.execute<{
        stuck_jobs: number;
        stuck_queue: string | null;
        dead_letters: number;
        failed_deliveries: number;
      }>(sql`select
        (select count(*)::int from ${JOB_TABLE} where ${waiting}) as stuck_jobs,
        (select name from ${JOB_TABLE} where ${waiting} order by start_after limit 1) as stuck_queue,
        (select count(*)::int from ${JOB_TABLE}
          where name = ${DEAD_LETTER_QUEUE} and state < 'active' and not blocked
            and created_on > ${hour}::timestamptz) as dead_letters,
        (select count(*)::int from ${messages}
          where ${messages.direction} = 'out' and ${messages.status} = 'failed'
            and ${messages.occurredAt} > ${hour}::timestamptz) as failed_deliveries`),
    );
    const row = rows[0];
    return {
      stuckJobs: row?.stuck_jobs ?? 0,
      stuckQueue: row?.stuck_queue ?? null,
      deadLetters: row?.dead_letters ?? 0,
      failedDeliveries: row?.failed_deliveries ?? 0,
    };
  }

  async #lostMessages(now: Date): Promise<number | null> {
    if (!this.options.whatsapp || this.lost === undefined) return null;
    if (this.#lost !== undefined && now.getTime() - this.#lost.at < LOST_MESSAGES_EVERY_MS) {
      return this.#lost.count;
    }
    const count = await this.lost.countListed(now);
    this.#lost = { at: now.getTime(), count };
    return count;
  }

  async #disk(): Promise<DiskReading | null> {
    const dir = this.options.mediaDir;
    if (dir === undefined) return null;
    const disk = await (this.options.statfs ?? statfs)(dir);
    return { freeBytes: disk.bavail * disk.bsize, totalBytes: disk.blocks * disk.bsize };
  }

  async #backup(): Promise<BackupReading | null> {
    const file = this.options.backupStatusFile;
    if (file === undefined) return null;
    try {
      if ((await stat(file)).size > BACKUP_STATUS_MAX_BYTES) return 'unreadable';
      return parseBackupStatus(await readFile(file, 'utf8'));
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable';
    }
  }

  async #public(): Promise<PublicReading | null> {
    const url = this.options.publicUrl;
    if (url === undefined) return null;
    try {
      const response = await fetch(url, {
        redirect: 'manual',
        headers: { 'user-agent': 'amin-system-watch' },
        signal: AbortSignal.timeout(PUBLIC_TIMEOUT_MS),
      });
      await response.body?.cancel();
      return response.status === 200
        ? { ok: true, code: null }
        : { ok: false, code: `http_${response.status}` };
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        return { ok: false, code: 'timeout' };
      }
      // A failed handshake or a bad certificate is not silence: look at Caddy and its certificate.
      const cause = (error as { cause?: { code?: unknown } }).cause?.code;
      const tls = typeof cause === 'string' && TLS_FAILURE.test(cause);
      return { ok: false, code: tls ? 'tls' : 'no_answer' };
    }
  }
}
```

Создайте `apps/api/src/system/system-alerts-store.ts`:

```ts
import type { SystemAlert } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type SystemAlertKind, systemAlerts } from '../db/schema.js';
import { alertCode, type Finding } from './system-rules.js';

/** An open alert of the platform as the watch and the panel read it. */
export interface OpenSystemAlert {
  kind: SystemAlertKind;
  code: string | null;
  value: number | null;
  openedAt: Date;
  lastSeenAt: Date;
}

/** The number of a rule as the column takes it: a whole number of 32 bits. */
const valueOf = (value: number | null): number | null =>
  value === null ? null : Math.max(-2_147_483_648, Math.min(2_147_483_647, Math.round(value)));

/**
 * The alerts of the platform (`system_alerts`, stage 6, part 2): opened, seen again and closed by
 * `system.watch` (and `alert-probe`), read by the panel. One open alert of a kind: a second opening
 * finds it (the partial unique index, ON CONFLICT DO NOTHING). Codes are kept to the words of the
 * rules (alertCode). Errors of the database say nothing of the customers (withoutCustomerData).
 */
@Injectable()
export class SystemAlertsStore {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The open alerts, the oldest first. */
  async openAlerts(): Promise<OpenSystemAlert[]> {
    return withoutCustomerData('read the open alerts', () =>
      this.db
        .select({
          kind: systemAlerts.kind,
          code: systemAlerts.code,
          value: systemAlerts.value,
          openedAt: systemAlerts.openedAt,
          lastSeenAt: systemAlerts.lastSeenAt,
        })
        .from(systemAlerts)
        .where(eq(systemAlerts.status, 'open'))
        .orderBy(asc(systemAlerts.openedAt), asc(systemAlerts.kind)),
    );
  }

  /** Opens an alert of `kind` at `now`; false when one is open already. */
  async open(kind: SystemAlertKind, finding: Finding, now: Date): Promise<boolean> {
    const rows = await withoutCustomerData('open an alert', () =>
      this.db
        .insert(systemAlerts)
        .values({
          kind,
          code: alertCode(finding.code),
          value: valueOf(finding.value),
          openedAt: now,
          lastSeenAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: systemAlerts.id }),
    );
    return rows.length === 1;
  }

  /** The open alert of `kind` was found again at `now`: its code and number as found. */
  async seen(kind: SystemAlertKind, finding: Finding, now: Date): Promise<void> {
    await withoutCustomerData('see an alert again', () =>
      this.db
        .update(systemAlerts)
        .set({ code: alertCode(finding.code), value: valueOf(finding.value), lastSeenAt: now })
        .where(and(eq(systemAlerts.kind, kind), eq(systemAlerts.status, 'open'))),
    );
  }

  /** Closes the open alert of `kind` at `now`; false when none was open. */
  async resolve(kind: SystemAlertKind, now: Date): Promise<boolean> {
    const rows = await withoutCustomerData('close an alert', () =>
      this.db
        .update(systemAlerts)
        .set({ status: 'resolved', resolvedAt: now })
        .where(and(eq(systemAlerts.kind, kind), eq(systemAlerts.status, 'open')))
        .returning({ id: systemAlerts.id }),
    );
    return rows.length === 1;
  }

  /** The open alerts as the panel shows them (`GET /api/alerts`, administrators). */
  async list(): Promise<SystemAlert[]> {
    return (await this.openAlerts()).map((alert) => ({
      kind: alert.kind,
      code: alert.code,
      value: alert.value,
      since: alert.openedAt.toISOString(),
      lastSeen: alert.lastSeenAt.toISOString(),
    }));
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/system-readings.int-spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  10 passed (10)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3238 passed (3238)`, `Test Files  323 passed (323)`; `prettier`, `eslint` и `pnpm build` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — известное ложное падение; отдельно прошёл (`Tests  59 passed (59)`), затем `pnpm build` — код 0. Отступления прогона (план исправлен, тест записан из плана заново): (1) вложение `stored` без `storage_key` нарушало `attachments_storage_key_check` — у образца есть ключ; (2) `eslint` (`no-unsafe-assignment`) — `expect.any(Number)` в ожидании расхода заменён двумя проверками полей (расход дня считается по Бишкеку: ход часом раньше может оказаться вчерашним).

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/system/system-readings.ts apps/api/src/system/system-alerts-store.ts apps/api/test/system-readings.int-spec.ts
git commit -m "feat(system): what system.watch reads — counts by indexes over windows of time, the disk, the status of the backups, the panel from outside — and the table of the alerts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Задача `system.watch` — раз в минуту: прочитать, оценить, записать, пинговать

`SystemWatch.run(now)`: открытые тревоги из таблицы → чтения → `evaluate` → гистерезис (`Streaks`) → открыть, отметить или закрыть запись (в журнал — вид, код, число) → пинги сторожа, если задан ключ: `amin-heartbeat` каждую минуту (`open N`), области worker — при смене и раз в 10 минут (`/fail` с «вид код» на строку, пока в области есть открытая тревога). Очередь `system.watch` (`exclusive`, ключ `system`, без повторов, 60 с) и расписание `* * * * *`; worker регистрирует обработчик. Режим проверки выкладки (`AMIN_RELEASE_CHECK=1`) задач не берёт и расписаний не пишет — как для всех очередей (`JobRunner`); тест проверки выкладки называет и эту очередь.

**Files:**
- Create: `apps/api/src/system/system-watch.ts`
- Modify: `apps/api/src/queue/queues.ts`, `apps/api/src/channels/channels-worker.module.ts` (правка скриптом), `apps/api/src/worker/worker.module.ts` (замена целиком)
- Test: `apps/api/src/queue/system-watch-queue.spec.ts`, `apps/api/test/system-watch.int-spec.ts`, `apps/api/test/system-watch-job.int-spec.ts` (новые); `apps/api/test/worker-release-check.int-spec.ts`, `apps/api/test/worker-queue.int-spec.ts` (правка скриптом)

**Interfaces:**
- Consumes: `SystemReadings`, `SystemAlertsStore`, `MonitorPinger`, `evaluate`, `Streaks`, `AREA_OF`, `WORKER_AREAS`, `pingBody`, `systemWatchOptions`.
- Produces: `SystemWatch.run(now?)` → `WatchOutcome` (`open`, `opened`, `resolved`, `unread`), `AREA_PING_EVERY_MS`; `SYSTEM_WATCH_QUEUE`, `SYSTEM_WATCH_CRON`, `SYSTEM_WATCH_KEY`, `systemWatchQueue`; `WorkerModuleOptions.systemWatch`; `LostMessages` в экспорте `ChannelsWorkerModule`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/queue/system-watch-queue.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  APP_QUEUES,
  APP_SCHEDULES,
  QUEUE_DEFAULTS,
  SYSTEM_WATCH_CRON,
  SYSTEM_WATCH_KEY,
  SYSTEM_WATCH_QUEUE,
  systemWatchQueue,
} from './queues.js';

/** The queue of the alerts of the platform (stage 6, part 2). */
describe('the queue system.watch', () => {
  it('runs one at a time, every minute, without retries, a minute at most', () => {
    expect(systemWatchQueue.name).toBe('system.watch');
    expect(systemWatchQueue.options).toEqual({
      ...QUEUE_DEFAULTS,
      policy: 'exclusive',
      retryLimit: 0,
      expireInSeconds: 60,
    });
    expect(APP_QUEUES).toContain(systemWatchQueue);
    expect(APP_SCHEDULES).toContainEqual({
      queue: SYSTEM_WATCH_QUEUE,
      cron: SYSTEM_WATCH_CRON,
      key: SYSTEM_WATCH_KEY,
    });
    expect(SYSTEM_WATCH_CRON).toBe('* * * * *');
  });
});
```

Создайте `apps/api/test/system-watch.int-spec.ts`:

```ts
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asc } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { customers, systemAlerts } from '../src/db/schema.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { MonitorPinger } from '../src/system/monitor-pinger.js';
import { SystemAlertsStore } from '../src/system/system-alerts-store.js';
import { SystemReadings } from '../src/system/system-readings.js';
import { SystemWatch } from '../src/system/system-watch.js';
import type { SystemWatchOptions } from '../src/system/system-watch-options.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { settingsStub } from './support/worker-test-module.js';

const KEY = 'pingkey_0123456789';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const T0 = Date.now();
const minute = (n: number) => new Date(T0 + n * MINUTE);
const NAME = 'Айгуль Асанова';
const PHONE = '996700000001';

/** A ping the fake monitor got. */
interface Ping {
  path: string;
  body: string;
}

/**
 * The job system.watch (stage 6, part 2) over a database of its own: the hysteresis of an alert
 * from its first finding to its end, one row per alert, the panel from outside (three and two),
 * and the pings of the fake monitor — the heartbeat every minute, an area failing while its alert
 * is open, kinds and codes only; none without a key.
 */
describe('system.watch', () => {
  const created: string[] = [];
  const pings: Ping[] = [];
  const lines: Record<string, unknown>[] = [];
  const record = (fields: Record<string, unknown>, msg: string) => lines.push({ ...fields, msg });
  const logger = { info: record, warn: record, debug: record } as unknown as PinoLogger;
  let pool: pg.Pool;
  let db: Db;
  let dir: string;
  let statusFile: string;
  let monitor: Server;
  let site: Server;
  let monitorBase: string;
  let publicUrl: string;
  let answer = 200;
  let freePercent = 50;
  let diskFails = false;

  const listen = async (server: Server) => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  const backups = (backupHoursAgo: number) =>
    writeFileSync(
      statusFile,
      JSON.stringify({
        version: 1,
        backup: {
          outcome: 'ok',
          target: 'local',
          lastOkAt: new Date(T0 - backupHoursAgo * HOUR).toISOString(),
          error: null,
        },
        check: {
          outcome: 'ok',
          target: 'local',
          lastOkAt: new Date(T0 - 24 * HOUR).toISOString(),
          error: null,
        },
      }),
    );
  const watch = (overrides: Partial<SystemWatchOptions> = {}) => {
    const options: SystemWatchOptions = {
      whatsapp: false,
      suppliers: [],
      mediaDir: dir,
      backupStatusFile: statusFile,
      publicUrl,
      pingKey: new Secret(KEY),
      pingBaseUrl: monitorBase,
      statfs: () =>
        diskFails
          ? Promise.reject(new Error(`no disk at ${dir}`))
          : Promise.resolve({ bavail: freePercent * 1_000_000, bsize: 4096, blocks: 100_000_000 }),
      ...overrides,
    };
    return new SystemWatch(
      new SystemAlertsStore(db),
      new SystemReadings(db, settingsStub({}), options, logger),
      new MonitorPinger(options, logger),
      logger,
    );
  };
  const rows = () =>
    db
      .select({ kind: systemAlerts.kind, status: systemAlerts.status, code: systemAlerts.code })
      .from(systemAlerts)
      .orderBy(asc(systemAlerts.openedAt));

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    await db.insert(customers).values({ name: NAME, phone: PHONE });
    dir = mkdtempSync(join(tmpdir(), 'amin-watch-'));
    statusFile = join(dir, 'backups.json');
    monitor = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => (body += chunk));
      request.on('end', () => {
        pings.push({ path: request.url ?? '', body });
        response.end('OK');
      });
    });
    monitorBase = await listen(monitor);
    site = createServer((_request, response) => {
      response.statusCode = answer;
      response.end('{}');
    });
    publicUrl = `${await listen(site)}/api/health/ready`;
  });

  beforeEach(async () => {
    await db.delete(systemAlerts);
    backups(2);
    answer = 200;
    freePercent = 50;
    diskFails = false;
    pings.length = 0;
    lines.length = 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => monitor.close(() => resolve()));
    await new Promise<void>((resolve) => site.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('opens an alert after two checks that find it, keeps one row, closes it after three clean ones', async () => {
    const w = watch();
    backups(30);

    expect(await w.run(minute(0))).toEqual({ open: 0, opened: 0, resolved: 0, unread: 0 });
    expect(await rows()).toEqual([]);
    expect(await w.run(minute(1))).toMatchObject({ open: 1, opened: 1 });
    expect(await w.run(minute(2))).toMatchObject({ open: 1, opened: 0 });
    expect(await rows()).toEqual([{ kind: 'backup_stale', status: 'open', code: 'stale' }]);

    backups(0);
    await w.run(minute(3));
    await w.run(minute(4));
    expect(await rows()).toEqual([{ kind: 'backup_stale', status: 'open', code: 'stale' }]);
    expect(await w.run(minute(5))).toMatchObject({ open: 0, resolved: 1 });
    expect(await rows()).toEqual([{ kind: 'backup_stale', status: 'resolved', code: 'stale' }]);
    expect(lines.filter((line) => line['msg'] !== undefined).map((line) => line['msg'])).toEqual([
      'system alert opened',
      'system alert resolved',
    ]);
    expect(lines[0]).toMatchObject({ kind: 'backup_stale', code: 'stale', value: 30 });
  });

  it('the panel from outside: three misses open it, two answers close it', async () => {
    const w = watch();
    answer = 503;

    await w.run(minute(0));
    await w.run(minute(1));
    expect(await rows()).toEqual([]);
    await w.run(minute(2));
    expect(await rows()).toEqual([{ kind: 'public_down', status: 'open', code: 'http_503' }]);

    answer = 200;
    await w.run(minute(3));
    expect(await rows()).toEqual([{ kind: 'public_down', status: 'open', code: 'http_503' }]);
    await w.run(minute(4));
    expect(await rows()).toEqual([{ kind: 'public_down', status: 'resolved', code: 'http_503' }]);
  });

  it('pings the heartbeat every minute and an area while its alert is open: kinds and codes, nothing of a customer', async () => {
    const w = watch();
    freePercent = 10;

    await w.run(minute(0));
    expect(pings.map((ping) => ping.path).sort()).toEqual(
      [
        'amin-disk',
        'amin-heartbeat',
        'amin-openai',
        'amin-public',
        'amin-queue',
        'amin-suppliers',
        'amin-whatsapp',
      ].map((slug) => `/${KEY}/${slug}`),
    );
    expect(pings.find((ping) => ping.path.endsWith('/amin-heartbeat'))?.body).toBe('open 0');

    pings.length = 0;
    await w.run(minute(1));
    expect(pings).toEqual(
      expect.arrayContaining([
        { path: `/${KEY}/amin-heartbeat`, body: 'open 1' },
        { path: `/${KEY}/amin-disk/fail`, body: 'disk_low -' },
      ]),
    );
    expect(pings).toHaveLength(2);

    pings.length = 0;
    await w.run(minute(2));
    expect(pings).toEqual([{ path: `/${KEY}/amin-heartbeat`, body: 'open 1' }]);

    pings.length = 0;
    await w.run(minute(12));
    expect(pings).toHaveLength(7);
    expect(pings.some((ping) => ping.path.includes('amin-backup'))).toBe(false);

    for (const ping of pings) {
      for (const line of ping.body.split('\n')) {
        expect(line).toMatch(/^(ok|open \d+|[a-z_]+ ([a-z0-9_.:+-]+|-))$/);
      }
    }
    const told = JSON.stringify({ pings, lines, rows: await rows() });
    expect(told).not.toContain(NAME);
    expect(told).not.toContain(PHONE);
  });

  it('sends nothing to the monitor without a key, and opens the alert all the same', async () => {
    const w = watch({ pingKey: undefined });
    freePercent = 10;

    await w.run(minute(0));
    await w.run(minute(1));

    expect(pings).toEqual([]);
    expect(await rows()).toEqual([{ kind: 'disk_low', status: 'open', code: null }]);
  });

  it('leaves an alert as it is while its group cannot be read', async () => {
    const w = watch({ pingKey: undefined });
    freePercent = 10;
    await w.run(minute(0));
    await w.run(minute(1));

    diskFails = true;
    for (const n of [2, 3, 4, 5]) {
      expect(await w.run(minute(n))).toMatchObject({ open: 1, unread: 1 });
    }
    expect(await rows()).toEqual([{ kind: 'disk_low', status: 'open', code: null }]);
    expect(lines).toContainEqual({
      group: 'disk',
      reason: 'Error',
      msg: 'system watch could not read',
    });

    diskFails = false;
    freePercent = 50;
    await w.run(minute(6));
    await w.run(minute(7));
    await w.run(minute(8));
    expect(await rows()).toEqual([{ kind: 'disk_low', status: 'resolved', code: null }]);
  });
});
```

Создайте `apps/api/test/system-watch-job.int-spec.ts`:

```ts
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SYSTEM_WATCH_QUEUE, systemWatchQueue } from '../src/queue/queues.js';
import { SystemWatch } from '../src/system/system-watch.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * The worker runs system.watch (stage 6, part 2): the handler is registered, the schedule is
 * written every minute, and a job ends with the counts of its run.
 */
describe('the job system.watch in the worker', () => {
  const capture = createLogCapture();
  let admin: pg.Client;
  let app: INestApplicationContext;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: inject('databaseUrl'),
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      // Nothing outside the machine: no monitor, no domain.
      systemWatch: { pingKey: undefined, publicUrl: undefined },
    });
  });

  afterAll(async () => {
    await app.close();
    // An alert a run opened over the rows of other files is not theirs to see.
    await admin.query('DELETE FROM system_alerts');
    await admin.end();
  });

  it('registers the handler and writes the schedule of every minute', async () => {
    const registered = capture
      .entries()
      .find((entry) => entry['msg'] === 'job handlers registered');
    expect(registered?.['queues']).toContain(SYSTEM_WATCH_QUEUE);
    const { rows } = await admin.query<{ cron: string }>(
      `SELECT cron FROM pgboss.schedule WHERE name = $1`,
      [SYSTEM_WATCH_QUEUE],
    );
    expect(rows).toEqual([{ cron: '* * * * *' }]);
    expect(app.get(SystemWatch)).toBeInstanceOf(SystemWatch);
  });

  it('runs a job and keeps the counts of its run as the output', async () => {
    const queue = app.get(QueueService);
    // Without the key of the schedule: a job the schedule put in meanwhile does not refuse it.
    const id = await queue.enqueue(systemWatchQueue, {});
    expect(id).not.toBeNull();

    let job = await queue.findJob(systemWatchQueue, id!);
    for (let tries = 0; tries < 60 && job?.state !== 'completed'; tries += 1) {
      await sleep(250);
      job = await queue.findJob(systemWatchQueue, id!);
    }

    expect(job?.state).toBe('completed');
    // Whatever the other files of the run left in the shared database: counts only.
    expect(Object.keys(job?.output ?? {}).sort()).toEqual(['open', 'opened', 'resolved', 'unread']);
    expect(job?.output).toMatchObject({ unread: 0 });
  });
});
```

Run:

```bash
python3 - <<'PY'
from pathlib import Path

p = Path('apps/api/test/worker-release-check.int-spec.ts')
text = p.read_text()
old = """    expect(lines[0]!['queues']).toContain(probe.name);
"""
new = """    expect(lines[0]!['queues']).toContain(probe.name);
    // The alerts of the platform are the running release's too (stage 6, part 2).
    expect(lines[0]!['queues']).toContain('system.watch');
"""
if text.count(old) != 1:
    raise SystemExit(f'worker-release-check: {text.count(old)} places')
p.write_text(text.replace(old, new))

p = Path('apps/api/test/worker-queue.int-spec.ts')
text = p.read_text()
for old, new in [
    (
        """        'ai.reply',
        echo.name,
""",
        """        'ai.reply',
        'system.watch',
        echo.name,
""",
    ),
    (
        """  it('runs a job and logs its outcome without its data', async () => {""",
        """  it('writes the schedule of system.watch with the key of its jobs', async () => {
    const [schedule] = await boss.getSchedules('system.watch');

    expect(schedule).toMatchObject({
      name: 'system.watch',
      cron: '* * * * *',
      timezone: 'UTC',
      options: { singletonKey: 'system' },
    });
  });

  it('runs a job and logs its outcome without its data', async () => {""",
    ),
]:
    if text.count(old) != 1:
        raise SystemExit(f'worker-queue: {text.count(old)} places for {old[:60]!r}')
    text = text.replace(old, new)
p.write_text(text)
print('worker-release-check and worker-queue updated')
PY
```

Expected: `worker-release-check and worker-queue updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/src/queue/system-watch-queue.spec.ts apps/api/test/system-watch.int-spec.ts apps/api/test/system-watch-job.int-spec.ts apps/api/test/worker-release-check.int-spec.ts`

Expected: FAIL — все четыре файла: `system-watch-queue.spec.ts` — `TypeError: Cannot read properties of undefined (reading 'name')` (нет `systemWatchQueue`); `system-watch.int-spec.ts` и `system-watch-job.int-spec.ts` не загружаются (`Error: Cannot find module '../src/system/system-watch.js'`); `worker-release-check.int-spec.ts` — `expected [ Array(14) ] to include 'system.watch'`. `Test Files  4 failed (4)`, `Tests  2 failed | 3 passed (5)`.

- [ ] **Step 3: Задача, очередь и worker**

Создайте `apps/api/src/system/system-watch.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { MonitorPinger, type MonitorSlug } from './monitor-pinger.js';
import { SystemAlertsStore } from './system-alerts-store.js';
import { SystemReadings } from './system-readings.js';
import {
  AREA_OF,
  alertCode,
  evaluate,
  pingBody,
  Streaks,
  WATCHED_KINDS,
  WORKER_AREAS,
} from './system-rules.js';

/** An area of the monitor is pinged again this often while nothing changes in it. */
export const AREA_PING_EVERY_MS = 10 * 60_000;

/** What one run did: counts only (the output of the job). */
export interface WatchOutcome {
  /** Alerts open after the run. */
  open: number;
  opened: number;
  resolved: number;
  /** Kinds whose group could not be read (their alerts left as they were). */
  unread: number;
}

/**
 * `system.watch` (stage 6, part 2), once a minute: the open alerts, what the rules of the map of
 * stage 6 (section 3б) make of the readings, the hysteresis — an alert opens after two checks in a
 * row found it and closes after three clean ones (`public_down`: three and two) — then the pings of
 * the external monitor when its key is set: the heartbeat every run, each area of the worker when
 * it changed and every 10 minutes, failing while an alert of the area is open. The log names the
 * kind, the code and the number of an alert that opens, the kind of one that closes.
 */
@Injectable()
export class SystemWatch {
  readonly #streaks = new Streaks();
  readonly #pinged = new Map<MonitorSlug, { at: number; body: string; failing: boolean }>();

  constructor(
    private readonly store: SystemAlertsStore,
    private readonly readings: SystemReadings,
    private readonly pinger: MonitorPinger,
    @InjectPinoLogger(SystemWatch.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<WatchOutcome> {
    const open = new Set((await this.store.openAlerts()).map((alert) => alert.kind));
    const verdicts = evaluate(await this.readings.read(now), open, now);
    let opened = 0;
    let resolved = 0;
    for (const [kind, finding] of verdicts) {
      const step = this.#streaks.step(kind, finding !== null, open.has(kind));
      if (step === 'open' && finding !== null) {
        if (await this.store.open(kind, finding, now)) {
          opened += 1;
          this.logger.warn(
            { kind, code: alertCode(finding.code), value: finding.value },
            'system alert opened',
          );
        }
        open.add(kind);
      } else if (step === 'seen' && finding !== null) {
        await this.store.seen(kind, finding, now);
      } else if (step === 'resolve') {
        if (await this.store.resolve(kind, now)) {
          resolved += 1;
          this.logger.info({ kind }, 'system alert resolved');
        }
        open.delete(kind);
      }
    }
    await this.#ping(now);
    return {
      open: open.size,
      opened,
      resolved,
      unread: WATCHED_KINDS.filter((kind) => !verdicts.has(kind)).length,
    };
  }

  /** The heartbeat, and each area of the worker that changed or was not pinged for a while. */
  async #ping(now: Date): Promise<void> {
    if (!this.pinger.enabled) return;
    const alerts = await this.store.openAlerts();
    const pings: Promise<unknown>[] = [
      this.pinger.ping('amin-heartbeat', false, `open ${alerts.length}`),
    ];
    for (const slug of WORKER_AREAS) {
      const mine = alerts.filter((alert) => AREA_OF[alert.kind] === slug);
      const failing = mine.length > 0;
      const body = pingBody(mine);
      const last = this.#pinged.get(slug);
      if (
        last !== undefined &&
        last.failing === failing &&
        last.body === body &&
        now.getTime() - last.at < AREA_PING_EVERY_MS
      ) {
        continue;
      }
      pings.push(
        this.pinger.ping(slug, failing, body).then((taken) => {
          if (taken) this.#pinged.set(slug, { at: now.getTime(), body, failing });
        }),
      );
    }
    await Promise.all(pings);
  }
}
```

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

edit('apps/api/src/queue/queues.ts', [
    (
        """/**
 * Every queue the application uses, created by the migration step""",
        """/**
 * `system.watch` (stage 6, part 2): the alerts of the platform, once a minute — the rules of the
 * map of stage 6 (section 3б) over counts of the database, the disk, the status of the backups and
 * the panel from outside — and the pings of the external monitor. One waits or runs at a time
 * (`exclusive`, SYSTEM_WATCH_KEY); no retry — the next minute is the retry; a minute at most (the
 * reads take milliseconds, the requests out 10 s at most each, side by side).
 */
export const SYSTEM_WATCH_QUEUE = 'system.watch';
export const SYSTEM_WATCH_CRON = '* * * * *';
/** The `singletonKey` of every job of the queue. */
export const SYSTEM_WATCH_KEY = 'system';
export const systemWatchQueue = defineQueue<Record<string, never>>(SYSTEM_WATCH_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
});

/**
 * Every queue the application uses, created by the migration step""",
    ),
    (
        """  aiReplyQueue,
];""",
        """  aiReplyQueue,
  systemWatchQueue,
];""",
    ),
    (
        """  { queue: CHANNEL_WATCHDOG_QUEUE, cron: CHANNEL_WATCHDOG_CRON, key: CHANNEL_JOB_KEY },
];""",
        """  { queue: CHANNEL_WATCHDOG_QUEUE, cron: CHANNEL_WATCHDOG_CRON, key: CHANNEL_JOB_KEY },
  { queue: SYSTEM_WATCH_QUEUE, cron: SYSTEM_WATCH_CRON, key: SYSTEM_WATCH_KEY },
];""",
    ),
])
edit('apps/api/src/channels/channels-worker.module.ts', [(
    """        ConversationRefresher,
        FILE_STORAGE,
""",
    """        ConversationRefresher,
        FILE_STORAGE,
        // The alerts of the platform count the lost messages too (stage 6, part 2).
        LostMessages,
""",
)])
print('queues and channels updated')
PY
```

Expected: `queues and channels updated`.

Замените содержимое `apps/api/src/worker/worker.module.ts` целиком на:

```ts
import { type DynamicModule, Module } from '@nestjs/common';
import type { DestinationStream } from 'pino';
import { AiReplies } from '../ai/ai-replies.js';
import { AiTurnModule } from '../ai/ai-turn.module.js';
import { AiTurns } from '../ai/ai-turns.js';
import { AiModule } from '../ai/ai.module.js';
import type { ModelClient } from '../ai/model-client.js';
import { CatalogJobs } from '../catalog/catalog-jobs.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ChannelEventProcessor } from '../channels/channel-event-processor.js';
import type { ChannelGateway } from '../channels/channel-gateway.js';
import { ChannelsWorkerModule } from '../channels/channels-worker.module.js';
import { MediaFetcher } from '../channels/media-fetcher.js';
import { MessageSender } from '../channels/message-sender.js';
import { ConversationRefresher } from '../channels/whatsapp/conversation-refresh.js';
import { WhatsAppContactsSync } from '../channels/whatsapp/whatsapp-contacts-sync.js';
import { WhatsAppReconciler } from '../channels/whatsapp/whatsapp-reconcile.js';
import { WhatsAppWatchdog } from '../channels/whatsapp/whatsapp-watchdog.js';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG, ConfigModule } from '../config/config.module.js';
import { ConversationsModule } from '../conversations/conversations.module.js';
import { DatabaseModule } from '../db/database.module.js';
import { loggerModule } from '../logging/logger.js';
import { OpenAiSpeechToText } from '../media/openai-speech-to-text.js';
import { PhotoDescriber } from '../media/photo-describer.js';
import { NoKeySpeechToText, SPEECH_TO_TEXT, type SpeechToText } from '../media/speech-to-text.js';
import { VoiceTranscriber } from '../media/voice-transcriber.js';
import { QUEUE_POLL_SECONDS } from '../queue/pg-boss.js';
import { QueueModule } from '../queue/queue.module.js';
import {
  aiReplyQueue,
  catalogSyncAllQueue,
  catalogSyncQueue,
  channelReconcileQueue,
  channelWatchdogQueue,
  cleanupQueue,
  conversationRefreshQueue,
  mediaDescribeQueue,
  mediaFetchQueue,
  mediaTranscribeQueue,
  messageSendQueue,
  systemWatchQueue,
  webhookProcessQueue,
  whatsappContactsQueue,
} from '../queue/queues.js';
import { SettingsModule } from '../settings/settings.module.js';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { MonitorPinger } from '../system/monitor-pinger.js';
import { SystemAlertsStore } from '../system/system-alerts-store.js';
import { SystemReadings } from '../system/system-readings.js';
import { SystemWatch } from '../system/system-watch.js';
import {
  SYSTEM_WATCH_OPTIONS,
  type SystemWatchOptions,
  systemWatchOptions,
} from '../system/system-watch-options.js';
import { CleanupService } from './cleanup.service.js';
import { HeartbeatService } from './heartbeat.service.js';
import {
  isLastAttempt,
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
  /** The channels' gateways instead of WAHA's (none while it is not configured): tests' own. */
  channelGateways?: readonly ChannelGateway[];
  /** The model instead of OpenAI's: tests' own (ScriptedModelClient). */
  modelClient?: ModelClient;
  /** The recognition of speech instead of OpenAI's: tests' own (ScriptedSpeechToText). */
  speechToText?: SpeechToText;
  /** What the alerts of the platform watch, over the configuration's: tests' own addresses. */
  systemWatch?: Partial<SystemWatchOptions>;
}

/** The services behind the channels' jobs and the AI's. */
interface ChannelWork {
  events: ChannelEventProcessor;
  media: MediaFetcher;
  sender: MessageSender;
  contacts: WhatsAppContactsSync;
  watchdog: WhatsAppWatchdog;
  reconcile: WhatsAppReconciler;
  refresher: ConversationRefresher;
  replies: AiReplies;
  voice: VoiceTranscriber;
  photos: PhotoDescriber;
}

/** A time a job carries (ISO 8601); undefined for none, or one that is not a time. */
function dateOf(value: string | undefined): Date | undefined {
  if (value === undefined) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** The handlers every worker runs. Later parts add theirs here. */
function appJobHandlers(
  cleanup: CleanupService,
  catalog: CatalogJobs,
  channels: ChannelWork,
  system: SystemWatch,
): JobHandler[] {
  return [
    jobHandler(cleanupQueue, async () => {
      await cleanup.run();
    }),
    jobHandler(catalogSyncQueue, (job) => catalog.runSync(job)),
    jobHandler(catalogSyncAllQueue, async () => {
      await catalog.requestAll();
    }),
    jobHandler(webhookProcessQueue, (job) =>
      channels.events.process(job.data.eventId, isLastAttempt(job)),
    ),
    jobHandler(mediaFetchQueue, (job) => channels.media.fetch(job.data, isLastAttempt(job))),
    // The transcript of a voice message (stage 5, part 4); its outcome (a code) is the job's output.
    jobHandler(mediaTranscribeQueue, (job) =>
      channels.voice.transcribe(job.data.attachmentId, isLastAttempt(job), job.signal),
    ),
    // The description of a photo (stage 5, part 5); its outcome is the job's output too.
    jobHandler(mediaDescribeQueue, (job) =>
      channels.photos.describe(job.data.attachmentId, isLastAttempt(job), job.signal),
    ),
    jobHandler(messageSendQueue, (job) =>
      channels.sender.send(
        job.data.messageId,
        isLastAttempt(job),
        job.data.guard === true,
        dateOf(job.data.typingSince),
      ),
    ),
    jobHandler(whatsappContactsQueue, () => channels.contacts.run()),
    jobHandler(channelWatchdogQueue, () => channels.watchdog.run()),
    jobHandler(channelReconcileQueue, () => channels.reconcile.run()),
    // Its counts are the job's output: the panel reads them (stage 3, part 4c).
    jobHandler(conversationRefreshQueue, (job) =>
      channels.refresher.refresh(job.data, new Date(), job.signal),
    ),
    // The AI's turn (stage 4, part 4); its outcome (a code) is the job's output.
    jobHandler(aiReplyQueue, (job) => channels.replies.reply(job.data.conversationId, job.signal)),
    // The alerts of the platform (stage 6, part 2); the counts of the run are the job's output.
    jobHandler(systemWatchQueue, () => system.run()),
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
        ChannelsWorkerModule.forRoot(options.channelGateways),
        // The AI's turn (stage 4), run by the job ai.reply (part 4).
        AiModule,
        AiTurnModule.forRoot(
          options.modelClient === undefined ? {} : { modelClient: options.modelClient },
        ),
      ],
      providers: [
        HeartbeatService,
        CleanupService,
        AiTurns,
        AiReplies,
        {
          // The recognition of speech (stage 5, part 4): the worker's alone, with the key of OpenAI.
          provide: SPEECH_TO_TEXT,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): SpeechToText =>
            options.speechToText ??
            (config.OPENAI_API_KEY === undefined
              ? new NoKeySpeechToText()
              : new OpenAiSpeechToText({ apiKey: config.OPENAI_API_KEY })),
        },
        VoiceTranscriber,
        // The description of photos (stage 5, part 5): the worker's model, with the key of OpenAI.
        PhotoDescriber,
        {
          // The alerts of the platform (stage 6, part 2): what is watched here, by the configuration.
          provide: SYSTEM_WATCH_OPTIONS,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig): SystemWatchOptions => ({
            ...systemWatchOptions(config),
            ...options.systemWatch,
          }),
        },
        SystemReadings,
        SystemAlertsStore,
        MonitorPinger,
        SystemWatch,
        {
          provide: JOB_HANDLERS,
          inject: [
            CleanupService,
            CatalogJobs,
            ChannelEventProcessor,
            MediaFetcher,
            MessageSender,
            WhatsAppContactsSync,
            WhatsAppWatchdog,
            WhatsAppReconciler,
            ConversationRefresher,
            AiReplies,
            VoiceTranscriber,
            PhotoDescriber,
            SystemWatch,
          ],
          useFactory: (
            cleanup: CleanupService,
            catalog: CatalogJobs,
            events: ChannelEventProcessor,
            media: MediaFetcher,
            sender: MessageSender,
            contacts: WhatsAppContactsSync,
            watchdog: WhatsAppWatchdog,
            reconcile: WhatsAppReconciler,
            refresher: ConversationRefresher,
            replies: AiReplies,
            voice: VoiceTranscriber,
            photos: PhotoDescriber,
            system: SystemWatch,
          ): JobHandler[] => [
            ...appJobHandlers(
              cleanup,
              catalog,
              {
                events,
                media,
                sender,
                contacts,
                watchdog,
                reconcile,
                refresher,
                replies,
                voice,
                photos,
              },
              system,
            ),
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

Run: `pnpm vitest run apps/api/src/queue/system-watch-queue.spec.ts apps/api/src/queue/queues.spec.ts apps/api/test/system-watch.int-spec.ts apps/api/test/system-watch-job.int-spec.ts apps/api/test/worker-release-check.int-spec.ts apps/api/test/queue-schema.int-spec.ts`

Expected: PASS — `Test Files  6 passed (6)`, `Tests  34 passed (34)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3247 passed (3247)`, `Test Files  326 passed (326)`; `prettier`, `eslint` и `pnpm build` — код 0. Отступление прогона: первый полный прогон нашёл `worker-queue.int-spec.ts` — список зарегистрированных очередей (`expected [ …(18) ] to deeply equal [ …(17) ]`) — правка списка и тест расписания `system.watch` с ключом `system` добавлены в скрипт шага 1 (`worker-release-check.int-spec.ts` взят из коммита заново, скрипт повторён); в том же прогоне — известное ложное падение `samo-prices.spec.ts › a large answer`; второй полный прогон — без падений.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/system/system-watch.ts apps/api/src/queue/queues.ts apps/api/src/queue/system-watch-queue.spec.ts apps/api/src/channels/channels-worker.module.ts apps/api/src/worker/worker.module.ts apps/api/test/system-watch.int-spec.ts apps/api/test/system-watch-job.int-spec.ts apps/api/test/worker-release-check.int-spec.ts apps/api/test/worker-queue.int-spec.ts
git commit -m "feat(system): the job system.watch every minute — the rules, the hysteresis, one row per alert, the heartbeat and the areas pinged when a key is set

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Тревоги платформы в админке — `GET /api/alerts` (`system` только `admin`) и полоса над каждой страницей

`GET /api/alerts` отдаёт администратору поле `system` — открытые тревоги платформы (вид, код, число, с какого времени); менеджеру этого поля нет вовсе, как и события `system.alerts` в живых обновлениях. Админка: `SystemAlerts` в общем файле (одна проверка «администратор и есть тревоги»), список и тексты — отдельным файлом, который приходит, только когда тревога открыта (пространство текстов `alertsSystem`, как у базы знаний), — у каждой тревоги заголовок, что делать и с какого времени. Событие `system.alerts` перечитывает оповещения.

**Files:**
- Create: `apps/admin/src/alerts/system-alerts.tsx`, `apps/admin/src/alerts/system-alert-list.tsx`, `apps/admin/src/i18n/ru-alerts-system.ts`
- Modify: `apps/api/src/channels/alerts.controller.ts` (замена целиком), `apps/api/src/channels/channels-web.module.ts`, `apps/admin/src/i18n/i18n.ts`, `apps/admin/src/layout/app-layout.tsx`, `apps/admin/src/realtime/use-realtime.ts` (правка скриптом)
- Test: `apps/api/test/system-alerts-api.int-spec.ts`, `apps/admin/src/alerts/system-alerts.spec.tsx`

**Interfaces:**
- Consumes: `SystemAlertsStore.list()`, `AlertsResponse.system`, `useAlerts`, `ALERTS_KEY`.
- Produces: `SystemAlerts` (полоса), `alertsSystem` (тексты), `ALERTS_SYSTEM_NS`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/system-alerts-api.int-spec.ts`:

```ts
import type { AddressInfo } from 'node:net';
import { AlertsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { channelWatch, systemAlerts } from '../src/db/schema.js';
import { RealtimeServer } from '../src/realtime/realtime-server.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const OPENED = new Date('2026-10-17T08:00:00.000Z');
const SEEN = new Date('2026-10-17T08:05:00.000Z');

/**
 * The alerts of the platform in `GET /api/alerts` and in the live updates (stage 6, part 2): an
 * administrator's only. The table is this file's alone in the database of the run (system.watch of
 * other files' workers is cleared before each test).
 */
describe('the alerts of the platform for the panel', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let base: string;
  let origin: string;
  const open: WebSocket[] = [];

  const alerts = async (who: SignedInManager) => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/alerts',
      headers: { cookie: who.cookie },
    });
    expect(res.statusCode).toBe(200);
    return {
      raw: res.json<Record<string, unknown>>(),
      parsed: AlertsResponseSchema.parse(res.json()),
    };
  };
  /** A connection of the live updates of `who`, counted by the server, and what it receives. */
  const listen = async (who: SignedInManager) => {
    const before = app.get(RealtimeServer).size;
    const received: unknown[] = [];
    const socket = new WebSocket(`${base}/api/events`, { headers: { cookie: who.cookie, origin } });
    open.push(socket);
    socket.on('message', (data) => received.push(JSON.parse((data as Buffer).toString('utf8'))));
    await new Promise((resolve, reject) => {
      socket.on('open', resolve);
      socket.on('error', reject);
    });
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(before + 1));
    return received;
  };

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `ws://127.0.0.1:${port}`;
    origin = `http://127.0.0.1:${port}`;
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
    await db.delete(systemAlerts);
    // What a worker of another file recorded is not this file's (the last test writes its own).
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    for (const socket of open.splice(0)) socket.terminate();
    await vi.waitFor(() => expect(app.get(RealtimeServer).size).toBe(0));
    await db.delete(systemAlerts);
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives an administrator the open alerts of the platform, the oldest first, and not the closed ones', async () => {
    await db.insert(systemAlerts).values([
      { kind: 'disk_low', value: 12, openedAt: OPENED, lastSeenAt: SEEN },
      { kind: 'queue_stuck', code: 'ai.reply', value: 3, openedAt: SEEN, lastSeenAt: SEEN },
      {
        kind: 'public_down',
        code: 'http_502',
        status: 'resolved',
        openedAt: OPENED,
        lastSeenAt: OPENED,
        resolvedAt: SEEN,
      },
    ]);

    expect((await alerts(admin)).parsed.system).toEqual([
      {
        kind: 'disk_low',
        code: null,
        value: 12,
        since: OPENED.toISOString(),
        lastSeen: SEEN.toISOString(),
      },
      {
        kind: 'queue_stuck',
        code: 'ai.reply',
        value: 3,
        since: SEEN.toISOString(),
        lastSeen: SEEN.toISOString(),
      },
    ]);
  });

  it('gives a manager no alert of the platform at all, and the alerts of the channels as before', async () => {
    await db.insert(systemAlerts).values({ kind: 'openai_key', code: 'unauthorized' });

    const { raw, parsed } = await alerts(manager);
    expect(Object.keys(raw).sort()).toEqual(['alerts', 'heldMessages']);
    expect(parsed).toEqual({ alerts: [], heldMessages: 0 });
    expect((await alerts(admin)).parsed.system?.map((alert) => alert.kind)).toEqual(['openai_key']);
  });

  it('tells the panels of the administrators that the alerts changed, and not the managers', async () => {
    const forAdmin = await listen(admin);
    const forManager = await listen(manager);

    await db.insert(systemAlerts).values({ kind: 'dead_letter', value: 1 });

    await db.update(systemAlerts).set({ status: 'resolved', resolvedAt: SEEN });
    await vi.waitFor(() =>
      expect(
        forAdmin.filter((event) => JSON.stringify(event) === '{"type":"system.alerts"}'),
      ).toHaveLength(2),
    );
    // An event of everyone after them: the manager's connection hears it, and nothing before it.
    await db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: SEEN,
      checkedAt: SEEN,
    });
    try {
      await vi.waitFor(() =>
        expect(forManager).toContainEqual({ type: 'channel.status', channel: 'whatsapp' }),
      );
    } finally {
      await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    }
    expect(forManager).toEqual([{ type: 'channel.status', channel: 'whatsapp' }]);
  });
});
```

Создайте `apps/admin/src/alerts/system-alerts.spec.tsx`:

```tsx
import type { AlertsResponse } from '@amin/contracts';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const SINCE = '2026-10-17T08:00:00.000Z';
const SYSTEM: NonNullable<AlertsResponse['system']> = [
  { kind: 'disk_low', code: null, value: 12, since: SINCE, lastSeen: SINCE },
  { kind: 'queue_stuck', code: 'ai.reply', value: 3, since: SINCE, lastSeen: SINCE },
];

function signedIn(manager: typeof MANAGER | typeof STAFF, alerts: AlertsResponse): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', { status: 200, body: alerts });
  return api;
}

/** The alerts of the platform above every page (stage 6, part 2): an administrator's. */
describe('the alerts of the platform', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells an administrator what is wrong, what to do, and since when', async () => {
    signedIn(MANAGER, { alerts: [], heldMessages: 0, system: SYSTEM });
    renderApp('/');

    expect(await screen.findByText('Диск почти заполнен')).toBeInTheDocument();
    expect(screen.getByText(/Свободно 12 %/)).toBeInTheDocument();
    expect(screen.getByText('Очередь задач стоит')).toBeInTheDocument();
    expect(screen.getByText(`Открыта ${formatDateTime(SINCE)}`)).toBeInTheDocument();
    expect(screen.getByText(`Открыта ${formatDateTime(SINCE)} · код ai.reply`)).toBeInTheDocument();
  });

  it('shows a manager none of them, even if they came', async () => {
    const api = signedIn(STAFF, { alerts: [], heldMessages: 0, system: SYSTEM });
    renderApp('/');

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),
    );
    expect(await screen.findAllByText(/Анна/)).not.toHaveLength(0);
    expect(screen.queryByText('Диск почти заполнен')).not.toBeInTheDocument();
  });

  it('shows nothing while none is open', async () => {
    const api = signedIn(MANAGER, { alerts: [], heldMessages: 0, system: [] });
    renderApp('/');

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === 'GET /api/alerts')).toBe(true),
    );
    expect(screen.queryByText('Диск почти заполнен')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/system-alerts-api.int-spec.ts apps/admin/src/alerts/system-alerts.spec.tsx`

Expected: FAIL — три из шести: `system-alerts-api.int-spec.ts` — администратору нет `system` (`expected undefined to deeply equal [ { kind: 'disk_low', …(4) }, …(1) ]`, `expected undefined to deeply equal [ 'openai_key' ]`); `system-alerts.spec.tsx` — `Unable to find an element with the text: Диск почти заполнен`. Проходят и до кода: событие `system.alerts` только администраторам (триггер и получатели — задача 1) и два теста «ничего не показать». `Test Files  2 failed (2)`, `Tests  3 failed | 3 passed (6)`.

- [ ] **Step 3: API и полоса тревог**

Замените содержимое `apps/api/src/channels/alerts.controller.ts` целиком на:

```ts
import type { AlertsResponse } from '@amin/contracts';
import { Controller, Get } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth } from '../auth/auth.decorators.js';
import { SystemAlertsStore } from '../system/system-alerts-store.js';
import { ChannelAlerts } from './channel-alerts.js';

/**
 * `GET /api/alerts`: the alerts of the channels for every signed-in manager (spec, section 8: when
 * WhatsApp does not work, everyone answering customers must know to answer from the phone); and,
 * for an administrator only, the open alerts of the platform (`system`, stage 6, part 2: what
 * system.watch found — a manager's answer has no such field).
 */
@Controller('alerts')
export class AlertsController {
  constructor(
    private readonly alerts: ChannelAlerts,
    private readonly system: SystemAlertsStore,
  ) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext): Promise<AlertsResponse> {
    const channels = await this.alerts.list();
    if (auth.manager.role !== 'admin') return channels;
    return { ...channels, system: await this.system.list() };
  }
}
```

Создайте `apps/admin/src/i18n/ru-alerts-system.ts`:

```ts
/**
 * The texts of the alerts of the platform (stage 6, part 2): an i18n namespace of its own,
 * `alertsSystem`, added by the list of the alerts when it first shows (alerts/system-alert-list.tsx),
 * so these texts come with its file, not with the main one. By the kind of the alert
 * (SYSTEM_ALERT_KINDS, @amin/contracts): what happened, and what to do.
 */
export const alertsSystem = {
  since: 'Открыта {{date}}',
  sinceWithCode: 'Открыта {{date}} · код {{code}}',
  titles: {
    whatsapp_down: 'WhatsApp не работает',
    whatsapp_unpaired: 'Номер WhatsApp отвязан',
    whatsapp_restricted: 'WhatsApp ограничил номер',
    openai_quota: 'OpenAI: закончились деньги или предел проекта',
    openai_key: 'OpenAI не принимает ключ',
    ai_budget: 'AI: дневной предел расхода исчерпан',
    ai_failing: 'Ходы AI не удаются',
    supplier_auth: 'Поставщик отказал в доступе',
    catalog_stale: 'Каталог поставщика устарел',
    queue_stuck: 'Очередь задач стоит',
    dead_letter: 'Задачи не выполнились',
    delivery_failed: 'Сообщения клиентам не уходят',
    lost_messages: 'Есть потерянные сообщения',
    disk_low: 'Диск почти заполнен',
    backup_stale: 'Нет свежей резервной копии',
    backup_check_stale: 'Восстановление из копии не проверено',
    public_down: 'Админка не открывается из интернета',
    probe: 'Проверка тревог',
  },
  actions: {
    whatsapp_down:
      'Шлюз или сессия WhatsApp не работают дольше 5 минут. Сторож перезапускает сессию сам; если не помогло — раздел «Каналы». Менеджеры отвечают с телефона.',
    whatsapp_unpaired:
      'Нужен новый QR-код: «Каналы» → «Подключить», отсканировать телефоном номера.',
    whatsapp_restricted:
      'Ответы новым контактам ждут снятия ограничения. Если повторяется — вдвое уменьшите число отправок в минуту в «Настройки» → «WhatsApp».',
    openai_quota:
      'AI не отвечает, диалоги ждут менеджеров. Пополните счёт или поднимите предел проекта в OpenAI.',
    openai_key:
      'AI не отвечает, диалоги ждут менеджеров. Проверьте ключ OPENAI_API_KEY на сервере: не отозван ли он в OpenAI.',
    ai_budget:
      'AI молчит до полуночи по Бишкеку, диалоги ждут менеджеров. Предел — «Настройки» → «AI».',
    ai_failing: 'Ходы AI подряд заканчиваются сбоем: раздел «Ошибки», вкладка «AI».',
    supplier_auth:
      'Поставщик не принимает токен или адрес сервера: раздел «Ошибки», затем напишите поставщику.',
    catalog_stale:
      'Ночная синхронизация каталога не проходит двое суток: раздел «Поставщики» и «Ошибки».',
    queue_stuck: 'Задачи ждут дольше 5 минут: worker остановлен или перегружен. Проверьте сервер.',
    dead_letter: 'Задачи исчерпали повторы: раздел «Ошибки».',
    delivery_failed: 'Исходящие не доставлены: раздел «Ошибки» и «Каналы».',
    lost_messages:
      'Сообщения клиентов не попали в диалоги: «Каналы» — сколько потеряно; «Обновить» в диалоге.',
    disk_low: 'Свободно {{value}} %. Освободите место на сервере или увеличьте диск.',
    backup_stale: 'Ночная копия не сделана или не удалась. Журнал — backups/backup.log на сервере.',
    backup_check_stale:
      'Еженедельная проверка восстановления не прошла. Журнал — backups/check.log на сервере.',
    public_down: 'Сайт админки не отвечает из интернета. Проверьте сервер и Caddy.',
    probe: 'Проверка пути тревог до владельца (alert-probe): закроется сама.',
  },
};
```

Создайте `apps/admin/src/alerts/system-alert-list.tsx`:

```tsx
import type { SystemAlert } from '@amin/contracts';
import { Alert, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../format.js';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { alertsSystem } from '../i18n/ru-alerts-system.js';

/** The i18n namespace of the alerts of the platform: its texts come with this file. */
export const ALERTS_SYSTEM_NS = 'alertsSystem';

/** What stops the answers to customers or loses data: red; the rest orange. */
const RED: ReadonlySet<SystemAlert['kind']> = new Set([
  'whatsapp_down',
  'whatsapp_unpaired',
  'openai_quota',
  'openai_key',
  'queue_stuck',
  'disk_low',
  'backup_stale',
  'public_down',
]);

/** The texts of the alerts of the platform, added to the panel's i18next when first shown. */
function useSystemAlertsTranslation() {
  const { i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, ALERTS_SYSTEM_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, ALERTS_SYSTEM_NS, alertsSystem);
  }
  return useTranslation(ALERTS_SYSTEM_NS);
}

/** The open alerts of the platform: what happened, what to do, since when (stage 6, part 2). */
export default function SystemAlertList({ alerts }: { alerts: readonly SystemAlert[] }) {
  const { t } = useSystemAlertsTranslation();
  return (
    <Stack gap="xs" mb="md">
      {alerts.map((alert) => (
        <Alert
          key={alert.kind}
          color={RED.has(alert.kind) ? 'red' : 'orange'}
          title={t(`titles.${alert.kind}`)}
        >
          <Text size="sm">{t(`actions.${alert.kind}`, { value: alert.value ?? 0 })}</Text>
          <Text size="xs" c="dimmed">
            {alert.code === null
              ? t('since', { date: formatDateTime(alert.since) })
              : t('sinceWithCode', { date: formatDateTime(alert.since), code: alert.code })}
          </Text>
        </Alert>
      ))}
    </Stack>
  );
}
```

Создайте `apps/admin/src/alerts/system-alerts.tsx`:

```tsx
import { lazy, Suspense } from 'react';
import { useCurrentManager } from '../auth/session.js';
import { useAlerts } from './use-alerts.js';

/** The list and its texts: a file of its own, fetched only when an alert of the platform is open. */
const SystemAlertList = lazy(() => import('./system-alert-list.js'));

/**
 * The alerts of the platform above every page (stage 6, part 2): an administrator's only, from the
 * answer the alerts of the channels come in (`GET /api/alerts`, its `system`). Nothing while none
 * is open, or while they cannot be read; nothing for a manager, whatever came.
 */
export function SystemAlerts() {
  const me = useCurrentManager();
  const alerts = useAlerts(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );
  const system = alerts.data?.system ?? [];
  if (me.data?.role !== 'admin' || system.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <SystemAlertList alerts={system} />
    </Suspense>
  );
}
```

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

edit('apps/api/src/channels/channels-web.module.ts', [
    (
        """import { ChannelAlerts } from './channel-alerts.js';
""",
        """import { SystemAlertsStore } from '../system/system-alerts-store.js';
import { ChannelAlerts } from './channel-alerts.js';
""",
    ),
    (
        """  providers: [
    ChannelAlerts,
""",
        """  providers: [
    ChannelAlerts,
    // The open alerts of the platform for an administrator (stage 6, part 2).
    SystemAlertsStore,
""",
    ),
])
edit('apps/admin/src/i18n/i18n.ts', [
    (
        """import type { knowledge } from './ru-knowledge.js';
""",
        """import type { alertsSystem } from './ru-alerts-system.js';
import type { knowledge } from './ru-knowledge.js';
""",
    ),
    (
        """    resources: { translation: typeof ru; knowledge: typeof knowledge };""",
        """    resources: {
      translation: typeof ru;
      knowledge: typeof knowledge;
      /** The alerts of the platform (stage 6, part 2): added by their list (alerts/system-alert-list.tsx). */
      alertsSystem: typeof alertsSystem;
    };""",
    ),
])
edit('apps/admin/src/layout/app-layout.tsx', [
    (
        """import { ChannelAlerts } from '../alerts/channel-alerts.js';
""",
        """import { ChannelAlerts } from '../alerts/channel-alerts.js';
import { SystemAlerts } from '../alerts/system-alerts.js';
""",
    ),
    (
        """        <ChannelAlerts />
        <AiAlerts />
""",
        """        <ChannelAlerts />
        <SystemAlerts />
        <AiAlerts />
""",
    ),
])
edit('apps/admin/src/realtime/use-realtime.ts', [(
    """    case 'channel.status':
      add(ALERTS_KEY);
      return;
""",
    """    // The alerts of the platform come in the same answer (stage 6, part 2; administrators only).
    case 'channel.status':
    case 'system.alerts':
      add(ALERTS_KEY);
      return;
""",
)])
print('the panel updated')
PY
```

Expected: `the panel updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/system-alerts-api.int-spec.ts apps/api/test/alerts-api.int-spec.ts apps/api/test/realtime.int-spec.ts apps/admin/src/alerts/system-alerts.spec.tsx apps/admin/src/alerts/channel-alerts.spec.tsx apps/admin/src/realtime/realtime.spec.tsx`

Expected: PASS — `Test Files  6 passed (6)`, `Tests  41 passed (41)`.

- [ ] **Step 5: Прогнать все проверки, сборку и проверку в браузере**

Run: `pnpm check && pnpm build && bash scripts/e2e-smoke.sh`

Expected: код 0; `Tests  3253 passed (3253)`, `Test Files  328 passed (328)`; `prettier`, `eslint` и `pnpm build` — код 0; `e2e-smoke.sh` — `migrate: "applied":37`, `e2e exit: 0 4 passed`, `error lines: 0`. Основной файл админки: 131 301 → 131 488 байт gzip (+187 Б); список тревог и тексты — отдельный файл `system-alert-list-*.js`. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно прошёл (`Tests  59 passed (59)`). Отступление прогона: `eslint` (`no-fallthrough`) — комментарий между `case 'channel.status':` и `case 'system.alerts':` считался телом первого; комментарий поставлен над обоими, файлы правки скриптом взяты из коммита заново и скрипт шага 3 повторён.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/channels/alerts.controller.ts apps/api/src/channels/channels-web.module.ts apps/api/test/system-alerts-api.int-spec.ts apps/admin/src/alerts/system-alerts.tsx apps/admin/src/alerts/system-alert-list.tsx apps/admin/src/alerts/system-alerts.spec.tsx apps/admin/src/i18n/ru-alerts-system.ts apps/admin/src/i18n/i18n.ts apps/admin/src/layout/app-layout.tsx apps/admin/src/realtime/use-realtime.ts
git commit -m "feat(admin): the alerts of the platform above every page for an administrator, with what to do; GET /api/alerts gives them to admin only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: `alert-probe`, проверки Healthchecks.io и выкладка — `status/`, `DOMAIN` и `MONITOR_PING_KEY` у worker

`node dist/alert-probe.js` (в контейнере worker): открывает тревогу `probe`, пингует `amin-heartbeat/fail` (тело `probe`), через 5 секунд закрывает её и пингует `amin-heartbeat`; печатает только «да/нет» и `monitor: yes / no_key / failed`. `deploy/monitor-setup.sh` один раз создаёт или обновляет 9 проверок по `MONITOR_API_KEY` (ключ — заголовком через стандартный ввод curl). Выкладка: `backup-lib.sh` пишет копию итога копий в `status/backups.json` (каталог 755); `compose.yaml` монтирует `./status` в worker только для чтения и даёт ему `DOMAIN`, `MONITOR_PING_KEY`, `BACKUP_STATUS_FILE`; `deploy.sh` создаёт `status/` до запуска стека, заполняет его из `backups/status.json`, передаёт `DOMAIN` и `MONITOR_PING_KEY` пробному worker по имени и берёт `monitor-setup.sh` в выкладку; workflow его загружает.

**Files:**
- Create: `apps/api/src/system/alert-probe.ts`, `apps/api/src/alert-probe.ts`, `deploy/monitor-setup.sh`
- Modify: `deploy/test/fakes/curl` (замена целиком); `deploy/backup-lib.sh`, `deploy/compose.yaml`, `deploy/deploy.sh`, `deploy/env.example`, `.github/workflows/deploy.yml`, `.gitignore`, `Dockerfile` (комментарий со списком ролей — после проверки), `deploy/test/server.ts`, `deploy/test/release-files.spec.ts`, `deploy/test/backup.spec.ts` (правка скриптом)
- Test: `apps/api/test/alert-probe.int-spec.ts`, `deploy/test/monitor-setup.spec.ts` (новые); `deploy/test/backup.spec.ts`, `deploy/test/release-files.spec.ts` (правка скриптом)

**Interfaces:**
- Consumes: `SystemAlertsStore`, `MonitorPinger`, `MONITOR_PING_BASE`.
- Produces: `runAlertProbe(store, pinger, pauseMs?)` → `ProbeOutcome` (`opened`, `resolved`, `pinged`); `dist/alert-probe.js`; `deploy/monitor-setup.sh`; `status/backups.json`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/alert-probe.int-spec.ts`:

```ts
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { asc } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { systemAlerts } from '../src/db/schema.js';
import { runAlertProbe } from '../src/system/alert-probe.js';
import { MonitorPinger } from '../src/system/monitor-pinger.js';
import { SystemAlertsStore } from '../src/system/system-alerts-store.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const KEY = 'pingkey_0123456789';

/**
 * The probe of the way of the alerts (stage 6, part 2): the alert `probe` opened and closed, and
 * the heartbeat of the fake monitor pinged failing, then well — or nothing without a key.
 */
describe('the alert probe', () => {
  const created: string[] = [];
  const pings: { path: string; body: string }[] = [];
  const logger = { warn: () => undefined } as unknown as PinoLogger;
  let pool: pg.Pool;
  let db: Db;
  let monitor: Server;
  let base: string;

  const pinger = (key: string | undefined) =>
    new MonitorPinger(
      { pingKey: key === undefined ? undefined : new Secret(key), pingBaseUrl: base },
      logger,
    );
  const rows = () =>
    db
      .select({ kind: systemAlerts.kind, status: systemAlerts.status, code: systemAlerts.code })
      .from(systemAlerts)
      .orderBy(asc(systemAlerts.openedAt));

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 2 });
    db = createDb(pool);
    monitor = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => (body += chunk));
      request.on('end', () => {
        pings.push({ path: request.url ?? '', body });
        response.end('OK');
      });
    });
    await new Promise<void>((resolve) => monitor.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(monitor.address() as AddressInfo).port}`;
  });

  beforeEach(async () => {
    await db.delete(systemAlerts);
    pings.length = 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => monitor.close(() => resolve()));
    await pool.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('opens and closes the alert probe, and pings the heartbeat failing, then well', async () => {
    expect(await runAlertProbe(new SystemAlertsStore(db), pinger(KEY), 0)).toEqual({
      opened: true,
      resolved: true,
      pinged: 'yes',
    });

    expect(await rows()).toEqual([{ kind: 'probe', status: 'resolved', code: 'probe' }]);
    expect(pings).toEqual([
      { path: `/${KEY}/amin-heartbeat/fail`, body: 'probe' },
      { path: `/${KEY}/amin-heartbeat`, body: 'probe over' },
    ]);
  });

  it('without a key: the alert alone, nothing sent', async () => {
    expect(await runAlertProbe(new SystemAlertsStore(db), pinger(undefined), 0)).toEqual({
      opened: true,
      resolved: true,
      pinged: 'no_key',
    });
    expect(pings).toEqual([]);
  });

  it('closes a probe a killed run left open', async () => {
    await db.insert(systemAlerts).values({ kind: 'probe', code: 'probe' });

    expect(await runAlertProbe(new SystemAlertsStore(db), pinger(undefined), 0)).toEqual({
      opened: false,
      resolved: true,
      pinged: 'no_key',
    });
    expect(await rows()).toEqual([{ kind: 'probe', status: 'resolved', code: 'probe' }]);
  });

  it('says when the monitor did not take a ping', async () => {
    const outcome = await runAlertProbe(
      new SystemAlertsStore(db),
      new MonitorPinger({ pingKey: new Secret(KEY), pingBaseUrl: 'http://127.0.0.1:9' }, logger),
      0,
    );
    expect(outcome).toEqual({ opened: true, resolved: true, pinged: 'failed' });
  });
});
```

Создайте `deploy/test/monitor-setup.spec.ts`:

```ts
import { afterEach, describe, expect, it } from 'vitest';
import { BASE_ENV, FakeServer } from './server.js';

const API_KEY = 'apikey_0123456789abcdef';

let server: FakeServer;
afterEach(() => server.remove());

/** The bodies curl was given, one per call. */
function bodies(): Record<string, unknown>[] {
  return server
    .seen('curl.calls')
    .split('\n')
    .filter(Boolean)
    .map(
      (call) =>
        JSON.parse(/--data-raw (\{\S*\})/.exec(call)?.[1] ?? '{}') as Record<string, unknown>,
    );
}

/** The checks of the external monitor (stage 6, part 2): made once by hand, with the API key. */
describe('monitor-setup.sh', () => {
  it('asks nothing without the API key', () => {
    server = new FakeServer();
    const result = server.run('monitor-setup.sh');

    expect(result.status).toBe(1);
    expect(result.output).toContain('MONITOR_API_KEY is not set');
    expect(server.seen('curl.calls')).toBe('');
  });

  it('makes or updates the nine checks, the key on the standard input of curl only', () => {
    server = new FakeServer([...BASE_ENV, `MONITOR_API_KEY=${API_KEY}`]);
    server.set('curl.http', '201');
    const result = server.run('monitor-setup.sh');

    expect(result.status).toBe(0);
    expect(result.output.trim().split('\n')).toHaveLength(9);
    expect(result.output).not.toContain(API_KEY);
    expect(server.seen('curl.calls')).not.toContain(API_KEY);
    expect(server.seen('curl.config').split('\n').filter(Boolean)).toEqual(
      Array.from({ length: 9 }, () => `header = "X-Api-Key: ${API_KEY}"`),
    );
    for (const call of server.seen('curl.calls').split('\n').filter(Boolean)) {
      expect(call).toContain('https://healthchecks.io/api/v3/checks/');
    }
    expect(bodies().map((body) => body['slug'])).toEqual([
      'amin-heartbeat',
      'amin-whatsapp',
      'amin-openai',
      'amin-suppliers',
      'amin-queue',
      'amin-disk',
      'amin-public',
      'amin-backup',
      'amin-backup-check',
    ]);
    expect(bodies()[0]).toEqual({
      name: 'amin-heartbeat',
      slug: 'amin-heartbeat',
      timeout: 60,
      grace: 300,
      channels: '*',
      unique: ['name'],
    });
  });

  it('names the checks the monitor refused, and ends with code 1', () => {
    server = new FakeServer([...BASE_ENV, `MONITOR_API_KEY=${API_KEY}`]);
    server.set('curl.http', '401');
    const result = server.run('monitor-setup.sh');

    expect(result.status).toBe(1);
    expect(result.output).toContain('amin-heartbeat: FAILED (HTTP 401)');
    expect(result.output).not.toContain(API_KEY);
  });
});
```

Замените содержимое `deploy/test/fakes/curl` целиком на:

```sh
#!/bin/sh
# curl as the tests need it: the arguments go to $FAKE_DIR/curl.calls, the configuration read from
# the standard input (-K -) to $FAKE_DIR/curl.config; what $FAKE_DIR/curl.http holds (the HTTP
# status of -w '%{http_code}') goes to the standard output.
printf '%s\n' "$*" >>"$FAKE_DIR/curl.calls"
cat >>"$FAKE_DIR/curl.config"
if [ -f "$FAKE_DIR/curl.http" ]; then cat "$FAKE_DIR/curl.http"; fi
```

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

edit('deploy/test/server.ts', [(
    "const SCRIPTS = ['backup-lib.sh', 'backup.sh', 'backup-check.sh'];",
    "const SCRIPTS = ['backup-lib.sh', 'backup.sh', 'backup-check.sh', 'monitor-setup.sh'];",
)])
edit('deploy/test/release-files.spec.ts', [(
    """      'backup-check.sh',
    ]);""",
    """      'backup-check.sh',
      'monitor-setup.sh',
    ]);""",
)])
edit('deploy/test/backup.spec.ts', [(
    """  it('does nothing with BACKUP_TARGET=off, and says so in the status', () => {""",
    """  it('copies the status for the worker into status/: open to its user, replaced by a rename (stage 6, part 2)', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_TARGET=off']);
    expect(server.run('backup.sh').status).toBe(0);

    expect(server.read('status/backups.json')).toBe(server.read('backups/status.json'));
    expect(statSync(join(server.app, 'status')).mode & 0o777).toBe(0o755);
    expect(statSync(join(server.app, 'status/backups.json')).mode & 0o777).toBe(0o644);
    expect(server.has('status/backups.json.new')).toBe(false);
  });

  it('does nothing with BACKUP_TARGET=off, and says so in the status', () => {""",
)])
print('deploy tests updated')
PY
```

Expected: `deploy tests updated`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run apps/api/test/alert-probe.int-spec.ts deploy/test/monitor-setup.spec.ts deploy/test/backup.spec.ts deploy/test/release-files.spec.ts`

Expected: FAIL — 22 из 25: `alert-probe.int-spec.ts` не загружается (`Error: Cannot find module '../src/system/alert-probe.js'`); `monitor-setup.spec.ts` и весь `backup.spec.ts` — `ENOENT: no such file or directory, copyfile '…/deploy/monitor-setup.sh'` (подделка сервера копирует и его); `release-files.spec.ts` — `expected [ 'compose.yaml', …(5) ] to deeply equal [ 'compose.yaml', …(6) ]`. `Test Files  4 failed (4)`, `Tests  22 failed | 3 passed (25)`.

- [ ] **Step 3: Проба, проверки сторожа и выкладка**

Создайте `apps/api/src/system/alert-probe.ts`:

```ts
import { setTimeout as sleep } from 'node:timers/promises';
import type { MonitorPinger } from './monitor-pinger.js';
import type { SystemAlertsStore } from './system-alerts-store.js';

/** Between the opening and the closing: the monitor tells the owner of both. */
export const PROBE_PAUSE_MS = 5_000;

/** What the probe did: the alert opened (false — one was left open), closed, and the pings. */
export interface ProbeOutcome {
  opened: boolean;
  resolved: boolean;
  pinged: 'yes' | 'no_key' | 'failed';
}

/**
 * The check of the way of the alerts (stage 6, part 2; `node dist/alert-probe.js` after a
 * deploy): opens the alert `probe` — the panels of the administrators show it — and pings the
 * heartbeat of the external monitor failing (`probe`), then closes it and pings the heartbeat
 * well. The owner gets "down" and "up" by mail or Telegram; nothing is broken meanwhile.
 */
export async function runAlertProbe(
  store: SystemAlertsStore,
  pinger: MonitorPinger,
  pauseMs = PROBE_PAUSE_MS,
): Promise<ProbeOutcome> {
  const opened = await store.open('probe', { code: 'probe', value: null }, new Date());
  let pinged: ProbeOutcome['pinged'] = pinger.enabled ? 'yes' : 'no_key';
  if (pinger.enabled && !(await pinger.ping('amin-heartbeat', true, 'probe'))) pinged = 'failed';
  await sleep(pauseMs);
  const resolved = await store.resolve('probe', new Date());
  if (pinger.enabled && !(await pinger.ping('amin-heartbeat', false, 'probe over'))) {
    pinged = 'failed';
  }
  return { opened, resolved, pinged };
}
```

Создайте `apps/api/src/alert-probe.ts`:

```ts
import type { PinoLogger } from 'nestjs-pino';
import { loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import { createStandaloneLogger } from './logging/logger.js';
import { runAlertProbe } from './system/alert-probe.js';
import { MonitorPinger } from './system/monitor-pinger.js';
import { SystemAlertsStore } from './system/system-alerts-store.js';
import { MONITOR_PING_BASE } from './system/system-watch-options.js';

// The check of the way of the alerts (stage 6, part 2), in the worker's container:
// `docker compose exec -T worker node dist/alert-probe.js`. Opens and closes the alert `probe` and
// pings the heartbeat of the external monitor failing, then well (when MONITOR_PING_KEY is set).
// Prints yes/no and the outcome of the pings only. Exit code 1: the alert did not close, or the
// monitor did not take a ping.
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'alert-probe');
// Its own small pool, like the migrator: the command runs outside the application.
const pool = createPool(config, 'amin-alert-probe', () => undefined);
const yes = (value: boolean) => (value ? 'yes' : 'no');
try {
  const outcome = await runAlertProbe(
    new SystemAlertsStore(createDb(pool)),
    new MonitorPinger(
      { pingKey: config.MONITOR_PING_KEY, pingBaseUrl: MONITOR_PING_BASE },
      logger as unknown as PinoLogger,
    ),
  );
  process.stdout.write(
    `probe opened: ${yes(outcome.opened)}\nprobe resolved: ${yes(outcome.resolved)}\nmonitor: ${outcome.pinged}\n`,
  );
  if (!outcome.resolved || outcome.pinged === 'failed') process.exitCode = 1;
} catch (error) {
  logger.error({ err: error }, 'the alert probe failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
```

Создайте `deploy/monitor-setup.sh`:

```bash
#!/usr/bin/env bash
# Makes or updates the checks of the external monitor (Healthchecks.io; stage 6, part 2), once by
# hand, after the owner put the project's API key into /opt/amin/.env (MONITOR_API_KEY):
#   cd /opt/amin && bash monitor-setup.sh
# Nine checks by their slug — what pings each and how long it may stay silent (period and grace, in
# seconds) before Healthchecks.io tells the owner by every integration of the project (mail,
# Telegram: channels "*"). A check that exists is updated (unique: its name). The key goes to curl
# on its standard input (-K -), never on a command line; the output is the slugs and HTTP codes.
set -euo pipefail
cd "$(dirname "$0")"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi
API=https://healthchecks.io/api/v3
if [ -z "${MONITOR_API_KEY:-}" ]; then
  echo "monitor-setup: MONITOR_API_KEY is not set in .env" >&2
  exit 1
fi
if ! [[ $MONITOR_API_KEY =~ ^[A-Za-z0-9_-]{8,64}$ ]]; then
  echo "monitor-setup: MONITOR_API_KEY is not an API key (letters, digits, - and _)" >&2
  exit 1
fi

# slug, period, grace. The worker pings amin-heartbeat every minute and each area of its alerts at
# least every 10 minutes (at once when it changes); the backups ping theirs after each run (every
# night; the restore check every Sunday).
CHECKS='amin-heartbeat 60 300
amin-whatsapp 86400 3600
amin-openai 86400 3600
amin-suppliers 86400 3600
amin-queue 86400 3600
amin-disk 86400 3600
amin-public 86400 3600
amin-backup 86400 7200
amin-backup-check 604800 14400'

failed=0
while read -r slug timeout grace; do
  body=$(printf '{"name":"%s","slug":"%s","timeout":%s,"grace":%s,"channels":"*","unique":["name"]}' \
    "$slug" "$slug" "$timeout" "$grace")
  code=$(printf 'header = "X-Api-Key: %s"\n' "$MONITOR_API_KEY" |
    curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -X POST \
      -H 'Content-Type: application/json' --data-raw "$body" -K - "$API/checks/" 2>/dev/null || true)
  case $code in
  200 | 201) echo "$slug: ok (HTTP $code)" ;;
  *)
    echo "$slug: FAILED (HTTP ${code:-none})"
    failed=1
    ;;
  esac
done <<<"$CHECKS"
exit "$failed"
```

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

edit('deploy/backup-lib.sh', [(
    """  # Read by the worker (stage 6, part 2) through a read-only mount.
  chmod 644 "$STATUS_FILE.new"
  mv -f "$STATUS_FILE.new" "$STATUS_FILE"
""",
    """  chmod 644 "$STATUS_FILE.new"
  mv -f "$STATUS_FILE.new" "$STATUS_FILE"
  # The worker reads a copy (stage 6, part 2): status/ is mounted into it read-only — a directory,
  # so a rename reaches it, open to its user (755); backups/, with the dumps, stays closed to it.
  mkdir -p status
  chmod 755 status
  cp "$STATUS_FILE" status/backups.json.new
  chmod 644 status/backups.json.new
  mv -f status/backups.json.new status/backups.json
""",
)])
edit('deploy/compose.yaml', [
    (
        """      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
    volumes:
      - media:/var/lib/amin/media
    healthcheck:
""",
        """      OPENAI_API_KEY: ${OPENAI_API_KEY:-}
      # The alerts of the platform (stage 6, part 2): the panel asked from outside at its domain;
      # the ping key of the external monitor (unset: the alerts stay in the admin panel); the
      # status of the backups, in status/ (deploy.sh makes it, backup.sh writes it).
      DOMAIN: ${DOMAIN:-}
      MONITOR_PING_KEY: ${MONITOR_PING_KEY:-}
      BACKUP_STATUS_FILE: /var/lib/amin/status/backups.json
    volumes:
      - media:/var/lib/amin/media
      # A directory, not the file: a file replaced by rename would stay the old one inside.
      - ./status:/var/lib/amin/status:ro
    healthcheck:
""",
    ),
])
edit('deploy/deploy.sh', [
    (
        """RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh backup-lib.sh backup.sh backup-check.sh)""",
        """RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh backup-lib.sh backup.sh backup-check.sh monitor-setup.sh)""",
    ),
    (
        """flock -w 900 7 || refuse "a backup or restore check is still running after 15 minutes"
""",
        """flock -w 900 7 || refuse "a backup or restore check is still running after 15 minutes"
# The status of the backups the worker reads (stage 6, part 2): status/ is mounted into it
# read-only. Made here, before the stack starts — Docker would make a missing one as root, and
# backup.sh could not write it — and filled from backups/status.json until the next backup.
mkdir -p status
chmod 755 status
if [ ! -f status/backups.json ] && [ -f backups/status.json ]; then
  cp backups/status.json status/backups.json.new
  chmod 644 status/backups.json.new
  mv -f status/backups.json.new status/backups.json
fi
""",
    ),
    (
        """  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive -e OPENAI_API_KEY "$NEW_IMAGE" node dist/worker.js >/dev/null""",
        """  -e WORKER_HEARTBEAT_FILE=/tmp/amin-worker-alive -e OPENAI_API_KEY -e DOMAIN -e MONITOR_PING_KEY \\
  "$NEW_IMAGE" node dist/worker.js >/dev/null""",
    ),
])
edit('deploy/env.example', [(
    """# The external monitor (Healthchecks.io): the ping key of the project. The backups ping
# amin-backup and amin-backup-check; unset, nothing is pinged.
# MONITOR_PING_KEY=
""",
    """# The external monitor (Healthchecks.io; README, «Тревоги»): the ping key of the project. The
# backups ping amin-backup and amin-backup-check, the worker amin-heartbeat every minute and the
# areas of its alerts; unset, nothing is pinged and the alerts stay in the admin panel.
# MONITOR_API_KEY — the project's API key, read by monitor-setup.sh alone (the nine checks, once).
# MONITOR_PING_KEY=
# MONITOR_API_KEY=
""",
)])
edit('.github/workflows/deploy.yml', [(
    """deploy/backup-lib.sh deploy/backup.sh deploy/backup-check.sh "$target:/opt/amin/incoming/\"""",
    """deploy/backup-lib.sh deploy/backup.sh deploy/backup-check.sh deploy/monitor-setup.sh "$target:/opt/amin/incoming/\"""",
)])
edit('.gitignore', [(
    """# Local tooling
""",
    """# Local tooling
# The status of the backups the local stack mounts into the worker (deploy/compose.yaml)
deploy/status/
""",
)])
edit('Dockerfile', [(
    """| dist/supplier-probe.js
""",
    """| dist/supplier-probe.js | dist/alert-probe.js
""",
)])
print('deploy files updated')
PY
```

Expected: `deploy files updated`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run apps/api/test/alert-probe.int-spec.ts deploy/test/monitor-setup.spec.ts deploy/test/backup.spec.ts deploy/test/backup-check.spec.ts deploy/test/release-files.spec.ts && docker run --rm --network none -v "$PWD/deploy:/mnt:ro" -w /mnt koalaman/shellcheck:v0.11.0 monitor-setup.sh backup-lib.sh deploy.sh backup.sh backup-check.sh && echo shellcheck-clean` (shellcheck 0.11.0 из образа, как в части 1)

Expected: PASS — `Test Files  5 passed (5)`, `Tests  42 passed (42)`; `shellcheck-clean`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3261 passed (3261)`, `Test Files  330 passed (330)`; `prettier`, `eslint` и `pnpm build` — код 0. Отступление прогона: `shellcheck` на этой машине — образ `koalaman/shellcheck` 0.11.0 (как в части 1), команда шага 4 исправлена; 0 замечаний.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/system/alert-probe.ts apps/api/src/alert-probe.ts apps/api/test/alert-probe.int-spec.ts deploy/monitor-setup.sh deploy/test/monitor-setup.spec.ts deploy/test/fakes/curl deploy/test/server.ts deploy/test/release-files.spec.ts deploy/test/backup.spec.ts deploy/backup-lib.sh deploy/compose.yaml deploy/deploy.sh deploy/env.example .github/workflows/deploy.yml .gitignore Dockerfile
git commit -m "feat(deploy): alert-probe checks the way of the alerts; monitor-setup.sh makes the nine checks of Healthchecks.io; the worker gets DOMAIN, MONITOR_PING_KEY and the status of the backups in status/

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 8: Документы — README («Тревоги»), спецификация (§9, §10, §11, §13 по 3г), карта этапа (строка 2, «Переносы из части 2», «Итоги»), план

**Files:**
- Create: `docs/superpowers/plans/2026-10-16-stage-6/02-alerts.md` (этот план)
- Modify: `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md` (правка скриптом)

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
        """## Секреты
""",
        """## Тревоги

- **Что.** Задача `system.watch` (worker, раз в минуту, `apps/api/src/system/`) проверяет правила раздела 3б карты этапа 6: WhatsApp (`whatsapp_down` — сессия или WAHA не работают 5 минут или сторож канала молчит, `whatsapp_unpaired`, `whatsapp_restricted`), OpenAI (`openai_quota`, `openai_key` — отказ за 10 минут без удачного вызова после него; открытая держится до удачного), `ai_budget`, `ai_failing` (3 сбоя проходов за 15 минут), поставщиков (`supplier_auth` за час, `catalog_stale` — 48 часов), очередь (`queue_stuck` — задание `webhook.process`, `ai.reply`, `message.send`, `media.*` ждёт дольше 5 минут; `dead_letter` за час; `delivery_failed` — 3 за час; `lost_messages` — раз в 10 минут), `disk_low` (том `media`: < 15 % или < 5 ГБ; закрывается при > 20 % и > 6 ГБ), копии (`backup_stale` — нет удачной 26 часов, сбой, копии выключены или итога нет; `backup_check_stale` — 8 дней) и `public_down` (`https://<DOMAIN>/api/health/ready` снаружи, 10 с; при `DOMAIN=localhost` не проверяется). Каждое правило — счётный запрос по индексу с окном времени.
- **Когда открывается.** Тревога открывается, когда правило сработало 2 проверки подряд (`public_down` — 3), и закрывается после 3 чистых подряд (`public_down` — 2); группа, которую не удалось прочитать, счёт не меняет. Таблица `system_alerts` (миграция `0036`): одна открытая запись на вид, закрытые — история; в записи — вид, код (`quota_exceeded`, `ai.reply`, `http_503`, код сбоя копии), число и времена, без данных клиентов. В журнал worker — `system alert opened` (вид, код, число) и `system alert resolved`.
- **Где видно.** Администратору — полоса над каждой страницей админки (`GET /api/alerts`, поле `system`; живые обновления `system.alerts`) с тем, что делать; менеджер системных тревог не видит. Вне админки — через Healthchecks.io, если в `/opt/amin/.env` есть `MONITOR_PING_KEY` (ключ пинга проекта): worker пингует `amin-heartbeat` каждую минуту (молчание — сервер, Docker, база или worker не работают) и области `amin-whatsapp`, `amin-openai`, `amin-suppliers`, `amin-queue`, `amin-disk`, `amin-public` — `/fail` с «вид код», пока в области открыта тревога, при смене и раз в 10 минут; `amin-backup` и `amin-backup-check` пингуют сами скрипты копий. Healthchecks.io пишет владельцу письмом или в Telegram (интеграции проекта). Адрес пинга с ключом в журнал не попадает; без ключа наружу не уходит ничего.
- **Проверки сторожа** — один раз, после того как владелец вписал `MONITOR_API_KEY` (API-ключ проекта): `cd /opt/amin && sudo -u deploy bash monitor-setup.sh` — 9 проверок (создаёт или обновляет), сроки: пульс 1 минута + 5 минут запаса, области — сутки + час, `amin-backup` — сутки + 2 часа, `amin-backup-check` — 7 суток + 4 часа. Интеграцию (почта, Telegram), добавленную в проект позже, проверки не получают сами — `monitor-setup.sh` запускается ещё раз (повтор обновляет). После `MONITOR_PING_KEY` worker пересоздаётся: `sudo -u deploy docker compose up -d --no-deps worker`.
- **Проверка пути целиком** — `sudo -u deploy docker compose exec -T worker node dist/alert-probe.js`: открывает и через 5 секунд закрывает тревогу `probe` (полоса у администратора), пингует `amin-heartbeat` с `/fail`, затем без; печатает `probe opened`, `probe resolved` и `monitor: yes / no_key / failed`.
- **Итог копий для worker** — `/opt/amin/status/backups.json` (каталог 755, файл 644): копию `backups/status.json` пишет `backup-lib.sh`, `deploy.sh` создаёт каталог до запуска стека; в worker он смонтирован только для чтения (`BACKUP_STATUS_FILE`).
- **Вручную:** открытые тревоги — `sudo -u deploy docker compose exec -T db psql -U amin -d amin -Atc "select kind, code, value, opened_at from system_alerts where status = 'open'"`; история за сутки — `… "select kind, count(*) from system_alerts where opened_at > now() - interval '1 day' group by kind"`.

## Секреты
""",
    ),
    (
        """ Пока всё в порядке или оповещения не прочитались — ничего; менеджеру, который должен сменить пароль, оповещения не запрашиваются.""",
        """ Пока всё в порядке или оповещения не прочитались — ничего; менеджеру, который должен сменить пароль, оповещения не запрашиваются. Под ними администратору — тревоги платформы (этап 6, часть 2; `apps/admin/src/alerts/system-alerts.tsx`, список и тексты `alertsSystem` — отдельным файлом, который приходит, только когда тревога открыта): что случилось, что делать и с какого времени (раздел «Тревоги»).""",
    ),
])

SPEC = 'docs/superpowers/specs/2026-10-05-travel-platform-design.md'
edit(SPEC, [
    (
        """Уведомлений вне админки в v1 нет (решение от 2026-10-05).""",
        """Уведомлений вне админки в v1 нет (решение от 2026-10-05), кроме тревог администратору и владельцу через внешний сторож (Healthchecks.io: почта, Telegram) — этап 6.""",
    ),
    (
        """| `channel.reconcile` | раз в несколько минут и после восстановления сессии | да |
""",
        """| `channel.reconcile` | раз в несколько минут и после восстановления сессии | да |
| `system.watch` | раз в минуту (этап 6): тревоги платформы и пинги внешнего сторожа | — |
""",
    ),
    (
        """| Менеджер и AI отвечают одновременно |""",
        """| OpenAI: ключ отклонён или деньги кончились | Ход не удаётся, диалог уходит менеджеру со служебным ответом; тревога `openai_key` или `openai_quota` администратору и владельцу (через внешний сторож) до первого удачного вызова модели |
| Диск заполняется | Тревога `disk_low` при < 15 % или < 5 ГБ свободного места на томе файлов (закрывается при > 20 % и > 6 ГБ); владелец освобождает место или увеличивает диск |
| Менеджер и AI отвечают одновременно |""",
    ),
    (
        """- Наблюдаемость: структурные журналы, Sentry для ошибок, внешняя проверка доступности, оповещение при сбое резервной копии и при ошибках `auth` от поставщиков.""",
        """- Наблюдаемость: структурные журналы, раздел «Ошибки» админки, тревоги платформы (`system.watch`, этап 6) и внешний сторож Healthchecks.io — пульс сервера и тревоги по областям (WhatsApp, OpenAI, поставщики, очередь, диск, доступность снаружи, копии) владельцу письмом или в Telegram; Sentry не подключается (тексты ошибок и стеки ушли бы третьей стороне).""",
    ),
])

MAP = 'docs/superpowers/plans/2026-10-16-stage-6/README.md'
edit(MAP, [
    (
        """| `whatsapp_unpaired` | номер отвязан (`SCAN_QR_CODE` при известном моменте подключения) | номер привязан | `amin-whatsapp` |
""",
        """| `whatsapp_unpaired` | номер отвязан (`SCAN_QR_CODE`, `PASSKEY_*` или сессии нет, а номер здесь был привязан: известен момент подключения или в базе есть сообщения WhatsApp) | номер привязан | `amin-whatsapp` |
""",
    ),
    (
        """| 2 | Тревоги и внешний сторож | `system_alerts`,""",
        """| 2 | Тревоги и внешний сторож (план `02-alerts.md`) | `system_alerts`,""",
    ),
    (
        """- **Локальная проверка:** S3 — `rclone serve s3` вместо MinIO (образов MinIO в Docker Hub больше нет).
""",
        """- **Локальная проверка:** S3 — `rclone serve s3` вместо MinIO (образов MinIO в Docker Hub больше нет).

#### Из части 2 (план `02-alerts.md`)

- **Часть 3 (пределы памяти):** `system.watch` — одна задача в минуту, ~8 запросов по индексам и до 7 пингов параллельно (10 с каждый); нагрузки на память не добавляет. Индекс `ai_runs_failed_created_at_idx` части 3 ускорит и счёт `ai_failing` (сейчас — по `ai_runs_created_at_idx` за 15 минут).
- **Часть 4 (хранение):** удаление вложений по сроку не трогает `system_alerts`; история тревог — без срока (вид, код, число — данных клиентов нет). Если понадобится срок — `cleanup.run`, закрытые старше года.
- **Часть 5 («Отвечать всем»):** `lost_messages` считает `LostMessages.countListed` (номера списка) раз в 10 минут; при «Отвечать всем» счёт должен идти по диалогам за сутки (как сверка части 5), иначе тревога будет смотреть только на номера списка.
- **Часть 6 (`launch-check`):** «открытых тревог 0» и «пульс сторожа идёт» — `select count(*) from system_alerts where status = 'open'` и последний `system.watch` `completed` за 2 минуты; итог копий — тот же `status/backups.json`.
- **Часть 6 (переход на рабочий номер):** «Отвязать» личного номера откроет `whatsapp_unpaired` (сообщения WhatsApp в базе есть) — так и задумано; тревога закроется после трёх чистых проверок, когда рабочий номер привяжут по QR.
- **Владелец:** ключи `MONITOR_PING_KEY` и `MONITOR_API_KEY` (раздел 7), затем координатор — `monitor-setup.sh`, пересоздание worker и `alert-probe` (план, задача 9).
- **Карта, раздел 3 «Тревоги: данные»:** столбец `count` назван `value` — это число правила (заданий, сбоев, процент свободного места), а не счётчик срабатываний.
""",
    ),
    (
        """ Следующие шаги: ночная копия приростом, недельная проверка в воскресенье, `docker stats` во время проверки; копия в `s3` — после ключей владельца.
""",
        """ Следующие шаги: ночная копия приростом, недельная проверка в воскресенье, `docker stats` во время проверки; копия в `s3` — после ключей владельца.
- **Часть 2** — план `02-alerts.md` (8 задач кода и документов + шаги координатора после выкладки): таблица `system_alerts` (миграция `0036_system_alerts`, одна открытая на вид, триггер `system.alerts` только `admin`), правила 3б и гистерезис 2/3 (`public_down` 3/2) в `apps/api/src/system/`, задача `system.watch` раз в минуту, пинги Healthchecks.io (`MONITOR_PING_KEY`; области копий — только скрипты), полоса тревог администратора (`GET /api/alerts` → `system`), `alert-probe`, `deploy/monitor-setup.sh`, `status/backups.json` для worker, `DOMAIN` и `MONITOR_PING_KEY` у worker и в пробном запуске. Основа — `main` 5d7b0cb. Тесты: 3192 → 3261 (файлов 317 → 330). Основной файл админки: 131 301 → 131 488 байт gzip (+187 Б), список и тексты тревог — отдельный файл. Отступления прогона (каждое — в плане у своего шага): списки таблиц, индексов, триггеров и очередей в прежних тестах (`migrate`, `schema`, `database`, `customer-name-tables`, `worker-queue`), образец вложения без `storage_key`, `expect.any` под `eslint`, комментарий между `case` под `no-fallthrough`, `shellcheck` из образа; ложное падение `samo-prices.spec.ts › a large answer` — в задачах 4–6, отдельно проходит. Построчная проверка (opus): CRITICAL 1 (`whatsapp_unpaired` не открывалась: сторож стирает `whatsapp_session`, как только номер отвязан), IMPORTANT 2 (правка карты в плане после переноса на `main` 7023c85; разбор `public_down` в задаче 9), MINOR 6 (`catalog_stale` у нового поставщика, отказ OpenAI внутри удачного прохода, повторный `monitor-setup.sh`, проверка `DOMAIN`, код `tls`, комментарий Dockerfile) — внесены коммитом 0ef623a. Итоговая проверка (opus): 2 правки одним коммитом (код `tls` — только коды TLS и OpenSSL, `EPROTO` целиком; строка `whatsapp_unpaired` в разделе 3б карты), `Tests  3261` (одно ложное падение `samo-prices.spec.ts`, отдельно проходит), `Test Files  330`, `e2e-smoke.sh` — `4 passed`, `db:check`, `check-files` и `shellcheck` — 0.
  - После выкладки (координатор): тревог 0, `system.watch` идёт, `alert-probe` — числа сюда.
""",
    ),
])
print('documents updated')
PY
cp "$S/plan-s6p2.md" docs/superpowers/plans/2026-10-16-stage-6/02-alerts.md
```

Expected: `documents updated`.

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3261 passed (3261)`, `Test Files  330 passed (330)`; `prettier`, `eslint` и `pnpm build` — код 0. В полном прогоне упал по времени `samo-prices.spec.ts › a large answer` — отдельно прошёл (`Tests  59 passed (59)`), затем `pnpm build` — код 0.

- [ ] **Step 3: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/02-alerts.md
git commit -m "docs(stage-6): the alerts of the platform — README, spec (sections 9, 10, 11, 13), the map of stage 6, the plan of part 2

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 9: После выкладки — координатор (на сервере, только числа и коды)

Выполняет координатор после слияния, push и выкладки workflow «Deploy». Числа — в «Итоги частей» карты этапа (часть 2). Ни номеров, ни имён, ни текстов в выводе нет: только виды, коды и числа.

- [ ] **Step 0: До слияния — форма `DOMAIN`** (на сервере): `grep -cE '^DOMAIN=[A-Za-z0-9.-]+$' /opt/amin/.env` → `1`. Иначе — вопрос владельцу до выкладки: worker берёт `DOMAIN` как одно имя хоста.

- [ ] **Step 1: Каталог итога копий и worker**

Run (на сервере, в `/opt/amin`):

```bash
cd /opt/amin
stat -c '%a %U' status status/backups.json
sudo -u deploy docker compose exec -T worker node -e "const fs=require('fs');const s=JSON.parse(fs.readFileSync('/var/lib/amin/status/backups.json','utf8'));console.log(s.backup?.outcome, s.check?.outcome)"
```

Expected: `755 deploy`, `644 deploy`; `ok ok` (копия и проверка части 1).

- [ ] **Step 2: Задача идёт, тревог нет**

Подождать 3 минуты после выкладки.

Run:

```bash
sudo -u deploy docker compose exec -T db psql -U amin -d amin -Atc "select state, count(*) from pgboss.job where name = 'system.watch' and created_on > now() - interval '10 minutes' group by state"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -Atc "select kind, code from system_alerts where status = 'open'"
sudo -u deploy docker compose logs --since 10m worker | grep -c '"msg":"system watch could not read"'
```

Expected: `completed|<3–10>`; ни одной открытой тревоги (если есть — вид и код в «Итоги» и разбор). `public_down` с `no_answer` или `timeout` — контейнер не достаёт свой домен: `sudo -u deploy docker compose exec -T worker node -e "fetch('https://'+process.env.DOMAIN+'/api/health/ready',{signal:AbortSignal.timeout(10000)}).then(r=>console.log(r.status),e=>console.log(e.name,e.cause?.code??''))"` — код или имя ошибки в «Итоги». Healthchecks.io сам адресов не проверяет: если причина в сети сервера (hairpin, DNS), снять проверку можно только пустым `DOMAIN` у worker — это решение владельца, с записью в «Итоги»; `0` строк «could not read».

- [ ] **Step 3: Проба пути тревог**

Run: `sudo -u deploy docker compose exec -T worker node dist/alert-probe.js`

Expected: `probe opened: yes`, `probe resolved: yes`, `monitor: no_key` (до ключа владельца) или `monitor: yes`.

- [ ] **Step 4: После ключей владельца (`MONITOR_API_KEY`, `MONITOR_PING_KEY` в `.env`)**

Run:

```bash
cd /opt/amin && sudo -u deploy bash monitor-setup.sh
sudo -u deploy docker compose up -d --no-deps worker
sudo -u deploy docker compose exec -T worker node dist/alert-probe.js
sudo -u deploy docker compose logs --since 5m worker | grep -c '"msg":"monitor ping'
```

Expected: 9 строк `…: ok (HTTP 201)` (или `200` при повторе); `monitor: yes`; `0` строк об отказе пинга. Владелец получает «amin-heartbeat down» и «up» (проба) — подтверждение одной строкой в «Итоги».
