import type { SearchPanelRequestInput, SearchResponse } from '@amin/contracts';
import { Alert, Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { useCustomer } from '../customers/use-customer.js';
import type { ChosenCustomer } from '../deals/new-deal-dialog.js';
import { NO_FILTERS, type PanelFilters } from '../search/panel-model.js';
import { SearchForm } from '../search/search-form.js';
import {
  formErrorsOf,
  initialSearchForm,
  type SearchFormErrors,
  type SearchFormValues,
} from '../search/search-form-values.js';
import { type LoosenKind, SearchResultsView } from '../search/search-results.js';
import { unknownText } from '../search/search-text.js';
import { SearchRunning } from '../search/supplier-summary.js';
import { useSearchOptions, useSearchProgress, useSearchTours } from '../search/use-search.js';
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
  const changeValues = (change: Partial<SearchFormValues>) =>
    setValues((current) => ({ ...current, ...change }));
  const progress = useSearchProgress(asked?.progressId, search.isPending);
  // The suppliers a search asks: those still waited for while it runs.
  const suppliers = useSearchOptions(null, null).data?.suppliers ?? [];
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
  const onFindMore = () => {
    if (asked === undefined || deeper.isPending) return;
    deeper.mutate({ ...asked, more: true, progressId: crypto.randomUUID() });
  };

  // The later pages, once found, stand for the search; until then — its own answer.
  const response = deeper.data?.kind === 'results' && !search.isPending ? deeper.data : search.data;
  const answered = progress.data?.suppliers ?? [];
  const waiting = suppliers
    .filter(
      (supplier) =>
        !answered.some((one) => one.supplier === supplier.code) &&
        (asked?.suppliers === undefined || asked.suppliers.includes(supplier.code)),
    )
    .map((supplier) => supplier.name);
  return (
    <Page title={t('search.title')}>
      <SearchForm
        pending={search.isPending}
        serverErrors={serverErrors}
        onSearch={onSearch}
        values={values}
        onChange={changeValues}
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
  );
}
