import {
  DealCountsQuerySchema,
  DealsQuerySchema,
  type DealSummary,
  SavedDealFilterSchema,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  addressOf,
  countParams,
  type DealsAddress,
  fromSaved,
  isDefaultAddress,
  isFilterDays,
  isTripMonth,
  listParams,
  READY_FILTERS,
  sameFilter,
  savedFilterOf,
  searchOf,
  stagesOfView,
  uniqueDeals,
} from './deal-address.js';

const MANAGER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d11';
const read = (search: string): DealsAddress => addressOf(new URLSearchParams(search));

/** What the API's parser makes of an address: a key that repeats is a list. */
const asQuery = (params: URLSearchParams) => ({
  ...Object.fromEntries(params),
  ...(params.has('stages') ? { stages: params.getAll('stages') } : {}),
});

const FULL =
  'view=all&stages=lead&stages=lost&assignee=me&channel=instagram&destination=Турция' +
  '&tripMonth=2027-03&minSilentDays=3&minIdleDays=0&tag=vip&source=ad&q=Айгуль&sort=amount';

describe('the address of the list of deals', () => {
  it('opens on the open deals of the manager and of nobody, by the last move', () => {
    expect(read('')).toEqual({ view: 'open', stages: [], assignee: 'mine_or_none', sort: 'moved' });
  });

  it('keeps nothing of the default view in the address', () => {
    expect(searchOf(read('')).toString()).toBe('');
    expect(isDefaultAddress(read(''))).toBe(true);
    expect(isDefaultAddress(read('sort=amount'))).toBe(false);
  });

  it('reads back what it wrote', () => {
    const address = read(FULL);
    expect(address).toEqual({
      view: 'all',
      stages: ['lead', 'lost'],
      assignee: 'me',
      channel: 'instagram',
      destination: 'Турция',
      tripMonth: '2027-03',
      minSilentDays: 3,
      minIdleDays: 0,
      tag: 'vip',
      source: 'ad',
      q: 'Айгуль',
      sort: 'amount',
    });
    expect(read(searchOf(address).toString())).toEqual(address);
  });

  it('drops the empty parameters: the API refuses them or reads them as 0', () => {
    const empty =
      'q=&destination=&tag=&tripMonth=&channel=&stages=&minSilentDays=&minIdleDays=&source=&view=&sort=&assignee=';
    expect(read(empty)).toEqual(read(''));
    expect(read('q=%20%20&minSilentDays=%20')).toEqual(read(''));
  });

  it('drops what the API would refuse', () => {
    const wrong =
      'view=old&stages=won&assignee=someone&channel=telegram&tripMonth=2027-13&minSilentDays=-1' +
      '&minIdleDays=abc&source=tv&sort=price';
    expect(read(wrong)).toEqual(read(''));
    expect(read(`q=${'а'.repeat(101)}`).q).toBeUndefined();
  });

  it('holds no cursor: a page belongs to its own request', () => {
    expect(listParams(read('before=moved_1_x')).has('before')).toBe(false);
    expect(searchOf(read('before=moved_1_x')).has('before')).toBe(false);
  });

  it('drops the stages that the view does not show', () => {
    expect(read('stages=lost&stages=lead').stages).toEqual(['lead']);
    expect(read('view=closed&stages=lost&stages=lead').stages).toEqual(['lost']);
  });

  it('gives the stages of each view', () => {
    expect(stagesOfView('open')).not.toContain('returned');
    expect(stagesOfView('open')).not.toContain('lost');
    expect(stagesOfView('open')).toHaveLength(8);
    expect(stagesOfView('closed')).toEqual(['returned', 'lost']);
    expect(stagesOfView('all')).toHaveLength(10);
  });

  it('keeps the chosen deal in the address and out of the requests', () => {
    const params = new URLSearchParams(`channel=instagram&deal=${MANAGER}`);
    const address = addressOf(params);
    expect(searchOf(address, params.get('deal')).get('deal')).toBe(MANAGER);
    expect(searchOf(address, null).has('deal')).toBe(false);
    expect(searchOf(address, '').has('deal')).toBe(false);
    expect(listParams(address).has('deal')).toBe(false);
  });
});

