import type {
  LeadDetails,
  OfferContentsResponse,
  OfferDetails,
  OfferBookingRoom,
  OfferHotelResponse,
  OfferSummary,
  SearchOptionsResponse,
  SearchPanelResponse,
  SearchResults,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchMock } from '../test/fetch-mock.js';
import { formatDateTime, formatDay } from '../format.js';
import { bishkekDate } from '../search/search-form-values.js';
import { daysText } from '../search/search-words.js';
import {
  chooseInMenu,
  AT,
  calls,
  conversation,
  ID,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { withCard } from '../test/crm.js';
import { customerCard } from '../test/customers.js';
import { renderApp } from '../test/render-app.js';

const OFFER_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const CHECK_IN = bishkekDate(30);
const CHECK_OUT = bishkekDate(37);
const FOUND_AT = '2026-10-14T05:00:00.000Z';

const summary: OfferSummary = {
  id: OFFER_ID,
  supplier: 'kompas',
  hotel: 'Red Castle Hotel',
  resort: 'Шарджа',
  stars: 4,
  category: '4*',
  room: 'DELUXE SUITE',
  meal: 'ROOM ONLY',
  checkIn: CHECK_IN,
  nights: 7,
  adults: 2,
  childrenAges: [5],
  price: 1524.2,
  currency: 'USD',
  priceKgs: 133_291.29,
  kgsRate: 87.45,
  hotelAvailability: 'yes',
  flightThere: 'few',
  flightBack: 'request',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};

/** The card of the live price of Kompas as `GET /api/offers/:id` gives it. */
const CARD: OfferDetails = {
  ...summary,
  supplierName: 'Kompas',
  foundAt: FOUND_AT,
  checkOut: CHECK_OUT,
  hotelNights: 6,
  tour: 'AE: Дубай из Бишкека (GDS: Flydubai)',
  programType: 'Стандарт',
  placement: '2ADL',
  specialOffer: 'DXB_BSZ_578-FZ-G+ GDS',
  specialOfferUntil: '2027-03-31',
  earlyBooking: true,
  flight: null,
  departureTimes: ['01:40', '22:30'],
  packageItems: ['авиаперелёт туда и обратно', 'проживание', 'медицинская страховка'],
  hotelAttributes: ['Family', '2-я береговая линия'],
  roomNote: 'Вид на море',
  mealNote: null,
  specialOfferNote: null,
  note: null,
  cancelBefore: '2026-11-01',
  cancelPenalty: 150.5,
  cancelPenaltyCurrency: 'USD',
  receivingParty: 'TOUROPERATOR KOMPAS TOO',
  hotelUrl: 'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
  tourUrl: null,
  bookable: true,
};

/** The description of the hotel as `GET /api/offers/:id/hotel` gives it (stage 5, part 6). */
const HOTEL: OfferHotelResponse = {
  status: 'found',
  description: 'Отель на первой линии.\n\n• Открытый бассейн\n• Аквапарк',
  location: 'В 15 км от аэропорта Шарджи.',
  transfer: null,
  address: 'Шарджа, Аль-Мамзар',
  amenities: [
    { group: 'Бассейн', name: 'Открытый бассейн', value: null },
    { group: 'Бассейн', name: 'Детский бассейн', value: null },
    { group: 'Вид', name: 'Гарантия', value: null },
    { group: 'Расстояния', name: 'до аэропорта (км)', value: '35' },
  ],
  photos: [
    { url: 'https://img.example/1.jpg', note: 'Главный корпус' },
    { url: 'https://img.example/2.jpg', note: null },
  ],
  fetchedAt: FOUND_AT,
  source: 'supplier',
  rooms: [],
  notes: null,
  links: {
    customer: null,
    booking: null,
    bookingStatus: null,
    page: null,
    tour: null,
    pageRejected: null,
  },
};

const NO_HOTEL: OfferHotelResponse = {
  status: 'none',
  description: null,
  location: null,
  transfer: null,
  address: null,
  amenities: [],
  photos: [],
  fetchedAt: null,
  source: null,
  rooms: [],
  notes: null,
  links: {
    customer: null,
    booking: null,
    bookingStatus: null,
    page: null,
    tour: null,
    pageRejected: null,
  },
};

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: FOUND_AT,
  suppliers: [],
  total: 1,
  offers: [summary],
};

/** The search as the page shows it (stage 10, part 45): the hotel's card and its variant. */
const PANEL: SearchPanelResponse = {
  searchId: RESULTS.searchId,
  query: {
    departure: 'Бишкек',
    country: 'ОАЭ',
    resorts: [],
    checkIn: { from: CHECK_IN, to: CHECK_IN },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [5],
    meals: [],
    stars: [],
  },
  partial: false,
  searchedAt: FOUND_AT,
  suppliers: [],
  hotels: [
    {
      key: 'kompas:red',
      name: 'Red Castle Hotel',
      stars: 4,
      category: '4*',
      resort: 'Шарджа',
      rating: null,
      reviews: null,
      photos: [],
      description: null,
      agency: null,
      beachLine: null,
    },
  ],
  offers: [
    {
      ...summary,
      hotelKey: 'kompas:red',
      flightKind: 'regular',
      program: 'AE: Дубай из Бишкека (GDS: Flydubai)',
      flight: null,
      mealClass: 'room_only',
      charges: null,
      placement: null,
      childBed: null,
    },
  ],
  truncated: false,
};

/** The search of the page answered: its offers, their required extras not known. */
function answerSearch(api: FetchMock) {
  api.on('POST', '/search', { status: 200, body: RESULTS });
  api.on('GET', `/searches/${RESULTS.searchId}/panel`, { status: 200, body: PANEL });
  api.on('POST', `/searches/${RESULTS.searchId}/charges`, { status: 200, body: { charges: {} } });
}

/** Opens the variants of the hotel and the window of its tour (stage 10, part 45). */
async function openVariant(user: ReturnType<typeof renderApp>['user']) {
  await user.click(
    await screen.findByRole('button', { name: 'Показать варианты: Red Castle Hotel' }),
  );
  await user.click(await screen.findByRole('button', { name: /^Открыть тур:/ }));
}

