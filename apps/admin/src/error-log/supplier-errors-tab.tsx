import {
  LOGGED_SUPPLIER_ERROR_CODES,
  type LoggedSupplierErrorCode,
  type SupplierErrorEntry,
  type SupplierErrorSummary,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  NativeSelect,
  Paper,
  SimpleGrid,
  Stack,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { SupplierErrorsFilter } from '../api/error-log.js';
import { errorMessage } from '../api/error-message.js';
import { DataTable } from '../ui/data-table.js';
import { formatDateTime } from '../format.js';
import { formatDuration, supplierErrorHint, supplierErrorLabel } from './error-log-text.js';
import { useSupplierErrors } from './use-error-log.js';

const isLoggedCode = (value: string): value is LoggedSupplierErrorCode =>
  (LOGGED_SUPPLIER_ERROR_CODES as readonly string[]).includes(value);

/** A supplier at a glance: its failures of the last day and the latest one. */
function SupplierCard({ summary }: { summary: SupplierErrorSummary }) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="sm" role="group" aria-label={summary.name}>
      <Text fw={600}>{summary.name}</Text>
      <Text size="sm">{t('errorLog.suppliers.lastDay', { value: summary.lastDay })}</Text>
      <Text size="sm" c={summary.latest === null ? 'dimmed' : undefined}>
        {summary.latest === null
          ? t('errorLog.suppliers.none')
          : t('errorLog.suppliers.latest', {
              label: supplierErrorLabel(summary.latest.code, t),
              date: formatDateTime(summary.latest.occurredAt),
            })}
      </Text>
    </Paper>
  );
}

/** The supplier's own error number and the HTTP status, when there are any. */
function codes(entry: SupplierErrorEntry, t: TFunction): string {
  return [
    entry.samoCode === null
      ? undefined
      : t('errorLog.suppliers.samoCode', { code: entry.samoCode }),
    entry.httpStatus === null
      ? undefined
      : t('errorLog.suppliers.httpStatus', { status: entry.httpStatus }),
  ]
    .filter((part) => part !== undefined)
    .join(' · ');
}

/** The failed requests to suppliers, newest first, by supplier and by code. */
export function SupplierErrorsTab({ suppliers }: { suppliers: SupplierErrorSummary[] }) {
  const { t } = useTranslation();
  // The filters live in the address (stage 9, part 2): `?supplier=` and `?code=`.
  const [params, setParams] = useSearchParams();
  const asked = params.get('code');
  const filter: SupplierErrorsFilter = {
    supplierId: params.get('supplier') ?? undefined,
    code: asked !== null && isLoggedCode(asked) ? asked : undefined,
  };
  const setFilter = (name: 'supplier' | 'code', value: string | undefined) => {
    const next = new URLSearchParams(params);
    if (value === undefined) next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  const errors = useSupplierErrors(filter);

  let list: ReactNode;
  if (errors.data === undefined && !errors.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (errors.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(errors.error, t)}
        </Alert>
        <Button onClick={() => void errors.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = errors.data.pages.flatMap((page) => page.entries);
    list =
      entries.length === 0 ? (
        <Text c="dimmed">{t('errorLog.suppliers.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DataTable
            rows={entries}
            rowKey={(entry) => entry.id}
            label={t('errorLog.suppliers.table')}
            columns={[
              {
                key: 'when',
                header: t('errorLog.suppliers.when'),
                width: 170,
                cell: (entry) => <Text size="sm">{formatDateTime(entry.occurredAt)}</Text>,
              },
              {
                key: 'supplier',
                header: t('errorLog.suppliers.supplier'),
                cell: (entry) => <Text size="sm">{entry.supplierName}</Text>,
              },
              {
                key: 'code',
                header: t('errorLog.suppliers.code'),
                cell: (entry) => (
                  <>
                    <Text size="sm" fw={600}>
                      {supplierErrorLabel(entry.code, t)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {supplierErrorHint(entry.code, t)}
                    </Text>
                  </>
                ),
              },
              {
                key: 'detail',
                header: t('errorLog.suppliers.detail'),
                cell: (entry) => (
                  <>
                    {entry.detail !== null && (
                      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                        {entry.detail}
                      </Text>
                    )}
                    <Text size="xs" c="dimmed">
                      {codes(entry, t)}
                    </Text>
                  </>
                ),
              },
              {
                key: 'action',
                header: t('errorLog.suppliers.action'),
                from: 1200,
                cell: (entry) => (
                  <Text size="sm" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
                    {entry.action}
                  </Text>
                ),
              },
              {
                key: 'duration',
                header: t('errorLog.suppliers.duration'),
                from: 1200,
                cell: (entry) => <Text size="sm">{formatDuration(entry.durationMs, t)}</Text>,
              },
            ]}
          />
          {errors.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(errors.error, t)}
            </Alert>
          )}
          {errors.hasNextPage && (
            <Button
              variant="default"
              loading={errors.isFetchingNextPage}
              onClick={() => void errors.fetchNextPage()}
            >
              {t('errorLog.suppliers.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {suppliers.map((summary) => (
          <SupplierCard key={summary.supplierId} summary={summary} />
        ))}
      </SimpleGrid>
      <Group align="flex-end">
        <NativeSelect
          label={t('errorLog.suppliers.filterSupplier')}
          value={filter.supplierId ?? ''}
          data={[
            { value: '', label: t('errorLog.suppliers.all') },
            ...suppliers.map((summary) => ({ value: summary.supplierId, label: summary.name })),
          ]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setFilter('supplier', value === '' ? undefined : value);
          }}
        />
        <NativeSelect
          label={t('errorLog.suppliers.filterCode')}
          value={filter.code ?? ''}
          data={[
            { value: '', label: t('errorLog.suppliers.all') },
            ...LOGGED_SUPPLIER_ERROR_CODES.map((code) => ({
              value: code,
              label: supplierErrorLabel(code, t),
            })),
          ]}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setFilter('code', isLoggedCode(value) ? value : undefined);
          }}
        />
      </Group>
      {list}
    </Stack>
  );
}
