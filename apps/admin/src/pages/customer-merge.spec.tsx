import {
  CUSTOMER_MERGE_WORD,
  CustomerMergeErrorCode,
  type CustomerMergePreview,
} from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, customer, signedIn, STAFF } from '../test/conversations.js';
import { MANAGER } from '../test/render-app.js';
import { cardRoute, withCard } from '../test/crm.js';
import {
  CUSTOMER,
  customerCard,
  customerCalls,
  customerDeal,
  customerRoute,
} from '../test/customers.js';
import { addressNow, DEAL, dealCard, renderAt } from '../test/deals.js';

const OTHER_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f99';
const OTHER_PERSON = customer({ id: OTHER_ID, name: 'Aigul IG', phone: null });
/** The card of the customer over the list (task 11: the page `/customers/:id` is the card). */
const page = cardRoute();
const OPEN_BUTTON = 'Объединить с другим клиентом';

const party = (overrides: Partial<CustomerMergePreview['survivor']> = {}) => ({
  customer: customer(),
  channels: ['whatsapp' as const],
  conversations: 1,
  leads: 1,
  deals: 1,
  notes: 0,
  tags: 0,
  ...overrides,
});

const previewOf = (overrides: Partial<CustomerMergePreview> = {}): CustomerMergePreview => ({
  survivor: party(),
  other: party({
    customer: OTHER_PERSON,
    channels: ['instagram'],
    conversations: 1,
    leads: 2,
    deals: 1,
    notes: 3,
    tags: 2,
  }),
  refusal: null,
  tagsAfter: 2,
  openDeals: {
    keptId: DEAL,
    keptStage: 'booked',
    closedId: OTHER_ID,
    closedStage: 'lead',
  },
  ...overrides,
});

function withMerge(api: ReturnType<typeof signedIn>, preview = previewOf()): void {
  withCard(api);
  api.on('GET', `${customerRoute}/merge-candidates`, {
    status: 200,
    body: { items: [{ customer: OTHER_PERSON, channels: ['instagram'] }] },
  });
  api.on('GET', `${customerRoute}/merge-preview`, { status: 200, body: preview });
}

/** Opens the window and chooses the other customer. */
async function chooseOther(user: ReturnType<typeof renderAt>['user']) {
  await user.click((await screen.findAllByRole('button', { name: 'Ещё действия' }))[0]!);
  await user.click(screen.getByRole('menuitem', { name: OPEN_BUTTON }));
  const dialog = await screen.findByRole('dialog', { name: 'Объединить клиентов' });
  await user.type(within(dialog).getByRole('textbox', { name: 'Найти клиента' }), 'Aigul');
  await user.click(await within(dialog).findByRole('button', { name: /Aigul IG/ }));
  return dialog;
}

