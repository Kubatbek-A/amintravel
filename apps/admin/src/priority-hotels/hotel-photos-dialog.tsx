import {
  HOTEL_PHOTO_CAPTION_MAX,
  HOTEL_PHOTO_KINDS,
  HOTEL_PHOTOS_MAX,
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
  FileButton,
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
import { IconArrowLeft, IconArrowRight, IconPhotoPlus, IconTrash } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { ListState } from '../ui/list-state.js';
import { compressPhoto, PHOTO_TYPES, PhotoFileError } from './compress-photo.js';
import { usePriorityHotelsTranslation } from './priority-hotels-i18n.js';
import {
  useChangeHotelPhoto,
  useDeleteHotelPhoto,
  useHotelPhotos,
  useOrderHotelPhotos,
  useUploadHotelPhoto,
} from './use-hotel-photos.js';

/** A refusal of the API or of the browser, in words. */
function photoError(
  error: unknown,
  t: ReturnType<typeof usePriorityHotelsTranslation>['t'],
  common: TFunction,
): string {
  if (error instanceof PhotoFileError) return t(`photos.refused.${error.reason}`);
  if (isApiRequestError(error, HotelPhotoErrorCode.tooMany)) {
    return t('photos.refused.tooMany', { max: HOTEL_PHOTOS_MAX });
  }
  if (isApiRequestError(error, HotelPhotoErrorCode.badFile)) return t('photos.refused.size');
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
 * The agency's own photos of a hotel of the list (stage 10, part 61; task 12, item 3), for the
 * managers and the administrators: up to HOTEL_PHOTOS_MAX — the hotel, a room, the beach, the
 * grounds — with a caption, in an order (drag a photo onto another, or the arrows). A file is made a
 * JPEG of 1280 points at most in the browser before it goes. The bot sends the first three when the
 * customer asks for the photos of the hotel, before those of the tour operator.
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
  const upload = useUploadHotelPhoto(hotel.id);
  const order = useOrderHotelPhotos(hotel.id);
  const [kind, setKind] = useState<HotelPhotoKind>('hotel');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<unknown>();
  const [dragged, setDragged] = useState<string>();
  const list = photos.data?.photos ?? [];
  const ids = list.map((photo) => photo.id);
  const room = HOTEL_PHOTOS_MAX - list.length;

  const add = async (files: File[]) => {
    setRefusal(undefined);
    setBusy(true);
    try {
      for (const file of files.slice(0, room)) {
        const data = await compressPhoto(file);
        await upload.mutateAsync({ kind, caption: null, data });
      }
      if (files.length > room) setRefusal(new PhotoFileError('count'));
    } catch (error) {
      setRefusal(error);
    } finally {
      setBusy(false);
    }
  };
  const move = (id: string, to: number) => {
    const next = moved(ids, id, to);
    if (next.join() !== ids.join()) order.mutate(next);
  };

  return (
    <Modal opened onClose={onClose} title={t('photos.title', { name: hotel.name })} size="xl">
      <Stack>
        <Text size="sm" c="dimmed">
          {t('photos.intro', { max: HOTEL_PHOTOS_MAX })}
        </Text>
        <Group align="flex-end" gap="sm">
          <NativeSelect
            label={t('photos.newKind')}
            value={kind}
            data={HOTEL_PHOTO_KINDS.map((one) => ({ value: one, label: t(`photos.kinds.${one}`) }))}
            onChange={(event) =>
              setKind(HOTEL_PHOTO_KINDS.find((one) => one === event.currentTarget.value) ?? 'hotel')
            }
          />
          <FileButton
            multiple
            accept={PHOTO_TYPES.join(',')}
            onChange={(files) => void add(files)}
            disabled={room <= 0 || busy}
          >
            {(props) => (
              <Button
                {...props}
                leftSection={<IconPhotoPlus size={16} aria-hidden />}
                loading={busy}
                disabled={room <= 0}
              >
                {t('photos.add')}
              </Button>
            )}
          </FileButton>
          <Text size="sm" c="dimmed" ml="auto">
            {t('photos.count', { count: list.length, max: HOTEL_PHOTOS_MAX })}
          </Text>
        </Group>
        {(refusal !== undefined || order.error) && (
          <Alert color="red" role="alert">
            {photoError(refusal ?? order.error, t, common)}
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
