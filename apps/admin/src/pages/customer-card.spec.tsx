import type { CustomerCard, DealCard } from '@amin/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { lastRows, rowsCalls, withCard, cardRoute } from '../test/crm.js';
import {
  AT,
  calls,
  conversation,
  customer,
  ID,
  message,
  OTHER,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { customerCard, customerDeal } from '../test/customers.js';
import {
  addressNow,
  DEAL,
  dealCard,
  dealLead,
  EVENT,
  LEAD,
  NOTE,
  renderAt,
} from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const MESSAGES = `GET /api/conversations/${ID}/messages`;
const CUSTOMER_ID = conversation().customer.id;

/** The card of the customer with this deal as its current one (and the other fields as given). */
function withDeal(api: FetchMock, deal: DealCard = dealCard(), card: Partial<CustomerCard> = {}) {
  withCard(api, {
    deal,
    card: customerCard({
      customer: deal.customer,
      deals: [
        customerDeal({
          id: deal.id,
          stage: deal.stage,
          closedAt: deal.closedAt,
          lostReason: deal.lostReason,
        }),
      ],
      ...card,
    }),
  });
}

/**
 * The card of a customer over the list (stage 8, part 6; the spec of the CRM, section 8.4 — task
 * 11: the card of a deal became the one card of a customer, `/?customer=`).
 */
describe('the card of a customer over the list', () => {
  beforeAll(() => import('./crm-page.js'));

  const panelOf = () => screen.findByRole('dialog', { name: 'Клиент' });

  it('opens from the address over the list, and the list is read without it', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    renderAt(cardRoute());

    const panel = await panelOf();
    expect(await within(panel).findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Клиенты', hidden: true });
    expect(lastRows(api).has('customer')).toBe(false);
    expect(addressNow().get('tab')).toBe('open');
  });

  it('opens on a click on a row and closes, the list not read again and the filters kept', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    const { user } = renderAt('/?tab=open&channel=whatsapp');
    const table = await screen.findByRole('table', { name: 'Клиенты' });
    const lists = rowsCalls(api).length;

    await user.click(within(table).getByRole('row', { name: /Айгуль/ }));

    const panel = await panelOf();
    expect(addressNow().get('customer')).toBe(CUSTOMER_ID);
    await user.click(within(panel).getByRole('button', { name: 'Закрыть карточку' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Клиент' })).not.toBeInTheDocument(),
    );
    expect(addressNow().has('customer')).toBe(false);
    expect(addressNow().get('channel')).toBe('whatsapp');
    expect(addressNow().get('tab')).toBe('open');
    expect(rowsCalls(api)).toHaveLength(lists);
  });

  it('stays open after a click beside it', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    renderAt(cardRoute());
    const panel = await panelOf();

    const overlay = document.querySelector('.mantine-Drawer-overlay');
    if (overlay === null) throw new Error('the card has no background');
    fireEvent.click(overlay);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(panel).toBeInTheDocument();
    expect(addressNow().get('customer')).toBe(CUSTOMER_ID);
  });

  it('opens nothing for an empty `customer` in the address', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    renderAt('/?tab=open&customer=');

    await screen.findByRole('table', { name: 'Клиенты' });
    expect(screen.queryByRole('dialog', { name: 'Клиент' })).not.toBeInTheDocument();
  });

  it('shows the conversation as on its page and marks it read', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    withConversation(api, conversation({ unreadCount: 2 }), [message({ text: 'Хочу в Турцию' })]);
    renderAt(cardRoute());

    const panel = await panelOf();
    expect(await within(panel).findByText('Хочу в Турцию')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Взять у AI' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Отправить' })).toBeInTheDocument();
    await waitFor(() => expect(calls(api, `POST /api/conversations/${ID}/read`)).toHaveLength(1));
  });

  it('has a tab for each conversation of the customer', async () => {
    const api = signedIn(STAFF);
    withDeal(api, dealCard(), {
      conversations: [
        {
          id: ID,
          channel: 'whatsapp',
          status: 'open',
          mode: 'ai',
          lastMessageAt: AT,
          whatsappNumber: { id: 1, name: 'Основной' },
        },
        {
          id: OTHER,
          channel: 'instagram',
          status: 'open',
          mode: 'ai',
          lastMessageAt: AT,
          whatsappNumber: null,
        },
      ],
    });
    withConversation(api, conversation({ id: OTHER, channel: 'instagram' }), [
      message({ text: 'Из Instagram' }),
    ]);
    const { user } = renderAt(cardRoute());

    const panel = await panelOf();
    const channels = await within(panel).findByRole('tablist', { name: 'Диалоги клиента' });
    // The number of WhatsApp of the conversation (stage 10, part 54) in the switcher.
    expect(
      within(channels).getByRole('tab', { name: 'WhatsApp · № Основной' }),
    ).toBeInTheDocument();
    await user.click(await within(channels).findByRole('tab', { name: 'Instagram' }));

    expect(await within(panel).findByText('Из Instagram')).toBeInTheDocument();
  });

  it('shows the favourite tours of the customer under the leads (stage 10, parts 62 and 63)', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    renderAt(cardRoute('tour'));

    const panel = await panelOf();
    const block = await within(panel).findByRole('region', { name: 'Избранные туры' });
    expect(
      await within(block).findByText('Избранных туров для этого клиента нет.'),
    ).toBeInTheDocument();
    expect(calls(api, 'GET /api/favourites/tours').map((call) => call.search)).toContain(
      `?customerId=${dealCard().customer.id}`,
    );
  });

  it('lists the leads of the deal, the chosen one marked, and opens one in place', async () => {
    const api = signedIn(STAFF);
    withDeal(api, dealCard({ mainLeadId: LEAD, leads: [dealLead()] }));
    const { user } = renderAt(cardRoute('tour'));

    const panel = await panelOf();
    // Task 11: a lead is no longer a page of its own (`/leads/:id`), it opens in this tab (`?lead=`).
    const lead = await within(panel).findByRole('button', { name: 'Rixos Premium' });
    expect(within(panel).getByText('Выбранный тур')).toBeInTheDocument();
    expect(within(panel).getByText('В работе')).toBeInTheDocument();
    expect(within(panel).getByRole('tab', { name: 'Тур и заявки · 1' })).toBeInTheDocument();

    await user.click(lead);

    await waitFor(() => expect(addressNow().get('lead')).toBe(LEAD));
    expect(addressNow().get('card')).toBe('tour');
  });

  it('adds a note and deletes the manager’s own, not a colleague’s', async () => {
    const api = signedIn(STAFF);
    // Task 11: the notes of the card are the customer's (`/customers/:id/notes`), the same ones the
    // old card of a deal showed with the deal's; a note is deleted by its author or an administrator.
    const mine = {
      id: NOTE,
      dealId: null,
      manager: { id: STAFF.id, name: 'Анна' },
      text: 'Перезвонить',
      createdAt: AT,
    };
    const theirs = {
      id: EVENT,
      dealId: null,
      manager: { id: LEAD, name: 'Бакыт' },
      text: 'Просил скидку',
      createdAt: AT,
    };
    let notes = [theirs];
    withDeal(api);
    api.on('GET', `/customers/${CUSTOMER_ID}`, () => ({
      status: 200,
      body: customerCard({ notes, deals: [customerDeal({ id: DEAL })] }),
    }));
    api.on('POST', `/customers/${CUSTOMER_ID}/notes`, () => {
      notes = [mine, theirs];
      return { status: 201, body: mine };
    });
    api.on('DELETE', `/notes/${NOTE}`, () => {
      notes = [theirs];
      return { status: 204 };
    });
    const { user } = renderAt(cardRoute('notes'));

    const panel = await panelOf();
    await user.type(await within(panel).findByRole('textbox', { name: 'Новая заметка' }), 'Позже');
    await user.click(within(panel).getByRole('button', { name: 'Добавить заметку' }));

    expect(await within(panel).findByText('Перезвонить')).toBeInTheDocument();
    expect(calls(api, `POST /api/customers/${CUSTOMER_ID}/notes`)[0]?.body).toEqual({
      text: 'Позже',
    });
    expect(within(panel).getAllByRole('button', { name: 'Удалить заметку' })).toHaveLength(1);

    await user.click(within(panel).getByRole('button', { name: 'Удалить заметку' }));
    await waitFor(() => expect(within(panel).queryByText('Перезвонить')).not.toBeInTheDocument());
    expect(rowsCalls(api)).toHaveLength(1);
  });

  it('says in the history who was given the deal and when it was taken off', async () => {
    const api = signedIn(STAFF);
    withDeal(
      api,
      dealCard({
        events: [
          {
            id: EVENT,
            at: AT,
            kind: 'assigned',
            actor: 'manager',
            manager: { id: LEAD, name: 'Бакыт' },
            fromStage: null,
            toStage: null,
            fact: null,
            comment: null,
          },
          {
            id: NOTE,
            at: AT,
            kind: 'assigned',
            actor: 'auto',
            manager: null,
            fromStage: null,
            toStage: null,
            fact: null,
            comment: null,
          },
          {
            id: LEAD,
            at: AT,
            kind: 'stage',
            actor: 'auto',
            manager: null,
            fromStage: 'new_contact',
            toStage: 'lead',
            fact: 'lead_created',
            comment: null,
          },
        ],
      }),
    );
    renderAt(cardRoute('history'));

    const panel = await panelOf();
    expect(await within(panel).findByText('Назначен: Бакыт')).toBeInTheDocument();
    expect(within(panel).getByText('Ответственный снят')).toBeInTheDocument();
    expect(within(panel).getByText('Новый контакт → Заявка')).toBeInTheDocument();
  });

  it('shows no conversation and no notes of an erased customer', async () => {
    const api = signedIn(STAFF);
    const erased = customer({ name: null, phone: null, erasedAt: AT });
    withDeal(api, dealCard({ customer: erased }));
    withConversation(api, conversation({ customer: erased }), []);
    renderAt(cardRoute());

    const panel = await panelOf();
    expect(
      await within(panel).findByRole('heading', { name: 'Удалённый клиент' }),
    ).toBeInTheDocument();
    expect(within(panel).getAllByText(/Данные клиента удалены/).length).toBeGreaterThan(0);
    expect(calls(api, MESSAGES)).toHaveLength(0);
    expect(within(panel).queryByRole('textbox', { name: 'Новая заметка' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Отправить' })).not.toBeInTheDocument();
  });

  it('says that a deal is gone, and can try again', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    api.on('GET', `/deals/${DEAL}`, {
      status: 404,
      body: { statusCode: 404, code: 'DEAL_NOT_FOUND', message: 'No such deal' },
    });
    renderAt(cardRoute());

    const panel = await panelOf();
    expect(await within(panel).findByText('Этой сделки уже нет')).toBeInTheDocument();
  });

  it('says that a customer is gone, and can try again', async () => {
    const api = signedIn(STAFF);
    withDeal(api);
    api.on('GET', `/customers/${CUSTOMER_ID}`, {
      status: 404,
      body: { statusCode: 404, code: 'CUSTOMER_NOT_FOUND', message: 'No such customer' },
    });
    renderAt(cardRoute());

    const panel = await panelOf();
    expect(
      await within(panel).findByText('Такого клиента нет: возможно, ссылка устарела.'),
    ).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});
