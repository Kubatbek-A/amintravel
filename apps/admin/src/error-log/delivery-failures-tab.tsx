import type { DeliveryFailure } from '@amin/contracts';
import { Alert, Anchor, Button, Center, Loader, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDateTime } from '../format.js';
import { DataTable } from '../ui/data-table.js';
import { useDeliveryFailures } from './use-error-log.js';

/** Who wrote the message: the AI, a manager in the panel, a manager from the phone. */
function writerOf(failure: DeliveryFailure, t: TFunction): string {
  if (failure.author === 'ai') return t('conversations.authors.ai');
  if (failure.author === 'manager') return failure.managerName ?? t('conversations.authors.phone');
  return t(`conversations.authors.${failure.author}`);
}

/**
 * The messages to customers that did not go out (stage 3, part 6), newest first: when, in whose
 * conversation, who wrote it and why it failed. The text stays in the conversation, a click away.
 */
export function DeliveryFailuresTab() {
  const { t } = useTranslation();
  const failures = useDeliveryFailures();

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
        <Text c="dimmed">{t('errorLog.deliveries.empty')}</Text>
      ) : (
        <Stack align="flex-start">
          <DataTable
            rows={entries}
            rowKey={(failure) => failure.messageId}
            label={t('errorLog.deliveries.table')}
            rowHref={(failure) => `/conversations/${failure.conversationId}`}
            columns={[
              {
                key: 'when',
                header: t('errorLog.deliveries.when'),
                width: 170,
                cell: (failure) => <Text size="sm">{formatDateTime(failure.occurredAt)}</Text>,
              },
              {
                key: 'conversation',
                header: t('errorLog.deliveries.conversation'),
                cell: (failure) => (
                  <Anchor
                    component={Link}
                    to={`/conversations/${failure.conversationId}`}
                    size="sm"
                  >
                    {customerTitle(failure.customer, t)}
                  </Anchor>
                ),
              },
              {
                key: 'author',
                header: t('errorLog.deliveries.author'),
                cell: (failure) => <Text size="sm">{writerOf(failure, t)}</Text>,
              },
              {
                key: 'reason',
                header: t('errorLog.deliveries.reason'),
                cell: (failure) => (
                  <Text size="sm">{failure.error ?? t('errorLog.deliveries.noReason')}</Text>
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
              {t('errorLog.deliveries.more')}
            </Button>
          )}
        </Stack>
      );
  }

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t('errorLog.deliveries.intro')}
      </Text>
      {list}
    </Stack>
  );
}
