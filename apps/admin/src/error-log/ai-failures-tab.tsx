import type { AiFailure } from '@amin/contracts';
import { Alert, Anchor, Badge, Button, Center, Loader, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { DataTable } from '../ui/data-table.js';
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
          <DataTable
            rows={entries}
            rowKey={(failure) => failure.id}
            label={t('errorLog.ai.table')}
            rowHref={(failure) => `/conversations/${failure.conversationId}`}
            columns={[
              {
                key: 'when',
                header: t('errorLog.ai.when'),
                width: 170,
                cell: (failure) => <Text size="sm">{formatDateTime(failure.occurredAt)}</Text>,
              },
              {
                key: 'what',
                header: t('errorLog.ai.what'),
                cell: (failure) => <Text size="sm">{whatFailed(failure, t)}</Text>,
              },
              {
                key: 'code',
                header: t('errorLog.ai.code'),
                cell: (failure) => (
                  <Badge variant="light" color="red">
                    {failure.code}
                  </Badge>
                ),
              },
              {
                key: 'conversation',
                header: t('errorLog.ai.conversation'),
                cell: (failure) => (
                  <Anchor
                    component={Link}
                    to={`/conversations/${failure.conversationId}`}
                    size="sm"
                  >
                    {failure.customerName ?? t('errorLog.ai.openConversation')}
                  </Anchor>
                ),
              },
            ]}
          />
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
      <Text size="sm" c="dimmed">
        {t('errorLog.ai.intro')}
      </Text>
      {list}
    </Stack>
  );
}
