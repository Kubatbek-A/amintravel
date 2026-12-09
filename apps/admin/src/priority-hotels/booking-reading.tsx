import type { HotelPhotoNight, HotelPhotoReading } from '@amin/contracts';
import { Alert, Badge, Button, Group, Paper, Stack, Table, Text, Tooltip } from '@mantine/core';
import { IconPlayerPlay, IconSearch } from '@tabler/icons-react';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import {
  useFindBookingLinks,
  useHotelPhotoReading,
  useReadHotelPhotosNow,
} from './use-hotel-photos.js';

const MIB = 1024 * 1024;

/** The general photos of a night, every kind together. */
const generalOf = (night: HotelPhotoNight): number =>
  Object.values(night.kinds).reduce((sum, count) => sum + (count ?? 0), 0);

/**
 * What the reading does now (stage 10, part 81 — the owner: «происходит ли дальше загрузка?»): the
 * pages tried of the pass reading, when the one waiting starts, or that none reads and when the next
 * does.
 */
function nowLine(
  data: HotelPhotoReading,
  t: ReturnType<typeof usePriorityHotelsTranslation>['t'],
): string {
  if (data.job === 'running') {
    return data.progress === null
      ? t('reading.now.running')
      : t('reading.now.progress', {
          done: data.progress.done,
          of: data.progress.of,
          started: formatDateTime(data.progress.startedAt),
        });
  }
  if (data.job === 'queued') {
    return data.startsAt === null
      ? t('reading.now.queued')
      : t('reading.now.queuedAt', { at: formatDateTime(data.startsAt) });
  }
  return data.enabled ? t('reading.now.idle') : t('reading.now.off');
}

/**
 * The reading of the pages of Booking.com (stage 10, part 72; task 12, item 28), administrators
 * only: on or off, its job now (waiting or reading), the hotels read and due, the folder of the
 * photos, the last passes with their verdicts, why they stopped and their numbers; «Прочитать
 * сейчас» puts a reading in the queue at once — one at a time, as the night's. Part 76: the hotels of
 * the list by their pages at Booking.com (why there is little to read), «Найти ссылки Booking» — the
 * searches of the pages of those waiting for one, the reading an hour later.
 */
