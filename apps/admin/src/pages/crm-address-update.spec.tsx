import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { signedIn, STAFF } from '../test/conversations.js';
import { crmRow, lastRows, rowsOf, withCrm } from '../test/crm.js';
import { addressNow, BAKYT, MOVED_CURSOR, renderAt } from '../test/deals.js';
import type { MockResponse } from '../test/fetch-mock.js';

/**
 * The carry-overs of part 5 on the CRM page (stage 10, part 62; task 11): a change right after a
 * field, the table while a list loads.
 */
describe('the address of the CRM page, change after change', () => {
  beforeAll(() => import('./crm-page.js'));

  it('keeps what a field gave when a counter is pressed in the same moment', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const { user } = renderAt('/?tab=open');
    await screen.findByRole('table', { name: 'Клиенты' });
    const counter = await screen.findByRole('button', { name: 'Заявка: 1' });
    const search = screen.getByRole('textbox', { name: 'Поиск' });
    await user.type(search, 'Айгуль');

    act(() => {
      fireEvent.blur(search);
      fireEvent.click(counter);
    });

    await waitFor(() => expect(addressNow().getAll('stages')).toEqual(['lead']));
    expect(addressNow().get('q')).toBe('Айгуль');
    await waitFor(() => expect(lastRows(api).get('q')).toBe('Айгуль'));
    expect(lastRows(api).getAll('stages')).toEqual(['lead']);
  });

  // Changed: the table of the CRM page has no column «Сумма» (the amount is under «Тур или запрос»);
  // the header pressed is «Стадия» (stage 10, part 103), the order the same kind of change.
  it('orders the list with one press of a header, right after a field', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    const { user } = renderAt('/?tab=open');
    const table = await screen.findByRole('table', { name: 'Клиенты' });
    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), 'Айгуль');

    await user.click(within(table).getByRole('button', { name: 'Стадия' }));

    await waitFor(() => expect(addressNow().get('sort')).toBe('stage'));
    expect(addressNow().get('q')).toBe('Айгуль');
  });

  it('shows the old rows while the next list loads, without «Показать ещё»', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    let release!: (reply: MockResponse) => void;
    const pending = new Promise<MockResponse>((resolve) => {
      release = resolve;
    });
    api.on('GET', '/crm/rows', (_init, url) =>
      url.searchParams.get('sort') === 'stage'
        ? pending
        : { status: 200, body: rowsOf([crmRow()], { nextBefore: MOVED_CURSOR }) },
    );
    const { user } = renderAt('/?tab=open');
    const table = await screen.findByRole('table', { name: 'Клиенты' });
    await screen.findByRole('button', { name: 'Показать ещё' });

    await user.click(within(table).getByRole('button', { name: 'Стадия' }));

    await waitFor(() => expect(lastRows(api).get('sort')).toBe('stage'));
    expect(screen.getByRole('table', { name: 'Клиенты' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).not.toBeInTheDocument();
    release({ status: 200, body: rowsOf([crmRow()]) });
    await waitFor(() =>
      expect(screen.getByRole('table', { name: 'Клиенты' })).not.toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
  });

  it('offers each manager in the filter by the holder of a deal', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    api.on('GET', '/deals/assignees', { status: 200, body: { managers: [BAKYT] } });
    const { user } = renderAt('/?tab=open');
    await screen.findByRole('table', { name: 'Клиенты' });

    const assignee = screen.getByRole('combobox', { name: 'Ответственный' });
    await within(assignee).findByRole('option', { name: BAKYT.name });
    await user.selectOptions(assignee, BAKYT.id);

    await waitFor(() => expect(addressNow().get('assignee')).toBe(BAKYT.id));
    await waitFor(() => expect(lastRows(api).get('assignee')).toBe(BAKYT.id));
  });

  it('names a manager of a link who is not in the list as «Один менеджер»', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    renderAt(`/?tab=open&assignee=${BAKYT.id}`);
    await screen.findByRole('table', { name: 'Клиенты' });

    expect(
      within(screen.getByRole('combobox', { name: 'Ответственный' })).getByRole('option', {
        name: 'Один менеджер',
      }),
    ).toBeInTheDocument();
  });
});
