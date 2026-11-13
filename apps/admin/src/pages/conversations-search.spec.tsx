import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { calls, conversation, customer, OTHER, signedIn } from '../test/conversations.js';
import { addressNow, renderAt } from '../test/deals.js';

/** The search, the channel and the rows of the list of conversations (stage 9, part 2). */
describe('finding a conversation', () => {
  beforeAll(() => import('./conversations-page.js'));
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('searches by what was typed, in the address and in the request', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', (_init, url) => ({
      status: 200,
      body: {
        conversations: url.searchParams.has('q')
          ? [conversation({ id: OTHER, customer: customer({ id: OTHER, name: 'Бакыт' }) })]
          : [conversation()],
        nextBefore: null,
      },
    }));
    const { user } = renderAt('/conversations');
    await screen.findByRole('link', { name: 'Айгуль' });

    await user.type(screen.getByRole('textbox', { name: 'Поиск по диалогам' }), 'Бак');

    expect(
      await screen.findByRole('link', { name: 'Бакыт' }, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(addressNow().get('q')).toBe('Бак');
    expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe(
      '?filter=open&q=%D0%91%D0%B0%D0%BA',
    );
  });

  it('empties the field when the address loses the search: «Диалоги» of the menu', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
    const { user } = renderAt('/conversations?q=zz');
    const field = await screen.findByRole('textbox', { name: 'Поиск по диалогам' });
    expect(field).toHaveValue('zz');

    await user.click(
      within(screen.getByRole('navigation', { name: 'Меню' })).getByRole('link', {
        name: /Диалоги/,
      }),
    );

    await waitFor(() => expect(addressNow().get('q')).toBeNull());
    expect(screen.getByRole('textbox', { name: 'Поиск по диалогам' })).toHaveValue('');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(addressNow().get('q')).toBeNull();
  });

  it('reads the search and the channel from the address, and says when nothing is found', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
    const { user } = renderAt('/conversations?q=zz&channel=instagram');

    expect(await screen.findByText('Ничего не найдено')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Поиск по диалогам' })).toHaveValue('zz');
    expect(calls(api, 'GET /api/conversations')[0]!.search).toBe(
      '?filter=open&q=zz&channel=instagram',
    );

    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=open'),
    );
  });

  it('chooses a channel', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
    const { user } = renderAt('/conversations');
    await screen.findByText('Открытых диалогов нет.');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Канал' }), 'whatsapp');

    expect(addressNow().get('channel')).toBe('whatsapp');
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe(
        '?filter=open&channel=whatsapp',
      ),
    );
  });

  it('opens a conversation by a click anywhere on its row', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', {
      status: 200,
      body: { conversations: [conversation()], nextBefore: null },
    });
    api.on('GET', `/conversations/${conversation().id}`, { status: 200, body: conversation() });
    api.on('GET', `/conversations/${conversation().id}/messages`, {
      status: 200,
      body: { messages: [], nextBefore: null },
    });
    const { user } = renderAt('/conversations');

    await user.click(await screen.findByText('Хочу в Турцию'));

    expect(await screen.findByRole('log', { name: 'Переписка' })).toBeInTheDocument();
  });
});
