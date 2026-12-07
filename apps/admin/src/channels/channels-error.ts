import { ChannelsErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused action of the «Каналы» section, by the API's code. */
export function channelsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ChannelsErrorCode.notConfigured)) {
    return t('channels.errors.notConfigured');
  }
  if (isApiRequestError(error, ChannelsErrorCode.unavailable)) {
    return t('channels.errors.unavailable');
  }
  if (isApiRequestError(error, ChannelsErrorCode.noQr)) return t('channels.errors.noQr');
  if (isApiRequestError(error, ChannelsErrorCode.numberClosed)) {
    return t('channels.errors.numberClosed');
  }
  return errorMessage(error, t);
}
