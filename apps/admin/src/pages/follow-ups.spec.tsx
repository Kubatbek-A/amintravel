import { type CustomerFollowUps, type FollowUpRow, followUpToday } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AT,
  calls,
  conversation,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { cardRoute, crmRow, withCard, withCrm } from '../test/crm.js';
import { CUSTOMER } from '../test/customers.js';
import { BAKYT, dealSummary, renderAt } from '../test/deals.js';

const TODAY = followUpToday();
const ROW = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e21';

const followUp = (values: Partial<FollowUpRow> = {}): FollowUpRow => ({
  id: ROW,
  dueOn: TODAY,
  dueTime: null,
  reason: 'thinking',
  approx: false,
  note: 'Посоветуется с мужем',
  author: 'bot',
  setAt: AT,
  createdAt: AT,
  holder: BAKYT,
  assignee: null,
  createdBy: null,
  doneAt: null,
  outcome: null,
  doneBy: null,
  customer: conversation().customer,
  conversationId: conversation().id,
  channel: 'whatsapp',
  deal: null,
  offer: null,
  lastCustomerMessageAt: null,
  canChange: true,
  canDelete: true,
  ...values,
});

const ofCustomer = (values: Partial<CustomerFollowUps> = {}): CustomerFollowUps => ({
  open: [followUp()],
  done: [],
  history: [
    {
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e31',
      followUpId: ROW,
      at: AT,
      kind: 'created',
      actor: 'bot',
      manager: null,
      reason: 'thinking',
      dueOn: TODAY,
      fromDueOn: null,
      outcome: null,
    },
  ],
  today: TODAY,
  ...values,
});

/** «Отметка» where a manager works with a customer (stage 10, part 107). */
describe('the follow-ups in the card, the chat and the queue', () => {
  beforeAll(async () => {
    await import('./crm-page.js');
    await import('../crm/customer-card.js');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the open ones in «Детали» of the card and the history; adds one there', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/follow-ups/customers/${CUSTOMER}`, { status: 200, body: ofCustomer() });
    api.on('POST', '/follow-ups', { status: 201, body: followUp() });
    const { user } = renderAt(cardRoute('details'));
    const panel = await screen.findByRole('dialog', { name: 'Клиент' });

    const block = await within(panel).findByRole('region', { name: 'Отметки' });
    expect(await within(block).findByText('Посоветуется с мужем')).toBeInTheDocument();
    expect(within(block).getByText(/^Думает с /)).toBeInTheDocument();
    await user.click(within(block).getByRole('button', { name: 'Добавить' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая отметка' });
    await user.type(
      within(dialog).getByRole('textbox', { name: /Что сказал клиент/ }),
      'Позвонить',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() =>
      expect(calls(api, 'POST /api/follow-ups')[0]?.body).toMatchObject({
        customerId: CUSTOMER,
        reason: 'manager',
        note: 'Позвонить',
      }),
    );

    await user.click(within(panel).getByRole('tab', { name: 'История' }));
    expect(await within(panel).findByText(/Бот: «Думает» на /)).toBeInTheDocument();
  });

  it('opens the window from «Отметка» of the head of the chat', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
    api.on('POST', '/follow-ups', { status: 201, body: followUp() });
    const { user } = renderAt(`/conversations/${ID}`);

    await user.click(await screen.findByRole('button', { name: 'Отметка' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новая отметка' });
    expect(within(dialog).getByText('Клиент: Айгуль')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'В понедельник' }));
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(calls(api, 'POST /api/follow-ups')).toHaveLength(1));
  });

  it('tells a follow-up of «Нужно действие» by its reason, and «Готово» marks it done', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      crmRow(dealSummary(), {
        action: {
          kind: 'reminder',
          since: AT,
          attention: null,
          paymentDueOn: null,
          reminder: {
            id: ROW,
            on: TODAY,
            text: 'Клиент: напишу в пятницу',
            reason: 'will_write',
            approx: false,
            time: null,
            setAt: AT,
          },
        },
      }),
    ]);
    api.on('POST', `/follow-ups/${ROW}/done`, { status: 200, body: followUp({ doneAt: AT }) });
    const { user } = renderAt('/');

    expect(await screen.findByText('Обещал написать сегодня')).toBeInTheDocument();
    expect(screen.getByText('Напоминание: Клиент: напишу в пятницу')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Готово' }));
    await waitFor(() =>
      expect(calls(api, `POST /api/follow-ups/${ROW}/done`)[0]?.body).toEqual({ outcome: 'done' }),
    );
    expect(screen.getByRole('button', { name: 'Отметка' })).toBeInTheDocument();
  });
});
