import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER, customerCalls, withCustomer } from '../test/customers.js';
import { DEAL, listCalls, renderAt, withDeals } from '../test/deals.js';
import { todayCalls, withToday } from '../test/today.js';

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
const opened = async () => {
  await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
  latest().open();
};
const UPDATED = { type: 'customer.updated', customerId: CUSTOMER };

/** `customer.updated` in the live updates (stage 8, part 8). */
describe('the live updates of a customer', () => {
  beforeAll(async () => {
    await import('../pages/customer-page.js');
    await import('../pages/deals-page.js');
    await import('../pages/today-page.js');
  });

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['customer.updated', UPDATED],
    ['deal.updated of the customer', { type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER }],
    ['deal.created of the customer', { type: 'deal.created', dealId: DEAL, customerId: CUSTOMER }],
    ['conversation.updated', { type: 'conversation.updated', conversationId: conversation().id }],
    ['resync', { type: 'resync' }],
  ])('reads the card of the customer again on %s', async (_, event) => {
    const api = signedIn(STAFF);
    withCustomer(api);
    renderAt(`/customers/${CUSTOMER}`);
    await screen.findByRole('heading', { name: 'Айгуль' });
    await opened();
    const reads = customerCalls(api).length;

    latest().deliver(event);

    await waitFor(() => expect(customerCalls(api).length).toBe(reads + 1));
  });

  it('reads the table of the deals again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    await opened();
    const reads = listCalls(api).length;

    latest().deliver(UPDATED);

    await waitFor(() => expect(listCalls(api)).toHaveLength(reads + 1));
  });

  it('reads the counts of the deals again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    await opened();
    const countsBefore = api
      .calls()
      .filter((call) => call.route === 'GET /api/deals/counts').length;

    latest().deliver(UPDATED);

    await waitFor(() =>
      expect(api.calls().filter((call) => call.route === 'GET /api/deals/counts').length).toBe(
        countsBefore + 1,
      ),
    );
  });

  it('reads the queue of today again', async () => {
    const api = signedIn(STAFF);
    withToday(api);
    renderAt('/');
    await screen.findByRole('list', { name: 'Дела на сегодня' });
    await opened();
    const reads = todayCalls(api).length;

    latest().deliver(UPDATED);

    await waitFor(() => expect(todayCalls(api)).toHaveLength(reads + 1));
  });
});
