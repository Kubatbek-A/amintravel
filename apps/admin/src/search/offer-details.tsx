import {
  type FavouriteTourContext,
  type FlightLeg,
  type OfferContentsResponse,
  type OfferDetails,
  type OfferHotelResponse,
  type PaidExtra,
  type PanelCharges,
  type PanelFlightKind,
  type PanelHotel,
  type RecheckResponse,
  type SearchQuery,
  SearchErrorCode,
} from '@amin/contracts';
import {
  Accordion,
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  Center,
  CloseButton,
  Divider,
  Group,
  Image,
  Loader,
  Modal,
  Paper,
  SimpleGrid,
  Skeleton,
  Spoiler,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  IconBed,
  IconCalendar,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconExternalLink,
  IconMapPin,
  IconPackage,
  IconPhoto,
  IconPlane,
  IconToolsKitchen2,
  IconUsers,
} from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import type { ChosenCustomer } from '../deals/new-deal-dialog.js';
import { FavouriteHeart } from '../favourites/favourite-heart.js';
import { formatDateTime, formatDay, formatDecimal } from '../format.js';
import { SEARCH_LOOK } from '../theme.js';
import { CopyTextButton } from './copy-button.js';
import { HotelMarks, Stars } from './hotel-card.js';
import { OfferLeadButton } from './offer-lead.js';
import { AvailabilityBadge, ratingWord } from './offer-marks.js';
import { TourPhotos } from './tour-photos.js';
import { PickCheckbox } from './picked.js';
import { useOfferSource } from './offer-source.js';
import { priceText, recheckText } from './search-text.js';
import {
  daysText,
  extraName,
  hotelSections,
  hotelTitle,
  includedLines,
  mealLine,
  nightsText,
  partyLine,
  placementLine,
} from './search-words.js';
import {
  useOfferContents,
  useOfferDetails,
  useOfferHotel,
  useRecheckOffer,
  useSetBookingLink,
  useSupplierLink,
} from './use-search.js';

/**
 * What the window of a tour knows of the page it is opened from (stage 10, part 45): the request
 * (the city and country of the departure), the hotel's card (its marks and photos), the required
 * extras the page asked, the kind of the flight (stage 10, part 58); none — opened from a lead or a
 * conversation, the card reads what it needs.
 */
export interface TourContext {
  query?: Pick<SearchQuery, 'departure' | 'country'>;
  hotel?: PanelHotel;
  charges?: PanelCharges | null;
  flightKind?: PanelFlightKind;
  /**
   * «Создать заявку» is offered in the window (stage 10, part 46); `customer` — the customer the
   * page picks a tour for, when it was opened from their card.
   */
  lead?: { customer?: ChosenCustomer };
}

/** A price is checked again before it goes out when its last check is older (the task, 20 and 21). */
export const PRICE_FRESH_MS = 10 * 60_000;

/** A line of the summary of the tour: its icon, what, and its value; nothing when not said. */
function SummaryRow({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <Group gap="sm" align="flex-start" wrap="nowrap">
      <ThemeIcon variant="light" color="blue" size={32} radius="md" aria-hidden>
        {icon}
      </ThemeIcon>
      <Stack gap={0} style={{ minWidth: 0 }}>
        <Text {...SEARCH_LOOK.text.caption}>{label}</Text>
        <Text {...SEARCH_LOOK.text.value} component="div" style={{ overflowWrap: 'anywhere' }}>
          {children}
        </Text>
      </Stack>
    </Group>
  );
}

/** A heading of a block of the window. */
function BlockTitle({ children }: { children: ReactNode }) {
  return (
    <Title order={3} {...SEARCH_LOOK.text.block}>
      {children}
    </Title>
  );
}

/** A line «что / значение» of the block of the supplier: nothing when not said. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <Stack gap={0}>
      <Text {...SEARCH_LOOK.text.caption}>{label}</Text>
      <Text size="sm" component="div" style={{ overflowWrap: 'anywhere' }}>
        {children}
      </Text>
    </Stack>
  );
}

/** A link to a page of the supplier, opened in a new tab without telling it where from. */
function SupplierLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Anchor
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      size="sm"
      style={{ whiteSpace: 'nowrap' }}
    >
      {children}
    </Anchor>
  );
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

/**
 * The nights of the tour, and those in the hotel when they differ, with why (the owner's remark 6:
 * «Ночей: 9, в отеле - 8» without a word of why): a night flight — the hotel from the next day.
 */
function nightsLine(offer: OfferDetails, t: TFunction): string {
  if (offer.hotelNights === null || offer.hotelNights === offer.nights) {
    return nightsText(offer.nights);
  }
  const from =
    offer.hotelCheckIn === null || offer.hotelCheckIn === undefined
      ? ''
      : t('search.window.hotelFrom', { date: formatDay(offer.hotelCheckIn) });
  return t('search.window.nightsDiffer', {
    tour: nightsText(offer.nights),
    hotel: offer.hotelNights,
    from,
  });
}

/** The days of the tour: there and back, or only there when the supplier did not say. */
const tourDays = (offer: OfferDetails): string =>
  offer.checkOut === null
    ? formatDay(offer.checkIn)
    : `${daysText(offer.checkIn, offer.checkOut)} ${offer.checkOut.slice(0, 4)}`;

/** An end of a flight in short: «Алматы (ALA)», the terminal. */
function pointShort(point: FlightLeg['departure'], t: TFunction): string {
  const place = [point.town ?? point.airport, point.code === null ? null : `(${point.code})`]
    .filter((part) => part !== null)
    .join(' ');
  return point.terminal === null
    ? place
    : `${place}, ${t('search.card.contents.terminal', { terminal: point.terminal })}`;
}

/**
 * A flight on one line, as the sample of the owner (stage 10, part 58, remarks 8 and 10): the times
 * and the date, the way, the airline and its number, the kind of the flight, the baggage, the seats
 * as a word on a mark; what the supplier did not say is left out.
 */
