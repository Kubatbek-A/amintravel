import {
  type OfferSummary,
  SEARCH_PAGE_SIZE,
  SearchErrorCode,
  type SearchResults,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Pagination,
  Paper,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime, formatDay, formatDecimal } from '../format.js';
import { EmptyState } from '../ui/list-state.js';
import { OfferDetailsModal } from './offer-details.js';
import { priceText, recheckText, supplierStatusText } from './search-text.js';
import { useRecheckOffer, useSearchOffersPage } from './use-search.js';

/** The text of a failed request of the results: a search or an offer that is gone has its own. */
function resultsErrorMessage(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, SearchErrorCode.offerNotFound)) {
    return t('search.errors.offerNotFound');
  }
  if (isApiRequestError(error, SearchErrorCode.searchNotFound)) {
    return t('search.errors.searchNotFound');
  }
  return errorMessage(error, t);
}

/** Places in the hotel and on the flights, and an instant confirmation. */
function PlacesCell({ offer }: { offer: OfferSummary }) {
  const { t } = useTranslation();
  const place = (key: 'hotelPlaces' | 'flightThere' | 'flightBack', value: string) => (
    <Text size="xs">{t(`search.results.${key}`, { value })}</Text>
  );
  return (
    <Stack gap={0}>
      {place('hotelPlaces', t(`search.availability.${offer.hotelAvailability}`))}
      {place('flightThere', t(`search.availability.${offer.flightThere}`))}
      {place('flightBack', t(`search.availability.${offer.flightBack}`))}
      {offer.instantConfirmation === true && (
        <Badge size="xs" color="green" variant="light">
          {t('search.results.instant')}
        </Badge>
      )}
    </Stack>
  );
}

/** «Перепроверить цену» and what it found. Each offer has its own. */
function RecheckCell({ offer }: { offer: OfferSummary }) {
  const { t } = useTranslation();
  const recheck = useRecheckOffer();
  const found = recheck.data === undefined ? undefined : recheckText(recheck.data, t);
  return (
    <Stack gap={4} align="flex-start">
      <Button
        size="xs"
        variant="light"
        loading={recheck.isPending}
        onClick={() => recheck.mutate(offer.id)}
      >
        {t('search.recheck.open')}
      </Button>
      {found && (
        <Text size="xs" c={found.color}>
          {found.text}
        </Text>
      )}
      {recheck.error && (
        <Text size="xs" c="red" role="alert">
          {resultsErrorMessage(recheck.error, t)}
        </Text>
      )}
    </Stack>
  );
}

function OfferRow({
  offer,
  supplierName,
  onOpen,
}: {
  offer: OfferSummary;
  supplierName: string;
  /** «Подробнее»: the card of the tour. */
  onOpen: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Table.Tr>
      <Table.Td>
        <Text fw={500}>{offer.hotel}</Text>
        <Text size="xs" c="dimmed">
          {offer.category ?? t('search.results.noStars')}
        </Text>
        <Button size="compact-xs" variant="subtle" px={0} onClick={() => onOpen(offer.id)}>
          {t('search.results.more')}
        </Button>
      </Table.Td>
      <Table.Td>{offer.resort}</Table.Td>
      <Table.Td>
        <Text size="sm">{offer.room}</Text>
        <Text size="xs" c="dimmed">
          {offer.meal}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text size="sm">{formatDay(offer.checkIn)}</Text>
        <Text size="xs" c="dimmed">
          {t('search.results.nights', { value: offer.nights })}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text fw={500}>{priceText(offer.price, offer.currency)}</Text>
        <Text size="xs" c="dimmed">
          {offer.priceKgs === null
            ? t('search.results.noKgs')
            : t('search.results.priceKgs', { value: formatDecimal(offer.priceKgs, 0) })}
        </Text>
      </Table.Td>
      <Table.Td>
        <PlacesCell offer={offer} />
      </Table.Td>
      <Table.Td>{supplierName}</Table.Td>
      <Table.Td>
        <RecheckCell offer={offer} />
      </Table.Td>
    </Table.Tr>
  );
}

/**
 * The budget was not applied to every offer (stage 4, part 7): which som rates were missing, and,
 * for an administrator, where they are set.
 */
