import { type ConversationSummary, formatPhoneNumber, type MessageView } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Anchor,
  Avatar,
  Box,
  Button,
  Center,
  CloseButton,
  Group,
  Loader,
  Menu,
  Stack,
  Text,
} from '@mantine/core';
import {
  IconArrowLeft,
  IconBellPlus,
  IconCircleCheck,
  IconDots,
  IconListDetails,
  IconPencil,
  IconRefresh,
  IconTrash,
  IconUser,
  IconUserOff,
} from '@tabler/icons-react';
import { useDocumentVisibility } from '@mantine/hooks';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import type { ConversationAction } from '../api/conversations.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { formatTime } from '../format.js';
import { NotCustomerDialog, NotCustomerNotice } from '../customers/not-customer.js';
import { FollowUpDialog } from '../follow-ups/follow-up-dialog.js';
import { Responsible } from '../customers/responsible.js';
import { ConversationBadges } from './conversation-badges.js';
import { customerTitle } from './conversation-text.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { CustomerNameDialog } from './customer-name.js';
import { EraseCustomerDialog } from './erase-customer.js';
import { longDeferredReply, MessageItem } from './message-item.js';
import { MessageList } from './message-list.js';
import { RefreshStatus } from './refresh-button.js';
import { ReplyForm } from './reply-form.js';
import { ShownOffersDialog } from './shown-offers.js';
import {
  useConversation,
  useConversationAction,
  useConversationsRefresh,
  useMessages,
} from './use-conversations.js';

/**
 * The dialogs the menu «⋯» opens; `notCustomer` — «Не клиент» (stage 10, part 106); `followUp` — a
 * follow-up of the calendar, by its button beside «⋯» (part 107).
 */
type Dialog = 'shown' | 'name' | 'erase' | 'notCustomer' | 'followUp';

/**
 * The actions a manager may take on the conversation as it is now: taking it from the AI; giving
 * it back to the AI while a manager answers it; closing it while it is open. Stage 10, part 57: who
 * holds the customer is «Ответственный» (Responsible), apart from who answers.
 */
function actionsOf(conversation: ConversationSummary) {
  const actions: ConversationAction[] = [];
  if (conversation.mode !== 'human') actions.push('takeover');
  if (conversation.mode === 'human') actions.push('return-to-ai');
  if (conversation.status === 'open') actions.push('close');
  return actions;
}

/**
 * What the line under «Вернуть AI» says: the contact is marked «Не клиент» (stage 10, part 106),
 * the AI does not answer the customer (part 20), or whether it answers at once (part 14).
 */
function returnHintOf(
  conversation: ConversationSummary,
): 'notCustomer' | 'aiOff' | 'now' | 'later' {
  if ((conversation.notCustomer ?? null) !== null) return 'notCustomer';
  if (conversation.aiOff) return 'aiOff';
  return conversation.aiAnswersOnReturn ? 'now' : 'later';
}

/**
 * The messages, oldest at the top, read as in a messenger (MessageList); `onReply` — «Ответить» on
 * a message, while the contact takes replies.
 */
