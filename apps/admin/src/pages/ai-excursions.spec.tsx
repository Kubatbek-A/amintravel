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
  postersWithoutPhoto: 0,
  program: true,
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
  facts: null,
  active: true,
  dates: [
    { departsOn: '2026-12-01', price: 450, currency: 'USD' },
    { departsOn: '2026-12-26', price: 499, currency: 'USD' },
  ],
  posters: [],
  programFile: null,
  uncovered: ['2026-12-26'],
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

  it('marks a tour whose posters have no photo and a tour without the PDF (stage 10, part 100)', async () => {
    excursionsManager([
      summary({ postersWithoutPhoto: 1, program: false }),
      summary({ id: OTHER, name: 'Бест-комби', postersWithoutPhoto: 2 }),
      summary({ id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8a03', name: 'Стамбул - Каппадокия' }),
    ]);
    renderApp('/ai/excursions');

    const table = await screen.findByRole('table', { name: 'Экскурсионные туры' });
    const [, vek, kombi, kappa] = within(table).getAllByRole('row');
    expect(vek).toHaveTextContent('нет фото афиши · нет PDF программы');
    expect(kombi).toHaveTextContent('нет фото у 2 афиш');
    expect(kombi).not.toHaveTextContent('нет PDF программы');
    expect(kappa).not.toHaveTextContent(/нет фото|нет PDF/u);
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
      facts: null,
      active: true,
    });
  });

  it('keeps «Важно знать» of a tour, its posters with their periods and photos, the PDF; tells the dates without a poster (stage 10, part 99)', async () => {
    const POSTER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8b01';
    const PHOTO = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c8c01';
    const withPoster = tour({
      facts: 'Группа обычно 30-35 человек.',
      posters: [
        {
          id: POSTER,
          title: 'Новогодняя дата',
          text: '🎄 *НОВОГОДНЯЯ ДАТА* 🥳',
          facts: 'Авиакомпания Turkish Airlines',
          startsOn: '2026-12-20',
          endsOn: '2026-12-31',
          photos: [
            {
              id: PHOTO,
              kind: 'photo',
              fileName: 'афиша.jpg',
              mimeType: 'image/jpeg',
              size: 1000,
              url: `/api/excursion-files/${PHOTO}`,
            },
          ],
        },
      ],
      uncovered: ['2027-01-02'],
    });
    const api = excursionsManager([summary()], withPoster);
    api.on('PUT', `/excursion-tours/${ID}`, { status: 200, body: withPoster });
    api.on('POST', `/excursion-tours/${ID}/posters`, { status: 201, body: withPoster });
    api.on('POST', `/excursion-tours/${ID}/posters/${POSTER}/photos`, {
      status: 201,
      body: withPoster,
    });
    api.on('PUT', `/excursion-tours/${ID}/program`, { status: 200, body: withPoster });
    const { user } = renderApp('/ai/excursions');

    await user.click(await screen.findByText('Великолепный век'));
    const dialog = await screen.findByRole('dialog', { name: 'Экскурсионный тур' });
    expect(within(dialog).getByRole('textbox', { name: /Важно знать/u })).toHaveValue(
      'Группа обычно 30-35 человек.',
    );
    // The poster with its period and photo; the date no poster holds is told.
    const poster = within(dialog).getByRole('region', { name: 'Афиша «Новогодняя дата»' });
    expect(poster).toHaveTextContent('20 дек. 2026 г. — 31 дек. 2026 г.');
    expect(within(poster).getByRole('img', { name: 'афиша.jpg' })).toHaveAttribute(
      'src',
      `/api/excursion-files/${PHOTO}`,
    );
    expect(within(dialog).getByText(/Даты без афиши: 2 янв\. 2027 г\./u)).toBeInTheDocument();

    // A photo uploaded as it is, its name in the address.
    const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'новая афиша.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(
      within(poster).getByLabelText('Загрузить фото афиши «Новогодняя дата»'),
      photo,
    );
    await waitFor(() =>
      expect(sent(api, `POST /api/excursion-tours/${ID}/posters/${POSTER}/photos`)).toHaveLength(1),
    );
    const upload = sent(api, `POST /api/excursion-tours/${ID}/posters/${POSTER}/photos`)[0]!;
    expect(upload.search).toBe(`?name=${encodeURIComponent('новая афиша.jpg')}`);
    expect(upload.init.body).toBe(photo);
    expect(upload.init.headers).toEqual({ 'content-type': 'image/jpeg' });

    // A file too large is not sent.
    const big = new File([new Uint8Array(3 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' });
    await user.upload(within(poster).getByLabelText('Загрузить фото афиши «Новогодняя дата»'), big);
    expect(await within(dialog).findByText(/Файл больше 3 МБ/u)).toBeInTheDocument();
    expect(sent(api, `POST /api/excursion-tours/${ID}/posters/${POSTER}/photos`)).toHaveLength(1);

    // The PDF of the program.
    const pdf = new File(['%PDF-1.4'], 'программа.pdf', { type: 'application/pdf' });
    await user.upload(within(dialog).getByLabelText('Загрузить PDF программы'), pdf);
    await waitFor(() =>
      expect(sent(api, `PUT /api/excursion-tours/${ID}/program`)).toHaveLength(1),
    );

    // A new poster: its title, its period, its text.
    await user.click(within(dialog).getByRole('button', { name: 'Добавить афишу' }));
    const form = within(dialog).getByRole('form', { name: 'Новая афиша' });
    await user.type(within(form).getByRole('textbox', { name: /Название афиши/u }), 'Январь-март');
    await user.type(within(form).getByLabelText(/^С /u), '2027-01-01');
    await user.type(within(form).getByLabelText(/^По /u), '2027-03-31');
    await user.click(within(form).getByRole('textbox', { name: /Текст для клиента/u }));
    await user.paste('*РАСПИСАНИЕ НА 2027* 🤩\n\n_Стамбул ➡️ Анталия_');
    await user.click(within(form).getByRole('button', { name: 'Сохранить афишу' }));
    await waitFor(() =>
      expect(sent(api, `POST /api/excursion-tours/${ID}/posters`)).toHaveLength(1),
    );
    expect(sent(api, `POST /api/excursion-tours/${ID}/posters`)[0]!.body).toEqual({
      title: 'Январь-март',
      text: '*РАСПИСАНИЕ НА 2027* 🤩\n\n_Стамбул ➡️ Анталия_',
      facts: null,
      startsOn: '2027-01-01',
      endsOn: '2027-03-31',
    });

    // «Важно знать» goes with the tour.
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(sent(api, `PUT /api/excursion-tours/${ID}`)).toHaveLength(1));
    expect(sent(api, `PUT /api/excursion-tours/${ID}`)[0]!.body).toMatchObject({
      facts: 'Группа обычно 30-35 человек.',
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
