import { HOTEL_PHOTO_KINDS, type OfferBookingRoom, type OfferTourRoom } from '@amin/contracts';
import { Badge, Chip, Group, NativeSelect, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePriorityHotelsTranslation } from '../priority-hotels/priority-hotels-i18n.js';
import { roomFacts } from '../priority-hotels/room-facts.js';
import { type GalleryPhoto, PhotoGallery } from './photo-gallery.js';

/**
 * A group of the photos: every one, a kind of the kept ones, the room of the tour, every type of
 * room (stage 10, part 81), the supplier's.
 */
type PhotoGroup = 'all' | 'tourRoom' | 'rooms' | 'operator' | `kind:${string}`;
/** The type of room chosen among «Номера»: its place in `bookingRooms`, or every one. */
type RoomChoice = number | 'all';

/** A photo of a room: of a type of room of Booking.com, or a general one a manager made a room. */
const ofRoom = (photo: GalleryPhoto): boolean => photo.room !== undefined || photo.kind === 'room';

/** The photos of a group. */
function photosOf(photos: readonly GalleryPhoto[], group: PhotoGroup): GalleryPhoto[] {
  if (group === 'all') return [...photos];
  if (group === 'tourRoom') return photos.filter((photo) => photo.tourRoom === true);
  if (group === 'rooms') return photos.filter(ofRoom);
  if (group === 'operator') return photos.filter((photo) => photo.kind === undefined);
  const kind = group.slice('kind:'.length);
  return photos.filter((photo) => photo.kind === kind && !ofRoom(photo));
}

/** A type of room of Booking.com: its name, its marks, what it holds, its categories. */
function RoomLine({ room, compact = false }: { room: OfferBookingRoom; compact?: boolean }) {
  const { t } = useTranslation();
  const { t: hotels } = usePriorityHotelsTranslation();
  const facts = roomFacts(room, hotels);
  return (
    <Stack gap={2} data-booking-room={room.name}>
      <Group gap={6}>
        <Text size="sm" fw={compact ? 400 : 500}>
          {room.name}
        </Text>
        {room.tourRoom && (
          <Badge size="xs" variant="filled" color="blue">
            {t('search.photoGroups.tourMark')}
          </Badge>
        )}
        {room.fits && (
          <Badge size="xs" variant="light" color="green">
            {t('search.photoGroups.fitsMark')}
          </Badge>
        )}
        {room.categories.map((category) => (
          <Badge key={category} size="xs" variant="light" color="teal">
            {t(`search.photoGroups.categories.${category}`)}
          </Badge>
        ))}
      </Group>
      {facts !== '' && (
        <Text size="xs" c="dimmed">
          {facts}
        </Text>
      )}
    </Stack>
  );
}

/**
 * The tab «Фото» of the window of a tour (stage 10, part 72; task 12, item 25): the photos kept of
 * the hotel by kind — the hotel, the beach, a pool… —, those of the room of the tour apart with what
 * its type at Booking.com holds and its categories, the supplier's apart; «Все» — every one, in the
 * order of the server. Without photos kept the gallery alone, as before.
 *
 * Stage 10, part 81 (the owner: «не вижу фотки номеров вообще»): «Номера» — the photos of every type
 * of room of Booking.com, chosen by type (each with what it holds, its area, its beds and its
 * categories, as the card of the hotel shows them): the room of the tour first, marked; matched to
 * none — a line says so, and the types that fit the party of the tour come first, marked.
 */
