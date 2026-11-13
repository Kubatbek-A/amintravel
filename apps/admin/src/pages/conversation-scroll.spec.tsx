import type { MessageView } from '@amin/contracts';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { messagesKey } from '../conversations/use-conversations.js';
import {
  CURSOR,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { renderApp } from '../test/render-app.js';

/*
 * happy-dom lays nothing out: the box of the messages (`role="log"`) is given a size here — 100 px
 * a message and 100 px besides, 300 px seen at once — and a scroll position it keeps.
 */
const SIZES = ['scrollHeight', 'clientHeight', 'scrollTop'] as const;
const saved = new Map<string, PropertyDescriptor | undefined>();
const tops = new WeakMap<object, number>();
/** Height added to the log's content: a photo that loaded, a longer reply box under the log. */
let grown = 0;
const isLog = (element: HTMLElement) => element.getAttribute('role') === 'log';

beforeEach(() => {
  for (const name of SIZES) {
    saved.set(name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name));
  }
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return isLog(this) ? this.querySelectorAll('article').length * 100 + 100 + grown : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return isLog(this) ? 300 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
    configurable: true,
    get(this: HTMLElement) {
      return tops.get(this) ?? 0;
    },
    set(this: HTMLElement, value: number) {
      tops.set(this, value);
    },
  });
});

afterEach(() => {
  grown = 0;
  for (const name of SIZES) {
    const descriptor = saved.get(name);
    if (descriptor === undefined) Reflect.deleteProperty(HTMLElement.prototype, name);
    else Object.defineProperty(HTMLElement.prototype, name, descriptor);
  }
  vi.unstubAllGlobals();
});

/** `count` messages of the customer, newest first as the API gives them, from number `from`. */
const page = (count: number, from = 0): MessageView[] =>
  Array.from({ length: count }, (_, index) => {
    const number = from + count - 1 - index;
    return message({
      id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e${String(number).padStart(2, '0')}`,
      text: `Сообщение ${number}`,
    });
  });

/** Scrolls the box to `top` as a reader would. */
function scrollTo(log: HTMLElement, top: number) {
  log.scrollTop = top;
  fireEvent.scroll(log);
}

/** Every ResizeObserver the page made, to tell them a size changed (happy-dom never does). */
function watchResizes() {
  const callbacks: ResizeObserverCallback[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  return () => {
    for (const callback of callbacks) callback([], {} as ResizeObserver);
  };
}

describe('reading a conversation', () => {
  it('stays at the latest message when the log or its content changes size, unless the reader is higher up', async () => {
    const resized = watchResizes();
    const api = signedIn();
    withConversation(api, conversation(), page(5, 10));
    renderApp(`/conversations/${ID}`);
    const log = await screen.findByRole('log', { name: 'Переписка' });
    await waitFor(() => expect(log.scrollTop).toBe(600));

    grown = 250;
    resized();
    expect(log.scrollTop).toBe(850);

    scrollTo(log, 100);
    grown = 400;
    resized();
    expect(log.scrollTop).toBe(100);
  });

  it('opens at the latest message', async () => {
    const api = signedIn();
    withConversation(api, conversation(), page(5, 10));
    renderApp(`/conversations/${ID}`);

    const log = await screen.findByRole('log', { name: 'Переписка' });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(5));

    expect(log.scrollTop).toBe(600);
    expect(
      screen.queryByRole('button', { name: 'К последним сообщениям' }),
    ).not.toBeInTheDocument();
  });

  it('follows a new message only for a reader at the bottom, and offers the way back to it', async () => {
    const api = signedIn();
    let shown = page(6, 10);
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/messages`, () => ({
      status: 200,
      body: { messages: shown, nextBefore: null },
    }));
    const { user, queryClient } = renderApp(`/conversations/${ID}`);
    const log = await screen.findByRole('log', { name: 'Переписка' });
    await waitFor(() => expect(log.scrollTop).toBe(700));

    scrollTo(log, 100);
    shown = page(7, 10);
    await queryClient.invalidateQueries({ queryKey: messagesKey(ID) });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(7));

    expect(log.scrollTop).toBe(100);
    await user.click(screen.getByRole('button', { name: 'К последним сообщениям' }));
    expect(log.scrollTop).toBe(800);
    expect(
      screen.queryByRole('button', { name: 'К последним сообщениям' }),
    ).not.toBeInTheDocument();

    shown = page(8, 10);
    await queryClient.invalidateQueries({ queryKey: messagesKey(ID) });
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(8));
    expect(log.scrollTop).toBe(900);
  });

  it('loads the earlier messages near the top and keeps the reader on what they read', async () => {
    const api = signedIn();
    withConversation(api, conversation(), []);
    api.on('GET', `/conversations/${ID}/messages`, (_init, url) => ({
      status: 200,
      body: url.searchParams.has('before')
        ? { messages: page(3, 0), nextBefore: null }
        : { messages: page(6, 3), nextBefore: CURSOR },
    }));
    renderApp(`/conversations/${ID}`);
    const log = await screen.findByRole('log', { name: 'Переписка' });
    await waitFor(() => expect(log.scrollTop).toBe(700));

    scrollTo(log, 20);

    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(9));
    expect(screen.getAllByRole('article')[0]).toHaveTextContent('Сообщение 0');
    expect(log.scrollTop).toBe(1000 - 700 + 20);
    expect(
      screen.queryByRole('button', { name: 'Показать ранние сообщения' }),
    ).not.toBeInTheDocument();
  });
});