function FlightRow({ leg, kind }: { leg: FlightLeg; kind?: PanelFlightKind }) {
  const { t } = useTranslation();
  const later =
    leg.arrivalDayShift > 0
      ? ` ${t('search.card.contents.nextDay', { days: leg.arrivalDayShift })}`
      : '';
  const times = [
    leg.departure.time,
    leg.arrival.time === null ? null : `${leg.arrival.time}${later}`,
  ]
    .filter((part) => part !== null)
    .join(' → ');
  const baggage = [
    leg.baggageKg === null ? null : t('search.card.contents.baggage', { kg: leg.baggageKg }),
    leg.handBaggageKg === null
      ? null
      : t('search.card.contents.handBaggage', { kg: leg.handBaggageKg }),
  ].filter((part) => part !== null);
  return (
    <Group gap="xs" wrap="wrap" align="baseline" style={{ rowGap: 2 }}>
      {times !== '' && (
        <Text fw={700} size="md" style={{ whiteSpace: 'nowrap' }}>
          {times}
        </Text>
      )}
      {leg.date !== null && (
        <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
          {formatDay(leg.date)}
        </Text>
      )}
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {`${pointShort(leg.departure, t)} → ${pointShort(leg.arrival, t)}`}
      </Text>
      <Text size="sm" c="dimmed">
        {[leg.airline, leg.number, leg.aircraft].filter((part) => part !== null).join(' · ')}
      </Text>
      {kind !== undefined && (
        <Badge size="sm" variant="light" color={kind === 'charter' ? 'blue' : 'grape'}>
          {t(`search.window.kind.${kind}`)}
        </Badge>
      )}
      {baggage.length > 0 && (
        <Text size="sm" c="dimmed">
          {baggage.join(', ')}
        </Text>
      )}
      <AvailabilityBadge value={leg.seats} label={t('search.window.seats')} />
    </Group>
  );
}

/**
 * The flights of a side: one row; when the supplier tells no one flight — the flights it may be,
 * under «Возможные рейсы туда (точный подтвердит туроператор)»; none — «уточнит менеджер».
 */
function FlightSide({
  side,
  legs,
  options,
}: {
  side: 'there' | 'back';
  legs: FlightLeg[] | null;
  options: FlightLeg[] | undefined;
}) {
  const { t } = useTranslation();
  const several = legs === null && options !== undefined && options.length > 0;
  const shown = legs ?? options ?? null;
  return (
    <Stack gap={4}>
      <Text {...SEARCH_LOOK.text.caption}>
        {several ? t(`search.window.options.${side}`) : t(`search.window.side.${side}`)}
      </Text>
      {shown === null || shown.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('search.window.flightManager')}
        </Text>
      ) : (
        shown.map((leg, index) => <FlightRow key={index} leg={leg} />)
      )}
    </Stack>
  );
}

/** «Рейсы»: there and back, from what the supplier said of the offer (stage 9, part 5). */
function FlightsBlock({
  contents,
  kind,
}: {
  contents: { data: OfferContentsResponse | undefined; isError: boolean };
  kind: PanelFlightKind | undefined;
}) {
  const { t } = useTranslation();
  const data = contents.data;
  return (
    <Stack gap="xs" component="section" aria-label={t('search.window.flights')}>
      <Group gap="xs">
        <BlockTitle>{t('search.window.flights')}</BlockTitle>
        {kind !== undefined && (
          <Badge variant="light" color={kind === 'charter' ? 'blue' : 'grape'}>
            {t(`search.window.kind.${kind}`)}
          </Badge>
        )}
      </Group>
      {data === undefined ? (
        contents.isError ? (
          <Text size="sm" c="dimmed">
            {t('search.card.contents.failed')}
          </Text>
        ) : (
          <Stack gap={6} aria-label={t('search.card.contents.loading')}>
            <Skeleton h={18} w="80%" />
            <Skeleton h={18} w="70%" />
          </Stack>
        )
      ) : data.status !== 'found' ? (
        <Text size="sm" c="dimmed">
          {t('search.window.flightManager')}
        </Text>
      ) : (
        <Stack gap="sm">
          <FlightSide side="there" legs={data.there} options={data.thereOptions} />
          <Divider />
          <FlightSide side="back" legs={data.back} options={data.backOptions} />
        </Stack>
      )}
    </Stack>
  );
}

/**
 * «Что входит» by kinds (the owner's remark 9): a flight, the hotel, the meal of the offer, a
 * transfer (group or individual), an insurance, the rest; the days of a line only when they differ
 * from the tour's. Until the supplier says — the package of the owner's rule (`packageItems`).
 */
function IncludedList({
  offer,
  contents,
}: {
  offer: OfferDetails;
  contents: OfferContentsResponse | undefined;
}) {
  const { t } = useTranslation();
  const items = contents?.status === 'found' ? contents.items : null;
  if (items === null || items.length === 0) {
    const fallback = offer.packageItems ?? [];
    return fallback.length === 0 ? null : <Text size="sm">{fallback.join(' · ')}</Text>;
  }
  const lines = includedLines(items, { from: offer.checkIn, to: offer.checkOut });
  const words = lines.map((line) => {
    const base =
      line.kind === 'transfer' && line.note !== null
        ? t(`search.window.included.transfer_${line.note}`)
        : line.kind === 'other'
          ? line.name
          : t(`search.window.included.${line.kind}`);
    const days = line.dates === null ? '' : ` (${daysText(line.dates.from, line.dates.to)})`;
    const stopped = line.stopped ? `, ${t('search.card.contents.stopped')}` : '';
    return `${base}${days}${stopped}`;
  });
  if (!lines.some((line) => line.kind === 'hotel'))
    words.unshift(t('search.window.included.hotel'));
  words.splice(
    words.findIndex((_, at) => lines[at]?.kind !== 'flight' && lines[at]?.kind !== 'hotel') < 0
      ? words.length
      : Math.max(
          0,
          lines.findIndex((line) => line.kind !== 'flight' && line.kind !== 'hotel'),
        ),
    0,
    t('search.window.included.meal', { meal: mealLine(offer.meal) }),
  );
  return (
    <Group gap={6} wrap="wrap">
      {words.map((word, index) => (
        <Badge
          key={`${index}-${word}`}
          variant="light"
          color="teal"
          leftSection={<IconCheck size={12} aria-hidden />}
          style={{ whiteSpace: 'normal', height: 'auto', paddingBlock: 2 }}
        >
          {word}
        </Badge>
      ))}
    </Group>
  );
}

/** A paid extra in short (the owner's remark 11): its name and price, the som price, «обязательная». */
function ExtraLine({ extra }: { extra: PaidExtra }) {
  const { t } = useTranslation();
  return (
    <Group justify="space-between" wrap="nowrap" gap="sm" align="baseline">
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {extraName(extra)}
        {extra.required && (
          <Badge ml={6} size="xs" color="orange" variant="light">
            {t('search.card.contents.required')}
          </Badge>
        )}
      </Text>
      <Text size="sm" fw={600} style={{ whiteSpace: 'nowrap' }}>
        {priceText(extra.price, extra.currency)}
        {extra.priceKgs !== null && (
          <Text span size="xs" c="dimmed" fw={400}>
            {` ${t('search.card.contents.extraKgs', { value: formatDecimal(extra.priceKgs, 0) })}`}
          </Text>
        )}
      </Text>
    </Group>
  );
}

