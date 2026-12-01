import {
  type FlightLeg,
  type FlightPoint,
  type OfferDetails,
  type OfferHotelResponse,
  type PackageItem,
  type PaidExtra,
  type PanelCharges,
  type PanelHotel,
  type SearchQuery,
  SearchErrorCode,
} from '@amin/contracts';
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Divider,
  Group,
  Image,
  Loader,
  Modal,
  Paper,
  SimpleGrid,
  Spoiler,
  Stack,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime, formatDay, formatDecimal } from '../format.js';
import type { ChosenCustomer } from '../deals/new-deal-dialog.js';
import { HotelMarks, PhotosModal, Stars } from './hotel-card.js';
import { OfferLeadButton } from './offer-lead.js';
import { priceText, recheckText } from './search-text.js';
import {
  useOfferContents,
  useOfferDetails,
  useOfferHotel,
  useRecheckOffer,
  useSetBookingLink,
} from './use-search.js';

/**
 * What the window of a tour knows of the page it is opened from (stage 10, part 45): the request
 * (the city and country of the departure), the hotel's card (its marks and photos), the required
 * extras the page asked; none — opened from a lead or a conversation, the card reads what it needs.
 */
export interface TourContext {
  query?: Pick<SearchQuery, 'departure' | 'country'>;
  hotel?: PanelHotel;
  charges?: PanelCharges | null;
  /**
   * «Создать заявку» is offered in the window (stage 10, part 46); `customer` — the customer the
   * page picks a tour for, when it was opened from their card.
   */
  lead?: { customer?: ChosenCustomer };
}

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

