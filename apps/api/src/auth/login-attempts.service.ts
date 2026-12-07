import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, or, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { loginAttempts } from '../db/schema.js';

/** Failed logins are counted over this window. */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Failures for one username within the window that lock that username — guessing one account. */
export const MAX_FAILURES_PER_USERNAME = 5;
/** Failures from one address within the window that lock that address — guessing many accounts. */
export const MAX_FAILURES_PER_IP = 20;

export type Reservation = { locked: true } | { locked: false; attemptId: string };

/**
 * Login attempts and the locks they add up to, in the database: the limits hold across web
 * processes and restarts, and a lock cannot be escaped by hitting another process.
 *
 * An attempt is reserved before the password is checked and recorded as a failure until it is
 * marked a success. The check and the reservation happen in one transaction under advisory
 * locks on the username and on the address, so concurrent attempts queue for a few milliseconds
 * and the sixth one sees the five before it — a burst cannot slip past the limit.
 */
@Injectable()
export class LoginAttemptsService {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /**
   * Counts the failures of the window and, unless the username or the address has reached its
   * limit, records this attempt as one more failure. A locked attempt records nothing: the lock
   * does not feed itself.
   */
  async reserve(username: string, ip: string, now = new Date()): Promise<Reservation> {
    const lowered = username.toLowerCase();
    return withTransaction(this.pool, async (tx) => {
      // Always username first, then address: two transactions can never wait for each other.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`login:username:${lowered}`}, 0))`,
      );
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`login:ip:${ip}`}, 0))`);
      if (await this.isLocked(tx, lowered, ip, now)) return { locked: true };
      const [row] = await tx
        .insert(loginAttempts)
        .values({ username: lowered, ip, succeeded: false, createdAt: now })
        .returning({ id: loginAttempts.id });
      return { locked: false, attemptId: row!.id };
    });
  }

  /** The reserved attempt turned out right: it no longer counts towards the limits. */
  async markSucceeded(attemptId: string): Promise<void> {
    await this.db
      .update(loginAttempts)
      .set({ succeeded: true })
      .where(eq(loginAttempts.id, attemptId));
  }

  /** True when the username (lower-cased) or the address has reached its limit of failures within the window. */
  private async isLocked(
    executor: Db | Tx,
    username: string,
    ip: string,
    now: Date,
  ): Promise<boolean> {
    const since = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const [counts] = await executor
      .select({
        byUsername:
          sql<number>`count(*) filter (where ${loginAttempts.username} = ${username})`.mapWith(
            Number,
          ),
        byIp: sql<number>`count(*) filter (where ${loginAttempts.ip} = ${ip})`.mapWith(Number),
      })
      .from(loginAttempts)
      .where(
        and(
          eq(loginAttempts.succeeded, false),
          gt(loginAttempts.createdAt, since),
          or(eq(loginAttempts.username, username), eq(loginAttempts.ip, ip)),
        ),
      );
    return counts!.byUsername >= MAX_FAILURES_PER_USERNAME || counts!.byIp >= MAX_FAILURES_PER_IP;
  }
}