export function BookingReading() {
  const { t, common } = usePriorityHotelsTranslation();
  const reading = useHotelPhotoReading();
  const readNow = useReadHotelPhotosNow();
  const findLinks = useFindBookingLinks();
  const data = reading.data;
  const found = findLinks.data;
  if (data === undefined) return null;
  return (
    <Paper withBorder p="md" component="section" aria-label={t('reading.title')}>
      <Stack gap="xs">
        <Group justify="space-between" align="flex-start">
          <Stack gap={4}>
            <Group gap={6}>
              <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
                {t('reading.title')}
              </Text>
              <Badge size="sm" variant="light" color={data.enabled ? 'green' : 'gray'}>
                {data.enabled ? t('reading.on') : t('reading.off')}
              </Badge>
              {data.job !== null && (
                <Badge size="sm" variant="filled" color={data.job === 'running' ? 'blue' : 'gray'}>
                  {data.job === 'running' ? t('reading.running') : t('reading.queued')}
                </Badge>
              )}
            </Group>
            <Text size="sm">
              {t('reading.hotels', { read: data.hotels.read, waiting: data.hotels.waiting })}
            </Text>
            <Text size="sm" fw={500}>
              {nowLine(data, t)}
            </Text>
            {data.links !== null && <Text size="sm">{t('reading.links', data.links)}</Text>}
            {data.linkSearch !== null && (
              <Text size="sm">
                {data.linkSearch.left === 0
                  ? t('reading.search.none')
                  : `${t('reading.search.left', { left: data.linkSearch.left })} — ${
                      data.linkSearch.stopped === null
                        ? t('reading.search.going')
                        : t(`reading.search.stopped.${data.linkSearch.stopped}`)
                    }`}
              </Text>
            )}
            <Text size="sm" c="dimmed">
              {t('reading.folder', {
                used: formatDecimal(data.folder.usedBytes / MIB, 0),
                limit: formatDecimal(data.folder.limitBytes / MIB, 0),
              })}
            </Text>
          </Stack>
          <Group gap="xs">
            <Tooltip label={t('reading.findLinksHint')}>
              <Button
                variant="default"
                leftSection={<IconSearch size={16} aria-hidden />}
                loading={findLinks.isPending}
                disabled={data.links !== null && data.links.waiting === 0}
                onClick={() => findLinks.mutate()}
              >
                {t('reading.findLinks')}
              </Button>
            </Tooltip>
            <Tooltip label={t('reading.readNowHint')}>
              <Button
                leftSection={<IconPlayerPlay size={16} aria-hidden />}
                loading={readNow.isPending}
                disabled={!data.enabled || data.job !== null}
                onClick={() => readNow.mutate()}
              >
                {t('reading.readNow')}
              </Button>
            </Tooltip>
          </Group>
        </Group>
        {readNow.data !== undefined && (
          <Alert color={readNow.data.status === 'queued' ? 'green' : 'yellow'} role="status">
            {t(`reading.result.${readNow.data.status}`)}
          </Alert>
        )}
        {found !== undefined && (
          <Alert
            color={found.status === 'queued' && found.queued > 0 ? 'green' : 'yellow'}
            role="status"
          >
            {found.status === 'off'
              ? t('reading.linksResult.off')
              : found.queued === 0
                ? t('reading.linksResult.none', found)
                : t('reading.linksResult.queued', found)}
            {found.reading !== null && ` ${t(`reading.linksReading.${found.reading}`)}`}
          </Alert>
        )}
        {findLinks.error && (
          <Alert color="red" role="alert">
            {errorMessage(findLinks.error, common)}
          </Alert>
        )}
        {readNow.error && (
          <Alert color="red" role="alert">
            {errorMessage(readNow.error, common)}
          </Alert>
        )}
        <Text size="sm" fw={600}>
          {t('reading.nights')}
        </Text>
        {data.nights.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('reading.noNights')}
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={900}>
            <Table striped aria-label={t('reading.table')}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('reading.started')}</Table.Th>
                  <Table.Th>{t('reading.verdict')}</Table.Th>
                  <Table.Th>{t('reading.opened')}</Table.Th>
                  <Table.Th>{t('reading.ok')}</Table.Th>
                  <Table.Th>{t('reading.failed')}</Table.Th>
                  <Table.Th>{t('reading.unknown')}</Table.Th>
                  <Table.Th>{t('reading.checks')}</Table.Th>
                  <Table.Th>{t('reading.roomsColumn')}</Table.Th>
                  <Table.Th>{t('reading.roomPhotos')}</Table.Th>
                  <Table.Th>{t('reading.general')}</Table.Th>
                  <Table.Th>{t('reading.fetched')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.nights.map((night) => (
                  <Table.Tr key={night.startedAt}>
                    <Table.Td>{formatDateTime(night.startedAt)}</Table.Td>
                    <Table.Td>
                      <Badge
                        size="xs"
                        variant="light"
                        color={
                          night.verdict === 'good'
                            ? 'green'
                            : night.verdict === 'bad'
                              ? 'red'
                              : 'gray'
                        }
                      >
                        {t(`reading.verdicts.${night.verdict}`)}
                      </Badge>
                      {night.stopped !== null && (
                        <Text size="xs" c="dimmed">
                          {t(`reading.stopped.${night.stopped}`)}
                        </Text>
                      )}
                      {night.switchedOff && (
                        <Text size="xs" c="red">
                          {t('reading.switchedOff')}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>{night.opened}</Table.Td>
                    <Table.Td>{night.ok}</Table.Td>
                    <Table.Td>{night.failed}</Table.Td>
                    <Table.Td>{night.unknown}</Table.Td>
                    <Table.Td>{night.checks}</Table.Td>
                    <Table.Td>{night.rooms}</Table.Td>
                    <Table.Td>{night.roomPhotos}</Table.Td>
                    <Table.Td>{generalOf(night)}</Table.Td>
                    <Table.Td>{night.fetched}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Stack>
    </Paper>
  );
}
