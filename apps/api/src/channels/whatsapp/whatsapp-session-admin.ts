import type {
  WhatsAppAccountChange,
  WhatsAppChannel,
  WhatsAppChannels,
  WhatsAppQr,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { DATABASE_POOL } from '../../db/database.module.js';
import { type AccountId, FIRST_ACCOUNT, type Manager } from '../../db/schema.js';
import {
  ActorNotAdminError,
  underAdminAccessLock,
} from '../../managers/manager-accounts.service.js';
import { type WahaClient, WahaCallError, sessionClient } from './waha-client.js';
import { accountOpen } from './waha-names.js';
import { wahaSessionConfig } from './waha-session-config.js';
import { WAHA_CLIENT } from './waha.providers.js';
import { WhatsAppAccounts } from './whatsapp-accounts.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';

/** The longest the section waits for WAHA per call. */
export const SESSION_CALL_TIMEOUT_MS = 10_000;

/** WAHA, its key or the key of its webhooks is not set on the server. */
export class WhatsAppNotConfiguredError extends Error {
  override readonly name = 'WhatsAppNotConfiguredError';
  constructor() {
    super('WhatsApp is not configured');
  }
}

/** WAHA did not answer, or refused: the message names the operation and a status at most. */
export class WhatsAppUnavailableError extends Error {
  override readonly name = 'WhatsAppUnavailableError';
}

/** The session is not waiting for a QR code to be scanned. */
export class NoQrError extends Error {
  override readonly name = 'NoQrError';
  constructor() {
    super('The session is not waiting for a QR code');
  }
}

/**
 * The second number may not work in this release (stage 10, part 54, `secondNumber`): its session
 * is never created, nothing of WAHA is called for it.
 */
export class NumberClosedError extends Error {
  override readonly name = 'NumberClosedError';
  constructor() {
    super('The second number of WhatsApp works from the next release');
  }
}

export type SessionAction = 'start' | 'restart' | 'logout' | 'erase';

/**
 * The «Каналы» section's WhatsApp (spec, section 9): the state of the WAHA session, the QR code
 * while it waits for one, and the administrator's actions — start (the session is created, or its
 * configuration written again, from the code: wahaSessionConfig), restart (the configuration written again, from the code), and unlink (`logout`:
 * the number is unlinked and what the platform knew of it is forgotten — the moment of connection
 * and the LIDs, also when WAHA refuses the unlinking; a next number starts afresh), and erase
 * («Отвязать и стереть данные WAHA», stage 6, part 5: unlinked, forgotten, and the session deleted
 * with WAHA's copy of the number's messages, chats and contacts on the server; the phone keeps
 * them, the conversations of the panel stay).
 *
 * Each number of the agency has its own session and its own buttons (stage 10, part 54): an action
 * names its number and calls WAHA for that session alone — the other is never touched. The session
 * of the second number is created only when an administrator presses its «Подключить»; a refusal
 * of WAHA is that number's error. Its name and «AI отвечает на этом номере» are written here too.
 *
 * Every action is an administrator's change of access to the channel (stage 2, part 3): the actor
 * is checked under the access lock first (underAdminAccessLock), then WAHA is called — outside
 * the transaction, it is a call outside the database. Each action and each refusal is logged with
 * the administrator's id and the action; nothing of the account.
 */
@Injectable()
export class WhatsAppSessionAdmin {
  constructor(
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
    @InjectConfig() private readonly config: AppConfig,
    private readonly contacts: WhatsAppContacts,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(WhatsAppSessionAdmin.name) private readonly logger: PinoLogger,
    private readonly accounts: WhatsAppAccounts,
  ) {}

  /** Both numbers as the section shows them, the first first. */
  async list(): Promise<WhatsAppChannels> {
    const rows = await this.accounts.list();
    return { accounts: await Promise.all(rows.map((row) => this.state(row.id))) };
  }

  /**
   * The state the section shows of a number. The second one's session is not asked about before
   * the administrator first pressed its «Подключить»: it has none (`none`).
   */
  async state(account: AccountId = FIRST_ACCOUNT): Promise<WhatsAppChannel> {
    const row = (await this.accounts.list()).find((found) => found.id === account);
    const number = {
      account,
      name: row?.name ?? String(account),
      aiEnabled: row?.aiEnabled ?? true,
      available: accountOpen(account),
    };
    const connectedAt = (await this.contacts.connectedAt(account))?.toISOString() ?? null;
    if (this.#configured() === null) {
      return { ...number, configured: false, session: 'none', connectedAt };
    }
    // Not asked about before the first «Подключить», nor while it is closed (`secondNumber`).
    if (!accountOpen(account) || (account !== FIRST_ACCOUNT && row?.addedAt == null)) {
      return { ...number, configured: true, session: 'none', connectedAt };
    }
    try {
      const session = await sessionClient(this.client!, account).session(
        AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS),
      );
      return { ...number, configured: true, session: session?.status ?? 'none', connectedAt };
    } catch {
      return { ...number, configured: true, session: 'unavailable', connectedAt };
    }
  }

  /** A new name of a number, or the AI on or off on it: an administrator's change too. */
  async change(
    actor: Manager,
    account: AccountId,
    change: WhatsAppAccountChange,
  ): Promise<WhatsAppChannel> {
    await this.#checkActor(actor, 'change');
    await this.accounts.change(account, change);
    this.logger.info(
      {
        actorId: actor.id,
        account,
        ...(change.name === undefined ? {} : { renamed: true }),
        ...(change.aiEnabled === undefined ? {} : { aiEnabled: change.aiEnabled }),
      },
      'whatsapp number changed',
    );
    return this.state(account);
  }

  /** The QR code to scan, while the session waits for one. */
  async qr(account: AccountId = FIRST_ACCOUNT): Promise<WhatsAppQr> {
    if (!accountOpen(account)) throw new NumberClosedError();
    const client = sessionClient(this.#client(), account);
    const signal = AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS);
    const qr = await this.#call(async () => {
      const session = await client.session(signal);
      return session?.status === 'SCAN_QR_CODE' ? client.qr(signal) : null;
    });
    if (qr === null) throw new NoQrError();
    if (qr.mimeType !== 'image/png') {
      throw new WhatsAppUnavailableError('WAHA gave the QR code in another form');
    }
    return { image: `data:image/png;base64,${qr.data}` };
  }

  async act(
    actor: Manager,
    action: SessionAction,
    account: AccountId = FIRST_ACCOUNT,
  ): Promise<WhatsAppChannel> {
    // The second number is closed in this release (`secondNumber`): nothing is asked of WAHA.
    if (!accountOpen(account)) throw new NumberClosedError();
    // The session of this number alone (stage 10, part 54).
    const client = sessionClient(this.#client(), account);
    await this.#checkActor(actor, action);
    const signal = AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS);
    await this.#call(async () => {
      switch (action) {
        case 'start':
          await this.#start(client, account, signal);
          // From now on the watchdog watches the number (the first always is).
          await this.accounts.markAdded(account);
          return;
        case 'restart':
          return this.#restart(client, account, signal);
        case 'erase':
          await this.#erase(client, account, signal);
          await this.accounts.markRemoved(account);
          return;
        case 'logout':
          try {
            await client.sessionAction('logout', signal);
          } catch (error) {
            // WAHA refused (the number was unlinked already, the session is gone): what the
            // platform knew of the number goes all the same; the administrator sees the refusal.
            const status = error instanceof WahaCallError ? error.status : undefined;
            if (status !== undefined && status >= 400 && status < 500) {
              await this.contacts.forget(account);
            }
            throw error;
          }
          await this.contacts.forget(account);
      }
    });
    this.logger.info({ actorId: actor.id, account, action }, 'whatsapp session changed');
    return this.state(account);
  }

  /** Only an active administrator acts; the call to WAHA is made after, outside the lock. */
  async #checkActor(actor: Manager, action: string): Promise<void> {
    try {
      await underAdminAccessLock(this.pool, actor.id, () => Promise.resolve());
    } catch (error) {
      if (error instanceof ActorNotAdminError) {
        this.logger.warn(
          { actorId: actor.id, action, reason: error.name },
          'whatsapp session change refused',
        );
      }
      throw error;
    }
  }

  /**
   * Unlinks the number — WAHA's refusal (4xx: unlinked already, no session) does not stop it —
   * forgets what the platform knew of it, and deletes the session with WAHA's data of the number.
   * WAHA that does not answer the unlinking deletes nothing and forgets nothing.
   */
  async #erase(client: WahaClient, account: AccountId, signal: AbortSignal): Promise<void> {
    try {
      await client.sessionAction('logout', signal);
    } catch (error) {
      const status = error instanceof WahaCallError ? error.status : undefined;
      if (status === undefined || status < 400 || status >= 500) throw error;
    }
    await this.contacts.forget(account);
    await client.deleteSession(signal);
  }

  /** Creates the session, or writes its configuration again, and has it start. */
  async #start(client: WahaClient, account: AccountId, signal: AbortSignal): Promise<void> {
    const config = wahaSessionConfig(
      { url: this.config.WAHA_WEBHOOK_URL, hmacKey: this.config.WAHA_WEBHOOK_HMAC_KEY! },
      account,
    );
    const session = await client.session(signal);
    if (session === null) {
      await client.createSession(config, signal);
      return;
    }
    await client.updateSession(config, signal);
    if (session.status === 'STOPPED' || session.status === 'FAILED') {
      await client.sessionAction('start', signal);
    }
  }

  /**
   * Restarts the session with the configuration of the code: WAHA stops a session that is not
   * STOPPED and starts it with the configuration written («Update session» of its documentation;
   * the number stays linked — only `logout` removes it), so a change of wahaSessionConfig (the
   * contacts store, the owner's decision of 2026-10-12) takes effect on this one press. A stopped
   * session, or none, has nothing to restart: it is started as «Start» does, which writes the
   * configuration of the code first.
   */
  async #restart(client: WahaClient, account: AccountId, signal: AbortSignal): Promise<void> {
    const session = await client.session(signal);
    if (session === null || session.status === 'STOPPED') {
      return this.#start(client, account, signal);
    }
    await client.updateSession(
      wahaSessionConfig(
        { url: this.config.WAHA_WEBHOOK_URL, hmacKey: this.config.WAHA_WEBHOOK_HMAC_KEY! },
        account,
      ),
      signal,
    );
  }

  #configured(): WahaClient | null {
    return this.config.WAHA_WEBHOOK_HMAC_KEY === undefined ? null : this.client;
  }

  #client(): WahaClient {
    const client = this.#configured();
    if (client === null) throw new WhatsAppNotConfiguredError();
    return client;
  }

  async #call<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof WahaCallError) throw new WhatsAppUnavailableError(error.message);
      throw error;
    }
  }
}
