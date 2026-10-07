import type { Manager } from '@amin/contracts';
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
import { useCurrentManager } from '../auth/session.js';
import { formatDate } from '../format.js';
import { CreateManagerDialog } from '../managers/create-manager-dialog.js';
import { EditManagerDialog } from '../managers/edit-manager-dialog.js';
import { managersErrorMessage } from '../managers/managers-error.js';
import { ResetPasswordDialog } from '../managers/reset-password-dialog.js';
import { SwitchOffDialog } from '../managers/switch-off-dialog.js';
import { useManagers, useUpdateManager } from '../managers/use-managers.js';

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

/** The «Менеджеры» section: every account with its role and state. */
export function ManagersPage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const managers = useManagers();
  const switchOn = useUpdateManager();
  const [dialog, setDialog] = useState<Dialog>();
  const closeDialog = () => setDialog(undefined);

  // Only a list that never loaded blocks the page: a failed background refresh keeps the list
  // and any dialog open on it (a password shown once among them).
  if (managers.data === undefined && !managers.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (managers.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(managers.error, t)}
        </Alert>
        <Button onClick={() => void managers.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={2}>{t('managers.title')}</Title>
        <Button onClick={() => setDialog({ kind: 'create' })}>{t('managers.create.open')}</Button>
      </Group>
      {switchOn.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => switchOn.reset()}>
          {managersErrorMessage(switchOn.error, t)}
        </Alert>
      )}
      <Table.ScrollContainer minWidth={640}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('managers.name')}</Table.Th>
              <Table.Th>{t('managers.email')}</Table.Th>
              <Table.Th>{t('managers.role')}</Table.Th>
              <Table.Th>{t('managers.status')}</Table.Th>
              <Table.Th>{t('managers.createdAt')}</Table.Th>
              <Table.Th>{t('managers.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {managers.data.map((manager) => (
              <Table.Tr key={manager.id}>
                <Table.Td>
                  {manager.name}
                  {manager.id === me.data?.id && (
                    <Text span c="dimmed">
                      {' '}
                      {t('managers.you')}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>{manager.email}</Table.Td>
                <Table.Td>{t(`roles.${manager.role}`)}</Table.Td>
                <Table.Td>
                  <StatusBadges manager={manager} />
                </Table.Td>
                <Table.Td>{formatDate(manager.createdAt)}</Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <Button
                      size="xs"
                      variant="subtle"
                      onClick={() => setDialog({ kind: 'edit', manager })}
                    >
                      {t('managers.edit.open')}
                    </Button>
                    {/* An administrator does not switch themselves off or reset their own password. */}
                    {manager.id !== me.data?.id &&
                      (manager.active ? (
                        <Button
                          size="xs"
                          variant="subtle"
                          color="red"
                          onClick={() => setDialog({ kind: 'switchOff', manager })}
                        >
                          {t('managers.switchOff.open')}
                        </Button>
                      ) : (
                        <Button
                          size="xs"
                          variant="subtle"
                          loading={switchOn.isPending && switchOn.variables.id === manager.id}
                          onClick={() =>
                            switchOn.mutate({ id: manager.id, body: { active: true } })
                          }
                        >
                          {t('managers.switchOn')}
                        </Button>
                      ))}
                    {manager.id !== me.data?.id && (
                      <Button
                        size="xs"
                        variant="subtle"
                        onClick={() => setDialog({ kind: 'reset', manager })}
                      >
                        {t('managers.reset.open')}
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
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
    </Stack>
  );
}