function Messages({
  conversationId,
  onReply,
}: {
  conversationId: string;
  onReply: ((message: MessageView) => void) | undefined;
}) {
  const { t } = useTranslation();
  const messages = useMessages(conversationId);
  if (messages.data === undefined && !messages.isError) {
    return (
      <Center py="md" style={{ flex: 1 }}>
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (messages.data === undefined) {
    return (
      <Stack align="flex-start" style={{ flex: 1 }} py="md">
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
 * A reply of the AI held back by the limit of messages to a contact in an hour for long (stage 10,
 * part 36): the manager is told it goes late, and what the customer's new message or their own
 * reply does to it. Read from the messages loaded (the query the list shares).
 */
function DeferredNotice({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation();
  const messages = useMessages(conversationId);
  const deferred = longDeferredReply(
    (messages.data?.pages ?? []).flatMap((page) => page.messages).reverse(),
  );
  if (deferred?.deferredUntil == null) return null;
  return (
    <Notice color="orange">
      {t('conversations.conversation.deferredNotice', {
        time: formatTime(deferred.deferredUntil),
      })}
    </Notice>
  );
}

/** A narrow line under the header: what needs attention, or what failed; it can be hidden. */
function Notice({
  color,
  children,
  onDismiss,
  role,
}: {
  color: string;
  children: ReactNode;
  onDismiss?: () => void;
  role?: 'alert';
}) {
  const { t } = useTranslation();
  return (
    <Alert color={color} role={role} py={6} px="sm" mb={6}>
      <Group justify="space-between" wrap="nowrap" gap="xs" align="flex-start">
        <Text size="sm">{children}</Text>
        {onDismiss !== undefined && (
          <CloseButton
            size="sm"
            aria-label={t('conversations.conversation.dismiss')}
            onClick={onDismiss}
          />
        )}
      </Group>
    </Alert>
  );
}

/**
 * One conversation (stage 9, part 2): a column as high as the place it is given — the header, the
 * messages (the only part that scrolls) and the reply, always at the bottom. The header: back to
 * the list, the customer (their name opens the card of the customer), the marks, the main actions
 * — take it, give it back to the AI — and the menu «⋯»: closing it, the offers the AI showed, the
 * name the managers give the customer, «Обновить» (stage 3, part 4c), «Удалить данные клиента» for
 * an administrator. Opening it marks it read, and so does every new message of the customer while
 * it is open in a tab in front. It keeps itself up to date (realtime/). The page of a conversation
 * and the card of a deal (stage 8, part 6) show this same component; `compact` — the card, which
 * names the customer itself: no back link, no name.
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
  const refresh = useConversationsRefresh(id);
  const visibility = useDocumentVisibility();
  /** The message the reply quotes, chosen with «Ответить» — in this conversation only. */
  const [quote, setQuote] = useState<{ conversationId: string; message: MessageView }>();
  const [dialog, setDialog] = useState<Dialog>();
  /** The attention line hidden by the manager, until it changes. */
  const [hidden, setHidden] = useState<string | null>(null);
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
  const actions = actionsOf(current);
  // The customer's data was erased (stage 6, part 4): nothing of them is left to show or edit.
  const erased = current.customer.erasedAt !== null;
  const admin = me.data?.role === 'admin';
  const phoneLine =
    phone !== null && title !== formatPhoneNumber(phone) ? formatPhoneNumber(phone) : null;
  const channelName =
    whatsappName !== null && whatsappName !== title
      ? t('conversations.customer.whatsappName', { name: whatsappName })
      : null;
  const attentionKey =
    current.attention === null ? null : `${current.attention}:${current.attentionAt ?? ''}`;
  // «Не клиент» (stage 10, part 106): the kind; null — a customer.
  const notCustomer = current.notCustomer ?? null;

  const menu = (
    <Menu position="bottom-end" width={240}>
      <Menu.Target>
        <ActionIcon variant="default" size={36} aria-label={t('ui.more')}>
          <IconDots size={18} aria-hidden />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item
          leftSection={<IconListDetails size={16} aria-hidden />}
          onClick={() => setDialog('shown')}
        >
          {t('conversations.shown.open')}
        </Menu.Item>
        {!erased && (
          <Menu.Item
            component={Link}
            to={{ search: `?customer=${current.customer.id}` }}
            leftSection={<IconUser size={16} aria-hidden />}
          >
            {t('conversations.customer.card')}
          </Menu.Item>
        )}
        {!erased && (
          <Menu.Item
            leftSection={<IconPencil size={16} aria-hidden />}
            onClick={() => setDialog('name')}
          >
            {t('conversations.customer.name.edit')}
          </Menu.Item>
        )}
        {!erased && notCustomer === null && (
          <Menu.Item
            leftSection={<IconUserOff size={16} aria-hidden />}
            onClick={() => setDialog('notCustomer')}
          >
            {t('notCustomer.open')}
          </Menu.Item>
        )}
        {actions.includes('close') && (
          <Menu.Item
            leftSection={<IconCircleCheck size={16} aria-hidden />}
            onClick={() => action.mutate('close')}
          >
            {t('conversations.conversation.actions.close')}
          </Menu.Item>
        )}
        {current.listed && (
          <Menu.Item
            leftSection={<IconRefresh size={16} aria-hidden />}
            onClick={refresh.start}
            disabled={refresh.running}
            aria-label={t('conversations.refresh.one')}
          >
            {t('conversations.refresh.button')}
          </Menu.Item>
        )}
        {!erased && admin && (
          <>
            <Menu.Divider />
            <Menu.Item
              color="red"
              leftSection={<IconTrash size={16} aria-hidden />}
              onClick={() => setDialog('erase')}
            >
              {t('conversations.customer.erase.open')}
            </Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );

  return (
    <Box
      data-conversation
      style={{ flex: 1, minHeight: 0, height: '100%', display: 'flex', flexDirection: 'column' }}
    >
      <Group
        justify="space-between"
        align="center"
        wrap="wrap"
        gap="sm"
        pb="xs"
        style={{ flex: '0 0 auto', borderBottom: '1px solid var(--mantine-color-default-border)' }}
      >
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: '1 1 260px' }}>
          {!compact && (
            <ActionIcon
              component={Link}
              to="/conversations"
              variant="subtle"
              size={32}
              aria-label={t('conversations.conversation.back')}
            >
              <IconArrowLeft size={18} aria-hidden />
            </ActionIcon>
          )}
          {!compact && (
            <Avatar
              src={avatarUrl}
              alt={t('conversations.customer.avatar')}
              size={36}
              radius="xl"
            />
          )}
          <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
            {!compact &&
              (erased ? (
                <Text fw={600} size="lg" lh={1.2} truncate component="h2" m={0}>
                  {title}
                </Text>
              ) : (
                <Anchor
                  component={Link}
                  to={{ search: `?customer=${current.customer.id}` }}
                  c="inherit"
                  fw={600}
                  size="lg"
                  lh={1.2}
                  truncate
                >
                  <Text component="h2" inherit m={0} truncate>
                    {title}
                  </Text>
                </Anchor>
              ))}
            <Group gap={6} wrap="wrap">
              {!compact && phoneLine !== null && (
                <Text size="xs" c="dimmed">
                  {phoneLine}
                </Text>
              )}
              {!compact && channelName !== null && (
                <Text size="xs" c="dimmed">
                  {channelName}
                </Text>
              )}
              <ConversationBadges conversation={current} />
              {/* The customer writes to the other number too (stage 10, part 54). */}
              {current.otherNumber !== null && (
                <Anchor
                  component={Link}
                  to={`/conversations/${current.otherNumber.conversationId}`}
                  size="xs"
                >
                  {t('conversations.otherNumber', { name: current.otherNumber.name })}
                </Anchor>
              )}
            </Group>
          </Stack>
        </Group>
        <Group
          gap="xs"
          wrap="wrap"
          justify="flex-end"
          ml="auto"
          style={{ flexShrink: 0, maxWidth: '100%' }}
        >
          {actions
            .filter((name) => name !== 'close')
            .map((name) => (
              <Button
                key={name}
                variant={name === 'takeover' ? 'filled' : 'default'}
                loading={action.isPending && action.variables === name}
                disabled={name === 'return-to-ai' && (current.aiOff || notCustomer !== null)}
                onClick={() => action.mutate(name)}
              >
                {t(`conversations.conversation.actions.${name}`)}
              </Button>
            ))}
          {/*
            Beside «⋯» (stage 10, part 103): the bot's questions need no answer; the conversation
            needs none — «Закрыть диалог» of the menu, the customer's next message opens it again.
          */}
          {current.aiQuestion === true && (
            <Button
              variant="default"
              loading={action.isPending && action.variables === 'dismiss-questions'}
              onClick={() => action.mutate('dismiss-questions')}
            >
              {t('conversations.conversation.actions.dismiss-questions')}
            </Button>
          )}
          {actions.includes('close') && (
            <Button
              variant="default"
              loading={action.isPending && action.variables === 'close'}
              onClick={() => action.mutate('close')}
            >
              {t('conversations.conversation.noAnswer')}
            </Button>
          )}
          {/* Stage 10, part 107: a follow-up of the calendar — the day a manager writes. */}
          {!erased && notCustomer === null && (
            <Button
              variant="default"
              leftSection={<IconBellPlus size={16} aria-hidden />}
              onClick={() => setDialog('followUp')}
            >
              {t('followUps.mark')}
            </Button>
          )}
          {menu}
        </Group>
      </Group>
      <Box pt={6} style={{ flex: '0 0 auto' }}>
        {!erased && (
          <Box mb={6}>
            <Responsible
              customerId={current.customer.id}
              holder={current.assignedManager}
              compact={compact}
            />
          </Box>
        )}
        {/* The card beside or around the chat says it itself: the page of the chat alone. */}
        {!erased && !compact && notCustomer !== null && (
          <Box mb={6}>
            <NotCustomerNotice customerId={current.customer.id} kind={notCustomer} />
          </Box>
        )}
        {actions.includes('return-to-ai') && (
          <Text size="xs" c="dimmed" ta="right" mb={6}>
            {t(`conversations.conversation.returnHint.${returnHintOf(current)}`)}
          </Text>
        )}
        {action.error && action.variables !== 'read' && (
          <Notice color="red" role="alert" onDismiss={() => action.reset()}>
            {conversationsErrorMessage(action.error, t)}
          </Notice>
        )}
        {attentionKey !== null && hidden !== attentionKey && current.attention !== null && (
          <Notice color="orange" onDismiss={() => setHidden(attentionKey)}>
            {t(`conversations.conversation.attentionText.${current.attention}`)}
          </Notice>
        )}
        {!erased && <DeferredNotice conversationId={current.id} />}
        <Group justify="flex-end" gap="xs">
          <RefreshStatus refresh={refresh} />
        </Group>
      </Box>
      {erased ? (
        <Alert color="gray">{t('conversations.customer.erase.done')}</Alert>
      ) : (
        <>
          <Messages conversationId={current.id} onReply={current.listed ? setReplyTo : undefined} />
          <ReplyForm
            conversationId={current.id}
            blocked={current.listed ? undefined : t('conversations.reply.notListed')}
            replyTo={current.listed ? replyTo : undefined}
            onCancelReply={() => setReplyTo(undefined)}
          />
        </>
      )}
      <ShownOffersDialog
        opened={dialog === 'shown'}
        onClose={() => setDialog(undefined)}
        conversationId={current.id}
      />
      {dialog === 'name' && (
        <CustomerNameDialog
          opened
          onClose={() => setDialog(undefined)}
          conversationId={current.id}
          customer={current.customer}
        />
      )}
      {dialog === 'erase' && (
        <EraseCustomerDialog
          opened
          onClose={() => setDialog(undefined)}
          conversationId={current.id}
          customerId={current.customer.id}
        />
      )}
      {dialog === 'notCustomer' && (
        <NotCustomerDialog customerId={current.customer.id} onClose={() => setDialog(undefined)} />
      )}
      {dialog === 'followUp' && (
        <FollowUpDialog
          customer={{ id: current.customer.id, title }}
          onClose={() => setDialog(undefined)}
        />
      )}
    </Box>
  );
}
