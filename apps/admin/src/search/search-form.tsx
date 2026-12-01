import {
  BUDGET_CURRENCIES,
  type BudgetCurrency,
  MEAL_CLASSES,
  type MealClass,
  type PanelHotelOption,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_RESORTS,
  SEARCH_PANEL_HOTELS_MAX,
  type SearchPanelHotelAsk,
  type SearchPanelRequestInput,
} from '@amin/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Grid,
  Group,
  MultiSelect,
  NativeSelect,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { type FormEvent, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import type { PanelFilters } from './panel-model.js';
import {
  initialSearchForm,
  type SearchFormErrors,
  type SearchFormField,
  type SearchFormValues,
  toPanelRequest,
  toSearchQuery,
} from './search-form-values.js';
import { useBudgetCurrencies, usePanelHotelOptions, useSearchOptions } from './use-search.js';

/** The filters of the form that apply to the results at once (stage 10, part 45). */
export type FormFilters = Pick<PanelFilters, 'charterOnly' | 'placesOnly' | 'agencyOnly'>;

/** The levels of meal of the form: any, then each class and above but «без питания». */
const MEAL_LEVELS: readonly MealClass[] = MEAL_CLASSES.filter((one) => one !== 'room_only');

/** A new id of a search's progress: random, the page's own. */
const newProgressId = (): string => crypto.randomUUID();

/**
 * «Отели» of the form (stage 10, part 45): the hotels of the country by words of their name, a few
 * at a time, chosen several; the server's list is the one shown, as it found it.
 */
function HotelsField({
  country,
  value,
  onChange,
}: {
  country: string | null;
  value: SearchPanelHotelAsk[];
  onChange: (hotels: SearchPanelHotelAsk[]) => void;
}) {
  const { t } = useTranslation();
  const [words, setWords] = useState('');
  const [debounced] = useDebouncedValue(words, 300);
  const found = usePanelHotelOptions(country, debounced);
  const options: PanelHotelOption[] = useMemo(() => found.data?.hotels ?? [], [found.data]);
  const known = useMemo(() => {
    const all = new Map<string, SearchPanelHotelAsk>();
    for (const hotel of value) all.set(hotel.key, hotel);
    for (const hotel of options)
      all.set(hotel.key, { key: hotel.key, name: hotel.name, at: hotel.at });
    return all;
  }, [value, options]);
  const labelOf = (hotel: PanelHotelOption) =>
    [hotel.name, hotel.stars, hotel.resort]
      .filter((part) => part !== null && part !== '')
      .join(', ');
  const data = [
    ...value.map((hotel) => ({ value: hotel.key, label: hotel.name })),
    ...options
      .filter((hotel) => !value.some((chosen) => chosen.key === hotel.key))
      .map((hotel) => ({ value: hotel.key, label: labelOf(hotel) })),
  ];
  const nothing =
    debounced.trim().length < 3
      ? t('search.form.hotelsHint')
      : found.isError
        ? t('search.form.hotelsFailed')
        : found.isFetching
          ? t('app.loading')
          : t('search.form.hotelsNone');
  return (
    <MultiSelect
      label={t('search.form.hotels')}
      placeholder={value.length === 0 ? t('search.form.hotelsAny') : undefined}
      data={data}
      value={value.map((hotel) => hotel.key)}
      onChange={(keys) =>
        onChange(
          keys.flatMap((key) => {
            const hotel = known.get(key);
            return hotel === undefined ? [] : [hotel];
          }),
        )
      }
      searchable
      searchValue={words}
      onSearchChange={setWords}
      // The server has found them by the words: nothing more is filtered here.
      filter={({ options: all }) => all}
      nothingFoundMessage={nothing}
      maxValues={SEARCH_PANEL_HOTELS_MAX}
      disabled={country === null}
      clearable
    />
  );
}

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
  filters,
  onFilters,
}: {
  pending: boolean;
  serverErrors: SearchFormErrors;
  onSearch: (body: SearchPanelRequestInput) => void;
  filters: FormFilters;
  onFilters: (change: Partial<FormFilters>) => void;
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
    onSearch(
      toPanelRequest(
        result.query,
        values,
        (lists?.suppliers ?? []).map((supplier) => supplier.code),
        newProgressId(),
      ),
    );
  };
  const suppliers = lists?.suppliers ?? [];

  return (
    <Paper
      withBorder
      p="md"
      component="form"
      onSubmit={onSubmit}
      noValidate
      aria-label={t('search.title')}
    >
      <Stack gap="sm">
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
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Select
            label={t('search.form.departure')}
            data={lists?.departures ?? []}
            value={values.departure}
            onChange={(departure) =>
              set({ departure, country: null, resorts: [], stars: [], hotels: [] })
            }
            searchable
            required
            error={errorOf('departure')}
          />
          <Select
            label={t('search.form.country')}
            data={values.departure === null ? [] : (chosenLists?.countries ?? [])}
            value={values.country}
            onChange={(country) => set({ country, resorts: [], stars: [], hotels: [] })}
            disabled={values.departure === null}
            searchable
            required
            error={errorOf('country')}
          />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="sm">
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
        </SimpleGrid>
        {values.childrenAges.length > 0 && (
          <Group gap="sm" align="flex-start">
            {values.childrenAges.map((age, index) => (
              <NativeSelect
                // A child is its place in the list: the list grows and shrinks only at its end.
                key={index}
                w={130}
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
        )}
        <Grid gap="sm" align="flex-end">
          <Grid.Col span={{ base: 12, sm: 6, lg: 3 }}>
            <NativeSelect
              label={t('search.form.mealFrom')}
              data={[
                { value: '', label: t('search.form.mealFromAny') },
                ...MEAL_LEVELS.map((level) => ({
                  value: level,
                  label: t(`search.form.mealFromLevel.${level}`),
                })),
              ]}
              value={values.mealFrom ?? ''}
              onChange={(event) => {
                const chosen = event.currentTarget.value;
                set({ mealFrom: MEAL_LEVELS.find((level) => level === chosen) ?? null });
              }}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, lg: 9 }}>
            {values.country !== null && (chosenLists?.stars.length ?? 0) > 0 && (
              <Checkbox.Group
                label={t('search.form.stars')}
                value={values.stars}
                onChange={(stars) => set({ stars })}
              >
                <Group mt={4} gap="md">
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
          </Grid.Col>
        </Grid>
        <SimpleGrid cols={{ base: 1, md: 3 }} spacing="sm">
          <MultiSelect
            label={t('search.form.resorts')}
            placeholder={values.resorts.length === 0 ? t('search.form.anyResort') : undefined}
            data={values.country === null ? [] : (chosenLists?.resorts ?? [])}
            value={values.resorts}
            onChange={(resorts) => set({ resorts })}
            maxValues={SEARCH_MAX_RESORTS}
            disabled={values.country === null}
            searchable
            clearable
          />
          <HotelsField
            country={values.country}
            value={values.hotels}
            onChange={(hotels) => set({ hotels })}
          />
          {suppliers.length > 0 && (
            <Checkbox.Group
              label={t('search.form.suppliersTitle')}
              value={suppliers
                .map((supplier) => supplier.code)
                .filter((code) => !values.skippedSuppliers.includes(code))}
              onChange={(ticked) => {
                // The last one stays: none ticked would ask every supplier.
                if (ticked.length === 0) return;
                set({
                  skippedSuppliers: suppliers
                    .map((supplier) => supplier.code)
                    .filter((code) => !ticked.includes(code)),
                });
              }}
            >
              <Group mt={4} gap="md">
                {suppliers.map((supplier) => (
                  <Checkbox key={supplier.code} value={supplier.code} label={supplier.name} />
                ))}
              </Group>
            </Checkbox.Group>
          )}
        </SimpleGrid>
        <Grid gap="sm" align="flex-end">
          <Grid.Col span={{ base: 8, sm: 4, lg: 4 }}>
            <TextInput
              label={t('search.form.budget')}
              inputMode="decimal"
              value={values.budget}
              onChange={(event) => set({ budget: event.currentTarget.value })}
              error={errorOf('budget')}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 4, sm: 2, lg: 2 }}>
            <NativeSelect
              label={t('search.form.budgetCurrency')}
              data={[...currencies]}
              value={values.budgetCurrency}
              onChange={(event) => {
                const chosen = event.currentTarget.value;
                set({
                  budgetCurrency: currencies.find((currency) => currency === chosen) ?? 'USD',
                });
              }}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, lg: 4 }}>
            <Stack gap={6}>
              <Checkbox
                label={t('search.form.charterOnly')}
                checked={filters.charterOnly}
                onChange={(event) => onFilters({ charterOnly: event.currentTarget.checked })}
              />
              <Checkbox
                label={t('search.form.placesOnly')}
                description={t('search.form.placesOnlyHint')}
                checked={filters.placesOnly}
                onChange={(event) => onFilters({ placesOnly: event.currentTarget.checked })}
              />
              <Checkbox
                label={t('search.form.agencyOnly')}
                checked={filters.agencyOnly}
                onChange={(event) => onFilters({ agencyOnly: event.currentTarget.checked })}
              />
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6, lg: 2 }}>
            <Group justify="flex-end" gap="sm" wrap="wrap">
              {pending && (
                <Text c="dimmed" size="sm">
                  {t('search.form.searching')}
                </Text>
              )}
              <Button
                type="submit"
                leftSection={<IconSearch size={16} aria-hidden />}
                loading={pending}
                disabled={pending || lists?.unavailable != null}
              >
                {t('search.form.submit')}
              </Button>
            </Group>
          </Grid.Col>
        </Grid>
        {currencies.length < BUDGET_CURRENCIES.length && (
          <Text size="xs" c="dimmed" mt={-4}>
            {t('search.form.budgetCurrencyHint')}
          </Text>
        )}
        <Text size="xs" c="dimmed" mt={-4}>
          {t('search.form.filtersApplyNow')}
        </Text>
        {shown.other !== undefined && (
          <Text c="red" size="sm">
            {t('search.invalid.other')}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
