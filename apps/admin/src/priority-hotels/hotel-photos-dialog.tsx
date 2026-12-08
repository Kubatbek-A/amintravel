import {
  HOTEL_PHOTO_CAPTION_MAX,
  HOTEL_PHOTO_KINDS,
  type HotelPhoto,
  HotelPhotoErrorCode,
  type HotelPhotoKind,
  type HotelRoom,
  type PriorityHotel,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Image,
  Modal,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { IconArrowLeft, IconArrowRight, IconEye, IconEyeOff } from '@tabler/icons-react';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDecimal } from '../format.js';
import { ListState } from '../ui/list-state.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import {
  useChangeHotelPhoto,
  useHotelPhotos,
  useHotelRooms,
  useOrderHotelPhotos,
} from './use-hotel-photos.js';

type Translate = ReturnType<typeof usePriorityHotelsTranslation>['t'];

/** A refusal of the API, in words. */
function photoError(error: unknown, t: Translate, common: Parameters<typeof errorMessage>[1]) {
  if (isApiRequestError(error, HotelPhotoErrorCode.badKind)) return t('photos.refused.badKind');
  if (isApiRequestError(error, HotelPhotoErrorCode.badRoom)) return t('photos.refused.badRoom');
  if (isApiRequestError(error, HotelPhotoErrorCode.badOrder)) return t('photos.refused.badOrder');
  if (isApiRequestError(error, HotelPhotoErrorCode.notFound)) return t('photos.refused.notFound');
  return errorMessage(error, common);
}

/** The ids of a group with `id` moved one place (`by`: -1 or 1) among the photos of its kind. */
export function movedWithinKind(
  group: readonly HotelPhoto[],
  id: string,
  by: -1 | 1,
): string[] | undefined {
  const at = group.findIndex((photo) => photo.id === id);
  const photo = group[at];
  if (photo === undefined) return undefined;
  let to = at + by;
  while (group[to] !== undefined && group[to]!.kind !== photo.kind) to += by;
  if (group[to] === undefined) return undefined;
  const ids = group.map((one) => one.id);
  ids[at] = ids[to]!;
  ids[to] = photo.id;
  return ids;
}