function BudgetMissingAlert({ currencies }: { currencies: readonly string[] }) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  return (
    <Alert color="orange" title={t('search.results.budgetMissingTitle')}>
      <Stack gap={4}>
        <Text size="sm">
          {t('search.results.budgetMissing', { currencies: currencies.join(', ') })}
        </Text>
        {me.data?.role === 'admin' ? (
          <Anchor component={Link} to="/settings/business" size="sm">
            {t('search.results.budgetMissingSettings')}
          </Anchor>
        ) : (
          <Text size="sm">{t('search.results.budgetMissingAsk')}</Text>
        )}
      </Stack>
    </Alert>
  );
}

/**
 * The results of a search: whether they may be incomplete and how each supplier answered, whether
 * the budget applied to every offer, then the offers by price, a page at a time (the first came
 * with the search, the others are asked for), each with its recheck and its card.
 */
export function SearchResultsView({ results }: { results: SearchResults }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState<string>();
  const later = useSearchOffersPage(results.searchId, page);
  const pages = Math.max(1, Math.ceil(results.total / SEARCH_PAGE_SIZE));
  const changing = page > 1 && (later.isPending || later.isPlaceholderData);
  const offers = page === 1 ? results.offers : (later.data?.offers ?? []);
  const names = new Map(results.suppliers.map((status) => [status.supplier, status.name]));

  const statuses = (
    <Paper
      withBorder
      px="sm"
      py={6}
      pos="sticky"
      top={0}
      bg={results.partial ? 'var(--mantine-color-yellow-light)' : 'var(--mantine-color-body)'}
      style={{ zIndex: 3 }}
      role={results.partial ? 'alert' : undefined}
      aria-label={t('search.results.suppliers')}
    >
      <Group gap="xs" wrap="wrap" align="baseline">
        {results.partial && (
          <Text size="sm" fw={600}>
            {t('search.results.partial')}
          </Text>
        )}
        {results.suppliers.map((status) => (
          <Text key={status.supplier} size="sm" c={results.partial ? undefined : 'dimmed'}>
            {supplierStatusText(status, t)}
          </Text>
        ))}
      </Group>
    </Paper>
  );
  const pager = (top: boolean) =>
    pages > 1 ? (
      <Pagination
        total={pages}
        value={page}
        onChange={setPage}
        size={top ? 'sm' : 'md'}
        // The pager above the table repeats the one under it: its pages are named apart.
        getItemProps={
          top
            ? (item) => ({ 'aria-label': t('search.results.pageTop', { page: item }) })
            : undefined
        }
      />
    ) : null;

  return (
    <Stack gap="sm">
      {statuses}
      {results.budgetMissingRates !== undefined && results.budgetMissingRates.length > 0 && (
        <BudgetMissingAlert currencies={results.budgetMissingRates} />
      )}
      {results.cached && (
        <Text size="sm" c="dimmed">
          {t('search.results.cached', { date: formatDateTime(results.searchedAt) })}
        </Text>
      )}
      {results.total === 0 ? (
        <EmptyState title={t('search.results.empty')} />
      ) : (
        <>
          <Group justify="space-between" align="center">
            <Text fw={600}>{t('search.results.found', { value: results.total })}</Text>
            <Box visibleFrom="sm">{pager(true)}</Box>
          </Group>
          {later.isError && page > 1 && (
            <Alert color="red" role="alert">
              {resultsErrorMessage(later.error, t)}
            </Alert>
          )}
          {changing ? (
            <Group justify="center" py="xl">
              <Loader aria-label={t('app.loading')} />
            </Group>
          ) : (
            <Table.ScrollContainer minWidth={1000} type="native">
              <Table striped aria-label={t('search.results.title')}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t('search.results.hotel')}</Table.Th>
                    <Table.Th>{t('search.results.resort')}</Table.Th>
                    <Table.Th>{t('search.results.room')}</Table.Th>
                    <Table.Th>{t('search.results.dates')}</Table.Th>
                    <Table.Th>{t('search.results.price')}</Table.Th>
                    <Table.Th>{t('search.results.places')}</Table.Th>
                    <Table.Th>{t('search.results.supplier')}</Table.Th>
                    <Table.Th>{t('search.results.recheck')}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {offers.map((offer) => (
                    <OfferRow
                      key={offer.id}
                      offer={offer}
                      supplierName={names.get(offer.supplier) ?? offer.supplier}
                      onOpen={setOpened}
                    />
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          {pages > 1 && <Group justify="center">{pager(false)}</Group>}
        </>
      )}
      <OfferDetailsModal offerId={opened} onClose={() => setOpened(undefined)} />
    </Stack>
  );
}
