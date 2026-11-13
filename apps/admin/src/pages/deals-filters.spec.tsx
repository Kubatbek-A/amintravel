import type { DealFilterView } from '@amin/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { AT, signedIn, STAFF } from '../test/conversations.js';
import {
  addressNow,
  countCalls,
  DEAL,
  lastList,
  listCalls,
  renderAt,
  withDeals,
} from '../test/deals.js';

const FILTER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01';
const SAVED: DealFilterView = {
  id: FILTER,
  name: 'Инстаграм',
  filter: { view: 'open', stages: ['lead'], assignee: 'mine_or_none', channel: 'instagram' },
  createdAt: AT,
};

const ready = () => screen.findByRole('table', { name: 'Сделки' });

/** The filters of the «Сделки» section (stage 8, part 5): the address, saved and ready filters. */
/** Opens «Мои фильтры» unless it is open. */
async function openSaved(user: { click: (element: Element) => Promise<void> }) {
  const button = screen.getByRole('button', { name: 'Мои фильтры' });
  if (button.getAttribute('aria-expanded') !== 'true') await user.click(button);
}

describe('the filters of the «Сделки» section', () => {
  /** The section's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('./deals-page.js'));

  it('reads the filters from the address of a link', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt('/deals?channel=instagram&destination=Турция&assignee=none&sort=amount');
    await ready();

    expect(lastList(api).get('channel')).toBe('instagram');
    expect(lastList(api).get('destination')).toBe('Турция');
    expect(lastList(api).get('assignee')).toBe('none');
    expect(lastList(api).get('sort')).toBe('amount');
    expect(screen.getByRole('combobox', { name: 'Канал' })).toHaveValue('instagram');
    expect(screen.getByRole('textbox', { name: 'Куда' })).toHaveValue('Турция');
    expect(screen.getByRole('combobox', { name: 'Ответственный' })).toHaveValue('none');
    expect(screen.getByRole('combobox', { name: 'Сортировка' })).toHaveValue('amount');
  });

  it('sends nothing empty or wrong, however the address was written', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt(
      '/deals?q=&destination=&tag=&tripMonth=&channel=&stages=&minSilentDays=&minIdleDays=&before=moved_1_x&sort=price&assignee=someone',
    );
    await ready();

    expect([...lastList(api).keys()].sort()).toEqual(['assignee', 'sort']);
    expect(lastList(api).get('assignee')).toBe('mine_or_none');
    expect(lastList(api).get('sort')).toBe('moved');
    expect(new URLSearchParams(countCalls(api).at(-1)?.search).has('minSilentDays')).toBe(false);
  });

  it('writes a filter into the address, and takes it away without an empty parameter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();
    await user.click(screen.getByRole('button', { name: /^Фильтры/ }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Канал' }), 'Instagram');
    await waitFor(() => expect(addressNow().get('channel')).toBe('instagram'));
    await waitFor(() => expect(lastList(api).get('channel')).toBe('instagram'));

    const destination = screen.getByRole('textbox', { name: 'Куда' });
    await user.type(destination, 'Турция');
    // Nothing is asked until the manager is done with the field.
    expect(lastList(api).has('destination')).toBe(false);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lastList(api).get('destination')).toBe('Турция'));
    expect(addressNow().get('destination')).toBe('Турция');

    await user.clear(destination);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(lastList(api).has('destination')).toBe(false));
    expect(screen.getByTestId('address').textContent).not.toContain('destination');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Канал' }), 'Любой');
    await waitFor(() => expect(addressNow().toString()).toBe(''));
  });

  it('searches by what was typed, on leaving the field', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), '  Айгуль ');
    await user.tab();

    await waitFor(() => expect(lastList(api).get('q')).toBe('Айгуль'));
    expect(addressNow().get('q')).toBe('Айгуль');
  });

  it('does not apply a count of days out of range, and says so', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();
    await user.click(screen.getByRole('button', { name: /^Фильтры/ }));
    const before = listCalls(api).length;

    await user.type(screen.getByRole('spinbutton', { name: 'Молчит дней, от' }), '4000');
    await user.tab();

    expect(await screen.findByText('Целое число от 0 до 3650')).toBeInTheDocument();
    expect(listCalls(api)).toHaveLength(before);
    expect(addressNow().has('minSilentDays')).toBe(false);
  });

  it('shows all the deals when asked, keeping that in the address and out of the API', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Ответственный' }), 'Все');

    await waitFor(() => expect(addressNow().get('assignee')).toBe('all'));
    await waitFor(() => expect(lastList(api).has('assignee')).toBe(false));
  });

  it('shows a filter by one manager from a link', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    renderAt(`/deals?assignee=${STAFF.id}`);
    await ready();

    expect(lastList(api).get('assignee')).toBe(STAFF.id);
    expect(screen.getByRole('combobox', { name: 'Ответственный' })).toHaveDisplayValue(
      'Один менеджер',
    );
  });

  it('takes the stages off with the view, and shows the counters of the new view', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals?stages=lead');
    await ready();
    expect(lastList(api).getAll('stages')).toEqual(['lead']);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Показать' }), 'Закрытые');

    await waitFor(() => expect(lastList(api).get('view')).toBe('closed'));
    expect(lastList(api).has('stages')).toBe(false);
    expect(addressNow().has('stages')).toBe(false);
    expect(await screen.findByRole('button', { name: 'Вернулся: 0' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Заявка:/ })).not.toBeInTheDocument();
  });

  it('orders by the choice in the list too, and starts the list again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await user.click(screen.getByRole('button', { name: /^Фильтры/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Сортировка' }), 'Новые сделки');

    await waitFor(() => expect(lastList(api).get('sort')).toBe('created'));
    expect(lastList(api).has('before')).toBe(false);
    expect(addressNow().get('sort')).toBe('created');
  });

  it('resets everything but the chosen deal', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt(`/deals?channel=instagram&sort=amount&deal=${DEAL}`);
    await ready();

    await user.click(screen.getByRole('button', { name: 'Сбросить' }));

    await waitFor(() => expect(addressNow().toString()).toBe(`deal=${DEAL}`));
    await waitFor(() => expect(lastList(api).has('channel')).toBe(false));
    expect(screen.queryByRole('button', { name: 'Сбросить' })).not.toBeInTheDocument();
  });

  it('applies a ready filter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    const { user } = renderAt('/deals');
    await ready();

    await openSaved(user);
    await user.click(screen.getByRole('button', { name: 'Мои новые' }));
    await waitFor(() => expect(lastList(api).get('assignee')).toBe('me'));
    expect(lastList(api).getAll('stages')).toEqual(['new_contact']);
    expect(screen.getByRole('button', { name: 'Мои новые' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Молчат больше 3 дней' }));
    await waitFor(() => expect(lastList(api).get('minSilentDays')).toBe('3'));
    expect(lastList(api).get('assignee')).toBe('mine_or_none');
    expect(lastList(api).has('stages')).toBe(false);
  });

  it('saves the filters without the search and the order, and shows the new filter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let saved: DealFilterView[] = [];
    api.on('GET', '/deal-filters', () => ({ status: 200, body: { filters: saved } }));
    api.on('POST', '/deal-filters', () => {
      saved = [SAVED];
      return { status: 200, body: SAVED };
    });
    const { user } = renderAt('/deals?q=Айгуль&sort=amount&channel=instagram&stages=lead');
    await ready();

    await openSaved(user);
    await user.click(screen.getByRole('button', { name: 'Сохранить фильтр' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый сохранённый фильтр' });
    const submit = within(dialog).getByRole('button', { name: 'Сохранить' });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), ' Инстаграм ');
    await user.click(submit);

    await waitFor(() =>
      expect(api.calls().find((call) => call.route === 'POST /api/deal-filters')?.body).toEqual({
        name: 'Инстаграм',
        filter: {
          view: 'open',
          stages: ['lead'],
          assignee: 'mine_or_none',
          channel: 'instagram',
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await openSaved(user);
    expect(await screen.findByRole('button', { name: 'Инстаграм' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('says why a filter was not saved, and keeps the form open', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('POST', '/deal-filters', {
      status: 409,
      body: { statusCode: 409, code: 'DEAL_FILTER_NAME_TAKEN', message: 'Taken' },
    });
    const { user } = renderAt('/deals');
    await ready();

    await openSaved(user);
    await user.click(screen.getByRole('button', { name: 'Сохранить фильтр' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый сохранённый фильтр' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Название/ }), 'Инстаграм');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Фильтр с таким названием уже есть',
    );
  });

  it('applies a saved filter over the others: the search goes, the order stays', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    api.on('GET', '/deal-filters', { status: 200, body: { filters: [SAVED] } });
    const { user } = renderAt('/deals?q=Айгуль&sort=amount&source=ad');
    await ready();

    await openSaved(user);
    await user.click(await screen.findByRole('button', { name: 'Инстаграм' }));

    await waitFor(() => expect(lastList(api).get('channel')).toBe('instagram'));
    expect(lastList(api).getAll('stages')).toEqual(['lead']);
    expect(lastList(api).get('sort')).toBe('amount');
    expect(lastList(api).has('q')).toBe(false);
    expect(lastList(api).has('source')).toBe(false);
    expect(addressNow().has('q')).toBe(false);
  });

  it('deletes a saved filter', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let saved = [SAVED];
    api.on('GET', '/deal-filters', () => ({ status: 200, body: { filters: saved } }));
    api.on('DELETE', `/deal-filters/${FILTER}`, () => {
      saved = [];
      return { status: 204 };
    });
    const { user } = renderAt('/deals');
    await ready();

    await openSaved(user);
    await user.click(await screen.findByRole('button', { name: 'Удалить фильтр «Инстаграм»' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Инстаграм' })).not.toBeInTheDocument(),
    );
  });

  it('keeps the ready filters when the saved ones cannot be read, and reads them again', async () => {
    const api = signedIn(STAFF);
    withDeals(api);
    let broken = true;
    api.on('GET', '/deal-filters', () =>
      broken
        ? { status: 500, body: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Failed' } }
        : { status: 200, body: { filters: [SAVED] } },
    );
    const { user } = renderAt('/deals');
    await ready();
    await openSaved(user);

    expect(
      await screen.findByText('Не удалось загрузить сохранённые фильтры.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Мои новые' })).toBeInTheDocument();
    broken = false;
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('button', { name: 'Инстаграм' })).toBeInTheDocument();
  });
});
