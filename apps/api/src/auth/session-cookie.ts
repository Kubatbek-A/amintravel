import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';
import type { AppConfig } from '../config/config.js';

/** Name of the cookie that carries the session token. */
export const SESSION_COOKIE = 'amin_session';

/**
 * HttpOnly: scripts cannot read it. SameSite=Lax: a request another site triggers does not
 * carry it (except a top-level navigation, which is a GET and changes nothing). Secure: only
 * over HTTPS — except in development, where the admin panel runs on plain http://localhost.
 */
function baseOptions(config: AppConfig): CookieSerializeOptions {
  return {
    path: '/',
    httpOnly: true,
    secure: config.NODE_ENV !== 'development',
    sameSite: 'lax',
  };
}

/** Sends the session token to the client, to be kept until the session expires. */
export function setSessionCookie(
  reply: FastifyReply,
  config: AppConfig,
  token: string,
  expiresAt: Date,
  now = new Date(),
): void {
  // Rounded up: the milliseconds between writing the session row and this call must not
  // shorten the cookie by a whole second.
  const maxAge = Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / 1000));
  reply.setCookie(SESSION_COOKIE, token, { ...baseOptions(config), maxAge });
}

/** Tells the client to forget the cookie: after logout, or when it holds no valid session. */
export function clearSessionCookie(reply: FastifyReply, config: AppConfig): void {
  reply.clearCookie(SESSION_COOKIE, baseOptions(config));
}
