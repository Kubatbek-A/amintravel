# Этап 6, часть 1. Резервные копии и проверка восстановления: restic, `local`/`s3`/`off`, еженедельная проверка в одноразовой базе — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `48b24a0`** (карта этапа 6 слита; код — как в 89c1ba9, этап 5 закрыт: `Tests  3158 passed (3158)`, `Test Files  314 passed (314)`; 36 миграций). Рабочая ветка `stage-6-part-1` (worktree `$S/s6p1-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграций нет.**

**Goal:** Каждую ночь (21:00 UTC, 03:00 по Бишкеку) сервер сам делает зашифрованную копию базы `amin`, баз WAHA и файлов тома `media` — в локальный репозиторий restic, пока владелец не вписал ключи S3, и во внешнее S3-хранилище (Backblaze B2) после; хранит 14 дней; раз в неделю и сразу после первой копии в новую цель сам проверяет восстановление в одноразовой базе, не трогая рабочую. Итог — в `backups/status.json` (его читают тревоги части 2) и пинг внешнего сторожа, если задан ключ.

**Architecture:** Три скрипта оболочки на хосте, вне приложения: `deploy/backup-lib.sh` (общее: образ restic по хешу, запуск restic в контейнере с пределом памяти и секретами в `--env-file`, блокировка `.backup.lock`, журнал, `status.json`, замена секретов на `***`, пинг Healthchecks.io), `deploy/backup.sh` (копия; подкоманды `install-cron` и `restore`), `deploy/backup-check.sh` (проверка восстановления). `deploy.sh` берёт их из выкладки (`RELEASE_FILES`), ждёт ночную копию перед своими `pg_dump` и миграциями и пишет crontab пользователя `deploy`; workflow «Deploy» их загружает. Тесты — vitest-проект `deploy` (`deploy/vitest.config.ts`): скрипты запускаются настоящим `bash` во временной папке, `docker` (с restic и PostgreSQL внутри), `flock`, `curl`, `crontab` и `df` — подделки из `deploy/test/fakes`, ответы которых задаёт тест; работают одинаково на macOS (bash 3.2) и в CI (Ubuntu).

**Tech Stack:** bash (совместимо с 3.2), restic 0.19.1 (`restic/restic:0.19.1@sha256:136600b6…` — индекс многоплатформенного образа, от 2026-07-05), PostgreSQL 18.6 (`postgres:18.6`, как у `db`), Docker; тесты — Vitest 5, Node.js 24. Новых зависимостей npm нет. Новые переменные окружения (все необязательные): `BACKUP_TARGET`, `BACKUP_PASSWORD` (создаётся сам), `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `MONITOR_PING_KEY` — их читают только скрипты копий на хосте, в `compose.yaml` они не передаются.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 8 (сессия WAHA в копиях), 10 (`backup.run`), 12 (ежедневная копия, 14 дней, проверка восстановления), 14 («Перед запуском»), 15 (стоимость). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — разделы 3 (строки «Копии: …», «Хранилище S3», «Проверка восстановления», «Итог копий»), 3г, 4 (строка 1), 6, 7. Порядок работы — `docs/superpowers/PROCESS.md`.

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `48b24a0` (`deploy/deploy.sh`, `compose.yaml`, `setup-server.sh`, `env.example`, `.github/workflows/deploy.yml`, `apps/api/src/files/local-file-storage.ts` — имена `*.part`, `apps/api/src/migrate.ts` и `db/migrate.ts` — таблица `drizzle.__drizzle_migrations`, `Dockerfile` — пользователь `node`); код отдельно не собирался и не запускался до плана. Хеш образа restic взят из реестра (`docker buildx imagetools inspect restic/restic:0.19.1` → `Digest: sha256:136600b6ff6843d61d355f7f71f460a166429f35de6fd11b568fece3c9a4d510`, платформы linux/amd64, arm64 и др.). Поведение B2 сверено с документацией Backblaze: `DeleteObject` без `versionId` ставит отметку удаления (старые версии остаются), `b2_hide_file` требует права `writeFiles`, старые версии удаляет правило жизненного цикла бакета. Затем план применён **один раз** к рабочей ветке задача за задачей (`apply-step.mjs`: файлы — ровно как в блоках, скрипты — как написаны), коммит на задачу; строки `Tests`, `Test Files`, описания падений и числа локальной проверки ниже — из этого прогона. Блоки TypeScript выровнены Prettier до прогона (только переносы строк). Отступления прогона — исправлены в тексте плана, файлы записаны из плана заново, шаги повторены, исправление влито в коммит своей задачи (`git commit --fixup` и `rebase --autosquash` до проверки; ветка не опубликована): (1) задача 2: тест «всё временное удалено» искал каталоги `check.*` и находил журнал `check.log` — фильтр сужен до `check.XXXXXX`; (2) задача 2: тест «`off` — ничего не делает» нашёл два вызова уборки (`rm -f -v …-db`, `network rm …`), которые `cleanup_kind` делал при любом выходе, — уборка базы проверки теперь только после шага `database` (`DATABASE_MADE`); (3) задача 4, шаг 3: настоящий restic `ls` с каталогом без `--recursive` перечисляет только первый уровень — проверка нашла 0 файлов в снимке (`media_count`); в `backup-check.sh` — `ls --json --recursive`, в тест — ожидание этих аргументов (без флага тест падает: проверено); (4) задача 4, шаг 3: в macOS нет `flock` — копия вышла с кодом 75 (`busy`); стек проверки получил замену на perl (шаг 2), на сервере `flock` из util-linux; (5) задача 4, шаг 5: restic пишет файлы репозитория только для чтения — `dd` их не испортил, и проверка прошла; добавлен `chmod -R u+w`; (6) задача 4, шаг 8: `shellcheck` — SC2148 и SC2034 в `backup-lib.sh` (файл без shebang, настройки читают скрипты, которые его подключают: `# shellcheck shell=bash disable=SC2034`), SC2015 в двух проверках счётчиков (`A && B || fail` → `if !`). Ложные падения полного `pnpm check` на медленной машине (отдельно проходят, затем `pnpm build` — код 0): `channel-pipeline.int-spec.ts`, `message-sender.int-spec.ts`, `waha-pipeline.int-spec.ts` в задаче 2 (отдельно — `Tests  32 passed (32)`); `waha-pipeline.int-spec.ts › answers in the order of a person` в задаче 3 (отдельно — 4 из 4); в задаче 5 — `catalog-tables`, `channel-pipeline`, `held-ai-replies`, `message-sender`, `settings-store`, `voice-turn-wait`, `waha-pipeline` (25 тестов; отдельно 7 файлов — `Tests  62 passed (62)`). (7) задача 5: в «Переносы» карты стояло «замер локальной проверки — в «Итогах»», а память в задаче 4 не замерялась — текст исправлен (замер — координатором на сервере), документы возвращены к `main` и шаг 1 задачи 5 повторён. После построчной проверки внесены её 4 важных и 10 мелких замечаний одним коммитом `fix: review of stage 6 part 1` (код и текст плана, числа тестов — после него: 3190 тестов, 317 файлов, `pnpm check` без падений; `shellcheck` v0.11.0 — 0 замечаний). Итоговая проверка — одним коммитом `fix: final review of stage 6 part 1`: для `local` место считает дампы этой ночи целиком при любом размере репозитория; `log_output` убирает и `DETAIL` ошибки PostgreSQL (значения строки); `deploy.sh` возвращает файлы при отказе копией и переименованием (+3 теста: 3192 теста, 317 файлов). Шаги «тесты падают» и «тесты проходят» запускают только файлы задачи, весь набор — в `pnpm check` каждой задачи.

**Решения части** (направление — карта этапа, раздел 3; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Образ restic | `restic/restic:0.19.1@sha256:136600b6…` — индекс по хешу (сервер — amd64, локальная проверка — arm64/amd64); после скачивания тегируется `restic/restic:0.19.1` — иначе `docker image prune -f` из `deploy.sh` удалял бы его каждую выкладку | задача 1 |
| Где что лежит | `/opt/amin/backup-repo` — репозиторий `local` (права 700); `/opt/amin/backup-cache` — кеш restic; `backups/staging` — дампы на время копии; `backups/check.*` — каталог проверки; `backups/status.json` (644), `backups/.status-backup.json`, `backups/.status-check.json`; журналы `backups/backup.log`, `check.log`, `restore.log` (5000 строк) | задачи 1–2 |
| Репозиторий S3 | `s3:<BACKUP_S3_ENDPOINT>/<BACKUP_S3_BUCKET>/amin`; адрес — `https://` (или `http://` — только для локальной проверки), бакет — буквы, цифры, `-` | задача 1 |
| Пароль | `openssl rand -hex 32` при первой копии, дописывается в `.env` (`chmod 600`), в журнал — только «made … (never shown)»; проверка без пароля — `no_password`, репозиторий не создаёт | задачи 1–2 |
| Секреты | только в `$WORK/restic.env`, `db.env`, `migrate.env` (`mktemp -d`, 600); ключ сторожа — в конфигурации curl со стандартного ввода (`-K -`); вывод restic/docker/curl — через `redact` (литеральная замена значений из окружения) | задачи 1–2 |
| Ресурсы | restic — `--memory 512m --memory-swap 512m --cpu-shares 256`, `GOGC=50`, от пользователя `deploy`, `local` — `--network none`; одноразовая база — 512 МБ, `--shm-size 128m`; миграции — 384 МБ; cron — `nice -n 10 ionice -c 2 -n 7` (на `pg_dump` и restic не действует); `timeout` 3 часа на запуск restic | задачи 1–3 |
| Место на диске | копия: свободно ≥ размер баз (`pg_database_size` `amin` и баз `waha`) + 1 ГБ; для `local` — ещё размер баз (дампы этой ночи в репозитории: сжатые, они почти не совпадают с прежними) и то, чего из тома `media` в нём пока нет (том минус размер `backup-repo`); проверка: ≥ 2 × размер баз + 1 ГБ (дампы и восстановленные базы); иначе `disk_space` до первого дампа | задачи 1–2 |
| Что считает копия | до `pg_dump`: строк `messages`, `attachments`; файлов тома (`find -type f ! -name '*.part'`), баз WAHA → файл `counts` в снимке | задача 1 |
| Что сравнивает проверка | таблицы `public`+`drizzle` и записи `drizzle.__drizzle_migrations` — равны работающей базе (после миграций работающего образа; схема `pgboss` не сравнивается — секции очередей); `messages`/`attachments` ≥ `counts`; файлов в снимке ≥ `counts`; 20 случайных файлов (без `avatars/`) — SHA-256 как на томе, исчезнувший с тома — не расхождение | задача 2 |
| Срок | `forget --host amin --keep-daily 14` после каждой копии (без `prune`); `forget … --prune` — после удачной проверки (раз в неделю) | задачи 1–2 |
| Блокировка | `.backup.lock`: копия ждёт 30 мин, проверка — 60 мин, выкладка — 15 мин (иначе `refuse`); не дождалась копия или проверка — `busy`, код 75, статус `failed` | задачи 1–3 |
| Первая копия в цель | если в `.status-check.json` другая цель (или его нет) — `backup-check.sh` сразу после копии (блокировка отпущена) | задача 1 |
| Расписание | crontab `deploy`: `0 21 * * *` копия, `30 21 * * 0` проверка; блок между `# amin: backups …` и `# amin: end of backups`, прочие строки сохраняются; ставит `deploy.sh` после переключения (`accepted=1`), без cron — предупреждение, не отказ | задачи 1, 3 |
| Восстановление руками | `backup.sh restore <новый каталог> [снимок]` — дампы и файлы снимка; статус и пинг не трогает; порядок — README | задача 1 |
| Хранилище | Backblaze B2 EU Central, приватный бакет; ключ только на бакет: `listBuckets`, `listFiles`, `readFiles`, `writeFiles`, без `deleteFiles`; «хранить все версии» + правило «удалять скрытые через 30 дней» — взломанный сервер только скрывает файлы; если `prune` без `deleteFiles` не пройдёт — решение владельца (README) | задача 5, владелец |
| Задача `backup.run` | не делается: копия вне приложения (правка §10) | задача 5 |
| S3 в локальной проверке | `rclone serve s3` (`rclone/rclone:1.71.2` по хешу) вместо MinIO: образов MinIO в Docker Hub больше нет (`pull access denied`), `quay.io/minio/minio` — 401 | задача 4 |

**Часть готова, когда** задачи 1–5 закоммичены в рабочую ветку, `pnpm check` из корня завершается с кодом 0, локальная проверка задачи 4 прошла (копия в `local` и в S3 → проверка восстановления `ok`; испорченный репозиторий → `repo_check`; копия при остановленных web и worker; `shellcheck` и `bash -n`; пароль и ключи не видны в `ps` и журналах), `check-files.mjs` — 0 расхождений. `pnpm build && bash scripts/e2e-smoke.sh` не нужен: админка и приложение не меняются (только `deploy/`, workflow «Deploy» и документы). **Выкладка:** новых сервисов и миграций нет; workflow загружает три новых файла, `deploy.sh` новой версии берёт их и пишет crontab. **После выкладки** — координатор (задача 6): crontab, первая копия в `local` и проверка, `status.json` — числа в «Итоги». **Откат образа** (`deploy.sh <прежний образ>` вручную) не трогает ни скрипты копий, ни crontab — копии продолжаются.

## Global Constraints

Правила этапов 1–5 действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Часть не касается AI.
2. **Секреты** — только в `/opt/amin/.env`; в плане, тестах и документах — имена переменных. Пароль копий, ключи S3, пароль одноразовой базы и ключ сторожа не попадают в командную строку (`ps`), в журналы скриптов, в `deploy.log`, в вывод CI. Тесты проверяют это на каждом пути.
3. **Личные данные:** в `status.json`, журналах и пинге — виды, коды, времена, числа, хеши снимков; ни путей файлов с данными, ни имён, ни номеров, ни текстов.
4. **Рабочая база и том `media`** скриптами только читаются (`SELECT`, `pg_dump`, чтение файлов); всё восстановление — в одноразовом контейнере в своей сети без выхода наружу.
5. **Тесты не обращаются к Docker, S3 и сторожу** — подделки в `PATH`; настоящий Docker, restic и S3 (локальный `rclone serve s3`) — только в задаче 4 на машине автора.
6. **Сервер:** автор на сервер не ходит; шаги после выкладки — координатор (задача 6), только числа в выводе.

## Review Focus

1. **Секреты** (задачи 1–2): `--env-file` вместо аргументов, `redact` (литеральная замена, `ENVIRON`), конфигурация curl со стандартного ввода, пароль одноразовой базы; нет ли пути, где значение уходит в `ps` или журнал.
2. **Отказы и коды** (задачи 1–2): `set -e` в функциях и подстановках, `trap` на `TERM`, запись статуса при каждом выходе, кроме подкоманд; `busy`; уборка временного при любом исходе.
3. **Проверка восстановления** (задача 2): ничего не пишет в рабочую базу и том; сравнения не дают ложных падений (секции pg-boss, аватары, файлы, удалённые после копии).
4. **Выкладка** (задача 3): `.backup.lock` в `deploy.sh` (дедлок с копией, `refuse` до/после приёма файлов), `RELEASE_FILES` и workflow, crontab после `accepted=1`.
5. **Память и диск**: пределы контейнеров, счёт свободного места, удаление `staging` и `check.*`.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` этого прогона; после правок проверок строки пересчитаны арифметикой — к прогону автора прибавлены новые тесты задач: задача 1 — +5, задача 2 — +2, задача 3 — +1; полным прогоном подтверждён только итог 3192 / 317, так же — числа «тесты падают / проходят» шагов задач 1–3). До части — `Tests  3158 passed (3158)`, `Test Files  314 passed (314)`:

| После задачи | `Tests` и `Test Files` |
| --- | --- |
| 1 | `Tests  3175 passed (3175)`, `Test Files  315 passed (315)` |
| 2 | `Tests  3188 passed (3188)`, `Test Files  316 passed (316)` |
| 3 | `Tests  3192 passed (3192)`, `Test Files  317 passed (317)` |
| 4 | `Tests  3192 passed (3192)`, `Test Files  317 passed (317)` (кода нет) |
| 5 | `Tests  3192 passed (3192)`, `Test Files  317 passed (317)` |

---
### Task 1: Ночная копия — `backup-lib.sh`, `backup.sh`, проект тестов `deploy`

Копия базы `amin`, баз роли `waha` и тома `media` в репозиторий restic по `BACKUP_TARGET` (`local`, `s3`, `off`), пароль шифрования — сам, `status.json`, пинг сторожа, crontab, восстановление снимка в каталог. Тесты — новый проект vitest `deploy`: каждый тест — временная «папка `/opt/amin`» с копиями скриптов и `.env` и подделки `docker`, `flock`, `curl`, `crontab`, `df` первыми в `PATH`. Подделка `docker` отвечает и за restic в контейнере (`cat config`, `init`, `backup --json`, `forget`, …), и за `psql`/`pg_dump` в `db`; каждый вызов — строка `docker.calls`, каждый `--env-file` копируется (`env.<n>`) — так тесты видят, что секреты лежат в файле окружения и не лежат в аргументах.

**Files:**
- Create: `deploy/backup-lib.sh`, `deploy/backup.sh`, `deploy/vitest.config.ts`, `deploy/test/server.ts`, `deploy/test/backup.spec.ts`, `deploy/test/fakes/{docker,flock,curl,crontab,df,timeout}`
- Modify: `vitest.config.ts`, `tsconfig.json` (замена целиком)
- Test: `deploy/test/backup.spec.ts`

**Interfaces:**
- Produces: `backup-lib.sh` — `RESTIC_IMAGE`, `backup_begin KIND SECONDS`, `restic_setup`, `restic_run NAME [opts] -- args`, `ensure_restic_image`, `open_repository init|existing`, `live_sql`, `write_status`, `ping_monitor`, `fail CODE MESSAGE`, `redact`; `backup.sh [install-cron | restore DIR [SNAPSHOT]]`; формат `status.json` (`version` 1, части `backup`/`check`); `deploy/test/server.ts` — `FakeServer`, `BASE_ENV`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом или заменяет, должны быть такими, как в `48b24a0`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
7b36e5f77ea2ccc3c6928b0f771662152bdedc0a vitest.config.ts
bad4e1e69d9bd9d5c298e774e5c5384873b5f7da tsconfig.json
e926433911a4c1dd171c954d49a23af46aa69eb6 deploy/deploy.sh
2eef727256e45a9f8fd3f83f640c55f6956124ae deploy/compose.yaml
0962c5a13d9452391b2acb92c34708fad586a2ed deploy/setup-server.sh
5837c9e97b4de52702b584291eb0a3dd8c8157fc deploy/env.example
ba4eb064cd36ab9986af44b9bae7f9d7bcebd1d8 .github/workflows/deploy.yml
feb1797be62a7af89473bee9e5606981086f5efc README.md
7167e6eaddf382858aa3f526a7c8aea62faf42cc docs/superpowers/specs/2026-10-05-travel-platform-design.md
c5389d424e87ea0d5ac697a06ddc590889b54901 docs/superpowers/plans/2026-10-16-stage-6/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Замените содержимое `vitest.config.ts` целиком на:

```ts
import { defineConfig } from 'vitest/config';

// One `vitest run` for the whole workspace. Every package keeps its own vitest.config.ts, and so do
// the deploy scripts (deploy/vitest.config.ts).
export default defineConfig({
  test: {
    projects: ['apps/*/vitest.config.ts', 'packages/*/vitest.config.ts', 'deploy/vitest.config.ts'],
  },
});
```

Замените содержимое `tsconfig.json` целиком на:

```json
{
  "extends": "./tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "allowJs": true,
    "checkJs": true
  },
  "include": ["*.ts", "*.js", "deploy/vitest.config.ts", "deploy/test/**/*.ts"]
}
```

Создайте `deploy/vitest.config.ts`:

```ts
import { defineProject } from 'vitest/config';

