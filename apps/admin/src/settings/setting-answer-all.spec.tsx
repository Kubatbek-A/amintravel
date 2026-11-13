import { SETTING_KEYS, SETTINGS, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** Every setting at its default, but those of `values`. */
function listWith(values: Partial<Record<string, unknown>> = {}) {
  return {
    settings: SETTING_KEYS.map((key): SettingView => {
      const value = key in values ? values[key] : SETTINGS[key].default;
      return {
        key,
        group: SETTINGS[key].group,
        value,
        default: SETTINGS[key].default,
        overridden: key in values,
        storedValueIgnored: false,
        input: SETTINGS[key].input,
        updatedAt: null,
        updatedBy: null,
      };
    }),
  };
}

/** The settings page with `list`, and the row of «Отвечать всем» opened for a change. */
async function openAnswerAll(list: ReturnType<typeof listWith>) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: list });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  api.on('PUT', '/settings/whatsapp.answerAll', {
    status: 200,
    body: {
      setting: list.settings.find((setting) => setting.key === 'whatsapp.answerAll'),
      changed: true,
    },
  });
  const { user } = renderApp('/settings/whatsapp');
  const table = await screen.findByRole('table', { name: 'WhatsApp' });
  const row = within(table).getByRole('row', { name: /^Отвечать всем/ });
  expect(
    within(table).getByRole('row', { name: /^Исключения «Отвечать всем»/ }),
  ).toBeInTheDocument();
  await user.click(within(row).getByRole('button', { name: 'Изменить' }));
  const dialog = await screen.findByRole('dialog', { name: 'Отвечать всем' });
  return { api, user, dialog };
}

const puts = (api: ReturnType<typeof mockFetch>) =>
  api.calls().filter((call) => call.route === 'PUT /api/settings/whatsapp.answerAll');

/** «Отвечать всем» (stage 6, part 5): switched on only after the administrator confirms it. */
describe('the switch «Отвечать всем»', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is off by default, and its exceptions are empty and take up to 200 numbers', () => {
    expect(SETTINGS['whatsapp.answerAll'].default).toBe(false);
    expect(SETTINGS['whatsapp.excludedNumbers'].default).toEqual([]);
    expect(SETTINGS['whatsapp.excludedNumbers'].input).toEqual({ kind: 'phones', maxItems: 200 });
  });

  it('asks to confirm before it is switched on, and sends it on once confirmed', async () => {
    const { api, user, dialog } = await openAnswerAll(listWith());

    await user.click(within(dialog).getByRole('switch', { name: 'Отвечать всем' }));
    expect(within(dialog).getByText(/AI начнёт отвечать всем/)).toBeInTheDocument();
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(puts(api)).toHaveLength(0);

    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Понимаю, включить «Отвечать всем»' }),
    );
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toEqual({ value: true });
  });

  it('switches it off without a question: that is the way back', async () => {
    const { api, user, dialog } = await openAnswerAll(listWith({ 'whatsapp.answerAll': true }));

    await user.click(within(dialog).getByRole('switch', { name: 'Отвечать всем' }));
    expect(within(dialog).queryByText(/AI начнёт отвечать всем/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toEqual({ value: false });
  });
});
