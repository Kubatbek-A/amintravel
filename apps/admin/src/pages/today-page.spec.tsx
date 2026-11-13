import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { STAFF, conversation, customer, signedIn } from '../test/conversations.js';
import { DEAL, addressNow, dealCard, renderAt, withDrawer } from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';
import { todayCalls, todayItem, todayOf, withToday } from '../test/today.js';

const since = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const queue = () => screen.findByRole('list', { name: 'Дела на сегодня' });

describe('the screen «Сегодня»', () => {
  /** The section's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./today-page.js'));

  it('shows a case: the customer, the reason, the stage, who holds it', async () => {
    const api = signedIn(STAFF);
    withToday(api, [
      todayItem({
        since: since(12),
        customer: customer({ name: 'Айгуль' }),
        channel: 'instagram',
        assignedManager: { id: STAFF.id, name: 'Анна' },
      }),
    ]);

    renderAt('/');

    const row = await within(await queue()).findByRole('button', { name: /Айгуль/ });
    expect(row).toHaveTextContent('Ждёт ответа 12 мин');
    expect(row).toHaveTextContent('Заявка');
    expect(row).toHaveTextContent('Instagram');
    expect(row).toHaveTextContent('Анна');
    // One page: the greeting is its only title.
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();
  });

  it('shows the greeting and a loader, not an empty page, while the queue is read', async () => {
    const api = signedIn(STAFF);
    let release: (response: MockResponse) => void = () => undefined;
    api.on(
      'GET',
      '/today',
      () =>
        new Promise<MockResponse>((resolve) => {
          release = resolve;
        }),
    );

    renderAt('/');

    expect(
      await screen.findByRole('heading', { name: `Здравствуйте, ${STAFF.name}` }),
    ).toBeInTheDocument();
    await waitFor(() => expect(todayCalls(api)).toHaveLength(1));
    expect(screen.getAllByLabelText('Загрузка…').length).toBeGreaterThan(0);
    expect(screen.queryByText('Дел нет', { exact: false })).not.toBeInTheDocument();

    release({ status: 200, body: todayOf([]) });

    expect(await screen.findByText('Дел нет', { exact: false })).toBeInTheDocument();
  });

  it('counts the cases above the list, by kind', async () => {
    const api = signedIn(STAFF);
    withToday(api, [
      todayItem({ conversationId: conversation().id }),
      todayItem({ kind: 'deal_stuck', dealId: DEAL }),
    ]);

    renderAt('/');

    const counts = await screen.findByLabelText('Дела по видам');
    expect(counts).toHaveTextContent('Клиент ждёт: 1');
    expect(counts).toHaveTextContent('Передан менеджеру: 0');
    expect(counts).toHaveTextContent('Застряли: 1');
    expect(counts).toHaveTextContent('Оплата брони: 0');
  });

  it('shows the first 50 cases and adds 50 on «Показать ещё»', async () => {
    const api = signedIn(STAFF);
    api.on('GET', '/today', { status: 200, body: todayOf([todayItem()], 240) });
    const { user } = renderAt('/');

    expect(await screen.findByText('Показано 1 из 240')).toBeInTheDocument();
    expect(todayCalls(api).at(-1)?.search).toContain('limit=50');
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));

    await waitFor(() => expect(todayCalls(api).at(-1)?.search).toContain('limit=100'));
  });

  it('asks for every case the server gives once a kind is chosen: its cases may lie past the first 50', async () => {
    const api = signedIn(STAFF);
    const body = todayOf([todayItem()], 240);
    api.on('GET', '/today', {
      status: 200,
      body: { ...body, counts: { ...body.counts, deal_stuck: 7 } },
    });
    const { user } = renderAt('/');
    expect(await screen.findByText('Показано 1 из 240')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Застряли: 7' }));

    await waitFor(() => expect(todayCalls(api).at(-1)?.search).toContain('limit=200'));
  });

  it('chooses the cases of one kind by its counter, in the address', async () => {
    const api = signedIn(STAFF);
    withToday(api, [
      todayItem({ customer: customer({ name: 'Айгуль' }) }),
      todayItem({
        kind: 'deal_stuck',
        dealId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a09',
        customer: customer({ name: 'Бакыт' }),
      }),
    ]);
    const { user } = renderAt('/');
    const list = await queue();
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: 'Застряли: 1' }));

    expect(addressNow().get('kind')).toBe('deal_stuck');
    expect(within(await queue()).getAllByRole('listitem')).toHaveLength(1);
    expect(within(await queue()).getByText('Бакыт')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Все: 2' }));
    expect(addressNow().get('kind')).toBeNull();
  });

  it('opens the card of the deal beside the list, and closes it', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    withToday(api, [todayItem()]);
    const { user } = renderAt('/');

    await user.click(await within(await queue()).findByRole('button', { name: /Айгуль/ }));

    const panel = await screen.findByRole('dialog');
    expect(addressNow().get('deal')).toBe(DEAL);
    await within(panel).findByText('Заявки', { exact: false });
    expect(await queue()).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Закрыть карточку' }));

    await waitFor(() => expect(addressNow().get('deal')).toBeNull());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the card by the address', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    withToday(api, []);

    renderAt(`/?deal=${DEAL}`);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('leads a case without a deal to its conversation', async () => {
    const api = signedIn(STAFF);
    withToday(api, [todayItem({ dealId: null, stage: null })]);

    renderAt('/');

    const row = await within(await queue()).findByRole('link', { name: /Айгуль/ });
    expect(row).toHaveAttribute('href', `/conversations/${conversation().id}`);
    expect(row).toHaveTextContent('Сделки ещё нет');
  });

  it("asks for a manager's own and nobody's first, and for everybody by the switch", async () => {
    const api = signedIn(STAFF);
    withToday(api);
    const { user } = renderAt('/');

    await queue();
    expect(new URLSearchParams(todayCalls(api)[0]?.search).get('scope')).toBe('mine_or_none');
    expect(addressNow().has('scope')).toBe(false);

    await user.click(screen.getByRole('radio', { name: 'Все' }));

    await waitFor(() =>
      expect(new URLSearchParams(todayCalls(api).at(-1)?.search).get('scope')).toBe('all'),
    );
    expect(addressNow().get('scope')).toBe('all');
  });

  it('keeps the scope of the address, and the deal when the scope changes', async () => {
    const api = signedIn(STAFF);
    withDrawer(api, dealCard());
    withToday(api);
    const { user } = renderAt(`/?scope=all&deal=${DEAL}`);

    await screen.findByRole('dialog');
    expect(new URLSearchParams(todayCalls(api)[0]?.search).get('scope')).toBe('all');

    await user.click(screen.getByRole('radio', { name: 'Мои и ничьи', hidden: true }));

    await waitFor(() => expect(addressNow().has('scope')).toBe(false));
    expect(addressNow().get('deal')).toBe(DEAL);
  });

  it('says what went wrong and reads again', async () => {
    const api = signedIn(STAFF);
    let fail = true;
    api.on('GET', '/today', () =>
      fail
        ? {
            status: 500,
            body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'broken' },
          }
        : { status: 200, body: todayOf([]) },
    );
    const { user } = renderAt('/');

    await screen.findByRole('alert');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Дел нет', { exact: false })).toBeInTheDocument();
  });
});
