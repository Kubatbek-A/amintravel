import type { SearchPanelRequestInput, SearchResponse } from '@amin/contracts';
import { Alert, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { NO_FILTERS, type PanelFilters } from '../search/panel-model.js';
import { SearchForm } from '../search/search-form.js';
import { formErrorsOf, type SearchFormErrors } from '../search/search-form-values.js';
import { SearchResultsView } from '../search/search-results.js';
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
  const search = useSearchTours();
  const deeper = useSearchTours();
  const [serverErrors, setServerErrors] = useState<SearchFormErrors>({});
  const [filters, setFilters] = useState<PanelFilters>(NO_FILTERS);
  const [asked, setAsked] = useState<SearchPanelRequestInput>();
  const progress = useSearchProgress(asked?.progressId, search.isPending);
  // The suppliers a search asks: those still waited for while it runs.
  const suppliers = useSearchOptions(null, null).data?.suppliers ?? [];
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
    <Page title={t('search.title')} description={t('search.intro')}>
      <SearchForm
        pending={search.isPending}
        serverErrors={serverErrors}
        onSearch={onSearch}
        filters={filters}
        onFilters={changeFilters}
      />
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