export function TourPhotos({
  name,
  photos,
  tourRoom,
  rooms = [],
  room,
}: {
  name: string;
  photos: readonly GalleryPhoto[];
  tourRoom: OfferTourRoom | null | undefined;
  /** Every type of room of Booking.com with photos (`bookingRooms`). */
  rooms?: readonly OfferBookingRoom[];
  /** The room of the tour as the supplier names it. */
  room?: string;
}) {
  const { t } = useTranslation();
  const [group, setGroup] = useState<PhotoGroup>('all');
  const [chosen, setChosen] = useState<RoomChoice>(0);
  const kept = photos.some((photo) => photo.kind !== undefined);
  if (!kept) return <PhotoGallery name={name} photos={photos} />;
  const groups: { value: PhotoGroup; label: string }[] = [
    { value: 'all', label: t('search.photoGroups.all', { count: photos.length }) },
  ];
  const ofTour = photosOf(photos, 'tourRoom').length;
  if (ofTour > 0) {
    groups.push({ value: 'tourRoom', label: t('search.photoGroups.tourRoom', { count: ofTour }) });
  }
  const roomPhotos = photosOf(photos, 'rooms').length;
  if (roomPhotos > 0) {
    groups.push({ value: 'rooms', label: t('search.photoGroups.rooms', { count: roomPhotos }) });
  }
  for (const kind of HOTEL_PHOTO_KINDS) {
    const count = photosOf(photos, `kind:${kind}`).length;
    if (count > 0) {
      groups.push({
        value: `kind:${kind}`,
        label: t(`search.photoGroups.kinds.${kind}`, { count }),
      });
    }
  }
  const operator = photosOf(photos, 'operator').length;
  if (operator > 0) {
    groups.push({
      value: 'operator',
      label: t('search.photoGroups.operator', { count: operator }),
    });
  }
  const typed = (at: number) => photos.filter((photo) => photo.room === at);
  const choice: RoomChoice = chosen !== 'all' && rooms[chosen] === undefined ? 'all' : chosen;
  const shown = group === 'rooms' && choice !== 'all' ? typed(choice) : photosOf(photos, group);
  const holds =
    tourRoom == null
      ? []
      : [
          tourRoom.adults === null
            ? null
            : t('search.photoGroups.adults', { count: tourRoom.adults }),
          tourRoom.children === null || tourRoom.children === 0
            ? null
            : t('search.photoGroups.children', { count: tourRoom.children }),
          tourRoom.guests === null
            ? null
            : t('search.photoGroups.guests', { count: tourRoom.guests }),
        ].filter((part) => part !== null);
  const optionOf = (one: OfferBookingRoom, at: number) => {
    const count = typed(at).length;
    if (one.tourRoom) return t('search.photoGroups.typeTour', { name: one.name, count });
    if (one.fits) return t('search.photoGroups.typeFits', { name: one.name, count });
    return t('search.photoGroups.type', { name: one.name, count });
  };
  return (
    <Stack gap="sm">
      <Chip.Group multiple={false} value={group} onChange={(value) => setGroup(value)}>
        <Group gap={6} role="radiogroup" aria-label={t('search.photoGroups.label')}>
          {groups.map((one) => (
            <Chip key={one.value} value={one.value} size="xs" variant="outline">
              {one.label}
            </Chip>
          ))}
        </Group>
      </Chip.Group>
      {tourRoom != null ? (
        <Group gap={6}>
          <Text size="sm" fw={500}>
            {t('search.photoGroups.room', { name: tourRoom.name })}
          </Text>
          {holds.length > 0 && (
            <Text size="xs" c="dimmed">
              {holds.join(' · ')}
            </Text>
          )}
          {tourRoom.categories.map((category) => (
            <Badge key={category} size="xs" variant="light" color="teal">
              {t(`search.photoGroups.categories.${category}`)}
            </Badge>
          ))}
        </Group>
      ) : rooms.length > 0 ? (
        <Text size="xs" c="dimmed">
          {room === undefined || room.trim() === ''
            ? t('search.photoGroups.noTourRoom')
            : t('search.photoGroups.notMatched', { room })}
        </Text>
      ) : (
        <Text size="xs" c="dimmed">
          {t('search.photoGroups.noRoom')}
        </Text>
      )}
      {group === 'rooms' && rooms.length > 0 && (
        <Stack gap={6}>
          <NativeSelect
            size="xs"
            label={t('search.photoGroups.roomType')}
            value={String(choice)}
            data={[
              { value: 'all', label: t('search.photoGroups.allTypes', { count: roomPhotos }) },
              ...rooms.map((one, at) => ({ value: String(at), label: optionOf(one, at) })),
            ]}
            onChange={(event) => {
              const value = event.currentTarget.value;
              setChosen(value === 'all' ? 'all' : Number(value));
            }}
          />
          {choice === 'all' ? (
            <Stack gap={4} aria-label={t('search.photoGroups.typesList')} role="list">
              {rooms.map((one) => (
                <div key={one.name} role="listitem">
                  <RoomLine room={one} compact />
                </div>
              ))}
            </Stack>
          ) : (
            <RoomLine room={rooms[choice]!} />
          )}
        </Stack>
      )}
      <PhotoGallery key={`${group}:${String(choice)}`} name={name} photos={shown} />
    </Stack>
  );
}
