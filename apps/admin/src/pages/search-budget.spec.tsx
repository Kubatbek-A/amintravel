import type { SearchOptionsResponse, SearchPanelResponse, SearchResults } from '@amin/contracts';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { budgetText } from '../search/search-form-values.js';
import { calls, signedIn } from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const LISTS: SearchOptionsResponse = {
  departures: ['Бишкек'],
  countries: ['ОАЭ'],
  resorts: [],
  meals: [],
  stars: [],
  suppliers: [],
  unavailable: null,
};

const RESULTS: SearchResults = {
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-10-14T05:00:00.000Z',
  suppliers: [],
  total: 0,
  offers: [],
};

/** The search as the page shows it (stage 10, part 45): nothing found. */
const PANEL: SearchPanelResponse = {
  searchId: RESULTS.searchId,
  query: {
    departure: 'Бишкек',
    country: 'ОАЭ',
    resorts: [],
    checkIn: { from: '2026-11-01', to: '2026-11-07' },
    nights: { from: 7, to: 10 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  },
  partial: false,
  searchedAt: RESULTS.searchedAt,
  suppliers: [],
  hotels: [],
  offers: [],
  truncated: false,
};

/** Chooses Bishkek and the Emirates, a budget of `budget` in `currency`, and searches. */
async function search(user: ReturnType<typeof renderApp>['user'], budget = '', currency = '') {
  await user.click(await screen.findByRole('combobox', { name: /^Город вылета/ }));
  await user.click(await screen.findByRole('option', { name: 'Бишкек' }));
  await user.click(screen.getByRole('combobox', { name: /^Страна/ }));
  await user.click(await screen.findByRole('option', { name: 'ОАЭ' }));
  if (budget !== '') {
    await user.type(screen.getByRole('textbox', { name: 'Бюджет, не дороже' }), budget);
  }
  if (currency !== '') {
    await user.selectOptions(screen.getByRole('combobox', { name: /^Валюта бюджета/ }), currency);
  }
  await user.click(screen.getByRole('button', { name: 'Найти туры' }));
}

const currencyOptions = () =>
  within(screen.getByRole('combobox', { name: /^Валюта бюджета/ }))
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('a budget in the «Поиск туров» section (stage 4, part 7)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('warns that the budget was not applied for want of a rate, and tells a manager who sets it', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, budgetMissingRates: ['USD'] },
    });
    const { user } = renderApp('/search');

    await search(user, '130000', 'KGS');

    expect(await screen.findByText('Бюджет применён не ко всем предложениям')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Нет курса сома для: USD. Предложения в этих валютах показаны без учёта бюджета и могут быть дороже его.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Курс задаёт администратор в «Настройки → Бизнес».'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Задать курс/ })).toBeNull();
  });

  it('gives an administrator the way to the rates', async () => {
    const api = signedIn(MANAGER);
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', {
      status: 200,
      body: { ...RESULTS, budgetMissingRates: ['EUR', 'USD'] },
    });
    const { user } = renderApp('/search');

    await search(user);

    expect(
      await screen.findByRole('link', { name: 'Задать курс: «Настройки → Бизнес»' }),
    ).toHaveAttribute('href', '/settings/business');
    expect(screen.getByText(/Нет курса сома для: EUR, USD\./)).toBeInTheDocument();
  });

  it('says nothing of the budget when it applied to every offer', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('GET', `/searches/${RESULTS.searchId}/panel`, { status: 200, body: PANEL });
    const { user } = renderApp('/search');

    await search(user);

    expect(await screen.findByText(/Ничего не найдено/)).toBeInTheDocument();
    expect(screen.queryByText('Бюджет применён не ко всем предложениям')).toBeNull();
  });

  it('offers only the currencies a budget applies in, and says where the others come from', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('GET', '/search/budget-currencies', {
      status: 200,
      body: { currencies: ['KGS', 'USD'] },
    });
    renderApp('/search');

    await screen.findByText(
      'Другие валюты — когда администратор задаст их курс сома в «Настройки → Бизнес».',
    );
    expect(currencyOptions()).toEqual(['KGS', 'USD']);
    expect(calls(api, 'GET /api/search/budget-currencies')).toHaveLength(1);
  });

  it('offers every currency while it cannot tell which apply', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('GET', '/search/budget-currencies', {
      status: 500,
      body: { statusCode: 500, code: 'INTERNAL', message: 'Internal server error' },
    });
    renderApp('/search');

    await screen.findByRole('combobox', { name: /^Валюта бюджета/ });
    expect(currencyOptions()).toEqual(['KGS', 'USD', 'EUR', 'RUB', 'KZT']);
    expect(screen.queryByText(/Другие валюты/)).toBeNull();
  });

  it('reads a budget written with its thousands apart', async () => {
    const api = signedIn();
    api.on('GET', '/search/options', { status: 200, body: LISTS });
    api.on('POST', '/search', { status: 200, body: RESULTS });
    api.on('GET', `/searches/${RESULTS.searchId}/panel`, { status: 200, body: PANEL });
    const { user } = renderApp('/search');

    await search(user, '130 000', 'KGS');

    await screen.findByText(/Ничего не найдено/);
    expect(calls(api, 'POST /api/search')[0]?.body).toMatchObject({
      budget: { max: 130_000, currency: 'KGS' },
    });
    expect(budgetText('1 500 000,50')).toBe('1500000,50');
    expect(budgetText('1\u00A0500\u202F000')).toBe('1500000');
    expect(budgetText('12 34')).toBe('12 34');
  });
});
