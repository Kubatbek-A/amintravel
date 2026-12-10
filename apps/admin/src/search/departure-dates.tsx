import 'dayjs/locale/ru';
import type { DepartureSeats, PanelDepartureDatesResponse } from '@amin/contracts';
import { Box, Group, Text } from '@mantine/core';
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { IconCalendar } from '@tabler/icons-react';
import dayjs from 'dayjs';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { type DepartureDay, monthOf, shortPrice } from './departure-days.js';
import { bishkekDate, formDayText, parseFormDay } from './search-form-values.js';
import { priceText } from './search-text.js';

/*
 * The dates of departure of the search form (stage 10, part 74 — the owner, 2026-12-08: «когда в
 * поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть
 * или нет»): a field of a date that is typed (`18.12.2026`) or picked in Mantine's calendar — the
 * browser's own calendar cannot be coloured. Part 81 (the owner, 2026-12-09, Kompas's calendar
 * beside ours: «почему отличается от компаса? … сделай как у них»): a day with departures is
 * coloured by the seats of its flight for the party, as Kompas colours its own (part 75: green with
 * seats, yellow with few, light blue when not told, red with none), at once — the prices do not
 * hold it; the cheapest tour of a day (part 77) is told under the number when known and colours
 * nothing (departure-days.ts). Every day may be chosen: a supplier's data may lack a day. The month
 * the calendar is opened on is told to the form (`onMonth`): its prices are asked then.
 */

/** The calendar in Russian, the week from Monday. */
const CALENDAR: DatesProviderSettings = { locale: 'ru', firstDayOfWeek: 1, weekendDays: [0, 6] };

/**
 * A day of the calendar, px: the number and the price under it (Mantine's `sm` is 36). The window
 * of the calendar is 7 days of a pixel more each, its padding 16 a side and a border: 363 px.
 */
export const DEPARTURE_DAY_SIZE = 46;

/**
 * A phone (stage 10, part 79 — the owner's photo of 2026-12-09: on 390 the window of «по» wider
 * than the screen, the page moved aside): the days narrower and the padding of the window less —
 * 7 × 41 + 2 × 8 + 2 = 305 px, within a screen of 320 and Mantine's 5 px a side; the price of a
 * day («103 тыс. с», 37 px) still fits.
 */
export const DEPARTURE_NARROW = '(max-width: 419px)';
export const DEPARTURE_DAY_SIZE_NARROW = 40;
const DEPARTURE_NARROW_PADDING = 8;

/** What the query of the days with departures gives the line under the dates. */
interface DepartureDatesQuery {
  data: PanelDepartureDatesResponse | undefined;
  isPending: boolean;
  isError: boolean;
  /** The days of the party before, while those of a new one load (part 75). */
  isPlaceholderData?: boolean;
}

/** What the prices of the months asked tell the line (pricesNoteOf). */
interface DeparturePricesNote {
  loading: boolean;
  failed: boolean;
  silent: string[];
}

/**
 * The words of a day for its tip and a reader of the screen: its seats, then the price «от» and the
 * supplier when known (`есть места, туры от 1 551 USD, Kompas`); a tour of a day without the seats
 * told — `есть туры от …`.
 */
export function departureDayWords(
  day: DepartureDay,
  t: TFunction,
  names: ReadonlyMap<string, string>,
): string {
  const seats = day.seats === undefined ? null : t(`search.form.departureSeats.${day.seats}`);
  if (day.price === undefined) return seats ?? '';
  const price = t('search.form.departurePrice', {
    price: priceText(day.price.price, day.price.currency),
    supplier: names.get(day.price.supplier) ?? day.price.supplier,
  });
  return seats === null
    ? t('search.form.departureDayTours', { price })
    : t('search.form.departureDayPriced', { seats, price });
}

/** One field of a date of departure: `value` and `onChange` — `YYYY-MM-DD`, empty when none. */
export function DepartureDateInput({
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  errorMessageId,
  days,
  names,
  onMonth,
  align = 'start',
}: {
  id?: string | undefined;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The field is left: its error is told from then on (stage 10, part 91). */
  onBlur?: (() => void) | undefined;
  error: boolean;
  /** The id of the error of the pair (stage 10, part 91). */
  errorMessageId?: string | undefined;
  /** The days with departures or a tour (`YYYY-MM-DD`) and what each is. */
  days: ReadonlyMap<string, DepartureDay>;
  /** The names of the suppliers by their codes, for the tips of the days. */
  names: ReadonlyMap<string, string>;
  /** The calendar is open on a month (`YYYY-MM`): its prices are asked. */
  onMonth: (month: string) => void;
  /**
   * The edge of the field the window of the calendar keeps to (part 79): `end` — its right one,
   * for the second field of a pair, so the window opens over the form, not past the screen.
   */
  align?: 'start' | 'end';
}) {
  const { t } = useTranslation();
  const narrow = useMediaQuery(DEPARTURE_NARROW) === true;
  const daySize = narrow ? DEPARTURE_DAY_SIZE_NARROW : DEPARTURE_DAY_SIZE;
  // The month the calendar shows: that of the date, or this one.
  const [shown, setShown] = useState(() => monthOf(value === '' ? bishkekDate(0) : value));
  // Whether the calendar is open: a month shown while it is closed (another date) is not asked.
  const open = useRef(false);
  const opened = () => {
    open.current = true;
    onMonth(shown);
  };
  return (
    <DatesProvider settings={CALENDAR}>
      <DateInput
        id={id}
        aria-label={label}
        aria-errormessage={errorMessageId}
        value={value === '' ? null : value}
        onChange={(day) => onChange(day ?? '')}
        valueFormat={formDayText}
        dateParser={parseFormDay}
        placeholder={t('search.form.datePlaceholder')}
        error={error}
        rightSection={<IconCalendar size={16} aria-hidden />}
        rightSectionPointerEvents="none"
        highlightToday
        date={`${shown}-01`}
        onDateChange={(date) => {
          const month = monthOf(date);
          setShown(month);
          if (open.current) onMonth(month);
        }}
        onFocus={opened}
        onClick={opened}
        onBlur={() => {
          open.current = false;
          onBlur?.();
        }}
        nextLabel={t('search.form.nextMonth')}
        previousLabel={t('search.form.previousMonth')}
        styles={{ day: { width: daySize, height: daySize } }}
        popoverProps={{
          position: align === 'end' ? 'bottom-end' : 'bottom-start',
          ...(narrow ? { styles: { dropdown: { paddingInline: DEPARTURE_NARROW_PADDING } } } : {}),
        }}
        renderDay={(date) => {
          const number = Number(date.slice(8, 10));
          const price = days.get(date)?.price;
          if (price === undefined) return number;
          return (
            <span
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                lineHeight: 1.15,
              }}
            >
              <span>{number}</span>
              <span
                data-day-price
                style={{
                  fontSize: 8,
                  fontWeight: 500,
                  letterSpacing: '-0.2px',
                  lineHeight: 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {shortPrice(price.price, price.currency)}
              </span>
            </span>
          );
        }}
        getDayProps={(date) => {
          const day = days.get(date);
          if (day === undefined) return {};
          const words = departureDayWords(day, t, names);
          const said = {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
              seats: words,
            }),
            title: words,
          };
          // A tour of a day without the seats told: its words and price, no colour.
          if (day.seats === undefined) return said;
          const look = SEARCH_LOOK.departureDay[day.seats];
          const shownLook = date === value ? look.chosen : look.free;
          return {
            ...said,
            'data-day': day.seats,
            style: {
              backgroundColor: shownLook.background,
              color: shownLook.color,
              fontWeight: 700,
            },
          };
        }}
      />
    </DatesProvider>
  );
}

