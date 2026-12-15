import type { CrmAction, CrmRow } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  AT,
  ID,
  OTHER,
  STAFF,
  conversation,
  customer,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import {
  crmCountCalls,
  crmRow,
  lastRows,
  rowsCalls,
  rowsOf,
  withCard,
  withCrm,
} from '../test/crm.js';
import { customerCard } from '../test/customers.js';
import { DEAL, DEAL_2, addressNow, dealCard, dealSummary, renderAt } from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';
import { MANAGER } from '../test/render-app.js';

const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const table = () => screen.findByRole('table', { name: 'Клиенты' });

/** A case of the queue: the row of a customer with what is to be done. */
const action = (overrides: Partial<CrmAction> = {}): CrmAction => ({
  kind: 'customer_waiting',
  since: since(12),
  attention: null,
  paymentDueOn: null,
  reminder: null,
  ...overrides,
});
const caseRow = (overrides: Partial<CrmRow> = {}) =>
  crmRow(dealSummary(), { action: action(), ...overrides });
/** A second customer with a stuck deal. */
const stuckRow = () =>
  crmRow(
    dealSummary({ id: DEAL_2, customer: customer({ id: DEAL_2, name: 'Бакыт', phone: null }) }),
    { action: action({ kind: 'deal_stuck' }) },
  );

/*
 * The queue «Сегодня» (stage 8) is the tab «Нужно действие» of the CRM page (stage 10, part 62;
 * task 11): the checks of the screen «Сегодня» moved here, rows of `GET /crm/rows` with `action`
 * in place of the items of `GET /today`.
 */
