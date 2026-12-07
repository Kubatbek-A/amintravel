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
import { cardRoute, withCard, withCrm } from '../test/crm.js';
import { CUSTOMER, customerCard, customerDeal, customerRoute } from '../test/customers.js';
import { DEAL, DEAL_2, dealCard, NOTE, addressNow, renderAt } from '../test/deals.js';
import type { FetchMock } from '../test/fetch-mock.js';

/** The tabs of the card are opened by the address: `/?tab=open&customer=…&card=…`. */
const page = cardRoute();
const details = cardRoute('details');
const panelOf = () => screen.findByRole('dialog', { name: 'Клиент' });
/** The field of the tags: its label also names the list of them. */
const tagsInput = async () =>
  within(await panelOf()).findByLabelText('Метки', { selector: 'input' });
const AT = '2026-10-10T08:00:00.000Z';
const NOTE_VIEW = {
  id: NOTE,
  dealId: null,
  manager: { id: STAFF.id, name: 'Анна' },
  text: 'Перезвонить завтра',
  createdAt: AT,
};
/** A deal of the customer that is over: it shows in «История», under «Прошлые обращения». */
const PAST = customerDeal({
  id: DEAL_2,
  stage: 'lost',
  lostReason: 'silent',
  closedAt: AT,
  destination: 'Длиннаястрана',
});

/** The card of the customer with the deal of the test data as its current one. */
const withCardOf = (api: FetchMock, card = customerCard()) => withCard(api, { card });

