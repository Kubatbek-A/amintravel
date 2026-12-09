import type { HotelPhotoKind } from '@amin/contracts';
import { ActionIcon, Box, Group, Image, SimpleGrid, Text, UnstyledButton } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type KeyboardEvent, type TouchEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_LOOK } from '../theme.js';

/**
 * A photo of a hotel: a link of the supplier (`https://`) or a photo kept here, and what it shows;
 * a kept one with its kind, of the room of the tour or not (stage 10, part 72).
 */
export interface GalleryPhoto {
  url: string;
  label: string;
  kind?: HotelPhotoKind;
  tourRoom?: boolean;
  /** The place of its type of room in `bookingRooms` (stage 10, part 81). */
  room?: number;
}

/** A swipe of at least this many pixels moves to the next photo. */
const SWIPE_PX = 40;

/**
 * The photos of a hotel as the sample of the owner shows them (stage 10, part 58): a big photo with
 * its counter «1 / 15», the arrows, the keys ← and → and a swipe on a phone; the small pictures
 * under it, the one shown marked. The addresses are the suppliers' own (`img-src https:`), loaded
 * without telling them where from.
 */
export function PhotoGallery({ name, photos }: { name: string; photos: readonly GalleryPhoto[] }) {
  const { t } = useTranslation();
  const [at, setAt] = useState(0);
  const touch = useRef<number | null>(null);
  const count = photos.length;
  if (count === 0) return null;
  const shown = Math.min(at, count - 1);
  const move = (by: number) => setAt((current) => (((current + by) % count) + count) % count);
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      move(1);
    }
  };
  const onTouchStart = (event: TouchEvent) => {
    touch.current = event.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    const from = touch.current;
    const to = event.changedTouches[0]?.clientX;
    touch.current = null;
    if (from === null || to === undefined || Math.abs(to - from) < SWIPE_PX) return;
    move(to < from ? 1 : -1);
  };
  const photo = photos[shown]!;
  return (
    <Box>
      <Box
        pos="relative"
        tabIndex={0}
        role="group"
        aria-roledescription={t('search.gallery.role')}
        aria-label={t('search.gallery.label', { name, number: shown + 1, count })}
        onKeyDown={onKey}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        style={{
          borderRadius: 'var(--mantine-radius-md)',
          overflow: 'hidden',
          background: 'var(--mantine-color-gray-1)',
          outlineOffset: 2,
        }}
      >
        <Image
          src={photo.url}
          alt={photo.label}
          h={SEARCH_LOOK.galleryHeight}
          fit="cover"
          referrerPolicy="no-referrer"
        />
        <Text
          size="xs"
          fw={600}
          c="white"
          pos="absolute"
          top={8}
          right={8}
          px={8}
          py={2}
          style={{ borderRadius: 'var(--mantine-radius-sm)', background: 'rgba(0, 0, 0, 0.55)' }}
          aria-hidden
        >
          {`${shown + 1} / ${count}`}
        </Text>
        {count > 1 && (
          <>
            <ActionIcon
              variant="white"
              color="dark"
              radius="xl"
              size="lg"
              pos="absolute"
              left={8}
              top="50%"
              style={{ transform: 'translateY(-50%)', opacity: 0.9 }}
              aria-label={t('search.panel.photoPrev')}
              onClick={() => move(-1)}
            >
              <IconChevronLeft size={20} aria-hidden />
            </ActionIcon>
            <ActionIcon
              variant="white"
              color="dark"
              radius="xl"
              size="lg"
              pos="absolute"
              right={8}
              top="50%"
              style={{ transform: 'translateY(-50%)', opacity: 0.9 }}
              aria-label={t('search.panel.photoNext')}
              onClick={() => move(1)}
            >
              <IconChevronRight size={20} aria-hidden />
            </ActionIcon>
          </>
        )}
      </Box>
      {photo.label !== '' && (
        <Text size="xs" c="dimmed" mt={4}>
          {photo.label}
        </Text>
      )}
      {count > 1 && (
        <SimpleGrid cols={{ base: 4, sm: 6 }} spacing={6} mt="xs">
          {photos.map((one, index) => (
            <UnstyledButton
              key={one.url}
              onClick={() => setAt(index)}
              aria-label={one.label}
              aria-current={index === shown ? 'true' : undefined}
              style={{
                borderRadius: 'var(--mantine-radius-sm)',
                overflow: 'hidden',
                outline:
                  index === shown
                    ? '2px solid var(--mantine-color-blue-6)'
                    : '2px solid transparent',
                outlineOffset: 1,
              }}
            >
              <Image
                src={one.url}
                alt=""
                h={SEARCH_LOOK.thumbHeight}
                fit="cover"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            </UnstyledButton>
          ))}
        </SimpleGrid>
      )}
      {count > 1 && (
        <Group gap={4} mt={4}>
          <Text size="xs" c="dimmed">
            {t('search.gallery.keys')}
          </Text>
        </Group>
      )}
    </Box>
  );
}