/**
 * «Сведения поставщика» (the owner's remark 13): the words of the supplier for a manager — the
 * supplier, the full name of the tour, the program, the special offer, its notes, the cancellation,
 * the receiving party, the booking, its own lines of the package with their pages, the links of
 * the hotel at the supplier and at Booking.com; folded.
 */
function SupplierBlock({
  offer,
  contents,
  hotel,
}: {
  offer: OfferDetails;
  contents: OfferContentsResponse | undefined;
  hotel: OfferHotelResponse | undefined;
}) {
  const { t } = useTranslation();
  const notes = [
    offer.roomNote === null ? null : t('search.card.roomNote', { text: offer.roomNote }),
    offer.mealNote === null ? null : t('search.card.mealNote', { text: offer.mealNote }),
    offer.specialOfferNote === null
      ? null
      : t('search.card.specialOfferNote', { text: offer.specialOfferNote }),
    offer.note === null ? null : t('search.card.note', { text: offer.note }),
  ].filter((note) => note !== null);
  const items = contents?.status === 'found' ? contents.items : null;
  return (
    <Box component="section" aria-label={t('search.window.supplierBlock')}>
      <Accordion variant="contained" radius="md" chevronPosition="right">
        <Accordion.Item value="supplier">
          <Accordion.Control>
            <Text fw={600} size="sm">
              {t('search.window.supplierBlock')}
            </Text>
            <Text size="xs" c="dimmed">
              {t('search.window.supplierBlockHint', { supplier: offer.supplierName })}
            </Text>
          </Accordion.Control>
          <Accordion.Panel>
            <Stack gap="sm">
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <Fact label={t('search.card.supplier')}>{offer.supplierName}</Fact>
                <Fact label={t('search.card.tour')}>{offer.tour}</Fact>
                <Fact label={t('search.card.program')}>{offer.programType}</Fact>
                <Fact label={t('search.card.room')}>{offer.room}</Fact>
                <Fact label={t('search.card.placement')}>{offer.placement}</Fact>
                <Fact label={t('search.card.meal')}>{offer.meal}</Fact>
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
                <Fact label={t('search.card.receivingParty')}>{offer.receivingParty}</Fact>
                <Fact label={t('search.card.bookable')}>
                  {offer.bookable === null
                    ? null
                    : t(offer.bookable ? 'search.card.bookableYes' : 'search.card.bookableNo')}
                </Fact>
                <Fact label={t('search.card.flight')}>{offer.flight}</Fact>
                {offer.departureTimes !== undefined && offer.departureTimes.length > 0 && (
                  <Fact label={t('search.card.departureTimes')}>
                    {offer.departureTimes.join(', ')}
                  </Fact>
                )}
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
                <Fact label={t('search.card.notes')}>
                  <Stack gap={2}>
                    {notes.map((note) => (
                      <Text key={note} size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                        {note}
                      </Text>
                    ))}
                  </Stack>
                </Fact>
              )}
              {items !== null && items.length > 0 && (
                <Fact label={t('search.card.contents.items')}>
                  <Stack gap={2}>
                    {items.map((item, index) => (
                      <Text key={index} size="sm" style={{ overflowWrap: 'anywhere' }}>
                        {`${t(`search.card.contents.kind.${item.kind}`)}: ${item.name}`}
                        {item.dateFrom !== null && ` (${daysText(item.dateFrom, item.dateTo)})`}
                        {item.stopped && `, ${t('search.card.contents.stopped')}`}
                        {item.url !== null && (
                          <>
                            {' '}
                            <SupplierLink href={item.url}>
                              {t('search.card.contents.page')}
                            </SupplierLink>
                          </>
                        )}
                      </Text>
                    ))}
                  </Stack>
                </Fact>
              )}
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
              {hotel !== undefined && <HotelLinksBlock offerId={offer.id} links={hotel.links} />}
              {hotel?.fetchedAt !== null && hotel?.fetchedAt !== undefined && (
                <Text size="xs" c="dimmed">
                  {t(
                    hotel.source === 'page'
                      ? 'search.card.hotelInfo.fetchedAtPage'
                      : 'search.card.hotelInfo.fetchedAt',
                    { date: formatDateTime(hotel.fetchedAt) },
                  )}
                </Text>
              )}
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </Box>
  );
}

/**
 * The links of the hotel for the customer (stage 6, part 5c; part 5h): what the AI sends
 * (Booking.com, else the page at Kompas), the tour at Kompas with the search filled in, and a
 * manager's link at Booking.com — set or cleared here, shown to the customers at once.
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
      <Text {...SEARCH_LOOK.text.caption}>{t('search.card.hotelInfo.links.title')}</Text>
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
      {links.pageRejected !== null && (
        <Text size="sm" c="orange">
          {t('search.card.hotelInfo.links.pageRejected', { name: links.pageRejected })}
        </Text>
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
          style={{ flex: 1, minWidth: 220 }}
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

/** The search of the hotel at Booking.com, in a new tab (the task, point 18: «Найти на Booking»). */
const bookingSearch = (name: string): string =>
  `https://www.booking.com/searchresults.ru.html?ss=${encodeURIComponent(name)}`;

/**
 * The tab «Отель» (the sample of the owner, 6 and 7): the description, the rating with the number
 * of the reviews, a few photos that open «Фото», what is known of the hotel as a table «раздел —
 * пункты» with ticks, the types of rooms, the notes. Nothing known — one line «сведений об отеле
 * пока нет» with «Запросить» and «Найти на Booking» (the owner's remark 15).
 */
