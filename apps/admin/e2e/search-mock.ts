/*
 * The answers of the API for the screenshots of «Поиск туров» (stage 10, part 58): the page is
 * shot without a database or a supplier — every request of the panel under `/api` is answered here
 * in the browser (Playwright's `page.route`), the photos of the hotels are drawn pictures. The data
 * is the owner's search of 2026-12-07 (Фукуок из Алматы, Kompas and Crystal Bay) made up: the
 * hotels with and without photos and descriptions, the names with the suppliers' litter, a variant
 * with children, required extras, several possible flights.
 */
import type { Page, Route } from '@playwright/test';

const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const NOW = '2026-12-07T05:00:00.000Z';
const MANAGER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d10',
  username: 'admin',
  name: 'Анна',
  role: 'admin',
  mustChangePassword: false,
};

const day = (offset: number): string => {
  const date = new Date(Date.UTC(2026, 11, 8 + offset));
  return date.toISOString().slice(0, 10);
};

const offerId = (n: number) => `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`;
const photo = (hotel: string, n: number) => `https://img.example/${hotel}/${n}.svg`;

interface HotelSeed {
  key: string;
  name: string;
  stars: number | null;
  resort: string;
  rating: number | null;
  reviews: number | null;
  photos: number;
  description: string | null;
  beachLine: 1 | 2 | 3 | null;
  agency: 'first' | 'listed' | null;
}

const HOTELS: HotelSeed[] = [
  {
    key: 'k:cuulong',
    name: 'Cuu Long Hotel Phu Quoc,',
    stars: 3,
    resort: 'Фукуок',
    rating: null,
    reviews: null,
    photos: 0,
    description: null,
    beachLine: null,
    agency: null,
  },
  {
    key: 'k:lotus',
    name: 'TTC Lotus Phu Quoc',
    stars: 4,
    resort: 'Дуонг Донг',
    rating: 8.6,
    reviews: 412,
    photos: 8,
    description:
      'Отель на первой линии пляжа Лонг Бич, в 10 минутах от ночного рынка Дуонг Донг. Открытый бассейн с видом на море, ресторан вьетнамской и европейской кухни, спа и фитнес-зал. Номера с балконами, многие с видом на закат.',
    beachLine: 1,
    agency: 'first',
  },
  {
    key: 'c:roulette',
    name: 'Combine Roulette 3* Phu Quoc Hotel',
    stars: 3,
    resort: 'Фукуок',
    rating: 7.4,
    reviews: 96,
    photos: 3,
    description: 'Небольшой городской отель в 600 м от пляжа, рядом кафе и магазины.',
    beachLine: 2,
    agency: null,
  },
  {
    key: 'k:roulette2',
    name: 'ROULETTE 3* PHU QUOC',
    stars: 3,
    resort: 'Фукуок',
    rating: null,
    reviews: null,
    photos: 1,
    description: null,
    beachLine: null,
    agency: null,
  },
  {
    key: 'k:seashells',
    name: 'Seashells Phu Quoc Hotel & Spa',
    stars: 5,
    resort: 'Дуонг Донг',
    rating: 9.1,
    reviews: 1830,
    photos: 8,
    description:
      'Отель у пляжа в центре Дуонг Донга: бассейн на крыше, спа, два ресторана, детский клуб. До аэропорта 15 минут.',
    beachLine: 1,
    agency: 'listed',
  },
  {
    key: 'c:novotel',
    name: 'Novotel Phu Quoc Resort',
    stars: 5,
    resort: 'Онг Ланг',
    rating: 8.9,
    reviews: 2210,
    photos: 6,
    description:
      'Курортный отель с собственным пляжем, тремя бассейнами и детской горкой. Территория с садом, теннисный корт, бесплатный шаттл в город.',
    beachLine: 1,
    agency: null,
  },
];

