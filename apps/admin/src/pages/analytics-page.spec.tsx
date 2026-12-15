import { type AnalyticsOverview, analyticsRange } from '@amin/contracts';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bishkekToday } from '../analytics/analytics-text.js';
import { formatDay } from '../format.js';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const BORIS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12';
const CUSTOMER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d20';

function overview(range: ReturnType<typeof analyticsRange>): AnalyticsOverview {
  return {
    range,
    // The last day of the period in Bishkek (UTC+6: the evening of the day before in UTC): the
    // period before began before it.
    dealsSince: new Date(
      new Date(`${range.to}T00:00:00.000Z`).getTime() - 4 * 3_600_000,
    ).toISOString(),
    searchesSince: '2026-11-15T00:00:00.000Z',
    summary: {
      customers: { current: 28, previous: 25 },
      customersWhatsapp: { current: 20, previous: 18 },
      customersInstagram: { current: 8, previous: 7 },
      deals: { current: 19, previous: 20 },
      leads: { current: 6, previous: 6 },
      booked: { current: 3, previous: 0 },
      paid: { current: 2, previous: 1 },
      paidSums: {
        current: [
          { currency: 'EUR', amount: 900 },
          { currency: 'USD', amount: 3_200 },
        ],
        previous: [{ currency: 'USD', amount: 1_500 }],
      },
      paidWithoutSum: 1,
    },
    funnel: {
      steps: [
        { stage: 'new_contact', count: 19 },
        { stage: 'discovery', count: 17 },
        { stage: 'offers_shown', count: 12 },
        { stage: 'tour_chosen', count: 4 },
        { stage: 'lead', count: 4 },
        { stage: 'booked', count: 3 },
        { stage: 'paid', count: 2 },
      ],
      lost: [
        { reason: 'expensive', count: 3 },
        { reason: 'silent', count: 2 },
      ],
    },
    team: {
      bot: { count: 120, medianSeconds: 42 },
      managers: { count: 30, medianSeconds: 1_500 },
      botLeads: 5,
      botHandoffs: 7,
      people: [
        {
          id: BORIS,
          name: 'Борис',
          active: true,
          open: 6,
          paid: 2,
          cohort: 8,
          cohortPaid: 2,
          reply: { count: 30, medianSeconds: 1_500 },
          waiting: 2,
        },
      ],
      unheldWaiting: 0,
    },
    demand: {
      destinations: [
        { name: 'Турция', count: 9 },
        { name: 'ОАЭ', count: 4 },
      ],
      noDestination: 6,
      months: [{ month: '2027-01', count: 7 }],
      noMonth: 12,
      excursion: 2,
      hotel: 4,
      empty: [{ country: 'Египет', searched: 5, empty: 3 }],
    },
  };
}

function signedIn(manager: typeof MANAGER | typeof STAFF) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/analytics', (_init, url) => {
    const range = {
      from: url.searchParams.get('from')!,
      to: url.searchParams.get('to')!,
      compareFrom: url.searchParams.get('compareFrom')!,
      compareTo: url.searchParams.get('compareTo')!,
    };
    return { status: 200, body: overview(range) };
  });
  return api;
}

const queryOf = (range: ReturnType<typeof analyticsRange>) =>
  `?from=${range.from}&to=${range.to}&compareFrom=${range.compareFrom}&compareTo=${range.compareTo}`;

