# Этап 10, часть 29 — подключение Instagram из админки, как у WhatsApp (через API Zernio)

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет доступ, секреты и базу (миграция **0067**): по PROCESS — одна итоговая проверка (opus); вид части решает координатор.

**Источник.** Требование владельца 2026-11-25: «WhatsApp подключается на сайте, а Instagram — напрямую в Zernio; сделать подключение Instagram тоже через сайт» (`.claude/tasks/task.md`, задача 1, пункты 1–7; пункт 8 — проверка на сервере — координатор).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-29` от `main` `fa6dd2f7` (новые и заменённые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что меняется

| Где | Было | Стало |
| --- | --- | --- |
| Аккаунт Zernio | `ZERNIO_ACCOUNT_ID` на сервере: отправитель каждого сообщения и фильтр вебхука; смена — правка сервера и перезапуск | Таблица `instagram_account` (одна строка, `id` 1): номер в Zernio, имя в Instagram, `platform_user_id`, когда и кем подключён, `needs_reconnect_since`. `InstagramAccountStore`: строку создаёт первый процесс, прочитавший её, — с `ZERNIO_ACCOUNT_ID`, если он задан (сервер продолжает работать как был), без аккаунта иначе; дальше переменная не читается. Отправка читает аккаунт на каждое сообщение (`ZernioClient.accountId()`), вебхук — не чаще раза в 5 с (`cachedAccountId`) |
| Окружение | Zernio включён, когда заданы три переменные | Достаточно `ZERNIO_API_KEY` и `ZERNIO_WEBHOOK_SECRET`; `ZERNIO_ACCOUNT_ID` необязателен (перенос в базу); новый необязательный `ZERNIO_PROFILE_ID` (не задан — профиль Zernio по умолчанию, иначе первый). Ключ и секрет — только в окружении, ни в ответах API, ни в журналах |
| API `channels/instagram` (админ, как `channels/whatsapp`) | — | `GET` — `configured`, `state` (`none`/`working`/`warning`/`reconnect`/`error`/`unavailable` по `health` Zernio), `username`, `connectedAt`, `connectedBy`, `reason`; `POST connect`/`reconnect` — `authUrl` страницы согласия (`GET /v1/connect/instagram` с `profileId`, `redirect_url` = `<сайт>/channels?igconnect=<метка>`, при `reconnect` — `reconnectAccountId`); `POST return` — метка и что добавил Zernio (`accountId` или `error`); `POST disconnect` — `DELETE /v1/accounts/{id}` и очистка в базе |
| Метка возврата | — | `instagram_connect_marks`: хэш SHA-256 (саму метку база не хранит), администратор, профиль, срок 15 минут, `used_at`. Одно обновление «моя, не использована, в срок → использована»: чужая, истёкшая, повторная — 409 `CHANNEL_CONNECT_EXPIRED`. `accountId` адреса не берётся на слово: `GET /v1/accounts/{id}` по ключу, сохраняется только активный аккаунт Instagram того же профиля, иначе 409 `CHANNEL_CONNECT_REFUSED` |
| Вебхук Zernio | создавали руками в кабинете | При `connect`/`reconnect`: `GET /v1/webhooks/settings`; вебхука на `<сайт>/api/webhooks/instagram` нет — `POST` (секрет `ZERNIO_WEBHOOK_SECRET`, события `message.received`, `message.sent`, `account.connected`, `account.disconnected`); есть, но без событий, выключен или с другим секретом (когда Zernio его показывает) — `PUT`. Отказ Zernio (ключ без прав на вебхуки) подключение не останавливает: в журнале статус и код |
| `account.disconnected` / «нужно подключить заново» | — | Событие вебхука по текущему аккаунту и `health` при открытии страницы ставят `needs_reconnect_since`; `account.connected` и здоровый `health` снимают. Предупреждения панели (`/api/alerts`, механизм `channel-alerts.ts`): `instagram_unpaired` (Zernio настроен, аккаунта нет) и `instagram_reconnect`. Пока так — ход AI в Instagram не начинается, диалог помечается для менеджера `channel_down` — тем же путём, что `ai_no_key` (`AiTurns`, `ATTENTION_OF`) |
| Смена аккаунта | — | См. «Решения автора», 3: клиенты прежнего аккаунта откладываются (`was:`), их диалоги остаются в панели, новые сообщения — в новых диалогах |
| Админка «Каналы» | только WhatsApp | Карточка «Instagram» под WhatsApp: «Подключить» (переход на страницу Instagram и возврат), имя аккаунта, кто и когда подключил, состояние и причина, «Переподключить», «Отключить» с подтверждением. Нет ключа Zernio — «Instagram не настроен на сервере…», кнопки неактивны |
| Миграция **0067** | — | Таблицы `instagram_account`, `instagram_connect_marks`; `conversations_attention_check` + `channel_down` |

**Не меняется.** Запасной путь через Meta (`INSTAGRAM_*`): он включается только когда Zernio не настроен — как раньше. Приём сообщений, подпись вебхука (`X-Zernio-Signature`, HMAC-SHA256 тела), разбор `message.received`/`message.sent`, отправка, файлы. Промпты и бот.

## Решения автора

1. **Документация Zernio** (`zernio.com/openapi.yaml`, прочитано 2026-11-25). `GET /v1/connect/{platform}`: `profileId` обязателен, `redirect_url` — абсолютный; ответ `{ authUrl, state }`; успех — `connected`, `profileId`, `accountId`, `username` в адресе возврата; наши параметры адреса сохраняются («ours overwrite one of yours with the same name» — поэтому имя `igconnect`, не `state`); ошибка — `error`, `platform`. Перед возвратом на чужой сайт Zernio показывает свою страницу `zernio.com/connect/continue` («exit notice»). `loginMethod` не передаётся — по умолчанию `instagram_login`. Аккаунт: `GET /v1/accounts/{id}` → `{ account: { _id, platform, profileId (строка или объект профиля), username, platformUserId, isActive, needsReconnection } }`, 404 — нет. Здоровье одного аккаунта: `status`, `tokenStatus.valid`, `disconnectReason`, `disconnectionType`, `issues`; поля `needsReconnect` у одного аккаунта нет (оно у списка `GET /v1/accounts/health`) — код читает оба вида: «нужно подключить заново» = `needsReconnect` или `tokenValid`/`tokenStatus.valid` = false или `disconnectionType` задан. `DELETE /v1/accounts/{id}` → `{ message }`, повтор — 404 (считается сделанным). Профили: `GET /v1/profiles` → `{ profiles: [{ _id, isDefault }] }`, по умолчанию — первым. Вебхуки: `GET` → `{ webhooks: [{ _id, url, events, isActive, secret? }] }` (секрет — только ключу владельца или администратора); `POST` `{ name, url, secret, events, isActive }`; `PUT` `{ webhookId, … }`. Событие `account.disconnected`: `account.{ accountId, profileId, platform, username, disconnectionType, reason }`.
2. **Метка привязана к администратору, а не к браузеру.** Возврат приходит в админку (`/channels?igconnect=…`), страница отдаёт метку `POST return` с сессией того же администратора (`SameOriginGuard`, роль `admin`). Профиль хранится с меткой: аккаунт сверяется с профилем, для которого начато подключение. Метки старше суток удаляются при создании новой.
3. **К чему привязаны диалоги Instagram (пункт 6).** Диалог — один на клиента и канал (`conversations_customer_id_channel_key`); клиент находится по любой своей личности (`ConversationsStore`, «первая известная решает»). У клиента Instagram две личности: `instagram` = `zernio:<id беседы в Zernio>` (беседа принадлежит аккаунту) и `instagram_username` = имя человека. Беседы нового аккаунта в Zernio — новые, но имя человека то же: без изменений его сообщение новому аккаунту попало бы в прежний диалог, а ответ ушёл бы в беседу прежнего аккаунта. Поэтому при подключении **другого** аккаунта Instagram (`platform_user_id` разный; не известен — имя аккаунта разное) личности канала в той же транзакции получают префикс `was:<метка времени>:`: клиенты, их диалоги и сообщения остаются в панели, но ни одно сообщение нового аккаунта их не находит — начинается свой клиент и диалог. Ответ в старый диалог шлюз отклоняет без повтора: «the conversation is of the Instagram account connected before…». Тот же аккаунт, подключённый заново (тот же `platform_user_id`, или новый номер Zernio после отключения), не трогает ничего. Нечем сравнить (аккаунт из `ZERNIO_ACCOUNT_ID`, страницу ни разу не открывали) — считается тем же: клиенты не теряются. Имя и `platform_user_id` перенесённого аккаунта страница узнаёт при первом открытии (`GET`).
4. **Отключение** оставляет в строке имя и `platform_user_id` (чтобы следующий аккаунт сравнить с прежним), стирает номер, время, кто подключил и пометку. `ZERNIO_ACCOUNT_ID` после этого не возвращает аккаунт: строка есть, переменная не читается.
5. **Пометка диалогов.** Как `ai_no_key`: шлюз канала говорит `unavailable()` (новый необязательный метод `ChannelGateway`; у Zernio — `InstagramAccountStore.unavailable`: Zernio настроен и аккаунта нет или его нужно подключить заново), `AiReplies` передаёт `instagramUnavailable` в условия хода, `AiTurns` для диалога Instagram пропускает ход с причиной `channel_down` → `attention = channel_down`. Ход читает строку аккаунта один раз (одна строка по ключу).
6. **Ключ и секрет.** `ZernioClient` держит ключ как `Secret`, ошибки называют операцию, статус и код Zernio — не адрес, не тело. Секрет вебхука уходит только в тело `POST`/`PUT` Zernio; сравнивается в постоянное время по хэшам. Журнал подключения — id администратора, действие, итог.
7. **Не проверено (вживую ничего не вызывалось).** Вид ответа `GET /v1/connect/instagram`, когда Zernio «re-enables» аккаунт сразу (`account` вместо `authUrl` — в документации у WhatsApp и `handoff`): код принимает оба вида. Строка или объект в `profileId` аккаунта: принимаются оба. Права ключа сервера на вебхуки (нужен ключ владельца или администратора Zernio): без прав подключение идёт, вебхук остаётся как был, в журнале `instagram webhook not checked` со статусом. Совпадает ли адрес вебхука на сервере с `https://<домен>/api/webhooks/instagram`: если в Zernio он был записан иначе, создастся второй вебхук (повторы событий отбрасываются по `id` события). Как Zernio называет `error` возврата — повторяется в журнале только как слово (`[a-z0-9_]`). Вся цепочка вживую — пункт 8 задачи.

## Global Constraints

1. Порядок проверок части: после каждой задачи — типы и затронутые тесты (`pnpm exec vitest run <файл>`), eslint и prettier по изменённым файлам; в конце части — полный `pnpm check` и `pnpm build` один раз, `bash scripts/e2e-smoke.sh` (админка затронута).
2. Живой Zernio, живая модель, поставщик и сервер не используются.
3. Ключ Zernio и секрет вебхука не попадают ни в ответы API, ни в журналы, ни в базу; метка возврата — в базе только хэшем.
4. Новые тексты для клиента и модели — без «—» и «–» (в части их нет: тексты только админки).

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/29-instagram-connect.md`, рабочая папка — корень ветки.

---

### Task 1: Аккаунт Instagram — в базе (миграция 0067); отправка и приём берут его оттуда

**Files:**
- Create: `apps/api/src/channels/instagram/instagram-account.ts`, `apps/api/src/channels/instagram/zernio-connect-client.spec.ts`, `apps/api/src/channels/instagram/zernio-intake-account.spec.ts`, `apps/api/drizzle/0067_instagram_account.sql`, `apps/api/drizzle/meta/0067_snapshot.json` (drizzle-kit)
- Replace: `apps/api/src/channels/instagram/zernio-client.ts`, `apps/api/src/channels/instagram/instagram.providers.ts`
- Modify: `apps/api/src/config/config.ts`, `apps/api/src/db/schema.ts`, `packages/contracts/src/conversations.ts`, `apps/api/src/channels/channel-gateway.ts`, `apps/api/src/channels/instagram/zernio-gateway.ts`, `apps/api/src/channels/instagram/zernio-intake.ts`, `apps/api/src/channels/channels-worker.module.ts`, `apps/api/src/channels/channels-web.module.ts`, `apps/api/src/instagram-probe.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit); тесты `apps/api/src/channels/instagram/zernio-gateway.spec.ts`, `apps/api/src/channels/instagram/zernio-intake.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/ai-turn-tables.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/channels/instagram/zernio-connect-client.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { ConfigValidationError, loadConfig, zernioConfigOf } from '../../config/config.js';
import { Secret } from '../../config/secret.js';
import { ChannelSendError } from '../channel-gateway.js';
import { isAnotherAccount } from './instagram-account.js';
import { ZernioClient, ZernioNoAccountError } from './zernio-client.js';
import { ZernioGateway } from './zernio-gateway.js';

const signal = AbortSignal.timeout(5_000);
const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

/** A client whose calls are seen and answered by `answer`, by the method and the path. */
function clientOf(
  answer: (method: string, path: string) => Response,
  accountId: () => Promise<string | null> = () => Promise.resolve('account-db'),
) {
  const seen: { method: string; url: string; body: unknown; headers: Record<string, string> }[] =
    [];
  const client = new ZernioClient({
    apiKey: new Secret('sk-secret-key'),
    accountId,
    fetch: (url, init) => {
      const method = init?.method ?? 'GET';
      seen.push({
        method,
        url: url as string,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
        headers: init?.headers as Record<string, string>,
      });
      return Promise.resolve(
        answer(method, (url as string).replace('https://zernio.com/api/v1/', '')),
      );
    },
  });
  return { client, seen };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * The calls of Zernio the panel connects Instagram with (stage 10, part 29), as docs.zernio.com
 * describes them, and the account of each message read from the database.
 */
describe('the Zernio client of the connection (stage 10, part 29)', () => {
  it('sends a message as the account it reads for each message, and refuses to send without one', async () => {
    let account: string | null = 'account-db';
    const { client, seen } = clientOf(
      () => json({}),
      () => Promise.resolve(account),
    );

    await client.sendText('conv-1', 'Здравствуйте', { idempotencyKey: 'ig-1:0' }, signal);
    account = 'account-new';
    await client.sendText('conv-1', 'Ещё', { idempotencyKey: 'ig-2:0' }, signal);
    account = null;
    const refused = await client
      .sendText('conv-1', 'Нет', { idempotencyKey: 'ig-3:0' }, signal)
      .catch((error: unknown) => error);

    expect(seen.map((call) => (call.body as { accountId: string }).accountId)).toEqual([
      'account-db',
      'account-new',
    ]);
    expect(refused).toBeInstanceOf(ZernioNoAccountError);
  });

  it('tells the sender that no account is connected: not tried again', async () => {
    const gateway = new ZernioGateway({
      sendText: () => Promise.reject(new ZernioNoAccountError()),
      sendImage: () => Promise.resolve(),
    });

    const error = (await gateway
      .send(
        { messageId: 'm-1', externalId: 'ig-1', numbers: ['zernio:conv-1'], text: 'Да' },
        signal,
      )
      .catch((caught: unknown) => caught)) as ChannelSendError;

    expect(error).toBeInstanceOf(ChannelSendError);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain('no Instagram account is connected');
  });

  it('says a conversation of the account connected before cannot be written to', async () => {
    const gateway = new ZernioGateway({
      sendText: () => Promise.resolve(),
      sendImage: () => Promise.resolve(),
    });

    const error = (await gateway
      .send(
        { messageId: 'm-1', externalId: 'ig-1', numbers: ['was:abc:zernio:conv-1'], text: 'Да' },
        signal,
      )
      .catch((caught: unknown) => caught)) as ChannelSendError;

    expect(error.retryable).toBe(false);
    expect(error.message).toContain('connected before');
  });

  it('asks for the page of consent with the profile, the address of the return and the account to reconnect', async () => {
    const { client, seen } = clientOf(() =>
      json({ authUrl: 'https://www.instagram.com/oauth/authorize?x=1', state: 's' }),
    );

    expect(
      await client.connectUrl(
        { profileId: 'prof-1', redirectUrl: 'https://amin.example/channels?igconnect=m' },
        signal,
      ),
    ).toEqual({ authUrl: 'https://www.instagram.com/oauth/authorize?x=1' });
    await client.connectUrl(
      { profileId: 'prof-1', redirectUrl: 'https://a/b', reconnectAccountId: 'acc-1' },
      signal,
    );

    const first = new URL(seen[0]!.url);
    expect(first.pathname).toBe('/api/v1/connect/instagram');
    expect(Object.fromEntries(first.searchParams)).toEqual({
      profileId: 'prof-1',
      redirect_url: 'https://amin.example/channels?igconnect=m',
    });
    expect(new URL(seen[1]!.url).searchParams.get('reconnectAccountId')).toBe('acc-1');
    expect(seen[0]!.headers['Authorization']).toBe('Bearer sk-secret-key');
  });

  it('takes an account re-enabled at once instead of an address', async () => {
    const { client } = clientOf(() => json({ account: { _id: 'acc-7' } }));

    expect(await client.connectUrl({ profileId: 'p', redirectUrl: 'https://a/b' }, signal)).toEqual(
      { accountId: 'acc-7' },
    );
  });

  it('reads an account with its profile given either way, and none for a 404', async () => {
    const { client } = clientOf((_method, path) =>
      path === 'accounts/acc-1'
        ? json({
            account: {
              _id: 'acc-1',
              platform: 'instagram',
              profileId: { _id: 'prof-1', name: 'Турфирма' },
              username: '@agency.kg',
              platformUserId: '17841400000000000',
              isActive: true,
            },
          })
        : path === 'accounts/acc-2'
          ? json({ account: { _id: 'acc-2', platform: 'facebook', profileId: 'prof-2' } })
          : json({ error: 'Not found' }, 404),
    );

    expect(await client.account('acc-1', signal)).toEqual({
      id: 'acc-1',
      platform: 'instagram',
      profileId: 'prof-1',
      username: 'agency.kg',
      platformUserId: '17841400000000000',
      active: true,
      needsReconnection: false,
    });
    expect(await client.account('acc-2', signal)).toMatchObject({
      platform: 'facebook',
      profileId: 'prof-2',
    });
    expect(await client.account('acc-3', signal)).toBeNull();
  });

  it('reads the health of an account: a dead token or a disconnect needs a reconnect', async () => {
    const answers: Record<string, unknown> = {
      'accounts/ok/health': { status: 'healthy', tokenStatus: { valid: true }, issues: [] },
      'accounts/stale/health': {
        status: 'healthy',
        tokenStatus: { valid: true },
        disconnectionType: 'unintentional',
      },
      'accounts/dead/health': {
        status: 'error',
        tokenStatus: { valid: false },
        disconnectReason: 'Token expired',
        disconnectionType: 'unintentional',
      },
      'accounts/listed/health': { status: 'warning', needsReconnect: true },
      'accounts/warn/health': { status: 'warning', issues: ['Analytics sync failing'] },
    };
    const { client } = clientOf((_method, path) =>
      path in answers ? json(answers[path]) : json({}, 404),
    );

    expect(await client.accountHealth('ok', signal)).toEqual({
      status: 'healthy',
      needsReconnect: false,
      reason: undefined,
      username: undefined,
    });
    expect(await client.accountHealth('stale', signal)).toMatchObject({
      status: 'healthy',
      needsReconnect: false,
    });
    expect(await client.accountHealth('dead', signal)).toMatchObject({
      status: 'error',
      needsReconnect: true,
      reason: 'Token expired',
    });
    expect(await client.accountHealth('listed', signal)).toMatchObject({ needsReconnect: true });
    expect(await client.accountHealth('warn', signal)).toMatchObject({
      status: 'warning',
      needsReconnect: false,
      reason: 'Analytics sync failing',
    });
    expect(await client.accountHealth('gone', signal)).toBeNull();
  });

  it('disconnects an account, one Zernio has no more too', async () => {
    const { client, seen } = clientOf((_method, path) =>
      path === 'accounts/acc-1' ? json({ message: 'ok' }) : json({}, 404),
    );

    await client.deleteAccount('acc-1', signal);
    await client.deleteAccount('acc-gone', signal);

    expect(seen.map((call) => call.method)).toEqual(['DELETE', 'DELETE']);
  });

  it('lists the profiles and the webhooks, makes a webhook and completes one', async () => {
    const { client, seen } = clientOf((method, path) =>
      path === 'profiles'
        ? json({ profiles: [{ _id: 'p-1', isDefault: true }, { _id: 'p-2' }] })
        : method === 'GET'
          ? json({
              webhooks: [
                {
                  _id: 'w-1',
                  url: 'https://a/api/webhooks/instagram',
                  events: ['message.received'],
                },
              ],
            })
          : json({ success: true }),
    );

    expect(await client.profiles(signal)).toEqual([
      { id: 'p-1', isDefault: true },
      { id: 'p-2', isDefault: false },
    ]);
    expect(await client.webhooks(signal)).toEqual([
      {
        id: 'w-1',
        url: 'https://a/api/webhooks/instagram',
        events: ['message.received'],
        active: true,
        secret: undefined,
      },
    ]);
    await client.createWebhook(
      { name: 'amin Instagram', url: 'https://a/x', secret: 's', events: ['message.received'] },
      signal,
    );
    await client.updateWebhook({ id: 'w-1', events: ['message.received', 'message.sent'] }, signal);

    expect(seen.slice(2).map((call) => [call.method, call.body])).toEqual([
      [
        'POST',
        {
          name: 'amin Instagram',
          url: 'https://a/x',
          secret: 's',
          events: ['message.received'],
          isActive: true,
        },
      ],
      ['PUT', { webhookId: 'w-1', events: ['message.received', 'message.sent'], isActive: true }],
    ]);
  });
});

describe('Zernio in the environment (stage 10, part 29)', () => {
  const KEYS = {
    DATABASE_URL,
    ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
    ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
  };

  it('needs only its key and the secret of its webhook: the account is connected from the panel', () => {
    expect(zernioConfigOf(loadConfig(KEYS))).toMatchObject({
      accountId: undefined,
      profileId: undefined,
    });
    expect(
      zernioConfigOf(loadConfig({ ...KEYS, ZERNIO_ACCOUNT_ID: 'acc-1', ZERNIO_PROFILE_ID: 'p-1' })),
    ).toMatchObject({ accountId: 'acc-1', profileId: 'p-1' });
  });

  it('refuses an account or a profile without the key', () => {
    expect(() => loadConfig({ DATABASE_URL, ZERNIO_ACCOUNT_ID: 'acc-1' })).toThrow(
      ConfigValidationError,
    );
    expect(() => loadConfig({ DATABASE_URL, ZERNIO_PROFILE_ID: 'p-1' })).toThrow(
      ConfigValidationError,
    );
  });
});

describe('another Instagram account (stage 10, part 29)', () => {
  const before = { accountId: 'acc-1', username: 'agency.kg', platformUserId: '1784' };

  it('is told by Instagram’s own id, else by the username; the same account or nothing to tell by — the same', () => {
    expect(
      isAnotherAccount(before, { accountId: 'acc-2', username: 'agency.kg', platformUserId: '99' }),
    ).toBe(true);
    expect(
      isAnotherAccount(before, { accountId: 'acc-2', username: 'other', platformUserId: '1784' }),
    ).toBe(false);
    expect(
      isAnotherAccount(
        { accountId: null, username: 'Agency.KG', platformUserId: null },
        { accountId: 'acc-2', username: '@agency.kg', platformUserId: '99' },
      ),
    ).toBe(false);
    expect(
      isAnotherAccount(
        { accountId: null, username: 'agency.kg', platformUserId: null },
        { accountId: 'acc-2', username: 'travel.kg', platformUserId: null },
      ),
    ).toBe(true);
    expect(
      isAnotherAccount(before, { accountId: 'acc-1', username: 'x', platformUserId: '2' }),
    ).toBe(false);
    expect(
      isAnotherAccount(
        { accountId: 'acc-1', username: null, platformUserId: null },
        { accountId: 'acc-2', username: 'x', platformUserId: '2' },
      ),
    ).toBe(false);
  });
});
```

