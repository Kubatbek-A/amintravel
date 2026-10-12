import type { AlertsResponse } from '@amin/contracts';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type FetchMock, mockFetch } from '../test/fetch-mock.js';
import { MANAGER, renderApp } from '../test/render-app.js';

const STAFF = { ...MANAGER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11', role: 'manager' } as const;
const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
const MESSAGE = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';

/** A WebSocket the test drives: it opens, delivers and drops when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closedWith: number | undefined;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(code?: number): void {
    this.closedWith = code;
  }

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }

  drop(code = 1006): void {
    this.onclose?.({ code } as CloseEvent);
  }
}

/** A notification of the browser, allowed. */
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static shown: { title: string; body: string | undefined }[] = [];
  onclick: (() => void) | null = null;

  constructor(title: string, options?: NotificationOptions) {
    FakeNotification.shown.push({ title, body: options?.body });
  }

  close(): void {}
}

const latest = () => FakeSocket.instances.at(-1)!;
const count = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route).length;

function signedIn(manager: typeof MANAGER | typeof STAFF = STAFF, alerts?: () => AlertsResponse) {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', () => ({
    status: 200,
    body: alerts?.() ?? { alerts: [], heldMessages: 0 },
  }));
  api.on('GET', '/conversations', { status: 200, body: { conversations: [], nextBefore: null } });
  return api;
}

/** The tab is in the background: the notifications of the browser are for it. */
function hidden(value: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (value ? 'hidden' : 'visible'),
  });
}

describe('the live updates of the panel', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    FakeNotification.shown = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('Notification', FakeNotification);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    hidden(false);
  });

  it('opens one connection for a signed-in manager, at the address of the panel', async () => {
    signedIn();
    renderApp('/');

    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    expect(latest().url).toMatch(/^ws:\/\/[^/]+\/api\/events$/);
  });

  it('opens none for a manager who must change the password first', async () => {
    signedIn({ ...STAFF, mustChangePassword: true } as never);
    renderApp('/change-password');

    expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
    expect(FakeSocket.instances).toEqual([]);
  });

  it('reads the conversations again when the server says one changed', async () => {
    const api = signedIn();
    renderApp('/conversations');
    await screen.findByText('Открытых диалогов нет.');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const before = count(api, 'GET /api/conversations');

    latest().deliver({ type: 'conversation.updated', conversationId: ID });

    await waitFor(() => expect(count(api, 'GET /api/conversations')).toBe(before + 1));
    // Anything else, or a malformed event, changes nothing.
    latest().deliver({ type: 'conversation.updated', conversationId: 'not-an-id' });
    latest().deliver('not json');
    expect(count(api, 'GET /api/conversations')).toBe(before + 1);
  });

  it('says when the updates are lost, and reads everything again once they are back', async () => {
    const api = signedIn();
    renderApp('/conversations');
    await screen.findByText('Открытых диалогов нет.');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();

    latest().drop();

    expect(
      await screen.findByText('Нет связи: обновления придут, когда она вернётся'),
    ).toBeInTheDocument();
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(2), { timeout: 3_000 });
    const lists = count(api, 'GET /api/conversations');
    const alerts = count(api, 'GET /api/alerts');
    latest().open();

    await waitFor(() => expect(count(api, 'GET /api/conversations')).toBe(lists + 1));
    await waitFor(() => expect(count(api, 'GET /api/alerts')).toBe(alerts + 1));
    expect(
      screen.queryByText('Нет связи: обновления придут, когда она вернётся'),
    ).not.toBeInTheDocument();
  });

  it('does not connect again once the server ended the session, and asks who is signed in', async () => {
    const api = signedIn();
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const asked = count(api, 'GET /api/auth/me');

    latest().drop(4401);

    await waitFor(() => expect(count(api, 'GET /api/auth/me')).toBe(asked + 1));
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(FakeSocket.instances).toHaveLength(1);
  });

  it('tells a tab in the background of a new message of a customer, and of nothing else', async () => {
    signedIn();
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);

    latest().deliver({
      type: 'message.created',
      conversationId: ID,
      messageId: MESSAGE,
      author: 'ai',
    });
    latest().deliver({
      type: 'message.created',
      conversationId: ID,
      messageId: MESSAGE,
      author: 'customer',
    });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'Новое сообщение клиента', body: 'Откройте раздел «Диалоги».' },
      ]),
    );
  });

  it('tells a tab in the background of a new alert of the channels', async () => {
    let alerts: AlertsResponse = { alerts: [], heldMessages: 0 };
    const api = signedIn(STAFF, () => alerts);
    renderApp('/');
    await waitFor(() => expect(count(api, 'GET /api/alerts')).toBe(1));
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);
    alerts = {
      alerts: [
        { channel: 'whatsapp', kind: 'session_down', since: null, until: null, reason: null },
      ],
      heldMessages: 0,
    };

    latest().deliver({ type: 'channel.status', channel: 'whatsapp' });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'WhatsApp не работает', body: 'Откройте админку, чтобы узнать, что делать.' },
      ]),
    );
  });
});
