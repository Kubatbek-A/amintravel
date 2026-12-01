import type { LeadDetails, LeadSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AT, CURSOR, signedIn, STAFF } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';
const CONVERSATION = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';

const summary = (overrides: Partial<LeadSummary> = {}): LeadSummary => ({
  id: LEAD,
  conversationId: CONVERSATION,
  offerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d01',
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
  adults: null,
  childrenAges: null,
  amount: null,
  paymentDueOn: null,
  tour: null,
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
    hotelLink: null,
    tourLink: null,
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

/** A WebSocket the test drives: it delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  send(): void {}

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

/** The «Заявки» section (stage 4, part 5). */
describe('the «Заявки» section', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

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
    expect(await screen.findByText('Заявок по этим условиям нет.')).toBeInTheDocument();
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

    // The fields are changed in place (stage 10, part 46): each saved at once, its error under it.
    await user.click(screen.getByRole('button', { name: /^Изменить: Комиссия/ }));
    const commission = screen.getByRole('textbox', { name: /^Комиссия/ });
    await user.type(commission, '12,345{Enter}');
    expect(
      await screen.findByText('Число не меньше 0, не больше двух знаков после запятой'),
    ).toBeInTheDocument();

    await user.clear(commission);
    await user.type(commission, '120,5{Enter}');
    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === `PATCH /api/leads/${LEAD}`)
          .at(-1)?.body,
      ).toEqual({ commissionAmount: 120.5 }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Изменить: Номер заявки у поставщика' }),
    );
    await user.type(
      screen.getByRole('textbox', { name: 'Номер заявки у поставщика' }),
      'K-1{Enter}',
    );
    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === `PATCH /api/leads/${LEAD}`)
          .at(-1)?.body,
      ).toEqual({ supplierBookingRef: 'K-1' }),
    );
  });

  it('sends only what the manager changed, not the values another manager set meanwhile', async () => {
    const api = signedIn(STAFF);
    let current = details();
    api.on('GET', `/leads/${LEAD}`, () => ({ status: 200, body: current }));
    api.on('PATCH', `/leads/${LEAD}`, (init) => {
      const change = JSON.parse(init.body as string) as Partial<LeadDetails>;
      return { status: 200, body: details({ ...current, ...change, events: details().events }) };
    });
    const { user } = renderApp(`/leads/${LEAD}`);
    await screen.findByRole('button', { name: 'Сохранить статус' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));

    // Another manager books the lead and sets the commission.
    current = details({ status: 'booked', commissionAmount: 500 });
    FakeSocket.instances[0]!.deliver({
      type: 'lead.updated',
      leadId: LEAD,
      conversationId: CONVERSATION,
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^Изменить: Комиссия/ })).toHaveTextContent('500'),
    );
    const patches = () =>
      api
        .calls()
        .filter((call) => call.route === `PATCH /api/leads/${LEAD}`)
        .map((call) => call.body);

    await user.type(screen.getByRole('textbox', { name: /^Комментарий/ }), 'Звонил');
    await user.click(screen.getByRole('button', { name: 'Сохранить статус' }));
    await waitFor(() => expect(patches()).toEqual([{ comment: 'Звонил' }]));

    await user.click(screen.getByRole('button', { name: 'Изменить: Заметка' }));
    await user.type(screen.getByRole('textbox', { name: 'Заметка' }), 'Важный клиент{Enter}');
    await waitFor(() => expect(patches().at(-1)).toEqual({ note: 'Важный клиент' }));
  });

  it('says when the lead is not there', async () => {
    signedIn(STAFF);
    renderApp(`/leads/${LEAD}`);

    expect(
      await screen.findByText('Заявка не найдена: возможно, ссылка устарела.'),
    ).toBeInTheDocument();
  });
});