function HotelTab({
  offer,
  context,
  hotel,
  photos,
  onPhotos,
}: {
  offer: OfferDetails;
  context: TourContext;
  hotel: ReturnType<typeof useOfferHotel>;
  photos: readonly { url: string; label: string }[];
  onPhotos: () => void;
}) {
  const { t } = useTranslation();
  const info = hotel.data;
  const known =
    info !== undefined &&
    info.status === 'found' &&
    (info.description !== null || info.amenities.length > 0 || info.photos.length > 0);
  const rating = context.hotel?.rating ?? null;
  const description = info?.description ?? context.hotel?.description ?? null;
  const sections = info === undefined ? [] : hotelSections(info.amenities);
  return (
    <Stack gap="md">
      {rating !== null && (
        <Group gap="xs">
          <Badge size="lg" color={rating >= 8 ? 'green' : rating >= 7 ? 'yellow' : 'gray'}>
            {rating.toFixed(1)}
          </Badge>
          <Text fw={600}>{ratingWord(rating, t)}</Text>
          {context.hotel?.reviews !== null && context.hotel?.reviews !== undefined && (
            <Text size="sm" c="dimmed">
              {t('search.window.reviews', { count: context.hotel.reviews })}
            </Text>
          )}
        </Group>
      )}
      {info === undefined && !hotel.isError && (
        <Stack gap={6} aria-label={t('search.card.hotelInfo.loading')}>
          <Skeleton h={14} />
          <Skeleton h={14} w="90%" />
          <Skeleton h={14} w="60%" />
        </Stack>
      )}
      {(hotel.isError || (info !== undefined && !known && description === null)) && (
        <Paper withBorder p="sm" bg="var(--mantine-color-gray-0)">
          <Group justify="space-between" gap="xs">
            <Text size="sm" c="dimmed">
              {t('search.window.hotelNone')}
            </Text>
            <Group gap="xs">
              <Button
                size="compact-sm"
                variant="light"
                loading={hotel.isFetching}
                onClick={() => void hotel.refetch()}
              >
                {t('search.window.hotelAsk')}
              </Button>
              <Button
                size="compact-sm"
                variant="default"
                component="a"
                href={bookingSearch(`${offer.hotel} ${offer.resort}`)}
                target="_blank"
                rel="noopener noreferrer"
                rightSection={<IconExternalLink size={14} aria-hidden />}
              >
                {t('search.window.findBooking')}
              </Button>
            </Group>
          </Group>
        </Paper>
      )}
      {description !== null && (
        <Spoiler
          maxHeight={SEARCH_LOOK.descriptionHeight}
          showLabel={t('search.card.hotelInfo.more')}
          hideLabel={t('search.card.hotelInfo.less')}
        >
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {description}
          </Text>
        </Spoiler>
      )}
      {photos.length > 0 && (
        <SimpleGrid cols={{ base: 3, sm: 4 }} spacing={6}>
          {photos.slice(0, 4).map((photo, index) => (
            <UnstyledButton key={photo.url} onClick={onPhotos} aria-label={photo.label}>
              <Box pos="relative">
                <Image
                  src={photo.url}
                  alt=""
                  h={SEARCH_LOOK.thumbHeight + 16}
                  radius="sm"
                  fit="cover"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
                {index === 3 && photos.length > 4 && (
                  <Center
                    pos="absolute"
                    inset={0}
                    c="white"
                    fw={700}
                    style={{
                      background: 'rgba(0,0,0,0.45)',
                      borderRadius: 'var(--mantine-radius-sm)',
                    }}
                  >
                    {`+${photos.length - 4}`}
                  </Center>
                )}
              </Box>
            </UnstyledButton>
          ))}
        </SimpleGrid>
      )}
      {info !== undefined &&
        (info.address !== null || info.location !== null || info.transfer !== null) && (
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <Fact label={t('search.card.hotelInfo.address')}>{info.address}</Fact>
            <Fact label={t('search.card.hotelInfo.location')}>{info.location}</Fact>
            <Fact label={t('search.card.hotelInfo.transfer')}>{info.transfer}</Fact>
          </SimpleGrid>
        )}
      {(sections.length > 0 || (info?.rooms.length ?? 0) > 0 || info?.notes) && (
        <Table
          withRowBorders
          verticalSpacing="sm"
          highlightOnHover={false}
          aria-label={t('search.window.hotelTable')}
          layout="fixed"
        >
          <Table.Tbody>
            {sections.map(({ section, points }) => (
              <Table.Tr key={section}>
                <Table.Th w={{ base: 110, sm: 170 }} style={{ verticalAlign: 'top' }}>
                  <Text size="sm" fw={600}>
                    {t(`search.window.section.${section}`)}
                  </Text>
                </Table.Th>
                <Table.Td>
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={4} verticalSpacing={2}>
                    {points.map((point) => (
                      <Group key={point} gap={6} wrap="nowrap" align="flex-start">
                        <IconCheck
                          size={14}
                          color="var(--mantine-color-teal-6)"
                          style={{ marginTop: 3, flexShrink: 0 }}
                          aria-hidden
                        />
                        <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                          {point}
                        </Text>
                      </Group>
                    ))}
                  </SimpleGrid>
                </Table.Td>
              </Table.Tr>
            ))}
            {info !== undefined && info.rooms.length > 0 && (
              <Table.Tr>
                <Table.Th style={{ verticalAlign: 'top' }}>
                  <Text size="sm" fw={600}>
                    {t('search.window.section.rooms')}
                  </Text>
                </Table.Th>
                <Table.Td>
                  <Stack gap={4}>
                    {info.rooms.map((room) => (
                      <Text key={room.name} size="sm" style={{ overflowWrap: 'anywhere' }}>
                        <Text span fw={600}>
                          {room.name}
                        </Text>
                        {room.text === null ? '' : ` — ${room.text}`}
                        {room.inRoom.length > 0 &&
                          ` ${t('search.card.hotelInfo.roomInRoom', { items: room.inRoom.join(', ') })}`}
                      </Text>
                    ))}
                  </Stack>
                </Table.Td>
              </Table.Tr>
            )}
            {info?.notes !== null && info?.notes !== undefined && (
              <Table.Tr>
                <Table.Th style={{ verticalAlign: 'top' }}>
                  <Text size="sm" fw={600}>
                    {t('search.window.section.notes')}
                  </Text>
                </Table.Th>
                <Table.Td>
                  <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                    {info.notes}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}

/**
 * The required extras of a tour and its total (stage 10, part 41 on the page): those the page asked
 * (`charges`), else the required ones of the supplier's extras of the tour (one room: the offer's
 * own) in its currency; the others — told apart, not added. Undefined — not known yet.
 */
export function tourTotal(
  offer: Pick<OfferDetails, 'price' | 'currency' | 'kgsRate'>,
  charges: PanelCharges | null | undefined,
  extras: readonly PaidExtra[] | null | undefined,
):
  | {
      total: number;
      kgs: number | null;
      required: { name: string; amount: number; currency: string }[];
      other: { name: string; amount: number; currency: string }[];
      status: 'found' | 'none' | 'unknown';
    }
  | undefined {
  const currency = offer.currency.toUpperCase();
  if (charges !== null && charges !== undefined && charges.currency === currency) {
    return {
      total: charges.total,
      kgs: offer.kgsRate === null ? null : Math.round(charges.total * offer.kgsRate),
      required: charges.required,
      other: charges.otherCurrency,
      status: charges.status,
    };
  }
  if (extras === undefined) return undefined;
  if (extras === null) {
    return { total: offer.price, kgs: null, required: [], other: [], status: 'unknown' };
  }
  const required = extras.filter((extra) => extra.required);
  const own = required.filter((extra) => extra.currency.toUpperCase() === currency);
  const total =
    Math.round((offer.price + own.reduce((sum, extra) => sum + extra.price, 0)) * 100) / 100;
  const charge = (extra: PaidExtra) => ({
    name: extraName(extra),
    amount: extra.price,
    currency: extra.currency,
  });
  return {
    total,
    kgs: offer.kgsRate === null ? null : Math.round(total * offer.kgsRate),
    required: own.map(charge),
    other: required.filter((extra) => !own.includes(extra)).map(charge),
    status: required.length > 0 ? 'found' : 'none',
  };
}

/**
 * Checks the price again before it goes out when its last check is older than PRICE_FRESH_MS (the
 * task, points 20 and 21): the manager sees the new price before the supplier's page or the text.
 */
function useFreshPrice(offer: OfferDetails, recheck: ReturnType<typeof useRecheckOffer>) {
  return async (): Promise<void> => {
    const last = recheck.data?.checkedAt ?? offer.foundAt;
    if (Date.now() - Date.parse(last) <= PRICE_FRESH_MS) return;
    await recheck.mutateAsync(offer.id).catch(() => undefined);
  };
}

/**
 * «Перейти к поставщику» (the owner, 2026-12-07): the page of the search of the supplier's account
 * with the variant filled in, in a new tab; what the page does not take — «выберите на странице:
 * номер, питание»; no address — the button off with why.
 */
function SupplierButton({ offer, before }: { offer: OfferDetails; before: () => Promise<void> }) {
  const { t } = useTranslation();
  const link = useSupplierLink(offer.id);
  const url = link.data?.url ?? null;
  const why =
    link.data === undefined
      ? link.isError
        ? t('search.supplier.failed')
        : null
      : link.data.missing === null
        ? null
        : t(`search.supplier.missing.${link.data.missing}`, { supplier: offer.supplierName });
  const onClick = () => {
    if (url === null) return;
    // The tab is opened within the click (a browser blocks one opened later), then led to the page.
    const tab = globalThis.open('about:blank', '_blank');
    if (tab === null) return;
    tab.opener = null;
    void before().then(() => {
      tab.location.href = url;
    });
  };
  return (
    <Stack gap={2}>
      <Button
        variant="light"
        fullWidth
        rightSection={<IconExternalLink size={16} aria-hidden />}
        disabled={url === null}
        loading={link.isPending}
        onClick={onClick}
      >
        {t('search.supplier.open', { supplier: offer.supplierName })}
      </Button>
      {why !== null ? (
        <Text size="xs" c="dimmed">
          {why}
        </Text>
      ) : (
        link.data !== undefined && (
          <Text size="xs" c="dimmed">
            {t('search.supplier.choose', {
              room: link.data.choose.room,
              meal: link.data.choose.meal,
            })}
          </Text>
        )
      )}
    </Stack>
  );
}

/** The price of a lead of the tour: the total, or the tour's own price with why. */
function leadPrice(
  offer: OfferDetails,
  total: ReturnType<typeof tourTotal>,
  t: TFunction,
): { amount: number; caveat: string | null } | undefined {
  if (total === undefined) return undefined;
  const list = (items: { name: string; amount: number; currency: string }[]) =>
    items.map((item) => `${item.name} — ${priceText(item.amount, item.currency)}`).join('; ');
  return {
    amount: total.status === 'unknown' ? offer.price : total.total,
    caveat:
      total.status === 'unknown'
        ? t('search.lead.extrasUnknown')
        : total.other.length > 0
          ? t('search.window.otherCurrency', { items: list(total.other) })
          : null,
  };
}

/** What the price of the tour is: the total once (the owner's remark 12) and what is in it. */
function useTourPrice(offer: OfferDetails, charges: PanelCharges | null | undefined) {
  const contents = useOfferContents(offer.id);
  const extras =
    contents.data === undefined
      ? contents.isError
        ? null
        : undefined
      : contents.data.status === 'found'
        ? contents.data.extras
        : null;
  return tourTotal(offer, charges, extras);
}

/**
 * The price of the tour in its column (the sample of the owner, 4; the owner's remarks 12 and 14):
 * the sum once — with the required extras when there are —, in som under it, «доплат нет» or what
 * the extras are, the places of the hotel and the flights as marks beside it; «Создать заявку»,
 * «Перейти к поставщику», «Скопировать шаблон», «В подборку», «Перепроверить цену» — seen without
 * scrolling; a place for one more button under them (the favourites of the task 8).
 */
function PriceBlock({
  offer,
  charges,
  lead,
  favourite,
  booking,
}: {
  offer: OfferDetails;
  charges?: PanelCharges | null;
  lead?: TourContext['lead'];
  favourite: FavouriteTourContext;
  /** The page of the hotel at Booking.com (`GET /api/offers/:id/hotel`); null — none known. */
  booking: string | null;
}) {
  const { t } = useTranslation();
  // A saved tour (stage 10, part 63): no «в подборку», no heart; the lead after a recheck only.
  const saved = useOfferSource().id !== null;
  const recheck = useRecheckOffer();
  const total = useTourPrice(offer, charges);
  const fresh = useFreshPrice(offer, recheck);
  const found = recheck.data === undefined ? undefined : recheckText(recheck.data, t);
  const list = (items: { name: string; amount: number; currency: string }[]) =>
    items.map((item) => `${item.name} — ${priceText(item.amount, item.currency)}`).join('; ');
  const sum = total === undefined || total.status === 'unknown' ? offer.price : total.total;
  const kgs =
    total !== undefined && total.status !== 'unknown'
      ? total.kgs
      : offer.priceKgs === null
        ? null
        : Math.round(offer.priceKgs);
  const name = `${offer.room}, ${formatDay(offer.checkIn)}, ${priceText(sum, offer.currency)}`;
  return (
    <Paper
      withBorder
      p="md"
      component="section"
      aria-label={t('search.card.price')}
      style={{ background: SEARCH_LOOK.color.priceSurface }}
    >
      <Stack gap="sm">
        <Stack gap={0}>
          <Text {...SEARCH_LOOK.text.caption}>
            {t('search.window.priceFor', {
              party: partyLine(offer.adults, offer.childrenAges),
              nights: nightsText(offer.nights),
            })}
          </Text>
          <Text {...SEARCH_LOOK.text.price} data-price>
            {priceText(sum, offer.currency)}
          </Text>
          <Text size="sm" c="dimmed">
            {kgs === null || offer.kgsRate === null
              ? t('search.card.noKgs')
              : t('search.card.priceKgs', {
                  value: formatDecimal(kgs, 0),
                  rate: formatDecimal(offer.kgsRate, 4),
                })}
          </Text>
          <Text
            size="sm"
            c={
              total?.status === 'found' && total.required.length > 0
                ? SEARCH_LOOK.color.mark
                : 'dimmed'
            }
          >
            {total === undefined
              ? t('search.window.extrasLoading')
              : total.status === 'unknown'
                ? t('search.window.extrasUnknown')
                : total.required.length === 0
                  ? t('search.window.extrasNone')
                  : t('search.window.extrasIn', {
                      tour: priceText(offer.price, offer.currency),
                      items: list(total.required),
                    })}
          </Text>
          {total !== undefined && total.other.length > 0 && (
            <Text size="sm" c={SEARCH_LOOK.color.warning}>
              {t('search.window.otherCurrency', { items: list(total.other) })}
            </Text>
          )}
        </Stack>
        <Group gap={6} wrap="wrap" aria-label={t('search.card.places')}>
          <AvailabilityBadge
            value={offer.hotelAvailability}
            label={t('search.window.placesHotel')}
          />
          <AvailabilityBadge value={offer.flightThere} label={t('search.window.placesThere')} />
          <AvailabilityBadge value={offer.flightBack} label={t('search.window.placesBack')} />
        </Group>
        <Stack gap="xs">
          {lead !== undefined && !saved && (
            <OfferLeadButton
              offer={offer}
              customer={lead.customer}
              size="sm"
              fullWidth
              price={leadPrice(offer, total, t)}
            />
          )}
          {lead !== undefined && saved && (
            <SavedTourLead offer={offer} recheck={recheck.data} lead={lead} total={total} />
          )}
          <SupplierButton offer={offer} before={fresh} />
          {/* Right under the supplier (stage 10, part 91 — the owner, 2026-12-10: «ссылка кнопка на
              букинг должна стоять выше (под ссылкой) Под Перейти к поставщику»); the links of
              «Сведения поставщика» stay. */}
          {booking !== null && (
            <Button
              component="a"
              href={booking}
              target="_blank"
              rel="noopener noreferrer"
              variant="light"
              fullWidth
              rightSection={<IconExternalLink size={16} aria-hidden />}
            >
              {t('search.window.openBooking')}
            </Button>
          )}
          <CopyTextButton offerIds={[offer.id]} before={fresh} label={t('search.copy.one')} />
          {/* The block of the hotel alone, without the head (stage 10, part 73). */}
          <CopyTextButton
            offerIds={[offer.id]}
            before={fresh}
            label={t('search.copy.hotelOne')}
            hotelsOnly
          />
          {!saved && <PickCheckbox offerId={offer.id} name={name} />}
          {/* «Избранное» of the task 8 (stage 10, part 63): the heart of the variant. */}
          {!saved && (
            <Box data-slot="offer-extra-actions">
              <FavouriteHeart offerId={offer.id} context={favourite} />
            </Box>
          )}
          <Group gap="xs" wrap="wrap">
            <Button
              size="compact-sm"
              variant="subtle"
              loading={recheck.isPending}
              onClick={() => recheck.mutate(offer.id)}
            >
              {t('search.recheck.open')}
            </Button>
            {found && (
              <Text size="sm" c={found.color} role="status">
                {found.text}
              </Text>
            )}
            {recheck.error && (
              <Text size="sm" c="red" role="alert">
                {isApiRequestError(recheck.error, SearchErrorCode.offerNotFound)
                  ? t('search.errors.offerNotFound')
                  : errorMessage(recheck.error, t)}
              </Text>
            )}
          </Group>
          <Text size="xs" c="dimmed">
            {t('search.card.foundAt', { date: formatDateTime(offer.foundAt) })}
          </Text>
        </Stack>
      </Stack>
    </Paper>
  );
}

/**
 * «Создать заявку» of a saved tour (the task 8, point 5): only after the price was checked again and
 * the tour is there — by the new price when it changed.
 */
function SavedTourLead({
  offer,
  recheck,
  lead,
  total,
}: {
  offer: OfferDetails;
  recheck: RecheckResponse | undefined;
  lead: NonNullable<TourContext['lead']>;
  total: ReturnType<typeof tourTotal>;
}) {
  const { t } = useTranslation();
  if (
    recheck === undefined ||
    recheck.status === 'unavailable' ||
    recheck.status === 'unconfirmed'
  ) {
    return (
      <Text size="xs" c="dimmed">
        {t('favourites.window.leadAfterRecheck')}
      </Text>
    );
  }
  const changed = recheck.status === 'changed' && recheck.newPrice !== null;
  const now: OfferDetails = changed
    ? { ...offer, price: recheck.newPrice!, currency: recheck.newCurrency ?? offer.currency }
    : offer;
  const price = changed
    ? { amount: recheck.newPrice!, caveat: t('favourites.window.leadNewPrice') }
    : leadPrice(offer, total, t);
  return <OfferLeadButton offer={now} customer={lead.customer} size="sm" fullWidth price={price} />;
}

/** The bar of a phone at the bottom of the window: the price and «Создать заявку» (the task, 8). */
function PhoneBar({ offer, context }: { offer: OfferDetails; context: TourContext }) {
  const { t } = useTranslation();
  const saved = useOfferSource().id !== null;
  const total = useTourPrice(offer, context.charges);
  const sum = total === undefined || total.status === 'unknown' ? offer.price : total.total;
  return (
    <Paper
      withBorder
      p="sm"
      pos="sticky"
      bottom={0}
      style={{ zIndex: 2, boxShadow: 'var(--mantine-shadow-md)' }}
      data-phone-bar
    >
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <Stack gap={0} style={{ minWidth: 0 }}>
          <Text fw={800} size="lg" style={{ whiteSpace: 'nowrap' }}>
            {priceText(sum, offer.currency)}
          </Text>
          <Text size="xs" c="dimmed">
            {total?.status === 'found' && total.required.length > 0
              ? t('search.window.withExtras')
              : t('search.window.forAll')}
          </Text>
        </Stack>
        {context.lead !== undefined && !saved && (
          <OfferLeadButton
            offer={offer}
            customer={context.lead.customer}
            size="sm"
            price={leadPrice(offer, total, t)}
          />
        )}
      </Group>
    </Paper>
  );
}

/**
 * The window of a tour (stage 4, part 7; rebuilt in stage 10, part 45; in part 58 — the sample of
 * the owner, tourvisor.ru): the head — the stars, the name large, one line of the place; the tabs
 * «Тур» (the summary in two columns with icons, the flights a row each, the paid extras, the words
 * of the supplier folded), «Отель» (the description, the rating, what is known as a table), «Фото»
 * (the big photo with its counter and the small ones); the price in its column on the right, kept
 * in sight as the window scrolls; on a phone — the price under the head and a bar at the bottom.
 */
export function OfferCard({ offer, context = {} }: { offer: OfferDetails; context?: TourContext }) {
  const { t } = useTranslation();
  const wide = useMediaQuery(SEARCH_LOOK.wideWindow) ?? true;
  const [tab, setTab] = useState<string | null>('tour');
  const contents = useOfferContents(offer.id);
  const hotel = useOfferHotel(offer.id);
  const query = context.query;
  const info = hotel.data;
  const photos = (
    info !== undefined && info.photos.length > 0
      ? info.photos.map((photo, index) => ({
          url: photo.url,
          label:
            photo.note === null
              ? t('search.card.hotelInfo.photo', { number: index + 1 })
              : t('search.card.hotelInfo.photoNote', { number: index + 1, note: photo.note }),
          // The kind of a photo kept, of the room of the tour or not (stage 10, part 72).
          ...(photo.kind === undefined ? {} : { kind: photo.kind }),
          ...(photo.tourRoom === true ? { tourRoom: true } : {}),
          // Its type of room of Booking.com (stage 10, part 82).
          ...(photo.room === undefined ? {} : { room: photo.room }),
        }))
      : (context.hotel?.photos ?? []).map((url, index) => ({
          url,
          label: t('search.card.hotelInfo.photo', { number: index + 1 }),
        }))
  ).filter((photo, index, all) => all.findIndex((one) => one.url === photo.url) === index);
  const stars = context.hotel?.stars ?? offer.stars;
  const beach = context.hotel?.beachLine ?? null;
  const place = [
    query?.country,
    offer.resort,
    beach === null ? null : t('search.panel.beachLine', { line: beach }),
  ]
    .filter((part) => part !== null && part !== undefined && part !== '')
    .join(', ');
  const extras = contents.data?.status === 'found' ? contents.data.extras : null;
  const kind = context.flightKind;
  const airline = [...(contents.data?.there ?? []), ...(contents.data?.thereOptions ?? [])].find(
    (leg) => leg.airline !== null,
  )?.airline;
  const flightWords = [airline, kind === undefined ? null : t(`search.window.kind.${kind}`)]
    .filter((part) => part !== null && part !== undefined)
    .join(', ');

  const head = (
    <Group gap="md" align="flex-start" wrap="nowrap">
      {photos.length > 0 && (
        <UnstyledButton
          onClick={() => setTab('photos')}
          aria-label={t('search.window.openPhotos', { count: photos.length })}
          visibleFrom="xs"
          style={{ flexShrink: 0 }}
        >
          <Image
            src={photos[0]!.url}
            alt=""
            w={SEARCH_LOOK.headPhoto.w}
            h={SEARCH_LOOK.headPhoto.h}
            radius="md"
            fit="cover"
            referrerPolicy="no-referrer"
          />
        </UnstyledButton>
      )}
      <Stack gap={4} style={{ minWidth: 0 }}>
        <Group gap={6}>
          <Stars count={stars} />
          {stars === null && offer.category !== null && (
            <Text size="sm" c="dimmed">
              {offer.category}
            </Text>
          )}
        </Group>
        <Title order={2} {...SEARCH_LOOK.text.hotel} style={{ overflowWrap: 'anywhere' }}>
          {hotelTitle(offer.hotel)}
        </Title>
        <Group gap={6} wrap="wrap">
          <IconMapPin size={16} color="var(--mantine-color-dimmed)" aria-hidden />
          <Text size="sm" c="dimmed">
            {place}
          </Text>
        </Group>
        {context.hotel !== undefined && <HotelMarks hotel={context.hotel} />}
      </Stack>
    </Group>
  );

  const summary = (
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md" verticalSpacing="sm">
      <SummaryRow icon={<IconMapPin size={18} />} label={t('search.window.direction')}>
        {query === undefined ? offer.resort : `${query.country}, ${offer.resort}`}
      </SummaryRow>
      <SummaryRow icon={<IconPlane size={18} />} label={t('search.window.departureCity')}>
        {query?.departure ?? null}
      </SummaryRow>
      <SummaryRow icon={<IconCalendar size={18} />} label={t('search.window.dates')}>
        {tourDays(offer)}
      </SummaryRow>
      <SummaryRow icon={<IconCalendar size={18} />} label={t('search.window.nights')}>
        {nightsLine(offer, t)}
      </SummaryRow>
      <SummaryRow icon={<IconToolsKitchen2 size={18} />} label={t('search.card.meal')}>
        {mealLine(offer.meal)}
      </SummaryRow>
      <SummaryRow icon={<IconBed size={18} />} label={t('search.window.room')}>
        {offer.placement === null
          ? offer.room
          : `${offer.room} · ${placementLine(offer.placement)}`}
      </SummaryRow>
      <SummaryRow icon={<IconUsers size={18} />} label={t('search.card.party')}>
        {partyLine(offer.adults, offer.childrenAges)}
      </SummaryRow>
      <SummaryRow icon={<IconPlane size={18} />} label={t('search.window.flight')}>
        {flightWords === '' ? null : flightWords}
      </SummaryRow>
    </SimpleGrid>
  );

  const tourTab = (
    <Stack gap="lg">
      <Stack gap="xs" component="section" aria-label={t('search.window.tour')}>
        {summary}
      </Stack>
      <Stack gap="xs" component="section" aria-label={t('search.window.services')}>
        <Group gap="xs">
          <IconPackage size={18} aria-hidden />
          <BlockTitle>{t('search.window.services')}</BlockTitle>
        </Group>
        <IncludedList offer={offer} contents={contents.data} />
      </Stack>
      <FlightsBlock contents={contents} kind={kind} />
      {extras !== null && extras.length > 0 && (
        <Stack gap={6} component="section" aria-label={t('search.card.contents.extras')}>
          <BlockTitle>{t('search.card.contents.extras')}</BlockTitle>
          {extras.map((extra, index) => (
            <ExtraLine key={index} extra={extra} />
          ))}
        </Stack>
      )}
      {contents.data?.status === 'unavailable' && (
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {t('search.card.contents.unavailable')}
          </Text>
          <Button
            size="compact-xs"
            variant="subtle"
            loading={contents.isFetching}
            onClick={() => void contents.refetch()}
          >
            {t('errors.retry')}
          </Button>
        </Group>
      )}
      <SupplierBlock offer={offer} contents={contents.data} hotel={info} />
    </Stack>
  );

  const price = (
    <Box>
      <PriceBlock
        offer={offer}
        booking={info?.links.booking ?? null}
        {...(context.charges === undefined ? {} : { charges: context.charges })}
        {...(context.lead === undefined ? {} : { lead: context.lead })}
        favourite={{
          photo: photos[0]?.url ?? null,
          beachLine: beach,
          flightKind: kind ?? null,
          charges: context.charges ?? null,
        }}
      />
    </Box>
  );

  const tabs = (
    <Tabs value={tab} onChange={setTab} keepMounted={false}>
      <Tabs.List>
        <Tabs.Tab value="tour">{t('search.window.tabs.tour')}</Tabs.Tab>
        <Tabs.Tab value="hotel">{t('search.window.tabs.hotel')}</Tabs.Tab>
        <Tabs.Tab
          value="photos"
          leftSection={<IconPhoto size={14} aria-hidden />}
          disabled={photos.length === 0}
        >
          {t('search.window.tabs.photos', { count: photos.length })}
        </Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="tour" pt="md">
        {tourTab}
      </Tabs.Panel>
      <Tabs.Panel value="hotel" pt="md">
        <HotelTab
          offer={offer}
          context={context}
          hotel={hotel}
          photos={photos}
          onPhotos={() => setTab('photos')}
        />
      </Tabs.Panel>
      <Tabs.Panel value="photos" pt="md">
        <TourPhotos
          name={hotelTitle(offer.hotel)}
          photos={photos}
          tourRoom={info?.tourRoom}
          rooms={info?.bookingRooms}
          room={offer.room}
        />
      </Tabs.Panel>
    </Tabs>
  );

  return (
    <Stack gap="md">
      {head}
      {wide ? (
        <Group align="flex-start" gap="lg" wrap="nowrap">
          <Box style={{ flex: 1, minWidth: 0 }}>{tabs}</Box>
          <Box
            w={SEARCH_LOOK.priceColumn}
            pos="sticky"
            top={SEARCH_LOOK.stickyTop}
            style={{ flexShrink: 0 }}
          >
            {price}
          </Box>
        </Group>
      ) : (
        <>
          {price}
          {tabs}
          <PhoneBar offer={offer} context={context} />
        </>
      )}
    </Stack>
  );
}

/** The card of the offer `offerId`, read when shown: while it loads, and when it cannot be read. */
export function OfferDetailsView({ offerId, context }: { offerId: string; context?: TourContext }) {
  const { t } = useTranslation();
  const details = useOfferDetails(offerId);
  if (details.data !== undefined) {
    return <OfferCard offer={details.data} {...(context === undefined ? {} : { context })} />;
  }
  if (!details.isError) {
    // The shape of what comes (the task, point 9): the head, the tabs, the price.
    return (
      <Stack gap="md" aria-busy="true" aria-label={t('app.loading')}>
        <Group gap="md" wrap="nowrap">
          <Skeleton
            w={SEARCH_LOOK.headPhoto.w}
            h={SEARCH_LOOK.headPhoto.h}
            radius="md"
            visibleFrom="xs"
          />
          <Stack gap={8} style={{ flex: 1 }}>
            <Skeleton h={12} w={80} />
            <Skeleton h={26} w="70%" />
            <Skeleton h={14} w="40%" />
          </Stack>
        </Group>
        <Group align="flex-start" gap="lg" wrap="nowrap">
          <Stack gap="sm" style={{ flex: 1 }}>
            <Skeleton h={34} />
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              {Array.from({ length: 6 }, (_, at) => (
                <Skeleton key={at} h={40} />
              ))}
            </SimpleGrid>
          </Stack>
          <Skeleton h={240} w={SEARCH_LOOK.priceColumn} visibleFrom="md" />
        </Group>
        <Center>
          <Loader size="sm" aria-hidden />
        </Center>
      </Stack>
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

/**
 * «Подробнее о туре»: the window of `offerId`; none — closed. From the search page (stage 10, part
 * 45): with what the page knows of it (`context`) and the variants around it (`list`, `onMove`) —
 * «предыдущий» and «следующий» go along them. Its name is the window's for a reader of the screen;
 * on screen the name of the hotel is its head (the owner's remark 16). On a phone — the whole
 * screen. Closed — the focus goes back where it was (the button of the variant).
 */
export function OfferDetailsModal({
  offerId,
  onClose,
  context,
  list,
  onMove,
}: {
  offerId: string | undefined;
  onClose: () => void;
  context?: TourContext;
  list?: readonly string[];
  onMove?: (offerId: string) => void;
}) {
  const { t } = useTranslation();
  const phone = useMediaQuery(SEARCH_LOOK.phone) ?? false;
  const at = offerId === undefined || list === undefined ? -1 : list.indexOf(offerId);
  const step = (by: number) => {
    if (list === undefined || at < 0) return;
    const next = list[at + by];
    if (next !== undefined) onMove?.(next);
  };
  return (
    <Modal.Root
      opened={offerId !== undefined}
      onClose={onClose}
      size={SEARCH_LOOK.windowWidth}
      fullScreen={phone}
      centered={!phone}
      returnFocus
    >
      <Modal.Overlay />
      <Modal.Content aria-label={t('search.card.title')}>
        <Modal.Header py="xs" mih={0}>
          <Group justify="space-between" w="100%" gap="xs" wrap="nowrap">
            <Modal.Title>
              <Text {...SEARCH_LOOK.text.caption}>{t('search.card.title')}</Text>
            </Modal.Title>
            <Group gap="xs" wrap="nowrap">
              {list !== undefined && list.length > 1 && at >= 0 && onMove !== undefined && (
                <>
                  <ActionIcon
                    variant="default"
                    aria-label={t('search.window.prev')}
                    disabled={at === 0}
                    onClick={() => step(-1)}
                  >
                    <IconChevronLeft size={16} aria-hidden />
                  </ActionIcon>
                  <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                    {t('search.window.counter', { number: at + 1, count: list.length })}
                  </Text>
                  <ActionIcon
                    variant="default"
                    aria-label={t('search.window.next')}
                    disabled={at === list.length - 1}
                    onClick={() => step(1)}
                  >
                    <IconChevronRight size={16} aria-hidden />
                  </ActionIcon>
                </>
              )}
              <CloseButton aria-label={t('search.window.close')} onClick={onClose} />
            </Group>
          </Group>
        </Modal.Header>
        <Modal.Body>
          {offerId !== undefined && (
            <OfferDetailsView
              key={offerId}
              offerId={offerId}
              {...(context === undefined ? {} : { context })}
            />
          )}
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}
