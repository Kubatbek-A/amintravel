import { type ConversationSummary, formatPhoneNumber, type MessageView } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Avatar,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useDocumentVisibility } from '@mantine/hooks';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import type { ConversationAction } from '../api/conversations.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { ConversationBadges } from './conversation-badges.js';
import { customerTitle } from './conversation-text.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { CustomerNameEditor } from './customer-name.js';
import { EraseCustomerButton } from './erase-customer.js';
import { MessageItem } from './message-item.js';
import { MessageList } from './message-list.js';
import { RefreshButton } from './refresh-button.js';
import { ReplyForm } from './reply-form.js';
import { ShownOffersButton } from './shown-offers.js';
import { useConversation, useConversationAction, useMessages } from './use-conversations.js';

/** The box of the messages beside a deal: the card around it scrolls too. */
const COMPACT_LOG_HEIGHT = '50dvh';

/**
 * The actions a manager may take on the conversation as it is now: taking it, unless it is already
 * theirs; giving it back to the AI while a manager answers it; closing it while it is open.
 */
function actionsOf(conversation: ConversationSummary, managerId: string | undefined) {
  const actions: ConversationAction[] = [];
  const theirs = conversation.mode === 'human' && conversation.assignedManager?.id === managerId;
  if (!theirs) actions.push('takeover');
  if (conversation.mode === 'human') actions.push('return-to-ai');
  if (conversation.status === 'open') actions.push('close');
  return actions;
}

/**
 * The messages, oldest at the top, read as in a messenger (MessageList); `onReply` — «Ответить» on
 * a message, while the contact takes replies.
 */
function Messages({
  conversationId,
  onReply,
  maxHeight,
}: {
  conversationId: string;
  onReply: ((message: MessageView) => void) | undefined;
  maxHeight: string | undefined;
}) {
  const { t } = useTranslation();
  const messages = useMessages(conversationId);
  if (messages.data === undefined && !messages.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (messages.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(messages.error, t)}
        </Alert>
        <Button onClick={() => void messages.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  // The pages come newest first; the conversation reads from the top down.
  const ordered = messages.data.pages.flatMap((page) => page.messages).reverse();
  return (
    <MessageList
      messages={ordered}
      hasEarlier={messages.hasNextPage}
      loadingEarlier={messages.isFetchingNextPage}
      onEarlier={() => void messages.fetchNextPage()}
      maxHeight={maxHeight}
      notice={
        messages.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(messages.error, t)}
          </Alert>
        )
      }
      renderMessage={(message) => (
        <MessageItem
          key={message.id}
          conversationId={conversationId}
          message={message}
          onReply={onReply}
        />
      )}
    />
  );
}

/**
 * One conversation: who the customer is, who answers (the AI or a manager), its marks, the messages
 * page by page, the actions — take it, give it back to the AI, close it — and the reply; «Обновить»
 * reads it again (stage 3, part 4c); «Предложения клиенту» — what the AI showed the customer, with
 * the card of each tour (stage 4, part 7). Opening it marks it read, and so does every new message
 * of the customer while it is open in a tab in front. It keeps itself up to date (realtime/). The
 * page of a conversation and the card of a deal (stage 8, part 6) show this same component;
 * `compact` — the card, which names the customer itself: no header, a smaller box of messages.
 */
export function ConversationThread({
  conversationId: id,
  compact = false,
}: {
  conversationId: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const conversation = useConversation(id);
  const action = useConversationAction(id);
  const visibility = useDocumentVisibility();
  /** The message the reply quotes, chosen with «Ответить» — in this conversation only. */
  const [quote, setQuote] = useState<{ conversationId: string; message: MessageView }>();
  const replyTo = quote?.conversationId === id ? quote.message : undefined;
  const setReplyTo = (message: MessageView | undefined) =>
    setQuote(message === undefined ? undefined : { conversationId: id, message });
  const unread = conversation.data?.unreadCount ?? 0;
  const { mutate: markRead, isPending: marking } = action;
  // A read that failed is not tried again at once, or it would be tried for ever.
  const readFailed = action.isError && action.variables === 'read';

  useEffect(() => {
    if (unread > 0 && !marking && !readFailed && visibility === 'visible') markRead('read');
  }, [unread, marking, readFailed, visibility, markRead]);

  if (conversation.data === undefined && !conversation.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (conversation.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {isApiRequestError(conversation.error, 'NOT_FOUND')
            ? t('conversations.conversation.notFound')
            : errorMessage(conversation.error, t)}
        </Alert>
        <Button onClick={() => void conversation.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }

  const current = conversation.data;
  const title = customerTitle(current.customer, t);
  const { phone, whatsappName, avatarUrl } = current.customer;
  const actions = actionsOf(current, me.data?.id);
  // The customer's data was erased (stage 6, part 4): nothing of them is left to show or edit.
  const erased = current.customer.erasedAt !== null;
  return (
    <Stack>
      <Group justify="space-between" align="flex-start">
        {compact ? (
          <ConversationBadges conversation={current} />
        ) : (
          <Group align="flex-start" wrap="nowrap">
            <Avatar
              src={avatarUrl}
              alt={t('conversations.customer.avatar')}
              size="lg"
              radius="xl"
            />
            <Stack gap={4}>
              <Title order={2}>{title}</Title>
              {phone !== null && title !== formatPhoneNumber(phone) && (
                <Text c="dimmed">{formatPhoneNumber(phone)}</Text>
              )}
              {whatsappName !== null && whatsappName !== title && (
                <Text size="sm" c="dimmed">
                  {t('conversations.customer.whatsappName', { name: whatsappName })}
                </Text>
              )}
              <ConversationBadges conversation={current} />
              {!erased && (
                <CustomerNameEditor conversationId={current.id} customer={current.customer} />
              )}
              {!erased && (
                <Anchor component={Link} to={`/customers/${current.customer.id}`} size="sm">
                  {t('conversations.customer.card')}
                </Anchor>
              )}
              {!erased && me.data?.role === 'admin' && (
                <EraseCustomerButton conversationId={current.id} customerId={current.customer.id} />
              )}
            </Stack>
          </Group>
        )}
        <Group gap="xs" align="flex-start">
          <ShownOffersButton conversationId={current.id} />
          {current.listed && <RefreshButton conversationId={current.id} />}
          {actions.map((name) => (
            <Button
              key={name}
              variant={name === 'takeover' ? 'filled' : 'default'}
              loading={action.isPending && action.variables === name}
              onClick={() => action.mutate(name)}
            >
              {t(`conversations.conversation.actions.${name}`)}
            </Button>
          ))}
        </Group>
      </Group>
      {action.error && action.variables !== 'read' && (
        <Alert color="red" role="alert">
          {conversationsErrorMessage(action.error, t)}
        </Alert>
      )}
      {current.attention !== null && (
        <Alert color="orange">
          {t(`conversations.conversation.attentionText.${current.attention}`)}
        </Alert>
      )}
      {erased ? (
        <Alert color="gray">{t('conversations.customer.erase.done')}</Alert>
      ) : (
        <>
          <Messages
            conversationId={current.id}
            onReply={current.listed ? setReplyTo : undefined}
            maxHeight={compact ? COMPACT_LOG_HEIGHT : undefined}
          />
          <ReplyForm
            conversationId={current.id}
            blocked={current.listed ? undefined : t('conversations.reply.notListed')}
            replyTo={current.listed ? replyTo : undefined}
            onCancelReply={() => setReplyTo(undefined)}
          />
        </>
      )}
    </Stack>
  );
}
