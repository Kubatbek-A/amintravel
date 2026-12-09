import type { PriorityHotel } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b01';
const OTHER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b02';
const THIRD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b03';

const hotel = (overrides: Partial<PriorityHotel> = {}): PriorityHotel => ({
  id: ID,
  country: 'Турция',
  resort: 'Кемер',
  name: 'CORENDON PLAYA KEMER',
  kind: 'hotel',
  aliases: [],
  segment: 'middle',
  first: true,
  last: false,
  adultsOnlyFrom: null,
  beachLine: 1,
  note: 'молодёжный отель',
  active: true,
  found: 2,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

const ROWS = [
  hotel(),
  hotel({
    id: OTHER,
    name: 'RIXOS SUNGATE',
    first: false,
    last: true,
    segment: 'premium',
    note: 'устаревший',
    beachLine: null,
    found: 0,
    aliases: ['RIXOS SUNGATE KEMER'],
  }),
  hotel({
    id: THIRD,
    country: 'ОАЭ',
    resort: 'Дубай, Al Barsha',
    name: 'Novotel Dubai Al Barsha',
    segment: null,
    note: null,
    adultsOnlyFrom: 18,
    beachLine: 3,
    found: 1,
  }),
];

const lists = (api: FetchMock) =>
  api.calls().filter((call) => call.route === 'GET /api/priority-hotels');
const params = (search: string) => Object.fromEntries(new URLSearchParams(search));

/** An administrator in the «AI» section; the list answers with `hotels`. */
function hotelsAdmin(hotels: PriorityHotel[] = ROWS): FetchMock {
  const api = signedIn(MANAGER);
  api.on('GET', '/usage/today', {
    status: 200,
    body: {
      date: '2026-10-14',
      enabled: true,
      model: 'gpt-6-luna',
      effort: 'low',
      spentUsd: 0,
      dailyBudgetUsd: 5,
      budgetSpent: false,
      waiting: { noKey: 0, budget: 0 },
    },
  });
  api.on('GET', '/priority-hotels', {
    status: 200,
    body: { hotels, total: hotels.length, nextOffset: null, countries: ['ОАЭ', 'Турция'] },
  });
  return api;
}

async function openHotels() {
  const view = renderApp('/ai/hotels');
  await screen.findByRole('heading', { name: 'Отели турфирмы' });
  return view;
}

/** The agency's hotels in the «AI» section (stage 10, part 1). */
describe('the agency hotels of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the hotels by country and resort, with the marks, the age, the note and what the suppliers have', async () => {
    const api = hotelsAdmin();
    const { user } = renderApp('/ai/prompts');
    api.on('GET', '/prompts', { status: 200, body: { prompts: [] } });

    await user.click(await screen.findByRole('link', { name: 'Отели турфирмы' }));

    const kemer = await screen.findByRole('table', { name: 'Отели: Турция · Кемер' });
    const [, corendon, rixos] = within(kemer).getAllByRole('row');
    expect(corendon).toHaveTextContent('CORENDON PLAYA KEMER');
    expect(within(corendon!).getByText('В первую очередь')).toBeInTheDocument();
    expect(corendon).toHaveTextContent('Средний и выше');
    expect(corendon).toHaveTextContent('молодёжный отель');
    expect(within(rixos!).getByText('В последнюю очередь')).toBeInTheDocument();
    expect(within(rixos!).getByText('не найден')).toBeInTheDocument();
    expect(rixos).toHaveTextContent('Другие названия: RIXOS SUNGATE KEMER');
    const barsha = screen.getByRole('table', { name: 'Отели: ОАЭ · Дубай, Al Barsha' });
    expect(barsha).toHaveTextContent('18+');
    // The line of the beach (stage 10, part 7): a short mark, none when not known.
    expect(corendon).toHaveTextContent('1-я линия');
    expect(rixos).not.toHaveTextContent('линия');
    expect(barsha).toHaveTextContent('3-я и дальше');
    expect(lists(api).map((call) => call.search)).toEqual(['']);
  });

  it('asks again by the words, the country, the mark and the state, all in the address', async () => {
    const api = hotelsAdmin();
    const { user } = await openHotels();
    await screen.findByRole('table', { name: 'Отели: Турция · Кемер' });

    await user.type(screen.getByRole('textbox', { name: 'Найти отель' }), 'rixos');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Страна' }), 'Турция');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Отметка' }), 'first');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Состояние' }), 'off');

    await waitFor(() =>
      expect(params(lists(api).at(-1)!.search)).toEqual({
        q: 'rixos',
        country: 'Турция',
        mark: 'first',
        active: 'false',
      }),
    );
  });

  it('marks each hotel by the state of its reading of Booking.com and asks by it (stage 10, part 82)', async () => {
    const api = hotelsAdmin([
      hotel({
        reading: {
          state: 'read',
          photos: 14,
          rooms: 5,
          readAt: '2026-12-08T19:20:00Z',
          attemptedAt: '2026-12-08T19:20:00Z',
        },
      }),
      hotel({
        id: OTHER,
        name: 'RIXOS SUNGATE',
        reading: {
          state: 'failed',
          photos: 0,
          rooms: 0,
          readAt: null,
          attemptedAt: '2026-12-08T19:30:00Z',
        },
      }),
      hotel({
        id: THIRD,
        name: 'Amiana Resort',
        reading: { state: 'waiting', photos: 0, rooms: 0, readAt: null, attemptedAt: null },
      }),
    ]);
    const { user } = await openHotels();
    const kemer = await screen.findByRole('table', { name: 'Отели: Турция · Кемер' });
    const [, corendon, rixos, amiana] = within(kemer).getAllByRole('row');
    expect(within(corendon!).getByText('фото: 14 · номеров: 5')).toBeInTheDocument();
    expect(within(rixos!).getByText('чтение не удалось')).toBeInTheDocument();
    expect(within(amiana!).getByText('ждёт чтения')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Booking' }), 'waiting');
    await waitFor(() => expect(params(lists(api).at(-1)!.search)).toEqual({ reading: 'waiting' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Booking' }), 'any');
    await waitFor(() => expect(lists(api).at(-1)!.search).toBe(''));
  });

  it('adds a hotel, and says when the country has one of the name already', async () => {
    const api = hotelsAdmin();
    api.on('POST', '/priority-hotels', {
      status: 409,
      body: { statusCode: 409, code: 'PRIORITY_HOTEL_EXISTS', message: 'Taken' },
    });
    const { user } = await openHotels();

    await user.click(await screen.findByRole('button', { name: 'Добавить отель' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый отель турфирмы' });
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getAllByText('Обязательное поле')).toHaveLength(2);

    await user.type(within(dialog).getByRole('combobox', { name: /^Страна/ }), 'Турция');
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), 'LAGO HOTEL');
    await user.type(
      within(dialog).getByRole('textbox', { name: /^Другие названия/ }),
      'Lago, Lago Side',
    );
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Отметка' }), 'first');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Только для взрослых' }),
      '16',
    );
    await user.type(within(dialog).getByRole('textbox', { name: /^Заметка/ }), 'новый');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      await within(dialog).findByText('В этой стране уже есть отель с таким названием'),
    ).toBeInTheDocument();
    expect(api.calls().find((call) => call.route === 'POST /api/priority-hotels')?.body).toEqual({
      country: 'Турция',
      resort: null,
      name: 'LAGO HOTEL',
      kind: 'hotel',
      aliases: ['Lago', 'Lago Side'],
      segment: null,
      first: true,
      last: false,
      adultsOnlyFrom: 16,
      beachLine: null,
      note: 'новый',
      active: true,
    });
  });

  it('gives a hotel its line of the beach, and a chain none (stage 10, part 7)', async () => {
    const api = hotelsAdmin();
    api.on('POST', '/priority-hotels', { status: 201, body: hotel({ id: THIRD }) });
    const { user } = await openHotels();

    await user.click(await screen.findByRole('button', { name: 'Добавить отель' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый отель турфирмы' });
    await user.type(within(dialog).getByRole('combobox', { name: /^Страна/ }), 'Турция');
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), 'LAGO HOTEL');
    const line = within(dialog).getByRole('combobox', { name: /^Линия пляжа/ });
    expect(
      within(line)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Не указана', 'Первая', 'Вторая', 'Третья и дальше']);
    await user.selectOptions(line, '2');
    // A chain has none: the choice goes, and comes back empty for a hotel.
    const kind = within(dialog).getByRole('combobox', { name: 'Вид' });
    await user.selectOptions(kind, 'chain');
    expect(line).toBeDisabled();
    expect(line).toHaveValue('none');
    await user.selectOptions(kind, 'hotel');
    await user.selectOptions(line, '2');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === 'POST /api/priority-hotels')?.body,
      ).toMatchObject({ name: 'LAGO HOTEL', kind: 'hotel', beachLine: 2 }),
    );
  });

  it('edits a hotel by a click on its row, switches one off and deletes one after a question', async () => {
    const api = hotelsAdmin();
    api.on('PUT', `/priority-hotels/${ID}`, { status: 200, body: hotel({ note: 'новый' }) });
    api.on('PUT', `/priority-hotels/${OTHER}`, { status: 200, body: ROWS[1] });
    api.on('DELETE', `/priority-hotels/${THIRD}`, { status: 204 });
    const { user } = await openHotels();

    await user.click(await screen.findByText('CORENDON PLAYA KEMER'));
    const dialog = await screen.findByRole('dialog', { name: 'Отель турфирмы' });
    const note = within(dialog).getByRole('textbox', { name: /^Заметка/ });
    await user.clear(note);
    await user.type(note, 'новый');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      api.calls().find((call) => call.route === `PUT /api/priority-hotels/${ID}`)?.body,
    ).toMatchObject({
      name: 'CORENDON PLAYA KEMER',
      segment: 'middle',
      first: true,
      note: 'новый',
      active: true,
    });

    await user.click(screen.getByRole('button', { name: 'Выключить «RIXOS SUNGATE»' }));
    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `PUT /api/priority-hotels/${OTHER}`)?.body,
      ).toMatchObject({ name: 'RIXOS SUNGATE', last: true, active: false }),
    );

    await user.click(screen.getByRole('button', { name: 'Удалить «Novotel Dubai Al Barsha»' }));
    const question = await screen.findByRole('dialog', { name: 'Удалить отель из списка?' });
    await user.click(within(question).getByRole('button', { name: 'Удалить' }));
    await waitFor(() =>
      expect(
        api.calls().filter((call) => call.route === `DELETE /api/priority-hotels/${THIRD}`),
      ).toHaveLength(1),
    );
  });

  it('shows the next page below the first', async () => {
    const api = hotelsAdmin();
    api.on('GET', '/priority-hotels', (_init, url) =>
      url.searchParams.get('offset') === '100'
        ? {
            status: 200,
            body: { hotels: [ROWS[2]], total: 101, nextOffset: null, countries: ['ОАЭ', 'Турция'] },
          }
        : {
            status: 200,
            body: { hotels: [ROWS[0]], total: 101, nextOffset: 100, countries: ['ОАЭ', 'Турция'] },
          },
    );
    const { user } = await openHotels();

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));

    expect(await screen.findByText('Novotel Dubai Al Barsha')).toBeInTheDocument();
    expect(screen.getByText('CORENDON PLAYA KEMER')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('is read by a manager, who changes nothing; the rest of «AI» stays closed (stage 10, parts 61 and 66)', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/priority-hotels', {
      status: 200,
      body: { hotels: ROWS, total: ROWS.length, nextOffset: null, countries: ['ОАЭ', 'Турция'] },
    });
    await openHotels();

    expect(screen.getByRole('link', { name: 'Отели турфирмы' })).toBeInTheDocument();
    expect(await screen.findByText('CORENDON PLAYA KEMER')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Добавить отель' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Удалить «CORENDON PLAYA KEMER»' }),
    ).not.toBeInTheDocument();
  });

  it('keeps the other pages of «AI» from a manager', async () => {
    signedIn(STAFF);
    renderApp('/ai/prompts');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
  });
});
