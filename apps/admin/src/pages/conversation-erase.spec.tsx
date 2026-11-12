import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chooseInMenu,
  AT,
  calls,
  conversation,
  customer,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const CUSTOMER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11';
const ERASE_ROUTE = `POST /api/customers/${CUSTOMER}/erase`;

/** «Удалить данные клиента» and the files that went by the time they are kept (stage 6, part 4). */
describe('the erasure of a customer in the panel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is offered to an administrator only', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    const { user } = renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ещё действия' }));
    expect(
      screen.queryByRole('menuitem', { name: 'Удалить данные клиента' }),
    ).not.toBeInTheDocument();
  });

  it('erases once the word is typed, then names the customer as erased and shows no messages', async () => {
    const api = signedIn(MANAGER);
    let current = conversation();
    withConversation(api, current, [message({ text: 'Хочу в Турцию' })]);
    api.on('GET', `/conversations/${ID}`, () => ({ status: 200, body: current }));
    api.on('POST', `/customers/${CUSTOMER}/erase`, () => {
      current = conversation({
        status: 'closed',
        mode: 'human',
        customer: customer({ name: null, phone: null, erasedAt: AT }),
        listed: false,
      });
      return { status: 200, body: { erasedAt: AT } };
    });
    const { user } = renderApp(`/conversations/${ID}`);
    expect(await screen.findByText('Хочу в Турцию')).toBeInTheDocument();

    await chooseInMenu(user, 'Удалить данные клиента');
    const dialog = await screen.findByRole('dialog', { name: 'Удалить данные клиента' });
    const submit = within(dialog).getByRole('button', { name: 'Удалить данные' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Введите слово «удалить»'), ' Удалить ');
    expect(submit).toBeEnabled();
    await user.click(submit);

    expect(await screen.findByRole('heading', { name: 'Удалённый клиент' })).toBeInTheDocument();
    expect(calls(api, ERASE_ROUTE).map((call) => call.body)).toEqual([{ confirm: 'удалить' }]);
    expect(screen.getByText(/Данные клиента удалены по его просьбе/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Хочу в Турцию')).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Ещё действия' }));
    expect(
      screen.queryByRole('menuitem', { name: 'Удалить данные клиента' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Изменить имя' })).not.toBeInTheDocument();
  });

  it('says why the erasure did not go, and keeps the dialog open', async () => {
    const api = signedIn(MANAGER);
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/customers/${CUSTOMER}/erase`, {
      status: 403,
      body: { statusCode: 403, code: 'FORBIDDEN', message: 'This action needs another role' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await chooseInMenu(user, 'Удалить данные клиента');
    const dialog = await screen.findByRole('dialog', { name: 'Удалить данные клиента' });
    await user.type(within(dialog).getByLabelText('Введите слово «удалить»'), 'удалить');
    await user.click(within(dialog).getByRole('button', { name: 'Удалить данные' }));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
  });

  it('shows a file that went by the time files are kept', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        type: 'audio',
        text: null,
        attachments: [
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
            mimeType: 'audio/ogg',
            fileName: null,
            size: null,
            duration: 5,
            status: 'expired',
            extract: null,
          },
        ],
      }),
    ]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByText('Файл удалён по сроку хранения')).toBeInTheDocument();
  });
});
