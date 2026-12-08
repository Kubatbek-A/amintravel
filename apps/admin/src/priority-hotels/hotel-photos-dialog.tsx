import {
  HOTEL_PHOTO_CAPTION_MAX,
  HOTEL_PHOTO_KINDS,
  type HotelPhoto,
  HotelPhotoErrorCode,
  type HotelPhotoKind,
  type PriorityHotel,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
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
  Tooltip,
} from '@mantine/core';
import { IconArrowLeft, IconArrowRight, IconTrash } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { ListState } from '../ui/list-state.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import {
  useChangeHotelPhoto,
  useDeleteHotelPhoto,
  useHotelPhotos,
  useOrderHotelPhotos,
} from './use-hotel-photos.js';

/** A refusal of the API, in words. */
function photoError(
  error: unknown,
  t: ReturnType<typeof usePriorityHotelsTranslation>['t'],
  common: TFunction,
): string {
  if (isApiRequestError(error, HotelPhotoErrorCode.noStorage)) return t('photos.refused.storage');
  if (isApiRequestError(error, HotelPhotoErrorCode.chain)) return t('photos.refused.chain');
  return errorMessage(error, common);
}

/** The ids in the new order: `id` moved to the place of `to`. */
function moved(ids: readonly string[], id: string, to: number): string[] {
  const rest = ids.filter((one) => one !== id);
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, id);
  return rest;
}

/** One photo: the picture, what it shows, the caption, its place, deleting it. */
function PhotoCard({
  hotelId,
  photo,
  index,
  count,
  onMove,
  onDragStart,
  onDrop,
}: {
  hotelId: string;
  photo: HotelPhoto;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onDragStart: () => void;
  onDrop: () => void;
}) {
  const { t, common } = usePriorityHotelsTranslation();
  const change = useChangeHotelPhoto(hotelId);
  const remove = useDeleteHotelPhoto(hotelId);
  const [caption, setCaption] = useState(photo.caption ?? '');
  const save = (kind: HotelPhotoKind, text: string) => {
    const next = text.trim() === '' ? null : text.trim();
    if (kind === photo.kind && next === photo.caption) return;
    change.mutate({ id: photo.id, change: { kind, caption: next } });
  };
  const label = t('photos.number', { number: index + 1 });
  return (
    <Card
      withBorder
      padding="xs"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        onDragStart();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
      aria-label={label}
      data-photo={photo.id}
    >
      <Card.Section>
        <Image src={photo.url} alt={photo.caption ?? label} h={140} fit="cover" />
      </Card.Section>
      <Stack gap={6} mt="xs">
        <NativeSelect
          size="xs"
          aria-label={t('photos.kind')}
          value={photo.kind}
          data={HOTEL_PHOTO_KINDS.map((kind) => ({
            value: kind,
            label: t(`photos.kinds.${kind}`),
          }))}
          onChange={(event) => {
            const kind = HOTEL_PHOTO_KINDS.find((one) => one === event.currentTarget.value);
            if (kind !== undefined) save(kind, caption);
          }}
        />
        <TextInput
          size="xs"
          aria-label={t('photos.caption')}
          placeholder={t('photos.captionHint')}
          maxLength={HOTEL_PHOTO_CAPTION_MAX}
          value={caption}
          onChange={(event) => setCaption(event.currentTarget.value)}
          onBlur={() => save(photo.kind, caption)}
        />
        <Group gap={4} justify="space-between" wrap="nowrap">
          <Group gap={2} wrap="nowrap">
            <Tooltip label={t('photos.earlier')}>
              <ActionIcon
                variant="subtle"
                aria-label={t('photos.earlierOf', { number: index + 1 })}
                disabled={index === 0}
                onClick={() => onMove(index - 1)}
              >
                <IconArrowLeft size={16} aria-hidden />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t('photos.later')}>
              <ActionIcon
                variant="subtle"
                aria-label={t('photos.laterOf', { number: index + 1 })}
                disabled={index === count - 1}
                onClick={() => onMove(index + 1)}
              >
                <IconArrowRight size={16} aria-hidden />
              </ActionIcon>
            </Tooltip>
          </Group>
          <Tooltip label={t('photos.remove')}>
            <ActionIcon
              color="red"
              variant="subtle"
              aria-label={t('photos.removeOf', { number: index + 1 })}
              loading={remove.isPending}
              onClick={() => remove.mutate(photo.id)}
            >
              <IconTrash size={16} aria-hidden />
            </ActionIcon>
          </Tooltip>
        </Group>
        {(change.error ?? remove.error) && (
          <Text size="xs" c="red" role="alert">
            {photoError(change.error ?? remove.error, t, common)}
          </Text>
        )}
      </Stack>
    </Card>
  );
}

/**
 * The photos kept of a hotel of the list (stage 10, part 61), for the managers and the
 * administrators: what each shows, its caption, the order (drag a photo onto another, or the
 * arrows), deleting it. No one uploads a photo here (the owner, 2026-12-08, part 65). The bot sends
 * the first three when the customer asks for the photos of the hotel, before those of the tour
 * operator.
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
  const order = useOrderHotelPhotos(hotel.id);
  const [dragged, setDragged] = useState<string>();
  const list = photos.data?.photos ?? [];
  const ids = list.map((photo) => photo.id);

  const move = (id: string, to: number) => {
    const next = moved(ids, id, to);
    if (next.join() !== ids.join()) order.mutate(next);
  };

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
        <ListState query={photos} empty={list.length === 0} emptyTitle={t('photos.empty')}>
          <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }}>
            {list.map((photo, index) => (
              <PhotoCard
                key={photo.id}
                hotelId={hotel.id}
                photo={photo}
                index={index}
                count={list.length}
                onMove={(to) => move(photo.id, to)}
                onDragStart={() => setDragged(photo.id)}
                onDrop={() => {
                  if (dragged !== undefined && dragged !== photo.id) move(dragged, index);
                  setDragged(undefined);
                }}
              />
            ))}
          </SimpleGrid>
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
