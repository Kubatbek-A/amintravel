import { SETTING_KEYS, SETTINGS, type SettingKey, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A setting as the API lists it, with its default. */
const view = (key: SettingKey): SettingView => ({
  key,
  group: SETTINGS[key].group,
  value: SETTINGS[key].default,
  default: SETTINGS[key].default,
  overridden: false,
  storedValueIgnored: false,
  input: SETTINGS[key].input,
  updatedAt: null,
  updatedBy: null,
});

/** The row of a setting in the table of its group: its name starts with the setting's label. */
const settingRow = (group: string, label: string) =>
  within(screen.getByRole('table', { name: group })).getByRole('row', {
    name: new RegExp(`^${label}`),
  });

/** The section with every setting at its default; a change answers as the API does. */
function settings(): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: { settings: SETTING_KEYS.map(view) } });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  for (const key of SETTING_KEYS) {
    api.on('PUT', `/settings/${key}`, (init) => ({
      status: 200,
      body: {
        setting: { ...view(key), ...(JSON.parse(init.body as string) as object), overridden: true },
        changed: true,
      },
    }));
  }
  return api;
}

/** The dialog of a setting, opened from its row. */
async function open(user: ReturnType<typeof renderApp>['user'], group: string, label: string) {
  const row = await waitFor(() => settingRow(group, label));
  await user.click(within(row).getByRole('button', { name: 'Изменить' }));
  return screen.findByRole('dialog', { name: label });
}

const bodyOf = (api: FetchMock, key: string) =>
  api.calls().find((call) => call.route === `PUT /api/settings/${key}`)?.body;