// The deploy scripts, run by bash against fakes of docker, flock, curl, crontab and df (test/fakes).
export default defineProject({
  test: {
    name: 'deploy',
    include: ['test/**/*.spec.ts'],
    // Each test runs a script a few times; a slow machine needs more than the default 5 s.
    testTimeout: 60_000,
  },
});
```

Создайте `deploy/test/server.ts`:

```ts
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const DEPLOY = join(import.meta.dirname, '..');
const SCRIPTS = ['backup-lib.sh', 'backup.sh'];
const FAKES = ['docker', 'flock', 'curl', 'crontab', 'df', 'timeout'];

/** What the server's .env holds before a backup script runs (no backup values yet). */
export const BASE_ENV = [
  'DOMAIN=admin.example.com',
  'POSTGRES_PASSWORD=dbpassword0123456789',
  'APP_IMAGE=ghcr.io/kubatbek-a/amintravel:abc123',
  'CADDY_IMAGE=ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0',
];

export interface RunResult {
  status: number | null;
  output: string;
}

/** The status file the scripts write: one part per kind. */
export interface Status {
  version: number;
  backup: Record<string, unknown> | null;
  check: Record<string, unknown> | null;
}

/**
 * /opt/amin in a temporary directory: the backup scripts of this checkout, a .env, and docker,
 * flock, curl, crontab and df replaced by the fakes of test/fakes (their answers follow the files
 * written with `set`).
 */
export class FakeServer {
  readonly root = mkdtempSync(join(tmpdir(), 'amin-backup-'));
  readonly app = join(this.root, 'app');
  readonly fake = join(this.root, 'fake');
  readonly bin = join(this.root, 'bin');

  constructor(env: string[] = BASE_ENV) {
    for (const dir of [this.app, this.fake, this.bin, join(this.root, 'tmp')]) mkdirSync(dir);
    for (const script of SCRIPTS) copyFileSync(join(DEPLOY, script), join(this.app, script));
    for (const fake of FAKES) {
      copyFileSync(join(DEPLOY, 'test', 'fakes', fake), join(this.bin, fake));
      chmodSync(join(this.bin, fake), 0o755);
    }
    this.writeEnv(env);
  }

  writeEnv(lines: string[]): void {
    writeFileSync(join(this.app, '.env'), lines.join('\n') + '\n', { mode: 0o644 });
    chmodSync(join(this.app, '.env'), 0o644);
  }

  /** One answer of the fakes, e.g. `set('waha-databases', 'waha_default')`; `set('lock-busy')`. */
  set(name: string, value = ''): void {
    writeFileSync(join(this.fake, name), value);
  }

  unset(name: string): void {
    rmSync(join(this.fake, name), { force: true });
  }

