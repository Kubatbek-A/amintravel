import { Alert, Button, Center, Group, Loader, Paper, Stack, Text } from '@mantine/core';
import { IconInbox } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';

export interface ListQuery {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

export interface ListStateProps {
  query: ListQuery;
  /** Nothing to show: the explanation takes the place of an empty table. */
  empty: boolean;
  emptyTitle: string;
  emptyText?: string;
  emptyAction?: ReactNode;
  children: ReactNode;
}

/**
 * The four states of a list (stage 9, part 2): loading; a failure with «Повторить»; empty — what
 * will be here and, if there is one, what to do; otherwise the list. A list that loaded once keeps
 * showing what it has when a refresh in the background fails.
 */
export function ListState({
  query,
  empty,
  emptyTitle,
  emptyText,
  emptyAction,
  children,
}: ListStateProps) {
  const { t } = useTranslation();
  if (query.isPending) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (query.isError && empty) {
    return (
      <Alert color="red" role="alert">
        <Group justify="space-between" gap="sm">
          <Text size="sm">{errorMessage(query.error, t)}</Text>
          <Button size="xs" variant="white" color="red" onClick={() => void query.refetch()}>
            {t('ui.list.retry')}
          </Button>
        </Group>
      </Alert>
    );
  }
  if (empty) return <EmptyState title={emptyTitle} text={emptyText} action={emptyAction} />;
  return children;
}

/** What will be here, when there is nothing yet. */
export function EmptyState({
  title,
  text,
  action,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <Paper withBorder py="xl" px="md" data-empty-state>
      <Stack align="center" gap={6}>
        <IconInbox size={32} stroke={1.4} color="var(--mantine-color-gray-5)" aria-hidden />
        <Text fw={600}>{title}</Text>
        {text !== undefined && (
          <Text size="sm" c="dimmed" ta="center" maw={520}>
            {text}
          </Text>
        )}
        {action !== undefined && <Group mt="xs">{action}</Group>}
      </Stack>
    </Paper>
  );
}

export interface LoadMoreProps {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  /** Rows on screen now. */
  shown: number;
  /** All the rows there are, when the server says. */
  total?: number;
}

/**
 * «Показать ещё» under a list read by pages (useInfiniteQuery): in the middle, busy while the next
 * page loads, gone once there is none. The rows already shown stay where they are.
 */
export function LoadMore({
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  shown,
  total,
}: LoadMoreProps) {
  const { t } = useTranslation();
  if (!hasNextPage) return null;
  return (
    <Stack align="center" gap={4} py="sm">
      <Button variant="default" loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
        {t('ui.list.loadMore')}
      </Button>
      <Text size="xs" c="dimmed">
        {total === undefined
          ? t('ui.list.shown', { shown })
          : t('ui.list.shownOf', { shown, total })}
      </Text>
    </Stack>
  );
}
