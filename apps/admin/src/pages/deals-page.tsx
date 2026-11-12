import { Alert, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { DealCounters } from '../deals/deal-counters.js';
import {
  addressOf,
  type ChangeAddress,
  isDefaultAddress,
  searchOf,
  uniqueDeals,
} from '../deals/deal-address.js';
import { DealDrawer } from '../deals/deal-drawer.js';
import { DealFilterBar } from '../deals/deal-filter-bar.js';
import { DealSavedFilters } from '../deals/deal-saved-filters.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { DealsTable } from '../deals/deals-table.js';
import { useDealCounts, useDeals } from '../deals/use-deals.js';

/**
 * The «Сделки» section (stage 8, part 5; the spec of the CRM, section 8.3): the counters of the
 * stages, the filters — all of them in the address, so a link shows a colleague the same list —
 * saved and ready filters, and the table of the deals page by page. Every signed-in manager sees
 * every deal; by default — their own and nobody's. The list keeps itself up to date (`deal.*`).
 * `?deal=<id>` opens the card of a deal beside the list (part 6). Loaded on first visit (app.tsx).
 */
export function DealsPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const address = addressOf(params);
  const dealParam = params.get('deal');
  const selected = dealParam === '' ? null : dealParam;
  const deals = useDeals(address);
  const counts = useDealCounts(address);
  // While a new list loads the rows are the old list's and `dataUpdatedAt` is 0.
  const [readAt, setReadAt] = useState(deals.dataUpdatedAt);
  if (deals.dataUpdatedAt !== 0 && deals.dataUpdatedAt !== readAt) setReadAt(deals.dataUpdatedAt);

  // The address as last written: a change starts from it, not from this render. A field left and a
  // counter pressed land in one moment, and the page has not seen the first change yet.
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  }, [params]);
  const write = (next: URLSearchParams, replace: boolean) => {
    latest.current = next;
    setParams(next, { replace });
  };
  const change: ChangeAddress = (update) => {
    const next = searchOf(update(addressOf(latest.current)), latest.current.get('deal'));
    // The tab of an open card stays while the filters under it change.
    const tab = latest.current.get('tab');
    if (tab !== null && next.has('deal')) next.set('tab', tab);
    write(next, true);
  };
  const select = (id: string | null) => write(searchOf(addressOf(latest.current), id), false);

  let list: ReactNode;
  if (deals.data === undefined && !deals.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={common('app.loading')} />
      </Center>
    );
  } else if (deals.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(deals.error, common)}
        </Alert>
        <Button onClick={() => void deals.refetch()}>{common('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = uniqueDeals(deals.data.pages);
    list =
      rows.length === 0 ? (
        <Text c="dimmed">{t('empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DealsTable
            deals={rows}
            address={address}
            selected={selected}
            now={readAt}
            busy={deals.isPlaceholderData}
            onSort={(sort) => change((current) => ({ ...current, sort }))}
            onSelect={select}
          />
          {deals.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(deals.error, common)}
            </Alert>
          )}
          {deals.hasNextPage && !deals.isPlaceholderData && (
            <Button
              variant="default"
              loading={deals.isFetchingNextPage}
              onClick={() => void deals.fetchNextPage()}
            >
              {t('more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap">
          <Title order={2}>{t('title')}</Title>
          {!isDefaultAddress(address) && (
            <Button
              size="compact-sm"
              variant="subtle"
              onClick={() => change(() => addressOf(new URLSearchParams()))}
            >
              {t('filters.reset')}
            </Button>
          )}
        </Group>
        <Text c="dimmed">{t('intro')}</Text>
      </Stack>
      {counts.data !== undefined && (
        <DealCounters address={address} counts={counts.data} onChange={change} />
      )}
      {counts.data === undefined && counts.isError && (
        <Stack align="flex-start">
          <Alert color="red" role="alert">
            {errorMessage(counts.error, common)}
          </Alert>
          <Button onClick={() => void counts.refetch()}>{common('errors.retry')}</Button>
        </Stack>
      )}
      <DealSavedFilters address={address} onChange={change} />
      <DealFilterBar address={address} onChange={change} />
      {list}
      <DealDrawer id={selected} onClose={() => select(null)} />
    </Stack>
  );
}
