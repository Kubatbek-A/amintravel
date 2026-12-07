import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import type { Manager, ManagerSession } from '../db/schema.js';
import type { AuthContext } from './auth-context.js';
import { ManagersService } from '../managers/managers.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { generatePassword, hashPassword, verifyPassword } from './password.js';
import { type SessionClient, SessionsService } from './sessions.service.js';

export type ChangePasswordResult =
  | 'changed'
  | 'invalid-current-password'
  | 'unchanged'
  /** As many wrong current passwords as the login limit allows: guessing through a stolen session. */
  | 'locked';

export type LoginResult =
  | { outcome: 'signed-in'; manager: Manager; session: ManagerSession; token: string }
  /** Unknown username, wrong password or a deactivated manager — the caller cannot tell which. */
  | { outcome: 'invalid-credentials' }
  /** The username or the address has exhausted its failures for the current window. */
  | { outcome: 'locked' };

@Injectable()
export class AuthService {
  /**
   * A hash of a password nobody knows, checked when the username is unknown: that way an unknown
   * username costs the same time as a wrong password, and the response time does not say which.
   */
  private readonly decoyHash = hashPassword(generatePassword());

  constructor(
    private readonly managers: ManagersService,
    private readonly sessions: SessionsService,
    private readonly attempts: LoginAttemptsService,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(AuthService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Reserves the attempt first (a locked attempt is not recorded and costs no hashing), then
   * checks the password; the reservation stays a failure unless the password is right. Neither
   * the username nor the password reaches the log.
   */
  async login(username: string, password: string, client: SessionClient): Promise<LoginResult> {
    const reservation = await this.attempts.reserve(username, client.ip ?? '');
    if (reservation.locked) {
      this.logger.warn({ reason: 'locked' }, 'sign-in refused');
      return { outcome: 'locked' };
    }
    const manager = await this.managers.findByUsername(username);
    const matches = await verifyPassword(password, manager?.passwordHash ?? (await this.decoyHash));
    if (!matches || manager === undefined || !manager.active) {
      this.logger.warn({ reason: 'invalid_credentials' }, 'sign-in refused');
      return { outcome: 'invalid-credentials' };
    }
    await this.attempts.markSucceeded(reservation.attemptId);
    const { token, session } = await this.sessions.create(manager.id, client);
    this.logger.info({ managerId: manager.id }, 'manager signed in');
    return { outcome: 'signed-in', manager, session, token };
  }

  /**
   * The manager proves the current password, chooses a new one, and every other session of
   * theirs ends: whoever else held one (a stolen cookie, a shared computer) is out. Wrong
   * current passwords count like failed logins — the same limits, the same table — so a stolen
   * session cannot be used to guess the password either. The new hash and the revocation
   * commit together: a password never changes while another session survives.
   */
  async changePassword(
    auth: AuthContext,
    currentPassword: string,
    newPassword: string,
    ip: string,
  ): Promise<ChangePasswordResult> {
    const reservation = await this.attempts.reserve(auth.manager.username, ip);
    if (reservation.locked) {
      this.logger.warn({ managerId: auth.manager.id, reason: 'locked' }, 'password change refused');
      return 'locked';
    }
    if (!(await verifyPassword(currentPassword, auth.manager.passwordHash))) {
      this.logger.warn(
        { managerId: auth.manager.id, reason: 'invalid_current_password' },
        'password change refused',
      );
      return 'invalid-current-password';
    }
    await this.attempts.markSucceeded(reservation.attemptId);
    if (newPassword === currentPassword) return 'unchanged';
    // Hashed before the transaction: a quarter second of CPU must not hold a row lock.
    const passwordHash = await hashPassword(newPassword);
    const revokedSessions = await withTransaction(this.pool, async (tx) => {
      const replaced = await this.managers.replacePassword(
        auth.manager.id,
        auth.manager.passwordHash,
        passwordHash,
        tx,
      );
      return replaced ? this.sessions.revokeOthers(auth.manager.id, auth.session.id, tx) : null;
    });
    if (revokedSessions === null) {
      // The password was reset by an administrator after this request checked the current one.
      this.logger.warn(
        { managerId: auth.manager.id, reason: 'reset_meanwhile' },
        'password change refused',
      );
      return 'invalid-current-password';
    }
    this.logger.info({ managerId: auth.manager.id, revokedSessions }, 'password changed');
    return 'changed';
  }

  async logout(session: ManagerSession): Promise<void> {
    await this.sessions.revoke(session.id);
    this.logger.info({ managerId: session.managerId }, 'manager signed out');
  }
}
