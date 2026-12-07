import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AT,
  conversation,
  ID,
  message,
  OTHER,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import { cardRoute, withCard } from '../test/crm.js';
import { customerCard, customerDeal } from '../test/customers.js';
import { renderAt } from '../test/deals.js';
import { renderApp } from '../test/render-app.js';
import { customerCardKey } from '../deals/deals-keys.js';

/** The conversations of a customer: task 11 reads them from the card of the customer. */
const twoChannels = customerCard({
  deals: [customerDeal()],
  conversations: [
    {
      id: ID,
      channel: 'whatsapp',
      status: 'open',
      mode: 'ai',
      lastMessageAt: AT,
      whatsappNumber: { id: 1, name: 'Основной' },
    },
    {
      id: OTHER,
      channel: 'instagram',
      status: 'open',
      mode: 'ai',
      lastMessageAt: AT,
      whatsappNumber: null,
    },
  ],
});

const panelOf = () => screen.findByRole('dialog', { name: 'Клиент' });
const fieldIn = (panel: HTMLElement) =>
  within(panel).findByRole('textbox', { name: 'Ответ клиенту' });

/** The draft of a reply belongs to its conversation (stage 8, part 9; a carry-over of part 6). */
describe('the draft of a reply', () => {
  beforeAll(() => import('./crm-page.js'));

  function withTwo(api: ReturnType<typeof signedIn>) {
    withCard(api, { card: twoChannels });
    withConversation(api, conversation({ id: OTHER, channel: 'instagram' }), [
      message({ text: 'Из Instagram' }),
    ]);
  }

  it('stays when the tab of the channel changes and comes back', async () => {
    const api = signedIn(STAFF);
    withTwo(api);
    const { user } = renderAt(cardRoute());
    const panel = await panelOf();

    await user.type(await fieldIn(panel), 'Почти готово');
    await user.click(within(panel).getByRole('tab', { name: 'Instagram' }));
    expect(await within(panel).findByText('Из Instagram')).toBeInTheDocument();
    expect(await fieldIn(panel)).toHaveValue('');

    await user.click(within(panel).getByRole('tab', { name: 'WhatsApp · № Основной' }));

    await waitFor(async () => expect(await fieldIn(panel)).toHaveValue('Почти готово'));
  });

  it('stays when a second conversation appears', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    withConversation(api, conversation({ id: OTHER, channel: 'instagram' }), [
      message({ text: 'Из Instagram' }),
    ]);
    const { user, queryClient } = renderApp(cardRoute());
    const panel = await panelOf();
    await user.type(await fieldIn(panel), 'Черновик');

    // What a merge does: the card of the customer now has two conversations, and the tree goes another way.
    api.on('GET', `/customers/${twoChannels.customer.id}`, { status: 200, body: twoChannels });
    await queryClient.invalidateQueries({ queryKey: customerCardKey(twoChannels.customer.id) });
    await within(panel).findByRole('tab', { name: 'WhatsApp · № Основной' });

    expect(await fieldIn(panel)).toHaveValue('Черновик');
  });

  it('is empty after the reply goes', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('POST', `/conversations/${ID}/messages`, {
      status: 201,
      body: { messageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e09' },
    });
    const { user } = renderAt(cardRoute());
    const panel = await panelOf();

    await user.type(await fieldIn(panel), 'Готово');
    await user.click(within(panel).getByRole('button', { name: 'Отправить' }));

    await waitFor(async () => expect(await fieldIn(panel)).toHaveValue(''));
  });
});
