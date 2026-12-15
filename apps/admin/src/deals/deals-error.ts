import { DEAL_FILTERS_MAX, DealErrorCode, DealFilterErrorCode } from '@amin/contracts';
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

/** Every refusal of a change of a deal or of its lead, by its key in the texts (`drawer.errors`). */
const DEAL_ERRORS = [
  'notFound',
  'closed',
  'notClosed',
  'openExists',
  'customerErased',
  'paidConfirmRequired',
  'lostReasonRequired',
  'managerUnknown',
  'datesInverted',
  'noteNotFound',
  'noteForbidden',
  'merged',
  'notCustomer',
] as const satisfies readonly (keyof typeof DealErrorCode)[];

/** The text for a refused change of a deal, or of its lead, by the API's code. */
export function dealErrorMessage(error: unknown, t: TFunction<'deals'>, common: TFunction): string {
  const key = DEAL_ERRORS.find((name) => isApiRequestError(error, DealErrorCode[name]));
  return key === undefined ? errorMessage(error, common) : t(`drawer.errors.${key}`);
}