describe('the CRM page: the tab «Нужно действие»', () => {
  /** The page's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./crm-page.js'));

  it('shows a case: the customer, the reason, the stage, who holds it', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        customer: customer({ name: 'Айгуль' }),
        channel: 'instagram',
        deal: dealSummary({
          channel: 'instagram',
          assignedManager: { id: STAFF.id, name: 'Анна' },
        }),
        holder: { id: STAFF.id, name: 'Анна' },
      }),
    ]);

    renderAt('/');

    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Клиент написал, нет ответа · 12 мин');
    expect(row).toHaveTextContent('Заявка');
    // The channel is a column of the windows from 1400 px: hidden on the test's narrower one.
    expect(within(row).getByRole('link', { name: 'Instagram', hidden: true })).toBeInTheDocument();
    expect(row).toHaveTextContent('Анна');
    // The queue is the first tab and the home page.
    expect(screen.getByRole('tab', { name: /Нужно действие/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(lastRows(api).get('tab')).toBe('action');
  });

  it('says «Передан менеджеру» once for a customer nobody holds, and the holder without its label (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        action: action({ kind: 'handed_over', cause: 'handed_over', since: since(120) }),
        unheld: { reason: 'handoff', since: since(120), overdue: false },
      }),
    ]);

    renderAt('/');

    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Передан менеджеру, ответа ещё нет · 2 ч');
    expect(row).not.toHaveTextContent('Передан менеджеру ·');
    expect(within(row).getByText('Никто')).toBeInTheDocument();
    expect(row).not.toHaveTextContent('Ответственный:');
  });

  it('shows a payment under the senior case, and a lead nobody took (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        action: action({
          cause: 'ai_question',
          question: 'Есть ли аквапарк?',
          paymentDueOn: '2020-01-01',
          also: ['payment_due'],
        }),
        unheld: { reason: 'lead', since: since(30), overdue: false },
      }),
    ]);

    renderAt('/');

    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Бот ждёт ответа менеджера: Есть ли аквапарк? · 12 мин');
    expect(row).toHaveTextContent('Оплата просрочена на');
    expect(row).toHaveTextContent('Заявка ·');
  });

  it('«Снять вопрос» and «Ответ не нужен» in the row act on the chat of the case, without the card (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        action: action({ cause: 'ai_question', question: 'Есть ли аквапарк?', conversationId: ID }),
      }),
    ]);
    api.on('POST', `/conversations/${ID}/dismiss-questions`, {
      status: 200,
      body: conversation({ aiQuestion: false }),
    });
    api.on('POST', `/conversations/${ID}/close`, {
      status: 200,
      body: conversation({ status: 'closed' }),
    });
    const posted = () =>
      api
        .calls()
        .map((call) => call.route)
        .filter((route) => route.startsWith('POST '));
    const { user } = renderAt('/');
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    const reads = rowsCalls(api).length;

    await user.click(within(row).getByRole('button', { name: 'Снять вопрос' }));

    await waitFor(() =>
      expect(posted()).toContain(`POST /api/conversations/${ID}/dismiss-questions`),
    );
    await waitFor(() => expect(rowsCalls(api).length).toBeGreaterThan(reads));
    expect(addressNow().has('customer')).toBe(false);

    await user.click(within(row).getByRole('button', { name: 'Ответ не нужен' }));

    await waitFor(() => expect(posted()).toContain(`POST /api/conversations/${ID}/close`));
    expect(addressNow().has('customer')).toBe(false);
  });

  it('offers «Ответ не нужен» for a hand-over, not «Снять вопрос», and nothing for a payment (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({ action: action({ kind: 'handed_over', conversationId: ID }) }),
      crmRow(
        dealSummary({
          id: DEAL_2,
          customer: customer({ id: DEAL_2, name: 'Бакыт', phone: null }),
        }),
        { action: action({ kind: 'payment_due', paymentDueOn: '2020-01-01', conversationId: ID }) },
      ),
    ]);

    renderAt('/');

    const handed = within(await table()).getByRole('row', { name: /Айгуль/ });
    expect(within(handed).getByRole('button', { name: 'Ответ не нужен' })).toBeInTheDocument();
    expect(within(handed).queryByRole('button', { name: 'Снять вопрос' })).toBeNull();
    const due = within(await table()).getByRole('row', { name: /Бакыт/ });
    expect(within(due).queryByRole('button', { name: 'Ответ не нужен' })).toBeNull();
  });

  it('«Молчит — закрыть» closes a stuck deal with the reason «Молчит» (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [caseRow({ action: action({ kind: 'deal_stuck', since: since(3 * 24 * 60) }) })]);
    api.on('POST', `/deals/${DEAL}/lose`, { status: 200, body: dealCard() });
    const { user } = renderAt('/');
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });

    await user.click(within(row).getByRole('button', { name: 'Молчит — закрыть' }));
    // Asked once more: nothing is closed yet.
    expect(
      api.calls().find((call) => call.route === `POST /api/deals/${DEAL}/lose`),
    ).toBeUndefined();
    await user.click(within(row).getByRole('button', { name: 'Да, закрыть' }));

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `POST /api/deals/${DEAL}/lose`)?.body,
      ).toEqual({ reason: 'silent' }),
    );
    expect(addressNow().has('customer')).toBe(false);
  });

  it('offers no «Молчит — закрыть» for a booked deal (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      caseRow({
        deal: dealSummary({ stage: 'booked' }),
        action: action({ kind: 'deal_stuck', since: since(3 * 24 * 60) }),
      }),
    ]);
    renderAt('/');
    const row = within(await table()).getByRole('row', { name: /Айгуль/ });

    expect(within(row).queryByRole('button', { name: 'Молчит — закрыть' })).toBeNull();
  });

  it('opens the card on the chat where the customer waits (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    const card = customerCard({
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
          mode: 'human',
          lastMessageAt: AT,
          whatsappNumber: null,
        },
      ],
    });
    withCard(api, { card, rows: [caseRow({ action: action({ conversationId: OTHER }) })] });
    withConversation(api, conversation({ id: OTHER, channel: 'instagram', whatsappNumber: null }), [
      message(),
    ]);
    const { user } = renderAt('/');

    await user.click(within(await table()).getByRole('row', { name: /Айгуль/ }));

    const chats = await screen.findByRole('tablist', { name: 'Диалоги клиента' });
    expect(within(chats).getByRole('tab', { name: /Instagram/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it("shows an administrator everybody's cases first, and the menu counts them so (stage 10, part 103)", async () => {
    const api = signedIn(MANAGER);
    withCrm(api);
    const { user } = renderAt('/');

    await table();
    expect(new URLSearchParams(rowsCalls(api)[0]?.search).get('scope')).toBe('all');
    expect(addressNow().has('scope')).toBe(false);
    await waitFor(() => expect(crmCountCalls(api).length).toBeGreaterThan(0));
    expect(
      crmCountCalls(api).map((call) => new URLSearchParams(call.search).get('scope')),
    ).not.toContain('mine_or_none');

    await user.click(screen.getByRole('radio', { name: 'Мои и ничьи' }));

    await waitFor(() => expect(lastRows(api).get('scope')).toBe('mine_or_none'));
    expect(addressNow().get('scope')).toBe('mine_or_none');
  });

  it('says what is to be done in the second column, and under the name on a phone (stage 10, part 103)', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [caseRow()]);
    renderAt('/');

    const headers = within(await table())
      .getAllByRole('columnheader')
      .map((header) => header.textContent);
    expect(headers.slice(0, 2)).toEqual(['Клиент', 'Что сделать']);
  });

  it('on a phone says what is to be done under the name, without its column (stage 10, part 103)', async () => {
    const dom = (window as unknown as { happyDOM: { setInnerWidth: (width: number) => void } })
      .happyDOM;
    dom.setInnerWidth(390);
    try {
      const api = signedIn(STAFF);
      withCrm(api, [caseRow()]);
      renderAt('/');

      const list = await table();
      await waitFor(() =>
        expect(
          within(list)
            .getAllByRole('columnheader')
            .map((header) => header.textContent),
        ).not.toContain('Что сделать'),
      );
      const [name] = within(list).getAllByRole('cell');
      expect(name).toHaveTextContent('Айгуль');
      expect(name).toHaveTextContent('Клиент написал, нет ответа · 12 мин');
    } finally {
      dom.setInnerWidth(1024);
    }
  });

  it('shows the title and a loader, not an empty page, while the queue is read', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    let release: (response: MockResponse) => void = () => undefined;
    api.on(
      'GET',
      '/crm/rows',
      () =>
        new Promise<MockResponse>((resolve) => {
          release = resolve;
        }),
    );

    renderAt('/');

    // Changed: the greeting «Здравствуйте, …» of the old home page is gone; the page has its title.
    expect(await screen.findByRole('heading', { name: 'Клиенты' })).toBeInTheDocument();
    await waitFor(() => expect(rowsCalls(api)).toHaveLength(1));
    expect(screen.getAllByLabelText('Загрузка…').length).toBeGreaterThan(0);
    expect(screen.queryByText('Дел нет', { exact: false })).not.toBeInTheDocument();

    release({ status: 200, body: rowsOf([], { queue: true }) });

    expect(await screen.findByText('Дел нет', { exact: false })).toBeInTheDocument();
  });

  it('counts the cases above the list, by kind', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [caseRow(), stuckRow()]);

    renderAt('/');

    const counts = await screen.findByLabelText('Дела по видам');
    expect(counts).toHaveTextContent('Клиент ждёт: 1');
    expect(counts).toHaveTextContent('Передан менеджеру: 0');
    expect(counts).toHaveTextContent('Застряли: 1');
    expect(counts).toHaveTextContent('Оплата брони: 0');
  });

  it('shows the first 50 cases and adds 50 on «Показать ещё»', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const base = rowsOf([caseRow()], { queue: true });
    api.on('GET', '/crm/rows', {
      status: 200,
      body: { ...base, queue: { total: 240, counts: base.queue?.counts } },
    });
    const { user } = renderAt('/');

    expect(await screen.findByText('Показано 1 из 240')).toBeInTheDocument();
    expect(lastRows(api).get('limit')).toBe('50');
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    await waitFor(() => expect(lastRows(api).get('limit')).toBe('100'));
  });

  it('asks the server for the cases of the kind chosen: they may lie past the first 50', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const base = rowsOf([caseRow()], { queue: true });
    api.on('GET', '/crm/rows', {
      status: 200,
      body: {
        ...base,
        queue: { total: 240, counts: { ...base.queue?.counts, deal_stuck: 7 } },
      },
    });
    const { user } = renderAt('/');
    expect(await screen.findByText('Показано 1 из 240')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Застряли: 7' }));

    // Changed: the old screen asked for limit=200 and cut the kind itself; the server now takes the
    // kind first and the limit after it, so the request names the kind and the total is the kind's.
    await waitFor(() => expect(lastRows(api).get('kind')).toBe('deal_stuck'));
    expect(await screen.findByText('Показано 1 из 7')).toBeInTheDocument();
  });

  it('chooses the cases of one kind by its counter, in the address', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const all = [caseRow({ customer: customer({ name: 'Айгуль' }) }), stuckRow()];
    api.on('GET', '/crm/rows', (_init, url) => {
      const kind = url.searchParams.get('kind');
      return {
        status: 200,
        body: {
          ...rowsOf(kind === null ? all : all.filter((row) => row.action?.kind === kind)),
          queue: rowsOf(all, { queue: true }).queue,
        },
      };
    });
    const { user } = renderAt('/');
    const list = await table();
    // The header and two cases.
    expect(within(list).getAllByRole('row')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Застряли: 1' }));

    expect(addressNow().get('kind')).toBe('deal_stuck');
    await waitFor(() => expect(within(list).getAllByRole('row')).toHaveLength(2));
    expect(within(list).getByText('Бакыт')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Все: 2' }));
    expect(addressNow().get('kind')).toBeNull();
  });

  it('opens the card of the customer beside the list, and closes it', async () => {
    const api = signedIn(STAFF);
    withCard(api, { rows: [caseRow()] });
    const { user } = renderAt('/');

    await user.click(within(await table()).getByText('Айгуль'));

    const panel = await screen.findByRole('dialog');
    expect(addressNow().get('customer')).toBe(conversation().customer.id);
    await within(panel).findByText('Чат', { exact: false });
    expect(await table()).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Закрыть карточку' }));

    await waitFor(() => expect(addressNow().get('customer')).toBeNull());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the card by the address, an old one of a deal too', async () => {
    const api = signedIn(STAFF);
    withCard(api, { deal: dealCard(), rows: [] });

    renderAt(`/?deal=${DEAL}`);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    // Changed: the deal of the address is read, and the address becomes the card of its customer.
    await waitFor(() => expect(addressNow().get('customer')).toBe(conversation().customer.id));
    expect(addressNow().get('deal')).toBeNull();
  });

  it('shows a case without a deal with no stage, and the way to its conversation', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [
      crmRow(null, { conversationId: conversation().id, channel: 'whatsapp', action: action() }),
    ]);

    renderAt('/');

    const row = within(await table()).getByRole('row', { name: /Айгуль/ });
    // Changed: «Сделки ещё нет» is «Без стадии» (stage 10, part 103: «Стадия», as «Сделки»); a click
    // opens the card (its chat), the link of the channel leads to the conversation.
    expect(row).toHaveTextContent('Без стадии');
    expect(within(row).getByRole('link', { name: 'WhatsApp', hidden: true })).toHaveAttribute(
      'href',
      `/conversations/${conversation().id}`,
    );
  });

  it("asks for a manager's own and nobody's first, and for everybody by the switch", async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const { user } = renderAt('/');

    await table();
    expect(new URLSearchParams(rowsCalls(api)[0]?.search).get('scope')).toBe('mine_or_none');
    expect(addressNow().has('scope')).toBe(false);

    await user.click(screen.getByRole('radio', { name: 'Все' }));

    await waitFor(() => expect(lastRows(api).get('scope')).toBe('all'));
    expect(addressNow().get('scope')).toBe('all');
  });

  it('keeps the scope of the address, and the card when the scope changes', async () => {
    const api = signedIn(STAFF);
    withCard(api, { deal: dealCard() });
    const { user } = renderAt(`/?scope=all&deal=${DEAL}`);

    await screen.findByRole('dialog');
    expect(new URLSearchParams(rowsCalls(api)[0]?.search).get('scope')).toBe('all');

    await user.click(screen.getByRole('radio', { name: 'Мои и ничьи', hidden: true }));

    await waitFor(() => expect(addressNow().has('scope')).toBe(false));
    expect(addressNow().get('customer')).toBe(conversation().customer.id);
  });

  it('says what went wrong and reads again', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    let fail = true;
    api.on('GET', '/crm/rows', () =>
      fail
        ? {
            status: 500,
            body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'broken' },
          }
        : { status: 200, body: rowsOf([], { queue: true }) },
    );
    const { user } = renderAt('/');

    await screen.findByRole('alert');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Дел нет', { exact: false })).toBeInTheDocument();
  });
});