  run(script: string, args: string[] = [], env: Record<string, string> = {}): RunResult {
    const result = spawnSync('bash', [join(this.app, script), ...args], {
      encoding: 'utf8',
      timeout: 30_000,
      env: {
        PATH: `${this.bin}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
        HOME: this.root,
        TMPDIR: join(this.root, 'tmp'),
        FAKE_DIR: this.fake,
        ...env,
      },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }

  /** A file of the application directory, as an earlier run would have left it. */
  write(path: string, content: string): void {
    mkdirSync(dirname(join(this.app, path)), { recursive: true });
    writeFileSync(join(this.app, path), content);
  }

  read(path: string): string {
    return readFileSync(join(this.app, path), 'utf8');
  }

  has(path: string): boolean {
    return existsSync(join(this.app, path));
  }

  /** A file the fakes wrote, or '' when they did not. */
  seen(name: string): string {
    const path = join(this.fake, name);
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  }

  /** The docker calls, one line each. */
  calls(): string[] {
    return this.seen('docker.calls').split('\n').filter(Boolean);
  }

  /** The --env-file contents docker got, in order. */
  envFiles(): string[] {
    return readdirSync(this.fake)
      .filter((name) => name.startsWith('env.'))
      .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
      .map((name) => readFileSync(join(this.fake, name), 'utf8'));
  }

  status(): Status {
    return JSON.parse(this.read('backups/status.json')) as Status;
  }

  envValue(name: string): string | undefined {
    const line = this.read('.env')
      .split('\n')
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1);
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
```

Создайте `deploy/test/fakes/docker`:

```bash
#!/usr/bin/env bash
# docker (and restic and PostgreSQL inside it) as the tests of the backup scripts need it. Every
# call is one line of $FAKE_DIR/docker.calls; every --env-file is copied to $FAKE_DIR/env.<n>; the
# answers follow the files a test writes into $FAKE_DIR (setting NAME DEFAULT).
set -u
f=$FAKE_DIR
printf '%s\n' "$*" >>"$f/docker.calls"
setting() { if [ -f "$f/$1" ]; then cat "$f/$1"; else printf '%s' "$2"; fi; }
env_file=''
prev=''
for arg in "$@"; do
  if [ "$prev" = --env-file ]; then
    env_file=$arg
    n=$(find "$f" -maxdepth 1 -name 'env.*' | wc -l | tr -d ' ')
    cp "$arg" "$f/env.$n"
  fi
  prev=$arg
done
SNAPSHOT=8f0e1d2c3b4a59687766554433221100ffeeddccbbaa99887766554433221100

case $1 in
  image) [ -f "$f/image-pulled" ] ;;
  pull) touch "$f/image-pulled" ;;
  tag | network | rm) exit 0 ;;
  inspect) echo sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef ;;
  volume) [ ! -f "$f/no-media-volume" ] ;;
  compose | exec)
    # `compose …` is the running database, `exec` the one of the restore check.
    where=running
    if [ "$1" = exec ]; then where=restored; fi
    case "$*" in
      *pg_dump*)
        if [ -f "$f/fail-pg-dump" ]; then
          echo 'pg_dump: error: connection to server failed' >&2
          exit 1
        fi
        echo 'a dump'
        ;;
      *pg_restore*)
        cat >/dev/null
        if [ -f "$f/pg-restore-rc" ]; then
          echo 'pg_restore: error: COPY failed for table "messages": CONTEXT:  COPY messages, line 3, column text: "secret text of a client"' >&2
          echo 'DETAIL:  Failing row contains (7, secret row of a client).' >&2
        fi
        exit "$(setting pg-restore-rc 0)"
        ;;
      *pg_isready*) exit 0 ;;
      *"ps -q db"*) echo cid ;;
      *"rolname = 'waha' ORDER BY"*) setting waha-databases '' && echo ;;
      *pg_database_size*) setting database-kb 2048 && echo ;;
      *"FROM messages"*) setting "$where-rows" '12 3' && echo ;;
      *information_schema.tables*) setting "$where-schema" '41 36' && echo ;;
      *) exit 0 ;;
    esac
    ;;
  run)
    shift
    restore_to=''
    db_dir=''
    entry=''
    while [ $# -gt 0 ]; do
      case $1 in
        -v)
          case $2 in
            *:/restore) restore_to=${2%:/restore} ;;
            *:/data/db:ro) db_dir=${2%:/data/db:ro} ;;
          esac
          shift 2
          ;;
        --entrypoint)
          entry=$2
          shift 2
          ;;
        --name | --network | --user | --memory | --memory-swap | --cpu-shares | --env-file | --shm-size | --tmpfs | --security-opt | --cap-drop | -e) shift 2 ;;
        -*) shift ;;
        *) break ;;
      esac
    done
    image=$1
    shift
    case $image in
      postgres:* | sha256:*)
        echo 0123456789ab
        exit 0
        ;;
      restic/*) ;;
      *)
        # The application image: node dist/migrate.js.
        echo '{"level":30,"msg":"migrations applied"}'
        exit "$(setting migrate-rc 0)"
        ;;
    esac
    if [ "$entry" = sh ]; then
      case "$*" in
        *"wc -l"*) setting media-files '       5' && echo && setting media-kb 100 && echo ;;
        *sha256sum*) setting hashes "$(($# - 3)) 0 0" && echo ;;
      esac
      exit 0
    fi
    case $1 in
      cat)
        if [ -f "$f/config-rc" ]; then exit "$(cat "$f/config-rc")"; fi
        if [ -f "$f/repository" ]; then exit 0; fi
        echo 'Fatal: repository does not exist: unable to open config file' >&2
        exit 10
        ;;
      init)
        touch "$f/repository"
        echo 'created restic repository 0123456789 at /repo'
        ;;
      backup)
        if [ -f "$f/fail-backup" ]; then
          # A restic that fails printing what it was given: the log must not show the secrets.
          echo "Fatal: unable to save snapshot: $(tr '\n' ' ' <"$env_file")" >&2
          exit "$(cat "$f/fail-backup")"
        fi
        cp "$db_dir/counts" "$f/counts.seen"
        ls "$db_dir" >"$f/staging.seen"
        printf '{"message_type":"summary","files_new":8,"files_changed":0,"files_unmodified":0,"data_added":123456,"data_added_packed":100000,"total_files_processed":8,"total_bytes_processed":654321,"snapshot_id":"%s"}\n' "$SNAPSHOT"
        ;;
      forget) exit "$(setting forget-rc 0)" ;;
      check)
        if [ -f "$f/fail-check" ]; then
          echo 'Fatal: repository contains errors' >&2
          exit 1
        fi
        ;;
      snapshots)
        setting snapshots "[{\"time\":\"2026-10-16T21:00:05.123456789Z\",\"tree\":\"aa11\",\"paths\":[\"/data/db\",\"/data/media\"],\"hostname\":\"amin\",\"id\":\"$SNAPSHOT\",\"short_id\":\"8f0e1d2c\"}]"
        echo
        ;;
      ls)
        printf '{"time":"2026-10-16T21:00:05Z","paths":["/data/media"],"id":"%s","struct_type":"snapshot","message_type":"snapshot"}\n' "$SNAPSHOT"
        printf '{"name":"10","type":"dir","path":"/data/media/whatsapp/2026/10","struct_type":"node","message_type":"node"}\n'
        n=1
        while [ "$n" -le "$(setting snapshot-files 5)" ]; do
          printf '{"name":"f%s","type":"file","path":"/data/media/whatsapp/2026/10/f%s","size":1,"struct_type":"node","message_type":"node"}\n' "$n" "$n"
          n=$((n + 1))
        done
        printf '{"name":"c1","type":"file","path":"/data/media/whatsapp/avatars/c1","size":1,"struct_type":"node","message_type":"node"}\n'
        ;;
      restore)
        mkdir -p "$restore_to/data/db"
        if [ ! -f "$f/restore-without-dump" ]; then echo 'a dump' >"$restore_to/data/db/amin.dump"; fi
        setting counts "$(printf 'messages=12\nattachments=3\nmedia_files=5\nwaha_databases=0')" >"$restore_to/data/db/counts"
        for name in $(setting waha-databases ''); do echo 'a dump' >"$restore_to/data/db/waha-$name.dump"; done
        prev=''
        for arg in "$@"; do
          if [ "$prev" = --include ]; then
            case $arg in
              /data/media/*)
                mkdir -p "$restore_to$(dirname "$arg")"
                echo 'a file' >"$restore_to$arg"
                echo "$arg" >>"$f/restored.files"
                ;;
            esac
          fi
          prev=$arg
        done
        ;;
    esac
    ;;
esac
```

Создайте `deploy/test/fakes/flock`:

```sh
#!/bin/sh
# flock as the tests need it: the lock is free unless $FAKE_DIR/lock-busy exists.
[ ! -f "$FAKE_DIR/lock-busy" ]
```

Создайте `deploy/test/fakes/curl`:

```sh
#!/bin/sh
# curl as the tests need it: the arguments go to $FAKE_DIR/curl.calls, the configuration read from
# the standard input (-K -) to $FAKE_DIR/curl.config.
printf '%s\n' "$*" >>"$FAKE_DIR/curl.calls"
cat >>"$FAKE_DIR/curl.config"
```

Создайте `deploy/test/fakes/crontab`:

```sh
#!/bin/sh
# crontab as the tests need it: the table of the user is $FAKE_DIR/crontab.
case $1 in
  -l)
    if [ ! -f "$FAKE_DIR/crontab" ]; then
      echo 'no crontab for deploy' >&2
      exit 1
    fi
    cat "$FAKE_DIR/crontab"
    ;;
  -) cat >"$FAKE_DIR/crontab" ;;
  *) exit 2 ;;
esac
```

Создайте `deploy/test/fakes/df`:

```sh
#!/bin/sh
# df -Pk as the tests need it: the free KB are $FAKE_DIR/free-kb (50 GB by default).
free=50000000
if [ -f "$FAKE_DIR/free-kb" ]; then free=$(cat "$FAKE_DIR/free-kb"); fi
echo 'Filesystem 1024-blocks Used Available Capacity Mounted on'
echo "/dev/sda1 80000000 1000 $free 1% /"
```

Создайте `deploy/test/fakes/timeout`:

```sh
#!/bin/sh
# timeout as the tests need it (macOS has none): runs the command.
while [ $# -gt 0 ]; do case $1 in -k) shift 2 ;; -*) shift ;; *) break ;; esac; done
shift
exec "$@"
```

Создайте `deploy/test/backup.spec.ts`:

```ts
import { chmodSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BASE_ENV, FakeServer } from './server.js';

const S3_ENV = [
  ...BASE_ENV,
  'BACKUP_TARGET=s3',
  'BACKUP_S3_ENDPOINT=https://s3.eu-central-003.backblazeb2.com',
  'BACKUP_S3_BUCKET=amin-backups',
  'BACKUP_S3_ACCESS_KEY_ID=keyid0123456789abcdef',
  'BACKUP_S3_SECRET_ACCESS_KEY=secretkey0123456789abcdef',
];
const PASSWORD = 'a'.repeat(64);
const PING_KEY = 'pingkey0123456789';

let server: FakeServer;
afterEach(() => server.remove());

/** The part of status.json an earlier restore check of the local repository wrote. */
const CHECKED_LOCAL =
  '{"outcome":"ok","target":"local","lastOkAt":"2026-10-11T21:31:00Z","error":null}\n';

describe('backup.sh', () => {
  it('makes the encryption password once and keeps it off every command line and out of the log', () => {
    server = new FakeServer();
    const first = server.run('backup.sh');
    expect(first.status).toBe(0);
    const password = server.envValue('BACKUP_PASSWORD') ?? '';
    expect(password).toMatch(/^[0-9a-f]{64}$/);
    expect(statSync(join(server.app, '.env')).mode & 0o777).toBe(0o600);
    expect(server.read('.env').startsWith(BASE_ENV.join('\n') + '\n')).toBe(true);

    expect(server.envFiles()[0]).toContain(`RESTIC_PASSWORD=${password}\n`);
    expect(server.envFiles()[0]).toContain('RESTIC_REPOSITORY=/repo\n');
    expect(server.calls().join('\n')).not.toContain(password);
    expect(server.read('backups/backup.log')).not.toContain(password);
    expect(first.output).not.toContain(password);

    const second = server.run('backup.sh');
    expect(second.status).toBe(0);
    expect(server.envValue('BACKUP_PASSWORD')).toBe(password);
    expect(server.read('.env').match(/^BACKUP_PASSWORD=/gm)).toHaveLength(1);
    // The repository was made once.
    expect(server.calls().filter((call) => / init$/.test(call))).toHaveLength(1);
  });

  it('backs up the database, the databases of WAHA and the files of the volume, and keeps 14 days', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('waha-databases', 'waha_default\nwaha_two');
    server.write('backups/.status-check.json', CHECKED_LOCAL);
    const result = server.run('backup.sh');
    expect(result.status).toBe(0);

    const calls = server.calls();
    expect(calls.filter((call) => call.includes(' pg_dump '))).toEqual([
      'compose -p amin --env-file .env exec -T db pg_dump -U amin -d amin --format=custom',
      'compose -p amin --env-file .env exec -T db pg_dump -U amin -d waha_default --format=custom',
      'compose -p amin --env-file .env exec -T db pg_dump -U amin -d waha_two --format=custom',
    ]);
    const backup = calls.find((call) => call.includes(' backup --json'));
    expect(backup).toContain('--memory 512m --memory-swap 512m --cpu-shares 256');
    expect(backup).toContain('--network none');
    expect(backup).toContain(
      `-v ${server.app}/backups/staging:/data/db:ro -v amin_media:/data/media:ro`,
    );
    expect(backup).toMatch(
      /restic\/restic:0\.19\.1@sha256:[0-9a-f]{64} backup --json --quiet --host amin --exclude \*\.part \/data\/db \/data\/media$/,
    );
    expect(calls.filter((call) => call.includes(' forget '))).toEqual([
      expect.stringMatching(/ forget --host amin --keep-daily 14 --quiet$/),
    ]);
    expect(server.seen('staging.seen').split('\n').filter(Boolean)).toEqual([
      'amin.dump',
      'counts',
      'waha-waha_default.dump',
      'waha-waha_two.dump',
    ]);
    expect(server.seen('counts.seen')).toBe(
      'messages=12\nattachments=3\nmedia_files=5\nwaha_databases=2\n',
    );
    // The dumps do not stay on the disk.
    expect(server.has('backups/staging')).toBe(false);

    const backupStatus = server.status().backup;
    expect(backupStatus).toMatchObject({
      outcome: 'ok',
      target: 'local',
      error: null,
      snapshot: '8f0e1d2c',
      bytesAdded: 123456,
      bytesProcessed: 654321,
      filesProcessed: 8,
      messages: 12,
      attachments: 3,
      mediaFiles: 5,
      wahaDatabases: 2,
    });
    expect(backupStatus?.['lastOkAt']).toBe(backupStatus?.['finishedAt']);
    expect(statSync(join(server.app, 'backups/status.json')).mode & 0o777).toBe(0o644);
    expect(server.read('backups/backup.log')).toMatch(/backup: done: snapshot 8f0e1d2c/);
  });

  it('goes to S3 only with all four values; the keys reach restic through its environment file', () => {
    server = new FakeServer([...S3_ENV.filter((l) => !l.startsWith('BACKUP_S3_BUCKET'))]);
    const refused = server.run('backup.sh');
    expect(refused.status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 's3_config' });
    expect(server.calls()).toEqual([]);

    server.writeEnv([...S3_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup.sh').status).toBe(0);
    const env = server.envFiles()[0] ?? '';
    expect(env).toContain(
      'RESTIC_REPOSITORY=s3:https://s3.eu-central-003.backblazeb2.com/amin-backups/amin\n',
    );
    expect(env).toContain('AWS_ACCESS_KEY_ID=keyid0123456789abcdef\n');
    expect(env).toContain('AWS_SECRET_ACCESS_KEY=secretkey0123456789abcdef\n');
    const calls = server.calls().join('\n');
    expect(calls).not.toContain('keyid0123456789abcdef');
    expect(calls).not.toContain('secretkey0123456789abcdef');
    expect(calls).not.toContain(':/repo');
    expect(server.status().backup).toMatchObject({ outcome: 'ok', target: 's3' });
  });

  it('does nothing with BACKUP_TARGET=off, and says so in the status', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_TARGET=off']);
    expect(server.run('backup.sh').status).toBe(0);
    expect(server.calls()).toEqual([]);
    expect(server.status().backup).toMatchObject({ outcome: 'off', target: 'off', error: null });
    expect(server.envValue('BACKUP_PASSWORD')).toBeUndefined();
  });

  it('a failed backup: its code in the status, the last success kept, a ping to /fail, no secret shown', () => {
    server = new FakeServer([
      ...S3_ENV,
      `BACKUP_PASSWORD=${PASSWORD}`,
      `MONITOR_PING_KEY=${PING_KEY}`,
    ]);
    expect(server.run('backup.sh').status).toBe(0);
    const lastOk = server.status().backup?.['lastOkAt'];
    expect(server.seen('curl.config')).toContain(
      `url = "https://hc-ping.com/${PING_KEY}/amin-backup"\n`,
    );

    server.set('fail-backup', '1');
    const failed = server.run('backup.sh');
    expect(failed.status).toBe(1);
    expect(server.status().backup).toMatchObject({
      outcome: 'failed',
      error: 'backup',
      lastOkAt: lastOk,
    });
    expect(server.seen('curl.config')).toContain(
      `url = "https://hc-ping.com/${PING_KEY}/amin-backup/fail"\n`,
    );
    expect(server.seen('curl.calls')).toContain('--data-raw backup');

    const log = server.read('backups/backup.log');
    expect(log).toContain('FAILED (backup): restic backup exited with 1');
    expect(log).toContain('RESTIC_PASSWORD=***');
    for (const secret of [
      PASSWORD,
      'secretkey0123456789abcdef',
      'keyid0123456789abcdef',
      PING_KEY,
    ]) {
      expect(log).not.toContain(secret);
      expect(failed.output).not.toContain(secret);
      expect(server.calls().join('\n')).not.toContain(secret);
      expect(server.seen('curl.calls')).not.toContain(secret);
    }
    expect(server.has('backups/staging')).toBe(false);
  });

  it('names a snapshot made without some files', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('fail-backup', '3');
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'backup_incomplete' });
  });

  it('waits for the lock and gives up with 75: busy', () => {
    server = new FakeServer();
    server.set('lock-busy');
    expect(server.run('backup.sh').status).toBe(75);
    expect(server.calls()).toEqual([]);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'busy' });
  });

  it('refuses before any dump when the disk cannot hold the databases with 1 GB to spare', () => {
    server = new FakeServer([...S3_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('database-kb', '2048');
    server.set('free-kb', String(2048 + 1048576 - 1));
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'disk_space' });
    expect(server.calls().some((call) => call.includes('pg_dump'))).toBe(false);
  });

  it('local: refuses when the disk cannot also hold what the repository does not hold yet of the volume', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('database-kb', '2048');
    server.set('media-kb', '5000000');
    server.set('free-kb', String(2048 + 1048576 + 2048 + 5000000 - 1000));
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'disk_space' });
    expect(server.calls().some((call) => call.includes('pg_dump'))).toBe(false);

    // The same disk is enough for S3: the repository is not on it.
    server.writeEnv([...S3_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup.sh').status).toBe(0);
  });

  it("local: counts tonight's dumps in full however large the repository already is", () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    // A repository with earlier snapshots: their dumps do not stand for tonight's.
    server.write('backup-repo/data/pack', 'x'.repeat(3 * 1024 * 1024));
    server.set('database-kb', '2048');
    server.set('free-kb', String(2048 + 1048576 + 2048 - 1));
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'disk_space' });
    expect(server.calls().some((call) => call.includes('pg_dump'))).toBe(false);
  });

  it.skipIf(process.getuid?.() === 0)(
    'makes no repository when .env does not take the password',
    () => {
      server = new FakeServer();
      chmodSync(join(server.app, '.env'), 0o400);
      expect(server.run('backup.sh').status).toBe(1);
      expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'config' });
      expect(server.calls().some((call) => / init$/.test(call))).toBe(false);
    },
  );

  it('an empty BACKUP_PASSWORD line in .env: the made password is the one restic gets and the last line', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_PASSWORD=']);
    expect(server.run('backup.sh').status).toBe(0);
    const made = server.read('.env').match(/^BACKUP_PASSWORD=([0-9a-f]{64})$/m)?.[1] ?? '';
    expect(made).toHaveLength(64);
    expect(server.envFiles()[0]).toContain(`RESTIC_PASSWORD=${made}\n`);
  });

  it('restore: a held lock records no status and pings nothing', () => {
    server = new FakeServer([
      ...BASE_ENV,
      `BACKUP_PASSWORD=${PASSWORD}`,
      `MONITOR_PING_KEY=${PING_KEY}`,
    ]);
    server.set('lock-busy');
    expect(server.run('backup.sh', ['restore', 'backups/restore-1']).status).toBe(75);
    expect(server.has('backups/status.json')).toBe(false);
    expect(server.seen('curl.config')).toBe('');
  });

  it('a password that does not open the repository: repo_password, the repository not made again', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('config-rc', '12');
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'repo_password' });
    expect(server.calls().some((call) => / init$/.test(call))).toBe(false);
  });

  it('a failed pg_dump: db_dump, its error in the log', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('fail-pg-dump');
    expect(server.run('backup.sh').status).toBe(1);
    expect(server.status().backup).toMatchObject({ outcome: 'failed', error: 'db_dump' });
    expect(server.read('backups/backup.log')).toContain(
      'pg_dump: error: connection to server failed',
    );
  });

  it('restore: a snapshot into a new directory, the status of the backups untouched', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    server.set('repository');
    const restored = server.run('backup.sh', ['restore', 'backups/restore-1']);
    expect(restored.status).toBe(0);
    expect(server.read('backups/restore-1/data/db/amin.dump')).toBe('a dump\n');
    expect(server.calls().find((call) => call.includes(' restore '))).toMatch(
      new RegExp(
        `-v ${server.app}/backups/restore-1:/restore restic/restic:\\S+ restore latest --host amin --target /restore$`,
      ),
    );
    expect(server.read('backups/restore.log')).toContain(
      'restored: messages=12 attachments=3 media_files=5 waha_databases=0',
    );
    expect(server.has('backups/status.json')).toBe(false);

    const again = server.run('backup.sh', ['restore', 'backups/restore-1']);
    expect(again.status).toBe(1);
    expect(again.output).toContain(
      'FAILED (restore): backups/restore-1 exists: name a new directory',
    );
    expect(server.has('backups/status.json')).toBe(false);
  });

  it('install-cron: the two lines once, the other lines of the user kept', () => {
    server = new FakeServer();
    server.set('crontab', 'MAILTO=""\n5 * * * * echo other\n');
    expect(server.run('backup.sh', ['install-cron']).status).toBe(0);
    expect(server.run('backup.sh', ['install-cron']).status).toBe(0);
    expect(server.seen('crontab')).toBe(
      [
        'MAILTO=""',
        '5 * * * * echo other',
        '# amin: backups (deploy.sh writes these lines; a change here is replaced)',
        `0 21 * * * cd '${server.app}' && nice -n 10 ionice -c 2 -n 7 bash backup.sh >/dev/null 2>&1`,
        `30 21 * * 0 cd '${server.app}' && nice -n 10 ionice -c 2 -n 7 bash backup-check.sh >/dev/null 2>&1`,
        '# amin: end of backups',
        '',
      ].join('\n'),
    );
    expect(server.calls()).toEqual([]);
  });
});
```

- [ ] **Step 3: Убедиться, что тесты падают**

Run: `pnpm vitest run deploy/test/backup.spec.ts`

Expected: FAIL — 17 из 17: `Error: ENOENT: no such file or directory, copyfile '…/deploy/backup-lib.sh' -> '…/app/backup-lib.sh'` (скриптов ещё нет) и в `afterEach` — `TypeError: Cannot read properties of undefined (reading 'remove')`. `Test Files  1 failed (1)`, `Tests  17 failed (17)`.

- [ ] **Step 4: Скрипт копии и общая часть**

Создайте `deploy/backup-lib.sh`:

```bash
# shellcheck shell=bash disable=SC2034
# (The settings below are used by the scripts that source this file.)
#
# Shared by backup.sh and backup-check.sh (stage 6, part 1): sourced, never run on its own. Both
# run in /opt/amin, next to .env and compose.yaml, as the user `deploy`.
#
# Shared here: the restic image (by its digest) and how restic runs — a container with a memory
# limit, as this user, its secrets in a temporary --env-file that only this user reads, never on a
# command line; one backup, restore check or deploy at a time (.backup.lock); the log
# (backups/<kind>.log); the status file backups/status.json (kinds, codes, times and numbers — no
# paths, no names); the ping of the external monitor (Healthchecks.io) when MONITOR_PING_KEY is set.
#
# Bash 3.2 too: the tests of these scripts run on macOS as well as on Linux.

# restic 0.19.1 (2026-07-05): the multi-platform index by its digest (the server runs amd64).
RESTIC_IMAGE=restic/restic:0.19.1@sha256:136600b6ff6843d61d355f7f71f460a166429f35de6fd11b568fece3c9a4d510
PROJECT=${COMPOSE_PROJECT_NAME:-amin}
MEDIA_VOLUME="${PROJECT}_media"
STATUS_FILE=backups/status.json
# 14 daily snapshots (spec, section 12).
KEEP_DAILY=14
# restic needs 100–200 MB for a repository of this size; the server has 4 GB in all.
RESTIC_MEMORY=512m
RESTIC_TIMEOUT=10800

KIND=''
PING_SLUG=''
STARTED_AT=''
STEP=start
ERROR_CODE=''
STATUS_WRITTEN=0
STATUS_EXTRA=''
TARGET=''
WORK=''
RESTIC_ENV=''
TARGET_OPTS=()

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

log() { printf '%s %s: %s\n' "$(now)" "$KIND" "$*" | tee -a "backups/$KIND.log"; }

fail() { # fail CODE MESSAGE: the exit trap records CODE in the status file and pings /fail
  ERROR_CODE=$1
  log "FAILED ($1): $2"
  exit 1
}

# Every line restic, docker or curl printed passes through here before the log: the values of the
# secrets (read from the environment, never from a command line) become ***.
redact() {
  awk 'BEGIN {
    n = split("BACKUP_PASSWORD BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY MONITOR_PING_KEY CHECK_DB_PASSWORD", names, " ")
    k = 0
    for (i = 1; i <= n; i++) if (length(ENVIRON[names[i]]) >= 4) secrets[++k] = ENVIRON[names[i]]
  }
  {
    line = $0
    for (i = 1; i <= k; i++) {
      out = ""
      while ((p = index(line, secrets[i])) > 0) {
        out = out substr(line, 1, p - 1) "***"
        line = substr(line, p + length(secrets[i]))
      }
      line = out line
    }
    print line
  }'
}

# log_output FILE: its last 5 lines, redacted; quoted values and paths left out, and the DETAIL of
# a PostgreSQL error (it can hold the values of a row).
log_output() {
  redact <"$1" | tail -n 5 | sed -e 's/"[^"]*"/"…"/g' -e 's/DETAIL: .*/DETAIL: …/' | cut -c 1-300 |
    while IFS= read -r line; do log "  $line"; done
}

json_str() { if [[ ${1:-} =~ ^[A-Za-z0-9:._+-]+$ ]]; then printf '"%s"' "$1"; else printf null; fi; }
json_num() { if [[ ${1:-} =~ ^[0-9]+$ ]]; then printf '%s' "$1"; else printf null; fi; }
is_num() { [[ ${1:-} =~ ^[0-9]+$ ]]; }

# write_status OUTCOME: this kind's part of status.json (backups/.status-<kind>.json), the other
# kind's part kept as it is. STATUS_EXTRA adds this kind's numbers.
write_status() {
  local part="backups/.status-$KIND.json" finished last_ok backup check
  finished=$(now)
  if [ "$1" = ok ]; then
    last_ok=$finished
  else
    last_ok=$(grep -o '"lastOkAt":"[^"]*"' "$part" 2>/dev/null | head -n 1 | cut -d '"' -f 4 || true)
  fi
  printf '{"outcome":%s,"target":%s,"startedAt":%s,"finishedAt":%s,"durationSeconds":%s,"lastOkAt":%s,"error":%s%s}\n' \
    "$(json_str "$1")" "$(json_str "$TARGET")" "$(json_str "$STARTED_AT")" "$(json_str "$finished")" \
    "$(json_num "$SECONDS")" "$(json_str "$last_ok")" "$(json_str "$ERROR_CODE")" "$STATUS_EXTRA" >"$part.new"
  mv -f "$part.new" "$part"
  backup=$(cat backups/.status-backup.json 2>/dev/null || echo null)
  check=$(cat backups/.status-check.json 2>/dev/null || echo null)
  printf '{"version":1,"backup":%s,"check":%s}\n' "$backup" "$check" >"$STATUS_FILE.new"
  # Read by the worker (stage 6, part 2) through a read-only mount.
  chmod 644 "$STATUS_FILE.new"
  mv -f "$STATUS_FILE.new" "$STATUS_FILE"
  STATUS_WRITTEN=1
}

# ping_monitor ok|fail [CODE]: the check PING_SLUG of the external monitor, when a key is set. The
# body is the code alone.
ping_monitor() {
  [ -n "${MONITOR_PING_KEY:-}" ] || return 0
  if ! [[ $MONITOR_PING_KEY =~ ^[A-Za-z0-9_-]{8,64}$ ]]; then
    log "MONITOR_PING_KEY is not a ping key (letters, digits, - and _): not pinged"
    return 0
  fi
  local url="https://hc-ping.com/$MONITOR_PING_KEY/$PING_SLUG"
  if [ "$1" != ok ]; then url="$url/fail"; fi
  # The address holds the key: curl reads it from its standard input, not from its arguments.
  if ! printf 'url = "%s"\n' "$url" |
    curl -fsS --max-time 10 --retry 3 -o /dev/null --data-raw "${2:-ok}" -K - 2>"$WORK/curl.err"; then
    log "the monitor did not take the ping:"
    log_output "$WORK/curl.err"
  fi
}

on_exit() {
  local rc=$?
  set +e
  if [ "$rc" != 0 ] && [ "$STATUS_WRITTEN" = 0 ]; then
    if [ -z "$ERROR_CODE" ]; then
      ERROR_CODE=$STEP
      log "FAILED ($STEP): stopped with code $rc"
    fi
    write_status failed
    ping_monitor fail "$ERROR_CODE"
  fi
  if declare -F cleanup_kind >/dev/null; then cleanup_kind; fi
  rm -rf "$WORK"
  exit "$rc"
}

# backup_begin backup|check SECONDS: the log, the work directory, the lock (waiting up to SECONDS
# for a backup, check or deploy that holds it), .env and the target.
backup_begin() {
  KIND=$1
  PING_SLUG=amin-$1
  if [ "$1" = check ]; then PING_SLUG=amin-backup-check; fi
  STARTED_AT=$(now)
  mkdir -p backups
  if [ -f "backups/$KIND.log" ]; then
    tail -n 5000 "backups/$KIND.log" >"backups/$KIND.log.new" && mv -f "backups/$KIND.log.new" "backups/$KIND.log"
  fi
  WORK=$(mktemp -d)
  trap on_exit EXIT
  # A stopped run (a reboot, a kill) still records its failure and removes what it made.
  trap 'exit 143' TERM INT HUP
  exec 8>.backup.lock
  if ! flock -w "$2" 8; then
    ERROR_CODE=busy
    log "FAILED (busy): a backup, restore check or deploy held the lock for $2 s"
    exit 75
  fi
  STEP=config
  [ -f .env ] || fail config "there is no .env here"
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
  TARGET=${BACKUP_TARGET:-local}
  case $TARGET in
    local | off) ;;
    s3)
      if [ -z "${BACKUP_S3_ENDPOINT:-}" ] || [ -z "${BACKUP_S3_BUCKET:-}" ] ||
        [ -z "${BACKUP_S3_ACCESS_KEY_ID:-}" ] || [ -z "${BACKUP_S3_SECRET_ACCESS_KEY:-}" ]; then
        fail s3_config "BACKUP_TARGET=s3 needs BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID and BACKUP_S3_SECRET_ACCESS_KEY in .env"
      fi
      [[ $BACKUP_S3_ENDPOINT =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?/?$ ]] ||
        fail s3_config "BACKUP_S3_ENDPOINT is an address: https://<host>"
      [[ $BACKUP_S3_BUCKET =~ ^[A-Za-z0-9][A-Za-z0-9-]{1,61}[A-Za-z0-9]$ ]] ||
        fail s3_config "BACKUP_S3_BUCKET is a bucket name: letters, digits and -"
      ;;
    *) fail config "BACKUP_TARGET is local, s3 or off" ;;
  esac
}

# restic_setup: the repository of the target and its secrets in a file of the work directory
# (mode 600); the cache next to the application.
restic_setup() {
  local repository=/repo value
  for value in "${BACKUP_PASSWORD:-}" "${BACKUP_S3_ACCESS_KEY_ID:-}" "${BACKUP_S3_SECRET_ACCESS_KEY:-}"; do
    case $value in *$'\n'* | *$'\r'*) fail config "a value of BACKUP_* in .env spans lines" ;; esac
  done
  mkdir -p backup-cache
  chmod 700 backup-cache
  if [ "$TARGET" = s3 ]; then
    repository="s3:${BACKUP_S3_ENDPOINT%/}/$BACKUP_S3_BUCKET/amin"
    TARGET_OPTS=()
  else
    # Another directory of this disk: guards against mistakes and a failed deploy, not against the
    # loss of the server. No network.
    mkdir -p backup-repo
    chmod 700 backup-repo
    TARGET_OPTS=(--network none -v "$PWD/backup-repo:/repo")
  fi
  RESTIC_ENV=$WORK/restic.env
  (
    umask 077
    {
      printf 'RESTIC_REPOSITORY=%s\nRESTIC_PASSWORD=%s\n' "$repository" "$BACKUP_PASSWORD"
      printf 'RESTIC_CACHE_DIR=/cache\nGOGC=50\n'
      if [ "$TARGET" = s3 ]; then
        printf 'AWS_ACCESS_KEY_ID=%s\nAWS_SECRET_ACCESS_KEY=%s\n' "$BACKUP_S3_ACCESS_KEY_ID" "$BACKUP_S3_SECRET_ACCESS_KEY"
      fi
    } >"$RESTIC_ENV"
  )
}

# restic_run NAME [docker run options …] -- restic arguments …: restic in its container, its
# output in $WORK/NAME.out and $WORK/NAME.err; returns restic's exit code. Lower CPU weight than
# the application, memory limited, as this user (the files it restores are this user's). A run
# that hangs (a stuck connection to S3) is stopped after RESTIC_TIMEOUT s, so it does not hold the lock.
restic_run() {
  local name=$1
  local -a opts
  opts=()
  shift
  while [ "$1" != -- ]; do
    opts+=("$1")
    shift
  done
  shift
  timeout -k 60 "$RESTIC_TIMEOUT" docker run --rm --user "$(id -u):$(id -g)" --memory "$RESTIC_MEMORY" --memory-swap "$RESTIC_MEMORY" \
    --cpu-shares 256 --env-file "$RESTIC_ENV" -v "$PWD/backup-cache:/cache" \
    ${TARGET_OPTS[@]+"${TARGET_OPTS[@]}"} ${opts[@]+"${opts[@]}"} "$RESTIC_IMAGE" "$@" \
    >"$WORK/$name.out" 2>"$WORK/$name.err"
}

# By its digest, then tagged: an image without a tag would go with the `docker image prune` of
# deploy.sh.
ensure_restic_image() {
  if ! docker image inspect "$RESTIC_IMAGE" >/dev/null 2>&1; then
    docker pull --quiet "$RESTIC_IMAGE" >/dev/null 2>"$WORK/pull.err" ||
      { log_output "$WORK/pull.err"; fail image "the restic image could not be pulled"; }
  fi
  docker tag "$RESTIC_IMAGE" "${RESTIC_IMAGE%@*}"
}

# open_repository init|existing: the repository answers with this password; `init` creates a
# missing one (restic: 10 — no repository, 12 — a wrong password).
open_repository() {
  local rc=0
  restic_run config -- cat config || rc=$?
  case $rc in
    0) ;;
    10)
      [ "$1" = init ] || fail no_repository "there is no repository at the target ($TARGET)"
      log "making the repository ($TARGET)"
      rc=0
      restic_run init -- init || rc=$?
      if [ "$rc" != 0 ]; then
        log_output "$WORK/init.err"
        fail repo_init "restic init exited with $rc"
      fi
      ;;
    12) fail repo_password "the repository does not open with BACKUP_PASSWORD" ;;
    *)
      log_output "$WORK/config.err"
      fail repo_unreachable "restic exited with $rc"
      ;;
  esac
}

compose() { docker compose -p "$PROJECT" --env-file .env "$@"; }

# live_sql SQL: one read-only query of the running database `amin`; columns separated by spaces.
live_sql() { compose exec -T db psql -U amin -d amin -X -A -t -q -F ' ' -v ON_ERROR_STOP=1 -c "$1" </dev/null; }

# The databases a backup holds: `amin` and those of the role `waha`, in KB.
DATABASES_KB_SQL="SELECT (coalesce(sum(pg_database_size(d.oid)), 0) / 1024)::bigint FROM pg_database d LEFT JOIN pg_roles r ON r.oid = d.datdba WHERE d.datname = 'amin' OR r.rolname = 'waha'"

free_kb() { df -Pk "$1" | awk 'NR == 2 { print $4 }'; }
```

Создайте `deploy/backup.sh`:

```bash
#!/usr/bin/env bash
# The nightly encrypted backup of the server (stage 6, part 1):
#   backup.sh                               the backup (cron)
#   backup.sh install-cron                  the crontab of this user (deploy.sh)
#   backup.sh restore DIRECTORY [SNAPSHOT]  a snapshot (the latest by default) into a new directory,
#                                           for a restore by hand (README, «Резервные копии»)
#
# Run at 21:00 UTC (03:00 in Bishkek, before the reboot window of 22:30 UTC) by the crontab of the
# user `deploy`, which deploy.sh installs (`backup.sh install-cron`), in /opt/amin:
#   1. waits up to 30 minutes for a restore check or a deploy that runs (one at a time);
#   2. BACKUP_TARGET in .env: local (the default: the restic repository /opt/amin/backup-repo —
#      another directory of the same disk), s3 (BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET,
#      BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY) or off;
#   3. the encryption password BACKUP_PASSWORD: made here once into .env when it is missing, never
#      shown (without it the backups cannot be read: the owner keeps a copy);
#   4. refuses when the disk cannot hold the dumps with 1 GB to spare (and, for local, the dumps
#      once more and what the repository does not hold yet of the volume);
#   5. pg_dump (custom format) of the database `amin` and of every database of the role `waha`
#      (the session and store of WhatsApp), with the counts the restore check compares against;
#   6. restic backs up the dumps and the files of the volume `media` (read-only; files being
#      written, *.part, left out), making the repository on the first run; keeps 14 daily
#      snapshots (`forget`; the weekly restore check prunes);
#   7. records the outcome in backups/status.json and pings the monitor (amin-backup) when
#      MONITOR_PING_KEY is set.
# The first backup to a target is followed by the restore check (backup-check.sh) at once.
#
# Exit code 0: done, or BACKUP_TARGET=off; 75: the lock stayed held; 1: failed — the code is in
# backups/status.json and backups/backup.log.
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck disable=SC1091
. ./backup-lib.sh

CRON_BEGIN='# amin: backups (deploy.sh writes these lines; a change here is replaced)'
CRON_END='# amin: end of backups'

# The crontab of this user: its other lines kept, the lines of the backups written anew. The server
# keeps UTC. The scripts write their own logs.
install_cron() {
  local current
  command -v crontab >/dev/null || {
    echo "backup: crontab is not installed (apt-get install cron): no nightly backups" >&2
    return 1
  }
  current=$(crontab -l 2>/dev/null || true)
  {
    if [ -n "$current" ]; then
      printf '%s\n' "$current" |
        awk -v begin="$CRON_BEGIN" -v end="$CRON_END" '$0 == begin { skip = 1 } !skip { print } $0 == end { skip = 0 }'
    fi
    printf '%s\n' "$CRON_BEGIN" \
      "0 21 * * * cd '$PWD' && nice -n 10 ionice -c 2 -n 7 bash backup.sh >/dev/null 2>&1" \
      "30 21 * * 0 cd '$PWD' && nice -n 10 ionice -c 2 -n 7 bash backup-check.sh >/dev/null 2>&1" \
      "$CRON_END"
  } | crontab -
}

# restore DIRECTORY [SNAPSHOT]: the dumps (data/db) and the files (data/media) of a snapshot in a
# directory that does not exist yet. Records no status and pings nothing.
restore_snapshot() {
  local dir=$1 snapshot=${2:-latest} rc=0
  [ ! -e "$dir" ] || fail restore "$dir exists: name a new directory"
  [ "$TARGET" != off ] || fail config "BACKUP_TARGET=off: name the target the snapshot is in"
  [ -n "${BACKUP_PASSWORD:-}" ] || fail no_password "BACKUP_PASSWORD is not in .env"
  [[ $snapshot =~ ^(latest|[0-9a-f]{8,64})$ ]] || fail restore "a snapshot is latest or its id"
  restic_setup
  ensure_restic_image
  open_repository existing
  mkdir -p "$dir"
  dir=$(cd "$dir" && pwd)
  log "restoring snapshot $snapshot of $TARGET into $dir"
  restic_run restore -v "$dir:/restore" -- restore "$snapshot" --host amin --target /restore || rc=$?
  if [ "$rc" != 0 ]; then
    log_output "$WORK/restore.err"
    fail restore "restic restore exited with $rc"
  fi
  log "restored: $(tr '\n' ' ' <"$dir/data/db/counts" 2>/dev/null || true)"
}

case ${1:-} in
  install-cron)
    install_cron
    exit 0
    ;;
  restore)
    [ -n "${2:-}" ] || {
      echo "usage: backup.sh restore DIRECTORY [SNAPSHOT]" >&2
      exit 2
    }
    # A restore by hand leaves the status of the nightly backup as it is and pings nothing.
    STATUS_WRITTEN=1
    backup_begin restore 1800
    STEP=restore
    restore_snapshot "$2" "${3:-}"
    exit 0
    ;;
  '') ;;
  *)
    echo "usage: backup.sh [install-cron | restore DIRECTORY [SNAPSHOT]]" >&2
    exit 2
    ;;
esac

cleanup_kind() { rm -rf backups/staging; }
backup_begin backup 1800

if [ "$TARGET" = off ]; then
  log "BACKUP_TARGET=off: no backup"
  write_status off
  exit 0
fi

if [ -z "${BACKUP_PASSWORD:-}" ]; then
  BACKUP_PASSWORD=$(openssl rand -hex 32)
  [[ $BACKUP_PASSWORD =~ ^[0-9a-f]{64}$ ]] || fail config "the encryption password could not be made"
  # Added on a line of its own; .env stays readable by this user alone.
  if [ -n "$(tail -c 1 .env)" ]; then printf '\n' >>.env; fi
  printf 'BACKUP_PASSWORD=%s\n' "$BACKUP_PASSWORD" >>.env
  chmod 600 .env
  # The repository is made with this password only once .env holds it in full, on the disk.
  [ "$(sed -n 's/^BACKUP_PASSWORD=//p' .env | tail -n 1)" = "$BACKUP_PASSWORD" ] ||
    fail config "the encryption password could not be written to .env"
  sync
  export BACKUP_PASSWORD
  log "made the encryption password of the backups: BACKUP_PASSWORD in .env (never shown)"
fi
restic_setup

STEP=image
ensure_restic_image
STEP=repository
open_repository init

STEP=media
docker volume inspect "$MEDIA_VOLUME" >/dev/null 2>&1 || fail media_volume "the volume $MEDIA_VOLUME does not exist"
# The files of the volume (*.part, being written, left out) and its KB.
media=$(docker run --rm --user "$(id -u):$(id -g)" --network none -v "$MEDIA_VOLUME:/data/media:ro" \
  --entrypoint sh "$RESTIC_IMAGE" -c "find /data/media -type f ! -name '*.part' | wc -l; du -sk /data/media | cut -f 1" 2>"$WORK/media.err") ||
  { log_output "$WORK/media.err"; fail media_count "the files of the volume could not be counted"; }
media_files=$(printf '%s\n' "$media" | sed -n 1p | tr -d ' ')
media_kb=$(printf '%s\n' "$media" | sed -n 2p | tr -d ' ')
if ! is_num "$media_files" || ! is_num "$media_kb"; then fail media_count "the files of the volume could not be counted"; fi

STEP=disk_space
databases_kb=$(live_sql "$DATABASES_KB_SQL")
is_num "$databases_kb" || fail disk_space "the size of the databases is not known"
free=$(free_kb backups)
# The dumps with 1 GB to spare. A local repository, on this disk too, grows by tonight's dumps
# (compressed, they share little with the earlier ones, however large the repository is) and by
# the files of the volume it does not hold yet: the volume less the repository as it is (the new
# files of a day are small next to the 1 GB to spare).
needed=$((databases_kb + 1048576))
if [ "$TARGET" = local ]; then
  repo_kb=$(du -sk backup-repo | cut -f 1)
  is_num "$repo_kb" || fail disk_space "the size of the repository is not known"
  needed=$((needed + databases_kb))
  if [ "$media_kb" -gt "$repo_kb" ]; then needed=$((needed + media_kb - repo_kb)); fi
fi
if ! is_num "$free" || [ "$free" -lt "$needed" ]; then fail disk_space "free ${free} KB, needed ${needed} KB"; fi

STEP=db_dump
rm -rf backups/staging
mkdir -m 700 backups/staging
# Counted before the dump: the restored database has at least these rows.
rows=$(live_sql 'SELECT (SELECT count(*) FROM messages), (SELECT count(*) FROM attachments)')
read -r messages attachments <<<"$rows"
if ! is_num "$messages" || ! is_num "$attachments"; then fail db_dump "the rows could not be counted"; fi
compose exec -T db pg_dump -U amin -d amin --format=custom </dev/null >backups/staging/amin.dump 2>"$WORK/dump.err" ||
  { log_output "$WORK/dump.err"; fail db_dump "pg_dump of the database amin failed"; }

STEP=waha_dump
waha_databases=$(live_sql "SELECT d.datname FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba WHERE r.rolname = 'waha' ORDER BY 1")
waha_count=0
for name in $waha_databases; do
  [[ $name =~ ^[A-Za-z0-9_]+$ ]] || fail waha_dump "a database of the role waha has a name this script does not take"
  compose exec -T db pg_dump -U amin -d "$name" --format=custom </dev/null >"backups/staging/waha-$name.dump" 2>"$WORK/dump.err" ||
    { log_output "$WORK/dump.err"; fail waha_dump "pg_dump of a database of WAHA failed"; }
  waha_count=$((waha_count + 1))
done

printf 'messages=%s\nattachments=%s\nmedia_files=%s\nwaha_databases=%s\n' \
  "$messages" "$attachments" "$media_files" "$waha_count" >backups/staging/counts

STEP=backup
log "backing up to $TARGET: the database, $waha_count database(s) of WAHA, $media_files file(s)"
rc=0
restic_run backup -v "$PWD/backups/staging:/data/db:ro" -v "$MEDIA_VOLUME:/data/media:ro" -- \
  backup --json --quiet --host amin --exclude '*.part' /data/db /data/media || rc=$?
if [ "$rc" != 0 ]; then
  log_output "$WORK/backup.err"
  # 3: a snapshot was made without some files.
  if [ "$rc" = 3 ]; then fail backup_incomplete "restic could not read some files"; fi
  fail backup "restic backup exited with $rc"
fi
summary=$(grep '"message_type":"summary"' "$WORK/backup.out" | tail -n 1 || true)
field() { printf '%s' "$summary" | sed -n "s/.*\"$1\":\"\{0,1\}\([0-9a-f]*\).*/\1/p"; }
snapshot=$(field snapshot_id)
added=$(field data_added)
processed_bytes=$(field total_bytes_processed)
processed_files=$(field total_files_processed)
[ -n "$snapshot" ] || fail backup "restic reported no snapshot"

STEP=forget
restic_run forget -- forget --host amin --keep-daily "$KEEP_DAILY" --quiet ||
  { log_output "$WORK/forget.err"; fail forget "restic forget failed"; }

STATUS_EXTRA=",\"snapshot\":$(json_str "${snapshot:0:8}"),\"bytesAdded\":$(json_num "$added")"
STATUS_EXTRA="$STATUS_EXTRA,\"bytesProcessed\":$(json_num "$processed_bytes"),\"filesProcessed\":$(json_num "$processed_files")"
STATUS_EXTRA="$STATUS_EXTRA,\"messages\":$messages,\"attachments\":$attachments,\"mediaFiles\":$media_files,\"wahaDatabases\":$waha_count"
write_status ok
ping_monitor ok
log "done: snapshot ${snapshot:0:8}, ${added:-0} bytes added of ${processed_bytes:-0}, ${processed_files:-0} files, ${SECONDS} s"

# The first backup to this target (or the first ever): the restore check right away, not on Sunday.
checked=$(grep -o '"target":"[^"]*"' backups/.status-check.json 2>/dev/null | head -n 1 | cut -d '"' -f 4 || true)
if [ "$checked" != "$TARGET" ]; then
  rm -rf backups/staging
  log "the first backup to $TARGET: the restore check runs now"
  exec 8>&-
  bash ./backup-check.sh || true
fi
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm vitest run deploy/test/backup.spec.ts`

Expected: PASS — `Test Files  1 passed (1)`, `Tests  17 passed (17)` (~15 с: каждый тест запускает `bash` с подделками).

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код 0; `Tests  3175 passed (3175)`, `Test Files  315 passed (315)` (+17 тестов, +1 файл); `typecheck` (корневой `tsconfig.json` — и тесты `deploy/`), `eslint`, `prettier`, `pnpm build` — код 0.

- [ ] **Step 7: Коммит**

```bash
git add vitest.config.ts tsconfig.json deploy/vitest.config.ts deploy/test deploy/backup-lib.sh deploy/backup.sh
git commit -m "feat(backup): nightly encrypted restic backup of the database, WAHA's databases and the media volume — local, s3 or off; the password made once and never shown; status.json, monitor ping, crontab, restore by hand (stage 6, part 1)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Проверка восстановления — `backup-check.sh`

`restic check` (5 % данных) → последний снимок: дампы и 20 случайных файлов → одноразовый `postgres:18.6` в своей сети `--internal` (512 МБ, случайный пароль в файле окружения) → `pg_restore --exit-on-error` `amin` и баз WAHA → `node dist/migrate.js` работающего образа → сравнение с работающей базой и с `counts` снимка → SHA-256 файлов против тома → `forget --keep-daily 14 --prune`. Всё временное — в `cleanup_kind` (при любом выходе). Здесь же — тест «первая копия в цель запускает проверку» (до этой задачи `backup.sh` пытался запустить отсутствующий `backup-check.sh` и шёл дальше: `|| true`).

**Files:**
- Create: `deploy/backup-check.sh`, `deploy/test/backup-check.spec.ts`
- Modify: `deploy/test/server.ts` (замена целиком: копирует и `backup-check.sh`)
- Test: `deploy/test/backup-check.spec.ts`

**Interfaces:**
- Consumes: `backup-lib.sh` (задача 1), `counts` снимка, `APP_IMAGE` из `.env`.
- Produces: часть `check` в `status.json` (`snapshot`, `snapshotTime`, `tables`, `migrations`, `messages`, `attachments`, `wahaDatabases`, `mediaFiles`, `filesCompared`, `filesGone`); пинг `amin-backup-check`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `deploy/test/server.ts` целиком на:

```ts
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const DEPLOY = join(import.meta.dirname, '..');
const SCRIPTS = ['backup-lib.sh', 'backup.sh', 'backup-check.sh'];
const FAKES = ['docker', 'flock', 'curl', 'crontab', 'df', 'timeout'];

/** What the server's .env holds before a backup script runs (no backup values yet). */
export const BASE_ENV = [
  'DOMAIN=admin.example.com',
  'POSTGRES_PASSWORD=dbpassword0123456789',
  'APP_IMAGE=ghcr.io/kubatbek-a/amintravel:abc123',
  'CADDY_IMAGE=ghcr.io/kubatbek-a/amintravel-caddy:2.11.7-ratelimit-0.1.0',
];

export interface RunResult {
  status: number | null;
  output: string;
}

/** The status file the scripts write: one part per kind. */
export interface Status {
  version: number;
  backup: Record<string, unknown> | null;
  check: Record<string, unknown> | null;
}

/**
 * /opt/amin in a temporary directory: the backup scripts of this checkout, a .env, and docker,
 * flock, curl, crontab and df replaced by the fakes of test/fakes (their answers follow the files
 * written with `set`).
 */
export class FakeServer {
  readonly root = mkdtempSync(join(tmpdir(), 'amin-backup-'));
  readonly app = join(this.root, 'app');
  readonly fake = join(this.root, 'fake');
  readonly bin = join(this.root, 'bin');

  constructor(env: string[] = BASE_ENV) {
    for (const dir of [this.app, this.fake, this.bin, join(this.root, 'tmp')]) mkdirSync(dir);
    for (const script of SCRIPTS) copyFileSync(join(DEPLOY, script), join(this.app, script));
    for (const fake of FAKES) {
      copyFileSync(join(DEPLOY, 'test', 'fakes', fake), join(this.bin, fake));
      chmodSync(join(this.bin, fake), 0o755);
    }
    this.writeEnv(env);
  }

  writeEnv(lines: string[]): void {
    writeFileSync(join(this.app, '.env'), lines.join('\n') + '\n', { mode: 0o644 });
    chmodSync(join(this.app, '.env'), 0o644);
  }

  /** One answer of the fakes, e.g. `set('waha-databases', 'waha_default')`; `set('lock-busy')`. */
  set(name: string, value = ''): void {
    writeFileSync(join(this.fake, name), value);
  }

  unset(name: string): void {
    rmSync(join(this.fake, name), { force: true });
  }

  run(script: string, args: string[] = [], env: Record<string, string> = {}): RunResult {
    const result = spawnSync('bash', [join(this.app, script), ...args], {
      encoding: 'utf8',
      timeout: 30_000,
      env: {
        PATH: `${this.bin}:${process.env['PATH'] ?? '/usr/bin:/bin'}`,
        HOME: this.root,
        TMPDIR: join(this.root, 'tmp'),
        FAKE_DIR: this.fake,
        ...env,
      },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }

  /** A file of the application directory, as an earlier run would have left it. */
  write(path: string, content: string): void {
    mkdirSync(dirname(join(this.app, path)), { recursive: true });
    writeFileSync(join(this.app, path), content);
  }

  read(path: string): string {
    return readFileSync(join(this.app, path), 'utf8');
  }

  has(path: string): boolean {
    return existsSync(join(this.app, path));
  }

  /** A file the fakes wrote, or '' when they did not. */
  seen(name: string): string {
    const path = join(this.fake, name);
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  }

  /** The docker calls, one line each. */
  calls(): string[] {
    return this.seen('docker.calls').split('\n').filter(Boolean);
  }

  /** The --env-file contents docker got, in order. */
  envFiles(): string[] {
    return readdirSync(this.fake)
      .filter((name) => name.startsWith('env.'))
      .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)))
      .map((name) => readFileSync(join(this.fake, name), 'utf8'));
  }

  status(): Status {
    return JSON.parse(this.read('backups/status.json')) as Status;
  }

  envValue(name: string): string | undefined {
    const line = this.read('.env')
      .split('\n')
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1);
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
```

Создайте `deploy/test/backup-check.spec.ts`:

```ts
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BASE_ENV, FakeServer } from './server.js';

const PASSWORD = 'b'.repeat(64);
const PING_KEY = 'pingkey0123456789';

let server: FakeServer;
afterEach(() => server.remove());

/** A server with a repository and its password: a backup was made before. */
function backedUp(extra: string[] = []): FakeServer {
  const s = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`, ...extra]);
  s.set('repository');
  return s;
}

/** Everything the check made is gone: its container, its network, its directory. */
function expectCleanedUp(s: FakeServer): void {
  const calls = s.calls();
  expect(calls).toContain('rm -f -v amin-backup-check-db');
  expect(calls).toContain('network rm amin-backup-check');
  expect(
    readdirSync(join(s.app, 'backups')).filter((name) => /^check\.[A-Za-z0-9]{6}$/.test(name)),
  ).toEqual([]);
}

describe('backup-check.sh', () => {
  it('restores the latest snapshot into a database of its own, migrates it, compares, then prunes', () => {
    server = backedUp();
    server.set('waha-databases', 'waha_default');
    const result = server.run('backup-check.sh');
    expect(result.status).toBe(0);
    const calls = server.calls();

    expect(calls.find((call) => call.includes(' check '))).toMatch(/ check --read-data-subset 5%$/);
    // Every file under /data/media, not only its first level.
    expect(calls.find((call) => call.includes(' ls '))).toMatch(
      / ls --json --recursive 8f0e1d2c[0-9a-f]{56} \/data\/media$/,
    );
    const restore = calls.find((call) => call.includes(' restore ')) ?? '';
    expect(restore).toMatch(
      /:\/restore restic\/restic:0\.19\.1@sha256:[0-9a-f]{64} restore 8f0e1d2c[0-9a-f]{56} --target \/restore --include \/data\/db /,
    );
    // Five files sampled (the avatar left out), restored next to the dumps.
    expect(server.seen('restored.files').split('\n').filter(Boolean).sort()).toEqual([
      '/data/media/whatsapp/2026/10/f1',
      '/data/media/whatsapp/2026/10/f2',
      '/data/media/whatsapp/2026/10/f3',
      '/data/media/whatsapp/2026/10/f4',
      '/data/media/whatsapp/2026/10/f5',
    ]);

    expect(calls).toContain('network create --internal amin-backup-check');
    expect(calls.find((call) => call.startsWith('run -d '))).toMatch(
      /^run -d --name amin-backup-check-db --network amin-backup-check --env-file \S+ --memory 512m --memory-swap 512m --shm-size 128m --cpu-shares 256 sha256:[0-9a-f]{64}$/,
    );
    expect(calls.filter((call) => call.includes('pg_restore'))).toEqual([
      'exec -i amin-backup-check-db pg_restore -U amin -d amin --exit-on-error',
      'exec -i amin-backup-check-db pg_restore -U amin -d waha_default --exit-on-error',
    ]);
    expect(calls).toContainEqual(expect.stringContaining('CREATE ROLE waha NOLOGIN'));
    expect(calls).toContainEqual(
      expect.stringContaining('CREATE DATABASE "waha_default" OWNER waha'),
    );
    expect(calls.find((call) => call.includes('dist/migrate.js'))).toMatch(
      /^run --rm --network amin-backup-check --env-file \S+ --read-only .* ghcr\.io\/kubatbek-a\/amintravel:abc123 node dist\/migrate\.js$/,
    );
    expect(calls.find((call) => call.includes(' --prune '))).toMatch(
      / forget --host amin --keep-daily 14 --prune --quiet$/,
    );

    // The running database is only read.
    const running = calls.filter(
      (call) => call.startsWith('compose ') && !call.endsWith(' ps -q db'),
    );
    expect(running.length).toBeGreaterThan(0);
    for (const call of running) expect(call).toMatch(/exec -T db psql .* -c SELECT /);

    // The password of the temporary database: in its environment files only.
    const env = server.envFiles();
    const dbEnv = env.find((file) => file.startsWith('POSTGRES_USER=amin\n')) ?? '';
    const password = /POSTGRES_PASSWORD=([0-9a-f]{48})\n/.exec(dbEnv)?.[1] ?? '';
    expect(password).toHaveLength(48);
    expect(env).toContain(
      `DATABASE_URL=postgres://amin:${password}@amin-backup-check-db:5432/amin\nLOG_LEVEL=warn\n`,
    );
    expect(calls.join('\n')).not.toContain(password);
    expect(calls.join('\n')).not.toContain(PASSWORD);
    expect(server.read('backups/check.log')).not.toContain(password);

    expect(server.status().check).toMatchObject({
      outcome: 'ok',
      target: 'local',
      error: null,
      snapshot: '8f0e1d2c',
      snapshotTime: '2026-10-16T21:00:05.123456789Z',
      tables: 41,
      migrations: 36,
      messages: 12,
      attachments: 3,
      wahaDatabases: 1,
      mediaFiles: 6,
      filesCompared: 5,
      filesGone: 0,
    });
    expect(server.read('backups/check.log')).toMatch(/check: done: snapshot 8f0e1d2c restores/);
    expectCleanedUp(server);
  });

  it('a damaged repository fails with repo_check, pings /fail and starts nothing', () => {
    server = backedUp([`MONITOR_PING_KEY=${PING_KEY}`]);
    server.set('fail-check');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'repo_check' });
    expect(server.read('backups/check.log')).toContain('Fatal: repository contains errors');
    expect(server.seen('curl.config')).toContain(
      `url = "https://hc-ping.com/${PING_KEY}/amin-backup-check/fail"\n`,
    );
    expect(server.calls().some((call) => call.startsWith('network create'))).toBe(false);
  });

  it('fewer rows than the backup counted: rows, and everything temporary removed', () => {
    server = backedUp();
    server.set('restored-rows', '11 3');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'rows' });
    expect(server.calls().some((call) => call.includes(' --prune '))).toBe(false);
    expectCleanedUp(server);
  });

  it('tables or migrations other than in the running database: schema', () => {
    server = backedUp();
    server.set('restored-schema', '40 36');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'schema' });
    expect(server.read('backups/check.log')).toContain(
      'restored: 40 tables and 36 migrations, running: 41 and 36',
    );
    expectCleanedUp(server);
  });

  it('failed migrations of the running image: migrate', () => {
    server = backedUp();
    server.set('migrate-rc', '1');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'migrate' });
    expectCleanedUp(server);
  });

  it('a restored file other than in the volume: media_hash', () => {
    server = backedUp();
    server.set('hashes', '4 1 0');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'media_hash' });
    expectCleanedUp(server);
  });

  it('fewer files in the snapshot than the backup counted: media_count', () => {
    server = backedUp();
    server.set('counts', 'messages=12\nattachments=3\nmedia_files=9\nwaha_databases=0\n');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'media_count' });
  });

  it('no password yet: no_password; no repository: no_repository', () => {
    server = new FakeServer();
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'no_password' });

    server.writeEnv([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'no_repository' });
    expect(server.calls().some((call) => / init$/.test(call))).toBe(false);
  });

  it('keeps the part of the backup in status.json', () => {
    server = backedUp();
    server.write('backups/.status-backup.json', '{"outcome":"ok","target":"local"}\n');
    expect(server.run('backup-check.sh').status).toBe(0);
    expect(server.status()).toMatchObject({
      version: 1,
      backup: { outcome: 'ok', target: 'local' },
      check: { outcome: 'ok' },
    });
  });

  it('runs the restore check right after the first backup to a target, and not after the next', () => {
    server = new FakeServer([...BASE_ENV, `BACKUP_PASSWORD=${PASSWORD}`]);
    expect(server.run('backup.sh').status).toBe(0);
    expect(server.status().check).toMatchObject({ outcome: 'ok', target: 'local' });
    const checks = () =>
      server.calls().filter((call) => call.includes(' check --read-data-subset'));
    expect(checks()).toHaveLength(1);

    expect(server.run('backup.sh').status).toBe(0);
    expect(checks()).toHaveLength(1);
  });

  it('removes the directory a killed check left, and keeps its log', () => {
    server = backedUp();
    server.write('backups/check.Ab12Cd/data/db/amin.dump', 'old');
    server.write('backups/check.log', 'earlier\n');
    expect(server.run('backup-check.sh').status).toBe(0);
    expect(server.has('backups/check.Ab12Cd')).toBe(false);
    expect(server.read('backups/check.log')).toContain('earlier');
  });

  it('a pg_restore error: its line of the log without the client text', () => {
    server = backedUp();
    server.set('pg-restore-rc', '1');
    expect(server.run('backup-check.sh').status).toBe(1);
    expect(server.status().check).toMatchObject({ outcome: 'failed', error: 'restore_db' });
    const log = server.read('backups/check.log');
    expect(log).toContain('COPY messages, line 3');
    expect(log).not.toContain('secret text of a client');
    expect(log).toContain('DETAIL: …');
    expect(log).not.toContain('secret row of a client');
  });

  it('does nothing with BACKUP_TARGET=off', () => {
    server = new FakeServer([...BASE_ENV, 'BACKUP_TARGET=off']);
    expect(server.run('backup-check.sh').status).toBe(0);
    expect(server.calls()).toEqual([]);
    expect(server.status().check).toMatchObject({ outcome: 'off' });
  });
});
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm vitest run deploy/test/backup-check.spec.ts deploy/test/backup.spec.ts`

Expected: FAIL — 30 из 30: `Error: ENOENT: … copyfile '…/deploy/backup-check.sh'` (тесты `backup.sh` тоже: `FakeServer` копирует и `backup-check.sh`). `Test Files  2 failed (2)`, `Tests  30 failed (30)`.

- [ ] **Step 3: Скрипт проверки**

Создайте `deploy/backup-check.sh`:

```bash
#!/usr/bin/env bash
# The weekly restore check of the backups (stage 6, part 1):  backup-check.sh
#
# Run on Sundays at 21:30 UTC by the crontab of the user `deploy` (deploy.sh installs it), and by
# backup.sh right after the first backup to a target, in /opt/amin. Nothing here writes to the
# running database or the volume `media`: they are only read (counts, and 20 files compared).
#   1. waits up to an hour for a backup or a deploy that runs (one at a time);
#   2. `restic check`, reading 5 % of the data of the repository;
#   3. restores the latest snapshot's dumps and 20 random files of `media` (avatars left out: they
#      are replaced in place) into a temporary directory under backups/;
#   4. starts a PostgreSQL of its own (the image of the running database, 512 MB, a network of its own with no way out,
#      a random password) and restores the dumps into it: `amin` and the databases of WAHA;
#   5. runs the migrations of the running image (APP_IMAGE) on the restored database;
#   6. compares: tables and migrations as in the running database; at least the rows of messages
#      and attachments the backup counted; at least the files of `media` it counted; the 20 files
#      the same as in the volume (a file no longer there is not a difference);
#   7. on success keeps 14 daily snapshots and prunes the rest (`forget --prune`);
#   8. removes everything temporary, whatever the outcome; records the outcome in
#      backups/status.json and pings the monitor (amin-backup-check) when MONITOR_PING_KEY is set.
#
# Exit code 0: the backup restores, or BACKUP_TARGET=off; 75: the lock stayed held; 1: failed — the
# code is in backups/status.json and backups/check.log.
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck disable=SC1091
. ./backup-lib.sh

