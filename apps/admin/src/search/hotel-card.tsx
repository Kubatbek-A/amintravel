import type { FavouriteTourContext, PanelHotel, PanelOffer, PanelPartyFit } from '@amin/contracts';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Center,
  Collapse,
  Flex,
  Group,
  Image,
  Loader,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  IconCalendar,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconMapPin,
  IconPhoto,
  IconPhotoOff,
  IconStarFilled,
} from '@tabler/icons-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDay } from '../format.js';
import { SEARCH_LOOK } from '../theme.js';
import { FavouriteHeart } from '../favourites/favourite-heart.js';
import { CopyTextButton } from './copy-button.js';
import { AvailabilityBadge, ratingWord } from './offer-marks.js';
import {
  byRoom,
  CARD_CHARGES_MAX,
  type ChargesById,
  type HotelCard,
  type HotelLoad,
  type PanelCurrency,
  shownPrice,
} from './panel-model.js';
import { extrasLine, priceLines, ratingColor, supplierColor } from './panel-text.js';
import { PickCheckbox } from './picked.js';
import {
  daysText,
  hotelTitle,
  mealLine,
  nightsText,
  partyLine,
  placementUnder,
} from './search-words.js';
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
      title={t('search.panel.photos', { name: hotelTitle(hotel.name) })}
      size="xl"
    >
      {count > 0 && (
        <Stack
          gap="xs"
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') setMoved((value) => value - 1);
            if (event.key === 'ArrowRight') setMoved((value) => value + 1);
          }}
        >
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

/** The rating of a hotel: the number on its colour, its word, the reviews. */
function RatingMark({ hotel }: { hotel: PanelHotel }) {
  const { t } = useTranslation();
  if (hotel.rating === null) return null;
  return (
    <Group gap={6} wrap="nowrap">
      <Badge
        color={ratingColor(hotel.rating)}
        variant="filled"
        radius="sm"
        aria-label={t('search.panel.rating', { score: hotel.rating.toFixed(1) })}
      >
        {hotel.rating.toFixed(1)}
      </Badge>
      <Text size="sm" fw={600}>
        {ratingWord(hotel.rating, t)}
      </Text>
      {hotel.reviews !== null && (
        <Text size="xs" c="dimmed">
          {t('search.panel.reviews', { count: hotel.reviews })}
        </Text>
      )}
    </Group>
  );
}

/** The agency's mark of a hotel, the line of its beach, its rating: only what is known. */
export function HotelMarks({ hotel }: { hotel: PanelHotel }) {
  const { t } = useTranslation();
  return (
    <Group gap={6} wrap="wrap">
      <RatingMark hotel={hotel} />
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
    </Group>
  );
}

/** What a row of the variants shows, for the table and the rows of a phone alike. */
interface VariantView {
  offer: PanelOffer;
  main: string;
  sub: string | null;
  extra: string | null;
  extraColor: string;
  name: string;
  supplier: string;
  color: string;
  /** What «Избранное» keeps of the variant with it (stage 10, part 63). */
  favourite: FavouriteTourContext;
}

/** The colour of the mark of the party (stage 10, part 92). */
const FIT_COLOR: Record<PanelPartyFit['fit'], string> = {
  fits: SEARCH_LOOK.color.good,
  not: 'red.7',
  unknown: 'dimmed',
};

/**
 * The placement of a variant and how its children sleep, under its room (stage 10, part 73 — the
 * owner, 2026-12-08: «в колонке номер показывать инфо по доп кроватям для детей»): the placement of
 * the supplier as it came, small and grey, unless the name of the room says it; a short mark of the
 * beds of the children as the server read it for the bot; not known — the placement alone.
 */
function RoomBeds({ offer }: { offer: PanelOffer }) {
  const { t } = useTranslation();
  const placement = placementUnder(offer.room, offer.placement);
  const bed = offer.childBed;
  // Whether the party sleeps in it (stage 10, part 92); of adults alone — only when it does not.
  const fit =
    offer.childrenAges.length === 0 && offer.partyFit?.fit === 'fits' ? undefined : offer.partyFit;
  return (
    <>
      {placement !== null && (
        <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
          {placement}
        </Text>
      )}
      {bed !== null && (
        <Text
          size="xs"
          fw={500}
          c={bed.bed === 'shared' ? SEARCH_LOOK.color.warning : SEARCH_LOOK.color.good}
        >
          {t(`search.panel.bed.${bed.bed}${bed.children > 1 ? 'Many' : 'One'}`)}
        </Text>
      )}
      {fit !== undefined && (
        <Text size="xs" fw={500} c={FIT_COLOR[fit.fit]}>
          {t(`search.panel.fit.${fit.fit}`, { reason: fit.reason })}
        </Text>
      )}
    </>
  );
}