const LISTS: SearchOptionsResponse = {
  departures: ['Бишкек'],
  countries: ['ОАЭ'],
  resorts: [],
  meals: [],
  stars: [],
  suppliers: [],
  unavailable: null,
};

/**
 * The card in its dialog says everything the supplier said, and nothing it did not (stage 10, part
 * 58: the summary in words, the price once with the places beside it, the words of the supplier in
 * their block «Сведения поставщика»).
 */
async function expectCard(
  api: FetchMock,
  user: ReturnType<typeof renderApp>['user'],
  kind?: string,
) {
  const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
  // The name of the hotel is the head of the window; the stars are drawn beside it.
  expect(await dialog.findByRole('heading', { name: 'Red Castle Hotel' })).toBeInTheDocument();
  expect(dialog.getByRole('img', { name: '4★' })).toBeInTheDocument();
  expect(
    dialog.getByText(`${daysText(CHECK_IN, CHECK_OUT)} ${CHECK_OUT.slice(0, 4)}`),
  ).toBeInTheDocument();
  expect(dialog.getByText('7 ночей в туре, 6 в отеле — ночной перелёт')).toBeInTheDocument();
  expect(dialog.getByText('DELUXE SUITE · 2 взр. (2ADL)')).toBeInTheDocument();
  expect(dialog.getByText('Без питания (ROOM ONLY)')).toBeInTheDocument();
  expect(dialog.getByText('2 взрослых + ребёнок 5 лет')).toBeInTheDocument();
  if (kind !== undefined) expect(dialog.getAllByText(kind).length).toBeGreaterThan(0);
  // What the package is made of by the owner's rule, until the supplier says.
  expect(
    dialog.getByText('авиаперелёт туда и обратно · проживание · медицинская страховка'),
  ).toBeInTheDocument();
  // The places: as marks beside the price.
  const price = within(dialog.getByRole('region', { name: 'Цена за всех' }));
  expect(price.getByText('Отель: есть')).toBeInTheDocument();
  expect(price.getByText('Рейс туда: мало')).toBeInTheDocument();
  expect(price.getByText('Обратно: под запрос')).toBeInTheDocument();
  // The sum once.
  expect(price.getAllByText('1 524,2 USD')).toHaveLength(1);
  expect(price.getByText('Цена за 2 взрослых + ребёнок 5 лет, 7 ночей')).toBeInTheDocument();
  expect(price.getByText('≈ 133 291 сом по курсу 87,45')).toBeInTheDocument();
  expect(
    price.getByText(`Цена на момент подбора: ${formatDateTime(FOUND_AT)}`),
  ).toBeInTheDocument();
  // The words of the supplier: the tour, the program, the special offer, the notes — in its block,
  // folded.
  // (The panel may be drawn for a moment while the window settles: folded is what the control says.)
  expect(dialog.getByRole('button', { name: /^Сведения поставщика/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await openSupplier(user, dialog);
  const supplier = within(dialog.getByRole('region', { name: 'Сведения поставщика' }));
  expect(supplier.getByText('AE: Дубай из Бишкека (GDS: Flydubai)')).toBeInTheDocument();
  expect(supplier.getByText('Стандарт')).toBeInTheDocument();
  expect(supplier.getByText('2ADL')).toBeInTheDocument();
  expect(supplier.getByText('01:40, 22:30')).toBeInTheDocument();
  expect(
    supplier.getByText(`DXB_BSZ_578-FZ-G+ GDS, до ${formatDay('2027-03-31')}`),
  ).toBeInTheDocument();
  expect(
    supplier.getByText(`дата: ${formatDay('2026-11-01')}, штраф: 150,5 USD`),
  ).toBeInTheDocument();
  expect(supplier.getByText('Раннее бронирование')).toBeInTheDocument();
  expect(supplier.getByText('2-я береговая линия')).toBeInTheDocument();
  expect(supplier.getByText('К номеру: Вид на море')).toBeInTheDocument();
  expect(supplier.getByText('TOUROPERATOR KOMPAS TOO')).toBeInTheDocument();
  expect(supplier.getByText('поставщик принимает бронь')).toBeInTheDocument();
  const page = supplier.getByRole('link', { name: 'Страница отеля у поставщика', hidden: true });
  expect(page).toHaveAttribute('href', CARD.hotelUrl);
  expect(page).toHaveAttribute('target', '_blank');
  expect(page).toHaveAttribute('rel', 'noopener noreferrer');
  expect(dialog.queryByText('Страница тура у поставщика')).toBeNull();
  expect(dialog.queryByText(/К питанию/)).toBeNull();
  // The service words of the supplier are not out in the summary.
  expect(dialog.queryByText('как в названии тура')).toBeNull();
  expect(calls(api, `GET /api/offers/${OFFER_ID}`)).toHaveLength(1);
}

/** Unfolds «Сведения поставщика» of the window of a tour. */
async function openSupplier(
  user: ReturnType<typeof renderApp>['user'],
  dialog: Pick<typeof screen, 'getByRole'>,
) {
  await user.click(dialog.getByRole('button', { name: /^Сведения поставщика/ }));
}

/** Opens a tab of the window of a tour. */
async function openTab(
  user: ReturnType<typeof renderApp>['user'],
  dialog: Pick<typeof screen, 'getByRole'>,
  name: RegExp,
) {
  await user.click(dialog.getByRole('tab', { name }));
}

describe('«Подробнее о туре» (stage 4, part 7)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the card of a tour from a row of the results of the search', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    answerSearch(api);
    api.on('GET', `/offers/${OFFER_ID}`, { status: 200, body: CARD });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));

    await screen.findByRole('article', { name: 'Red Castle Hotel' });
    expect(calls(api, `GET /api/offers/${OFFER_ID}`)).toHaveLength(0);
    await openVariant(user);

    await expectCard(api, user, 'Регулярный рейс');
  });

  it('says when the offer is gone', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    answerSearch(api);
    api.on('GET', `/offers/${OFFER_ID}`, {
      status: 404,
      body: { statusCode: 404, code: 'OFFER_NOT_FOUND', message: 'Offer not found' },
    });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    await openVariant(user);

    const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
    expect(await dialog.findByRole('alert')).toBeInTheDocument();
  });

  it('opens the card of the tour of a lead', async () => {
    const api = signedIn();
    const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
    const lead: LeadDetails = {
      id: LEAD,
      conversationId: ID,
      offerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
      customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
      source: 'ai',
      status: 'new',
      customerName: 'Айгуль',
      phone: '996555123456',
      hotel: summary.hotel,
      resort: summary.resort,
      checkIn: CHECK_IN,
      nights: 7,
      priceAtSearch: 1524.2,
      priceAtRecheck: 1524.2,
      recheckStatus: 'same',
      adults: null,
      childrenAges: null,
      amount: null,
      paymentDueOn: null,
      tour: null,
      currency: 'USD',
      assignedManager: null,
      createdAt: AT,
      updatedAt: AT,
      offer: summary,
      supplierBookingRef: null,
      commissionAmount: null,
      note: null,
      events: [],
    };
    // The address of a lead opens it in the card of its customer on the CRM page (stage 10, part 62).
    const card = customerCard();
    withCard(api, { deal: null, card });
    api.on('GET', `/leads/${LEAD}`, {
      status: 200,
      body: { ...lead, customerId: card.customer.id },
    });
    api.on('GET', `/offers/${OFFER_ID}`, { status: 200, body: CARD });
    const { user } = renderApp(`/leads/${LEAD}`);

    await user.click(await screen.findByRole('button', { name: 'Подробнее о туре' }));

    await expectCard(api, user);
  });

  it('lists the offers the AI showed the customer in a conversation, and opens the card of one', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/offers`, {
      status: 200,
      body: {
        offers: [
          { label: '№1', offer: summary },
          {
            label: '№2',
            offer: { ...summary, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', hotel: 'Royal Tulip' },
          },
        ],
      },
    });
    api.on('GET', `/offers/${OFFER_ID}`, { status: 200, body: CARD });
    const { user } = renderApp(`/conversations/${ID}`);

    await chooseInMenu(user, 'Предложения клиенту');

    const list = within(
      await screen.findByRole('dialog', { name: 'Предложения, которые AI показал клиенту' }),
    );
    const first = within(await list.findByLabelText('№1'));
    expect(first.getByText('№1 — Red Castle Hotel 4*')).toBeInTheDocument();
    expect(
      first.getByText(`Шарджа, вылет ${formatDay(CHECK_IN)}, 7 ноч., 1 524,2 USD`),
    ).toBeInTheDocument();
    expect(list.getByText('№2 — Royal Tulip 4*')).toBeInTheDocument();
    await user.click(first.getByRole('button', { name: 'Подробнее' }));
    await expectCard(api, user);
    await user.click(screen.getByRole('button', { name: '← К списку' }));
    expect(await screen.findByText('№2 — Royal Tulip 4*')).toBeInTheDocument();
  });

  /** The card of №1 opened from the offers the AI showed the conversation. */
  async function openFromConversation(hotel: (api: FetchMock) => void) {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/offers`, {
      status: 200,
      body: { offers: [{ label: '№1', offer: summary }] },
    });
    api.on('GET', `/offers/${OFFER_ID}`, { status: 200, body: CARD });
    hotel(api);
    const { user } = renderApp(`/conversations/${ID}`);
    await chooseInMenu(user, 'Предложения клиенту');
    const list = within(
      await screen.findByRole('dialog', { name: 'Предложения, которые AI показал клиенту' }),
    );
    await user.click(
      within(await list.findByLabelText('№1')).getByRole('button', { name: 'Подробнее' }),
    );
    const dialog = within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
    await dialog.findByRole('heading', { name: 'Red Castle Hotel' });
    return { api, user, dialog };
  }

  it('shows the description of the hotel and its photos: a big one with its counter and the small ones (stage 5, part 6; stage 10, part 58)', async () => {
    const { api, dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, { status: 200, body: HOTEL });
    });

    await openTab(user, dialog, /^Отель/);
    expect(await dialog.findByText(/^Отель на первой линии\./)).toBeInTheDocument();
    expect(dialog.getByText('В 15 км от аэропорта Шарджи.')).toBeInTheDocument();

    await openTab(user, dialog, /^Фото \(2\)/);
    expect(dialog.getByRole('img', { name: 'Фото 1: Главный корпус' })).toHaveAttribute(
      'src',
      'https://img.example/1.jpg',
    );
    expect(dialog.getByRole('img', { name: 'Фото 1: Главный корпус' })).toHaveAttribute(
      'referrerpolicy',
      'no-referrer',
    );
    expect(
      dialog.getByRole('group', { name: 'Red Castle Hotel: фото 1 из 2' }),
    ).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Фото 2' }));
    expect(
      dialog.getByRole('group', { name: 'Red Castle Hotel: фото 2 из 2' }),
    ).toBeInTheDocument();
    expect(dialog.getByRole('img', { name: 'Фото 2' })).toHaveAttribute(
      'src',
      'https://img.example/2.jpg',
    );
    await user.click(dialog.getByRole('button', { name: 'Следующее фото' }));
    expect(
      dialog.getByRole('group', { name: 'Red Castle Hotel: фото 1 из 2' }),
    ).toBeInTheDocument();
    // The keys move it too.
    dialog.getByRole('group', { name: 'Red Castle Hotel: фото 1 из 2' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(
      dialog.getByRole('group', { name: 'Red Castle Hotel: фото 2 из 2' }),
    ).toBeInTheDocument();
    await openTab(user, dialog, /^Тур/);
    await openSupplier(user, dialog);
    expect(
      await dialog.findByText(`Описание поставщика от ${formatDateTime(FOUND_AT)}`),
    ).toBeInTheDocument();
    expect(calls(api, `GET /api/offers/${OFFER_ID}/hotel`)).toHaveLength(1);
  });

  it('shows the agency’s own photo first at its address of the panel (stage 10, parts 61 and 58)', async () => {
    const own = '/api/hotel-photos/0193a7c2-5e1f-7a10-9b3c-1d2e3f4a5b6c';
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, {
        status: 200,
        body: { ...HOTEL, photos: [{ url: own, note: 'Номер' }, ...HOTEL.photos] },
      });
    });

    await openTab(user, dialog, /^Фото \(3\)/);
    expect(dialog.getByRole('img', { name: 'Фото 1: Номер' })).toHaveAttribute('src', own);
    expect(
      dialog.getByRole('group', { name: 'Red Castle Hotel: фото 1 из 3' }),
    ).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Фото 2: Главный корпус' }));
    expect(dialog.getByRole('img', { name: 'Фото 2: Главный корпус' })).toHaveAttribute(
      'src',
      'https://img.example/1.jpg',
    );
  });

  it('shows the photos of Booking.com by kind and the room of the tour apart, with what its type holds (stage 10, part 72)', async () => {
    const kept = (n: number) => `/api/hotel-photos/0193a7c2-5e1f-7a10-9b3c-1d2e3f4a5b6${n}`;
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, {
        status: 200,
        body: {
          ...HOTEL,
          photos: [
            { url: kept(1), note: 'Отель', kind: 'hotel' },
            { url: kept(2), note: 'Пляж', kind: 'beach' },
            { url: kept(3), note: 'Пляж', kind: 'beach' },
            { url: kept(4), note: 'Двухместный номер Делюкс', kind: 'room', tourRoom: true },
            ...HOTEL.photos,
          ],
          tourRoom: {
            name: 'Двухместный номер Делюкс',
            adults: 2,
            children: 1,
            guests: 3,
            categories: ['single', 'double', 'family'],
          },
        } satisfies OfferHotelResponse,
      });
    });

    await openTab(user, dialog, /^Фото \(6\)/);
    const groups = dialog.getByRole('radiogroup', { name: 'Какие фото показать' });
    for (const name of ['Все (6)', 'Номер тура (1)', 'Отель (1)', 'Пляж (2)', 'Туроператор (2)']) {
      expect(within(groups).getByRole('radio', { name })).toBeInTheDocument();
    }
    expect(dialog.getByText('Номер тура на Booking: Двухместный номер Делюкс')).toBeInTheDocument();
    expect(dialog.getByText('взрослых: 2 · детей: 1 · всего гостей: 3')).toBeInTheDocument();
    expect(dialog.getByText('с детьми')).toBeInTheDocument();

    await user.click(within(groups).getByRole('radio', { name: 'Пляж (2)' }));
    expect(
      dialog.getByRole('group', { name: 'Red Castle Hotel: фото 1 из 2' }),
    ).toBeInTheDocument();
    expect(dialog.getByRole('img', { name: 'Фото 2: Пляж' })).toHaveAttribute('src', kept(2));
    await user.click(within(groups).getByRole('radio', { name: 'Номер тура (1)' }));
    expect(dialog.getByRole('img', { name: 'Фото 4: Двухместный номер Делюкс' })).toHaveAttribute(
      'src',
      kept(4),
    );
    await user.click(within(groups).getByRole('radio', { name: 'Туроператор (2)' }));
    expect(dialog.getByRole('img', { name: 'Фото 5: Главный корпус' })).toHaveAttribute(
      'src',
      'https://img.example/1.jpg',
    );
  });

  it('shows the photos of every type of room of Booking.com when the room of the tour matches none, those of the party first (stage 10, part 82)', async () => {
    const kept = (n: number) => `/api/hotel-photos/0193a7c2-5e1f-7a10-9b3c-1d2e3f4a5c${n}0`;
    const type = (name: string, fits: boolean, facts: Partial<OfferBookingRoom> = {}) => ({
      name,
      adults: 2,
      children: 0,
      guests: 2,
      categories: ['single', 'double'] as OfferBookingRoom['categories'],
      area: null,
      beds: [],
      extraBeds: null,
      cots: null,
      tourRoom: false,
      fits,
      ...facts,
    });
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, {
        status: 200,
        body: {
          ...HOTEL,
          photos: [
            { url: kept(1), note: 'Бассейн', kind: 'pool' },
            { url: kept(2), note: 'Семейный номер', kind: 'room', room: 0 },
            { url: kept(3), note: 'Семейный номер', kind: 'room', room: 0 },
            { url: kept(4), note: 'Номер Делюкс с видом на горы', kind: 'room', room: 1 },
            { url: kept(5), note: 'Номер Делюкс с видом на море', kind: 'room', room: 2 },
            { url: kept(6), note: 'Номер Делюкс с видом на море', kind: 'room', room: 2 },
            ...HOTEL.photos,
          ],
          tourRoom: null,
          bookingRooms: [
            type('Семейный номер', true, {
              children: 1,
              guests: 3,
              area: 28,
              beds: [[{ kind: 'DOUBLE_BED', count: 1 }]],
              categories: ['single', 'double', 'family'],
            }),
            type('Номер Делюкс с видом на горы', false),
            type('Номер Делюкс с видом на море', false),
          ],
        } satisfies OfferHotelResponse,
      });
    });

    await openTab(user, dialog, /^Фото \(8\)/);
    const groups = dialog.getByRole('radiogroup', { name: 'Какие фото показать' });
    expect(within(groups).getByRole('radio', { name: 'Номера (5)' })).toBeInTheDocument();
    expect(
      dialog.getByText(
        'Номер тура „DELUXE SUITE“ не сопоставлен с типами номеров Booking — ниже все номера отеля.',
      ),
    ).toBeInTheDocument();

    await user.click(within(groups).getByRole('radio', { name: 'Номера (5)' }));
    const choice = await dialog.findByRole('combobox', { name: 'Тип номера' });
    // The first type — the one that fits the party — is chosen, with what it holds.
    expect(choice).toHaveValue('0');
    expect(
      within(choice).getByRole('option', { name: 'Семейный номер — подходит по составу (2 фото)' }),
    ).toBeInTheDocument();
    expect(
      await dialog.findByText(
        'взрослых: 2 · детей: 1 · всего гостей: 3 · 28 м² · 1 × двуспальная кровать',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByText('подходит по составу')).toBeInTheDocument();
    expect(
      await dialog.findByRole('group', { name: 'Red Castle Hotel: фото 1 из 2' }),
    ).toBeInTheDocument();
    expect(dialog.getByRole('img', { name: 'Фото 2: Семейный номер' })).toHaveAttribute(
      'src',
      kept(2),
    );

    await user.selectOptions(choice, '2');
    expect(
      await dialog.findByRole('img', { name: 'Фото 5: Номер Делюкс с видом на море' }),
    ).toHaveAttribute('src', kept(5));
    expect(
      dialog.getByRole('group', { name: 'Red Castle Hotel: фото 1 из 2' }),
    ).toBeInTheDocument();

    await user.selectOptions(choice, 'all');
    expect(
      await dialog.findByRole('group', { name: 'Red Castle Hotel: фото 1 из 5' }),
    ).toBeInTheDocument();
    const types = dialog.getByRole('list', { name: 'Типы номеров Booking' });
    expect(within(types).getAllByRole('listitem')).toHaveLength(3);
  });

  it('marks the type of room of the tour first among every type of room (stage 10, part 82)', async () => {
    const kept = (n: number) => `/api/hotel-photos/0193a7c2-5e1f-7a10-9b3c-1d2e3f4a5d${n}0`;
    const tour = {
      name: 'Суперлюкс',
      adults: 2,
      children: null,
      guests: null,
      categories: ['single', 'double'] as OfferBookingRoom['categories'],
    };
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, {
        status: 200,
        body: {
          ...HOTEL,
          photos: [
            { url: kept(1), note: 'Суперлюкс', kind: 'room', tourRoom: true, room: 0 },
            { url: kept(2), note: 'Номер Делюкс', kind: 'room', room: 1 },
          ],
          tourRoom: tour,
          bookingRooms: [
            {
              ...tour,
              area: 45,
              beds: [],
              extraBeds: null,
              cots: null,
              tourRoom: true,
              fits: false,
            },
            {
              ...tour,
              name: 'Номер Делюкс',
              area: null,
              beds: [],
              extraBeds: null,
              cots: null,
              tourRoom: false,
              fits: false,
            },
          ],
        } satisfies OfferHotelResponse,
      });
    });

    await openTab(user, dialog, /^Фото \(2\)/);
    const groups = dialog.getByRole('radiogroup', { name: 'Какие фото показать' });
    expect(dialog.getByText('Номер тура на Booking: Суперлюкс')).toBeInTheDocument();
    await user.click(within(groups).getByRole('radio', { name: 'Номера (2)' }));
    const choice = await dialog.findByRole('combobox', { name: 'Тип номера' });
    expect(
      within(choice).getByRole('option', { name: 'Суперлюкс — номер тура (1 фото)' }),
    ).toBeInTheDocument();
    expect(await dialog.findByText('Номер тура')).toBeInTheDocument();
    expect(dialog.getByText('взрослых: 2 · 45 м²')).toBeInTheDocument();
    expect(
      await dialog.findByRole('group', { name: 'Red Castle Hotel: фото 1 из 1' }),
    ).toBeInTheDocument();
  });

  it('shows the links of the hotel for the customer and the rooms of the page, and lets a manager set the link at Booking.com (stage 6, part 5c)', async () => {
    const WITH_PAGE: OfferHotelResponse = {
      ...HOTEL,
      source: 'page',
      rooms: [
        {
          name: 'Pool View Garden Room',
          text: '45 м², вид на бассейн',
          inRoom: ['Кондиционер', 'Мини-бар (платно)'],
        },
        { name: 'Luxury Sea View Room', text: null, inRoom: [] },
      ],
      notes: 'check in: 15:00 | check out: 12:00',
      links: {
        customer: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
        booking: null,
        bookingStatus: 'pending',
        page: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
        tour: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
        pageRejected: 'Red Castle Resort Ajman',
      },
    };
    const { api, user, dialog } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, { status: 200, body: WITH_PAGE });
      api.on('PUT', `/offers/${OFFER_ID}/booking-link`, (init) => {
        const body = JSON.parse(init.body as string) as { url: string | null };
        return {
          status: 200,
          body: {
            ...WITH_PAGE.links,
            customer: body.url ?? WITH_PAGE.links.page,
            booking: body.url,
            bookingStatus: body.url === null ? 'none' : 'manual',
          },
        };
      });
    });

    await openSupplier(user, dialog);
    expect(await dialog.findByText('Ссылки для клиента')).toBeInTheDocument();
    expect(
      dialog.getByText(`Описание со страницы Kompas от ${formatDateTime(FOUND_AT)}`),
    ).toBeInTheDocument();
    const customer = dialog.getByRole('link', { name: 'Отель: страница Kompas' });
    expect(customer).toHaveAttribute('href', WITH_PAGE.links.customer);
    expect(dialog.getByRole('link', { name: 'Тур на сайте Kompas с параметрами' })).toHaveAttribute(
      'href',
      WITH_PAGE.links.tour,
    );
    expect(dialog.getByText('Booking.com: ещё не искали')).toBeInTheDocument();
    // A page of the site map refused by the name (stage 10, part 23).
    expect(
      dialog.getByText('Страница Kompas не подошла по названию: на ней «Red Castle Resort Ajman»'),
    ).toBeInTheDocument();

    await user.type(
      dialog.getByRole('textbox', { name: 'Ссылка на Booking.com' }),
      'https://www.booking.com/hotel/ae/red-castle.html',
    );
    await user.click(dialog.getByRole('button', { name: 'Сохранить ссылку' }));

    expect(await dialog.findByRole('link', { name: 'Отель: Booking.com' })).toHaveAttribute(
      'href',
      'https://www.booking.com/hotel/ae/red-castle.html',
    );
    expect(dialog.getByText('Booking.com: задана менеджером')).toBeInTheDocument();
    expect(calls(api, `PUT /api/offers/${OFFER_ID}/booking-link`).map((call) => call.body)).toEqual(
      [{ url: 'https://www.booking.com/hotel/ae/red-castle.html' }],
    );

    await user.click(dialog.getByRole('button', { name: 'Убрать ссылку' }));

    expect(await dialog.findByText('Booking.com: нет')).toBeInTheDocument();
    expect(calls(api, `PUT /api/offers/${OFFER_ID}/booking-link`)).toHaveLength(2);

    // The rooms and the notes of the page: the rows «Типы номеров» and «Примечания» of «Отель».
    await openTab(user, dialog, /^Отель/);
    const table = within(dialog.getByRole('table', { name: 'Об отеле по разделам' }));
    expect(
      table.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent ===
            'Pool View Garden Room — 45 м², вид на бассейн (в номере: Кондиционер, Мини-бар (платно))',
      ),
    ).toBeInTheDocument();
    expect(table.getByText('Luxury Sea View Room')).toBeInTheDocument();
    expect(table.getByText('Типы номеров')).toBeInTheDocument();
    expect(table.getByText('check in: 15:00 | check out: 12:00')).toBeInTheDocument();
  });

  // Stage 10, part 91 — the owner, 2026-12-10: «ссылка кнопка на букинг должна стоять выше (под
  // ссылкой) Под Перейти к поставщику».
  it('puts «Открыть на Booking» right under «Перейти к поставщику» when the hotel has a page at Booking.com, in a new tab', async () => {
    const BOOKING = 'https://www.booking.com/hotel/ae/red-castle.html';
    const { dialog } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, {
        status: 200,
        body: { ...HOTEL, links: { ...HOTEL.links, booking: BOOKING, bookingStatus: 'found' } },
      });
    });

    const price = within(dialog.getByRole('region', { name: 'Цена за всех' }));
    const booking = await price.findByRole('link', { name: 'Открыть на Booking' });
    expect(booking).toHaveAttribute('href', BOOKING);
    expect(booking).toHaveAttribute('target', '_blank');
    expect(booking).toHaveAttribute('rel', 'noopener noreferrer');
    // Under the button of the supplier and its hint, before anything else of the column.
    const supplier = price.getByRole('button', { name: 'Перейти к поставщику' });
    const actions = Array.from(
      dialog.getByRole('region', { name: 'Цена за всех' }).querySelectorAll('a, button'),
    );
    expect(actions.indexOf(booking)).toBe(actions.indexOf(supplier) + 1);
  });

  it('shows no «Открыть на Booking» while the hotel has no page at Booking.com', async () => {
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, { status: 200, body: HOTEL });
    });

    // The description is in: the links of the hotel are known.
    await openTab(user, dialog, /^Отель/);
    expect(await dialog.findByText(/^Отель на первой линии\./)).toBeInTheDocument();
    expect(dialog.queryByRole('link', { name: 'Открыть на Booking' })).toBeNull();
  });

  it('says in one line that nothing is known of the hotel yet, with «Запросить» and «Найти на Booking»', async () => {
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, { status: 200, body: NO_HOTEL });
    });

    await openTab(user, dialog, /^Отель/);
    expect(await dialog.findByText('Сведений об отеле пока нет.')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Запросить' })).toBeInTheDocument();
    const booking = dialog.getByRole('link', { name: 'Найти на Booking' });
    expect(booking).toHaveAttribute(
      'href',
      `https://www.booking.com/searchresults.ru.html?ss=${encodeURIComponent('Red Castle Hotel Шарджа')}`,
    );
    expect(booking).toHaveAttribute('target', '_blank');
    // No photo: the tab of the photos is off.
    expect(dialog.getByRole('tab', { name: /^Фото \(0\)/ })).toBeDisabled();
  });

  it('shows nothing of the hotel when the descriptions of the supplier are off', async () => {
    const { api, dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, {
        status: 200,
        body: { ...NO_HOTEL, status: 'off' },
      });
    });
    await openSupplier(user, dialog);

    expect(await dialog.findByText('Ссылки для клиента')).toBeInTheDocument();
    expect(dialog.queryByText(/^Описание поставщика от/)).toBeNull();
    expect(dialog.getByText('Ссылки пока нет')).toBeInTheDocument();
    expect(calls(api, `GET /api/offers/${OFFER_ID}/hotel`)).toHaveLength(1);
  });

  it('offers to ask again when the description did not come in time', async () => {
    let answer: OfferHotelResponse = { ...NO_HOTEL, status: 'unavailable' };
    const { api, user, dialog } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, () => ({ status: 200, body: answer }));
    });

    await openTab(user, dialog, /^Отель/);
    expect(await dialog.findByText('Сведений об отеле пока нет.')).toBeInTheDocument();
    // Not the words of a refusal of the supplier (the owner's remark 15).
    expect(dialog.queryByText(/поставщик не ответил или отказал/)).toBeNull();
    answer = HOTEL;
    await user.click(dialog.getByRole('button', { name: 'Запросить' }));

    expect(await dialog.findByText('В 15 км от аэропорта Шарджи.')).toBeInTheDocument();
    expect(calls(api, `GET /api/offers/${OFFER_ID}/hotel`)).toHaveLength(2);
  });

  it('shows the address and what the hotel has as a table «раздел — пункты» (stage 5, part 6b; stage 10, part 58)', async () => {
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, { status: 200, body: HOTEL });
    });

    await openTab(user, dialog, /^Отель/);
    expect(await dialog.findByText('Адрес')).toBeInTheDocument();
    expect(dialog.getByText('Шарджа, Аль-Мамзар')).toBeInTheDocument();
    const table = within(dialog.getByRole('table', { name: 'Об отеле по разделам' }));
    const row = (name: string) => within(table.getByText(name).closest('tr') as HTMLElement);
    expect(row('Территория').getByText('Открытый бассейн')).toBeInTheDocument();
    expect(row('Территория').getByText('Детский бассейн')).toBeInTheDocument();
    expect(row('Общее и расположение').getByText('до аэропорта (км) — 35')).toBeInTheDocument();
    // What fits no section keeps its group, in «Прочее».
    expect(row('Прочее').getByText('Вид: Гарантия')).toBeInTheDocument();
    // A section without a point is not shown.
    expect(table.queryByText('Для детей')).toBeNull();
  });

  it('shows the address and the features of a hotel the supplier gave no description of (stage 5, part 6b)', async () => {
    const { dialog, user } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, {
        status: 200,
        body: {
          ...NO_HOTEL,
          status: 'found',
          address: 'Bai Dai Area, Phu Quoc',
          amenities: [{ group: 'Вид', name: 'Гарантия', value: null }],
          fetchedAt: FOUND_AT,
        },
      });
    });

    await openTab(user, dialog, /^Отель/);
    expect(await dialog.findByText('Bai Dai Area, Phu Quoc')).toBeInTheDocument();
    expect(dialog.getByText('Вид: Гарантия')).toBeInTheDocument();
    expect(dialog.queryByText('Сведений об отеле пока нет.')).toBeNull();
    expect(dialog.getByText('Адрес')).toBeInTheDocument();
  });

  it('says when the AI has shown the customer nothing yet', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/offers`, { status: 200, body: { offers: [] } });
    const { user } = renderApp(`/conversations/${ID}`);

    await chooseInMenu(user, 'Предложения клиенту');

    expect(await screen.findByText('AI ещё не показывал клиенту предложений.')).toBeInTheDocument();
  });
});

/** What the supplier says the offer is made of (stage 9, part 5): a block tour, shortened. */
const CONTENTS: OfferContentsResponse = {
  status: 'found',
  items: [
    {
      kind: 'flight',
      name: 'Бишкек -> Sharjah, ECONOM',
      dateFrom: CHECK_IN,
      dateTo: CHECK_IN,
      url: null,
      stopped: false,
    },
    {
      kind: 'hotel',
      name: 'Red Castle Hotel 4*, DELUXE SUITE/2ADL, ROOM ONLY',
      dateFrom: CHECK_IN,
      dateTo: CHECK_OUT,
      url: null,
      stopped: true,
    },
    {
      kind: 'excursion',
      name: 'Экскурсии: AE: Group Exc Sharjah City Tour',
      dateFrom: CHECK_IN,
      dateTo: CHECK_OUT,
      url: 'https://kompastour.com/kz/rus/excurs/uae/sharjah/',
      stopped: false,
    },
  ],
  there: [
    {
      date: CHECK_IN,
      number: 'G9313*',
      airline: 'AIR ARABIA PJSC SHARJAH',
      aircraft: 'AIRBUS-320',
      departure: { town: 'Бишкек', airport: null, code: 'BSZ', terminal: 'T1', time: '04:15' },
      arrival: { town: 'Sharjah', airport: null, code: 'SHJ', terminal: null, time: '06:55' },
      arrivalDayShift: 0,
      seats: 'yes',
      baggageKg: 20,
      handBaggageKg: 10,
    },
  ],
  back: null,
  extras: [
    {
      group: 'Трансфер',
      name: 'AE: Ind: a/p SHJ - Hotel',
      title: 'AE: Ind: a/p SHJ - Hotel (Red Castle Hotel)',
      price: 52,
      currency: 'USD',
      priceKgs: 4_547.4,
      required: true,
      dateFrom: CHECK_IN,
      dateTo: CHECK_IN,
      url: null,
    },
  ],
};

describe('«Подробнее о туре»: the package, the flights and the paid extras (stage 9, part 5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Who opened the card last: its tests click on. */
  let openedBy: ReturnType<typeof renderApp>['user'];

  /** The card of the offer of the results of a search, opened. */
  async function openCard(api: FetchMock) {
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    answerSearch(api);
    api.on('GET', `/offers/${OFFER_ID}`, {
      status: 200,
      body: { ...CARD, hotelCheckIn: bishkekDate(31), hotelCheckOut: null },
    });
    const { user } = renderApp('/search');
    await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
    await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
    await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
    await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
    await user.click(screen.getByRole('button', { name: 'Найти туры' }));
    await openVariant(user);
    openedBy = user;
    return within(await screen.findByRole('dialog', { name: 'Подробнее о туре' }));
  }

  it('shows what the tour includes by kinds, the flight there on a line, no flight back, the extras in short, the lines of the supplier in its block', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, { status: 200, body: CONTENTS });

    const dialog = await openCard(api);

    // «Что входит» by kinds; the days of a line only when they are not the tour's.
    const included = within(await dialog.findByRole('region', { name: 'Что входит' }));
    expect(
      await included.findByText(`Перелёт (${daysText(CHECK_IN, CHECK_IN)})`),
    ).toBeInTheDocument();
    expect(included.getByText('Проживание, стоп-продажа')).toBeInTheDocument();
    expect(included.getByText('Без питания (ROOM ONLY)')).toBeInTheDocument();
    expect(included.getByText('Экскурсия')).toBeInTheDocument();
    // The flight there on one line: the times, the date, the way, the airline, the baggage, the seats.
    const flights = within(dialog.getByRole('region', { name: 'Рейсы' }));
    expect(flights.getByText('04:15 → 06:55')).toBeInTheDocument();
    expect(flights.getByText(formatDay(CHECK_IN))).toBeInTheDocument();
    expect(flights.getByText('Бишкек (BSZ), терминал T1 → Sharjah (SHJ)')).toBeInTheDocument();
    expect(flights.getByText('AIR ARABIA PJSC SHARJAH · G9313* · AIRBUS-320')).toBeInTheDocument();
    expect(flights.getByText('багаж 20 кг, ручная кладь 10 кг')).toBeInTheDocument();
    expect(flights.getByText('места: есть')).toBeInTheDocument();
    expect(flights.getAllByText('Регулярный рейс').length).toBeGreaterThan(0);
    // No flight back said: «уточнит менеджер», no empty fields.
    expect(flights.getByText('Рейс и время уточнит менеджер')).toBeInTheDocument();
    // The paid extras in short: the name and the price, no hotel, no room.
    const extras = within(dialog.getByRole('region', { name: 'Платные доп. услуги' }));
    expect(extras.getByText('AE: Ind: a/p SHJ - Hotel')).toBeInTheDocument();
    expect(extras.getByText('обязательная')).toBeInTheDocument();
    expect(extras.getByText(/^52 USD/)).toBeInTheDocument();
    expect(extras.queryByText(/Red Castle Hotel/)).toBeNull();
    // The price: the total once, the required extra in words.
    const price = within(dialog.getByRole('region', { name: 'Цена за всех' }));
    expect(price.getByText('1 576,2 USD')).toBeInTheDocument();
    expect(
      price.getByText(
        'Включая обязательные доплаты: AE: Ind: a/p SHJ - Hotel — 52 USD. Тур без них — 1 524,2 USD',
      ),
    ).toBeInTheDocument();
    // The nights in the hotel with why.
    expect(
      dialog.getByText(
        `7 ночей в туре, 6 в отеле — ночной перелёт, заселение ${formatDay(bishkekDate(31))}`,
      ),
    ).toBeInTheDocument();
    // The lines of the supplier as it writes them: in its block, with their page.
    await openSupplier(openedBy, dialog);
    const supplier = within(dialog.getByRole('region', { name: 'Сведения поставщика' }));
    expect(
      supplier.getByText(`Перелёт: Бишкек -> Sharjah, ECONOM (${daysText(CHECK_IN, CHECK_IN)})`),
    ).toBeInTheDocument();
    expect(
      supplier.getByText(
        `Отель: Red Castle Hotel 4*, DELUXE SUITE/2ADL, ROOM ONLY (${daysText(CHECK_IN, CHECK_OUT)}), стоп-продажа`,
      ),
    ).toBeInTheDocument();
    expect(supplier.getByRole('link', { name: 'страница', hidden: true })).toHaveAttribute(
      'href',
      'https://kompastour.com/kz/rus/excurs/uae/sharjah/',
    );
    // The package of the owner's rule is not shown beside the supplier's.
    expect(
      dialog.queryByText('авиаперелёт туда и обратно · проживание · медицинская страховка'),
    ).toBeNull();
  });

  it('heads the flights of a day to choose from as possible ones when the supplier tells no one flight (stage 9, part 5b)', async () => {
    const api = signedIn();
    const leg = CONTENTS.there![0]!;
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 200,
      body: {
        ...CONTENTS,
        there: null,
        thereOptions: [
          leg,
          { ...leg, number: 'G9315', departure: { ...leg.departure, time: '22:40' } },
        ],
      },
    });

    const dialog = await openCard(api);

    const flights = within(await dialog.findByRole('region', { name: 'Рейсы' }));
    expect(
      await flights.findByText('Возможные рейсы туда (точный подтвердит туроператор)'),
    ).toBeInTheDocument();
    expect(flights.getByText('AIR ARABIA PJSC SHARJAH · G9313* · AIRBUS-320')).toBeInTheDocument();
    expect(flights.getByText('AIR ARABIA PJSC SHARJAH · G9315 · AIRBUS-320')).toBeInTheDocument();
    expect(flights.getByText('22:40 → 06:55')).toBeInTheDocument();
    // The way back is not said and has no options.
    expect(flights.getByText('Обратно')).toBeInTheDocument();
    expect(flights.getByText('Рейс и время уточнит менеджер')).toBeInTheDocument();
  });

  it('keeps the package of the owner when the supplier did not answer, with a retry', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 200,
      body: { status: 'unavailable', items: null, there: null, back: null, extras: null },
    });

    const dialog = await openCard(api);

    expect(
      await dialog.findByText('Состав пакета и рейсы сейчас не получены от поставщика.'),
    ).toBeInTheDocument();
    expect(
      dialog.getByText('авиаперелёт туда и обратно · проживание · медицинская страховка'),
    ).toBeInTheDocument();
    expect(dialog.getAllByRole('button', { name: 'Повторить' }).length).toBeGreaterThan(0);
  });

  it('keeps the package of the owner when the contents did not load, and tells so', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });

    const dialog = await openCard(api);

    expect(await dialog.findByText('Состав пакета и рейсы не загрузились.')).toBeInTheDocument();
    expect(
      dialog.getByText('авиаперелёт туда и обратно · проживание · медицинская страховка'),
    ).toBeInTheDocument();
    expect(dialog.queryByLabelText('Состав пакета и рейсы загружаются…')).toBeNull();
  });

  it('shows only the package of the owner when the supplier is off', async () => {
    const api = signedIn();
    api.on('GET', `/offers/${OFFER_ID}/contents`, {
      status: 200,
      body: { status: 'off', items: null, there: null, back: null, extras: null },
    });

    const dialog = await openCard(api);

    await waitFor(() => {
      expect(
        api.calls().some((call) => call.route === `GET /api/offers/${OFFER_ID}/contents`),
      ).toBe(true);
    });
    await waitFor(() => {
      expect(dialog.queryByLabelText('Состав пакета и рейсы загружаются…')).toBeNull();
    });
    expect(
      dialog.getByText('авиаперелёт туда и обратно · проживание · медицинская страховка'),
    ).toBeInTheDocument();
    expect(dialog.getByText('Рейс и время уточнит менеджер')).toBeInTheDocument();
    expect(
      dialog.queryByText('Состав пакета и рейсы сейчас не получены от поставщика.'),
    ).toBeNull();
    expect(dialog.queryByRole('button', { name: 'Повторить' })).toBeNull();
  });
});
