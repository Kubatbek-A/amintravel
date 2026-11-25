import type { PackageItem } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import type {
  SupplierContentsQuery,
  SupplierOfferContents,
  SupplierOfferFlights,
  SupplierPackageItem,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import {
  type FlightsOffer,
  LIST_FLIGHT_GROUPS_MAX,
  LIST_PACKAGES_MAX,
  OFFER_CONTENTS_RETRY_MS,
  OFFER_CONTENTS_TTL_MS,
  OfferContents,
} from './offer-contents.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';

/** An offer of a list: the tour 8534 from Almaty on the 22nd for 7 nights, unless told. */
const offerOf = (n: number, tour = '8534', checkIn = '2026-12-22'): FlightsOffer => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplierId: SUPPLIER,
  externalOfferId: `0x${n}`,
  currency: 'USD',
  fxRate: null,
  request: { currencyId: '2', departureId: '9', tourKey: tour },
  raw: { currencyId: '2', checkOut: '2026-12-29' },
  checkIn,
  nights: 7,
});

const FLIGHTS: SupplierOfferFlights = {
  there: [
    {
      date: '2026-12-22',
      number: 'KC 563',
      airline: 'Air Astana',
      departure: { town: 'Алматы', code: 'ALA', time: '00:30' },
      arrival: { town: 'Пхукет', code: 'HKT', time: '09:30' },
      arrivalDayShift: 0,
      seats: 'request',
    },
  ],
  back: null,
};
const PACKAGE: SupplierPackageItem[] = [
  { kind: 'flight', name: 'Алматы -> Пхукет, ECONOM', stopped: false },
  { kind: 'hotel', name: 'RAMADA PHUKET DEEVANA 4*', stopped: false },
];
const CONTENTS: SupplierOfferContents = {
  items: [{ kind: 'insurance', name: 'Таиланд, Thailand Халык - OCT', stopped: false }],
  there: null,
  back: null,
  extras: null,
  failed: 0,
};

/** The service over one supplier; `flights` and `packages` — what its adapter was asked. */
function serviceWith(answers: {
  flights?: () => Promise<SupplierOfferFlights | null>;
  packages?: (query: SupplierContentsQuery) => Promise<SupplierPackageItem[] | null>;
}) {
  const flights: string[] = [];
  const packages: string[] = [];
  const adapter = {
    capabilities: new Set(['offerContents']),
    getOfferContents: () => Promise.resolve(CONTENTS),
    getOfferFlights: (query: SupplierContentsQuery) => {
      flights.push(query.externalId);
      return answers.flights?.() ?? Promise.resolve(FLIGHTS);
    },
    getOfferPackage: (query: SupplierContentsQuery) => {
      packages.push(query.externalId);
      return answers.packages?.(query) ?? Promise.resolve(PACKAGE);
    },
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) => Promise.resolve(id === SUPPLIER ? { id, enabled: true } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const warned: Record<string, unknown>[] = [];
  const service = new OfferContents(suppliers, { warn: (fields) => warned.push(fields) });
  return { service, flights, packages, warned };
}

const kinds = (items: readonly PackageItem[] | undefined) => items?.map((item) => item.kind);

describe('what a list is made of, read before it is shown (stage 10, part 32a)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the flights of every group of the list, the biggest first, and the package of every offer, at once', async () => {
    const { service, flights, packages } = serviceWith({});
    const crystal = offerOf(3, '271', '2027-01-26');
    const list = [offerOf(1, '8534', '2027-01-07'), crystal, offerOf(2, '8534', '2027-01-07')];

    const facts = await service.listFacts(list, 1_000, { ask: true });

    expect(flights).toEqual(['0x1', '0x3']);
    expect(packages).toEqual(['0x1', '0x3', '0x2']);
    expect(facts.groups.map((group) => group.offerIds)).toEqual([
      [list[0]!.id, list[2]!.id],
      [crystal.id],
    ]);
    expect(facts.groups[1]).toMatchObject({ checkIn: '2027-01-26', checkOut: '2026-12-29' });
    expect(facts.groups[0]?.flights.there?.[0]?.airline).toBe('Air Astana');
    expect(kinds(facts.items.get(crystal.id))).toEqual(['flight', 'hotel']);
  });

  it('asks LIST_FLIGHT_GROUPS_MAX groups and LIST_PACKAGES_MAX packages at most', async () => {
    const { service, flights, packages } = serviceWith({});
    const list = Array.from({ length: 10 }, (_, at) =>
      offerOf(at + 1, '8534', `2027-01-${String(at + 1).padStart(2, '0')}`),
    );

    const facts = await service.listFacts(list, 1_000, { ask: true });

    expect(flights).toHaveLength(LIST_FLIGHT_GROUPS_MAX);
    expect(packages).toHaveLength(LIST_PACKAGES_MAX);
    expect(facts.items.size).toBe(LIST_PACKAGES_MAX);
    expect(facts.items.has(list[9]!.id)).toBe(false);
  });

  it('takes the package of contents already read and keeps a package 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { service, packages } = serviceWith({});
    const read = offerOf(1);
    const other = offerOf(2);
    await service.forOffer(read, 1_000);

    const first = await service.listFacts([read, other], 1_000, { ask: true });
    const again = await service.listFacts([read, other], 1_000, { ask: true });
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_TTL_MS + 1);
    await service.listFacts([other], 1_000, { ask: true });

    expect(packages).toEqual(['0x2', '0x2']);
    expect(kinds(first.items.get(read.id))).toEqual(['insurance']);
    expect(kinds(again.items.get(other.id))).toEqual(['flight', 'hotel']);
  });

  it('asks nothing when it may not: only what is known', async () => {
    const { service, flights, packages } = serviceWith({});

    const facts = await service.listFacts([offerOf(1)], 1_000, { ask: false });

    expect(flights).toEqual([]);
    expect(packages).toEqual([]);
    expect(facts).toEqual({ groups: [], items: new Map() });
  });

  it('remembers a failure a minute: no package, its code logged, the lists of that minute do not ask again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    let fail: 'null' | 'throw' = 'null';
    const { service, packages, warned } = serviceWith({
      packages: () => (fail === 'null' ? Promise.resolve(null) : Promise.reject(new Error('boom'))),
    });
    const one = offerOf(1);

    expect((await service.listFacts([one], 1_000, { ask: true })).items.size).toBe(0);
    await service.listFacts([one], 1_000, { ask: true });
    vi.setSystemTime(Date.now() + OFFER_CONTENTS_RETRY_MS + 1);
    fail = 'throw';
    expect((await service.listFacts([one], 1_000, { ask: true })).items.size).toBe(0);

    expect(packages).toEqual(['0x1', '0x1']);
    expect(warned).toEqual([
      { offerId: one.id, code: 'failed' },
      { offerId: one.id, code: 'internal' },
    ]);
  });

  it('waits the time of a list at most; a package that comes later is kept for the next list', async () => {
    let answered: (items: SupplierPackageItem[]) => void = () => undefined;
    const { service, packages } = serviceWith({
      packages: () => new Promise((resolve) => (answered = resolve)),
    });
    const one = offerOf(1);

    expect((await service.listFacts([one], 10, { ask: true })).items.size).toBe(0);
    answered(PACKAGE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const later = await service.listFacts([one], 10, { ask: true });

    expect(packages).toEqual(['0x1']);
    expect(kinds(later.items.get(one.id))).toEqual(['flight', 'hotel']);
  });
});
