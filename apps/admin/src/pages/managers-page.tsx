import type { Manager } from '@amin/contracts';
import { ActionIcon, Alert, Badge, Button, Group, Menu, Text, VisuallyHidden } from '@mantine/core';
import {
  IconDots,
  IconKey,
  IconPencil,
  IconPlus,
  IconUserCheck,
  IconUserOff,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCurrentManager } from '../auth/session.js';
import { formatDate } from '../format.js';
import { CreateManagerDialog } from '../managers/create-manager-dialog.js';
import { EditManagerDialog } from '../managers/edit-manager-dialog.js';
import { managersErrorMessage } from '../managers/managers-error.js';
import { ResetPasswordDialog } from '../managers/reset-password-dialog.js';
import { SwitchOffDialog } from '../managers/switch-off-dialog.js';
import { useManagers, useUpdateManager } from '../managers/use-managers.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState } from '../ui/list-state.js';
import { Page } from '../ui/page.js';

type Dialog =
  { kind: 'create' } | { kind: 'edit' | 'switchOff' | 'reset'; manager: Manager } | undefined;

function StatusBadges({ manager }: { manager: Manager }) {
  const { t } = useTranslation();
  return (
    <Group gap={4}>
      {manager.active ? (
        <Badge color="green" variant="light">
          {t('managers.active')}
        </Badge>
      ) : (
        <Badge color="gray" variant="light">
          {t('managers.inactive')}
        </Badge>
      )}
      {manager.active && manager.mustChangePassword && (
        <Badge color="yellow" variant="light">
          {t('managers.mustChangePassword')}
        </Badge>
      )}
    </Group>
  );
}

/**
 * The «Менеджеры» section: every account with its role and state (stage 9, part 2: the switched
 * off ones dimmed and at the bottom; a click on a row opens its dialog, its actions are in the menu
 * «⋯» of the row).
 */
export function ManagersPage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const managers = useManagers();
  const switchOn = useUpdateManager();
  const [dialog, setDialog] = useState<Dialog>();
  const closeDialog = () => setDialog(undefined);
  // The accounts that work first; the switched-off ones after them, each part as the server gave it.
  const rows = [...(managers.data ?? [])].sort((a, b) => Number(b.active) - Number(a.active));

  const columns: Column<Manager>[] = [
    {
      key: 'name',
      header: t('managers.name'),
      cell: (manager) => (
        <>
          <Text size="sm" fw={500}>
            {manager.name}
            {manager.id === me.data?.id && (
              <Text span c="dimmed" size="sm">
                {' '}
                {t('managers.you')}
              </Text>
            )}
          </Text>
          <Text size="xs" c="dimmed" ff="monospace">
            {manager.username}
          </Text>
        </>
      ),
    },
    {
      key: 'role',
      header: t('managers.role'),
      cell: (manager) => <Text size="sm">{t(`roles.${manager.role}`)}</Text>,
    },
    {
      key: 'status',
      header: t('managers.status'),
      cell: (manager) => <StatusBadges manager={manager} />,
    },
    {
      key: 'createdAt',
      header: t('managers.createdAt'),
      from: 1200,
      cell: (manager) => <Text size="sm">{formatDate(manager.createdAt)}</Text>,
    },
    {
      key: 'menu',
      header: <VisuallyHidden>{t('managers.actions')}</VisuallyHidden>,
      width: 52,
      cell: (manager) => {
        const self = manager.id === me.data?.id;
        return (
          <Menu position="bottom-end">
            <Menu.Target>
              <ActionIcon
                aria-label={t('managers.menu', { name: manager.name })}
                loading={switchOn.isPending && switchOn.variables.id === manager.id}
              >
                <IconDots size={18} aria-hidden />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item
                leftSection={<IconPencil size={16} aria-hidden />}
                onClick={() => setDialog({ kind: 'edit', manager })}
              >
                {t('managers.edit.open')}
              </Menu.Item>
              {/* An administrator does not switch themselves off or reset their own password. */}
              {!self && (
                <Menu.Item
                  leftSection={<IconKey size={16} aria-hidden />}
                  onClick={() => setDialog({ kind: 'reset', manager })}
                >
                  {t('managers.reset.open')}
                </Menu.Item>
              )}
              {!self && manager.active && (
                <>
                  <Menu.Divider />
                  <Menu.Item
                    color="red"
                    leftSection={<IconUserOff size={16} aria-hidden />}
                    onClick={() => setDialog({ kind: 'switchOff', manager })}
                  >
                    {t('managers.switchOff.open')}
                  </Menu.Item>
                </>
              )}
              {!self && !manager.active && (
                <Menu.Item
                  leftSection={<IconUserCheck size={16} aria-hidden />}
                  onClick={() => switchOn.mutate({ id: manager.id, body: { active: true } })}
                >
                  {t('managers.switchOn')}
                </Menu.Item>
              )}
            </Menu.Dropdown>
          </Menu>
        );
      },
    },
  ];

  return (
    <Page
      title={t('managers.title')}
      description={t('managers.intro')}
      actions={
        <Button
          leftSection={<IconPlus size={16} aria-hidden />}
          onClick={() => setDialog({ kind: 'create' })}
          data-manager-new
        >
          {t('managers.create.open')}
        </Button>
      }
    >
      {switchOn.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => switchOn.reset()}>
          {managersErrorMessage(switchOn.error, t)}
        </Alert>
      )}
      <ListState query={managers} empty={rows.length === 0} emptyTitle={t('managers.empty')}>
        <DataTable
          rows={rows}
          rowKey={(manager) => manager.id}
          columns={columns}
          label={t('managers.title')}
          dimmed={(manager) => !manager.active}
          onRowClick={(manager) => setDialog({ kind: 'edit', manager })}
        />
      </ListState>
      <CreateManagerDialog opened={dialog?.kind === 'create'} onClose={closeDialog} />
      {dialog?.kind === 'edit' && (
        <EditManagerDialog
          key={dialog.manager.id}
          manager={dialog.manager}
          isSelf={dialog.manager.id === me.data?.id}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'switchOff' && (
        <SwitchOffDialog manager={dialog.manager} onClose={closeDialog} />
      )}
      {dialog?.kind === 'reset' && (
        <ResetPasswordDialog manager={dialog.manager} onClose={closeDialog} />
      )}
    </Page>
  );
}
