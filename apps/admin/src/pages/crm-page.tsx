import {
  CRM_TABS,
  type CrmRow,
  type CrmTab,
  LEAD_STATUSES,
  TODAY_KINDS,
  type TodayScope,
  UNHELD_LEAD_MINUTES,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Group,
  NativeSelect,
  Paper,
  ScrollArea,
  SegmentedControl,
  Tabs,
  Text,
  useMatches,
} from '@mantine/core';
import { IconPlus, IconUserPlus, IconX } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import {
  type CardState,
  type CardTab,
  cardOf,
  type CrmAddress,
  crmAddressOf as addressWithDefault,
  crmSearchOf as searchWithDefault,
  isFiltered,
  viewOfTab,
} from '../crm/crm-address.js';
import { CrmBoard, CrmTable } from '../crm/crm-list.js';
import { CustomerDrawer } from '../crm/customer-card.js';
import { useCrmCounts, useCrmRows } from '../crm/use-crm.js';
import { AddCustomerDialog } from '../customers/add-customer-dialog.js';
import { useUnheldCustomers } from '../customers/unheld-customers.js';
import type { ChangeAddress, DealsAddress } from '../deals/deal-address.js';
import { DealCounters } from '../deals/deal-counters.js';
import { DealFilterBar } from '../deals/deal-filter-bar.js';
import { DealSavedFilters } from '../deals/deal-saved-filters.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { NewDealDialog } from '../deals/new-deal-dialog.js';
import { useDeal } from '../deals/use-deal.js';
import { useLead } from '../leads/use-leads.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

type Layout = 'table' | 'board';
/** The same key as «Сделки» had: the view a manager chose stays (task 11, item 4). */
const LAYOUT_KEY = 'amin.deals.layout';
/** Cases of «Нужно действие» asked for at first, and added by each «Показать ещё». */
const ACTION_PAGE = 50;
const ACTION_MAX = 200;

function storedLayout(): Layout {
  try {
    return window.localStorage.getItem(LAYOUT_KEY) === 'board' ? 'board' : 'table';
  } catch {
    return 'table';
  }
}

/**
 * An address of the time before the page (`?deal=`, `?lead=` without a customer): the deal or the
 * lead is read, and the address becomes the card of its customer.
 */
function useOldCard(params: URLSearchParams, setParams: ReturnType<typeof useSearchParams>[1]) {
  const dealId = params.get('customer') === null ? (params.get('deal') ?? '') : '';
  const leadId = params.get('customer') === null && dealId === '' ? (params.get('lead') ?? '') : '';
  const deal = useDeal(dealId);
  const lead = useLead(leadId);
  const customerId =
    dealId !== '' ? deal.data?.customer.id : leadId !== '' ? lead.data?.customerId : undefined;
  useEffect(() => {
    if (customerId === undefined) return;
    const next = new URLSearchParams(params);
    next.delete('deal');
    next.set('customer', customerId);
    if (leadId !== '') next.set('card', 'tour');
    setParams(next, { replace: true });
  }, [customerId, leadId, params, setParams]);
  return dealId !== '' ? deal : leadId !== '' ? lead : null;
}

/**
 * The CRM on one page (stage 10, part 62; task 11): «Клиенты» — one row for each customer with
 * the current affair, the tabs with their counts over it (the first, «Нужно действие», is the queue
 * that «Сегодня» was), the filters of «Сделки» for the table and the board alike, the saved
 * filters, and the card of a customer over the list. Everything is in the address: a link shows a
 * colleague the same list and card. The home page of the panel.
 */
