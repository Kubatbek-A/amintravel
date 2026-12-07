import {
  type PanelHotelListItem,
  SEARCH_PANEL_HOTEL_LIST_MAX,
  SEARCH_PANEL_HOTELS_MAX,
  SEARCH_PANEL_SUPPLIERS_MAX,
  type SearchPanelHotelAsk,
} from '@amin/contracts';
import {
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Pill,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { type ReactNode, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { filterHotels, HOTEL_LIST_STEP, hotelLine, indexHotels } from './hotel-list-model.js';
import { usePanelHotelList, usePanelHotelOptions } from './use-search.js';
import { hotelTitle } from './search-words.js';

/** The longest name of a hotel the form names (SearchPanelHotelAskSchema). */
const ASK_NAME_MAX = 200;
/** How long the words of the search rest before the list is narrowed by them, in ms. */
const WORDS_REST_MS = 250;

/** A hotel a row shows: of the list of the direction, or of the names alike (without a mark). */
type HotelChoice = Pick<PanelHotelListItem, 'key' | 'name' | 'stars' | 'resort' | 'at'> &
  Partial<Pick<PanelHotelListItem, 'agency'>>;

/** A row of the list: a box with the hotel's name, stars and resort, and the agency's mark. */
function HotelRow({
  hotel,
  checked,
  disabled,
  onToggle,
}: {
  hotel: HotelChoice;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const agency = hotel.agency ?? null;
  const place = [hotel.stars, hotel.resort]
    .filter((part) => part !== null && part !== '')
    .join(', ');
  return (
    <Checkbox
      size="xs"
      checked={checked}
      disabled={disabled}
      onChange={onToggle}
      aria-label={
        agency === null ? hotelLine(hotel) : `${hotelLine(hotel)}, ${t('search.panel.agency')}`
      }
      label={
        <>
          <Text span size="sm">
            {hotelTitle(hotel.name)}
          </Text>
          {place !== '' && (
            <Text span size="xs" c="dimmed" ml={6}>
              {place}
            </Text>
          )}
          {agency !== null && (
            <Badge
              component="span"
              size="xs"
              ml={6}
              radius="sm"
              variant="light"
              color={agency === 'last' ? 'gray' : 'violet'}
              style={{ textTransform: 'none' }}
            >
              {t('search.panel.agency')}
            </Badge>
          )}
        </>
      }
    />
  );
}

/**
 * «Отели» of the form (stage 10, part 50 — the owner, 2026-12-02: «должен быть весь список отелей
 * которые есть по данному направлению и плюс поиск»): once the city and the country are chosen,
 * every hotel of the direction with a box (the resorts chosen narrow it on the server), the
 * agency's first; the words of the search narrow it here, and when no name has them, the names
 * alike of the API's finder (`GET /api/search/hotels`) are offered. The rows come HOTEL_LIST_STEP at
 * a time. The hotels chosen are shown apart, kept while the words and the resorts change,
 * SEARCH_PANEL_HOTELS_MAX at most; the form mounts the field anew for another city or country, the
 * words of its search going with the hotels chosen.
 */
export function HotelListField({
  departure,
  country,
  resorts,
  value,
  onChange,
}: {
  departure: string | null;
  country: string | null;
  resorts: readonly string[];
  value: SearchPanelHotelAsk[];
  onChange: (hotels: SearchPanelHotelAsk[]) => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const [words, setWords] = useState('');
  const [debounced] = useDebouncedValue(words, WORDS_REST_MS);
  const list = usePanelHotelList(departure, country, resorts);
  const indexed = useMemo(() => indexHotels(list.data?.hotels ?? []), [list.data]);
  const found = useMemo(() => filterHotels(indexed, debounced), [indexed, debounced]);
  // The names alike of the API's finder: asked only when no name of the list has the words.
  const alike = usePanelHotelOptions(country, debounced, indexed.length > 0 && found.length === 0);
  const alikeHotels = alike.isPlaceholderData || alike.isError ? [] : (alike.data?.hotels ?? []);
  // «Показать ещё» counts for one list and one search: another starts from the first rows again.
  const shownFor = `${list.dataUpdatedAt}|${debounced}`;
  const [more, setMore] = useState({ for: shownFor, count: HOTEL_LIST_STEP });
  const count = more.for === shownFor ? more.count : HOTEL_LIST_STEP;
  const ready = departure !== null && country !== null;
  const chosen = new Set(value.map((hotel) => hotel.key));
  const full = value.length >= SEARCH_PANEL_HOTELS_MAX;

  const remove = (key: string) => onChange(value.filter((hotel) => hotel.key !== key));
  const toggle = (hotel: HotelChoice) => {
    if (chosen.has(hotel.key)) remove(hotel.key);
    else if (!full) {
      onChange([
        ...value,
        {
          key: hotel.key,
          name: hotel.name.slice(0, ASK_NAME_MAX),
          at: hotel.at.slice(0, SEARCH_PANEL_SUPPLIERS_MAX),
        },
      ]);
    }
  };
  const row = (hotel: HotelChoice) => (
    <HotelRow
      key={hotel.key}
      hotel={hotel}
      checked={chosen.has(hotel.key)}
      disabled={full && !chosen.has(hotel.key)}
      onToggle={() => toggle(hotel)}
    />
  );
  const loading = (text: string) => (
    <Group gap="xs">
      <Loader size="xs" />
      <Text size="sm" c="dimmed">
        {text}
      </Text>
    </Group>
  );

  let rows: ReactNode;
  if (!ready) {
    rows = (
      <Text size="sm" c="dimmed">
        {t('search.form.hotelsPick')}
      </Text>
    );
  } else if (list.isPending) {
    rows = loading(t('search.form.hotelsLoading'));
  } else if (list.isError) {
    rows = (
      <Group gap="xs">
        <Text size="sm" c="red">
          {t('search.form.hotelsFailed')}
        </Text>
        <Button variant="default" size="compact-xs" onClick={() => void list.refetch()}>
          {t('errors.retry')}
        </Button>
      </Group>
    );
  } else if (indexed.length === 0) {
    rows = (
      <Text size="sm" c="dimmed">
        {t(resorts.length === 0 ? 'search.form.hotelsEmpty' : 'search.form.hotelsEmptyResorts')}
      </Text>
    );
  } else if (found.length > 0) {
    rows = (
      <Stack gap={4}>
        {found.slice(0, count).map(row)}
        {found.length > count && (
          <Button
            variant="subtle"
            size="compact-xs"
            onClick={() => setMore({ for: shownFor, count: count + HOTEL_LIST_STEP })}
          >
            {t('search.form.hotelsMore', { left: found.length - count })}
          </Button>
        )}
      </Stack>
    );
  } else if (alike.isFetching) {
    rows = loading(t('app.loading'));
  } else if (alikeHotels.length > 0) {
    rows = (
      <Stack gap={4}>
        <Text size="xs" c="dimmed">
          {t('search.form.hotelsAlike')}
        </Text>
        {alikeHotels.map(row)}
      </Stack>
    );
  } else {
    rows = (
      <Text size="sm" c="dimmed">
        {t('search.form.hotelsNone')}
      </Text>
    );
  }

  return (
    <Stack gap={6} role="group" aria-labelledby={titleId}>
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Text id={titleId} size="sm" fw={500}>
          {t('search.form.hotels')}
        </Text>
        <Group gap="xs" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {value.length === 0
              ? t('search.form.hotelsAny')
              : t('search.form.hotelsChosen', {
                  chosen: value.length,
                  max: SEARCH_PANEL_HOTELS_MAX,
                })}
          </Text>
          {value.length > 0 && (
            <Button variant="subtle" size="compact-xs" onClick={() => onChange([])}>
              {t('search.form.hotelsClear')}
            </Button>
          )}
        </Group>
      </Group>
      {value.length > 0 && (
        <Group gap={4} wrap="wrap" role="list" aria-label={t('search.form.hotelsChosenList')}>
          {value.map((hotel) => (
            <Pill
              key={hotel.key}
              role="listitem"
              withRemoveButton
              onRemove={() => remove(hotel.key)}
              removeButtonProps={{
                tabIndex: 0,
                'aria-hidden': false,
                'aria-label': t('search.form.hotelsRemove', { name: hotel.name }),
              }}
            >
              {hotelTitle(hotel.name)}
            </Pill>
          ))}
        </Group>
      )}
      {full && (
        <Text size="xs" c="orange">
          {t('search.form.hotelsLimit', { max: SEARCH_PANEL_HOTELS_MAX })}
        </Text>
      )}
      <TextInput
        size="xs"
        aria-label={t('search.form.hotelsSearch')}
        placeholder={t('search.form.hotelsSearch')}
        leftSection={<IconSearch size={14} aria-hidden />}
        value={words}
        onChange={(event) => setWords(event.currentTarget.value)}
        disabled={!ready}
      />
      {ready && list.isSuccess && indexed.length > 0 && (
        <Text size="xs" c="dimmed">
          {debounced.trim() === ''
            ? t('search.form.hotelsTotal', { total: indexed.length })
            : t('search.form.hotelsFound', { found: found.length, total: indexed.length })}
        </Text>
      )}
      {list.data?.truncated === true && (
        <Text size="xs" c="orange">
          {t('search.form.hotelsTruncated', { max: SEARCH_PANEL_HOTEL_LIST_MAX })}
        </Text>
      )}
      <ScrollArea.Autosize mah={260} type="auto" offsetScrollbars>
        {rows}
      </ScrollArea.Autosize>
    </Stack>
  );
}
