import {
  type ConversationChannel,
  type ConversationFilter,
  type ConversationNumbers,
  ConversationNumbersSchema,
  type ConversationSummary,
  ConversationSummarySchema,
  type ConversationsResponse,
  ConversationsResponseSchema,
  CUSTOMER_ERASE_WORD,
  type CustomerEraseResponse,
  CustomerEraseResponseSchema,
  type CustomerNameResponse,
  CustomerNameResponseSchema,
  type EditResponse,
  EditResponseSchema,
  type MessagesResponse,
  MessagesResponseSchema,
  type RefreshResponse,
  RefreshResponseSchema,
  type RefreshStatus,
  RefreshStatusSchema,
  type ReplyResponse,
  ReplyResponseSchema,
  type ShownOffersResponse,
  ShownOffersResponseSchema,
  type UnreadConversations,
  UnreadConversationsSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/**
 * What a manager does to a conversation besides replying; `dismiss-questions` — «Снять вопрос»
 * (stage 10, part 103).
 */
export type ConversationAction =
  'takeover' | 'return-to-ai' | 'close' | 'read' | 'dismiss-questions';

/** `?a=1&b=2` of the values that are set; empty when none is. */
function queryString(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** A page of a list, newest first; `before`: the `nextBefore` of the previous page. */
/** What narrows a list of conversations: a part of a name or a number, a channel. */
export interface ConversationsNarrowing {
  q?: string | undefined;
  channel?: ConversationChannel | undefined;
  /** With the channel WhatsApp: one number of the agency (stage 10, part 54). */
  account?: 1 | 2 | undefined;
}

/** The numbers of WhatsApp with their names (stage 10, part 54): the filter of the list. */
export function getConversationNumbers(signal?: AbortSignal): Promise<ConversationNumbers> {
  return apiRequest('/conversations/numbers', { schema: ConversationNumbersSchema, signal });
}

export function listConversations(
  filter: ConversationFilter,
  before: string | undefined,
  signal?: AbortSignal,
  narrow: ConversationsNarrowing = {},
): Promise<ConversationsResponse> {
  return apiRequest(
    `/conversations${queryString({
      filter,
      before,
      q: narrow.q,
      channel: narrow.channel,
      account: narrow.account === undefined ? undefined : String(narrow.account),
    })}`,
    {
      schema: ConversationsResponseSchema,
      signal,
    },
  );
}

export function getConversation(id: string, signal?: AbortSignal): Promise<ConversationSummary> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}`, {
    schema: ConversationSummarySchema,
    signal,
  });
}

/** A page of the messages, newest first. */
export function listMessages(
  id: string,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<MessagesResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/messages${queryString({ before })}`, {
    schema: MessagesResponseSchema,
    signal,
  });
}

/** A manager's reply; `replyToId`: the message of the conversation it quotes. */
export function sendReply(id: string, text: string, replyToId?: string): Promise<ReplyResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    body: replyToId === undefined ? { text } : { text, replyToId },
    schema: ReplyResponseSchema,
  });
}

/** A manager's new text of their own message; WhatsApp takes it at once, or the call fails. */
export function editMessage(id: string, messageId: string, text: string): Promise<EditResponse> {
  return apiRequest(
    `/conversations/${encodeURIComponent(id)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'PATCH', body: { text }, schema: EditResponseSchema },
  );
}

/** Answers with the conversation as it is after the action. */
export function actOnConversation(
  id: string,
  action: ConversationAction,
): Promise<ConversationSummary> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/${action}`, {
    method: 'POST',
    schema: ConversationSummarySchema,
  });
}

/** «Обновить»: of one conversation, or (no id) of all of them; the refresh runs in the background. */
export function startRefresh(id: string | undefined): Promise<RefreshResponse> {
  return apiRequest(
    id === undefined
      ? '/conversations/refresh'
      : `/conversations/${encodeURIComponent(id)}/refresh`,
    { method: 'POST', schema: RefreshResponseSchema },
  );
}

/** How a refresh went. */
export function getRefresh(refreshId: string, signal?: AbortSignal): Promise<RefreshStatus> {
  return apiRequest(`/conversations/refresh/${encodeURIComponent(refreshId)}`, {
    schema: RefreshStatusSchema,
    signal,
  });
}

/** The offers the AI showed the conversation, by their numbers (stage 4, part 7). */
export function getShownOffers(id: string, signal?: AbortSignal): Promise<ShownOffersResponse> {
  return apiRequest(`/conversations/${encodeURIComponent(id)}/offers`, {
    schema: ShownOffersResponseSchema,
    signal,
  });
}

/** How many conversations have unread messages: the badge of «Диалоги» (stage 5, part 6c). */
export function getUnreadConversations(signal?: AbortSignal): Promise<UnreadConversations> {
  return apiRequest('/conversations/unread', { schema: UnreadConversationsSchema, signal });
}

/** The name a manager gives the customer; empty — none, the automatic one is shown again. */
export function setCustomerName(customerId: string, name: string): Promise<CustomerNameResponse> {
  return apiRequest(`/customers/${encodeURIComponent(customerId)}/name`, {
    method: 'PUT',
    body: { name },
    schema: CustomerNameResponseSchema,
  });
}

/**
 * «Удалить данные клиента» (stage 6, part 4): an administrator's, confirmed by the word the
 * dialog asked to type; cannot be undone.
 */
export function eraseCustomer(customerId: string): Promise<CustomerEraseResponse> {
  return apiRequest(`/customers/${encodeURIComponent(customerId)}/erase`, {
    method: 'POST',
    body: { confirm: CUSTOMER_ERASE_WORD },
    schema: CustomerEraseResponseSchema,
  });
}

/** Where the file of an attachment is served (the session cookie goes with it). */
export function attachmentUrl(id: string): string {
  return `/api/attachments/${encodeURIComponent(id)}`;
}