/** The button and the window of a merge (stage 8, part 9; the spec of the CRM, section 11.3). */
describe('the merge of two customers', () => {
  beforeAll(() => import('./crm-page.js'));

  it('says what will happen, and which record goes, before anything is done', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(await within(dialog).findByText('Эта запись останется')).toBeInTheDocument();
    expect(within(dialog).getByText('Эта запись будет удалена')).toBeInTheDocument();
    expect(within(dialog).getByText('Aigul IG')).toBeInTheDocument();
    expect(within(dialog).getByText(/Объединение нельзя отменить/)).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Перейдёт: диалогов — 1, заявок — 2, сделок — 1, заметок — 3, меток — 2.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Останется сделка на стадии «Бронь»/)).toBeInTheDocument();
    expect(
      api.calls().some((call) => call.route.includes('/merge') && call.route.startsWith('POST')),
    ).toBe(false);
  });

  it('warns that the mark «Не клиент» goes when only one of the two has it (stage 10, part 106)', async () => {
    const api = signedIn(MANAGER);
    withMerge(api, previewOf({ notCustomerDropped: true }));
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(
      await within(dialog).findByText(
        'Отметка «Не клиент» будет снята: она есть только у одной из записей, а объединённая запись — клиент.',
      ),
    ).toBeInTheDocument();
  });

  it('warns that the term of payment of a booked deal that closes may not move', async () => {
    const api = signedIn(MANAGER);
    withMerge(
      api,
      previewOf({
        openDeals: { keptId: DEAL, keptStage: 'paid', closedId: OTHER_ID, closedStage: 'booked' },
      }),
    );
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(
      await within(dialog).findByText(
        'Закрываемая сделка уже на стадии «Бронь»: её срок оплаты и напоминание о нём не перейдут, если оставшаяся сделка не на «Брони».',
      ),
    ).toBeInTheDocument();
  });

  it('says nothing of a term of payment when the deal that closes is not booked yet', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(await within(dialog).findByText(/Останется сделка/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/срок оплаты/)).not.toBeInTheDocument();
  });

  it('merges only once the word is typed, and says it is done', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    api.on('POST', `${customerRoute}/merge`, {
      status: 200,
      body: { customerId: CUSTOMER, alreadyMerged: false },
    });
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);
    const submit = await within(dialog).findByRole('button', { name: 'Объединить' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /Напишите/ }), CUSTOMER_MERGE_WORD);
    await user.click(submit);

    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `POST /api${customerRoute}/merge`)?.body,
      ).toEqual({
        otherId: OTHER_ID,
        confirm: CUSTOMER_MERGE_WORD,
      }),
    );
    expect(await screen.findByText('Записи объединены.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Объединить клиентов' })).not.toBeInTheDocument(),
    );
  });

  it('says why two customers cannot be merged, and gives no way to do it', async () => {
    const api = signedIn(MANAGER);
    withMerge(api, previewOf({ refusal: 'channel', openDeals: null }));
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);

    expect(
      await within(dialog).findByText(/у обоих клиентов есть один и тот же канал/),
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: /Напишите/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Объединить' })).not.toBeInTheDocument();
  });

  it('shows the refusal of the server when things changed in between', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    api.on('POST', `${customerRoute}/merge`, {
      status: 409,
      body: { statusCode: 409, code: CustomerMergeErrorCode.tags, message: 'No' },
    });
    const { user } = renderAt(page);

    const dialog = await chooseOther(user);
    await user.type(within(dialog).getByRole('textbox', { name: /Напишите/ }), CUSTOMER_MERGE_WORD);
    await user.click(await within(dialog).findByRole('button', { name: 'Объединить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/больше 20 меток/);
  });

  it('asks for at least two letters before searching', async () => {
    const api = signedIn(MANAGER);
    withMerge(api);
    const { user } = renderAt(page);
    await user.click((await screen.findAllByRole('button', { name: 'Ещё действия' }))[0]!);
    await user.click(screen.getByRole('menuitem', { name: OPEN_BUTTON }));
    const dialog = await screen.findByRole('dialog', { name: 'Объединить клиентов' });

    await user.type(within(dialog).getByRole('textbox', { name: 'Найти клиента' }), 'A');

    expect(api.calls().filter((call) => call.route.endsWith('/merge-candidates'))).toEqual([]);
  });

  it('gives a manager no button: merging is an administrator’s', async () => {
    const api = signedIn(STAFF);
    withMerge(api);
    const { user } = renderAt(page);

    const panel = await screen.findByRole('dialog', { name: 'Клиент' });
    expect(await within(panel).findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    // The merge is the only item of the menu «⋯» of the card: no menu in its head at all (the menu of
    // the conversation below it is another one).
    await within(panel).findByText('Здравствуйте');
    for (const menu of within(panel).queryAllByRole('button', { name: 'Ещё действия' })) {
      await user.click(menu);
      expect(screen.queryByRole('menuitem', { name: OPEN_BUTTON })).not.toBeInTheDocument();
      await user.keyboard('{Escape}');
    }
  });

  it('gives an erased customer no button', async () => {
    const api = signedIn(MANAGER);
    withCard(api, {
      card: customerCard({ customer: customer({ erasedAt: AT, name: null, phone: null }) }),
    });
    renderAt(page);

    expect(
      await screen.findByText('Данные клиента удалены. Остался учёт сделок.'),
    ).toBeInTheDocument();
    // The merge is the only item of the menu «⋯»: no menu at all.
    expect(screen.queryByRole('button', { name: 'Ещё действия' })).not.toBeInTheDocument();
  });

  it('goes on to the record that stayed from the address of the one that went', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    api.on('GET', `/customers/${OTHER_ID}`, { status: 200, body: customerCard() });
    renderAt(`/?tab=open&customer=${OTHER_ID}`);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    await waitFor(() => expect(customerCalls(api).length).toBeGreaterThan(0));
    // The address of the card goes on to the record that stayed.
    await waitFor(() => expect(addressNow().get('customer')).toBe(CUSTOMER));
  });

  it('offers no way back for a deal closed by a merge', async () => {
    const api = signedIn(STAFF);
    const merged = dealCard({
      stage: 'lost',
      lostReason: 'merged',
      lostFromStage: 'lead',
      closedAt: AT,
    });
    withCard(api, {
      deal: merged,
      card: customerCard({
        deals: [customerDeal({ id: DEAL, stage: 'lost', lostReason: 'merged', closedAt: AT })],
      }),
    });
    renderAt(cardRoute());

    const panel = await screen.findByRole('dialog', { name: 'Клиент' });
    expect(await within(panel).findByText('Объединена с другой')).toBeInTheDocument();
    expect(
      within(panel).queryByRole('button', { name: 'Вернуть в работу' }),
    ).not.toBeInTheDocument();
  });
});