/** The card of a customer (stage 8, part 8; the spec of the CRM, section 8.6; task 11: the one card). */
describe('the card of a customer', () => {
  beforeAll(() => import('./crm-page.js'));

  it('shows the name, the number, the source, the tags, the notes, the conversations and the deals', async () => {
    const api = signedIn(STAFF);
    withCardOf(
      api,
      customerCard({
        source: 'ad',
        sourceNote: 'Реклама весной',
        tags: ['vip', 'бали'],
        notes: [NOTE_VIEW],
        deals: [customerDeal(), PAST],
      }),
    );
    const { user } = renderAt(page);

    const panel = await panelOf();
    expect(await within(panel).findByRole('heading', { name: 'Айгуль' })).toBeInTheDocument();
    // The conversations open first, in «Чат»; the page of the conversation is one press away.
    expect(within(panel).getByRole('link', { name: 'Открыть диалог' })).toHaveAttribute(
      'href',
      `/conversations/${ID}`,
    );
    // Under the name, and in the list of the numbers («Детали»).
    expect(within(panel).getAllByText(formatPhoneNumber('996555123456'))).toHaveLength(1);
    await user.click(within(panel).getByRole('tab', { name: 'Детали' }));
    expect(within(panel).getAllByText(formatPhoneNumber('996555123456'))).toHaveLength(2);
    expect(within(panel).getByRole('combobox', { name: 'Источник' })).toHaveValue('ad');
    expect(within(panel).getByText('Реклама весной')).toBeInTheDocument();
    expect(within(panel).getByText('vip')).toBeInTheDocument();
    // The deals: the current one in «Детали», the past ones in «История» (there is no tab of deals).
    expect(within(panel).getByRole('button', { name: 'Изменить: Куда' })).toHaveTextContent(
      'Турция',
    );
    await user.click(within(panel).getByRole('tab', { name: 'История' }));
    expect(within(panel).getByText('Длиннаястрана')).toBeInTheDocument();
    await user.click(within(panel).getByRole('tab', { name: 'Заметки' }));
    expect(within(panel).getByText('Перезвонить завтра')).toBeInTheDocument();
  });

  it('lets a manager mark that the AI does not answer the customer, and clear it (stage 10, part 20)', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    api.on('PATCH', customerRoute, { status: 200, body: customerCard({ aiOff: true }) });
    const { user } = renderAt(details);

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
    withCardOf(api);
    renderAt(page);
    const heading = await within(await panelOf()).findByRole('heading', { name: 'Айгуль' });
    expect(heading.style.overflowWrap).toBe('anywhere');
  });

  it('breaks a long WhatsApp name and a long destination too', async () => {
    const api = signedIn(STAFF);
    withCardOf(
      api,
      customerCard({
        customer: customer({ whatsappName: 'Длинноеимя' }),
        deals: [customerDeal(), PAST],
      }),
    );
    const { user } = renderAt(page);

    const panel = await panelOf();
    await user.click(await within(panel).findByRole('tab', { name: 'История' }));
    const destination = await within(panel).findByText('Длиннаястрана');
    expect(destination.style.overflowWrap).toBe('anywhere');
    expect(within(panel).getByText(/Длинноеимя/).style.overflowWrap).toBe('anywhere');
  });

  it('saves the source at once when it is chosen, and shows the answer', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ source: 'ad', tags: ['vip'] }),
    });
    const { user } = renderAt(details);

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
    withCardOf(api, customerCard({ tags: ['vip'] }));
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ tags: ['vip', 'море'] }),
    });
    const { user } = renderAt(details);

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
    withCardOf(api, customerCard({ tags }));
    const { user } = renderAt(details);

    await user.type(await tagsInput(), 'лишняя{Enter}');

    expect(screen.queryByText('лишняя')).not.toBeInTheDocument();
  });

  it('changes a field in place: Enter saves, the answer is shown (stage 10, part 46)', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    api.on('PATCH', customerRoute, { status: 200, body: customerCard({ city: 'Бишкек' }) });
    const { user } = renderAt(details);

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
    withCardOf(api);
    api.on('PATCH', customerRoute, {
      status: 400,
      body: {
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',
        issues: [{ path: ['email'], code: 'invalid_format', message: 'Not an e-mail' }],
      },
    });
    const { user } = renderAt(details);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Почта' }));
    await user.type(screen.getByRole('textbox', { name: 'Почта' }), 'aigul@mail{Enter}');

    expect(await screen.findByText('Адрес почты вида name@mail.kg')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Почта' })).toHaveValue('aigul@mail');
  });

  it('checks an Instagram username before asking the server', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    const { user } = renderAt(details);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Instagram' }));
    await user.type(screen.getByRole('textbox', { name: 'Instagram' }), 'не ник{Enter}');

    expect(
      screen.getByText('Имя пользователя Instagram: латинские буквы, цифры, точка и _'),
    ).toBeInTheDocument();
    expect(api.calls().some((call) => call.route === `PATCH /api${customerRoute}`)).toBe(false);
  });

  it('adds a number, makes it the main one and takes one away, each saved at once', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    api.on('PATCH', customerRoute, (init) => {
      const body = JSON.parse(init.body as string) as { phones: string[] };
      return { status: 200, body: customerCard({ phones: body.phones }) };
    });
    const { user } = renderAt(details);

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
    withCardOf(api);
    api.on('PATCH', customerRoute, {
      status: 409,
      body: { statusCode: 409, code: CustomerErrorCode.contactTaken, message: 'taken' },
    });
    const { user } = renderAt(details);

    await user.click(await screen.findByRole('button', { name: 'Добавить номер' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Новый номер' }),
      '+996 700 11 22 33{Enter}',
    );

    expect(await screen.findByText(/Этот номер уже записан у другого клиента/)).toBeInTheDocument();
    // Task 11: the list of customers is the CRM page itself, searched by `q`.
    expect(screen.getByRole('link', { name: 'Найти клиента с этим номером' })).toHaveAttribute(
      'href',
      `/?tab=open&q=${encodeURIComponent('+996 700 11 22 33')}`,
    );
  });

  it('puts the customer into the archive and brings them back', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    api.on('PATCH', customerRoute, (init) => {
      const archived = (JSON.parse(init.body as string) as { archived: boolean }).archived;
      return { status: 200, body: customerCard({ archivedAt: archived ? AT : null }) };
    });
    const { user } = renderAt(page);
    const panel = await panelOf();

    await user.click(await within(panel).findByRole('button', { name: 'В архив' }));
    // Task 11: the card marks the archive with a badge in its head, not with a banner.
    expect(await within(panel).findByText('В архиве')).toBeInTheDocument();
    expect(api.calls().at(-1)?.body).toEqual({ archived: true });
    await user.click(within(panel).getByRole('button', { name: 'Вернуть из архива' }));
    await waitFor(() => expect(within(panel).queryByText('В архиве')).not.toBeInTheDocument());
    expect(api.calls().at(-1)?.body).toEqual({ archived: false });
  });

  it('shows the history: who, when, what was and what is', async () => {
    const api = signedIn(STAFF);
    withCardOf(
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
    renderAt(cardRoute('history'));

    const panel = within(await panelOf());
    expect(await panel.findByText('Телефоны')).toBeInTheDocument();
    expect(panel.getByText('было: +996555123456')).toBeInTheDocument();
    expect(panel.getByText('стало: +996555123456, +77010000000')).toBeInTheDocument();
    expect(panel.getByText('стало: Звонок')).toBeInTheDocument();
    expect(panel.getByText('было: пусто')).toBeInTheDocument();
    expect(panel.getByText(/^Система,/)).toBeInTheDocument();
  });

  it('says a customer came back from the archive by their own message', async () => {
    const api = signedIn(STAFF);
    withCardOf(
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
    renderAt(cardRoute('history'));

    expect(
      await within(await panelOf()).findByText('Возвращён из архива — написал сам'),
    ).toBeInTheDocument();
  });

  it('asks for the suggestions of tags only while typing', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    api.on('GET', '/crm/tags', { status: 200, body: { tags: ['виза'] } });
    const { user } = renderAt(details);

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
    withCardOf(api, customerCard({ notes: [NOTE_VIEW] }));
    api.on('POST', `${customerRoute}/notes`, { status: 201, body: NOTE_VIEW });
    api.on('DELETE', `/notes/${NOTE}`, { status: 204 });
    const { user } = renderAt(cardRoute('notes'));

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
    withCardOf(api, customerCard({ notes: [NOTE_VIEW] }));
    api.on('PATCH', `/notes/${NOTE}`, {
      status: 200,
      body: { ...NOTE_VIEW, text: 'Перезвонить в пятницу' },
    });
    const { user } = renderAt(cardRoute('notes'));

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

  it('opens a past deal in place, in the card', async () => {
    // Task 11: there is no tab of deals and no card of a deal beside the page; a deal that is over
    // opens in «История» (its way and its leads), the current one is the head and the tabs of the card.
    const api = signedIn(STAFF);
    withCardOf(api, customerCard({ deals: [customerDeal(), PAST] }));
    api.on('GET', `/deals/${DEAL_2}`, {
      status: 200,
      body: dealCard({ id: DEAL_2, stage: 'lost', lostReason: 'silent', closedAt: AT }),
    });
    const { user } = renderAt(cardRoute('history'));

    const panel = await panelOf();
    await user.click(await within(panel).findByRole('button', { name: /Длиннаястрана/ }));

    await waitFor(() =>
      expect(api.calls().some((call) => call.route === `GET /api/deals/${DEAL_2}`)).toBe(true),
    );
    expect(within(panel).getByRole('button', { name: /Длиннаястрана/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('closes to the list as it was, not to the card opened before it', async () => {
    // Task 11: there is no page of a customer to go «Назад» from; the card is a drawer over the list,
    // and its × leaves the list with the tab and the filters it had, whatever was opened in the card.
    const api = signedIn(STAFF);
    withCardOf(api);
    const { user } = renderAt(
      `/?tab=open&channel=whatsapp&customer=${CUSTOMER}&card=tour&lead=${DEAL}`,
    );

    const panel = await panelOf();
    await user.click(within(panel).getByRole('button', { name: 'Закрыть карточку' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Клиент' })).toBeNull());
    expect(addressNow().has('customer')).toBe(false);
    expect(addressNow().has('card')).toBe(false);
    expect(addressNow().has('lead')).toBe(false);
    expect(addressNow().get('tab')).toBe('open');
    expect(addressNow().get('channel')).toBe('whatsapp');
  });

  it('shows the deals and the source of an erased customer, and nothing to change', async () => {
    const api = signedIn(STAFF);
    const erased = customer({ name: null, phone: null, erasedAt: AT });
    const lost = customerDeal({ stage: 'lost', lostReason: 'customer_erased', closedAt: AT });
    withCard(api, {
      card: customerCard({ customer: erased, source: 'ad', deals: [lost] }),
      deal: dealCard({
        customer: erased,
        stage: 'lost',
        lostReason: 'customer_erased',
        closedAt: AT,
      }),
    });
    renderAt(page);

    const panel = within(await panelOf());
    expect(await panel.findByRole('heading', { name: 'Удалённый клиент' })).toBeInTheDocument();
    expect(panel.getByText('Данные клиента удалены. Остался учёт сделок.')).toBeInTheDocument();
    expect(panel.getByText('Источник: Реклама')).toBeInTheDocument();
    expect(panel.queryByLabelText('Метки', { selector: 'input' })).not.toBeInTheDocument();
    expect(panel.queryByRole('textbox', { name: 'Новая заметка' })).not.toBeInTheDocument();
    expect(panel.queryByRole('button', { name: 'Изменить: Имя' })).not.toBeInTheDocument();
    expect(panel.queryByRole('button', { name: 'В архив' })).not.toBeInTheDocument();
  });

  it('gives the customer a name in place', async () => {
    const api = signedIn(STAFF);
    withCardOf(api);
    api.on('PATCH', customerRoute, {
      status: 200,
      body: customerCard({ customer: customer({ manualName: 'Гуля' }) }),
    });
    const { user } = renderAt(details);

    await user.click(await screen.findByRole('button', { name: 'Изменить: Имя' }));
    await user.type(screen.getByRole('textbox', { name: 'Имя' }), 'Гуля{Enter}');

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === `PATCH /api${customerRoute}`)?.body).toEqual(
        { name: 'Гуля' },
      ),
    );
    expect(
      await within(await panelOf()).findByRole('heading', { name: 'Гуля' }),
    ).toBeInTheDocument();
  });

  it('says so when there is no such customer, and offers to try again otherwise', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    api.on('GET', customerRoute, {
      status: 404,
      body: { statusCode: 404, code: CustomerErrorCode.notFound, message: 'x' },
    });
    renderAt(page);
    expect(
      await screen.findByText('Такого клиента нет: возможно, ссылка устарела.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});

/** Task 11: the card is reached from the page of a conversation by `?customer=` (a link, no page). */
describe('the way to the card of a customer', () => {
  beforeAll(() => import('./conversation-page.js'));

  it('leads there from the page of a conversation', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    const { user } = renderAt(`/conversations/${ID}`);

    // The name in the header is the link, and so is an item of the menu «⋯».
    const name = await screen.findByRole('link', { name: 'Айгуль' });
    expect(name).toHaveAttribute('href', `/conversations/${ID}?customer=${CUSTOMER}`);
    await user.click(screen.getByRole('button', { name: 'Ещё действия' }));
    expect(screen.getByRole('menuitem', { name: 'Карточка клиента' })).toHaveAttribute(
      'href',
      `/conversations/${ID}?customer=${CUSTOMER}`,
    );
    await user.keyboard('{Escape}');
    await user.click(name);

    expect(await screen.findByRole('dialog', { name: 'Клиент' })).toBeInTheDocument();
    expect(addressNow().get('customer')).toBe(CUSTOMER);
  });

  it('breaks a long name in the card beside a conversation', async () => {
    const api = signedIn(STAFF);
    withCard(api);
    renderAt(`/conversations/${ID}?customer=${CUSTOMER}`);

    const panel = await panelOf();
    const heading = await within(panel).findByRole('heading', { name: 'Айгуль' });
    expect(heading.style.overflowWrap).toBe('anywhere');
  });

  it('does not lead there for an erased customer', async () => {
    const api = signedIn(STAFF);
    const erased = customer({ name: null, phone: null, erasedAt: AT });
    withCard(api, { card: customerCard({ customer: erased }) });
    withConversation(api, conversation({ customer: erased }), [message()]);
    const { user } = renderAt(`/conversations/${ID}`);

    await screen.findByRole('heading', { name: 'Удалённый клиент' });
    expect(screen.queryByRole('link', { name: 'Удалённый клиент' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ещё действия' }));
    expect(screen.queryByRole('menuitem', { name: 'Карточка клиента' })).not.toBeInTheDocument();
  });
});