interface OfferSeed {
  n: number;
  hotel: string;
  supplier: 'kompas' | 'crystalbay';
  room: string;
  meal: string;
  price: number;
  offset: number;
  nights: number;
  childrenAges?: number[];
  flightKind: 'charter' | 'regular';
  program: string | null;
  hotelPlaces?: 'yes' | 'few' | 'request' | 'no' | 'unknown';
  there?: 'yes' | 'few' | 'request' | 'no' | 'unknown';
  back?: 'yes' | 'few' | 'request' | 'no' | 'unknown';
  extra?: number;
  /** The placement of the supplier (stage 10, part 73); none — DBL, or 2ADL+1CHD with a child. */
  placement?: string;
  /** How the children sleep, as the server reads the placement (stage 10, part 73). */
  childBed?: { bed: 'own' | 'shared'; children: number };
}

const OFFERS: OfferSeed[] = [
  {
    n: 1,
    hotel: 'k:cuulong',
    supplier: 'kompas',
    room: 'TWIN BUILDING ROOM - BLOCK',
    meal: 'BB',
    price: 1275.8,
    offset: 0,
    nights: 9,
    flightKind: 'charter',
    program: 'VN: Фукуок из Алматы (BLOCK: Scat)',
    hotelPlaces: 'few',
    there: 'yes',
    back: 'yes',
  },
  {
    n: 2,
    hotel: 'k:cuulong',
    supplier: 'kompas',
    room: 'DELUXE DOUBLE',
    meal: 'BB',
    price: 1390,
    offset: 0,
    nights: 9,
    flightKind: 'charter',
    program: 'VN: Фукуок из Алматы (BLOCK: Scat)',
    there: 'few',
    back: 'yes',
  },
  {
    n: 3,
    hotel: 'k:cuulong',
    supplier: 'kompas',
    room: 'TWIN BUILDING ROOM - BLOCK',
    meal: 'HB',
    price: 1512.4,
    offset: 2,
    nights: 9,
    flightKind: 'charter',
    program: 'VN: Фукуок из Алматы (BLOCK: Scat)',
    there: 'unknown',
    back: 'unknown',
  },
  {
    n: 4,
    hotel: 'k:lotus',
    supplier: 'kompas',
    room: 'Superior Garden View',
    meal: 'BB',
    price: 1909,
    offset: 0,
    nights: 9,
    flightKind: 'charter',
    program: 'VN: Фукуок из Алматы (BLOCK: Scat)',
    extra: 120,
  },
  {
    n: 5,
    hotel: 'k:lotus',
    supplier: 'crystalbay',
    room: 'Deluxe Ocean View',
    meal: 'BB',
    price: 2100,
    offset: 0,
    nights: 9,
    flightKind: 'regular',
    program: 'VN: Phu Quoc GDS',
    there: 'request',
    back: 'request',
  },
  {
    n: 6,
    hotel: 'k:lotus',
    supplier: 'kompas',
    room: 'Family Suite',
    meal: 'HB',
    price: 2730,
    offset: 2,
    nights: 9,
    childrenAges: [5],
    placement: '2+1(2-11,99)NO E-BED',
    childBed: { bed: 'shared', children: 1 },
    flightKind: 'charter',
    program: 'VN: Фукуок из Алматы (BLOCK: Scat)',
    hotelPlaces: 'request',
  },
  {
    n: 7,
    hotel: 'c:roulette',
    supplier: 'crystalbay',
    room: 'Standard',
    meal: 'RO',
    price: 1180,
    offset: 1,
    nights: 9,
    flightKind: 'charter',
    program: 'Phu Quoc charter',
    there: 'few',
    back: 'few',
  },
  {
    n: 8,
    hotel: 'k:roulette2',
    supplier: 'kompas',
    room: 'STANDARD DBL',
    meal: 'BB',
    price: 1240,
    offset: 1,
    nights: 9,
    flightKind: 'charter',
    program: 'VN: Фукуок из Алматы (BLOCK: Scat)',
  },
  {
    n: 9,
    hotel: 'k:seashells',
    supplier: 'kompas',
    room: 'Deluxe City View',
    meal: 'BB',
    price: 2480,
    offset: 0,
    nights: 9,
    flightKind: 'charter',
    program: 'VN: Фукуок из Алматы (BLOCK: Scat)',
    extra: 200,
  },
  {
    n: 10,
    hotel: 'c:novotel',
    supplier: 'crystalbay',
    room: 'Superior Garden Bungalow',
    meal: 'AI',
    price: 3120,
    offset: 0,
    nights: 9,
    flightKind: 'charter',
    program: 'Phu Quoc charter',
    hotelPlaces: 'few',
  },
  {
    n: 11,
    hotel: 'c:novotel',
    supplier: 'crystalbay',
    room: 'Deluxe Ocean Bungalow',
    meal: 'AI',
    price: 3560,
    offset: 0,
    nights: 9,
    flightKind: 'charter',
    program: 'Phu Quoc charter',
  },
];

