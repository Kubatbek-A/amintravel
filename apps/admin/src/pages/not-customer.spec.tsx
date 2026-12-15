import { type CustomerCard, CustomerErrorCode, DealErrorCode } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../api/client.js';
import { dealErrorMessage } from '../deals/deals-error.js';
import { createI18n } from '../i18n/i18n.js';
import { deals } from '../i18n/ru-deals.js';
import {
  AT,
  calls,
  chooseInMenu,
  conversation,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { cardRoute, withCard } from '../test/crm.js';
import { CUSTOMER, customerCard } from '../test/customers.js';
import { renderAt } from '../test/deals.js';
import { renderApp } from '../test/render-app.js';

const MARK = `PUT /api/customers/${CUSTOMER}/not-customer`;
const UNMARK = `DELETE /api/customers/${CUSTOMER}/not-customer`;
const PLAIN = customerCard({ deals: [] });
const MARKED = customerCard({
  deals: [],
  notCustomer: {
    kind: 'partner',
    note: 'Трансферы из аэропорта',
    at: AT,
    by: { id: STAFF.id, name: 'Айпери' },
  },
});

/** The card of the test customer over the CRM; `card` — as the API gives it at each read. */
async function openCard(card: () => CustomerCard) {
  const api = signedIn(STAFF);
  withCard(api, { deal: null });
  api.on('GET', `/customers/${CUSTOMER}`, () => ({ status: 200, body: card() }));
  const view = renderAt(cardRoute());
  const panel = await screen.findByRole('dialog', { name: 'Клиент' });
  return { api, panel, user: view.user };
}

/** «Не клиент» (stage 10, part 106): the mark in the card of a customer and in the chat. */
describe('the mark «Не клиент»', () => {
  beforeAll(() => import('./crm-page.js'));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('marks a contact from the card: the kind and the words, then the card says so', async () => {
    let marked = false;
    const { api, panel, user } = await openCard(() => (marked ? MARKED : PLAIN));
    api.on('PUT', `/customers/${CUSTOMER}/not-customer`, () => {
      marked = true;
      return { status: 200, body: MARKED };
    });

    await user.click(await within(panel).findByRole('button', { name: 'Не клиент…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отметить: не клиент' });
    const submit = within(dialog).getByRole('button', { name: 'Отметить' });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole('radio', { name: 'Партнёр / поставщик' }));
    await user.type(
      within(dialog).getByRole('textbox', { name: /Комментарий/ }),
      '  Трансферы из аэропорта ',
    );
    await user.click(submit);

    await waitFor(() => expect(calls(api, MARK)).toHaveLength(1));
    expect(calls(api, MARK)[0]?.body).toEqual({ kind: 'partner', note: 'Трансферы из аэропорта' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Отметить: не клиент' })).not.toBeInTheDocument(),
    );
    expect(await within(panel).findByText('Не клиент: Партнёр / поставщик')).toBeInTheDocument();
    expect(within(panel).getByText('Трансферы из аэропорта')).toBeInTheDocument();
    expect(within(panel).getByText(/отметил\(а\) Айпери/)).toBeInTheDocument();
    expect(within(panel).getByText('Не клиент · Партнёр / поставщик')).toBeInTheDocument();
    // No deal and no lead for a contact who is not a customer.
    expect(within(panel).queryByRole('button', { name: 'Не клиент…' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Новая заявка' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Новая сделка' })).not.toBeInTheDocument();
  });

  it('says why a contact with a booking is not marked', async () => {
    const { api, panel, user } = await openCard(() => PLAIN);
    api.on('PUT', `/customers/${CUSTOMER}/not-customer`, {
      status: 409,
      body: { statusCode: 409, code: CustomerErrorCode.notCustomerBooked, message: 'Booked' },
    });

    await user.click(await within(panel).findByRole('button', { name: 'Не клиент…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Отметить: не клиент' });
    await user.click(within(dialog).getByRole('radio', { name: 'Спам' }));
    await user.click(within(dialog).getByRole('button', { name: 'Отметить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'У контакта бронь или оплата',
    );
    expect(calls(api, MARK)[0]?.body).toEqual({ kind: 'spam' });
  });

  it('takes the mark away with «Это клиент»', async () => {
    let marked = true;
    const { api, panel, user } = await openCard(() => (marked ? MARKED : PLAIN));
    api.on('DELETE', `/customers/${CUSTOMER}/not-customer`, () => {
      marked = false;
      return { status: 200, body: PLAIN };
    });

    await user.click(await within(panel).findByRole('button', { name: 'Это клиент' }));

    await waitFor(() => expect(calls(api, UNMARK)).toHaveLength(1));
    expect(await within(panel).findByRole('button', { name: 'Не клиент…' })).toBeInTheDocument();
    expect(within(panel).queryByText('Не клиент: Партнёр / поставщик')).not.toBeInTheDocument();
  });

  it('shows the kind in the chat, keeps «Вернуть AI» off and takes the mark away there', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation({ mode: 'human', notCustomer: 'spam' }), [message()]);
    api.on('DELETE', `/customers/${CUSTOMER}/not-customer`, { status: 200, body: PLAIN });
    const { user } = renderApp(`/conversations/${ID}`);

    expect(await screen.findByText('Не клиент · Спам')).toBeInTheDocument();
    expect(screen.getByText('Не клиент: Спам')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вернуть AI' })).toBeDisabled();
    expect(
      screen.getByText(/Контакт отмечен «Не клиент»: бот ему не отвечает/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Это клиент' }));
    await waitFor(() => expect(calls(api, UNMARK)).toHaveLength(1));
  });

  it('marks a contact from the menu of the chat', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    api.on('PUT', `/customers/${CUSTOMER}/not-customer`, { status: 200, body: MARKED });
    const { user } = renderApp(`/conversations/${ID}`);

    await chooseInMenu(user, 'Не клиент…');
    const dialog = await screen.findByRole('dialog', { name: 'Отметить: не клиент' });
    await user.click(within(dialog).getByRole('radio', { name: 'Личный контакт' }));
    await user.click(within(dialog).getByRole('button', { name: 'Отметить' }));

    await waitFor(() => expect(calls(api, MARK)).toHaveLength(1));
    expect(calls(api, MARK)[0]?.body).toEqual({ kind: 'personal' });
  });

  it('lists the contacts marked «Не клиент» in «Диалоги» with their kind', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/conversations', {
      status: 200,
      body: { conversations: [conversation({ notCustomer: 'staff' })], nextBefore: null },
    });
    const { user } = renderApp('/conversations');

    expect(await screen.findByText('Не клиент · Сотрудник')).toBeInTheDocument();
    await user.click(screen.getByText('Не клиенты'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=not_customers'),
    );
  });

  it('says why a deal, a lead or a deal back in work is refused while the mark stands', () => {
    const i18n = createI18n();
    i18n.addResourceBundle('ru', 'deals', deals);
    const text = dealErrorMessage(
      new ApiRequestError(409, DealErrorCode.notCustomer, 'Not a customer'),
      i18n.getFixedT('ru', 'deals'),
      i18n.getFixedT('ru'),
    );
    expect(text).toBe(
      'Контакт отмечен «Не клиент»: сделку и заявку открыть нельзя. Сначала нажмите «Это клиент».',
    );
  });
});
