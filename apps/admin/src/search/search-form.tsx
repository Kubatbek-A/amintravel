import {
  BUDGET_CURRENCIES,
  type BudgetCurrency,
  MEAL_CLASSES,
  type MealClass,
  SEARCH_MAX_ADULTS,
  SEARCH_MAX_BUDGET,
  SEARCH_MAX_CHECK_IN_DAYS,
  SEARCH_MAX_CHILD_AGE,
  SEARCH_MAX_CHILDREN,
  SEARCH_MAX_DAYS_AHEAD,
  SEARCH_MAX_NIGHTS,
  SEARCH_MAX_RESORTS,
  type SearchPanelRequestInput,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Collapse,
  Grid,
  Group,
  Input,
  MultiSelect,
  NativeSelect,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { IconChevronDown, IconSearch } from '@tabler/icons-react';
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { useCurrentManager } from '../auth/session.js';
import { SEARCH_LOOK } from '../theme.js';
import { DepartureDatesNote, DepartureRangeInput } from './departure-dates.js';
import {
  OPENED_MONTHS_MAX,
  calendarDaysOf,
  dayKindsOf,
  monthPricesOf,
  monthsToAsk,
  priceCountsOf,
  pricesNoteOf,
  type SearchedDays,
  searchedPricesFor,
} from './departure-days.js';
import { HotelListField } from './hotel-list-field.js';
import {
  bishkekDate,
  departureAskOf,
  departurePartyOf,
  firstErrorField,
  formDayText,
  parseFormDay,
  plusDays,
  type SearchFormErrors,
  type SearchFormField,
  type SearchFormValues,
  toPanelRequest,
  toSearchQuery,
} from './search-form-values.js';
import {
  useBudgetCurrencies,
  useDepartureDates,
  useDeparturePrices,
  useSearchOptions,
} from './use-search.js';

/** The levels of meal of the form: any, then each class and above but «без питания». */
export const MEAL_LEVELS: readonly MealClass[] = MEAL_CLASSES.filter((one) => one !== 'room_only');

/** A new id of a search's progress: random, the page's own. */
const newProgressId = (): string => crypto.randomUUID();

/** `0` to `n` as the options of a native select. */
const numbers = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, index) => String(from + index));

/** A block of the form with its head (the task, point 22: «Куда», «Когда», «Кто едет», «Условия»). */
function FormBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap="xs" component="fieldset" style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <Title order={3} component="legend" {...SEARCH_LOOK.text.block} p={0} mb={4}>
        {title}
      </Title>
      {children}
    </Stack>
  );
}

/**
 * Two fields of one meaning as one («с – по», «от – до», the sum and its currency: the task, point
 * 22): one label, one error, the two side by side with a dash between.
 */
function PairField({
  label,
  error,
  errorId,
  children,
  dash = true,
}: {
  label: string;
  error?: string | undefined;
  /** The id of the error, the `aria-errormessage` of the two fields (stage 10, part 91). */
  errorId?: string | undefined;
  children: [ReactNode, ReactNode];
  dash?: boolean;
}) {
  return (
    <Input.Wrapper
      label={label}
      error={error}
      labelElement="div"
      errorProps={errorId === undefined ? undefined : { id: errorId }}
    >
      <Group gap={6} wrap="nowrap" align="center" mt={4}>
        <Box style={{ flex: 1, minWidth: 0 }}>{children[0]}</Box>
        {dash && (
          <Text c="dimmed" aria-hidden>
            –
          </Text>
        )}
        <Box style={{ flex: 1, minWidth: 0 }}>{children[1]}</Box>
      </Group>
    </Input.Wrapper>
  );
}

/** The largest budget as the message says it: `100 000 000`. */
const MOST_BUDGET = new Intl.NumberFormat('ru-RU').format(SEARCH_MAX_BUDGET);

