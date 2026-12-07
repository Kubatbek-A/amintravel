import { ManagersErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused change in the «Менеджеры» section, by the API's code. */
export function managersErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ManagersErrorCode.usernameTaken)) {
    return t('managers.errors.usernameTaken');
  }
  if (isApiRequestError(error, ManagersErrorCode.notFound)) return t('managers.errors.notFound');
  if (isApiRequestError(error, ManagersErrorCode.ownAccess)) return t('managers.errors.ownAccess');
  if (isApiRequestError(error, ManagersErrorCode.holdsCustomers)) {
    return t('managers.errors.holdsCustomers');
  }
  if (isApiRequestError(error, ManagersErrorCode.customersToUnknown)) {
    return t('managers.errors.customersToUnknown');
  }
  if (isApiRequestError(error, ManagersErrorCode.ownPassword)) {
    return t('managers.errors.ownPassword');
  }
  return errorMessage(error, t);
}
