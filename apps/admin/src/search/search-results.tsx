import {
  MEAL_CLASSES,
  type MealClass,
  OFFER_TEXT_MAX,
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
  Badge,
  Box,
  Button,
  Checkbox,
  Drawer,
  Group,
  NativeSelect,
  Paper,
  SegmentedControl,
  Skeleton,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  IconAdjustmentsHorizontal,
  IconArrowUp,
  IconArrowsSort,
  IconListCheck,
} from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import type { ChosenCustomer } from '../deals/new-deal-dialog.js';
import { formatDateTime } from '../format.js';
import { SEARCH_LOOK } from '../theme.js';
import { EmptyState } from '../ui/list-state.js';
import { CopyTextButton } from './copy-button.js';
import { HotelCardView } from './hotel-card.js';
import { OfferDetailsModal, type TourContext } from './offer-details.js';
import {
  byResort,
  chargesToAsk,
  hasRatings,
  hasSomPrices,
  fitsParty,
  type HotelCard,
  hotelCards,
  HOTEL_LOADS_AT_ONCE,
  hasUnreadPages,
  type HotelLoad,
  NO_FILTERS,
  partyHiddenCount,
  PANEL_SORTS,
  type PanelCurrency,
  type PanelFilters,
  type PanelSort,
  starsOf,
  supplierSummary,
  withHotelOffers,
} from './panel-model.js';
import { PickedContext } from './picked.js';
import { daysText, partyLine } from './search-words.js';
import { SupplierRows } from './supplier-rows.js';
import { SupplierSummaryBlock } from './supplier-summary.js';
import { useHotelMore, usePanelCharges, useSearchPanel, useSearchRows } from './use-search.js';

/** The cards shown at first, and how many more «Показать ещё отели» adds. */
export const CARDS_STEP = 20;

/** The ratings of the filter «Рейтинг от», out of 10. */
const RATING_STEPS = [9, 8.5, 8, 7.5, 7, 6];

/** What of the form an empty answer offers to loosen (the task, point 22). */
export const LOOSEN_KINDS = ['dates', 'nights', 'meal', 'stars', 'budget'] as const;
export type LoosenKind = (typeof LOOSEN_KINDS)[number];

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
 * A message over the results (the task, point 22): one of three kinds — a note, a warning, an
 * error —, the same look each, with its action when there is one.
 */