[ $# -eq 0 ] || {
  echo "usage: backup-check.sh" >&2
  exit 2
}

CHECK_NAME="${PROJECT}-backup-check"
RESTORE_DIR=''
DATABASE_MADE=0
remove_database() {
  docker rm -f -v "$CHECK_NAME-db" >/dev/null 2>&1 || true
  docker network rm "$CHECK_NAME" >/dev/null 2>&1 || true
}
cleanup_kind() {
  if [ "$DATABASE_MADE" = 1 ]; then remove_database; fi
  if [ -n "$RESTORE_DIR" ]; then rm -rf "$RESTORE_DIR"; fi
}
backup_begin check 3600
# Left over by a check that was killed (its dumps): removed under the lock. Not check.log.
find backups -maxdepth 1 -type d -name 'check.??????' -exec rm -rf {} +

if [ "$TARGET" = off ]; then
  log "BACKUP_TARGET=off: nothing to check"
  write_status off
  exit 0
fi
[ -n "${BACKUP_PASSWORD:-}" ] || fail no_password "BACKUP_PASSWORD is not in .env: no backup was made yet"
[ -n "${APP_IMAGE:-}" ] || fail config "APP_IMAGE is not in .env"
restic_setup

STEP=image
ensure_restic_image
STEP=repository
open_repository existing

