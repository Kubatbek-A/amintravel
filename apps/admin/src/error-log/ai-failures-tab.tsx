import type { AiFailure } from '@amin/contracts';
import { Alert, Anchor, Badge, Button, Center, Loader, Stack, Table, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { useAiFailures } from './use-error-log.js';

/** What failed: the pass of a turn with its model, or a tool by its name. */
function whatFailed(failure: AiFailure, t: TFunction): string {
  return failure.kind === 'run'
    ? t('errorLog.ai.run', { model: failure.model ?? '—' })
    : t('errorLog.ai.tool', { tool: failure.tool ?? '—' });
}

/**
 * The failures of the AI (stage 4, part 5), newest first: the passes of turns that failed (the
 * model did not answer, its answer was cut, our code failed) and the calls of tools that ended
 * with an error (a supplier did not answer, a wrong argument). The code says what happened; the
 * conversation, a click away, shows what the customer saw. The customer is named by the name they
 * gave, never by their number.
 */
export function AiFailuresTab() {
  const { t } = useTranslation();
  const failures = useAiFailures();

  let list: ReactNode;
  if (failures.data === undefined && !failures.isError) {
    list = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (failures.data === undefined) {
    list = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(failures.error, t)}
        </Alert>
        <Button onClick={() => void failures.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const entries = failures.data.pages.flatMap((page) => page.failures);
    list =
      entries.length === 0 ? (
        <Text c="dimmed">{t('errorLog.ai.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <Table.ScrollContainer minWidth={720} w="100%">
            <Table striped aria-label={t('errorLog.ai.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('errorLog.ai.when')}</Table.Th>
                  <Table.Th>{t('errorLog.ai.what')}</Table.Th>
                  <Table.Th>{t('errorLog.ai.code')}</Table.Th>
                  <Table.Th>{t('errorLog.ai.conversation')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entries.map((failure) => (
                  <Table.Tr key={failure.id}>
                    <Table.Td>{formatDateTime(failure.occurredAt)}</Table.Td>
                    <Table.Td>{whatFailed(failure, t)}</Table.Td>
                    <Table.Td>
                      <Badge variant="light" color="red" style={{ textTransform: 'none' }}>
                        {failure.code}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Anchor component={Link} to={`/conversations/${failure.conversationId}`}>
                        {failure.customerName ?? t('errorLog.ai.openConversation')}
                      </Anchor>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {failures.isFetchNextPageError && (
            <Alert color="red" role="alert">
              {errorMessage(failures.error, t)}
            </Alert>
          )}
          {failures.hasNextPage && (
            <Button
              variant="default"
              loading={failures.isFetchingNextPage}
              onClick={() => void failures.fetchNextPage()}
            >
              {t('errorLog.ai.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Text c="dimmed">{t('errorLog.ai.intro')}</Text>
      {list}
    </Stack>
  );
}
