import { type OfferDetails, type OfferHotelResponse, SearchErrorCode } from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Spoiler,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDay, formatDecimal } from '../format.js';
import { priceText } from './search-text.js';
import { useOfferDetails, useOfferHotel, useSetBookingLink } from './use-search.js';

/** A line of the card: what, and its value; nothing when the supplier did not say. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <Stack gap={0}>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm" component="div" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </Stack>
  );
}

/** The days of the tour: there and back, or only there when the supplier did not say. */
function datesText(offer: OfferDetails): string {
  return offer.checkOut === null
    ? formatDay(offer.checkIn)
    : `${formatDay(offer.checkIn)} — ${formatDay(offer.checkOut)}`;
}

/** The nights, and the nights in the hotel when they differ (a night flight). */
function nightsText(offer: OfferDetails, t: TFunction): string {
  return offer.hotelNights === null || offer.hotelNights === offer.nights
    ? t('search.card.nightsValue', { nights: offer.nights })
    : t('search.card.hotelNights', { nights: offer.nights, hotel: offer.hotelNights });
}

/** The terms of cancellation the supplier gave: the date and the penalty, as far as said. */
function cancelText(offer: OfferDetails, t: TFunction): string | null {
  const parts = [
    ...(offer.cancelBefore === null
      ? []
      : [t('search.card.cancelBefore', { date: formatDay(offer.cancelBefore) })]),
    ...(offer.cancelPenalty === null
      ? []
      : [
          t('search.card.cancelPenalty', {
            price: priceText(offer.cancelPenalty, offer.cancelPenaltyCurrency ?? offer.currency),
          }),
        ]),
  ];
  return parts.length === 0 ? null : parts.join(', ');
}

/** A link to a page of the supplier, opened in a new tab without telling it where from. */
function SupplierLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Anchor href={href} target="_blank" rel="noopener noreferrer" size="sm">
      {children}
    </Anchor>
  );
}

/**
 * The features of a hotel a line per group of the supplier, in its order (stage 5, part 6b):
 * «Бассейн: Открытый бассейн, Детский бассейн», a value after a dash («до аэропорта (км) — 35»),
 * features without a group on a line of their own. The supplier's own marks («Вид: Гарантия») are
 * shown too: a manager knows them.
 */
function amenityLines(amenities: OfferHotelResponse['amenities'], t: TFunction): string[] {
  const groups = new Map<string, string[]>();
  for (const { group, name, value } of amenities) {
    const items = groups.get(group ?? '') ?? [];
    items.push(value === null ? name : t('search.card.hotelInfo.amenityValue', { name, value }));
    groups.set(group ?? '', items);
  }
  return [...groups].map(([group, items]) =>
    group === ''
      ? items.join(', ')
      : t('search.card.hotelInfo.amenityGroup', { group, items: items.join(', ') }),
  );
}

/** A room of the page of the hotel on one line: «name — text (в номере: …)». */
function roomLine(room: OfferHotelResponse['rooms'][number], t: TFunction): string {
  const text = room.text === null ? '' : ` — ${room.text}`;
  const inRoom =
    room.inRoom.length === 0
      ? ''
      : ` ${t('search.card.hotelInfo.roomInRoom', { items: room.inRoom.join(', ') })}`;
  return `${room.name}${text}${inRoom}`;
}

/**
 * The links of the hotel for the customer (stage 6, part 5c; part 5h): what the AI sends
 * (Booking.com, else the page at Kompas), the tour at Kompas with the search filled
 * in, and a manager's link at Booking.com — set or cleared here, shown to the
 * customers at once.
 */
