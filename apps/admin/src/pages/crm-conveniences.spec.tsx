import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { conversation, customer, signedIn, STAFF } from '../test/conversations.js';
import { CUSTOMER, customerCard } from '../test/customers.js';
import { crmRow, withCard, withCrm } from '../test/crm.js';
import { addressNow, BAKYT, DEAL, DEAL_2, dealCard, dealSummary, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const patches = (api: FetchMock, id = DEAL) =>
  api.calls().filter((call) => call.route === `PATCH /api/deals/${id}`);

/** What makes the CRM handy (stage 10, part 46; task 3, item 7) on the CRM page (part 62; task 11). */
describe('the conveniences of the CRM', () => {
  beforeAll(async () => {
    await import('./crm-page.js');
    await import('../crm/customer-card.js');
  });

  beforeEach(() => {
    window.localStorage.clear();
  });

  describe('the quick actions of a row', () => {
    const quick = async () => {
      const api = signedIn(STAFF);
      withCard(api, { rows: [crmRow(dealSummary({ stage: 'discovery' }))] });
      api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
      api.on('PATCH', `/deals/${DEAL}`, { status: 200, body: dealCard() });
      api.on('POST', `/deals/${DEAL}/notes`, {
        status: 201,
        body: {
          id: DEAL_2,
          dealId: DEAL,
          manager: null,
          text: 'x',
          createdAt: dealCard().createdAt,
        },
      });
      const view = renderAt('/?tab=open');
      await view.user.click(
        await screen.findByRole('button', { name: 'Быстрые действия: Айгуль' }),
      );
      const group = await screen.findByRole('group', { name: 'Быстрые действия' });
      return { api, group, user: view.user };
    };

    it('changes the stage, both ways, without opening the card', async () => {
      const { api, group, user } = await quick();
      await user.selectOptions(
        within(group).getByRole('combobox', { name: 'Стадия' }),
        'new_contact',
      );
      await waitFor(() => expect(patches(api).at(-1)?.body).toEqual({ stage: 'new_contact' }));
      expect(addressNow().get('customer')).toBeNull();
      expect(await within(group).findByText('Сохранено')).toBeInTheDocument();
    });

    it('opens the card for a stage that asks more', async () => {
      const { api, group, user } = await quick();
      await user.selectOptions(within(group).getByRole('combobox', { name: 'Стадия' }), 'booked');
      // The card of the deal is the card of its customer.
      await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
      expect(patches(api)).toHaveLength(0);
    });

    it('gives the deal to a manager and adds a note', async () => {
      const { api, group, user } = await quick();
      await user.selectOptions(
        within(group).getByRole('combobox', { name: 'Ответственный' }),
        BAKYT.id,
      );
      // The holder of the customer (stage 10, part 57).
      await waitFor(() =>
        expect(
          api.calls().find((call) => call.route.startsWith('PUT /api/customers/'))?.body,
        ).toEqual({ managerId: BAKYT.id, expected: null }),
      );
      await user.type(within(group).getByRole('textbox', { name: 'Заметка' }), 'Перезвонить');
      await user.click(within(group).getByRole('button', { name: 'Добавить заметку' }));
      await waitFor(() =>
        expect(
          api.calls().find((call) => call.route === `POST /api/deals/${DEAL}/notes`)?.body,
        ).toEqual({ text: 'Перезвонить' }),
      );
      expect(addressNow().get('customer')).toBeNull();
    });
  });

  describe('the board', () => {
    it('shows the deals by stage beside the table and remembers the choice', async () => {
      const api = signedIn(STAFF);
      withCrm(api, [
        crmRow(dealSummary({ stage: 'discovery' })),
        crmRow(
          dealSummary({
            id: DEAL_2,
            stage: 'lead',
            customer: customer({ id: DEAL_2, name: 'Бакыт' }),
          }),
        ),
      ]);
      const { user } = renderAt('/?tab=open');
      await screen.findByRole('table', { name: 'Клиенты' });
      await user.click(screen.getByRole('radio', { name: 'Доска' }));

      const board = await screen.findByRole('list', { name: 'Доска' });
      const discovery = within(board).getByRole('listitem', { name: 'Выясняем потребности' });
      expect(within(discovery).getByText('Айгуль')).toBeInTheDocument();
      const lead = within(board).getByRole('listitem', { name: 'Заявка' });
      expect(within(lead).getByText('Бакыт')).toBeInTheDocument();
      expect(screen.queryByRole('table', { name: 'Клиенты' })).not.toBeInTheDocument();
      expect(window.localStorage.getItem('amin.deals.layout')).toBe('board');
    });

    it('moves a deal by dragging its card to another stage', async () => {
      window.localStorage.setItem('amin.deals.layout', 'board');
      const api = signedIn(STAFF);
      withCrm(api, [crmRow(dealSummary({ stage: 'discovery' }))]);
      api.on('PATCH', `/deals/${DEAL}`, { status: 200, body: dealCard({ stage: 'tour_chosen' }) });
      renderAt('/?tab=open');
      const board = await screen.findByRole('list', { name: 'Доска' });
      const card = within(board).getByText('Айгуль').closest('button')!;
      const target = within(board).getByRole('listitem', { name: 'Выбран тур' });
      const data = new Map<string, string>();
      const dataTransfer = {
        setData: (kind: string, value: string) => data.set(kind, value),
        getData: (kind: string) => data.get(kind) ?? '',
        effectAllowed: 'move',
      };
      fireEvent.dragStart(card, { dataTransfer });
      fireEvent.dragOver(target, { dataTransfer });
      fireEvent.drop(target, { dataTransfer });

      await waitFor(() => expect(patches(api).at(-1)?.body).toEqual({ stage: 'tour_chosen' }));
    });

    it('opens the card when a deal is dropped on «Бронь»', async () => {
      window.localStorage.setItem('amin.deals.layout', 'board');
      const api = signedIn(STAFF);
      withCard(api, { rows: [crmRow(dealSummary({ stage: 'lead' }))] });
      renderAt('/?tab=open');
      const board = await screen.findByRole('list', { name: 'Доска' });
      const card = within(board).getByText('Айгуль').closest('button')!;
      const data = new Map<string, string>();
      const dataTransfer = {
        setData: (kind: string, value: string) => data.set(kind, value),
        getData: (kind: string) => data.get(kind) ?? '',
        effectAllowed: 'move',
      };
      fireEvent.dragStart(card, { dataTransfer });
      fireEvent.drop(within(board).getByRole('listitem', { name: 'Бронь' }), { dataTransfer });

      await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
      expect(patches(api)).toHaveLength(0);
    });
  });

  describe('a reminder', () => {
    it('is set in the card of the customer and cleared there', async () => {
      const api = signedIn(STAFF);
      withCard(api, { deal: dealCard() });
      api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
      api.on('PATCH', `/deals/${DEAL}`, (init) => {
        const body = JSON.parse(init.body as string) as {
          reminder: { on: string; text: string } | null;
        };
        return { status: 200, body: dealCard({ reminder: body.reminder }) };
      });
      // The old address of the card of a deal opens the tab «Детали» of its customer.
      const { user } = renderAt(`/deals?deal=${DEAL}&tab=details`);
      const panel = await screen.findByRole('dialog', { name: 'Клиент' });

      const on = await within(panel).findByLabelText('Когда');
      fireEvent.change(on, { target: { value: '2027-01-15' } });
      await user.type(within(panel).getByRole('textbox', { name: 'Что сделать' }), 'Перезвонить');
      await user.click(within(panel).getByRole('button', { name: 'Напомнить' }));
      await waitFor(() =>
        expect(patches(api).at(-1)?.body).toEqual({
          reminder: { on: '2027-01-15', text: 'Перезвонить' },
        }),
      );
      expect(await within(panel).findByText('15 янв. 2027 г.: Перезвонить')).toBeInTheDocument();

      await user.click(within(panel).getByRole('button', { name: 'Готово' }));
      await waitFor(() => expect(patches(api).at(-1)?.body).toEqual({ reminder: null }));
    });

    it('asks for the text under its field', async () => {
      const api = signedIn(STAFF);
      withCard(api, { deal: dealCard() });
      api.on('GET', '/deals/assignees', { status: 200, body: { managers: [] } });
      const { user } = renderAt(`/?tab=open&customer=${CUSTOMER}&card=details`);
      const panel = await screen.findByRole('dialog', { name: 'Клиент' });
      await user.click(await within(panel).findByRole('button', { name: 'Напомнить' }));
      expect(within(panel).getByText('Напишите, что сделать: до 200 знаков')).toBeInTheDocument();
      expect(patches(api)).toHaveLength(0);
    });

    it('is in «Нужно действие» with its text and «Готово»', async () => {
      const api = signedIn(STAFF);
      withCrm(api, [
        crmRow(dealSummary(), {
          action: {
            kind: 'reminder',
            since: dealSummary().movedAt,
            attention: null,
            paymentDueOn: null,
            reminder: { on: '2026-10-10', text: 'Перезвонить после обеда' },
          },
        }),
      ]);
      api.on('PATCH', `/deals/${DEAL}`, { status: 200, body: dealCard() });
      const { user } = renderAt('/');
      expect(await screen.findByText('Напоминание: Перезвонить после обеда')).toBeInTheDocument();
      expect(screen.getByText(/Напоминание просрочено на/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Готово' }));
      await waitFor(() => expect(patches(api).at(-1)?.body).toEqual({ reminder: null }));
    });
  });

  describe('the card of a customer in one press', () => {
    it('opens the conversation, a new lead, the reminder and the search of a tour', async () => {
      const api = signedIn(STAFF);
      withCard(api);
      renderAt(`/?customer=${CUSTOMER}`);
      const actions = await screen.findByRole('group', { name: 'Действия с клиентом' });
      expect(within(actions).getByRole('link', { name: 'Открыть диалог' })).toHaveAttribute(
        'href',
        `/conversations/${conversation().id}`,
      );
      expect(within(actions).getByRole('button', { name: 'Новая заявка' })).toBeInTheDocument();
      // Changed: with an open deal «Новая сделка» is not offered (a second one cannot be opened);
      // «Напоминание» is, for that deal.
      expect(within(actions).getByRole('button', { name: 'Напоминание' })).toBeInTheDocument();
      expect(
        within(actions).queryByRole('button', { name: 'Новая сделка' }),
      ).not.toBeInTheDocument();
      expect(within(actions).getByRole('link', { name: 'Поиск туров' })).toHaveAttribute(
        'href',
        `/search?customer=${CUSTOMER}`,
      );
    });

    it('offers a new deal to a customer who has none', async () => {
      const api = signedIn(STAFF);
      withCard(api, { card: customerCard({ deals: [] }), deal: null });
      renderAt(`/?customer=${CUSTOMER}`);
      const actions = await screen.findByRole('group', { name: 'Действия с клиентом' });
      expect(within(actions).getByRole('button', { name: 'Новая сделка' })).toBeInTheDocument();
      expect(
        within(actions).queryByRole('button', { name: 'Напоминание' }),
      ).not.toBeInTheDocument();
    });

    it('offers no conversation to a customer who has not written', async () => {
      const api = signedIn(STAFF);
      withCard(api, { card: customerCard({ conversations: [] }) });
      renderAt(`/?customer=${CUSTOMER}`);
      const actions = await screen.findByRole('group', { name: 'Действия с клиентом' });
      expect(
        within(actions).queryByRole('link', { name: 'Открыть диалог' }),
      ).not.toBeInTheDocument();
    });
  });
});
