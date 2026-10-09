import { AuthErrorCode } from '@amin/contracts';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ANY_ORIGIN } from './auth.decorators.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Cross-site request forgery: a page on another site makes the browser send a request here
 * with the manager's cookie. SameSite=Lax already withholds the cookie from such requests;
 * this guard is the second line. Browsers send `Origin` with every cross-site request and
 * with every state-changing one, so a state-changing request whose Origin is not this site —
 * another host, another port, another scheme, or opaque (`null`) — is refused before anything
 * else looks at it. A request without Origin comes from a non-browser client or a same-origin
 * GET: both are fine. The site's own origin is what Fastify sees, proxy headers included
 * (`X-Forwarded-Proto`/`X-Forwarded-Host` from a trusted proxy), so the reverse proxy must
 * pass them and the development proxy of the admin panel must keep the browser's `Host`.
 *
 * A route marked `@AnyOrigin()` (a webhook: no cookie, a signature instead) is not checked.
 */
@Injectable()
export class SameOriginGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    if (!STATE_CHANGING_METHODS.has(request.method)) return true;
    const anyOrigin = this.reflector.getAllAndOverride<boolean | undefined>(ANY_ORIGIN, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (anyOrigin === true) return true;
    const origin = request.headers.origin;
    if (origin === undefined || originOf(origin) === `${request.protocol}://${request.host}`) {
      return true;
    }
    throw new HttpException('Request from another site', HttpStatus.FORBIDDEN, {
      errorCode: AuthErrorCode.crossSiteRequest,
    });
  }
}

/** `scheme://host[:port]` of the Origin header, or nothing for an opaque or malformed one. */
function originOf(origin: string): string | undefined {
  try {
    return new URL(origin).origin;
  } catch {
    return undefined;
  }
}
