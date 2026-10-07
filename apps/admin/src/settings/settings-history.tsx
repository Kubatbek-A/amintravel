import { Alert, Button, Center, Loader, Stack, Table, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { formatHistoryValue, settingLabel } from './setting-text.js';
import { useSettingsHistory } from './use-settings.js';

/** Every change of the settings, newest first, a page at a time. */
export function SettingsHistory() {
  const { t } = useTranslation();
  const history = useSettingsHistory();

  let body: ReactNode;
  if (history.data === undefined && !history.isError) {
    body = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (history.data === undefined) {
    body = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(history.error, t)}
        </Alert>
        <Button onClick={() => void history.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = history.data.pages.flatMap((page) => page.entries);
    body =
      entries.length === 0 ? (
        <Text c="dimmed">{t('settings.history.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={640} w="100%">
            <Table striped aria-label={t('settings.history.title')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('settings.history.when')}</Table.Th>
                  <Table.Th>{t('settings.history.setting')}</Table.Th>
                  <Table.Th>{t('settings.history.from')}</Table.Th>
                  <Table.Th>{t('settings.history.to')}</Table.Th>
                  <Table.Th>{t('settings.history.who')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((entry) => (
                  <Table.Tr key={entry.id}>
                    <Table.Td>{formatDateTime(entry.createdAt)}</Table.Td>
                    <Table.Td>{settingLabel(entry.key, t)}</Table.Td>
                    <Table.Td>{formatHistoryValue(entry.key, entry.oldValue, t)}</Table.Td>
                    <Table.Td>{formatHistoryValue(entry.key, entry.newValue, t)}</Table.Td>
                    <Table.Td>{entry.managerName ?? t('settings.history.noManager')}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {history.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(history.error, t)}
            </Alert>
          )}
          {history.hasNextPage && (
            <Button
              variant="default"
              loading={history.isFetchingNextPage}
              onClick={() => void history.fetchNextPage()}
            >
              {t('settings.history.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Title order={3}>{t('settings.history.title')}</Title>
      {body}
    </Stack>
  );
}
