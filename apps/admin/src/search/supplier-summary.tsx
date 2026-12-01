import type { SearchSupplierStatus } from '@amin/contracts';
import {
  Badge,
  Button,
  Checkbox,
  CloseButton,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PanelCurrency, SupplierSummary } from './panel-model.js';
import {
  failedReason,
  noneReason,
  partialReason,
  priceLines,
  supplierColor,
} from './panel-text.js';

/** A supplier's name as its label of the page: the colour of its variants. */
export function SupplierLabel({ name, color }: { name: string; color: string }) {
  return (
    <Badge color={color} variant="light" radius="sm" style={{ textTransform: 'none' }}>
      {name}
    </Badge>
  );
}

/**
 * The summary of the suppliers above the list (stage 10, part 45): three columns — those that found
 * tours, each with a tick (its variants in the list or not, without a new search), its cheapest
 * (opens that tour) and the number of its offers, «ответил не полностью» with why; «туров нет» with
 * why; «не ответил» with why.
 */
export function SupplierSummaryBlock({
  summary,
  order,
  hidden,
  currency,
  onToggle,
  onAll,
  onOpenOffer,
  onClose,
}: {
  summary: readonly SupplierSummary[];
  /** The codes of the suppliers in their order: the colours of the labels. */
  order: readonly string[];
  hidden: readonly string[];
  currency: PanelCurrency;
  onToggle: (supplier: string, shown: boolean) => void;
  onAll: (shown: boolean) => void;
  onOpenOffer: (offerId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const found = summary.filter((one) => one.column === 'found');
  const none = summary.filter((one) => one.column === 'none');
  const failed = summary.filter((one) => one.column === 'failed');
  const allShown = found.every((one) => !hidden.includes(one.status.supplier));
  const someShown = found.some((one) => !hidden.includes(one.status.supplier));
  const column = (title: string, children: ReactNode) => (
    <Stack gap={6}>
      <Title order={4} size="sm">
        {title}
      </Title>
      {children}
    </Stack>
  );
  const nobody = (
    <Text size="sm" c="dimmed">
      {t('search.panel.nobody')}
    </Text>
  );
  const nameOf = (status: SearchSupplierStatus) => (
    <SupplierLabel name={status.name} color={supplierColor(status.supplier, order)} />
  );
  return (
    <Paper withBorder p="sm" aria-label={t('search.panel.summary')} component="section">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md" style={{ flex: 1 }}>
          {column(
            t('search.panel.allSuppliers'),
            found.length === 0 ? (
              nobody
            ) : (
              <>
                <Checkbox
                  label={t('search.panel.all')}
                  checked={allShown}
                  indeterminate={!allShown && someShown}
                  onChange={(event) => onAll(event.currentTarget.checked)}
                />
                {found.map((one) => {
                  const price = one.best === null ? null : priceLines(one.best.price, currency, t);
                  const reason = one.partial ? partialReason(one.status, t) : null;
                  return (
                    <Stack key={one.status.supplier} gap={0}>
                      <Group gap={6} wrap="wrap" align="center">
                        <Checkbox
                          aria-label={one.status.name}
                          checked={!hidden.includes(one.status.supplier)}
                          onChange={(event) =>
                            onToggle(one.status.supplier, event.currentTarget.checked)
                          }
                        />
                        {nameOf(one.status)}
                        {one.best !== null && price !== null && (
                          <Button
                            size="compact-sm"
                            variant="subtle"
                            px={4}
                            onClick={() => onOpenOffer(one.best!.offer.id)}
                            aria-label={t('search.panel.bestOpen', {
                              name: one.status.name,
                              price: price.main,
                            })}
                          >
                            {t('search.panel.bestPrice', { price: price.main })}
                          </Button>
                        )}
                        <Text size="xs" c="dimmed">
                          {t('search.panel.offers', { count: one.offers })}
                        </Text>
                      </Group>
                      {one.partial && (
                        <Text size="xs" c="orange">
                          {reason === null
                            ? t('search.panel.partialNote')
                            : `${t('search.panel.partialNote')}: ${reason}`}
                        </Text>
                      )}
                    </Stack>
                  );
                })}
              </>
            ),
          )}
          {column(
            t('search.panel.none'),
            none.length === 0
              ? nobody
              : none.map((one) => (
                  <Stack key={one.status.supplier} gap={0}>
                    {nameOf(one.status)}
                    <Text size="xs" c="dimmed">
                      {noneReason(one.status, t)}
                    </Text>
                  </Stack>
                )),
          )}
          {column(
            t('search.panel.failedColumn'),
            failed.length === 0
              ? nobody
              : failed.map((one) => {
                  const reason = failedReason(one.status, t);
                  return (
                    <Stack key={one.status.supplier} gap={0}>
                      {nameOf(one.status)}
                      {reason !== null && (
                        <Text size="xs" c="red">
                          {reason}
                        </Text>
                      )}
                    </Stack>
                  );
                }),
          )}
        </SimpleGrid>
        <CloseButton aria-label={t('search.panel.summaryHide')} onClick={onClose} />
      </Group>
    </Paper>
  );
}

/**
 * Who has answered while the search runs (stage 10, part 45): the suppliers that have, with their
 * offers as they answered, and those still waited for.
 */
export function SearchRunning({
  answered,
  waiting,
}: {
  answered: readonly SearchSupplierStatus[];
  waiting: readonly string[];
}) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="sm" role="status" aria-live="polite">
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {answered.length === 0 ? t('search.panel.runningNone') : t('search.panel.running')}
        </Text>
        {answered.map((status) => (
          <Text key={status.supplier} size="sm">
            {status.outcome === 'failed'
              ? `${status.name}: ${t('search.panel.failedColumn').toLowerCase()}`
              : `${status.name}: ${t('search.panel.offers', { count: status.offers })}`}
          </Text>
        ))}
        {waiting.length > 0 && answered.length > 0 && (
          <Text size="sm" c="dimmed">
            {t('search.panel.waiting', { names: waiting.join(', ') })}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
