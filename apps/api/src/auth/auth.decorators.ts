import type { ManagerRole } from '@amin/contracts';
import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthContext } from './auth-context.js';

export const IS_PUBLIC = 'auth:public';
export const ANY_ORIGIN = 'auth:anyOrigin';
export const ALLOW_PASSWORD_CHANGE_REQUIRED = 'auth:allowPasswordChangeRequired';
export const REQUIRED_ROLES = 'auth:roles';

/** The route needs no session: health checks, sign-in. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

/**
 * The route takes state-changing requests from any origin (SameOriginGuard lets them through): a
 * webhook, which a server sends and its signature protects. Never for a route a browser calls
 * with the manager's cookie.
 */
export const AnyOrigin = (): MethodDecorator & ClassDecorator => SetMetadata(ANY_ORIGIN, true);

/**
 * The route stays reachable while the manager still has to replace an issued password:
 * the routes that let them do so, see who they are, and sign out.
 */
export const AllowPasswordChangeRequired = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_PASSWORD_CHANGE_REQUIRED, true);

/**
 * Only managers with one of these roles may call the route. At least one role: `@Roles()` with
 * none would read as "admins only" but let everyone through, so it does not compile.
 */
export const Roles = (
  ...roles: [ManagerRole, ...ManagerRole[]]
): MethodDecorator & ClassDecorator => SetMetadata(REQUIRED_ROLES, roles);

/** `handler(@CurrentAuth() auth: AuthContext)`: the manager and session behind the request. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const { auth } = ctx.switchToHttp().getRequest<FastifyRequest>();
    // A route that is public has no session; asking for one there is a programming error.
    if (auth === undefined) throw new Error('@CurrentAuth() used on a route without a session');
    return auth;
  },
);