Создайте `apps/api/src/channels/instagram/zernio-intake-account.spec.ts`:

```ts
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { InstagramAccount } from './instagram-account.js';
import { ZernioIntake } from './zernio-intake.js';

const SECRET = 'whsec-0123456789abcdef';
const ACCOUNT = '66b2e19d8c3f5a7e9d0b1c2d';
const ENV = {
  DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
  ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
  ZERNIO_WEBHOOK_SECRET: SECRET,
  INSTAGRAM_ALLOWED_USERNAMES: '*',
};

/** The intake over an account of the database `connected` (null — none), and what it was told. */
function intakeOf(connected: string | null = ACCOUNT, connectedAt: Date | null = null) {
  const marked: string[] = [];
  const intake = new ZernioIntake(
    loadConfig(ENV),
    new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
    { warn: () => undefined },
    {
      cachedAccountId: () => Promise.resolve(connected),
      current: () =>
        Promise.resolve(connectedAt === null ? null : ({ connectedAt } as InstagramAccount)),
      markNeedsReconnect: (accountId: string) => {
        marked.push(`reconnect:${accountId}`);
        return Promise.resolve();
      },
      markWorking: (accountId: string) => {
        marked.push(`working:${accountId}`);
        return Promise.resolve();
      },
    },
  );
  return { intake, marked };
}

function delivery(body: unknown) {
  const bytes = Buffer.from(JSON.stringify(body));
  const signature = createHmac('sha256', SECRET).update(bytes).digest('hex');
  return {
    body: bytes,
    header: (name: string) => (name === 'x-zernio-signature' ? signature : undefined),
  };
}

const accountEvent = (event: string, account: Record<string, unknown> = {}) => ({
  id: `evt-${event}`,
  event,
  timestamp: new Date().toISOString(),
  account: {
    accountId: ACCOUNT,
    profileId: 'prof-1',
    platform: 'instagram',
    username: 'agency.kg',
    disconnectionType: 'unintentional',
    reason: 'Token expired',
    ...account,
  },
});

const message = (accountId: string) => ({
  id: 'evt-m',
  event: 'message.received',
  account: { accountId },
  conversation: { participantUsername: 'client' },
  message: {
    conversationId: 'conv-1',
    platform: 'instagram',
    platformMessageId: 'mid-1',
    direction: 'incoming',
    text: 'Здравствуйте',
    sentAt: new Date().toISOString(),
  },
});

/**
 * The account in the webhook (stage 10, part 29): the account of the database, not of the
 * environment, is the only one whose messages are taken in; its `account.disconnected` marks it to
 * be connected again, its `account.connected` lifts that.
 */
describe('the account of Zernio’s events (stage 10, part 29)', () => {
  it('marks the connected account to be connected again when Zernio says it was disconnected', async () => {
    const { intake, marked } = intakeOf();

    const reception = await intake.receive(delivery(accountEvent('account.disconnected')));

    expect(reception).toEqual({
      outcome: 'dropped',
      event: 'account.disconnected',
      reason: 'unused-event',
    });
    expect(marked).toEqual([`reconnect:${ACCOUNT}`]);
  });

  it('lets go a disconnect older than the connection: a late repeat after the account was connected again', async () => {
    const connectedAt = new Date();
    const { intake, marked } = intakeOf(ACCOUNT, connectedAt);
    const older = {
      ...accountEvent('account.disconnected'),
      timestamp: new Date(connectedAt.getTime() - 60_000).toISOString(),
    };

    await expect(intake.receive(delivery(older))).resolves.toMatchObject({
      reason: 'unused-event',
    });
    expect(marked).toEqual([]);

    const newer = { ...older, timestamp: new Date(connectedAt.getTime() + 60_000).toISOString() };
    await intake.receive(delivery(newer));
    expect(marked).toEqual([`reconnect:${ACCOUNT}`]);
  });

  it('marks it working when Zernio says it was connected again', async () => {
    const { intake, marked } = intakeOf();

    await intake.receive(delivery(accountEvent('account.connected')));

    expect(marked).toEqual([`working:${ACCOUNT}`]);
  });

  it('changes nothing for another account, another platform or an event it cannot read', async () => {
    const { intake, marked } = intakeOf();

    await expect(
      intake.receive(delivery(accountEvent('account.disconnected', { accountId: 'other' }))),
    ).resolves.toMatchObject({ reason: 'other-session' });
    await expect(
      intake.receive(delivery(accountEvent('account.disconnected', { platform: 'facebook' }))),
    ).resolves.toMatchObject({ reason: 'unused-event' });
    await expect(
      intake.receive(delivery({ id: 'e', event: 'account.disconnected', account: {} })),
    ).resolves.toMatchObject({ reason: 'malformed' });
    expect(marked).toEqual([]);
  });

  it('takes in the messages of the account of the database only, none while none is connected', async () => {
    await expect(intakeOf().intake.receive(delivery(message(ACCOUNT)))).resolves.toMatchObject({
      outcome: 'admitted',
    });
    await expect(intakeOf('acc-new').intake.receive(delivery(message(ACCOUNT)))).resolves.toEqual({
      outcome: 'dropped',
      event: 'message.received',
      reason: 'other-session',
    });
    await expect(intakeOf(null).intake.receive(delivery(message(ACCOUNT)))).resolves.toEqual({
      outcome: 'dropped',
      event: 'message.received',
      reason: 'other-session',
    });
  });
});
```

#### Правка `apps/api/src/channels/instagram/zernio-gateway.spec.ts`

Было:

```ts
      apiKey: new Secret('key'),
      accountId: 'account-1',
```

Стало:

```ts
      apiKey: new Secret('key'),
      accountId: () => Promise.resolve('account-1'),
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.spec.ts`

Было:

```ts
    { warn: (fields) => warnings.push(fields) },
  );
  return { intake, warnings };
```

Стало:

```ts
    { warn: (fields) => warnings.push(fields) },
    {
      cachedAccountId: () => Promise.resolve(ACCOUNT),
      current: () => Promise.resolve(null),
      markNeedsReconnect: () => Promise.resolve(),
      markWorking: () => Promise.resolve(),
    },
  );
  return { intake, warnings };
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.spec.ts`

Было:

```ts
      [{ id: 'e', event: 'account.connected' }, 'unused-event'],
```

Стало:

```ts
      [{ id: 'e', event: 'account.connected' }, 'malformed'],
```

#### Правка `apps/api/test/database.int-spec.ts`

Было:

```ts
      'hotel_matches',
      'knowledge_article_versions',
```

Стало:

```ts
      'hotel_matches',
      'instagram_account',
      'instagram_connect_marks',
      'knowledge_article_versions',
```

#### Правка `apps/api/test/schema.int-spec.ts`

Было:

```ts
      'hotel_matches_twin_idx',
      'knowledge_article_versions_article_id_version_key',
```

Стало:

```ts
      'hotel_matches_twin_idx',
      'instagram_account_pkey',
      'instagram_connect_marks_expires_at_idx',
      'instagram_connect_marks_pkey',
      'knowledge_article_versions_article_id_version_key',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'hotel_matches',
      'knowledge_article_versions',
```

Стало:

```ts
      'hotel_matches',
      'instagram_account',
      'instagram_connect_marks',
      'knowledge_article_versions',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(sales0065.content).toContain(was);

    expect(await runMigrations(url)).toEqual({ applied: 1 });
```

Стало:

```ts
    expect(sales0065.content).toContain(was);

    // 0066 and the account of Instagram of part 29 (0067).
    expect(await runMigrations(url)).toEqual({ applied: 2 });
```

#### Правка `apps/api/test/ai-turn-tables.int-spec.ts`

Было:

```ts
      'ai_failed',
    ]);
    expect([...CONTRACT_ATTENTIONS]).toEqual([...CONVERSATION_ATTENTIONS]);
```

Стало:

```ts
      'ai_failed',
      'channel_down',
    ]);
    expect([...CONTRACT_ATTENTIONS]).toEqual([...CONVERSATION_ATTENTIONS]);
```

Счётчики миграций (0067 — ещё одна):

```bash
python3 - <<'PY'
import re
from pathlib import Path

def sub(path, old, new, count):
    p = Path(path)
    s = p.read_text()
    assert s.count(old) == count, (path, old, s.count(old))
    p.write_text(s.replace(old, new))

m = 'apps/api/test/migrate.int-spec.ts'
sub(m, '{ applied: 67 }', '{ applied: 68 }', 2)
sub(m, "[{ count: '67' }]", "[{ count: '68' }]", 4)
p = Path(m)
s, n = re.subn(
    r"(part 27 \(0066\)\.)\n(\s+)expect\(await runMigrations\(url\)\)\.toEqual\(\{ applied: (\d+) \}\);",
    lambda g: f"{g.group(1)}\n{g.group(2)}// The account of Instagram of part 29 (0067).\n"
    f"{g.group(2)}expect(await runMigrations(url)).toEqual({{ applied: {int(g.group(3)) + 1} }});",
    p.read_text(),
)
assert n == 5, n
p.write_text(s)
sub('apps/api/test/deals-transfer.int-spec.ts',
    '0061; part 23: 0062; part 24: 0063; part 25: 0064; part 26: 0065; part 27: 0066).\n    expect(await runMigrations(url)).toEqual({ applied: 21 });',
    '0061; part 23: 0062; part 24: 0063; part 25: 0064; part 26: 0065; part 27: 0066; part 29:\n    // 0067).\n    expect(await runMigrations(url)).toEqual({ applied: 22 });', 1)
h = 'apps/api/test/hotel-tables.int-spec.ts'
sub(h, '    expect(reopened).toBe(27);',
    '    // And part 29: the account of Instagram (0067).\n    expect(reopened).toBe(28);', 1)
sub(h, '{ applied: 27 }', '{ applied: 28 }', 1)
print('counters')
PY
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`, затем блок `python3` выше.

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/src/channels/instagram/zernio-connect-client.spec.ts apps/api/src/channels/instagram/zernio-intake-account.spec.ts apps/api/src/channels/instagram/zernio-intake.spec.ts apps/api/src/channels/instagram/zernio-gateway.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error:" | head -3; done
```

Expected: `zernio-connect-client.spec` не загружается (нет `instagram-account.ts`); `zernio-intake-account.spec` — 4 из 4 (без `ZERNIO_ACCOUNT_ID` конфигурация ещё не принимается); `zernio-intake.spec` — 1 (`account.connected` без аккаунта ещё `unused-event`); `zernio-gateway.spec` — 1 (тест фото: функция в `accountId` не попадает в тело).

- [ ] **Step 3: Код**

Создайте `apps/api/src/channels/instagram/instagram-account.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNotNull, notLike, sql } from 'drizzle-orm';
import { type AppConfig, zernioConfigOf } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { customerIdentities, instagramAccount, managers } from '../../db/schema.js';

/** How long the webhook trusts the account it read: a change reaches it within this. */
export const ACCOUNT_CACHE_MS = 5_000;
/**
 * How an identity of the customers of an account connected before is kept once another Instagram
 * account is connected (InstagramAccountStore.connect): this prefix, a mark of the moment, `:`,
 * the identity as it was. No message of the new account finds such a customer.
 */
export const EARLIER_ACCOUNT_PREFIX = 'was:';

/** The Instagram account of Zernio the channel goes through, as the database holds it. */
export interface InstagramAccount {
  /** Zernio's id of the account; null — none is connected. */
  accountId: string | null;
  /** Its username in Instagram, without `@`; null — not known yet. Kept after a disconnect. */
  username: string | null;
  /** Instagram's own id of it (`platformUserId`, stable across reconnects). Kept after a disconnect. */
  platformUserId: string | null;
  connectedAt: Date | null;
  /** The name of the manager who connected it; null — from ZERNIO_ACCOUNT_ID, or the manager is gone. */
  connectedBy: string | null;
  /** Since when Zernio says it must be connected again; null — it works. */
  needsReconnectSince: Date | null;
}

/** An account Zernio confirmed (InstagramChannelAdmin): what is kept of it. */
export interface ConnectedAccount {
  accountId: string;
  username: string | null;
  platformUserId: string | null;
}

/**
 * The account Instagram goes through in Zernio (stage 10, part 29): before, ZERNIO_ACCOUNT_ID of
 * the server; now one row of `instagram_account`, written from «Каналы» → Instagram. Every message
 * is sent as it and only its events are taken in. None while Zernio is not configured (ZERNIO_API_KEY
 * and ZERNIO_WEBHOOK_SECRET): Meta's channel, if any, never reads it.
 *
 * The row is made the first time a process reads it: with ZERNIO_ACCOUNT_ID when that is set — the
 * server where Instagram worked by the variable goes on as it was, nobody does anything — and
 * without an account otherwise. From then on the variable is not read: a disconnect from the panel
 * stays a disconnect after a restart.
 *
 * Another Instagram account connected (InstagramAccountStore.connect): the customers' identities
 * of the channel are set aside (EARLIER_ACCOUNT_PREFIX) in the same transaction. Their
 * conversations stay in the panel, with their customers; a message to the new account finds no
 * customer by them — not by the conversation of Zernio (another account's), not by the username
 * (the same person writing to the new account) — and begins a conversation of its own. The account
 * connected again (the same `platformUserId`, or the same username while it is not known) keeps
 * everything: its customers are its own.
 */
@Injectable()
export class InstagramAccountStore {
  readonly #configured: boolean;
  readonly #fromEnvironment: string | undefined;
  #cached: { accountId: string | null; until: number } | undefined;

  constructor(
    @InjectDb() private readonly db: Db,
    @InjectConfig() config: AppConfig,
  ) {
    const zernio = zernioConfigOf(config);
    this.#configured = zernio !== undefined;
    this.#fromEnvironment = zernio?.accountId;
  }

  /** Instagram goes through Zernio (its key and the secret of its webhook are set). */
  get configured(): boolean {
    return this.#configured;
  }

  /** The account, the row made first if there is none; null while Zernio is not configured. */
  async current(): Promise<InstagramAccount | null> {
    if (!this.#configured) return null;
    return withoutCustomerData('read the Instagram account', async () => {
      const row = await this.#read();
      if (row !== undefined) return row;
      await this.db
        .insert(instagramAccount)
        .values({
          id: 1,
          accountId: this.#fromEnvironment ?? null,
          connectedAt: this.#fromEnvironment === undefined ? null : new Date(),
        })
        .onConflictDoNothing();
      return (await this.#read()) ?? null;
    });
  }

  /** Zernio's id of the connected account, read now; null — none. */
  async accountId(): Promise<string | null> {
    return (await this.current())?.accountId ?? null;
  }

  /** The same for the webhook, read at most once in ACCOUNT_CACHE_MS. */
  async cachedAccountId(now = Date.now()): Promise<string | null> {
    if (this.#cached !== undefined && this.#cached.until > now) return this.#cached.accountId;
    const accountId = await this.accountId();
    this.#cached = { accountId, until: now + ACCOUNT_CACHE_MS };
    return accountId;
  }

  /**
   * The AI must not answer Instagram now (stage 10, part 29): Zernio is configured, and no account
   * is connected or it must be connected again. False while Zernio is not configured.
   */
  async unavailable(): Promise<boolean> {
    const account = await this.current();
    return account !== null && (account.accountId === null || account.needsReconnectSince !== null);
  }

  /**
   * The account Zernio confirmed becomes the channel's, connected now by the manager. Another
   * Instagram account than the one before: the identities of the channel's customers are set aside
   * first, in the same transaction (the count is returned). Nothing set aside when either is not
   * known: the same account must never lose its customers.
   */
  async connect(
    account: ConnectedAccount,
    managerId: string,
    now = new Date(),
  ): Promise<{ setAside: number }> {
    if ((await this.current()) === null) throw new Error('Zernio is not configured');
    const outcome = await withoutCustomerData('connect the Instagram account', () =>
      this.db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(instagramAccount)
          .where(eq(instagramAccount.id, 1))
          .for('update');
        let setAside = 0;
        if (before !== undefined && isAnotherAccount(before, account)) {
          const prefix = `${EARLIER_ACCOUNT_PREFIX}${now.getTime().toString(36)}:`;
          const moved = await tx
            .update(customerIdentities)
            .set({ externalId: sql`${prefix} || ${customerIdentities.externalId}` })
            .where(
              and(
                eq(customerIdentities.channel, 'instagram'),
                inArray(customerIdentities.kind, ['instagram', 'instagram_username']),
                notLike(customerIdentities.externalId, `${EARLIER_ACCOUNT_PREFIX}%`),
              ),
            )
            .returning({ id: customerIdentities.id });
          setAside = moved.length;
        }
        await tx
          .update(instagramAccount)
          .set({
            accountId: account.accountId,
            username: account.username,
            platformUserId: account.platformUserId,
            connectedAt: now,
            connectedBy: managerId,
            needsReconnectSince: null,
          })
          .where(eq(instagramAccount.id, 1));
        return { setAside };
      }),
    );
    this.#cached = undefined;
    return outcome;
  }

  /** No account any more: nothing is sent or taken in until one is connected. */
  async disconnect(): Promise<void> {
    await withoutCustomerData('disconnect the Instagram account', () =>
      this.db
        .update(instagramAccount)
        .set({ accountId: null, connectedAt: null, connectedBy: null, needsReconnectSince: null })
        .where(eq(instagramAccount.id, 1)),
    );
    this.#cached = undefined;
  }

  /** Zernio says the account must be connected again (`account.disconnected`, its health). */
  async markNeedsReconnect(accountId: string): Promise<void> {
    await withoutCustomerData('mark the Instagram account for a reconnect', () =>
      this.db
        .update(instagramAccount)
        .set({
          needsReconnectSince: sql`coalesce(${instagramAccount.needsReconnectSince}, now())`,
        })
        .where(and(eq(instagramAccount.id, 1), eq(instagramAccount.accountId, accountId))),
    );
  }

  /** Zernio says the account works again (`account.connected`, its health). */
  async markWorking(accountId: string): Promise<void> {
    await withoutCustomerData('mark the Instagram account working', () =>
      this.db
        .update(instagramAccount)
        .set({ needsReconnectSince: null })
        .where(
          and(
            eq(instagramAccount.id, 1),
            eq(instagramAccount.accountId, accountId),
            isNotNull(instagramAccount.needsReconnectSince),
          ),
        ),
    );
  }

  /** What Zernio told of the account (an account of ZERNIO_ACCOUNT_ID is known by its id alone). */
  async remember(
    accountId: string,
    known: { username: string | null; platformUserId: string | null },
  ): Promise<void> {
    await withoutCustomerData('remember the Instagram account', () =>
      this.db
        .update(instagramAccount)
        .set({
          username: sql`coalesce(${known.username}, ${instagramAccount.username})`,
          platformUserId: sql`coalesce(${known.platformUserId}, ${instagramAccount.platformUserId})`,
        })
        .where(and(eq(instagramAccount.id, 1), eq(instagramAccount.accountId, accountId))),
    );
  }

  async #read(): Promise<InstagramAccount | undefined> {
    const [row] = await this.db
      .select({
        accountId: instagramAccount.accountId,
        username: instagramAccount.username,
        platformUserId: instagramAccount.platformUserId,
        connectedAt: instagramAccount.connectedAt,
        connectedBy: managers.name,
        needsReconnectSince: instagramAccount.needsReconnectSince,
      })
      .from(instagramAccount)
      .leftJoin(managers, eq(managers.id, instagramAccount.connectedBy))
      .where(eq(instagramAccount.id, 1));
    return row;
  }
}

/**
 * Whether the account connected now is another Instagram account than the one before: by
 * Instagram's own id when both are known, else by the username; the same Zernio id, or nothing to
 * tell them by — the same.
 */
export function isAnotherAccount(
  before: Pick<InstagramAccount, 'accountId' | 'username' | 'platformUserId'>,
  next: ConnectedAccount,
): boolean {
  if (before.accountId !== null && before.accountId === next.accountId) return false;
  if (before.platformUserId !== null && next.platformUserId !== null) {
    return before.platformUserId !== next.platformUserId;
  }
  if (before.username !== null && next.username !== null) {
    return normalUsername(before.username) !== normalUsername(next.username);
  }
  return false;
}

/** A username as Instagram compares it: without `@`, in lower case. */
export function normalUsername(username: string): string {
  return username.trim().replace(/^@/, '').toLowerCase();
}
```

Замените содержимое `apps/api/src/channels/instagram/zernio-client.ts`:

```ts
import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { describeError } from '../../conversations/data-error.js';

/** The base of the Zernio API (docs.zernio.com, «Quickstart»). */
export const ZERNIO_API_URL = 'https://zernio.com/api/v1';
/** The longest one call to Zernio is waited for, whatever the caller's signal allows. */
export const ZERNIO_CALL_TIMEOUT_MS = 8_000;
/** The longest reason of an account's health the panel is given. */
export const ZERNIO_REASON_MAX_LENGTH = 300;

/**
 * An error of the API as it answers one: only its class and stable code are read. `error`, `details`
 * and `platformError` may quote an id, a name or Meta's text, so they are never read.
 */
const ErrorSchema = z.looseObject({
  type: z.string().max(100).optional(),
  code: z.union([z.string().max(100), z.number()]).optional(),
});
const IdSchema = z.string().min(1).max(100);
/** `accounts` of `GET /accounts` (`SocialAccount` of zernio.com/openapi.yaml). */
const AccountsSchema = z.looseObject({
  accounts: z
    .array(
      z.looseObject({
        _id: IdSchema,
        username: z.string().max(100).nullable().optional(),
      }),
    )
    .max(2_000),
});
/** `GET /profiles` (`ProfilesListResponse`): default first, then by creation. */
const ProfilesSchema = z.looseObject({
  profiles: z
    .array(z.looseObject({ _id: IdSchema, isDefault: z.boolean().nullable().optional() }))
    .max(1_000),
});
/**
 * `GET /connect/instagram`: `authUrl` — the page of consent. An account Zernio could re-enable at
 * once comes back instead of an address («the response carries `account` instead»; not checked
 * live, so either form is read).
 */