/** A variant as a card-row of a phone (the task, point 5): nothing scrolls to the side. */
function VariantRow({ view, onOpen }: { view: VariantView; onOpen: (offerId: string) => void }) {
  const { t } = useTranslation();
  const { offer } = view;
  return (
    <Paper withBorder p="sm" radius="md" component="li" style={{ listStyle: 'none' }}>
      <Stack gap={6}>
        <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
          <Stack gap={2} style={{ minWidth: 0 }}>
            <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
              {offer.room}
            </Text>
            <RoomBeds offer={offer} />
            <Text size="xs" c="dimmed">
              {`${mealLine(offer.meal)} · ${partyLine(offer.adults, offer.childrenAges)}`}
            </Text>
          </Stack>
          <SupplierLabel name={view.supplier} color={view.color} />
        </Group>
        <Group gap={6} wrap="wrap">
          <Badge
            size="sm"
            variant="light"
            color={offer.flightKind === 'charter' ? 'blue' : 'grape'}
          >
            {t(`search.window.kind.${offer.flightKind}`)}
          </Badge>
          <Text size="xs">{`${formatDay(offer.checkIn)}, ${nightsText(offer.nights)}`}</Text>
        </Group>
        <Group gap={4} wrap="wrap">
          <AvailabilityBadge
            value={offer.hotelAvailability}
            label={t('search.window.placesHotel')}
          />
          <AvailabilityBadge value={offer.flightThere} label={t('search.window.placesThere')} />
          <AvailabilityBadge value={offer.flightBack} label={t('search.window.placesBack')} />
        </Group>
        <Group justify="space-between" align="flex-end" wrap="nowrap" gap="xs">
          <Group gap={4} wrap="nowrap">
            <PickCheckbox offerId={offer.id} name={view.name} compact />
            <CopyTextButton
              offerIds={[offer.id]}
              label={t('search.copy.row', { name: view.name })}
              compact
            />
            <CopyTextButton
              offerIds={[offer.id]}
              label={t('search.copy.hotelRow', { name: view.name })}
              hotelsOnly
              compact
            />
            <FavouriteHeart offerId={offer.id} context={view.favourite} compact />
          </Group>
          <Stack gap={0} align="flex-end">
            <Button
              variant="light"
              size="compact-md"
              onClick={() => onOpen(offer.id)}
              aria-label={t('search.panel.openOffer', {
                room: offer.room,
                date: formatDay(offer.checkIn),
                price: view.main,
              })}
            >
              {view.main}
            </Button>
            {view.sub !== null && (
              <Text size="xs" c="dimmed">
                {view.sub}
              </Text>
            )}
            {view.extra !== null && (
              <Text size="xs" c={view.extraColor}>
                {view.extra}
              </Text>
            )}
          </Stack>
        </Group>
      </Stack>
    </Paper>
  );
}

/**
 * The variants of a hotel (stage 10, part 45; part 58 — the task, points 5 and 22): one meaning a
 * column — the supplier, the flight (its kind as a mark, the program), the date and the nights in
 * words, the room with the meal and the placement in words, the places as marks, the price (a
 * button «Подробнее» with the sum) with its required extras; the mark «в подборку» and the copy of
 * the text of a variant. On a phone — card-rows, nothing scrolls to the side.
 */
