import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Manager, ManagerSession } from '../db/schema.js';
import { ManagersService } from '../managers/managers.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { generatePassword, hashPassword, verifyPassword } from './password.js';
import { type SessionClient, SessionsService } from './sessions.service.js';

export type LoginResult =
  | { outcome: 'signed-in'; manager: Manager; session: ManagerSession; token: string }
  /** Unknown email, wrong password or a deactivated manager — the caller cannot tell which. */
  | { outcome: 'invalid-credentials' }
  /** The email or the address has exhausted its failures for the current window. */
  | { outcome: 'locked' };

@Injectable()
export class AuthService {
  /**
   * A hash of a password nobody knows, checked when the email is unknown: that way an unknown
   * email costs the same time as a wrong password, and the response time does not say which.
   */
  private readonly decoyHash = hashPassword(generatePassword());

  constructor(
    private readonly managers: ManagersService,
    private readonly sessions: SessionsService,
    private readonly attempts: LoginAttemptsService,
    @InjectPinoLogger(AuthService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Reserves the attempt first (a locked attempt is not recorded and costs no hashing), then
   * checks the password; the reservation stays a failure unless the password is right. Neither
   * the email nor the password reaches the log.
   */
  async login(email: string, password: string, client: SessionClient): Promise<LoginResult> {
    const reservation = await this.attempts.reserve(email, client.ip ?? '');
    if (reservation.locked) {
      this.logger.warn({ reason: 'locked' }, 'sign-in refused');
      return { outcome: 'locked' };
    }
    const manager = await this.managers.findByEmail(email);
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

  async logout(session: ManagerSession): Promise<void> {
    await this.sessions.revoke(session.id);
    this.logger.info({ managerId: session.managerId }, 'manager signed out');
  }
}
