import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, conversation, customer, signedIn, STAFF } from '../test/conversations.js';
import {
  crmCountCalls,
  crmCountsOf,
  crmRow,
  lastRows,
  rowsCalls,
  rowsOf,
  withCrm,
} from '../test/crm.js';
import {
  addressNow,
  DEAL,
  DEAL_2,
  DEAL_3,
  dealSummary,
  MOVED_CURSOR,
  pathNow,
  renderAt,
} from '../test/deals.js';

/**
 * The CRM page (stage 10, part 62; task 11) as the list of «Сделки» was checked (stage 8, part 5):
 * the table, the counters, the order, the pages — now one row for each customer, under the tabs.
 */
describe('the CRM page: the list', () => {
  /** The page's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./crm-page.js'));

  it('is the home page, first in the menu, and shows a customer with the current affair in a row', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      crmRow(dealSummary(), {
        lead: {
          id: DEAL_3,
          status: 'new',
          hotel: 'Rixos Premium',
          price: 900,
          currency: 'USD',
          count: 2,
        },
        lastMessage: { author: 'customer', type: 'text', text: 'Есть места?', at: AT },
        action: {
          kind: 'customer_waiting',
          since: AT,
          attention: null,
          paymentDueOn: null,
          reminder: null,
        },
        tags: ['vip'],
      }),
    ]);
    renderAt('/');

    const menu = await screen.findByRole('navigation', { name: 'Меню' });
    const links = await within(menu).findAllByRole('link');
    // Stage 10, part 107: «Календарь» right after «Клиенты».
    expect(links.slice(0, 3).map((link) => link.textContent?.replace(/\d+/g, ''))).toEqual([
      'Клиенты',
      'Календарь',
      'Диалоги',
    ]);
    expect(within(menu).queryByRole('link', { name: /Сделки|Заявки|Сегодня/ })).toBeNull();

    const table = await screen.findByRole('table', { name: 'Клиенты' });
    const row = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(row).getByText('+996555123456')).toBeInTheDocument();
    // The columns of the windows from 1200 and 1400 px: hidden on the test's narrower one.
    expect(within(row).getByRole('link', { name: 'WhatsApp', hidden: true })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
    expect(within(row).getByText('Заявка')).toBeInTheDocument();
    expect(within(row).getByText('Турция')).toBeInTheDocument();
    expect(within(row).getByText('3 нояб. 2026 г. – 10 нояб. 2026 г.')).toBeInTheDocument();
    expect(within(row).getByText('1 000 USD')).toBeInTheDocument();
    // Nobody holds the customer: «Взять себе» in the row, as «Без ответственного» had it; the cell
    // under «Ответственный» says only «Никто» (stage 10, part 103).
    expect(within(row).getByText('Никто')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Взять себе' })).toBeInTheDocument();
    expect(within(row).getByText(/^Клиент написал, нет ответа/)).toBeInTheDocument();
    expect(within(row).getByText('Rixos Premium')).toBeInTheDocument();
    expect(within(row).getByText(/Новая · ещё 1/)).toBeInTheDocument();
    // The sum of the newest lead beside the tour (the «Заявки» section showed it).
    expect(within(row).getByText('Заявка: 900 USD')).toBeInTheDocument();
    expect(within(row).getByText('Есть места?')).toBeInTheDocument();
    expect(within(row).getByText('vip')).toBeInTheDocument();
    expect(within(row).getByText(/^Автоматически,/)).toBeInTheDocument();
    // «Нужно действие» first: the queue of the manager and of nobody.
    expect(screen.getByRole('tab', { name: /Нужно действие/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(lastRows(api).get('tab')).toBe('action');
    expect(lastRows(api).get('scope')).toBe('mine_or_none');
    expect(addressNow().toString()).toBe('');
  });

  it('shows the tabs with their counts from one request, and a tab chosen in the address', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [crmRow()], crmCountsOf({ action: 4, unheld: 2, mine: 1, open: 9, closed: 3 }));
    const { user } = renderAt('/');
    await screen.findByRole('table', { name: 'Клиенты' });

    const tabs = screen.getByRole('tablist', { name: 'Что показывать' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Нужно действие4', 'Без ответственного2', 'Мои1', 'Все в работе9', 'Завершённые3']);
    await user.click(within(tabs).getByRole('tab', { name: /Все в работе/ }));

    await waitFor(() => expect(lastRows(api).get('tab')).toBe('open'));
    expect(addressNow().get('tab')).toBe('open');
    expect(lastRows(api).get('sort')).toBe('moved');

    await user.click(within(tabs).getByRole('tab', { name: /Завершённые/ }));
    await waitFor(() => expect(lastRows(api).get('tab')).toBe('closed'));
    // Every tab is counted by the same request.
    expect(new Set(crmCountCalls(api).map((call) => call.route))).toEqual(
      new Set(['GET /api/crm/counts']),
    );
  });

  it('shows who holds the customer, the reason of a lost deal, an erased customer and one without a deal', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      crmRow(
        dealSummary({
          assignedManager: { id: STAFF.id, name: 'Анна' },
          lastAction: {
            kind: 'assigned',
            actor: 'manager',
            manager: { id: STAFF.id, name: 'Бакыт' },
            at: AT,
          },
        }),
      ),
      crmRow(
        dealSummary({
          id: DEAL_2,
          customer: customer({ id: DEAL_2, name: null, phone: null, erasedAt: AT }),
          stage: 'lost',
          lostReason: 'competitor',
          destination: null,
          tripFrom: null,
          tripTo: null,
          amount: null,
          currency: null,
          lastAction: null,
        }),
      ),
      crmRow(null, { customer: customer({ id: DEAL_3, name: 'Гуля', phone: null }) }),
    ]);
    renderAt('/?tab=closed');
    const table = await screen.findByRole('table', { name: 'Клиенты' });

    const held = within(table).getByRole('row', { name: /Айгуль/ });
    expect(within(held).getByText('Анна')).toBeInTheDocument();
    expect(within(held).getByText(/^Бакыт,/)).toBeInTheDocument();

    const lost = within(table).getByRole('row', { name: /Удалённый клиент/ });
    expect(within(lost).getByText('Проиграна')).toBeInTheDocument();
    expect(within(lost).getByText('Ушёл к другим')).toBeInTheDocument();
    expect(within(lost).getAllByText('—').length).toBeGreaterThanOrEqual(3);

    const bare = within(table).getByRole('row', { name: /Гуля/ });
    expect(within(bare).getByText('Без стадии')).toBeInTheDocument();
  });

  it('filters the table by a counter of the stages, and takes the filter off the same way', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [crmRow()], crmCountsOf({ open: 3 }, { lead: 2, new_contact: 1 }));
    const { user } = renderAt('/?tab=open');
    await screen.findByRole('table', { name: 'Клиенты' });

    const lead = await screen.findByRole('button', { name: 'Заявка: 2' });
    expect(screen.getByRole('button', { name: 'Все: 3' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /^Вернулся/ })).not.toBeInTheDocument();

    await user.click(lead);
    await waitFor(() => expect(lastRows(api).getAll('stages')).toEqual(['lead']));
    expect(addressNow().getAll('stages')).toEqual(['lead']);
    expect(screen.getByRole('button', { name: 'Заявка: 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The counters do not depend on the stage: they are not asked again (the other request is the
    // count of the menu, of «Нужно действие»).
    expect(
      crmCountCalls(api).filter((call) => new URLSearchParams(call.search).get('tab') === 'open'),
    ).toHaveLength(1);

    await user.click(await screen.findByRole('button', { name: 'Новый контакт: 1' }));
    await waitFor(() => expect(lastRows(api).getAll('stages')).toEqual(['new_contact', 'lead']));

    await user.click(screen.getByRole('button', { name: 'Все: 3' }));
    await waitFor(() => expect(lastRows(api).has('stages')).toBe(false));
    expect(addressNow().toString()).toBe('tab=open');
  });

  it('adds the next page, and a customer who came on two pages is one row', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    api.on('GET', '/crm/rows', (_init, url) => ({
      status: 200,
      body:
        url.searchParams.get('before') === MOVED_CURSOR
          ? rowsOf([
              crmRow(dealSummary({ destination: 'Египет' })),
              crmRow(
                dealSummary({
                  id: DEAL_3,
                  customer: customer({ id: DEAL_3, name: 'Бакыт', phone: null }),
                }),
              ),
            ])
          : rowsOf(
              [
                crmRow(),
                crmRow(
                  dealSummary({
                    id: DEAL_2,
                    customer: customer({ id: DEAL_2, name: 'Гуля', phone: null }),
                  }),
                ),
              ],
              { nextBefore: MOVED_CURSOR },
            ),
    }));
    const { user } = renderAt('/?tab=open');
    const table = await screen.findByRole('table', { name: 'Клиенты' });

    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();
    // The header and three customers.
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(within(table).getAllByRole('row', { name: /Айгуль/ })).toHaveLength(1);
    expect(within(table).getByText('Египет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
  });

  it('starts the list again on another order: a cursor is good for its own order only', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const STAGE_CURSOR = `stage_5_${DEAL}`;
    api.on('GET', '/crm/rows', (_init, url) => ({
      status: 200,
      body: rowsOf([crmRow()], {
        nextBefore:
          url.searchParams.get('sort') === 'stage'
            ? url.searchParams.has('before')
              ? null
              : STAGE_CURSOR
            : url.searchParams.has('before')
              ? null
              : MOVED_CURSOR,
      }),
    }));
    const { user } = renderAt('/?tab=open');
    await screen.findByRole('table', { name: 'Клиенты' });
    // A column of the windows from 1200 px: hidden on the test's narrower one, so found by its text.
    expect(screen.getByText('Последнее сообщение').closest('th')).toHaveAttribute(
      'aria-sort',
      'other',
    );
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(lastRows(api).get('before')).toBe(MOVED_CURSOR));

    await user.click(await screen.findByRole('button', { name: 'Стадия' }));

    await waitFor(() => expect(lastRows(api).get('sort')).toBe('stage'));
    expect(lastRows(api).has('before')).toBe(false);
    expect(addressNow().get('sort')).toBe('stage');
    expect(await screen.findByRole('columnheader', { name: /Стадия/ })).toHaveAttribute(
      'aria-sort',
      'other',
    );

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(lastRows(api).get('before')).toBe(STAGE_CURSOR));
  });

  it('says so when a tab is empty', async () => {
    const api = signedIn(STAFF);
    withCrm(api, []);
    renderAt('/?tab=open');

    expect(await screen.findByText('Клиентов в работе нет.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Клиенты' })).not.toBeInTheDocument();
  });

  it('shows an error and reads again on «Повторить»', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    let broken = true;
    api.on('GET', '/crm/rows', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: rowsOf([crmRow()]) },
    );
    const { user } = renderAt('/?tab=open');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Что-то пошло не так. Повторите попытку.',
    );
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('table', { name: 'Клиенты' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the table when only the counts fail, and reads them again', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    let broken = true;
    api.on('GET', '/crm/counts', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: crmCountsOf({ open: 1 }, { lead: 1 }) },
    );
    const { user } = renderAt('/?tab=open');

    expect(await screen.findByRole('table', { name: 'Клиенты' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('button', { name: 'Заявка: 1' })).toBeInTheDocument();
  });

  it('opens the card of a customer by the row, keeping the filters and not reading the list again', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const { user } = renderAt('/?tab=open&channel=instagram');
    const table = await screen.findByRole('table', { name: 'Клиенты' });
    const before = rowsCalls(api).length;

    await user.click(within(table).getByText('Турция'));

    await waitFor(() => expect(addressNow().get('customer')).toBe(customer().id));
    expect(addressNow().get('channel')).toBe('instagram');
    expect(addressNow().get('tab')).toBe('open');
    expect(within(table).getByRole('row', { name: /Айгуль/ })).toHaveAttribute('data-selected');
    expect(rowsCalls(api)).toHaveLength(before);
  });

  it('opens the card by the name of the customer too, a link that can be opened apart', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const { user } = renderAt('/?tab=open&sort=amount');
    const table = await screen.findByRole('table', { name: 'Клиенты' });

    const name = within(table).getByRole('link', { name: 'Айгуль' });
    expect(name.getAttribute('href')).toBe(`/?tab=open&sort=amount&customer=${customer().id}`);
    await user.click(name);

    await waitFor(() => expect(addressNow().get('customer')).toBe(customer().id));
    expect(pathNow()).toBe('/');
  });

  it('counts under the list only the customers of the stages chosen', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [crmRow()], crmCountsOf({ open: 300 }, { lead: 3, discovery: 297 }));
    api.on('GET', '/crm/rows', {
      status: 200,
      body: rowsOf([crmRow()], { nextBefore: MOVED_CURSOR }),
    });
    renderAt('/?tab=open&stages=lead');

    expect(await screen.findByText('Показано 1 из 3')).toBeInTheDocument();
  });
});
