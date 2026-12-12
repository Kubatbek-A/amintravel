import type { ExcursionTour, ExcursionTourSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import { withCrm } from '../test/crm.js';
import type { FetchMock } from '../test/fetch-mock.js';
import { renderApp } from '../test/render-app.js';

const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a01';
const OTHER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a02';

const summary = (overrides: Partial<ExcursionTourSummary> = {}): ExcursionTourSummary => ({
  id: ID,
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  active: true,
  next: { departsOn: '2026-12-26', price: 499, currency: 'USD' },
  from: { departsOn: '2026-12-26', price: 499, currency: 'USD' },
  upcoming: 7,
  past: 1,
  ...overrides,
});

const tour = (overrides: Partial<ExcursionTour> = {}): ExcursionTour => ({
  id: ID,
  name: 'Великолепный век',
  country: 'Турция',
  route: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
  departureCity: 'Бишкек',
  nights: 7,
  includes: 'Авиаперелёты',
  arrivalFee: '250-300 $ с взрослого',
  singleFee: null,
  program: null,
  partner: 'Принимающая компания',
  note: null,
  active: true,
  dates: [
    { departsOn: '2026-12-01', price: 450, currency: 'USD' },
    { departsOn: '2026-12-26', price: 499, currency: 'USD' },
  ],
  today: '2026-12-12',
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

/** A manager in the section; the list answers with `tours`, the tour with `one`. */
function excursionsManager(tours: ExcursionTourSummary[], one: ExcursionTour = tour()): FetchMock {
  const api = signedIn(STAFF);
  api.on('GET', '/excursion-tours', { status: 200, body: { tours, today: '2026-12-12' } });
  api.on('GET', `/excursion-tours/${ID}`, { status: 200, body: one });
  return api;
}

const sent = (api: FetchMock, route: string) => api.calls().filter((call) => call.route === route);

/** The agency's excursion tours in the «AI» section (stage 10, part 97): the managers keep them. */
describe('the excursion tours of the «AI» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is open to a manager from the menu: the tours with their nearest date and price from', async () => {
    const api = excursionsManager([
      summary(),
      summary({
        id: OTHER,
        name: 'Бест-комби',
        route: 'Стамбул 2 ночи + Анталия 5 ночей',
        active: false,
        next: null,
        from: null,
        upcoming: 0,
        past: 3,
      }),
    ]);
    withCrm(api, []);
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Экскурсионные туры' }));

    const table = await screen.findByRole('table', { name: 'Экскурсионные туры' });
    const [, vek, kombi] = within(table).getAllByRole('row');
    expect(vek).toHaveTextContent('Великолепный век');
    expect(vek).toHaveTextContent('Стамбул - Троя - Айдын - Памуккале - Анталия');
    expect(vek).toHaveTextContent('26 дек. 2026 г.');
    expect(vek).toHaveTextContent('499 USD');
    expect(vek).toHaveTextContent('впереди: 7, прошло: 1');
    expect(kombi).toHaveTextContent('нет дат впереди');
    expect(kombi).toHaveTextContent('Выключен');
  });

  it('adds a tour with its texts; the partner is said to be never told the customer', async () => {
    const api = excursionsManager([]);
    api.on('POST', '/excursion-tours', { status: 201, body: tour({ dates: [] }) });
    const { user } = renderApp('/ai/excursions');

    await user.click(await screen.findByRole('button', { name: 'Добавить тур' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый экскурсионный тур' });
    await user.type(
      within(dialog).getByRole('textbox', { name: /Название тура/u }),
      'Великолепный век',
    );
    await user.type(within(dialog).getByRole('textbox', { name: /Страна/u }), 'Турция');
    await user.type(
      within(dialog).getByRole('textbox', { name: /Маршрут/u }),
      'Стамбул - Троя - Анталия',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /Обязательная доплата/u }),
      '250-300 $',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /Принимающая компания/u }),
      'Партнёр',
    );
    expect(within(dialog).getByText(/Клиенту не называется/u)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(sent(api, 'POST /api/excursion-tours')).toHaveLength(1));
    expect(sent(api, 'POST /api/excursion-tours')[0]!.body).toEqual({
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Троя - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: '250-300 $',
      singleFee: null,
      program: null,
      partner: 'Партнёр',
      note: null,
      active: true,
    });
  });

  it('takes a schedule pasted: the preview, the line without a year an error, then the dates added', async () => {
    const api = excursionsManager([summary()]);
    api.on('PUT', `/excursion-tours/${ID}/dates`, { status: 200, body: tour() });
    const { user } = renderApp('/ai/excursions');

    await user.click(await screen.findByRole('button', { name: 'Даты и цены «Великолепный век»' }));
    const dialog = await screen.findByRole('dialog', { name: 'Даты и цены «Великолепный век»' });
    // The date past is dimmed and said so.
    const current = await within(dialog).findByRole('table', { name: 'Даты тура' });
    expect(within(current).getAllByRole('row')[1]).toHaveTextContent('1 дек. 2026 г.');
    expect(within(current).getAllByRole('row')[1]).toHaveTextContent('прошла');

    const paste = within(dialog).getByRole('textbox', { name: /Вставить расписание/u });
    await user.click(paste);
    await user.paste('02.01.2027 - 599; 04.01 - 599\n30.01.2027 - 529$');
    expect(within(dialog).getByText('«04.01 - 599» — нет года')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Добавить к датам' })).toBeDisabled();

    await user.clear(paste);
    await user.click(paste);
    await user.paste('02.01.2027 - 599; 04.01.2027 - 599\n30.01.2027 - 529$');
    const preview = within(dialog).getByRole('table', { name: 'Будет сохранено: 3' });
    expect(within(preview).getAllByRole('row')).toHaveLength(4);
    await user.click(within(dialog).getByRole('button', { name: 'Добавить к датам' }));

    await waitFor(() => expect(sent(api, `PUT /api/excursion-tours/${ID}/dates`)).toHaveLength(1));
    expect(sent(api, `PUT /api/excursion-tours/${ID}/dates`)[0]!.body).toEqual({
      mode: 'add',
      dates: [
        { departsOn: '2027-01-02', price: 599, currency: 'USD' },
        { departsOn: '2027-01-04', price: 599, currency: 'USD' },
        { departsOn: '2027-01-30', price: 529, currency: 'USD' },
      ],
    });
  });
});