const ConnectSchema = z.looseObject({
  authUrl: z.string().min(1).max(4_000).optional(),
  account: z.looseObject({ _id: IdSchema }).optional(),
});
/**
 * One account (`SocialAccount`/`ListedAccount`): `profileId` is an id or the profile itself,
 * `platformUserId` — Instagram's own id, stable across reconnects.
 */
const AccountSchema = z.looseObject({
  _id: IdSchema,
  platform: z.string().max(50),
  profileId: z
    .union([IdSchema, z.looseObject({ _id: IdSchema })])
    .nullable()
    .optional(),
  username: z.string().max(100).nullable().optional(),
  platformUserId: z.string().max(100).nullable().optional(),
  isActive: z.boolean().nullable().optional(),
  needsReconnection: z.boolean().nullable().optional(),
});
/**
 * `GET /accounts/{id}/health`. `needsReconnect` and `tokenValid` are of the list of all accounts'
 * health; one account's health has `tokenStatus.valid`, `disconnectReason` and
 * `disconnectionType` — either form is read.
 */
const HealthSchema = z.looseObject({
  status: z.string().max(20).optional(),
  username: z.string().max(100).nullable().optional(),
  needsReconnect: z.boolean().nullable().optional(),
  tokenValid: z.boolean().nullable().optional(),
  tokenStatus: z.looseObject({ valid: z.boolean().nullable().optional() }).nullable().optional(),
  disconnectReason: z.string().max(2_000).nullable().optional(),
  disconnectionType: z.string().max(40).nullable().optional(),
  issues: z.array(z.string().max(2_000)).max(100).optional().catch(undefined),
});
/** One webhook of `GET /webhooks/settings`; `secret` only for the owner's or an admin's key. */
const WebhookSchema = z.looseObject({
  _id: IdSchema,
  url: z.string().max(2_000),
  events: z.array(z.string().max(100)).max(500),
  isActive: z.boolean().nullable().optional(),
  secret: z.string().max(500).nullable().optional(),
});
const WebhooksSchema = z.looseObject({ webhooks: z.array(WebhookSchema).max(200) });

/** A code of the API that may be repeated in a message: a word, never free text. */
const SAFE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;

/** An Instagram account connected in Zernio (the probe): its id in Zernio and its username. */
export interface ZernioAccount {
  id: string;
  username: string | undefined;
}

/** One account as Zernio describes it. */
export interface ZernioAccountDetails {
  id: string;
  platform: string;
  /** The profile it is in; undefined — not said. */
  profileId: string | undefined;
  username: string | undefined;
  platformUserId: string | undefined;
  /** False — Zernio keeps it, inactive, until it is connected again. */
  active: boolean;
  needsReconnection: boolean;
}

/** The health of an account. */
export interface ZernioHealth {
  status: 'healthy' | 'warning' | 'error' | 'unknown';
  /** It must be connected again: its token is dead or revoked, or it was disconnected. */
  needsReconnect: boolean;
  /** Zernio's reason when it is not healthy (about the account, never a customer). */
  reason: string | undefined;
  username: string | undefined;
}

/** One webhook of the Zernio account. */
export interface ZernioWebhook {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  /** Given only to the owner's or an admin's key. */
  secret: string | undefined;
}

/**
 * A call to Zernio failed. The message names the operation, the HTTP status and the API's code only
 * — never the address (it names the conversation), the body, the key or the API's own text.
 */
export class ZernioCallError extends Error {
  override readonly name = 'ZernioCallError';

  constructor(
    readonly operation: string,
    /** The HTTP status Zernio answered with; undefined when it did not answer. */
    readonly status: number | undefined,
    /** The API's `type`, when it gave one (`platform_error`: Meta refused). */
    readonly errorType?: string,
    /** The API's `code`, when it gave a word for one. */
    readonly code?: string,
    cause?: unknown,
  ) {
    super(
      status === undefined
        ? `Zernio could not ${operation}: ${describeError(cause)}`
        : `Zernio could not ${operation}: HTTP ${status}` +
            (code === undefined ? '' : `, code ${code}`),
    );
  }
}

/** No Instagram account is connected (stage 10, part 29): there is nobody to send as. */
export class ZernioNoAccountError extends Error {
  override readonly name = 'ZernioNoAccountError';

  constructor() {
    super('no Instagram account is connected');
  }
}

export interface ZernioClientOptions {
  apiKey: Secret;
  /**
   * The connected account, the sender of every message, read for each one (stage 10, part 29: the
   * database's, InstagramAccountStore); null — none is connected.
   */
  accountId: () => Promise<string | null>;
  /** `fetch`, or a test's stand-in. */
  fetch?: typeof fetch;
  /** ZERNIO_CALL_TIMEOUT_MS unless a test says otherwise. */
  timeoutMs?: number;
}

/** How one text or photo is sent. */
export interface ZernioSendOptions {
  /** Stays the same on every attempt of this part: Zernio replays a 2xx instead of sending again. */
  idempotencyKey: string;
  /** Sent with Meta's `HUMAN_AGENT` tag: only for a text a person really wrote. */
  humanAgent?: boolean;
}

/** What `GET /connect/instagram` gave: the page of consent, or the account re-enabled at once. */
export type ZernioConnectAnswer = { authUrl: string } | { accountId: string };

/**
 * The calls of the Zernio API the Instagram channel makes, with the key in the
 * `Authorization: Bearer` header: the messages, and the connection of the account from the panel
 * (stage 10, part 29: profiles, connect, account, health, disconnect, webhooks). No retry here: the
 * jobs retry, the panel's administrator presses again. No redirect is followed: the key would go
 * along to wherever it points.
 */
export class ZernioClient {
  readonly #apiKey: Secret;
  readonly #accountId: () => Promise<string | null>;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;

  constructor(options: ZernioClientOptions) {
    this.#apiKey = options.apiKey;
    this.#accountId = options.accountId;
    this.#fetch = options.fetch ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? ZERNIO_CALL_TIMEOUT_MS;
  }

  /** `POST /inbox/conversations/{id}/messages`: one text into the conversation. */
  async sendText(
    conversationId: string,
    text: string,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#sendMessage(conversationId, { message: text }, options, signal);
  }

  /**
   * The same call with one photo at a public address and no text (part 5l). The caption is a text
   * of its own: given both, Zernio answers 200 even when Instagram refused the text
   * (`partialFailure`), and that refusal would be lost.
   */
  async sendImage(
    conversationId: string,
    url: string,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    await this.#sendMessage(
      conversationId,
      { attachmentUrl: url, attachmentType: 'image' },
      options,
      signal,
    );
  }

  async #sendMessage(
    conversationId: string,
    content: Record<string, string>,
    options: ZernioSendOptions,
    signal: AbortSignal,
  ): Promise<void> {
    const accountId = await this.#accountId();
    if (accountId === null) throw new ZernioNoAccountError();
    const response = await this.#call('send a message', {
      method: 'POST',
      path: `inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
      headers: { 'Idempotency-Key': options.idempotencyKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountId,
        ...content,
        ...(options.humanAgent === true
          ? { messagingType: 'MESSAGE_TAG', messageTag: 'HUMAN_AGENT' }
          : {}),
      }),
      signal,
    });
    await response.body?.cancel();
  }

  /** The Instagram accounts connected in Zernio (the probe): these are the owner's own. */
  async instagramAccounts(signal: AbortSignal): Promise<ZernioAccount[]> {
    const answer = await this.#read('list the accounts', AccountsSchema, {
      method: 'GET',
      path: 'accounts?platform=instagram',
      signal,
    });
    return answer.accounts.map((account) => ({
      id: account._id,
      username: account.username ?? undefined,
    }));
  }

  /** `GET /profiles`: the profiles of the Zernio account, the default one first. */
  async profiles(signal: AbortSignal): Promise<{ id: string; isDefault: boolean }[]> {
    const answer = await this.#read('list the profiles', ProfilesSchema, {
      method: 'GET',
      path: 'profiles',
      signal,
    });
    return answer.profiles.map((profile) => ({
      id: profile._id,
      isDefault: profile.isDefault === true,
    }));
  }

  /**
   * `GET /connect/instagram`: where to send the administrator to connect an Instagram account to
   * the profile (Instagram Login, Zernio's default), coming back to `redirectUrl`; with
   * `reconnectAccountId` — that account connected again.
   */
  async connectUrl(
    request: { profileId: string; redirectUrl: string; reconnectAccountId?: string },
    signal: AbortSignal,
  ): Promise<ZernioConnectAnswer> {
    const query = new URLSearchParams({
      profileId: request.profileId,
      redirect_url: request.redirectUrl,
      ...(request.reconnectAccountId === undefined
        ? {}
        : { reconnectAccountId: request.reconnectAccountId }),
    });
    const answer = await this.#read('start connecting the account', ConnectSchema, {
      method: 'GET',
      path: `connect/instagram?${query.toString()}`,
      signal,
    });
    if (answer.authUrl !== undefined) return { authUrl: answer.authUrl };
    if (answer.account !== undefined) return { accountId: answer.account._id };
    throw new ZernioCallError('start connecting the account', 200);
  }

  /** `GET /accounts/{id}`: one account; null — Zernio has none such (404). */
  async account(accountId: string, signal: AbortSignal): Promise<ZernioAccountDetails | null> {
    const answer = await this.#readOrNone(
      'read the account',
      z.looseObject({ account: AccountSchema }),
      { method: 'GET', path: `accounts/${encodeURIComponent(accountId)}`, signal },
    );
    if (answer === null) return null;
    const { account } = answer;
    const profile = account.profileId;
    return {
      id: account._id,
      platform: account.platform,
      profileId: typeof profile === 'string' ? profile : (profile?._id ?? undefined),
      username: account.username === null ? undefined : account.username?.replace(/^@/, ''),
      platformUserId: account.platformUserId ?? undefined,
      active: account.isActive !== false,
      needsReconnection: account.needsReconnection === true,
    };
  }

  /** `GET /accounts/{id}/health`: null — Zernio has no such account (404). */
  async accountHealth(accountId: string, signal: AbortSignal): Promise<ZernioHealth | null> {
    const health = await this.#readOrNone('read the health of the account', HealthSchema, {
      method: 'GET',
      path: `accounts/${encodeURIComponent(accountId)}/health`,
      signal,
    });
    if (health === null) return null;
    const status =
      health.status === 'healthy' || health.status === 'warning' || health.status === 'error'
        ? health.status
        : 'unknown';
    const disconnected =
      status !== 'healthy' &&
      (health.disconnectionType === 'intentional' || health.disconnectionType === 'unintentional');
    const reason = health.disconnectReason ?? (status === 'healthy' ? null : health.issues?.[0]);
    return {
      status,
      needsReconnect:
        health.needsReconnect === true ||
        health.tokenValid === false ||
        health.tokenStatus?.valid === false ||
        disconnected,
      reason:
        reason === null || reason === undefined || reason.trim() === ''
          ? undefined
          : reason.trim().slice(0, ZERNIO_REASON_MAX_LENGTH),
      username: health.username === null ? undefined : health.username?.replace(/^@/, ''),
    };
  }

  /** `DELETE /accounts/{id}`: the account disconnected; one Zernio has no more (404) is done. */
  async deleteAccount(accountId: string, signal: AbortSignal): Promise<void> {
    try {
      const response = await this.#call('disconnect the account', {
        method: 'DELETE',
        path: `accounts/${encodeURIComponent(accountId)}`,
        signal,
      });
      await response.body?.cancel();
    } catch (error) {
      if (error instanceof ZernioCallError && error.status === 404) return;
      throw error;
    }
  }

  /** `GET /webhooks/settings`: the webhooks of the Zernio account. */
  async webhooks(signal: AbortSignal): Promise<ZernioWebhook[]> {
    const answer = await this.#read('list the webhooks', WebhooksSchema, {
      method: 'GET',
      path: 'webhooks/settings',
      signal,
    });
    return answer.webhooks.map((hook) => ({
      id: hook._id,
      url: hook.url,
      events: hook.events,
      active: hook.isActive !== false,
      secret: hook.secret ?? undefined,
    }));
  }

  /** `POST /webhooks/settings`: a webhook to `url`, signed with `secret`, of `events`. */
  async createWebhook(
    webhook: { name: string; url: string; secret: string; events: readonly string[] },
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.#call('create the webhook', {
      method: 'POST',
      path: 'webhooks/settings',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...webhook, events: [...webhook.events], isActive: true }),
      signal,
    });
    await response.body?.cancel();
  }

  /** `PUT /webhooks/settings`: the webhook's events, switched on, and its secret when given. */
  async updateWebhook(
    webhook: { id: string; events: readonly string[]; secret?: string },
    signal: AbortSignal,
  ): Promise<void> {
    const response = await this.#call('update the webhook', {
      method: 'PUT',
      path: 'webhooks/settings',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        webhookId: webhook.id,
        events: [...webhook.events],
        isActive: true,
        ...(webhook.secret === undefined ? {} : { secret: webhook.secret }),
      }),
      signal,
    });
    await response.body?.cancel();
  }

  /** A call whose answer is read by `schema`; an answer of another form is the call's failure. */
  async #read<T>(
    operation: string,
    schema: z.ZodType<T>,
    call: { method: 'GET'; path: string; signal: AbortSignal },
  ): Promise<T> {
    const response = await this.#call(operation, { ...call, headers: {} });
    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch (error) {
      throw new ZernioCallError(operation, response.status, undefined, undefined, error);
    }
    const answer = schema.safeParse(parsed);
    if (!answer.success) throw new ZernioCallError(operation, response.status);
    return answer.data;
  }

  /** The same; null when Zernio has no such thing (404). */
  async #readOrNone<T>(
    operation: string,
    schema: z.ZodType<T>,
    call: { method: 'GET'; path: string; signal: AbortSignal },
  ): Promise<T | null> {
    try {
      return await this.#read(operation, schema, call);
    } catch (error) {
      if (error instanceof ZernioCallError && error.status === 404) return null;
      throw error;
    }
  }

  async #call(
    operation: string,
    call: {
      method: 'GET' | 'POST' | 'PUT' | 'DELETE';
      path: string;
      headers?: Record<string, string>;
      body?: string;
      signal: AbortSignal;
    },
  ): Promise<Response> {
    let response: Response;
    try {
      response = await this.#fetch(`${ZERNIO_API_URL}/${call.path}`, {
        method: call.method,
        headers: {
          Authorization: `Bearer ${this.#apiKey.reveal()}`,
          Accept: 'application/json',
          ...call.headers,
        },
        ...(call.body === undefined ? {} : { body: call.body }),
        signal: AbortSignal.any([call.signal, AbortSignal.timeout(this.#timeoutMs)]),
        redirect: 'error',
      });
    } catch (error) {
      throw new ZernioCallError(operation, undefined, undefined, undefined, error);
    }
    if (response.ok) return response;
    let type: string | undefined;
    let code: string | undefined;
    try {
      const read = ErrorSchema.safeParse(await response.json());
      if (read.success) {
        type = read.data.type;
        const given = read.data.code === undefined ? undefined : String(read.data.code);
        code = given !== undefined && SAFE_CODE.test(given) ? given : undefined;
      }
    } catch {
      // Not JSON: the status alone says what happened.
    }
    throw new ZernioCallError(operation, response.status, type, code);
  }
}
```

Замените содержимое `apps/api/src/channels/instagram/instagram.providers.ts`:

```ts
import type { Provider } from '@nestjs/common';
import { type AppConfig, instagramConfigOf, zernioConfigOf } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import { InstagramAccountStore } from './instagram-account.js';
import { InstagramClient } from './instagram-client.js';
import { ZernioClient } from './zernio-client.js';

/** The client of the Graph API, or null while Instagram is not connected (INSTAGRAM_*). */
export const INSTAGRAM_CLIENT = Symbol('INSTAGRAM_CLIENT');

export const instagramClientProvider: Provider = {
  provide: INSTAGRAM_CLIENT,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): InstagramClient | null => {
    const instagram = instagramConfigOf(config);
    return instagram === undefined
      ? null
      : new InstagramClient({
          graphUrl: instagram.graphUrl,
          accessToken: instagram.accessToken,
          accountId: instagram.accountId,
        });
  },
};

/** The client of the Zernio API, or null while Instagram does not go through it (ZERNIO_*). */
export const ZERNIO_CLIENT = Symbol('ZERNIO_CLIENT');

export const zernioClientProvider: Provider = {
  provide: ZERNIO_CLIENT,
  inject: [APP_CONFIG, InstagramAccountStore],
  useFactory: (config: AppConfig, accounts: InstagramAccountStore): ZernioClient | null => {
    const zernio = zernioConfigOf(config);
    // The sender of every message: the account of the database, read for each (stage 10, part 29).
    return zernio === undefined
      ? null
      : new ZernioClient({ apiKey: zernio.apiKey, accountId: () => accounts.accountId() });
  },
};
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
 * a manager) and the hand-over to a manager could not be written: the turn is over and nothing
 * would bring the conversation to a manager otherwise.
 */
export const CONVERSATION_ATTENTIONS = [
  'late_message',
  'ai_no_key',
  'ai_budget',
  'preexisting',
  'ai_failed',
] as const;
```

Стало:

```ts
 * a manager) and the hand-over to a manager could not be written: the turn is over and nothing
 * would bring the conversation to a manager otherwise. `channel_down` (stage 10, part 29) — the
 * AI's turn does not start: Instagram's account is not connected, or must be connected again.
 */
export const CONVERSATION_ATTENTIONS = [
  'late_message',
  'ai_no_key',
  'ai_budget',
  'preexisting',
  'ai_failed',
  'channel_down',
] as const;
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
export const whatsappSession = pgTable('whatsapp_session', {
  name: text('name').primaryKey(),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
});
```

Стало:

```ts
export const whatsappSession = pgTable('whatsapp_session', {
  name: text('name').primaryKey(),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
});

/**
 * The Instagram account of Zernio the channel goes through (stage 10, part 29; before,
 * ZERNIO_ACCOUNT_ID): one row, `id` 1, written from «Каналы» → Instagram (InstagramAccountStore).
 * `account_id` null — none is connected. `username` and `platform_user_id` stay after a disconnect:
 * the next account is told apart from the one before by them. `needs_reconnect_since` — Zernio
 * said it must be connected again: the alerts show it, the AI does not answer Instagram meanwhile.
 * Nothing of a customer.
 */
export const instagramAccount = pgTable(
  'instagram_account',
  {
    id: smallint('id').primaryKey().default(1),
    accountId: text('account_id'),
    username: text('username'),
    platformUserId: text('platform_user_id'),
    connectedAt: timestamp('connected_at', { withTimezone: true }),
    connectedBy: uuid('connected_by').references(() => managers.id, { onDelete: 'set null' }),
    needsReconnectSince: timestamp('needs_reconnect_since', { withTimezone: true }),
  },
  (t) => [
    check('instagram_account_id_check', sql`${t.id} = 1`),
    check('instagram_account_account_id_check', sql`char_length(${t.accountId}) between 1 and 100`),
    check('instagram_account_username_check', sql`char_length(${t.username}) between 1 and 100`),
    check(
      'instagram_account_platform_user_id_check',
      sql`char_length(${t.platformUserId}) between 1 and 100`,
    ),
  ],
);
export type InstagramAccountRow = typeof instagramAccount.$inferSelect;

/**
 * The marks of the return from Zernio's page of consent (stage 10, part 29): the SHA-256 of a
 * random mark (never the mark), the administrator who began, the profile of Zernio, 15 minutes,
 * and when it was used — once. Deleted a day after they expire.
 */
export const instagramConnectMarks = pgTable(
  'instagram_connect_marks',
  {
    hash: text('hash').primaryKey(),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('instagram_connect_marks_expires_at_idx').on(t.expiresAt),
    check('instagram_connect_marks_hash_check', sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
    check(
      'instagram_connect_marks_profile_id_check',
      sql`char_length(${t.profileId}) between 1 and 100`,
    ),
  ],
);
```

#### Правка `packages/contracts/src/conversations.ts`

Было:

```ts
 * `ai_failed` — the AI's turn failed (twice in a row, or once after a lead or a request for a
 * manager) and its hand-over could not be written (stage 4, part 6).
 */
export const CONVERSATION_ATTENTIONS = [
  'late_message',
  'ai_no_key',
  'ai_budget',
  'preexisting',
  'ai_failed',
] as const;
```

Стало:

```ts
 * `ai_failed` — the AI's turn failed (twice in a row, or once after a lead or a request for a
 * manager) and its hand-over could not be written (stage 4, part 6); `channel_down` — the AI's
 * turn did not start: Instagram's account is not connected, or must be connected again (stage 10,
 * part 29).
 */
export const CONVERSATION_ATTENTIONS = [
  'late_message',
  'ai_no_key',
  'ai_budget',
  'preexisting',
  'ai_failed',
  'channel_down',
] as const;
```

#### Правка `apps/api/src/config/config.ts`

Было:

```ts
     * Meta app, which receives Instagram's direct messages, calls our webhook and sends our replies.
     * Instagram goes through Zernio when this, ZERNIO_WEBHOOK_SECRET and ZERNIO_ACCOUNT_ID are all
     * set: Meta's INSTAGRAM_* (but INSTAGRAM_ALLOWED_USERNAMES) are then not used and the poll never
     * runs.
```

Стало:

```ts
     * Meta app, which receives Instagram's direct messages, calls our webhook and sends our replies.
     * Instagram goes through Zernio when this and ZERNIO_WEBHOOK_SECRET are both set (the account
     * is connected from the panel since stage 10, part 29): Meta's INSTAGRAM_* (but
     * INSTAGRAM_ALLOWED_USERNAMES) are then not used and the poll never runs.
```

#### Правка `apps/api/src/config/config.ts`

Было:

```ts
    /** The connected Instagram account's id in Zernio (`account.accountId` of its events). */
    ZERNIO_ACCOUNT_ID: unsetWhenEmpty(
      z.string().regex(/^\S{1,100}$/, { error: 'must be an id without whitespace' }),
    ),
  })
```

Стало:

```ts
    /**
     * The Instagram account's id in Zernio as the server had it before the panel connected one
     * (stage 10, part 29): moved to the database the first time a process reads the account
     * (InstagramAccountStore), never read after. Optional.
     */
    ZERNIO_ACCOUNT_ID: unsetWhenEmpty(
      z.string().regex(/^\S{1,100}$/, { error: 'must be an id without whitespace' }),
    ),
    /**
     * The profile of Zernio the account is connected to (`_id` of `GET /v1/profiles`; stage 10,
     * part 29). Unset: the default profile of the Zernio account, or else its first.
     */
    ZERNIO_PROFILE_ID: unsetWhenEmpty(
      z.string().regex(/^[A-Za-z0-9_-]{1,100}$/, { error: 'must be an id of letters and digits' }),
    ),
  })
```

#### Правка `apps/api/src/config/config.ts`

Было:

```ts
          message: `must be set together with ${set.join(', ')}`,
        });
      }
    }
  });
