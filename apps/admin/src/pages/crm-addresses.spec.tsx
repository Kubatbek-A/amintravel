import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { conversation, signedIn, STAFF } from '../test/conversations.js';
import { crmRow, lastRows, withCard } from '../test/crm.js';
import { addressNow, DEAL, dealCard, dealSummary, LEAD, pathNow, renderAt } from '../test/deals.js';

const CUSTOMER = conversation().customer.id;

/**
 * The addresses of the sections the CRM page replaced (stage 10, part 62; task 11, items 6 and 13):
 * each opens the page with the tab, the filters and the card it meant; and the card of a customer
 * is the same from the table, the board and a conversation.
 */
describe('the CRM page: the old addresses and one card', () => {
  beforeAll(() => import('./crm-page.js'));

  it('«Сделки» with its filters opens «Все в работе» with the same ones', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt('/deals?channel=instagram&stages=lead&sort=amount');

    await waitFor(() => expect(pathNow()).toBe('/'));
    const address = addressNow();
    expect(address.get('tab')).toBe('open');
    expect(address.get('channel')).toBe('instagram');
    expect(address.getAll('stages')).toEqual(['lead']);
    // «Сделки» showed the manager's and nobody's by default: the link keeps meaning that.
    expect(address.get('assignee')).toBe('mine_or_none');
    await waitFor(() => expect(lastRows(api).get('channel')).toBe('instagram'));
    expect(lastRows(api).get('sort')).toBe('amount');
  });

  it('«Сделки» of the closed deals opens «Завершённые»', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt('/deals?view=closed&assignee=all');

    await waitFor(() => expect(addressNow().get('tab')).toBe('closed'));
    expect(addressNow().has('assignee')).toBe(false);
  });

  it('the card of a deal (`/deals?deal=&tab=history`) opens the card of its customer on «История»', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(`/deals?deal=${DEAL}&tab=history`);

    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
    expect(addressNow().get('card')).toBe('history');
    expect(addressNow().has('deal')).toBe(false);
    const card = await screen.findByRole('dialog', { name: 'Клиент' });
    expect(within(card).getByRole('tab', { name: 'История' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('a case of «Сегодня» (`/?deal=`) opens the card of its customer', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(`/?deal=${DEAL}`);

    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
    expect(await screen.findByRole('dialog', { name: 'Клиент' })).toBeInTheDocument();
  });

  it('the page of a customer opens their card, its tab kept', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(`/customers/${CUSTOMER}?ctab=notes`);

    await waitFor(() => expect(pathNow()).toBe('/'));
    expect(addressNow().get('customer')).toBe(CUSTOMER);
    expect(addressNow().get('card')).toBe('notes');
    expect(await screen.findByRole('dialog', { name: 'Клиент' })).toBeInTheDocument();
  });

  it('«Клиенты» with its search, the archive — «Завершённые»', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt('/customers?q=айгуль&archived=yes&manager=none');

    await waitFor(() => expect(pathNow()).toBe('/'));
    expect(addressNow().get('tab')).toBe('closed');
    expect(addressNow().get('q')).toBe('айгуль');
    expect(addressNow().get('assignee')).toBe('none');
  });

  it('«Заявки» of one status: the filter «Заявка» of «Все в работе»', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt('/leads?status=booked&q=rixos');

    await waitFor(() => expect(pathNow()).toBe('/'));
    expect(addressNow().get('tab')).toBe('open');
    expect(addressNow().get('leadStatus')).toBe('booked');
    expect(addressNow().get('q')).toBe('rixos');
    await waitFor(() => expect(lastRows(api).get('leadStatus')).toBe('booked'));
  });

  it('the page of a lead opens the lead in the card of its customer', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/leads/${LEAD}`, {
      status: 404,
      body: { statusCode: 404, code: 'NOT_FOUND', message: 'x' },
    });
    renderAt(`/leads/${LEAD}`);

    await waitFor(() => expect(pathNow()).toBe('/'));
    expect(addressNow().get('lead')).toBe(LEAD);
    expect(addressNow().get('card')).toBe('tour');
  });

  it('the card is the same from the table, from the board and beside a conversation', async () => {
    const api = signedIn(STAFF);
    withCard(api, { rows: [crmRow(dealSummary())] });
    const { user, unmount } = renderAt('/?tab=open');

    // From the table.
    const table = await screen.findByRole('table', { name: 'Клиенты' });
    await user.click(within(table).getByText('Турция'));
    const fromTable = await screen.findByRole('dialog', { name: 'Клиент' });
    const tabsOf = (root: HTMLElement) =>
      within(root)
        .getAllByRole('tab')
        .map((tab) => tab.textContent);
    await within(fromTable).findByRole('combobox', { name: 'Стадия' });
    const seen = tabsOf(fromTable);
    expect(seen).toEqual(['Чат', 'Тур и заявки', 'Детали', 'Заметки', 'История']);
    unmount();

    // From the board: the same card, the same tabs.
    const again = renderAt('/?tab=open');
    await again.user.click(await screen.findByRole('radio', { name: 'Доска' }));
    await again.user.click(await screen.findByRole('button', { name: /Айгуль/ }));
    const fromBoard = await screen.findByRole('dialog', { name: 'Клиент' });
    await within(fromBoard).findByRole('combobox', { name: 'Стадия' });
    expect(tabsOf(fromBoard)).toEqual(seen);
    expect(addressNow().get('customer')).toBe(CUSTOMER);
  });

  it('a conversation opens the same card over it on a narrow window', async () => {
    const api = signedIn(STAFF);
    withCard(api, { deal: dealCard() });
    renderAt(`/conversations/${conversation().id}?customer=${CUSTOMER}`);

    const card = await screen.findByRole('dialog', { name: 'Клиент' });
    await within(card).findByRole('combobox', { name: 'Стадия' });
    // Its own thread is the chat: the card has the other tabs.
    expect(
      within(card)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Тур и заявки', 'Детали', 'Заметки', 'История']);
  });
});
