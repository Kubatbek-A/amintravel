import 'dayjs/locale/ru';
import {
  type DepartureSeats,
  type PanelDepartureDatesResponse,
  SEARCH_MAX_CHECK_IN_DAYS,
  SEARCH_MAX_DAYS_AHEAD,
} from '@amin/contracts';
import { Box, Button, Group, Popover, Stack, Text, TextInput } from '@mantine/core';
import { DatePicker, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { IconCalendar } from '@tabler/icons-react';
import dayjs from 'dayjs';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { type DepartureDay, monthOf, nextMonth, shortPrice } from './departure-days.js';
import {
  AROUND_DAYS,
  dayOpen,
  type DepartureRange,
  lastDayOf,
  pickDay,
  type RangeEnd,
  type RangePreset,
  rangePresets,
  rangeShown,
} from './departure-range.js';
import { formDayText, parseFormDay, parseTypedDay, plusDays } from './search-form-values.js';
import { priceText } from './search-text.js';

/*
 * The dates of departure of the search form (stage 10, part 74 — the owner, 2026-12-08: «когда в
 * поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть
 * или нет»): fields of the dates that are typed (`18.12.2026`) or picked in Mantine's calendar — the
 * browser's own calendar cannot be coloured. Part 81 (the owner, 2026-12-09, Kompas's calendar
 * beside ours: «почему отличается от компаса? … сделай как у них»): a day with departures is
 * coloured by the seats of its flight for the party, as Kompas colours its own (part 75: green with
 * seats, yellow with few, light blue when not told, red with none), at once — the prices do not
 * hold it; the cheapest tour of a day (part 77) is told under the number when known and colours
 * nothing (departure-days.ts). Part 91: one calendar of the period for both fields
 * (DepartureRangeInput); a day without data may be chosen all the same — a supplier's data may lack
 * a day — but none before today.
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

/** A field of one end of the period: typed by hand, the calendar opened by a click or ↓. */
function DayField({
  inputRef,
  id,
  label,
  value,
  today,
  error,
  errorMessageId,
  active,
  onValue,
  onOpen,
  onClose,
  onDown,
  onBlur,
}: {
  inputRef: (input: HTMLInputElement | null) => void;
  id: string | undefined;
  label: string;
  value: string;
  today: string;
  error: boolean;
  errorMessageId: string | undefined;
  /** The calendar is open and its next click sets this end. */
  active: boolean;
  onValue: (value: string) => void;
  onOpen: () => void;
  onClose: () => void;
  /** ↓: the calendar opened and the focus in it. */
  onDown: () => void;
  onBlur: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  // What is typed, while it is not yet the value: shown as long as the value is the one it was
  // typed over (a click of the calendar or «Даты шире» shows theirs).
  const [draft, setDraft] = useState<{ text: string; over: string } | null>(null);
  const text = draft !== null && draft.over === value ? draft.text : formDayText(value);
  /** A whole date at once; `18.12` and anything else once the field is left or Enter pressed. */
  const commit = (typed: string): void => {
    const day = parseTypedDay(typed, today);
    if (day !== null) {
      setDraft(null);
      onValue(day);
      return;
    }
    // Not a date: the text stays to be fixed, the value is none — the form says so at the field.
    setDraft(typed.trim() === '' ? null : { text: typed, over: '' });
    onValue('');
  };
  return (
    <TextInput
      ref={inputRef}
      id={id}
      aria-label={label}
      aria-errormessage={errorMessageId}
      aria-haspopup="dialog"
      autoComplete="off"
      inputMode="numeric"
      placeholder={t('search.form.datePlaceholder')}
      value={text}
      error={error}
      data-active={active || undefined}
      styles={
        active
          ? {
              input: { borderColor: 'var(--mantine-primary-color-filled)', boxShadow: ACTIVE_RING },
            }
          : undefined
      }
      rightSection={<IconCalendar size={16} aria-hidden />}
      rightSectionPointerEvents="none"
      onChange={(event) => {
        const typed = event.currentTarget.value;
        const whole = parseFormDay(typed);
        setDraft({ text: typed, over: whole ?? value });
        if (whole !== null) onValue(whole);
      }}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          onDown();
        } else if (event.key === 'Escape') {
          onClose();
        } else if (event.key === 'Enter' && draft !== null && draft.over === value) {
          // What was typed is the date first: Enter does not search with the one before it.
          event.preventDefault();
          commit(draft.text);
          onClose();
        }
      }}
      onBlur={() => {
        if (draft !== null && draft.over === value && parseFormDay(draft.text) !== value) {
          commit(draft.text);
        }
        onBlur?.();
      }}
    />
  );
}

