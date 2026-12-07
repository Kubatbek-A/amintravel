import {
  type TodayItem,
  TODAY_ITEMS_MAX,
  TODAY_KINDS,
  type TodayKind,
  type TodayScope,
} from '@amin/contracts';
import {
  Badge,
  Box,
  Button,
  Group,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { IconBell } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { customerTitle } from '../conversations/conversation-text.js';
import { UnheldCustomers } from '../customers/unheld-customers.js';
import { STAGE_COLOR } from '../deals/deal-text.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { todayKey } from '../deals/deals-keys.js';
import { useUpdateDeal } from '../deals/use-deal.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { lazySection } from '../layout/section-boundary.js';
import { reasonText } from '../today/today-text.js';
import { TODAY_PAGE, useToday } from '../today/use-today.js';
import { ListState, LoadMore } from '../ui/list-state.js';

/** The card is heavy (the conversation with it) and most of a day nobody opens it: a file of its own. */
const DealDrawer = lazySection(() =>
  import('../deals/deal-drawer.js').then((module) => module.DealDrawer),
);

function TodayRow({
  item,
  selected,
  now,
  onSelect,
}: {
  item: TodayItem;
  selected: boolean;
  now: number;
  onSelect: (id: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const body = (
    <Group justify="space-between" wrap="wrap" gap="xs">
      <Stack gap={0} style={{ minWidth: 0, flex: '1 1 16rem' }}>
        <Text fw={600} size="sm" style={{ overflowWrap: 'anywhere' }}>
          {customerTitle(item.customer, common)}
        </Text>
        <Text size="sm" c="dimmed">
          {reasonText(item, now, t, common)}
        </Text>
      </Stack>
      <Group gap="xs" wrap="wrap">
        {item.stage === null ? (
          <Text size="sm" c="dimmed">
            {t('today.noDeal')}
          </Text>
        ) : (
          <Badge
            variant="light"
            color={STAGE_COLOR[item.stage]}
            styles={{ label: { overflow: 'visible' } }}
          >
            {t(`stages.${item.stage}`)}
          </Badge>
        )}
        {item.channel !== null && (
          <Text size="sm" c="dimmed">
            {common(`conversations.channels.${item.channel}`)}
            {item.numberName != null && ` · ${item.numberName}`}
          </Text>
        )}
        <Text size="sm">{item.assignedManager?.name ?? t('nobody')}</Text>
      </Group>
    </Group>
  );
  const dealId = item.dealId;
  return (
    <Box
      role="listitem"
      px="sm"
      py={8}
      bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
      data-selected={selected || undefined}
      style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}
    >
      {dealId === null ? (
        <UnstyledButton
          component={Link}
          to={`/conversations/${item.conversationId}`}
          display="block"
          w="100%"
        >
          {body}
        </UnstyledButton>
      ) : (
        <UnstyledButton w="100%" onClick={() => onSelect(dealId)}>
          {body}
        </UnstyledButton>
      )}
      {dealId !== null && item.reminder !== null && (
        <ReminderLine dealId={dealId} text={item.reminder.text} />
      )}
    </Box>
  );
}

/**
 * The text of a reminder that is due, and «Готово» that takes it away (stage 10, part 46); the queue
 * reads itself again after it.
 */
function ReminderLine({ dealId, text }: { dealId: string; text: string }) {
  const { t, common } = useDealsTranslation();
  const done = useUpdateDeal(dealId);
  const client = useQueryClient();
  return (
    <Group gap="xs" mt={4} wrap="nowrap" align="center">
      <IconBell size={14} aria-hidden />
      <Text size="sm" style={{ flex: 1, overflowWrap: 'anywhere' }}>
        {t('today.reminder', { text })}
      </Text>
      <Button
        size="compact-xs"
        variant="light"
        loading={done.isPending}
        onClick={() =>
          done.mutate(
            { reminder: null },
            { onSuccess: () => void client.invalidateQueries({ queryKey: todayKey() }) },
          )
        }
      >
        {t('today.reminderDone')}
      </Button>
      {done.error && (
        <Text size="xs" c="red" role="alert">
          {dealErrorMessage(done.error, t, common)}
        </Text>
      )}
    </Group>
  );
}

/**
 * «Сегодня» (stage 8, part 7; the spec of the CRM, sections 6 and 8.2): the queue of cases of a
 * manager, from the top down, under the greeting of the home page (home-page.tsx), with no title of
 * its own. `?scope=all` — everybody's; `?kind=` — the cases of one kind (the counters above the list
 * choose it); `?deal=<id>` — the card of a deal beside the list, as on «Сделки». A case without a
 * deal leads to its conversation. The first 50 cases come at once, «Показать ещё» adds 50, up to
 * the 200 the server gives (stage 9, part 2). Loaded on first visit (home-page.tsx); the card is
 * another file, loaded when it is first opened.
 */
export function TodayPage() {
  const { t } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const scope: TodayScope = params.get('scope') === 'all' ? 'all' : 'mine_or_none';
  const kind = TODAY_KINDS.find((value) => value === params.get('kind'));
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  const [pageLimit, setLimit] = useState(TODAY_PAGE);
  // The counters are of every case, the list is of the first `limit`: the cases of one kind may all
  // lie past the first 50, so a kind asks for all the server gives.
  const limit = kind === undefined ? pageLimit : TODAY_ITEMS_MAX;
  const today = useToday(scope, limit);
  // While another scope loads, `dataUpdatedAt` is 0.
  const [readAt, setReadAt] = useState(today.dataUpdatedAt);
  if (today.dataUpdatedAt !== 0 && today.dataUpdatedAt !== readAt) setReadAt(today.dataUpdatedAt);
  // The card's file is asked for the first time a deal is chosen; then it stays, closes and opens.
  const [drawerWanted, setDrawerWanted] = useState(selected !== null);
  if (selected !== null && !drawerWanted) setDrawerWanted(true);

  const write = (change: (next: URLSearchParams) => void, replace: boolean) => {
    const next = new URLSearchParams(params);
    change(next);
    setParams(next, { replace });
  };
  const chooseScope = (value: string) =>
    write((next) => {
      if (value === 'all') next.set('scope', 'all');
      else next.delete('scope');
    }, true);
  const chooseKind = (value: TodayKind | undefined) =>
    write((next) => {
      if (value === undefined) next.delete('kind');
      else next.set('kind', value);
    }, true);
  const select = (id: string | null) =>
    write((next) => {
      next.delete('tab');
      if (id === null) next.delete('deal');
      else next.set('deal', id);
    }, false);

  const data = today.data;
  const items =
    data === undefined ? [] : data.items.filter((item) => kind === undefined || item.kind === kind);
  const all = data === undefined ? 0 : kind === undefined ? data.total : data.counts[kind];
  // The server gives the first TODAY_ITEMS_MAX: more than that is only counted.
  const more = data !== undefined && items.length < all && limit < TODAY_ITEMS_MAX;

  return (
    <Stack gap="sm">
      <UnheldCustomers />
      <Group justify="space-between" wrap="wrap" gap="sm">
        {data === undefined ? (
          <span />
        ) : (
          <Group gap={6} aria-label={t('today.counts')} role="group">
            <Chip
              active={kind === undefined}
              onClick={() => chooseKind(undefined)}
              label={t('today.all', { value: data.total })}
            />
            {TODAY_KINDS.map((value) => (
              <Chip
                key={value}
                active={kind === value}
                onClick={() => chooseKind(kind === value ? undefined : value)}
                label={t('today.count', {
                  kind: t(`today.kinds.${value}`),
                  value: data.counts[value],
                })}
              />
            ))}
          </Group>
        )}
        <SegmentedControl
          size="sm"
          aria-label={t('today.scope')}
          value={scope}
          onChange={chooseScope}
          data={[
            { value: 'mine_or_none', label: t('today.scopes.mine_or_none') },
            { value: 'all', label: t('today.scopes.all') },
          ]}
        />
      </Group>
      <ListState
        query={today}
        empty={items.length === 0}
        emptyTitle={kind === undefined ? t('today.empty') : t('today.emptyKind')}
        emptyText={kind === undefined ? t('today.emptyHint') : undefined}
      >
        <Paper withBorder>
          <Stack
            gap={0}
            role="list"
            aria-label={t('today.list')}
            aria-busy={today.isPlaceholderData}
            opacity={today.isPlaceholderData ? 0.6 : undefined}
          >
            {items.map((item) => (
              <TodayRow
                key={item.dealId ?? item.conversationId}
                item={item}
                selected={item.dealId !== null && item.dealId === selected}
                now={readAt}
                onSelect={select}
              />
            ))}
          </Stack>
        </Paper>
        <LoadMore
          hasNextPage={more}
          isFetchingNextPage={today.isFetching && today.isPlaceholderData}
          fetchNextPage={() => setLimit((value) => Math.min(TODAY_ITEMS_MAX, value + TODAY_PAGE))}
          shown={items.length}
          total={all}
        />
        {!more && data !== undefined && items.length < all && (
          <Text size="sm" c="dimmed" ta="center">
            {t('today.more', { shown: items.length, total: all })}
          </Text>
        )}
      </ListState>
      {drawerWanted && (
        <Suspense fallback={null}>
          <DealDrawer id={selected} onClose={() => select(null)} />
        </Suspense>
      )}
    </Stack>
  );
}

/** A counter of the queue that is also its filter. */
function Chip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <Button
      size="compact-sm"
      radius="xl"
      variant={active ? 'filled' : 'light'}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </Button>
  );
}
