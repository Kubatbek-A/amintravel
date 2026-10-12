import { SETTING_KEYS, SETTINGS, type SettingKey, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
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

/** The row of a setting in the table of its group. */
const settingRow = (group: string, label: string) =>
  within(screen.getByRole('table', { name: group })).getByRole('row', {
    name: new RegExp(label),
  });

describe('the settings of the AI in the «Настройки» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the groups of the AI and of the pace, and changes only the numbers there for now', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/settings', { status: 200, body: { settings: SETTING_KEYS.map(view) } });
    api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
    renderApp('/settings');

    const enabled = await waitFor(() => settingRow('AI', 'AI отвечает клиентам'));
    expect(within(enabled).getAllByText('выключено')).toHaveLength(2);
    expect(within(enabled).getByText('Поле для изменения появится позже')).toBeInTheDocument();
    expect(within(enabled).queryByRole('button', { name: 'Изменить' })).toBeNull();
    expect(within(settingRow('AI', 'Модель')).getAllByText('gpt-6-luna')).toHaveLength(2);
    expect(within(settingRow('AI', 'Дневной предел расхода')).getAllByText('5 $')).toHaveLength(2);
    const silence = settingRow('Темп ответа', 'Ожидание тишины');
    expect(within(silence).getAllByText('8 с')).toHaveLength(2);
    expect(within(silence).getByRole('button', { name: 'Изменить' })).toBeInTheDocument();
    expect(
      within(settingRow('Бизнес', 'Часы работы менеджеров')).getAllByText('пн–сб, 09:00–18:00'),
    ).toHaveLength(2);
  });
});
