import { Alert, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { DealCounters } from '../deals/deal-counters.js';
import {
  addressOf,
  type DealsAddress,
  isDefaultAddress,
  searchOf,
  uniqueDeals,
} from '../deals/deal-address.js';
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
 * Loaded on first visit (app.tsx).
 */
export function DealsPage() {
  const { t, common } = useDealsTranslation();
  const [params, setParams] = useSearchParams();
  const address = addressOf(params);
  const selected = params.get('deal');
  const deals = useDeals(address);
  const counts = useDealCounts(address);

  const change = (next: DealsAddress) => setParams(searchOf(next, selected), { replace: true });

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
            now={deals.dataUpdatedAt}
            onSort={(sort) => change({ ...address, sort })}
            onSelect={(id) => setParams(searchOf(address, id))}
          />
          {deals.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(deals.error, common)}
            </Alert>
          )}
          {deals.hasNextPage && (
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
              onClick={() => change(addressOf(new URLSearchParams()))}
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
    </Stack>
  );
}
