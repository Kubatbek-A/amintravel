import type { HotelPhoto, HotelPhotoReading, HotelRoom, PriorityHotel } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import { formatDateTime } from '../format.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const HOTEL_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b01';
const ROOM = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8c01';
const FAMILY = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8c02';
const photoId = (n: number) => `019244c8-9f2e-7f1a-8a5b-6d6a5e2c8d0${n}`;

const HOTEL: PriorityHotel = {
  id: HOTEL_ID,
  country: 'ОАЭ',
  resort: 'Дубай',
  name: 'Stella Di Mare Dubai Marina',
  kind: 'hotel',
  aliases: [],
  segment: null,
  first: true,
  last: false,
  adultsOnlyFrom: null,
  beachLine: null,
  note: null,
  active: true,
  found: 1,
  createdAt: AT,
  updatedAt: AT,
};

const photo = (n: number, overrides: Partial<HotelPhoto> = {}): HotelPhoto => ({
  id: photoId(n),
  kind: 'hotel',
  caption: null,
  position: n,
  source: 'booking',
  roomId: null,
  hidden: false,
  edited: false,
  size: 1000,
  url: `/api/hotel-photos/${photoId(n)}`,
  createdAt: AT,
  ...overrides,
});

/** The general ones in the order of their kinds, then those of the types of rooms. */
const PHOTOS: HotelPhoto[] = [
  photo(1, { caption: 'Отель' }),
  photo(2, { caption: 'Отель' }),
  photo(3, { kind: 'beach', caption: 'Пляж', edited: true }),
  photo(4, { kind: 'pool', caption: 'Бассейн', hidden: true }),
  photo(5, { kind: 'room', roomId: ROOM, caption: 'Двухместный номер Делюкс' }),
  photo(6, { kind: 'room', roomId: ROOM, caption: 'Двухместный номер Делюкс', source: 'own' }),
];

const room = (overrides: Partial<HotelRoom>): HotelRoom => ({
  id: ROOM,
  name: 'Двухместный номер Делюкс',
  typeName: 'Двухместный с 1 кроватью',
  adults: 2,
  children: null,
  guests: null,
  area: 32,
  beds: [[{ kind: 'EXTRA_LARGE_DOUBLE_BED', count: 1 }]],
  extraBeds: null,
  cots: null,
  categories: ['single', 'double'],
  readAt: AT,
  ...overrides,
});
const ROOMS: HotelRoom[] = [
  room({}),
  room({
    id: FAMILY,
    name: 'Семейный номер',
    typeName: 'Семейный',
    adults: 4,
    children: 3,
    guests: 7,
    area: 48.5,
    beds: [
      [{ kind: 'SINGLE_BED', count: 2 }],
      [
        { kind: 'LARGE_DOUBLE_BED', count: 1 },
        { kind: 'SOFA_BED', count: 1 },
      ],
    ],
    extraBeds: 1,
    cots: 1,
    categories: ['triple', 'family', 'extra_bed'],
  }),
];

const READING: HotelPhotoReading = {
  enabled: true,
  job: null,
  hotels: { read: 12, waiting: 365 },
  links: { total: 377, linked: 3, waiting: 340, searched: 4, unmatched: 30 },
  progress: null,
  startsAt: null,
  linkSearch: null,
  folder: { usedBytes: 52 * 1024 * 1024, limitBytes: 6000 * 1024 * 1024 },
  nights: [
    {
      startedAt: '2026-12-08T19:00:00.000Z',
      finishedAt: '2026-12-08T21:30:00.000Z',
      verdict: 'bad',
      stopped: 'check',
      switchedOff: false,
      queued: 377,
      opened: 13,
      ok: 12,
      failed: 0,
      unknown: 0,
      checks: 1,
      rooms: 140,
      roomPhotos: 410,
      kinds: { hotel: 24, beach: 10, pool: 12 },
      fetched: 456,
      asked: 30,
      usedBytes: 52 * 1024 * 1024,
    },
  ],
};

/** «Отели турфирмы» with one hotel, its photos and types of rooms. */
function withPhotos(api: FetchMock): FetchMock {
  api.on('GET', '/priority-hotels', {
    status: 200,
    body: { hotels: [HOTEL], total: 1, nextOffset: null, countries: ['ОАЭ'] },
  });
  api.on('GET', `/priority-hotels/${HOTEL_ID}/photos`, { status: 200, body: { photos: PHOTOS } });
  api.on('GET', `/priority-hotels/${HOTEL_ID}/rooms`, { status: 200, body: { rooms: ROOMS } });
  return api;
}

