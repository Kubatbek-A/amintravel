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
import { useConversationNumbers, useConversations } from '../conversations/use-conversations.js';
import { formatDateTime } from '../format.js';
import { useNotificationPermission } from '../realtime/notifications.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

const isFilter = (value: string | null): value is ConversationFilter =>
  CONVERSATION_FILTERS.some((filter) => filter === value);
const channelOf = (value: string | null): ConversationChannel | undefined =>
  CONVERSATION_CHANNELS.find((channel) => channel === value);
const accountOf = (value: string | null): 1 | 2 | undefined =>
  value === '1' ? 1 : value === '2' ? 2 : undefined;

/**
 * Where the browser keeps the manager's filter of the channel (stage 10, part 54): `whatsapp:2`,
 * `instagram`, … — the list opens with it while the address names none.
 */
export const CHANNEL_FILTER_KEY = 'amin.conversations.channel';

function storedFilter(): string | null {
  try {
    return window.localStorage.getItem(CHANNEL_FILTER_KEY);
  } catch {
    return null;
  }
}

function storeFilter(value: string): void {
  try {
    if (value === '') window.localStorage.removeItem(CHANNEL_FILTER_KEY);
    else window.localStorage.setItem(CHANNEL_FILTER_KEY, value);
  } catch {
    // A browser that keeps nothing: the filter lasts for the page only.
  }
}

/** The value of the select of the channel: `''`, `instagram`, `whatsapp`, `whatsapp:1`, … */
function filterValueOf(channel: ConversationChannel | undefined, account: 1 | 2 | undefined) {
  if (channel === undefined) return '';
  return channel === 'whatsapp' && account !== undefined ? `whatsapp:${account}` : channel;
}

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
  // The address first; without a channel in it — the filter the browser kept (stage 10, part 54).
  const remembered = params.has('channel') ? null : storedFilter();
  const [rememberedChannel, rememberedAccount] = (remembered ?? '').split(':');
  const channel = channelOf(params.get('channel') ?? rememberedChannel ?? null);
  const account =
    channel === 'whatsapp'
      ? accountOf(params.has('channel') ? params.get('account') : (rememberedAccount ?? null))
      : undefined;
  const numbers = useConversationNumbers();
  const q = (params.get('q') ?? '').trim();
  const [typed, setTyped] = useState(params.get('q') ?? '');
  // The address changed by itself (the menu, «Назад»): the field shows its search.
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    setSeen(q);
    if (q !== typed.trim()) setTyped(q);
  }
  const [debounced] = useDebouncedValue(typed, 300);
  const list = useConversations(filter, { q: q === '' ? undefined : q, channel, account });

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
    storeFilter('');
    write((next) => {
      next.delete('q');
      next.delete('channel');
      next.delete('account');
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
          value={filterValueOf(channel, account)}
          onChange={(event) => {
            const selected = event.currentTarget.value;
            storeFilter(selected);
            write((next) => {
              const [name, number] = selected.split(':');
              const value = channelOf(name ?? null);
              if (value === undefined) next.delete('channel');
              else next.set('channel', value);
              const chosen = accountOf(number ?? null);
              if (chosen === undefined) next.delete('account');
              else next.set('account', String(chosen));
            });
          }}
          data={[
            { value: '', label: t('conversations.allChannels') },
            // Each number of WhatsApp on its own (stage 10, part 54), then Instagram.
            ...(numbers.data?.numbers ?? []).map((number) => ({
              value: `whatsapp:${number.id}`,
              label: t('conversations.channelOfNumber', { name: number.name }),
            })),
            ...CONVERSATION_CHANNELS.filter(
              (value) => value !== 'whatsapp' || numbers.data === undefined,
            ).map((value) => ({
              value,
              label: t(`conversations.channels.${value}`),
            })),
          ]}
          w={200}
        />
        {/* Six lists (stage 10, part 106: «Не клиенты»): on a phone the row scrolls sideways. */}
        <Box style={{ maxWidth: '100%', overflowX: 'auto' }}>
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
        </Box>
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
