import { screen } from '@testing-library/react';
import type { ConversationSummary, MessageView } from '@amin/contracts';
import { type FetchMock, mockFetch } from './fetch-mock.js';
import { MANAGER } from './render-app.js';

/*
 * What the tests of the «Диалоги» section share (stage 3, part 6; the live fixes): a signed-in
 * manager, one conversation and its messages as the API gives them.
 */

/** A manager without the admin role: the section is theirs too. */
export const STAFF = {
  ...MANAGER,
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11',
  role: 'manager',
} as const;
export const ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
export const OTHER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02';
export const AT = '2026-10-10T08:00:00.000Z';
export const CURSOR = `1791435600000000_${OTHER}`;

export const conversation = (
  overrides: Partial<ConversationSummary> = {},
): ConversationSummary => ({
  id: ID,
  channel: 'whatsapp',
  whatsappNumber: { id: 1, name: 'Основной' },
  otherNumber: null,
  customer: {
    id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f11',
    name: 'Айгуль',
    phone: '996555123456',
    manualName: null,
    contactName: null,
    whatsappName: null,
    avatarUrl: null,
    erasedAt: null,
  },
  mode: 'ai',
  status: 'open',
  preexisting: false,
  aiOff: false,
  assignedManager: null,
  unreadCount: 0,
  attention: null,
  attentionAt: null,
  lastMessageAt: AT,
  lastMessage: { author: 'customer', type: 'text', text: 'Хочу в Турцию', deleted: false },
  listed: true,
  aiAnswersOnReturn: false,
  ...overrides,
});

/** The customer of the conversation with some of it changed. */
export const customer = (
  overrides: Partial<ConversationSummary['customer']> = {},
): ConversationSummary['customer'] => ({ ...conversation().customer, ...overrides });

export const message = (overrides: Partial<MessageView> = {}): MessageView => ({
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  direction: 'in',
  author: 'customer',
  managerId: null,
  managerName: null,
  type: 'text',
  text: 'Здравствуйте',
  editHistory: [],
  editedAt: null,
  deletedAt: null,
  status: 'received',
  error: null,
  heldAt: null,
  deferredUntil: null,
  cancelReason: null,
  reaction: null,
  occurredAt: AT,
  attachments: [],
  replyTo: null,
  ...overrides,
});

export function signedIn(manager: typeof MANAGER | typeof STAFF = STAFF): FetchMock {
  const api = mockFetch();
  api.on('GET', '/auth/me', { status: 200, body: manager });
  api.on('GET', '/alerts', { status: 200, body: { alerts: [], heldMessages: 0 } });
  return api;
}

/** One conversation open in the section, with its messages. */
export function withConversation(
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

export const calls = (api: FetchMock, route: string) =>
  api.calls().filter((call) => call.route === route);

/** Opens the menu «⋯» of the conversation and chooses an item of it. */
export async function chooseInMenu(
  user: { click: (element: Element) => Promise<void> },
  name: string,
) {
  await user.click(await screen.findByRole('button', { name: 'Ещё действия' }));
  await user.click(screen.getByRole('menuitem', { name }));
}
