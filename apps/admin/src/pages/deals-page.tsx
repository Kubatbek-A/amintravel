import { Alert, Button, Group, Paper, SegmentedControl, Text } from '@mantine/core';
import { IconPlus, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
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
import { DealsBoard } from '../deals/deals-board.js';
import { DealsTable } from '../deals/deals-table.js';
import { NewDealDialog } from '../deals/new-deal-dialog.js';
import { useDealCounts, useDeals } from '../deals/use-deals.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

type Layout = 'table' | 'board';
const LAYOUT_KEY = 'amin.deals.layout';

/** The view the manager chose last on this computer (stage 10, part 46); the table otherwise. */
function storedLayout(): Layout {
  try {
    return window.localStorage.getItem(LAYOUT_KEY) === 'board' ? 'board' : 'table';
  } catch {
    return 'table';
  }
}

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
  const [creating, setCreating] = useState(false);
  const [layout, setLayout] = useState<Layout>(storedLayout);
  const chooseLayout = (value: string) => {
    const next: Layout = value === 'board' ? 'board' : 'table';
    setLayout(next);
    try {
      window.localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // No storage (a private window): the choice lasts while the page is open.
    }
  };

  const rows = deals.data === undefined ? [] : uniqueDeals(deals.data.pages);
  const list = (
    <ListState
      query={deals}
      empty={rows.length === 0}
      emptyTitle={t('empty')}
      emptyText={isDefaultAddress(address) ? t('emptyHint') : t('emptyFiltered')}
      emptyAction={
        isDefaultAddress(address) ? undefined : (
          <Button variant="default" onClick={() => change(() => addressOf(new URLSearchParams()))}>
            {t('filters.reset')}
          </Button>
        )
      }
    >
      {layout === 'board' ? (
        <DealsBoard deals={rows} onSelect={select} />
      ) : (
        <DealsTable
          deals={rows}
          address={address}
          selected={selected}
          now={readAt}
          busy={deals.isPlaceholderData}
          onSort={(sort) => change((current) => ({ ...current, sort }))}
          onSelect={select}
        />
      )}
      {deals.isFetchNextPageError && (
        <Alert color="red" role="alert">
          {errorMessage(deals.error, common)}
        </Alert>
      )}
      <LoadMore
        hasNextPage={deals.hasNextPage && !deals.isPlaceholderData}
        isFetchingNextPage={deals.isFetchingNextPage}
        fetchNextPage={() => void deals.fetchNextPage()}
        shown={rows.length}
        total={
          counts.data === undefined
            ? undefined
            : address.stages.length === 0
              ? counts.data.total
              : address.stages.reduce((sum, stage) => sum + counts.data.counts[stage], 0)
        }
      />
    </ListState>
  );

  return (
    <Page
      title={t('title')}
      description={t('intro')}
      actions={
        <>
          <SegmentedControl
            aria-label={t('board.layout')}
            value={layout}
            onChange={chooseLayout}
            data={[
              { value: 'table', label: t('board.table') },
              { value: 'board', label: t('board.title') },
            ]}
          />
          <Button
            leftSection={<IconPlus size={16} aria-hidden />}
            onClick={() => setCreating(true)}
          >
            {t('newDeal.open')}
          </Button>
        </>
      }
    >
      <Paper withBorder p="sm">
        <DealFilterBar
          address={address}
          onChange={change}
          counters={
            <>
              {counts.data !== undefined && (
                <DealCounters address={address} counts={counts.data} onChange={change} />
              )}
              {counts.data === undefined && counts.isError && (
                <Group gap="xs">
                  <Text size="sm" c="red" role="alert">
                    {errorMessage(counts.error, common)}
                  </Text>
                  <Button size="compact-sm" variant="default" onClick={() => void counts.refetch()}>
                    {common('errors.retry')}
                  </Button>
                </Group>
              )}
            </>
          }
        >
          <DealSavedFilters address={address} onChange={change} />
          {!isDefaultAddress(address) && (
            <Button
              variant="subtle"
              px="xs"
              leftSection={<IconX size={14} aria-hidden />}
              onClick={() => change(() => addressOf(new URLSearchParams()))}
            >
              {t('filters.reset')}
            </Button>
          )}
        </DealFilterBar>
      </Paper>
      {list}
      <DealDrawer id={selected} onClose={() => select(null)} />
      <NewDealDialog
        opened={creating}
        onClose={() => setCreating(false)}
        onOpened={(id) => {
          setCreating(false);
          select(id);
        }}
      />
    </Page>
  );
}