const RATE = 87.5;
const SUPPLIER_NAMES = { kompas: 'Kompas', crystalbay: 'Crystal Bay' } as const;

const hotelOf = (key: string) => HOTELS.find((hotel) => hotel.key === key)!;

/** The placement of an offer: its own, else DBL — 2ADL+1CHD with a child. */
const placementOf = (seed: OfferSeed): string =>
  seed.placement ?? ((seed.childrenAges ?? []).length > 0 ? '2ADL+1CHD' : 'DBL');

function summary(seed: OfferSeed) {
  const hotel = hotelOf(seed.hotel);
  return {
    id: offerId(seed.n),
    supplier: seed.supplier,
    hotel: hotel.name,
    resort: hotel.resort,
    stars: hotel.stars,
    category: hotel.stars === null ? null : `${hotel.stars}*`,
    room: seed.room,
    meal: seed.meal,
    checkIn: day(seed.offset),
    nights: seed.nights,
    adults: 2,
    childrenAges: seed.childrenAges ?? [],
    price: seed.price,
    currency: 'USD',
    priceKgs: Math.round(seed.price * RATE * 100) / 100,
    kgsRate: RATE,
    hotelAvailability: seed.hotelPlaces ?? 'yes',
    flightThere: seed.there ?? 'yes',
    flightBack: seed.back ?? 'yes',
    instantConfirmation: seed.n === 4 ? true : null,
    hotelLink:
      hotel.photos > 0 ? `https://www.booking.com/hotel/vn/${hotel.key.slice(2)}.html` : null,
    tourLink: null,
  };
}

function charges(seed: OfferSeed) {
  const extra = seed.extra;
  return {
    status: extra === undefined ? 'none' : 'found',
    complete: true,
    total: seed.price + (extra ?? 0),
    currency: 'USD',
    required:
      extra === undefined
        ? []
        : [{ name: 'Гала-ужин 31.12', date: day(23), amount: extra, currency: 'USD' }],
    otherCurrency: [],
  };
}

const MEAL_CLASS: Record<string, string> = {
  RO: 'room_only',
  BB: 'breakfast',
  HB: 'half_board',
  FB: 'full_board',
  AI: 'all_inclusive',
};

const suppliers = [
  {
    supplier: 'kompas',
    name: 'Kompas',
    outcome: 'ok',
    requests: 2,
    offers: 7,
    narrowed: false,
    busy: false,
    error: null,
    skipReason: null,
  },
  {
    supplier: 'crystalbay',
    name: 'Crystal Bay',
    outcome: 'ok',
    requests: 2,
    offers: 4,
    narrowed: false,
    busy: false,
    error: null,
    skipReason: null,
  },
];

