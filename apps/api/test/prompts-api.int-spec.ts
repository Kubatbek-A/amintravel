import {
  ApiErrorSchema,
  PROMPT_CONTENT_MAX as CONTRACT_CONTENT_MAX,
  PROMPT_KEYS as CONTRACT_KEYS,
  PROMPT_VERSIONS_PAGE_SIZE,
  PromptListResponseSchema,
  PromptVersionSchema,
  PromptVersionsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { AGENCY_UAE } from '../src/ai/prompt-additions.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import { managers, PROMPT_CONTENT_MAX, PROMPT_KEYS, prompts } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/**
 * `GET /api/prompts`, `GET /api/prompts/:key/versions(/:version)`, `POST /api/prompts/:key/versions`,
 * `POST /api/prompts/:key/activate` (stage 4, part 5). A database of its own, migrated: the prompts
 * are shared by every file of the run, and these tests change them.
 */
describe('the prompts of the «AI» section', () => {
  const log = createLogCapture();
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({
      databaseUrl: database.url,
      logLevel: 'info',
      logDestination: log.destination,
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const call = (
    method: 'GET' | 'POST',
    url: string,
    options: { as?: SignedInManager | null; body?: object } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? admin).cookie },
      ...(options.body === undefined ? {} : { payload: options.body }),
    });

  it('agrees with the table on the keys and the longest text', () => {
    expect([...CONTRACT_KEYS]).toEqual([...PROMPT_KEYS]);
    expect(CONTRACT_CONTENT_MAX).toBe(PROMPT_CONTENT_MAX);
  });

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });

    for (const [method, url, body] of [
      ['GET', '/prompts', undefined],
      ['GET', '/prompts/system.role/versions', undefined],
      ['GET', '/prompts/system.role/versions/1', undefined],
      ['POST', '/prompts/system.role/versions', { content: 'Текст' }],
      ['POST', '/prompts/system.role/activate', { version: 1 }],
    ] as const) {
      const refused = await call(method, url, { as: manager, ...(body && { body }) });
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await call(method, url, { as: null, ...(body && { body }) })).statusCode).toBe(401);
    }
  });

  it('lists every key with its active version: the second of the text after a lead (migration 0026), the agency’s rules first (migration 0029)', async () => {
    const res = await call('GET', '/prompts');

    expect(res.statusCode).toBe(200);
    const list = PromptListResponseSchema.parse(res.json());
    expect(list.prompts.map((prompt) => prompt.key)).toEqual([...PROMPT_KEYS]);
    const agency = list.prompts[0]!;
    expect(agency).toMatchObject({ key: 'system.agency', versions: 1, active: { version: 1 } });
    expect(agency.active!.content).toContain('ещё не заполнены');
    expect(agency.active!.createdBy).toBeNull();
    const role = list.prompts.find((prompt) => prompt.key === 'system.role')!;
    // Migration 0050 (stage 9, part 1): the role's second version; 0058 (stage 10, part 12): the
    // third; 0064 (part 25): the fourth.
    expect(role).toMatchObject({ versions: 4, active: { key: 'system.role', version: 4 } });
    expect(role.active!.content).toContain('довести клиента до заявки');
    expect(role.active!.length).toBe(role.active!.content.length);
    expect(role.active!.createdBy).toBeNull();
    const afterLead = list.prompts.find((prompt) => prompt.key === 'service.after_lead')!;
    expect(afterLead).toMatchObject({ versions: 2, active: { version: 2, active: true } });
    expect(afterLead.active!.content).toContain('reply_promise');
  });

  it('adds a version written by the administrator and goes back to an earlier one', async () => {
    const added = await call('POST', '/prompts/service.handoff/versions', {
      body: { content: 'Передаю ваш вопрос менеджеру.' },
    });

    expect(added.statusCode).toBe(201);
    // The second version is of migration 0064 (stage 10, part 25), the third of 0068 (part 30).
    expect(PromptVersionSchema.parse(added.json())).toMatchObject({
      key: 'service.handoff',
      version: 4,
      active: true,
      content: 'Передаю ваш вопрос менеджеру.',
      createdBy: admin.manager.name,
    });
    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(4);

    const back = await call('POST', '/prompts/service.handoff/activate', { body: { version: 1 } });

    expect(back.statusCode).toBe(200);
    expect(PromptVersionSchema.parse(back.json())).toMatchObject({ version: 1, active: true });
    expect((await app.get(PromptsStore).active()).get('service.handoff')?.version).toBe(1);
    const second = PromptVersionSchema.parse(
      (await call('GET', '/prompts/service.handoff/versions/4')).json(),
    );
    expect(second).toMatchObject({ active: false, content: 'Передаю ваш вопрос менеджеру.' });
    const lines = log.entries().filter((entry) => String(entry['msg']).startsWith('prompt '));
    expect(lines.map((entry) => [entry['msg'], entry['key'], entry['version']])).toEqual([
      ['prompt version added', 'service.handoff', 4],
      ['prompt version activated', 'service.handoff', 1],
    ]);
    expect(JSON.stringify(lines)).not.toContain('Передаю');
  });

  it('pages the history of a key newest first, without the texts', async () => {
    const store = app.get(PromptsStore);
    // Seven fewer than a page (stage 10, part 49: 0092 is the twenty-first version of the
    // migrations; part 51: 0093 the twenty-second; part 52: 0095 the twenty-third; 0096 the twenty-fourth;
    // part 60: 0108 the twenty-fifth; part 71: 0121 the twenty-sixth; part 90: 0123 the twenty-seventh; part 92: 0124 the twenty-eighth; part 93: 0125 the twenty-ninth; part 95: 0126 the thirtieth): the two pages stay of 20.
    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE - 10; index += 1) {
      await store.addVersion('system.sales', `Версия ${index + 2}`, admin.manager.id);
    }

    const first = PromptVersionsResponseSchema.parse(
      (await call('GET', '/prompts/system.sales/versions')).json(),
    );
    const second = PromptVersionsResponseSchema.parse(
      (await call('GET', `/prompts/system.sales/versions?before=${first.nextBefore}`)).json(),
    );

    expect(first.versions.map((version) => version.version)).toEqual(
      // 0081 (stage 10, part 41): the eighteenth version of the migrations; 0082 (part 42): the
      // nineteenth.
      // 0089 (part 47): the twentieth; 0092 (part 49): the twenty-first; 0093 (part 51): the
      // twenty-second; 0095 (part 52): the twenty-third; 0096 (part 52): the twenty-fourth; 0108
      // (part 60): the twenty-fifth; 0121 (part 71): the twenty-sixth; 0123 (part 90): the twenty-seventh;
      // 0124 (part 92): the twenty-eighth; 0125 (part 93): the twenty-ninth; 0126 (part 95): the thirtieth.
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 40 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 11'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(21);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25), the tenth of 0066 (part 27), the eleventh of 0069 (part 31), the
    // twelfth of 0071 (part 32c), the thirteenth of 0072 (part 34b), the fourteenth of 0073 (part
    // 34c), the fifteenth of 0074 (part 35a), the sixteenth of 0075 (part 35b), the seventeenth of
    // 0079 (part 39).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 20, active: false }),
        expect.objectContaining({ version: 19, active: false }),
        expect.objectContaining({ version: 18, active: false }),
        expect.objectContaining({ version: 17, active: false }),
        expect.objectContaining({ version: 16, active: false }),
        expect.objectContaining({ version: 15, active: false }),
        expect.objectContaining({ version: 14, active: false }),
        expect.objectContaining({ version: 13, active: false }),
        expect.objectContaining({ version: 12, active: false }),
        expect.objectContaining({ version: 11, active: false }),
        expect.objectContaining({ version: 10, active: false }),
        expect.objectContaining({ version: 9, active: false }),
        expect.objectContaining({ version: 8, active: false }),
        expect.objectContaining({ version: 7, active: false }),
        expect.objectContaining({ version: 6, active: false }),
        expect.objectContaining({ version: 5, active: false }),
        expect.objectContaining({ version: 4, active: false }),
        expect.objectContaining({ version: 3, active: false }),
        expect.objectContaining({ version: 2, active: false }),
        expect.objectContaining({ version: 1, active: false }),
      ],
      nextBefore: null,
    });
    expect(JSON.stringify(first)).not.toContain('Версия');
  });

  it('refuses an unknown key or version, an empty or too long text', async () => {
    expect((await call('GET', '/prompts/system.secret/versions')).statusCode).toBe(404);
    expect((await call('GET', '/prompts/system.role/versions/99')).statusCode).toBe(404);
    expect((await call('GET', '/prompts/system.role/versions/0')).statusCode).toBe(400);
    expect((await call('GET', '/prompts/system.role/versions/99999999999')).statusCode).toBe(400);
    expect((await call('GET', '/prompts/system.role/versions?before=99999999999')).statusCode).toBe(
      400,
    );
    expect(
      (await call('POST', '/prompts/system.role/activate', { body: { version: 99999999999 } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call('POST', '/prompts/system.role/activate', { body: { version: 99 } })).statusCode,
    ).toBe(404);
    for (const content of ['', '  \n ', 'я'.repeat(PROMPT_CONTENT_MAX + 1), 'a\u0000b']) {
      const refused = await call('POST', '/prompts/system.role/versions', { body: { content } });
      expect(refused.statusCode).toBe(400);
    }
    const [role] = await db
      .select({ version: prompts.version })
      .from(prompts)
      .where(and(eq(prompts.key, 'system.role'), eq(prompts.active, true)));
    // The role's fourth version is of migration 0064 (stage 10, part 25).
    expect(role?.version).toBe(4);
  });

  it('refuses an administrator who lost the role on the way', async () => {
    const demoted = await signIn(app, { role: 'admin' });
    await db.update(managers).set({ role: 'manager' }).where(eq(managers.id, demoted.manager.id));

    const refused = await call('POST', '/prompts/system.role/versions', {
      as: demoted,
      body: { content: 'Новая роль' },
    });

    expect(refused.statusCode).toBe(403);
  });

  it('leaves the text after a lead as an administrator had made it before migration 0026', async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    const client = new pg.Client({ connectionString: database.url });
    await client.connect();
    try {
      // As if an administrator had written version 2 before 0026 came: 0026 and the migrations
      // after it are pending again.
      await client.query(
        "UPDATE prompts SET content = 'Свой текст администратора' WHERE key = 'service.after_lead' AND version = 2",
      );
      // The rules of the sales short: run again from an old migration, each of them adds its block
      // once more, and the text of a fresh database would come over the 20 000 characters of a
      // prompt (stage 10, part 52: the 0095 block of the facts of a hotel).
      await client.query(
        "UPDATE prompts SET content = 'Свои правила продаж.' WHERE key = 'system.sales' AND active",
      );
      const reopened = await reopenMigrationsFrom(client, '0026_after_lead_prompt');

      expect(await runMigrations(database.url)).toEqual({ applied: reopened });

      const { rows } = await client.query<{ version: number; active: boolean; content: string }>(
        "SELECT version, active, content FROM prompts WHERE key = 'service.after_lead' ORDER BY version",
      );
      expect(rows.map((row) => [row.version, row.active])).toEqual([
        [1, false],
        [2, true],
      ]);
      expect(rows[1]!.content).toBe('Свой текст администратора');
    } finally {
      await client.end();
    }
  });

  it('gives the agency’s rules their first version once: migration 0029 run again changes nothing', async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    const client = new pg.Client({ connectionString: database.url });
    await client.connect();
    try {
      // As if an administrator had written version 2 before 0029 ran again.
      await client.query(
        "INSERT INTO prompts (key, version, content) VALUES ('system.agency', 2, 'Офис в Бишкеке')",
      );
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.agency'");
      await client.query(
        "UPDATE prompts SET active = true WHERE key = 'system.agency' AND version = 2",
      );
      // The rules of the sales short: run again from an old migration, each of them adds its block
      // once more, and the text of a fresh database would come over the 20 000 characters of a
      // prompt (stage 10, part 52: the 0095 block of the facts of a hotel).
      await client.query(
        "UPDATE prompts SET content = 'Свои правила продаж.' WHERE key = 'system.sales' AND active",
      );
      const reopened = await reopenMigrationsFrom(client, '0029_agency_prompt');

      expect(await runMigrations(database.url)).toEqual({ applied: reopened });

      const { rows } = await client.query<{ version: number; active: boolean; content: string }>(
        "SELECT version, active, content FROM prompts WHERE key = 'system.agency' ORDER BY version",
      );
      // Migration 0134 (stage 10, part 110) adds the block of the UAE to the administrator's text.
      expect(rows.map((row) => [row.version, row.active])).toEqual([
        [1, false],
        [2, false],
        [3, true],
      ]);
      expect(rows[1]!.content).toBe('Офис в Бишкеке');
      expect(rows[2]!.content).toBe(`Офис в Бишкеке\n\n${AGENCY_UAE}`);
    } finally {
      await client.end();
    }
  });
});
