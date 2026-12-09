import type { HotelRoom } from '@amin/contracts';
import { formatDecimal } from '../format.js';
import type { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';

type Translate = ReturnType<typeof usePriorityHotelsTranslation>['t'];

/** What a type of room says of itself: what it holds, its area, its beds, extra beds and cots. */
export type RoomFactsOf = Pick<
  HotelRoom,
  'adults' | 'children' | 'guests' | 'area' | 'beds' | 'extraBeds' | 'cots'
>;

/**
 * What a type of room holds, its area and beds, in one line; empty — the page said nothing (stage
 * 10, part 72: the card of the hotel; part 81: the window of a tour too).
 */
export function roomFacts(room: RoomFactsOf, t: Translate): string {
  const parts: string[] = [];
  if (room.adults !== null) parts.push(t('rooms.adults', { count: room.adults }));
  if (room.children !== null && room.children > 0) {
    parts.push(t('rooms.children', { count: room.children }));
  }
  if (room.guests !== null) parts.push(t('rooms.guests', { count: room.guests }));
  if (room.area !== null) parts.push(t('rooms.area', { area: formatDecimal(room.area, 1) }));
  const beds = room.beds
    .map((way) =>
      way
        .map((bed) =>
          t('rooms.bed', {
            count: bed.count,
            bed: t(`rooms.beds.${bed.kind}`, {
              defaultValue: bed.kind.toLowerCase().replaceAll('_', ' '),
            }),
          }),
        )
        .join(' + '),
    )
    .join(t('rooms.bedsOr'));
  if (beds !== '') parts.push(beds);
  if (room.extraBeds !== null && room.extraBeds > 0) {
    parts.push(t('rooms.extraBeds', { count: room.extraBeds }));
  }
  if (room.cots !== null && room.cots > 0) parts.push(t('rooms.cots', { count: room.cots }));
  return parts.join(' · ');
}
