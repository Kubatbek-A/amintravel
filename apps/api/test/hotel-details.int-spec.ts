import { setTimeout as sleep } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  vi,
} from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { supplierHotelDetails, suppliers } from '../src/db/schema.js';
import {
  HOTEL_DETAILS_REFUSED_MS,
  HOTEL_DETAILS_RETRY_MS,
  HotelDetails,
} from '../src/search/hotel-details.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type { SupplierState, SuppliersService } from '../src/suppliers/suppliers.service.js';
import type { SupplierHotelDetails, TravelSupplier } from '../src/suppliers/travel-supplier.js';
import { settingsStub } from './support/worker-test-module.js';

const DETAILS: SupplierHotelDetails = {
  externalId: '1001',
  description: 'Первая линия, песчаный пляж.',
  location: 'В 20 км от аэропорта.',
  photos: [
    { url: 'https://img.example/1.jpg', note: 'Корпус' },
    { url: 'https://img.example/2.jpg' },
  ],
  skippedPhotos: 1,
};

type Answer = SupplierHotelDetails | undefined | Error;

/** An adapter with descriptions whose answers the test gives: the next one per request. */
function scriptedAdapter() {
  const asked: string[] = [];
  const answers: Answer[] = [];
  let delayMs = 0;
  const adapter = {
    capabilities: new Set(['hotelDetails']),
    getHotelDetails: async (hotelId: string) => {
      asked.push(hotelId);
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      if (delayMs > 0) await sleep(delayMs);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  } as unknown as TravelSupplier;
  return {
    adapter,
    asked,
    answer: (...next: Answer[]) => {
      answers.splice(0, answers.length, ...next);
    },
    delay: (ms: number) => {
      delayMs = ms;
    },
  };
}

describe('HotelDetails (stage 5, part 6)', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompas: string;
  let script: ReturnType<typeof scriptedAdapter>;
  let configured: boolean;
  let warnings: { fields: Record<string, unknown>; message: string }[];
  let service: HotelDetails;

  const hotel = (hotelExternalId = '1001') => ({ supplierId: kompas, hotelExternalId });
  const switchDetails = (on: boolean) =>
    db.update(suppliers).set({ hotelDetails: on }).where(eq(suppliers.id, kompas));
  const rows = () =>
    db
      .select({
        externalId: supplierHotelDetails.externalId,
        status: supplierHotelDetails.status,
        description: supplierHotelDetails.description,
      })
      .from(supplierHotelDetails)
      .where(eq(supplierHotelDetails.supplierId, kompas))
      .orderBy(supplierHotelDetails.externalId);
  /** Makes the rows of the supplier older than a week. */
  const age = () =>
    db
      .update(supplierHotelDetails)
      .set({ fetchedAt: sql`now() - interval '8 days'` })
      .where(eq(supplierHotelDetails.supplierId, kompas));

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    const [row] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
  });

  beforeEach(async () => {
    await db.delete(supplierHotelDetails);
    await switchDetails(true);
    script = scriptedAdapter();
    configured = true;
    warnings = [];
    const supplierService = {
      findById: (id: string) =>
        Promise.resolve(id === kompas ? ({ id, code: 'kompas' } as SupplierState) : undefined),
      adapterFor: () => (configured ? script.adapter : undefined),
    } as unknown as SuppliersService;
    service = new HotelDetails(
      db,
      supplierService,
      {
        warn: (fields: Record<string, unknown>, message: string) => {
          warnings.push({ fields, message });
        },
      },
      // No pairs and no pages here (stage 6, part 5c): the supplier's API alone, as in stage 5.
      { canonical: (ref) => Promise.resolve(ref) },
      {
        pageUrl: () => Promise.resolve(null),
        read: () => Promise.reject(new Error('not used by this test')),
        queueRead: () => Promise.reject(new Error('not used by this test')),
      },
      settingsStub({}),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await db.delete(supplierHotelDetails);
    await switchDetails(false);
    await pool.end();
  });

  it('is off for a supplier whose descriptions are switched off, asking it nothing', async () => {
    await switchDetails(false);
    script.answer(DETAILS);

    expect(await service.forOffer(hotel(), 1_000)).toEqual({ status: 'off' });
    expect(script.asked).toEqual([]);
  });

  it('is off for a supplier that is switched off, its descriptions on or not', async () => {
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, kompas));
    try {
      script.answer(DETAILS);

      expect(await service.forOffer(hotel(), 1_000)).toEqual({ status: 'off' });
      expect(script.asked).toEqual([]);
    } finally {
      await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.id, kompas));
    }
  });

  it('is off when the supplier is not configured', async () => {
    configured = false;

    expect(await service.forOffer(hotel(), 1_000)).toEqual({ status: 'off' });
    expect(await rows()).toEqual([]);
  });

  it('asks the supplier once and answers from the table for a week, then asks again', async () => {
    script.answer(DETAILS, { ...DETAILS, description: 'Обновлено.' });

    const first = await service.forOffer(hotel(), 1_000);
    const second = await service.forOffer(hotel(), 1_000);
    await age();
    const third = await service.forOffer(hotel(), 1_000);

    expect(first).toEqual({
      status: 'found',
      description: 'Первая линия, песчаный пляж.',
      location: 'В 20 км от аэропорта.',
      transfer: null,
      address: null,
      amenities: [],
      photos: [
        { url: 'https://img.example/1.jpg', note: 'Корпус' },
        { url: 'https://img.example/2.jpg' },
      ],
      fetchedAt: expect.any(Date) as Date,
      source: 'supplier',
      rooms: [],
      notes: null,
    });
    expect(second).toEqual(first);
    expect(third).toMatchObject({ status: 'found', description: 'Обновлено.' });
    expect(script.asked).toEqual(['1001', '1001']);
    expect(await rows()).toEqual([
      { externalId: '1001', status: 'found', description: 'Обновлено.' },
    ]);
  });

  it('`kept` never asks the supplier: what the table has, else unavailable (stage 10, part 90)', async () => {
    script.answer(DETAILS);

    expect(await service.forOffer(hotel(), 1_000, 'kept')).toEqual({ status: 'unavailable' });
    expect(script.asked).toEqual([]);
    await service.forOffer(hotel(), 1_000);
    await age();
    expect(await service.forOffer(hotel(), 1_000, 'kept')).toMatchObject({
      status: 'found',
      description: 'Первая линия, песчаный пляж.',
    });
    expect(script.asked).toEqual(['1001']);
  });

  it('keeps «nothing» as an answer too, and does not ask again for it within the week', async () => {
    script.answer(undefined, { photos: [], skippedPhotos: 2 });

    expect(await service.forOffer(hotel('1001'), 1_000)).toEqual({ status: 'none' });
    expect(await service.forOffer(hotel('1002'), 1_000)).toEqual({ status: 'none' });
    expect(await service.forOffer(hotel('1001'), 1_000)).toEqual({ status: 'none' });
    expect(script.asked).toEqual(['1001', '1002']);
    expect(await rows()).toEqual([
      { externalId: '1001', status: 'none', description: null },
      { externalId: '1002', status: 'none', description: null },
    ]);
  });

  it('waits no longer than it is given, and the request goes on to fill the table', async () => {
    script.answer(DETAILS);
    script.delay(300);

    const started = performance.now();
    const late = await service.forOffer(hotel(), 50);
    const waited = performance.now() - started;
    await sleep(500);
    const after = await service.forOffer(hotel(), 50);

    expect(late).toEqual({ status: 'unavailable' });
    expect(waited).toBeLessThan(250);
    expect(after).toMatchObject({ status: 'found', description: DETAILS.description });
    expect(script.asked).toEqual(['1001']);
  });

  it('asks once for the callers that come at the same time', async () => {
    script.answer(DETAILS);
    script.delay(100);

    const both = await Promise.all([
      service.forOffer(hotel(), 1_000),
      service.forOffer(hotel(), 1_000),
    ]);

    expect(both.map((one) => one.status)).toEqual(['found', 'found']);
    expect(script.asked).toEqual(['1001']);
  });

  it('after a failure gives the old description, and asks again only after a pause', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    script.answer(DETAILS);
    await service.forOffer(hotel(), 1_000);
    await age();
    script.answer(
      new SupplierError({ code: 'unavailable', action: 'Hotels_DETAILS', httpStatus: 503 }),
    );

    const failed = await service.forOffer(hotel(), 1_000);
    const paused = await service.forOffer(hotel(), 1_000);
    vi.setSystemTime(Date.now() + HOTEL_DETAILS_RETRY_MS + 1_000);
    script.answer({ ...DETAILS, description: 'Снова.' });
    const again = await service.forOffer(hotel(), 1_000);

    expect(failed).toMatchObject({ status: 'found', description: DETAILS.description });
    expect(paused).toEqual(failed);
    expect(again).toMatchObject({ status: 'found', description: 'Снова.' });
    expect(script.asked).toEqual(['1001', '1001', '1001']);
    expect(warnings).toEqual([
      {
        fields: { supplierId: kompas, hotel: '1001', code: 'unavailable' },
        message: 'hotel details not read',
      },
    ]);
  });

  it('answers unavailable after a failure when there is nothing kept', async () => {
    script.answer(new SupplierError({ code: 'timeout', action: 'Hotels_DETAILS' }));

    expect(await service.forOffer(hotel(), 1_000)).toEqual({ status: 'unavailable' });
    expect(await rows()).toEqual([]);
  });

  it('leaves a supplier that refuses the method alone for an hour, for every hotel', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    script.answer(
      new SupplierError({ code: 'auth', action: 'Hotels_DETAILS', httpStatus: 403 }),
      DETAILS,
    );

    const refused = await service.forOffer(hotel('1001'), 1_000);
    const other = await service.forOffer(hotel('1002'), 1_000);
    vi.setSystemTime(Date.now() + HOTEL_DETAILS_REFUSED_MS + 1_000);
    const later = await service.forOffer(hotel('1002'), 1_000);

    expect(refused).toEqual({ status: 'unavailable' });
    expect(other).toEqual({ status: 'unavailable' });
    expect(later).toMatchObject({ status: 'found' });
    expect(script.asked).toEqual(['1001', '1002']);
    expect(warnings.map((one) => one.fields['code'])).toEqual(['auth']);
  });

  it('takes our own refusal of a hotel id for that hotel only, not for the supplier', async () => {
    script.answer(new SupplierError({ code: 'bad_request', action: 'Hotels_DETAILS' }), DETAILS);

    expect(await service.forOffer(hotel('x1'), 1_000)).toEqual({ status: 'unavailable' });
    expect(await service.forOffer(hotel('1002'), 1_000)).toMatchObject({ status: 'found' });
  });

  it('keeps the address and the features of a hotel without a description, and gives them from the table (stage 5, part 6b)', async () => {
    const amenities = [
      { group: 'Вид', name: 'Гарантия' },
      { name: 'до пляжа (м)', value: '0' },
    ];
    script.answer({
      externalId: '1117',
      address: 'Bai Dai Area, Phu Quoc',
      amenities,
      photos: [],
      skippedPhotos: 0,
    });

    const first = await service.forOffer(hotel(), 1_000);
    const second = await service.forOffer(hotel(), 1_000);

    expect(first).toEqual({
      status: 'found',
      description: null,
      location: null,
      transfer: null,
      address: 'Bai Dai Area, Phu Quoc',
      amenities,
      photos: [],
      fetchedAt: expect.any(Date) as Date,
      source: 'supplier',
      rooms: [],
      notes: null,
    });
    expect(second).toEqual(first);
    expect(script.asked).toEqual(['1001']);
  });

  it('asks again for a row written before the features were kept (migration 0034)', async () => {
    await db
      .insert(supplierHotelDetails)
      .values({ supplierId: kompas, externalId: '1001', status: 'none' });
    script.answer({
      address: 'ул. Морская',
      amenities: [{ name: 'Бар' }],
      photos: [],
      skippedPhotos: 0,
    });

    const asked = await service.forOffer(hotel(), 1_000);
    const kept = await service.forOffer(hotel(), 1_000);

    expect(asked).toMatchObject({
      status: 'found',
      address: 'ул. Морская',
      amenities: [{ name: 'Бар' }],
    });
    expect(kept).toEqual(asked);
    expect(script.asked).toEqual(['1001']);
  });
});
