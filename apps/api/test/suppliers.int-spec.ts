import type { INestApplicationContext } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import { createLogCapture } from './support/log-capture.js';
import { createTestApp } from './support/create-test-app.js';

/** Obviously fake, and recognisable in anything it might leak into. */
const TOKEN = 'fake-samo-token-SUPPLIERS-LEAKCHECK';

// One web application for the whole file: the logger is created once per process.
describe('SuppliersService', () => {
  const capture = createLogCapture();
  let fake: FakeSamoServer;
  let app: NestFastifyApplication;
  let service: SuppliersService;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    // Kompas (1) is configured and points at the fake; Crystal Bay (2) has no variables.
    app = await createTestApp({
      logLevel: 'debug',
      logDestination: capture.destination,
      env: { SUPPLIER_1_BASE_URL: fake.baseUrl, SUPPLIER_1_API_TOKEN: TOKEN },
    });
    service = app.get(SuppliersService);
  });

  // After every test, whatever its order: nothing the application logged holds the token.
  afterEach(() => {
    expect(capture.text()).not.toContain('LEAKCHECK');
  });

  afterAll(async () => {
    await app.close();
    await fake.close();
  });

  it('lists both suppliers with their state: configured by the environment, enabled by the row', async () => {
    const list = await service.list();

    expect(list).toEqual([
      {
        id: expect.any(String) as string,
        code: 'kompas',
        name: 'Kompas',
        adapter: 'samo',
        envIndex: 1,
        enabled: true,
        configured: true,
      },
      {
        id: expect.any(String) as string,
        code: 'crystalbay',
        name: 'Crystal Bay',
        adapter: 'samo',
        envIndex: 2,
        enabled: true,
        configured: false,
      },
      {
        id: expect.any(String) as string,
        code: 'voyager',
        name: 'Voyager',
        adapter: 'samo',
        envIndex: 3,
        enabled: true,
        configured: false,
      },
    ]);
  });

  it('finds a supplier by id and by code', async () => {
    const kompas = await service.findByCode('kompas');

    expect(kompas?.code).toBe('kompas');
    expect(await service.findById(kompas!.id)).toEqual(kompas);
    expect(await service.findByCode('nobody')).toBeUndefined();
    expect(await service.findById('01890a5d-ac96-774b-bcce-b302099a8057')).toBeUndefined();
  });

  it('gives the adapter of a configured supplier, which calls its own address with its token', async () => {
    const kompas = (await service.findByCode('kompas'))!;

    const departures = await service.adapterFor(kompas)!.listDepartures();

    expect(departures).toEqual([
      { externalId: '2', name: 'Москва', latinName: 'Moscow' },
      { externalId: '16', name: 'Санкт-Петербург', latinName: 'St. Peterburg' },
    ]);
    expect(fake.requests.at(-1)?.action).toBe('SearchTour_TOWNFROMS');
    const lines = capture.entries().filter((entry) => entry.msg === 'supplier request');
    expect(lines.at(-1)).toMatchObject({
      level: 20,
      context: 'SupplierClient',
      supplier: 'kompas',
      action: 'SearchTour_TOWNFROMS',
      outcome: 'ok',
    });
  });

  it('keeps one adapter per supplier, so its limit holds for the whole process', async () => {
    const kompas = (await service.findByCode('kompas'))!;

    expect(service.adapterFor(kompas)).toBe(service.adapterFor((await service.list())[0]!));
  });

  it('gives no adapter for a supplier whose variables are not set', async () => {
    const crystalbay = (await service.findByCode('crystalbay'))!;

    expect(service.adapterFor(crystalbay)).toBeUndefined();
  });

  it('reads enabled from the database every time', async () => {
    const db = app.get<Db>(DATABASE);
    await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.code, 'crystalbay'));
    try {
      expect((await service.findByCode('crystalbay'))?.enabled).toBe(false);
    } finally {
      await db.update(suppliers).set({ enabled: true }).where(eq(suppliers.code, 'crystalbay'));
    }
    expect((await service.findByCode('crystalbay'))?.enabled).toBe(true);
  });

  it('is available to the worker as well', async () => {
    let worker: INestApplicationContext | undefined;
    try {
      worker = await createWorkerApp(
        loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', DATABASE_URL: inject('databaseUrl') }),
      );
      const fromWorker = worker.get(SuppliersService);

      expect((await fromWorker.list()).map((s) => [s.code, s.configured])).toEqual([
        ['kompas', false],
        ['crystalbay', false],
        ['voyager', false],
      ]);
    } finally {
      await worker?.close();
    }
  });

  it('gives the worker the suppliers its environment configures, and their adapters', async () => {
    let worker: INestApplicationContext | undefined;
    try {
      worker = await createWorkerApp(
        loadConfig({
          NODE_ENV: 'test',
          LOG_LEVEL: 'silent',
          DATABASE_URL: inject('databaseUrl'),
          SUPPLIER_1_BASE_URL: fake.baseUrl,
          SUPPLIER_1_API_TOKEN: TOKEN,
        }),
      );
      const fromWorker = worker.get(SuppliersService);

      expect((await fromWorker.list()).map((s) => [s.code, s.configured])).toEqual([
        ['kompas', true],
        ['crystalbay', false],
        ['voyager', false],
      ]);
      const kompas = (await fromWorker.findByCode('kompas'))!;
      const requestsBefore = fake.requests.length;
      expect(await fromWorker.adapterFor(kompas)!.listDepartures()).toHaveLength(2);
      expect(fake.requests.length).toBe(requestsBefore + 1);
    } finally {
      await worker?.close();
    }
  });

  it('closes the connections of its adapters when the application stops (stage 10, part 44)', async () => {
    const worker = await createWorkerApp(
      loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'silent',
        DATABASE_URL: inject('databaseUrl'),
        SUPPLIER_1_BASE_URL: fake.baseUrl,
        SUPPLIER_1_API_TOKEN: TOKEN,
      }),
    );
    const fromWorker = worker.get(SuppliersService);
    const kompas = (await fromWorker.findByCode('kompas'))!;
    await fromWorker.adapterFor(kompas)!.listDepartures();
    const open = fake.openConnections;

    await worker.close();

    const until = performance.now() + 1_000;
    while (fake.openConnections > open - 1 && performance.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(fake.openConnections).toBe(open - 1);
  });
});