```

Стало:

```ts
          message: `must be set together with ${set.join(', ')}`,
        });
      }
    }
    // The account and the profile of Zernio mean nothing without its key and secret.
    for (const name of ['ZERNIO_ACCOUNT_ID', 'ZERNIO_PROFILE_ID'] as const) {
      if (env[name] !== undefined && env.ZERNIO_API_KEY === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: 'must be set together with ZERNIO_API_KEY, ZERNIO_WEBHOOK_SECRET',
        });
      }
    }
  });
```

#### Правка `apps/api/src/config/config.ts`

Было:

```ts
const ZERNIO_REQUIRED = ['ZERNIO_API_KEY', 'ZERNIO_WEBHOOK_SECRET', 'ZERNIO_ACCOUNT_ID'] as const;
```

Стало:

```ts
const ZERNIO_REQUIRED = ['ZERNIO_API_KEY', 'ZERNIO_WEBHOOK_SECRET'] as const;
```

#### Правка `apps/api/src/config/config.ts`

Было:

```ts
  /** The connected account's id in Zernio. */
  readonly accountId: string;
```

Стало:

```ts
  /** ZERNIO_ACCOUNT_ID: moved to the database on the first read of the account (stage 10, part 29). */
  readonly accountId: string | undefined;
  /** ZERNIO_PROFILE_ID; undefined — the default profile of the Zernio account. */
  readonly profileId: string | undefined;
```

#### Правка `apps/api/src/config/config.ts`

Было:

```ts
      | 'ZERNIO_ACCOUNT_ID'
      | 'INSTAGRAM_ALLOWED_USERNAMES'
    >
  >,
): ZernioConfig | undefined {
```

Стало:

```ts
      | 'ZERNIO_ACCOUNT_ID'
      | 'ZERNIO_PROFILE_ID'
      | 'INSTAGRAM_ALLOWED_USERNAMES'
    >
  >,
): ZernioConfig | undefined {
```

#### Правка `apps/api/src/config/config.ts`

Было:

```ts
  if (apiKey === undefined || webhookSecret === undefined || accountId === undefined) {
    return undefined;
  }
  return {
    apiKey,
    webhookSecret,
    accountId,
    allowedUsernames: config.INSTAGRAM_ALLOWED_USERNAMES ?? [],
  };
```

Стало:

```ts
  if (apiKey === undefined || webhookSecret === undefined) return undefined;
  return {
    apiKey,
    webhookSecret,
    accountId,
    profileId: config.ZERNIO_PROFILE_ID,
    allowedUsernames: config.INSTAGRAM_ALLOWED_USERNAMES ?? [],
  };
```

#### Правка `apps/api/src/channels/channel-gateway.ts`

Было:

```ts
  /** Sends the message once; throws ChannelSendError when the channel did not take it. */
  send(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
```

Стало:

```ts
  /** Sends the message once; throws ChannelSendError when the channel did not take it. */
  send(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
  /**
   * The channel cannot answer now for a reason only an administrator fixes (stage 10, part 29:
   * Instagram's account is not connected, or must be connected again): the AI's turn does not
   * start and the conversation waits for a manager (`channel_down`). Absent — never.
   */
  unavailable?(): Promise<boolean>;
```

#### Правка `apps/api/src/channels/instagram/zernio-gateway.ts`

Было:

```ts
import { splitText } from './instagram-text.js';
import { ZernioCallError, type ZernioClient } from './zernio-client.js';
```

Стало:

```ts
import { EARLIER_ACCOUNT_PREFIX, type InstagramAccountStore } from './instagram-account.js';
import { splitText } from './instagram-text.js';
import { ZernioCallError, type ZernioClient, ZernioNoAccountError } from './zernio-client.js';
```

#### Правка `apps/api/src/channels/instagram/zernio-gateway.ts`

Было:

```ts
    private readonly fetchFile: (url: string, init: RequestInit) => Promise<Response> = fetch,
  ) {}
```

Стало:

```ts
    private readonly fetchFile: (url: string, init: RequestInit) => Promise<Response> = fetch,
    /**
     * The account of the channel (stage 10, part 29): none connected, or one to be connected
     * again — the AI does not answer Instagram (`unavailable`). None — a test's gateway: never.
     */
    private readonly account?: Pick<InstagramAccountStore, 'unavailable'>,
  ) {}
```

#### Правка `apps/api/src/channels/instagram/zernio-gateway.ts`

Было:

```ts
  newMessageId(): Promise<string> {
    return Promise.resolve(`ig-${randomUUID()}`);
  }
```

Стало:

```ts
  newMessageId(): Promise<string> {
    return Promise.resolve(`ig-${randomUUID()}`);
  }

  /** No account is connected, or it must be connected again (stage 10, part 29). */
  unavailable(): Promise<boolean> {
    return this.account?.unavailable() ?? Promise.resolve(false);
  }
```

#### Правка `apps/api/src/channels/instagram/zernio-gateway.ts`

Было:

```ts
    if (address === undefined) {
      throw new ChannelSendError(
        'the contact has no conversation in Zernio yet: it must write first',
        false,
      );
    }
```

Стало:

```ts
    if (address === undefined) {
      // A customer of the account connected before (stage 10, part 29): its conversation in
      // Zernio is that account's, the account connected now cannot write to it.
      throw new ChannelSendError(
        message.numbers.some((number) => number.startsWith(EARLIER_ACCOUNT_PREFIX))
          ? 'the conversation is of the Instagram account connected before: the account connected now cannot write to it'
          : 'the contact has no conversation in Zernio yet: it must write first',
        false,
      );
    }
```

#### Правка `apps/api/src/channels/instagram/zernio-gateway.ts`

Было:

```ts
  if (!(error instanceof ZernioCallError) || error.status === undefined) {
    return new ChannelSendError(ZERNIO_NO_ANSWER, false, true);
  }
```

Стало:

```ts
  if (error instanceof ZernioNoAccountError) {
    // Nothing was sent: an administrator connects the account (stage 10, part 29).
    return new ChannelSendError('no Instagram account is connected («Каналы» → Instagram)', false);
  }
  if (!(error instanceof ZernioCallError) || error.status === undefined) {
    return new ChannelSendError(ZERNIO_NO_ANSWER, false, true);
  }
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
import { Injectable } from '@nestjs/common';
```

Стало:

```ts
import { Inject, Injectable } from '@nestjs/common';
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
import { STALE_EVENT_MS } from '../whatsapp/waha-intake.js';
import { shapeOf } from './instagram-intake.js';
```

Стало:

```ts
import { STALE_EVENT_MS } from '../whatsapp/waha-intake.js';
import { InstagramAccountStore } from './instagram-account.js';
import { shapeOf } from './instagram-intake.js';
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
/** A message that left the account: kept only when it did not go through the API. */
export const ZERNIO_SENT_EVENT = 'message.sent';
```

Стало:

```ts
/** A message that left the account: kept only when it did not go through the API. */
export const ZERNIO_SENT_EVENT = 'message.sent';
/** The account was connected (again), in Zernio's dashboard or from the panel (stage 10, part 29). */
export const ZERNIO_ACCOUNT_CONNECTED_EVENT = 'account.connected';
/** The account was disconnected, or its connection broke: it must be connected again. */
export const ZERNIO_ACCOUNT_DISCONNECTED_EVENT = 'account.disconnected';
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
  event: z.string().max(100),
  test: z.boolean().optional(),
});
```

Стало:

```ts
  event: z.string().max(100),
  test: z.boolean().optional(),
});

/** What `account.connected` and `account.disconnected` are read for (`WebhookPayloadAccount*`). */
const AccountEventSchema = z.looseObject({
  timestamp: z.string().max(100).optional(),
  account: z.looseObject({
    accountId: z.string().min(1).max(100),
    platform: z.string().max(50).optional(),
  }),
});
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
 * the connected account (ZERNIO_ACCOUNT_ID) on Instagram with a text, and `message.sent` with
```

Стало:

```ts
 * the connected account (the database's, InstagramAccountStore: stage 10, part 29; before,
 * ZERNIO_ACCOUNT_ID) on Instagram with a text, and `message.sent` with
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
 * anything `sentVia` names — is dropped.
```

Стало:

```ts
 * anything `sentVia` names — is dropped. `account.disconnected` of the connected account marks it
 * to be connected again, its `account.connected` lifts that (stage 10, part 29); neither is stored.
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
  readonly #logger: SendersLogger;

  constructor(
    @InjectConfig() config: AppConfig,
    settings: SettingsService,
    @InjectPinoLogger(ZernioIntake.name) logger: SendersLogger,
  ) {
    this.#config = zernioConfigOf(config);
    this.#policy = new ContactPolicy(settings, config);
    this.#logger = logger;
  }
```

Стало:

```ts
  readonly #logger: SendersLogger;
  readonly #accounts: Pick<
    InstagramAccountStore,
    'cachedAccountId' | 'current' | 'markNeedsReconnect' | 'markWorking'
  >;

  constructor(
    @InjectConfig() config: AppConfig,
    settings: SettingsService,
    @InjectPinoLogger(ZernioIntake.name) logger: SendersLogger,
    @Inject(InstagramAccountStore)
    accounts: Pick<
      InstagramAccountStore,
      'cachedAccountId' | 'current' | 'markNeedsReconnect' | 'markWorking'
    >,
  ) {
    this.#config = zernioConfigOf(config);
    this.#policy = new ContactPolicy(settings, config);
    this.#logger = logger;
    this.#accounts = accounts;
  }
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
    const event = envelope.data.event;
    if (event !== ZERNIO_RECEIVED_EVENT && event !== ZERNIO_SENT_EVENT) {
```

Стало:

```ts
    const event = envelope.data.event;
    if (event === ZERNIO_ACCOUNT_CONNECTED_EVENT || event === ZERNIO_ACCOUNT_DISCONNECTED_EVENT) {
      return this.#accountEvent(event, parsed);
    }
    if (event !== ZERNIO_RECEIVED_EVENT && event !== ZERNIO_SENT_EVENT) {
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
    if (account.accountId !== config.accountId) return dropped(event, 'other-session');
```

Стало:

```ts
    if (account.accountId !== (await this.#accounts.cachedAccountId())) {
      return dropped(event, 'other-session');
    }
```

#### Правка `apps/api/src/channels/instagram/zernio-intake.ts`

Было:

```ts
      payload: { ...payload },
    };
  }
}
```

Стало:

```ts
      payload: { ...payload },
    };
  }

  /**
   * `account.disconnected` of the connected account (stage 10, part 29): it must be connected
   * again — the alerts show it, the AI does not answer Instagram meanwhile; its `account.connected`
   * (connected again, in Zernio's dashboard too) lifts that. Another account's changes nothing: an
   * account becomes the channel's only by «Подключить» in the panel. Nothing is stored as an event.
   */
  async #accountEvent(event: string, parsed: unknown): Promise<Reception> {
    const read = AccountEventSchema.safeParse(parsed);
    if (!read.success) return dropped(event, 'malformed');
    const { accountId, platform } = read.data.account;
    if (platform !== undefined && platform !== 'instagram') return dropped(event, 'unused-event');
    if (accountId !== (await this.#accounts.cachedAccountId())) {
      return dropped(event, 'other-session');
    }
    if (event === ZERNIO_ACCOUNT_DISCONNECTED_EVENT) {
      // A late repeat of an old disconnect, after the same account was connected again, must not
      // silence the bot: an event older than the connection is let go.
      const happenedAt = Date.parse(read.data.timestamp ?? '');
      const connectedAt = (await this.#accounts.current())?.connectedAt ?? null;
      if (!Number.isNaN(happenedAt) && connectedAt !== null && happenedAt < connectedAt.getTime()) {
        return dropped(event, 'unused-event');
      }
      await this.#accounts.markNeedsReconnect(accountId);
    } else {
      await this.#accounts.markWorking(accountId);
    }
    return dropped(event, 'unused-event');
  }
}
```

#### Правка `apps/api/src/channels/channels-worker.module.ts`

Было:

```ts
import {
  INSTAGRAM_CLIENT,
  instagramClientProvider,
  ZERNIO_CLIENT,
  zernioClientProvider,
} from './instagram/instagram.providers.js';
```

Стало:

```ts
import { InstagramAccountStore } from './instagram/instagram-account.js';
import {
  INSTAGRAM_CLIENT,
  instagramClientProvider,
  ZERNIO_CLIENT,
  zernioClientProvider,
} from './instagram/instagram.providers.js';
```

#### Правка `apps/api/src/channels/channels-worker.module.ts`

Было:

```ts
        zernioClientProvider,
        // The way in of Instagram's messages while Meta sends no webhook for them (stage 7).
```

Стало:

```ts
        // The account Instagram goes through in Zernio: the database's (stage 10, part 29).
        InstagramAccountStore,
        zernioClientProvider,
        // The way in of Instagram's messages while Meta sends no webhook for them (stage 7).
```

#### Правка `apps/api/src/channels/channels-worker.module.ts`

Было:

```ts
            INSTAGRAM_CLIENT,
            ZERNIO_CLIENT,
          ],
          useFactory: (
            client: WahaClient | null,
            events: WahaEventReader,
            contacts: WhatsAppContacts,
            queue: QueueService,
            instagram: InstagramClient | null,
            zernio: ZernioClient | null,
          ): readonly ChannelGateway[] =>
```

Стало:

```ts
            INSTAGRAM_CLIENT,
            ZERNIO_CLIENT,
            InstagramAccountStore,
          ],
          useFactory: (
            client: WahaClient | null,
            events: WahaEventReader,
            contacts: WhatsAppContacts,
            queue: QueueService,
            instagram: InstagramClient | null,
            zernio: ZernioClient | null,
            accounts: InstagramAccountStore,
          ): readonly ChannelGateway[] =>
```

#### Правка `apps/api/src/channels/channels-worker.module.ts`

Было:

```ts
              ...(zernio === null ? [] : [new ZernioGateway(zernio)]),
```

Стало:

```ts
              ...(zernio === null ? [] : [new ZernioGateway(zernio, Date.now, fetch, accounts)]),
```

#### Правка `apps/api/src/channels/channels-web.module.ts`

Было:

```ts
import { instagramClientProvider } from './instagram/instagram.providers.js';
```

Стало:

```ts
import { InstagramAccountStore } from './instagram/instagram-account.js';
import { instagramClientProvider, zernioClientProvider } from './instagram/instagram.providers.js';
```

#### Правка `apps/api/src/channels/channels-web.module.ts`

Было:

```ts
    instagramClientProvider,
    InstagramIntake,
    ZernioIntake,
```

Стало:

```ts
    instagramClientProvider,
    InstagramIntake,
    // The account Instagram goes through in Zernio and its client (stage 10, part 29): the intake
    // takes in that account's events only.
    InstagramAccountStore,
    zernioClientProvider,
    ZernioIntake,
```

#### Правка `apps/api/src/instagram-probe.ts`

Было:

```ts
  write(`configured account id: ${zernio.accountId}`);
  const client = new ZernioClient({ apiKey: zernio.apiKey, accountId: zernio.accountId });
```

Стало:

```ts
  // The account is the database's since stage 10, part 29 («Каналы» → Instagram): the variable is
  // only what the first start moved there.
  write(`ZERNIO_ACCOUNT_ID: ${zernio.accountId ?? '(unset)'}`);
  const client = new ZernioClient({
    apiKey: zernio.apiKey,
    accountId: () => Promise.resolve(zernio.accountId ?? null),
  });
