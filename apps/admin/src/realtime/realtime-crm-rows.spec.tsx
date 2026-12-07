import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversation, customer, signedIn, STAFF } from '../test/conversations.js';
import { crmCountCalls, crmRow, rowsCalls, rowsOf, withCrm } from '../test/crm.js';
import { DEAL, DEAL_3, dealSummary, MOVED_CURSOR, renderAt } from '../test/deals.js';
import type { FetchMock, MockResponse } from '../test/fetch-mock.js';

/** A WebSocket the test drives: it opens and delivers when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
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

/** The page counts twice: for the tab on screen and for the queue («Нужно действие») of its badge. */
const COUNT_QUERIES = 2;
const latest = () => FakeSocket.instances.at(-1)!;
const CUSTOMER = conversation().customer.id;

async function opened(api: FetchMock): Promise<void> {
  withCrm(api);
  renderAt('/?tab=open');
  await screen.findByRole('table', { name: 'Клиенты' });
  await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
  latest().open();
  console.log(
    'DBG',
    rowsCalls(api).map((c) => c.search),
  );
}

/** The rows of the CRM page in the live updates (stage 8, part 5; the deals' list, task 11). */
describe('the live updates of the rows of the CRM page', () => {
  /** The page's file is loaded here: under load the first test would wait for it over 1 s. */
  beforeAll(() => import('../pages/crm-page.js'));

  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['deal.created', 'deal.updated'])(
    'reads the rows and the counts again on %s',
    async (type) => {
      const api = signedIn(STAFF);
      await opened(api);
      const lists = rowsCalls(api).length;
      const counts = crmCountCalls(api).length;

      latest().deliver({ type, dealId: DEAL, customerId: CUSTOMER });

      await waitFor(() => expect(rowsCalls(api)).toHaveLength(lists + 1));
      await waitFor(() => expect(crmCountCalls(api)).toHaveLength(counts + COUNT_QUERIES));
    },
  );

  it('reads them once for a burst of events', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const lists = rowsCalls(api).length;

    for (let i = 0; i < 5; i += 1) {
      latest().deliver({ type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER });
    }

    await waitFor(() => expect(rowsCalls(api)).toHaveLength(lists + 1));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(rowsCalls(api)).toHaveLength(lists + 1);
  });

  it('lets a page of «Показать ещё» come, and only then reads the list again', async () => {
    const api = signedIn(STAFF);
    withCrm(api);
    let release: (response: MockResponse) => void = () => undefined;
    api.on('GET', '/crm/rows', (_init, url) =>
      url.searchParams.has('before')
        ? new Promise<MockResponse>((resolve) => {
            release = resolve;
          })
        : { status: 200, body: rowsOf([crmRow()], { nextBefore: MOVED_CURSOR }) },
    );
    const { user } = renderAt('/?tab=open');
    const table = await screen.findByRole('table', { name: 'Клиенты' });
    await waitFor(() => expect(FakeSocket.instances).toHaveLength(1));
    latest().open();
    await user.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await waitFor(() => expect(rowsCalls(api).at(-1)?.search).toContain('before='));
    const lists = rowsCalls(api).length;

    latest().deliver({ type: 'deal.updated', dealId: DEAL, customerId: CUSTOMER });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(rowsCalls(api)).toHaveLength(lists);

    release({
      status: 200,
      body: rowsOf([
        crmRow(dealSummary({ id: DEAL_3, customer: customer({ name: 'Бакыт', phone: null }) })),
      ]),
    });

    expect(await within(table).findByRole('row', { name: /Бакыт/ })).toBeInTheDocument();
    await waitFor(() => expect(rowsCalls(api).length).toBeGreaterThan(lists));
  });

  it('reads them again after a gap', async () => {
    const api = signedIn(STAFF);
    await opened(api);
    const lists = rowsCalls(api).length;
    const counts = crmCountCalls(api).length;

    latest().deliver({ type: 'resync' });

    await waitFor(() => expect(rowsCalls(api)).toHaveLength(lists + 1));
    await waitFor(() => expect(crmCountCalls(api)).toHaveLength(counts + COUNT_QUERIES));
  });
});
