import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, conversation, customer, signedIn, STAFF } from '../test/conversations.js';
import {
  addressNow,
  countCalls,
  countsOf,
  DEAL,
  DEAL_2,
  DEAL_3,
  dealSummary,
  lastList,
  listCalls,
  MOVED_CURSOR,
  renderAt,
  withDeals,
} from '../test/deals.js';

/** The «Сделки» section (stage 8, part 5): the table, the counters, the order, the pages. */
describe('the «Сделки» section', () => {
  /** The section's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./deals-page.js'));

  it('stands in the menu after the home page, the conversations and the customers, and shows a deal in a row', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/');

    const menu = await screen.findByRole('navigation', { name: 'Меню' });
    const links = await within(menu).findAllByRole('link');
    expect(links.slice(0, 4).map((link) => link.textContent)).toEqual([
      'Сегодня',
      'Диалоги',
      'Клиенты',
      'Сделки',
    ]);
    await user.click(within(menu).getByRole('link', { name: 'Сделки' }));

    const table = await screen.findByRole('table', { name: 'Сделки' });
    const row = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    // The channel is a column of the windows from 1200 px: hidden on the test's narrower one.
    expect(within(row).getByRole('link', { name: 'WhatsApp', hidden: true })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
    expect(within(row).getByText('Заявка')).toBeInTheDocument();
    expect(within(row).getByText('Турция')).toBeInTheDocument();
    expect(within(row).getByText('3 нояб. 2026 г. – 10 нояб. 2026 г.')).toBeInTheDocument();
    expect(within(row).getByText('1 000 USD')).toBeInTheDocument();
    expect(within(row).getByText('никто')).toBeInTheDocument();
    expect(within(row).getByText(/^Автоматически,/)).toBeInTheDocument();
  });

  it('shows the deals of the manager and of nobody by default', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });

    expect(lastList(api).get('assignee')).toBe('mine_or_none');
    expect(new URLSearchParams(countCalls(api).at(-1)?.search).get('assignee')).toBe(
      'mine_or_none',
    );
    expect(addressNow().toString()).toBe('');
  });

  it('shows who made the last move, the reason of a lost deal and an erased customer', async () => {
    const api = signedIn(STAFF);
    withDeals(api, [
      dealSummary({
        assignedManager: { id: STAFF.id, name: 'Анна' },
        lastAction: {
          kind: 'assigned',
          actor: 'manager',
          manager: { id: STAFF.id, name: 'Бакыт' },
          at: AT,
        },
      }),
      dealSummary({
        id: DEAL_2,
        customer: customer({ name: null, phone: null, erasedAt: AT }),
        stage: 'lost',
        lostReason: 'competitor',
        destination: null,
        tripFrom: null,
        tripTo: null,
        amount: null,
        currency: null,
        lastAction: null,
      }),
    ]);
    renderAt('/deals?view=all&assignee=all');
    const table = await screen.findByRole('table', { name: 'Сделки' });

    const held = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(held).getByText('Анна')).toBeInTheDocument();
    expect(within(held).getByText(/^Бакыт,/)).toBeInTheDocument();

    const lost = within(table).getByRole('row', { name: /Удалённый клиент/ });
    expect(within(lost).getByText('Проиграна')).toBeInTheDocument();
    expect(within(lost).getByText('Ушёл к другим')).toBeInTheDocument();
    expect(within(lost).getAllByText('—').length).toBeGreaterThanOrEqual(3);
  });

  it('filters the table by a counter, and takes the filter off the same way', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deals/counts', {
      status: 200,
      body: countsOf({ lead: 2, new_contact: 1 }),
    });
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });

    const lead = await screen.findByRole('button', { name: 'Заявка: 2' });
    expect(screen.getByRole('button', { name: 'Все: 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /^Вернулся/ })).not.toBeInTheDocument();

    await user.click(lead);
    await waitFor(() => expect(lastList(api).getAll('stages')).toEqual(['lead']));
    expect(addressNow().getAll('stages')).toEqual(['lead']);
    expect(screen.getByRole('button', { name: 'Заявка: 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The counters do not depend on the stage: they are not asked again.
    expect(countCalls(api)).toHaveLength(1);

    await user.click(await screen.findByRole('button', { name: 'Новый контакт: 1' }));
    await waitFor(() => expect(lastList(api).getAll('stages')).toEqual(['new_contact', 'lead']));

    await user.click(screen.getByRole('button', { name: 'Все: 3' }));
    await waitFor(() => expect(lastList(api).has('stages')).toBe(false));
    expect(addressNow().toString()).toBe('');
  });

  it('adds the next page, and a deal that came on two pages is one row', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deals', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('before') === MOVED_CURSOR
          ? {
              deals: [
                dealSummary({ destination: 'Египет' }),
                dealSummary({
                  id: DEAL_3,
                  customer: customer({ name: 'Бакыт', phone: null }),
                }),
              ],
              nextBefore: null,
            }
          : {
              deals: [
                dealSummary(),
                dealSummary({ id: DEAL_2, customer: customer({ name: 'Гуля', phone: null }) }),
              ],
              nextBefore: MOVED_CURSOR,
            },
    }));
    const { user } = renderAt('/deals');
    const table = await screen.findByRole('table', { name: 'Сделки' });

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();
    // The header and three deals.
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getAllByRole('row', { name: /Айгуль/ })).toHaveLength(1);
    expect(within(table).getByText('Египет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('starts the list again on another order: a cursor is good for its own order only', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const STAGE_CURSOR = `stage_5_${DEAL}`;
    api.on('GET', '/deals', (_init, url) => ({
      status: 200,
      body: {
        deals: [dealSummary()],
        nextBefore:
          url.searchParams.get('sort') === 'stage'
            ? url.searchParams.has('before')
              ? null
              : STAGE_CURSOR
            : url.searchParams.has('before')
              ? null
              : MOVED_CURSOR,
      },
    }));
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    // A column of the windows from 1200 px: hidden on the test's narrower one, so found by its text.
    expect(screen.getByText('Дней без движения').closest('th')).toHaveAttribute(
      'aria-sort',
      'other',
    );
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(lastList(api).get('before')).toBe(MOVED_CURSOR));

    await user.click(await screen.findByRole('button', { name: 'Стадия' }));

    await waitFor(() => expect(lastList(api).get('sort')).toBe('stage'));
    expect(lastList(api).has('before')).toBe(false);
    expect(addressNow().get('sort')).toBe('stage');
    expect(await screen.findByRole('columnheader', { name: /Стадия/ })).toHaveAttribute(
      'aria-sort',
      'other',
    );

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(lastList(api).get('before')).toBe(STAGE_CURSOR));
  });

  it('says so when there are no deals', async () => {
    const api = signedIn(STAFF);
    withDeals(api, []);
    renderAt('/deals');

    expect(await screen.findByText('Сделок по этим условиям нет.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Сделки' })).not.toBeInTheDocument();
  });

  it('shows an error and reads again on «Повторить»', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let broken = true;
    api.on('GET', '/deals', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: { deals: [dealSummary()], nextBefore: null } },
    );
    const { user } = renderAt('/deals');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Что-то пошло не так. Повторите попытку.',
    );
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('table', { name: 'Сделки' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the table when only the counters fail, and reads them again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let broken = true;
    api.on('GET', '/deals/counts', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: countsOf({ lead: 1 }) },
    );
    const { user } = renderAt('/deals');

    expect(await screen.findByRole('table', { name: 'Сделки' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('button', { name: 'Заявка: 1' })).toBeInTheDocument();
  });

  it('chooses a deal by its row, keeping the filters and not reading the list again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals?channel=instagram');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    const before = listCalls(api).length;

    await user.click(within(table).getByText('Турция'));

    await waitFor(() => expect(addressNow().get('deal')).toBe(DEAL));
    expect(addressNow().get('channel')).toBe('instagram');
    expect(within(table).getByRole('row', { name: /Айгуль/ })).toHaveAttribute('data-selected');
    expect(listCalls(api)).toHaveLength(before);
  });

  it('chooses a deal by the name of the customer too, a link that can be opened apart', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals?sort=amount');
    const table = await screen.findByRole('table', { name: 'Сделки' });

    const name = within(table).getByRole('link', { name: 'Айгуль' });
    expect(name.getAttribute('href')).toBe(`/deals?sort=amount&deal=${DEAL}`);
    await user.click(name);

    await waitFor(() => expect(addressNow().get('deal')).toBe(DEAL));
  });

  it('counts under the list only the deals of the stages chosen', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deals', {
      status: 200,
      body: { deals: [dealSummary()], nextBefore: MOVED_CURSOR },
    });
    api.on('GET', '/deals/counts', { status: 200, body: countsOf({ lead: 3, discovery: 297 }) });
    renderAt('/deals?stages=lead');

    expect(await screen.findByText('Показано 1 из 3')).toBeInTheDocument();
  });
});
