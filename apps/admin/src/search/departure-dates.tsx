import 'dayjs/locale/ru';
import {
  DEPARTURE_SEATS,
  type DepartureSeats,
  type PanelDepartureDatesResponse,
} from '@amin/contracts';
import { Box, Group, Text } from '@mantine/core';
import { DateInput, DatesProvider, type DatesProviderSettings } from '@mantine/dates';
import { IconCalendar } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';
import { formDayText, parseFormDay } from './search-form-values.js';

/*
 * The dates of departure of the search form (stage 10, part 74 — the owner, 2026-12-08: «когда в
 * поиске туров открываю календарь для выбора дат нужно там уже зеленым показывать даты вылета есть
 * или нет»): a field of a date that is typed (`18.12.2026`) or picked in Mantine's calendar — the
 * browser's own calendar cannot be coloured. Part 75 (the owner, 2026-12-08: «только дни с
 * местами. там где нет мест но есть вылеты красить красным. а где мало мест желтым»): a day with
 * departures of the city and the country chosen is coloured by the seats of its flight for the
 * party of the form — green with seats, yellow with few, red with none, light blue when the
 * supplier does not tell (Kompas may tell it of no day) — filled, deeper when chosen, and says its
 * seats to a reader of the screen and in its tip. Every other day is as before and may be chosen:
 * a supplier's data may lack a day.
 */

/** The calendar in Russian, the week from Monday. */
const CALENDAR: DatesProviderSettings = { locale: 'ru', firstDayOfWeek: 1, weekendDays: [0, 6] };

/** What the query of the days gives the line under the dates. */
interface DepartureDatesQuery {
  data: PanelDepartureDatesResponse | undefined;
  isPending: boolean;
  isError: boolean;
  /** The days of the party before, while those of a new one load (part 75). */
  isPlaceholderData?: boolean;
}

/** One field of a date of departure: `value` and `onChange` — `YYYY-MM-DD`, empty when none. */
export function DepartureDateInput({
  label,
  value,
  onChange,
  error,
  days,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: boolean;
  /** The days with departures (`YYYY-MM-DD`) and the seats of each. */
  days: ReadonlyMap<string, DepartureSeats>;
}) {
  const { t } = useTranslation();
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
        getDayProps={(date) => {
          const seats = days.get(date);
          if (seats === undefined) return {};
          const look = SEARCH_LOOK.departureDay[seats];
          const shown = date === value ? look.chosen : look.free;
          const words = t(`search.form.departureSeats.${seats}`);
          return {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
              seats: words,
            }),
            title: words,
            'data-seats': seats,
            style: { backgroundColor: shown.background, color: shown.color, fontWeight: 700 },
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
): {
  kind: 'loading' | 'shown' | 'none' | 'failed';
  /** The seats the days of the answer have, the best first: the legend. */
  seats: DepartureSeats[];
  silent: string[];
} | null {
  if (!chosen) return null;
  if (query.isError) return { kind: 'failed', seats: [], silent: [] };
  if (query.isPlaceholderData === true) return { kind: 'loading', seats: [], silent: [] };
  const { data } = query;
  if (data === undefined) {
    return query.isPending ? { kind: 'loading', seats: [], silent: [] } : null;
  }
  if (!data.suppliers.some((one) => one.ok)) return { kind: 'failed', seats: [], silent: [] };
  const seats = DEPARTURE_SEATS.filter((kind) => data.days.some((day) => day.seats === kind));
  return {
    kind: seats.length === 0 ? 'none' : 'shown',
    seats,
    silent: data.suppliers.filter((one) => !one.ok).map((one) => one.name),
  };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are none, or were
 * not got — grey, never an error of the form; who did not answer, when another did. With days — the
 * legend of their colours (part 75): a square of the fill and the words of each kind there is.
 */
export function DepartureDatesNote({
  chosen,
  query,
}: {
  chosen: boolean;
  query: DepartureDatesQuery;
}) {
  const { t } = useTranslation();
  const note = departureNoteOf(chosen, query);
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
        {note.seats.map((seats) => {
          const look = SEARCH_LOOK.departureDay[seats].free;
          return (
            <Group key={seats} gap={4} wrap="nowrap">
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
                {t(`search.form.departureSeats.${seats}`)}
              </Text>
            </Group>
          );
        })}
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