/**
 * The search form (stage 10, part 45; part 58 — the task, points 6 and 22): its blocks with their
 * heads — «Куда» (the city, the country, the resorts, the hotels), «Когда» (the days «с – по», the
 * nights «от – до»), «Кто едет» (the adults, the children and their ages right under), «Условия»
 * (the meal, the stars, the budget with its currency), «Ещё параметры» (the suppliers) folded with
 * the number filled. The conditions of the search: a change needs «Найти туры»; the filters of the
 * results are apart, over the results. The lists come from the catalogs (`GET /api/search/options`):
 * the cities and the meal groups at once, the countries once a city is chosen, the resorts and the
 * stars once a country is; another city clears the country and what depends on it. The request is
 * checked with the server's schema before it is sent; `serverErrors` — what the server refused all
 * the same. The values are the page's (`values`, `onChange`): «ослабить условия» of an empty
 * answer changes them. `searched` (stage 10, part 79): the days of the last search done, for the
 * calendar of the dates.
 */
export function SearchForm({
  pending,
  serverErrors,
  onSearch,
  values,
  onChange,
  searched,
}: {
  pending: boolean;
  serverErrors: SearchFormErrors;
  onSearch: (body: SearchPanelRequestInput) => void;
  values: SearchFormValues;
  onChange: (change: Partial<SearchFormValues>) => void;
  searched?: SearchedDays | undefined;
}) {
  const { t } = useTranslation();
  const admin = useCurrentManager().data?.role === 'admin';
  const formId = useId();
  // Whether a search was asked with errors, and the fields left (stage 10, part 91).
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<SearchFormField>>(new Set());
  // Whether a button of the mouse (or a finger) is down now.
  const pressed = useRef(false);
  useEffect(() => {
    const down = () => {
      pressed.current = true;
    };
    const up = () => {
      pressed.current = false;
    };
    globalThis.addEventListener('pointerdown', down, true);
    globalThis.addEventListener('pointerup', up, true);
    globalThis.addEventListener('pointercancel', up, true);
    return () => {
      globalThis.removeEventListener('pointerdown', down, true);
      globalThis.removeEventListener('pointerup', up, true);
      globalThis.removeEventListener('pointercancel', up, true);
    };
  }, []);
  const [moreOpen, setMoreOpen] = useState(false);
  const options = useSearchOptions(values.departure, values.country);
  const lists = options.data;
  // The days with departures of the city and the country chosen (stage 10, part 74): asked as soon
  // as both are, so they are there when the calendar opens.
  // The seats of each day are those for the party of the form (stage 10, part 75).
  const departureDates = useDepartureDates(
    values.departure,
    values.country,
    departurePartyOf(values),
  );
  // The prices of the days (stage 10, part 77): this month — and the next near its end — at once,
  // another when the calendar is opened on it; another city or country starts again.
  const direction = `${values.departure ?? ''}|${values.country ?? ''}`;
  const [opened, setOpened] = useState<{ direction: string; months: string[] }>({
    direction,
    months: [],
  });
  const today = bishkekDate(0);
  const months = useMemo(
    () => monthsToAsk(today, opened.direction === direction ? opened.months : []),
    [today, opened, direction],
  );
  const onMonth = (month: string) =>
    setOpened((before) => {
      const asked = before.direction === direction ? before.months : [];
      // The last ones only: each month asked is a request to every supplier at each new condition.
      return asked.includes(month)
        ? before
        : { direction, months: [...asked, month].slice(-OPENED_MONTHS_MAX) };
    });
  const ask = departureAskOf(values);
  const priceQueries = useDeparturePrices(values.departure, values.country, ask, months);
  // The days coloured by the seats of their flights at once, the prices under the numbers as they
  // come (stage 10, part 81: «сделай как у них»), those of the last search too (part 79), while the
  // calendar asks what it asked.
  const departureDays = calendarDaysOf(
    departureDates.data?.days ?? [],
    new Map(months.map((month, at) => [month, monthPricesOf(priceQueries[at]!)] as const)),
    searchedPricesFor(searched, {
      departure: values.departure,
      country: values.country,
      adults: ask.adults,
      ages: ask.ages,
      nightsFrom: ask.nightsFrom,
      nightsTo: ask.nightsTo,
    }),
  );
  // What each supplier read of the months asked: to an administrator only (stage 10, part 79).
  const priceCounts = admin ? priceCountsOf(priceQueries) : [];
  const supplierNames = new Map(
    [
      ...(departureDates.data?.suppliers ?? []),
      ...priceQueries.flatMap((query) => query.data?.suppliers ?? []),
    ].map((one) => [one.supplier, one.name] as const),
  );
  // The currencies a budget applies in now (stage 4, part 7); every one until they are known.
  const applicable = useBudgetCurrencies().data?.currencies;
  const currencies: readonly BudgetCurrency[] = applicable ?? BUDGET_CURRENCIES;
  // While the lists of a new choice load, the previous ones stay (keepPreviousData): the cities and
  // the meal groups do not depend on the choice, the countries, resorts and stars do — those wait.
  const chosenLists = options.isPlaceholderData ? undefined : lists;
  // The checks of the form (stage 10, part 91 — the owner, 2026-12-10: «нет валидаций»): the rules
  // of the request's schema and the server's check of the first date, read again at each change,
  // so an error goes as soon as the field is right. A field tells its own once it was left (or a
  // search was asked), the refusals of the server stay at their fields until those change.
  const checked = toSearchQuery(values, today);
  const local: SearchFormErrors = 'errors' in checked ? checked.errors : {};
  const shown: SearchFormErrors = { ...serverErrors };
  for (const [field, message] of Object.entries(local) as [
    SearchFormField,
    NonNullable<SearchFormErrors[SearchFormField]>,
  ][]) {
    if (attempted || touched.has(field)) shown[field] = message;
  }
  const from = parseFormDay(values.checkInFrom);
  const messageValues = {
    example: formDayText(plusDays(today, 7)),
    first: from === null ? '' : formDayText(from),
    last: from === null ? '' : formDayText(plusDays(from, SEARCH_MAX_CHECK_IN_DAYS - 1)),
    days: SEARCH_MAX_CHECK_IN_DAYS,
    farthest: formDayText(plusDays(today, SEARCH_MAX_DAYS_AHEAD)),
    nights: SEARCH_MAX_NIGHTS,
    fewest: values.nightsFrom.trim(),
    adults: SEARCH_MAX_ADULTS,
    children: SEARCH_MAX_CHILDREN,
    age: SEARCH_MAX_CHILD_AGE,
    most: MOST_BUDGET,
  };
  const errorOf = (field: SearchFormField) => {
    const key = shown[field];
    return key === undefined ? undefined : t(`search.invalid.${key}`, messageValues);
  };
  /** The id of a field: the focus goes to the first one refused. */
  const idOf = (field: SearchFormField) => `${formId}-${field}`;
  // A field left tells its errors, and those of its pair: «по» before «с» once «с» is changed. Left
  // by a press of the mouse — on «Найти туры» —, once it is let go: the message would move the
  // button from under the mouse before the click.
  const leave =
    (...fields: SearchFormField[]) =>
    () => {
      const tell = () =>
        setTouched((before) =>
          fields.every((field) => before.has(field)) ? before : new Set([...before, ...fields]),
        );
      if (!pressed.current) {
        tell();
        return;
      }
      globalThis.addEventListener('pointerup', () => setTimeout(tell, 0), { once: true });
    };
  const set = onChange;
  // The message of a pair of fields under the two, and which of the two it is about.
  const checkInError = errorOf('checkInFrom') ?? errorOf('checkInTo');
  const nightsError = errorOf('nightsFrom') ?? errorOf('nightsTo');
  const describedBy = (error: string | undefined, pair: string) =>
    error === undefined ? undefined : `${formId}-${pair}-error`;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    // One search at a time: the button is off while one runs, and Enter in a field must not start
    // a second one either.
    if (pending) return;
    const result = toSearchQuery(values, today);
    if ('errors' in result) {
      // Nothing is sent that the server would refuse: every error at its field, the focus at the
      // first of them.
      setAttempted(true);
      const first = firstErrorField(result.errors);
      if (first !== undefined) document.getElementById(idOf(first))?.focus();
      return;
    }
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
  const moreFilled = values.skippedSuppliers.length > 0 ? 1 : 0;
  // What the search lacks, said at the button (the task, point 22).
  const missing =
    values.departure === null
      ? t('search.form.needDeparture')
      : values.country === null
        ? t('search.form.needCountry')
        : null;

  return (
    <Paper
      withBorder
      p={SEARCH_LOOK.card.padding}
      component="form"
      onSubmit={onSubmit}
      noValidate
      aria-label={t('search.title')}
    >
      <Stack gap="lg">
        <Group justify="space-between" align="baseline" gap="xs">
          <Title order={2} {...SEARCH_LOOK.text.block} fz="lg">
            {t('search.form.conditions')}
          </Title>
          <Text size="xs" c="dimmed">
            {t('search.form.conditionsHint')}
          </Text>
        </Group>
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
        <FormBlock title={t('search.form.where')}>
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
            <Select
              label={t('search.form.departure')}
              placeholder={t('search.form.departurePick')}
              data={lists?.departures ?? []}
              value={values.departure}
              onChange={(departure) =>
                set({ departure, country: null, resorts: [], stars: [], hotels: [] })
              }
              searchable
              required
              nothingFoundMessage={t('search.form.nothingFound')}
              error={errorOf('departure')}
              id={idOf('departure')}
            />
            <Select
              label={t('search.form.country')}
              placeholder={
                values.departure === null
                  ? t('search.form.countryFirst')
                  : t('search.form.countryPick')
              }
              data={values.departure === null ? [] : (chosenLists?.countries ?? [])}
              value={values.country}
              onChange={(country) => set({ country, resorts: [], stars: [], hotels: [] })}
              disabled={values.departure === null}
              searchable
              required
              nothingFoundMessage={t('search.form.nothingFound')}
              error={errorOf('country')}
              id={idOf('country')}
            />
            <MultiSelect
              label={t('search.form.resorts')}
              description={
                values.resorts.length === 0
                  ? undefined
                  : t('search.form.resortsChosen', {
                      chosen: values.resorts.length,
                      max: SEARCH_MAX_RESORTS,
                    })
              }
              placeholder={
                values.country === null
                  ? t('search.form.countryFirstShort')
                  : values.resorts.length === 0
                    ? t('search.form.anyResort')
                    : undefined
              }
              data={values.country === null ? [] : (chosenLists?.resorts ?? [])}
              value={values.resorts}
              onChange={(resorts) => set({ resorts })}
              maxValues={SEARCH_MAX_RESORTS}
              disabled={values.country === null}
              searchable
              clearable
              nothingFoundMessage={t('search.form.nothingFound')}
            />
          </SimpleGrid>
          <HotelListField
            // Another city or country: a new list, the words of its search gone with the hotels.
            key={`${values.departure ?? ''}|${values.country ?? ''}`}
            departure={values.departure}
            country={values.country}
            resorts={values.resorts}
            value={values.hotels}
            onChange={(hotels) => set({ hotels })}
          />
        </FormBlock>
        <Grid gap="lg">
          <Grid.Col span={{ base: 12, md: 8 }}>
            <FormBlock title={t('search.form.when')}>
              <Grid gap="sm">
                <Grid.Col span={{ base: 12, xs: 7 }}>
                  <Input.Wrapper
                    label={t('search.form.checkIn')}
                    error={checkInError}
                    labelElement="div"
                    errorProps={{ id: `${formId}-checkIn-error` }}
                  >
                    <DepartureRangeInput
                      ids={{ from: idOf('checkInFrom'), to: idOf('checkInTo') }}
                      from={values.checkInFrom}
                      to={values.checkInTo}
                      onChange={(range) => set({ checkInFrom: range.from, checkInTo: range.to })}
                      onBlur={leave('checkInFrom', 'checkInTo')}
                      errors={{
                        from: errorOf('checkInFrom') !== undefined,
                        to: errorOf('checkInTo') !== undefined,
                      }}
                      errorMessageId={describedBy(checkInError, 'checkIn')}
                      today={today}
                      days={departureDays}
                      names={supplierNames}
                      onMonth={onMonth}
                    />
                  </Input.Wrapper>
                  <DepartureDatesNote
                    chosen={values.departure !== null && values.country !== null}
                    query={departureDates}
                    prices={pricesNoteOf(priceQueries)}
                    kinds={dayKindsOf(departureDays)}
                  />
                  {priceCounts.length > 0 && (
                    <Text size="xs" c="dimmed" mt={2} data-price-counts>
                      {[
                        t('search.form.departureCountsTitle'),
                        priceCounts
                          .map((line) => {
                            const month = `${line.month.slice(5)}.${line.month.slice(0, 4)}`;
                            return line.counts === undefined
                              ? t('search.form.departureCountsSilent', { month, name: line.name })
                              : t('search.form.departureCounts', {
                                  month,
                                  name: line.name,
                                  rows: line.counts.rows,
                                  dropped: line.counts.dropped,
                                });
                          })
                          .join('; '),
                      ].join(' ')}
                    </Text>
                  )}
                </Grid.Col>
                <Grid.Col span={{ base: 12, xs: 5 }}>
                  <PairField
                    label={t('search.form.nights')}
                    error={nightsError}
                    errorId={describedBy(nightsError, 'nights')}
                  >
                    <TextInput
                      id={idOf('nightsFrom')}
                      aria-label={t('search.form.nightsFrom')}
                      inputMode="numeric"
                      value={values.nightsFrom}
                      onChange={(event) => set({ nightsFrom: event.currentTarget.value })}
                      onBlur={leave('nightsFrom', 'nightsTo')}
                      error={errorOf('nightsFrom') !== undefined}
                      aria-errormessage={describedBy(nightsError, 'nights')}
                    />
                    <TextInput
                      id={idOf('nightsTo')}
                      aria-label={t('search.form.nightsTo')}
                      inputMode="numeric"
                      value={values.nightsTo}
                      onChange={(event) => set({ nightsTo: event.currentTarget.value })}
                      onBlur={leave('nightsFrom', 'nightsTo')}
                      error={errorOf('nightsTo') !== undefined}
                      aria-errormessage={describedBy(nightsError, 'nights')}
                    />
                  </PairField>
                </Grid.Col>
              </Grid>
            </FormBlock>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <FormBlock title={t('search.form.who')}>
              <SimpleGrid cols={2} spacing="sm">
                <NativeSelect
                  label={t('search.form.adults')}
                  data={numbers(1, SEARCH_MAX_ADULTS)}
                  value={values.adults}
                  onChange={(event) => set({ adults: event.currentTarget.value })}
                  error={errorOf('adults')}
                  id={idOf('adults')}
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
                  id={idOf('children')}
                />
              </SimpleGrid>
              {values.childrenAges.length > 0 && (
                <SimpleGrid cols={{ base: 2, xs: 3 }} spacing="sm">
                  {values.childrenAges.map((age, index) => (
                    <NativeSelect
                      // A child is its place in the list: the list grows and shrinks only at its end.
                      key={index}
                      label={t('search.form.childAge', { number: index + 1 })}
                      data={[
                        { value: '', label: t('search.form.agePick') },
                        ...numbers(0, SEARCH_MAX_CHILD_AGE).map((value) => ({
                          value,
                          label: t('search.form.ageYears', { count: Number(value) }),
                        })),
                      ]}
                      value={age}
                      onChange={(event) => {
                        const childrenAges = [...values.childrenAges];
                        childrenAges[index] = event.currentTarget.value;
                        set({ childrenAges });
                      }}
                      onBlur={leave(`childAge${index}`)}
                      error={errorOf(`childAge${index}`)}
                      id={idOf(`childAge${index}`)}
                    />
                  ))}
                </SimpleGrid>
              )}
            </FormBlock>
          </Grid.Col>
        </Grid>
        <FormBlock title={t('search.form.terms')}>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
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
            <Checkbox.Group
              label={t('search.form.stars')}
              description={
                values.country === null || (chosenLists?.stars.length ?? 0) === 0
                  ? t('search.form.starsFirst')
                  : values.stars.length === 0
                    ? t('search.form.starsAny')
                    : undefined
              }
              value={values.stars}
              onChange={(stars) => set({ stars })}
            >
              <Group mt={6} gap="md">
                {(values.country === null ? [] : (chosenLists?.stars ?? [])).map((stars) => (
                  <Checkbox
                    key={stars}
                    value={String(stars)}
                    label={t('search.form.star', { value: stars })}
                  />
                ))}
              </Group>
            </Checkbox.Group>
            <PairField
              label={t('search.form.budget')}
              error={errorOf('budget')}
              errorId={describedBy(errorOf('budget'), 'budget')}
              dash={false}
            >
              <TextInput
                id={idOf('budget')}
                aria-label={t('search.form.budget')}
                placeholder={t('search.form.budgetAny')}
                inputMode="decimal"
                value={values.budget}
                onChange={(event) => set({ budget: event.currentTarget.value })}
                onBlur={leave('budget')}
                error={errorOf('budget') !== undefined}
                aria-errormessage={describedBy(errorOf('budget'), 'budget')}
              />
              <NativeSelect
                aria-label={t('search.form.budgetCurrency')}
                data={[...currencies]}
                value={values.budgetCurrency}
                onChange={(event) => {
                  const chosen = event.currentTarget.value;
                  set({
                    budgetCurrency: currencies.find((currency) => currency === chosen) ?? 'USD',
                  });
                }}
              />
            </PairField>
          </SimpleGrid>
          {currencies.length < BUDGET_CURRENCIES.length && (
            <Text size="xs" c="dimmed">
              {t('search.form.budgetCurrencyHint')}
            </Text>
          )}
        </FormBlock>
        {suppliers.length > 0 && (
          <Box>
            <UnstyledButton
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              data-more-toggle
            >
              <Group gap={6}>
                <IconChevronDown
                  size={16}
                  aria-hidden
                  style={{ transform: moreOpen ? 'rotate(180deg)' : undefined }}
                />
                <Text fw={600} size="sm">
                  {t('search.form.more')}
                </Text>
                {moreFilled > 0 && (
                  <Badge size="sm" variant="light">
                    {t('search.form.moreFilled', { count: moreFilled })}
                  </Badge>
                )}
              </Group>
            </UnstyledButton>
            <Collapse expanded={moreOpen}>
              <Box pt="sm">
                <Checkbox.Group
                  label={t('search.form.suppliersTitle')}
                  description={
                    values.skippedSuppliers.length === 0
                      ? t('search.form.suppliersAll')
                      : t('search.form.suppliersSome')
                  }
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
                  <Group mt={6} gap="md">
                    {suppliers.map((supplier) => (
                      <Checkbox key={supplier.code} value={supplier.code} label={supplier.name} />
                    ))}
                  </Group>
                </Checkbox.Group>
              </Box>
            </Collapse>
          </Box>
        )}
        {shown.other !== undefined && (
          <Text c="red" size="sm" role="alert">
            {t('search.invalid.other')}
          </Text>
        )}
        <Box
          pos="sticky"
          bottom={0}
          py="xs"
          mx={-4}
          px={4}
          bg="var(--mantine-color-body)"
          style={{ zIndex: 2 }}
        >
          <Group justify="flex-end" gap="sm" wrap="wrap">
            {missing !== null && !pending && (
              <Text c="dimmed" size="sm">
                {missing}
              </Text>
            )}
            {pending && (
              <Text c="dimmed" size="sm">
                {t('search.form.searching')}
              </Text>
            )}
            <Button
              type="submit"
              size="md"
              leftSection={<IconSearch size={18} aria-hidden />}
              loading={pending}
              disabled={pending || lists?.unavailable != null}
            >
              {t('search.form.submit')}
            </Button>
          </Group>
        </Box>
      </Stack>
    </Paper>
  );
}
