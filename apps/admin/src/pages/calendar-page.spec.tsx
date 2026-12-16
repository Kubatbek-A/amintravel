import type { FollowUpRow } from '@amin/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AT, calls, conversation, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER } from '../test/customers.js';
import { addressNow, BAKYT, DEAL, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

/**
 * The clock of these tests: 16.12.2026, a Wednesday, noon in Bishkek (stage 10, part 109) — the
 * grid of December 2026 runs from Monday 30.11 to Sunday 03.01.2027, the week from 14.12 to 20.12.
 */
const NOW = new Date('2026-12-16T06:00:00.000Z');
const TODAY = '2026-12-16';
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

/** Another customer's follow-up: its own id and name. */
const named = (n: number, name: string, values: Partial<FollowUpRow> = {}): FollowUpRow =>
  followUp({
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e3${n}`,
    customer: { ...conversation().customer, name },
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

/** A phone: no width of `md` (Mantine's `useMatches`). */
const onPhone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));

/** «Календарь» (stage 10, parts 107 and 109). */
describe('the calendar of the follow-ups', () => {
  beforeAll(() => import('./calendar-page.js'));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW, shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is in «Работа» right after «Клиенты» and opens on the month from Monday', async () => {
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
    const grid = await screen.findByRole('grid', { name: 'Декабрь 2026' });
    expect(screen.getByRole('heading', { name: 'Декабрь 2026' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Месяц' })).toBeChecked();
    expect(
      screen
        .getAllByRole('radio')
        .slice(0, 4)
        .map((radio) => radio.getAttribute('value')),
    ).toEqual(['month', 'week', 'today', 'overdue']);
    expect(addressNow().get('view')).toBeNull();
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((day) => day.textContent),
    ).toEqual(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']);
    const days = within(grid).getAllByRole('gridcell');
    expect(days).toHaveLength(35);
    expect(days[0]).toHaveAttribute('data-day', '2026-11-30');
    expect(days.at(-1)).toHaveAttribute('data-day', '2027-01-03');
    expect(within(grid).getByRole('gridcell', { name: '16.12: отметок 1' })).toHaveAttribute(
      'aria-current',
      'date',
    );
    // The whole grid at once, up to 2 000.
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe('2026-11-30'));
    expect(Object.fromEntries(lists(api).at(-1)!)).toEqual({
      from: '2026-11-30',
      to: '2027-01-03',
      scope: 'mine_or_none',
      limit: '2000',
    });
    expect(calls(api, 'GET /api/follow-ups/counts')[0]?.search).toBe('?scope=mine_or_none');
  });

  it('shows the names in the days with the colour of why, the time, «примерно», and «ещё»', async () => {
    withCalendar([
      named(1, 'Айгуль', { dueTime: '15:00', reason: 'thinking' }),
      named(2, 'Бакыт', { approx: true }),
      named(3, 'Нурлан', { dueTime: '10:00', reason: 'silent' }),
      named(4, 'Жылдыз', { dueTime: '18:00' }),
      named(5, 'Эрмек', { dueTime: '19:00' }),
    ]);
    const { user } = renderAt('/calendar');

    const cell = await screen.findByRole('gridcell', { name: '16.12: отметок 5' });
    expect(
      within(cell)
        .getAllByRole('button', { name: /,/ })
        .map((chip) => chip.getAttribute('aria-label')),
    ).toEqual([
      'Бакыт, Обещал написать, примерно',
      'Нурлан, Молчит, 10:00',
      'Айгуль, Думает, 15:00',
    ]);
    expect(within(cell).getByText('Нурлан')).toBeInTheDocument();
    expect(within(cell).getByText('10:00')).toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Обозначения' })).toHaveTextContent(
      /Думает.*Обещал написать.*Молчит.*Напоминание менеджера.*Просрочено.*примерно/,
    );

    await user.click(within(cell).getByRole('button', { name: 'ещё 2' }));
    const day = await screen.findByRole('region', { name: 'Отметки 16.12' });
    expect(day.querySelectorAll('[data-follow-up]')).toHaveLength(5);
    expect(within(day).getByRole('checkbox', { name: 'Выбрать: Эрмек' })).toBeInTheDocument();

    await user.click(within(day).getByRole('button', { name: 'Скрыть' }));
    expect(screen.queryByRole('region', { name: 'Отметки 16.12' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Все отметки дня 18.12' }));
    expect(
      within(await screen.findByRole('region', { name: 'Отметки 18.12' })).getByText('Отметок нет'),
    ).toBeInTheDocument();
  });

  it('shows the overdue red, still to be dragged', async () => {
    withCalendar([named(1, 'Бакыт', { dueOn: '2026-12-15' })]);
    renderAt('/calendar');
    const late = await screen.findByRole('button', {
      name: 'Бакыт, Обещал написать, просрочено',
    });
    expect(late).toHaveAttribute('data-overdue', 'true');
    expect(late).toHaveAttribute('draggable', 'true');
  });

  it('shows the done ones on the day they were done, dim, not to be dragged', async () => {
    const api = withCalendar([
      named(1, 'Айгуль', { doneAt: '2026-12-14T08:00:00.000Z', outcome: 'wrote' }),
    ]);
    renderAt('/calendar?done=1');
    const chip = await screen.findByRole('button', { name: 'Айгуль, Обещал написать, Написал' });
    expect(chip).toHaveAttribute('data-done', 'true');
    expect(chip).toHaveAttribute('draggable', 'false');
    expect(chip.closest('[role="gridcell"]')).toHaveAttribute('data-day', '2026-12-14');
    expect(lists(api).at(-1)?.get('status')).toBe('done');
  });

  it('opens a follow-up of the month with all of it and what to do with it', async () => {
    const api = withCalendar([followUp({ dueTime: '15:00', lastCustomerMessageAt: AT })]);
    const { user } = renderAt('/calendar');

    await user.click(await screen.findByRole('button', { name: 'Айгуль, Обещал написать, 15:00' }));
    const panel = await screen.findByRole('dialog', { name: 'Айгуль' });
    expect(within(panel).getByText('Обещал написать сегодня · к 15:00')).toBeInTheDocument();
    expect(within(panel).getByText('Напишу после зарплаты')).toBeInTheDocument();
    expect(
      within(panel).getByText(/^Предлагали: Rixos Premium · 20\.01 · 7 ночей/),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText(/Предложены туры, Турция · WhatsApp · Пишет: Бакыт · клиент молчит/),
    ).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Написать' })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
    expect(within(panel).getByRole('link', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/?customer=${CUSTOMER}`,
    );
    expect(within(panel).getByRole('button', { name: 'Перенести' })).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Готово' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Написал' }));
    await waitFor(() =>
      expect(calls(api, `POST /api/follow-ups/${ROW}/done`)[0]?.body).toEqual({
        outcome: 'wrote',
      }),
    );

    await user.click(within(panel).getByRole('button', { name: 'Изменить' }));
    expect(await screen.findByRole('dialog', { name: 'Изменить отметку' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Айгуль' })).not.toBeInTheDocument();
  });

  it('moves a follow-up to another day of the month by dragging it, the time kept', async () => {
    const api = withCalendar([
      followUp({ dueOn: '2026-12-18', dueTime: '15:00' }),
      named(2, 'Бакыт', { dueOn: '2026-12-18', canChange: false }),
    ]);
    renderAt('/calendar');
    const chip = await screen.findByRole('button', { name: 'Айгуль, Обещал написать, 15:00' });
    expect(chip).toHaveAttribute('draggable', 'true');
    // Another manager's: not dragged.
    expect(screen.getByRole('button', { name: 'Бакыт, Обещал написать' })).toHaveAttribute(
      'draggable',
      'false',
    );

    // Never to a day before today.
    const past = screen.getByRole('gridcell', { name: /^15\.12:/ });
    fireEvent.dragStart(chip);
    fireEvent.dragOver(past);
    fireEvent.drop(past);

    const monday = screen.getByRole('gridcell', { name: /^21\.12:/ });
    fireEvent.dragStart(chip);
    fireEvent.dragOver(monday);
    fireEvent.drop(monday);

    // In its new day at once.
    expect(
      within(monday).getByRole('button', { name: 'Айгуль, Обещал написать, 15:00' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(calls(api, `PATCH /api/follow-ups/${ROW}`)).toHaveLength(1));
    expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({ dueOn: '2026-12-21' });
  });

  it('shows a week in seven columns, no time first, and moves a card by dragging it', async () => {
    const api = withCalendar([
      followUp({ dueOn: '2026-12-17', dueTime: '10:00' }),
      named(2, 'Бакыт', { dueOn: '2026-12-17', reason: 'thinking', holder: null }),
    ]);
    renderAt('/calendar?view=week');

    const grid = await screen.findByRole('grid', { name: '14–20 декабря 2026' });
    expect(screen.getByRole('heading', { name: '14–20 декабря 2026' })).toBeInTheDocument();
    expect(
      within(grid)
        .getAllByRole('gridcell')
        .map((day) => day.getAttribute('data-day')),
    ).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
    expect(within(grid).getByRole('gridcell', { name: '16.12: отметок 0' })).toHaveAttribute(
      'aria-current',
      'date',
    );
    const thursday = within(grid).getByRole('gridcell', { name: '17.12: отметок 2' });
    expect(within(thursday).getByText('Чт, 17')).toBeInTheDocument();
    const cards = within(thursday).getAllByRole('button');
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Бакыт, Думает',
      'Айгуль, Обещал написать, 10:00',
    ]);
    expect(within(cards[0]!).getByText('Думает')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Пишет: никто')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Пишет: Бакыт')).toBeInTheDocument();
    await waitFor(() => expect(lists(api).at(-1)?.get('limit')).toBe('2000'));
    expect(lists(api).at(-1)?.get('from')).toBe('2026-12-14');
    expect(lists(api).at(-1)?.get('to')).toBe('2026-12-20');

    const saturday = within(grid).getByRole('gridcell', { name: '19.12: отметок 0' });
    fireEvent.dragStart(cards[1]!);
    fireEvent.dragOver(saturday);
    fireEvent.drop(saturday);
    await waitFor(() =>
      expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({ dueOn: '2026-12-19' }),
    );
  });

  it('turns the months and comes back to today', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar');
    await screen.findByRole('grid', { name: 'Декабрь 2026' });

    await user.click(screen.getByRole('button', { name: 'Вперёд' }));
    expect(await screen.findByRole('grid', { name: 'Январь 2027' })).toBeInTheDocument();
    expect(addressNow().get('at')).toBe('2027-01-01');
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe('2026-12-28'));
    expect(lists(api).at(-1)?.get('to')).toBe('2027-01-31');

    await user.click(screen.getByRole('button', { name: 'Сегодня' }));
    expect(await screen.findByRole('grid', { name: 'Декабрь 2026' })).toBeInTheDocument();
    expect(addressNow().get('at')).toBeNull();
  });

  it('shows a month on a phone with dots and the list of a day under it; a week as a list', async () => {
    onPhone();
    withCalendar([followUp(), named(2, 'Бакыт', { dueOn: '2026-12-18', reason: 'silent' })]);
    const { user } = renderAt('/calendar');

    const today = await screen.findByRole('region', { name: 'Отметки 16.12' });
    expect(within(today).getByRole('link', { name: 'Айгуль' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Айгуль,/ })).not.toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: '18.12: отметок 1' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Все отметки дня 18.12' }));
    const day = await screen.findByRole('region', { name: 'Отметки 18.12' });
    expect(within(day).getByRole('link', { name: 'Бакыт' })).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Неделя' }));
    expect(await screen.findByRole('group', { name: '18.12' })).toBeInTheDocument();
    expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  });

  it('shows who, why and since when, what was offered, the stage, the channel, who writes', async () => {
    withCalendar([followUp({ dueTime: '15:00', approx: true, lastCustomerMessageAt: AT })]);
    renderAt('/calendar?view=today');

    const row = await screen.findByText('Айгуль');
    const card = row.closest('[data-follow-up]') as HTMLElement;
    expect(row).toHaveAttribute('href', `/?customer=${CUSTOMER}`);
    expect(within(card).getByText('Обещал написать')).toBeInTheDocument();
    expect(
      within(card).getByText('Обещал написать сегодня · примерно · к 15:00'),
    ).toBeInTheDocument();
    expect(within(card).getByText('Напишу после зарплаты')).toBeInTheDocument();
    expect(
      within(card).getByText(/^Предлагали: Rixos Premium · 20\.01 · 7 ночей/),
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
    await waitFor(() => expect(lists(api).at(-1)?.get('from')).toBe('2026-12-14'));
    expect(lists(api).at(-1)?.get('to')).toBe('2026-12-20');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Причина' }), 'thinking');
    await waitFor(() => expect(addressNow().get('reason')).toBe('thinking'));
    await waitFor(() => expect(lists(api).at(-1)?.get('reason')).toBe('thinking'));

    await user.click(screen.getByRole('radio', { name: 'Просрочено' }));
    await waitFor(() => expect(lists(api).at(-1)?.get('overdue')).toBe('1'));
    expect(lists(api).at(-1)?.get('from')).toBeNull();
    expect(lists(api).at(-1)?.get('limit')).toBeNull();
    expect(addressNow().get('reason')).toBe('thinking');

    await user.click(screen.getByRole('radio', { name: 'Месяц' }));
    await waitFor(() => expect(addressNow().get('view')).toBeNull());
    expect(addressNow().get('reason')).toBe('thinking');
  });

  it('moves a row by a day and marks it done with its outcome', async () => {
    const api = withCalendar();
    const { user } = renderAt('/calendar?view=today');
    await screen.findByText('Айгуль');

    await user.click(screen.getByRole('button', { name: 'Перенести' }));
    await user.click(await screen.findByRole('menuitem', { name: '+1 день' }));
    await waitFor(() =>
      expect(calls(api, `PATCH /api/follow-ups/${ROW}`)[0]?.body).toEqual({
        dueOn: '2026-12-17',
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
    const { user } = renderAt('/calendar?view=today');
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
    const { user } = renderAt('/calendar?view=today');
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
        dueOn: '2026-12-19',
        dueTime: null,
        reason: 'thinking',
        note: null,
      }),
    );
  });
});
