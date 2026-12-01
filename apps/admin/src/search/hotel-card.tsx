import type { PanelHotel, PanelOffer } from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Collapse,
  Group,
  Image,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconStarFilled,
  IconZoomIn,
} from '@tabler/icons-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDay } from '../format.js';
import {
  byRoom,
  type ChargesById,
  type HotelCard,
  type PanelCurrency,
  shownPrice,
} from './panel-model.js';
import { extrasLine, partyText, priceLines, ratingColor, supplierColor } from './panel-text.js';
import { SupplierLabel } from './supplier-summary.js';

/** The stars of a hotel, as many as it has; none — nothing. */
export function Stars({ count }: { count: number | null }) {
  const { t } = useTranslation();
  if (count === null) return null;
  return (
    <Group gap={0} aria-label={t('search.form.star', { value: count })} role="img">
      {Array.from({ length: count }, (_, at) => (
        <IconStarFilled key={at} size={14} color="var(--mantine-color-yellow-6)" aria-hidden />
      ))}
    </Group>
  );
}

/** The photos of a hotel in a window, one at a time, with «назад» and «вперёд». */
export function PhotosModal({
  hotel,
  start,
  onClose,
}: {
  hotel: Pick<PanelHotel, 'name' | 'photos'>;
  start: number | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [moved, setMoved] = useState(0);
  const count = hotel.photos.length;
  const at = start === null || count === 0 ? 0 : (((start + moved) % count) + count) % count;
  const close = () => {
    setMoved(0);
    onClose();
  };
  return (
    <Modal
      opened={start !== null && count > 0}
      onClose={close}
      title={t('search.panel.photos', { name: hotel.name })}
      size="xl"
    >
      {count > 0 && (
        <Stack gap="xs">
          <Image
            src={hotel.photos[at]}
            alt={t('search.panel.photoOf', { number: at + 1, count })}
            fit="contain"
            mah="70vh"
            referrerPolicy="no-referrer"
          />
          <Group justify="space-between">
            <ActionIcon
              variant="default"
              size="lg"
              aria-label={t('search.panel.photoPrev')}
              onClick={() => setMoved((value) => value - 1)}
              disabled={count < 2}
            >
              <IconChevronLeft size={18} aria-hidden />
            </ActionIcon>
            <Text size="sm" c="dimmed">
              {t('search.panel.photoOf', { number: at + 1, count })}
            </Text>
            <ActionIcon
              variant="default"
              size="lg"
              aria-label={t('search.panel.photoNext')}
              onClick={() => setMoved((value) => value + 1)}
              disabled={count < 2}
            >
              <IconChevronRight size={18} aria-hidden />
            </ActionIcon>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

/** The agency's mark of a hotel, the line of its beach, its rating: only what is known. */
export function HotelMarks({ hotel }: { hotel: PanelHotel }) {
  const { t } = useTranslation();
  return (
    <Group gap={6} wrap="wrap">
      {hotel.rating !== null && (
        <Badge
          color={ratingColor(hotel.rating)}
          variant="filled"
          radius="sm"
          aria-label={t('search.panel.rating', { score: hotel.rating.toFixed(1) })}
        >
          {hotel.rating.toFixed(1)}
        </Badge>
      )}
      {hotel.rating !== null && hotel.reviews !== null && (
        <Text size="xs" c="dimmed">
          {t('search.panel.reviews', { count: hotel.reviews })}
        </Text>
      )}
      {hotel.agency !== null && (
        <Badge
          color={hotel.agency.mark === 'last' ? 'gray' : 'violet'}
          variant="light"
          radius="sm"
          title={hotel.agency.note ?? undefined}
          style={{ textTransform: 'none' }}
        >
          {hotel.agency.mark === 'first'
            ? t('search.panel.agencyFirst')
            : hotel.agency.mark === 'last'
              ? t('search.panel.agencyLast')
              : t('search.panel.agency')}
        </Badge>
      )}
      {hotel.beachLine !== null && (
        <Badge color="cyan" variant="outline" radius="sm" style={{ textTransform: 'none' }}>
          {t('search.panel.beachLine', { line: hotel.beachLine })}
        </Badge>
      )}
    </Group>
  );
}

/**
 * The variants of a hotel (stage 10, part 45 — the columns of the owner's pictures): the supplier as
 * a coloured label, the flight (a charter or a scheduled one, the program), the date and nights, the
 * room and party and the meal, the places, the price with its required extras; a row opens the tour.
 */
function VariantsTable({
  hotel,
  variants,
  charges,
  pending,
  currency,
  order,
  names,
  onOpen,
}: {
  hotel: PanelHotel;
  variants: readonly PanelOffer[];
  charges: ChargesById;
  pending: ReadonlySet<string>;
  currency: PanelCurrency;
  order: readonly string[];
  names: ReadonlyMap<string, string>;
  onOpen: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <Table.ScrollContainer minWidth={720} type="native">
      <Table
        verticalSpacing={6}
        highlightOnHover
        aria-label={t('search.panel.variants', { name: hotel.name })}
      >
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('search.panel.colSupplier')}</Table.Th>
            <Table.Th>{t('search.panel.colFlight')}</Table.Th>
            <Table.Th>{t('search.panel.colDate')}</Table.Th>
            <Table.Th>{t('search.panel.colRoom')}</Table.Th>
            <Table.Th>{t('search.panel.colPlaces')}</Table.Th>
            <Table.Th ta="right">{t('search.panel.colPrice')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {variants.map((offer) => {
            const price = shownPrice(offer, charges);
            const lines = priceLines(price, currency, t);
            const extra = extrasLine(price, pending.has(offer.id), t);
            return (
              <Table.Tr key={offer.id}>
                <Table.Td>
                  <SupplierLabel
                    name={names.get(offer.supplier) ?? offer.supplier}
                    color={supplierColor(offer.supplier, order)}
                  />
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={600}>
                    {offer.flightKind === 'charter'
                      ? t('search.panel.charter')
                      : t('search.panel.regular')}
                  </Text>
                  {(offer.program ?? offer.flight) !== null && (
                    <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                      {offer.program ?? offer.flight}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td style={{ whiteSpace: 'nowrap' }}>
                  <Text size="sm">{formatDay(offer.checkIn)}</Text>
                  <Text size="xs" c="dimmed">
                    {t('search.panel.nightsShort', { count: offer.nights })}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                    {`${offer.room} / ${partyText(offer, t)}`}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {offer.meal}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="xs">
                    {t('search.panel.placesHotel', {
                      value: t(`search.availability.${offer.hotelAvailability}`),
                    })}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {t('search.panel.placesFlights', {
                      there: t(`search.availability.${offer.flightThere}`),
                      back: t(`search.availability.${offer.flightBack}`),
                    })}
                  </Text>
                </Table.Td>
                <Table.Td ta="right">
                  <Button
                    variant="light"
                    size="compact-md"
                    onClick={() => onOpen(offer.id)}
                    aria-label={t('search.panel.openOffer', {
                      room: offer.room,
                      date: formatDay(offer.checkIn),
                      price: lines.main,
                    })}
                  >
                    {lines.main}
                  </Button>
                  {lines.sub !== null && (
                    <Text size="xs" c="dimmed">
                      {lines.sub}
                    </Text>
                  )}
                  {extra !== null && (
                    <Text size="xs" c={price.extra !== null ? 'orange' : 'dimmed'}>
                      {extra}
                    </Text>
                  )}
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

/**
 * A hotel's card (stage 10, part 45): its photo (the magnifier opens the photos), stars, name, resort
 * and marks, the start of its description, the price «от» of its best variant; the arrow opens its
 * variants under it, with «Найти больше туров» (every variant of the hotel) and «Группировать по
 * номерам». Of what is stored of the hotel only what is known is shown.
 */
export function HotelCardView({
  card,
  opened,
  onToggle,
  groupRooms,
  onGroupRooms,
  charges,
  pending,
  currency,
  order,
  names,
  onOpen,
  onMore,
  more,
}: {
  card: HotelCard;
  opened: boolean;
  onToggle: () => void;
  groupRooms: boolean;
  onGroupRooms: () => void;
  charges: ChargesById;
  pending: ReadonlySet<string>;
  currency: PanelCurrency;
  order: readonly string[];
  names: ReadonlyMap<string, string>;
  onOpen: (offerId: string) => void;
  onMore: () => void;
  more: { pending: boolean; failed: string | null; none: boolean };
}) {
  const { t } = useTranslation();
  const { hotel } = card;
  const [photo, setPhoto] = useState<number | null>(null);
  const variantsId = useId();
  const best = priceLines(card.bestPrice, currency, t);
  const extra = extrasLine(card.bestPrice, pending.has(card.best.id), t);
  const table = (variants: readonly PanelOffer[]) => (
    <VariantsTable
      hotel={hotel}
      variants={variants}
      charges={charges}
      pending={pending}
      currency={currency}
      order={order}
      names={names}
      onOpen={onOpen}
    />
  );
  return (
    <Paper withBorder p="sm" component="article" aria-label={hotel.name}>
      <Group align="flex-start" gap="md" wrap="nowrap">
        {hotel.photos.length > 0 && (
          <UnstyledButton
            onClick={() => setPhoto(0)}
            aria-label={t('search.panel.photo', { name: hotel.name })}
            pos="relative"
            visibleFrom="xs"
            style={{ flexShrink: 0 }}
          >
            <Image
              src={hotel.photos[0]}
              alt=""
              w={168}
              h={120}
              radius="sm"
              fit="cover"
              referrerPolicy="no-referrer"
              loading="lazy"
            />
            <Box pos="absolute" bottom={6} right={6} c="white" style={{ lineHeight: 0 }}>
              <IconZoomIn size={18} aria-hidden />
            </Box>
          </UnstyledButton>
        )}
        <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
          <Stars count={hotel.stars} />
          <Title order={3} size="h5" style={{ overflowWrap: 'anywhere' }}>
            {hotel.name}
          </Title>
          <Text size="sm" c="dimmed">
            {hotel.resort}
          </Text>
          <HotelMarks hotel={hotel} />
          {hotel.description !== null && (
            <Text size="sm" lineClamp={3}>
              {hotel.description}
            </Text>
          )}
          <Group gap={4} wrap="wrap">
            {card.suppliers.map((supplier) => (
              <SupplierLabel
                key={supplier}
                name={names.get(supplier) ?? supplier}
                color={supplierColor(supplier, order)}
              />
            ))}
          </Group>
        </Stack>
        <Stack gap={2} align="flex-end" style={{ flexShrink: 0 }}>
          <Text size="xs" c="dimmed">
            {t('search.panel.from')}
          </Text>
          <Text fw={700} size="lg" style={{ whiteSpace: 'nowrap' }}>
            {best.main}
          </Text>
          {best.sub !== null && (
            <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
              {best.sub}
            </Text>
          )}
          {extra !== null && (
            <Text size="xs" c={card.bestPrice.extra !== null ? 'orange' : 'dimmed'} ta="right">
              {extra}
            </Text>
          )}
          <ActionIcon
            variant={opened ? 'filled' : 'light'}
            radius="xl"
            size="lg"
            mt={4}
            onClick={onToggle}
            aria-expanded={opened}
            aria-controls={variantsId}
            aria-label={
              opened
                ? t('search.panel.close', { name: hotel.name })
                : t('search.panel.open', { name: hotel.name })
            }
          >
            {opened ? (
              <IconChevronDown size={18} aria-hidden />
            ) : (
              <IconChevronRight size={18} aria-hidden />
            )}
          </ActionIcon>
        </Stack>
      </Group>
      <Collapse expanded={opened} id={variantsId}>
        {opened && (
          <Stack gap="xs" mt="sm">
            {groupRooms
              ? byRoom(card.variants).map((group) => (
                  <Stack key={group.room} gap={2}>
                    <Text size="sm" fw={600}>
                      {group.room}
                    </Text>
                    {table(group.variants)}
                  </Stack>
                ))
              : table(card.variants)}
            {more.failed !== null && (
              <Alert color="red" role="alert" py={6}>
                {more.failed}
              </Alert>
            )}
            {more.none && (
              <Text size="sm" c="dimmed">
                {t('search.panel.hotelMoreNone')}
              </Text>
            )}
            <Group gap="xs">
              <Button variant="default" size="xs" onClick={onMore} loading={more.pending}>
                {t('search.panel.hotelMore')}
              </Button>
              <Button variant="subtle" size="xs" onClick={onGroupRooms} aria-pressed={groupRooms}>
                {groupRooms ? t('search.panel.ungroupRooms') : t('search.panel.groupRooms')}
              </Button>
            </Group>
          </Stack>
        )}
      </Collapse>
      <PhotosModal hotel={hotel} start={photo} onClose={() => setPhoto(null)} />
    </Paper>
  );
}
