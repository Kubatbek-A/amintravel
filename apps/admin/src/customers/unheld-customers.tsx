import { UNHELD_LEAD_MINUTES } from '@amin/contracts';
import { Alert, Anchor, Badge, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getUnheldCustomers } from '../api/customers.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { formatDateTime } from '../format.js';
import { Responsible, UNHELD_KEY } from './responsible.js';

/** How often the list and the count of the menu are read again. */
const UNHELD_REFRESH_MS = 60_000;

/** «Без ответственного» (stage 10, part 57): the customers nobody holds who wait for a manager. */
export function useUnheldCustomers(enabled = true) {
  return useQuery({
    enabled,
    queryKey: UNHELD_KEY,
    queryFn: ({ signal }) => getUnheldCustomers(signal),
    refetchInterval: UNHELD_REFRESH_MS,
  });
}

/**
 * The list «Без ответственного» of «Сегодня» (stage 10, part 57; task 10, items 5 and 12): each
 * customer with why they wait and since when, «Открыть» and «Взять себе»; above it, how many wait
 * with a lead longer than UNHELD_LEAD_MINUTES of the hours of work. Nothing when nobody waits.
 */
export function UnheldCustomers() {
  const { t } = useTranslation();
  const unheld = useUnheldCustomers();
  const data = unheld.data;
  if (data === undefined || data.count === 0) return null;
  return (
    <Paper withBorder p="sm">
      <Stack gap="xs">
        <Group gap="xs">
          <Title order={4}>{t('responsible.unheld.title')}</Title>
          <Badge color="orange" variant="light">
            {data.count}
          </Badge>
        </Group>
        {data.overdue > 0 && (
          <Alert color="red" role="alert">
            {t('responsible.unheld.overdue', {
              minutes: UNHELD_LEAD_MINUTES,
              count: data.overdue,
            })}
          </Alert>
        )}
        <Stack gap={6} role="list" aria-label={t('responsible.unheld.title')}>
          {data.customers.map((item) => (
            <Group
              key={item.customer.id}
              role="listitem"
              justify="space-between"
              wrap="wrap"
              gap="xs"
            >
              <Stack gap={0} style={{ minWidth: 0, flex: '1 1 14rem' }}>
                <Text fw={600} size="sm" c={item.overdue ? 'red' : undefined}>
                  {customerTitle(item.customer, t)}
                </Text>
                <Text size="xs" c="dimmed">
                  {t(`responsible.unheld.${item.reason}`)} ·{' '}
                  {t('responsible.unheld.since', { time: formatDateTime(item.since) })}
                </Text>
              </Stack>
              <Group gap="xs" wrap="nowrap">
                {(item.conversationId !== null || item.dealId !== null) && (
                  <Anchor
                    component={Link}
                    size="sm"
                    to={
                      item.conversationId !== null
                        ? `/conversations/${item.conversationId}`
                        : `/deals?deal=${item.dealId}`
                    }
                  >
                    {t('responsible.unheld.open')}
                  </Anchor>
                )}
                <Responsible customerId={item.customer.id} holder={null} compact />
              </Group>
            </Group>
          ))}
        </Stack>
      </Stack>
    </Paper>
  );
}
