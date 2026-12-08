import 'dayjs/locale/ru';
import type { PanelDepartureDatesResponse } from '@amin/contracts';
import { Text } from '@mantine/core';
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
 * browser's own calendar cannot be coloured. The days with departures of the city and the country
 * chosen are green in it — filled when chosen — and say so to a reader of the screen; every other
 * day is as before and may be chosen: a supplier's data may lack a day.
 */

/** The calendar in Russian, the week from Monday. */
const CALENDAR: DatesProviderSettings = { locale: 'ru', firstDayOfWeek: 1, weekendDays: [0, 6] };

/** One field of a date of departure: `value` and `onChange` — `YYYY-MM-DD`, empty when none. */
export function DepartureDateInput({
  label,
  value,
  onChange,
  error,
  departures,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: boolean;
  /** The days with departures (`YYYY-MM-DD`): green. */
  departures: ReadonlySet<string>;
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
          if (!departures.has(date)) return {};
          const look =
            date === value ? SEARCH_LOOK.departureDay.chosen : SEARCH_LOOK.departureDay.free;
          return {
            'aria-label': t('search.form.departureDay', {
              day: dayjs(date).locale('ru').format('D MMMM YYYY'),
            }),
            title: t('search.form.departureDayTitle'),
            'data-departure': true,
            style: { backgroundColor: look.background, color: look.color, fontWeight: 700 },
          };
        }}
      />
    </DatesProvider>
  );
}

/** What the line under the dates says; null — nothing (the city or the country not chosen). */
export function departureNoteOf(
  chosen: boolean,
  query: { data: PanelDepartureDatesResponse | undefined; isPending: boolean; isError: boolean },
): { kind: 'loading' | 'shown' | 'none' | 'failed'; silent: string[] } | null {
  if (!chosen) return null;
  if (query.isError) return { kind: 'failed', silent: [] };
  if (query.data === undefined) return query.isPending ? { kind: 'loading', silent: [] } : null;
  if (!query.data.suppliers.some((one) => one.ok)) return { kind: 'failed', silent: [] };
  return {
    kind: query.data.dates.length === 0 ? 'none' : 'shown',
    silent: query.data.suppliers.filter((one) => !one.ok).map((one) => one.name),
  };
}

/**
 * The line under the dates (stage 10, part 74): the days with departures load, are green, are none,
 * or were not got — grey, never an error of the form; who did not answer, when another did.
 */
export function DepartureDatesNote({
  chosen,
  query,
}: {
  chosen: boolean;
  query: { data: PanelDepartureDatesResponse | undefined; isPending: boolean; isError: boolean };
}) {
  const { t } = useTranslation();
  const note = departureNoteOf(chosen, query);
  if (note === null) return null;
  const text = {
    loading: t('search.form.departureDatesLoading'),
    shown: t('search.form.departureDatesShown'),
    none: t('search.form.departureDatesNone'),
    failed: t('search.form.departureDatesFailed'),
  }[note.kind];
  return (
    <Text size="xs" c="dimmed" mt={4} aria-live="polite" data-departure-note>
      {note.silent.length === 0
        ? text
        : t('search.form.departureDatesSilent', { text, names: note.silent.join(', ') })}
    </Text>
  );
}