export function CrmPage() {
  const { t, common } = useDealsTranslation();
  // An administrator (the owner) sees everybody's cases by default, a manager their own and
  // nobody's (stage 10, part 103); the address names only a scope chosen against it.
  const me = useCurrentManager();
  const defaultScope: TodayScope = me.data?.role === 'admin' ? 'all' : 'mine_or_none';
  const crmAddressOf = (from: URLSearchParams) => addressWithDefault(from, defaultScope);
  const crmSearchOf = (address: CrmAddress, card?: Partial<CardState>) =>
    searchWithDefault(address, card, defaultScope);
  const [params, setParams] = useSearchParams();
  const address = crmAddressOf(params);
  const card = cardOf(params);
  const old = useOldCard(params, setParams);
  const [actionLimit, setActionLimit] = useState(ACTION_PAGE);
  const rows = useCrmRows(address, actionLimit);
  const counts = useCrmCounts(address);
  const unheld = useUnheldCustomers();
  const [layout, setLayout] = useState<Layout>(storedLayout);
  const wide = useMatches({ base: false, md: true });
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState(false);
  // While a new list loads, `dataUpdatedAt` is 0.
  const [readAt, setReadAt] = useState(rows.dataUpdatedAt);
  if (rows.dataUpdatedAt !== 0 && rows.dataUpdatedAt !== readAt) setReadAt(rows.dataUpdatedAt);

  // The address as last written: a change starts from it, not from this render.
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  }, [params]);
  const write = useCallback(
    (next: URLSearchParams, replace: boolean) => {
      latest.current = next;
      setParams(next, { replace });
    },
    [setParams],
  );
  const writeAddress = (next: CrmAddress) => write(crmSearchOf(next, cardOf(latest.current)), true);
  /** A change of the filters of «Сделки»: a view of a saved filter is the tab. */
  const change: ChangeAddress = (update) => {
    const current = crmAddressOf(latest.current);
    const next = update(current) as DealsAddress & Partial<CrmAddress>;
    let tab = next.tab ?? current.tab;
    if (next.view !== current.view) {
      if (next.view === 'closed') tab = 'closed';
      else if (tab === 'closed') tab = 'open';
    }
    // A saved filter is a whole new set of filters: the search and the lead status go with the
    // rest (every other change carries them over in `next`).
    writeAddress({
      ...current,
      ...next,
      q: 'q' in next ? next.q : undefined,
      leadStatus: 'leadStatus' in next ? next.leadStatus : undefined,
      tab,
      view: viewOfTab(tab),
    });
  };
  const chooseTab = (tab: CrmTab) => {
    const current = crmAddressOf(latest.current);
    setActionLimit(ACTION_PAGE);
    // The stages of the closed tab are not those of the others.
    const stages = (tab === 'closed') === (current.tab === 'closed') ? current.stages : [];
    writeAddress({ ...current, tab, view: viewOfTab(tab), stages, kind: undefined });
  };
  const openCard = (
    customerId: string | null,
    tab: CardTab = 'chat',
    lead: string | null = null,
  ) => {
    const next = crmSearchOf(crmAddressOf(latest.current), {
      customer: customerId,
      card: tab,
      lead,
    });
    write(next, false);
  };
  const changeCard = (change: Partial<{ card: CardTab; lead: string | null }>) => {
    const now = cardOf(latest.current);
    write(
      crmSearchOf(crmAddressOf(latest.current), {
        ...now,
        ...change,
      }),
      true,
    );
  };
  const onMoved = useCallback(
    (customerId: string) => {
      const next = new URLSearchParams(latest.current);
      next.set('customer', customerId);
      write(next, true);
    },
    [write],
  );
  const chooseLayout = (value: string) => {
    const next: Layout = value === 'board' ? 'board' : 'table';
    setLayout(next);
    try {
      window.localStorage.setItem(LAYOUT_KEY, next);
    } catch {
      // No storage (a private window): the choice lasts while the page is open.
    }
  };

  const pages = rows.data?.pages ?? [];
  const byId = new Map<string, CrmRow>();
  for (const page of pages) for (const row of page.rows) byId.set(row.customer.id, row);
  const list = [...byId.values()];
  const queue = pages[0]?.queue ?? null;
  const tabCounts = counts.data?.tabs;
  const filtered = isFiltered(address);
  const shownTotal =
    address.tab === 'action'
      ? address.kind === undefined
        ? queue?.total
        : queue?.counts[address.kind]
      : counts.data !== undefined && address.stages.length > 0
        ? address.stages.reduce((sum, stage) => sum + counts.data.stages[stage], 0)
        : tabCounts?.[address.tab];

  const actions = (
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
        variant="default"
        leftSection={<IconUserPlus size={16} aria-hidden />}
        onClick={() => setAdding(true)}
      >
        {t('crm.add')}
      </Button>
      <Button leftSection={<IconPlus size={16} aria-hidden />} onClick={() => setCreating(true)}>
        {t('newDeal.open')}
      </Button>
    </>
  );

  return (
    <Page
      title={t('crm.title')}
      // On a phone the actions go under the title, on a line of their own.
      actions={wide ? actions : undefined}
    >
      {!wide && (
        <Group gap="xs" wrap="wrap">
          {actions}
        </Group>
      )}
      {(unheld.data?.overdue ?? 0) > 0 && (
        <Alert color="red" role="alert">
          {common('responsible.unheld.overdue', {
            minutes: UNHELD_LEAD_MINUTES,
            count: unheld.data?.overdue ?? 0,
          })}
        </Alert>
      )}
      {old?.isError === true && (
        <Alert color="red" role="alert">
          {errorMessage(old.error, common)}
        </Alert>
      )}
      <ScrollArea type="auto" offsetScrollbars="x">
        <Tabs
          value={address.tab}
          onChange={(value) => {
            const tab = CRM_TABS.find((item) => item === value);
            if (tab !== undefined) chooseTab(tab);
          }}
        >
          <Tabs.List aria-label={t('crm.tabsLabel')} style={{ flexWrap: 'nowrap' }}>
            {CRM_TABS.map((tab) => (
              <Tabs.Tab
                key={tab}
                value={tab}
                rightSection={
                  tabCounts === undefined ? undefined : (
                    <Badge
                      size="sm"
                      variant={address.tab === tab ? 'filled' : 'light'}
                      color={
                        tab === 'unheld' && tabCounts[tab] > 0
                          ? 'orange'
                          : tab === 'action' && tabCounts[tab] > 0
                            ? 'red'
                            : 'gray'
                      }
                    >
                      {tabCounts[tab]}
                    </Badge>
                  )
                }
              >
                {t(`crm.tabs.${tab}`)}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs>
      </ScrollArea>
      <Paper withBorder p="sm">
        <DealFilterBar
          hideView
          address={address}
          onChange={change}
          counters={
            <>
              {address.tab === 'action' && queue !== null && (
                <Group gap={6} role="group" aria-label={t('today.counts')}>
                  <Button
                    size="compact-sm"
                    radius="xl"
                    variant={address.kind === undefined ? 'filled' : 'light'}
                    aria-pressed={address.kind === undefined}
                    onClick={() =>
                      writeAddress({ ...crmAddressOf(latest.current), kind: undefined })
                    }
                  >
                    {t('today.all', { value: queue.total })}
                  </Button>
                  {TODAY_KINDS.map((kind) => (
                    <Button
                      key={kind}
                      size="compact-sm"
                      radius="xl"
                      variant={address.kind === kind ? 'filled' : 'light'}
                      aria-pressed={address.kind === kind}
                      onClick={() =>
                        writeAddress({
                          ...crmAddressOf(latest.current),
                          kind: address.kind === kind ? undefined : kind,
                        })
                      }
                    >
                      {t('today.count', {
                        kind: t(`today.kinds.${kind}`),
                        value: queue.counts[kind],
                      })}
                    </Button>
                  ))}
                </Group>
              )}
              {address.tab !== 'action' && counts.data !== undefined && (
                <DealCounters
                  address={address}
                  counts={{
                    counts: counts.data.stages,
                    total: Object.values(counts.data.stages).reduce((sum, n) => sum + n, 0),
                  }}
                  onChange={change}
                />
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
          {address.tab === 'action' && (
            <SegmentedControl
              aria-label={t('today.scope')}
              value={address.scope}
              onChange={(value) =>
                writeAddress({
                  ...crmAddressOf(latest.current),
                  scope: value === 'all' ? 'all' : 'mine_or_none',
                })
              }
              data={[
                { value: 'mine_or_none', label: t('today.scopes.mine_or_none') },
                { value: 'all', label: t('today.scopes.all') },
              ]}
            />
          )}
          <NativeSelect
            aria-label={t('crm.leadStatus')}
            w={170}
            data={[
              { value: '', label: t('crm.anyLead') },
              ...LEAD_STATUSES.map((value) => ({
                value,
                label: t('crm.leadOf', { status: common(`leads.statuses.${value}`) }),
              })),
            ]}
            value={address.leadStatus ?? ''}
            onChange={(event) => {
              const leadStatus = LEAD_STATUSES.find((value) => value === event.currentTarget.value);
              writeAddress({ ...crmAddressOf(latest.current), leadStatus });
            }}
          />
          <DealSavedFilters address={address} onChange={change} />
          {filtered && (
            <Button
              variant="subtle"
              px="xs"
              leftSection={<IconX size={14} aria-hidden />}
              onClick={() => {
                const current = crmAddressOf(latest.current);
                writeAddress({
                  ...crmAddressOf(new URLSearchParams()),
                  tab: current.tab,
                  view: current.view,
                  scope: current.scope,
                });
              }}
            >
              {t('filters.reset')}
            </Button>
          )}
        </DealFilterBar>
      </Paper>
      <ListState
        query={rows}
        empty={list.length === 0}
        emptyTitle={t(`crm.empty.${address.tab}`)}
        emptyText={
          filtered
            ? t('crm.emptyFiltered')
            : address.tab === 'action'
              ? t('crm.emptyHint')
              : undefined
        }
      >
        {layout === 'board' ? (
          <CrmBoard rows={list} onSelect={(id) => openCard(id)} />
        ) : (
          <CrmTable
            rows={list}
            address={address}
            selected={card.customer}
            now={readAt}
            busy={rows.isPlaceholderData}
            onSort={(sort) => writeAddress({ ...crmAddressOf(latest.current), sort })}
            onSelect={(id) => openCard(id)}
          />
        )}
        {rows.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(rows.error, common)}
          </Alert>
        )}
        {address.tab === 'action' ? (
          <LoadMore
            hasNextPage={
              list.length < (shownTotal ?? 0) && actionLimit < ACTION_MAX && !rows.isPlaceholderData
            }
            isFetchingNextPage={rows.isFetching && rows.isPlaceholderData}
            fetchNextPage={() =>
              setActionLimit((value) => Math.min(ACTION_MAX, value + ACTION_PAGE))
            }
            shown={list.length}
            total={shownTotal}
          />
        ) : (
          <LoadMore
            hasNextPage={rows.hasNextPage && !rows.isPlaceholderData}
            isFetchingNextPage={rows.isFetchingNextPage}
            fetchNextPage={() => void rows.fetchNextPage()}
            shown={list.length}
            total={shownTotal}
          />
        )}
        {address.tab === 'action' &&
          actionLimit >= ACTION_MAX &&
          shownTotal !== undefined &&
          list.length < shownTotal && (
            <Text size="sm" c="dimmed" ta="center">
              {t('today.more', { shown: list.length, total: shownTotal })}
            </Text>
          )}
      </ListState>
      <CustomerDrawer
        customerId={card.customer}
        // The chat where the customer of the case waits (stage 10, part 103).
        firstChat={
          card.customer === null ? null : (byId.get(card.customer)?.action?.conversationId ?? null)
        }
        tab={card.card}
        lead={card.lead}
        onTab={(tab) => changeCard({ card: tab, lead: null })}
        onLead={(lead) => changeCard({ card: 'tour', lead })}
        onMoved={onMoved}
        onClose={() => openCard(null)}
      />
      <AddCustomerDialog
        opened={adding}
        onClose={() => setAdding(false)}
        onAdded={(item) => {
          setAdding(false);
          openCard(item.customer.id);
        }}
        onOpen={(item) => {
          setAdding(false);
          openCard(item.customer.id);
        }}
      />
      <NewDealDialog
        opened={creating}
        onClose={() => setCreating(false)}
        onOpened={(dealId) => {
          setCreating(false);
          // The card of the customer of the new deal: read by the deal (useOldCard).
          const next = crmSearchOf(crmAddressOf(latest.current));
          next.set('deal', dealId);
          write(next, false);
        }}
      />
    </Page>
  );
}
