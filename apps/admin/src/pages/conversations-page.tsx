import {
  CONVERSATION_CHANNELS,
  CONVERSATION_FILTERS,
  type ConversationChannel,
  type ConversationFilter,
  type ConversationSummary,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Avatar,
  Badge,
  Box,
  Button,
  Group,
  NativeSelect,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconBrandInstagram, IconBrandWhatsapp, IconSearch } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { ConversationBadges } from '../conversations/conversation-badges.js';
import { customerTitle, previewText } from '../conversations/conversation-text.js';
import { RefreshButton } from '../conversations/refresh-button.js';
import { useConversations } from '../conversations/use-conversations.js';
import { formatDateTime } from '../format.js';
import { useNotificationPermission } from '../realtime/notifications.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

const isFilter = (value: string | null): value is ConversationFilter =>
  CONVERSATION_FILTERS.some((filter) => filter === value);
const channelOf = (value: string | null): ConversationChannel | undefined =>
  CONVERSATION_CHANNELS.find((channel) => channel === value);

/** Where a click belongs to a control inside the row, not to the row. */
const INTERACTIVE = 'a, button, input, select, textarea, label';

/** The avatar of the customer with the mark of the channel in its corner. */
function ChannelAvatar({ conversation }: { conversation: ConversationSummary }) {
  const { t } = useTranslation();
  const Icon = conversation.channel === 'instagram' ? IconBrandInstagram : IconBrandWhatsapp;
  return (
    <Box pos="relative" style={{ flexShrink: 0 }}>
      <Avatar
        src={conversation.customer.avatarUrl}
        alt={t('conversations.customer.avatar')}
        radius="xl"
        size={40}
      />
      <ThemeIcon
        size={18}
        radius="xl"
        color={conversation.channel === 'instagram' ? 'pink' : 'green'}
        pos="absolute"
        bottom={-2}
        right={-2}
        style={{ border: '2px solid var(--mantine-color-body)' }}
        aria-label={t(`conversations.channels.${conversation.channel}`)}
        role="img"
      >
        <Icon size={11} aria-hidden />
      </ThemeIcon>
    </Box>
  );
}

/**
 * A conversation of the list: a click anywhere on it opens it (the name is the link for the
 * keyboard); unread — in bold, with their count.
 */
