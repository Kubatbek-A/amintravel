import type { TestingModule } from '@nestjs/testing';
import { and, eq, inArray } from 'drizzle-orm';
import type { ResponseOutputItem } from 'openai/resources/responses/responses';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { aiCostUsd, aiModel, WEB_SEARCH_CALL_USD } from '@amin/contracts';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { ModelError } from '../src/ai/model-client.js';
import type { ModelResponse } from '../src/ai/model-client.js';
import { ScriptedModelClient, scriptedUsage } from '../src/ai/scripted-model-client.js';
import { DATABASE } from '../src/db/database.module.js';
import type { Db } from '../src/db/client.js';
import {
  aiRuns,
  hotelFacts,
  hotelLinks,
  hotelMatches,
  offers,
  searches,
  supplierHotelDetails,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { BookingLinkFinder, BOOKING_SEARCH_MODEL } from '../src/hotels/booking-link-finder.js';
import { BadBookingUrlError } from '../src/hotels/booking-url.js';
import { HotelLinkSearch } from '../src/hotels/hotel-link-search.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelsModule } from '../src/hotels/hotels.module.js';
import type { QueueService } from '../src/queue/queue.module.js';
import { SearchStore, type StoredOffer } from '../src/search/search-store.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import {
  createWorkerTestModule,
  settingsStub,
  type TestSettings,
} from './support/worker-test-module.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const QUERY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-12-01', to: '2026-12-01' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [4],
  meals: [],
  stars: [],
};
let counter = 0;

/** The model's answer to the search: `calls` searches of the web, then the JSON of the link. */
function searchAnswer(
  answer: { url: string | null },
  calls = 1,
  results: { url: string; title: string | null; snippet?: string }[] = [],
): ModelResponse {
  counter += 1;
  const output = [
    ...Array.from({ length: calls }, (_, index) => ({
      id: `ws_${counter}_${index}`,
      type: 'web_search_call' as const,
      status: 'completed' as const,
      action: { type: 'search' as const, query: 'hotel booking' },
      // What the search saw (part 5h): the first call carries the pages.
      ...(index === 0
        ? { results: results.map((result) => ({ type: 'text_result', ...result })) }
        : {}),
    })),
    {
      id: `msg_${counter}`,
      type: 'message' as const,
      role: 'assistant' as const,
      status: 'completed' as const,
      content: [{ type: 'output_text' as const, text: JSON.stringify(answer), annotations: [] }],
    },
  ] as ResponseOutputItem[];
  return {
    id: `resp_${counter}`,
    status: 'completed',
    error: null,
    incomplete_details: null,
    output,
    usage: scriptedUsage(900, 40),
  };
}

/** The page of the test hotel at Booking.com and what the search sees of it (stage 10, part 52). */
const PAGE = 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html';
const PAGE_RESULTS = [
  {
    url: 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.en-gb.html?aid=1',
    title: 'Sunny Bay Resort, Antalya (updated prices 2026)',
    snippet:
      'Sunny Bay Resort, Antalya. What’s nearby Lara Beach 350 m Aqualand 2.5 km Closest airports Antalya Airport 14 km Most popular facilities Outdoor swimming pool Free WiFi Family rooms Superior Double Room with Sea View 28 m²',
  },
  {
    url: 'https://www.booking.com/hotel/tr/blue-lagoon-hotel.html',
    title: 'Blue Lagoon Hotel, Antalya (updated prices 2026)',
    snippet: 'Beachfront Konyaalti Beach 50 m Antalya Airport 9 km',
  },
];
const FACTS = {
  beachfront: true,
  beach_distance: '350 m to Lara Beach',
  center_distance: null,
  airport_distance: 'Antalya Airport 14 km',
  nearby: [
    { place: 'Aqualand', distance: '2.5 km' },
    { place: 'Konyaalti Beach', distance: '50 m' },
  ],
  amenities: ['Outdoor swimming pool', 'Free WiFi', 'Casino'],
  rooms: [{ name: 'Superior Double Room with Sea View', size: '28 m²', view: 'Sea View' }],
  built: null,
};