function HotelLinksBlock({
  offerId,
  links,
}: {
  offerId: string;
  links: OfferHotelResponse['links'];
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const change = useSetBookingLink(offerId);
  const status = links.bookingStatus ?? 'pending';
  const customerName =
    links.customer === null
      ? null
      : links.booking !== null && links.customer === links.booking
        ? t('search.card.hotelInfo.links.customerBooking')
        : t('search.card.hotelInfo.links.customerPage');
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed">
        {t('search.card.hotelInfo.links.title')}
      </Text>
      {links.customer === null ? (
        <Text size="sm" c="dimmed">
          {t('search.card.hotelInfo.links.none')}
        </Text>
      ) : (
        <SupplierLink href={links.customer}>{customerName}</SupplierLink>
      )}
      {links.tour !== null && (
        <SupplierLink href={links.tour}>{t('search.card.hotelInfo.links.tour')}</SupplierLink>
      )}
      <Text size="sm" c="dimmed">
        {t(`search.card.hotelInfo.links.booking.${status}`)}
      </Text>
      <Group gap="xs" align="flex-end">
        <TextInput
          label={t('search.card.hotelInfo.links.input')}
          placeholder="https://www.booking.com/hotel/…/….html"
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          error={change.isError ? errorMessage(change.error, t) : undefined}
          style={{ flex: 1, minWidth: 240 }}
        />
        <Button
          size="compact-sm"
          loading={change.isPending}
          disabled={draft.trim() === ''}
          onClick={() => {
            change.mutate(draft.trim(), { onSuccess: () => setDraft('') });
          }}
        >
          {t('search.card.hotelInfo.links.save')}
        </Button>
        {links.booking !== null && (
          <Button
            size="compact-sm"
            variant="subtle"
            loading={change.isPending}
            onClick={() => change.mutate(null)}
          >
            {t('search.card.hotelInfo.links.clear')}
          </Button>
        )}
      </Group>
    </Stack>
  );
}

/**
 * «Об отеле» (stage 5, part 6): the supplier's description of the hotel, read apart from the card
 * (it may have to be asked of the supplier); the photos as links to the supplier's site, never
 * shown in the page. Nothing when the descriptions of the supplier are off.
 */
function HotelInfo({ offerId }: { offerId: string }) {
  const { t } = useTranslation();
  const hotel = useOfferHotel(offerId);
  if (hotel.data === undefined) {
    return (
      <Text size="sm" c="dimmed">
        {hotel.isError ? t('search.card.hotelInfo.failed') : t('search.card.hotelInfo.loading')}
      </Text>
    );
  }
  const info = hotel.data;
  // The links are the hotel's whatever the description (stage 6, part 5c).
  if (info.status === 'off') return <HotelLinksBlock offerId={offerId} links={info.links} />;
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed">
        {t('search.card.hotelInfo.title')}
      </Text>
      {info.status === 'none' && (
        <Text size="sm" c="dimmed">
          {t('search.card.hotelInfo.none')}
        </Text>
      )}
      {info.status === 'unavailable' && (
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {t('search.card.hotelInfo.unavailable')}
          </Text>
          <Button
            size="compact-xs"
            variant="subtle"
            loading={hotel.isFetching}
            onClick={() => void hotel.refetch()}
          >
            {t('errors.retry')}
          </Button>
        </Group>
      )}
      {info.description !== null && (
        <Spoiler
          maxHeight={130}
          showLabel={t('search.card.hotelInfo.more')}
          hideLabel={t('search.card.hotelInfo.less')}
        >
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {info.description}
          </Text>
        </Spoiler>
      )}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Fact label={t('search.card.hotelInfo.address')}>{info.address}</Fact>
        <Fact label={t('search.card.hotelInfo.location')}>{info.location}</Fact>
        <Fact label={t('search.card.hotelInfo.transfer')}>{info.transfer}</Fact>
      </SimpleGrid>
      {info.amenities.length > 0 && (
        <Fact label={t('search.card.hotelInfo.amenities')}>
          <Stack gap={2}>
            {amenityLines(info.amenities, t).map((line, index) => (
              <Text key={index} size="sm" style={{ overflowWrap: 'anywhere' }}>
                {line}
              </Text>
            ))}
          </Stack>
        </Fact>
      )}
      {info.rooms.length > 0 && (
        <Fact label={t('search.card.hotelInfo.rooms')}>
          <Stack gap={2}>
            {info.rooms.map((room) => (
              <Text key={room.name} size="sm" style={{ overflowWrap: 'anywhere' }}>
                {roomLine(room, t)}
              </Text>
            ))}
          </Stack>
        </Fact>
      )}
      <Fact label={t('search.card.hotelInfo.notes')}>{info.notes}</Fact>
      {info.photos.length > 0 && (
        <Group gap="md">
          {info.photos.map((photo, index) => (
            <SupplierLink key={photo.url} href={photo.url}>
              {photo.note === null
                ? t('search.card.hotelInfo.photo', { number: index + 1 })
                : t('search.card.hotelInfo.photoNote', { number: index + 1, note: photo.note })}
            </SupplierLink>
          ))}
        </Group>
      )}
      {info.fetchedAt !== null && (
        <Text size="xs" c="dimmed">
          {t(
            info.source === 'page'
              ? 'search.card.hotelInfo.fetchedAtPage'
              : 'search.card.hotelInfo.fetchedAt',
            { date: formatDateTime(info.fetchedAt) },
          )}
        </Text>
      )}
      <HotelLinksBlock offerId={offerId} links={info.links} />
    </Stack>
  );
}

