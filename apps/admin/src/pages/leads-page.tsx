import {
  formatPhoneNumber,
  LEAD_HOLDER_FILTERS,
  LEAD_STATUSES,
  type LeadSummary,
} from '@amin/contracts';
import { Alert, Anchor, Badge, Group, NativeSelect, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { priceLine, STATUS_COLOR, tripLine } from '../leads/lead-text.js';
import { useLeads } from '../leads/use-leads.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

const ALL = 'all';

/**
 * The «Заявки» section (spec, section 9; stage 4, part 5): the queue of the leads, newest first,
 * all or of one status (`?status=`), found by the customer's name or the hotel (`?q=`, 300 ms after
 * the typing stops; stage 9, part 2), page by page — who, which tour, the price as found and as
 * rechecked, the status and who holds it. Every signed-in manager sees every lead (the owner's
 * answer 4); a click anywhere on a row opens its card. The list keeps itself up to date (`lead.*`).
 */
export function LeadsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const status = LEAD_STATUSES.find((value) => value === params.get('status'));
  const holder = LEAD_HOLDER_FILTERS.find((value) => value === params.get('holder'));
  const q = (params.get('q') ?? '').trim();
  const [typed, setTyped] = useState(params.get('q') ?? '');
  // The address changed by itself (the menu, «Назад»): the field shows its search.
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    setSeen(q);
    if (q !== typed.trim()) setTyped(q);
  }
  const [debounced] = useDebouncedValue(typed, 300);
  const leads = useLeads(status, q === '' ? undefined : q, holder);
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

  const rows = leads.data?.pages.flatMap((page) => page.leads) ?? [];
  const narrowed = status !== undefined || q !== '' || holder !== undefined;
  const columns: Column<LeadSummary>[] = [
    {
      key: 'customer',
      header: t('leads.columns.customer'),
      cell: (lead) => (
        <>
          <Anchor component={Link} to={`/leads/${lead.id}`} fw={600} size="sm">
            {lead.customerName}
          </Anchor>
          {lead.phone !== null && (
            <Text size="xs" c="dimmed">
              {formatPhoneNumber(lead.phone)}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'tour',
      header: t('leads.columns.tour'),
      cell: (lead) => (
        <>
          {lead.hotel !== '' && <Text size="sm">{lead.hotel}</Text>}
          <Text size="xs" c="dimmed">
            {tripLine(lead, t)}
          </Text>
        </>
      ),
    },
    {
      key: 'price',
      header: t('leads.columns.price'),
      cell: (lead) => <Text size="sm">{priceLine(lead, t)}</Text>,
    },
    {
      key: 'status',
      header: t('leads.columns.status'),
      cell: (lead) => (
        <Badge variant="light" color={STATUS_COLOR[lead.status]}>
          {t(`leads.statuses.${lead.status}`)}
        </Badge>
      ),
    },
    {
      key: 'assigned',
      header: t('leads.columns.assigned'),
      from: 1200,
      cell: (lead) => <Text size="sm">{lead.assignedManager?.name ?? t('leads.nobody')}</Text>,
    },
    {
      key: 'createdAt',
      header: t('leads.columns.createdAt'),
      from: 1200,
      cell: (lead) => (
        <Text size="xs" c="dimmed">
          {formatDateTime(lead.createdAt)}
        </Text>
      ),
    },
  ];

  return (
    <Page title={t('leads.title')} description={t('leads.intro')}>
      <Group gap="sm" wrap="wrap">
        <TextInput
          aria-label={t('leads.search')}
          placeholder={t('leads.searchPlaceholder')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
          style={{ flex: '1 1 240px' }}
        />
        <NativeSelect
          aria-label={t('leads.filter')}
          w={220}
          data={[
            { value: ALL, label: t('leads.all') },
            ...LEAD_STATUSES.map((value) => ({ value, label: t(`leads.statuses.${value}`) })),
          ]}
          value={status ?? ALL}
          onChange={(event) =>
            write((next) => {
              const value = LEAD_STATUSES.find((item) => item === event.currentTarget.value);
              if (value === undefined) next.delete('status');
              else next.set('status', value);
            })
          }
        />
        <NativeSelect
          aria-label={t('leads.holderFilter')}
          w={200}
          data={[
            { value: ALL, label: t('leads.holders.all') },
            ...LEAD_HOLDER_FILTERS.map((value) => ({ value, label: t(`leads.holders.${value}`) })),
          ]}
          value={holder ?? ALL}
          onChange={(event) =>
            write((next) => {
              const value = LEAD_HOLDER_FILTERS.find((item) => item === event.currentTarget.value);
              if (value === undefined) next.delete('holder');
              else next.set('holder', value);
            })
          }
        />
      </Group>
      <ListState
        query={leads}
        empty={rows.length === 0}
        emptyTitle={t(narrowed ? 'leads.emptyStatus' : 'leads.empty')}
        emptyText={narrowed ? undefined : t('leads.emptyHint')}
      >
        <DataTable
          rows={rows}
          rowKey={(lead) => lead.id}
          columns={columns}
          label={t('leads.table')}
          rowHref={(lead) => `/leads/${lead.id}`}
        />
        {leads.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(leads.error, t)}
          </Alert>
        )}
        <LoadMore
          hasNextPage={leads.hasNextPage}
          isFetchingNextPage={leads.isFetchingNextPage}
          fetchNextPage={() => void leads.fetchNextPage()}
          shown={rows.length}
        />
      </ListState>
    </Page>
  );
}
