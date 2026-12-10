import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  INSTAGRAM_RETURN_PARAM,
  type InstagramChannel,
  type InstagramChannelChange,
  type InstagramConnect,
  type InstagramReturnRequest,
  settingDefinition,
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
import { SettingsStore } from '../../settings/settings-store.js';
import { SettingsService } from '../../settings/settings.service.js';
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
    /** «AI отвечает в Instagram» (stage 10, part 85): the setting, written with its history. */
    private readonly settingsStore: SettingsStore,
    private readonly settings: SettingsService,
  ) {}

  /**
   * What the section shows: the account and its health as Zernio tells it now, and «AI отвечает в
   * Instagram» as stored now (stage 10, part 85).
   */
  async state(): Promise<InstagramChannel> {
    const none: InstagramChannel = {
      configured: this.client !== null,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
      aiEnabled: await this.settings.current('instagram.aiEnabled'),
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
  /**
   * «AI отвечает в Instagram» (stage 10, part 85): the setting `instagram.aiEnabled`, written as
   * «Настройки» writes it — under the access lock (an administrator only), with its history — and
   * read as stored by the store of messages, the turn, the modes and message.send, so every process
   * follows it at once. The state after it.
   */
  async change(actor: Manager, change: InstagramChannelChange): Promise<InstagramChannel> {
    let changed: boolean;
    try {
      changed = await this.settingsStore.write(actor.id, {
        key: 'instagram.aiEnabled',
        value: change.aiEnabled,
        defaultValue: settingDefinition('instagram.aiEnabled').default,
      });
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, action: 'ai', reason: error.name },
          'instagram change refused',
        );
      }
      throw error;
    }
    if (changed) this.settings.invalidate();
    this.logger.info(
      { actorId: actor.id, aiEnabled: change.aiEnabled, changed },
      'instagram ai switched',
    );
    return this.state();
  }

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
