import {
  CONVERSATION_FILTERS,
  type ConversationFilter,
  type ConversationSummary,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Avatar,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle, previewText } from '../conversations/conversation-text.js';
import { RefreshButton } from '../conversations/refresh-button.js';
import { useConversations } from '../conversations/use-conversations.js';
import { formatDateTime } from '../format.js';
import { useNotificationPermission } from '../realtime/notifications.js';

const isFilter = (value: string | null): value is ConversationFilter =>
  CONVERSATION_FILTERS.some((filter) => filter === value);

/** The badges of a conversation in the list: what a manager must see before opening it. */
export function ConversationBadges({ conversation }: { conversation: ConversationSummary }) {
  const { t } = useTranslation();
  return (
    <Group gap={6}>
      <Badge variant="outline" color={conversation.channel === 'instagram' ? 'pink' : 'green'}>
        {t(`conversations.channels.${conversation.channel}`)}
      </Badge>
      <Badge variant="light" color={conversation.mode === 'ai' ? 'violet' : 'blue'}>
        {t(`conversations.modes.${conversation.mode}`)}
      </Badge>
      {conversation.status === 'closed' && (
        <Badge variant="light" color="gray">
          {t('conversations.statuses.closed')}
        </Badge>
      )}
      {conversation.attention !== null && (
        <Badge variant="light" color="orange">
          {t(`conversations.attention.${conversation.attention}`)}
        </Badge>
      )}
      {conversation.assignedManager !== null && (
        <Badge variant="outline" color="gray">
          {t('conversations.assigned', { name: conversation.assignedManager.name })}
        </Badge>
      )}
      {!conversation.listed && (
        <Badge variant="outline" color="red">
          {t('conversations.notListed')}
        </Badge>
      )}
    </Group>
  );
}

function ConversationRow({ conversation }: { conversation: ConversationSummary }) {
  const { t } = useTranslation();
  const title = customerTitle(conversation.customer, t);
  const { phone } = conversation.customer;
  return (
    <Paper withBorder p="sm">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Avatar
          src={conversation.customer.avatarUrl}
          alt={t('conversations.customer.avatar')}
          radius="xl"
        />
        <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
          <Group gap="xs">
            <Anchor component={Link} to={`/conversations/${conversation.id}`} fw={600}>
              {title}
            </Anchor>
            {phone !== null && title !== formatPhoneNumber(phone) && (
              <Text size="sm" c="dimmed">
                {formatPhoneNumber(phone)}
              </Text>
            )}
          </Group>
          <Text size="sm" lineClamp={1}>
            {previewText(conversation.lastMessage, t)}
          </Text>
          <ConversationBadges conversation={conversation} />
        </Stack>
        <Stack gap={4} align="flex-end">
          <Text size="xs" c="dimmed">
            {formatDateTime(conversation.lastMessageAt)}
          </Text>
          {conversation.unreadCount > 0 && (
            <Badge
              color="red"
              circle
              aria-label={t('conversations.unread', { count: conversation.unreadCount })}
            >
              {conversation.unreadCount}
            </Badge>
          )}
        </Stack>
      </Group>
    </Paper>
  );
}

/** The way to switch on the notifications of the browser: a browser asks only after a click. */
function NotificationsButton() {
  const { t } = useTranslation();
  const { state, request } = useNotificationPermission();
  if (state === 'unsupported') return null;
  if (state === 'granted') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.notifications.granted')}
      </Text>
    );
  }
  if (state === 'denied') {
    return (
      <Text size="sm" c="dimmed">
        {t('conversations.notifications.denied')}
      </Text>
    );
  }
  return (
    <Button variant="default" onClick={request}>
      {t('conversations.notifications.enable')}
    </Button>
  );
}

/**
 * The «Диалоги» section (spec, section 9; stage 3, part 6): the conversations of the WhatsApp
 * allow-list, newest first by their latest message, in four lists — open, mine, waiting for a
 * manager, closed. The list keeps itself up to date (the live updates, realtime/); «Обновить»
 * reads all of them again (stage 3, part 4c). Every signed-in manager; loaded on first visit
 * (app.tsx).
 */
export function ConversationsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const asked = params.get('filter');
  const filter: ConversationFilter = isFilter(asked) ? asked : 'open';
  const list = useConversations(filter);

  let content: ReactNode;
  if (list.data === undefined && !list.isError) {
    content = (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (list.data === undefined) {
    content = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(list.error, t)}
        </Alert>
        <Button onClick={() => void list.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const conversations = list.data.pages.flatMap((page) => page.conversations);
    content =
      conversations.length === 0 ? (
        <Text c="dimmed">{t(`conversations.empty.${filter}`)}</Text>
      ) : (
        <Stack gap="xs">
          {conversations.map((conversation) => (
            <ConversationRow key={conversation.id} conversation={conversation} />
          ))}
          {list.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(list.error, t)}
            </Alert>
          )}
          {list.hasNextPage && (
            <Group>
              <Button
                variant="default"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {t('conversations.more')}
              </Button>
            </Group>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Group justify="space-between" align="flex-start">
        <Stack gap={4}>
          <Title order={2}>{t('conversations.title')}</Title>
          <Text c="dimmed">{t('conversations.intro')}</Text>
        </Stack>
        <Group align="flex-start">
          <NotificationsButton />
          <RefreshButton />
        </Group>
      </Group>
      <SegmentedControl
        aria-label={t('conversations.filter')}
        value={filter}
        onChange={(value) => setParams(value === 'open' ? {} : { filter: value })}
        data={CONVERSATION_FILTERS.map((value) => ({
          value,
          label: t(`conversations.filters.${value}`),
        }))}
      />
      {content}
    </Stack>
  );
}
