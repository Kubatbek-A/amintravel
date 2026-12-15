import type { AnalyticsItemsQuery } from '@amin/contracts';
import { Alert, Anchor, Center, Group, Loader, Modal, Stack, Text } from '@mantine/core';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { customerHref } from '../crm/crm-address.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { useAnalyticsTranslation } from './analytics-i18n.js';
import { useAnalyticsItems } from './use-analytics.js';

/** A number opened: what the list asks, and its title. */
export interface OpenedList {
  query: AnalyticsItemsQuery;
  label: string;
}

/**
 * The customers behind a number (stage 10, part 105): a short list in a window, each name a link to
 * the card of the customer. The lists of the CRM have no filter by the days of a period, so the
 * window, not a jump to them.
 */
export function MetricList({
  opened,
  onClose,
}: {
  opened: OpenedList | null;
  onClose: () => void;
}) {
  const { t, common } = useAnalyticsTranslation();
  const list = useAnalyticsItems(opened?.query ?? null);
  return (
    <Modal
      opened={opened !== null}
      onClose={onClose}
      title={opened === null ? '' : t('list.title', { label: opened.label })}
      size="lg"
    >
      {list.data === undefined ? (
        list.isError ? (
          <Alert color="red" role="alert">
            {errorMessage(list.error, common)}
          </Alert>
        ) : (
          <Center py="md">
            <Loader aria-label={common('app.loading')} />
          </Center>
        )
      ) : list.data.items.length === 0 ? (
        <Text c="dimmed">{t('list.empty')}</Text>
      ) : (
        <Stack gap={6}>
          <Stack gap={6} component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {list.data.items.map((item, index) => (
              <Group
                key={`${item.customer.id}-${item.dealId ?? index}`}
                component="li"
                justify="space-between"
                wrap="nowrap"
                gap="xs"
              >
                <Stack gap={0} style={{ minWidth: 0 }}>
                  <Anchor component={Link} to={customerHref(item.customer.id)} onClick={onClose}>
                    {customerTitle(item.customer, common)}
                  </Anchor>
                  <Text size="xs" c="dimmed">
                    {formatDateTime(item.at)}
                  </Text>
                </Stack>
                {item.amount !== null && item.currency !== null && (
                  <Text size="sm" fw={600} style={{ flexShrink: 0 }}>
                    {t('list.amount', {
                      amount: formatDecimal(item.amount, 0),
                      currency: item.currency,
                    })}
                  </Text>
                )}
              </Group>
            ))}
          </Stack>
          {list.data.total > list.data.items.length && (
            <Text size="xs" c="dimmed">
              {t('list.more', { shown: list.data.items.length, total: list.data.total })}
            </Text>
          )}
        </Stack>
      )}
    </Modal>
  );
}
