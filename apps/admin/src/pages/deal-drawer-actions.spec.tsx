import type { DealCard } from '@amin/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  AT,
  calls,
  conversation,
  customer,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import {
  BAKYT,
  DEAL,
  dealCard,
  dealLead,
  LEAD,
  listCalls,
  renderAt,
  withDrawer,
} from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

const PATCH = `PATCH /api/deals/${DEAL}`;
const LOSE = `POST /api/deals/${DEAL}/lose`;
const REOPEN = `POST /api/deals/${DEAL}/reopen`;
const stageOf = (panel: HTMLElement) => within(panel).findByRole('combobox', { name: 'Стадия' });

async function opened(
  card: DealCard = dealCard(),
  prepare?: (api: FetchMock) => void,
  tab?: 'details',
) {
  const api = signedIn(STAFF);
  withDrawer(api, card);
  api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
  api.on('PATCH', `/deals/${DEAL}`, { status: 200, body: card });
  prepare?.(api);
  const view = renderAt(`/deals?deal=${DEAL}${tab === undefined ? '' : `&tab=${tab}`}`);
  const panel = await screen.findByRole('dialog', { name: 'Сделка' });
  return { api, panel, user: view.user };
}

const paid = () =>
  dealCard({ stage: 'paid', mainLeadId: LEAD, leads: [dealLead({ status: 'paid' })] });

/** The dimmed background of the window on top: a click on it is a click beside the window. */
const clickBeside = () => {
  const overlay = [...document.querySelectorAll('.mantine-Modal-overlay')].at(-1);
  if (overlay === undefined) throw new Error('no window is open');
  fireEvent.click(overlay);
};