function Notice({
  kind,
  title,
  children,
  action,
}: {
  kind: 'info' | 'warning' | 'error';
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const color = kind === 'info' ? 'blue' : kind === 'warning' ? 'orange' : 'red';
  return (
    <Alert
      color={color}
      variant="light"
      py="xs"
      title={title}
      role={kind === 'error' ? 'alert' : 'status'}
      data-notice={kind}
    >
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Text size="sm" component="div" style={{ flex: 1, minWidth: 200 }}>
          {children}
        </Text>
        {action}
      </Group>
    </Alert>
  );
}

/**
 * The budget was not applied to every offer (stage 4, part 7): which som rates were missing, and,
 * for an administrator, where they are set.
 */
function BudgetMissingNotice({ currencies }: { currencies: readonly string[] }) {
  const { t } = useTranslation();
  const me = useCurrentManager();
  return (
    <Notice
      kind="warning"
      title={t('search.results.budgetMissingTitle')}
      action={
        me.data?.role === 'admin' ? (
          <Anchor component={Link} to="/settings/business" size="sm" fw={600}>
            {t('search.results.budgetMissingSettings')}
          </Anchor>
        ) : undefined
      }
    >
      <div>{t('search.results.budgetMissing', { currencies: currencies.join(', ') })}</div>
      {me.data?.role !== 'admin' && <div>{t('search.results.budgetMissingAsk')}</div>}
    </Notice>
  );
}

/** How many filters of the results are on. */
export function filtersOn(filters: PanelFilters): number {
  return [
    filters.mealFrom !== null,
    filters.stars.length > 0,
    filters.placesOnly,
    filters.charterOnly,
    filters.agencyOnly,
    filters.ratingFrom !== null,
    filters.hiddenSuppliers.length > 0,
  ].filter(Boolean).length;
}

/**
 * «Фильтры результатов» (stage 10, part 45; part 58 — the task, point 22): the meal, the stars, the
 * rating, the places, the charters, the agency's hotels — they change the list at once, without a
 * new search; the number on and «Сбросить».
 */
function ListFilters({
  panel,
  filters,
  onFilters,
  bare = false,
}: {
  panel: SearchPanelResponse;
  filters: PanelFilters;
  onFilters: (change: Partial<PanelFilters>) => void;
  /** In the drawer of a phone: without its own frame. */
  bare?: boolean;
}) {
  const { t } = useTranslation();
  const stars = starsOf(panel.hotels);
  const levels: readonly MealClass[] = MEAL_CLASSES.filter((one) => one !== 'room_only');
  const on = filtersOn(filters);
  const body = (
    <Stack gap="sm">
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Group gap="xs">
          <Title order={3} {...SEARCH_LOOK.text.block}>
            {t('search.panel.filters')}
          </Title>
          {on > 0 && (
            <Badge size="sm" variant="filled">
              {t('search.panel.filtersOn', { count: on })}
            </Badge>
          )}
        </Group>
        {on > 0 && (
          <Button size="compact-sm" variant="subtle" onClick={() => onFilters(NO_FILTERS)}>
            {t('search.panel.resetFilters')}
          </Button>
        )}
      </Group>
      <Text size="xs" c="dimmed" mt={-6}>
        {t('search.panel.filtersHint')}
      </Text>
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
        <Stack gap={6}>
          <Checkbox
            size="xs"
            label={t('search.form.placesOnly')}
            description={t('search.form.placesOnlyHint')}
            checked={filters.placesOnly}
            onChange={(event) => onFilters({ placesOnly: event.currentTarget.checked })}
          />
        </Stack>
        <Checkbox
          size="xs"
          label={t('search.form.partyOnly')}
          description={t('search.form.partyOnlyHint')}
          checked={filters.partyOnly}
          onChange={(event) => onFilters({ partyOnly: event.currentTarget.checked })}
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
      </Group>
    </Stack>
  );
  return bare ? (
    body
  ) : (
    <Paper withBorder p="sm" component="section" aria-label={t('search.panel.filters')}>
      {body}
    </Paper>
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
 * The head of the results in words (the task, point 22: «Фукуок из Алматы, 8–17 дек., 2 взрослых —
 * 85 отелей, 100 вариантов»).
 */
function resultsTitle(panel: SearchPanelResponse, t: TFunction): string {
  const { query } = panel;
  const place = query.resorts.length === 1 ? query.resorts[0]! : query.country;
  return t('search.results.head', {
    place,
    city: query.departure,
    days: daysText(query.checkIn.from, query.checkIn.to),
    party: partyLine(query.adults, query.childrenAges),
  });
}

/**
 * The results of a search (stage 10, part 45; part 58 — the task, points 5, 7, 19, 21, 22): the
 * head in words with the count of hotels and variants always in sight, the messages as notes of
 * three kinds with their actions, the bar kept on top (the order, the resorts, open or close every
 * card, «Сводка по поставщикам», «Цена в:»; on a phone — «Сортировка» and «Фильтры» in a drawer),
 * the filters of the results apart from the conditions of the search, the hotels as cards, «Найти
 * больше туров»; the variants marked «в подборку» copied as one text; the window of a tour. Every
 * filter and order is applied here, without a new search; the required extras of the variants
 * shown are asked of their suppliers as they are shown (stage 10, part 41).
 */
export function SearchResultsView({
  results,
  filters,
  onFilters,
  findMore,
  onFindMore,
  ask,
  customer,
  onRepeat,
  loosen = [],
  onLoosen,
  hotelsNamed = false,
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
  /** The same search again (a cached answer, a supplier that failed). */
  onRepeat?: () => void;
  /** What of the form can be loosened when nothing is found, and how. */
  loosen?: readonly LoosenKind[];
  onLoosen?: (kind: LoosenKind) => void;
  /** The form named its hotels (stage 10, part 84): the search has every variant of them. */
  hotelsNamed?: boolean;
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery(SEARCH_LOOK.phone) ?? false;
  const loaded = useSearchPanel(results.searchId);
  // What each supplier's answers held (stage 10, part 83): asked and shown for an administrator.
  const me = useCurrentManager();
  const admin = me.data?.role === 'admin';
  const rows = useSearchRows(results.searchId, admin);
  const [more, setMore] = useState<ReadonlyMap<string, SearchPanelResponse>>(new Map());
  const [charges, setCharges] = useState<ReadonlyMap<string, PanelCharges>>(new Map());
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [rooms, setRooms] = useState<ReadonlySet<string>>(new Set());
  const [sort, setSort] = useState<PanelSort>('price');
  const [resorts, setResorts] = useState(false);
  const [currency, setCurrency] = useState<PanelCurrency>('supplier');
  // The summary of the suppliers is open on a wide screen, folded on a phone (it takes a screen).
  const [summaryShown, setSummaryShown] = useState(
    () => globalThis.matchMedia?.(SEARCH_LOOK.phone).matches !== true,
  );
  const [drawer, setDrawer] = useState<'sort' | 'filters' | null>(null);
  const [shownCount, setShownCount] = useState(CARDS_STEP);
  const [tourWindow, setTourWindow] = useState<{ offerId: string; list: readonly string[] }>();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const top = useRef<HTMLHeadingElement>(null);
  const chargesAsk = usePanelCharges();
  const hotelMore = useHotelMore(results.searchId);
  // Every variant of a hotel under its card (stage 10, part 84): loaded at its first opening by
  // hand, HOTEL_LOADS_AT_ONCE at a time, the others waiting their turn; «Развернуть все» loads none.
  const [loads, setLoads] = useState<ReadonlyMap<string, HotelLoad>>(new Map());
  const waiting = useRef<string[]>([]);
  const busy = useRef(new Set<string>());
  const renewed = useRef(new Set<string>());
  const running = useRef(0);
  // The search left (a new one, another page): the loads waiting are not started (stage 10, part 84).
  useEffect(
    () => () => {
      waiting.current = [];
    },
    [],
  );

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
  const pickedState = useMemo(
    () => ({
      ids: picked,
      toggle: (offerId: string) =>
        setPicked((current) =>
          current.includes(offerId)
            ? current.filter((one) => one !== offerId)
            : current.length >= OFFER_TEXT_MAX
              ? current
              : [...current, offerId],
        ),
    }),
    [picked],
  );

  // The required extras of the variants shown: the best of each card and those of the cards open,
  // 20 at a time, each asked once.
  // The last ones asked count as asked until their answer is kept (`variables` stays till then).
  const lastAsked = chargesAsk.variables?.offerIds ?? [];
  // The variant opened in the window and those marked «в подборку» are asked whatever their place
  // in a card (stage 10, part 84): the cards ask the cheapest CARD_CHARGES_MAX of their variants.
  const alsoOffers =
    panel === undefined
      ? []
      : panel.offers.filter(
          (offer) => offer.id === tourWindow?.offerId || picked.includes(offer.id),
        );
  const wantedNow = chargesToAsk(
    shownCards,
    opened,
    new Set([...asked, ...lastAsked]),
    SEARCH_PANEL_CHARGES_MAX,
    alsoOffers,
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

  const failed = results.suppliers.filter((status) => status.outcome === 'failed');
  const notices = (
    <Stack gap="xs">
      {results.cached && (
        <Notice
          kind="info"
          action={
            onRepeat === undefined ? undefined : (
              <Button size="compact-sm" variant="light" onClick={onRepeat}>
                {t('search.results.searchAgain')}
              </Button>
            )
          }
        >
          {t('search.results.cached', { date: formatDateTime(results.searchedAt) })}
        </Notice>
      )}
      {results.budgetMissingRates !== undefined && results.budgetMissingRates.length > 0 && (
        <BudgetMissingNotice currencies={results.budgetMissingRates} />
      )}
      {failed.length > 0 && (
        <Notice
          kind="error"
          action={
            onRepeat === undefined ? undefined : (
              <Button size="compact-sm" variant="light" color="red" onClick={onRepeat}>
                {t('errors.retry')}
              </Button>
            )
          }
        >
          {t('search.results.failedSuppliers', {
            names: failed.map((status) => status.name).join(', '),
          })}
        </Notice>
      )}
      {results.partial && <Notice kind="warning">{t('search.results.partial')}</Notice>}
      {/* The hotels named have more variants than the pages read (stage 10, part 84). */}
      {panel !== undefined && hasUnreadPages(results.suppliers) && (
        <Notice kind="warning">{t('search.panel.namedCut', { count: panel.offers.length })}</Notice>
      )}
      {panel?.truncated === true && (
        <Notice
          kind="warning"
          action={
            findMore.done ? undefined : (
              <Button
                size="compact-sm"
                variant="light"
                color="orange"
                onClick={onFindMore}
                loading={findMore.pending}
              >
                {t('search.panel.findMore')}
              </Button>
            )
          }
        >
          {t('search.panel.truncated', { shown: SEARCH_PANEL_MAX_OFFERS, total: results.total })}
        </Notice>
      )}
    </Stack>
  );
  const offersShown = cards.reduce((sum, card) => sum + card.variants.length, 0);
  const head = (
    <Stack gap={2}>
      <Title order={2} {...SEARCH_LOOK.text.block} fz="lg" ref={top} tabIndex={-1}>
        {panel === undefined ? t('search.results.title') : resultsTitle(panel, t)}
      </Title>
      {panel !== undefined && (
        <Text size="sm" c="dimmed" aria-live="polite" data-count>
          {t('search.panel.shown', { hotels: cards.length, offers: offersShown })}
          {' · '}
          {t('search.results.priceNote')}
        </Text>
      )}
    </Stack>
  );
  if (loaded.isError) {
    return (
      <Stack gap="sm" data-shot="results">
        {head}
        {notices}
        <Notice
          kind="error"
          action={
            <Button
              size="compact-sm"
              variant="light"
              color="red"
              onClick={() => void loaded.refetch()}
            >
              {t('errors.retry')}
            </Button>
          }
        >
          {`${t('search.panel.failed')} ${resultsErrorMessage(loaded.error, t)}`}
        </Notice>
      </Stack>
    );
  }
  if (panel === undefined) {
    return (
      <Stack gap="sm" data-shot="results" aria-busy="true" aria-label={t('search.panel.loading')}>
        {head}
        {notices}
        {Array.from({ length: 3 }, (_, at) => (
          <Skeleton key={at} h={170} radius="md" />
        ))}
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
      : {
          charges: charges.get(windowOffer.id) ?? windowOffer.charges,
          flightKind: windowOffer.flightKind,
        }),
  };
  const loadHotel = hotelMore.mutateAsync;
  const setLoad = (key: string, load: HotelLoad) =>
    setLoads((current) => new Map([...current, [key, load]]));
  /** Starts the loads waiting while fewer than HOTEL_LOADS_AT_ONCE run (stage 10, part 84). */
  const startLoads = () => {
    while (running.current < HOTEL_LOADS_AT_ONCE && waiting.current.length > 0) {
      const key = waiting.current.shift()!;
      running.current += 1;
      // «Обновить варианты» goes to the suppliers anew, not to the cache (stage 10, part 84).
      const fresh = renewed.current.delete(key);
      loadHotel({ hotelKey: key, form: fresh ? { ...ask, fresh: true } : ask })
        .then(
          (found) => {
            setMore((current) => new Map([...current, [key, found]]));
            setLoad(key, { status: 'done', failed: null, cut: hasUnreadPages(found.suppliers) });
          },
          (error: unknown) =>
            setLoad(key, {
              status: 'failed',
              failed: `${t('search.panel.hotelMoreFailed')} ${resultsErrorMessage(error, t)}`,
              cut: false,
            }),
        )
        .finally(() => {
          running.current -= 1;
          busy.current.delete(key);
          startLoads();
        });
    }
  };
  /** Every variant of the hotel `key` (stage 10, part 84): asked once while it loads or waits. */
  const loadVariants = (key: string, fresh = false) => {
    if (busy.current.has(key)) return;
    if (fresh) renewed.current.add(key);
    busy.current.add(key);
    waiting.current.push(key);
    setLoad(key, { status: 'loading', failed: null, cut: false });
    startLoads();
  };
  const cardView = (card: HotelCard) => (
    <HotelCardView
      key={card.hotel.key}
      card={card}
      opened={opened.has(card.hotel.key)}
      onToggle={() => {
        const key = card.hotel.key;
        // The first opening by hand loads every variant of the hotel, once (stage 10, part 84); a
        // search of the hotels named has them all.
        if (!opened.has(key) && !hotelsNamed && !loads.has(key)) loadVariants(key);
        setOpened((current) => toggle(current, key));
      }}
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
      onMore={(fresh) => loadVariants(card.hotel.key, fresh)}
      load={loads.get(card.hotel.key)}
      complete={hotelsNamed}
    />
  );

  const sortControl = (
    <SegmentedControl
      size="xs"
      aria-label={t('search.panel.sort')}
      value={sort}
      orientation={phone ? 'vertical' : 'horizontal'}
      fullWidth={phone}
      onChange={(value) => setSort(PANEL_SORTS.find((one) => one === value) ?? 'price')}
      data={PANEL_SORTS.filter((one) => one !== 'rating' || hasRatings(panel.hotels)).map(
        (one) => ({ value: one, label: t(`search.panel.sorts.${one}`) }),
      )}
    />
  );
  const currencyControl = hasSomPrices(panel.offers) && (
    <Group gap={6} wrap="nowrap">
      <Text size="xs" c="dimmed" component="span" id="search-currency-label">
        {t('search.panel.currency')}
      </Text>
      <SegmentedControl
        size="xs"
        aria-labelledby="search-currency-label"
        value={currency}
        onChange={(value) => setCurrency(value === 'KGS' ? 'KGS' : 'supplier')}
        data={[
          { value: 'supplier', label: t('search.panel.currencySupplier') },
          { value: 'KGS', label: t('search.panel.currencyKgs') },
        ]}
      />
    </Group>
  );
  const groupControl = (
    <Switch
      size="xs"
      label={t('search.panel.byResort')}
      checked={resorts}
      onChange={(event) => setResorts(event.currentTarget.checked)}
    />
  );
  const expandControl = (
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
  );
  const summaryControl = (
    <Button
      size="compact-xs"
      variant={summaryShown ? 'light' : 'default'}
      aria-pressed={summaryShown}
      leftSection={<IconListCheck size={14} aria-hidden />}
      onClick={() => setSummaryShown((value) => !value)}
    >
      {t('search.panel.summaryShow')}
    </Button>
  );
  const on = filtersOn(filters);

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
      {phone ? (
        <Group gap="xs" wrap="nowrap" justify="space-between">
          <Group gap="xs" wrap="nowrap">
            <Button
              size="compact-sm"
              variant="default"
              leftSection={<IconArrowsSort size={14} aria-hidden />}
              onClick={() => setDrawer('sort')}
            >
              {t('search.panel.sort')}
            </Button>
            <Button
              size="compact-sm"
              variant={on > 0 ? 'light' : 'default'}
              leftSection={<IconAdjustmentsHorizontal size={14} aria-hidden />}
              onClick={() => setDrawer('filters')}
            >
              {on > 0
                ? t('search.panel.filtersButtonOn', { count: on })
                : t('search.panel.filtersButton')}
            </Button>
          </Group>
          <Text size="xs" c="dimmed" ta="right">
            {t('search.panel.shortCount', { hotels: cards.length, offers: offersShown })}
          </Text>
        </Group>
      ) : (
        <Group gap="sm" wrap="wrap" justify="space-between">
          <Group gap="sm" wrap="wrap">
            <Group gap={6} wrap="nowrap">
              <Text size="xs" c="dimmed" component="span">
                {t('search.panel.sort')}
              </Text>
              {sortControl}
            </Group>
            {groupControl}
            {expandControl}
            {summaryControl}
            {currencyControl}
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Text size="xs" c="dimmed">
              {t('search.panel.shortCount', { hotels: cards.length, offers: offersShown })}
            </Text>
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
        </Group>
      )}
    </Paper>
  );

  // The variants marked of different parties make no one text (the task, point 21).
  const pickedParties = new Set(
    picked.map((id) => {
      const offer = panel.offers.find((one) => one.id === id);
      return offer === undefined ? '' : `${offer.adults}|${offer.childrenAges.join(',')}`;
    }),
  );
  // The variants the party does not sleep in stay out of the client's text (stage 10, part 92).
  const copied = filters.partyOnly
    ? picked.filter((id) => {
        const offer = panel.offers.find((one) => one.id === id);
        return offer === undefined || fitsParty(offer);
      })
    : picked;
  const pickedBar = picked.length > 0 && (
    <Paper
      withBorder
      p="xs"
      bg="var(--mantine-color-blue-light)"
      role="region"
      aria-label={t('search.pick.bar', { count: picked.length })}
    >
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Text size="sm" fw={600}>
          {t('search.pick.bar', { count: picked.length })}
        </Text>
        <Group gap="xs" wrap="wrap" align="flex-start">
          {pickedParties.size > 1 ? (
            <Text size="sm" c={SEARCH_LOOK.color.warning} maw={360}>
              {t('search.pick.differ')}
            </Text>
          ) : (
            <>
              <Box miw={200}>
                <CopyTextButton offerIds={copied} label={t('search.copy.many')} />
              </Box>
              {/* The blocks of the hotels alone, without the head (stage 10, part 73). */}
              <Box miw={200}>
                <CopyTextButton offerIds={copied} label={t('search.copy.hotelMany')} hotelsOnly />
              </Box>
            </>
          )}
          <Button variant="subtle" onClick={() => setPicked([])}>
            {t('search.pick.clear')}
          </Button>
        </Group>
      </Group>
    </Paper>
  );

  const nothing = panel.offers.length === 0;
  // The variants the party does not sleep in are hidden by default: told, and shown on a click.
  const partyHidden = partyHiddenCount(panel.offers, filters);
  const showHidden = (
    <Button variant="light" size="xs" onClick={() => onFilters({ partyOnly: false })}>
      {t('search.panel.showPartyHidden')}
    </Button>
  );
  return (
    <PickedContext.Provider value={pickedState}>
      <Stack gap="sm" data-shot="results">
        {head}
        {notices}
        {!nothing && toolbar}
        {pickedBar}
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
                  : summary
                      .filter((one) => one.column === 'found')
                      .map((one) => one.status.supplier),
              })
            }
            onOpenOffer={(offerId) => openOffer(offerId, allVariants)}
            onClose={() => setSummaryShown(false)}
            rows={admin ? rows.data : undefined}
          />
        )}
        {/* Nothing found: the rows of the answers are what tells why (an administrator's). */}
        {nothing && admin && !summaryShown && rows.data !== undefined && (
          <Paper withBorder p="sm" component="section">
            <SupplierRows rows={rows.data} order={order} />
          </Paper>
        )}
        {!nothing && !phone && (
          <ListFilters panel={panel} filters={filters} onFilters={onFilters} />
        )}
        {!nothing && partyHidden > 0 && (
          <Group gap="xs" align="center">
            <Text size="sm" c="dimmed">
              {t('search.panel.partyHidden', { count: partyHidden })}
            </Text>
            {showHidden}
          </Group>
        )}
        {nothing ? (
          <EmptyState
            title={t('search.panel.empty')}
            text={loosen.length > 0 ? t('search.panel.emptyLoosen') : t('search.panel.emptyHint')}
            {...(loosen.length === 0 || onLoosen === undefined
              ? {}
              : {
                  action: (
                    <Group gap="xs" justify="center">
                      {loosen.map((kind) => (
                        <Button key={kind} variant="light" size="xs" onClick={() => onLoosen(kind)}>
                          {t(`search.panel.loosen.${kind}`)}
                        </Button>
                      ))}
                    </Group>
                  ),
                })}
          />
        ) : cards.length === 0 ? (
          <EmptyState
            title={t('search.panel.emptyFiltered')}
            action={
              <Group gap="xs" justify="center">
                <Button variant="light" onClick={() => onFilters(NO_FILTERS)}>
                  {t('search.panel.resetFilters')}
                </Button>
                {partyHidden > 0 && showHidden}
              </Group>
            }
          />
        ) : (
          <>
            {resorts
              ? byResort(shownCards).map((group) => (
                  <Stack key={group.resort} gap="xs" component="section" aria-label={group.resort}>
                    <Title order={3} {...SEARCH_LOOK.text.block}>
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
        {!findMore.done && !nothing && (
          <Stack gap={2} align="center">
            <Button onClick={onFindMore} loading={findMore.pending} variant="light">
              {t('search.panel.findMore')}
            </Button>
            <Text size="xs" c="dimmed" ta="center">
              {t('search.panel.findMoreHint')}
            </Text>
          </Stack>
        )}
        {findMore.done && (
          <Text size="sm" c="dimmed" ta="center">
            {t('search.panel.findMoreDone')}
          </Text>
        )}
        {findMore.error !== null && <Notice kind="error">{findMore.error}</Notice>}
        <Drawer
          opened={drawer !== null}
          onClose={() => setDrawer(null)}
          position="bottom"
          size="auto"
          title={drawer === 'sort' ? t('search.panel.sort') : t('search.panel.filters')}
        >
          {drawer === 'sort' ? (
            <Stack gap="md" pb="md">
              {sortControl}
              {groupControl}
              {expandControl}
              {summaryControl}
              {currencyControl}
            </Stack>
          ) : (
            <Stack gap="md" pb="md">
              <ListFilters panel={panel} filters={filters} onFilters={onFilters} bare />
              <Button onClick={() => setDrawer(null)}>
                {t('search.panel.showResults', { count: cards.length })}
              </Button>
            </Stack>
          )}
        </Drawer>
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
    </PickedContext.Provider>
  );
}
