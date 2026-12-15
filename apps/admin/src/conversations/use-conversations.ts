import type { ConversationFilter } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  actOnConversation,
  type ConversationAction,
  type ConversationsNarrowing,
  editMessage,
  eraseCustomer,
  getConversation,
  getConversationNumbers,
  getRefresh,
  getShownOffers,
  getUnreadConversations,
  listConversations,
  listMessages,
  sendReply,
  setCustomerName,
  startRefresh,
} from '../api/conversations.js';
import { customerCardKey, todayKey } from '../deals/deals-keys.js';

/**
 * Cache keys of the «Диалоги» section: the lists (by filter), one conversation, its messages. The
 * live updates (realtime/) refresh them by these keys.
 */
export const CONVERSATIONS_KEY = ['conversations'] as const;
export const conversationListsKey = () => [...CONVERSATIONS_KEY, 'list'] as const;
export const conversationKey = (id: string) => [...CONVERSATIONS_KEY, 'one', id] as const;
export const messagesKey = (id: string) => [...CONVERSATIONS_KEY, 'messages', id] as const;
/**
 * The count of the unread conversations (the badge of the menu, stage 5, part 6c): under the lists,
 * so whatever reads them again — a change of a conversation (realtime/), an action, a refresh, a
 * gap in the updates — reads it too. Nothing asks for it on a timer.
 */
export const unreadKey = () => [...conversationListsKey(), 'unread'] as const;
/** How a refresh went: not under CONVERSATIONS_KEY, so the end of one does not ask it again. */
export const refreshKey = (refreshId: string) => ['conversation-refresh', refreshId] as const;

/** While a refresh runs, the panel asks how it goes this often. */
export const REFRESH_POLL_MS = 1_500;

/** A list of conversations, page by page, newest first. */
export function useConversations(filter: ConversationFilter, narrow: ConversationsNarrowing = {}) {
  return useInfiniteQuery({
    queryKey: [
      ...conversationListsKey(),
      filter,
      narrow.q ?? '',
      narrow.channel ?? '',
      narrow.account ?? '',
    ],
    queryFn: ({ pageParam, signal }) => listConversations(filter, pageParam, signal, narrow),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** One conversation; none asked for without an id (a deal without a conversation, part 46). */
export function useConversation(id: string | null) {
  return useQuery({
    queryKey: conversationKey(id ?? ''),
    queryFn: ({ signal }) => getConversation(id ?? '', signal),
    enabled: id !== null,
  });
}

/** The messages of a conversation, page by page, newest first. */
export function useMessages(id: string) {
  return useInfiniteQuery({
    queryKey: messagesKey(id),
    queryFn: ({ pageParam, signal }) => listMessages(id, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/**
 * The offers the AI showed the conversation (stage 4, part 7): read each time the list is opened,
 * since the AI may show more at any moment.
 */
export function useShownOffers(id: string) {
  return useQuery({
    queryKey: [...CONVERSATIONS_KEY, 'offers', id],
    queryFn: ({ signal }) => getShownOffers(id, signal),
    staleTime: 0,
  });
}

/**
 * How many conversations have unread messages; 0 until known, after a failure, and while `enabled`
 * is false (no manager who may use the panel: nothing is asked).
 */
export function useUnreadConversations(enabled: boolean): number {
  const unread = useQuery({
    queryKey: unreadKey(),
    queryFn: ({ signal }) => getUnreadConversations(signal),
    enabled,
  });
  return enabled ? (unread.data?.conversations ?? 0) : 0;
}

/**
 * The name a manager gives the customer of the conversation (stage 5, part 6c); empty — none. The
 * conversation and the lists load again with it.
 */
export function useCustomerName(conversationId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, name }: { customerId: string; name: string }) =>
      setCustomerName(customerId, name),
    onSuccess: (_saved, { customerId }) => {
      if (conversationId !== undefined) {
        void client.invalidateQueries({ queryKey: conversationKey(conversationId) });
      }
      void client.invalidateQueries({ queryKey: conversationListsKey() });
      void client.invalidateQueries({ queryKey: customerCardKey(customerId) });
    },
  });
}

/** «Удалить данные клиента» (stage 6, part 4): then the conversation shows the customer erased. */
export function useEraseCustomer(conversationId: string) {
  const refresh = useRefresh(conversationId);
  return useMutation({
    mutationFn: (customerId: string) => eraseCustomer(customerId),
    onSuccess: refresh,
  });
}

/** After a reply or an action: the conversation, its messages and the lists load again. */
function useRefresh(id: string) {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: conversationKey(id) });
    void client.invalidateQueries({ queryKey: messagesKey(id) });
    void client.invalidateQueries({ queryKey: conversationListsKey() });
  };
}