describe('the links of the hotels for the customer (stage 6, part 5c)', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let store: SearchStore;
  let matches: HotelMatches;
  let model: ScriptedModelClient;
  let queued: { queue: string; data: unknown; key: string | undefined }[];
  let settings: TestSettings;
  let logs: { fields: Record<string, unknown>; message: string }[];

  const queue = {
    enqueue: (
      definition: { name: string },
      data: unknown,
      options: { singletonKey?: string } = {},
    ) => {
      queued.push({ queue: definition.name, data, key: options.singletonKey });
      return Promise.resolve('job');
    },
  } as unknown as Pick<QueueService, 'enqueue'>;
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
  };
  const links = () =>
    new HotelLinks(
      db,
      matches,
      queue,
      settingsStub(settings),
      moduleRef.get(SuppliersService),
      logger,
    );
  const search = () =>
    new HotelLinkSearch(
      db,
      new BookingLinkFinder(model),
      new AiRunLog(db),
      settingsStub(settings),
      logger,
    );
  const job = (supplierId: string, externalId: string) => ({ supplierId, externalId });
  const row = (externalId: string, supplierId = ids.kompas) =>
    db
      .select({
        status: hotelLinks.bookingStatus,
        url: hotelLinks.bookingUrl,
        checked: hotelLinks.bookingCheckedAt,
        setBy: hotelLinks.bookingSetBy,
      })
      .from(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, supplierId), eq(hotelLinks.externalId, externalId)))
      .then((rows) => rows[0]);
  /** How often the hotel was shown or opened, and whether just now (stage 10, part 49). */
  const shown = (externalId: string) =>
    db
      .select({ at: hotelLinks.shownAt, count: hotelLinks.shownCount })
      .from(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, ids.kompas), eq(hotelLinks.externalId, externalId)))
      .then(([one]) =>
        one === undefined
          ? undefined
          : { count: one.count, recent: one.at !== null && Date.now() - one.at.getTime() < 60_000 },
      );
  const runs = (source: 'hotel_link' | 'hotel_facts' | 'hotel_question' = 'hotel_link') =>
    db
      .select({
        source: aiRuns.source,
        status: aiRuns.status,
        error: aiRuns.error,
        cost: aiRuns.costUsd,
        steps: aiRuns.steps,
      })
      .from(aiRuns)
      .where(eq(aiRuns.source, source))
      .orderBy(aiRuns.createdAt);
  /** The facts kept of the hotel `9001` (stage 10, part 52). */
  const facts = () =>
    db
      .select({
        status: hotelFacts.status,
        source: hotelFacts.source,
        page: hotelFacts.pageUrl,
        facts: hotelFacts.facts,
        answer: hotelFacts.answer,
        seen: hotelFacts.seen,
        readAt: hotelFacts.readAt,
      })
      .from(hotelFacts)
      .then((rows) => rows);
  /** The hotel `9001` with a page found at Booking.com. */
  const withPage = (url = PAGE) =>
    db
      .update(hotelLinks)
      .set({ bookingStatus: 'found', bookingUrl: url, bookingCheckedAt: new Date() })
      .where(and(eq(hotelLinks.supplierId, ids.kompas), eq(hotelLinks.externalId, '9001')));

  /** A search of the test with an offer of Kompas (the hotel `9001`, its page known) and one of Crystal Bay (`9501`, the twin). */
  async function storeOffers(): Promise<{ kompas: StoredOffer; crystal: StoredOffer }> {
    const offer = (
      supplierId: string,
      hotelExternalId: string,
      hotelKey: string,
      extra: Record<string, unknown>,
    ) => ({
      supplierId,
      externalOfferId: `0x${hotelExternalId}`,
      request: {
        departureId: supplierId === ids.kompas ? '1' : '7',
        countryId: supplierId === ids.kompas ? '6' : '60',
        hotelId: hotelExternalId,
        checkIn: '2026-12-01',
        nights: 7,
        adults: 2,
        childrenAges: [4],
        currencyId: '11',
      },
      hotelExternalId,
      hotelName: 'Sunny Bay Resort',
      resortExternalId: '50',
      resortName: 'Анталья',
      stars: 4,
      category: '****',
      room: 'STD',
      meal: 'AI',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [4],
      price: 700,
      currency: 'USD',
      priceKgs: null,
      fxRate: null,
      hotelAvailability: 'yes' as const,
      flightThere: 'yes' as const,
      flightBack: 'yes' as const,
      instantConfirmation: null,
      raw: extra,
      hotelKey,
    });
    const saved = await store.save({
      query: QUERY,
      queryHash: `links-${(counter += 1)}`,
      partial: false,
      supplierResults: [],
      durationMs: 1,
      offers: [
        offer(ids.kompas, '9001', `${ids.kompas}:9001`, {
          hotelUrl:
            'https://kompastour.com/hotel_redirect.php?redirect_url=/turkey/antalya/sunny_bay_resort/',
        }),
        offer(ids.crystalbay, '9501', `${ids.kompas}:9001`, {}),
      ],
    });
    const [kompas, crystal] = await store.page(saved.id, 1, 10);
    return { kompas: kompas!, crystal: crystal! };
  }

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [HotelsModule, SearchCoreModule] });
    db = moduleRef.get<Db>(DATABASE);
    store = moduleRef.get(SearchStore);
    matches = moduleRef.get(HotelMatches);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((r) => r.code === 'kompas')!.id,
      crystalbay: rows.find((r) => r.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '9001',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Sunny Bay Resort',
        latinName: 'Sunny Bay Resort',
        stars: '****',
        starGroupKeys: [],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9501',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Sunny Bay Hotel & Resort 4*',
        stars: '4*',
        starGroupKeys: [],
      },
    ]);
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '9501',
      twinSupplierId: ids.kompas,
      twinExternalId: '9001',
      score: 0.95,
    });
  });

  afterAll(async () => {
    await db.delete(hotelMatches);
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(inArray(aiRuns.source, ['hotel_link', 'hotel_facts']));
    await db.delete(offers);
    await db.delete(searches);
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, ids.kompas), eq(supplierHotels.externalId, '9001')));
    await db
      .delete(supplierHotels)
      .where(
        and(eq(supplierHotels.supplierId, ids.crystalbay), eq(supplierHotels.externalId, '9501')),
      );
    await moduleRef.close();
  });

  beforeEach(async () => {
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(inArray(aiRuns.source, ['hotel_link', 'hotel_facts']));
    model = new ScriptedModelClient();
    queued = [];
    logs = [];
    settings = {
      // Stage 10, part 108: the requests to Booking.com on, as before it; a test of its own.
      'hotels.bookingRequests': true,
      'hotels.bookingLinks': true,
      'hotels.bookingDailyLimit': 50,
      'ai.dailyBudgetUsd': 100,
      // The readings of the pages of the hotels shown (stage 10, part 61): a test of their own.
      'hotels.kompasPages': false,
    };
  });

  it('gives the results of a search their links — the page at Kompas for a hotel not searched yet, the tour from the offer — and queues one search per hotel', async () => {
    const { kompas, crystal } = await storeOffers();

    const found = await links().linksFor([kompas, crystal], { ensure: true });

    const page = 'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/';
    expect(found.get(kompas.id)).toEqual({
      hotel: page,
      tour: expect.stringContaining(
        'https://kompastour.com/kg/rus/tours/turkey/sunny_bay_resort/?tours_from_id=1&tours_to_id=6&',
      ) as string,
    });
    expect(found.get(kompas.id)!.tour).toContain(
      'hotel%5B0%5D=9001&currency=11&price_from=&price_to=&tour_id=0x9001&town_from_name=',
    );
    // The twin: the same page, the tour at Kompas without the currency and the tour of Kompas.
    expect(found.get(crystal.id)!.hotel).toBe(page);
    expect(found.get(crystal.id)!.tour).toContain(
      '/kg/rus/tours/turkey/sunny_bay_resort/?tours_from_id=1&tours_to_id=6&',
    );
    expect(found.get(crystal.id)!.tour).not.toContain('tour_id=');
    expect(found.get(crystal.id)!.tour).not.toContain('currency=');
    expect(queued).toEqual([
      {
        queue: 'hotel.link',
        data: { supplierId: ids.kompas, externalId: '9001' },
        key: `${ids.kompas}:9001`,
      },
    ]);
    expect((await row('9001'))?.status).toBe('pending');

    queued = [];
    await links().linksFor([kompas]);
    expect(queued).toEqual([]);
    settings['hotels.bookingLinks'] = false;
    await links().linksFor([kompas], { ensure: true });
    expect(queued).toEqual([]);
  });

  it('finds the page at Booking.com by the title the search saw, keeps it for the pair, and records the pass with the cost of the search', async () => {
    const { kompas, crystal } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    model.script(
      searchAnswer(
        { url: 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.ru.html?aid=1' },
        2,
        [
          {
            url: 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.ru.html?aid=1',
            title: 'Sunny Bay Resort, Antalya (updated prices 2026)',
            snippet: '8.6 Rated: Fabulous 8.6 – based on 1,204 reviews',
          },
          { url: 'https://www.booking.com/region/tr/antalya.html', title: 'Hotels in Antalya' },
        ],
      ),
    );

    const outcome = await search().run(job(ids.kompas, '9001'));

    expect(outcome).toEqual({ outcome: 'found:booking' });
    expect(await row('9001')).toMatchObject({
      status: 'found',
      url: 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html',
      setBy: null,
    });
    // The rating of the guests the search engine keeps (part 5i), for the pair too.
    const ratings = await links().ratingsFor([kompas, crystal]);
    expect(ratings.get(kompas.id)).toEqual({ score: 8.6, reviews: 1204 });
    expect(ratings.get(crystal.id)).toEqual({ score: 8.6, reviews: 1204 });
    const [run] = await runs();
    const model6 = aiModel(BOOKING_SEARCH_MODEL)!;
    expect(run).toMatchObject({ source: 'hotel_link', status: 'replied', error: null, steps: 1 });
    expect(run!.cost).toBeCloseTo(
      aiCostUsd(model6, {
        inputTokens: 900,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 40,
      }) +
        2 * WEB_SEARCH_CALL_USD,
      8,
    );
    const [request] = model.requests;
    expect(request).toMatchObject({
      model: BOOKING_SEARCH_MODEL,
      store: false,
      tools: [{ type: 'web_search', filters: { allowed_domains: ['booking.com'] } }],
      include: ['web_search_call.results', 'web_search_call.action.sources'],
    });
    expect(JSON.stringify(request)).toContain('Sunny Bay Resort');
    expect(JSON.stringify(request)).toContain('Турция');
    const found = await links().linksFor([kompas, crystal]);
    expect(found.get(kompas.id)!.hotel).toBe(
      'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html',
    );
    expect(found.get(crystal.id)!.hotel).toBe(
      'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html',
    );
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'done_before' });
    expect(model.requests).toHaveLength(1);
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('booking.com/hotel');
      expect(JSON.stringify(log)).not.toContain('Sunny Bay');
    }
  });

  it('searches Booking.com only, and never takes an address the search did not see (part 5i)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    model.script(
      searchAnswer({ url: 'https://www.booking.com/hotel/tr/sunny-bay-resort.html' }, 1),
    );

    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'none' });
    expect(model.requests).toHaveLength(1);
    expect(JSON.stringify(model.requests[0]!.tools)).toContain('"booking.com"');
    expect(JSON.stringify(model.requests)).not.toContain('trip.com');
    expect((await links().ratingsFor([kompas])).size).toBe(0);
  });

  it('refuses a page of another country or another hotel, keeps «none» for no page, and leaves a pass cut short pending', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });

    model.script(
      searchAnswer({ url: 'https://www.booking.com/hotel/th/sunny-bay-resort.html' }, 1, [
        {
          url: 'https://www.booking.com/hotel/th/sunny-bay-resort.html',
          title: 'Sunny Bay Resort, Phuket (updated prices 2026)',
        },
      ]),
    );
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({
      outcome: 'rejected:booking_country_differs',
    });
    expect((await row('9001'))?.status).toBe('rejected');

    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingCheckedAt: null });
    model.script(
      searchAnswer({ url: 'https://www.booking.com/hotel/tr/blue-lagoon-hotel.html' }, 1, [
        {
          url: 'https://www.booking.com/hotel/tr/blue-lagoon-hotel.html',
          title: 'Blue Lagoon Hotel, Antalya (updated prices 2026)',
        },
      ]),
    );
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({
      outcome: 'rejected:booking_name_differs',
    });

    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingCheckedAt: null });
    model.script(searchAnswer({ url: null }, 0));
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'none' });
    expect((await row('9001'))?.status).toBe('none');

    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingCheckedAt: null });
    model.script({
      ...searchAnswer({ url: null }),
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
    });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'failed:incomplete' });
    expect((await row('9001'))?.status).toBe('pending');
    model.script(new ModelError('unauthorized', { status: 401 }));
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({
      outcome: 'failed:model_unauthorized',
    });
    expect((await runs()).map((run) => [run.status, run.error])).toEqual([
      ['replied', null],
      ['replied', null],
      ['replied', null],
      ['failed', 'incomplete'],
      ['failed', 'model_unauthorized'],
    ]);
  });

  it('names the hotels still to be searched and queues the night’s searches: of the hotels shown or opened in 30 days, the most shown first (part 5h; stage 10, part 49)', async () => {
    const { kompas, crystal } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    expect(await shown('9001')).toEqual({ count: 1, recent: true });
    // The twin stands for the same hotel; the card of a tour counts as shown; the panel's search not.
    await links().linksFor([kompas, crystal], { ensure: true });
    await links().linksOf(crystal);
    await links().linksFor([kompas]);
    expect(await shown('9001')).toEqual({ count: 3, recent: true });

    expect(await links().pendingSearches([kompas, crystal])).toEqual([job(ids.kompas, '9001')]);
    // A hotel shown more often, one shown 31 days ago and one never: the most shown first, the
    // others not at all.
    await db.insert(hotelLinks).values([
      { supplierId: ids.kompas, externalId: '9002', shownAt: new Date(), shownCount: 5 },
      {
        supplierId: ids.kompas,
        externalId: '9003',
        shownAt: new Date(Date.now() - 31 * DAY_MS),
        shownCount: 9,
      },
      { supplierId: ids.kompas, externalId: '9004' },
    ]);
    queued = [];
    expect(await links().queueBackfill(10)).toBe(2);
    expect(queued.map((one) => [one.queue, one.data])).toEqual([
      ['hotel.link', job(ids.kompas, '9002')],
      ['hotel.link', job(ids.kompas, '9001')],
    ]);
    queued = [];
    expect(await links().queueBackfill(1)).toBe(1);
    expect(queued.map((one) => one.data)).toEqual([job(ids.kompas, '9002')]);
    expect(await links().queueBackfill(0)).toBe(0);

    settings['hotels.bookingLinks'] = false;
    expect(await links().pendingSearches([kompas])).toEqual([]);
    expect(await links().queueBackfill(10)).toBe(0);
    settings['hotels.bookingLinks'] = true;
    await db.update(hotelLinks).set({ bookingStatus: 'none' });
    expect(await links().pendingSearches([kompas])).toEqual([]);
  });

  it('reads in the background the page at Kompas of a hotel shown, not read in 30 days, and at night those of the hotels shown in 30 days (stage 10, part 61)', async () => {
    settings['hotels.kompasPages'] = true;
    settings['hotels.bookingLinks'] = false;
    const { kompas, crystal } = await storeOffers();
    await links().linksFor([kompas, crystal], { ensure: true });
    // The pair stands for one hotel: one reading of its page.
    expect(queued).toEqual([
      { queue: 'hotel.page', data: job(ids.kompas, '9001'), key: `${ids.kompas}:9001` },
    ]);
    // Read 10 days ago: not again; read 31 days ago: again.
    await db.insert(supplierHotelDetails).values({
      supplierId: ids.kompas,
      externalId: '9001',
      status: 'found',
      photos: [{ url: 'https://kompastour.com/a.jpg' }],
      fetchedAt: new Date(Date.now() - 10 * DAY_MS),
      source: 'page',
    });
    queued = [];
    await links().linksFor([kompas], { ensure: true });
    expect(queued).toEqual([]);
    expect(await links().queuePageBackfill(10)).toBe(0);
    await db
      .update(supplierHotelDetails)
      .set({ fetchedAt: new Date(Date.now() - 31 * DAY_MS) })
      .where(eq(supplierHotelDetails.externalId, '9001'));
    await links().linksFor([kompas], { ensure: true });
    expect(queued.map((one) => one.queue)).toEqual(['hotel.page']);

    // The night: the hotels shown in 30 days with a page, the most shown first; not one without a
    // page, nor one shown 31 days ago.
    await db.insert(hotelLinks).values([
      {
        supplierId: ids.kompas,
        externalId: '9002',
        shownAt: new Date(),
        shownCount: 5,
        pageUrl: 'https://kompastour.com/kg/rus/country/turkey/antalya/x/',
        pageSource: 'sitemap',
      },
      { supplierId: ids.kompas, externalId: '9003', shownAt: new Date(), shownCount: 9 },
      {
        supplierId: ids.kompas,
        externalId: '9004',
        shownAt: new Date(Date.now() - 31 * DAY_MS),
        shownCount: 9,
        pageUrl: 'https://kompastour.com/kg/rus/country/turkey/antalya/y/',
        pageSource: 'sitemap',
      },
    ]);
    queued = [];
    expect(await links().queuePageBackfill(10)).toBe(2);
    expect(queued.map((one) => [one.queue, one.data])).toEqual([
      ['hotel.page', job(ids.kompas, '9002')],
      ['hotel.page', job(ids.kompas, '9001')],
    ]);
    expect(await links().queuePageBackfill(1)).toBe(1);
    settings['hotels.kompasPages'] = false;
    queued = [];
    expect(await links().queuePageBackfill(10)).toBe(0);
    await links().linksFor([kompas], { ensure: true });
    expect(queued).toEqual([]);
    await db.delete(supplierHotelDetails).where(eq(supplierHotelDetails.externalId, '9001'));
  });

  it('searches nothing past the daily limit of searches, past the daily limit of the AI, or when switched off', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    model.script(searchAnswer({ url: null }));

    settings['hotels.bookingDailyLimit'] = 0;
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'limit' });
    settings['hotels.bookingDailyLimit'] = 50;
    settings['ai.dailyBudgetUsd'] = 1;
    await db.insert(aiRuns).values({
      conversationId: null,
      source: 'test_chat',
      model: 'gpt-6-luna',
      effort: 'low',
      costUsd: 1.5,
      status: 'failed',
      error: 'budget',
      finishedAt: new Date(),
    });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'budget' });
    settings['ai.dailyBudgetUsd'] = 100;
    settings['hotels.bookingLinks'] = false;
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    settings['hotels.bookingLinks'] = true;
    expect(await search().run(job(ids.kompas, '9999'))).toEqual({ outcome: 'no_row' });
    expect(model.requests).toHaveLength(0);
    expect((await row('9001'))?.status).toBe('pending');
    await db.delete(aiRuns).where(eq(aiRuns.source, 'test_chat'));
  });

  it('asks Booking.com nothing while «Запросы к Booking.com» is off: no search, no read, no job; what is kept is given (stage 10, part 108)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    queued = [];
    settings['hotels.bookingRequests'] = false;

    // The links of the results: the page at Kompas, no search put in the queue, nothing to wait for.
    const found = await links().linksFor([kompas], { ensure: true });
    expect(found.get(kompas.id)!.hotel).toBe(
      'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/',
    );
    expect(queued).toEqual([]);
    expect(await links().pendingSearches([kompas])).toEqual([]);
    expect(await links().queueBackfill(10)).toBe(0);
    expect(await links().factsToRead([kompas])).toEqual([]);
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(model.requests).toHaveLength(0);
    expect((await row('9001'))?.status).toBe('pending');

    // A page found before: given as it is; its facts are not read anew.
    await withPage();
    expect((await links().linksFor([kompas], { ensure: true })).get(kompas.id)!.hotel).toBe(PAGE);
    expect(await links().factsToRead([kompas])).toEqual([]);
    expect(queued).toEqual([]);
    expect(model.requests).toHaveLength(0);
  });

  it('searches for the hotels of the list only while the day’s AI spend is under half the budget; a hotel shown to a customer — to the whole budget (stage 10, part 76)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    settings['ai.dailyBudgetUsd'] = 1;
    const spend = async (costUsd: number) => {
      await db.delete(aiRuns).where(eq(aiRuns.source, 'test_chat'));
      await db.insert(aiRuns).values({
        conversationId: null,
        source: 'test_chat',
        model: 'gpt-6-luna',
        effort: 'low',
        costUsd,
        status: 'failed',
        error: 'budget',
        finishedAt: new Date(),
      });
    };
    const listJob = { ...job(ids.kompas, '9001'), list: true as const };

    await spend(0.6);
    expect(await search().run(listJob)).toEqual({ outcome: 'budget' });
    expect(model.requests).toHaveLength(0);
    expect((await row('9001'))?.status).toBe('pending');

    model.script(searchAnswer({ url: null }));
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'none' });
    expect(model.requests).toHaveLength(1);
    model.requests.length = 0;
    await db.update(hotelLinks).set({ bookingStatus: 'pending' });

    await spend(0.3);
    model.script(searchAnswer({ url: null }));
    expect(await search().run(listJob)).toEqual({ outcome: 'none' });
    expect(model.requests).toHaveLength(1);

    settings['ai.dailyBudgetUsd'] = 100;
    await db.delete(aiRuns).where(eq(aiRuns.source, 'test_chat'));
  });

  it('reads the facts of a hotel of its page at Booking.com once, keeps what the page says, for the pair, in a pass of its own (stage 10, part 52)', async () => {
    const { kompas, crystal } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    await withPage();
    expect(await links().factsToRead([kompas, crystal])).toEqual([job(ids.kompas, '9001')]);
    model.script(searchAnswer(FACTS as never, 2, PAGE_RESULTS));

    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'found' });

    const [kept] = await facts();
    expect(kept).toMatchObject({ status: 'found', source: 'booking', page: PAGE });
    // Of this hotel's page only: the beach mark and the 50 m are another hotel's, the casino nowhere.
    expect(kept!.facts).toEqual({
      beachfront: false,
      beach: '350 m',
      center: null,
      airport: '14 km',
      nearby: [{ place: 'Aqualand', distance: '2.5 km' }],
      amenities: ['Outdoor swimming pool', 'Free WiFi'],
      rooms: [{ name: 'Superior Double Room with Sea View', size: '28 m²', view: 'Sea View' }],
      built: null,
    });
    expect(JSON.parse(kept!.answer!)).toEqual(FACTS);
    expect(kept!.seen.results).toEqual([
      { url: PAGE_RESULTS[0]!.url, title: PAGE_RESULTS[0]!.title, own: true },
      { url: PAGE_RESULTS[1]!.url, title: PAGE_RESULTS[1]!.title, own: false },
    ]);
    expect(kept!.seen.evidence.map((one) => one.fact)).toEqual([
      'beach',
      'airport',
      'nearby',
      'nearby',
    ]);
    // The pair has them; the facts are of the page in force.
    const both = await links().factsFor([kompas, crystal]);
    expect(both.get(kompas.id)?.beach).toBe('350 m');
    expect(both.get(crystal.id)?.airport).toBe('14 km');
    // A pass of its own: the tokens and two searches.
    const [run] = await runs('hotel_facts');
    expect(run).toMatchObject({ source: 'hotel_facts', status: 'replied', error: null });
    expect(run!.cost).toBeCloseTo(
      aiCostUsd(aiModel(BOOKING_SEARCH_MODEL)!, {
        inputTokens: 900,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 40,
      }) +
        2 * WEB_SEARCH_CALL_USD,
      8,
    );
    expect(await runs('hotel_link')).toEqual([]);
    const [request] = model.requests;
    expect(request).toMatchObject({
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: 'low' },
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: ['booking.com'] },
          search_context_size: 'high',
        },
      ],
      include: ['web_search_call.results'],
    });
    expect(JSON.stringify(request)).toContain(PAGE);
    expect(JSON.stringify(request)).toContain('Sunny Bay Resort');

    // Read once: fresh for 90 days, then read again.
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'fresh' });
    expect(model.requests).toHaveLength(1);
    expect(await links().factsToRead([kompas])).toEqual([]);
    await db.update(hotelFacts).set({ readAt: new Date(Date.now() - 91 * DAY_MS) });
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);
    // Old facts are given until new ones are read.
    expect((await links().factsFor([kompas])).get(kompas.id)?.beach).toBe('350 m');
    model.script(searchAnswer({ ...FACTS, beach_distance: null } as never, 1, PAGE_RESULTS));
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'found' });
    expect((await links().factsFor([kompas])).get(kompas.id)?.beach).toBeNull();
    expect(await facts()).toHaveLength(1);

    // Another page set by a manager: the facts of the old one are not its.
    await links().setBookingUrl(
      kompas,
      'https://www.booking.com/hotel/tr/sunny-bay-hotel.html',
      null,
    );
    expect((await links().factsFor([kompas])).size).toBe(0);
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('booking.com/hotel');
      expect(JSON.stringify(log)).not.toContain('Sunny Bay');
    }
  });

  it('searches the page first when the hotel has none, then reads; another hotel’s page only — rejected, tried again in 14 days (stage 10, part 52)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    // The page is still to be searched: the facts wait for it.
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);
    model.script(
      searchAnswer({ url: PAGE_RESULTS[0]!.url }, 1, [PAGE_RESULTS[0]!]),
      searchAnswer(FACTS as never, 1, [PAGE_RESULTS[1]!]),
    );

    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({
      outcome: 'rejected:no_page',
    });

    expect((await row('9001'))?.url).toBe(PAGE);
    expect(await runs('hotel_link')).toHaveLength(1);
    expect((await facts()).map((one) => [one.status, one.facts])).toEqual([
      [
        'rejected',
        {
          beachfront: false,
          beach: null,
          center: null,
          airport: null,
          nearby: [],
          amenities: [],
          rooms: [],
          built: null,
        },
      ],
    ]);
    expect((await links().factsFor([kompas])).size).toBe(0);
    expect(await links().factsToRead([kompas])).toEqual([]);
    await db.update(hotelFacts).set({ readAt: new Date(Date.now() - 15 * DAY_MS) });
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);

    // No page found: nothing to read.
    await db.update(hotelLinks).set({ bookingStatus: 'none', bookingUrl: null });
    expect(await links().factsToRead([kompas])).toEqual([]);
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'no_page' });
    expect(model.requests).toHaveLength(2);
  });

  it('counts the reads in the daily limit of the searches, reads ahead in half of it, and nothing past the AI’s limit, switched off or failed (stage 10, part 52)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    await withPage();
    settings['hotels.bookingDailyLimit'] = 2;
    model.script(searchAnswer({ url: null }, 1));
    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingUrl: null });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'none' });
    await withPage();

    // One pass of the two today: ahead — half the limit, spent; asked — one left.
    expect(await search().readFacts(job(ids.kompas, '9001'), { ahead: true })).toEqual({
      outcome: 'limit',
    });
    model.script(searchAnswer(FACTS as never, 1, PAGE_RESULTS));
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'found' });
    // The read counts for the searches of the links too.
    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingUrl: null });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'limit' });
    await withPage();
    await db.delete(hotelFacts);
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'limit' });

    settings['hotels.bookingDailyLimit'] = 50;
    settings['ai.dailyBudgetUsd'] = 0;
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'budget' });
    settings['ai.dailyBudgetUsd'] = 100;
    settings['hotels.bookingLinks'] = false;
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(await links().factsToRead([kompas])).toEqual([]);
    settings['hotels.bookingLinks'] = true;

    model.script(new ModelError('unauthorized', { status: 401 }));
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({
      outcome: 'failed:model_unauthorized',
    });
    model.script({
      ...searchAnswer(FACTS as never, 1, PAGE_RESULTS),
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
    });
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({
      outcome: 'failed:incomplete',
    });
    expect(await facts()).toEqual([]);
    expect((await runs('hotel_facts')).map((run) => [run.status, run.error])).toEqual([
      ['replied', null],
      ['failed', 'model_unauthorized'],
      ['failed', 'incomplete'],
    ]);
    expect(await search().readFacts(job(ids.kompas, '9999'))).toEqual({ outcome: 'no_row' });
  });

  it('answers a question about the hotel in the web: the quotes the results show under their own address, a pass of its own in the daily limit (stage 10, part 90)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    await withPage();
    const SITE = 'https://www.sunnybay.example/en/about/';
    model.script(
      searchAnswer(
        {
          quotes: [
            { text: 'The resort was fully renovated in 2023.', url: SITE },
            // Not in the text of the result: made up.
            { text: 'Free entry to Aqualand for every guest.', url: SITE },
            // An address the search did not see.
            { text: 'The resort was fully renovated in 2023.', url: 'https://other.example/' },
          ],
        } as never,
        2,
        [
          {
            url: SITE,
            title: 'About Sunny Bay Resort',
            snippet: 'Welcome. The resort was fully  renovated in 2023. Two pools.',
          },
        ],
      ),
    );

    expect(await search().askWeb(job(ids.kompas, '9001'), 'Когда был ремонт?')).toEqual({
      outcome: 'found',
      quotes: [{ text: 'The resort was fully renovated in 2023.', url: SITE }],
    });
    const [request] = model.requests;
    expect(request).toMatchObject({
      model: BOOKING_SEARCH_MODEL,
      store: false,
      tools: [{ type: 'web_search', search_context_size: 'medium' }],
      include: ['web_search_call.results'],
    });
    expect(JSON.stringify(request)).toContain('Когда был ремонт?');
    expect(JSON.stringify(request)).toContain('Sunny Bay Resort');
    const [run] = await runs('hotel_question');
    expect(run).toMatchObject({ source: 'hotel_question', status: 'replied', error: null });
    expect(run!.cost).toBeCloseTo(
      aiCostUsd(aiModel(BOOKING_SEARCH_MODEL)!, {
        inputTokens: 900,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 40,
      }) +
        2 * WEB_SEARCH_CALL_USD,
      8,
    );

    // It counts in the daily limit of the searches; switched off with the links; no row — nothing.
    settings['hotels.bookingDailyLimit'] = 1;
    expect(await search().askWeb(job(ids.kompas, '9001'), 'А пляж?')).toEqual({
      outcome: 'limit',
      quotes: [],
    });
    settings['hotels.bookingDailyLimit'] = 50;
    settings['hotels.bookingLinks'] = false;
    expect(await search().askWeb(job(ids.kompas, '9001'), 'А пляж?')).toMatchObject({
      outcome: 'off',
    });
    settings['hotels.bookingLinks'] = true;
    expect(await search().askWeb(job(ids.kompas, '9999'), 'А пляж?')).toMatchObject({
      outcome: 'no_row',
    });
  });

  it('takes a manager’s link, normalized, or none — and then the worker searches no more', async () => {
    const { kompas, crystal } = await storeOffers();

    const set = await links().setBookingUrl(
      crystal,
      'https://booking.com/hotel/tr/anything-at-all.en-gb.html?x=1',
      null,
    );

    expect(set).toEqual({
      customer: 'https://www.booking.com/hotel/tr/anything-at-all.html',
      booking: 'https://www.booking.com/hotel/tr/anything-at-all.html',
      bookingStatus: 'manual',
      page: null,
      tour: null,
      pageRejected: null,
    });
    expect((await row('9001'))?.status).toBe('manual');
    queued = [];
    await links().linksFor([kompas], { ensure: true });
    expect(queued).toEqual([]);
    await expect(
      links().setBookingUrl(kompas, 'https://www.booking.com/searchresults.html', null),
    ).rejects.toBeInstanceOf(BadBookingUrlError);
    // Booking.com only (part 5i): a page at Trip.com is refused.
    await expect(
      links().setBookingUrl(
        kompas,
        'https://us.trip.com/hotels/antalya-hotel-detail-77/sunny-bay-resort/',
        null,
      ),
    ).rejects.toBeInstanceOf(BadBookingUrlError);
    const cleared = await links().setBookingUrl(kompas, null, null);
    const page = 'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/';
    expect(cleared).toMatchObject({ customer: page, booking: null, bookingStatus: 'none', page });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'done_before' });
  });
});
