import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calls,
  conversation,
  customer,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const CUSTOMER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11';
const NAME_ROUTE = `PUT /api/customers/${CUSTOMER}/name`;

/** The name a manager gives a customer (stage 5, part 6c). */
describe('the name a manager gives a customer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the customer before the name of the owner's phone and of WhatsApp", async () => {
    const api = signedIn();
    withConversation(
      api,
      conversation({
        customer: customer({
          manualName: 'Айгуль, Анталья в октябре',
          contactName: 'Айгуль',
          whatsappName: 'Aigul',
        }),
      }),
      [message()],
    );
    renderApp(`/conversations/${ID}`);

    expect(
      await screen.findByRole('heading', { name: 'Айгуль, Анталья в октябре' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Имя в WhatsApp: Aigul')).toBeInTheDocument();
  });

  it('keeps the name a manager types, and takes it away again', async () => {
    const api = signedIn();
    let current = conversation({ customer: customer({ name: null, whatsappName: 'Aigul' }) });
    withConversation(api, current, [message()]);
    api.on('GET', `/conversations/${ID}`, () => ({ status: 200, body: current }));
    api.on('PUT', `/customers/${CUSTOMER}/name`, (init) => {
      const { name } = JSON.parse(init.body as string) as { name: string };
      const manualName = name === '' ? null : name;
      current = conversation({
        customer: customer({ name: null, whatsappName: 'Aigul', manualName }),
      });
      return { status: 200, body: { manualName } };
    });
    const { user } = renderApp(`/conversations/${ID}`);
    expect(await screen.findByRole('heading', { name: 'Aigul' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Изменить имя' }));
    await user.type(screen.getByLabelText(/Имя клиента/), 'Айгуль (Анталья)');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByRole('heading', { name: 'Айгуль (Анталья)' })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Имя клиента/)).not.toBeInTheDocument();
    expect(calls(api, NAME_ROUTE).map((call) => call.body)).toEqual([{ name: 'Айгуль (Анталья)' }]);

    await user.click(screen.getByRole('button', { name: 'Изменить имя' }));
    expect(screen.getByLabelText(/Имя клиента/)).toHaveValue('Айгуль (Анталья)');
    await user.click(screen.getByRole('button', { name: 'Убрать имя' }));

    expect(await screen.findByRole('heading', { name: 'Aigul' })).toBeInTheDocument();
    expect(calls(api, NAME_ROUTE).at(-1)?.body).toEqual({ name: '' });
  });

  it('says why a name was not kept, and keeps what was typed', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('PUT', `/customers/${CUSTOMER}/name`, {
      status: 400,
      body: { statusCode: 400, code: 'VALIDATION_FAILED', message: 'Invalid request' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Изменить имя' }));
    await user.type(screen.getByLabelText(/Имя клиента/), 'Айгуль');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(/Имя клиента/)).toHaveValue('Айгуль');
  });
});
