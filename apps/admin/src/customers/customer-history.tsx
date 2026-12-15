import {
  CUSTOMER_SOURCES,
  type CustomerCard,
  type CustomerChangeView,
  formatPhoneNumber,
  NOT_CUSTOMER_KINDS,
} from '@amin/contracts';
import { Paper, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useDealsTranslation } from '../deals/deals-i18n.js';
import { formatDateTime, formatDay } from '../format.js';

/**
 * A value of the history as a manager reads it: a number with `+`, a source by its name, the kind
 * of «Не клиент» by its name (stage 10, part 106: `common` — the texts of the panel).
 */
function valueText(
  change: CustomerChangeView,
  value: string | null,
  t: TFunction<'deals'>,
  common: TFunction,
): string {
  if (value === null) return t('customer.history.emptyValue');
  switch (change.field) {
    case 'notCustomer': {
      const kind = NOT_CUSTOMER_KINDS.find((code) => code === value);
      return kind === undefined ? value : common(`notCustomer.kinds.${kind}`);
    }
    case 'phones':
      return value
        .split(', ')
        .map((phone) => formatPhoneNumber(phone))
        .join(', ');
    case 'source': {
      const source = CUSTOMER_SOURCES.find((code) => code === value);
      return source === undefined ? value : t(`sources.${source}`);
    }
    case 'birthday':
      return formatDay(value);
    case 'instagram':
      return `@${value}`;
    case 'archived':
    case 'aiOff':
      return value === 'true' ? t('customer.history.yes') : t('customer.history.no');
    default:
      return value;
  }
}

/** What one entry says: the field, then what was and what is. */
function lineOf(
  change: CustomerChangeView,
  t: TFunction<'deals'>,
  common: TFunction,
): { title: string; rest: string[] } {
  if (change.field === 'created') return { title: t('customer.history.created'), rest: [] };
  // The customer in the archive wrote again: the system took them out of it.
  if (change.field === 'archived' && change.manager === null && change.after === 'false') {
    return { title: t('customer.history.returnedFromArchive'), rest: [] };
  }
  if (change.field === 'note') {
    if (change.before === null) {
      return { title: t('customer.history.noteAdded'), rest: [change.after ?? ''] };
    }
    if (change.after === null) {
      return { title: t('customer.history.noteRemoved'), rest: [change.before] };
    }
    return {
      title: t('customer.history.noteChanged'),
      rest: [
        t('customer.history.was', { value: change.before }),
        t('customer.history.now', { value: change.after }),
      ],
    };
  }
  return {
    title: t(`customer.history.fields.${change.field}`),
    rest: [
      t('customer.history.was', { value: valueText(change, change.before, t, common) }),
      t('customer.history.now', { value: valueText(change, change.after, t, common) }),
    ],
  };
}

/**
 * The history of a customer (stage 10, part 46; task 3, item 4): who, when, what was and what is,
 * newest first. The texts are the managers' and the customer's: shown here, never logged.
 */
export function CustomerHistory({ card }: { card: CustomerCard }) {
  const { t, common } = useDealsTranslation();
  if (card.changes.length === 0) return <Text c="dimmed">{t('customer.history.empty')}</Text>;
  return (
    <Stack gap="xs" component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {card.changes.map((change) => {
        const line = lineOf(change, t, common);
        return (
          <Paper key={change.id} component="li" withBorder p="xs">
            <Text size="xs" c="dimmed">
              {t('customer.history.by', {
                who: change.manager?.name ?? t('customer.history.system'),
                date: formatDateTime(change.at),
              })}
            </Text>
            <Text size="sm" fw={500}>
              {line.title}
            </Text>
            {line.rest.map((text, index) => (
              <Text
                key={index}
                size="sm"
                style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
              >
                {text}
              </Text>
            ))}
          </Paper>
        );
      })}
    </Stack>
  );
}
