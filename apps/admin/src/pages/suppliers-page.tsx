import type { SupplierView } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Stack,
  Switch,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { IconDots, IconPercentage, IconRefresh } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

const HEALTH_COLOR: Record<SupplierHealth, string> = {
  working: 'green',
  broken: 'red',
  failed: 'orange',
  empty: 'gray',
};

/** The supplier: its name, its code, whether the server has its address and token. */
function SupplierCell({ supplier }: { supplier: SupplierView }) {
  const { t } = useTranslation();
  return (
    <Stack gap={4} align="flex-start">
      <Text fw={600} size="sm">
        {supplier.name}
      </Text>
      <Text size="xs" c="dimmed">
        {supplier.code}
      </Text>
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
    </Stack>
  );
}

/** What switching off is about to do, asked before it is done. */
type Asked = { supplier: SupplierView; what: 'enabled' | 'hotelDetails' };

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
  const [asked, setAsked] = useState<Asked>();

  // One change at a time: a second switch elsewhere waits for the first.
  const busyElsewhere = (supplier: SupplierView) =>
    update.isPending && update.variables.id !== supplier.id;
  const change = (supplier: SupplierView, what: Asked['what'], on: boolean) => {
    // Switching off asks first; switching on is done at once.
    if (!on) setAsked({ supplier, what });
    else update.mutate({ id: supplier.id, body: { [what]: true } });
  };

  const columns: Column<SupplierView>[] = [
    {
      key: 'supplier',
      header: t('suppliers.supplier'),
      width: 200,
      cell: (supplier) => <SupplierCell supplier={supplier} />,
    },
    {
      key: 'catalog',
      header: t('suppliers.catalog'),
      cell: (supplier) => <CatalogCell supplier={supplier} />,
    },
    {
      key: 'enabled',
      header: t('suppliers.enabledColumn'),
      width: 110,
      cell: (supplier) => (
        <Switch
          aria-label={t('suppliers.enabledSwitch', { name: supplier.name })}
          checked={supplier.enabled}
          disabled={busyElsewhere(supplier)}
          onChange={(event) => change(supplier, 'enabled', event.currentTarget.checked)}
        />
      ),
    },
    {
      key: 'hotelDetails',
      header: (
        <Tooltip label={t('suppliers.hotelDetails.hint')} multiline w={320}>
          <span>{t('suppliers.hotelDetails.column')}</span>
        </Tooltip>
      ),
      width: 130,
      cell: (supplier) => (
        <Switch
          aria-label={t('suppliers.hotelDetails.switch', { name: supplier.name })}
          checked={supplier.hotelDetails}
          disabled={busyElsewhere(supplier)}
          onChange={(event) => change(supplier, 'hotelDetails', event.currentTarget.checked)}
        />
      ),
    },
    {
      key: 'commission',
      header: t('suppliers.commission'),
      from: 1200,
      width: 110,
      cell: (supplier) => (
        <Text size="sm">
          {supplier.commissionPercent === null
            ? t('suppliers.noCommission')
            : t('suppliers.percent', { value: formatDecimal(supplier.commissionPercent) })}
        </Text>
      ),
    },
    {
      key: 'menu',
      header: <VisuallyHidden>{t('suppliers.actions')}</VisuallyHidden>,
      width: 52,
      cell: (supplier) => (
        <Menu position="bottom-end">
          <Menu.Target>
            <ActionIcon
              aria-label={t('suppliers.menu', { name: supplier.name })}
              loading={sync.isPending && sync.variables === supplier.id}
            >
              <IconDots size={18} aria-hidden />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={<IconRefresh size={16} aria-hidden />}
              disabled={!supplier.configured}
              onClick={() => sync.mutate(supplier.id)}
            >
              {t('suppliers.sync.open')}
            </Menu.Item>
            <Menu.Item
              leftSection={<IconPercentage size={16} aria-hidden />}
              onClick={() => setEditing(supplier)}
            >
              {t('suppliers.edit.open')}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      ),
    },
  ];

  return (
    <Page title={t('suppliers.title')} description={t('suppliers.intro')}>
      {suppliers.data !== undefined && suppliers.data.unusedEnvIndexes.length > 0 && (
        <Alert color="yellow">
          {t('suppliers.unusedEnv', {
            variables: suppliers.data.unusedEnvIndexes
              .map((index) => `SUPPLIER_${index}_*`)
              .join(', '),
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
      <ListState
        query={suppliers}
        empty={(suppliers.data?.suppliers.length ?? 0) === 0}
        emptyTitle={t('suppliers.empty')}
      >
        <DataTable
          rows={suppliers.data?.suppliers ?? []}
          rowKey={(supplier) => supplier.id}
          columns={columns}
          label={t('suppliers.title')}
          dimmed={(supplier) => !supplier.enabled}
        />
      </ListState>
      {editing && (
        <CommissionDialog
          key={editing.id}
          supplier={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {asked && (
        <Modal
          opened
          onClose={() => setAsked(undefined)}
          title={t(`suppliers.confirmOff.${asked.what}.title`, { name: asked.supplier.name })}
        >
          <Stack>
            <Text size="sm">{t(`suppliers.confirmOff.${asked.what}.text`)}</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={() => setAsked(undefined)}>
                {t('suppliers.confirmOff.cancel')}
              </Button>
              <Button
                color="red"
                onClick={() => {
                  update.mutate({ id: asked.supplier.id, body: { [asked.what]: false } });
                  setAsked(undefined);
                }}
              >
                {t('suppliers.confirmOff.submit')}
              </Button>
            </Group>
          </Stack>
        </Modal>
      )}
    </Page>
  );
}