/** What the line under the dates says; null — nothing (the city or the country not chosen). */
export function departureNoteOf(
  chosen: boolean,
  query: DepartureDatesQuery,
  prices: DeparturePricesNote,
  kinds: readonly DepartureSeats[],
): {
  kind: 'loading' | 'shown' | 'none' | 'failed';
  /** The seats the days have, the best first: the legend. */
  kinds: DepartureSeats[];
  /** The prices still load, or none were got. */
  prices: 'loading' | 'failed' | null;
  silent: string[];
} | null {
  if (!chosen) return null;
  const { data } = query;
  const current = data !== undefined && query.isPlaceholderData !== true;
  const silent = [
    ...new Set([
      ...(current ? data.suppliers.filter((one) => !one.ok).map((one) => one.name) : []),
      ...prices.silent,
    ]),
  ];
  if (kinds.length > 0) {
    return {
      kind: 'shown',
      kinds: [...kinds],
      prices: prices.loading ? 'loading' : prices.failed ? 'failed' : null,
      silent,
    };
  }
  // The colours are the seats alone (part 81): the line follows the days of departure.
  if (query.isPlaceholderData === true || (data === undefined && query.isPending)) {
    return { kind: 'loading', kinds: [], prices: null, silent: [] };
  }
  const failed =
    query.isError ||
    (data !== undefined && data.suppliers.length > 0 && !data.suppliers.some((one) => one.ok));
  if (failed) return { kind: 'failed', kinds: [], prices: null, silent: [] };
  return { kind: 'none', kinds: [], prices: null, silent };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are none, or were
 * not got — grey, never an error of the form; who did not answer, when another did. With days —
 * the legend of their seats (part 75): a square of the colour and the words of each, then whether
 * the prices still load or were not got (part 77) — small, the colours do not wait for them.
 */
export function DepartureDatesNote({
  chosen,
  query,
  prices,
  kinds,
}: {
  chosen: boolean;
  query: DepartureDatesQuery;
  prices: DeparturePricesNote;
  kinds: readonly DepartureSeats[];
}) {
  const { t } = useTranslation();
  const note = departureNoteOf(chosen, query, prices, kinds);
  if (note === null) return null;
  const names = note.silent.join(', ');
  if (note.kind === 'shown') {
    return (
      <Group
        gap="xs"
        mt={4}
        role="group"
        aria-label={t('search.form.departureLegend')}
        aria-live="polite"
        data-departure-note
      >
        {note.kinds.map((kind) => {
          const look = SEARCH_LOOK.departureDay[kind].free;
          return (
            <Group key={kind} gap={4} wrap="nowrap">
              <Box
                aria-hidden
                w={12}
                h={12}
                style={{
                  backgroundColor: look.background,
                  border: `1px solid ${look.color}`,
                  borderRadius: 3,
                }}
              />
              <Text size="xs" c="dimmed">
                {t(`search.form.departureSeats.${kind}`)}
              </Text>
            </Group>
          );
        })}
        {note.prices !== null && (
          <Text size="xs" c="dimmed">
            {t(
              note.prices === 'loading'
                ? 'search.form.departurePricesLoading'
                : 'search.form.departurePricesFailed',
            )}
          </Text>
        )}
        {note.silent.length > 0 && (
          <Text size="xs" c="dimmed">
            {t('search.form.departureDatesNotAnswered', { names })}
          </Text>
        )}
      </Group>
    );
  }
  const text = {
    loading: t('search.form.departureDatesLoading'),
    none: t('search.form.departureDatesNone'),
    failed: t('search.form.departureDatesFailed'),
  }[note.kind];
  return (
    <Text size="xs" c="dimmed" mt={4} aria-live="polite" data-departure-note>
      {note.silent.length === 0 ? text : t('search.form.departureDatesSilent', { text, names })}
    </Text>
  );
}
