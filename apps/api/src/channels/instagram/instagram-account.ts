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
