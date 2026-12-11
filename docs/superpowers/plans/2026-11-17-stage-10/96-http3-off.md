# Этап 10, часть 96 — HTTP/3 выключен: сайт только по HTTP/1.1 и HTTP/2

> Порядок — `docs/superpowers/PROCESS.md`. Вид части — **простая** (настройка выкладки): шаг 1 (автор: план с полным кодом, одно применение, один полный `pnpm check` и `pnpm build`), затем слияние, CI, выкладка и проверка сервера координатором. Шаги 2–4 не выполняются. Миграций нет.

**Источник.** Менеджер иногда видит белый экран в админке; в консоли Chrome — `Failed to load resource: net::ERR_QUIC_PROTOCOL_ERROR` на `assets/index-….js` и `assets/error-message-….js`. Caddy по умолчанию отдаёт сайт и по HTTP/3 (QUIC, UDP 443) и объявляет его заголовком `Alt-Svc`; в сети менеджера UDP ненадёжен, и браузер, перешедший на QUIC, теряет скрипты админки. Решение владельца: отключить HTTP/3 на сервере, оставить HTTP/1.1 и HTTP/2.

**Откуда код.** Текст написан сразу с полным кодом по `main` `86fb42be` (последняя часть в `main` — 95); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (перед началом `git merge --ff-only origin/main` — равна `main` `86fb42be`), задача за задачей, коммит на задачу.

## Что выяснено (код `main` `86fb42be`)

- `deploy/caddy/Caddyfile`: глобальный блок `servers { timeouts { … } }`, параметра `protocols` нет — у Caddy 2.11.7 (`deploy/caddy.Dockerfile`) умолчание `h1 h2 h3`. Глобальный параметр `servers { protocols h1 h2 }` (документация Caddy, «Global options → servers → protocols») убирает HTTP/3: Caddy не слушает UDP 443 и не шлёт `Alt-Svc`.
- `deploy/compose.yaml`, сервис `caddy`: публикуются `80`, `443` (TCP) и `443/udp`. Без HTTP/3 `443/udp` не нужен.
- `deploy/setup-server.sh`: `ufw allow 443/udp` (строка журнала «HTTPS (HTTP/3 too)»). Скрипт выполняется один раз на новом сервере; на уже настроенном правило остаётся, но порт не опубликован и ничего его не слушает. Опубликованные Docker порты и так идут мимо `ufw` (цепочки Docker в `FORWARD`), так что правило само по себе ничего не открывало и не закрывало.
- `deploy/deploy.sh`: проверяет Caddyfile образом Caddy (`caddy validate`), пишет `CADDY_CONFIG_SHA` (хеш Caddyfile) в `.env` и окружение контейнера и делает `compose up -d --no-deps --wait --wait-timeout 120 caddy`. `docker compose up` пересоздаёт контейнер, когда меняется его конфигурация в compose (окружение — новый `CADDY_CONFIG_SHA`, порты — без `443/udp`): обе причины в этой части есть, контейнер пересоздаётся один раз. Новый `compose.yaml` принимается выкладкой как и остальные файлы (`RELEASE_FILES`).
- Действующие документы: README про HTTP/3 и `443/udp` не пишет (раздел о Caddy — таймауты, лимиты, webhooks). Упоминания в старых планах — историческая запись, не правятся. CI проверяет Caddyfile (`ci.yml`, «The Caddyfile is valid» — `caddy validate` в собранном образе).
- Тесты `deploy/test/runtime.spec.ts` читают `compose.yaml` (помощник `service(name)`) и `deploy.sh`; Caddyfile и `setup-server.sh` тесты не читали.

## Решения автора

1. `protocols h1 h2` — в глобальном блоке `servers` (на все серверы Caddy: 443 и редирект с 80), комментарий о причине на английском, как соседние.
2. `443/udp` из `compose.yaml` убран; на его месте — короткий комментарий, что публикуется только TCP.
3. `ufw allow 443/udp` из `setup-server.sh` убран (новые серверы); строка журнала — «firewall: SSH, HTTP, HTTPS». На работающем сервере правило можно убрать вручную (`ufw delete allow 443/udp`) — необязательно, см. выше.
4. Проверка — в `runtime.spec.ts`: в глобальном блоке `servers` стоит `protocols h1 h2`, сервис `caddy` публикует `443` по TCP и ничего по `/udp`, `setup-server.sh` не открывает `443/udp`.
5. Браузеры, запомнившие `Alt-Svc: h3`: после выкладки заголовка нет, UDP 443 не отвечает; Chrome при неудаче QUIC сам повторяет запрос по TCP (HTTP/2) и помечает QUIC для этого адреса сломанным, запомненная запись `Alt-Svc` истекает (у Caddy `ma=2592000`) или заменяется. Ошибка `ERR_QUIC_PROTOCOL_ERROR` была отказом посреди соединения QUIC, которое уже установилось; теперь соединение QUIC не устанавливается вовсе — откат на TCP обычный.