```

#### Правка `apps/api/src/instagram-probe.ts`

Было:

```ts
    if (!accounts.some((account) => account.id === zernio.accountId)) {
```

Стало:

```ts
    if (
      zernio.accountId !== undefined &&
      !accounts.some((account) => account.id === zernio.accountId)
    ) {
```

Применение: `node $T/apply-step.mjs $P 1 3 .`, `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Миграция**

```bash
pnpm --filter @amin/contracts build >/dev/null
pnpm --filter @amin/api db:generate --name instagram_account 2>&1 | tail -2
```

Expected: drizzle-kit пишет `drizzle/0067_instagram_account.sql`, `meta/0067_snapshot.json` и запись в `_journal.json`. SQL заменяется на повторяемый (как 0057):

Замените содержимое `apps/api/drizzle/0067_instagram_account.sql`:

```sql
-- drizzle-kit (`db:generate --name instagram_account`) by schema.ts, then made safe to run again
-- (stage 10, part 29): the Instagram account of Zernio in the database instead of
-- ZERNIO_ACCOUNT_ID (one row, made by the first process that reads it), the marks of the return
-- from Zernio's page of consent, and the mark `channel_down` of a conversation.
CREATE TABLE IF NOT EXISTS "instagram_account" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"account_id" text,
	"username" text,
	"platform_user_id" text,
	"connected_at" timestamp with time zone,
	"connected_by" uuid,
	"needs_reconnect_since" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "instagram_connect_marks" (
	"hash" text PRIMARY KEY NOT NULL,
	"manager_id" uuid NOT NULL,
	"profile_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_connected_by_managers_id_fk";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_connected_by_managers_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_id_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_id_check" CHECK ("instagram_account"."id" = 1);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_account_id_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_account_id_check" CHECK (char_length("instagram_account"."account_id") between 1 and 100);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_username_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_username_check" CHECK (char_length("instagram_account"."username") between 1 and 100);--> statement-breakpoint
ALTER TABLE "instagram_account" DROP CONSTRAINT IF EXISTS "instagram_account_platform_user_id_check";--> statement-breakpoint
ALTER TABLE "instagram_account" ADD CONSTRAINT "instagram_account_platform_user_id_check" CHECK (char_length("instagram_account"."platform_user_id") between 1 and 100);--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" DROP CONSTRAINT IF EXISTS "instagram_connect_marks_manager_id_managers_id_fk";--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" ADD CONSTRAINT "instagram_connect_marks_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" DROP CONSTRAINT IF EXISTS "instagram_connect_marks_hash_check";--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" ADD CONSTRAINT "instagram_connect_marks_hash_check" CHECK ("instagram_connect_marks"."hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" DROP CONSTRAINT IF EXISTS "instagram_connect_marks_profile_id_check";--> statement-breakpoint
ALTER TABLE "instagram_connect_marks" ADD CONSTRAINT "instagram_connect_marks_profile_id_check" CHECK (char_length("instagram_connect_marks"."profile_id") between 1 and 100);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "instagram_connect_marks_expires_at_idx" ON "instagram_connect_marks" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "conversations" DROP CONSTRAINT IF EXISTS "conversations_attention_check";--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_attention_check" CHECK ("conversations"."attention" in ('late_message', 'ai_no_key', 'ai_budget', 'preexisting', 'ai_failed', 'channel_down'));
```

`_journal.json` drizzle-kit пишет без перевода строки в конце — дописать: `printf '\n' >> apps/api/drizzle/meta/_journal.json`.

Применение: `node $T/apply-step.mjs $P 1 4 .`; затем `pnpm --filter @amin/api db:check`.

- [ ] **Step 5: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/channels/instagram/zernio-connect-client.spec.ts apps/api/src/channels/instagram/zernio-intake-account.spec.ts apps/api/src/channels/instagram/zernio-intake.spec.ts apps/api/src/channels/instagram/zernio-gateway.spec.ts apps/api/src/config/config.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/ai-turn-tables.int-spec.ts apps/api/test/load-channels.int-spec.ts apps/api/test/zernio-media.int-spec.ts apps/api/test/channels-api.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 6: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api packages/contracts
git commit -m "feat(instagram): the account of Zernio lives in the database; ZERNIO_ACCOUNT_ID is moved there once

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 2: API `channels/instagram`, вебхук, предупреждения, пометка диалогов `channel_down`

**Files:**
- Create: `apps/api/src/channels/instagram/instagram-channel-admin.ts`, `apps/api/src/channels/instagram/instagram-channel.controller.ts`, `apps/api/test/instagram-channel-api.int-spec.ts`, `apps/api/test/ai-turns-instagram-down.int-spec.ts`
- Modify: `packages/contracts/src/channels.ts`, `packages/contracts/src/alerts.ts`, `apps/api/src/channels/channel-alerts.ts`, `apps/api/src/channels/channels-web.module.ts`, `apps/api/src/ai/ai-turns.ts`, `apps/api/src/ai/ai-replies.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/test/instagram-channel-api.int-spec.ts`:

```ts
import { createHmac } from 'node:crypto';
import {
  AlertsResponseSchema,
  ApiErrorSchema,
  ChannelsErrorCode,
  InstagramChannelSchema,
  InstagramConnectSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { InstagramAccountStore } from '../src/channels/instagram/instagram-account.js';
import { markHash } from '../src/channels/instagram/instagram-channel-admin.js';
import { ZERNIO_CLIENT } from '../src/channels/instagram/instagram.providers.js';
import {
  type ZernioAccountDetails,
  ZernioClient,
  type ZernioHealth,
  type ZernioWebhook,
} from '../src/channels/instagram/zernio-client.js';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  customerIdentities,
  customers,
  instagramAccount,
  instagramConnectMarks,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const SECRET = 'whsec-0123456789abcdef';
const KEY = 'sk-test-0123456789abcdef';
/** The account the server had in ZERNIO_ACCOUNT_ID before the panel connected one. */
const LEGACY = '66b2e19d8c3f5a7e9d0b1c2d';
const PROFILE = '64f0aaaaaaaaaaaaaaaaaaaa';
const AUTH_URL = 'https://www.instagram.com/oauth/authorize?client_id=zernio';

/** Zernio as the panel's tests need it: the accounts it has, what it was asked. */
class FakeZernio {
  accounts = new Map<string, ZernioAccountDetails>();
  health = new Map<string, ZernioHealth>();
  hooks: ZernioWebhook[] = [];
  asked: { call: string; args: unknown[] }[] = [];

  #note(call: string, ...args: unknown[]) {
    this.asked.push({ call, args });
  }
  profiles() {
    this.#note('profiles');
    return Promise.resolve([
      { id: 'other-profile', isDefault: false },
      { id: PROFILE, isDefault: true },
    ]);
  }
  connectUrl(request: unknown) {
    this.#note('connectUrl', request);
    return Promise.resolve({ authUrl: AUTH_URL });
  }
  account(accountId: string) {
    this.#note('account', accountId);
    return Promise.resolve(this.accounts.get(accountId) ?? null);
  }
  accountHealth(accountId: string) {
    this.#note('accountHealth', accountId);
    return Promise.resolve(
      this.health.get(accountId) ??
        (this.accounts.has(accountId)
          ? { status: 'healthy', needsReconnect: false, reason: undefined, username: undefined }
          : null),
    );
  }
  deleteAccount(accountId: string) {
    this.#note('deleteAccount', accountId);
    this.accounts.delete(accountId);
    return Promise.resolve();
  }
  webhooks() {
    this.#note('webhooks');
    return Promise.resolve(this.hooks);
  }
  createWebhook(webhook: { url: string; secret: string; events: readonly string[] }) {
    this.#note('createWebhook', webhook);
    this.hooks.push({
      id: 'w-1',
      url: webhook.url,
      events: [...webhook.events],
      active: true,
      secret: webhook.secret,
    });
    return Promise.resolve();
  }
  updateWebhook(webhook: unknown) {
    this.#note('updateWebhook', webhook);
    return Promise.resolve();
  }
}

const instagramOf = (
  id: string,
  overrides: Partial<ZernioAccountDetails> = {},
): ZernioAccountDetails => ({
  id,
  platform: 'instagram',
  profileId: PROFILE,
  username: 'agency.kg',
  platformUserId: '17841400000000001',
  active: true,
  needsReconnection: false,
  ...overrides,
});

/**
 * «Каналы» → Instagram (stage 10, part 29): the account of Zernio connected from the panel and
 * kept in the database. A database of its own: the account is one row, and another account sets
 * the customers of Instagram aside.
 */
describe('the Instagram routes of «Каналы» (stage 10, part 29)', () => {
  const zernio = new FakeZernio();
  let database: { name: string; url: string };
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  const call = (method: 'GET' | 'POST', url: string, cookie?: string, payload?: unknown) =>
    app.inject({
      method,
      url: `/api/channels/instagram${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });
  const stateOf = async (cookie = admin.cookie) => {
    const res = await call('GET', '', cookie);
    expect(res.statusCode).toBe(200);
    return InstagramChannelSchema.parse(res.json());
  };
  /** «Подключить»: the address of the page of consent and the mark of the return in it. */
  const started = async (cookie = admin.cookie, path = '/connect') => {
    // «Подключить» is for the first account: one connected is disconnected first.
    if (path === '/connect' && (await row())?.accountId) {
      expect((await call('POST', '/disconnect', cookie)).statusCode).toBe(200);
    }
    const res = await call('POST', path, cookie);
    expect(res.statusCode).toBe(200);
    expect(InstagramConnectSchema.parse(res.json())).toEqual({ authUrl: AUTH_URL });
    const request = zernio.asked.filter((asked) => asked.call === 'connectUrl').at(-1)!.args[0] as {
      redirectUrl: string;
      profileId: string;
      reconnectAccountId?: string;
    };
    const mark = new URL(request.redirectUrl).searchParams.get('igconnect')!;
    return { mark, request };
  };
  const back = (mark: string, accountId: string | undefined, cookie = admin.cookie) =>
    call('POST', '/return', cookie, { mark, ...(accountId === undefined ? {} : { accountId }) });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const alertsOf = async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/alerts',
      headers: { cookie: admin.cookie },
    });
    return AlertsResponseSchema.parse(res.json()).alerts.filter(
      (alert) => alert.channel === 'instagram',
    );
  };
  const row = async () => (await db.select().from(instagramAccount))[0];

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_ig');
    await runMigrations(database.url);
    app = await createTestApp({
      databaseUrl: database.url,
      env: {
        ZERNIO_API_KEY: KEY,
        ZERNIO_WEBHOOK_SECRET: SECRET,
        ZERNIO_ACCOUNT_ID: LEGACY,
        INSTAGRAM_ALLOWED_USERNAMES: '*',
      },
      overrides: [{ provide: ZERNIO_CLIENT, useValue: zernio }],
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  beforeEach(() => {
    zernio.asked.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('opens its routes to administrators only, as WhatsApp’s', async () => {
    const manager = await signIn(app, { role: 'manager' });
    for (const [method, url] of [
      ['GET', ''],
      ['POST', '/connect'],
      ['POST', '/reconnect'],
      ['POST', '/disconnect'],
    ] as const) {
      expect((await call(method, url)).statusCode).toBe(401);
      expect((await call(method, url, manager.cookie)).statusCode).toBe(403);
    }
    const crossSite = await app.inject({
      method: 'POST',
      url: '/api/channels/instagram/connect',
      headers: { cookie: admin.cookie, origin: 'https://evil.example' },
    });
    expect(crossSite.statusCode).toBe(403);
    expect(zernio.asked).toEqual([]);
  });

  it('moves the account of ZERNIO_ACCOUNT_ID to the database once, and shows its health, never the key', async () => {
    zernio.accounts.set(LEGACY, instagramOf(LEGACY, { platformUserId: '17841400000000000' }));

    const res = await call('GET', '', admin.cookie);

    const shown = InstagramChannelSchema.parse(res.json());
    expect(shown).toEqual({
      configured: true,
      state: 'working',
      username: 'agency.kg',
      connectedAt: shown.connectedAt,
      connectedBy: null,
      reason: null,
    });
    expect(shown.connectedAt).not.toBeNull();
    expect(res.body).not.toContain(KEY);
    expect(res.body).not.toContain(SECRET);
    expect(await row()).toMatchObject({
      accountId: LEGACY,
      username: 'agency.kg',
      platformUserId: '17841400000000000',
    });
    expect(await alertsOf()).toEqual([]);
  });

  it('starts the connection: the profile, the webhook made, the mark kept as its hash only', async () => {
    const { mark, request } = await started();

    expect(request.profileId).toBe(PROFILE);
    expect(request.redirectUrl).toMatch(/^http:\/\/localhost(:\d+)?\/channels\?igconnect=/);
    expect(mark).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const created = zernio.asked.find((asked) => asked.call === 'createWebhook')!.args[0] as {
      url: string;
    };
    expect(created.url).toMatch(/\/api\/webhooks\/instagram$/);
    expect(created).toMatchObject({
      secret: SECRET,
      events: ['message.received', 'message.sent', 'account.connected', 'account.disconnected'],
    });
    const marks = await db.select().from(instagramConnectMarks);
    expect(marks.map((kept) => kept.hash)).toContain(markHash(mark));
    expect(JSON.stringify(marks)).not.toContain(mark);
  });

  it('completes a webhook without the events of the account instead of making another', async () => {
    const made = zernio.hooks[0]!;
    zernio.hooks.splice(0, zernio.hooks.length, {
      id: 'w-old',
      url: `${made.url}/`,
      events: ['message.received', 'message.sent'],
      active: true,
      secret: undefined,
    });

    const res = await call('POST', '/connect', admin.cookie);

    expect(res.statusCode).toBe(200);
    expect(zernio.asked.some((asked) => asked.call === 'createWebhook')).toBe(false);
    expect(zernio.asked.find((asked) => asked.call === 'updateWebhook')?.args[0]).toEqual({
      id: 'w-old',
      events: ['message.received', 'message.sent', 'account.connected', 'account.disconnected'],
    });
  });

  it('refuses a mark of another administrator, an expired one and one used already', async () => {
    zernio.accounts.set('acc-new', instagramOf('acc-new', { platformUserId: '17841400000000000' }));
    const other = await signIn(app, { role: 'admin' });
    const { mark } = await started();

    const foreign = await back(mark, 'acc-new', other.cookie);
    expect(foreign.statusCode).toBe(409);
    expect(errorOf(foreign).code).toBe(ChannelsErrorCode.connectExpired);

    expect((await back(mark, 'acc-new')).statusCode).toBe(200);
    const again = await back(mark, 'acc-new');
    expect(again.statusCode).toBe(409);
    expect(errorOf(again).code).toBe(ChannelsErrorCode.connectExpired);

    const late = await started();
    await db
      .update(instagramConnectMarks)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(instagramConnectMarks.hash, markHash(late.mark)));
    const expired = await back(late.mark, 'acc-new');
    expect(expired.statusCode).toBe(409);
    expect(errorOf(expired).code).toBe(ChannelsErrorCode.connectExpired);
  });

  it('keeps only an account Zernio confirms: Instagram, of the profile, active', async () => {
    zernio.accounts.set('acc-fb', instagramOf('acc-fb', { platform: 'facebook' }));
    zernio.accounts.set('acc-elsewhere', instagramOf('acc-elsewhere', { profileId: 'other' }));
    zernio.accounts.set('acc-off', instagramOf('acc-off', { active: false }));
    await call('POST', '/disconnect', admin.cookie);
    const before = await row();

    for (const accountId of ['acc-fb', 'acc-elsewhere', 'acc-off', 'acc-unknown']) {
      const { mark } = await started();
      const res = await back(mark, accountId);
      expect(res.statusCode).toBe(409);
      expect(errorOf(res).code).toBe(ChannelsErrorCode.connectRefused);
    }
    const { mark } = await started();
    const cancelled = await call('POST', '/return', admin.cookie, { mark, error: 'oauth_denied' });
    expect(errorOf(cancelled).code).toBe(ChannelsErrorCode.connectRefused);

    expect(await row()).toEqual(before);
  });

  it('connects the confirmed account: who and when; the same Instagram account keeps its customers', async () => {
    const [customer] = await db.insert(customers).values({ name: 'Айгуль' }).returning();
    await db.insert(customerIdentities).values([
      {
        customerId: customer!.id,
        channel: 'instagram',
        kind: 'instagram',
        externalId: 'zernio:c-1',
      },
      {
        customerId: customer!.id,
        channel: 'instagram',
        kind: 'instagram_username',
        externalId: 'aigul',
      },
    ]);
    zernio.accounts.set(
      'acc-same',
      instagramOf('acc-same', { platformUserId: '17841400000000000' }),
    );
    const { mark } = await started();

    const res = await back(mark, 'acc-same');

    expect(InstagramChannelSchema.parse(res.json())).toMatchObject({
      state: 'working',
      username: 'agency.kg',
      connectedBy: admin.manager.name,
    });
    expect(await row()).toMatchObject({ accountId: 'acc-same', connectedBy: admin.manager.id });
    const identities = await db
      .select({ externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, customer!.id));
    expect(identities.map((identity) => identity.externalId).sort()).toEqual([
      'aigul',
      'zernio:c-1',
    ]);
  });

  it('sets the customers of the account before aside when another Instagram account is connected', async () => {
    zernio.accounts.set(
      'acc-other',
      instagramOf('acc-other', { username: 'travel.kg', platformUserId: '17841499999999999' }),
    );
    const { mark } = await started();

    expect((await back(mark, 'acc-other')).statusCode).toBe(200);

    const identities = await db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.channel, 'instagram'));
    expect(identities.length).toBeGreaterThan(0);
    for (const identity of identities) {
      expect(identity.externalId).toMatch(/^was:[0-9a-z]+:(zernio:c-1|aigul)$/);
    }
    expect(await row()).toMatchObject({ accountId: 'acc-other', username: 'travel.kg' });
  });

  it('sends every message as the account of the database', async () => {
    const bodies: unknown[] = [];
    const store = app.get(InstagramAccountStore);
    const client = new ZernioClient({
      apiKey: new Secret(KEY),
      accountId: () => store.accountId(),
      fetch: (_url, init) => {
        bodies.push(JSON.parse(init!.body as string));
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    await client.sendText(
      'conv-9',
      'Здравствуйте',
      { idempotencyKey: 'ig-9:0' },
      AbortSignal.timeout(5_000),
    );

    expect(bodies).toEqual([{ accountId: 'acc-other', message: 'Здравствуйте' }]);
  });

  it('marks the account to be connected again: by its health, and by Zernio’s webhook', async () => {
    zernio.health.set('acc-other', {
      status: 'error',
      needsReconnect: true,
      reason: 'Token expired',
      username: undefined,
    });

    expect(await stateOf()).toMatchObject({ state: 'reconnect', reason: 'Token expired' });
    expect(await alertsOf()).toEqual([
      expect.objectContaining({ channel: 'instagram', kind: 'instagram_reconnect' }),
    ]);

    zernio.health.delete('acc-other');
    await stateOf();
    expect(await alertsOf()).toEqual([]);

    const body = Buffer.from(
      JSON.stringify({
        id: 'evt-disc-1',
        event: 'account.disconnected',
        timestamp: new Date().toISOString(),
        account: {
          accountId: 'acc-other',
          profileId: PROFILE,
          platform: 'instagram',
          username: 'travel.kg',
          disconnectionType: 'unintentional',
          reason: 'Token revoked',
        },
      }),
    );
    const delivered = await app.inject({
      method: 'POST',
      url: '/api/webhooks/instagram',
      headers: {
        'content-type': 'application/json',
        'x-zernio-signature': createHmac('sha256', SECRET).update(body).digest('hex'),
      },
      payload: body,
    });
    expect(delivered.statusCode).toBe(200);
    expect((await row())?.needsReconnectSince).toBeInstanceOf(Date);
    expect(await alertsOf()).toEqual([expect.objectContaining({ kind: 'instagram_reconnect' })]);
  });

  it('reconnects the connected account: Zernio is asked with it', async () => {
    const { request, mark } = await started(admin.cookie, '/reconnect');

    expect(request.reconnectAccountId).toBe('acc-other');
    expect((await back(mark, 'acc-other')).statusCode).toBe(200);
    expect((await row())?.needsReconnectSince).toBeNull();
  });

  it('disconnects the account in Zernio and forgets it: Instagram is shown not connected', async () => {
    const res = await call('POST', '/disconnect', admin.cookie);

    expect(InstagramChannelSchema.parse(res.json())).toMatchObject({
      state: 'none',
      username: null,
    });
    expect(zernio.asked.filter((asked) => asked.call === 'deleteAccount')).toEqual([
      { call: 'deleteAccount', args: ['acc-other'] },
    ]);
    expect(await row()).toMatchObject({ accountId: null, username: 'travel.kg' });
    expect(await alertsOf()).toEqual([expect.objectContaining({ kind: 'instagram_unpaired' })]);
    const reconnect = await call('POST', '/reconnect', admin.cookie);
    expect(errorOf(reconnect).code).toBe(ChannelsErrorCode.noAccount);
    // ZERNIO_ACCOUNT_ID is not read again: the disconnect stays one.
    expect(await app.get(InstagramAccountStore).accountId()).toBeNull();
  });

  it('refuses to connect a second account while one is connected: it would stay in Zernio', async () => {
    zernio.accounts.set('acc-first', instagramOf('acc-first', { platformUserId: 'P0' }));
    const { mark } = await started();
    expect((await back(mark, 'acc-first')).statusCode).toBe(200);
    zernio.asked.length = 0;

    const res = await call('POST', '/connect', admin.cookie);

    expect(res.statusCode).toBe(409);
    expect(errorOf(res).code).toBe(ChannelsErrorCode.alreadyConnected);
    expect(zernio.asked.some((asked) => asked.call === 'connectUrl')).toBe(false);
    expect(await row()).toMatchObject({ accountId: 'acc-first' });
  });

  it('keeps who the account is before disconnecting it: a next one is told apart by that', async () => {
    // The account was never seen healthy on the page: only its id is known, not who it is.
    zernio.accounts.set(
      'acc-p1',
      instagramOf('acc-p1', { username: 'ivan', platformUserId: undefined }),
    );
    const { mark } = await started();
    expect((await back(mark, 'acc-p1')).statusCode).toBe(200);
    expect(await row()).toMatchObject({ accountId: 'acc-p1', platformUserId: null });
    zernio.health.set('acc-p1', {
      status: 'error',
      needsReconnect: true,
      reason: 'Token expired',
      username: undefined,
    });
    const [customer] = await db.insert(customers).values({ name: 'Иван' }).returning();
    await db.insert(customerIdentities).values({
      customerId: customer!.id,
      channel: 'instagram',
      kind: 'instagram_username',
      externalId: 'ivan',
    });
    zernio.accounts.set(
      'acc-p1',
      instagramOf('acc-p1', { username: 'ivan', platformUserId: 'P1' }),
    );
    zernio.asked.length = 0;

    expect((await call('POST', '/disconnect', admin.cookie)).statusCode).toBe(200);

    const calls = zernio.asked.map((asked) => asked.call);
    expect(calls.indexOf('account')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('account')).toBeLessThan(calls.indexOf('deleteAccount'));
    expect(await row()).toMatchObject({ accountId: null, platformUserId: 'P1' });
    zernio.health.delete('acc-p1');
    zernio.accounts.set(
      'acc-p2',
      instagramOf('acc-p2', { username: 'other', platformUserId: 'P2' }),
    );
    const next = await started();
    expect((await back(next.mark, 'acc-p2')).statusCode).toBe(200);
    const [identity] = await db
      .select({ externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, customer!.id));
    expect(identity!.externalId).toMatch(/^was:[0-9a-z]+:ivan$/);
  });
});

describe('Instagram of «Каналы» without Zernio on the server (stage 10, part 29)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('says it is not configured, and refuses its actions', async () => {
    const admin = await signIn(app, { role: 'admin' });
    const get = await app.inject({
      method: 'GET',
      url: '/api/channels/instagram',
      headers: { cookie: admin.cookie },
    });

    expect(get.json()).toEqual({
      configured: false,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
    });
    const connect = await app.inject({
      method: 'POST',
      url: '/api/channels/instagram/connect',
      headers: { cookie: admin.cookie },
    });
    expect(connect.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(connect.json()).code).toBe(ChannelsErrorCode.notConfigured);
  });
});
```

Создайте `apps/api/test/ai-turns-instagram-down.int-spec.ts`:

```ts
import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, marksForManager, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiTurns, conversations, customers } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};

/**
 * While Instagram's account is not connected, or must be connected again (stage 10, part 29), the
 * AI does not answer Instagram: the turn does not start and the conversation waits for a manager
 * (`channel_down`), as without a key of the model (`ai_no_key`).
 */