const QUERY = {
  departure: 'Алматы',
  country: 'Вьетнам',
  resorts: [],
  checkIn: { from: day(0), to: day(2) },
  nights: { from: 9, to: 9 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

const PANEL = {
  searchId: SEARCH_ID,
  query: QUERY,
  partial: false,
  searchedAt: NOW,
  suppliers,
  hotels: HOTELS.map((hotel) => ({
    key: hotel.key,
    name: hotel.name,
    stars: hotel.stars,
    category: hotel.stars === null ? null : `${hotel.stars}*`,
    resort: hotel.resort,
    rating: hotel.rating,
    reviews: hotel.reviews,
    photos: Array.from({ length: Math.min(hotel.photos, 8) }, (_, n) =>
      photo(hotel.key.slice(2), n + 1),
    ),
    description: hotel.description,
    agency: hotel.agency === null ? null : { mark: hotel.agency, note: null },
    beachLine: hotel.beachLine,
  })),
  offers: OFFERS.map((seed) => ({
    ...summary(seed),
    hotelKey: seed.hotel,
    flightKind: seed.flightKind,
    program: seed.program,
    flight: null,
    mealClass: MEAL_CLASS[seed.meal] ?? null,
    charges: null,
    placement: placementOf(seed),
    childBed: seed.childBed ?? null,
  })),
  truncated: false,
};

const RESULTS = {
  kind: 'results',
  searchId: SEARCH_ID,
  partial: false,
  cached: false,
  searchedAt: NOW,
  suppliers,
  total: OFFERS.length,
  offers: OFFERS.map(summary),
};

function details(seed: OfferSeed) {
  const kompas = seed.supplier === 'kompas';
  return {
    ...summary(seed),
    supplierName: SUPPLIER_NAMES[seed.supplier],
    foundAt: NOW,
    checkOut: day(seed.offset + seed.nights),
    hotelNights: kompas ? seed.nights - 1 : null,
    hotelCheckIn: kompas ? day(seed.offset + 1) : null,
    hotelCheckOut: kompas ? day(seed.offset + seed.nights) : null,
    tour: seed.program,
    programType: kompas ? 'Special' : 'Стандарт',
    placement: placementOf(seed),
    specialOffer: kompas ? 'ALA-PQC_129-spisok' : null,
    specialOfferUntil: null,
    earlyBooking: seed.n === 9,
    flight: null,
    departureTimes: kompas ? ['22:05', '23:20'] : [],
    packageItems: ['перелёт', 'трансфер', 'страховка'],
    hotelAttributes: seed.n === 4 ? ['Family'] : [],
    roomNote: null,
    mealNote: null,
    specialOfferNote: kompas ? 'К СПО: spisok' : null,
    note: null,
    cancelBefore: day(-10),
    cancelPenalty: kompas ? 150 : null,
    cancelPenaltyCurrency: kompas ? 'USD' : null,
    receivingParty: kompas ? 'Vietnam DMC' : null,
    hotelUrl: null,
    tourUrl: null,
    bookable: true,
  };
}

const leg = (
  date: string,
  number: string,
  from: [string, string, string],
  to: [string, string, string],
  shift = 0,
  seats = 'yes',
) => ({
  date,
  number,
  airline: 'Scat',
  aircraft: 'Boeing 737-800',
  departure: { town: from[0], airport: null, code: from[1], terminal: null, time: from[2] },
  arrival: { town: to[0], airport: null, code: to[1], terminal: null, time: to[2] },
  arrivalDayShift: shift,
  seats,
  baggageKg: 20,
  handBaggageKg: 5,
});

function contents(seed: OfferSeed) {
  const start = day(seed.offset);
  const end = day(seed.offset + seed.nights);
  const kompas = seed.supplier === 'kompas';
  return {
    status: 'found',
    items: [
      {
        kind: 'flight',
        name: 'Алматы - Фукуок - Алматы, эконом',
        dateFrom: start,
        dateTo: end,
        url: null,
        stopped: false,
      },
      {
        kind: 'hotel',
        name: `${hotelOf(seed.hotel).name} / ${seed.room} / ${seed.meal}`,
        dateFrom: day(seed.offset + 1),
        dateTo: end,
        url: null,
        stopped: false,
      },
      {
        kind: 'transfer',
        name: 'Трансфер: VN: Group аэропорт Фукуок - отель - аэропорт Фукуок.',
        dateFrom: start,
        dateTo: end,
        url: null,
        stopped: false,
      },
      {
        kind: 'insurance',
        name: 'Медицинская страховка 30 000 USD',
        dateFrom: start,
        dateTo: end,
        url: null,
        stopped: false,
      },
      {
        kind: 'fee',
        name: 'Гарантированный Взнос (Туркод): ТУРКОД',
        dateFrom: start,
        dateTo: start,
        url: 'https://kompastour.com/turkod',
        stopped: false,
      },
    ],
    there: kompas
      ? null
      : [leg(start, 'VJ 4521', ['Алматы', 'ALA', '22:05'], ['Фукуок', 'PQC', '06:40'], 1)],
    back: kompas
      ? null
      : [leg(end, 'VJ 4522', ['Фукуок', 'PQC', '08:10'], ['Алматы', 'ALA', '14:55'])],
    ...(kompas
      ? {
          thereOptions: [
            leg(start, 'DV 7351', ['Алматы', 'ALA', '22:05'], ['Фукуок', 'PQC', '06:20'], 1, 'yes'),
            leg(
              start,
              'DV 7355',
              ['Алматы', 'ALA', '23:20'],
              ['Фукуок', 'PQC', '07:35'],
              1,
              'unknown',
            ),
          ],
          backOptions: [
            leg(end, 'DV 7352', ['Фукуок', 'PQC', '08:00'], ['Алматы', 'ALA', '14:30'], 0, 'yes'),
            leg(end, 'DV 7356', ['Фукуок', 'PQC', '09:15'], ['Алматы', 'ALA', '15:45'], 0, 'few'),
          ],
        }
      : {}),
    extras: [
      ...(seed.extra === undefined
        ? []
        : [
            {
              group: 'Обязательные',
              name: 'Гала-ужин',
              title: `Гала-ужин 31.12 / ${hotelOf(seed.hotel).name} / ${seed.room} / ${seed.meal}`,
              price: seed.extra,
              currency: 'USD',
              priceKgs: seed.extra * RATE,
              required: true,
              dateFrom: day(23),
              dateTo: day(23),
              url: null,
            },
          ]),
      {
        group: 'Экскурсии',
        name: 'Остров Хон Тхом',
        title: `Экскурсия Остров Хон Тхом / ${hotelOf(seed.hotel).name} / ${seed.room} / ${seed.meal}`,
        price: 45,
        currency: 'USD',
        priceKgs: 45 * RATE,
        required: false,
        dateFrom: null,
        dateTo: null,
        url: null,
      },
      {
        group: 'Трансфер',
        name: 'Индивидуальный трансфер',
        title: `Индивидуальный трансфер аэропорт - ${hotelOf(seed.hotel).name}`,
        price: 30,
        currency: 'USD',
        priceKgs: 30 * RATE,
        required: false,
        dateFrom: null,
        dateTo: null,
        url: null,
      },
    ],
  };
}

const AMENITIES = [
  { group: 'Общая информация', name: 'Год постройки', value: '2016' },
  { group: 'Общая информация', name: 'Реновация', value: '2023' },
  { group: 'Пляж', name: 'Песчаный пляж', value: null },
  { group: 'Пляж', name: 'Шезлонги и зонтики', value: null },
  { group: 'Пляж', name: 'До пляжа (м)', value: '50' },
  { group: 'Бассейн', name: 'Открытый бассейн', value: null },
  { group: 'Бассейн', name: 'Детский бассейн', value: null },
  { group: 'Услуги', name: 'Wi-Fi', value: null },
  { group: 'Услуги', name: 'Прачечная (платно)', value: null },
  { group: 'Для детей', name: 'Детский клуб', value: null },
  { group: 'Для детей', name: 'Детская площадка', value: null },
  { group: 'Питание', name: 'Ресторан', value: null },
  { group: 'Питание', name: 'Бар у бассейна', value: null },
  { group: 'В номере', name: 'Кондиционер', value: null },
  { group: 'В номере', name: 'Сейф', value: null },
  { group: 'В номере', name: 'Балкон', value: null },
  { group: 'Развлечения', name: 'Спа-центр', value: null },
  { group: null, name: 'Вид: Гарантия', value: null },
];

function hotelInfo(seed: OfferSeed) {
  const hotel = hotelOf(seed.hotel);
  const links = {
    customer:
      hotel.photos > 0 ? `https://www.booking.com/hotel/vn/${hotel.key.slice(2)}.html` : null,
    booking:
      hotel.photos > 0 ? `https://www.booking.com/hotel/vn/${hotel.key.slice(2)}.html` : null,
    bookingStatus: hotel.photos > 0 ? 'found' : 'pending',
    page: null,
    tour: null,
    pageRejected: null,
  };
  if (hotel.photos === 0) {
    return {
      status: 'unavailable',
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
      links,
    };
  }
  return {
    status: 'found',
    description: `${hotel.description ?? ''}\n\nОтель открыт в 2016 году, реновация - 2023. Территория 2 га, 180 номеров в трёх корпусах.`,
    location: 'Первая линия, 10 минут до ночного рынка, 15 минут до аэропорта',
    transfer: '15 минут',
    address: 'Тран Хынг Дао 118, Дуонг Донг, Фукуок',
    amenities: AMENITIES,
    photos: Array.from({ length: Math.max(hotel.photos, 12) }, (_, n) => ({
      url: photo(hotel.key.slice(2), n + 1),
      note: n === 0 ? 'Главный корпус' : null,
    })),
    fetchedAt: NOW,
    source: 'page',
    rooms: [
      {
        name: 'Superior Garden View',
        text: '32 м², вид на сад, одна большая или две кровати',
        inRoom: ['Кондиционер', 'Сейф', 'Мини-бар (платно)'],
      },
      {
        name: 'Deluxe Ocean View',
        text: '38 м², вид на море, балкон',
        inRoom: ['Кондиционер', 'Ванна'],
      },
    ],
    notes: 'Заселение с 14:00, выезд до 12:00. Депозит 50 USD при заселении.',
    links,
  };
}

const COLORS = [
  '#3b82f6',
  '#0ea5e9',
  '#14b8a6',
  '#f59e0b',
  '#8b5cf6',
  '#ef4444',
  '#22c55e',
  '#64748b',
];

function picture(path: string): string {
  const n = Number(/(\d+)\.svg$/.exec(path)?.[1] ?? '1');
  const color = COLORS[(n + path.length) % COLORS.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="533" viewBox="0 0 800 533"><rect width="800" height="533" fill="${color}"/><circle cx="640" cy="120" r="60" fill="#fde68a" opacity="0.8"/><path d="M0 400 Q200 320 400 400 T800 400 V533 H0Z" fill="#ffffff" opacity="0.35"/><text x="40" y="490" font-family="sans-serif" font-size="40" fill="#fff">${path.split('/').slice(-2).join(' ')}</text></svg>`;
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const seedOf = (id: string) => OFFERS.find((seed) => offerId(seed.n) === id);

/** Answers the panel's requests under `/api` and the pictures of the hotels. */
export async function installSearchMock(page: Page): Promise<void> {
  await page.route('https://img.example/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      body: picture(new URL(route.request().url()).pathname),
    }),
  );
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace(/^\/api/, '');
      const method = route.request().method();
      if (path === '/events') return route.abort();
      if (path === '/auth/me') return json(route, MANAGER);
      if (path === '/alerts') return json(route, { alerts: [], heldMessages: 0, system: [] });
      if (path === '/search/options') {
        const departure = url.searchParams.get('departure');
        const country = url.searchParams.get('country');
        return json(route, {
          departures: ['Алматы', 'Бишкек', 'Ош', 'Астана'],
          countries: departure === null ? [] : ['Вьетнам', 'Таиланд', 'Турция', 'ОАЭ', 'Египет'],
          resorts:
            country === null ? [] : ['Фукуок', 'Дуонг Донг', 'Онг Ланг', 'Нячанг', 'Камрань'],
          meals: ['RO', 'BB', 'HB', 'FB', 'AI', 'UAI'],
          stars: country === null ? [] : [3, 4, 5],
          suppliers: [
            { code: 'kompas', name: 'Kompas' },
            { code: 'crystalbay', name: 'Crystal Bay' },
          ],
          unavailable: null,
        });
      }
      if (path === '/search/departure-dates') return json(route, departureDates());
      if (path === '/search/departure-prices') {
        return json(route, departurePrices(url.searchParams.get('month')));
      }
      if (path === '/search/budget-currencies')
        return json(route, { currencies: ['KGS', 'USD', 'EUR'] });
      if (path === '/search/hotel-list') {
        return json(route, {
          hotels: HOTELS.map((hotel) => ({
            key: hotel.key,
            name: hotel.name,
            stars: hotel.stars === null ? null : `${hotel.stars}*`,
            resort: hotel.resort,
            aliases: [],
            agency: hotel.agency,
            at: [
              { supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01', hotelExternalId: hotel.key },
            ],
          })),
          truncated: false,
        });
      }
      if (path.startsWith('/search/progress/')) return json(route, { suppliers });
      if (path === '/search' && method === 'POST') return json(route, RESULTS);
      if (path === `/searches/${SEARCH_ID}/panel`) return json(route, PANEL);
      if (path === `/searches/${SEARCH_ID}/charges`) {
        const body = JSON.parse(route.request().postData() ?? '{}') as { offerIds?: string[] };
        return json(route, {
          charges: Object.fromEntries(
            (body.offerIds ?? []).flatMap((id) => {
              const seed = seedOf(id);
              return seed === undefined ? [] : [[id, charges(seed)]];
            }),
          ),
        });
      }
      const offerMatch = /^\/offers\/([0-9a-f-]{36})(\/[a-z-]+)?$/.exec(path);
      const seed = offerMatch === null ? undefined : seedOf(offerMatch[1]!);
      if (offerMatch !== null && seed !== undefined) {
        const tail = offerMatch[2] ?? '';
        if (tail === '') return json(route, details(seed));
        if (tail === '/contents') return json(route, contents(seed));
        if (tail === '/hotel') return json(route, hotelInfo(seed));
        if (tail === '/recheck') {
          return json(route, {
            offerId: offerId(seed.n),
            status: 'same',
            price: seed.price,
            currency: 'USD',
            newPrice: seed.price,
            newCurrency: 'USD',
            newPriceKgs: null,
            kgsRate: RATE,
            error: null,
            checkedAt: NOW,
          });
        }
        if (tail === '/supplier-link') {
          return json(route, supplierLink(seed));
        }
      }
      if (path === '/offers/client-text' && method === 'POST') {
        // «Скопировать только отель» (stage 10, part 73): the block of the hotel alone.
        const body = JSON.parse(route.request().postData() ?? '{}') as { hotelsOnly?: boolean };
        return json(route, { text: body.hotelsOnly === true ? HOTEL_TEXT : CLIENT_TEXT });
      }
      // Anything else of the layout: empty, as a fresh database answers.
      return json(route, {}, 404);
    },
  );
}

/**
 * The days with departures of the calendar (stage 10, part 74): from today on, four days of each
 * week for ten weeks — the date «по» of a fresh form (a week on) among them; each of the four kinds
 * of seats every week (part 75): seats, not told, few, none.
 */
function departureDates() {
  const now = new Date();
  const kinds: Record<number, string> = { 0: 'seats', 2: 'unknown', 3: 'few', 4: 'none' };
  const days: { date: string; seats: string }[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    const seats = kinds[offset % 7];
    if (seats === undefined) continue;
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    );
    days.push({ date: date.toISOString().slice(0, 10), seats });
  }
  return {
    dates: days.map((day) => day.date),
    days,
    suppliers: [
      { supplier: 'kompas', name: 'Kompas', ok: true },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
    ],
  };
}

/**
 * The prices of the days of a month (stage 10, part 77) over the days of departureDates: a tour on
 * the days with seats and with few, on every other day whose seats are not told, and on a day of
 * each week without a day of departure — in som; none on a day without seats; the other days with
 * departures without a tour (grey), every other of them not checked (part 79: dashed); what Kompas
 * read, as an administrator sees it.
 */
function departurePrices(month: string | null) {
  const now = new Date();
  const days: {
    date: string;
    price: number;
    currency: string;
    priceKgs: number | null;
    nights: number;
    supplier: string;
  }[] = [];
  const unchecked: string[] = [];
  for (let offset = 1; offset <= 70; offset += 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset),
    )
      .toISOString()
      .slice(0, 10);
    if (date.slice(0, 7) !== month) continue;
    const kind = offset % 7;
    // Not checked (part 79): by a range of a few days the supplier priced none of them.
    if ((kind === 2 && offset % 4 === 1) || (kind === 4 && offset % 2 === 0)) unchecked.push(date);
    if (kind === 0 || kind === 3 || (kind === 2 && offset % 2 === 0)) {
      days.push({
        date,
        price: 890 + ((offset * 37) % 700),
        currency: 'USD',
        priceKgs: null,
        nights: 7,
        supplier: offset % 3 === 0 ? 'crystalbay' : 'kompas',
      });
    } else if (kind === 5) {
      const price = 98_000 + offset * 250;
      days.push({ date, price, currency: 'KGS', priceKgs: price, nights: 9, supplier: 'kompas' });
    }
  }
  return {
    month,
    days,
    suppliers: [
      {
        supplier: 'kompas',
        name: 'Kompas',
        ok: true,
        counts: {
          rows: days.length + unchecked.length + 2,
          dropped: unchecked.length + 2,
          topUps: Math.min(6, unchecked.length + 2),
          toppedUp: 0,
          unchecked: unchecked.length,
        },
      },
      { supplier: 'crystalbay', name: 'Crystal Bay', ok: true },
    ],
    unchecked,
  };
}

const CLIENT_TEXT = [
  '08.12.2026-17.12.2026',
  'Фукуок из Алматы',
  'В стоимость входит:',
  '✈️ перелёт Scat, чартер',
  '🏨 проживание',
  '🚗 трансфер',
  '➕ страховка',
  '🍽️ завтраки',
  '📆 9 ночей',
  '👫 2 взрослых',
  '💰 цены актуальны на момент просчёта',
  '',
  'Cuu Long Hotel Phu Quoc 3* (Фукуок)',
  'BB    TWIN BUILDING ROOM - BLOCK / DBL',
  '1 275,80 USD',
].join('\n');

/** The block of the hotel alone (stage 10, part 73): CLIENT_TEXT without its head. */
const HOTEL_TEXT = [
  'Cuu Long Hotel Phu Quoc 3* (Фукуок)',
  'BB    TWIN BUILDING ROOM - BLOCK / DBL',
  '1 275,80 USD',
].join('\n');

function supplierLink(seed: OfferSeed) {
  return {
    url:
      seed.supplier === 'kompas'
        ? `https://online.kz.kompastour.com/search_tour?TOWNFROMINC=912&STATEINC=32&TOURINC=0&CHECKIN_BEG=20261208&CHECKIN_END=20261208&NIGHTS_FROM=9&NIGHTS_TILL=9&ADULT=2&CHILD=0&CURRENCY=2&HOTELS_ANY=0&HOTELS=20851&DOLOAD=1`
        : `https://booking.crystalbay.com/search_tour?TOWNFROMINC=2010&STATEINC=43&TOURINC=124&CHECKIN_BEG=20261208&CHECKIN_END=20261208&NIGHTS_FROM=9&NIGHTS_TILL=9&ADULT=2&CHILD=0&CURRENCY=2&HOTELS_ANY=0&HOTELS=219&DOLOAD=1`,
    missing: null,
    choose: { room: seed.room, meal: seed.meal },
  };
}