STEP=repo_check
log "checking the repository ($TARGET), reading 5% of its data"
rc=0
restic_run check -- check --read-data-subset 5% || rc=$?
if [ "$rc" != 0 ]; then
  log_output "$WORK/check.err"
  fail repo_check "restic check exited with $rc"
fi

STEP=snapshot
restic_run snapshots -- snapshots --host amin --latest 1 --json ||
  { log_output "$WORK/snapshots.err"; fail snapshot "the snapshots could not be listed"; }
snapshot=$(grep -o '"id":"[0-9a-f]*"' "$WORK/snapshots.out" | head -n 1 | cut -d '"' -f 4 || true)
snapshot_time=$(grep -o '"time":"[^"]*"' "$WORK/snapshots.out" | head -n 1 | cut -d '"' -f 4 || true)
[ -n "$snapshot" ] || fail no_snapshot "the repository holds no snapshot of this server"

STEP=disk_space
databases_kb=$(live_sql "$DATABASES_KB_SQL")
is_num "$databases_kb" || fail disk_space "the size of the databases is not known"
free=$(free_kb backups)
# The dumps, the restored databases and 1 GB to spare.
needed=$((databases_kb * 2 + 1048576))
is_num "$free" && [ "$free" -ge "$needed" ] || fail disk_space "free ${free} KB, needed ${needed} KB"

STEP=sample
restic_run ls -- ls --json --recursive "$snapshot" /data/media ||
  { log_output "$WORK/ls.err"; fail sample "the files of the snapshot could not be listed"; }
grep '"type":"file"' "$WORK/ls.out" | grep -o '"path":"/data/media/[^"]*"' | cut -d '"' -f 4 >"$WORK/media.list" || true
snapshot_files=$(wc -l <"$WORK/media.list" | tr -d ' ')
grep -v '/avatars/' "$WORK/media.list" | awk 'BEGIN { srand() } { print rand() "\t" $0 }' |
  sort -n | head -n 20 | cut -f 2- >"$WORK/sample.list" || true
sampled=$(wc -l <"$WORK/sample.list" | tr -d ' ')

STEP=restore
RESTORE_DIR=$(mktemp -d "$PWD/backups/check.XXXXXX")
set -- --include /data/db
while IFS= read -r path; do set -- "$@" --include "$path"; done <"$WORK/sample.list"
log "restoring snapshot ${snapshot:0:8}: the dumps and $sampled of $snapshot_files files"
rc=0
restic_run restore -v "$RESTORE_DIR:/restore" -- restore "$snapshot" --target /restore "$@" || rc=$?
if [ "$rc" != 0 ]; then
  log_output "$WORK/restore.err"
  fail restore "restic restore exited with $rc"
fi
dumps="$RESTORE_DIR/data/db"
[ -f "$dumps/amin.dump" ] || fail restore "the snapshot holds no dump of the database"
expected_messages=$(sed -n 's/^messages=//p' "$dumps/counts" 2>/dev/null || true)
expected_attachments=$(sed -n 's/^attachments=//p' "$dumps/counts" 2>/dev/null || true)
expected_media=$(sed -n 's/^media_files=//p' "$dumps/counts" 2>/dev/null || true)
if ! is_num "$expected_messages" || ! is_num "$expected_attachments" || ! is_num "$expected_media"; then
  fail restore "the snapshot holds no counts"
fi