function VariantsTable({
  hotel,
  variants,
  charges,
  pending,
  currency,
  order,
  names,
  unchecked,
  onOpen,
}: {
  hotel: PanelHotel;
  variants: readonly PanelOffer[];
  /** The variants whose extras the page does not ask (beyond CARD_CHARGES_MAX of a card). */
  unchecked: ReadonlySet<string>;
  charges: ChargesById;
  pending: ReadonlySet<string>;
  currency: PanelCurrency;
  order: readonly string[];
  names: ReadonlyMap<string, string>;
  onOpen: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery(SEARCH_LOOK.phone) ?? false;
  const views: VariantView[] = variants.map((offer) => {
    const price = shownPrice(offer, charges);
    const lines = priceLines(price, currency, t);
    return {
      offer,
      main: lines.main,
      sub: lines.sub,
      // A variant whose extras are not asked says so: its price is not the total (part 84).
      extra:
        extrasLine(price, pending.has(offer.id), t) ??
        (unchecked.has(offer.id) ? t('search.panel.extrasUnknown') : null),
      extraColor: price.extra !== null ? SEARCH_LOOK.color.mark : 'dimmed',
      name: `${offer.room}, ${formatDay(offer.checkIn)}, ${lines.main}`,
      supplier: names.get(offer.supplier) ?? offer.supplier,
      color: supplierColor(offer.supplier, order),
      favourite: {
        photo: hotel.photos[0] ?? null,
        beachLine: hotel.beachLine,
        flightKind: offer.flightKind,
        charges: charges.get(offer.id) ?? offer.charges,
      },
    };
  });
  if (phone) {
    return (
      <Stack
        gap="xs"
        component="ul"
        p={0}
        m={0}
        aria-label={t('search.panel.variants', { name: hotelTitle(hotel.name) })}
      >
        {views.map((view) => (
          <VariantRow key={view.offer.id} view={view} onOpen={onOpen} />
        ))}
      </Stack>
    );
  }
  return (
    <Table.ScrollContainer minWidth={760} type="native">
      <Table
        verticalSpacing="xs"
        highlightOnHover
        aria-label={t('search.panel.variants', { name: hotelTitle(hotel.name) })}
      >
        <Table.Thead>
          <Table.Tr>
            <Table.Th w={36}>
              <Text span size="xs" style={{ position: 'absolute', clip: 'rect(0 0 0 0)' }}>
                {t('search.pick.add')}
              </Text>
            </Table.Th>
            <Table.Th>{t('search.panel.colSupplier')}</Table.Th>
            <Table.Th>{t('search.panel.colFlight')}</Table.Th>
            <Table.Th>{t('search.panel.colDate')}</Table.Th>
            <Table.Th>{t('search.panel.colRoom')}</Table.Th>
            <Table.Th>{t('search.panel.colPlaces')}</Table.Th>
            <Table.Th ta="right">{t('search.panel.colPrice')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {views.map((view) => {
            const { offer } = view;
            return (
              <Table.Tr key={offer.id}>
                <Table.Td>
                  <PickCheckbox offerId={offer.id} name={view.name} compact />
                </Table.Td>
                <Table.Td>
                  <SupplierLabel name={view.supplier} color={view.color} />
                </Table.Td>
                <Table.Td>
                  <Badge
                    size="sm"
                    variant="light"
                    color={offer.flightKind === 'charter' ? 'blue' : 'grape'}
                  >
                    {t(`search.window.kind.${offer.flightKind}`)}
                  </Badge>
                  {(offer.program ?? offer.flight) !== null && (
                    <Text size="xs" c="dimmed" mt={2} style={{ overflowWrap: 'anywhere' }}>
                      {offer.program ?? offer.flight}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td style={{ whiteSpace: 'nowrap' }}>
                  <Text size="sm">{formatDay(offer.checkIn)}</Text>
                  <Text size="xs" c="dimmed">
                    {nightsText(offer.nights)}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                    {offer.room}
                  </Text>
                  <RoomBeds offer={offer} />
                  <Text size="xs" c="dimmed">
                    {mealLine(offer.meal)}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {partyLine(offer.adults, offer.childrenAges)}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Stack gap={4} align="flex-start">
                    <AvailabilityBadge
                      value={offer.hotelAvailability}
                      label={t('search.window.placesHotel')}
                    />
                    <AvailabilityBadge
                      value={offer.flightThere}
                      label={t('search.window.placesThere')}
                    />
                    <AvailabilityBadge
                      value={offer.flightBack}
                      label={t('search.window.placesBack')}
                    />
                  </Stack>
                </Table.Td>
                <Table.Td ta="right">
                  <Group gap={4} justify="flex-end" wrap="nowrap" align="flex-start">
                    <FavouriteHeart offerId={offer.id} context={view.favourite} compact />
                    <CopyTextButton
                      offerIds={[offer.id]}
                      label={t('search.copy.row', { name: view.name })}
                      compact
                    />
                    <CopyTextButton
                      offerIds={[offer.id]}
                      label={t('search.copy.hotelRow', { name: view.name })}
                      hotelsOnly
                      compact
                    />
                    <Stack gap={0} align="flex-end">
                      <Button
                        variant="light"
                        size="compact-md"
                        onClick={() => onOpen(offer.id)}
                        aria-label={t('search.panel.openOffer', {
                          room: offer.room,
                          date: formatDay(offer.checkIn),
                          price: view.main,
                        })}
                      >
                        {view.main}
                      </Button>
                      {view.sub !== null && (
                        <Text size="xs" c="dimmed">
                          {view.sub}
                        </Text>
                      )}
                      {view.extra !== null && (
                        <Text size="xs" c={view.extraColor}>
                          {view.extra}
                        </Text>
                      )}
                    </Stack>
                  </Group>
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
 * A hotel's card (stage 10, part 45; part 58 — the owner's remarks 1 to 5): its photo large (on a
 * phone too; none — a quiet placeholder), the stars and the name without the supplier's litter, the
 * place and the beach, the rating, two lines of the description, the dates and the meal of its
 * cheapest variant; the price «от» on the right with what it is for; «Варианты (N)» opens its
 * variants under it, with «Группировать по номерам». Stage 10, part 84: every variant of the hotel
 * loaded under it (`load`: «Загружаем…», «Показано вариантов: N», a failure quiet with «Повторить»),
 * «Обновить варианты» — or «Загрузить все варианты» of a card opened by «Развернуть все».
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
  load,
  complete,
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
  /** Loads every variant of the hotel, the first time or again (stage 10, part 84). */
  onMore: (fresh: boolean) => void;
  /** The load of every variant of the hotel under the card (stage 10, part 84); none — not asked. */
  load: HotelLoad | undefined;
  /** The search has every variant of the hotel already: the form named its hotels. */
  complete: boolean;
}) {
  const { t } = useTranslation();
  const { hotel, best } = card;
  const [photo, setPhoto] = useState<number | null>(null);
  const variantsId = useId();
  const price = priceLines(card.bestPrice, currency, t);
  const extra = extrasLine(card.bestPrice, pending.has(best.id), t);
  const title = hotelTitle(hotel.name);
  const unchecked = new Set(card.variants.slice(CARD_CHARGES_MAX).map((offer) => offer.id));
  const table = (variants: readonly PanelOffer[]) => (
    <VariantsTable
      hotel={hotel}
      variants={variants}
      charges={charges}
      pending={pending}
      currency={currency}
      order={order}
      names={names}
      unchecked={unchecked}
      onOpen={onOpen}
    />
  );
  const place = [
    hotel.resort,
    hotel.beachLine === null ? null : t('search.panel.beachLine', { line: hotel.beachLine }),
  ]
    .filter((part) => part !== null)
    .join(' · ');
  const photoBox =
    hotel.photos.length > 0 ? (
      <UnstyledButton
        onClick={() => setPhoto(0)}
        aria-label={t('search.panel.photo', { name: title })}
        pos="relative"
        w={{ base: '100%', xs: SEARCH_LOOK.cardPhoto.w }}
        style={{ flexShrink: 0, borderRadius: 'var(--mantine-radius-md)', overflow: 'hidden' }}
      >
        <Image
          src={hotel.photos[0]}
          alt=""
          h={{ base: SEARCH_LOOK.cardPhoto.phoneH, xs: SEARCH_LOOK.cardPhoto.h }}
          fit="cover"
          referrerPolicy="no-referrer"
          loading="lazy"
        />
        <Group
          gap={4}
          pos="absolute"
          bottom={6}
          right={6}
          px={6}
          py={1}
          c="white"
          style={{ borderRadius: 'var(--mantine-radius-sm)', background: 'rgba(0, 0, 0, 0.55)' }}
          aria-hidden
        >
          <IconPhoto size={14} />
          <Text size="xs" fw={600} c="white">
            {hotel.photos.length}
          </Text>
        </Group>
      </UnstyledButton>
    ) : (
      <Center
        w={{ base: '100%', xs: SEARCH_LOOK.cardPhoto.w }}
        h={{ base: 96, xs: SEARCH_LOOK.cardPhoto.h }}
        bg="var(--mantine-color-gray-0)"
        c="dimmed"
        style={{
          flexShrink: 0,
          borderRadius: 'var(--mantine-radius-md)',
          border: '1px dashed var(--mantine-color-gray-3)',
        }}
      >
        <Stack gap={2} align="center">
          <IconPhotoOff size={22} aria-hidden />
          <Text size="xs" c="dimmed">
            {t('search.panel.noPhoto')}
          </Text>
        </Stack>
      </Center>
    );
  return (
    <Paper
      withBorder
      p={SEARCH_LOOK.card.padding}
      radius={SEARCH_LOOK.card.radius}
      component="article"
      aria-label={hotel.name}
    >
      <Flex
        direction={{ base: 'column', xs: 'row' }}
        gap="md"
        align={{ base: 'stretch', xs: 'flex-start' }}
      >
        {photoBox}
        <Flex
          direction={{ base: 'column', md: 'row' }}
          gap="md"
          style={{ flex: 1, minWidth: 0 }}
          justify="space-between"
        >
          <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
            <Stack gap={2}>
              <Stars count={hotel.stars} />
              <Title order={3} {...SEARCH_LOOK.text.card} style={{ overflowWrap: 'anywhere' }}>
                {title}
              </Title>
            </Stack>
            <Group gap={4} wrap="nowrap">
              <IconMapPin
                size={15}
                color="var(--mantine-color-dimmed)"
                aria-hidden
                style={{ flexShrink: 0 }}
              />
              <Text size="sm" c="dimmed">
                {place}
              </Text>
            </Group>
            <HotelMarks hotel={hotel} />
            {hotel.description !== null ? (
              <Text size="sm" lineClamp={2}>
                {hotel.description}
              </Text>
            ) : (
              <Text size="sm" c="dimmed" fs="italic">
                {t('search.panel.noDescription')}
              </Text>
            )}
            <Group gap={6} wrap="nowrap" align="flex-start">
              <IconCalendar size={15} aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
              <Text size="sm">
                {t('search.panel.bestLine', {
                  date: daysText(best.checkIn, null),
                  nights: nightsText(best.nights),
                  meal: mealLine(best.meal),
                })}
              </Text>
            </Group>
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
          <Flex
            direction={{ base: 'row', md: 'column' }}
            justify="space-between"
            align={{ base: 'flex-end', md: 'flex-end' }}
            gap="xs"
            style={{ flexShrink: 0 }}
            miw={{ md: 190 }}
          >
            <Stack gap={0} align="flex-end" ta="right">
              <Text {...SEARCH_LOOK.text.caption}>{t('search.panel.from')}</Text>
              <Text {...SEARCH_LOOK.text.cardPrice} style={{ whiteSpace: 'nowrap' }}>
                {price.main}
              </Text>
              {price.sub !== null && (
                <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                  {price.sub}
                </Text>
              )}
              {extra !== null && (
                <Text
                  size="xs"
                  c={card.bestPrice.extra !== null ? SEARCH_LOOK.color.mark : 'dimmed'}
                >
                  {extra}
                </Text>
              )}
              <Text size="xs" c="dimmed">
                {t('search.panel.priceFor', {
                  party: partyLine(best.adults, best.childrenAges),
                  nights: nightsText(best.nights),
                })}
              </Text>
            </Stack>
            <Button
              variant={opened ? 'filled' : 'light'}
              onClick={onToggle}
              aria-expanded={opened}
              aria-controls={variantsId}
              aria-label={
                opened
                  ? t('search.panel.close', { name: hotel.name })
                  : t('search.panel.open', { name: hotel.name })
              }
              rightSection={
                <IconChevronDown
                  size={16}
                  aria-hidden
                  style={{
                    transform: opened ? 'rotate(180deg)' : undefined,
                    transition: 'transform 150ms',
                  }}
                />
              }
            >
              {opened
                ? t('search.panel.variantsHide')
                : t('search.panel.variantsShow', { count: card.variants.length })}
            </Button>
          </Flex>
        </Flex>
      </Flex>
      <Collapse expanded={opened} id={variantsId}>
        {opened && (
          <Stack gap="xs" mt="md">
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
            {load?.status === 'loading' && (
              <Group gap="xs" role="status">
                <Loader size="xs" />
                <Text size="sm" c="dimmed">
                  {t('search.panel.hotelLoading')}
                </Text>
              </Group>
            )}
            {load?.status === 'failed' && (
              <Group gap="xs" wrap="wrap">
                <Text size="sm" c="dimmed">
                  {load.failed}
                </Text>
                <Button variant="subtle" size="compact-xs" onClick={() => onMore(false)}>
                  {t('search.panel.hotelRetry')}
                </Button>
              </Group>
            )}
            {load?.status === 'done' && (
              <Text size="sm" c={load.cut ? SEARCH_LOOK.color.warning : 'dimmed'}>
                {load.cut
                  ? t('search.panel.hotelCut', { count: card.variants.length })
                  : t('search.panel.hotelShown', { count: card.variants.length })}
              </Text>
            )}
            <Group gap="xs">
              {load?.status !== 'loading' && load?.status !== 'failed' && (
                <Button
                  variant="default"
                  size="xs"
                  onClick={() => onMore(load?.status === 'done' || complete)}
                >
                  {load?.status === 'done' || complete
                    ? t('search.panel.hotelMore')
                    : t('search.panel.hotelLoad')}
                </Button>
              )}
              <Button variant="subtle" size="xs" onClick={onGroupRooms} aria-pressed={groupRooms}>
                {groupRooms ? t('search.panel.ungroupRooms') : t('search.panel.groupRooms')}
              </Button>
            </Group>
          </Stack>
        )}
      </Collapse>
      <Box>
        <PhotosModal hotel={hotel} start={photo} onClose={() => setPhoto(null)} />
      </Box>
    </Paper>
  );
}
