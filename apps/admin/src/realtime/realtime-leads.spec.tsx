import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ID as CONVERSATION_ID, signedIn, STAFF } from '../test/conversations.js';
import { rowsCalls, withCrm } from '../test/crm.js';
import { renderApp } from '../test/render-app.js';

const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c01';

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

/** Web Audio, counting the notes it is asked to play. */
class FakeAudioContext {
  static notes = 0;
  readonly currentTime = 0;
  readonly destination = {};
  resume(): Promise<void> {
    return Promise.resolve();
  }
  createOscillator() {
    return {
      frequency: { value: 0 },
      connect: (node: unknown) => node,
      start: () => {
        FakeAudioContext.notes += 1;
      },
      stop: () => undefined,
    };
  }
  createGain() {
    return {
      gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
      connect: (node: unknown) => node,
    };
  }
}

const latest = () => FakeSocket.instances.at(-1)!;

/** The tab is in the background: the notifications of the browser are for it. */
function hidden(value: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (value ? 'hidden' : 'visible'),
  });
}

/** The leads and the handovers in the live updates (stage 4, part 5). */
describe('the live updates of the leads and of the handovers', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    FakeNotification.shown = [];
    FakeAudioContext.notes = 0;
    localStorage.clear();
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('Notification', FakeNotification);
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    hidden(false);
  });

  it('chimes and tells a tab in the background of a new lead and of a conversation handed over', async () => {
    signedIn(STAFF);
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);
    // A browser lets a page sound only after a click or a key press in it.
    fireEvent.keyDown(document.body, { key: 'Shift' });

    latest().deliver({ type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION_ID });
    latest().deliver({
      type: 'conversation.handoff',
      conversationId: CONVERSATION_ID,
      reason: 'lead',
    });
    latest().deliver({
      type: 'conversation.handoff',
      conversationId: CONVERSATION_ID,
      reason: 'ai_failed',
    });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'Новая заявка', body: 'Откройте раздел «Заявки».' },
        { title: 'Диалог передан менеджеру', body: 'AI не смог ответить — ответьте клиенту.' },
      ]),
    );
    // Two notes of one chime: the handover came within the same two seconds.
    expect(FakeAudioContext.notes).toBe(2);
  });

  it('makes no sound before the manager clicked or pressed a key in the panel', async () => {
    signedIn(STAFF);
    renderApp('/');
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    hidden(true);

    latest().deliver({ type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION_ID });

    await waitFor(() =>
      expect(FakeNotification.shown).toEqual([
        { title: 'Новая заявка', body: 'Откройте раздел «Заявки».' },
      ]),
    );
    expect(FakeAudioContext.notes).toBe(0);
  });

  it('keeps quiet once the sound is off, and the switch remembers it', async () => {
    signedIn(STAFF);
    const { user } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Учётная запись' }));
    const toggle = screen.getByRole('switch', { name: /Звук уведомлений/ });
    expect(toggle).toBeChecked();
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();

    await user.click(toggle);
    latest().deliver({ type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION_ID });

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: /Звук уведомлений/ })).not.toBeChecked(),
    );
    expect(localStorage.getItem('amin.sound')).toBe('off');
    expect(FakeAudioContext.notes).toBe(0);
  });

  it('reads the leads again when one is made or changed', async () => {
    const api = signedIn(STAFF);
    // The list of the leads is the CRM page now: the old address opens it, its rows carry the leads.
    withCrm(api);
    renderApp('/leads');
    await screen.findByRole('table', { name: 'Клиенты' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    const lists = () => rowsCalls(api).length;
    const before = lists();

    latest().deliver({ type: 'lead.updated', leadId: LEAD, conversationId: CONVERSATION_ID });

    await waitFor(() => expect(lists()).toBe(before + 1));
  });
});