STEP=database
# Left over by a check that was killed: removed first.
remove_database
DATABASE_MADE=1
docker network create --internal "$CHECK_NAME" >/dev/null 2>"$WORK/network.err" ||
  { log_output "$WORK/network.err"; fail database "the network of the check could not be made"; }
CHECK_DB_PASSWORD=$(openssl rand -hex 24)
export CHECK_DB_PASSWORD
(
  umask 077
  printf 'POSTGRES_USER=amin\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=amin\n' "$CHECK_DB_PASSWORD" >"$WORK/db.env"
  printf 'DATABASE_URL=postgres://amin:%s@%s-db:5432/amin\nLOG_LEVEL=warn\n' "$CHECK_DB_PASSWORD" "$CHECK_NAME" >"$WORK/migrate.env"
)
# The image of the running database, by its ID: the same version as the one backed up.
db_image=$(docker inspect --format '{{.Image}}' "$(compose ps -q db)") ||
  fail database "the image of the running database is not known"
docker run -d --name "$CHECK_NAME-db" --network "$CHECK_NAME" --env-file "$WORK/db.env" \
  --memory 512m --memory-swap 512m --shm-size 128m --cpu-shares 256 "$db_image" >/dev/null 2>"$WORK/db.err" ||
  { log_output "$WORK/db.err"; fail database "the database of the check did not start"; }
ready=0
for _ in $(seq 1 90); do
  # Over TCP: ready once the image's first-start initialisation is over.
  if docker exec "$CHECK_NAME-db" pg_isready -q -h 127.0.0.1 -U amin -d amin >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[ "$ready" = 1 ] || fail database "the database of the check was not ready in 90 s"
check_sql() { docker exec "$CHECK_NAME-db" psql -U amin -d amin -X -A -t -q -F ' ' -v ON_ERROR_STOP=1 -c "$1" </dev/null; }

STEP=restore_db
docker exec -i "$CHECK_NAME-db" pg_restore -U amin -d amin --exit-on-error <"$dumps/amin.dump" 2>"$WORK/pg_restore.err" ||
  { log_output "$WORK/pg_restore.err"; fail restore_db "pg_restore of the database amin failed"; }
waha_restored=0
for dump in "$dumps"/waha-*.dump; do
  [ -e "$dump" ] || continue
  name=$(basename "$dump" .dump)
  name=${name#waha-}
  [[ $name =~ ^[A-Za-z0-9_]+$ ]] || fail restore_db "a dump of WAHA has a name this script does not take"
  if [ "$waha_restored" = 0 ]; then check_sql 'CREATE ROLE waha NOLOGIN' >/dev/null; fi
  check_sql "CREATE DATABASE \"$name\" OWNER waha" >/dev/null
  docker exec -i "$CHECK_NAME-db" pg_restore -U amin -d "$name" --exit-on-error <"$dump" 2>"$WORK/pg_restore.err" ||
    { log_output "$WORK/pg_restore.err"; fail restore_db "pg_restore of a database of WAHA failed"; }
  waha_restored=$((waha_restored + 1))
done

STEP=migrate
docker run --rm --network "$CHECK_NAME" --env-file "$WORK/migrate.env" --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges:true --memory 384m --memory-swap 384m "$APP_IMAGE" node dist/migrate.js \
  >"$WORK/migrate.out" 2>&1 ||
  { log_output "$WORK/migrate.out"; fail migrate "the migrations of the running image failed on the restored database"; }

STEP=counts
schema_sql="SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('public', 'drizzle')), (SELECT count(*) FROM drizzle.__drizzle_migrations)"
restored_schema=$(check_sql "$schema_sql")
running_schema=$(live_sql "$schema_sql")
restored_rows=$(check_sql 'SELECT (SELECT count(*) FROM messages), (SELECT count(*) FROM attachments)')
read -r tables migrations <<<"$restored_schema"
read -r running_tables running_migrations <<<"$running_schema"
read -r messages attachments <<<"$restored_rows"
[ "$tables" = "$running_tables" ] && [ "$migrations" = "$running_migrations" ] ||
  fail schema "restored: $tables tables and $migrations migrations, running: $running_tables and $running_migrations"
is_num "$messages" && is_num "$attachments" && [ "$messages" -ge "$expected_messages" ] &&
  [ "$attachments" -ge "$expected_attachments" ] ||
  fail rows "restored: $messages messages and $attachments attachments, the backup counted $expected_messages and $expected_attachments"

STEP=media
[ "$snapshot_files" -ge "$expected_media" ] ||
  fail media_count "the snapshot holds $snapshot_files files, the backup counted $expected_media"
same=0
differ=0
gone=0
if [ "$sampled" -gt 0 ]; then
  set --
  while IFS= read -r path; do set -- "$@" "${path#/data/media/}"; done <"$WORK/sample.list"
  # shellcheck disable=SC2016
  hashes=$(docker run --rm --user "$(id -u):$(id -g)" --network none -v "$RESTORE_DIR:/restored:ro" \
    -v "$MEDIA_VOLUME:/live:ro" --entrypoint sh "$RESTIC_IMAGE" -c '
      same=0 differ=0 gone=0
      for p in "$@"; do
        if [ ! -f "/live/$p" ]; then gone=$((gone + 1))
        elif [ "$(sha256sum <"/restored/data/media/$p")" = "$(sha256sum <"/live/$p")" ]; then same=$((same + 1))
        else differ=$((differ + 1)); fi
      done
      echo "$same $differ $gone"' sh "$@" 2>"$WORK/hashes.err") ||
    { log_output "$WORK/hashes.err"; fail media_hash "the files could not be compared"; }
  read -r same differ gone <<<"$hashes"
  is_num "$same" && [ "$differ" = 0 ] ||
    fail media_hash "$differ of $sampled restored files differ from the volume"
fi

STEP=prune
log "keeping $KEEP_DAILY daily snapshots, pruning the rest"
restic_run prune -- forget --host amin --keep-daily "$KEEP_DAILY" --prune --quiet ||
  { log_output "$WORK/prune.err"; fail prune "restic forget --prune failed"; }

STATUS_EXTRA=",\"snapshot\":$(json_str "${snapshot:0:8}"),\"snapshotTime\":$(json_str "$snapshot_time")"
STATUS_EXTRA="$STATUS_EXTRA,\"tables\":$(json_num "$tables"),\"migrations\":$(json_num "$migrations")"
STATUS_EXTRA="$STATUS_EXTRA,\"messages\":$messages,\"attachments\":$attachments,\"wahaDatabases\":$waha_restored"
STATUS_EXTRA="$STATUS_EXTRA,\"mediaFiles\":$snapshot_files,\"filesCompared\":$same,\"filesGone\":$(json_num "$gone")"
write_status ok
ping_monitor ok
log "done: snapshot ${snapshot:0:8} restores — $tables tables, $migrations migrations, $messages messages, $attachments attachments, $waha_restored database(s) of WAHA, $same of $sampled files the same ($gone gone), ${SECONDS} s"
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm vitest run deploy/test/backup-check.spec.ts deploy/test/backup.spec.ts`

Expected: PASS — `Test Files  2 passed (2)`, `Tests  30 passed (30)` (~22 с).

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: `Tests  3188 passed (3188)`, `Test Files  316 passed (316)`; в полном прогоне упали по времени известные `channel-pipeline.int-spec.ts` (2), `message-sender.int-spec.ts` (16), `waha-pipeline.int-spec.ts` (1) — отдельно все три файла прошли (`Tests  32 passed (32)`), затем `pnpm build` — код 0; `typecheck`, `eslint`, `prettier` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add deploy/backup-check.sh deploy/test/server.ts deploy/test/backup-check.spec.ts
git commit -m "feat(backup): weekly restore check — restic check, the latest snapshot into a throwaway PostgreSQL on its own network, the running image's migrations, counts and file hashes compared, then prune (stage 6, part 1)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Выкладка — скрипты копий в релизе, общая блокировка, crontab, workflow, `env.example`

- `deploy.sh`: `RELEASE_FILES` + `backup-lib.sh`, `backup.sh`, `backup-check.sh` (принимаются из `incoming/` и возвращаются при отказе, как прочие; возврат — копией и переименованием, как приём: `backup.sh`, ждущий `.backup.lock`, дочитывает открытый им файл, а не переписанный на месте); до правок `.env` (пароль копий дописывается в `.env` и не должен теряться при `sed -i`), своей копии базы и миграций берёт `.backup.lock` (ждёт до 15 минут — иначе отказ, работающий релиз остаётся): миграция иначе ждала бы `pg_dump` ночной копии и сдавалась бы через 10 с (`MIGRATE_LOCK_TIMEOUT`); после переключения (`accepted=1`) — `bash backup.sh install-cron` (сбой — строка `WARNING` в `deploy.log`, не отказ).
- `.github/workflows/deploy.yml`: `scp` трёх скриптов в `incoming/`.
- `setup-server.sh`: пакет `cron` для нового сервера (на Ubuntu он обычно уже есть — координатор проверяет после выкладки).
- `env.example`: имена `BACKUP_*` и `MONITOR_PING_KEY` с пояснением, без значений.
- `compose.yaml`: только комментарии (сессия WAHA и том `media` — в ночных копиях).
- Тест `release-files.spec.ts`: всё, что `deploy.sh` берёт из `incoming/`, workflow загружает и это есть в репозитории; каждый `deploy/*.sh` проходит `bash -n`.

**Files:**
- Create: `deploy/test/release-files.spec.ts`
- Modify: `deploy/deploy.sh`, `deploy/compose.yaml`, `deploy/setup-server.sh`, `deploy/env.example`, `.github/workflows/deploy.yml` (правка скриптом)
- Test: `deploy/test/release-files.spec.ts`

- [ ] **Step 1: Написать падающий тест**

Создайте `deploy/test/release-files.spec.ts`:

```ts
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DEPLOY = join(import.meta.dirname, '..');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
const workflow = readFileSync(join(DEPLOY, '..', '.github', 'workflows', 'deploy.yml'), 'utf8');

/** RELEASE_FILES of deploy.sh: what a deploy takes in from incoming/. */
function releaseFiles(): string[] {
  const match = /^RELEASE_FILES=\(([^)]*)\)$/m.exec(deploySh);
  return (match?.[1] ?? '').split(/\s+/).filter(Boolean);
}

/** The files the workflow «Deploy» uploads to /opt/amin/incoming/. */
function uploadedFiles(): string[] {
  const files: string[] = [];
  for (const line of workflow.split('\n')) {
    if (!line.trim().startsWith('scp ')) continue;
    const to = /"\$target:\/opt\/amin\/incoming\/([^"]*)"/.exec(line)?.[1] ?? '';
    for (const word of line.trim().split(/\s+/)) {
      if (word.startsWith('deploy/'))
        files.push(to + word.slice('deploy/'.length).replace(/^.*\//, ''));
    }
  }
  return files.sort();
}

describe('the release files', () => {
  it('deploy.sh takes in the backup scripts', () => {
    expect(releaseFiles()).toEqual([
      'compose.yaml',
      'caddy/Caddyfile',
      'deploy.sh',
      'backup-lib.sh',
      'backup.sh',
      'backup-check.sh',
    ]);
  });

  it('the workflow uploads every file deploy.sh takes in, and each is in the repository', () => {
    expect(uploadedFiles()).toEqual([...releaseFiles()].sort());
    for (const file of releaseFiles()) expect(existsSync(join(DEPLOY, file))).toBe(true);
  });

  it('a refused deploy puts its files back by a rename: a backup.sh waiting for the lock reads on in the file it opened', () => {
    const body = /^restore_files\(\) \{\n([\s\S]*?)\n\}$/m.exec(deploySh)?.[1] ?? '';
    expect(body).toMatch(/cp -p "previous\/[^"]+" "\$file\.new"/);
    expect(body).toMatch(/mv -f "\$file\.new" "\$file"/);
  });

  it('every script of deploy/ is valid bash', () => {
    const scripts = readdirSync(DEPLOY).filter((name) => name.endsWith('.sh'));
    expect(scripts.length).toBeGreaterThanOrEqual(5);
    for (const script of scripts) {
      const result = spawnSync('bash', ['-n', join(DEPLOY, script)], { encoding: 'utf8' });
      expect({ script, status: result.status, stderr: result.stderr }).toEqual({
        script,
        status: 0,
        stderr: '',
      });
    }
  });
});
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm vitest run deploy/test/release-files.spec.ts`

Expected: FAIL — 2 из 4: `deploy.sh takes in the backup scripts` — `AssertionError: expected [ 'compose.yaml', …(2) ] to deeply equal [ 'compose.yaml', …(5) ]`; `a refused deploy puts its files back by a rename…` — `AssertionError: expected '  for file in "${RELEASE_FILES[@]}"; …' to match /cp -p "previous\/[^"]+" "\$file\.new"/`. Два других (workflow загружает всё, что берёт `deploy.sh`; `bash -n` каждого скрипта) проходят и до правки — они сторожат согласованность дальше. `Test Files  1 failed (1)`, `Tests  2 failed | 2 passed (4)`.

- [ ] **Step 3: Скрипты копий — в релиз, блокировка, crontab, workflow**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