describe('the «Аналитика» page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of an administrator and shows the month against the month before', async () => {
    const api = signedIn(MANAGER);
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Аналитика' }));

    expect(await screen.findByRole('heading', { name: 'Аналитика' })).toBeInTheDocument();
    const month = analyticsRange('month', bishkekToday());
    await waitFor(() =>
      expect(api.calls().find((call) => call.route === 'GET /api/analytics')?.search).toBe(
        queryOf(month),
      ),
    );
    const summary = await screen.findByRole('region', { name: 'Итог периода' });
    expect(
      within(summary).getByRole('button', { name: 'Новые клиенты: 28 — показать клиентов' }),
    ).toBeInTheDocument();
    expect(within(summary).getByText('▲ 12 % · было 25')).toBeInTheDocument();
    expect(within(summary).getByText('▼ 5 % · было 20')).toBeInTheDocument();
    expect(within(summary).getByText('▲ было 0')).toBeInTheDocument();
    expect(within(summary).getByText('как в прошлом периоде')).toBeInTheDocument();
    expect(
      within(summary).getByRole('button', {
        name: 'Новые клиенты, Instagram: 8 — показать клиентов',
      }),
    ).toBeInTheDocument();
    expect(within(summary).getByText('900 EUR')).toBeInTheDocument();
    expect(within(summary).getByText('3 200 USD')).toBeInTheDocument();
    expect(within(summary).getByText('ещё 1 без суммы')).toBeInTheDocument();
    expect(within(summary).getByText('было: 1 500 USD')).toBeInTheDocument();
  });

  it('marks the biggest drop of the funnel and lists the reasons of the lost deals', async () => {
    signedIn(MANAGER);
    renderApp('/analytics');

    const funnel = await screen.findByRole('region', { name: 'Воронка' });
    // 12 → 4: a third.
    expect(
      within(funnel).getByText('33 % от прошлого шага · самое большое падение'),
    ).toBeInTheDocument();
    expect(within(funnel).getByText('89 % от прошлого шага')).toBeInTheDocument();
    expect(
      within(funnel).getByRole('button', {
        name: 'Почему отказались: Дорого: 3 — показать клиентов',
      }),
    ).toBeInTheDocument();
  });

  it('shows the answers by their median and each manager’s work', async () => {
    signedIn(MANAGER);
    renderApp('/analytics');

    const team = await screen.findByRole('region', { name: 'Скорость и работа команды' });
    expect(within(team).getByText('42 с')).toBeInTheDocument();
    expect(within(team).getByText('медиана, по 120 ответам')).toBeInTheDocument();
    const boris = within(team).getByRole('article', { name: 'Борис' });
    expect(within(boris).getByText('25 % (2 из 8)')).toBeInTheDocument();
    expect(within(boris).getByText('25 мин')).toBeInTheDocument();
    expect(
      within(boris).getByRole('button', {
        name: 'Борис: Ждут ответа дольше часа: 2 — показать клиентов',
      }),
    ).toBeInTheDocument();
  });

  it('does not read the numbers again when the tab is back within five minutes', async () => {
    const api = signedIn(MANAGER);
    renderApp('/analytics');
    await screen.findByRole('region', { name: 'Итог периода' });
    const reads = () => api.calls().filter((call) => call.route === 'GET /api/analytics').length;
    expect(reads()).toBe(1);

    // The tab is left and come back to: fresh numbers stay.
    const state = vi.spyOn(document, 'visibilityState', 'get');
    for (const value of ['hidden', 'visible'] as const) {
      state.mockReturnValue(value);
      act(() => {
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(reads()).toBe(1);
  });

  it('tells what each number counts, and that earlier stages are incomplete', async () => {
    signedIn(MANAGER);
    const { user } = renderApp('/analytics');

    const summary = await screen.findByRole('region', { name: 'Итог периода' });
    await user.click(within(summary).getByRole('button', { name: 'Что считается: Оплаты' }));
    expect(
      await screen.findByText(
        'Сделки, которые впервые дошли до оплаты (или дальше) в этот период — по истории сделки.',
      ),
    ).toBeInTheDocument();
    // The month before began before the stages were written.
    const month = analyticsRange('month', bishkekToday());
    expect(
      screen.getByText(
        `Стадии сделок записываются с ${formatDay(month.to)}: обращения, брони и оплаты до этой даты учтены не полностью.`,
      ),
    ).toBeInTheDocument();
    const demand = screen.getByRole('region', { name: 'Спрос' });
    expect(within(demand).getByText('январь 2027 г.')).toBeInTheDocument();
    expect(within(demand).getByText('без направления: 6')).toBeInTheDocument();
    expect(within(demand).getByText('из 5')).toBeInTheDocument();
  });

  it('opens the customers behind a number, each a link to the card', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/analytics/items', {
      status: 200,
      body: {
        items: [
          {
            customer: {
              id: CUSTOMER,
              name: 'Айгуль',
              manualName: null,
              phone: '996555123456',
              contactName: null,
              whatsappName: null,
              avatarUrl: null,
              erasedAt: null,
            },
            dealId: null,
            at: '2026-12-10T06:00:00.000Z',
            amount: 1_500,
            currency: 'USD',
          },
        ],
        total: 2,
      },
    });
    const { user } = renderApp('/analytics');

    const team = await screen.findByRole('region', { name: 'Скорость и работа команды' });
    await user.click(
      within(team).getByRole('button', { name: 'Борис: Оплат: 2 — показать клиентов' }),
    );

    const dialog = await screen.findByRole('dialog', { name: 'Борис: Оплат' });
    const link = await within(dialog).findByRole('link', { name: 'Айгуль' });
    expect(link).toHaveAttribute('href', `/?customer=${CUSTOMER}`);
    expect(within(dialog).getByText('1 500 USD')).toBeInTheDocument();
    expect(within(dialog).getByText('Показаны первые 1 из 2.')).toBeInTheDocument();
    const month = analyticsRange('month', bishkekToday());
    expect(api.calls().find((call) => call.route === 'GET /api/analytics/items')?.search).toBe(
      `?from=${month.from}&to=${month.to}&metric=manager_paid&value=${BORIS}`,
    );
  });

  it('asks the week, and the chosen days against as many before', async () => {
    const api = signedIn(MANAGER);
    const { user } = renderApp('/analytics');
    await screen.findByRole('region', { name: 'Итог периода' });

    await user.click(screen.getByText('Неделя'));
    const week = analyticsRange('week', bishkekToday());
    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === 'GET /api/analytics')
          .at(-1)?.search,
      ).toBe(queryOf(week)),
    );

    await user.click(screen.getByText('Свои даты'));
    fireEvent.change(screen.getByLabelText('С'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('По'), { target: { value: '2026-11-10' } });
    await waitFor(() =>
      expect(
        api
          .calls()
          .filter((call) => call.route === 'GET /api/analytics')
          .at(-1)?.search,
      ).toBe('?from=2026-11-01&to=2026-11-10&compareFrom=2026-10-22&compareTo=2026-10-31'),
    );
  });

  it('is neither in the menu nor open to a manager', async () => {
    const api = signedIn(STAFF);
    renderApp('/analytics');

    expect(await screen.findByRole('heading', { name: 'Нет доступа' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Аналитика' })).not.toBeInTheDocument();
    expect(api.calls().some((call) => call.route === 'GET /api/analytics')).toBe(false);
  });
});