describe('the settings of the AI on «Настройки AI», and of the business on «Настройки»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the groups of the AI and of the pace with their values', async () => {
    settings();
    const view = renderApp('/ai/settings');

    // A switch is flipped in its row; its dialog stays for the reset.
    const enabled = await waitFor(() => settingRow('Ответы AI', 'AI отвечает клиентам'));
    expect(within(enabled).getByRole('switch', { name: 'AI отвечает клиентам' })).not.toBeChecked();
    expect(within(enabled).getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
    expect(
      within(settingRow('Модель и расход', 'Модель')).getByText('gpt-6-luna'),
    ).toBeInTheDocument();
    expect(
      within(settingRow('Модель и расход', 'Дневной предел расхода')).getByText('5 $'),
    ).toBeInTheDocument();
    expect(
      within(settingRow('Темп ответа', 'Ожидание тишины')).getByText('8 с'),
    ).toBeInTheDocument();
    view.unmount();

    renderApp('/settings/business');
    expect(
      within(await waitFor(() => settingRow('Бизнес', 'Часы работы менеджеров'))).getByText(
        'пн–сб, 10:00–18:00',
      ),
    ).toBeInTheDocument();
    // The groups of the AI are not on «Настройки» any more.
    expect(screen.queryByRole('link', { name: 'AI' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Темп ответа' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Медиа' })).not.toBeInTheDocument();
  });

  it('switches the AI on in its row', async () => {
    const api = settings();
    const { user } = renderApp('/ai/settings');
    const row = await waitFor(() => settingRow('Ответы AI', 'AI отвечает клиентам'));

    await user.click(within(row).getByRole('switch', { name: 'AI отвечает клиентам' }));

    await waitFor(() => expect(bodyOf(api, 'ai.enabled')).toEqual({ value: true }));
  });

  it('asks before switching the AI off for every customer', async () => {
    const api = settings();
    api.on('GET', '/settings', {
      status: 200,
      body: {
        settings: SETTING_KEYS.map((key) =>
          key === 'ai.enabled' ? { ...view(key), value: true, overridden: true } : view(key),
        ),
      },
    });
    const { user } = renderApp('/ai/settings');
    const row = await waitFor(() => settingRow('Ответы AI', 'AI отвечает клиентам'));

    expect(within(row).getByRole('switch', { name: 'AI отвечает клиентам' })).toBeChecked();
    await user.click(within(row).getByRole('switch', { name: 'AI отвечает клиентам' }));
    const dialog = await screen.findByRole('dialog', { name: /Выключить/ });
    expect(bodyOf(api, 'ai.enabled')).toBeUndefined();
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(bodyOf(api, 'ai.enabled')).toBeUndefined();

    await user.click(within(row).getByRole('switch', { name: 'AI отвечает клиентам' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: /Выключить/ })).getByRole('button', {
        name: 'Выключить',
      }),
    );
    await waitFor(() => expect(bodyOf(api, 'ai.enabled')).toEqual({ value: false }));
  });

  it('says why a switch flipped in its row was refused', async () => {
    const api = settings();
    api.on('PUT', '/settings/ai.enabled', { status: 500, body: { code: 'INTERNAL' } });
    const { user } = renderApp('/ai/settings');
    const row = await waitFor(() => settingRow('Ответы AI', 'AI отвечает клиентам'));

    await user.click(within(row).getByRole('switch', { name: 'AI отвечает клиентам' }));

    expect(await within(row).findByRole('alert')).toBeInTheDocument();
  });

  it('picks the model and the level of reasoning from the lists of the code', async () => {
    const api = settings();
    const { user } = renderApp('/ai/settings');
    const model = await open(user, 'Модель и расход', 'Модель');
    const select = within(model).getByRole('combobox', { name: 'Модель' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'GPT-6 Luna (gpt-6-luna)',
      'GPT-6.1 Terra (gpt-6.1-terra)',
      'GPT-6.1 Sol (gpt-6.1-sol)',
      'GPT-6.2 Sol (gpt-6.2-sol)',
      'GPT-6.2 Astra (gpt-6.2-astra)',
    ]);
    // The hint names every model on a line of its own, how much dearer than Luna (part 48).
    const hint = within(model).getByText(/^Модель OpenAI для каждого запроса бота/);
    expect(hint).toHaveStyle({ whiteSpace: 'pre-line' });
    expect(hint.textContent.split('\n')).toEqual([
      expect.stringContaining('Модель OpenAI'),
      expect.stringMatching(/^gpt-6-luna — /),
      expect.stringMatching(/^gpt-6\.1-terra — .*в 10 раз дороже Luna/),
      expect.stringMatching(/^gpt-6\.1-sol — .*в 20 раз дороже Luna/),
      expect.stringMatching(/^gpt-6\.2-sol — .*в 20 раз дороже Luna/),
      expect.stringMatching(/^gpt-6\.2-astra — .*в 80 раз дороже Luna.*боту не включать/),
    ]);

    await user.selectOptions(select, 'gpt-6.1-sol');
    await user.click(within(model).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(bodyOf(api, 'ai.model')).toEqual({ value: 'gpt-6.1-sol' }));

    const effort = await open(user, 'Модель и расход', 'Уровень рассуждения');
    await user.selectOptions(
      within(effort).getByRole('combobox', { name: 'Уровень рассуждения' }),
      'средний',
    );
    await user.click(within(effort).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(bodyOf(api, 'ai.effort')).toEqual({ value: 'medium' }));
  });

  it('changes the days and the hours of work, checking them first', async () => {
    const api = settings();
    const { user } = renderApp('/settings/business');
    const dialog = await open(user, 'Бизнес', 'Часы работы менеджеров');
    const from = within(dialog).getByRole('textbox', { name: /^С/ });
    const to = within(dialog).getByRole('textbox', { name: /^До/ });

    await user.click(within(dialog).getByRole('checkbox', { name: 'суббота' }));
    await user.clear(to);
    await user.type(to, '08:00');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      within(dialog).getByText('Время в формате ЧЧ:ММ, конец — позже начала'),
    ).toBeInTheDocument();

    await user.clear(from);
    await user.type(from, '07:30');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(bodyOf(api, 'business.workHours')).toEqual({
        value: { days: [1, 2, 3, 4, 5], from: '07:30', to: '08:00' },
      }),
    );
  });

  it('changes the texts of the reply promise, each in its field', async () => {
    const api = settings();
    const { user } = renderApp('/settings/business');
    const dialog = await open(user, 'Бизнес', 'Срок ответа после заявки');
    const off = within(dialog).getByRole('textbox', { name: /В нерабочее время/ });

    await user.clear(off);
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText('От 1 до 300 символов')).toBeInTheDocument();

    await user.type(off, 'Ответим завтра после 10:00.');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(bodyOf(api, 'business.replyPromise')).toEqual({
        value: {
          workHours: 'Менеджер свяжется с вами в течение 15 минут.',
          offHours: 'Ответим завтра после 10:00.',
        },
      }),
    );
  });
});
