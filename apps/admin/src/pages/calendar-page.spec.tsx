import { type FollowUpRow, followUpToday, shiftDay, weekStart } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AT, calls, conversation, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER } from '../test/customers.js';
import { addressNow, BAKYT, DEAL, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const TODAY = followUpToday();
const ROW = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e21';
const ROW_2 = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e22';

const followUp = (values: Partial<FollowUpRow> = {}): FollowUpRow => ({
  id: ROW,
  dueOn: TODAY,
  dueTime: null,
  reason: 'will_write',
  approx: false,
  note: 'Напишу после зарплаты',
  author: 'bot',
  setAt: AT,
  createdAt: AT,
  holder: BAKYT,
  assignee: null,
  createdBy: null,
  doneAt: null,
  outcome: null,
  doneBy: null,
  customer: conversation().customer,
  conversationId: conversation().id,
  channel: 'whatsapp',
  deal: {
    id: DEAL,
    stage: 'offers_shown',
    destination: 'Турция',
    tripFrom: null,
    tripTo: null,
    amount: null,
    currency: null,
    closedAt: null,
  },
  offer: {
    source: 'offer',
    hotel: 'Rixos Premium',
    checkIn: '2027-01-20',
    nights: 7,
    price: 2_500,
    currency: 'USD',
  },
  lastCustomerMessageAt: null,
  canChange: true,
  canDelete: true,
  ...values,
});

/** The calendar with these rows at every read, the counts of the menu, the managers. */
function withCalendar(rows: FollowUpRow[] = [followUp()]): FetchMock {
  const api = signedIn(STAFF);
  api.on('GET', '/follow-ups', { status: 200, body: { rows, more: false, today: TODAY } });
  api.on('GET', '/follow-ups/counts', { status: 200, body: { today: 2, overdue: 1 } });
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
  api.on('PATCH', `/follow-ups/${ROW}`, { status: 200, body: followUp() });
  api.on('POST', `/follow-ups/${ROW}/done`, { status: 200, body: followUp({ doneAt: AT }) });
  api.on('POST', '/follow-ups/bulk', { status: 200, body: { changed: 2, skipped: 0 } });
  return api;
}

const lists = (api: FetchMock) =>
  calls(api, 'GET /api/follow-ups').map((call) => new URLSearchParams(call.search));

/** «Календарь» (stage 10, part 107). */
describe('the calendar of the follow-ups', () => {
  beforeAll(() => import('./calendar-page.js'));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in «Работа» right after «Клиенты», with today’s and the overdue beside it', async () => {
    const api = withCalendar();
    const { user } = renderAt('/');
    const menu = await screen.findByRole('navigation', { name: 'Меню' });

    const link = await within(menu).findByRole('link', { name: /Календарь/ });
    expect(
      await within(link).findByLabelText('Отметки на сегодня и просроченные: 3'),
    ).toBeInTheDocument();
    const names = within(menu)
      .getAllByRole('link')
      .map((item) => item.getAttribute('href'));
    expect(names.slice(0, 2)).toEqual(['/', '/calendar']);

    await user.click(link);

    expect(await screen.findByRole('heading', { name: 'Календарь' })).toBeInTheDocument();
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe(TODAY));
    expect(Object.fromEntries(lists(api).at(-1)!)).toEqual({
      from: TODAY,
      to: TODAY,
      scope: 'mine_or_none',
    });
    expect(calls(api, 'GET /api/follow-ups/counts')[0]?.search).toBe('?scope=mine_or_none');
  });

  it('shows who, why and since when, what was offered, the stage, the channel, who writes', async () => {
    withCalendar([followUp({ dueTime: '15:00', approx: true, lastCustomerMessageAt: AT })]);
    renderAt('/calendar');

    const row = await screen.findByText('Айгуль');
    const card = row.closest('[data-follow-up]') as HTMLElement;
    expect(row).toHaveAttribute('href', `/?customer=${CUSTOMER}`);
    expect(within(card).getByText('Обещал написать')).toBeInTheDocument();
    expect(
      within(card).getByText('Обещал написать сегодня · примерно · к 15:00'),
    ).toBeInTheDocument();
    expect(within(card).getByText('Напишу после зарплаты')).toBeInTheDocument();
    expect(
      within(card).getByText('Предлагали: Rixos Premium · 20.01 · 7 ночей · 2 500 USD'),
    ).toBeInTheDocument();
    expect(
      within(card).getByText(/Предложены туры, Турция · WhatsApp · Пишет: Бакыт/),
    ).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Написать' })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
  });

  it('switches the views and keeps the filters in the address', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('radio', { name: 'Неделя' }));
    await waitFor(() => expect(addressNow().get('view')).toBe('week'));
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe(weekStart(TODAY)));
    expect(lists(api).at(-1)?.get('to')).toBe(shiftDay(weekStart(TODAY), 6));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Причина' }), 'thinking');
    await waitFor(() => expect(addressNow().get('reason')).toBe('thinking'));
    await waitFor(() => expect(lists(api).at(-1)?.get('reason')).toBe('thinking'));

    await user.click(screen.getByRole('radio', { name: 'Просрочено' }));
    await waitFor(() => expect(lists(api).at(-1)?.get('overdue')).toBe('1'));
    expect(lists(api).at(-1)?.get('from')).toBeNull();
    expect(addressNow().get('reason')).toBe('thinking');
  });

  it('moves a row by a day and marks it done with its outcome', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('button', { name: 'Перенести' }));
    await user.click(await screen.findByRole('menuitem', { name: '+1 день' }));
    await waitFor(() =>
      expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({
        dueOn: shiftDay(TODAY, 1),
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Готово' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Написал' }));
    await waitFor(() =>
      expect(calls(api, `POST /api/follow-ups/${ROW}/done`)[0]?.body).toEqual({
        outcome: 'wrote',
      }),
    );
  });

  it('chooses several rows and marks them done at once', async () => {
    const api = withCalendar([
      followUp(),
      followUp({ id: ROW_2, customer: { ...conversation().customer, name: 'Бакыт' } }),
    ]);
    const { user } = renderAt('/calendar');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('checkbox', { name: 'Выбрать: Айгуль' }));
    await user.click(screen.getByRole('checkbox', { name: 'Выбрать: Бакыт' }));
    const bar = screen.getByRole('toolbar', { name: 'Действия с выбранными' });
    expect(within(bar).getByText('Выбрано: 2')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Готово' }));

    await waitFor(() =>
      expect(calls(api, 'POST /api/follow-ups/bulk')[0]?.body).toEqual({
        ids: [ROW, ROW_2],
        action: { kind: 'done', outcome: 'done' },
      }),
    );
    expect(await screen.findByText('Изменено: 2, пропущено: 0')).toBeInTheDocument();
  });

  it('adds a follow-up for a customer found by a name, on a quick day', async () => {
    const api = withCalendar([]);
    api.on('GET', '/customers', {
      status: 200,
      body: {
        customers: [
          {
            customer: conversation().customer,
            instagram: null,
            source: null,
            tags: [],
            lastContactAt: AT,
            assignedManager: null,
            openDeal: null,
            archivedAt: null,
            createdAt: AT,
          },
        ],
        nextBefore: null,
      },
    });
    api.on('POST', '/follow-ups', { status: 201, body: followUp() });
    const { user } = renderAt('/calendar');
    await screen.findByText('Отметок нет');

    await user.click(screen.getByRole('button', { name: 'Добавить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая отметка' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Клиент' }), 'Айг');
    await user.click(await within(dialog).findByRole('listitem'));
    await user.click(within(dialog).getByRole('button', { name: 'Через 3 дня' }));
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'thinking');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(calls(api, 'POST /api/follow-ups')[0]?.body).toEqual({
        customerId: CUSTOMER,
        dueOn: shiftDay(TODAY, 3),
        dueTime: null,
        reason: 'thinking',
        note: null,
      }),
    );
  });
});
