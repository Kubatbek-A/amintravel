import { DEAL_FILTERS_MAX, DealFilterErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change of the saved filters, by the API's code. */
export function dealFilterErrorMessage(
  error: unknown,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (isApiRequestError(error, DealFilterErrorCode.nameTaken)) return t('saved.errors.nameTaken');
  if (isApiRequestError(error, DealFilterErrorCode.limitReached)) {
    return t('saved.errors.limitReached', { max: DEAL_FILTERS_MAX });
  }
  if (isApiRequestError(error, DealFilterErrorCode.notFound)) return t('saved.errors.notFound');
  return errorMessage(error, common);
}
