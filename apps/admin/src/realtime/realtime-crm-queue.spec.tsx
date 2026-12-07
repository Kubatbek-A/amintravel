import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, signedIn, STAFF } from '../test/conversations.js';
import { rowsCalls, withCrm } from '../test/crm.js';
import { DEAL, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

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
const CUSTOMER = conversation().customer.id;
const CONVERSATION = conversation().id;
const LEAD = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
const DEAL_EVENT = { type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER };

async function opened(api: FetchMock): Promise<void> {
  withCrm(api);
  renderAt('/');
  await screen.findByRole('table', { name: 'Клиенты' });
  await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
  latest().open();
}

/**
 * The queue («Нужно действие» of the CRM page) in the live updates: an event, read at most once in
 * three seconds (stage 8, part 7; the queue moved to the CRM page, task 11).
 */
describe('the live updates of the queue of the CRM page', () => {
  beforeAll(() => import('../pages/crm-page.js'));

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    DEAL_EVENT,
    { type: 'deal.created', dealId: DEAL, customerId: CUSTOMER },
    { type: 'conversation.updated', conversationId: CONVERSATION },
    { type: 'conversation.handoff', conversationId: CONVERSATION, reason: 'lead' },
    { type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION },
    { type: 'lead.updated', leadId: LEAD, conversationId: CONVERSATION },
    { type: 'message.status', conversationId: CONVERSATION, messageId: LEAD, author: 'manager' },
  ])('reads again on $type', async (event) => {
    const api = signedIn(STAFF);
    await opened(api);
    const reads = rowsCalls(api).length;

    latest().deliver(event);

    await waitFor(() => expect(rowsCalls(api)).toHaveLength(reads + 1));
  });

  it.each([
    DEAL_EVENT,
    { type: 'customer.updated', customerId: CUSTOMER },
    { type: 'conversation.updated', conversationId: CONVERSATION },
    { type: 'conversation.handoff', conversationId: CONVERSATION, reason: 'lead' },
    { type: 'lead.created', leadId: LEAD, conversationId: CONVERSATION },
    { type: 'lead.updated', leadId: LEAD, conversationId: CONVERSATION },
    { type: 'resync' },
  ])('reads the list «Без ответственного» again on $type (stage 10, part 57)', async (event) => {
    const api = signedIn(STAFF);
    await opened(api);
    const unheld = () => api.calls().filter((call) => call.route === 'GET /api/customers/unheld');
    await waitFor(() => expect(unheld().length).toBeGreaterThan(0));
    const reads = unheld().length;

    latest().deliver(event);

    await waitFor(() => expect(unheld()).toHaveLength(reads + 1));
  });

  it('reads again after a gap', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const reads = rowsCalls(api).length;

    latest().deliver({ type: 'resync' });

    await waitFor(() => expect(rowsCalls(api)).toHaveLength(reads + 1));
  });

  it('reads once for a burst, and no more than once in three seconds for a stream', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const reads = rowsCalls(api).length;

    for (let i = 0; i < 20; i += 1) latest().deliver(DEAL_EVENT);
    await waitFor(() => expect(rowsCalls(api)).toHaveLength(reads + 1));

    for (let i = 0; i < 5; i += 1) {
      latest().deliver(DEAL_EVENT);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    expect(rowsCalls(api)).toHaveLength(reads + 1);

    await waitFor(() => expect(rowsCalls(api)).toHaveLength(reads + 2), { timeout: 4_000 });
  }, 10_000);

  it('asks nothing when the queue is not on screen', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    // Another page (the old «Сделки» page is the CRM page now, so a page that is not).
    renderAt('/nowhere');
    await screen.findByRole('navigation', { name: 'Меню' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();

    latest().deliver(DEAL_EVENT);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(rowsCalls(api)).toHaveLength(0);
  });
});
