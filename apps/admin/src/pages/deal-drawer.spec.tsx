import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AT,
  calls,
  conversation,
  customer,
  ID,
  message,
  OTHER,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import {
  addressNow,
  DEAL,
  dealCard,
  dealLead,
  EVENT,
  LEAD,
  lastList,
  listCalls,
  NOTE,
  renderAt,
  withDrawer,
} from '../test/deals.js';

const MESSAGES = `GET /api/conversations/${ID}/messages`;

/** The card of a deal beside the list (stage 8, part 6; the spec of the CRM, section 8.4). */
describe('the card of a deal', () => {
  beforeAll(() => import('./deals-page.js'));

  const panelOf = () => screen.findByRole('dialog', { name: 'Сделка' });

  it('opens from the address over the list, and the list is read without it', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await panelOf();
    expect(await within(panel).findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Сделки', hidden: true });
    expect(lastList(api).has('deal')).toBe(false);
    expect(addressNow().get('assignee')).toBe('all');
  });

  it('opens on a click on a row and closes, the list not read again and the filters kept', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    const { user } = renderAt('/deals?assignee=all');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    const lists = listCalls(api).length;

    await user.click(within(table).getByRole('row', { name: /Айгуль/ }));

    const panel = await panelOf();
    expect(addressNow().get('deal')).toBe(DEAL);
    await user.click(within(panel).getByRole('button', { name: 'Закрыть карточку' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Сделка' })).not.toBeInTheDocument(),
    );
    expect(addressNow().has('deal')).toBe(false);
    expect(addressNow().get('assignee')).toBe('all');
    expect(listCalls(api)).toHaveLength(lists);
  });

  it('stays open after a click beside it', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    renderAt(`/deals?assignee=all&deal=${DEAL}`);
    const panel = await panelOf();

    const overlay = document.querySelector('.mantine-Drawer-overlay');
    if (overlay === null) throw new Error('the card has no background');
    fireEvent.click(overlay);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(panel).toBeInTheDocument();
    expect(addressNow().get('deal')).toBe(DEAL);
  });

  it('opens nothing for an empty `deal` in the address', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    renderAt('/deals?deal=');

    await screen.findByRole('table', { name: 'Сделки' });
    expect(screen.queryByRole('dialog', { name: 'Сделка' })).not.toBeInTheDocument();
  });

  it('shows the conversation as on its page and marks it read', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    withConversation(api, conversation({ unreadCount: 2 }), [message({ text: 'Хочу в Турцию' })]);
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    expect(await within(panel).findByText('Хочу в Турцию')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Взять у AI' })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Отправить' })).toBeInTheDocument();
    await waitFor(() => expect(calls(api, `POST /api/conversations/${ID}/read`)).toHaveLength(1));
  });

  it('has a tab for each conversation of the customer', async () => {
    const api = signedIn(STAFF);
    withDrawer(
      api,
      dealCard({
        conversations: [
          { id: ID, channel: 'whatsapp', status: 'open' },
          { id: OTHER, channel: 'instagram', status: 'open' },
        ],
      }),
    );
    withConversation(api, conversation({ id: OTHER, channel: 'instagram' }), [
      message({ text: 'Из Instagram' }),
    ]);
    const { user } = renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    await user.click(await within(panel).findByRole('tab', { name: 'Instagram' }));

    expect(await within(panel).findByText('Из Instagram')).toBeInTheDocument();
  });

  it('lists the leads with a link to each and the main one marked', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard({ mainLeadId: LEAD, leads: [dealLead()] }));
    renderAt(`/deals?deal=${DEAL}&tab=leads`);

    const panel = await panelOf();
    const link = await within(panel).findByRole('link', { name: 'Rixos Premium' });
    expect(link).toHaveAttribute('href', `/leads/${LEAD}`);
    expect(within(panel).getByText('Основная')).toBeInTheDocument();
    expect(within(panel).getByText('В работе')).toBeInTheDocument();
  });

  it('adds a note and deletes the manager’s own, not a colleague’s', async () => {
    const api = signedIn(STAFF);
    const mine = {
      id: NOTE,
      dealId: DEAL,
      manager: { id: STAFF.id, name: 'Анна' },
      text: 'Перезвонить',
      createdAt: AT,
    };
    const theirs = {
      id: EVENT,
      dealId: DEAL,
      manager: { id: LEAD, name: 'Бакыт' },
      text: 'Просил скидку',
      createdAt: AT,
    };
    let notes = [theirs];
    withDrawer(api);
    api.on('GET', `/deals/${DEAL}`, () => ({
      status: 200,
      body: dealCard({ notes }),
    }));
    api.on('POST', `/deals/${DEAL}/notes`, () => {
      notes = [mine, theirs];
      return { status: 201, body: mine };
    });
    api.on('DELETE', `/notes/${NOTE}`, () => {
      notes = [theirs];
      return { status: 204 };
    });
    const { user } = renderAt(`/deals?deal=${DEAL}&tab=notes`);

    const panel = await panelOf();
    await user.type(await within(panel).findByRole('textbox', { name: 'Новая заметка' }), 'Позже');
    await user.click(within(panel).getByRole('button', { name: 'Добавить заметку' }));

    expect(await within(panel).findByText('Перезвонить')).toBeInTheDocument();
    expect(calls(api, `POST /api/deals/${DEAL}/notes`)[0]?.body).toEqual({ text: 'Позже' });
    expect(within(panel).getAllByRole('button', { name: 'Удалить заметку' })).toHaveLength(1);

    await user.click(within(panel).getByRole('button', { name: 'Удалить заметку' }));
    await waitFor(() => expect(within(panel).queryByText('Перезвонить')).not.toBeInTheDocument());
    expect(listCalls(api)).toHaveLength(1);
  });

  it('says in the history who was given the deal and when it was taken off', async () => {
    const api = signedIn(STAFF);
    withDrawer(
      api,
      dealCard({
        events: [
          {
            id: EVENT,
            at: AT,
            kind: 'assigned',
            actor: 'manager',
            manager: { id: LEAD, name: 'Бакыт' },
            fromStage: null,
            toStage: null,
            fact: null,
            comment: null,
          },
          {
            id: NOTE,
            at: AT,
            kind: 'assigned',
            actor: 'auto',
            manager: null,
            fromStage: null,
            toStage: null,
            fact: null,
            comment: null,
          },
          {
            id: LEAD,
            at: AT,
            kind: 'stage',
            actor: 'auto',
            manager: null,
            fromStage: 'new_contact',
            toStage: 'lead',
            fact: 'lead_created',
            comment: null,
          },
        ],
      }),
    );
    renderAt(`/deals?deal=${DEAL}&tab=history`);

    const panel = await panelOf();
    expect(await within(panel).findByText('Назначен: Бакыт')).toBeInTheDocument();
    expect(within(panel).getByText('Ответственный снят')).toBeInTheDocument();
    expect(within(panel).getByText('Новый контакт → Заявка')).toBeInTheDocument();
  });

  it('shows no conversation and no notes of an erased customer', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard({ customer: customer({ name: null, phone: null, erasedAt: AT }) }));
    withConversation(
      api,
      conversation({ customer: customer({ name: null, phone: null, erasedAt: AT }) }),
      [],
    );
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    expect(
      await within(panel).findByRole('heading', { name: 'Удалённый клиент' }),
    ).toBeInTheDocument();
    expect(within(panel).getByText(/Данные клиента удалены/)).toBeInTheDocument();
    expect(calls(api, MESSAGES)).toHaveLength(0);
    expect(within(panel).queryByRole('textbox', { name: 'Новая заметка' })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Отправить' })).not.toBeInTheDocument();
  });

  it('says that a deal is gone, and can try again', async () => {
    const api = signedIn(STAFF);
    withDrawer(api);
    api.on('GET', `/deals/${DEAL}`, {
      status: 404,
      body: { statusCode: 404, code: 'DEAL_NOT_FOUND', message: 'No such deal' },
    });
    renderAt(`/deals?deal=${DEAL}`);

    const panel = await panelOf();
    expect(await within(panel).findByText('Этой сделки уже нет')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});