/** What a type of room holds, its area and beds, in one line; empty — the page said nothing. */
export function roomFacts(room: HotelRoom, t: Translate): string {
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

/** The value of the choice «Вид или тип номера»: a general kind, or a type of room. */
const placeOf = (photo: HotelPhoto) =>
  photo.roomId === null ? `kind:${photo.kind}` : `room:${photo.roomId}`;

/**
 * One photo: the picture, where it came from, changed by a manager or hidden; what it shows or the
 * type of room it is of, the caption, its place among those of its kind, hidden or not.
 */
function PhotoCard({
  hotelId,
  photo,
  number,
  rooms,
  group,
  onOrder,
}: {
  hotelId: string;
  photo: HotelPhoto;
  number: number;
  rooms: readonly HotelRoom[];
  group: readonly HotelPhoto[];
  onOrder: (ids: string[]) => void;
}) {
  const { t, common } = usePriorityHotelsTranslation();
  const change = useChangeHotelPhoto(hotelId);
  const [caption, setCaption] = useState(photo.caption ?? '');
  const label = t('photos.number', { number });
  const save = (next: { kind: HotelPhotoKind; roomId: string | null; hidden?: boolean }) => {
    const text = caption.trim() === '' ? null : caption.trim();
    change.mutate({ id: photo.id, change: { caption: text, ...next } });
  };
  const earlier = movedWithinKind(group, photo.id, -1);
  const later = movedWithinKind(group, photo.id, 1);
  return (
    <Card
      component="article"
      withBorder
      padding="xs"
      aria-label={label}
      data-photo={photo.id}
      style={photo.hidden ? { opacity: 0.55 } : undefined}
    >
      <Card.Section>
        <Image src={photo.url} alt={photo.caption ?? label} h={140} fit="cover" />
      </Card.Section>
      <Stack gap={6} mt="xs">
        <Group gap={4}>
          <Badge size="xs" variant="light" color={photo.source === 'booking' ? 'blue' : 'gray'}>
            {t(`photos.sources.${photo.source}`)}
          </Badge>
          {photo.edited && (
            <Badge size="xs" variant="outline" color="grape">
              {t('photos.edited')}
            </Badge>
          )}
          {photo.hidden && (
            <Badge size="xs" variant="filled" color="gray">
              {t('photos.hiddenBadge')}
            </Badge>
          )}
        </Group>
        <NativeSelect
          size="xs"
          aria-label={t('photos.place')}
          value={placeOf(photo)}
          data={[
            ...HOTEL_PHOTO_KINDS.map((kind) => ({
              value: `kind:${kind}`,
              label: t('photos.placeKind', { kind: t(`photos.kinds.${kind}`) }),
            })),
            ...rooms.map((room) => ({
              value: `room:${room.id}`,
              label: t('photos.placeRoom', { name: room.name }),
            })),
          ]}
          onChange={(event) => {
            const [what, value] = event.currentTarget.value.split(':') as [string, string];
            if (what === 'room') save({ kind: 'room', roomId: value });
            const kind = HOTEL_PHOTO_KINDS.find((one) => one === value);
            if (what === 'kind' && kind !== undefined) save({ kind, roomId: null });
          }}
        />
        <TextInput
          size="xs"
          aria-label={t('photos.caption')}
          placeholder={t('photos.captionHint')}
          maxLength={HOTEL_PHOTO_CAPTION_MAX}
          value={caption}
          onChange={(event) => setCaption(event.currentTarget.value)}
          onBlur={() => {
            const text = caption.trim() === '' ? null : caption.trim();
            if (text !== photo.caption) save({ kind: photo.kind, roomId: photo.roomId });
          }}
        />
        <Group gap={4} justify="space-between" wrap="nowrap">
          <Group gap={2} wrap="nowrap">
            <Tooltip label={t('photos.earlier')}>
              <ActionIcon
                variant="subtle"
                aria-label={t('photos.earlierOf', { number })}
                disabled={earlier === undefined}
                onClick={() => earlier !== undefined && onOrder(earlier)}
              >
                <IconArrowLeft size={16} aria-hidden />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t('photos.later')}>
              <ActionIcon
                variant="subtle"
                aria-label={t('photos.laterOf', { number })}
                disabled={later === undefined}
                onClick={() => later !== undefined && onOrder(later)}
              >
                <IconArrowRight size={16} aria-hidden />
              </ActionIcon>
            </Tooltip>
          </Group>
          <Tooltip label={photo.hidden ? t('photos.show') : t('photos.hide')}>
            <ActionIcon
              variant="subtle"
              color={photo.hidden ? 'blue' : 'gray'}
              aria-label={
                photo.hidden ? t('photos.showOf', { number }) : t('photos.hideOf', { number })
              }
              loading={change.isPending}
              onClick={() =>
                save({ kind: photo.kind, roomId: photo.roomId, hidden: !photo.hidden })
              }
            >
              {photo.hidden ? (
                <IconEye size={16} aria-hidden />
              ) : (
                <IconEyeOff size={16} aria-hidden />
              )}
            </ActionIcon>
          </Tooltip>
        </Group>
        {change.error && (
          <Text size="xs" c="red" role="alert">
            {photoError(change.error, t, common)}
          </Text>
        )}
      </Stack>
    </Card>
  );
}

/**
 * The photos of a hotel of the list and its types of rooms (stage 10, part 72; task 12, item 25),
 * for the managers and the administrators: the general photos by kind (the hotel, the beach, a
 * pool…), then each type of room as its page at Booking.com shows it — what it holds, its area,
 * its beds, its categories — with its photos. A photo shows where it came from; a manager changes
 * what it shows or its type of room, its caption, its place among those of its kind, hides it or
 * shows it again; a read of the page again leaves what a manager changed. No upload (the owner,
 * 2026-12-08).
 */
