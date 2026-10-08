import type { SearchQuery, SearchResponse } from '@amin/contracts';
import { Alert, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { SearchForm } from '../search/search-form.js';
import { formErrorsOf, type SearchFormErrors } from '../search/search-form-values.js';
import { SearchResultsView } from '../search/search-results.js';
import { unknownText } from '../search/search-text.js';
import { useSearchTours } from '../search/use-search.js';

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
 * The «Поиск туров» section, for every signed-in manager: the form, then what the search found.
 * The form keeps what was typed; the results show until the next search starts, and the search
 * button stays off while one runs.
 */
export function SearchPage() {
  const { t } = useTranslation();
  const search = useSearchTours();
  const [serverErrors, setServerErrors] = useState<SearchFormErrors>({});

  const onSearch = (query: SearchQuery) => {
    setServerErrors({});
    search.mutate(query, {
      onError: (error) => {
        if (isApiRequestError(error, 'VALIDATION_FAILED')) {
          setServerErrors(formErrorsOf(error.body?.issues ?? []));
        }
      },
    });
  };

  const response = search.data;
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('search.title')}</Title>
        <Text c="dimmed">{t('search.intro')}</Text>
      </Stack>
      <SearchForm pending={search.isPending} serverErrors={serverErrors} onSearch={onSearch} />
      {search.error && !isApiRequestError(search.error, 'VALIDATION_FAILED') && (
        <Alert color="red" role="alert">
          {errorMessage(search.error, t)}
        </Alert>
      )}
      {response?.kind === 'results' && (
        <SearchResultsView key={response.searchId} results={response} />
      )}
      {response !== undefined && response.kind !== 'results' && (
        <SearchNotice response={response} />
      )}
    </Stack>
  );
}
