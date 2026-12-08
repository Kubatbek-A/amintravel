import { HOTEL_PHOTO_KINDS, type OfferTourRoom } from '@amin/contracts';
import { Badge, Chip, Group, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type GalleryPhoto, PhotoGallery } from './photo-gallery.js';

/** A group of the photos: every one, a kind of the kept ones, the room of the tour, the supplier's. */
type PhotoGroup = 'all' | 'tourRoom' | 'operator' | `kind:${string}`;

/** The photos of a group. */
function photosOf(photos: readonly GalleryPhoto[], group: PhotoGroup): GalleryPhoto[] {
  if (group === 'all') return [...photos];
  if (group === 'tourRoom') return photos.filter((photo) => photo.tourRoom === true);
  if (group === 'operator') return photos.filter((photo) => photo.kind === undefined);
  const kind = group.slice('kind:'.length);
  return photos.filter((photo) => photo.kind === kind && photo.tourRoom !== true);
}

/**
 * The tab «Фото» of the window of a tour (stage 10, part 72; task 12, item 25): the photos kept of
 * the hotel by kind — the hotel, the beach, a pool… —, those of the room of the tour apart with what
 * its type at Booking.com holds and its categories, the supplier's apart; «Все» — every one, in the
 * order of the server. Without photos kept the gallery alone, as before.
 */
export function TourPhotos({
  name,
  photos,
  tourRoom,
}: {
  name: string;
  photos: readonly GalleryPhoto[];
  tourRoom: OfferTourRoom | null | undefined;
}) {
  const { t } = useTranslation();
  const [group, setGroup] = useState<PhotoGroup>('all');
  const kept = photos.some((photo) => photo.kind !== undefined);
  if (!kept) return <PhotoGallery name={name} photos={photos} />;
  const groups: { value: PhotoGroup; label: string }[] = [
    { value: 'all', label: t('search.photoGroups.all', { count: photos.length }) },
  ];
  const ofTour = photosOf(photos, 'tourRoom').length;
  if (ofTour > 0) {
    groups.push({ value: 'tourRoom', label: t('search.photoGroups.tourRoom', { count: ofTour }) });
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
  const shown = photosOf(photos, group);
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
      {tourRoom == null ? (
        <Text size="xs" c="dimmed">
          {t('search.photoGroups.noRoom')}
        </Text>
      ) : (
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
      )}
      <PhotoGallery key={group} name={name} photos={shown} />
    </Stack>
  );
}