## Global Constraints

1. После задачи — тесты `deploy` (`pnpm exec vitest run --project deploy`), Caddyfile — `caddy validate` и `caddy adapt` с `DOMAIN=example.com` (Caddy 2.11.7 с `caddy-ratelimit` v0.1.0, собранный локально `go build`, как в `caddy.Dockerfile`; Docker без демона). В конце части — полный `pnpm check` (типы, линтер, формат, все тесты, сборка) один раз.
2. Миграций нет, код приложения не меняется.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/96-http3-off.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: HTTP/3 выключен, UDP 443 не публикуется и не открывается

**Files:**
- Modify: `deploy/caddy/Caddyfile`, `deploy/compose.yaml`, `deploy/setup-server.sh`
- Tests: `deploy/test/runtime.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `deploy/test/runtime.spec.ts`

Было:

```ts
const compose = readFileSync(join(DEPLOY, 'compose.yaml'), 'utf8');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
```

Стало:

```ts
const compose = readFileSync(join(DEPLOY, 'compose.yaml'), 'utf8');
const deploySh = readFileSync(join(DEPLOY, 'deploy.sh'), 'utf8');
const caddyfile = readFileSync(join(DEPLOY, 'caddy', 'Caddyfile'), 'utf8');
const setupServer = readFileSync(join(DEPLOY, 'setup-server.sh'), 'utf8');
```

#### Правка `deploy/test/runtime.spec.ts`

Было:

```ts
    for (const name of ['PULL', 'DB', 'BACKUP', 'MIGRATE', 'WAHA', 'BROWSER']) {
      expect(
        Number(shellValue(`${name}_TIMEOUT`).replace(/^\$\{\w+:-(\d+)\}$/, '$1')),
      ).toBeGreaterThan(0);
    }
  });
});
```

Стало:

```ts
    for (const name of ['PULL', 'DB', 'BACKUP', 'MIGRATE', 'WAHA', 'BROWSER']) {
      expect(
        Number(shellValue(`${name}_TIMEOUT`).replace(/^\$\{\w+:-(\d+)\}$/, '$1')),
      ).toBeGreaterThan(0);
    }
  });

  it('serves HTTP/1.1 and HTTP/2 only: no HTTP/3, UDP 443 neither published nor let through (stage 10, part 96)', () => {
    // A manager's network lost the admin panel's scripts over QUIC (ERR_QUIC_PROTOCOL_ERROR).
    const global = caddyfile.slice(0, caddyfile.indexOf('{$DOMAIN} {'));
    expect(global).toMatch(/^\tservers \{\n(?:\t\t.*\n)*?\t\tprotocols h1 h2\n/m);
    expect(service('caddy')).toMatch(/^ {6}- '\$\{HTTPS_PORT:-443\}:443'$/m);
    expect(service('caddy')).not.toMatch(/\/udp/);
    expect(setupServer).not.toMatch(/443\/udp/);
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm exec vitest run --project deploy test/runtime.spec.ts`

Expected: FAIL — `protocols` в Caddyfile нет.

```
     × serves HTTP/1.1 and HTTP/2 only: no HTTP/3, UDP 443 neither published nor let through (stage 10, part 96) 4ms
AssertionError: expected '# The only service reachable from out…' to match /^\tservers \{\n(?:\t\t.*\n)*?\t\tpro…/m
 Test Files  1 failed (1)
      Tests  1 failed | 6 passed (7)
```

- [ ] **Step 3: Код**

#### Правка `deploy/caddy/Caddyfile`

Было:

```
	servers {
		timeouts {
```

Стало:

```
	servers {
		# HTTP/1.1 and HTTP/2 only: over HTTP/3 (QUIC, UDP) a manager's network lost the admin
		# panel's scripts (ERR_QUIC_PROTOCOL_ERROR, a white page); TCP gets through. No Alt-Svc either.
		protocols h1 h2
		timeouts {
```

#### Правка `deploy/compose.yaml`

Было:

```yaml
    ports:
      - '${HTTP_PORT:-80}:80'
      - '${HTTPS_PORT:-443}:443'
      - '${HTTPS_PORT:-443}:443/udp'
```

Стало:

```yaml
    # TCP only: HTTP/3 (QUIC over UDP) is off in the Caddyfile.
    ports:
      - '${HTTP_PORT:-80}:80'
      - '${HTTPS_PORT:-443}:443'
```

#### Правка `deploy/setup-server.sh`

Было:

```bash
log "firewall: SSH, HTTP, HTTPS (HTTP/3 too)"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable
```

Стало:

```bash
log "firewall: SSH, HTTP, HTTPS"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm exec vitest run --project deploy`

```
 Test Files  8 passed (8)
      Tests  60 passed | 1 skipped (61)
```

До части — `Tests  59 passed | 1 skipped (60)`.

Caddyfile: `DOMAIN=example.com caddy validate --config deploy/caddy/Caddyfile --adapter caddyfile` и `caddy adapt` (сервер `srv0`, поле `protocols`).

```
Valid configuration
{'srv0': ([':443'], ['h1', 'h2'])}
```

Запуск Caddy на машине (`DOMAIN=localhost`, `caddy run`, запрос `https://localhost/api/webhooks/x`): со старым Caddyfile — `alt-svc: h3=":443"; ma=2592000` и сокет UDP 443 в `/proc/net/udp`; с новым — `HTTP/2 404`, заголовка `alt-svc` нет, UDP 443 никто не слушает, TCP 443 слушается; журнал — `"server running","name":"srv0","protocols":["h1","h2"]`. Сервер редиректа с 80 (`remaining_auto_https_redirects`) в журнале по-прежнему `["h1","h2","h3"]` — это обычный HTTP без TLS, HTTP/3 на нём не поднимается (сокета UDP нет).

- [ ] **Step 5: Коммит**

```bash
git add deploy/caddy/Caddyfile deploy/compose.yaml deploy/setup-server.sh deploy/test/runtime.spec.ts
git commit -m "fix(deploy): HTTP/3 off - HTTP/1.1 and HTTP/2 only, no UDP 443 published or opened (stage 10, part 96)"
```

---

## Выводы применения

- Задача 1 применена одной правкой текста плана (`STEP=1`, `STEP=3`), отступлений нет; коммит `fix(deploy): HTTP/3 off …`.
- Тесты `deploy`: до части `Tests  59 passed | 1 skipped (60)`, после — `Test Files  8 passed (8)`, `Tests  60 passed | 1 skipped (61)`.
- Caddyfile — `caddy validate` и `caddy adapt` (Caddy v2.11.7 с `http.handlers.rate_limit` из `caddy-ratelimit` v0.1.0, собран `go build`): `Valid configuration`, `srv0` — `protocols: ["h1","h2"]`; запуск — без `alt-svc`, без UDP 443 (выше, Step 4). CI проверит тем же `caddy validate` в собранном образе.
- Полный `pnpm check` (один раз, в конце): `typecheck`, `lint`, `format:check` — без ошибок; `pnpm test` остановился на интеграционных: на машине нет базы теста (`ECONNREFUSED 127.0.0.1:55432`), на временной PostgreSQL 16 — `function uuidv7() does not exist` (нужен 18; известная причина, часть их не касается). Поэтому затем `pnpm test:unit` — `Test Files  476 passed (476)`, `Tests  4910 passed | 1 skipped (4911)` — и `pnpm build` — успех (`✓ built in 1.82s`). Интеграционные — в CI.
- Сборка `docker` на машине невозможна (нет демона Docker); `e2e-smoke.sh` не запускался — админка не менялась.

## Что произойдёт на сервере при выкладке

1. «Deploy» кладёт новые `compose.yaml` и `caddy/Caddyfile` в `incoming/`; `deploy.sh` принимает их (прежние — в `previous/`) и проверяет Caddyfile образом Caddy (`caddy validate`) — тот же результат, что в CI и на машине.
2. Миграций нет; web и worker переключаются обычным порядком (новый образ приложения того же кода). `db`, `waha`, `browser` не пересоздаются: их конфигурация в compose не менялась.
3. В `.env` записывается новый `CADDY_CONFIG_SHA`; `compose up -d --no-deps --wait --wait-timeout 120 caddy` пересоздаёт Caddy — у контейнера изменились окружение (`CADDY_CONFIG_SHA`) и порты (нет `443/udp`); compose пересоздал бы его и по одной из двух причин. Перерыв — несколько секунд, как при любой смене Caddyfile; сертификаты — в томе `caddy-data`, не перевыпускаются.
4. Новый Caddy слушает только TCP 80 и 443, на ответы не ставит `Alt-Svc`. Docker больше не публикует UDP 443. Правило `ufw allow 443/udp` на работающем сервере остаётся (Docker публикует порты мимо `ufw`, порт ничем не занят) — убрать можно вручную (`ufw delete allow 443/udp`), необязательно.
5. Если Caddy не поднимется — код выхода 3 и возврат прежней конфигурации по README («Вручную»): `previous/caddy_Caddyfile`; прежний `compose.yaml` лежит в `previous/` тоже.
6. Браузер менеджера, запомнивший `Alt-Svc: h3`, при следующей попытке QUIC не получает ответа по UDP и уходит на TCP (HTTP/2) — Chrome делает это сам и помечает QUIC для адреса сломанным; запись `Alt-Svc` (срок 30 дней) новыми ответами не продлевается. Если белый экран повторится в первый час — перезапуск Chrome сбрасывает запомненное.
