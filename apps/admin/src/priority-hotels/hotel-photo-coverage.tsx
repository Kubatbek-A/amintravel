import { Paper, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { hotelPhotoCoverage } from '../api/hotel-photos.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';

/**
 * One figure of «Расход» (stage 10, part 61; task 12, items 5 and 29): of the hotels shown to the
 * customers or opened by the managers in 30 days, how many have photos — of Booking.com, the
 * agency's own (part 72: apart), else the tour operator's — and how many only a link at
 * Booking.com, or nothing. Nothing while it is not known.
 */
export function HotelPhotoCoverage() {
  const { t } = usePriorityHotelsTranslation();
  const coverage = useQuery({
    queryKey: ['priority-hotels', 'photos', 'coverage'],
    queryFn: ({ signal }) => hotelPhotoCoverage(signal),
  });
  const data = coverage.data;
  if (data === undefined) return null;
  return (
    <Paper withBorder p="md">
      <Stack gap={4}>
        <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
          {t('coverage.title')}
        </Text>
        <Text fw={600}>
          {t('coverage.figure', {
            photos: data.own + data.operator,
            shown: data.shown,
            days: data.days,
          })}
        </Text>
        <Text size="sm" c="dimmed">
          {t('coverage.sources', {
            booking: data.ownBooking,
            own: data.ownAgency,
            operator: data.operator,
            bookingOnly: data.bookingOnly,
            none: data.none,
          })}
        </Text>
      </Stack>
    </Paper>
  );
}
