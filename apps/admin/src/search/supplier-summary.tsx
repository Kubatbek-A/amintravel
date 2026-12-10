import type { SearchRowsResponse, SearchSupplierStatus } from '@amin/contracts';
import {
  Badge,
  Button,
  Checkbox,
  CloseButton,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Skeleton,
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
import { SupplierRows } from './supplier-rows.js';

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
 * why; «не ответил» with why. Under them, for an administrator, what each supplier's answers held
 * (stage 10, part 83: `rows`).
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
  rows,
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
  /** What each supplier's answers held (stage 10, part 83): an administrator's; none — not shown. */
  rows?: SearchRowsResponse | undefined;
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
    <Paper
      withBorder
      p="sm"
      aria-label={t('search.panel.summary')}
      component="section"
      data-summary
    >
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
      {rows !== undefined && <SupplierRows rows={rows} order={order} />}
    </Paper>
  );
}

/**
 * The search running (stage 10, part 45; part 58 — the task, point 22): one strip of state — a mark
 * per supplier (ищет / ответил, N туров / не ответил), the tours found so far, that a search takes up
 * to 30 seconds; under it the shape of the cards to come.
 */
export function SearchRunning({
  answered,
  waiting,
}: {
  answered: readonly SearchSupplierStatus[];
  waiting: readonly string[];
}) {
  const { t } = useTranslation();
  const found = answered.reduce((sum, status) => sum + status.offers, 0);
  return (
    <Stack gap="sm">
      <Paper
        withBorder
        p="sm"
        role="status"
        aria-live="polite"
        aria-label={t('search.panel.runningTitle')}
      >
        <Stack gap={6}>
          <Group justify="space-between" gap="xs" wrap="wrap">
            <Group gap="xs">
              <Loader size="xs" aria-hidden />
              <Text size="sm" fw={600}>
                {t('search.panel.runningTitle')}
              </Text>
            </Group>
            <Text size="sm" c="dimmed">
              {t('search.panel.runningFound', { count: found })}
            </Text>
          </Group>
          <Group gap={6} wrap="wrap">
            {answered.map((status) => (
              <Badge
                key={status.supplier}
                variant="light"
                color={status.outcome === 'failed' ? 'red' : 'teal'}
                style={{ textTransform: 'none' }}
              >
                {status.outcome === 'failed'
                  ? t('search.panel.runningFailed', { name: status.name })
                  : t('search.panel.runningDone', { name: status.name, count: status.offers })}
              </Badge>
            ))}
            {waiting.map((name) => (
              <Badge
                key={name}
                variant="outline"
                color="gray"
                style={{ textTransform: 'none' }}
                leftSection={<Loader size={10} color="gray" aria-hidden />}
              >
                {t('search.panel.runningWait', { name })}
              </Badge>
            ))}
          </Group>
          <Text size="xs" c="dimmed">
            {t('search.panel.runningHint')}
          </Text>
        </Stack>
      </Paper>
      {Array.from({ length: 3 }, (_, at) => (
        <Paper key={at} withBorder p="md" aria-hidden>
          <Group align="flex-start" gap="md" wrap="nowrap">
            <Skeleton w={240} h={150} radius="md" visibleFrom="xs" />
            <Stack gap={8} style={{ flex: 1 }}>
              <Skeleton h={12} w={70} />
              <Skeleton h={20} w="60%" />
              <Skeleton h={12} w="40%" />
              <Skeleton h={12} w="90%" />
              <Skeleton h={12} w="80%" />
            </Stack>
            <Stack gap={8} align="flex-end" visibleFrom="sm">
              <Skeleton h={12} w={40} />
              <Skeleton h={24} w={120} />
              <Skeleton h={32} w={140} />
            </Stack>
          </Group>
        </Paper>
      ))}
    </Stack>
  );
}
