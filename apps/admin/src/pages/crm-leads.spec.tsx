import type { LeadDetails, LeadSummary } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AT, conversation, customer, signedIn, STAFF } from '../test/conversations.js';
import { crmRow, rowsOf, withCard, withCrm } from '../test/crm.js';
import { addressNow, dealSummary, MOVED_CURSOR, pathNow, renderAt } from '../test/deals.js';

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

/** The address of the card of the test customer with the lead opened in it. */
const leadRoute = `/?tab=open&customer=${conversation().customer.id}&card=tour&lead=${LEAD}`;

/**
 * The «Заявки» section (stage 4, part 5) on the CRM page (stage 10, part 62; task 11): the list of
 * the leads is the lead column of the rows and the filter «Заявка: <статус>», the card of a lead is
 * the tab «Тур и заявки» of the card of its customer.
 */
describe('the leads on the CRM page', () => {
  beforeAll(() => import('./crm-page.js'));

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of every manager and lists the customers with their leads page by page, all or of one status', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    api.on('GET', '/crm/rows', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('leadStatus') === 'booked'
          ? rowsOf([])
          : url.searchParams.get('before') === MOVED_CURSOR
            ? rowsOf([
                crmRow(
                  dealSummary({
                    id: CONVERSATION,
                    customer: customer({ id: CONVERSATION, name: 'Бакыт', phone: null }),
                  }),
                ),
              ])
            : rowsOf(
                [
                  crmRow(dealSummary(), {
                    lead: {
                      id: LEAD,
                      status: 'new',
                      hotel: 'Rixos Downtown',
                      price: 1_000,
                      currency: 'USD',
                      count: 2,
                    },
                  }),
                ],
                { nextBefore: MOVED_CURSOR },
              ),
    }));
    const { user } = renderAt('/');

    // Changed: «Заявки» is not a link of the menu; the leads are in «Клиенты», the first of it.
    const menu = await screen.findByRole('navigation', { name: 'Меню' });
    expect(within(menu).queryByRole('link', { name: 'Заявки' })).not.toBeInTheDocument();
    await user.click(await within(menu).findByRole('link', { name: /^Клиенты/ }));
    await user.click(screen.getByRole('tab', { name: /Все в работе/ }));

    const table = await screen.findByRole('table', { name: 'Клиенты' });
    const row = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    expect(within(row).getByText('Rixos Downtown')).toBeInTheDocument();
    expect(within(row).getByText('Новая · ещё 1')).toBeInTheDocument();
    expect(within(row).getByText('Ответственный: Никто')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Статус заявки' }),
      'Заявка: Забронирована',
    );
    expect(await screen.findByText('Измените фильтры или сбросьте их.')).toBeInTheDocument();
    expect(addressNow().get('leadStatus')).toBe('booked');
  });

  it('opens the card of a lead with its tour, prices, conversation and history', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: details() });
    renderAt(leadRoute);

    expect(await screen.findByRole('heading', { name: 'Заявка: Айгуль' })).toBeInTheDocument();
    // The number is in the card of the customer and in the lead too.
    expect(screen.getAllByText('+996555123456').length).toBeGreaterThan(0);
    expect(screen.getByText('Rixos Downtown 5*')).toBeInTheDocument();
    // Moved from the row of the old list: the recheck of the price is in the card of the lead.
    expect(screen.getByText('1 000 USD → 1 100 USD при перепроверке')).toBeInTheDocument();
    expect(screen.getByText('Взрослых: 2, дети: 5')).toBeInTheDocument();
    expect(screen.getByText('≈ 87 000 сом при подборе')).toBeInTheDocument();
    // The link is in the actions of the customer's card, over the lead.
    expect(screen.getAllByRole('link', { name: 'Открыть диалог' })[0]).toHaveAttribute(
      'href',
      `/conversations/${CONVERSATION}`,
    );
    const history = within(screen.getByRole('dialog')).getByRole('list');
    expect(within(history).getByText('Создана со статусом «Новая»')).toBeInTheDocument();
    expect(within(history).getByText(/AI/)).toBeInTheDocument();
  });

  it('opens the card of a lead of an excursion tour: marked so, its price from a person (stage 10, part 97)', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/leads/${LEAD}`, {
      status: 200,
      body: details({
        source: 'excursion',
        offerId: null,
        offer: null,
        hotel: 'Экскурсионный тур «Великолепный век»',
        resort: 'Стамбул - Троя - Айдын - Памуккале - Анталия',
        checkIn: '2027-01-02',
        priceAtSearch: 599,
        priceAtRecheck: null,
        recheckStatus: 'unconfirmed',
        adults: 2,
        childrenAges: [],
        tour: 'Экскурсионный тур. Цена от 599 USD на человека при двухместном размещении',
      }),
    });
    renderAt(leadRoute);

    expect(await screen.findByRole('heading', { name: 'Заявка: Айгуль' })).toBeInTheDocument();
    expect(screen.getByText('Экскурсионный тур (оформил AI)')).toBeInTheDocument();
    expect(screen.getByText('от 599 USD на человека')).toBeInTheDocument();
  });

  it('opens the card of a lead by the old address of the lead, in the card of its customer', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: details() });
    renderAt(`/leads/${LEAD}`);

    expect(await screen.findByRole('heading', { name: 'Заявка: Айгуль' })).toBeInTheDocument();
    await waitFor(() => expect(addressNow().get('customer')).toBe(conversation().customer.id));
    expect(addressNow().get('card')).toBe('tour');
    expect(addressNow().get('lead')).toBe(LEAD);
    expect(pathNow()).toBe('/');
  });

  it('changes the status with a comment, then the commission and the booking number', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/leads/${LEAD}`, { status: 200, body: details() });
    api.on('PATCH', `/leads/${LEAD}`, (init) => {
      const change = JSON.parse(init.body as string) as Partial<LeadDetails>;
      return { status: 200, body: details({ ...change, events: details().events }) };
    });
    const { user } = renderAt(leadRoute);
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
    withCard(api);
    let current = details();
    api.on('GET', `/leads/${LEAD}`, () => ({ status: 200, body: current }));
    api.on('PATCH', `/leads/${LEAD}`, (init) => {
      const change = JSON.parse(init.body as string) as Partial<LeadDetails>;
      return { status: 200, body: details({ ...current, ...change, events: details().events }) };
    });
    const { user } = renderAt(leadRoute);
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
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(leadRoute);

    expect(
      await screen.findByText('Заявка не найдена: возможно, ссылка устарела.'),
    ).toBeInTheDocument();
  });
});
