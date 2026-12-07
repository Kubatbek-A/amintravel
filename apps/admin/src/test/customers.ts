import type { CustomerCard, CustomerDeal } from '@amin/contracts';
import { AT, conversation } from './conversations.js';
import { DEAL } from './deals.js';
import type { FetchMock } from './fetch-mock.js';

/** The customer of the test data of the conversations. */
export const CUSTOMER = conversation().customer.id;

export const customerDeal = (overrides: Partial<CustomerDeal> = {}): CustomerDeal => ({
  id: DEAL,
  stage: 'lead',
  destination: 'Турция',
  tripFrom: '2026-11-03',
  tripTo: '2026-11-10',
  amount: 1_000,
  currency: 'USD',
  lostReason: null,
  assignedManager: null,
  closedAt: null,
  createdAt: AT,
  ...overrides,
});

export const customerCard = (overrides: Partial<CustomerCard> = {}): CustomerCard => ({
  customer: conversation().customer,
  phones: ['996555123456'],
  instagram: null,
  email: null,
  birthday: null,
  city: null,
  archivedAt: null,
  changes: [],
  source: null,
  sourceNote: null,
  aiOff: false,
  assignedManager: null,
  tags: [],
  notes: [],
  conversations: [
    {
      id: conversation().id,
      channel: 'whatsapp',
      status: 'open',
      mode: 'ai',
      lastMessageAt: AT,
      whatsappNumber: { id: 1, name: 'Основной' },
    },
  ],
  deals: [customerDeal()],
  createdAt: AT,
  ...overrides,
});

export const customerRoute = `/customers/${CUSTOMER}`;

export function withCustomer(api: FetchMock, card: CustomerCard = customerCard()): void {
  api.on('GET', customerRoute, { status: 200, body: card });
  api.on('GET', '/crm/tags', { status: 200, body: { tags: [] } });
}

export const customerCalls = (api: FetchMock) =>
  api.calls().filter((call) => call.route === `GET /api${customerRoute}`);
