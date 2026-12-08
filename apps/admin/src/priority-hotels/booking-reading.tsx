import type { HotelPhotoNight } from '@amin/contracts';
import { Alert, Badge, Button, Group, Paper, Stack, Table, Text, Tooltip } from '@mantine/core';
import { IconPlayerPlay } from '@tabler/icons-react';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDecimal } from '../format.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import { useHotelPhotoReading, useReadHotelPhotosNow } from './use-hotel-photos.js';

const MIB = 1024 * 1024;

/** The general photos of a night, every kind together. */
const generalOf = (night: HotelPhotoNight): number =>
  Object.values(night.kinds).reduce((sum, count) => sum + (count ?? 0), 0);

/**
 * The reading of the pages of Booking.com (stage 10, part 72; task 12, item 28), administrators
 * only: on or off, its job now (waiting or reading), the hotels read and due, the folder of the
 * photos, the last passes with their verdicts, why they stopped and their numbers; «Прочитать
 * сейчас» puts a reading in the queue at once — one at a time, as the night's.
 */
export function BookingReading() {
  const { t, common } = usePriorityHotelsTranslation();
  const reading = useHotelPhotoReading();
  const readNow = useReadHotelPhotosNow();
  const data = reading.data;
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
            <Text size="sm" c="dimmed">
              {t('reading.folder', {
                used: formatDecimal(data.folder.usedBytes / MIB, 0),
                limit: formatDecimal(data.folder.limitBytes / MIB, 0),
              })}
            </Text>
          </Stack>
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
        {readNow.data !== undefined && (
          <Alert color={readNow.data.status === 'queued' ? 'green' : 'yellow'} role="status">
            {t(`reading.result.${readNow.data.status}`)}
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
