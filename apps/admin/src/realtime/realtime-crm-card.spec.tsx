import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, ID, signedIn, STAFF } from '../test/conversations.js';
import { cardRoute, withCard } from '../test/crm.js';
import { DEAL, renderAt } from '../test/deals.js';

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

const CARD = `GET /api/deals/${DEAL}`;
const CUSTOMER = conversation().customer.id;

/** The deal of the open card of a customer follows the events (stage 8, part 6; task 11). */
describe('the deal in the card of a customer in the live updates', () => {
  beforeAll(async () => {
    await import('../pages/crm-page.js');
    await import('../crm/customer-card.js');
  });

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    { type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER },
    { type: 'customer.updated', customerId: CUSTOMER },
    { type: 'lead.updated', leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01', conversationId: ID },
  ])('reads it again on $type', async (event) => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(cardRoute());
    await screen.findByRole('heading', { name: 'Айгуль' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    FakeSocket.instances.at(-1)!.open();
    const before = api.calls().filter((call) => call.route === CARD).length;

    FakeSocket.instances.at(-1)!.deliver(event);

    await waitFor(() =>
      expect(api.calls().filter((call) => call.route === CARD)).toHaveLength(before + 1),
    );
  });
});