edits = [
    (
        Path('deploy/deploy.sh'),
        """# The workflow uploads the release's compose.yaml, caddy/Caddyfile and deploy.sh into
# /opt/amin/incoming/ and runs incoming/deploy.sh with both images by digest""",
        """# The workflow uploads the release's compose.yaml, caddy/Caddyfile, deploy.sh and the backup
# scripts (backup-lib.sh, backup.sh, backup-check.sh) into
# /opt/amin/incoming/ and runs incoming/deploy.sh with both images by digest""",
    ),
    (
        Path('deploy/deploy.sh'),
        """#   4. backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);""",
        """#   4. waits up to 15 minutes for a nightly backup or restore check that runs (backup.sh and
#      backup-check.sh share .backup.lock with it: the migrations never wait for their pg_dump);
#      backs up the database (custom-format pg_dump; the last 7 are kept; refused when the disk
#      cannot hold two more);""",
    ),
    (
        Path('deploy/deploy.sh'),
        """#   8. records the images (and the Caddyfile's hash) in .env, recreates Caddy when its""",
        """#   8. records the images (and the Caddyfile's hash) in .env, writes the crontab of the nightly
#      backup and the weekly restore check (backup.sh install-cron), recreates Caddy when its""",
    ),
    (
        Path('deploy/deploy.sh'),
        """RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh)""",
        """RELEASE_FILES=(compose.yaml caddy/Caddyfile deploy.sh backup-lib.sh backup.sh backup-check.sh)""",
    ),
    (
        Path('deploy/deploy.sh'),
        """restore_files() {
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\\//_}" ]; then cp -p "previous/${file//\\//_}" "$file"; fi
  done
}""",
        """restore_files() {
  # Copy, then rename, as when they were taken in: a backup.sh that waits for .backup.lock reads on
  # in the file it opened, not in one rewritten under it.
  for file in "${RELEASE_FILES[@]}"; do
    if [ -f "previous/${file//\\//_}" ]; then
      cp -p "previous/${file//\\//_}" "$file.new"
      mv -f "$file.new" "$file"
    fi
  done
}""",
    ),
    (
        Path('deploy/deploy.sh'),
        """if [ "$WHATSAPP" = 1 ]; then
  [ -n "${WAHA_API_KEY""",
        """# A nightly backup or restore check and this deploy never run together: the migrations would wait
# for the backup's pg_dump and give up after 10 s. Held until the deploy ends,
# and no line of .env is rewritten while a backup appends its password.
exec 7>.backup.lock
flock -w 900 7 || refuse "a backup or restore check is still running after 15 minutes"

if [ "$WHATSAPP" = 1 ]; then
  [ -n "${WAHA_API_KEY""",
    ),
    (
        Path('deploy/deploy.sh'),
        """accepted=1
""",
        """accepted=1
# The nightly backup and the weekly restore check of this release: the crontab of this user, its
# lines written anew. Without cron the release still serves — without backups.
bash backup.sh install-cron || log "WARNING: the crontab of the backups was not written: no nightly backups"
""",
    ),
    (
        Path('deploy/compose.yaml'),
        """  # own (deploy.sh creates it), never in the backups of deploy.sh (they copy the database `amin`).""",
        """  # own (deploy.sh creates it): in the nightly backups (backup.sh), not in those deploy.sh makes
  # before a release (they copy the database `amin`).""",
    ),
    (
        Path('deploy/compose.yaml'),
        """  # The files of messages (media.fetch), until the S3 storage replaces it.""",
        """  # The files of messages (media.fetch); in the nightly backups (backup.sh).""",
    ),
    (
        Path('deploy/setup-server.sh'),
        """apt-get install -yq docker.io docker-compose-v2 ufw unattended-upgrades openssl curl""",
        """# cron runs the nightly backups (backup.sh).
apt-get install -yq docker.io docker-compose-v2 ufw unattended-upgrades openssl curl cron""",
    ),
    (
        Path('.github/workflows/deploy.yml'),
        """          scp "${ssh_opts[@]}" deploy/compose.yaml deploy/deploy.sh "$target:/opt/amin/incoming/\"""",
        """          scp "${ssh_opts[@]}" deploy/compose.yaml deploy/deploy.sh deploy/backup-lib.sh deploy/backup.sh deploy/backup-check.sh "$target:/opt/amin/incoming/\"""",
    ),
    (
        Path('deploy/env.example'),
        """# OPENAI_API_KEY=
""",
        """# OPENAI_API_KEY=

# Backups (stage 6; README, «Резервные копии»): backup.sh every night, backup-check.sh on Sundays.
# BACKUP_TARGET: local (the default: /opt/amin/backup-repo on this disk — no guard against the loss
# of the server), s3 or off. BACKUP_PASSWORD encrypts them: backup.sh makes it on its first run and
# never shows it; the owner keeps a copy outside the server — without it no backup can be read.
# For s3 all four BACKUP_S3_* (Backblaze B2: the S3 endpoint of the bucket's region, a private
# bucket, an application key for that bucket alone), written by the owner. A change of the target
# needs no deploy: the next backup goes there (the first one in full) and is checked at once.
# BACKUP_TARGET=local
# BACKUP_PASSWORD=
# BACKUP_S3_ENDPOINT=https://s3.eu-central-003.backblazeb2.com
# BACKUP_S3_BUCKET=
# BACKUP_S3_ACCESS_KEY_ID=
# BACKUP_S3_SECRET_ACCESS_KEY=
# The external monitor (Healthchecks.io): the ping key of the project. The backups ping
# amin-backup and amin-backup-check; unset, nothing is pinged.
# MONITOR_PING_KEY=
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('deploy files updated')
PY
```

Expected: `deploy files updated`.

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `pnpm vitest run deploy/test`

Expected: PASS — `Test Files  3 passed (3)`, `Tests  34 passed (34)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: `Tests  3192 passed (3192)`, `Test Files  317 passed (317)`; в полном прогоне упал по времени известный `waha-pipeline.int-spec.ts › answers in the order of a person` — отдельно 4 из 4, затем `pnpm build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add deploy/deploy.sh deploy/compose.yaml deploy/setup-server.sh deploy/env.example .github/workflows/deploy.yml deploy/test/release-files.spec.ts
git commit -m "feat(deploy): the backup scripts ship with each release; a deploy waits for a running backup before its pg_dump and migrations and writes the crontab of the backups (stage 6, part 1)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Локальная проверка на стеке `amin-local` (настоящие Docker, restic, PostgreSQL, S3)

Без кода и коммита: числа — в этот план (задача 5). В macOS нет `flock` (util-linux, на сервере он есть): стек получает замену на perl с той же семантикой (`bin/flock`). Стек — как в README («Локальная проверка стека»), проект `amin-local` (база разработки `amin-db-1` не затрагивается), без Caddy. S3 — `rclone serve s3` на `127.0.0.1:9900` (restic в контейнере ходит на `host.docker.internal`). Все значения `.env` стека — случайные, только для этой проверки; ни одно не печатается.

- [ ] **Step 1: Образ приложения**

Run: `docker build -t amin:local . >"$S/s6p1-build.log" 2>&1; echo "build: $?"`

Expected: `build: 0`. Прогон: `build: 0`, 1 мин 38 с.

- [ ] **Step 2: Стек, база WAHA и файлы тома**

Run:

```bash
STACK=$S/s6p1-stack
rm -rf "$STACK" && mkdir -p "$STACK"
cp deploy/compose.yaml deploy/backup-lib.sh deploy/backup.sh deploy/backup-check.sh "$STACK/"
printf 'DOMAIN=localhost\nPOSTGRES_PASSWORD=%s\nAPP_IMAGE=amin:local\nCADDY_IMAGE=caddy:unused\n' "$(openssl rand -hex 16)" >"$STACK/.env"
chmod 600 "$STACK/.env"
# macOS has no flock (util-linux): the same lock with perl — on the open file description of the
# script's descriptor, so it holds after perl exits, as flock(1) does.
mkdir "$STACK/bin"
cat >"$STACK/bin/flock" <<'SHIM'
#!/bin/sh
exec perl -e 'use Fcntl ":flock"; my ($w, $fd) = @ARGV; open(my $fh, ">&=", $fd) or exit 1;
  my $end = time + $w; until (flock($fh, LOCK_EX | LOCK_NB)) { exit 1 if time >= $end; sleep 1 } exit 0' "$2" "$3"
SHIM
chmod 755 "$STACK/bin/flock"
cd "$STACK"
docker compose -p amin-local --env-file .env up -d --wait db web worker >/dev/null 2>&1 && echo "stack: up"
docker compose -p amin-local --env-file .env exec -T db psql -q -U amin -d amin -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE waha LOGIN CREATEDB PASSWORD '$(openssl rand -hex 16)'" -c 'CREATE DATABASE waha_default OWNER waha'
docker compose -p amin-local --env-file .env exec -T db psql -q -U amin -d waha_default -v ON_ERROR_STOP=1 \
  -c 'SET ROLE waha' -c 'CREATE TABLE sessions (id text PRIMARY KEY, data bytea)' \
  -c "INSERT INTO sessions SELECT 's' || i, decode(md5(random()::text), 'hex') FROM generate_series(1, 50) i"
docker run --rm -v amin-local_media:/m --entrypoint sh restic/restic:0.19.1@sha256:136600b6ff6843d61d355f7f71f460a166429f35de6fd11b568fece3c9a4d510 -c '
  mkdir -p /m/whatsapp/2026/10 /m/whatsapp/avatars
  i=1; while [ $i -le 30 ]; do head -c 20000 /dev/urandom >/m/whatsapp/2026/10/f$i; i=$((i + 1)); done
  head -c 5000 /dev/urandom >/m/whatsapp/avatars/c1
  head -c 100 /dev/urandom >/m/whatsapp/2026/10/f31.0123456789ab.part
  chown -R 1000:1000 /m' && echo "media: 31 files and one .part"
```

Expected: `stack: up`, `media: 31 files and one .part`. Прогон: `stack: up`, `media: 31 files and one .part`.

- [ ] **Step 3: Копия в `local` (первая — с проверкой восстановления); пароль и ключи не видны в `ps`**

Run (из `$STACK`; `ps` опрашивается каждые 0,05 с всё время копии и проверки):

```bash
( while :; do ps -axww -o args=; sleep 0.05; done ) >ps-local.txt 2>/dev/null &
sampler=$!
time PATH="$PWD/bin:$PATH" COMPOSE_PROJECT_NAME=amin-local bash backup.sh >/dev/null 2>&1; echo "backup: $?"
kill "$sampler"
pw=$(sed -n 's/^BACKUP_PASSWORD=//p' .env)
echo "password: ${#pw} chars; ps samples with restic: $(grep -c 'restic/restic' ps-local.txt); with the password: $(grep -cF "$pw" ps-local.txt); in the logs: $(cat backups/*.log | grep -cF "$pw")"
python3 -c 'import json; s = json.load(open("backups/status.json")); print({k: {f: s[k][f] for f in s[k] if f not in ("startedAt", "finishedAt", "lastOkAt")} for k in ("backup", "check")})'
du -sh backup-repo | cut -f1
```

Expected: `backup: 0`; пароль 64 знака; образцов `ps` с `restic/restic` > 0, с паролем — 0, в журналах — 0; `backup` и `check` — `outcome: ok`, `target: local`, `error: None`. Прогон: `backup: 0` за 21,0 с (копия 8 с, проверка 13 с); пароль 64 знака; образцов `ps` с `restic/restic` — 97, с паролем — 0, в журналах — 0; `backup`: `snapshot` 145758c4, `bytesAdded` 789969, `filesProcessed` 34 (дампы, `counts`, 31 файл — `.part` не вошёл), `mediaFiles` 31, `wahaDatabases` 1; `check`: `tables` 36, `migrations` 36, `wahaDatabases` 1, `mediaFiles` 31, `filesCompared` 20, `filesGone` 0; репозиторий — 648 КБ. Журнал копии — пять строк: пароль создан (never shown), репозиторий создан, копия, `done`, «the first backup to local: the restore check runs now».

- [ ] **Step 4: Копия при остановленных web и worker**

Run:

```bash
docker compose -p amin-local --env-file .env stop web worker >/dev/null 2>&1
PATH="$PWD/bin:$PATH" COMPOSE_PROJECT_NAME=amin-local bash backup.sh >/dev/null 2>&1; echo "backup with web and worker stopped: $?"
docker compose -p amin-local --env-file .env start web worker >/dev/null 2>&1
grep -o '"backup":{"outcome":"[a-z]*"' backups/status.json
```

Expected: `backup with web and worker stopped: 0`, `"backup":{"outcome":"ok"`. Прогон: `backup with web and worker stopped: 0`, `"backup":{"outcome":"ok"`.

- [ ] **Step 5: Испорченный репозиторий — проверка падает с кодом**

Run:

```bash
cp -Rp backup-repo backup-repo.good
# restic writes its files read-only.
chmod -R u+w backup-repo/data
find backup-repo/data -type f | while read -r pack; do printf 'broken' | dd of="$pack" bs=1 seek=64 conv=notrunc 2>/dev/null; done
PATH="$PWD/bin:$PATH" COMPOSE_PROJECT_NAME=amin-local bash backup-check.sh >/dev/null 2>&1; echo "check of a damaged repository: $?"
grep -o '"check":{"outcome":"[a-z]*"[^}]*"error":"[a-z_]*"' backups/status.json | sed 's/"startedAt.*"error"/… "error"/'
docker ps -a --format '{{.Names}}' | grep -c backup-check || true
rm -rf backup-repo && mv backup-repo.good backup-repo
PATH="$PWD/bin:$PATH" COMPOSE_PROJECT_NAME=amin-local bash backup-check.sh >/dev/null 2>&1; echo "check of the repository put back: $?"
```

Expected: `check of a damaged repository: 1`, `"error":"repo_check"`, контейнеров проверки — `0`; после возврата — `0`. Прогон: `check of a damaged repository: 1`, `"error":"repo_check"` (в `check.log` — `Fatal: repository contains errors`), контейнеров проверки — `0`; после возврата — `0`.

- [ ] **Step 6: Копия в S3 (rclone serve s3) и её проверка; ключи не видны**

Run:

```bash
key=$(openssl rand -hex 10); secret=$(openssl rand -hex 20)
docker run -d --name amin-local-s3 -p 127.0.0.1:9900:8080 \
  rclone/rclone:1.71.2@sha256:3103526c506266a9ecdf064efe99bf3677d92ef6407af124d8c56b4f49cbaa51 \
  serve s3 --addr :8080 --auth-key "$key,$secret" /data >/dev/null
docker exec amin-local-s3 mkdir -p /data/amin-backups
printf 'BACKUP_TARGET=s3\nBACKUP_S3_ENDPOINT=http://host.docker.internal:9900\nBACKUP_S3_BUCKET=amin-backups\nBACKUP_S3_ACCESS_KEY_ID=%s\nBACKUP_S3_SECRET_ACCESS_KEY=%s\n' "$key" "$secret" >>.env
unset key secret
( while :; do ps -axww -o args=; sleep 0.05; done ) >ps-s3.txt 2>/dev/null &
sampler=$!
time PATH="$PWD/bin:$PATH" COMPOSE_PROJECT_NAME=amin-local bash backup.sh >/dev/null 2>&1; echo "backup to s3: $?"
kill "$sampler"
for name in BACKUP_PASSWORD BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
  v=$(sed -n "s/^$name=//p" .env)
  echo "$name: ps $(grep -cF "$v" ps-s3.txt), logs $(cat backups/*.log | grep -cF "$v")"
done
python3 -c 'import json; s = json.load(open("backups/status.json")); print({k: (s[k]["outcome"], s[k]["target"], s[k]["error"]) for k in ("backup", "check")})'
docker exec amin-local-s3 sh -c 'ls /data/amin-backups/amin; find /data/amin-backups -type f | wc -l'
```

Expected: `backup to s3: 0`; для каждой из трёх переменных `ps 0, logs 0`; `backup` и `check` — `('ok', 's3', None)` (первая копия в S3 сразу проверена); в бакете — `config`, `data`, `index`, `keys`, `snapshots`. Прогон: `backup to s3: 0` за 22,0 с (копия 7 с, `bytesAdded` 791819 — первая в новую цель полная; проверка 14 с, 20 файлов совпали); `BACKUP_PASSWORD`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` — `ps 0, logs 0` (555 образцов `ps`, 99 — с restic); `('ok', 's3', None)` для обеих; в бакете — `config`, `data`, `index`, `keys`, `snapshots`.

- [ ] **Step 7: Восстановление руками — `backup.sh restore`**

Run:

```bash
PATH="$PWD/bin:$PATH" COMPOSE_PROJECT_NAME=amin-local bash backup.sh restore backups/restore-1 >/dev/null 2>&1; echo "restore: $?"
ls backups/restore-1/data/db
find backups/restore-1/data/media -type f | wc -l
tail -1 backups/restore.log | cut -c22-
rm -rf backups/restore-1
```

Expected: `restore: 0`; `amin.dump`, `counts`, `waha-waha_default.dump`; 31 файл; строка `restore: restored: messages=… media_files=31 waha_databases=1`. Прогон: `restore: 0`; `amin.dump`, `counts`, `waha-waha_default.dump`; 31; `restore: restored: messages=0 attachments=0 media_files=31 waha_databases=1`.

- [ ] **Step 8: `shellcheck` и `bash -n`**

Run (из корня рабочей ветки):

```bash
docker run --rm -v "$PWD/deploy:/mnt:ro" -w /mnt \
  koalaman/shellcheck:v0.11.0@sha256:61862eba1fcf09a484ebcc6feea46f1782532571a34ed51fedf90dd25f925a8d \
  backup-lib.sh backup.sh backup-check.sh deploy.sh setup-server.sh test/fakes/docker test/fakes/flock test/fakes/curl test/fakes/crontab test/fakes/df
echo "shellcheck: $?"
for f in deploy/*.sh; do bash -n "$f" || echo "bash -n: $f"; done; echo "bash -n: done"
```

Expected: `shellcheck: 0` без замечаний; `bash -n: done` без строк с именами файлов. Прогон (после отступления 6): `shellcheck: 0`, `bash -n: done`. Первый прогон: SC2148 и три SC2034 в `backup-lib.sh`, SC2015 в `backup.sh:142` и `backup-check.sh:109`.

- [ ] **Step 9: Убрать стек**

Run:

```bash
cd "$S/s6p1-run"
docker compose -p amin-local --env-file "$S/s6p1-stack/.env" -f "$S/s6p1-stack/compose.yaml" down -v >/dev/null 2>&1
docker rm -f amin-local-s3 >/dev/null
rm -rf "$S/s6p1-stack"
docker image rm amin:local >/dev/null
docker ps -a --format '{{.Names}}' | grep -c amin-local || true
```

Expected: `0`; `amin-db-1` (база разработки) работает как работала.

---
### Task 5: Документы

README: новый раздел «Резервные копии» (что, куда, B2 — права ключа и правило версий, шифрование и пароль владельцу, блокировка, проверка восстановления, `status.json` и коды, ручной запуск, восстановление после аварии через `backup.sh restore`); в «Сервер и деплой» — сессия WAHA в ночных копиях, три новых файла выкладки, ожидание копии и crontab в `deploy.sh`, ручная копия перед восстановлением — `manual-restore-…` (перенос этапов 1–2: `before-*` выкладка удаляет после семи). Спецификация — по 3г карты (§10, §12, §15). Карта этапа — строка части 1, «Переносы из частей этапа 6», «Итоги частей». Сам план — в `docs/superpowers/plans/2026-10-16-stage-6/01-backups.md`.

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md` (правка скриптом)
- Create: `docs/superpowers/plans/2026-10-16-stage-6/01-backups.md` (этот план)

- [ ] **Step 1: README, спецификация, карта**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

README = Path('README.md')
SPEC = Path('docs/superpowers/specs/2026-10-05-travel-platform-design.md')
MAP = Path('docs/superpowers/plans/2026-10-16-stage-6/README.md')

SECTION = """## Резервные копии

- **Что и когда.** Каждую ночь в 21:00 UTC (03:00 по Бишкеку, до окна перезагрузки 22:30 UTC) `deploy/backup.sh` делает зашифрованную копию restic: `pg_dump --format=custom` базы `amin` и каждой базы роли `waha` (сессия и хранилище WhatsApp: без них после потери сервера нужен новый QR), файлы тома `media` (только чтение; недописанные `*.part` — нет) и файл `counts` (строк `messages` и `attachments`, файлов тома и баз WAHA на момент копии). Хранятся 14 ежедневных снимков (`forget --keep-daily 14`). Не входят: `.env` (секреты остаются на сервере и у владельца), образы (они в GHCR), копии выкладок `backups/before-*.dump`. Расписание — crontab пользователя `deploy`: две строки между `# amin: backups …` и `# amin: end of backups`, их при каждой выкладке пишет `deploy.sh` (`bash backup.sh install-cron`; остальные строки пользователя не трогаются); скрипты запускаются с `nice` и `ionice` (на сами `pg_dump` и restic это не действует: у restic — `--cpu-shares 256`). Зависший restic (например, обрыв связи с S3) останавливается через 3 часа (`RESTIC_TIMEOUT` в `backup-lib.sh`), чтобы не держать блокировку.
- **Куда** — `BACKUP_TARGET` в `/opt/amin/.env`: `local` (по умолчанию; репозиторий `/opt/amin/backup-repo` — другой каталог того же диска: защита от ошибок и неудачной выкладки, не от потери сервера), `s3` или `off`. Для `s3` нужны все четыре: `BACKUP_S3_ENDPOINT` (S3-адрес региона бакета, `https://s3.eu-central-003.backblazeb2.com`), `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`; снимки лежат в `<бакет>/amin`. Хранилище — Backblaze B2, регион EU Central, у другого провайдера, чем сервер; бакет приватный; ключ приложения — только на этот бакет, с правами `listBuckets`, `listFiles`, `readFiles`, `writeFiles` и **без** `deleteFiles`; у бакета — «хранить все версии» и правило жизненного цикла «удалять скрытые версии через 30 дней». Удаление через S3 без версии в B2 только скрывает файл (`DeleteObject` ставит отметку удаления, `b2_hide_file` требует лишь `writeFiles`), так что взломанный сервер не может стереть копии: 30 дней владелец может вернуть скрытые версии в интерфейсе B2. Если B2 не даст `prune` удалять без `deleteFiles` (проверка восстановления упадёт с кодом `prune`), решает владелец: добавить ключу `deleteFiles` (защиту от стирания тогда даёт только Object Lock) или оставить копии без очистки. Смена цели — строка в `.env`, без выкладки: следующая копия уходит туда (первая — полная) и сразу проверяется восстановлением.
- **Шифрование.** Пароль `BACKUP_PASSWORD` `backup.sh` создаёт сам при первом запуске (64 шестнадцатеричных знака; дописывается в `.env`, права 600) и никогда не печатает. Без него копии не прочитать: владелец хранит его у себя — печатает его только себе командой `sudo grep '^BACKUP_PASSWORD=' /opt/amin/.env` на сервере. Секреты попадают к restic только через временный файл окружения (`--env-file`, права 600), не в командной строке (не видны в `ps`); всё, что печатают restic, docker и curl, перед записью в журнал проходит замену значений `BACKUP_PASSWORD`, `BACKUP_S3_*` и `MONITOR_PING_KEY` на `***`.
- **Как работает.** restic 0.19.1 — образ `restic/restic` по хешу (`deploy/backup-lib.sh`), в контейнере от пользователя `deploy`, предел памяти 512 МБ, низкий вес CPU, для `local` — без сети; кеш — `/opt/amin/backup-cache`. Одна копия, проверка или выкладка за раз — блокировка `/opt/amin/.backup.lock`: копия ждёт до 30 минут, проверка — час, выкладка — 15 минут (иначе отказ: её миграции ждали бы `pg_dump` копии). Перед копией — проверка места: свободно не меньше размера баз + 1 ГБ, а для `local` — ещё размер баз (дампы этой ночи в репозитории: сжатые, они почти не совпадают с прежними) и то, чего из тома `media` в нём пока нет (том минус размер `backup-repo`) (иначе код `disk_space`). Промежуточные дампы — в `backups/staging`, после копии удаляются.
- **Проверка восстановления** — `deploy/backup-check.sh`, по воскресеньям в 21:30 UTC и сразу после первой копии в новую цель: `restic check` с чтением 5 % данных; из последнего снимка восстанавливаются дампы и 20 случайных файлов тома (кроме аватаров — они перезаписываются на месте) во временный каталог `backups/check.*` (остатки убитой проверки следующая убирает); отдельный PostgreSQL (образ работающей базы, `postgres:18.6`, 512 МБ, своя сеть Docker без выхода наружу, случайный пароль); `pg_restore --exit-on-error` базы `amin` и баз WAHA (роль `waha` — без входа); миграции работающего образа (`APP_IMAGE`, `node dist/migrate.js`); сравнение: таблиц (`public`, `drizzle`) и записей журнала миграций — столько же, сколько в работающей базе; строк `messages` и `attachments` — не меньше, чем насчитала копия; файлов тома в снимке — не меньше; 20 файлов совпадают по SHA-256 с томом (файл, которого на томе уже нет, — не расхождение). После удачной проверки — `forget --keep-daily 14 --prune`. Всё временное (контейнер с его томом, сеть, каталог) удаляется при любом исходе. Рабочая база только читается (счётные `SELECT`), том — тоже.
- **Итог** — `/opt/amin/backups/status.json` (права 644): `{"version":1,"backup":{…},"check":{…}}`; у каждого вида — `outcome` (`ok`, `failed`, `off`), `target`, `startedAt`, `finishedAt`, `durationSeconds`, `lastOkAt` (последний удачный), `error` (код шага) и числа: у копии — `snapshot`, `bytesAdded`, `bytesProcessed`, `filesProcessed`, `messages`, `attachments`, `mediaFiles`, `wahaDatabases`; у проверки — `snapshot`, `snapshotTime`, `tables`, `migrations`, `messages`, `attachments`, `wahaDatabases`, `mediaFiles`, `filesCompared`, `filesGone`. Ни путей с данными, ни имён. Журналы — `backups/backup.log`, `backups/check.log`, `backups/restore.log` (последние 5000 строк). Коды сбоев: `busy` (код выхода 75), `config`, `s3_config`, `image`, `repo_init`, `repo_password`, `repo_unreachable`, `no_repository`, `no_password`, `disk_space`, `db_dump`, `waha_dump`, `media_volume`, `media_count`, `backup`, `backup_incomplete`, `forget`, `repo_check`, `snapshot`, `no_snapshot`, `sample`, `restore`, `database`, `restore_db`, `migrate`, `schema`, `rows`, `media_hash`, `prune`. С `MONITOR_PING_KEY` (Healthchecks.io) копия пингует `amin-backup`, проверка — `amin-backup-check` (при сбое — `/fail` с кодом в теле); адрес с ключом curl читает со стандартного ввода. Тревоги по `status.json` — часть 2 этапа 6. Задачи очереди `backup.run` нет: копия идёт вне приложения и не зависит от того, жив ли worker.
- **Вручную** (в `/opt/amin`): копия — `sudo -u deploy bash backup.sh`; проверка — `sudo -u deploy bash backup-check.sh`; итог — `cat backups/status.json`; журнал — `tail -n 20 backups/backup.log`.
- **Восстановление после аварии.** На новом сервере — `setup-server.sh`, в `.env` — сохранённые владельцем значения (в том числе `BACKUP_PASSWORD`, `BACKUP_TARGET=s3` и `BACKUP_S3_*`), первая выкладка (пустая база и миграции). Сразу после неё — убрать ночные копии до конца восстановления: `sudo -u deploy crontab -r` (иначе копия пустой базы в 21:00 UTC станет последним снимком того же репозитория). Затем, от `deploy` в `/opt/amin`:
  1. если на сервере есть данные — сохранить текущую базу: `sudo -u deploy sh -c 'docker compose exec -T db pg_dump -U amin -d amin --format=custom > backups/manual-restore-$(date -u +%Y%m%dT%H%M%SZ).dump'` (имя не `before-*`: такие `deploy.sh` удаляет после семи);
  2. достать снимок — `sudo -u deploy bash backup.sh restore backups/restore-<дата>` (последний; другой — третьим аргументом, id из `backup.log`): дампы — в `backups/restore-<дата>/data/db/` (`amin.dump`, `waha-<база>.dump`, `counts`), файлы — в `data/media/`;
  3. остановить приложение: `sudo -u deploy docker compose stop web worker` и, если WhatsApp настроен, `sudo -u deploy docker compose --profile whatsapp stop waha`;
  4. база `amin` — как в «Сервер и деплой» → «Вручную» (пустая база и `pg_restore --exit-on-error` из `backups/restore-<дата>/data/db/amin.dump`); каждая база WAHA: `sudo -u deploy docker compose exec -T db psql -U amin -d postgres -c 'DROP DATABASE IF EXISTS "<база>" WITH (FORCE)' -c 'CREATE DATABASE "<база>" OWNER waha'`, затем `sudo -u deploy sh -c 'docker compose exec -T db pg_restore -U amin -d "<база>" --exit-on-error < backups/restore-<дата>/data/db/waha-<база>.dump'` (роль `waha` создаёт выкладка);
  5. файлы: `sudo -u deploy docker run --rm -v amin_media:/data/media -v /opt/amin/backups/restore-<дата>/data/media:/from:ro --entrypoint sh restic/restic:0.19.1 -c 'cp -a /from/. /data/media/ && chown -R 1000:1000 /data/media'` (1000 — пользователь `node` образа приложения);
  6. миграции и запуск: `sudo -u deploy docker compose run --rm --no-deps migrate`, `sudo -u deploy docker compose start web worker`, `sudo -u deploy docker compose --profile whatsapp start waha`; затем удалить `backups/restore-<дата>` и вернуть расписание копий: `sudo -u deploy bash backup.sh install-cron`.
"""

edits = [
    (
        README,
        "в копии `deploy.sh` они не входят (там только база `amin`)",
        "в копии `deploy.sh` перед выкладкой они не входят (там только база `amin`), в ночные копии — входят (раздел «Резервные копии»)",
    ),
    (
        README,
        "кладёт `compose.yaml`, `caddy/Caddyfile` и `deploy.sh` в `/opt/amin/incoming/`",
        "кладёт `compose.yaml`, `caddy/Caddyfile`, `deploy.sh` и скрипты копий (`backup-lib.sh`, `backup.sh`, `backup-check.sh`) в `/opt/amin/incoming/`",
    ),
    (
        README,
        "сохраняет копию базы в `backups/` (7 последних",
        "ждёт до 15 минут, если идёт ночная копия или проверка восстановления (общая блокировка `.backup.lock`: миграции не ждут `pg_dump` копии; дольше — отказ); сохраняет копию базы в `backups/` (7 последних",
    ),
    (
        README,
        "записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря);",
        "записывает образы и хеш Caddyfile в `.env` (ручной `docker compose up` не пересоздаёт Caddy зря); пишет строки ночной копии и проверки восстановления в crontab пользователя `deploy` (`backup.sh install-cron`; без cron релиз работает, в журнале — предупреждение);",
    ),
    (
        README,
        "backups/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump",
        "backups/manual-restore-$(date -u +%Y%m%dT%H%M%SZ).dump",
    ),
    (
        README,
        "(ежедневные копии во внешнее хранилище — этап 2).",
        "(ночные зашифрованные копии и восстановление из них — раздел «Резервные копии»; ручная копия называется `manual-restore-…`, потому что `before-*` выкладка удаляет после семи).",
    ),
    (README, "\n## Секреты\n", "\n" + SECTION + "\n## Секреты\n"),
    (
        SPEC,
        "| `backup.run` | раз в сутки | да, с оповещением при сбое |",
        "| копия вне приложения (не задача очереди, этап 6): `deploy/backup.sh` по расписанию на сервере (cron, restic) | ежедневно в 21:00 UTC; проверка восстановления — еженедельно (`backup-check.sh`, воскресенье 21:30 UTC) | следующая — через сутки; сбой — в `status.json` и пинг внешнего сторожа |",
    ),
    (
        SPEC,
        "- Ежедневная резервная копия базы во внешнее хранилище, хранение 14 дней; восстановление из копии проверяется перед запуском.",
        "- Ежедневная зашифрованная (restic) копия базы `amin`, баз WAHA и файлов во внешнее S3-хранилище у другого провайдера, хранение 14 дней; восстановление проверяется автоматически раз в неделю (этап 6, часть 1).",
    ),
    (
        SPEC,
        "| Хранилище файлов и копий | до ~5 долларов |",
        "| Хранилище файлов и копий | файлы — на диске сервера; копии в Backblaze B2 — меньше доллара (оценка карты этапа 6) |",
    ),
    (
        MAP,
        "одноразовый контейнер `postgres:18.6` в своей временной сети Docker",
        "одноразовый контейнер с образом работающей базы (`postgres:18.6`) в своей временной сети Docker",
    ),
    (
        MAP,
        "| 1 | Резервные копии и проверка восстановления | ",
        "| 1 | Резервные копии и проверка восстановления (план `01-backups.md`) | ",
    ),
    (
        MAP,
        "Заполняются по мере подготовки планов, как в этапах 4–5.\n",
        """#### Из части 1 (план `01-backups.md`)

- **Часть 2 (тревоги) — формат `status.json`.** Файл `/opt/amin/backups/status.json` (права 644; каталог `backups/` — 750, владелец `deploy`): `{"version":1,"backup":{…}|null,"check":{…}|null}`, у каждой части — `outcome` (`ok`/`failed`/`off`), `target`, `startedAt`, `finishedAt`, `durationSeconds`, `lastOkAt` (последний удачный или `null`), `error` (код) и числа (README, «Резервные копии»). Правила 3б: `backup_stale` — `lastOkAt` части `backup` старше 26 ч или `outcome` = `failed`; `backup_check_stale` — то же для `check` с 8 днями. `outcome` = `off` (владелец выключил копии) — решает автор плана части 2 (предлагаю: тревога `backup_stale` с кодом `off`, иначе выключенные копии молчат). Worker читает файл через монтирование только для чтения: процесс `node` (uid 1000) должен иметь право войти в каталог — смонтировать сам файл (`/opt/amin/backups/status.json:/var/lib/amin/backup-status.json:ro`) или каталог с правами 755; uid пользователя `deploy` на сервере координатор смотрит `id -u deploy`. Скрипты пингуют `amin-backup` и `amin-backup-check` сами (`MONITOR_PING_KEY`), независимо от worker.
- **Часть 4 (удаление вложений по сроку):** `backup-check.sh` сравнивает «файлов в снимке ≥ файлов, насчитанных копией перед `restic backup`» и хеши 20 файлов (исчезнувший с тома файл — не расхождение). Удаление по сроку между подсчётом и снимком (секунды в 21:00 UTC) может дать ложный `media_count` — `cleanup.run` части 4 не удаляет файлы с 20:55 до 21:30 UTC или проверка считает иначе (решает автор плана части 4). То же для `rows`: строки `messages` и `attachments` считаются до `pg_dump`, удаление по сроку между подсчётом и дампом даёт ложное «меньше строк».
- **Часть 3 (пределы памяти):** копия — restic до 512 МБ; проверка — одноразовый PostgreSQL 512 МБ и миграции 384 МБ (одновременно); в 21:00–21:40 UTC сумма пределов стека + 0,9 ГБ; пик памяти копии и проверки на сервере — `docker stats` координатора во время первой проверки (локально не замерялся).
- **Часть 6 (`launch-check`):** «удачная копия моложе 26 ч» и «удачная проверка моложе 8 дней» — по `status.json` (`lastOkAt`, `target`); напоминание о пароле — «владелец сохранил `BACKUP_PASSWORD`» отметкой координатора.
- **S3 и B2:** ключ без `deleteFiles` + «хранить все версии» + правило «удалять скрытые через 30 дней» (README). Что `forget --prune` restic проходит в B2 без `deleteFiles` — проверяется первой еженедельной проверкой после ключей (задача 6 плана); если нет — вопрос владельцу.
- **Локальная проверка:** S3 — `rclone serve s3` вместо MinIO (образов MinIO в Docker Hub больше нет).
""",
    ),
    (
        MAP,
        "Заполняется по мере выполнения, как в этапах 2–5.\n",
        """- **Часть 1** — план `01-backups.md` (5 задач кода и документов + шаги координатора после выкладки): `deploy/backup-lib.sh`, `deploy/backup.sh` (копия restic `local`/`s3`/`off`, пароль сам, `status.json`, пинг, `install-cron`, `restore`), `deploy/backup-check.sh` (проверка восстановления в одноразовой базе), `deploy.sh` (скрипты в релизе, общая блокировка `.backup.lock`, crontab), workflow «Deploy», `env.example`, `setup-server.sh` (`cron`); тесты — проект vitest `deploy` с подделками `docker`/`flock`/`curl`/`crontab`/`df`/`timeout`. Основа — `main` 48b24a0. Миграций нет. Тесты: 3158 → 3192 (файлов 314 → 317). Построчная проверка (opus): CRITICAL 0, IMPORTANT 4 (заготовки чисел в карте; место для `local` без роста репозитория; восстановление на новом сервере — ночная копия пустой базы; пароль в `.env` до `init`), MINOR 10 — внесены коммитом d0afabe. Итоговая проверка (opus): 3 правки одним коммитом (место для `local` — дампы этой ночи целиком и при большом репозитории; `DETAIL` PostgreSQL не в журнал; возврат файлов выкладкой — переименованием), `shellcheck` — 0, `check-files` — 0. Локальная проверка на стеке `amin-local` (до правок проверок): копия в `local` — 21 с вместе с первой проверкой, обе `ok` (36 таблиц и 36 миграций, база WAHA, 31 файл, 20 из 20 файлов совпали); в S3 (`rclone serve s3`) — 22 с, обе `ok`; испорченный репозиторий — `repo_check`; копия при остановленных web и worker — `ok`; `backup.sh restore` — `ok`; пароль и ключи S3 — 0 раз в `ps` и журналах; `shellcheck` — 0 замечаний.
  - После выкладки (координатор): crontab, первая копия в `local` и проверка, числа — сюда.
""",
    ),
]
# Each edit: the file, the text found exactly once, and what it becomes. Nothing is written on a miss.
texts = {}
for path, old, new in edits:
    text = texts.get(path) or path.read_text()
    if text.count(old) != 1:
        raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
    texts[path] = text.replace(old, new)
for path, text in texts.items():
    path.write_text(text)
print('documents updated')
PY
```

Expected: `documents updated`.

- [ ] **Step 2: План**

Run: `cp "$S/plan-s6p1.md" docs/superpowers/plans/2026-10-16-stage-6/01-backups.md`

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm check`

Expected: `Tests  3192 passed (3192)`, `Test Files  317 passed (317)`; `typecheck`, `eslint`, `prettier` (README с новым разделом) — код 0; в полном прогоне под нагрузкой упали известные медленные интеграционные тесты (25 в 7 файлах, см. «Откуда взят код плана») — отдельно 62 из 62, затем `pnpm build` — код 0.

- [ ] **Step 4: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/01-backups.md
git commit -m "docs(stage-6): backups and the restore check — README, spec (sections 10, 12, 15), the map of stage 6, the plan of part 1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: После выкладки (координатор)

Не выполняется автором. На сервере, в `/opt/amin`, от `deploy` (`sudo -u deploy …`); в вывод — только числа, исходы и коды; `.env` не читается и не печатается (кроме строк-проверок «есть/нет» ниже).

- [ ] **Step 1: cron и crontab**

Run:

```bash
command -v crontab >/dev/null && echo "crontab: yes" || echo "crontab: no"
systemctl is-active cron
sudo -u deploy crontab -l | grep -c 'amin: '
sudo -u deploy crontab -l | grep -E '^(0 21|30 21) ' | sed 's/cd .* \&\& /cd … \&\& /'
ls -l /opt/amin/backup-lib.sh /opt/amin/backup.sh /opt/amin/backup-check.sh | awk '{print $1, $3, $NF}'
timedatectl show -p Timezone --value
grep -c 'crontab of the backups' /opt/amin/deploy.log || true
```

Expected: `crontab: yes`, `active`, `2` строки-метки, две строки расписания (`0 21 * * *` — `backup.sh`, `30 21 * * 0` — `backup-check.sh`), три скрипта (владелец `deploy`), предупреждений `0`, часовой пояс `Etc/UTC` (иначе — `timedatectl set-timezone Etc/UTC` от root и `systemctl restart cron`). Если `crontab: no` — `apt-get install -y cron` (root), затем `sudo -u deploy bash backup.sh install-cron`.

- [ ] **Step 2: Первая копия в `local` и проверка восстановления**

Run:

```bash
cd /opt/amin
grep -c '^BACKUP_PASSWORD=' .env; grep -c '^BACKUP_TARGET=' .env
time sudo -u deploy nice -n 10 ionice -c 2 -n 7 bash backup.sh >/dev/null 2>&1; echo "backup: $?"
grep -c '^BACKUP_PASSWORD=' .env; stat -c '%a %U' .env
python3 -c 'import json; s = json.load(open("backups/status.json")); [print(k, {f: v for f, v in s[k].items()}) for k in ("backup", "check")]'
du -sh backup-repo backup-cache | cut -f1
df -h /opt/amin | awk 'NR == 2 {print $4 " free, " $5 " used"}'
tail -n 3 backups/backup.log | cut -c1-200; tail -n 2 backups/check.log | cut -c1-300
docker ps -a --format '{{.Names}}' | grep -c backup-check || true
find backups -maxdepth 1 -type d \( -name staging -o -name 'check.??????' \) | wc -l
```

Expected: до копии — `0` и `0` (пароля и цели ещё нет: цель `local` по умолчанию); `backup: 0`; после — `1` и `600 deploy`; `backup` и `check` — `outcome: ok`, `target: local`, `error: None`, числа строк, файлов, баз WAHA (`wahaDatabases` ≥ 1 при настроенном WhatsApp), `tables` и `migrations` как в работающей базе (36 миграций); контейнеров проверки — `0`, временных каталогов — `0`. Числа (время копии и проверки, размеры, `bytesAdded`) — в «Итоги частей» карты.

- [ ] **Step 3: Вторая копия — приростом; ночь**

На следующий день после 21:00 UTC: `python3 -c 'import json; print(json.load(open("/opt/amin/backups/status.json"))["backup"])'` — `outcome: ok`, `finishedAt` — сегодня 21:0x UTC, `bytesAdded` много меньше первой; в воскресенье после 21:30 UTC — то же для `check`. Числа — в «Итоги частей».

- [ ] **Step 4: После ключей S3 от владельца**

Владелец сам вписывает в `/opt/amin/.env` (команда — в «Что нужно от владельца» отчёта): `BACKUP_TARGET=s3` и четыре `BACKUP_S3_*`. Затем координатор:

```bash
cd /opt/amin && grep -c '^BACKUP_S3_' .env
time sudo -u deploy bash backup.sh >/dev/null 2>&1; echo "backup to s3: $?"
python3 -c 'import json; s = json.load(open("backups/status.json")); print({k: (s[k]["outcome"], s[k]["target"], s[k]["error"], s[k].get("bytesAdded"), s[k]["durationSeconds"]) for k in ("backup", "check")})'
```

Expected: `4`; `backup to s3: 0`; `backup` и `check` — `('ok', 's3', None, …)`. Если `check` — `prune` (B2 не даёт удалять без `deleteFiles`) — вопрос владельцу (README, «Резервные копии»).
