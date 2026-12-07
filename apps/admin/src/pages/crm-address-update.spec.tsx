import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { signedIn, STAFF } from '../test/conversations.js';
import {
  addressNow,
  BAKYT,
  dealSummary,
  lastList,
  MOVED_CURSOR,
  renderAt,
  withDeals,
} from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';

/** The carry-overs of part 5: a change right after a field, the table while a list loads. */
describe('the address of the deals, change after change', () => {
  beforeAll(() => import('./deals-page.js'));

  it('keeps what a field gave when a counter is pressed in the same moment', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });
    const counter = await screen.findByRole('button', { name: 'Заявка: 1' });
    const search = screen.getByRole('textbox', { name: 'Поиск' });
    await user.type(search, 'Айгуль');

    act(() => {
      fireEvent.blur(search);
      fireEvent.click(counter);
    });

    await waitFor(() => expect(addressNow().getAll('stages')).toEqual(['lead']));
    expect(addressNow().get('q')).toBe('Айгуль');
    await waitFor(() => expect(lastList(api).get('q')).toBe('Айгуль'));
    expect(lastList(api).getAll('stages')).toEqual(['lead']);
  });

  it('orders the list with one press of a header, right after a field', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), 'Айгуль');

    await user.click(within(table).getByRole('button', { name: 'Сумма' }));

    await waitFor(() => expect(addressNow().get('sort')).toBe('amount'));
    expect(addressNow().get('q')).toBe('Айгуль');
  });

  it('shows the old rows while the next list loads, without «Показать ещё»', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let release!: (reply: MockResponse) => void;
    const pending = new Promise<MockResponse>((resolve) => {
      release = resolve;
    });
    api.on('GET', '/deals', (_init, url) =>
      url.searchParams.get('sort') === 'amount'
        ? pending
        : { status: 200, body: { deals: [dealSummary()], nextBefore: MOVED_CURSOR } },
    );
    const { user } = renderAt('/deals');
    const table = await screen.findByRole('table', { name: 'Сделки' });
    await screen.findByRole('button', { name: 'Показать ещё' });

    await user.click(within(table).getByRole('button', { name: 'Сумма' }));

    await waitFor(() => expect(lastList(api).get('sort')).toBe('amount'));
    expect(screen.getByRole('table', { name: 'Сделки' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
    release({ status: 200, body: { deals: [dealSummary()], nextBefore: null } });
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Сделки' })).not.toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
  });

  it('offers each manager in the filter by the holder of a deal', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
    const { user } = renderAt('/deals');
    await screen.findByRole('table', { name: 'Сделки' });

    const assignee = screen.getByRole('combobox', { name: 'Ответственный' });
    await within(assignee).findByRole('option', { name: BAKYT.name });
    await user.selectOptions(assignee, BAKYT.id);

    await waitFor(() => expect(addressNow().get('assignee')).toBe(BAKYT.id));
    await waitFor(() => expect(lastList(api).get('assignee')).toBe(BAKYT.id));
  });

  it('names a manager of a link who is not in the list as «Один менеджер»', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt(`/deals?assignee=${BAKYT.id}`);
    await screen.findByRole('table', { name: 'Сделки' });

    expect(
      within(screen.getByRole('combobox', { name: 'Ответственный' })).getByRole('option', {
        name: 'Один менеджер',
      }),
    ).toBeInTheDocument();
  });
});
