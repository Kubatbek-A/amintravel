import {
  CUSTOMER_OPEN_DEAL_FILTERS,
  CUSTOMER_SOURCES,
  type CustomerListItem,
  formatPhoneNumber,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  NativeSelect,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import type { CustomerFilters } from '../api/customers.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { AddCustomerDialog } from '../customers/add-customer-dialog.js';
import { useCustomers } from '../customers/use-customer.js';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { useAssignees } from '../deals/use-deals.js';
import { formatDateTime } from '../format.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

const ANY = '';

/** The filters of the address (`?q=&source=&tag=&manager=&openDeal=`), what is not known dropped. */
function filtersOf(params: URLSearchParams): CustomerFilters {
  const text = (key: string) => {
    const value = (params.get(key) ?? '').trim();
    return value === '' ? undefined : value;
  };
  return {
    q: text('q'),
    source: CUSTOMER_SOURCES.find((value) => value === params.get('source')),
    tag: text('tag')?.toLowerCase(),
    manager: text('manager'),
    openDeal: CUSTOMER_OPEN_DEAL_FILTERS.find((value) => value === params.get('openDeal')),
    archived: params.get('archived') === 'yes' ? 'yes' : undefined,
  };
}

/**
 * The «Клиенты» section (stage 10, part 46; task 3, items 1 and 2): every customer, the latest
 * contact first — found by a name, a number, the Instagram username or a tag (300 ms after the
 * typing stops), filtered by the source, a tag, the holder of the customer and whether there is
 * one. A row opens the card. «Добавить клиента» adds one who phoned or came in; a number or a
 * username another customer has already opens that one instead. The filters live in the address.
 */
export function CustomersPage() {
  const { t, common } = useDealsTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = filtersOf(params);
  const q = filters.q ?? '';
  const [typed, setTyped] = useState(q);
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    setSeen(q);
    if (q !== typed.trim()) setTyped(q);
  }
  const [debounced] = useDebouncedValue(typed, 300);
  const [adding, setAdding] = useState(false);
  const customers = useCustomers(filters);
  const assignees = useAssignees();

  const write = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value === undefined || value === '') next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    const value = debounced.trim();
    if (value === q) return;
    write('q', value);
    // Only the typing writes the address; the address does not depend on itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const rows = customers.data?.pages.flatMap((page) => page.customers) ?? [];
  const narrowed = Object.values(filters).some((value) => value !== undefined);
  const open = (item: CustomerListItem) => void navigate(`/customers/${item.customer.id}`);

  const columns: Column<CustomerListItem>[] = [
    {
      key: 'customer',
      header: t('customers.columns.customer'),
      cell: (item) => (
        <Anchor component={Link} to={`/customers/${item.customer.id}`} fw={600} size="sm">
          {customerTitle(item.customer, common)}
        </Anchor>
      ),
    },
    {
      key: 'contacts',
      header: t('customers.columns.contacts'),
      cell: (item) => (
        <>
          {item.customer.phone !== null && (
            <Text size="sm">{formatPhoneNumber(item.customer.phone)}</Text>
          )}
          {item.instagram !== null && (
            <Text size="xs" c="dimmed">
              @{item.instagram}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'deal',
      header: t('customers.columns.deal'),
      cell: (item) =>
        item.openDeal === null ? (
          <Text size="sm" c="dimmed">
            {t('customers.noDeal')}
          </Text>
        ) : (
          <>
            <Badge variant="light">{t(`stages.${item.openDeal.stage}`)}</Badge>
          </>
        ),
    },
    {
      // The holder of the customer (stage 10, part 57): «Ответственный», the same everywhere.
      key: 'manager',
      header: t('customers.manager'),
      cell: (item) => (
        <Text size="sm" c={item.assignedManager === null ? 'dimmed' : undefined}>
          {item.assignedManager?.name ?? t('customers.nobodyManager')}
        </Text>
      ),
    },
    {
      key: 'tags',
      header: t('customers.columns.tags'),
      from: 1200,
      cell: (item) =>
        item.tags.length === 0 ? null : (
          <Group gap={4}>
            {item.tags.map((tag) => (
              <Badge key={tag} variant="outline" size="sm">
                {tag}
              </Badge>
            ))}
          </Group>
        ),
    },
    {
      key: 'lastContact',
      header: t('customers.columns.lastContact'),
      cell: (item) => (
        <>
          <Text size="xs" c="dimmed">
            {formatDateTime(item.lastContactAt)}
          </Text>
          {item.source !== null && (
            <Text size="xs" c="dimmed">
              {t(`sources.${item.source}`)}
            </Text>
          )}
        </>
      ),
    },
  ];

  return (
    <Page
      title={t('customers.title')}
      description={t('customers.intro')}
      actions={
        <Button leftSection={<IconPlus size={16} aria-hidden />} onClick={() => setAdding(true)}>
          {t('customers.add.open')}
        </Button>
      }
    >
      <Group gap="sm" wrap="wrap" align="flex-end">
        <TextInput
          aria-label={t('customers.search')}
          placeholder={t('customers.searchPlaceholder')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
          style={{ flex: '1 1 240px' }}
        />
        <NativeSelect
          label={t('customers.source')}
          w={170}
          value={filters.source ?? ANY}
          data={[
            { value: ANY, label: t('customers.any') },
            ...CUSTOMER_SOURCES.map((value) => ({ value, label: t(`sources.${value}`) })),
          ]}
          onChange={(event) => write('source', event.currentTarget.value)}
        />
        <TextInput
          label={t('customers.tag')}
          w={150}
          defaultValue={filters.tag ?? ''}
          key={filters.tag ?? ''}
          onBlur={(event) => write('tag', event.currentTarget.value.trim().toLowerCase())}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              write('tag', event.currentTarget.value.trim().toLowerCase());
            }
          }}
        />
        <NativeSelect
          label={t('customers.manager')}
          w={190}
          value={filters.manager ?? ANY}
          data={[
            { value: ANY, label: t('customers.any') },
            { value: 'none', label: t('customers.nobodyManager') },
            ...(assignees.data?.managers ?? []).map((manager) => ({
              value: manager.id,
              label: manager.name,
            })),
          ]}
          onChange={(event) => write('manager', event.currentTarget.value)}
        />
        <NativeSelect
          label={t('customers.openDeal')}
          w={150}
          value={filters.openDeal ?? ANY}
          data={[
            { value: ANY, label: t('customers.anyDeal') },
            ...CUSTOMER_OPEN_DEAL_FILTERS.map((value) => ({
              value,
              label: t(`customers.openDeals.${value}`),
            })),
          ]}
          onChange={(event) => write('openDeal', event.currentTarget.value)}
        />
        <Switch
          label={t('customers.archived')}
          checked={filters.archived === 'yes'}
          onChange={(event) => write('archived', event.currentTarget.checked ? 'yes' : undefined)}
          mb={6}
        />
        {narrowed && (
          <Button
            variant="subtle"
            onClick={() => {
              setTyped('');
              setParams(new URLSearchParams(), { replace: true });
            }}
          >
            {t('customers.reset')}
          </Button>
        )}
      </Group>
      <ListState
        query={customers}
        empty={rows.length === 0}
        emptyTitle={t(
          filters.archived === 'yes'
            ? 'customers.emptyArchive'
            : narrowed
              ? 'customers.emptyFiltered'
              : 'customers.empty',
        )}
        emptyText={narrowed ? undefined : t('customers.emptyHint')}
      >
        <DataTable
          rows={rows}
          rowKey={(item) => item.customer.id}
          columns={columns}
          label={t('customers.table')}
          rowHref={(item) => `/customers/${item.customer.id}`}
        />
        {customers.isFetchNextPageError && (
          <Alert color="red" role="alert">
            {errorMessage(customers.error, common)}
          </Alert>
        )}
        <LoadMore
          hasNextPage={customers.hasNextPage}
          isFetchingNextPage={customers.isFetchingNextPage}
          fetchNextPage={() => void customers.fetchNextPage()}
          shown={rows.length}
        />
      </ListState>
      <AddCustomerDialog
        opened={adding}
        onClose={() => setAdding(false)}
        onAdded={(item) => {
          setAdding(false);
          open(item);
        }}
        onOpen={(item) => {
          setAdding(false);
          open(item);
        }}
      />
    </Page>
  );
}