export function HotelPhotosDialog({
  hotel,
  onClose,
}: {
  hotel: PriorityHotel;
  onClose: () => void;
}) {
  const { t, common } = usePriorityHotelsTranslation();
  const photos = useHotelPhotos(hotel.id);
  const rooms = useHotelRooms(hotel.id);
  const order = useOrderHotelPhotos(hotel.id);
  const list = photos.data?.photos ?? [];
  const roomList = rooms.data?.rooms ?? [];
  const general = list.filter((photo) => photo.roomId === null);
  const numberOf = new Map(list.map((photo, index) => [photo.id, index + 1]));
  const card = (photo: HotelPhoto, group: readonly HotelPhoto[]) => (
    <PhotoCard
      key={`${photo.id}:${photo.caption ?? ''}`}
      hotelId={hotel.id}
      photo={photo}
      number={numberOf.get(photo.id) ?? 0}
      rooms={roomList}
      group={group}
      onOrder={(ids) => order.mutate(ids)}
    />
  );

  return (
    <Modal opened onClose={onClose} title={t('photos.title', { name: hotel.name })} size="xl">
      <Stack>
        <Text size="sm" c="dimmed">
          {t('photos.intro')}
        </Text>
        {order.error && (
          <Alert color="red" role="alert">
            {photoError(order.error, t, common)}
          </Alert>
        )}
        <ListState
          query={photos}
          empty={list.length === 0 && roomList.length === 0}
          emptyTitle={t('photos.empty')}
        >
          <Stack gap="lg">
            {general.length > 0 && (
              <Stack gap="xs" component="section" aria-label={t('photos.general')}>
                <Title order={4}>{t('photos.general')}</Title>
                {HOTEL_PHOTO_KINDS.map((kind) => {
                  const ofKind = general.filter((photo) => photo.kind === kind);
                  if (ofKind.length === 0) return null;
                  return (
                    <Stack key={kind} gap={4}>
                      <Text size="sm" fw={600}>
                        {t('photos.kindCount', {
                          kind: t(`photos.kinds.${kind}`),
                          count: ofKind.length,
                        })}
                      </Text>
                      <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }}>
                        {ofKind.map((photo) => card(photo, general))}
                      </SimpleGrid>
                    </Stack>
                  );
                })}
              </Stack>
            )}
            <Stack gap="xs" component="section" aria-label={t('photos.rooms')}>
              <Title order={4}>{t('photos.rooms')}</Title>
              {roomList.length === 0 && (
                <Text size="sm" c="dimmed">
                  {t('photos.noRooms')}
                </Text>
              )}
              {roomList.map((room) => {
                const ofRoom = list.filter((photo) => photo.roomId === room.id);
                const facts = roomFacts(room, t);
                return (
                  <Stack key={room.id} gap={4} component="section" aria-label={room.name}>
                    <Group gap={6}>
                      <Text size="sm" fw={600}>
                        {room.name}
                      </Text>
                      {room.categories.map((category) => (
                        <Badge key={category} size="xs" variant="light" color="teal">
                          {t(`rooms.categories.${category}`)}
                        </Badge>
                      ))}
                    </Group>
                    {facts !== '' && (
                      <Text size="xs" c="dimmed">
                        {facts}
                      </Text>
                    )}
                    {ofRoom.length === 0 ? (
                      <Text size="xs" c="dimmed">
                        {t('photos.roomEmpty')}
                      </Text>
                    ) : (
                      <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }}>
                        {ofRoom.map((photo) => card(photo, ofRoom))}
                      </SimpleGrid>
                    )}
                  </Stack>
                );
              })}
            </Stack>
          </Stack>
        </ListState>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('photos.close')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