describe('the turn of the AI while Instagram’s account is down (stage 10, part 29)', () => {
  let pool: pg.Pool;
  let db: Db;
  let turns: AiTurns;
  let store: ConversationsStore;
  const created = new Set<string>();

  /** A conversation of Instagram whose customer just wrote, its turn due now. */
  const due = async () => {
    const at = new Date(Date.now() - 1_000);
    const outcome = await store.recordInbound({
      channel: 'instagram',
      identities: [
        { kind: 'instagram', externalId: `zernio:conv-${randomUUID()}` },
        { kind: 'instagram_username', externalId: `client.${randomUUID().slice(0, 8)}` },
      ],
      externalId: `test-ig-down-${randomUUID()}`,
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

  beforeAll(() => {
    const config = loadConfig({
      DATABASE_URL: inject('databaseUrl'),
      ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
      ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
      INSTAGRAM_ALLOWED_USERNAMES: '*',
    });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    const policy = new ContactPolicy(
      new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined }),
      config,
    );
    turns = new AiTurns(
      pool,
      policy,
      new QueueService(createBoss({ pool, role: 'web' })),
      new AiRunLog(db),
    );
    store = new ConversationsStore(pool, policy);
  });

  afterEach(async () => {
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    const ids = db
      .select({ id: conversations.id })
      .from(conversations)
      .where(inArray(conversations.customerId, [...created]));
    await db.delete(aiTurns).where(inArray(aiTurns.conversationId, ids));
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('does not start the turn and leaves the conversation to a manager (`channel_down`)', async () => {
    const conversationId = await due();

    const outcome = await turns.take(conversationId, { ...CONDITIONS, instagramUnavailable: true });

    expect(outcome).toEqual({ kind: 'skipped', reason: 'channel_down' });
    expect(marksForManager('channel_down')).toBe(true);
    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(conversation).toMatchObject({ attention: 'channel_down', aiDueAt: null });
    expect(conversation!.attentionAt).toBeInstanceOf(Date);
  });

  it('answers Instagram as before while its account works', async () => {
    const conversationId = await due();

    const outcome = await turns.take(conversationId, {
      ...CONDITIONS,
      instagramUnavailable: false,
    });

    expect(outcome.kind).toBe('taken');
  });
});
```

Применение: `node $T/apply-step.mjs $P 2 1 .`

- [ ] **Step 2: Тесты падают**

Run:

```bash
for f in apps/api/test/instagram-channel-api.int-spec.ts apps/api/test/ai-turns-instagram-down.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error:" | head -3; done
```

Expected: оба падают (нет `instagram-channel-admin.ts`; ход Instagram при `instagramUnavailable` начинается).

- [ ] **Step 3: Код**

Создайте `apps/api/src/channels/instagram/instagram-channel-admin.ts`:

```ts
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  INSTAGRAM_RETURN_PARAM,
  type InstagramChannel,
  type InstagramConnect,
  type InstagramReturnRequest,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { type AppConfig, zernioConfigOf } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { withoutCustomerData } from '../../conversations/data-error.js';
import type { Db } from '../../db/client.js';
import { DATABASE_POOL, InjectDb } from '../../db/database.module.js';
import { instagramConnectMarks, type Manager } from '../../db/schema.js';
import {
  ActorNotAdminError,
  underAdminAccessLock,
} from '../../managers/manager-accounts.service.js';
import { InstagramAccountStore } from './instagram-account.js';
import { ZERNIO_CLIENT } from './instagram.providers.js';
import { ZernioCallError, type ZernioClient, type ZernioHealth } from './zernio-client.js';
import {
  ZERNIO_ACCOUNT_CONNECTED_EVENT,
  ZERNIO_ACCOUNT_DISCONNECTED_EVENT,
  ZERNIO_RECEIVED_EVENT,
  ZERNIO_SENT_EVENT,
} from './zernio-intake.js';

/** The longest the section waits for Zernio per call. */
export const INSTAGRAM_CALL_TIMEOUT_MS = 10_000;
/** How long a mark of the return from Zernio's page is good for. */
export const CONNECT_MARK_TTL_MS = 15 * 60_000;
/** Marks older than this are deleted when a new one is made. */
export const CONNECT_MARK_KEPT_MS = 24 * 60 * 60_000;
/** The events the webhook of the platform needs: the messages (ZernioIntake) and the account. */
export const INSTAGRAM_WEBHOOK_EVENTS = [
  ZERNIO_RECEIVED_EVENT,
  ZERNIO_SENT_EVENT,
  ZERNIO_ACCOUNT_CONNECTED_EVENT,
  ZERNIO_ACCOUNT_DISCONNECTED_EVENT,
] as const;
/** The name of the webhook the platform makes in Zernio (1 to 50 characters). */
export const INSTAGRAM_WEBHOOK_NAME = 'amin Instagram';
/** Where Zernio delivers the events: Instagram's own route (WebhookController). */
export const INSTAGRAM_WEBHOOK_PATH = '/api/webhooks/instagram';
/** A code of Zernio's refusal on the way back that may be repeated: a word. */
const SAFE_CODE = /^[a-z0-9_]{1,64}$/;

/** Zernio's key or the secret of its webhook is not set on the server. */
export class InstagramNotConfiguredError extends Error {
  override readonly name = 'InstagramNotConfiguredError';
  constructor() {
    super('Instagram is not configured');
  }
}

/** Zernio did not answer, or refused: the message names the operation and a status at most. */
export class InstagramUnavailableError extends Error {
  override readonly name = 'InstagramUnavailableError';
}

/** No account is connected: there is nothing to connect again. */
export class InstagramNoAccountError extends Error {
  override readonly name = 'InstagramNoAccountError';
  constructor() {
    super('No Instagram account is connected');
  }
}

/** An account is connected already: «Подключить» is for the first one, «Переподключить» for it. */
export class InstagramAlreadyConnectedError extends Error {
  override readonly name = 'InstagramAlreadyConnectedError';
  constructor() {
    super('An Instagram account is connected already');
  }
}

/** The mark of the return is not this manager's, has expired, or was used already. */
export class ConnectMarkError extends Error {
  override readonly name = 'ConnectMarkError';
  constructor() {
    super('The mark of the return from Zernio is not valid');
  }
}

/** The account did not come back connected, or Zernio did not confirm it. */
export class ConnectRefusedError extends Error {
  override readonly name = 'ConnectRefusedError';
  constructor(readonly code: string) {
    super(`Instagram was not connected: ${code}`);
  }
}

/** The hash a mark is kept under: the mark itself is never stored. */
export function markHash(mark: string): string {
  return createHash('sha256').update(mark).digest('hex');
}

/**
 * «Каналы» → Instagram (stage 10, part 29), as WhatsApp's page: the state of the account, its
 * connection through Zernio's page of consent and back, its reconnection and its disconnection.
 * Administrators only; every action is checked under the access lock first (underAdminAccessLock),
 * then Zernio is called — outside the transaction. Logged: the administrator's id, the action and
 * the outcome; never the key, the secret, a mark or an address.
 *
 * Connecting: the profile (ZERNIO_PROFILE_ID, or Zernio's default, or its first), the webhook of
 * the platform checked and made or completed (its address, ZERNIO_WEBHOOK_SECRET and
 * INSTAGRAM_WEBHOOK_EVENTS; a refusal of Zernio there does not stop the connection: it is logged),
 * then a random mark, kept as its hash with the administrator, the profile and 15 minutes, goes
 * into the address of the return (`/channels?igconnect=<mark>`). Back from Zernio the page gives
 * the mark and what Zernio added; the mark is used once, by the same administrator, in time — or
 * refused. The `accountId` of the address is not taken on its word: the account is read from
 * Zernio by the key and kept only as an active Instagram account of that profile.
 */
@Injectable()
export class InstagramChannelAdmin {
  constructor(
    @Inject(ZERNIO_CLIENT) private readonly client: ZernioClient | null,
    private readonly accounts: InstagramAccountStore,
    @InjectConfig() private readonly config: AppConfig,
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(InstagramChannelAdmin.name) private readonly logger: PinoLogger,
  ) {}

  /** What the section shows: the account and its health as Zernio tells it now. */
  async state(): Promise<InstagramChannel> {
    const none: InstagramChannel = {
      configured: this.client !== null,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
    };
    if (this.client === null) return none;
    const account = await this.accounts.current();
    if (account === null || account.accountId === null) return none;
    const accountId = account.accountId;
    const shown: InstagramChannel = {
      ...none,
      username: account.username,
      connectedAt: account.connectedAt?.toISOString() ?? null,
      connectedBy: account.connectedBy,
    };
    let health: ZernioHealth | null;
    try {
      health = await this.client.accountHealth(accountId, this.#signal());
    } catch {
      return { ...shown, state: 'unavailable' };
    }
    if (health === null || health.needsReconnect) {
      await this.accounts.markNeedsReconnect(accountId);
      return { ...shown, state: 'reconnect', reason: health?.reason ?? null };
    }
    await this.accounts.markWorking(accountId);
    const username =
      account.username !== null && account.platformUserId !== null
        ? account.username
        : await this.#remember(accountId, account.username ?? health.username ?? null);
    return {
      ...shown,
      username,
      state:
        health.status === 'error' ? 'error' : health.status === 'warning' ? 'warning' : 'working',
      reason: health.status === 'healthy' ? null : (health.reason ?? null),
    };
  }

  /**
   * Where to send the administrator to connect an account (`reconnect`: the connected one again).
   * `origin` — the site the request came from (SameOriginGuard checked it): the return and the
   * webhook are on it. No address: Zernio re-enabled the account at once, and it is connected.
   */
  async connect(actor: Manager, origin: string, reconnect: boolean): Promise<InstagramConnect> {
    const client = this.#client();
    const action = reconnect ? 'reconnect' : 'connect';
    await this.#admin(actor, action);
    const current = await this.accounts.current();
    const reconnectAccountId = reconnect ? (current?.accountId ?? null) : null;
    if (reconnect && reconnectAccountId === null) throw new InstagramNoAccountError();
    // A second account would leave the first one connected in Zernio: disconnect it first.
    if (!reconnect && current?.accountId != null) throw new InstagramAlreadyConnectedError();
    return this.#call(async () => {
      const profileId = await this.#profileId(client);
      await this.#ensureWebhook(client, origin, actor.id);
      const mark = randomBytes(32).toString('base64url');
      await this.#keepMark(mark, actor.id, profileId);
      const redirectUrl = `${origin}/channels?${INSTAGRAM_RETURN_PARAM}=${mark}`;
      const answer = await client.connectUrl(
        {
          profileId,
          redirectUrl,
          ...(reconnectAccountId === null ? {} : { reconnectAccountId }),
        },
        this.#signal(),
      );
      if ('accountId' in answer) {
        await this.#useMark(mark, actor.id);
        await this.#save(client, answer.accountId, profileId, actor);
        return { authUrl: null };
      }
      if (!isHttps(answer.authUrl)) {
        throw new InstagramUnavailableError('Zernio gave no https address to connect at');
      }
      this.logger.info({ actorId: actor.id, action }, 'instagram connection started');
      return { authUrl: answer.authUrl };
    });
  }

  /** Back from Zernio's page: the mark checked and used, the account confirmed and kept. */
  async finish(actor: Manager, request: InstagramReturnRequest): Promise<InstagramChannel> {
    const client = this.#client();
    await this.#admin(actor, 'return');
    const mark = await this.#useMark(request.mark, actor.id);
    if (request.error !== undefined || request.accountId === undefined) {
      const given = request.error?.trim().toLowerCase();
      const code = given !== undefined && SAFE_CODE.test(given) ? given : 'no_account';
      this.logger.warn({ actorId: actor.id, code }, 'instagram connection refused by zernio');
      throw new ConnectRefusedError(code);
    }
    const accountId = request.accountId;
    await this.#call(() => this.#save(client, accountId, mark.profileId, actor));
    return this.state();
  }

  /**
   * The account disconnected in Zernio (`DELETE`; one Zernio has no more is done) and forgotten:
   * nothing is sent or taken in. Its customers and conversations stay.
   */
  async disconnect(actor: Manager): Promise<InstagramChannel> {
    const client = this.#client();
    await this.#admin(actor, 'disconnect');
    const account = await this.accounts.current();
    const accountId = account?.accountId ?? null;
    if (accountId !== null) {
      // Who it is, kept before Zernio forgets it: the next account is told apart by it.
      if (account!.platformUserId === null) {
        try {
          await this.#remember(accountId, account!.username);
        } catch {
          // Only a courtesy: the disconnect must not wait for it.
        }
      }
      await this.#call(() => client.deleteAccount(accountId, this.#signal()));
      await this.accounts.disconnect();
      this.logger.info(
        { actorId: actor.id, action: 'disconnect' },
        'instagram account disconnected',
      );
    }
    return this.state();
  }

  /** The account read from Zernio by the key: kept only as an active Instagram one of the profile. */
  async #save(
    client: ZernioClient,
    accountId: string,
    profileId: string,
    actor: Manager,
  ): Promise<void> {
    const account = await client.account(accountId, this.#signal());
    if (
      account === null ||
      account.platform !== 'instagram' ||
      account.profileId !== profileId ||
      !account.active
    ) {
      this.logger.warn(
        { actorId: actor.id, code: 'not_confirmed' },
        'instagram connection refused: zernio did not confirm the account',
      );
      throw new ConnectRefusedError('not_confirmed');
    }
    const { setAside } = await this.accounts.connect(
      {
        accountId: account.id,
        username: account.username ?? null,
        platformUserId: account.platformUserId ?? null,
      },
      actor.id,
    );
    this.logger.info(
      { actorId: actor.id, action: 'connected', setAside },
      'instagram account connected',
    );
  }

  /** The username of an account known by its id alone (ZERNIO_ACCOUNT_ID): asked once, kept. */
  async #remember(accountId: string, known: string | null): Promise<string | null> {
    let username = known;
    let platformUserId: string | null = null;
    try {
      const account = await this.client!.account(accountId, this.#signal());
      username = account?.username ?? username;
      platformUserId = account?.platformUserId ?? null;
    } catch {
      // Only a courtesy: the health said what matters.
    }
    await this.accounts.remember(accountId, { username, platformUserId });
    return username;
  }

  /** The profile the account is connected to. */
  async #profileId(client: ZernioClient): Promise<string> {
    const configured = zernioConfigOf(this.config)?.profileId;
    if (configured !== undefined) return configured;
    const profiles = await client.profiles(this.#signal());
    const chosen = profiles.find((profile) => profile.isDefault) ?? profiles[0];
    if (chosen === undefined) {
      throw new InstagramUnavailableError('Zernio has no profile to connect the account to');
    }
    return chosen.id;
  }

  /**
   * The webhook of the platform in Zernio: at `origin` + INSTAGRAM_WEBHOOK_PATH, switched on, with
   * INSTAGRAM_WEBHOOK_EVENTS and the secret of ZERNIO_WEBHOOK_SECRET (compared when Zernio shows
   * it: only to the owner's or an admin's key). None — made; incomplete — completed. Zernio's
   * refusal (a key that may not manage webhooks) is logged by its status, and the connection goes on.
   */
  async #ensureWebhook(client: ZernioClient, origin: string, actorId: string): Promise<void> {
    const url = `${origin}${INSTAGRAM_WEBHOOK_PATH}`;
    const secret = zernioConfigOf(this.config)!.webhookSecret.reveal();
    try {
      const hooks = await client.webhooks(this.#signal());
      const ours = hooks.find((hook) => sameAddress(hook.url, url));
      let webhook: 'created' | 'updated' | 'ready';
      if (ours === undefined) {
        await client.createWebhook(
          { name: INSTAGRAM_WEBHOOK_NAME, url, secret, events: INSTAGRAM_WEBHOOK_EVENTS },
          this.#signal(),
        );
        webhook = 'created';
      } else {
        const missing = INSTAGRAM_WEBHOOK_EVENTS.filter((event) => !ours.events.includes(event));
        const otherSecret = ours.secret !== undefined && !sameSecret(ours.secret, secret);
        if (missing.length > 0 || !ours.active || otherSecret) {
          await client.updateWebhook(
            {
              id: ours.id,
              events: [...new Set([...ours.events, ...INSTAGRAM_WEBHOOK_EVENTS])],
              ...(otherSecret ? { secret } : {}),
            },
            this.#signal(),
          );
          webhook = 'updated';
        } else {
          webhook = 'ready';
        }
      }
      this.logger.info({ actorId, webhook }, 'instagram webhook checked');
    } catch (error) {
      if (!(error instanceof ZernioCallError)) throw error;
      this.logger.warn(
        { actorId, status: error.status ?? null, code: error.code ?? null },
        'instagram webhook not checked',
      );
    }
  }

  async #keepMark(mark: string, managerId: string, profileId: string): Promise<void> {
    const now = Date.now();
    await withoutCustomerData('keep a mark of the return from Zernio', async () => {
      await this.db
        .delete(instagramConnectMarks)
        .where(lt(instagramConnectMarks.expiresAt, new Date(now - CONNECT_MARK_KEPT_MS)));
      await this.db.insert(instagramConnectMarks).values({
        hash: markHash(mark),
        managerId,
        profileId,
        expiresAt: new Date(now + CONNECT_MARK_TTL_MS),
      });
    });
  }

  /** The mark of this manager, unused and in time, used now — once, whatever comes after. */
  async #useMark(mark: string, managerId: string): Promise<{ profileId: string }> {
    const [row] = await withoutCustomerData('use a mark of the return from Zernio', () =>
      this.db
        .update(instagramConnectMarks)
        .set({ usedAt: sql`now()` })
        .where(
          and(
            eq(instagramConnectMarks.hash, markHash(mark)),
            eq(instagramConnectMarks.managerId, managerId),
            isNull(instagramConnectMarks.usedAt),
            gt(instagramConnectMarks.expiresAt, new Date()),
          ),
        )
        .returning({ profileId: instagramConnectMarks.profileId }),
    );
    if (row === undefined) {
      this.logger.warn({ actorId: managerId }, 'instagram return refused: the mark is not valid');
      throw new ConnectMarkError();
    }
    return row;
  }

  async #admin(actor: Manager, action: string): Promise<void> {
    try {
      await underAdminAccessLock(this.pool, actor.id, () => Promise.resolve());
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, action, reason: error.name },
          'instagram change refused',
        );
      }
      throw error;
    }
  }

  #client(): ZernioClient {
    if (this.client === null) throw new InstagramNotConfiguredError();
    return this.client;
  }

  #signal(): AbortSignal {
    return AbortSignal.timeout(INSTAGRAM_CALL_TIMEOUT_MS);
  }

  async #call<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof ZernioCallError) throw new InstagramUnavailableError(error.message);
      throw error;
    }
  }
}

function isHttps(url: string): boolean {
  return URL.canParse(url) && new URL(url).protocol === 'https:';
}

/** The same address of a webhook, whatever the case of its host and a trailing slash. */
function sameAddress(a: string, b: string): boolean {
  const normal = (url: string) => url.trim().replace(/\/+$/, '').toLowerCase();
  return normal(a) === normal(b);
}

/** The same secret, compared in constant time. */
function sameSecret(a: string, b: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}
```

Создайте `apps/api/src/channels/instagram/instagram-channel.controller.ts`:

```ts
import {
  ChannelsErrorCode,
  type InstagramChannel,
  type InstagramConnect,
  type InstagramReturnRequest,
  InstagramReturnRequestSchema,
} from '@amin/contracts';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthContext } from '../../auth/auth-context.js';
import { CurrentAuth, Roles } from '../../auth/auth.decorators.js';
import { ZodValidationPipe } from '../../http/zod-validation.pipe.js';
import { ActorNotAdminError } from '../../managers/manager-accounts.service.js';
import {
  ConnectMarkError,
  ConnectRefusedError,
  InstagramAlreadyConnectedError,
  InstagramChannelAdmin,
  InstagramNoAccountError,
  InstagramNotConfiguredError,
  InstagramUnavailableError,
} from './instagram-channel-admin.js';

/** The refusals of the section in the API's error shape, with codes the panel translates. */
function toHttpError(error: unknown): unknown {
  if (error instanceof ActorNotAdminError) return new ForbiddenException(error.message);
  const conflict = (code: string) =>
    new HttpException((error as Error).message, HttpStatus.CONFLICT, { errorCode: code });
  if (error instanceof InstagramNotConfiguredError)
    return conflict(ChannelsErrorCode.notConfigured);
  if (error instanceof InstagramNoAccountError) return conflict(ChannelsErrorCode.noAccount);
  if (error instanceof InstagramAlreadyConnectedError) {
    return conflict(ChannelsErrorCode.alreadyConnected);
  }
  if (error instanceof ConnectMarkError) return conflict(ChannelsErrorCode.connectExpired);
  if (error instanceof ConnectRefusedError) return conflict(ChannelsErrorCode.connectRefused);
  if (error instanceof InstagramUnavailableError) {
    // A 4xx, so its code reaches the panel; the message names Zernio's operation and status only.
    return new HttpException(error.message, HttpStatus.FAILED_DEPENDENCY, {
      errorCode: ChannelsErrorCode.unavailable,
    });
  }
  return error;
}

/** The site the request came from, as SameOriginGuard compares it (proxy headers included). */
function originOf(request: FastifyRequest): string {
  return `${request.protocol}://${request.host}`;
}

/** «Каналы» → Instagram (stage 10, part 29): administrators only, as WhatsApp's routes. */
@Controller('channels/instagram')
@Roles('admin')
export class InstagramChannelController {
  constructor(private readonly instagram: InstagramChannelAdmin) {}

  @Get()
  state(): Promise<InstagramChannel> {
    return this.instagram.state();
  }

  /** The address of Zernio's page of consent to go to: `authUrl`; null — connected at once. */
  @Post('connect')
  @HttpCode(HttpStatus.OK)
  connect(
    @CurrentAuth() auth: AuthContext,
    @Req() request: FastifyRequest,
  ): Promise<InstagramConnect> {
    return this.#run(() => this.instagram.connect(auth.manager, originOf(request), false));
  }

  /** The same for the connected account, to connect it again (`reconnectAccountId`). */
  @Post('reconnect')
  @HttpCode(HttpStatus.OK)
  reconnect(
    @CurrentAuth() auth: AuthContext,
    @Req() request: FastifyRequest,
  ): Promise<InstagramConnect> {
    return this.#run(() => this.instagram.connect(auth.manager, originOf(request), true));
  }

  /** Back from Zernio's page: the mark and what Zernio added to the address of the return. */
  @Post('return')
  @HttpCode(HttpStatus.OK)
  finish(
    @Body(new ZodValidationPipe(InstagramReturnRequestSchema)) body: InstagramReturnRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.finish(auth.manager, body));
  }

  @Post('disconnect')
  @HttpCode(HttpStatus.OK)
  disconnect(@CurrentAuth() auth: AuthContext): Promise<InstagramChannel> {
    return this.#run(() => this.instagram.disconnect(auth.manager));
  }

  async #run<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw toHttpError(error);
    }
  }
}
```

#### Правка `packages/contracts/src/channels.ts`

Было:

```ts
/** The codes of the section's refusals, for the panel's messages. */
export const ChannelsErrorCode = {
  /** 409: WAHA is not configured on the server. */
  notConfigured: 'CHANNEL_NOT_CONFIGURED',
  /** 424: WAHA did not answer, or refused. */
  unavailable: 'CHANNEL_UNAVAILABLE',
  /** 409: the session is not waiting for a QR code to be scanned. */
  noQr: 'CHANNEL_NO_QR',
} as const;
```

Стало:

```ts
/*
 * Instagram in the «Каналы» section (stage 10, part 29): the account the channel goes through in
 * Zernio, connected from the panel through Instagram's page of consent and back. Administrators
 * only. The key of Zernio and the secret of its webhook are never in an answer.
 */

/**
 * The state of the account: `none` — none is connected; `working`; `warning` — it works, Zernio has
 * remarks (`reason`); `reconnect` — it must be connected again (its token is dead, it was
 * disconnected, Zernio has it no more); `error` — Zernio reports an error (`reason`);
 * `unavailable` — Zernio did not answer.
 */
export const INSTAGRAM_ACCOUNT_STATES = [
  'none',
  'working',
  'warning',
  'reconnect',
  'error',
  'unavailable',
] as const;
export type InstagramAccountState = (typeof INSTAGRAM_ACCOUNT_STATES)[number];

export const InstagramChannelSchema = z.object({
  /** ZERNIO_API_KEY and ZERNIO_WEBHOOK_SECRET are set on the server: without them no button works. */
  configured: z.boolean(),
  state: z.enum(INSTAGRAM_ACCOUNT_STATES),
  /** The account's username in Instagram, without `@`; null — none, or not known yet. */
  username: z.string().max(100).nullable(),
  /** When it was connected; null — none, or not known. ISO 8601. */
  connectedAt: z.iso.datetime({ offset: true }).nullable(),
  /** The name of the administrator who connected it; null — none, or not known. */
  connectedBy: z.string().max(500).nullable(),
  /** Zernio's reason while the account is not healthy; null otherwise. */
  reason: z.string().max(300).nullable(),
});
export type InstagramChannel = z.infer<typeof InstagramChannelSchema>;

/**
 * `POST /api/channels/instagram/connect` and `/reconnect`: Instagram's page of consent to go to;
 * null — Zernio connected the account at once.
 */
export const InstagramConnectSchema = z.object({
  authUrl: z.url({ protocol: /^https$/ }).nullable(),
});
export type InstagramConnect = z.infer<typeof InstagramConnectSchema>;

/** The parameter of the address of the return («Каналы») the mark goes in. */
export const INSTAGRAM_RETURN_PARAM = 'igconnect';

/**
 * Body of `POST /api/channels/instagram/return`: the mark of the address of the return, and what
 * Zernio added to it — `accountId` on success, `error` on failure.
 */
export const InstagramReturnRequestSchema = z.object({
  mark: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
  accountId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,100}$/)
    .optional(),
  error: z.string().max(200).optional(),
});
export type InstagramReturnRequest = z.infer<typeof InstagramReturnRequestSchema>;

/** The codes of the section's refusals, for the panel's messages. */
export const ChannelsErrorCode = {
  /** 409: WAHA (or Zernio, for Instagram) is not configured on the server. */
  notConfigured: 'CHANNEL_NOT_CONFIGURED',
  /** 424: WAHA (or Zernio) did not answer, or refused. */
  unavailable: 'CHANNEL_UNAVAILABLE',
  /** 409: the session is not waiting for a QR code to be scanned. */
  noQr: 'CHANNEL_NO_QR',
  /** 409: no Instagram account is connected (stage 10, part 29). */
  noAccount: 'CHANNEL_NO_ACCOUNT',
  /** 409: an Instagram account is connected already: disconnect it before connecting another. */
  alreadyConnected: 'CHANNEL_ALREADY_CONNECTED',
  /** 409: the mark of the return is another administrator's, has expired, or was used. */
  connectExpired: 'CHANNEL_CONNECT_EXPIRED',
  /** 409: the account did not come back connected, or Zernio did not confirm it. */
  connectRefused: 'CHANNEL_CONNECT_REFUSED',
} as const;
```

#### Правка `packages/contracts/src/alerts.ts`

Было:

```ts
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
```

Стало:

```ts
 * - `watchdog_silent` — the watchdog itself has not looked for a while (the worker is down);
 * - `instagram_unpaired` — Zernio is configured, no Instagram account is connected (stage 10,
 *   part 29);
 * - `instagram_reconnect` — Instagram's account must be connected again: the bot does not answer
 *   Instagram, its conversations wait for a manager.
 */
export const ALERT_KINDS = [
  'waha_unavailable',
  'session_down',
  'session_unpaired',
  'restricted',
  'restarted',
  'watchdog_silent',
  'instagram_unpaired',
  'instagram_reconnect',
] as const;
```

#### Правка `packages/contracts/src/alerts.ts`

Было:

```ts
export const AlertSchema = z.object({
  channel: z.literal('whatsapp'),
```

Стало:

```ts
export const AlertSchema = z.object({
  channel: z.enum(['whatsapp', 'instagram']),
```

#### Правка `apps/api/src/channels/channel-alerts.ts`

Было:

```ts
import { isRestricted } from './channel-watch.js';
```

Стало:

```ts
import { isRestricted } from './channel-watch.js';
import { type InstagramAccount, InstagramAccountStore } from './instagram/instagram-account.js';
```

#### Правка `apps/api/src/channels/channel-alerts.ts`

Было:

```ts
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
  ) {}

  async list(now = new Date()): Promise<AlertsResponse> {
    if (this.client === null) return { alerts: [], heldMessages: 0 };
```

Стало:

```ts
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @Inject(InstagramAccountStore)
    private readonly instagram: Pick<InstagramAccountStore, 'current'>,
  ) {}

  async list(now = new Date()): Promise<AlertsResponse> {
    const instagram = instagramAlertsOf(await this.instagram.current());
    if (this.client === null) return { alerts: instagram, heldMessages: 0 };
```

#### Правка `apps/api/src/channels/channel-alerts.ts`

Было:

```ts
    return {
      alerts: row === undefined ? [] : alertsOf(row, now),
      heldMessages: held?.count ?? 0,
    };
  }
}
```

Стало:

```ts
    return {
      alerts: [...(row === undefined ? [] : alertsOf(row, now)), ...instagram],
      heldMessages: held?.count ?? 0,
    };
  }
}

