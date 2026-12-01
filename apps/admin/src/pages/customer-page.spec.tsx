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
    // Under the name, and in the list of the numbers.
    expect(screen.getAllByText(formatPhoneNumber('996555123456'))).toHaveLength(2);
    expect(screen.getByRole('combobox', { name: 'Источник' })).toHaveValue('ad');
    expect(screen.getByText('Реклама весной')).toBeInTheDocument();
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
    expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual({
      aiOff: true,
    });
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

  it('saves the source at once when it is chosen, and shows the answer', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ source: 'ad', tags: ['vip'] }),
    });
    const { user } = renderAt(page);

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Источник' }), 'Реклама');

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        { source: 'ad' },
      ),
    );
    expect(await screen.findByText('vip')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });

  it('adds a tag in lower case and saves the whole list at once', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ tags: ['vip'] }));
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ tags: ['vip', 'море'] }),
    });
    const { user } = renderAt(page);

    await user.type(await tagsInput(), 'МОРЕ{Enter}');

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        { tags: ['vip', 'море'] },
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

  it('changes a field in place: Enter saves, the answer is shown (stage 10, part 46)', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, { status: 200, body: customerCard({ city: 'Бишкек' }) });
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Город' }));
    await user.type(screen.getByRole('textbox', { name: 'Город' }), 'Бишкек{Enter}');

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        { city: 'Бишкек' },
      ),
    );
    expect(await screen.findByRole('button', { name: 'Изменить: Город' })).toHaveTextContent(
      'Бишкек',
    );
  });

  it('shows what the server refused under the field and keeps it open', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, {
      status: 400,
      body: {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',
        issues: [{ path: ['email'], code: 'invalid_format', message: 'Not an e-mail' }],
      },
    });
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Почта' }));
    await user.type(screen.getByRole('textbox', { name: 'Почта' }), 'aigul@mail{Enter}');

    expect(await screen.findByText('Адрес почты вида name@mail.kg')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Почта' })).toHaveValue('aigul@mail');
  });

  it('checks an Instagram username before asking the server', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Instagram' }));
    await user.type(screen.getByRole('textbox', { name: 'Instagram' }), 'не ник{Enter}');

    expect(
      screen.getByText('Имя пользователя Instagram: латинские буквы, цифры, точка и _'),
    ).toBeInTheDocument();
    expect(api.calls().some((call) => call.route === `PATCH /api${customerRoute}`)).toBe(false);
  });

  it('adds a number, makes it the main one and takes one away, each saved at once', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, (init) => {
      const body = JSON.parse(init.body as string) as { phones: string[] };
      return { status: 200, body: customerCard({ phones: body.phones }) };
    });
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('button', { name: 'Добавить номер' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Новый номер' }),
      '+7 701 000 00 00{Enter}',
    );
    await waitFor(() =>
      expect(api.calls().at(-1)?.body).toEqual({ phones: ['996555123456', '77010000000'] }),
    );
    await user.click(await screen.findByRole('button', { name: 'Сделать основным +77010000000' }));
    await waitFor(() =>
      expect(api.calls().at(-1)?.body).toEqual({ phones: ['77010000000', '996555123456'] }),
    );
    await user.click(await screen.findByRole('button', { name: 'Убрать номер +996555123456' }));
    await waitFor(() => expect(api.calls().at(-1)?.body).toEqual({ phones: ['77010000000'] }));
  });

  it('says so when another customer has the number', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, {
      status: 409,
      body: { statusCode: 409, code: CustomerErrorCode.contactTaken, message: 'taken' },
    });
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('button', { name: 'Добавить номер' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Новый номер' }),
      '+996 700 11 22 33{Enter}',
    );

    expect(await screen.findByText(/Этот номер уже записан у другого клиента/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Найти клиента с этим номером' })).toHaveAttribute(
      'href',
      `/customers?q=${encodeURIComponent('+996 700 11 22 33')}`,
    );
  });

  it('puts the customer into the archive and brings them back', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, (init) => {
      const archived = (JSON.parse(init.body as string) as { archived: boolean }).archived;
      return { status: 200, body: customerCard({ archivedAt: archived ? AT : null }) };
    });
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('button', { name: 'В архив' }));
    expect(await screen.findByText(/Клиент в архиве с/)).toBeInTheDocument();
    expect(api.calls().at(-1)?.body).toEqual({ archived: true });
    await user.click(screen.getByRole('button', { name: 'Вернуть из архива' }));
    await waitFor(() => expect(screen.queryByText(/Клиент в архиве с/)).not.toBeInTheDocument());
    expect(api.calls().at(-1)?.body).toEqual({ archived: false });
  });

  it('shows the history: who, when, what was and what is', async () => {
    const api = signedIn(STAFF);
    withCustomer(
      api,
      customerCard({
        changes: [
          {
            id: NOTE,
            at: AT,
            manager: { id: STAFF.id, name: 'Анна' },
            field: 'phones',
            before: '996555123456',
            after: '996555123456, 77010000000',
          },
          {
            id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c02',
            at: AT,
            manager: null,
            field: 'source',
            before: null,
            after: 'call',
          },
        ],
      }),
    );
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('tab', { name: 'История · 2' }));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Телефоны')).toBeInTheDocument();
    expect(within(panel).getByText('было: +996555123456')).toBeInTheDocument();
    expect(within(panel).getByText('стало: +996555123456, +77010000000')).toBeInTheDocument();
    expect(within(panel).getByText('стало: Звонок')).toBeInTheDocument();
    expect(within(panel).getByText('было: пусто')).toBeInTheDocument();
    expect(within(panel).getByText(/^Система,/)).toBeInTheDocument();
  });

  it('says a customer came back from the archive by their own message', async () => {
    const api = signedIn(STAFF);
    withCustomer(
      api,
      customerCard({
        changes: [
          {
            id: NOTE,
            at: AT,
            manager: null,
            field: 'archived',
            before: 'true',
            after: 'false',
          },
        ],
      }),
    );
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('tab', { name: 'История · 1' }));
    expect(
      within(screen.getByRole('tabpanel')).getByText('Возвращён из архива — написал сам'),
    ).toBeInTheDocument();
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

  it('changes the text of a note in place (stage 10, part 46)', async () => {
    const api = signedIn(STAFF);
    withCustomer(api, customerCard({ notes: [NOTE_VIEW] }));
    api.on('PATCH', `/notes/${NOTE}`, {
      status: 200,
      body: { ...NOTE_VIEW, text: 'Перезвонить в пятницу' },
    });
    const { user } = renderAt(`${page}?ctab=notes`);

    await user.click(await screen.findByRole('button', { name: 'Изменить заметку' }));
    const field = screen.getByRole('textbox', { name: 'Изменить заметку' });
    await user.clear(field);
    await user.type(field, 'Перезвонить в пятницу');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api/notes/${NOTE}`)?.body).toEqual({
        text: 'Перезвонить в пятницу',
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('textbox', { name: 'Изменить заметку' })).not.toBeInTheDocument(),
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
    expect(screen.queryByRole('button', { name: 'Изменить: Имя' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'В архив' })).not.toBeInTheDocument();
  });

  it('gives the customer a name in place', async () => {
    const api = signedIn(STAFF);
    withCustomer(api);
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ customer: customer({ manualName: 'Гуля' }) }),
    });
    const { user } = renderAt(page);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Имя' }));
    await user.type(screen.getByRole('textbox', { name: 'Имя' }), 'Гуля{Enter}');

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        { name: 'Гуля' },
      ),
    );
    expect(await screen.findByRole('heading', { name: 'Гуля' })).toBeInTheDocument();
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
