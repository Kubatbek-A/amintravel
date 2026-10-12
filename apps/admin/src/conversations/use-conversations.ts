import type { ConversationFilter } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actOnConversation,
  type ConversationAction,
  editMessage,
  getConversation,
  listConversations,
  listMessages,
  sendReply,
} from '../api/conversations.js';

/**
 * Cache keys of the «Диалоги» section: the lists (by filter), one conversation, its messages. The
 * live updates (realtime/) refresh them by these keys.
 */
export const CONVERSATIONS_KEY = ['conversations'] as const;
export const conversationListsKey = () => [...CONVERSATIONS_KEY, 'list'] as const;
export const conversationKey = (id: string) => [...CONVERSATIONS_KEY, 'one', id] as const;
export const messagesKey = (id: string) => [...CONVERSATIONS_KEY, 'messages', id] as const;

/** A list of conversations, page by page, newest first. */
export function useConversations(filter: ConversationFilter) {
  return useInfiniteQuery({
    queryKey: [...conversationListsKey(), filter],
    queryFn: ({ pageParam, signal }) => listConversations(filter, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

export function useConversation(id: string) {
  return useQuery({
    queryKey: conversationKey(id),
    queryFn: ({ signal }) => getConversation(id, signal),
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
    },
  });
}