/**
 * Instagram's account (stage 10, part 29), from the database alone: none connected while Zernio is
 * configured, or one to be connected again — the bot does not answer Instagram meanwhile.
 */
function instagramAlertsOf(account: InstagramAccount | null): Alert[] {
  const alert = (kind: Alert['kind'], since: Date | null): Alert[] => [
    { channel: 'instagram', kind, since: iso(since), until: null, reason: null },
  ];
  if (account === null) return [];
  if (account.accountId === null) return alert('instagram_unpaired', null);
  if (account.needsReconnectSince !== null) {
    return alert('instagram_reconnect', account.needsReconnectSince);
  }
  return [];
}
```

#### Правка `apps/api/src/channels/channels-web.module.ts`

Было:

```ts
import { InstagramAccountStore } from './instagram/instagram-account.js';
```

Стало:

```ts
import { InstagramAccountStore } from './instagram/instagram-account.js';
import { InstagramChannelAdmin } from './instagram/instagram-channel-admin.js';
import { InstagramChannelController } from './instagram/instagram-channel.controller.js';
```

#### Правка `apps/api/src/channels/channels-web.module.ts`

Было:

```ts
  controllers: [WebhookController, ChannelsController, AlertsController, EventShapesController],
```

Стало:

```ts
  controllers: [
    WebhookController,
    ChannelsController,
    InstagramChannelController,
    AlertsController,
    EventShapesController,
  ],
```

#### Правка `apps/api/src/channels/channels-web.module.ts`

Было:

```ts
    zernioClientProvider,
    ZernioIntake,
```

Стало:

```ts
    zernioClientProvider,
    // «Каналы» → Instagram (stage 10, part 29).
    InstagramChannelAdmin,
    ZernioIntake,
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
 * (`customers.ai_off`, stage 10, part 20: marked after the turn was set) — the conversation goes to
 * the managers.
 */
```

Стало:

```ts
 * (`customers.ai_off`, stage 10, part 20: marked after the turn was set) — the conversation goes to
 * the managers; `channel_down` — Instagram's account is not connected, or must be connected again
 * (stage 10, part 29): nothing the AI wrote would reach the customer.
 */
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
  | 'no_key'
  | 'budget';
```

Стало:

```ts
  | 'no_key'
  | 'budget'
  | 'channel_down';
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
  mediaWaitTypes?: readonly ('audio' | 'image')[];
}
```

Стало:

```ts
  mediaWaitTypes?: readonly ('audio' | 'image')[];
  /**
   * Instagram's account is not connected, or must be connected again (stage 10, part 29: the
   * gateway's `unavailable`): no turn of Instagram starts, its conversation waits for a manager.
   */
  instagramUnavailable?: boolean;
}
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
  budget: 'ai_budget',
};
```

Стало:

```ts
  budget: 'ai_budget',
  channel_down: 'channel_down',
};
```

#### Правка `apps/api/src/ai/ai-turns.ts`

Было:

```ts
    if (!conditions.keyed) return { kind: 'skip', reason: 'no_key' };
```

Стало:

```ts
    // Instagram's account is down (stage 10, part 29): a manager answers, as without a key.
    if (conversation.channel === 'instagram' && conditions.instagramUnavailable === true) {
      return { kind: 'skip', reason: 'channel_down' };
    }
    if (!conditions.keyed) return { kind: 'skip', reason: 'no_key' };
```

#### Правка `apps/api/src/ai/ai-replies.ts`

Было:

```ts
    const taken = await this.turns.take(conversationId, {
      enabled,
```

Стало:

```ts
    // Instagram's account (stage 10, part 29): one read of its row; the turn asks it for Instagram.
    const instagramUnavailable = (await this.#gateways.get('instagram')?.unavailable?.()) === true;
    const taken = await this.turns.take(conversationId, {
      enabled,
      instagramUnavailable,
```

Применение: `node $T/apply-step.mjs $P 2 3 .`, `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/test/instagram-channel-api.int-spec.ts apps/api/test/ai-turns-instagram-down.int-spec.ts apps/api/test/alerts-api.int-spec.ts apps/api/test/channels-api.int-spec.ts apps/api/test/ai-turns.int-spec.ts apps/api/test/ai-replies.int-spec.ts apps/api/src/ai/ai-replies-instagram.spec.ts packages/contracts/src/alerts.spec.ts packages/contracts/src/channels.spec.ts packages/contracts/src/today.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok` (типы админки — в задаче 3: ей нужны цвета и переводы новых видов предупреждений); все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api packages/contracts
git commit -m "feat(instagram): connect, reconnect and disconnect the account from the panel through Zernio; its alerts; the AI waits for a manager while it is down

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 3: Админка — карточка «Instagram» в «Каналах», предупреждения и пометка диалогов

**Files:**
- Create: `apps/admin/src/channels/use-instagram.ts`, `apps/admin/src/channels/instagram-card.tsx`, `apps/admin/src/pages/channels-instagram.spec.tsx`
- Modify: `apps/admin/src/api/channels.ts`, `apps/admin/src/pages/channels-page.tsx`, `apps/admin/src/alerts/channel-alerts.tsx`, `apps/admin/src/i18n/ru.ts`; тест `apps/admin/src/pages/channels-page.spec.tsx`

- [ ] **Step 1: Тесты**

Создайте `apps/admin/src/pages/channels-instagram.spec.tsx`:

```tsx
import type { InstagramChannel, WhatsAppChannel } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const MARK = 'Qm9vbXNoYWthbGFrYS1tYXJrLW9mLXJldHVybi0xMjM0';
const WHATSAPP: WhatsAppChannel = { configured: false, session: 'none', connectedAt: null };

const state = (overrides: Partial<InstagramChannel> = {}): InstagramChannel => ({
  configured: true,
  state: 'none',
  username: null,
  connectedAt: null,
  connectedBy: null,
  reason: null,
  ...overrides,
});

function signedInAdmin(instagram: InstagramChannel): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/channels/whatsapp', { status: 200, body: WHATSAPP });
  api.on('GET', '/channels/instagram', { status: 200, body: instagram });
  return api;
}

/** The card of Instagram: the only «Подключить» on the page while WhatsApp is not configured. */
const card = async () =>
  (await screen.findByRole('heading', { name: 'Instagram' })).closest<HTMLElement>(
    '.mantine-Card-root',
  )!;

/**
 * Instagram in «Каналы» (stage 10, part 29): connected from the page through Instagram's page of
 * consent and back, as WhatsApp is from its card.
 */
describe('Instagram in the «Каналы» section (stage 10, part 29)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says Zernio is not configured on the server, and its button does nothing', async () => {
    signedInAdmin(state({ configured: false }));
    renderApp('/channels');

    const instagram = await card();

    expect(
      await within(instagram).findByText(
        /Instagram не настроен на сервере: не заданы ZERNIO_API_KEY/,
      ),
    ).toBeInTheDocument();
    expect(within(instagram).getByRole('button', { name: 'Подключить' })).toBeDisabled();
  });

  it('shows the account, who connected it and when, and disconnects it after a confirmation', async () => {
    const api = signedInAdmin(
      state({
        state: 'working',
        username: 'agency.kg',
        connectedAt: '2026-11-25T08:00:00.000Z',
        connectedBy: 'Анна',
      }),
    );
    api.on('POST', '/channels/instagram/disconnect', { status: 200, body: state() });
    const { user } = renderApp('/channels');
    const instagram = await card();

    expect(
      await within(instagram).findByText(/Аккаунт @agency\.kg · подключён/),
    ).toBeInTheDocument();
    expect(within(instagram).getByText(/подключил\(а\) Анна/)).toBeInTheDocument();
    expect(within(instagram).getByText('Работает')).toBeInTheDocument();
    await user.click(within(instagram).getByRole('button', { name: 'Отключить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отключить Instagram?' });
    await user.click(within(dialog).getByRole('button', { name: 'Отключить' }));

    expect(await within(instagram).findByText('Не подключён')).toBeInTheDocument();
    expect(
      api
        .calls()
        .filter((call) => call.route.startsWith('POST'))
        .map((call) => call.route),
    ).toEqual(['POST /api/channels/instagram/disconnect']);
  });

  it('offers to connect again an account Instagram cut off', async () => {
    signedInAdmin(state({ state: 'reconnect', username: 'agency.kg', reason: 'Token expired' }));
    renderApp('/channels');
    const instagram = await card();

    expect(await within(instagram).findByText('Нужно подключить заново')).toBeInTheDocument();
    expect(within(instagram).getByText('Причина: Token expired')).toBeInTheDocument();
    expect(within(instagram).getByRole('button', { name: 'Переподключить' })).toBeEnabled();
  });

  it('gives the server the mark and the account Zernio came back with, once', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/instagram/return', {
      status: 200,
      body: state({ state: 'working', username: 'agency.kg' }),
    });
    renderApp(
      `/channels?igconnect=${MARK}&connected=instagram&profileId=p-1&accountId=acc-1&username=agency.kg`,
    );
    const instagram = await card();

    expect(await within(instagram).findByText('Аккаунт Instagram подключён.')).toBeInTheDocument();
    const returns = api
      .calls()
      .filter((call) => call.route === 'POST /api/channels/instagram/return');
    expect(returns.map((call) => call.body)).toEqual([{ mark: MARK, accountId: 'acc-1' }]);
  });

  it('cuts a long error of Zernio to what the server accepts', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/instagram/return', { status: 200, body: state() });
    renderApp(`/channels?igconnect=${MARK}&error=${'x'.repeat(300)}`);
    await card();

    await screen.findByText('Аккаунт Instagram подключён.');
    expect(
      api.calls().find((call) => call.route === 'POST /api/channels/instagram/return')?.body,
    ).toEqual({ mark: MARK, error: 'x'.repeat(200) });
  });

  it('takes the return from Zernio even while the state of WhatsApp failed to load', async () => {
    const api = signedInAdmin(state());
    api.on('GET', '/channels/whatsapp', { status: 500, body: { statusCode: 500, message: 'x' } });
    api.on('POST', '/channels/instagram/return', {
      status: 200,
      body: state({ state: 'working', username: 'agency.kg' }),
    });
    renderApp(`/channels?igconnect=${MARK}&accountId=acc-1`);
    const instagram = await card();

    expect(await within(instagram).findByText('Аккаунт Instagram подключён.')).toBeInTheDocument();
    expect(
      api.calls().find((call) => call.route === 'POST /api/channels/instagram/return')?.body,
    ).toEqual({ mark: MARK, accountId: 'acc-1' });
  });

  it('says why a return was refused', async () => {
    const api = signedInAdmin(state());
    api.on('POST', '/channels/instagram/return', {
      status: 409,
      body: {
        statusCode: 409,
        code: 'CHANNEL_CONNECT_REFUSED',
        message: 'Instagram was not connected: oauth_denied',
      },
    });
    renderApp(`/channels?igconnect=${MARK}&error=oauth_denied&platform=instagram`);
    const instagram = await card();

    expect(
      await within(instagram).findByText(/Instagram не подключён: вход отменён/),
    ).toBeInTheDocument();
    expect(
      api.calls().find((call) => call.route === 'POST /api/channels/instagram/return')?.body,
    ).toEqual({ mark: MARK, error: 'oauth_denied' });
  });
});
```

Карточка Instagram на той же странице показывает свою ошибку загрузки (`role="alert"`), когда тест не отвечает на `GET /channels/instagram`: тест WhatsApp ищет свой текст, а не единственное предупреждение.

#### Правка `apps/admin/src/pages/channels-page.spec.tsx`

Было:

```tsx
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Шлюз WAHA не выполнил действие. Повторите попытку через минуту.',
    );
```

Стало:

```tsx
    expect(
      await screen.findByText('Шлюз WAHA не выполнил действие. Повторите попытку через минуту.'),
    ).toBeInTheDocument();
```

#### Правка `apps/admin/src/pages/channels-page.spec.tsx`

Было:

```tsx
    const { user } = renderApp('/channels');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
```

Стало:

```tsx
    api.on('GET', '/channels/instagram', {
      status: 200,
      body: {
        configured: true,
        state: 'none',
        username: null,
        connectedAt: null,
        connectedBy: null,
        reason: null,
      },
    });
    const { user } = renderApp('/channels');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, `node $T/apply-edits.mjs $P 3 . 1`

- [ ] **Step 2: Тесты падают**

Run:

```bash
pnpm exec vitest run apps/admin/src/pages/channels-instagram.spec.tsx 2>&1 | grep -E "Test Files |Tests " | head -2
```

Expected: 5 из 5 падают (карточки «Instagram» нет).

- [ ] **Step 3: Код**

Создайте `apps/admin/src/channels/use-instagram.ts`:

```ts
import type { InstagramReturnRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  connectInstagram,
  disconnectInstagram,
  finishInstagram,
  getInstagram,
} from '../api/channels.js';

export const INSTAGRAM_KEY = ['channels', 'instagram'] as const;

/** The account of Instagram and its health (stage 10, part 29): asked when the page opens. */
export function useInstagram() {
  return useQuery({
    queryKey: INSTAGRAM_KEY,
    queryFn: ({ signal }) => getInstagram(signal),
  });
}

/**
 * «Подключить» / «Переподключить»: the address of Instagram's page of consent (the page goes
 * there), or null — connected at once, and the state is asked again.
 */
export function useInstagramConnect() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reconnect: boolean) => connectInstagram(reconnect),
    onSuccess: (answer) => {
      if (answer.authUrl === null) void client.invalidateQueries({ queryKey: INSTAGRAM_KEY });
    },
  });
}

/** Back from Zernio's page: the mark and what Zernio added, given to the server. */
export function useInstagramReturn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: InstagramReturnRequest) => finishInstagram(request),
    onSuccess: (state) => {
      client.setQueryData(INSTAGRAM_KEY, state);
    },
  });
}

/** «Отключить», after the confirmation. */
export function useInstagramDisconnect() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => disconnectInstagram(),
    onSuccess: (state) => {
      client.setQueryData(INSTAGRAM_KEY, state);
    },
  });
}
```

Создайте `apps/admin/src/channels/instagram-card.tsx`:

```tsx
import {
  ChannelsErrorCode,
  INSTAGRAM_RETURN_PARAM,
  type InstagramAccountState,
  type InstagramChannel,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconBrandInstagram, IconRefresh } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import {
  useInstagram,
  useInstagramConnect,
  useInstagramDisconnect,
  useInstagramReturn,
} from './use-instagram.js';

const STATE_COLOR: Record<InstagramAccountState, string> = {
  none: 'gray',
  working: 'green',
  warning: 'yellow',
  reconnect: 'red',
  error: 'red',
  unavailable: 'red',
};

/** The refusals of the section by the API's code (ChannelsErrorCode). */
const ERROR_KEYS = [
  [ChannelsErrorCode.notConfigured, 'notConfigured'],
  [ChannelsErrorCode.unavailable, 'unavailable'],
  [ChannelsErrorCode.noAccount, 'noAccount'],
  [ChannelsErrorCode.alreadyConnected, 'alreadyConnected'],
  [ChannelsErrorCode.connectExpired, 'connectExpired'],
  [ChannelsErrorCode.connectRefused, 'connectRefused'],
] as const;

/** The text for a refused action of Instagram's card. */
export function instagramErrorMessage(error: unknown, t: TFunction): string {
  for (const [code, key] of ERROR_KEYS) {
    if (isApiRequestError(error, code)) return t(`channels.instagram.errors.${key}`);
  }
  return errorMessage(error, t);
}

/**
 * Back from Zernio's page (`/channels?igconnect=…`): the mark and what Zernio added to the address
 * are given to the server once, and the address is cleared — a reload asks nothing again.
 */
function useReturnFromZernio() {
  const [params, setParams] = useSearchParams();
  const finish = useInstagramReturn();
  const sent = useRef(false);
  const mark = params.get(INSTAGRAM_RETURN_PARAM);
  const { mutate } = finish;
  useEffect(() => {
    if (mark === null || sent.current) return;
    sent.current = true;
    const accountId = params.get('accountId');
    const error = params.get('error');
    mutate({
      mark,
      ...(accountId === null ? {} : { accountId }),
      ...(error === null ? {} : { error: error.slice(0, 200) }),
    });
    setParams({}, { replace: true });
  }, [mark, params, setParams, mutate]);
  return finish;
}

/** The disconnection is confirmed first: nothing of Instagram comes in or goes out after it. */
function DisconnectDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const disconnect = useInstagramDisconnect();
  return (
    <Modal opened onClose={onClose} title={t('channels.instagram.disconnect.title')}>
      <Stack>
        <Text>{t('channels.instagram.disconnect.message')}</Text>
        {disconnect.error && (
          <Alert color="red" role="alert">
            {instagramErrorMessage(disconnect.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('channels.instagram.disconnect.cancel')}
          </Button>
          <Button
            color="red"
            loading={disconnect.isPending}
            onClick={() => disconnect.mutate(undefined, { onSuccess: onClose })}
          >
            {t('channels.instagram.disconnect.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** «Аккаунт @… · подключён … · подключил(а) …». */
function accountLine(channel: InstagramChannel, t: TFunction): string | null {
  if (channel.username === null) return null;
  return [
    t('channels.instagram.account', { username: channel.username }),
    channel.connectedAt === null
      ? null
      : t('channels.instagram.connectedAt', { date: formatDateTime(channel.connectedAt) }),
    channel.connectedBy === null
      ? null
      : t('channels.instagram.connectedBy', { name: channel.connectedBy }),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/**
 * Instagram in «Каналы» (stage 10, part 29), as WhatsApp's card: «Подключить» goes to Instagram's
 * page of consent (through Zernio) and back; the account, who connected it and when, its state and
 * Zernio's reason; «Переподключить» and «Отключить». Without Zernio on the server the card says so
 * and its buttons do nothing.
 */
export function InstagramCard() {
  const { t } = useTranslation();
  const instagram = useInstagram();
  const returned = useReturnFromZernio();
  const connect = useInstagramConnect();
  const [disconnecting, setDisconnecting] = useState(false);
  const channel = instagram.data;
  const go = (reconnect: boolean) =>
    connect.mutate(reconnect, {
      onSuccess: (answer) => {
        if (answer.authUrl !== null) window.location.assign(answer.authUrl);
      },
    });
  const line = channel === undefined ? null : accountLine(channel, t);
  return (
    <Card withBorder padding="lg">
      <Stack gap="md">
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={40} radius="xl" color="pink" variant="light">
            <IconBrandInstagram size={22} aria-hidden />
          </ThemeIcon>
          <Stack gap={2}>
            <Title order={3}>{t('channels.instagram.title')}</Title>
            {line !== null && (
              <Text size="sm" c="dimmed">
                {line}
              </Text>
            )}
          </Stack>
        </Group>
        {returned.isSuccess && (
          <Alert color="green" role="status">
            {t('channels.instagram.connected')}
          </Alert>
        )}
        {returned.error && (
          <Alert color="red" role="alert">
            {instagramErrorMessage(returned.error, t)}
          </Alert>
        )}
        {channel === undefined ? (
          instagram.isError ? (
            <Alert color="red" role="alert">
              {errorMessage(instagram.error, t)}
            </Alert>
          ) : (
            <Loader aria-label={t('app.loading')} />
          )
        ) : (
          <>
            {!channel.configured ? (
              <Alert color="gray">{t('channels.instagram.notConfigured')}</Alert>
            ) : (
              <>
                <Group gap="sm" align="center">
                  <Badge color={STATE_COLOR[channel.state]} variant="light" size="xl" radius="md">
                    {t(`channels.instagram.states.${channel.state}`)}
                  </Badge>
                </Group>
                <Text>{t(`channels.instagram.hints.${channel.state}`)}</Text>
                {channel.reason !== null && (
                  <Text size="sm" c="dimmed">
                    {t('channels.instagram.reason', { reason: channel.reason })}
                  </Text>
                )}
              </>
            )}
            {connect.error && (
              <Alert color="red" role="alert">
                {instagramErrorMessage(connect.error, t)}
              </Alert>
            )}
            <Group gap="sm">
              {channel.state === 'none' ? (
                <Button
                  disabled={!channel.configured}
                  loading={connect.isPending}
                  onClick={() => go(false)}
                >
                  {t('channels.instagram.actions.connect')}
                </Button>
              ) : (
                <>
                  <Button
                    variant={channel.state === 'reconnect' ? 'filled' : 'default'}
                    leftSection={<IconRefresh size={16} aria-hidden />}
                    loading={connect.isPending}
                    onClick={() => go(true)}
                  >
                    {t('channels.instagram.actions.reconnect')}
                  </Button>
                  <Button color="red" variant="light" onClick={() => setDisconnecting(true)}>
                    {t('channels.instagram.actions.disconnect')}
                  </Button>
                </>
              )}
            </Group>
            {channel.configured && (
              <Text size="sm" c="dimmed">
                {t(
                  channel.state === 'none'
                    ? 'channels.instagram.howTo'
                    : 'channels.instagram.otherAccount',
                )}
              </Text>
            )}
          </>
        )}
      </Stack>
      {disconnecting && <DisconnectDialog onClose={() => setDisconnecting(false)} />}
    </Card>
  );
}
```

#### Правка `apps/admin/src/api/channels.ts`

Было:

```ts
import {
  type WhatsAppChannel,
```

Стало:

```ts
import {
  type InstagramChannel,
  InstagramChannelSchema,
  type InstagramConnect,
  InstagramConnectSchema,
  type InstagramReturnRequest,
  type WhatsAppChannel,
```

#### Правка `apps/admin/src/api/channels.ts`

Было:

```ts
export function getWhatsAppLosses(signal?: AbortSignal): Promise<WhatsAppLosses> {
  return apiRequest('/channels/whatsapp/losses', { schema: WhatsAppLossesSchema, signal });
}
```

Стало:

```ts
export function getWhatsAppLosses(signal?: AbortSignal): Promise<WhatsAppLosses> {
  return apiRequest('/channels/whatsapp/losses', { schema: WhatsAppLossesSchema, signal });
}

/** The account of Instagram through Zernio and its health (stage 10, part 29). */
export function getInstagram(signal?: AbortSignal): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram', { schema: InstagramChannelSchema, signal });
}

/** Where to go to connect an account (`reconnect`: the connected one again); null — connected. */
export function connectInstagram(reconnect: boolean): Promise<InstagramConnect> {
  return apiRequest(`/channels/instagram/${reconnect ? 'reconnect' : 'connect'}`, {
    method: 'POST',
    schema: InstagramConnectSchema,
  });
}

/** Back from Zernio's page: the mark of the return and what Zernio added to the address. */
export function finishInstagram(request: InstagramReturnRequest): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram/return', {
    method: 'POST',
    body: request,
    schema: InstagramChannelSchema,
  });
}

/** The account disconnected in Zernio and forgotten. */
export function disconnectInstagram(): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram/disconnect', {
    method: 'POST',
    schema: InstagramChannelSchema,
  });
}
```