/** The ring of the field whose end the next click of the calendar sets. */
const ACTIVE_RING = '0 0 0 1px var(--mantine-primary-color-filled)';

/** Two months side by side from this width; one on a phone. */
export const DEPARTURE_TWO_MONTHS = '(min-width: 768px)';

/**
 * The period of departure — «Вылет с» and «Вылет по» — and one calendar of both (stage 10, part 91
 * — the owner, 2026-12-10: «Добавь норм контроль датами, календарями в поиске туров а то сейчас
 * неудобно»): a click of a field opens it, set to that end; a click of a day sets «с», the next one
 * «по» (the days between lit, as the mouse goes), and it closes; after «с» alone the period is
 * that day until «по» is clicked. Two months side by side on a wide screen, one on a phone; the days before today and
 * past the limits of the server cannot be picked; the periods of one click above, «Очистить» and
 * «Готово» under. Each field is typed into as well (`18.12.2026`, `18.12`). The days keep their
 * colours by the seats and the prices under the numbers (parts 74–81); the months shown are told
 * to the form (`onMonth`): their prices are asked.
 */
export function DepartureRangeInput({
  ids,
  from,
  to,
  onChange,
  onBlur,
  errors,
  errorMessageId,
  today,
  days,
  names,
  onMonth,
}: {
  ids: { from?: string; to?: string };
  from: string;
  to: string;
  onChange: (range: DepartureRange) => void;
  /** A field is left: its error is told from then on. */
  onBlur?: (end: RangeEnd) => void;
  errors: { from: boolean; to: boolean };
  /** The id of the error of the period. */
  errorMessageId?: string | undefined;
  today: string;
  /** The days with departures or a tour (`YYYY-MM-DD`) and what each is. */
  days: ReadonlyMap<string, DepartureDay>;
  /** The names of the suppliers by their codes, for the tips of the days. */
  names: ReadonlyMap<string, string>;
  /** The calendar shows a month (`YYYY-MM`): its prices are asked. */
  onMonth: (month: string) => void;
}) {
  const { t } = useTranslation();
  const narrow = useMediaQuery(DEPARTURE_NARROW) === true;
  const columns = useMediaQuery(DEPARTURE_TWO_MONTHS) === true ? 2 : 1;
  const daySize = narrow ? DEPARTURE_DAY_SIZE_NARROW : DEPARTURE_DAY_SIZE;
  const range: DepartureRange = { from, to };
  // The end the next click sets; null — the calendar is closed.
  const [end, setEnd] = useState<RangeEnd | null>(null);
  const [shown, setShown] = useState(() => rangeShown(range, 'from', columns, today));
  const [hovered, setHovered] = useState<string | null>(null);
  const dropdown = useRef<HTMLDivElement>(null);
  // ↓ in a field: the day of the period, or the first that can be picked, takes the focus — the
  // arrows go over the days, Enter picks one.
  const focusDay = useRef(false);
  const toDay = () =>
    dropdown.current?.querySelector<HTMLButtonElement>('table button[tabindex="0"]')?.focus();
  const tell = (month: string) => {
    onMonth(month);
    if (columns > 1) onMonth(nextMonth(month));
  };
  const open = (which: RangeEnd) => {
    if (end === null) {
      const month = rangeShown(range, which, columns, today);
      setShown(month);
      tell(month);
    }
    setEnd(which);
  };
  // The fields: the focus comes back to one when the calendar closes from the keyboard.
  const inputs = useRef<Record<RangeEnd, HTMLInputElement | null>>({ from: null, to: null });
  const close = () => {
    if (end !== null && dropdown.current?.contains(document.activeElement) === true) {
      inputs.current[end]?.focus();
    }
    setEnd(null);
    setHovered(null);
  };
  const pick = (day: string) => {
    if (end === null) return;
    const picked = pickDay(range, end, day);
    onChange(picked.range);
    setHovered(null);
    if (picked.next === null) close();
    else setEnd(picked.next);
  };
  const choose = (preset: RangePreset) => {
    onChange(preset.range);
    setShown(monthOf(preset.range.from));
    setEnd(null);
    setHovered(null);
  };
  /** A value typed: the calendar, when open, turns to its month. */
  const typed = (which: RangeEnd) => (value: string) => {
    onChange(which === 'from' ? { from: value, to } : { from, to: value });
    if (end !== null && value !== '') {
      const month = monthOf(value);
      const inSight = month === shown || (columns > 1 && month === nextMonth(shown));
      if (!inSight) {
        setShown(month);
        tell(month);
      }
    }
  };
  // The period lit: «с» to «по», or to the day under the mouse while «по» is picked.
  const last = end === 'to' && from !== '' && hovered !== null && hovered >= from ? hovered : to;
  const lit = from !== '' && last !== '' && last >= from ? { from, to: last } : null;
  const hint =
    end === 'to' && from !== ''
      ? t('search.form.rangePickTo', {
          from: formDayText(from),
          last: formDayText(lastDayOf(from)),
          days: SEARCH_MAX_CHECK_IN_DAYS,
        })
      : t('search.form.rangePickFrom');
  const presets = rangePresets(today, parseFormDay(from) ?? '');
  const field = (which: RangeEnd) => (
    <DayField
      inputRef={(input) => {
        inputs.current[which] = input;
      }}
      id={ids[which]}
      label={t(which === 'from' ? 'search.form.checkInFrom' : 'search.form.checkInTo')}
      value={which === 'from' ? from : to}
      today={today}
      error={errors[which]}
      errorMessageId={errorMessageId}
      active={end === which}
      onValue={typed(which)}
      onOpen={() => open(which)}
      onClose={close}
      onDown={() => {
        if (end === null) {
          // Once it is open.
          focusDay.current = true;
          open(which);
        } else {
          setEnd(which);
          toDay();
        }
      }}
      onBlur={onBlur === undefined ? undefined : () => onBlur(which)}
    />
  );
  return (
    <DatesProvider settings={CALENDAR}>
      <Popover
        opened={end !== null}
        onDismiss={close}
        position="bottom-start"
        shadow="md"
        trapFocus={false}
        returnFocus={false}
        middlewares={{ flip: true, shift: true }}
        // Whole in sight once open: on a phone it is longer than the room under the fields.
        onEnterTransitionEnd={() => {
          dropdown.current?.scrollIntoView?.({ block: 'nearest' });
          if (focusDay.current) toDay();
          focusDay.current = false;
        }}
      >
        <Popover.Target>
          <Group gap={6} wrap="nowrap" align="center" mt={4}>
            <Box style={{ flex: 1, minWidth: 0 }}>{field('from')}</Box>
            <Text c="dimmed" aria-hidden>
              –
            </Text>
            <Box style={{ flex: 1, minWidth: 0 }}>{field('to')}</Box>
          </Group>
        </Popover.Target>
        <Popover.Dropdown
          ref={dropdown}
          data-dates-dropdown
          aria-label={t('search.form.rangeCalendar')}
          p={narrow ? DEPARTURE_NARROW_PADDING : 'md'}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
        >
          {/* As wide as the months: the periods of one click and the hint wrap within them. */}
          <Stack gap="xs" style={{ width: 'min-content' }}>
            <Group gap={6} role="group" aria-label={t('search.form.rangePresets')}>
              {presets.map((preset) => (
                <Button
                  key={preset.key}
                  size="compact-xs"
                  variant="light"
                  onClick={() => choose(preset)}
                >
                  {preset.key === 'around'
                    ? t('search.form.rangeAround', {
                        days: AROUND_DAYS,
                        day: formDayText(preset.day).slice(0, 5),
                      })
                    : preset.key === 'next'
                      ? t('search.form.rangeNext', {
                          month: dayjs(`${preset.month}-01`).locale('ru').format('MMMM'),
                        })
                      : t(`search.form.range.${preset.key}`)}
                </Button>
              ))}
            </Group>
            <DatePicker
              numberOfColumns={columns}
              columnsToScroll={1}
              value={null}
              onChange={(day) => {
                if (day !== null) pick(day);
              }}
              date={`${shown}-01`}
              onDateChange={(date) => {
                const month = monthOf(date);
                setShown(month);
                tell(month);
              }}
              minDate={today}
              maxDate={plusDays(today, SEARCH_MAX_DAYS_AHEAD + SEARCH_MAX_CHECK_IN_DAYS - 1)}
              excludeDate={(date) => end !== null && !dayOpen(date, end, range, today)}
              highlightToday
              nextLabel={t('search.form.nextMonth')}
              previousLabel={t('search.form.previousMonth')}
              styles={{ day: { width: daySize, height: daySize } }}
              onMouseLeave={() => setHovered(null)}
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
                const edge = date === from || date === to;
                const inside = lit !== null && date >= lit.from && date <= lit.to;
                const marks = {
                  selected: edge,
                  inRange: inside && lit.from !== lit.to,
                  firstInRange: lit !== null && date === lit.from && lit.from !== lit.to,
                  lastInRange: lit !== null && date === lit.to && lit.from !== lit.to,
                  onMouseEnter: () => setHovered(date),
                };
                const day = days.get(date);
                if (day === undefined) return marks;
                const words = departureDayWords(day, t, names);
                const said = {
                  ...marks,
                  'aria-label': t('search.form.departureDay', {
                    day: dayjs(date).locale('ru').format('D MMMM YYYY'),
                    seats: words,
                  }),
                  title: words,
                };
                // A tour of a day without the seats told, or a day that cannot be picked: its
                // words, no colour.
                const closed = date < today || (end !== null && !dayOpen(date, end, range, today));
                if (day.seats === undefined || closed) return said;
                // The days of the period filled with the colour of their seats, its ends ringed.
                const look = SEARCH_LOOK.departureDay[day.seats];
                const shownLook = inside || edge ? look.chosen : look.free;
                return {
                  ...said,
                  'data-day': day.seats,
                  style: {
                    backgroundColor: shownLook.background,
                    color: shownLook.color,
                    fontWeight: 700,
                    ...(edge ? { boxShadow: EDGE_RING } : {}),
                  },
                };
              }}
            />
            {/* Room for the longest hint: the window does not grow under the mouse. */}
            <Text size="xs" c="dimmed" aria-live="polite" mih={columns > 1 ? 36 : 54}>
              {hint}
            </Text>
            <Group justify="space-between" gap="xs">
              <Button
                size="compact-sm"
                variant="subtle"
                color="gray"
                disabled={from === '' && to === ''}
                onClick={() => {
                  onChange({ from: '', to: '' });
                  setHovered(null);
                  setEnd('from');
                }}
              >
                {t('search.form.rangeClear')}
              </Button>
              <Button size="compact-sm" onClick={close}>
                {t('search.form.rangeDone')}
              </Button>
            </Group>
          </Stack>
        </Popover.Dropdown>
      </Popover>
    </DatesProvider>
  );
}

/** The ring of an end of the period over the colour of its seats. */
const EDGE_RING = 'inset 0 0 0 2px var(--mantine-color-dark-6)';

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