/**
 * Everything stored of a tour (stage 4, part 7, the owner's remark 5): the hotel and its features,
 * the days there and back, the room, the meal, the party, the tour and its flight as the supplier
 * writes them, the places, the special offer, the price with its som price and when it was found,
 * the terms of cancellation, the notes, the supplier and its pages. What the supplier did not say
 * is left out.
 */
export function OfferCard({ offer }: { offer: OfferDetails }) {
  const { t } = useTranslation();
  const availability = (value: OfferDetails['hotelAvailability']) =>
    t(`search.availability.${value}`);
  const notes = [
    offer.roomNote === null ? null : t('search.card.roomNote', { text: offer.roomNote }),
    offer.mealNote === null ? null : t('search.card.mealNote', { text: offer.mealNote }),
    offer.specialOfferNote === null
      ? null
      : t('search.card.specialOfferNote', { text: offer.specialOfferNote }),
    offer.note === null ? null : t('search.card.note', { text: offer.note }),
  ].filter((note) => note !== null);
  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Fact label={t('search.card.hotel')}>
          {offer.category === null ? offer.hotel : `${offer.hotel} ${offer.category}`}
        </Fact>
        <Fact label={t('search.card.resort')}>{offer.resort}</Fact>
        <Fact label={t('search.card.dates')}>{datesText(offer)}</Fact>
        <Fact label={t('search.card.nights')}>{nightsText(offer, t)}</Fact>
        <Fact label={t('search.card.room')}>{offer.room}</Fact>
        <Fact label={t('search.card.placement')}>{offer.placement}</Fact>
        <Fact label={t('search.card.meal')}>{offer.meal}</Fact>
        <Fact label={t('search.card.party')}>
          {offer.childrenAges.length === 0
            ? t('search.card.adults', { adults: offer.adults })
            : t('search.card.adultsChildren', {
                adults: offer.adults,
                ages: offer.childrenAges.join(', '),
              })}
        </Fact>
        <Fact label={t('search.card.tour')}>{offer.tour}</Fact>
        <Fact label={t('search.card.program')}>{offer.programType}</Fact>
        <Fact label={t('search.card.flight')}>
          {offer.flight ?? (offer.tour === null ? null : t('search.card.flightInTour'))}
        </Fact>
        {offer.departureTimes !== undefined && offer.departureTimes.length > 0 && (
          <Fact label={t('search.card.departureTimes')}>{offer.departureTimes.join(', ')}</Fact>
        )}
        {offer.packageItems !== undefined && offer.packageItems.length > 0 && (
          <Fact label={t('search.card.packageItems')}>{offer.packageItems.join(' · ')}</Fact>
        )}
        <Fact label={t('search.card.places')}>
          {t('search.card.placesValue', {
            hotel: availability(offer.hotelAvailability),
            there: availability(offer.flightThere),
            back: availability(offer.flightBack),
          })}
        </Fact>
        <Fact label={t('search.card.price')}>
          <Stack gap={0}>
            <Text size="sm" fw={500}>
              {priceText(offer.price, offer.currency)}
            </Text>
            <Text size="xs" c="dimmed">
              {offer.priceKgs === null || offer.kgsRate === null
                ? t('search.card.noKgs')
                : t('search.card.priceKgs', {
                    value: formatDecimal(offer.priceKgs, 0),
                    rate: formatDecimal(offer.kgsRate, 4),
                  })}
            </Text>
            <Text size="xs" c="dimmed">
              {t('search.card.foundAt', { date: formatDateTime(offer.foundAt) })}
            </Text>
          </Stack>
        </Fact>
        <Fact label={t('search.card.specialOffer')}>
          {offer.specialOffer === null
            ? null
            : offer.specialOfferUntil === null
              ? offer.specialOffer
              : t('search.card.specialOfferUntil', {
                  code: offer.specialOffer,
                  date: formatDay(offer.specialOfferUntil),
                })}
        </Fact>
        <Fact label={t('search.card.cancel')}>{cancelText(offer, t)}</Fact>
        <Fact label={t('search.card.supplier')}>{offer.supplierName}</Fact>
        <Fact label={t('search.card.receivingParty')}>{offer.receivingParty}</Fact>
        <Fact label={t('search.card.bookable')}>
          {offer.bookable === null
            ? null
            : t(offer.bookable ? 'search.card.bookableYes' : 'search.card.bookableNo')}
        </Fact>
      </SimpleGrid>
      {(offer.hotelAttributes.length > 0 ||
        offer.earlyBooking ||
        offer.instantConfirmation === true) && (
        <Group gap={6}>
          {offer.instantConfirmation === true && (
            <Badge color="green" variant="light">
              {t('search.results.instant')}
            </Badge>
          )}
          {offer.earlyBooking && (
            <Badge color="grape" variant="light">
              {t('search.card.earlyBooking')}
            </Badge>
          )}
          {offer.hotelAttributes.map((name) => (
            <Badge key={name} color="gray" variant="outline">
              {name}
            </Badge>
          ))}
        </Group>
      )}
      {notes.length > 0 && (
        <Stack gap={2}>
          <Text size="xs" c="dimmed">
            {t('search.card.notes')}
          </Text>
          {notes.map((note) => (
            <Text key={note} size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {note}
            </Text>
          ))}
        </Stack>
      )}
      <HotelInfo offerId={offer.id} />
      {(offer.hotelUrl !== null || offer.tourUrl !== null) && (
        <Group gap="md">
          {offer.hotelUrl !== null && (
            <SupplierLink href={offer.hotelUrl}>{t('search.card.hotelPage')}</SupplierLink>
          )}
          {offer.tourUrl !== null && (
            <SupplierLink href={offer.tourUrl}>{t('search.card.tourPage')}</SupplierLink>
          )}
        </Group>
      )}
    </Stack>
  );
}

/** The card of the offer `offerId`, read when shown: while it loads, and when it cannot be read. */
export function OfferDetailsView({ offerId }: { offerId: string }) {
  const { t } = useTranslation();
  const details = useOfferDetails(offerId);
  if (details.data !== undefined) return <OfferCard offer={details.data} />;
  if (!details.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  return (
    <Stack align="flex-start">
      <Alert color="red" role="alert">
        {isApiRequestError(details.error, SearchErrorCode.offerNotFound)
          ? t('search.errors.offerNotFound')
          : errorMessage(details.error, t)}
      </Alert>
      <Button onClick={() => void details.refetch()}>{t('errors.retry')}</Button>
    </Stack>
  );
}

/** «Подробнее о туре»: the card of `offerId` in a dialog; none — closed. */
export function OfferDetailsModal({
  offerId,
  onClose,
}: {
  offerId: string | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      opened={offerId !== undefined}
      onClose={onClose}
      title={t('search.card.title')}
      size="xl"
    >
      {offerId !== undefined && <OfferDetailsView offerId={offerId} />}
    </Modal>
  );
}
