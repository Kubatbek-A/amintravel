import type { SearchPanelRequestInput, SearchResponse } from '@amin/contracts';
import { Alert, Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { useCustomer } from '../customers/use-customer.js';
import type { ChosenCustomer } from '../deals/new-deal-dialog.js';
import { FavouriteCustomerContext } from '../favourites/favourite-heart.js';
import { formValuesOf, searchPassed } from '../favourites/favourite-words.js';
import { SaveSearchButton } from '../favourites/save-search-button.js';
import type { SearchPageState } from '../favourites/saved-tour-window.js';
import { useFavouriteSearch } from '../favourites/use-favourites.js';
import { searchedDaysOf } from '../search/departure-days.js';
import { NO_FILTERS, type PanelFilters } from '../search/panel-model.js';
import { SearchForm } from '../search/search-form.js';
import {
  bishkekDate,
  formErrorsOf,
  initialSearchForm,
  type SearchFormErrors,
  type SearchFormValues,
  serverErrorsAfter,
  toPanelRequest,
  toSearchQuery,
} from '../search/search-form-values.js';
import { type LoosenKind, SearchResultsView } from '../search/search-results.js';
import { unknownText } from '../search/search-text.js';
import { SearchRunning } from '../search/supplier-summary.js';
import {
  useSearchOptions,
  useSearchPanel,
  useSearchProgress,
  useSearchTours,
} from '../search/use-search.js';
import { Page } from '../ui/page.js';

/** What a search answered, other than results: a name nobody knows, or nobody to ask. */
function SearchNotice({ response }: { response: Exclude<SearchResponse, { kind: 'results' }> }) {
  const { t } = useTranslation();
  if (response.kind === 'unavailable') {
    return <Alert color="yellow">{t(`search.unavailable.${response.reason}`)}</Alert>;
  }
  return (
    <Alert color="yellow">
      <Stack gap={2}>
        {unknownText(response, t).map((line) => (
          <Text key={line} size="sm">
            {line}
          </Text>
        ))}
      </Stack>
    </Alert>
  );
}

/** A day `days` after an ISO date. */
function dayAfter(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** What of the form an empty answer may loosen (the task, point 22): what narrows the search now. */
export function loosenable(values: SearchFormValues): LoosenKind[] {
  const nightsFrom = Number(values.nightsFrom);
  const nightsTo = Number(values.nightsTo);
  return [
    ...(values.checkInFrom !== '' && values.checkInTo !== '' ? (['dates'] as const) : []),
    ...(Number.isInteger(nightsFrom) &&
    Number.isInteger(nightsTo) &&
    (nightsFrom > 1 || nightsTo < 30)
      ? (['nights'] as const)
      : []),
    ...(values.mealFrom !== null ? (['meal'] as const) : []),
    ...(values.stars.length > 0 ? (['stars'] as const) : []),
    ...(values.budget.trim() !== '' ? (['budget'] as const) : []),
  ];
}

/**
 * The form loosened by `kind`: the days of departure three days wider each way (31 days at most),
 * the nights two wider, the meal any, the stars any, no budget. «Найти туры» searches again.
 */
export function loosened(values: SearchFormValues, kind: LoosenKind): Partial<SearchFormValues> {
  switch (kind) {
    case 'dates': {
      const today = initialSearchForm().checkInFrom;
      const from =
        dayAfter(values.checkInFrom, -3) < today ? today : dayAfter(values.checkInFrom, -3);
      const last = dayAfter(from, 30);
      const to = dayAfter(values.checkInTo, 3) > last ? last : dayAfter(values.checkInTo, 3);
      return { checkInFrom: from, checkInTo: to };
    }
    case 'nights':
      return {
        nightsFrom: String(Math.max(1, Number(values.nightsFrom) - 2)),
        nightsTo: String(Math.min(30, Number(values.nightsTo) + 2)),
      };
    case 'meal':
      return { mealFrom: null };
    case 'stars':
      return { stars: [] };
    case 'budget':
      return { budget: '' };
  }
}

/**
 * For whom the tour is picked, when the page is opened from the card of a customer («Подобрать тур»,
 * `?customer=<id>`; stage 10, part 46): the name, a link to the card, «Убрать клиента». Shown once
 * the customer is read; a customer who is not there (a link of one since erased) leaves the page as
 * it was.
 */
function ForCustomer({ customer, onRemove }: { customer: ChosenCustomer; onRemove: () => void }) {
  const { t } = useTranslation();
  return (
    <Paper withBorder p="xs" component="section" aria-label={t('search.lead.customerRegion')}>
      <Group justify="space-between" gap="xs">
        <Text size="sm">
          {t('search.lead.forCustomer')}{' '}
          <Anchor component={Link} to={`/customers/${customer.id}`} fw={600}>
            {customer.title}
          </Anchor>
        </Text>
        <Button variant="subtle" size="compact-sm" onClick={onRemove}>
          {t('search.lead.removeCustomer')}
        </Button>
      </Group>
    </Paper>
  );
}

/**
 * The «Поиск туров» section, for every signed-in manager (stage 10, part 45 — the owner,
 * 2026-12-01: «как поиск на tourvisor.ru»): the form; while the search runs, who has answered; then
 * the results — the summary of the suppliers and the hotels as cards, filtered and ordered without
 * a new search; «Найти больше туров» — the same request with the later pages of the suppliers. The
 * form keeps what was typed; the results show until the next search starts, and the search button
 * stays off while one runs.
 */
export function SearchPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const customerId = params.get('customer');
  const forCustomer = useCustomer(customerId ?? '', customerId !== null);
  const search = useSearchTours();
  const deeper = useSearchTours();
  const [serverErrors, setServerErrors] = useState<SearchFormErrors>({});
  const [filters, setFilters] = useState<PanelFilters>(NO_FILTERS);
  const [asked, setAsked] = useState<SearchPanelRequestInput>();
  const [values, setValues] = useState<SearchFormValues>(() => initialSearchForm());
  const changeValues = (change: Partial<SearchFormValues>) => {
    setValues((current) => ({ ...current, ...change }));
    // A refusal of the server goes once its field is changed (stage 10, part 91).
    setServerErrors((current) => serverErrorsAfter(current, change));
  };
  const progress = useSearchProgress(asked?.progressId, search.isPending);
  // The suppliers a search asks: those still waited for while it runs.
  const options = useSearchOptions(null, null);
  const suppliers = options.data?.suppliers ?? [];
  const chosenCustomer: ChosenCustomer | undefined =
    customerId === null || forCustomer.data === undefined
      ? undefined
      : {
          id: customerId,
          title: customerTitle(forCustomer.data.customer, t),
          openDealId: forCustomer.data.deals.find((deal) => deal.closedAt === null)?.id ?? null,
        };
  const changeFilters = (change: Partial<PanelFilters>) =>
    setFilters((current) => ({ ...current, ...change }));
  const supplierCodes = suppliers.map((supplier) => supplier.code);

  const onSearch = (body: SearchPanelRequestInput) => {
    setServerErrors({});
    setAsked(body);
    deeper.reset();
    // A new search: the ticks of the summary and the meal of the list start anew.
    changeFilters({ hiddenSuppliers: [], mealFrom: null, stars: [], ratingFrom: null });
    search.mutate(body, {
      onError: (error) => {
        if (isApiRequestError(error, 'VALIDATION_FAILED')) {
          setServerErrors(formErrorsOf(error.body?.issues ?? []));
        }
      },
    });
  };
  const onRepeat = () => {
    if (asked === undefined || search.isPending) return;
    onSearch({ ...asked, progressId: crypto.randomUUID() });
  };
  // A saved search opened (`?saved=<id>`, the task 8, point 3): the form as it was saved, searched
  // again for today's prices; its days passed — the form only, with why.
  const savedId = params.get('saved');
  const saved = useFavouriteSearch(savedId);
  const [passed, setPassed] = useState(false);
  const opened = useRef<string | null>(null);
  const location = useLocation();
  const similar = (location.state as SearchPageState | null)?.form;
  useEffect(() => {
    const found = saved.data;
    // The ticks of the suppliers are read first: the form shows those unticked.
    const waiting = options.data === undefined && !options.isError;
    if (found === undefined || opened.current === found.id || waiting) return;
    opened.current = found.id;
    // Applied after the render, as an answer that came: the form, the customer, the search.
    queueMicrotask(() => {
      setValues(formValuesOf(found.params, supplierCodes));
      if (found.customer !== null && customerId === null) {
        setParams((current) => {
          const next = new URLSearchParams(current);
          next.set('customer', found.customer!.id);
          return next;
        });
      }
      const late = searchPassed(found.params, bishkekDate(0));
      setPassed(late);
      if (!late) onSearch({ ...found.params, progressId: crypto.randomUUID() });
    });
    // Once per saved search: the page searches again only by the button after it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.data, options.data, options.isError]);
  // «Искать похожие» of a saved tour no more: its form, searched at once when it can be.
  useEffect(() => {
    if (similar === undefined || opened.current === 'similar') return;
    opened.current = 'similar';
    queueMicrotask(() => {
      setValues(similar);
      const read = toSearchQuery(similar);
      if ('query' in read) {
        onSearch(toPanelRequest(read.query, similar, supplierCodes, crypto.randomUUID()));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [similar]);

  const onFindMore = () => {
    if (asked === undefined || deeper.isPending) return;
    deeper.mutate({ ...asked, more: true, progressId: crypto.randomUUID() });
  };

  // The later pages, once found, stand for the search; until then — its own answer.
  const response = deeper.data?.kind === 'results' && !search.isPending ? deeper.data : search.data;
  // The days of the search done light the calendar of the dates (stage 10, part 79): its offers
  // are those of the list — the same query, no second request; not while a search runs.
  const doneId = !search.isPending && response?.kind === 'results' ? response.searchId : undefined;
  const done = useSearchPanel(doneId ?? '', doneId !== undefined);
  const searched =
    asked === undefined || doneId === undefined || done.data === undefined
      ? undefined
      : searchedDaysOf(asked, done.data.offers);
  const answered = progress.data?.suppliers ?? [];
  const waiting = suppliers
    .filter(
      (supplier) =>
        !answered.some((one) => one.supplier === supplier.code) &&
        (asked?.suppliers === undefined || asked.suppliers.includes(supplier.code)),
    )
    .map((supplier) => supplier.name);
  return (
    <FavouriteCustomerContext.Provider value={customerId}>
      <Page title={t('search.title')}>
        {savedId !== null && saved.isPending && (
          <Text size="sm" c="dimmed">
            {t('favourites.savedSearch.loading')}
          </Text>
        )}
        {saved.isError && (
          <Alert color="yellow" role="alert">
            {t('favourites.savedSearch.missing')}
          </Alert>
        )}
        {saved.data !== undefined && (
          <Text size="sm" c="dimmed">
            {t('favourites.savedSearch.named', { name: saved.data.name })}
          </Text>
        )}
        {passed && !search.isPending && search.data === undefined && (
          <Alert color="yellow" role="status">
            {t('favourites.savedSearch.passed')}
          </Alert>
        )}
        <SearchForm
          pending={search.isPending}
          serverErrors={serverErrors}
          onSearch={onSearch}
          values={values}
          onChange={changeValues}
          searched={searched}
        />
        {chosenCustomer !== undefined && (
          <ForCustomer
            customer={chosenCustomer}
            onRemove={() => {
              setParams((current) => {
                const next = new URLSearchParams(current);
                next.delete('customer');
                return next;
              });
            }}
          />
        )}
        {search.isPending && <SearchRunning answered={answered} waiting={waiting} />}
        {search.error && !isApiRequestError(search.error, 'VALIDATION_FAILED') && (
          <Alert color="red" role="alert">
            {errorMessage(search.error, t)}
          </Alert>
        )}
        {!search.isPending && response?.kind === 'results' && asked !== undefined && (
          <Group justify="flex-end">
            <SaveSearchButton
              asked={asked}
              customer={
                chosenCustomer === undefined
                  ? undefined
                  : { id: chosenCustomer.id, title: chosenCustomer.title }
              }
            />
          </Group>
        )}
        {!search.isPending && response?.kind === 'results' && (
          <SearchResultsView
            key={response.searchId}
            results={response}
            filters={filters}
            onFilters={changeFilters}
            findMore={{
              pending: deeper.isPending,
              done: deeper.data?.kind === 'results',
              error: deeper.error === null ? null : errorMessage(deeper.error, t),
            }}
            onFindMore={onFindMore}
            customer={chosenCustomer}
            onRepeat={onRepeat}
            loosen={loosenable(values)}
            onLoosen={(kind) => changeValues(loosened(values, kind))}
            hotelsNamed={(asked?.hotels?.length ?? 0) > 0}
            ask={{
              ...(asked?.mealFrom === undefined ? {} : { mealFrom: asked.mealFrom }),
              ...(asked?.suppliers === undefined ? {} : { suppliers: asked.suppliers }),
            }}
          />
        )}
        {!search.isPending && response !== undefined && response.kind !== 'results' && (
          <SearchNotice response={response} />
        )}
      </Page>
    </FavouriteCustomerContext.Provider>
  );
}
