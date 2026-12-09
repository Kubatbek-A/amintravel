import {
  PRIORITY_HOTEL_MARKS,
  PRIORITY_HOTEL_NAME_MAX,
  PRIORITY_HOTEL_READING_STATES,
  type PriorityHotel,
  type PriorityHotelReading,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  NativeSelect,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import {
  IconEye,
  IconEyeOff,
  IconPhoto,
  IconPlus,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { inputOf, type PriorityHotelFilter } from '../api/priority-hotels.js';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { type Column, DataTable } from '../ui/data-table.js';
import { ListState, LoadMore } from '../ui/list-state.js';
import { BookingReading } from './booking-reading.js';
import { HotelPhotosDialog } from './hotel-photos-dialog.js';
import { PriorityHotelDialog } from './priority-hotel-dialog.js';
import { beachLineWord, usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import {
  useDeletePriorityHotel,
  usePriorityHotels,
  useSavePriorityHotel,
} from './use-priority-hotels.js';

const ANY = 'any';
const STATES = [ANY, 'on', 'off'] as const;
type StateFilter = (typeof STATES)[number];
/** The list asks again this long after the last key of its search, not on every key. */
const QUERY_DEBOUNCE_MS = 300;

/** The dialog open over the list, if any. */
type Dialog =
  | { kind: 'edit'; hotel: PriorityHotel | null }
  | { kind: 'remove'; hotel: PriorityHotel }
  | { kind: 'photos'; hotel: PriorityHotel };

/** The colour of the mark of a state of the reading of Booking.com (stage 10, part 81). */
const READING_COLORS: Record<PriorityHotelReading['state'], string> = {
  read: 'green',
  waiting: 'blue',
  failed: 'red',
  searching: 'yellow',
  not_found: 'gray',
  unmatched: 'gray',
};

/**
 * The mark of the reading of Booking.com of a hotel of the list (stage 10, part 81 — the owner: «а
 * какие отели и где уже готовы?»): its photos and types of rooms once read, waiting, failed, its
 * link searched, not found, not in the catalogs; when it was read or tried in the hint.
 */
function ReadingMark({ reading }: { reading: PriorityHotelReading }) {
  const { t } = usePriorityHotelsTranslation();
  const hint = [
    reading.state === 'read' && reading.readAt !== null
      ? t('readingHint.read', { readAt: formatDateTime(reading.readAt) })
      : t(`readingHint.${reading.state}`),
    reading.state !== 'read' && reading.readAt !== null
      ? t('readingHint.readBefore', {
          readAt: formatDateTime(reading.readAt),
          photos: reading.photos,
          rooms: reading.rooms,
        })
      : null,
    reading.attemptedAt !== null && reading.attemptedAt !== reading.readAt
      ? t('readingHint.tried', { attemptedAt: formatDateTime(reading.attemptedAt) })
      : null,
  ]
    .filter((line) => line !== null)
    .join('. ');
  return (
    <Tooltip label={hint} multiline w={280}>
      <Badge
        size="sm"
        variant="light"
        color={READING_COLORS[reading.state]}
        data-reading={reading.state}
        style={{ textTransform: 'none' }}
      >
        {t(`readingStates.${reading.state}`, { photos: reading.photos, rooms: reading.rooms })}
      </Badge>
    </Tooltip>
  );
}

/** The rows in a row of groups: one group per country and resort, in the order of the list. */
function groupsOf(
  rows: readonly PriorityHotel[],
  noResort: string,
): { name: string; rows: PriorityHotel[] }[] {
  const groups: { name: string; rows: PriorityHotel[] }[] = [];
  for (const row of rows) {
    const name = `${row.country} · ${row.resort ?? noResort}`;
    const last = groups.at(-1);
    if (last?.name === name) last.rows.push(row);
    else groups.push({ name, rows: [row] });
  }
  return groups;
}

/** Deleting a row, after a question. */
function RemoveDialog({ hotel, onClose }: { hotel: PriorityHotel; onClose: () => void }) {
  const { t, common } = usePriorityHotelsTranslation();
  const remove = useDeletePriorityHotel();
  return (
    <Modal opened onClose={onClose} title={t('removeDialog.title')}>
      <Stack>
        <Text size="sm">{t('removeDialog.text', { name: hotel.name })}</Text>
        {remove.error && (
          <Alert color="red" role="alert">
            {errorMessage(remove.error, common)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            color="red"
            loading={remove.isPending}
            onClick={() => remove.mutate(hotel.id, { onSuccess: onClose })}
          >
            {t('removeDialog.confirm')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * The agency's list of hotels (stage 10, part 1), administrators only: the rows by country and
 * resort, a table to a group, found by words, country, mark and state — all four in the address
 * (`?q`, `?country`, `?mark`, `?state`), and — stage 10, part 81 — the state of the reading of
 * Booking.com (`?reading`, each row with its mark); «Показать ещё» by 100; a click on a row edits it; a row is
 * switched on or off and deleted from its own buttons. «Найден у поставщиков» says how many hotels
 * of the suppliers' catalogs match the row. A manager only reads the list (the upload of the
 * agency's own photos of part 61 is removed: the owner, 2026-12-08, task 12). The photos of a hotel
 * and its types of rooms from Booking.com (stage 10, part 72) — its own button; a manager's click on
 * a row opens them. The reading of Booking.com above the list — the administrators.
 */
export function PriorityHotelsTab() {
  const { t, common } = usePriorityHotelsTranslation();
  const me = useCurrentManager();
  const admin = me.data?.role === 'admin';
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [words] = useDebouncedValue(query.trim(), QUERY_DEBOUNCE_MS);
  const country = params.get('country');
  const mark = PRIORITY_HOTEL_MARKS.find((item) => item === params.get('mark')) ?? null;
  const state: StateFilter = STATES.find((item) => item === params.get('state')) ?? ANY;
  const reading =
    PRIORITY_HOTEL_READING_STATES.find((item) => item === params.get('reading')) ?? null;
  const [dialog, setDialog] = useState<Dialog>();
  const close = () => setDialog(undefined);
  const write = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null || value === '') next.delete(name);
    else next.set(name, value);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (words !== (params.get('q') ?? '')) write('q', words);
    // Only the typing writes the search into the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);
  const filter: PriorityHotelFilter = {
    q: words,
    country: country === '' ? null : country,
    mark,
    active: state === ANY ? null : state === 'on',
    reading,
  };
  const hotels = usePriorityHotels(filter);
  const switchOver = useSavePriorityHotel();
  const pages = hotels.data?.pages ?? [];
  const rows = pages.flatMap((page) => page.hotels);
  const countries = pages[0]?.countries ?? [];
  const filtered =
    words !== '' || filter.country !== null || mark !== null || state !== ANY || reading !== null;

  const columns: Column<PriorityHotel>[] = [
    {
      key: 'name',
      header: t('name'),
      cell: (hotel) => (
        <>
          <Group gap={6} wrap="nowrap">
            <Text size="sm" fw={500}>
              {hotel.name}
            </Text>
            {hotel.kind === 'chain' && (
              <Badge size="xs" variant="outline">
                {t('chain')}
              </Badge>
            )}
          </Group>
          {hotel.aliases.length > 0 && (
            <Text size="xs" c="dimmed">
              {t('aliases', { aliases: hotel.aliases.join(', ') })}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'mark',
      header: t('mark'),
      cell: (hotel) =>
        hotel.first ? (
          <Badge variant="light" color="green">
            {t('marks.first')}
          </Badge>
        ) : hotel.last ? (
          <Badge variant="light" color="orange">
            {t('marks.last')}
          </Badge>
        ) : null,
    },
    {
      key: 'segment',
      header: t('segment'),
      cell: (hotel) =>
        hotel.segment === null ? null : <Text size="sm">{t(`segments.${hotel.segment}`)}</Text>,
    },
    {
      key: 'adults',
      header: t('adults'),
      cell: (hotel) =>
        hotel.adultsOnlyFrom === null ? null : (
          <Text size="sm">{t('adultsFrom', { age: hotel.adultsOnlyFrom })}</Text>
        ),
    },
    {
      key: 'beach',
      header: t('beach'),
      cell: (hotel) => {
        const word = beachLineWord(hotel.beachLine);
        return word === null ? null : <Text size="sm">{t(`beachShort.${word}`)}</Text>;
      },
    },
    {
      key: 'note',
      header: t('note'),
      from: 1200,
      cell: (hotel) => (
        <Text size="xs" c="dimmed">
          {hotel.note}
        </Text>
      ),
    },
    {
      key: 'found',
      header: t('found'),
      align: 'right',
      cell: (hotel) =>
        hotel.found === 0 ? (
          <Text size="sm" c="red">
            {t('notFound')}
          </Text>
        ) : (
          <Text size="sm">{formatDecimal(hotel.found, 0)}</Text>
        ),
    },
    {
      key: 'reading',
      header: t('readingColumn'),
      cell: (hotel) => (hotel.reading == null ? null : <ReadingMark reading={hotel.reading} />),
    },
    {
      key: 'actions',
      header: <VisuallyHidden>{t('actions')}</VisuallyHidden>,
      width: admin ? 120 : 48,
      cell: (hotel) => (
        <Group gap={2} wrap="nowrap" justify="flex-end">
          {hotel.kind === 'hotel' && (
            <Tooltip label={t('photosButton')}>
              <ActionIcon
                variant="subtle"
                aria-label={t('photosOf', { name: hotel.name })}
                onClick={(event) => {
                  event.stopPropagation();
                  setDialog({ kind: 'photos', hotel });
                }}
              >
                <IconPhoto size={16} aria-hidden />
              </ActionIcon>
            </Tooltip>
          )}
          {admin && (
            <>
              <Tooltip label={hotel.active ? t('switchOff') : t('switchOn')}>
                <ActionIcon
                  aria-label={
                    hotel.active
                      ? t('switchOffHotel', { name: hotel.name })
                      : t('switchOnHotel', { name: hotel.name })
                  }
                  loading={switchOver.isPending && switchOver.variables?.id === hotel.id}
                  onClick={() =>
                    switchOver.mutate({
                      id: hotel.id,
                      hotel: { ...inputOf(hotel), active: !hotel.active },
                    })
                  }
                >
                  {hotel.active ? (
                    <IconEyeOff size={16} aria-hidden />
                  ) : (
                    <IconEye size={16} aria-hidden />
                  )}
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t('remove')}>
                <ActionIcon
                  color="red"
                  aria-label={t('removeHotel', { name: hotel.name })}
                  onClick={() => setDialog({ kind: 'remove', hotel })}
                >
                  <IconTrash size={16} aria-hidden />
                </ActionIcon>
              </Tooltip>
            </>
          )}
        </Group>
      ),
    },
  ];

  return (
    <Stack gap="md">
      <Text size="sm" c="dimmed" mt={-8}>
        {admin ? t('intro') : t('managerIntro')}
      </Text>
      {admin && <BookingReading />}
      <Group align="flex-end" wrap="wrap" gap="sm">
        <TextInput
          aria-label={t('filters.query')}
          placeholder={t('filters.queryHint')}
          leftSection={<IconSearch size={16} aria-hidden />}
          value={query}
          maxLength={PRIORITY_HOTEL_NAME_MAX}
          onChange={(event) => setQuery(event.currentTarget.value)}
          style={{ flex: '1 1 220px' }}
        />
        <NativeSelect
          aria-label={t('filters.country')}
          value={filter.country ?? ANY}
          w={160}
          data={[
            { value: ANY, label: t('filters.anyCountry') },
            ...[...new Set([...countries, ...(filter.country === null ? [] : [filter.country])])]
              .sort((one, other) => one.localeCompare(other, 'ru'))
              .map((value) => ({ value, label: value })),
          ]}
          onChange={(event) =>
            write('country', event.currentTarget.value === ANY ? null : event.currentTarget.value)
          }
        />
        <NativeSelect
          aria-label={t('filters.mark')}
          value={mark ?? ANY}
          w={190}
          data={[
            { value: ANY, label: t('filters.anyMark') },
            ...PRIORITY_HOTEL_MARKS.map((value) => ({ value, label: t(`marks.${value}`) })),
          ]}
          onChange={(event) =>
            write(
              'mark',
              PRIORITY_HOTEL_MARKS.find((item) => item === event.currentTarget.value) ?? null,
            )
          }
        />
        <NativeSelect
          aria-label={t('filters.state')}
          value={state}
          w={150}
          data={[
            { value: ANY, label: t('filters.anyState') },
            { value: 'on', label: t('filters.on') },
            { value: 'off', label: t('filters.off') },
          ]}
          onChange={(event) => {
            const value = STATES.find((item) => item === event.currentTarget.value) ?? ANY;
            write('state', value === ANY ? null : value);
          }}
        />
        <NativeSelect
          aria-label={t('filters.reading')}
          value={reading ?? ANY}
          w={210}
          data={[
            { value: ANY, label: t('filters.anyReading') },
            ...PRIORITY_HOTEL_READING_STATES.map((value) => ({
              value,
              label: t(`readingFilter.${value}`),
            })),
          ]}
          onChange={(event) =>
            write(
              'reading',
              PRIORITY_HOTEL_READING_STATES.find((item) => item === event.currentTarget.value) ??
                null,
            )
          }
        />
        {admin && (
          <Button
            ml="auto"
            leftSection={<IconPlus size={16} aria-hidden />}
            onClick={() => setDialog({ kind: 'edit', hotel: null })}
            data-hotel-new
          >
            {t('create')}
          </Button>
        )}
      </Group>
      {switchOver.error && (
        <Alert color="red" role="alert">
          {errorMessage(switchOver.error, common)}
        </Alert>
      )}
      <ListState
        query={hotels}
        empty={rows.length === 0}
        emptyTitle={filtered ? t('nothingFound') : t('empty')}
      >
        <Stack gap="lg">
          {groupsOf(rows, t('noResort')).map((group) => (
            <Stack key={group.name} gap={4} component="section" aria-label={group.name}>
              <Title order={4}>{group.name}</Title>
              <DataTable
                rows={group.rows}
                rowKey={(hotel) => hotel.id}
                columns={columns}
                label={t('table', { group: group.name })}
                busy={hotels.isPlaceholderData}
                dimmed={(hotel) => !hotel.active}
                onRowClick={(hotel) =>
                  admin
                    ? setDialog({ kind: 'edit', hotel })
                    : hotel.kind === 'hotel'
                      ? setDialog({ kind: 'photos', hotel })
                      : undefined
                }
              />
            </Stack>
          ))}
        </Stack>
        <LoadMore
          hasNextPage={hotels.hasNextPage}
          isFetchingNextPage={hotels.isFetchingNextPage}
          fetchNextPage={() => void hotels.fetchNextPage()}
          shown={rows.length}
          total={pages.at(-1)?.total}
        />
      </ListState>
      {dialog?.kind === 'edit' && (
        <PriorityHotelDialog hotel={dialog.hotel} countries={countries} onClose={close} />
      )}
      {dialog?.kind === 'remove' && <RemoveDialog hotel={dialog.hotel} onClose={close} />}
      {dialog?.kind === 'photos' && <HotelPhotosDialog hotel={dialog.hotel} onClose={close} />}
    </Stack>
  );
}
