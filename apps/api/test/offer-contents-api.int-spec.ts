import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { OfferContentsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { offers, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenOfferContentsApi0123456789';
const DETAILS_DIR = path.join(SAMO_FIXTURES_DIR, 'details');
const read = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(DETAILS_DIR, file), 'utf8')) as unknown;
const BLOCK = 'kompas.block-almaty-phuket';

/**
 * `GET /api/offers/:id/contents` (stage 9, part 5): the package, the flights and the paid extras of
 * an offer of Kompas, over a fake SAMO server answering with the live answers of a block tour.
 */
describe('the package, the flights and the paid extras of an offer', () => {
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompas: string;
  let manager: SignedInManager;

  const get = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });
  /** An offer of Kompas priced in dollars, with its som rate and the id of its currency. */
  const offer = async () => {
    const [id] = await fixtures.offers(kompas);
    await db
      .update(offers)
      .set({
        externalOfferId: `0xC0FFEE${runId}`,
        fxRate: 87.5,
        priceKgs: 87_500,
        raw: { currencyId: '2' },
      })
      .where(eq(offers.id, id!));
    return id!;
  };
  const asked = () => fake.requests.map((request) => request.action).sort();

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    app = await createTestApp({
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-offer-contents-${runId}-`);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    fake.reset();
    await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.id, kompas));
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
  });

  it('gives any manager what the supplier says of the offer, in the currency of its price, asking once', async () => {
    for (const action of ['SearchTour_PACKET', 'FreightMonitor_FREIGHTSBYPACKET']) {
      fake.reply(action, { json: read(`${BLOCK}.${action}.json`) });
    }
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      json: read(`${BLOCK}.SearchTour_ADDITIONAL_SERVICES.usd.json`),
    });
    const id = await offer();

    const first = await get(`/offers/${id}/contents`);
    const second = await get(`/offers/${id}/contents`);

    expect(first.statusCode).toBe(200);
    const body = OfferContentsResponseSchema.parse(first.json());
    expect(body.status).toBe('found');
    expect(body.items?.map((item) => item.kind)).toEqual([
      'flight',
      'transfer',
      'hotel',
      'insurance',
      'excursion',
      'fee',
      'transfer',
      'flight',
    ]);
    expect(body.there?.[0]).toMatchObject({ number: 'VSV 5229', departure: { terminal: 'T2' } });
    expect(body.back?.[0]).toMatchObject({ number: 'VSV 5230' });
    expect(body.extras?.[0]).toMatchObject({ price: 421, currency: 'USD', priceKgs: 36_837.5 });
    expect(second.json()).toEqual(first.json());
    expect(asked()).toEqual([
      'FreightMonitor_FREIGHTSBYPACKET',
      'SearchTour_ADDITIONAL_SERVICES',
      'SearchTour_PACKET',
    ]);
    expect(
      fake.requests.every((request) => request.params['CATCLAIM'] === `0xC0FFEE${runId}`),
    ).toBe(true);
    expect(
      fake.requests.find((request) => request.action === 'SearchTour_ADDITIONAL_SERVICES')!.params[
        'CURRENCY'
      ],
    ).toBe('2');
  });

  it('asks nothing of a supplier switched off', async () => {
    const id = await offer();
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, kompas));

    const res = await get(`/offers/${id}/contents`);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      status: 'off',
      items: null,
      there: null,
      back: null,
      extras: null,
    });
    expect(fake.requests).toHaveLength(0);
  });

  it('answers 404 for no such offer, 400 for a malformed id and 401 without a session', async () => {
    expect((await get('/offers/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f99/contents')).statusCode).toBe(
      404,
    );
    expect((await get('/offers/nope/contents')).statusCode).toBe(400);
    expect((await get(`/offers/${await offer()}/contents`, null)).statusCode).toBe(401);
  });
});