/** The days in the hotel when they are not the days of the flights (stage 9, part 5). */
function hotelDatesText(offer: OfferDetails, t: TFunction): string | null {
  const parts = [
    ...(offer.hotelCheckIn === null || offer.hotelCheckIn === undefined
      ? []
      : [t('search.card.hotelCheckIn', { date: formatDay(offer.hotelCheckIn) })]),
    ...(offer.hotelCheckOut === null || offer.hotelCheckOut === undefined
      ? []
      : [t('search.card.hotelCheckOut', { date: formatDay(offer.hotelCheckOut) })]),
  ];
  return parts.length === 0 ? null : parts.join(', ');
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

/** A line of the package of the supplier: its kind, its words, its days, a stop. */
function itemText(item: PackageItem, t: TFunction): string {
  const days =
    item.dateFrom === null
      ? ''
      : item.dateTo === null || item.dateTo === item.dateFrom
        ? ` (${formatDay(item.dateFrom)})`
        : ` (${formatDay(item.dateFrom)} — ${formatDay(item.dateTo)})`;
  const stopped = item.stopped ? `, ${t('search.card.contents.stopped')}` : '';
  return `${t(`search.card.contents.kind.${item.kind}`)}: ${item.name}${days}${stopped}`;
}

/** An end of a flight: the town, the airport, its code, the terminal. */
function pointText(point: FlightPoint, t: TFunction): string {
  return [
    point.town,
    point.airport,
    point.code,
    point.terminal === null
      ? null
      : t('search.card.contents.terminal', { terminal: point.terminal }),
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** A flight on up to three lines: its number and airline, the way, the baggage and the seats. */
function FlightLines({ leg }: { leg: FlightLeg }) {
  const { t } = useTranslation();
  const later =
    leg.arrivalDayShift > 0
      ? ` ${t('search.card.contents.nextDay', { days: leg.arrivalDayShift })}`
      : '';
  const date = leg.date === null ? '' : `${formatDay(leg.date)} `;
  const way = `${date}${leg.departure.time ?? ''} ${pointText(leg.departure, t)} → ${leg.arrival.time ?? ''}${later} ${pointText(leg.arrival, t)}`;
  const facts = [
    leg.baggageKg === null ? null : t('search.card.contents.baggage', { kg: leg.baggageKg }),
    leg.handBaggageKg === null
      ? null
      : t('search.card.contents.handBaggage', { kg: leg.handBaggageKg }),
  ].filter((part) => part !== null);
  const more = [
    ...(facts.length === 0 ? [] : [facts.join(', ')]),
    t('search.card.contents.seats', { value: t(`search.availability.${leg.seats}`) }),
  ].join(' · ');
  return (
    <Stack gap={0}>
      <Text size="sm">
        {[leg.number, leg.airline, leg.aircraft].filter((part) => part !== null).join(' · ')}
      </Text>
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        {way}
      </Text>
      <Text size="xs" c="dimmed">
        {more}
      </Text>
    </Stack>
  );
}

/**
 * The flights of a side; when the supplier tells no one flight, the flights of the day it may be,
 * marked as options (stage 9, part 5b); else that the supplier did not say them.
 */
function FlightsFact({
  label,
  legs,
  options,
}: {
  label: string;
  legs: FlightLeg[] | null;
  options: FlightLeg[] | undefined;
}) {
  const { t } = useTranslation();
  const shown = legs ?? options ?? null;
  return (
    <Fact label={label}>
      {shown === null ? (
        t('search.card.contents.noFlight')
      ) : (
        <Stack gap={4}>
          {legs === null && (
            <Text size="xs" c="dimmed">
              {t('search.card.contents.options')}
            </Text>
          )}
          {shown.map((leg, index) => (
            <FlightLines key={index} leg={leg} />
          ))}
        </Stack>
      )}
    </Fact>
  );
}

/** A paid extra: its group and words, its price in the currency of the tour and in som. */
function extraText(extra: PaidExtra, t: TFunction): string {
  const kgs =
    extra.priceKgs === null
      ? ''
      : ` ${t('search.card.contents.extraKgs', { value: formatDecimal(extra.priceKgs, 0) })}`;
  const required = extra.required ? `, ${t('search.card.contents.required')}` : '';
  return `${extra.group}: ${extra.title} — ${priceText(extra.price, extra.currency)}${kgs}${required}`;
}

/**
 * «Состав пакета, рейсы и доп. услуги» (stage 9, part 5): what the supplier says the offer is made
 * of, read apart from the card (it is asked of the supplier). Until it comes, when it does not, or
 * when the supplier tells no package — the package of the owner's rule (`fallback`).
 */
function OfferContentsBlock({
  offerId,
  fallback,
}: {
  offerId: string;
  fallback: string[] | undefined;
}) {
  const { t } = useTranslation();
  const contents = useOfferContents(offerId);
  const standard =
    fallback === undefined || fallback.length === 0 ? null : (
      <Fact label={t('search.card.packageItems')}>{fallback.join(' · ')}</Fact>
    );
  const data = contents.data;
  if (data === undefined || data.status !== 'found') {
    return (
      <Stack gap={6}>
        {standard}
        {data === undefined && (
          <Text size="sm" c="dimmed">
            {contents.isError
              ? t('search.card.contents.failed')
              : t('search.card.contents.loading')}
          </Text>
        )}
        {data?.status === 'unavailable' && (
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
      </Stack>
    );
  }
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed">
        {t('search.card.contents.title')}
      </Text>
      {data.items === null ? (
        standard
      ) : (
        <Fact label={t('search.card.contents.items')}>
          <Stack gap={2}>
            {data.items.map((item, index) => (
              <Group key={index} gap={6} wrap="nowrap" align="baseline">
                <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                  {itemText(item, t)}
                </Text>
                {item.url !== null && (
                  <SupplierLink href={item.url}>{t('search.card.contents.page')}</SupplierLink>
                )}
              </Group>
            ))}
          </Stack>
        </Fact>
      )}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <FlightsFact
          label={t('search.card.contents.there')}
          legs={data.there}
          options={data.thereOptions}
        />
        <FlightsFact
          label={t('search.card.contents.back')}
          legs={data.back}
          options={data.backOptions}
        />
      </SimpleGrid>
      <Fact label={t('search.card.contents.extras')}>
        {data.extras === null ? (
          t('search.card.contents.noExtras')
        ) : data.extras.length === 0 ? (
          t('search.card.contents.extrasNone')
        ) : (
          <Stack gap={2}>
            {data.extras.map((extra, index) => (
              <Text key={index} size="sm" style={{ overflowWrap: 'anywhere' }}>
                {extraText(extra, t)}
              </Text>
            ))}
          </Stack>
        )}
      </Fact>
    </Stack>
  );
}

/**
 * The photos of a hotel as small pictures (stage 10, part 45: the addresses are the suppliers'
 * own, `img-src https:`); one opens them all in a window, one at a time.
 */
function PhotoGrid({ name, photos }: { name: string; photos: { url: string; label: string }[] }) {
  const [start, setStart] = useState<number | null>(null);
  return (
    <>
      <SimpleGrid cols={{ base: 3, sm: 5 }} spacing={6}>
        {photos.map((photo, index) => (
          <UnstyledButton key={photo.url} onClick={() => setStart(index)} aria-label={photo.label}>
            <Image
              src={photo.url}
              alt={photo.label}
              h={72}
              radius="sm"
              fit="cover"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          </UnstyledButton>
        ))}
      </SimpleGrid>
      <PhotosModal
        hotel={{ name, photos: photos.map((photo) => photo.url) }}
        start={start}
        onClose={() => setStart(null)}
      />
    </>
  );
}

/**
 * «Об отеле» (stage 5, part 6): the supplier's description of the hotel, read apart from the card
 * (it may have to be asked of the supplier); the photos as small pictures that open in a window
 * (stage 10, part 45). Nothing when the descriptions of the supplier are off.
 */
function HotelInfo({ offerId, hotelName }: { offerId: string; hotelName: string }) {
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
        <PhotoGrid
          name={hotelName}
          photos={info.photos.map((photo, index) => ({
            url: photo.url,
            label:
              photo.note === null
                ? t('search.card.hotelInfo.photo', { number: index + 1 })
                : t('search.card.hotelInfo.photoNote', { number: index + 1, note: photo.note }),
          }))}
        />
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
    name: extra.title,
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
 * The price of the tour (stage 10, part 45): the tour's price with its som price and when it was
 * found, the required extras on a line of their own, the total with them; «Перепроверить цену».
 */
function PriceBlock({
  offer,
  charges,
  lead,
}: {
  offer: OfferDetails;
  charges?: PanelCharges | null;
  lead?: TourContext['lead'];
}) {
  const { t } = useTranslation();
  const contents = useOfferContents(offer.id);
  const recheck = useRecheckOffer();
  const extras =
    contents.data === undefined
      ? contents.isError
        ? null
        : undefined
      : contents.data.status === 'found'
        ? contents.data.extras
        : null;
  const total = tourTotal(offer, charges, extras);
  const found = recheck.data === undefined ? undefined : recheckText(recheck.data, t);
  const list = (items: { name: string; amount: number; currency: string }[]) =>
    items.map((item) => `${item.name} — ${priceText(item.amount, item.currency)}`).join('; ');
  return (
    <Paper withBorder p="sm" component="section" aria-label={t('search.card.price')}>
      <Stack gap={6}>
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
        <Fact label={t('search.window.extras')}>
          {total === undefined
            ? t('search.window.extrasLoading')
            : total.status === 'unknown'
              ? t('search.window.extrasUnknown')
              : total.required.length === 0
                ? t('search.window.extrasNone')
                : list(total.required)}
        </Fact>
        {total !== undefined && total.other.length > 0 && (
          <Text size="sm" c="orange">
            {t('search.window.otherCurrency', { items: list(total.other) })}
          </Text>
        )}
        {total !== undefined && total.status !== 'unknown' && (
          <Group justify="space-between" align="baseline" wrap="wrap">
            <Text size="sm">
              {t('search.window.total')}{' '}
              <Text span size="xs" c="dimmed">
                {t('search.window.totalHint')}
              </Text>
            </Text>
            <Stack gap={0} align="flex-end">
              <Text fw={700} size="lg">
                {priceText(total.total, offer.currency)}
              </Text>
              {total.kgs !== null && (
                <Text size="xs" c="dimmed">
                  {t('search.panel.kgs', { value: formatDecimal(total.kgs, 0) })}
                </Text>
              )}
            </Stack>
          </Group>
        )}
        <Group gap="xs">
          <Button
            size="xs"
            variant="light"
            loading={recheck.isPending}
            onClick={() => recheck.mutate(offer.id)}
          >
            {t('search.recheck.open')}
          </Button>
          {lead !== undefined && (
            <OfferLeadButton
              offer={offer}
              customer={lead.customer}
              price={
                total === undefined
                  ? undefined
                  : {
                      amount: total.status === 'unknown' ? offer.price : total.total,
                      caveat:
                        total.status === 'unknown'
                          ? t('search.lead.extrasUnknown')
                          : total.other.length > 0
                            ? t('search.window.otherCurrency', { items: list(total.other) })
                            : null,
                    }
              }
            />
          )}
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
      </Stack>
    </Paper>
  );
}

/**
 * The window of a tour (stage 4, part 7; rebuilt in stage 10, part 45 — the owner's pictures): the
 * hotel at the top; the tour — the departure, the days and nights, the room and party, the meal, the
 * program and its flights, what it holds («Что входит»: the package of the supplier, else that of
 * the owner's rule); the price — the required extras on a line of their own and the total with them,
 * «Перепроверить цену»; everything else the supplier said; the hotel with its description and
 * photos. What the supplier did not say is left out.
 */
export function OfferCard({ offer, context = {} }: { offer: OfferDetails; context?: TourContext }) {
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
  const query = context.query;
  return (
    <Stack>
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
        <Stack gap={2} style={{ minWidth: 0 }}>
          <Stars count={context.hotel?.stars ?? offer.stars} />
          <Title order={3} size="h4" style={{ overflowWrap: 'anywhere' }}>
            {offer.category === null ? offer.hotel : `${offer.hotel} ${offer.category}`}
          </Title>
          <Text size="sm" c="dimmed">
            {query === undefined ? offer.resort : `${query.country}, ${offer.resort}`}
          </Text>
          {context.hotel !== undefined && <HotelMarks hotel={context.hotel} />}
        </Stack>
        <Badge
          variant="light"
          radius="sm"
          style={{ textTransform: 'none' }}
          aria-label={`${t('search.card.supplier')}: ${offer.supplierName}`}
        >
          {offer.supplierName}
        </Badge>
      </Group>
      <Paper withBorder p="sm" component="section" aria-label={t('search.window.tour')}>
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {query !== undefined && (
              <Fact label={t('search.window.departure')}>
                {t('search.window.departureFrom', {
                  country: query.country,
                  city: query.departure,
                })}
              </Fact>
            )}
            <Fact label={t('search.card.dates')}>{datesText(offer)}</Fact>
            <Fact label={t('search.card.hotelDates')}>{hotelDatesText(offer, t)}</Fact>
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
          </SimpleGrid>
          <OfferContentsBlock offerId={offer.id} fallback={offer.packageItems} />
        </Stack>
      </Paper>
      <PriceBlock
        offer={offer}
        {...(context.charges === undefined ? {} : { charges: context.charges })}
        {...(context.lead === undefined ? {} : { lead: context.lead })}
      />
      <Divider label={t('search.window.details')} labelPosition="left" />
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Fact label={t('search.card.places')}>
          {t('search.card.placesValue', {
            hotel: availability(offer.hotelAvailability),
            there: availability(offer.flightThere),
            back: availability(offer.flightBack),
          })}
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
      <HotelInfo offerId={offer.id} hotelName={offer.hotel} />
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
export function OfferDetailsView({ offerId, context }: { offerId: string; context?: TourContext }) {
  const { t } = useTranslation();
  const details = useOfferDetails(offerId);
  if (details.data !== undefined) {
    return <OfferCard offer={details.data} {...(context === undefined ? {} : { context })} />;
  }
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

/**
 * «Подробнее о туре»: the window of `offerId`; none — closed. From the search page (stage 10, part
 * 45): with what the page knows of it (`context`) and the variants around it (`list`, `onMove`) —
 * «предыдущий» and «следующий» go along them.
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
  const at = offerId === undefined || list === undefined ? -1 : list.indexOf(offerId);
  const step = (by: number) => {
    if (list === undefined || at < 0) return;
    const next = list[at + by];
    if (next !== undefined) onMove?.(next);
  };
  return (
    <Modal
      opened={offerId !== undefined}
      onClose={onClose}
      title={t('search.card.title')}
      size="xl"
    >
      {offerId !== undefined && (
        <Stack>
          {list !== undefined && list.length > 1 && at >= 0 && onMove !== undefined && (
            <Group justify="flex-end" gap="xs">
              <ActionIcon
                variant="default"
                aria-label={t('search.window.prev')}
                disabled={at === 0}
                onClick={() => step(-1)}
              >
                <IconChevronLeft size={16} aria-hidden />
              </ActionIcon>
              <Text size="xs" c="dimmed">
                {`${at + 1} / ${list.length}`}
              </Text>
              <ActionIcon
                variant="default"
                aria-label={t('search.window.next')}
                disabled={at === list.length - 1}
                onClick={() => step(1)}
              >
                <IconChevronRight size={16} aria-hidden />
              </ActionIcon>
            </Group>
          )}
          <OfferDetailsView
            key={offerId}
            offerId={offerId}
            {...(context === undefined ? {} : { context })}
          />
        </Stack>
      )}
    </Modal>
  );
}
