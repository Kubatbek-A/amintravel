import type { ConversationSummary, MessageView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '../format.js';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

/** A manager without the admin role: the section is theirs too. */
const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const OTHER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02';
const AT = '2026-10-10T08:00:00.000Z';
const CURSOR = `1791435600000000_${OTHER}`;

const conversation = (overrides: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id: ID,
  channel: 'whatsapp',
  customer: { id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11', name: 'Айгуль', phone: '996555123456' },
  mode: 'ai',
  status: 'open',
  preexisting: false,
  assignedManager: null,
  unreadCount: 0,
  attention: null,
  attentionAt: null,
  lastMessageAt: AT,
  lastMessage: { author: 'customer', type: 'text', text: 'Хочу в Турцию', deleted: false },
  listed: true,
  ...overrides,
});

const message = (overrides: Partial<MessageView> = {}): MessageView => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  direction: 'in',
  author: 'customer',
  managerName: null,
  type: 'text',
  text: 'Здравствуйте',
  editHistory: [],
  editedAt: null,
  deletedAt: null,
  status: 'received',
  error: null,
  heldAt: null,
  reaction: null,
  occurredAt: AT,
  attachments: [],
  ...overrides,
});

function signedIn(manager: typeof MANAGER | typeof STAFF = STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', { status: 200, body: { alerts: [], heldMessages: 0 } });
  return api;
}

/** One conversation open in the section, with its messages. */
function withConversation(
  api: FetchMock,
  current: ConversationSummary,
  messages: MessageView[],
): void {
  api.on('GET', `/conversations/${current.id}`, { status: 200, body: current });
  api.on('GET', `/conversations/${current.id}/messages`, {
    status: 200,
    body: { messages, nextBefore: null },
  });
  api.on('POST', `/conversations/${current.id}/read`, {
    status: 200,
    body: { ...current, unreadCount: 0 },
  });
}

const calls = (api: FetchMock, route: string) => api.calls().filter((call) => call.route === route);

