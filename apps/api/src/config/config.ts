import { isAbsolute } from 'node:path';
import * as z from 'zod';
import { Secret } from './secret.js';

/** Compose passes a variable the server's .env leaves out as an empty string: the same as unset. */
const unsetWhenEmpty = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const NODE_ENVS = ['development', 'test', 'production'] as const;
const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

/** Between two polls of Instagram's conversations, in seconds, unless INSTAGRAM_POLL_SECONDS says. */
export const DEFAULT_INSTAGRAM_POLL_SECONDS = 15;

/**
 * Every environment variable the web and worker processes read.
 * Parsed once at startup; the rest of the code receives the typed result.
 * The web role validates worker-only variables too, on purpose: one schema, fail fast.
 */
export const EnvSchema = z
  .object({
    /**
     * Defaults to production: a deployment that forgets the variable must get the strict
     * behaviour, not the developer conveniences. `pnpm dev` sets `development` itself.
     */
    NODE_ENV: z.enum(NODE_ENVS).default('production'),
    /** Interface the HTTP server binds to. Containers must set 0.0.0.0. */
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
    /**
     * How often the worker process reports that it is alive, in milliseconds: from one second
     * to one hour. A value outside that range is a typo or a mix-up of units.
     */
    WORKER_HEARTBEAT_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(15_000),
    /**
     * File the worker rewrites on every heartbeat with the current time. A container health check
     * (part 7) looks at its age. Unset: no file is written.
     */
    WORKER_HEARTBEAT_FILE: z.string().min(1).optional(),
    /**
     * Directory of the built admin panel (`apps/admin/dist`). Unset: that directory is used when it
     * has been built, and the API alone is served when it has not (development, where Vite serves
     * the panel). Set: the bundle must be there, or the web process does not start.
     */
    ADMIN_DIST_DIR: z.string().min(1).optional(),
    /** PostgreSQL connection URL. No default: every environment names its database explicitly. */
    DATABASE_URL: z.url({
      protocol: /^postgres(ql)?$/,
      hostname: /.+/,
      error: 'must be a postgres:// URL with a host',
    }),
    /**
     * Most connections one process keeps open. Web and worker both count against the server's
     * connection limit, so the sum over all processes must stay below it.
     */
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    /**
     * `1` on the candidate web and worker that `deploy.sh` starts next to the running release before
     * it switches over. The worker then starts its queue but takes no jobs and writes no schedules:
     * the check must not run real work (a catalog sync, later messages) twice, nor put its own
     * schedules over those of the running release. Unset, empty or `0`: a normal process.
     */
    AMIN_RELEASE_CHECK: z
      .preprocess((value) => (value === '' ? undefined : value), z.enum(['0', '1']).default('0'))
      .transform((value) => value === '1'),
    /**
     * Where WAHA's API is: the `waha` service of the Compose project over the internal network
     * (`http://waha:3000`; WAHA has no published port, so plain http). Unset: WhatsApp is not
     * connected — the worker has no gateway for it and the «Каналы» section says so.
     */
    WAHA_URL: unsetWhenEmpty(
      z
        .string()
        .refine(
          (value) => {
            if (/[\s?#]/.test(value) || !URL.canParse(value)) return false;
            const url = new URL(value);
            return (
              (url.protocol === 'http:' || url.protocol === 'https:') &&
              url.username === '' &&
              url.password === '' &&
              /^\/*$/.test(url.pathname)
            );
          },
          { error: 'must be an http(s):// address without credentials, path, query or fragment' },
        )
        .transform((value) => new URL(value).origin),
    ),
    /**
     * The key of WAHA's API (`X-Api-Key`): the same value WAHA itself is started with. At least 32
     * characters without whitespace (`openssl rand -hex 32`). Needed together with WAHA_URL.
     */
    WAHA_API_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{32,}$/, { error: 'must be at least 32 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
    /**
     * Where WAHA delivers the webhooks of the session (its configuration, written by the «Каналы»
     * section): the web service over the internal network, past Caddy — the internet cannot reach
     * this route (deploy/caddy/Caddyfile).
     */
    WAHA_WEBHOOK_URL: z
      .url({ protocol: /^https?$/, error: 'must be an http(s):// URL' })
      .default('http://web:3000/api/webhooks/whatsapp'),
    /**
     * The key WAHA signs its webhooks with (HMAC-SHA512 of the body): the same value goes into the
     * session's webhook configuration (stage 3, part 3). At least 32 characters without whitespace.
     * Unset: every webhook is refused, nothing is stored.
     */
    WAHA_WEBHOOK_HMAC_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{32,}$/, { error: 'must be at least 32 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
    /**
     * Directory the files of messages are stored in (`media.fetch`), until the S3 storage replaces
     * it: an absolute path, writable by the worker and readable by web. Unset: no file is fetched,
     * an attachment stays without its file and the failure is in «Ошибки».
     */
    MEDIA_DIR: unsetWhenEmpty(
      z.string().refine((value) => isAbsolute(value), { error: 'must be an absolute path' }),
    ),
    /**
     * The key of the OpenAI API (stage 4): only the worker asks the model — web never does — so the
     * server gives it to the worker alone (deploy/compose.yaml, deploy.sh). The key of a project of
     * its own for this server, with a spending limit. Held as a Secret: the client of the model gets
     * it explicitly, it never reads the environment itself. Unset: the AI does not answer — the
     * worker starts and the conversations wait for a manager.
     */
    OPENAI_API_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^sk-[A-Za-z0-9_-]{20,}$/, {
          error: 'must be an OpenAI API key: sk- and at least 20 letters, digits, - or _',
        })
        .transform((value) => new Secret(value)),
    ),
    /**
     * Read by the SDK `openai` on its own: headers added to every request to OpenAI (an
     * `OpenAI-Project` among them would bill another project). amin takes no header from the
     * environment, so the variable is refused, not ignored; the message names it, never its value.
     */
    OPENAI_CUSTOM_HEADERS: unsetWhenEmpty(
      z.never({ error: 'is not used by amin: remove it from the environment' }),
    ),
    /**
     * Read by Node itself for every request it makes — to OpenAI, the suppliers, WAHA: `0` would
     * take any certificate, so a request and its key could be read on the way. Refused; `1`, Node's
     * own default, is taken. The message names the variable, never its value (stage 4, part 6).
     */
    NODE_TLS_REJECT_UNAUTHORIZED: unsetWhenEmpty(
      z.literal('1', {
        error: 'must not switch the check of certificates off: remove it from the environment',
      }),
    ),
    /**
     * Read by Node 24 itself: with it, fetch sends every request through the proxy of HTTPS_PROXY.
     * amin's requests go straight to their services, so the variable is refused (stage 4, part 6).
     */
    NODE_USE_ENV_PROXY: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: requests go straight to their services; remove it',
      }),
    ),
    /**
     * Read by Node itself before amin's code runs: flags for the process. `--use-env-proxy` and
     * `--use-openssl-ca` would bring in what NODE_USE_ENV_PROXY and other root certificates do,
     * `--require` and `--import` other code. amin's processes take their flags on their command
     * line (compose.yaml: the heap of web and worker), so the variable is refused (stage 4, part 6
     * carry; stage 6, part 3). The message names it, never its value.
     */
    NODE_OPTIONS: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: the flags of a process go on its command line; remove it',
      }),
    ),
    /**
     * Read by Node itself: one more root certificate trusted by every request it makes — to OpenAI,
     * the suppliers, WAHA —, so whoever holds its key could read a request and its key on the way.
     * Refused (stage 4, part 6 carry; stage 6, part 3).
     */
    NODE_EXTRA_CA_CERTS: unsetWhenEmpty(
      z.never({
        error: 'is not used by amin: requests trust the usual root certificates only; remove it',
      }),
    ),
    /**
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
    /**
     * The server of Playwright the night of the photos of Booking.com connects to (stage 10, part
     * 70: the service `browser` of compose.yaml, `ws://browser:3000/`), the worker's alone. Unset
     * (locally, in tests): the night writes one line and reads nothing.
     */
    BOOKING_BROWSER_WS: unsetWhenEmpty(
      z
        .url({ protocol: /^wss?$/, error: 'must be the address of a browser: ws://host:port/' })
        .refine((value) => !/[?#@]/.test(value), {
          error: 'must be the address of a browser: ws://host:port/',
        }),
    ),
    /**
     * The secret of the Meta app («Настройки → Основное» → «Секрет приложения»): Meta signs every
     * webhook of Instagram with it (`X-Hub-Signature-256`, HMAC-SHA256 of the body; stage 7, the
     * quick test, docs/discovery/10-instagram-unified-login.md, section 4). Instagram is connected
     * only when this, INSTAGRAM_VERIFY_TOKEN, INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_ACCOUNT_ID are
     * all set; unset, its webhook answers 404 and the worker has no gateway for it.
     */
    INSTAGRAM_APP_SECRET: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{16,}$/, { error: 'must be at least 16 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
    /**
     * Our word for the check of the webhook's address («Подтверждение маркера» in block 3 of the
     * Meta dashboard): Meta sends it back as `hub.verify_token`. 16 to 128 letters, digits, - or _
     * (`openssl rand -hex 32`): it travels in the query of the check.
     */
    INSTAGRAM_VERIFY_TOKEN: unsetWhenEmpty(
      z
        .string()
        .regex(/^[A-Za-z0-9_-]{16,128}$/, {
          error: 'must be 16 to 128 letters, digits, - or _',
        })
        .transform((value) => new Secret(value)),
    ),
    /**
     * The access token of the connected account («Сгенерировать маркер» in block 2 of the Meta
     * dashboard): every call to the Graph API sends it as `Authorization: Bearer`, never in an
     * address.
     */
    INSTAGRAM_ACCESS_TOKEN: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{20,}$/, { error: 'must be at least 20 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
    /**
     * The Instagram id of the connected account, as the Meta dashboard shows it under the account's
     * name: the recipient of every message the webhook keeps, the sender of every reply.
     */
    INSTAGRAM_ACCOUNT_ID: unsetWhenEmpty(
      z.string().regex(/^[0-9]{1,30}$/, { error: 'must be the digits of the account id' }),
    ),
    /**
     * The usernames of Instagram the platform answers, comma-separated (`@` and case do not
     * matter): the connected account is the owner's own and delivers all his private chats, so
     * only these are kept (stage 7, the quick test). Unset or empty: nobody is answered. `*` alone:
     * everyone who writes to the account (`all`) — for the agency's account, never a personal one:
     * every chat of it is read, stored and answered.
     */
    INSTAGRAM_ALLOWED_USERNAMES: z
      .preprocess(
        (value) => (value === undefined ? '' : value),
        z.string().transform((value) =>
          value
            .split(',')
            .map((name) => name.trim().replace(/^@/, '').toLowerCase())
            .filter((name) => name !== ''),
        ),
      )
      .pipe(
        z.array(
          z.string().regex(/^(\*|[a-z0-9._]{1,30})$/, {
            error: 'must be Instagram usernames: letters, digits, dots and _, comma-separated',
          }),
        ),
      )
      .refine((names) => !names.includes('*') || names.length === 1, {
        error: 'must be * alone (everyone) or a list of usernames without *',
      })
      .transform((names): 'all' | string[] => (names[0] === '*' ? 'all' : [...new Set(names)])),
    /**
     * Where the Graph API is, with its version: the calls go to `<this>/<id>/messages` and the like.
     * The host and path of Instagram with Unified Login are not confirmed live
     * (docs/discovery/10-instagram-unified-login.md, section 0), so it can be changed without a
     * release. https only, without credentials, query or fragment; a trailing slash is cut.
     */
    INSTAGRAM_GRAPH_URL: unsetWhenEmpty(
      z
        .string()
        .refine(
          (value) => {
            if (/[\s?#]/.test(value) || !URL.canParse(value)) return false;
            const url = new URL(value);
            return url.protocol === 'https:' && url.username === '' && url.password === '';
          },
          { error: 'must be an https:// address without credentials, query or fragment' },
        )
        .transform((value) => {
          const url = new URL(value);
          return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
        }),
    ),
    /**
     * How often the worker asks the Graph API for the latest messages of the listed usernames'
     * conversations, in seconds (InstagramPoller): Meta delivers no `messages` webhook for real
     * chats to an app with Standard Access, so the poll is the way in
     * (docs/discovery/10-instagram-unified-login.md, «Опрос переписки вместо уведомлений»). `0` — no
     * poll, the webhook alone; otherwise 5 to 3600. Unset: 15.
     */
    INSTAGRAM_POLL_SECONDS: z
      .preprocess(
        (value) => (value === '' ? undefined : value),
        z.coerce.number().int().min(0).max(3_600).default(DEFAULT_INSTAGRAM_POLL_SECONDS),
      )
      .refine((value) => value === 0 || value >= 5, {
        error: 'must be 0 (no poll) or 5 to 3600 seconds',
      }),
    /**
     * The key of the Zernio API (docs.zernio.com): an official intermediary with its own approved
     * Meta app, which receives Instagram's direct messages, calls our webhook and sends our replies.
     * Instagram goes through Zernio when this and ZERNIO_WEBHOOK_SECRET are both set (the account
     * is connected from the panel since stage 10, part 29): Meta's INSTAGRAM_* (but
     * INSTAGRAM_ALLOWED_USERNAMES) are then not used and the poll never runs.
     */
    ZERNIO_API_KEY: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{8,}$/, { error: 'must be at least 8 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
    /** The secret of the webhook's endpoint in Zernio: it signs the body (`X-Zernio-Signature`). */
    ZERNIO_WEBHOOK_SECRET: unsetWhenEmpty(
      z
        .string()
        .regex(/^\S{8,}$/, { error: 'must be at least 8 characters without whitespace' })
        .transform((value) => new Secret(value)),
    ),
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
  .superRefine((env, ctx) => {
    // WAHA is reached at its address with its key: both, or neither.
    if ((env.WAHA_URL === undefined) !== (env.WAHA_API_KEY === undefined)) {
      const [missing, set] =
        env.WAHA_URL === undefined ? ['WAHA_URL', 'WAHA_API_KEY'] : ['WAHA_API_KEY', 'WAHA_URL'];
      ctx.addIssue({
        code: 'custom',
        path: [missing],
        message: `must be set together with ${set}`,
      });
    }
    // Instagram needs its secret, its word, its token and its account; Zernio its key, its secret
    // and its account: all of a group, or none.
    for (const group of TOGETHER) {
      const set = group.filter((name) => env[name] !== undefined);
      if (set.length === 0 || set.length === group.length) continue;
      for (const name of group) {
        if (env[name] !== undefined) continue;
        ctx.addIssue({
          code: 'custom',
          path: [name],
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

/** The variables Instagram is connected with only when all are set. */
const INSTAGRAM_REQUIRED = [
  'INSTAGRAM_APP_SECRET',
  'INSTAGRAM_VERIFY_TOKEN',
  'INSTAGRAM_ACCESS_TOKEN',
  'INSTAGRAM_ACCOUNT_ID',
] as const;

/** The variables Instagram goes through Zernio with only when all are set. */
const ZERNIO_REQUIRED = ['ZERNIO_API_KEY', 'ZERNIO_WEBHOOK_SECRET'] as const;

/** The groups of variables that are set together or not at all. */
const TOGETHER: readonly (readonly (
  (typeof INSTAGRAM_REQUIRED)[number] | (typeof ZERNIO_REQUIRED)[number]
)[])[] = [INSTAGRAM_REQUIRED, ZERNIO_REQUIRED];

/** The Graph API of Instagram with Unified Login (docs/discovery/10-instagram-unified-login.md). */
export const DEFAULT_INSTAGRAM_GRAPH_URL = 'https://graph.facebook.com/v27.0';

/** Instagram as the environment connects it (stage 7, the quick test). */
export interface InstagramConfig {
  readonly appSecret: Secret;
  readonly verifyToken: Secret;
  readonly accessToken: Secret;
  /** The connected account's Instagram id: digits. */
  readonly accountId: string;
  /** Lower case, without `@`; empty — nobody is answered; `all` — everyone (`*`). */
  readonly allowedUsernames: 'all' | readonly string[];
  /** Without a trailing slash. */
  readonly graphUrl: string;
  /** Between two polls of the conversations, in seconds; 0 — no poll. */
  readonly pollSeconds: number;
}

/** Instagram through Zernio, as the environment connects it. */
export interface ZernioConfig {
  readonly apiKey: Secret;
  readonly webhookSecret: Secret;
  /** ZERNIO_ACCOUNT_ID: moved to the database on the first read of the account (stage 10, part 29). */
  readonly accountId: string | undefined;
  /** ZERNIO_PROFILE_ID; undefined — the default profile of the Zernio account. */
  readonly profileId: string | undefined;
  /** Lower case, without `@`; empty — nobody is answered; `all` — everyone (`*`). */
  readonly allowedUsernames: 'all' | readonly string[];
}

/** Zernio's configuration, or none while any of its required variables is unset. */
export function zernioConfigOf(
  config: Partial<
    Pick<
      AppConfig,
      | 'ZERNIO_API_KEY'
      | 'ZERNIO_WEBHOOK_SECRET'
      | 'ZERNIO_ACCOUNT_ID'
      | 'ZERNIO_PROFILE_ID'
      | 'INSTAGRAM_ALLOWED_USERNAMES'
    >
  >,
): ZernioConfig | undefined {
  const {
    ZERNIO_API_KEY: apiKey,
    ZERNIO_WEBHOOK_SECRET: webhookSecret,
    ZERNIO_ACCOUNT_ID: accountId,
  } = config;
  if (apiKey === undefined || webhookSecret === undefined) return undefined;
  return {
    apiKey,
    webhookSecret,
    accountId,
    profileId: config.ZERNIO_PROFILE_ID,
    allowedUsernames: config.INSTAGRAM_ALLOWED_USERNAMES ?? [],
  };
}

/** The usernames Instagram answers, whichever provider carries it; none while neither does. */
export function instagramAllowedUsernamesOf(config: AppConfig): 'all' | readonly string[] {
  return (zernioConfigOf(config) ?? instagramConfigOf(config))?.allowedUsernames ?? [];
}

/** Whether Instagram is connected at all, through Zernio or through Meta. */
export function instagramConnected(config: AppConfig): boolean {
  return zernioConfigOf(config) !== undefined || instagramConfigOf(config) !== undefined;
}

/**
 * Instagram's configuration through Meta, or none while any of its required variables is unset —
 * or while Zernio carries the channel: Meta's code is then a fallback and everything of it is off.
 */
export function instagramConfigOf(
  config: Partial<
    Pick<
      AppConfig,
      | 'INSTAGRAM_APP_SECRET'
      | 'INSTAGRAM_VERIFY_TOKEN'
      | 'INSTAGRAM_ACCESS_TOKEN'
      | 'INSTAGRAM_ACCOUNT_ID'
      | 'INSTAGRAM_ALLOWED_USERNAMES'
      | 'INSTAGRAM_GRAPH_URL'
      | 'INSTAGRAM_POLL_SECONDS'
      | 'ZERNIO_API_KEY'
      | 'ZERNIO_WEBHOOK_SECRET'
      | 'ZERNIO_ACCOUNT_ID'
    >
  >,
): InstagramConfig | undefined {
  if (zernioConfigOf(config) !== undefined) return undefined;
  const {
    INSTAGRAM_APP_SECRET: appSecret,
    INSTAGRAM_VERIFY_TOKEN: verifyToken,
    INSTAGRAM_ACCESS_TOKEN: accessToken,
    INSTAGRAM_ACCOUNT_ID: accountId,
  } = config;
  if (
    appSecret === undefined ||
    verifyToken === undefined ||
    accessToken === undefined ||
    accountId === undefined
  ) {
    return undefined;
  }
  return {
    appSecret,
    verifyToken,
    accessToken,
    accountId,
    allowedUsernames: config.INSTAGRAM_ALLOWED_USERNAMES ?? [],
    graphUrl: config.INSTAGRAM_GRAPH_URL ?? DEFAULT_INSTAGRAM_GRAPH_URL,
    pollSeconds: config.INSTAGRAM_POLL_SECONDS ?? DEFAULT_INSTAGRAM_POLL_SECONDS,
  };
}

/**
 * `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`. The suppliers table refers to a
 * supplier's variables by it (`env_index`, the same range).
 */
export const SUPPLIER_ENV_INDEXES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const supplierBaseUrlVariable = (n: number) => `SUPPLIER_${n}_BASE_URL`;
const supplierTokenVariable = (n: number) => `SUPPLIER_${n}_API_TOKEN`;

/** Where and with what a supplier's API is called. Only the supplier client reads the token. */
export interface SupplierCredentials {
  /** Absolute http(s) URL of the supplier's SAMO installation, without a trailing slash. */
  readonly baseUrl: string;
  readonly token: Secret;
}

/** Hosts a plain-http address is allowed for: this machine only (the test SAMO server). */
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '[::1]', 'localhost']);

/**
 * The installation's address, the one place the token is sent to: https, a host, an optional
 * path. The token travels in the query string, so plain http is refused except on this machine
 * (spec, section 12: HTTPS for everything). A user name or password, a query or a fragment would
 * be sent along with every request or silently dropped, so they are refused rather than guessed
 * about. The trailing slash is cut: the client appends `/export/default.php`, so an address that
 * already ends in it is refused.
 */
const SupplierBaseUrlSchema = z
  .string()
  .refine(
    (value) => {
      if (/[\s?#]/.test(value) || !URL.canParse(value)) return false;
      const url = new URL(value);
      return (
        (url.protocol === 'https:' ||
          (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname))) &&
        url.hostname !== '' &&
        url.username === '' &&
        url.password === ''
      );
    },
    {
      error:
        'must be an https:// URL (http:// only for localhost) without credentials, query or fragment',
    },
  )
  // The installation's address, not the API's: given the full API path, every call would go to
  // `…/export/default.php/export/default.php` and come back as a 404 page, which says nothing
  // about the address.
  .refine(
    (value) => !URL.canParse(value) || !/\/export\/default\.php\/*$/i.test(new URL(value).pathname),
    { error: 'must not end in /export/default.php: the client adds it' },
  )
  .transform((value) => {
    const url = new URL(value);
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  });

const SupplierTokenSchema = z
  .string()
  .regex(/^\S+$/, { error: 'must not contain whitespace' })
  .transform((value) => new Secret(value));

/**
 * `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN` for every N: both set, or both unset
 * (the supplier is then "not configured"). Messages name the variable, never its value.
 * `SUPPLIER_<N>_XMLGATE_TOKEN` is not read: XML Gate is not used.
 */
const SupplierEnvSchema = z
  .object(
    Object.fromEntries(
      SUPPLIER_ENV_INDEXES.flatMap((n) => [
        [supplierBaseUrlVariable(n), unsetWhenEmpty(SupplierBaseUrlSchema)],
        [supplierTokenVariable(n), unsetWhenEmpty(SupplierTokenSchema)],
      ]),
    ),
  )
  .superRefine((vars, ctx) => {
    for (const n of SUPPLIER_ENV_INDEXES) {
      const [urlName, tokenName] = [supplierBaseUrlVariable(n), supplierTokenVariable(n)];
      const hasUrl = vars[urlName] !== undefined;
      const hasToken = vars[tokenName] !== undefined;
      if (hasUrl === hasToken) continue;
      ctx.addIssue({
        code: 'custom',
        path: [hasUrl ? tokenName : urlName],
        message: `must be set together with ${hasUrl ? urlName : tokenName}`,
      });
    }
  })
  .transform((vars): ReadonlyMap<number, SupplierCredentials> => {
    const configured = new Map<number, SupplierCredentials>();
    for (const n of SUPPLIER_ENV_INDEXES) {
      const baseUrl = vars[supplierBaseUrlVariable(n)];
      const token = vars[supplierTokenVariable(n)];
      if (typeof baseUrl === 'string' && token instanceof Secret) {
        configured.set(n, { baseUrl, token });
      }
    }
    return configured;
  });

export type AppConfig = z.infer<typeof EnvSchema> & {
  /** Credentials of every configured supplier by its N; an unconfigured one is absent. */
  suppliers: ReadonlyMap<number, SupplierCredentials>;
};

export class ConfigValidationError extends Error {
  override readonly name = 'ConfigValidationError';
}

/** Throws ConfigValidationError listing every invalid variable. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = EnvSchema.safeParse(env);
  const suppliers = SupplierEnvSchema.safeParse(env);
  if (!result.success || !suppliers.success) {
    const issues = [...(result.error?.issues ?? []), ...(suppliers.error?.issues ?? [])];
    throw new ConfigValidationError(
      `Invalid environment configuration:\n${z.prettifyError(new z.ZodError(issues))}`,
    );
  }
  return { ...result.data, suppliers: suppliers.data };
}

/** For process entrypoints: a readable message and exit code 1 instead of a stack trace. */
export function loadConfigOrExit(env: NodeJS.ProcessEnv = process.env): AppConfig {
  try {
    return loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      process.stderr.write(`${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}
