import 'dayjs/locale/ru';
import type { PanelDepartureDatesResponse } from '@amin/contracts';
import { Box, Group, Text } from '@mantine/core';
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { IconCalendar } from '@tabler/icons-react';
import dayjs from 'dayjs';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { type DepartureDay, type DepartureDayKind, monthOf, shortPrice } from './departure-days.js';
import { bishkekDate, formDayText, parseFormDay } from './search-form-values.js';
import { priceText } from './search-text.js';

/*
 * The dates of departure of the search form (stage 10, part 74 — the owner, 2026-12-08: «когда в
 * поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть
 * или нет»): a field of a date that is typed (`18.12.2026`) or picked in Mantine's calendar — the
 * browser's own calendar cannot be coloured. Part 75: the seats of the flight of a day for the
 * party. Part 77 (the owner, 2026-12-08: «Почему здесь все отмечается что есть. А по результатам
 * нету… Как сделано в tourvisor??», then «Хорошо делай все»): a day is lit by the cheapest tour
 * found for the conditions of the form — green, yellow with few seats — its price under the number;
 * a day with departures and no tour grey, with no seats red, its prices not known yet in a dashed
 * frame (departure-days.ts). Every day may be chosen: a supplier's data may lack a day. The month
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
 * A phone (stage 10, part 78 — the owner's photo of 2026-12-09: on 390 the window of «по» wider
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
 * The words of a day for its tip and a reader of the screen: with a tour — the seats, the price
 * «от» and the supplier (`есть места, туры от 1 250 USD, Kompas`); without — its kind.
 */
export function departureDayWords(
  day: DepartureDay,
  t: TFunction,
  names: ReadonlyMap<string, string>,
): string {
  if (day.price === undefined) return t(`search.form.departureKind.${day.kind}`);
  const price = t('search.form.departurePrice', {
    price: priceText(day.price.price, day.price.currency),
    supplier: names.get(day.price.supplier) ?? day.price.supplier,
  });
  if (day.kind === 'few') return t('search.form.departureDayFew', { price });
  return day.seats === 'seats'
    ? t('search.form.departureDaySeats', { price })
    : t('search.form.departureDayTours', { price });
}

/** One field of a date of departure: `value` and `onChange` — `YYYY-MM-DD`, empty when none. */
export function DepartureDateInput({
  label,
  value,
  onChange,
  error,
  days,
  names,
  onMonth,
  align = 'start',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: boolean;
  /** The days with departures or a tour (`YYYY-MM-DD`) and what each is. */
  days: ReadonlyMap<string, DepartureDay>;
  /** The names of the suppliers by their codes, for the tips of the days. */
  names: ReadonlyMap<string, string>;
  /** The calendar is open on a month (`YYYY-MM`): its prices are asked. */
  onMonth: (month: string) => void;
  /**
   * The edge of the field the window of the calendar keeps to (part 78): `end` — its right one,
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
        aria-label={label}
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
          const look = SEARCH_LOOK.departureDay[day.kind];
          const shownLook = date === value ? look.chosen : look.free;
          const words = departureDayWords(day, t, names);
          return {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
              seats: words,
            }),
            title: words,
            'data-day': day.kind,
            style: {
              backgroundColor: shownLook.background,
              color: shownLook.color,
              border: shownLook.border,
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
  kinds: readonly DepartureDayKind[],
): {
  kind: 'loading' | 'shown' | 'none' | 'failed';
  /** The kinds the days of the months asked have, in order: the legend. */
  kinds: DepartureDayKind[];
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
  const datesLoading = query.isPlaceholderData === true || (data === undefined && query.isPending);
  if (datesLoading || prices.loading)
    return { kind: 'loading', kinds: [], prices: null, silent: [] };
  const datesFailed =
    query.isError || (data !== undefined && !data.suppliers.some((one) => one.ok));
  if (datesFailed && prices.failed) return { kind: 'failed', kinds: [], prices: null, silent: [] };
  return { kind: 'none', kinds: [], prices: null, silent };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are none, or were
 * not got — grey, never an error of the form; who did not answer, when another did. With days —
 * the legend of their kinds (parts 75 and 77): a square of the look and the words of each, then
 * whether the prices still load or were not got.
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
  kinds: readonly DepartureDayKind[];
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
                  border: look.border === 'none' ? `1px solid ${look.color}` : look.border,
                  borderRadius: 3,
                }}
              />
              <Text size="xs" c="dimmed">
                {t(`search.form.departureKind.${kind}`)}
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