export function useReply(id: string) {
  const refresh = useRefresh(id);
  return useMutation({
    mutationFn: ({ text, replyToId }: { text: string; replyToId?: string }) =>
      sendReply(id, text, replyToId),
    onSuccess: refresh,
  });
}

/** A manager's edit of their own message: the messages load again once WhatsApp took it. */
export function useEditMessage(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, text }: { messageId: string; text: string }) =>
      editMessage(id, messageId, text),
    onSuccess: () => void client.invalidateQueries({ queryKey: messagesKey(id) }),
  });
}

/**
 * An action answers with the conversation as it is now: it is kept as is, and the lists load
 * again; the messages too, unless the action was only reading it (taking a conversation cancels the
 * AI's replies not sent yet).
 */
export function useConversationAction(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: ConversationAction) => actOnConversation(id, action),
    onSuccess: (conversation, action) => {
      client.setQueryData(conversationKey(id), conversation);
      void client.invalidateQueries({ queryKey: conversationListsKey() });
      if (action !== 'read') void client.invalidateQueries({ queryKey: messagesKey(id) });
      // The queue at once, not at the pace of the live updates (stage 10, part 103).
      if (action === 'close' || action === 'dismiss-questions') {
        void client.invalidateQueries({ queryKey: todayKey() });
      }
    },
  });
}

/**
 * «Обновить» (stage 3, part 4c): of one conversation (`id`), or of all of them. `start` puts the
 * refresh in the background; while it runs, how it goes is asked every REFRESH_POLL_MS; once it
 * is done, everything of the section loads again (what the live updates did not bring already).
 * The refresh is this tab's: another conversation opened starts afresh.
 */
export function useConversationsRefresh(id: string | undefined) {
  const client = useQueryClient();
  const [refreshId, setRefreshId] = useState<{ of: string | undefined; id: string }>();
  const current = refreshId !== undefined && refreshId.of === id ? refreshId.id : undefined;
  const start = useMutation({
    mutationFn: () => startRefresh(id),
    onSuccess: (response) => setRefreshId({ of: id, id: response.refreshId }),
  });
  const status = useQuery({
    queryKey: refreshKey(current ?? ''),
    queryFn: ({ signal }) => getRefresh(current!, signal),
    enabled: current !== undefined,
    refetchInterval: (query) => (query.state.data?.state === 'running' ? REFRESH_POLL_MS : false),
  });
  const state = current === undefined ? undefined : status.data?.state;
  useEffect(() => {
    if (state === 'done') void client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  }, [state, client]);
  return {
    start: () => start.mutate(),
    running:
      start.isPending ||
      (current !== undefined && !status.isError && (state === undefined || state === 'running')),
    result: state === 'done' ? (status.data?.result ?? null) : null,
    failed: state === 'failed' || (current !== undefined && status.isError),
    error: start.error,
  };
}

/** The numbers of WhatsApp with their names (stage 10, part 54); they change seldom. */
export function useConversationNumbers() {
  return useQuery({
    queryKey: ['conversation-numbers'],
    queryFn: ({ signal }) => getConversationNumbers(signal),
    staleTime: 5 * 60_000,
  });
}
