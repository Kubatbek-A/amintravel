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
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDate } from '../format.js';
import { useManagers } from '../managers/use-managers.js';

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
      <Title order={2}>{t('managers.title')}</Title>
      <Table.ScrollContainer minWidth={640}>
        <Table striped highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('managers.name')}</Table.Th>
              <Table.Th>{t('managers.email')}</Table.Th>
              <Table.Th>{t('managers.role')}</Table.Th>
              <Table.Th>{t('managers.status')}</Table.Th>
              <Table.Th>{t('managers.createdAt')}</Table.Th>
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
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
