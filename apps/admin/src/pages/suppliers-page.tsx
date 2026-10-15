import type { SupplierView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDecimal } from '../format.js';
import { CommissionDialog } from '../suppliers/commission-dialog.js';
import {
  catalogLines,
  type SupplierHealth,
  supplierHealth,
  syncResultText,
  syncStateText,
} from '../suppliers/supplier-text.js';
import { suppliersErrorMessage } from '../suppliers/suppliers-error.js';
import { useSuppliers, useSyncSupplier, useUpdateSupplier } from '../suppliers/use-suppliers.js';

const HEALTH_COLOR: Record<SupplierHealth, string> = {
  working: 'green',
  broken: 'red',
  failed: 'orange',
  empty: 'gray',
};

/** Configured or not, switched on or not. */
function ConnectionCell({ supplier }: { supplier: SupplierView }) {
  const { t } = useTranslation();
  return (
    <Stack gap={4} align="flex-start">
      {supplier.configured ? (
        <Badge color="green" variant="light">
          {t('suppliers.configured')}
        </Badge>
      ) : (
        <>
          <Badge color="gray" variant="light">
            {t('suppliers.notConfigured')}
          </Badge>
          <Text size="xs" c="dimmed">
            {t('suppliers.notConfiguredHint', { index: supplier.envIndex })}
          </Text>
        </>
      )}
      <Badge color={supplier.enabled ? 'blue' : 'gray'} variant="outline">
        {supplier.enabled ? t('suppliers.enabled') : t('suppliers.disabled')}
      </Badge>
      <Text
        size="xs"
        c={supplier.hotelDetails ? undefined : 'dimmed'}
        title={t('suppliers.hotelDetails.hint')}
      >
        {supplier.hotelDetails ? t('suppliers.hotelDetails.on') : t('suppliers.hotelDetails.off')}
      </Text>
    </Stack>
  );
}

/** How the catalog is: a badge, then a line for each fact; the sync in the queue, if any. */
function CatalogCell({ supplier }: { supplier: SupplierView }) {
  const { t } = useTranslation();
  const health = supplierHealth(supplier);
  const { job } = supplier.catalog;
  return (
    <Stack gap={2} align="flex-start">
      <Badge color={HEALTH_COLOR[health]} variant="light">
        {t(`suppliers.state.${health}`)}
      </Badge>
      {catalogLines(supplier, t).map((line) => (
        <Text key={line} size="sm">
          {line}
        </Text>
      ))}
      {job !== null && (
        <Text size="sm" c="blue">
          {syncStateText(job, t)}
        </Text>
      )}
    </Stack>
  );
}

/**
 * The «Поставщики» section: each supplier with its connection, its catalog and the sync in the
 * queue; switching on and off, the commission, «Обновить каталог». While a sync is in the queue
 * the list refreshes itself (useSuppliers).
 */
export function SuppliersPage() {
  const { t } = useTranslation();
  const suppliers = useSuppliers();
  const update = useUpdateSupplier();
  const sync = useSyncSupplier();
  const [editing, setEditing] = useState<SupplierView>();

  // Only a list that never loaded blocks the page: a failed background refresh keeps it.
  if (suppliers.data === undefined && !suppliers.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (suppliers.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(suppliers.error, t)}
        </Alert>
        <Button onClick={() => void suppliers.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const { unusedEnvIndexes } = suppliers.data;

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('suppliers.title')}</Title>
        <Text c="dimmed">{t('suppliers.intro')}</Text>
      </Stack>
      {unusedEnvIndexes.length > 0 && (
        <Alert color="yellow">
          {t('suppliers.unusedEnv', {
            variables: unusedEnvIndexes.map((index) => `SUPPLIER_${index}_*`).join(', '),
          })}
        </Alert>
      )}
      {update.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => update.reset()}>
          {suppliersErrorMessage(update.error, t)}
        </Alert>
      )}
      {sync.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => sync.reset()}>
          {suppliersErrorMessage(sync.error, t)}
        </Alert>
      )}
      {sync.data && (
        <Alert color="blue" role="status" withCloseButton onClose={() => sync.reset()}>
          {syncResultText(sync.data, t)}
        </Alert>
      )}
      <Table.ScrollContainer minWidth={900}>
        <Table striped aria-label={t('suppliers.title')} verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('suppliers.supplier')}</Table.Th>
              <Table.Th>{t('suppliers.connection')}</Table.Th>
              <Table.Th>{t('suppliers.catalog')}</Table.Th>
              <Table.Th>{t('suppliers.commission')}</Table.Th>
              <Table.Th>{t('suppliers.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {suppliers.data.suppliers.map((supplier) => (
              <Table.Tr key={supplier.id}>
                <Table.Td>
                  <Text fw={500}>{supplier.name}</Text>
                  <Text size="xs" c="dimmed">
                    {supplier.code}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <ConnectionCell supplier={supplier} />
                </Table.Td>
                <Table.Td>
                  <CatalogCell supplier={supplier} />
                </Table.Td>
                <Table.Td>
                  {supplier.commissionPercent === null
                    ? t('suppliers.noCommission')
                    : t('suppliers.percent', { value: formatDecimal(supplier.commissionPercent) })}
                </Table.Td>
                <Table.Td>
                  <Stack gap={4} align="flex-start">
                    <Button
                      size="xs"
                      variant="light"
                      disabled={!supplier.configured}
                      loading={sync.isPending && sync.variables === supplier.id}
                      onClick={() => sync.mutate(supplier.id)}
                    >
                      {t('suppliers.sync.open')}
                    </Button>
                    <Group gap={4} wrap="nowrap">
                      <Button
                        size="xs"
                        variant="subtle"
                        color={supplier.enabled ? 'red' : undefined}
                        // One change at a time: a second click elsewhere waits for the first.
                        disabled={update.isPending && update.variables.id !== supplier.id}
                        loading={
                          update.isPending &&
                          update.variables.id === supplier.id &&
                          update.variables.body.enabled !== undefined
                        }
                        onClick={() =>
                          update.mutate({ id: supplier.id, body: { enabled: !supplier.enabled } })
                        }
                      >
                        {supplier.enabled ? t('suppliers.switchOff') : t('suppliers.switchOn')}
                      </Button>
                      <Button size="xs" variant="subtle" onClick={() => setEditing(supplier)}>
                        {t('suppliers.edit.open')}
                      </Button>
                    </Group>
                    <Button
                      size="xs"
                      variant="subtle"
                      disabled={update.isPending && update.variables.id !== supplier.id}
                      loading={
                        update.isPending &&
                        update.variables.id === supplier.id &&
                        update.variables.body.hotelDetails !== undefined
                      }
                      onClick={() =>
                        update.mutate({
                          id: supplier.id,
                          body: { hotelDetails: !supplier.hotelDetails },
                        })
                      }
                    >
                      {supplier.hotelDetails
                        ? t('suppliers.hotelDetails.switchOff')
                        : t('suppliers.hotelDetails.switchOn')}
                    </Button>
                  </Stack>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {editing && (
        <CommissionDialog
          key={editing.id}
          supplier={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Stack>
  );
}
