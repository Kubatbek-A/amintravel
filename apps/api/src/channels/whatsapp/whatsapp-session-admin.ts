import type { WhatsAppChannel, WhatsAppQr } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { DATABASE_POOL } from '../../db/database.module.js';
import type { Manager } from '../../db/schema.js';
import {
  ActorNotAdminError,
  underAdminAccessLock,
} from '../../managers/manager-accounts.service.js';
import { type WahaClient, WahaCallError } from './waha-client.js';
import { wahaSessionConfig } from './waha-session-config.js';
import { WAHA_CLIENT } from './waha.providers.js';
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
  ) {}

  /** The state the section shows. */
  async state(): Promise<WhatsAppChannel> {
    const connectedAt = (await this.contacts.connectedAt())?.toISOString() ?? null;
    if (this.#configured() === null) {
      return { configured: false, session: 'none', connectedAt };
    }
    try {
      const session = await this.client!.session(AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS));
      return { configured: true, session: session?.status ?? 'none', connectedAt };
    } catch {
      return { configured: true, session: 'unavailable', connectedAt };
    }
  }

  /** The QR code to scan, while the session waits for one. */
  async qr(): Promise<WhatsAppQr> {
    const client = this.#client();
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

  async act(actor: Manager, action: SessionAction): Promise<WhatsAppChannel> {
    const client = this.#client();
    try {
      // Only an active administrator acts; the call to WAHA is made after, outside the lock.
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
    const signal = AbortSignal.timeout(SESSION_CALL_TIMEOUT_MS);
    await this.#call(async () => {
      switch (action) {
        case 'start':
          return this.#start(client, signal);
        case 'restart':
          return this.#restart(client, signal);
        case 'erase':
          return this.#erase(client, signal);
        case 'logout':
          try {
            await client.sessionAction('logout', signal);
          } catch (error) {
            // WAHA refused (the number was unlinked already, the session is gone): what the
            // platform knew of the number goes all the same; the administrator sees the refusal.
            const status = error instanceof WahaCallError ? error.status : undefined;
            if (status !== undefined && status >= 400 && status < 500) {
              await this.contacts.forget();
            }
            throw error;
          }
          await this.contacts.forget();
      }
    });
    this.logger.info({ actorId: actor.id, action }, 'whatsapp session changed');
    return this.state();
  }

  /**
   * Unlinks the number — WAHA's refusal (4xx: unlinked already, no session) does not stop it —
   * forgets what the platform knew of it, and deletes the session with WAHA's data of the number.
   * WAHA that does not answer the unlinking deletes nothing and forgets nothing.
   */
  async #erase(client: WahaClient, signal: AbortSignal): Promise<void> {
    try {
      await client.sessionAction('logout', signal);
    } catch (error) {
      const status = error instanceof WahaCallError ? error.status : undefined;
      if (status === undefined || status < 400 || status >= 500) throw error;
    }
    await this.contacts.forget();
    await client.deleteSession(signal);
  }

  /** Creates the session, or writes its configuration again, and has it start. */
  async #start(client: WahaClient, signal: AbortSignal): Promise<void> {
    const config = wahaSessionConfig({
      url: this.config.WAHA_WEBHOOK_URL,
      hmacKey: this.config.WAHA_WEBHOOK_HMAC_KEY!,
    });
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
  async #restart(client: WahaClient, signal: AbortSignal): Promise<void> {
    const session = await client.session(signal);
    if (session === null || session.status === 'STOPPED') {
      return this.#start(client, signal);
    }
    await client.updateSession(
      wahaSessionConfig({
        url: this.config.WAHA_WEBHOOK_URL,
        hmacKey: this.config.WAHA_WEBHOOK_HMAC_KEY!,
      }),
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
