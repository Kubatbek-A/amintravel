import {
  BUDGET_CURRENCIES,
  type BudgetCurrency,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_MEALS,
  SEARCH_MAX_RESORTS,
  type SearchQuery,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Group,
  MultiSelect,
  NativeSelect,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import {
  initialSearchForm,
  type SearchFormErrors,
  type SearchFormField,
  type SearchFormValues,
  toSearchQuery,
} from './search-form-values.js';
import { useBudgetCurrencies, useSearchOptions } from './use-search.js';

/** `0` to `n` as the options of a native select. */
const numbers = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, index) => String(from + index));

/**
 * The search form. Its lists come from the catalogs (`GET /api/search/options`): the departure
 * cities and meal groups at once, the countries once a city is chosen, the resorts and the stars
 * once a country is. Choosing another city clears the country and what depends on it. The request
 * is checked with the server's schema before it is sent; `serverErrors` are the fields the server
 * refused all the same (a first date that has passed meanwhile).
 */
export function SearchForm({
  pending,
  serverErrors,
  onSearch,
}: {
  pending: boolean;
  serverErrors: SearchFormErrors;
  onSearch: (query: SearchQuery) => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<SearchFormValues>(() => initialSearchForm());
  const [errors, setErrors] = useState<SearchFormErrors>({});
  const options = useSearchOptions(values.departure, values.country);
  const lists = options.data;
  // The currencies a budget applies in now (stage 4, part 7); every one until they are known.
  const applicable = useBudgetCurrencies().data?.currencies;
  const currencies: readonly BudgetCurrency[] = applicable ?? BUDGET_CURRENCIES;
  // While the lists of a new choice load, the previous ones stay (keepPreviousData): the cities and
  // the meal groups do not depend on the choice, the countries, resorts and stars do — those wait.
  const chosenLists = options.isPlaceholderData ? undefined : lists;
  const shown = { ...serverErrors, ...errors };
  const errorOf = (field: SearchFormField) => {
    const key = shown[field];
    return key === undefined ? undefined : t(`search.invalid.${key}`);
  };

  const set = (change: Partial<SearchFormValues>) => {
    setValues((current) => ({ ...current, ...change }));
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // One search at a time: the button is off while one runs, and Enter in a field must not start
    // a second one either.
    if (pending) return;
    const result = toSearchQuery(values);
    if ('errors' in result) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSearch(result.query);
  };

  return (
    <form onSubmit={onSubmit} noValidate aria-label={t('search.title')}>
      <Stack>
        {options.isError && lists === undefined && (
          <Group>
            <Alert color="red" role="alert">
              {errorMessage(options.error, t)}
            </Alert>
            <Button variant="default" onClick={() => void options.refetch()}>
              {t('errors.retry')}
            </Button>
          </Group>
        )}
        {lists?.unavailable != null && (
          <Alert color="yellow">{t(`search.unavailable.${lists.unavailable}`)}</Alert>
        )}
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <Select
            label={t('search.form.departure')}
            data={lists?.departures ?? []}
            value={values.departure}
            onChange={(departure) => set({ departure, country: null, resorts: [], stars: [] })}
            searchable
            required
            error={errorOf('departure')}
          />
          <Select
            label={t('search.form.country')}
            data={values.departure === null ? [] : (chosenLists?.countries ?? [])}
            value={values.country}
            onChange={(country) => set({ country, resorts: [], stars: [] })}
            disabled={values.departure === null}
            searchable
            required
            error={errorOf('country')}
          />
          <MultiSelect
            label={t('search.form.resorts')}
            placeholder={values.resorts.length === 0 ? t('search.form.anyResort') : undefined}
            data={values.country === null ? [] : (chosenLists?.resorts ?? [])}
            value={values.resorts}
            onChange={(resorts) => set({ resorts })}
            maxValues={SEARCH_MAX_RESORTS}
            disabled={values.country === null}
            searchable
          />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <TextInput
            type="date"
            label={t('search.form.checkInFrom')}
            value={values.checkInFrom}
            onChange={(event) => set({ checkInFrom: event.currentTarget.value })}
            error={errorOf('checkIn')}
          />
          <TextInput
            type="date"
            label={t('search.form.checkInTo')}
            value={values.checkInTo}
            onChange={(event) => set({ checkInTo: event.currentTarget.value })}
          />
          <TextInput
            label={t('search.form.nightsFrom')}
            inputMode="numeric"
            value={values.nightsFrom}
            onChange={(event) => set({ nightsFrom: event.currentTarget.value })}
            error={errorOf('nights')}
          />
          <TextInput
            label={t('search.form.nightsTo')}
            inputMode="numeric"
            value={values.nightsTo}
            onChange={(event) => set({ nightsTo: event.currentTarget.value })}
          />
        </SimpleGrid>
        <Group align="flex-start">
          <NativeSelect
            label={t('search.form.adults')}
            data={numbers(1, SEARCH_MAX_ADULTS)}
            value={values.adults}
            onChange={(event) => set({ adults: event.currentTarget.value })}
            error={errorOf('adults')}
          />
          <NativeSelect
            label={t('search.form.children')}
            data={numbers(0, SEARCH_MAX_CHILDREN)}
            value={String(values.childrenAges.length)}
            onChange={(event) => {
              const count = Number(event.currentTarget.value);
              set({
                childrenAges: Array.from(
                  { length: count },
                  (_, index) => values.childrenAges[index] ?? '',
                ),
              });
            }}
            error={errorOf('children')}
          />
          {values.childrenAges.map((age, index) => (
            <NativeSelect
              // A child is its place in the list: the list grows and shrinks only at its end.
              key={index}
              label={t('search.form.childAge', { number: index + 1 })}
              data={[{ value: '', label: '—' }, ...numbers(0, SEARCH_MAX_CHILD_AGE)]}
              value={age}
              onChange={(event) => {
                const childrenAges = [...values.childrenAges];
                childrenAges[index] = event.currentTarget.value;
                set({ childrenAges });
              }}
            />
          ))}
        </Group>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <MultiSelect
            label={t('search.form.meals')}
            placeholder={values.meals.length === 0 ? t('search.form.anyMeal') : undefined}
            data={lists?.meals ?? []}
            value={values.meals}
            onChange={(meals) => set({ meals })}
            maxValues={SEARCH_MAX_MEALS}
            searchable
          />
          <TextInput
            label={t('search.form.budget')}
            inputMode="decimal"
            value={values.budget}
            onChange={(event) => set({ budget: event.currentTarget.value })}
            error={errorOf('budget')}
          />
          <NativeSelect
            label={t('search.form.budgetCurrency')}
            description={
              currencies.length < BUDGET_CURRENCIES.length
                ? t('search.form.budgetCurrencyHint')
                : undefined
            }
            data={[...currencies]}
            value={values.budgetCurrency}
            onChange={(event) => {
              const chosen = event.currentTarget.value;
              set({
                budgetCurrency: currencies.find((currency) => currency === chosen) ?? 'USD',
              });
            }}
          />
        </SimpleGrid>
        {values.country !== null && (chosenLists?.stars.length ?? 0) > 0 && (
          <Checkbox.Group
            label={t('search.form.stars')}
            value={values.stars}
            onChange={(stars) => set({ stars })}
          >
            <Group mt="xs">
              {chosenLists?.stars.map((stars) => (
                <Checkbox
                  key={stars}
                  value={String(stars)}
                  label={t('search.form.star', { value: stars })}
                />
              ))}
            </Group>
          </Checkbox.Group>
        )}
        {shown.other !== undefined && (
          <Text c="red" size="sm">
            {t('search.invalid.other')}
          </Text>
        )}
        <Group>
          <Button type="submit" loading={pending} disabled={pending || lists?.unavailable != null}>
            {t('search.form.submit')}
          </Button>
          {pending && <Text c="dimmed">{t('search.form.searching')}</Text>}
        </Group>
      </Stack>
    </form>
  );
}
