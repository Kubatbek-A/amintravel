import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Paper,
  Progress,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDay, formatDecimal } from '../format.js';
import { dollars } from './ai-text.js';
import { useAiToday, useUsage } from './use-ai.js';

/** Today against the daily limit, whether the AI answers, and who waits because it does not. */
function Today() {
  const { t } = useTranslation();
  const today = useAiToday(true);
  if (today.data === undefined) {
    return today.isError ? (
      <Alert color="red" role="alert">
        {errorMessage(today.error, t)}
      </Alert>
    ) : (
      <Loader aria-label={t('app.loading')} />
    );
  }
  const { data } = today;
  const share = data.dailyBudgetUsd === 0 ? 100 : (data.spentUsd / data.dailyBudgetUsd) * 100;
  return (
    <Paper withBorder p="md">
      <Stack gap="xs">
        <Group gap="xs">
          <Title order={3}>{t('ai.usage.todayTitle', { date: formatDay(data.date) })}</Title>
          <Badge variant="light" color={data.enabled ? 'green' : 'gray'}>
            {data.enabled ? t('ai.usage.enabled') : t('ai.usage.disabled')}
          </Badge>
        </Group>
        <Text>
          {t('ai.usage.spent', {
            spent: dollars(data.spentUsd),
            budget: dollars(data.dailyBudgetUsd),
          })}
        </Text>
        <Progress
          value={Math.min(100, share)}
          color={data.budgetSpent ? 'red' : 'blue'}
          aria-label={t('ai.usage.budgetBar')}
        />
        <Text size="sm" c="dimmed">
          {t('ai.usage.model', { model: data.model, effort: data.effort })}
        </Text>
        {data.budgetSpent && (
          <Text size="sm" c="red">
            {t('ai.usage.budgetSpent')}
          </Text>
        )}
        {(data.waiting.noKey > 0 || data.waiting.budget > 0) && (
          <Text size="sm">
            {t('ai.usage.waiting', { noKey: data.waiting.noKey, budget: data.waiting.budget })}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

/**
 * What the AI costs (spec, sections 9 «AI» and 15; stage 4, part 5): today against the daily
 * limit, then the last 30 days by day and model — passes, tokens and dollars, by the prices of the
 * models at the time of each pass.
 */
export function UsageTab() {
  const { t } = useTranslation();
  const usage = useUsage();
  let days: ReactNode;
  if (usage.data === undefined && !usage.isError) {
    days = (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (usage.data === undefined) {
    days = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(usage.error, t)}
        </Alert>
        <Button onClick={() => void usage.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const { from, to, totalUsd } = usage.data;
    days = (
      <Stack>
        <Text>
          {t('ai.usage.total', {
            from: formatDay(from),
            to: formatDay(to),
            total: dollars(totalUsd),
          })}
        </Text>
        {usage.data.days.length === 0 ? (
          <Text c="dimmed">{t('ai.usage.empty')}</Text>
        ) : (
          <Table.ScrollContainer minWidth={760}>
            <Table striped aria-label={t('ai.usage.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('ai.usage.date')}</Table.Th>
                  <Table.Th>{t('ai.usage.modelColumn')}</Table.Th>
                  <Table.Th>{t('ai.usage.runs')}</Table.Th>
                  <Table.Th>{t('ai.usage.input')}</Table.Th>
                  <Table.Th>{t('ai.usage.cacheRead')}</Table.Th>
                  <Table.Th>{t('ai.usage.cacheWrite')}</Table.Th>
                  <Table.Th>{t('ai.usage.output')}</Table.Th>
                  <Table.Th>{t('ai.usage.cost')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {usage.data.days.map((day) => (
                  <Table.Tr key={`${day.date}-${day.model}`}>
                    <Table.Td>{formatDay(day.date)}</Table.Td>
                    <Table.Td>{day.model}</Table.Td>
                    <Table.Td>{formatDecimal(day.runs, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.inputTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.cacheReadTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.cacheWriteTokens, 0)}</Table.Td>
                    <Table.Td>{formatDecimal(day.outputTokens, 0)}</Table.Td>
                    <Table.Td>{dollars(day.costUsd)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
    );
  }
  return (
    <Stack>
      <Today />
      <Title order={3}>{t('ai.usage.daysTitle')}</Title>
      {days}
    </Stack>
  );
}
