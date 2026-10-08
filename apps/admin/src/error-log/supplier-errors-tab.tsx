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
  Table,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SupplierErrorsFilter } from '../api/error-log.js';
import { errorMessage } from '../api/error-message.js';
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
  const [filter, setFilter] = useState<SupplierErrorsFilter>({});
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
          <Table.ScrollContainer minWidth={800} w="100%">
            <Table striped aria-label={t('errorLog.suppliers.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('errorLog.suppliers.when')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.supplier')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.code')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.action')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.detail')}</Table.Th>
                  <Table.Th>{t('errorLog.suppliers.duration')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((entry) => (
                  <Table.Tr key={entry.id}>
                    <Table.Td>{formatDateTime(entry.occurredAt)}</Table.Td>
                    <Table.Td>{entry.supplierName}</Table.Td>
                    <Table.Td>
                      <Text size="sm" fw={600}>
                        {supplierErrorLabel(entry.code, t)}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {supplierErrorHint(entry.code, t)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" ff="monospace">
                        {entry.action}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {entry.detail !== null && <Text size="sm">{entry.detail}</Text>}
                      <Text size="xs" c="dimmed">
                        {codes(entry, t)}
                      </Text>
                    </Table.Td>
                    <Table.Td>{formatDuration(entry.durationMs, t)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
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
            setFilter((current) => ({ ...current, supplierId: value === '' ? undefined : value }));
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
            setFilter((current) => ({ ...current, code: isLoggedCode(value) ? value : undefined }));
          }}
        />
      </Group>
      {list}
    </Stack>
  );
}