#### Правка `apps/admin/src/pages/channels-page.tsx`

Было:

```tsx
import { formatDateTime } from '../format.js';
import { Page } from '../ui/page.js';
```

Стало:

```tsx
import { InstagramCard } from '../channels/instagram-card.js';
import { formatDateTime } from '../format.js';
import { Page } from '../ui/page.js';
```

#### Правка `apps/admin/src/pages/channels-page.tsx`

Было:

```tsx
    <Page title={t('channels.title')} description={t('channels.intro')}>
      <WhatsAppCard channel={whatsapp.data} />
    </Page>
```

Стало:

```tsx
    <Page title={t('channels.title')} description={t('channels.intro')}>
      <Stack gap="lg">
        <WhatsAppCard channel={whatsapp.data} />
        {/* Instagram through Zernio (stage 10, part 29): its own state, its own errors. */}
        <InstagramCard />
      </Stack>
    </Page>
```

#### Правка `apps/admin/src/pages/channels-page.tsx`

Было:

```tsx
      <Page title={t('channels.title')} description={t('channels.intro')}>
        {whatsapp.isError ? (
          <Stack align="flex-start">
            <Alert color="red" role="alert">
              {errorMessage(whatsapp.error, t)}
            </Alert>
            <Button onClick={() => void whatsapp.refetch()}>{t('errors.retry')}</Button>
          </Stack>
        ) : (
          <Center py="xl">
            <Loader aria-label={t('app.loading')} />
          </Center>
        )}
      </Page>
```

Стало:

```tsx
      <Page title={t('channels.title')} description={t('channels.intro')}>
        <Stack gap="lg">
          {whatsapp.isError ? (
            <Stack align="flex-start">
              <Alert color="red" role="alert">
                {errorMessage(whatsapp.error, t)}
              </Alert>
              <Button onClick={() => void whatsapp.refetch()}>{t('errors.retry')}</Button>
            </Stack>
          ) : (
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          )}
          {/* Instagram does not wait for WhatsApp: the return from Zernio is taken in at once. */}
          <InstagramCard />
        </Stack>
      </Page>
```

#### Правка `apps/admin/src/alerts/channel-alerts.tsx`

Было:

```tsx
  watchdog_silent: 'orange',
};
```

Стало:

```tsx
  watchdog_silent: 'orange',
  instagram_unpaired: 'red',
  instagram_reconnect: 'red',
};
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      lostMessages:
        'За последние сутки не сохранено сообщений: {{count}}. Откройте «Диалоги» и нажмите «Обновить».',
    },
```

Стало:

```ts
      lostMessages:
        'За последние сутки не сохранено сообщений: {{count}}. Откройте «Диалоги» и нажмите «Обновить».',
    },
    // Instagram through Zernio (stage 10, part 29).
    instagram: {
      title: 'Instagram',
      notConfigured:
        'Instagram не настроен на сервере: не заданы ZERNIO_API_KEY или ZERNIO_WEBHOOK_SECRET.',
      account: 'Аккаунт @{{username}}',
      connectedAt: 'подключён {{date}}',
      connectedBy: 'подключил(а) {{name}}',
      reason: 'Причина: {{reason}}',
      connected: 'Аккаунт Instagram подключён.',
      howTo:
        'Откроется страница Instagram: войдите в аккаунт турфирмы (бизнес-аккаунт или аккаунт автора) и разрешите доступ. Пароль вводится только на странице Instagram, платформа его не видит. На экране согласия будет названо приложение Zernio: через него платформа получает и отправляет сообщения Direct.',
      otherAccount:
        'Чтобы подключить другой аккаунт Instagram, отключите этот и подключите новый. Диалоги прежнего аккаунта останутся в админке, но ответить в них будет нельзя: сообщения нового аккаунта пойдут в новые диалоги.',
      // By the state of the account (INSTAGRAM_ACCOUNT_STATES, @amin/contracts).
      states: {
        none: 'Не подключён',
        working: 'Работает',
        warning: 'Работает, есть замечания',
        reconnect: 'Нужно подключить заново',
        error: 'Ошибка',
        unavailable: 'Zernio не отвечает',
      },
      hints: {
        none: 'Нажмите «Подключить» и войдите в Instagram турфирмы.',
        working: 'Аккаунт подключён, сообщения Direct принимаются и отправляются.',
        warning: 'Аккаунт работает, но Zernio сообщает о замечаниях.',
        reconnect:
          'Instagram закрыл доступ (например, сменился пароль или истёк срок). Пока аккаунт не подключён заново, бот в Instagram не отвечает и диалоги ждут менеджера. Нажмите «Переподключить».',
        error:
          'Zernio сообщает об ошибке аккаунта. Если она не проходит, нажмите «Переподключить».',
        unavailable: 'Zernio не ответил. Обновите страницу через минуту.',
      },
      actions: {
        connect: 'Подключить',
        reconnect: 'Переподключить',
        disconnect: 'Отключить',
      },
      disconnect: {
        title: 'Отключить Instagram?',
        message:
          'Платформа перестанет принимать и отправлять сообщения Instagram, аккаунт будет удалён из Zernio. Диалоги и клиенты в админке останутся. Подключить снова можно кнопкой «Подключить».',
        submit: 'Отключить',
        cancel: 'Отмена',
      },
      errors: {
        notConfigured: 'Instagram не настроен на сервере. Обновите страницу.',
        unavailable: 'Zernio не выполнил действие. Повторите попытку через минуту.',
        noAccount: 'Аккаунт Instagram не подключён. Обновите страницу.',
        alreadyConnected: 'Аккаунт Instagram уже подключён. Обновите страницу.',
        connectExpired:
          'Ссылка возврата из Instagram устарела или уже использована. Нажмите «Подключить» ещё раз.',
        connectRefused:
          'Instagram не подключён: вход отменён или Zernio не подтвердил аккаунт. Попробуйте ещё раз.',
      },
    },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      watchdog_silent: 'Сторож каналов молчит',
    },
```

Стало:

```ts
      watchdog_silent: 'Сторож каналов молчит',
      instagram_unpaired: 'Instagram не подключён',
      instagram_reconnect: 'Instagram нужно подключить заново',
    },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      watchdog_silent:
        'Фоновые задачи давно не проверяли WhatsApp: состояние канала может быть неизвестно. Сообщите администратору.',
    },
```

Стало:

```ts
      watchdog_silent:
        'Фоновые задачи давно не проверяли WhatsApp: состояние канала может быть неизвестно. Сообщите администратору.',
      instagram_unpaired:
        'Аккаунт Instagram не подключён к платформе: сообщения Direct не принимаются. Администратор подключает его в разделе «Каналы».',
      instagram_reconnect:
        'Instagram закрыл доступ аккаунта: бот не отвечает, диалоги Instagram ждут менеджера. Администратор подключает аккаунт заново в разделе «Каналы».',
    },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      ai_failed: 'Ждёт менеджера: AI не смог ответить',
```

Стало:

```ts
      ai_failed: 'Ждёт менеджера: AI не смог ответить',
      channel_down: 'Ждёт менеджера: Instagram отключён',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        ai_failed:
          'AI не смог ответить, а передать диалог менеджеру не получилось из-за сбоя сервера. Клиент ответа не получил — ответьте сами или верните диалог AI.',
      },
```

Стало:

```ts
        ai_failed:
          'AI не смог ответить, а передать диалог менеджеру не получилось из-за сбоя сервера. Клиент ответа не получил — ответьте сами или верните диалог AI.',
        channel_down:
          'AI не ответил: аккаунт Instagram отключён или его нужно подключить заново. Администратор подключает его в разделе «Каналы»; когда аккаунт снова подключён, ответьте сами или верните диалог AI.',
      },
```

Применение: `node $T/apply-step.mjs $P 3 3 .`, `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

Run:

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/admin/src/pages/channels-instagram.spec.tsx apps/admin/src/pages/channels-page.spec.tsx apps/admin/src/pages/channels-erase.spec.tsx apps/admin/src/pages/channels-losses.spec.tsx apps/admin/src/alerts/channel-alerts.spec.tsx apps/admin/src/pages/conversation-attention.spec.tsx; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все файлы проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

Run:

```bash
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' '*.tsx' | xargs pnpm exec prettier --check
git add -A apps/admin
git commit -m "feat(admin): Instagram in «Каналы» — connect through Instagram's page and back, reconnect, disconnect; its alerts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — «All matched files use Prettier code style!».

---

### Task 4: Окружение сервера, спецификация, карта этапа, итоговые проверки

**Files:**
- Modify: `deploy/compose.yaml`, `deploy/deploy.sh`, `deploy/env.example`, `.env.example`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-11-17-stage-10/README.md`, этот план (настоящие выводы)

- [ ] **Step 1: Окружение и спецификация**

#### Правка `deploy/compose.yaml`

Было:

```yaml
  # Instagram through Zernio: when all three are set, Meta's variables above are not used.
  ZERNIO_API_KEY: ${ZERNIO_API_KEY:-}
  ZERNIO_WEBHOOK_SECRET: ${ZERNIO_WEBHOOK_SECRET:-}
  ZERNIO_ACCOUNT_ID: ${ZERNIO_ACCOUNT_ID:-}
```

Стало:

```yaml
  # Instagram through Zernio: when the key and the secret are set, Meta's variables above are not
  # used. The account is connected from the panel (stage 10, part 29): ZERNIO_ACCOUNT_ID only moves
  # an account set before into the database, once; ZERNIO_PROFILE_ID is optional.
  ZERNIO_API_KEY: ${ZERNIO_API_KEY:-}
  ZERNIO_WEBHOOK_SECRET: ${ZERNIO_WEBHOOK_SECRET:-}
  ZERNIO_ACCOUNT_ID: ${ZERNIO_ACCOUNT_ID:-}
  ZERNIO_PROFILE_ID: ${ZERNIO_PROFILE_ID:-}
```

#### Правка `deploy/deploy.sh`

Было:

```bash
  -e ZERNIO_API_KEY -e ZERNIO_WEBHOOK_SECRET -e ZERNIO_ACCOUNT_ID
```

Стало:

```bash
  -e ZERNIO_API_KEY -e ZERNIO_WEBHOOK_SECRET -e ZERNIO_ACCOUNT_ID -e ZERNIO_PROFILE_ID
```

#### Правка `deploy/env.example`

Было:

```bash
# the direct messages, calls /api/webhooks/instagram and sends our replies). When all three are set
# Instagram goes through Zernio: Meta's INSTAGRAM_* above are not used (but
# INSTAGRAM_ALLOWED_USERNAMES, which keeps its meaning) and the poll never runs. The application
# refuses some without the others.
#   ZERNIO_API_KEY — the API key of the Zernio account.
#   ZERNIO_WEBHOOK_SECRET — the secret of the webhook's endpoint in Zernio.
#   ZERNIO_ACCOUNT_ID — the connected Instagram account's id in Zernio (node dist/instagram-probe.js
#     lists them).
# ZERNIO_API_KEY=
# ZERNIO_WEBHOOK_SECRET=
# ZERNIO_ACCOUNT_ID=
```

Стало:

```bash
# the direct messages, calls /api/webhooks/instagram and sends our replies). When the key and the
# secret are set Instagram goes through Zernio: Meta's INSTAGRAM_* above are not used (but
# INSTAGRAM_ALLOWED_USERNAMES, which keeps its meaning) and the poll never runs. The account is
# connected from the panel («Каналы» → Instagram, stage 10, part 29), which also makes the webhook
# in Zernio (a key of the owner or an admin of the Zernio account may manage webhooks).
#   ZERNIO_API_KEY — the API key of the Zernio account.
#   ZERNIO_WEBHOOK_SECRET — the secret the webhook is signed with (the panel writes it to Zernio).
#   ZERNIO_ACCOUNT_ID — optional: an account connected before the panel did; moved to the database
#     on the first start, then not read.
#   ZERNIO_PROFILE_ID — optional: the profile of Zernio to connect to; unset — the default one.
# ZERNIO_API_KEY=
# ZERNIO_WEBHOOK_SECRET=
# ZERNIO_ACCOUNT_ID=
# ZERNIO_PROFILE_ID=
```

#### Правка `.env.example`

Было:

```bash
# the direct messages, calls /api/webhooks/instagram and sends our replies). When all three are set
# Instagram goes through Zernio: Meta's INSTAGRAM_* above are not used (but
# INSTAGRAM_ALLOWED_USERNAMES, which keeps its meaning) and the poll never runs. The application
# refuses some without the others.
#   ZERNIO_API_KEY — the API key of the Zernio account.
#   ZERNIO_WEBHOOK_SECRET — the secret of the webhook's endpoint in Zernio.
#   ZERNIO_ACCOUNT_ID — the connected Instagram account's id in Zernio (node dist/instagram-probe.js
#     lists them).
# ZERNIO_API_KEY=
# ZERNIO_WEBHOOK_SECRET=
# ZERNIO_ACCOUNT_ID=
```

Стало:

```bash
# the direct messages, calls /api/webhooks/instagram and sends our replies). When the key and the
# secret are set Instagram goes through Zernio: Meta's INSTAGRAM_* above are not used (but
# INSTAGRAM_ALLOWED_USERNAMES, which keeps its meaning) and the poll never runs. The account is
# connected from the panel («Каналы» → Instagram, stage 10, part 29), which also makes the webhook
# in Zernio (a key of the owner or an admin of the Zernio account may manage webhooks).
#   ZERNIO_API_KEY — the API key of the Zernio account.
#   ZERNIO_WEBHOOK_SECRET — the secret the webhook is signed with (the panel writes it to Zernio).
#   ZERNIO_ACCOUNT_ID — optional: an account connected before the panel did; moved to the database
#     on the first start, then not read.
#   ZERNIO_PROFILE_ID — optional: the profile of Zernio to connect to; unset — the default one.
# ZERNIO_API_KEY=
# ZERNIO_WEBHOOK_SECRET=
# ZERNIO_ACCOUNT_ID=
# ZERNIO_PROFILE_ID=
```

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
- Переписка, которая была в Instagram до подключения, не импортируется.
```

Стало:

```md
- Переписка, которая была в Instagram до подключения, не импортируется.
- Через Zernio (этап 10, часть 29) аккаунт подключается в админке: «Каналы» → Instagram → «Подключить» — страница согласия Instagram и возврат с одноразовой меткой (15 минут, только тому же администратору; в базе — хэш); аккаунт подтверждается у Zernio по ключу (Instagram, тот же профиль, активен) и хранится в базе (`instagram_account`), `ZERNIO_ACCOUNT_ID` переносится в базу при первом запуске. Там же — «Переподключить» и «Отключить»; при подключении платформа проверяет и создаёт вебхук Zernio (`message.received`, `message.sent`, `account.connected`, `account.disconnected`). Аккаунт отключён или его нужно подключить заново — предупреждение в админке, AI в Instagram не отвечает, диалоги ждут менеджера (`channel_down`). Подключён другой аккаунт Instagram — личности клиентов прежнего откладываются (`was:`): их диалоги остаются в админке, сообщения нового аккаунта начинают свои диалоги.
```

#### Правка `docs/superpowers/specs/2026-10-05-travel-platform-design.md`

Было:

```md
| Каналы | Состояние WhatsApp и Instagram, QR-код для подключения WhatsApp, перезапуск сессии |
```

Стало:

```md
| Каналы | Состояние WhatsApp и Instagram, QR-код для подключения WhatsApp, перезапуск сессии; подключение, переподключение и отключение Instagram через Zernio (этап 10, часть 29) |
```

Применение: `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Итоговые проверки части**

Run:

```bash
pnpm check 2>&1 | grep -E "Test Files |Tests |error|Done|All matched" | tail -8
pnpm build 2>&1 | tail -3
bash scripts/e2e-smoke.sh 2>&1 | tail -5
pnpm --filter @amin/api db:check 2>&1 | tail -2
node $T/check-files.mjs $P . 2>&1 | tail -5
```

Expected: `pnpm check` — типы, eslint, prettier чисто, тесты проходят (известный нестабильный `samo-prices.spec.ts › a large answer` — не причина останавливаться); `pnpm build` — Done; `e2e-smoke.sh` — passed, ошибок 0; `db:check` — чисто; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Карта этапа и коммит**

Строка части 29 в таблице «Части» и раздел «Часть 29» в «Итоги частей» `README.md` этапа; настоящие выводы — в конце этого плана.

```bash
git add -A docs deploy .env.example
git commit -m "docs: stage 10 part 29 — Instagram is connected from the panel through Zernio

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Что делать на сервере при выкладке (координатору)

1. Новых обязательных переменных нет. `ZERNIO_API_KEY`, `ZERNIO_WEBHOOK_SECRET`, `ZERNIO_ACCOUNT_ID` остаются как есть: при первом чтении аккаунт из `ZERNIO_ACCOUNT_ID` переходит в базу, Instagram продолжает работать без действий владельца. `ZERNIO_PROFILE_ID` — только если у аккаунта Zernio несколько профилей и нужен не профиль по умолчанию.
2. После выкладки: миграция 0067 (`applied` +1), `SELECT account_id IS NOT NULL, username FROM instagram_account` — строка с прежним аккаунтом появляется после первого сообщения или первого открытия «Каналов» (`username` — после открытия страницы).
3. Открыть «Каналы» → Instagram: «Работает», имя аккаунта. До первого «Подключить»/«Переподключить» вебхук Zernio не трогается: события `account.*` придут только если они уже были в вебхуке.
4. Пункт 8 задачи (владелец): «Отключить» → «Подключить» → вход на странице Instagram → возврат в «Каналы» («Аккаунт Instagram подключён.») → сообщение в Direct → ответ бота. В журнале web: `instagram webhook checked` (`created`/`updated`/`ready`) — иначе `instagram webhook not checked` со статусом (ключ без прав на вебхуки: вебхук настроить в кабинете Zernio руками, события `message.received`, `message.sent`, `account.connected`, `account.disconnected`).
5. Тот же аккаунт после «Отключить» и «Подключить» получает у Zernio, возможно, новый номер; клиенты не откладываются (тот же `platform_user_id`). Отложены они только если подключён другой аккаунт Instagram (`was:` в `customer_identities`).

## Настоящие выводы

Применено один раз к `stage-10-part-29` от `main` `fa6dd2f7`, 2026-11-25. Коммиты: `c03ff87f` (задача 1), `6004ef7c` (2), `7650c546` (3), затем документы.

**Задача 1.** Тесты падают: `zernio-connect-client.spec` не загружается (`Cannot find module './instagram-account.js'`), `zernio-intake-account.spec` 4 из 4 (`ConfigValidationError`: без `ZERNIO_ACCOUNT_ID`), `zernio-intake.spec` 1 из 7, `zernio-gateway.spec` 1 из 15. drizzle-kit: `[✓] Your SQL migration file ➜ drizzle/0067_instagram_account.sql` — выражения проверок совпали с текстом шага 4; `_journal.json` — без перевода строки в конце (дописан). `db:check` — «Everything's fine». При применении: `migrate.int-spec` перечисляет таблицы и считает прогон с 0065 — добавлены две правки шага 1 (список таблиц, `applied: 2`); prettier свёл четыре места в одну строку или разбил — текст плана выровнен по коду. После: `types-ok`; `zernio-connect-client` 12/12, `zernio-intake-account` 4/4, `zernio-intake` 7/7, `zernio-gateway` 15/15, `config` 73/73, `migrate.int-spec` 21/21, `deals-transfer` 22/22, `hotel-tables` 7/7, `database` 6/6, `schema` 12/12, `ai-turn-tables` 2/2, `load-channels` 1/1, `zernio-media` 3/3, `channels-api` 25/25; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `instagram-channel-api.int-spec` не загружается (нет `instagram-channel-admin.js`), `ai-turns-instagram-down.int-spec` 1 из 2 (ход начат). При применении: фальшивый Zernio записывает у `deleteAccount` только номер — ожидание выровнено; eslint отверг `expect.any`/`expect.stringMatching` внутри объекта (`no-unsafe-assignment`) — проверки разнесены; prettier — 4 файла. После: `types-ok`; `instagram-channel-api.int-spec` 13/13, `ai-turns-instagram-down` 2/2, `alerts-api` 15/15, `channels-api` 25/25, `ai-turns` 25/25, `ai-replies` 16/16, `ai-replies-instagram` 2/2, contracts `alerts` 2/2, `channels` 2/2, `today` 5/5; eslint, prettier — чисто.

**Задача 3.** Тесты падают: `channels-instagram.spec` 5 из 5. При применении: `channels-page.spec › says WAHA did not do what was asked` нашёл два `role="alert"` (карточка Instagram без ответа на `GET` показывает свою ошибку) — правка шага 1 (тест ищет свой текст); prettier разбил строку `hints.error`. После: `types-ok`; `channels-instagram` 5/5, `channels-page` 8/8, `channels-erase` 3/3, `channels-losses` 2/2, `channel-alerts` 5/5, `conversation-attention` 2/2; eslint, prettier — чисто.

**Задача 4.** `pnpm check`: типы (contracts, admin, api) — Done, eslint — чисто, prettier — «All matched files use Prettier code style!», тесты — `Test Files 1 failed | 541 passed (542)`, `Tests 1 failed | 5614 passed (5615)`: упал только известный `samo-prices.spec.ts › a large answer` (по одному — 66/66). `pnpm build` — Done (admin, api). `scripts/e2e-smoke.sh` — `e2e exit: 0 4 passed`, `error lines: 0`. `db:check` — чисто. `check-files.mjs` — 13 файлов, 0 расхождений.

## Исправления итоговой проверки

1. «Отключить»: если `platform_user_id` аккаунта в базе не известен (аккаунт ни разу не был «здоров» на странице), он читается у Zernio до `DELETE` и сохраняется; сбой чтения не мешает отключению. Тест в `instagram-channel-api.int-spec`: `account()` вызван раньше `deleteAccount`, клиент прежнего аккаунта после подключения другого получает `was:`.
2. `accountHealth`: «нужно подключить заново» по `disconnectionType` только при `status` не `healthy`.
3. `account.disconnected` со временем раньше `connected_at` аккаунта отбрасывается (запоздавший повтор после переподключения); `ZernioIntake` берёт `current` у `InstagramAccountStore`.
4. `POST connect` при подключённом аккаунте — 409 `CHANNEL_ALREADY_CONNECTED` (`InstagramAlreadyConnectedError`); в тестах `started()` сперва отключает подключённый аккаунт.
5. «Каналы»: карточка Instagram выводится и пока состояние WhatsApp грузится или не получено.
6. `error` из возврата Zernio обрезается до 200 символов.
