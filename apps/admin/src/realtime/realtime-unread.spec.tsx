import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calls, ID, signedIn, STAFF } from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

const UNREAD_ROUTE = 'GET /api/conversations/unread';

/** A WebSocket the test drives: it opens and delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  send(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  deliver(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

const latest = () => FakeSocket.instances.at(-1)!;

/** The badge of «Диалоги» in the menu (stage 5, part 6c): how many conversations are unread. */
describe('the unread conversations in the menu', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows how many conversations are unread, and follows the live updates without asking on its own', async () => {
    const api = signedIn();
    let unread = 2;
    api.on('GET', '/conversations/unread', () => ({
      status: 200,
      body: { conversations: unread },
    }));
    renderApp('/');

    const link = await screen.findByRole('link', { name: /^Диалоги/ });
    await waitFor(() => expect(within(link).getByText('2')).toBeInTheDocument());
    expect(within(link).getByLabelText('Непрочитанных диалогов: 2')).toBeInTheDocument();
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const asked = calls(api, UNREAD_ROUTE).length;

    unread = 3;
    latest().deliver({ type: 'conversation.updated', conversationId: ID });

    await waitFor(() => expect(within(link).getByText('3')).toBeInTheDocument());
    expect(calls(api, UNREAD_ROUTE)).toHaveLength(asked + 1);
  });

  it('shows no badge when every conversation is read', async () => {
    const api = signedIn();
    api.on('GET', '/conversations/unread', { status: 200, body: { conversations: 0 } });
    renderApp('/');

    await waitFor(() => expect(calls(api, UNREAD_ROUTE).length).toBeGreaterThan(0));
    const link = screen.getByRole('link', { name: 'Диалоги' });
    expect(within(link).queryByText('0')).not.toBeInTheDocument();
  });

  it('asks nothing for a manager who must change the password first', async () => {
    const api = signedIn({ ...STAFF, mustChangePassword: true } as never);
    renderApp('/change-password');

    expect(await screen.findByRole('heading', { name: 'Смена пароля' })).toBeInTheDocument();
    expect(calls(api, UNREAD_ROUTE)).toEqual([]);
  });
});
