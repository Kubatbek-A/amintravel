import { type TodayItem, TODAY_KINDS, type TodayScope } from '@amin/contracts';
import {
  Alert,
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
  UnstyledButton,
} from '@mantine/core';
import { Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { STAGE_COLOR } from '../deals/deal-text.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { lazySection } from '../layout/section-boundary.js';
import { reasonText } from '../today/today-text.js';
import { useToday } from '../today/use-today.js';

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
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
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
        <Text size="sm" c="dimmed">
          {common(`conversations.channels.${item.channel}`)}
        </Text>
        <Text size="sm">{item.assignedManager?.name ?? t('nobody')}</Text>
      </Group>
    </Group>
  );
  const dealId = item.dealId;
  return (
    <Paper
      withBorder
      p="sm"
      role="listitem"
      bg={selected ? 'var(--mantine-primary-color-light)' : undefined}
      data-selected={selected || undefined}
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
    </Paper>
  );
}

/**
 * «Сегодня» (stage 8, part 7; the spec of the CRM, sections 6 and 8.2): the queue of cases of a
 * manager, from the top down. `?scope=all` — everybody's; `?deal=<id>` — the card of a deal beside
 * the list, as on «Сделки». A case without a deal leads to its conversation. Loaded on first visit
 * (home-page.tsx); the card is another file, loaded when it is first opened.
 */
export function TodayPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const scope: TodayScope = params.get('scope') === 'all' ? 'all' : 'mine_or_none';
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  const today = useToday(scope);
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
  const select = (id: string | null) =>
    write((next) => {
      next.delete('tab');
      if (id === null) next.delete('deal');
      else next.set('deal', id);
    }, false);

  let queue;
  if (today.data === undefined && !today.isError) {
    queue = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (today.data === undefined) {
    queue = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(today.error, common)}
        </Alert>
        <Button onClick={() => void today.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const data = today.data;
    queue = (
      <Stack gap="sm">
        <Group gap="xs" aria-label={t('today.counts')} role="group">
          {TODAY_KINDS.map((kind) => (
            <Badge key={kind} variant="light" size="lg" styles={{ label: { overflow: 'visible' } }}>
              {t('today.count', { kind: t(`today.kinds.${kind}`), value: data.counts[kind] })}
            </Badge>
          ))}
        </Group>
        {data.items.length === 0 ? (
          <Text c="dimmed">{t('today.empty')}</Text>
        ) : (
          <Stack
            gap="xs"
            role="list"
            aria-label={t('today.list')}
            aria-busy={today.isPlaceholderData}
            opacity={today.isPlaceholderData ? 0.6 : undefined}
          >
            {data.items.map((item) => (
              <TodayRow
                key={item.dealId ?? item.conversationId}
                item={item}
                selected={item.dealId !== null && item.dealId === selected}
                now={readAt}
                onSelect={select}
              />
            ))}
          </Stack>
        )}
        {data.total > data.items.length && (
          <Text size="sm" c="dimmed">
            {t('today.more', { shown: data.items.length, total: data.total })}
          </Text>
        )}
      </Stack>
    );
  }

  return (
    <Stack>
      <Group justify="space-between" wrap="wrap">
        <Title order={3}>{t('today.title')}</Title>
        <SegmentedControl
          aria-label={t('today.scope')}
          value={scope}
          onChange={chooseScope}
          data={[
            { value: 'mine_or_none', label: t('today.scopes.mine_or_none') },
            { value: 'all', label: t('today.scopes.all') },
          ]}
        />
      </Group>
      {queue}
      {drawerWanted && (
        <Suspense fallback={null}>
          <DealDrawer id={selected} onClose={() => select(null)} />
        </Suspense>
      )}
    </Stack>
  );
}
