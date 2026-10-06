import { AuthErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError, NETWORK_ERROR, UNEXPECTED_RESPONSE } from './client.js';

/** Minutes to show for a Retry-After, rounded up, at least one. */
export function retryMinutes(seconds: number | undefined): number {
  return Math.max(1, Math.ceil((seconds ?? 60) / 60));
}

/**
 * The text a page shows for a failed request it has no specific message for. Never the server's
 * own message: that is English and meant for logs.
 */
export function errorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, NETWORK_ERROR)) return t('errors.network');
  if (isApiRequestError(error, AuthErrorCode.crossSiteRequest)) return t('errors.crossSite');
  if (isApiRequestError(error, 'FORBIDDEN')) return t('errors.forbidden');
  // A 5xx without the API's error body comes from whatever stands in front of the API (a proxy
  // whose backend is down or restarting), not from the API itself.
  if (isApiRequestError(error, UNEXPECTED_RESPONSE) && error.status >= 500) {
    return t('errors.serverUnavailable');
  }
  if (isApiRequestError(error) && error.status === 429) {
    return t('errors.tooManyAttempts', { minutes: retryMinutes(error.retryAfterSeconds) });
  }
  return t('errors.generic');
}