describe('the requests of the list of deals', () => {
  it('asks for the deals of the manager and of nobody by default', () => {
    expect(listParams(read('')).get('assignee')).toBe('mine_or_none');
    expect(countParams(read('')).get('assignee')).toBe('mine_or_none');
  });

  it('keeps «Все» in the address and out of the API', () => {
    const address = read('assignee=all');
    expect(address.assignee).toBe('all');
    expect(searchOf(address).get('assignee')).toBe('all');
    expect(listParams(address).has('assignee')).toBe(false);
    expect(countParams(address).has('assignee')).toBe(false);
  });

  it('asks the counters without the stage and the order', () => {
    const params = countParams(read('stages=lead&sort=amount&channel=instagram'));
    expect(params.has('stages')).toBe(false);
    expect(params.has('sort')).toBe(false);
    expect(params.get('channel')).toBe('instagram');
  });

  it('is accepted by the API, however full or empty the address is', () => {
    for (const search of ['', FULL, 'assignee=all', `assignee=${MANAGER}`, 'view=closed']) {
      const address = read(search);
      expect(DealsQuerySchema.safeParse(asQuery(listParams(address))).success).toBe(true);
      expect(DealCountsQuerySchema.safeParse(asQuery(countParams(address))).success).toBe(true);
      for (const value of listParams(address).values()) expect(value).not.toBe('');
    }
  });
});

describe('the saved filters of the list of deals', () => {
  it('saves the filters and never the search or the order', () => {
    const filter = savedFilterOf(read(FULL));
    expect(JSON.parse(JSON.stringify(filter))).toEqual({
      view: 'all',
      stages: ['lead', 'lost'],
      assignee: 'me',
      channel: 'instagram',
      destination: 'Турция',
      tripMonth: '2027-03',
      minSilentDays: 3,
      minIdleDays: 0,
      tag: 'vip',
      source: 'ad',
    });
    expect(SavedDealFilterSchema.safeParse(JSON.parse(JSON.stringify(filter))).success).toBe(true);
  });

  it('saves «Все» as no holder, and leaves out what is not chosen', () => {
    expect(JSON.parse(JSON.stringify(savedFilterOf(read('assignee=all'))))).toEqual({
      view: 'open',
    });
  });

  it('applies a filter over everything but the order, and takes the search off', () => {
    const applied = fromSaved({ channel: 'instagram' }, 'amount');
    expect(applied).toEqual({
      view: 'open',
      stages: [],
      assignee: 'all',
      channel: 'instagram',
      sort: 'amount',
    });
  });

  it('knows when a filter is the one applied', () => {
    const filter = { assignee: 'me', stages: ['new_contact' as const] };
    expect(sameFilter(read('assignee=me&stages=new_contact&q=Анна'), filter)).toBe(true);
    expect(sameFilter(read('assignee=me&stages=lead'), filter)).toBe(false);
  });

  it('has the two ready filters, and each is accepted as a saved one', () => {
    expect(READY_FILTERS.map(({ filter }) => filter)).toEqual([
      { assignee: 'me', stages: ['new_contact'] },
      { assignee: 'mine_or_none', minSilentDays: 3 },
    ]);
    for (const { filter } of READY_FILTERS) {
      expect(SavedDealFilterSchema.safeParse(filter).success).toBe(true);
    }
  });
});

describe('the fields of the filters', () => {
  it('knows a month and a count of days', () => {
    expect(isTripMonth('2027-03')).toBe(true);
    expect(isTripMonth('2027-13')).toBe(false);
    expect(isFilterDays('0')).toBe(true);
    expect(isFilterDays('3650')).toBe(true);
    expect(isFilterDays('3651')).toBe(false);
    expect(isFilterDays('1.5')).toBe(false);
  });
});

describe('the pages of the list of deals', () => {
  const deal = (id: string, destination: string) => ({ id, destination }) as DealSummary;

  it('joins the pages by id: a deal moved between two requests comes once, the latest', () => {
    const joined = uniqueDeals([
      { deals: [deal('a', 'old'), deal('b', 'b')] },
      { deals: [deal('c', 'c'), deal('a', 'new')] },
    ]);
    expect(joined.map(({ id, destination }) => [id, destination])).toEqual([
      ['a', 'new'],
      ['b', 'b'],
      ['c', 'c'],
    ]);
  });
});