describe('the «Диалоги» section', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is in the menu of every manager and lists the open conversations with what to see first', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', {
      status: 200,
      body: {
        conversations: [
          conversation({ unreadCount: 2 }),
          conversation({
            id: OTHER,
            customer: { id: OTHER, name: null, phone: '77012345678' },
            mode: 'human',
            assignedManager: { id: MANAGER.id, name: 'Анна' },
            attention: 'late_message',
            attentionAt: AT,
            lastMessage: { author: 'ai', type: 'image', text: null, deleted: false },
            listed: false,
          }),
        ],
        nextBefore: null,
      },
    });
    const { user } = renderApp('/');

    await user.click(await screen.findByRole('link', { name: 'Диалоги' }));

    expect(await screen.findByRole('heading', { name: 'Диалоги' })).toBeInTheDocument();
    const first = (await screen.findByRole('link', { name: 'Айгуль' })).closest(
      'div.mantine-Paper-root',
    );
    expect(within(first as HTMLElement).getByText('+996555123456')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText('Хочу в Турцию')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByLabelText('Непрочитанных: 2')).toHaveTextContent('2');
    expect(within(first as HTMLElement).getByText('Отвечает AI')).toBeInTheDocument();
    expect(within(first as HTMLElement).getByText(formatDateTime(AT))).toBeInTheDocument();
    const second = screen
      .getByRole('link', { name: '+77012345678' })
      .closest('div.mantine-Paper-root');
    expect(within(second as HTMLElement).getByText('AI: Фото')).toBeInTheDocument();
    for (const badge of [
      'Отвечает менеджер',
      'Ждёт менеджера',
      'Ведёт: Анна',
      'Номер не в списке',
    ]) {
      expect(within(second as HTMLElement).getByText(badge)).toBeInTheDocument();
    }
    expect(calls(api, 'GET /api/conversations')[0]!.search).toBe('?filter=open');
  });

  it('switches between the lists and goes page by page', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? {
            conversations: [
              conversation({ id: OTHER, customer: { id: OTHER, name: 'Бакыт', phone: null } }),
            ],
            nextBefore: null,
          }
        : { conversations: [conversation()], nextBefore: CURSOR },
    }));
    const { user } = renderApp('/conversations');

    await user.click(await screen.findByRole('button', { name: 'Показать ещё' }));
    expect(await screen.findByRole('link', { name: 'Бакыт' })).toBeInTheDocument();
    expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe(
      `?filter=open&before=${CURSOR}`,
    );

    await user.click(screen.getByText('Мои'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=mine'),
    );
    await user.click(screen.getByText('Ждут менеджера'));
    await waitFor(() =>
      expect(calls(api, 'GET /api/conversations').at(-1)!.search).toBe('?filter=attention'),
    );
  });

  it('says when a list is empty', async () => {
    const api = signedIn();
    api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
    renderApp('/conversations?filter=closed');

    expect(await screen.findByText('Закрытых диалогов нет.')).toBeInTheDocument();
  });

  it('opens a conversation with its messages, oldest at the top, and marks it read', async () => {
    const api = signedIn();
    const current = conversation({ unreadCount: 1 });
    withConversation(api, current, [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02',
        direction: 'out',
        author: 'manager',
        managerName: 'Анна',
        text: 'Добрый день!',
        status: 'read',
        occurredAt: '2026-10-10T08:05:00.000Z',
      }),
      message(),
    ]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    const articles = await screen.findAllByRole('article');
    expect(articles.map((article) => article.getAttribute('aria-label'))).toEqual([
      `Клиент, ${formatDateTime(AT)}`,
      `Анна, ${formatDateTime('2026-10-10T08:05:00.000Z')}`,
    ]);
    expect(within(articles[1]!).getByText('Прочитано')).toBeInTheDocument();
    await waitFor(() => expect(calls(api, `POST /api/conversations/${ID}/read`)).toHaveLength(1));
  });

  it('shows the marks of the messages: edited, deleted, a reaction, files, held, failed with its reason', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e05',
        direction: 'out',
        author: 'ai',
        text: 'Есть тур',
        status: 'failed',
        error: 'WAHA refused the message: HTTP 422',
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e04',
        direction: 'out',
        author: 'manager',
        managerName: null,
        text: 'Сейчас уточню',
        status: 'queued',
        heldAt: AT,
      }),
      message({
        id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e03',
        type: 'image',
        text: 'Хочу в Анталью',
        editHistory: [{ text: 'Хочу в Турцию', replacedAt: AT }],
        editedAt: AT,
        deletedAt: AT,
        reaction: '👍',
        attachments: [
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
            mimeType: 'image/jpeg',
            fileName: null,
            size: 2048,
            duration: null,
            status: 'stored',
          },
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
            mimeType: 'application/pdf',
            fileName: 'путёвка.pdf',
            size: 4096,
            duration: null,
            status: 'stored',
          },
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a03',
            mimeType: 'audio/ogg',
            fileName: null,
            size: null,
            duration: 7,
            status: 'pending',
          },
        ],
      }),
    ]);
    const { user } = renderApp(`/conversations/${ID}`);

    const [edited, held, failed] = await screen.findAllByRole('article');
    const inside = within(edited!);
    expect(inside.getByText('изменено')).toBeInTheDocument();
    expect(inside.getByText('удалено клиентом')).toBeInTheDocument();
    expect(inside.getByText('Реакция клиента: 👍')).toBeInTheDocument();
    expect(inside.getByRole('img', { name: 'Фото клиента' })).toHaveAttribute(
      'src',
      '/api/attachments/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
    );
    expect(inside.getByRole('link', { name: 'Скачать: путёвка.pdf' })).toHaveAttribute(
      'href',
      '/api/attachments/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a02',
    );
    expect(inside.getByText('Файл загружается…')).toBeInTheDocument();
    await user.click(inside.getByRole('button', { name: 'Прежние версии: 1' }));
    expect(inside.getByText(`${formatDateTime(AT)}: Хочу в Турцию`)).toBeInTheDocument();
    expect(within(held!).getByText('Менеджер с телефона')).toBeInTheDocument();
    expect(within(held!).getByText(/Ждёт канала/)).toBeInTheDocument();
    expect(
      within(failed!).getByText('Не отправлено. Причина: WAHA refused the message: HTTP 422'),
    ).toBeInTheDocument();
  });

  it('loads the earlier messages on demand', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/messages`, (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? { messages: [message({ id: OTHER, text: 'Самое первое' })], nextBefore: null }
        : { messages: [message()], nextBefore: CURSOR },
    }));
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Показать ранние сообщения' }));

    expect(await screen.findByText('Самое первое')).toBeInTheDocument();
    const texts = screen.getAllByRole('article').map((article) => article.textContent);
    expect(texts[0]).toContain('Самое первое');
    expect(
      screen.queryByRole('button', { name: 'Показать ранние сообщения' }),
    ).not.toBeInTheDocument();
  });

  it('sends a reply and clears the field, and refuses an empty one', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderApp(`/conversations/${ID}`);
    const field = await screen.findByRole('textbox', { name: 'Ответ клиенту' });

    await user.click(screen.getByRole('button', { name: 'Отправить' }));
    expect(screen.getByText('Введите текст сообщения')).toBeInTheDocument();
    await user.type(field, '  Добрый день!  ');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => expect(field).toHaveValue(''));
    expect(calls(api, `POST /api/conversations/${ID}/messages`).map((call) => call.body)).toEqual([
      { text: 'Добрый день!' },
    ]);
  });

  it('says why the server refused a reply', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 409,
      body: { statusCode: 409, code: 'CONVERSATION_NOT_LISTED', message: 'Not listed' },
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.type(await screen.findByRole('textbox', { name: 'Ответ клиенту' }), 'Да');
    await user.click(screen.getByRole('button', { name: 'Отправить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Номера клиента нет в списке разрешённых: ответ не отправлен.',
    );
  });

  it('offers no reply to a contact off the allow-list', async () => {
    const api = signedIn();
    withConversation(api, conversation({ listed: false }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('textbox', { name: 'Ответ клиенту' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Отправить' })).toBeDisabled();
    expect(screen.getByText(/ответить из админки нельзя/)).toBeInTheDocument();
  });

  it('takes the conversation, gives it back to the AI and closes it', async () => {
    const api = signedIn();
    withConversation(api, conversation(), [message()]);
    const taken = conversation({
      mode: 'human',
      assignedManager: { id: STAFF.id, name: 'Анна' },
    });
    api.on('POST', `/conversations/${ID}/takeover`, { status: 200, body: taken });
    api.on('POST', `/conversations/${ID}/return-to-ai`, { status: 200, body: conversation() });
    api.on('POST', `/conversations/${ID}/close`, {
      status: 200,
      body: conversation({ status: 'closed' }),
    });
    const { user } = renderApp(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Взять себе' }));
    expect(await screen.findByText('Отвечает менеджер')).toBeInTheDocument();
    // Theirs now: nothing to take, the AI can have it back.
    expect(screen.queryByRole('button', { name: 'Взять себе' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Вернуть AI' }));
    expect(await screen.findByText('Отвечает AI')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Закрыть диалог' }));

    expect(await screen.findByText('Закрыт')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Закрыть диалог' })).not.toBeInTheDocument();
  });

  it('says a conversation is not there', async () => {
    const api = signedIn();
    api.on('GET', `/conversations/${ID}`, {
      status: 404,
      body: { statusCode: 404, code: 'NOT_FOUND', message: 'No such conversation' },
    });
    renderApp(`/conversations/${ID}`);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Такого диалога нет: возможно, ссылка устарела.',
    );
  });
});
