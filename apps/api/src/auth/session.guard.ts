import { AuthErrorCode } from '@amin/contracts';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { type AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import { ALLOW_PASSWORD_CHANGE_REQUIRED, IS_PUBLIC } from './auth.decorators.js';
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from './session-cookie.js';
import { SessionsService } from './sessions.service.js';

/**
 * Every route needs a valid session unless it is marked `@Public()`. A valid session whose
 * manager still has to replace an issued password reaches only routes marked
 * `@AllowPasswordChangeRequired()`.
 *
 * A refused request is not logged: a stale cookie after an expired session is everyday
 * traffic, not an incident.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.flag(context, IS_PUBLIC)) return true;
    const http = context.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    const token = request.cookies[SESSION_COOKIE];
    if (token === undefined) throw new UnauthorizedException('Sign in required');
    const active = await this.sessions.findActive(token);
    if (active === undefined) {
      // A cookie that opens nothing is dead weight on every request: have the client drop it.
      clearSessionCookie(reply, this.config);
      throw new UnauthorizedException('Sign in required');
    }
    request.auth = active;

    // One clock reading for the row and the cookie, so the cookie's Max-Age matches the row.
    const now = new Date();
    const extended = await this.sessions.touch(active.session, now);
    if (extended !== undefined) setSessionCookie(reply, this.config, token, extended, now);

    if (active.manager.mustChangePassword && !this.flag(context, ALLOW_PASSWORD_CHANGE_REQUIRED)) {
      throw new HttpException('Password change required', HttpStatus.FORBIDDEN, {
        errorCode: AuthErrorCode.passwordChangeRequired,
      });
    }
    return true;
  }

  /** A flag set on the handler wins over one set on the controller. */
  private flag(context: ExecutionContext, key: string): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(key, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }
}
