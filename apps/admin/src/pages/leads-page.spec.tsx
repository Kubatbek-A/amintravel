import type { LeadDetails, LeadSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AT, CURSOR, signedIn, STAFF } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';

const summary = (overrides: Partial<LeadSummary> = {}): LeadSummary => ({
  id: LEAD,
  conversationId: CONVERSATION,
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
  source: 'ai',
  status: 'new',
  customerName: 'Айгуль',
  phone: '996555123456',
  hotel: 'Rixos Downtown',
  resort: 'Анталья',
  checkIn: '2026-11-03',
  nights: 7,
  priceAtSearch: 1_000,
  priceAtRecheck: 1_100,
  recheckStatus: 'changed',
  currency: 'USD',
  assignedManager: null,
  createdAt: AT,
  updatedAt: AT,
  ...overrides,
});

const details = (overrides: Partial<LeadDetails> = {}): LeadDetails => ({
  ...summary(),
  offer: {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
    supplier: 'kompas',
    hotel: 'Rixos Downtown',
    resort: 'Анталья',
    stars: 5,
    category: '5*',
    room: 'Standard',
    meal: 'AI',
    checkIn: '2026-11-03',
    nights: 7,
    adults: 2,
    childrenAges: [5],
    price: 1_000,
    currency: 'USD',
    priceKgs: 87_000,
    kgsRate: 87,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
  },
  supplierBookingRef: null,
  commissionAmount: null,
  note: null,
  events: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e11',
      manager: null,
      fromStatus: null,
      toStatus: 'new',
      comment: null,
      createdAt: AT,
    },
  ],
  ...overrides,
});

/** The «Заявки» section (stage 4, part 5). */
describe('the «Заявки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of every manager and lists the leads page by page, all or of one status', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/leads', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('status') === 'booked'
          ? { leads: [], nextBefore: null }
          : url.searchParams.get('before') === CURSOR
            ? {
                leads: [summary({ id: CONVERSATION, customerName: 'Бакыт', phone: null })],
                nextBefore: null,
              }
            : { leads: [summary()], nextBefore: CURSOR },
    }));
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Заявки' }));

    const table = await screen.findByRole('table', { name: 'Заявки' });
    const row = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    expect(within(row).getByText('Rixos Downtown')).toBeInTheDocument();
    expect(within(row).getByText('1 000 USD → 1 100 USD при перепроверке')).toBeInTheDocument();
    expect(within(row).getByText('Новая')).toBeInTheDocument();
    expect(within(row).getByText('никто')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'Забронирована');
    expect(await screen.findByText('Заявок с этим статусом нет.')).toBeInTheDocument();
  });

  it('opens the card of a lead with its tour, prices, conversation and history', async () => {
    const api = signedIn(STAFF);
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: details() });
    renderApp(`/leads/${LEAD}`);

    expect(await screen.findByRole('heading', { name: 'Заявка: Айгуль' })).toBeInTheDocument();
    expect(screen.getByText('+996555123456')).toBeInTheDocument();
    expect(screen.getByText('Rixos Downtown 5*')).toBeInTheDocument();
    expect(screen.getByText('Взрослых: 2, дети: 5')).toBeInTheDocument();
    expect(screen.getByText('≈ 87 000 сом при подборе')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть диалог' })).toHaveAttribute(
      'href',
      `/conversations/${CONVERSATION}`,
    );
    const history = screen.getByRole('list');
    expect(within(history).getByText('Создана со статусом «Новая»')).toBeInTheDocument();
    expect(within(history).getByText(/AI/)).toBeInTheDocument();
  });

  it('changes the status with a comment, then the commission and the booking number', async () => {
    const api = signedIn(STAFF);
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: details() });
    api.on('PATCH', `/leads/${LEAD}`, (init) => {
      const change = JSON.parse(init.body as string) as Partial<LeadDetails>;
      return { status: 200, body: details({ ...change, events: details().events }) };
    });
    const { user } = renderApp(`/leads/${LEAD}`);
    const save = await screen.findByRole('button', { name: 'Сохранить статус' });
    expect(save).toBeDisabled();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус' }), 'В работе');
    await user.type(screen.getByRole('textbox', { name: /^Комментарий/ }), 'Позвонил клиенту');
    await user.click(save);

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api/leads/${LEAD}`)?.body).toEqual({
        status: 'in_progress',
        comment: 'Позвонил клиенту',
      }),
    );
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: /^Комментарий/ })).toHaveValue(''),
    );

    const commission = screen.getByRole('textbox', { name: /^Комиссия/ });
    await user.type(commission, '12,345');
    await user.click(screen.getByRole('button', { name: 'Сохранить поля' }));
    expect(
      screen.getByText('Число не меньше 0, не больше двух знаков после запятой'),
    ).toBeInTheDocument();

    await user.clear(commission);
    await user.type(commission, '120,5');
    await user.type(screen.getByRole('textbox', { name: /^Номер заявки у поставщика/ }), 'K-1');
    await user.click(screen.getByRole('button', { name: 'Сохранить поля' }));

    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === `PATCH /api/leads/${LEAD}`)
          .at(-1)?.body,
      ).toEqual({ supplierBookingRef: 'K-1', commissionAmount: 120.5 }),
    );
  });

  it('says when the lead is not there', async () => {
    signedIn(STAFF);
    renderApp(`/leads/${LEAD}`);

    expect(
      await screen.findByText('Заявка не найдена: возможно, ссылка устарела.'),
    ).toBeInTheDocument();
  });
});
