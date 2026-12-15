import { ConversationsErrorCode } from '@amin/contracts';
import type { TFunction } from 'i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';

/** The text for a refused request of the «Диалоги» section, by the API's code. */
export function conversationsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ConversationsErrorCode.notListed)) {
    return t('conversations.errors.notListed');
  }
  if (isApiRequestError(error, ConversationsErrorCode.channelNotConfigured)) {
    return t('conversations.errors.channelNotConfigured');
  }
  if (isApiRequestError(error, ConversationsErrorCode.notEditable)) {
    return t('conversations.errors.notEditable');
  }
  if (isApiRequestError(error, ConversationsErrorCode.editFailed)) {
    return t('conversations.errors.editFailed');
  }
  if (isApiRequestError(error, ConversationsErrorCode.replyTarget)) {
    return t('conversations.errors.replyTarget');
  }
  if (isApiRequestError(error, ConversationsErrorCode.aiOff)) {
    return t('conversations.errors.aiOff');
  }
  if (isApiRequestError(error, ConversationsErrorCode.notCustomer)) {
    return t('conversations.errors.notCustomer');
  }
  if (isApiRequestError(error, 'NOT_FOUND')) return t('conversations.errors.notFound');
  return errorMessage(error, t);
}
