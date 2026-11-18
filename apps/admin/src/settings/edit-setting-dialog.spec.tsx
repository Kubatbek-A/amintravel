import { SETTING_KEYS, SETTINGS, type SettingView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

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

/** The address of the page of a group, by the name of its table. */
const SLUG: Record<string, string> = { WhatsApp: 'whatsapp', Поиск: 'search' };

/** The dialog of one setting, opened from its row in the table of its group. */
async function openDialog(group: string, label: string) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: MANAGER });
  api.on('GET', '/settings', { status: 200, body: LIST });
  api.on('GET', '/settings/history', { status: 200, body: { entries: [], nextBefore: null } });
  const { user } = renderApp(`/settings/${SLUG[group]}`);
  const row = await waitFor(() =>
    within(screen.getByRole('table', { name: group })).getByRole('row', {
      name: new RegExp(label),
    }),
  );
  await user.click(within(row).getByRole('button', { name: 'Изменить' }));
  return { user, dialog: await screen.findByRole('dialog', { name: label }) };
}

/** The dialog of a setting forgets what was wrong with a text once the text changes. */
describe('the dialog of a setting', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says which line of the rules of the meal is wrong and why, until the text changes (stage 10, part 4)', async () => {
    const { user, dialog } = await openDialog('Поиск', 'Питание по умолчанию');
    const field = within(dialog).getByRole('textbox', { name: /Правила питания/ });

    await user.clear(field);
    await user.type(field, 'Турция (Кемер): обед');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText(/Строка 1: питание «обед» не понято/)).toBeInTheDocument();

    await user.type(field, 'X');

    expect(within(dialog).queryByText(/Строка 1/)).not.toBeInTheDocument();
  });

  it('drops the message about a wrong line of numbers once the list changes', async () => {
    const { user, dialog } = await openDialog('WhatsApp', 'Разрешённые номера');
    const field = within(dialog).getByRole('textbox', { name: 'Номера, по одному в строке' });

    await user.type(field, '0555 123 456');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText(/Строка 1: «0555 123 456»/)).toBeInTheDocument();

    await user.type(field, '7');

    expect(within(dialog).queryByText(/Строка 1/)).not.toBeInTheDocument();
  });

  it('drops the message about a number out of range once the number changes', async () => {
    const { user, dialog } = await openDialog('Поиск', 'Время на запрос к поставщику');
    const field = within(dialog).getByRole('textbox', { name: 'Время на запрос к поставщику' });

    await user.clear(field);
    await user.type(field, '500');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(within(dialog).getByText('Введите целое число от 3 до 120')).toBeInTheDocument();

    await user.type(field, '{Backspace}');

    expect(within(dialog).queryByText('Введите целое число от 3 до 120')).not.toBeInTheDocument();
  });
});
