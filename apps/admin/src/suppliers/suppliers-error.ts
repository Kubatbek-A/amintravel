import { SuppliersErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change or sync in the «Поставщики» section, by the API's code. */
export function suppliersErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, SuppliersErrorCode.notFound)) return t('suppliers.errors.notFound');
  if (isApiRequestError(error, SuppliersErrorCode.notConfigured)) {
    return t('suppliers.errors.notConfigured');
  }
  if (isApiRequestError(error, 'VALIDATION_FAILED')) return t('suppliers.errors.invalid');
  return errorMessage(error, t);
}
