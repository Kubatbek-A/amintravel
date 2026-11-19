import { CUSTOMER_TAGS_MAX, CustomerErrorCode, formatPhoneNumber } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  conversation,
  customer,
  ID,
  message,
  signedIn,
  STAFF,
  withConversation,
} from '../test/conversations.js';
import {
  CUSTOMER,
  customerCalls,
  customerCard,
  customerDeal,
  customerRoute,
  withCustomer,
} from '../test/customers.js';
import { DEAL, dealCard, NOTE, pathNow, renderAt, withDrawer } from '../test/deals.js';
import { withToday } from '../test/today.js';

const page = `/customers/${CUSTOMER}`;
/** The field of the tags: its label also names the list of them. */
const tagsInput = () => screen.findByLabelText('Метки', { selector: 'input' });
const AT = '2026-10-10T08:00:00.000Z';
const NOTE_VIEW = {
  id: NOTE,
  dealId: null,
  manager: { id: STAFF.id, name: 'Анна' },
  text: 'Перезвонить завтра',
  createdAt: AT,
};

/** The card of a customer (stage 8, part 8; the spec of the CRM, section 8.6). */
describe('the card of a customer', () => {
  beforeAll(() => import('./customer-page.js'));

  it('shows the name, the number, the source, the tags, the notes, the conversations and the deals', async () => {
    const api = signedIn(STAFF);
    withCustomer(
      api,
      customerCard({
        source: 'ad',
        sourceNote: 'Реклама весной',
        tags: ['vip', 'бали'],
        notes: [NOTE_VIEW],
      }),
    );
    const { user } = renderAt(page);

    expect(await screen.findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    expect(screen.getByText(formatPhoneNumber('996555123456'))).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Источник' })).toHaveValue('ad');
    expect(screen.getByRole('textbox', { name: 'Уточнение' })).toHaveValue('Реклама весной');
    expect(screen.getByText('vip')).toBeInTheDocument();
    // The conversations, the deals and the notes are tabs; the conversations open first.
    expect(screen.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
      'href',
      `/conversations/${ID}`,
    );
    await user.click(screen.getByRole('tab', { name: /^Сделки/ }));
    expect(screen.getByRole('link', { name: 'Турция' })).toHaveAttribute(
      'href',
      `${page}?ctab=deals&deal=${DEAL}`,
    );
    expect(screen.getByText('1 000 USD')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /^Заметки/ }));
    expect(screen.getByText('Перезвонить завтра')).toBeInTheDocument();
  });

  it('lets a manager mark that the AI does not answer the customer, and clear it (stage 10, part 20)', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, { status: 200, body: customerCard({ aiOff: true }) });
    const { user } = renderAt(page);

    // Mantine's label holds the hint too: the name begins with the label.
    const toggle = await screen.findByRole('switch', { name: /^AI не отвечает этому клиенту/ });
    expect(toggle).not.toBeChecked();
    expect(
      screen.getByText(/Если снять отметку, диалоги останутся у менеджеров/),
    ).toBeInTheDocument();
    await user.click(toggle);

    await waitFor(() => expect(toggle).toBeChecked());
    expect(
      api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body,
    ).toEqual({ aiOff: true });
  });

  it('breaks a long name instead of widening the page', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    renderAt(`/customers/${CUSTOMER}`);
    const heading = await screen.findByRole('heading', { name: 'Айгуль' });
    expect(heading.style.overflowWrap).toBe('anywhere');
  });

  it('breaks a long WhatsApp name and a long destination too', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ customer: customer({ whatsappName: 'Длинноеимя' }) }));
    renderAt(`${page}?ctab=deals`);

    const link = await screen.findByRole('link', { name: 'Турция' });
    expect(link.style.overflowWrap).toBe('anywhere');
    expect(screen.getByText(/Длинноеимя/).style.overflowWrap).toBe('anywhere');
  });

  it('saves only what changed and shows the answer', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ source: 'ad', tags: ['vip'] }),
    });
    const { user } = renderAt(page);

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Источник' }), 'Реклама');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        {
          source: 'ad',
        },
      ),
    );
    expect(await screen.findByText('vip')).toBeInTheDocument();
  });

  it('adds a tag in lower case and sends the whole list', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ tags: ['vip'] }));
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ tags: ['vip', 'море'] }),
    });
    const { user } = renderAt(page);

    await user.type(await tagsInput(), 'МОРЕ{Enter}');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        {
          tags: ['vip', 'море'],
        },
      ),
    );
  });

  it('stops at the limit of tags', async () => {
    const api = signedIn(STAFF);
    const tags = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, i) => `tag-${i}`);
    withCustomer(api, customerCard({ tags }));
    const { user } = renderAt(page);

    await user.type(await tagsInput(), 'лишняя{Enter}');

    expect(screen.queryByText('лишняя')).not.toBeInTheDocument();
  });

  it('says so when a colleague took the tags over the limit, and does not save', async () => {
    const api = signedIn(STAFF);
    const tags = Array.from({ length: CUSTOMER_TAGS_MAX + 1 }, (_, i) => `tag-${i}`);
    withCustomer(api, customerCard({ tags }));
    const { user } = renderAt(page);

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Источник' }), 'Реклама');

    expect(
      screen.getByText('Меток больше 20: коллега добавил свои. Уберите лишние, чтобы сохранить.'),
    ).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Сохранить' });
    expect(save).toBeDisabled();
    await user.click(save);
    expect(api.calls().filter((call) => call.route === `PATCH /api${customerRoute}`)).toEqual([]);
  });

  it('asks for the suggestions of tags only while typing', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('GET', '/crm/tags', { status: 200, body: { tags: ['виза'] } });
    const { user } = renderAt(page);

    const input = await tagsInput();
    expect(api.calls().filter((call) => call.route === 'GET /api/crm/tags')).toHaveLength(0);

    await user.type(input, 'ВИ');

    await waitFor(() => {
      const asked = api.calls().filter((call) => call.route === 'GET /api/crm/tags');
      expect(asked.at(-1)?.search).toBe('?prefix=%D0%B2%D0%B8');
    });
    expect(await screen.findByRole('option', { name: 'виза' })).toBeInTheDocument();
  });

  it('adds a note and deletes it', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ notes: [NOTE_VIEW] }));
    api.on('POST', `${customerRoute}/notes`, { status: 201, body: NOTE_VIEW });
    api.on('DELETE', `/notes/${NOTE}`, { status: 204 });
    const { user } = renderAt(`${page}?ctab=notes`);

    await user.type(await screen.findByRole('textbox', { name: 'Новая заметка' }), 'Текст');
    await user.click(screen.getByRole('button', { name: 'Добавить заметку' }));
    await waitFor(() =>
      expect(
        api.calls().find((call) => call.route === `POST /api${customerRoute}/notes`)?.body,
      ).toEqual({ text: 'Текст' }),
    );

    await user.click(screen.getByRole('button', { name: 'Удалить заметку' }));
    await waitFor(() =>
      expect(api.calls().some((call) => call.route === `DELETE /api/notes/${NOTE}`)).toBe(true),
    );
  });

  it('opens the deal beside the page', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    withDrawer(api, dealCard());
    const { user } = renderAt(`${page}?ctab=deals`);

    await user.click(await screen.findByRole('link', { name: 'Турция' }));

    expect(await screen.findByRole('dialog', { name: 'Сделка' })).toBeInTheDocument();
  });

  it('goes back where the manager came from, not to a deal opened and closed on the page', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    withDrawer(api, dealCard());
    withToday(api, []);
    // The browser's history says this tab has a page before the card (its `idx`).
    window.history.replaceState({ idx: 1 }, '');
    try {
      const { user } = renderAt(`${page}?ctab=deals`, ['/']);

      await user.click(await screen.findByRole('link', { name: 'Турция' }));
      const card = await screen.findByRole('dialog', { name: 'Сделка' });
      await user.click(within(card).getByRole('button', { name: 'Закрыть карточку' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Сделка' })).toBeNull());
      await user.click(screen.getByRole('link', { name: 'Назад' }));

      await waitFor(() => expect(pathNow()).toBe('/'));
    } finally {
      window.history.replaceState(null, '');
    }
  });

  it('shows the deals and the source of an erased customer, and nothing to change', async () => {
    const api = signedIn(STAFF);
    withCustomer(
      api,
      customerCard({
        customer: customer({ name: null, phone: null, erasedAt: AT }),
        source: 'ad',
        deals: [customerDeal({ stage: 'lost', lostReason: 'customer_erased', closedAt: AT })],
      }),
    );
    renderAt(page);

    expect(await screen.findByRole('heading', { name: 'Удалённый клиент' })).toBeInTheDocument();
    expect(screen.getByText('Данные клиента удалены. Остался учёт сделок.')).toBeInTheDocument();
    expect(screen.getByText('Источник: Реклама')).toBeInTheDocument();
    expect(screen.queryByLabelText('Метки', { selector: 'input' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Новая заметка' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Изменить имя' })).not.toBeInTheDocument();
  });

  it('reads the card again after the name is changed', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PUT', `${customerRoute}/name`, { status: 200, body: { manualName: 'Гуля' } });
    const { user } = renderAt(page);
    await user.click(await screen.findByRole('button', { name: 'Изменить имя' }));
    const reads = customerCalls(api).length;

    await user.type(screen.getByRole('textbox', { name: 'Имя клиента' }), 'Гуля');
    // The name's form comes first on the page, before the one of the source.
    await user.click(screen.getAllByRole('button', { name: 'Сохранить' })[0]!);

    await waitFor(() => expect(customerCalls(api).length).toBeGreaterThan(reads));
  });

  it('says so when there is no such customer, and offers to try again otherwise', async () => {
    const api = signedIn(STAFF);
    api.on('GET', customerRoute, {
      status: 404,
      body: { statusCode: 404, code: CustomerErrorCode.notFound, message: 'x' },
    });
    renderAt(page);
    expect(await screen.findByText('Такого клиента нет.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});

describe('the way to the card of a customer', () => {
  beforeAll(async () => {
    await import('./deals-page.js');
    await import('./conversation-page.js');
  });

  it('leads there from the card of a deal', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await screen.findByRole('dialog', { name: 'Сделка' });
    expect(await within(panel).findByRole('link', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER}`,
    );
  });

  it('breaks a long name in the card of a deal', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await screen.findByRole('dialog', { name: 'Сделка' });
    const heading = await within(panel).findByRole('heading', { name: 'Айгуль' });
    expect(heading.style.overflowWrap).toBe('anywhere');
  });

  it('does not lead there for an erased customer', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard({ customer: customer({ name: null, phone: null, erasedAt: AT }) }));
    renderAt(`/deals?assignee=all&deal=${DEAL}`);

    const panel = await screen.findByRole('dialog', { name: 'Сделка' });
    await within(panel).findByRole('heading', { name: 'Удалённый клиент' });
    expect(within(panel).queryByRole('link', { name: 'Карточка клиента' })).not.toBeInTheDocument();
  });

  it('leads there from the page of a conversation', async () => {
    const api = signedIn(STAFF);
    withConversation(api, conversation(), [message()]);
    const { user } = renderAt(`/conversations/${ID}`);

    // The name in the header is the link, and so is an item of the menu «⋯».
    expect(await screen.findByRole('link', { name: 'Айгуль' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER}`,
    );
    await user.click(screen.getByRole('button', { name: 'Ещё действия' }));
    expect(screen.getByRole('menuitem', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/customers/${CUSTOMER}`,
    );
  });
});
