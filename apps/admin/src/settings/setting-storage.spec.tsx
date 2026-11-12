import { SETTING_KEYS, SETTINGS, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';
import { formatSettingValue } from './setting-text.js';

const i18n = createI18n();
const t = i18n.t;

const LIST = {
  settings: SETTING_KEYS.map((key): SettingView => ({
    key,
    group: SETTINGS[key].group,
    value: SETTINGS[key].default,
    default: SETTINGS[key].default,
    overridden: false,
    storedValueIgnored: false,
    input: SETTINGS[key].input,
    updatedAt: null,
    updatedBy: null,
  })),
};

/** The group «Хранение и приватность» (stage 6, part 4): the days files are kept, the agency's details. */
describe('the settings of the storage and the privacy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the days files are kept, and the empty details of the agency as dashes', () => {
    expect(formatSettingValue(SETTINGS['storage.attachmentDays'].input, 365, t)).toBe('365 дн.');
    expect(formatSettingValue(SETTINGS['storage.attachmentDays'].input, 0, t)).toBe('0 дн.');
    const { input } = SETTINGS['storage.privacyOperator'];
    expect(formatSettingValue(input, { name: '', address: '', contact: '' }, t)).toBe('— · — · —');
    expect(
      formatSettingValue(
        input,
        { name: 'ОсОО «Тур»', address: '', contact: '+996 555 000 111' },
        t,
      ),
    ).toBe('ОсОО «Тур» · — · +996 555 000 111');
  });

  it('names the fields of the details of the agency, and sends them as typed', async () => {
    const api = mockFetch();
    api.on('GET', '/auth/me', { status: 200, body: MANAGER });
    api.on('GET', '/settings', { status: 200, body: LIST });
    api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
    api.on('PUT', '/settings/storage.privacyOperator', {
      status: 200,
      body: LIST.settings.find((setting) => setting.key === 'storage.privacyOperator'),
    });
    const { user } = renderApp('/settings/storage');
    const label = 'Реквизиты для страницы политики';
    const row = await waitFor(() =>
      within(screen.getByRole('table', { name: 'Хранение и приватность' })).getByRole('row', {
        name: new RegExp(label),
      }),
    );
    expect(
      within(screen.getByRole('table', { name: 'Хранение и приватность' })).getByRole('row', {
        name: /Срок хранения файлов/,
      }),
    ).toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog', { name: label });
    await user.type(within(dialog).getByRole('textbox', { name: 'Название турфирмы' }), 'Тур');
    expect(within(dialog).getByRole('textbox', { name: 'Адрес' })).toHaveValue('');
    expect(within(dialog).getByRole('textbox', { name: 'Контакт по вопросам данных' })).toHaveValue(
      '',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(
        api.calls().filter((call) => call.route === 'PUT /api/settings/storage.privacyOperator'),
      ).toHaveLength(1);
    });
    expect(
      api.calls().find((call) => call.route === 'PUT /api/settings/storage.privacyOperator')?.body,
    ).toEqual({ value: { name: 'Тур', address: '', contact: '' } });
  });
});
