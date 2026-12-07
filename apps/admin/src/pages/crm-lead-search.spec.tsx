import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { signedIn, STAFF } from '../test/conversations.js';
import { crmRow, lastRows, withCard, withCrm } from '../test/crm.js';
import { addressNow, DEAL, dealSummary, pathNow, renderAt } from '../test/deals.js';

const withLead = (status: 'new' | 'booked' = 'new') =>
  crmRow(dealSummary(), {
    lead: { id: DEAL, status, hotel: 'Rixos Premium', price: 1_000, currency: 'USD', count: 1 },
  });

/**
 * The status and the search of the leads (stage 9, part 2) are the filter «Заявка: <статус>» and the
 * search of the CRM page (stage 10, part 62; task 11): they live in the address and in the request
 * of the rows; the search finds a lead by its hotel on the server.
 */
describe('finding a lead on the CRM page', () => {
  beforeAll(() => import('./crm-page.js'));
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the status from the address', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [withLead('booked')]);
    renderAt('/?tab=open&leadStatus=booked');

    await screen.findByRole('table', { name: 'Клиенты' });
    expect(screen.getByRole('combobox', { name: 'Статус заявки' })).toHaveValue('booked');
    expect(lastRows(api).get('leadStatus')).toBe('booked');
  });

  it('reads the status and the search of the old address of the leads', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [withLead('booked')]);
    renderAt('/leads?status=booked&q=Rixos');

    await screen.findByRole('table', { name: 'Клиенты' });
    expect(pathNow()).toBe('/');
    expect(addressNow().get('tab')).toBe('open');
    expect(addressNow().get('leadStatus')).toBe('booked');
    expect(addressNow().get('q')).toBe('Rixos');
    expect(screen.getByRole('combobox', { name: 'Статус заявки' })).toHaveValue('booked');
    expect(lastRows(api).get('leadStatus')).toBe('booked');
    expect(lastRows(api).get('q')).toBe('Rixos');
  });

  it('writes the status and the search into the address and the request', async () => {
    const api = signedIn(STAFF);
    withCrm(api, [withLead()]);
    const { user } = renderAt('/?tab=open');
    await screen.findByRole('table', { name: 'Клиенты' });

    await user.selectOptions(screen.getByRole('combobox', { name: 'Статус заявки' }), 'paid');
    await user.type(screen.getByRole('textbox', { name: 'Поиск' }), 'Rixos');
    await user.tab();

    await waitFor(() => expect(addressNow().get('q')).toBe('Rixos'), { timeout: 2000 });
    expect(addressNow().get('leadStatus')).toBe('paid');
    await waitFor(() => {
      expect(lastRows(api).get('leadStatus')).toBe('paid');
      expect(lastRows(api).get('q')).toBe('Rixos');
    });
  });

  it('opens the card by a click anywhere on the row of a lead', async () => {
    const api = signedIn(STAFF);
    withCard(api, { rows: [withLead()] });
    const { user } = renderAt('/?tab=open');
    const table = await screen.findByRole('table', { name: 'Клиенты' });

    await user.click(within(table).getByText('Rixos Premium'));

    // Changed: a lead had its own page; a click on its row opens the card of its customer.
    await waitFor(() => expect(addressNow().get('customer')).toBe(dealSummary().customer.id));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
