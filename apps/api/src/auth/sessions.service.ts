import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, eq, gt, ne } from 'drizzle-orm';
import { type Db, type Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type Manager, type ManagerSession, managers, managerSessions } from '../db/schema.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** A session that is not used for this long ends. Every use moves the end forward. */
export const SESSION_IDLE_MS = 14 * DAY_MS;
/** No session lives longer than this, however busy: the manager signs in again. */
export const SESSION_ABSOLUTE_MS = 90 * DAY_MS;
/**
 * A session is extended at most this often: one UPDATE per session every ten minutes instead
 * of one per request.
 */
export const SESSION_TOUCH_INTERVAL_MS = 10 * 60 * 1000;
/** Longest `User-Agent` kept with a session; a client sends what it likes, the row stays small. */
const USER_AGENT_MAX_LENGTH = 256;

export interface SessionClient {
  ip?: string;
  userAgent?: string;
}

export interface ActiveSession {
  session: ManagerSession;
  manager: Manager;
}

/** 32 random bytes as 43 URL-safe characters: the value the cookie carries. */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** What the database stores instead of the token: a leaked table reveals no usable session. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Sessions live in the database, so any web process can check any session and a session can be
 * revoked at once (logout, password change, deactivation).
 */
@Injectable()
export class SessionsService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Opens a session and returns the token to hand to the client — the only time it exists in clear. */
  async create(
    managerId: string,
    client: SessionClient,
    now = new Date(),
  ): Promise<{ token: string; session: ManagerSession }> {
    const token = generateSessionToken();
    const [session] = await this.db
      .insert(managerSessions)
      .values({
        managerId,
        tokenHash: hashSessionToken(token),
        expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
        lastSeenAt: now,
        ip: client.ip ?? null,
        userAgent: client.userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
      })
      .returning();
    return { token, session: session! };
  }

  /**
   * The session behind a token, with its manager — or nothing: unknown token, idle too long,
   * older than the absolute limit, or a manager who has been deactivated since.
   */
  async findActive(token: string, now = new Date()): Promise<ActiveSession | undefined> {
    const [row] = await this.db
      .select({ session: managerSessions, manager: managers })
      .from(managerSessions)
      .innerJoin(managers, eq(managers.id, managerSessions.managerId))
      .where(
        and(
          eq(managerSessions.tokenHash, hashSessionToken(token)),
          gt(managerSessions.expiresAt, now),
          gt(managerSessions.createdAt, new Date(now.getTime() - SESSION_ABSOLUTE_MS)),
          eq(managers.active, true),
        ),
      )
      .limit(1);
    return row;
  }

  /**
   * Records use of the session and moves its end forward, unless it was already recorded within
   * the last interval. Returns the new expiry when one was written.
   */
  async touch(session: ManagerSession, now = new Date()): Promise<Date | undefined> {
    if (now.getTime() - session.lastSeenAt.getTime() < SESSION_TOUCH_INTERVAL_MS) return undefined;
    const expiresAt = new Date(
      Math.min(now.getTime() + SESSION_IDLE_MS, session.createdAt.getTime() + SESSION_ABSOLUTE_MS),
    );
    await this.db
      .update(managerSessions)
      .set({ lastSeenAt: now, expiresAt })
      .where(eq(managerSessions.id, session.id));
    return expiresAt;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.db.delete(managerSessions).where(eq(managerSessions.id, sessionId));
  }

  /**
   * Ends every other session of the manager (after a password change). Returns how many.
   * Runs on the transaction it is given, so it commits together with the new password.
   */
  async revokeOthers(
    managerId: string,
    keepSessionId: string,
    executor: Db | Tx = this.db,
  ): Promise<number> {
    const deleted = await executor
      .delete(managerSessions)
      .where(and(eq(managerSessions.managerId, managerId), ne(managerSessions.id, keepSessionId)))
      .returning({ id: managerSessions.id });
    return deleted.length;
  }

  /**
   * Ends every session of the manager (deactivation, a password reset by an administrator).
   * Returns how many. Runs on the transaction it is given, so it commits with the change.
   */
  async revokeAll(managerId: string, executor: Db | Tx = this.db): Promise<number> {
    const deleted = await executor
      .delete(managerSessions)
      .where(eq(managerSessions.managerId, managerId))
      .returning({ id: managerSessions.id });
    return deleted.length;
  }
}