function ConversationRow({ conversation }: { conversation: ConversationSummary }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const title = customerTitle(conversation.customer, t);
  const { phone } = conversation.customer;
  const href = `/conversations/${conversation.id}`;
  const unread = conversation.unreadCount > 0;
  return (
    <Paper
      radius={0}
      px="sm"
      py={10}
      data-row-link
      onClick={(event) => {
        if ((event.target as HTMLElement).closest(INTERACTIVE) !== null) return;
        if (event.ctrlKey || event.metaKey) window.open(href, '_blank', 'noopener');
        else void navigate(href);
      }}
      style={{ cursor: 'pointer', borderBottom: '1px solid var(--mantine-color-default-border)' }}
    >
      <Group align="flex-start" wrap="nowrap" gap="sm">
        <ChannelAvatar conversation={conversation} />
        <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
          <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
            <Anchor
              component={Link}
              to={href}
              fw={unread ? 700 : 600}
              c="inherit"
              truncate
              style={{ minWidth: 0 }}
            >
              {title}
            </Anchor>
            {phone !== null && title !== formatPhoneNumber(phone) && (
              <Text size="sm" c="dimmed" style={{ flexShrink: 0 }}>
                {formatPhoneNumber(phone)}
              </Text>
            )}
          </Group>
          <Text
            size="sm"
            lineClamp={1}
            fw={unread ? 600 : undefined}
            c={unread ? undefined : 'dimmed'}
          >
            {previewText(conversation.lastMessage, t)}
          </Text>
          <ConversationBadges conversation={conversation} hideChannel />
        </Stack>
        <Stack gap={6} align="flex-end" style={{ flexShrink: 0 }}>
          <Text size="xs" c={unread ? 'blue' : 'dimmed'} fw={unread ? 600 : undefined}>
            {formatDateTime(conversation.lastMessageAt)}
          </Text>
          {unread && (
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
 * The «Диалоги» section (spec, section 9; stage 3, part 6): the conversations, newest first by their
 * latest message, in four lists — open, mine, waiting for a manager, closed —, found by a part of a
 * name or a number (`?q=`, 300 ms after the typing stops) and of one channel (`?channel=`; stage 9,
 * part 2). The list keeps itself up to date (the live updates, realtime/); «Обновить» reads all of
 * them again (stage 3, part 4c). Every signed-in manager; loaded on first visit (app.tsx).
 */
export function ConversationsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const asked = params.get('filter');
  const filter: ConversationFilter = isFilter(asked) ? asked : 'open';
  const channel = channelOf(params.get('channel'));
  const q = (params.get('q') ?? '').trim();
  const [typed, setTyped] = useState(params.get('q') ?? '');
  // The address changed by itself (the menu, «Назад»): the field shows its search.
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    setSeen(q);
    if (q !== typed.trim()) setTyped(q);
  }
  const [debounced] = useDebouncedValue(typed, 300);
  const list = useConversations(filter, { q: q === '' ? undefined : q, channel });

  const write = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    const value = debounced.trim();
    if (value === q) return;
    write((next) => {
      if (value === '') next.delete('q');
      else next.set('q', value);
    });
    // Only the typing writes the address; the address does not depend on itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const narrowed = q !== '' || channel !== undefined;
  const conversations = list.data?.pages.flatMap((page) => page.conversations) ?? [];
  const reset = () => {
    setTyped('');
    write((next) => {
      next.delete('q');
      next.delete('channel');
    });
  };

  return (
    <Page
      title={t('conversations.title')}
      description={t('conversations.intro')}
      actions={
        <>
          <NotificationsButton />
          <RefreshButton />
        </>
      }
    >
      <Group gap="sm" wrap="wrap" align="flex-end">
        <TextInput
          aria-label={t('conversations.search')}
          placeholder={t('conversations.searchPlaceholder')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
          style={{ flex: '1 1 240px' }}
        />
        <NativeSelect
          aria-label={t('conversations.channel')}
          value={channel ?? ''}
          onChange={(event) =>
            write((next) => {
              const value = channelOf(event.currentTarget.value);
              if (value === undefined) next.delete('channel');
              else next.set('channel', value);
            })
          }
          data={[
            { value: '', label: t('conversations.allChannels') },
            ...CONVERSATION_CHANNELS.map((value) => ({
              value,
              label: t(`conversations.channels.${value}`),
            })),
          ]}
          w={160}
        />
        <SegmentedControl
          aria-label={t('conversations.filter')}
          value={filter}
          onChange={(value) =>
            write((next) => {
              if (value === 'open') next.delete('filter');
              else next.set('filter', value);
            })
          }
          data={CONVERSATION_FILTERS.map((value) => ({
            value,
            label: t(`conversations.filters.${value}`),
          }))}
        />
      </Group>
      <ListState
        query={list}
        empty={conversations.length === 0}
        emptyTitle={narrowed ? t('conversations.notFound') : t(`conversations.empty.${filter}`)}
        emptyText={narrowed ? t('conversations.notFoundHint') : t('conversations.emptyHint')}
        emptyAction={
          narrowed ? (
            <Button variant="default" onClick={reset}>
              {t('conversations.reset')}
            </Button>
          ) : undefined
        }
      >
        <Paper withBorder style={{ overflow: 'hidden' }}>
          {conversations.map((conversation) => (
            <ConversationRow key={conversation.id} conversation={conversation} />
          ))}
        </Paper>
        {list.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(list.error, t)}
          </Alert>
        )}
        <LoadMore
          hasNextPage={list.hasNextPage}
          isFetchingNextPage={list.isFetchingNextPage}
          fetchNextPage={() => void list.fetchNextPage()}
          shown={conversations.length}
        />
      </ListState>
    </Page>
  );
}