/** A WebSocket the test drives, for what a colleague changes meanwhile. */
class FakeSocket {
  static last: FakeSocket | undefined;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.last = this;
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

/** What a manager changes in the card of a deal (stage 8, part 6). */
describe('the card of a deal, changing it', () => {
  beforeAll(() => import('./deals-page.js'));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets a stage at once, and does not read the list again', async () => {
    const { api, panel, user } = await opened();
    const lists = listCalls(api).length;

    await user.selectOptions(await stageOf(panel), 'offers_shown');

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'offers_shown' });
    expect(listCalls(api)).toHaveLength(lists);
  });

  it('asks the date payment is due for «Бронь»', async () => {
    const { api, panel, user } = await opened();

    await user.selectOptions(await stageOf(panel), 'booked');

    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Бронь»' });
    const confirm = within(dialog).getByRole('button', { name: 'Подтвердить' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Срок оплаты/), {
      target: { value: '2026-11-20' },
    });
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'booked', paymentDueOn: '2026-11-20' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Стадия «Бронь»' })).not.toBeInTheDocument(),
    );
  });

  it.each([
    { stage: 'lead', name: 'Заявка', status: 'В работе' },
    { stage: 'booked', name: 'Бронь', status: 'Забронирована' },
  ])('warns what happens to a paid lead on «$name»', async ({ stage, name, status }) => {
    const { api, panel, user } = await opened(paid());

    await user.selectOptions(await stageOf(panel), stage);

    const dialog = await screen.findByRole('dialog', { name: `Стадия «${name}»` });
    expect(within(dialog).getByText(new RegExp(`статус станет «${status}»`))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(calls(api, PATCH)).toHaveLength(0);
  });

  it('sends the stage over a paid lead once it is confirmed', async () => {
    const { api, panel, user } = await opened(paid());

    await user.selectOptions(await stageOf(panel), 'lead');
    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Заявка»' });
    await user.click(within(dialog).getByRole('button', { name: 'Подтвердить' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'lead' });
  });

  it('asks nothing for a stage that leaves a paid lead as it is', async () => {
    const { api, panel, user } = await opened(paid());
    await user.selectOptions(await stageOf(panel), 'in_trip');
    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: /^Стадия/ })).not.toBeInTheDocument();
  });

  it('asks before a stage marks a booked lead as paid', async () => {
    const booked = dealCard({
      stage: 'booked',
      mainLeadId: LEAD,
      leads: [dealLead({ status: 'booked' })],
    });
    const { api, panel, user } = await opened(booked);

    await user.selectOptions(await stageOf(panel), 'paid');

    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Оплата»' });
    expect(within(dialog).getByText(/будет отмечена как оплаченная/)).toBeInTheDocument();
    expect(calls(api, PATCH)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Подтвердить' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ stage: 'paid' });
  });

  it('says the deal closes when «Вернулся» marks the lead as paid', async () => {
    const booked = dealCard({
      stage: 'booked',
      mainLeadId: LEAD,
      leads: [dealLead({ status: 'booked' })],
    });
    const { panel, user } = await opened(booked);

    await user.selectOptions(await stageOf(panel), 'returned');

    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Вернулся»' });
    expect(within(dialog).getByText(/Сделка закроется/)).toBeInTheDocument();
  });

  it('keeps the date being typed after a click beside its window', async () => {
    const { panel, user } = await opened();
    await user.selectOptions(await stageOf(panel), 'booked');
    const dialog = await screen.findByRole('dialog', { name: 'Стадия «Бронь»' });

    clickBeside();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(dialog).toBeInTheDocument();
  });

  it('keeps the reason being typed after a click beside its window', async () => {
    const { panel, user } = await opened();
    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });

    clickBeside();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(dialog).toBeInTheDocument();
  });

  it('warns when going back to a stage marks the lead as paid', async () => {
    const back = dealCard({
      stage: 'returned',
      closedAt: AT,
      mainLeadId: LEAD,
      leads: [dealLead({ status: 'in_progress' })],
    });
    const { panel, user } = await opened(back);
    await user.click(await within(panel).findByRole('button', { name: 'Вернуть в работу' }));
    const dialog = await screen.findByRole('dialog', { name: 'Вернуть сделку в работу' });

    expect(within(dialog).getByText(/будет отмечена как оплаченная/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'На стадию' }), 'lead');
    expect(within(dialog).queryByText(/будет отмечена как оплаченная/)).not.toBeInTheDocument();
  });

  it('keeps the choice of a stage to return to after a click beside its window', async () => {
    const lost = dealCard({ stage: 'lost', lostReason: 'silent', closedAt: AT });
    const { panel, user } = await opened(lost);
    await user.click(await within(panel).findByRole('button', { name: 'Вернуть в работу' }));
    const dialog = await screen.findByRole('dialog', { name: 'Вернуть сделку в работу' });

    clickBeside();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(dialog).toBeInTheDocument();
  });

  it('closes a deal only with a reason, and «Другое» only with a comment', async () => {
    const { api, panel, user } = await opened(dealCard(), (mock) => {
      mock.on('POST', `/deals/${DEAL}/lose`, {
        status: 200,
        body: dealCard({ stage: 'lost', lostReason: 'other', closedAt: AT }),
      });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });
    const submit = within(dialog).getByRole('button', { name: 'Закрыть как проигранную' });
    expect(submit).toBeDisabled();

    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'other');
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /Комментарий/ }), 'Передумал');
    await user.click(submit);

    await waitFor(() => expect(calls(api, LOSE)).toHaveLength(1));
    expect(calls(api, LOSE)[0]?.body).toEqual({ reason: 'other', comment: 'Передумал' });
  });

  it('needs the tick for a deal with money on it', async () => {
    const { api, panel, user } = await opened(paid(), (mock) => {
      mock.on('POST', `/deals/${DEAL}/lose`, {
        status: 200,
        body: dealCard({ stage: 'lost', lostReason: 'silent', closedAt: AT }),
      });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'silent');
    const submit = within(dialog).getByRole('button', { name: 'Закрыть как проигранную' });
    expect(submit).toBeDisabled();
    await user.click(within(dialog).getByRole('checkbox', { name: /В сделке есть оплата/ }));
    await user.click(submit);

    await waitFor(() => expect(calls(api, LOSE)).toHaveLength(1));
    expect(calls(api, LOSE)[0]?.body).toEqual({ reason: 'silent', confirmPaid: true });
  });

  it('asks for the tick when the server finds money the card did not know of', async () => {
    const { api, panel, user } = await opened(dealCard(), (mock) => {
      mock.on('POST', `/deals/${DEAL}/lose`, {
        status: 409,
        body: { statusCode: 409, code: 'DEAL_PAID_CONFIRM_REQUIRED', message: 'money' },
      });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Причина' }), 'silent');
    await user.click(within(dialog).getByRole('button', { name: 'Закрыть как проигранную' }));

    expect(
      await within(dialog).findByRole('checkbox', { name: /В сделке есть оплата/ }),
    ).toBeInTheDocument();
    expect(calls(api, LOSE)[0]?.body).toEqual({ reason: 'silent' });
  });

  it('returns a closed deal to work on the stage it left', async () => {
    const lost = dealCard({
      stage: 'lost',
      lostReason: 'silent',
      lostFromStage: 'lead',
      closedAt: AT,
    });
    const { api, panel, user } = await opened(lost, (mock) => {
      mock.on('POST', `/deals/${DEAL}/reopen`, { status: 200, body: dealCard() });
    });

    await user.click(await within(panel).findByRole('button', { name: 'Вернуть в работу' }));
    const dialog = await screen.findByRole('dialog', { name: 'Вернуть сделку в работу' });
    expect(within(dialog).getByRole('combobox', { name: 'На стадию' })).toHaveValue('lead');
    await user.click(within(dialog).getByRole('button', { name: 'Вернуть' }));

    await waitFor(() => expect(calls(api, REOPEN)).toHaveLength(1));
    expect(calls(api, REOPEN)[0]?.body).toEqual({ stage: 'lead' });
  });

  it('says a refusal in words', async () => {
    const { panel, user } = await opened(dealCard(), (mock) => {
      mock.on('PATCH', `/deals/${DEAL}`, {
        status: 409,
        body: { statusCode: 409, code: 'DEAL_CLOSED', message: 'closed' },
      });
    });

    await user.selectOptions(await stageOf(panel), 'discovery');

    expect(await within(panel).findByText(/стадию меняет только/)).toBeInTheDocument();
  });

  it('gives the deal to a manager of the list', async () => {
    const { api, panel, user } = await opened();
    const assignee = await within(panel).findByRole('combobox', { name: 'Ответственный' });
    await within(assignee).findByRole('option', { name: BAKYT.name });

    await user.selectOptions(assignee, BAKYT.id);

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ assignedManagerId: BAKYT.id });
  });

  it('warns when the conversation holds the manager being taken off', async () => {
    const held = dealCard({ assignedManager: { id: BAKYT.id, name: BAKYT.name } });
    const { api, panel, user } = await opened(held, (mock) => {
      withConversation(
        mock,
        conversation({ assignedManager: { id: BAKYT.id, name: BAKYT.name } }),
        [message()],
      );
    });
    await within(panel).findByText('Здравствуйте');

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Ответственный' }), '');

    const dialog = await screen.findByRole('dialog', { name: 'Снять ответственного?' });
    expect(within(dialog).getByText(/за менеджером Бакыт/)).toBeInTheDocument();
    expect(calls(api, PATCH)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Снять' }));

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ assignedManagerId: null });
  });

  it('says a refusal inside the window of taking a manager off', async () => {
    const held = dealCard({ assignedManager: { id: BAKYT.id, name: BAKYT.name } });
    const { panel, user } = await opened(held, (mock) => {
      withConversation(
        mock,
        conversation({ assignedManager: { id: BAKYT.id, name: BAKYT.name } }),
        [message()],
      );
      mock.on('PATCH', `/deals/${DEAL}`, {
        status: 409,
        body: { statusCode: 409, code: 'DEAL_CLOSED', message: 'closed' },
      });
    });
    await within(panel).findByText('Здравствуйте');
    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Ответственный' }), '');
    const dialog = await screen.findByRole('dialog', { name: 'Снять ответственного?' });

    await user.click(within(dialog).getByRole('button', { name: 'Снять' }));

    expect(await within(dialog).findByText(/стадию меняет только/)).toBeInTheDocument();
    expect(screen.getAllByText(/стадию меняет только/)).toHaveLength(1);
  });

  it('takes a manager off at once when the conversation does not hold them', async () => {
    const held = dealCard({ assignedManager: { id: BAKYT.id, name: BAKYT.name } });
    const { api, panel, user } = await opened(held);
    await within(panel).findByText('Здравствуйте');

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Ответственный' }), '');

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: 'Снять ответственного?' })).not.toBeInTheDocument();
  });

  it('saves a field of the trip at once, in place', async () => {
    const { api, panel, user } = await opened(dealCard(), undefined, 'details');
    await user.click(await within(panel).findByRole('button', { name: 'Изменить: Куда' }));
    const field = within(panel).getByRole('textbox', { name: 'Куда' });
    await user.clear(field);
    await user.type(field, 'Египет{Enter}');

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ destination: 'Египет' });
    expect(within(panel).queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });

  it('shows what a colleague changed meanwhile in the fields of the trip', async () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { api, panel } = await opened(dealCard(), undefined, 'details');
    await within(panel).findByRole('button', { name: 'Изменить: Куда' });
    await waitFor(() => expect(FakeSocket.last).toBeDefined());
    FakeSocket.last?.open();
    api.on('GET', `/deals/${DEAL}`, {
      status: 200,
      body: dealCard({ destination: 'Египет', amount: 500 }),
    });

    FakeSocket.last?.deliver({ type: 'deal.updated', dealId: DEAL, customerId: customer().id });

    await waitFor(() =>
      expect(within(panel).getByRole('button', { name: 'Изменить: Куда' })).toHaveTextContent(
        'Египет',
      ),
    );
    expect(within(panel).getByRole('button', { name: 'Изменить: Сумма' })).toHaveTextContent('500');
    expect(calls(api, PATCH)).toHaveLength(0);
  });

  it('saves a sum with its currency, the deal’s own when none is typed', async () => {
    const { api, panel, user } = await opened(dealCard({ currency: 'EUR' }), undefined, 'details');
    await user.click(await within(panel).findByRole('button', { name: 'Изменить: Сумма' }));
    const field = within(panel).getByRole('textbox', { name: 'Сумма' });
    await user.clear(field);
    await user.type(field, '1 500,50{Enter}');

    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    expect(calls(api, PATCH)[0]?.body).toEqual({ amount: 1500.5, currency: 'EUR' });
  });

  it('saves who travels', async () => {
    const { api, panel, user } = await opened(dealCard(), undefined, 'details');
    await user.click(await within(panel).findByRole('button', { name: 'Изменить: Взрослых' }));
    await user.type(within(panel).getByRole('textbox', { name: 'Взрослых' }), '2{Enter}');
    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(1));
    await user.click(await within(panel).findByRole('button', { name: 'Изменить: Дети, возраст' }));
    await user.type(within(panel).getByRole('textbox', { name: 'Дети, возраст' }), '5, 9{Enter}');
    await waitFor(() => expect(calls(api, PATCH)).toHaveLength(2));
    expect(calls(api, PATCH).map((call) => call.body)).toEqual([
      { adults: 2 },
      { childrenAges: [5, 9] },
    ]);
  });

  it('refuses a sum that is not one under its field, before asking the server', async () => {
    const { api, panel, user } = await opened(dealCard(), undefined, 'details');
    await user.click(await within(panel).findByRole('button', { name: 'Изменить: Сумма' }));
    const field = within(panel).getByRole('textbox', { name: 'Сумма' });
    await user.clear(field);
    await user.type(field, 'много{Enter}');

    expect(await within(panel).findByText(/Сумма числом/)).toBeInTheDocument();
    expect(calls(api, PATCH)).toHaveLength(0);
  });

  it('says that a booking stage has no booking left', async () => {
    const { panel } = await opened(
      dealCard({ stage: 'booked', leads: [dealLead({ status: 'cancelled' })] }),
    );
    expect(await within(panel).findByText(/брони среди заявок нет/)).toBeInTheDocument();
  });

  it('leaves an erased customer’s deal to close without a comment, and nothing else', async () => {
    const erased = customer({ name: null, phone: null, erasedAt: AT });
    const { panel, user } = await opened(dealCard({ customer: erased }), undefined, 'details');

    await user.click(await within(panel).findByRole('button', { name: 'Проиграна' }));
    const dialog = await screen.findByRole('dialog', { name: 'Сделка проиграна' });

    expect(
      within(within(dialog).getByRole('combobox', { name: 'Причина' })).queryByRole('option', {
        name: 'Другое',
      }),
    ).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: /Комментарий/ })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Изменить: Куда' })).not.toBeInTheDocument();
    expect(within(panel).getByText('Турция')).toBeInTheDocument();
  });

  it('offers no way back for an erased customer', async () => {
    const erased = customer({ name: null, phone: null, erasedAt: AT });
    const { panel } = await opened(
      dealCard({ customer: erased, stage: 'lost', lostReason: 'customer_erased', closedAt: AT }),
    );
    await within(panel).findByRole('heading', { name: 'Удалённый клиент' });
    expect(
      within(panel).queryByRole('button', { name: 'Вернуть в работу' }),
    ).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Проиграна' })).not.toBeInTheDocument();
  });
});
