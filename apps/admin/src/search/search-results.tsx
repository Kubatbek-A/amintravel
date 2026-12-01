import {
  MEAL_CLASSES,
  type MealClass,
  type PanelCharges,
  SEARCH_PANEL_CHARGES_MAX,
  SEARCH_PANEL_MAX_OFFERS,
  SearchErrorCode,
  type SearchPanelRequestInput,
  type SearchPanelResponse,
  type SearchResults,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Button,
  Center,
  Checkbox,
  Group,
  Loader,
  NativeSelect,
  Paper,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core';
import { IconArrowUp } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { EmptyState } from '../ui/list-state.js';
import { HotelCardView } from './hotel-card.js';
import type { ChosenCustomer } from '../deals/new-deal-dialog.js';
import { OfferDetailsModal, type TourContext } from './offer-details.js';
import {
  byResort,
  chargesToAsk,
  hasRatings,
  hasSomPrices,
  type HotelCard,
  hotelCards,
  NO_FILTERS,
  PANEL_SORTS,
  type PanelCurrency,
  type PanelFilters,
  type PanelSort,
  starsOf,
  supplierSummary,
  withHotelOffers,
} from './panel-model.js';
import { SupplierSummaryBlock } from './supplier-summary.js';
import { useHotelMore, usePanelCharges, useSearchPanel } from './use-search.js';

/** The cards shown at first, and how many more «Показать ещё отели» adds. */
export const CARDS_STEP = 20;

/** The ratings of the filter «Рейтинг от», out of 10. */
const RATING_STEPS = [9, 8.5, 8, 7.5, 7, 6];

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

/** The filters of the list (stage 10, part 45): the meal, the stars, the places, the rating. */
function ListFilters({
  panel,
  filters,
  onFilters,
}: {
  panel: SearchPanelResponse;
  filters: PanelFilters;
  onFilters: (change: Partial<PanelFilters>) => void;
}) {
  const { t } = useTranslation();
  const stars = starsOf(panel.hotels);
  const levels: readonly MealClass[] = MEAL_CLASSES.filter((one) => one !== 'room_only');
  const changed =
    filters.mealFrom !== null ||
    filters.stars.length > 0 ||
    filters.placesOnly ||
    filters.charterOnly ||
    filters.agencyOnly ||
    filters.ratingFrom !== null ||
    filters.hiddenSuppliers.length > 0;
  return (
    <Group
      gap="md"
      align="flex-end"
      wrap="wrap"
      role="group"
      aria-label={t('search.panel.filters')}
    >
      <NativeSelect
        label={t('search.form.mealFrom')}
        size="xs"
        data={[
          { value: '', label: t('search.form.mealFromAny') },
          ...levels.map((level) => ({
            value: level,
            label: t(`search.form.mealFromLevel.${level}`),
          })),
        ]}
        value={filters.mealFrom ?? ''}
        onChange={(event) => {
          const chosen = event.currentTarget.value;
          onFilters({ mealFrom: levels.find((level) => level === chosen) ?? null });
        }}
      />
      {stars.length > 1 && (
        <Checkbox.Group
          label={t('search.panel.stars')}
          size="xs"
          value={filters.stars.map(String)}
          onChange={(value) => onFilters({ stars: value.map(Number) })}
        >
          <Group gap="xs" mt={4}>
            {stars.map((count) => (
              <Checkbox
                key={count}
                value={String(count)}
                label={t('search.form.star', { value: count })}
              />
            ))}
          </Group>
        </Checkbox.Group>
      )}
      {hasRatings(panel.hotels) && (
        <NativeSelect
          label={t('search.panel.ratingFrom')}
          size="xs"
          data={[
            { value: '', label: t('search.panel.ratingAny') },
            ...RATING_STEPS.map((step) => ({ value: String(step), label: step.toFixed(1) })),
          ]}
          value={filters.ratingFrom === null ? '' : String(filters.ratingFrom)}
          onChange={(event) => {
            const value = event.currentTarget.value;
            onFilters({ ratingFrom: value === '' ? null : Number(value) });
          }}
        />
      )}
      <Checkbox
        size="xs"
        label={t('search.form.placesOnly')}
        checked={filters.placesOnly}
        onChange={(event) => onFilters({ placesOnly: event.currentTarget.checked })}
      />
      <Checkbox
        size="xs"
        label={t('search.form.charterOnly')}
        checked={filters.charterOnly}
        onChange={(event) => onFilters({ charterOnly: event.currentTarget.checked })}
      />
      <Checkbox
        size="xs"
        label={t('search.form.agencyOnly')}
        checked={filters.agencyOnly}
        onChange={(event) => onFilters({ agencyOnly: event.currentTarget.checked })}
      />
      {changed && (
        <Button size="compact-xs" variant="subtle" onClick={() => onFilters(NO_FILTERS)}>
          {t('search.panel.resetFilters')}
        </Button>
      )}
    </Group>
  );
}

/** What «Найти больше туров» of the whole list is doing, as the page keeps it. */
export interface FindMoreState {
  pending: boolean;
  /** The list shown is that of the later pages already. */
  done: boolean;
  error: string | null;
}

/**
 * The results of a search (stage 10, part 45 — the owner, 2026-12-01: «как поиск на tourvisor.ru»):
 * the summary of the suppliers, a panel kept on top as the page scrolls (the order, the resorts, open
 * or close every card, the summary, the currency, «наверх»), the filters of the list, the hotels as
 * cards with their variants, «Найти больше туров»; the window of a tour. Every filter and order is
 * applied here, without a new search; the required extras of the variants shown are asked of their
 * suppliers as they are shown (stage 10, part 41).
 */
export function SearchResultsView({
  results,
  filters,
  onFilters,
  findMore,
  onFindMore,
  ask,
  customer,
}: {
  results: SearchResults;
  filters: PanelFilters;
  onFilters: (change: Partial<PanelFilters>) => void;
  findMore: FindMoreState;
  onFindMore: () => void;
  /** The meal and the suppliers of the form: «Найти больше туров» under a hotel keeps them. */
  ask: Pick<SearchPanelRequestInput, 'mealFrom' | 'suppliers'>;
  /** The customer the page picks a tour for (`?customer=`): «Создать заявку» is theirs. */
  customer?: ChosenCustomer | undefined;
}) {
  const { t } = useTranslation();
  const loaded = useSearchPanel(results.searchId);
  const [more, setMore] = useState<ReadonlyMap<string, SearchPanelResponse>>(new Map());
  const [charges, setCharges] = useState<ReadonlyMap<string, PanelCharges>>(new Map());
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [rooms, setRooms] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useState<PanelSort>('price');
  const [resorts, setResorts] = useState(false);
  const [currency, setCurrency] = useState<PanelCurrency>('supplier');
  const [summaryShown, setSummaryShown] = useState(true);
  const [shownCount, setShownCount] = useState(CARDS_STEP);
  const [tourWindow, setTourWindow] = useState<{ offerId: string; list: readonly string[] }>();
  const top = useRef<HTMLHeadingElement>(null);
  const chargesAsk = usePanelCharges();
  const hotelMore = useHotelMore(results.searchId);
  const [moreState, setMoreState] = useState<
    ReadonlyMap<string, { failed: string | null; none: boolean }>
  >(new Map());

  const panel = useMemo(() => {
    if (loaded.data === undefined) return undefined;
    let merged = loaded.data;
    for (const [key, found] of more) merged = withHotelOffers(merged, key, found);
    return merged;
  }, [loaded.data, more]);
  // The search each variant found under a hotel belongs to: its extras are asked there.
  const searchOf = useMemo(
    () =>
      new Map(
        [...more.values()].flatMap((found) =>
          found.offers.map((offer) => [offer.id, found.searchId] as const),
        ),
      ),
    [more],
  );
  const cards = useMemo(
    () => (panel === undefined ? [] : hotelCards(panel, filters, sort, charges)),
    [panel, filters, sort, charges],
  );
  const shownCards = cards.slice(0, shownCount);
  const summary = useMemo(
    () => (panel === undefined ? [] : supplierSummary(panel, filters, charges)),
    [panel, filters, charges],
  );
  const order = useMemo(() => results.suppliers.map((status) => status.supplier), [results]);
  const names = useMemo(
    () => new Map(results.suppliers.map((status) => [status.supplier, status.name])),
    [results],
  );

  // The required extras of the variants shown: the best of each card and those of the cards open,
  // 20 at a time, each asked once.
  // The last ones asked count as asked until their answer is kept (`variables` stays till then).
  const lastAsked = chargesAsk.variables?.offerIds ?? [];
  const wantedNow = chargesToAsk(
    shownCards,
    opened,
    new Set([...asked, ...lastAsked]),
    SEARCH_PANEL_CHARGES_MAX,
  );
  const wantedKey = wantedNow.join(',');
  const askPending = chargesAsk.isPending;
  // The offers whose extras are being asked: «проверяем доплаты…».
  const askingNow: ReadonlySet<string> = new Set(
    askPending ? (chargesAsk.variables?.offerIds ?? []) : [],
  );
  const askCharges = chargesAsk.mutate;
  useEffect(() => {
    if (askPending || wantedKey === '') return;
    const wanted = wantedKey.split(',');
    const of = (id: string) => searchOf.get(id) ?? results.searchId;
    // One search at a time: the variants of the later searches are asked in their turn.
    const searchId = of(wanted[0]!);
    const batch = wanted.filter((id) => of(id) === searchId);
    askCharges(
      { searchId, offerIds: batch },
      {
        onSuccess: (answer) =>
          setCharges((current) => new Map([...current, ...Object.entries(answer.charges)])),
        onSettled: () => setAsked((current) => new Set([...current, ...batch])),
      },
    );
  }, [askPending, wantedKey, askCharges, searchOf, results.searchId]);

  const notices = (
    <>
      <Title order={2} size="h4" ref={top} tabIndex={-1}>
        {t('search.results.title')}
      </Title>
      {results.budgetMissingRates !== undefined && results.budgetMissingRates.length > 0 && (
        <BudgetMissingAlert currencies={results.budgetMissingRates} />
      )}
      {results.cached && (
        <Text size="sm" c="dimmed">
          {t('search.results.cached', { date: formatDateTime(results.searchedAt) })}
        </Text>
      )}
      {results.partial && (
        <Alert color="yellow" role="status">
          {t('search.results.partial')}
        </Alert>
      )}
    </>
  );
  if (loaded.isError) {
    return (
      <Stack gap="sm">
        {notices}
        <Group>
          <Alert color="red" role="alert">
            {`${t('search.panel.failed')} ${resultsErrorMessage(loaded.error, t)}`}
          </Alert>
          <Button variant="default" onClick={() => void loaded.refetch()}>
            {t('errors.retry')}
          </Button>
        </Group>
      </Stack>
    );
  }
  if (panel === undefined) {
    return (
      <Stack gap="sm">
        {notices}
        <Center py="xl">
          <Loader aria-label={t('search.panel.loading')} />
        </Center>
      </Stack>
    );
  }

  const toggle = (set: ReadonlySet<string>, key: string): Set<string> => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };
  const allOpen = shownCards.length > 0 && shownCards.every((card) => opened.has(card.hotel.key));
  const offersShown = cards.reduce((sum, card) => sum + card.variants.length, 0);
  const openOffer = (offerId: string, list: readonly string[]) => setTourWindow({ offerId, list });
  const allVariants = cards.flatMap((card) => card.variants.map((offer) => offer.id));
  const windowOffer =
    tourWindow === undefined
      ? undefined
      : panel.offers.find((offer) => offer.id === tourWindow.offerId);
  const windowHotel =
    windowOffer === undefined
      ? undefined
      : panel.hotels.find((hotel) => hotel.key === windowOffer.hotelKey);
  const windowContext: TourContext = {
    query: panel.query,
    lead: customer === undefined ? {} : { customer },
    ...(windowHotel === undefined ? {} : { hotel: windowHotel }),
    ...(windowOffer === undefined
      ? {}
      : { charges: charges.get(windowOffer.id) ?? windowOffer.charges }),
  };
  const askMore = (card: HotelCard) => {
    const key = card.hotel.key;
    hotelMore.mutate(
      { hotelKey: key, form: ask },
      {
        onSuccess: (found) => {
          const own = found.offers.filter((offer) => offer.hotelKey === key);
          setMore((current) => new Map([...current, [key, found]]));
          setMoreState(
            (current) =>
              new Map([
                ...current,
                [key, { failed: null, none: own.length <= card.variants.length }],
              ]),
          );
        },
        onError: (error) =>
          setMoreState(
            (current) =>
              new Map([
                ...current,
                [
                  key,
                  {
                    failed: `${t('search.panel.hotelMoreFailed')} ${resultsErrorMessage(error, t)}`,
                    none: false,
                  },
                ],
              ]),
          ),
      },
    );
  };
  const cardView = (card: HotelCard) => (
    <HotelCardView
      key={card.hotel.key}
      card={card}
      opened={opened.has(card.hotel.key)}
      onToggle={() => setOpened((current) => toggle(current, card.hotel.key))}
      groupRooms={rooms.has(card.hotel.key)}
      onGroupRooms={() => setRooms((current) => toggle(current, card.hotel.key))}
      charges={charges}
      pending={askingNow}
      currency={currency}
      order={order}
      names={names}
      onOpen={(offerId) =>
        openOffer(
          offerId,
          card.variants.map((offer) => offer.id),
        )
      }
      onMore={() => askMore(card)}
      more={{
        pending: hotelMore.isPending && hotelMore.variables?.hotelKey === card.hotel.key,
        failed: moreState.get(card.hotel.key)?.failed ?? null,
        none: moreState.get(card.hotel.key)?.none ?? false,
      }}
    />
  );

  const toolbar = (
    <Paper
      withBorder
      px="sm"
      py={6}
      pos="sticky"
      top={0}
      bg="var(--mantine-color-body)"
      style={{ zIndex: 3 }}
      role="toolbar"
      aria-label={t('search.results.title')}
    >
      <Group gap="sm" wrap="wrap" justify="space-between">
        <Group gap="sm" wrap="wrap">
          <SegmentedControl
            size="xs"
            aria-label={t('search.panel.sort')}
            value={sort}
            onChange={(value) => setSort(PANEL_SORTS.find((one) => one === value) ?? 'price')}
            data={PANEL_SORTS.filter((one) => one !== 'rating' || hasRatings(panel.hotels)).map(
              (one) => ({ value: one, label: t(`search.panel.sorts.${one}`) }),
            )}
          />
          <Switch
            size="xs"
            label={t('search.panel.byResort')}
            checked={resorts}
            onChange={(event) => setResorts(event.currentTarget.checked)}
          />
          <Button
            size="compact-xs"
            variant="default"
            disabled={shownCards.length === 0}
            onClick={() =>
              setOpened(allOpen ? new Set() : new Set(shownCards.map((card) => card.hotel.key)))
            }
          >
            {allOpen ? t('search.panel.collapseAll') : t('search.panel.expandAll')}
          </Button>
          <Button
            size="compact-xs"
            variant={summaryShown ? 'light' : 'default'}
            aria-pressed={summaryShown}
            onClick={() => setSummaryShown((value) => !value)}
          >
            {t('search.panel.summaryShow')}
          </Button>
          {hasSomPrices(panel.offers) && (
            <SegmentedControl
              size="xs"
              aria-label={t('search.panel.currency')}
              value={currency}
              onChange={(value) => setCurrency(value === 'KGS' ? 'KGS' : 'supplier')}
              data={[
                { value: 'supplier', label: t('search.panel.currencySupplier') },
                { value: 'KGS', label: t('search.panel.currencyKgs') },
              ]}
            />
          )}
        </Group>
        <Button
          size="compact-xs"
          variant="subtle"
          leftSection={<IconArrowUp size={14} aria-hidden />}
          onClick={() => {
            globalThis.scrollTo?.({ top: 0, behavior: 'smooth' });
            top.current?.focus();
          }}
        >
          {t('search.panel.top')}
        </Button>
      </Group>
    </Paper>
  );

  return (
    <Stack gap="sm">
      {notices}
      {toolbar}
      {summaryShown && (
        <SupplierSummaryBlock
          summary={summary}
          order={order}
          hidden={filters.hiddenSuppliers}
          currency={currency}
          onToggle={(supplier, shown) =>
            onFilters({
              hiddenSuppliers: shown
                ? filters.hiddenSuppliers.filter((one) => one !== supplier)
                : [...filters.hiddenSuppliers, supplier],
            })
          }
          onAll={(shown) =>
            onFilters({
              hiddenSuppliers: shown
                ? []
                : summary.filter((one) => one.column === 'found').map((one) => one.status.supplier),
            })
          }
          onOpenOffer={(offerId) => openOffer(offerId, allVariants)}
          onClose={() => setSummaryShown(false)}
        />
      )}
      {panel.offers.length > 0 && (
        <ListFilters panel={panel} filters={filters} onFilters={onFilters} />
      )}
      {panel.offers.length === 0 ? (
        <EmptyState title={t('search.panel.empty')} />
      ) : cards.length === 0 ? (
        <EmptyState title={t('search.panel.emptyFiltered')} />
      ) : (
        <>
          <Text size="sm" c="dimmed" aria-live="polite">
            {t('search.panel.shown', { hotels: cards.length, offers: offersShown })}
          </Text>
          {panel.truncated && (
            <Text size="sm" c="orange">
              {t('search.panel.truncated', {
                shown: SEARCH_PANEL_MAX_OFFERS,
                total: results.total,
              })}
            </Text>
          )}
          {resorts
            ? byResort(shownCards).map((group) => (
                <Stack key={group.resort} gap="xs" component="section" aria-label={group.resort}>
                  <Title order={3} size="h5">
                    {group.resort}
                  </Title>
                  {group.cards.map(cardView)}
                </Stack>
              ))
            : shownCards.map(cardView)}
          {cards.length > shownCount && (
            <Group justify="center">
              <Button
                variant="default"
                onClick={() => setShownCount((count) => count + CARDS_STEP)}
              >
                {t('search.panel.showMoreHotels', { count: cards.length - shownCount })}
              </Button>
            </Group>
          )}
        </>
      )}
      {!findMore.done && panel.offers.length > 0 && (
        <Stack gap={2} align="center">
          <Button onClick={onFindMore} loading={findMore.pending} variant="light">
            {t('search.panel.findMore')}
          </Button>
          <Text size="xs" c="dimmed">
            {t('search.panel.findMoreHint')}
          </Text>
        </Stack>
      )}
      {findMore.done && (
        <Text size="sm" c="dimmed" ta="center">
          {t('search.panel.findMoreDone')}
        </Text>
      )}
      {findMore.error !== null && (
        <Alert color="red" role="alert">
          {findMore.error}
        </Alert>
      )}
      <OfferDetailsModal
        offerId={tourWindow?.offerId}
        list={tourWindow?.list}
        onMove={(offerId) =>
          setTourWindow((current) => (current === undefined ? current : { ...current, offerId }))
        }
        onClose={() => setTourWindow(undefined)}
        context={windowContext}
      />
    </Stack>
  );
}