function admin(): FetchMock {
  const api = signedIn(MANAGER);
  api.on('GET', '/usage/today', {
    status: 200,
    body: {
      date: '2026-12-08',
      enabled: true,
      model: 'gpt-6-luna',
      effort: 'low',
      spentUsd: 0,
      dailyBudgetUsd: 5,
      budgetSpent: false,
      waiting: { noKey: 0, budget: 0 },
    },
  });
  return withPhotos(api);
}

const puts = (api: FetchMock, path: string) =>
  api.calls().filter((call) => call.route === `PUT /api/priority-hotels/${HOTEL_ID}/photos${path}`);

/**
 * The photos of a hotel of «Отели турфирмы» and its types of rooms from Booking.com, and the
 * reading of Booking.com (stage 10, part 72; task 12, items 25, 28).
 */
describe('the photos and the rooms of a hotel of «Отели турфирмы»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a manager the general photos by kind and each type of room with what it holds, its beds and categories; the source of each photo', async () => {
    withPhotos(signedIn(STAFF));
    const { user } = renderApp('/ai/hotels');

    await user.click(await screen.findByText('Stella Di Mare Dubai Marina'));
    const dialog = await screen.findByRole('dialog', {
      name: 'Фото и номера: Stella Di Mare Dubai Marina',
    });
    const general = await within(dialog).findByRole('region', { name: 'Общие фото' });
    expect(within(general).getByText('Отель · 2')).toBeInTheDocument();
    expect(within(general).getByText('Пляж · 1')).toBeInTheDocument();
    expect(within(general).getByText('Бассейн · 1')).toBeInTheDocument();
    const beach = within(general).getByRole('article', { name: 'Фото 3' });
    expect(within(beach).getByText('Booking')).toBeInTheDocument();
    expect(within(beach).getByText('исправлено')).toBeInTheDocument();
    const pool = within(general).getByRole('article', { name: 'Фото 4' });
    expect(within(pool).getByText('скрыто')).toBeInTheDocument();

    const family = within(dialog).getByRole('region', { name: 'Семейный номер' });
    expect(
      within(family).getByText(
        'взрослых: 4 · детей: 3 · всего гостей: 7 · 48,5 м² · 2 × односпальная кровать или 1 × большая двуспальная кровать + 1 × диван-кровать · доп. кроватей: 1 · детских кроваток: 1',
        { exact: false },
      ),
    ).toBeInTheDocument();
    for (const category of ['на 3', 'с детьми', 'с доп. кроватью']) {
      expect(within(family).getByText(category)).toBeInTheDocument();
    }
    expect(within(family).getByText('Фото этого номера нет.')).toBeInTheDocument();
    const deluxe = within(dialog).getByRole('region', { name: 'Двухместный номер Делюкс' });
    expect(
      within(deluxe).getByText('взрослых: 2 · 32 м² · 1 × очень большая двуспальная кровать'),
    ).toBeInTheDocument();
    expect(
      within(within(deluxe).getByRole('article', { name: 'Фото 6' })).getByText('Своё'),
    ).toBeInTheDocument();
    // No upload of the agency's own photos (the owner, 2026-12-08).
    expect(within(dialog).queryByRole('button', { name: /Загрузить/ })).toBeNull();
  });

  it('changes what a photo shows, moves it to a type of room, captions it, hides it and shows it again', async () => {
    const api = withPhotos(signedIn(STAFF));
    api.on('PUT', `/priority-hotels/${HOTEL_ID}/photos/${photoId(1)}`, {
      status: 200,
      body: photo(1, { kind: 'bar', edited: true }),
    });
    api.on('PUT', `/priority-hotels/${HOTEL_ID}/photos/${photoId(4)}`, {
      status: 200,
      body: photo(4, { kind: 'pool', edited: true }),
    });
    const { user } = renderApp('/ai/hotels');
    await user.click(
      await screen.findByRole('button', { name: 'Фото и номера «Stella Di Mare Dubai Marina»' }),
    );
    const dialog = await screen.findByRole('dialog');
    const first = await within(dialog).findByRole('article', { name: 'Фото 1' });

    await user.selectOptions(
      within(first).getByRole('combobox', { name: 'Вид или тип номера' }),
      'kind:bar',
    );
    await user.selectOptions(
      within(first).getByRole('combobox', { name: 'Вид или тип номера' }),
      `room:${FAMILY}`,
    );
    await user.clear(within(first).getByRole('textbox', { name: 'Подпись' }));
    await user.type(within(first).getByRole('textbox', { name: 'Подпись' }), 'Вид на марину');
    await user.tab();
    const pool = within(dialog).getByRole('article', { name: 'Фото 4' });
    await user.click(within(pool).getByRole('button', { name: 'Вернуть фото 4' }));

    await waitFor(() => expect(puts(api, `/${photoId(4)}`)).toHaveLength(1));
    expect(puts(api, `/${photoId(1)}`).map((call) => call.body)).toEqual([
      { kind: 'bar', caption: 'Отель', roomId: null },
      { kind: 'room', caption: 'Отель', roomId: FAMILY },
      { kind: 'hotel', caption: 'Вид на марину', roomId: null },
    ]);
    expect(puts(api, `/${photoId(4)}`)[0]!.body).toEqual({
      kind: 'pool',
      caption: 'Бассейн',
      roomId: null,
      hidden: false,
    });
  });

  it('moves a photo among those of its kind and of its type of room only', async () => {
    const api = withPhotos(signedIn(STAFF));
    api.on('PUT', `/priority-hotels/${HOTEL_ID}/photos/order`, {
      status: 200,
      body: { photos: PHOTOS },
    });
    const { user } = renderApp('/ai/hotels');
    await user.click(await screen.findByText('Stella Di Mare Dubai Marina'));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('article', { name: 'Фото 1' });

    // The first of the hotel's has none before it; the beach is the only one of its kind.
    expect(within(dialog).getByRole('button', { name: 'Фото 1 — раньше' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Фото 3 — позже' })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: 'Фото 1 — позже' }));
    await user.click(within(dialog).getByRole('button', { name: 'Фото 6 — раньше' }));

    await waitFor(() => expect(puts(api, '/order')).toHaveLength(2));
    expect(puts(api, '/order').map((call) => call.body)).toEqual([
      { ids: [photoId(2), photoId(1), photoId(3), photoId(4)] },
      { ids: [photoId(6), photoId(5)] },
    ]);
  });

  it('shows an administrator the reading of Booking.com and reads now at a click; not twice while it waits', async () => {
    const api = admin();
    api.on('GET', '/hotel-photos/reading', { status: 200, body: READING });
    api.on('POST', '/hotel-photos/reading/run', { status: 200, body: { status: 'queued' } });
    const { user } = renderApp('/ai/hotels');

    const block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    expect(within(block).getByText('Включено')).toBeInTheDocument();
    expect(within(block).getByText('Прочитано отелей: 12, ждут чтения: 365')).toBeInTheDocument();
    expect(within(block).getByText('Папка фото: 52 МБ из 6 000 МБ')).toBeInTheDocument();
    const nights = within(block).getByRole('table', { name: 'Проходы чтения Booking' });
    const [, night] = within(nights).getAllByRole('row');
    expect(within(night!).getByText('Плохо')).toBeInTheDocument();
    expect(within(night!).getByText('остановлено: проверка «не робот»')).toBeInTheDocument();
    expect(within(night!).getByText('46')).toBeInTheDocument();

    api.on('GET', '/hotel-photos/reading', { status: 200, body: { ...READING, job: 'queued' } });
    await user.click(within(block).getByRole('button', { name: 'Прочитать сейчас' }));

    expect(await within(block).findByText('Чтение поставлено в очередь.')).toBeInTheDocument();
    expect(await within(block).findByText('Чтение в очереди')).toBeInTheDocument();
    expect(within(block).getByRole('button', { name: 'Прочитать сейчас' })).toBeDisabled();
    expect(
      api.calls().filter((call) => call.route === 'POST /api/hotel-photos/reading/run'),
    ).toHaveLength(1);
  });

  it('says what the reading does now and why the searches of the links stop (stage 10, part 82)', async () => {
    const api = admin();
    api.on('GET', '/hotel-photos/reading', {
      status: 200,
      body: {
        ...READING,
        job: 'running',
        progress: { startedAt: '2026-12-09T05:00:00Z', done: 40, of: 186 },
        linkSearch: { left: 111, stopped: 'limit' },
      },
    });
    const { unmount } = renderApp('/ai/hotels');
    let block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    expect(
      within(block).getByText(
        `Сейчас читает: прочитано 40 из 186 этого прохода (начат ${formatDateTime('2026-12-09T05:00:00Z')})`,
      ),
    ).toBeInTheDocument();
    expect(
      within(block).getByText(
        'Поиск ссылок: осталось 111 — остановлен: дневной предел поисков исчерпан сегодня, продолжится завтра',
      ),
    ).toBeInTheDocument();
    unmount();

    api.on('GET', '/hotel-photos/reading', {
      status: 200,
      body: {
        ...READING,
        job: 'queued',
        startsAt: '2026-12-09T06:00:00Z',
        linkSearch: { left: 0, stopped: null },
      },
    });
    const queued = renderApp('/ai/hotels');
    block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    expect(
      within(block).getByText(
        `Чтение в очереди, начнётся в ${formatDateTime('2026-12-09T06:00:00Z')}`,
      ),
    ).toBeInTheDocument();
    expect(within(block).getByText('Поиск ссылок: искать нечего')).toBeInTheDocument();
    queued.unmount();

    api.on('GET', '/hotel-photos/reading', {
      status: 200,
      body: { ...READING, linkSearch: { left: 5, stopped: null } },
    });
    renderApp('/ai/hotels');
    block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    expect(
      within(block).getByText(
        'Сейчас не читает; следующее — ночью в 01:00 или по кнопке «Прочитать сейчас»',
      ),
    ).toBeInTheDocument();
    expect(
      within(block).getByText(
        'Поиск ссылок: осталось 5 — ищутся ночью и по кнопке «Найти ссылки Booking»',
      ),
    ).toBeInTheDocument();
  });

  it('says the reading goes on already; shows no block to a manager', async () => {
    const api = admin();
    api.on('GET', '/hotel-photos/reading', { status: 200, body: READING });
    api.on('POST', '/hotel-photos/reading/run', { status: 200, body: { status: 'already' } });
    const { user } = renderApp('/ai/hotels');
    const block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    await user.click(within(block).getByRole('button', { name: 'Прочитать сейчас' }));
    expect(
      await within(block).findByText('Чтение уже идёт или стоит в очереди.'),
    ).toBeInTheDocument();
  });

  it('shows an administrator why there is little to read and searches the links of the list at a click (stage 10, part 76)', async () => {
    const api = admin();
    api.on('GET', '/hotel-photos/reading', { status: 200, body: READING });
    api.on('POST', '/hotel-photos/reading/links', {
      status: 200,
      body: { status: 'queued', ...READING.links, queued: 340, reading: 'queued' },
    });
    const { user } = renderApp('/ai/hotels');
    const block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    expect(
      within(block).getByText(
        'Отелей списка в странах чтения: 377 · со ссылкой Booking: 3 · ждут поиска ссылки: 340 · искали, не нашли: 4 · нет в каталоге поставщиков: 30',
      ),
    ).toBeInTheDocument();

    await user.click(within(block).getByRole('button', { name: 'Найти ссылки Booking' }));
    expect(
      await within(block).findByText(
        'Поиск ссылок поставлен в очередь, отелей: 340 (ждут поиска: 340; со ссылкой: 3; искали, не нашли: 4; нет в каталоге поставщиков: 30). Чтение страниц поставлено через час.',
      ),
    ).toBeInTheDocument();
    expect(
      api.calls().filter((call) => call.route === 'POST /api/hotel-photos/reading/links'),
    ).toHaveLength(1);
  });

  it('says why no link is searched; no button with nothing to search', async () => {
    const api = admin();
    api.on('GET', '/hotel-photos/reading', { status: 200, body: READING });
    api.on('POST', '/hotel-photos/reading/links', {
      status: 200,
      body: { status: 'off', ...READING.links, queued: 0, reading: null },
    });
    const { user, unmount } = renderApp('/ai/hotels');
    let block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    await user.click(within(block).getByRole('button', { name: 'Найти ссылки Booking' }));
    expect(
      await within(block).findByText(
        'Поиск ссылок выключен в настройках (Отели → «Запросы к Booking.com» или «Искать ссылки на Booking.com») или дневной предел поисков — 0.',
      ),
    ).toBeInTheDocument();
    unmount();

    api.on('GET', '/hotel-photos/reading', {
      status: 200,
      body: { ...READING, links: { ...READING.links!, waiting: 0 } },
    });
    renderApp('/ai/hotels');
    block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    expect(within(block).getByRole('button', { name: 'Найти ссылки Booking' })).toBeDisabled();
  });

  it('shows no numbers of the links from a server of before', async () => {
    const api = admin();
    const before: Partial<HotelPhotoReading> = { ...READING };
    delete before.links;
    api.on('GET', '/hotel-photos/reading', { status: 200, body: before });
    renderApp('/ai/hotels');
    const block = await screen.findByRole('region', { name: 'Чтение фото с Booking' });
    expect(within(block).queryByText(/Отелей списка в странах чтения/)).toBeNull();
    expect(within(block).getByRole('button', { name: 'Найти ссылки Booking' })).toBeEnabled();
  });

  it('shows no reading to a manager', async () => {
    const api = withPhotos(signedIn(STAFF));
    api.on('GET', '/hotel-photos/reading', { status: 200, body: READING });
    renderApp('/ai/hotels');
    expect(await screen.findByText('Stella Di Mare Dubai Marina')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Чтение фото с Booking' })).toBeNull();
    expect(
      api.calls().filter((call) => call.route === 'GET /api/hotel-photos/reading'),
    ).toHaveLength(0);
  });
});
