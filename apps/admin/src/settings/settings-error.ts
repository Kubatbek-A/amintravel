import { SettingsErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change in the «Настройки» section, by the API's code. */
export function settingsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, SettingsErrorCode.notFound)) return t('settings.errors.notFound');
  if (isApiRequestError(error, 'VALIDATION_FAILED')) return t('settings.errors.invalid');
  return errorMessage(error, t);
}
