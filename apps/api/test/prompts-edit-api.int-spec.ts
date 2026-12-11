import { ApiErrorSchema, PromptsErrorCode, PromptVersionSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { PromptsStore } from '../src/ai/prompts-store.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import { type PromptKey, prompts } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * An edit of a prompt in the «AI» section when nothing changed, or when another administrator
 * changed it meanwhile (stage 5, part 1: `baseVersion` of `POST /api/prompts/:key/versions`). A
 * database of its own, migrated: these tests change the prompts.
 */
describe('an edit of a prompt that changes nothing or comes second', () => {
  const log = createLogCapture();
  let name: string;
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let other: SignedInManager;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    await runMigrations(database.url);
    app = await createTestApp({
      databaseUrl: database.url,
      logLevel: 'info',
      logDestination: log.destination,
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    other = await signIn(app, { role: 'admin' });
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase(inject('adminUrl'), name);
  });

  const edit = (key: PromptKey, body: object, as: SignedInManager = admin) =>
    app.inject({
      method: 'POST',
      url: `/api/prompts/${key}/versions`,
      headers: { cookie: as.cookie },
      payload: body,
    });

  const versionsOf = async (key: PromptKey) =>
    (
      await db
        .select({ version: prompts.version, active: prompts.active })
        .from(prompts)
        .where(eq(prompts.key, key))
        .orderBy(prompts.version)
    ).map((row) => [row.version, row.active]);

  const activeText = async (key: PromptKey) =>
    (
      await db
        .select({ content: prompts.content })
        .from(prompts)
        .where(and(eq(prompts.key, key), eq(prompts.active, true)))
    )[0]!.content;

  it('adds no version for a text the same as the active one: answers with the active one (200)', async () => {
    const content = await activeText('system.agency');

    const res = await edit('system.agency', { content, baseVersion: 1 });

    expect(res.statusCode).toBe(200);
    expect(PromptVersionSchema.parse(res.json())).toMatchObject({
      key: 'system.agency',
      version: 1,
      active: true,
      content,
      createdBy: null,
    });
    expect(await versionsOf('system.agency')).toEqual([[1, true]]);
    const line = log.entries().find((entry) => entry['msg'] === 'prompt unchanged');
    expect(line).toMatchObject({ key: 'system.agency', version: 1, actorId: admin.manager.id });
    expect(JSON.stringify(line)).not.toContain('не заполнены');
  });

  it('refuses an edit started from a version that is no longer the active one (409) and writes nothing', async () => {
    // The style's second version is of migration 0058 (stage 10, part 12), the third of 0064
    // (part 25), the fourth of 0068 (part 30), the fifth of 0077 (part 37a), the sixth of 0078
    // (part 38), the seventh of 0126 (part 95).
    const first = await edit('system.style', { content: 'Сначала спроси бюджет.', baseVersion: 7 });
    expect(first.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(first.json())).toMatchObject({ version: 8, active: true });

    // The other administrator opened the text at version 7 too.
    const second = await edit(
      'system.style',
      { content: 'Сначала спроси даты.', baseVersion: 7 },
      other,
    );

    expect(second.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(second.json()).code).toBe(PromptsErrorCode.changed);
    expect(await versionsOf('system.style')).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, false],
      [7, false],
      [8, true],
    ]);
    expect(await activeText('system.style')).toBe('Сначала спроси бюджет.');
    const refused = log
      .entries()
      .find(
        (entry) =>
          entry['msg'] === 'prompt change refused' && entry['actorId'] === other.manager.id,
      );
    expect(refused).toMatchObject({
      key: 'system.style',
      reason: 'PromptConflictError',
      baseVersion: 7,
    });
    expect(JSON.stringify(log.entries())).not.toContain('спроси даты');
  });

  it('refuses an edit of the text that was there before going back to an earlier version', async () => {
    // The second version is of migration 0064 (stage 10, part 25), the third of 0068 (part 30).
    const added = await edit('service.handoff', { content: 'Передаю менеджеру.', baseVersion: 3 });
    expect(added.statusCode).toBe(201);
    await app.get(PromptsStore).activate('service.handoff', 1);

    const late = await edit('service.handoff', { content: 'Передаю вас.', baseVersion: 4 });

    expect(late.statusCode).toBe(409);
    expect(await versionsOf('service.handoff')).toEqual([
      [1, true],
      [2, false],
      [3, false],
      [4, false],
    ]);
  });

  it('lets exactly one of two edits of the same version at once through', async () => {
    // The fifth version is of migration 0064 (stage 10, part 25), the sixth of 0126 (part 95).
    const results = await Promise.all([
      edit('system.channel.whatsapp', { content: 'Пиши коротко.', baseVersion: 6 }),
      edit('system.channel.whatsapp', { content: 'Пиши подробно.', baseVersion: 6 }, other),
    ]);

    expect(results.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, false],
      [7, true],
    ]);
  });

  it('refuses a version that was never there, and takes an edit without one as before', async () => {
    expect(
      (await edit('service.greeting', { content: 'Привет!', baseVersion: null })).statusCode,
    ).toBe(409);
    expect(
      (await edit('service.greeting', { content: 'Привет!', baseVersion: 0 })).statusCode,
    ).toBe(400);
    // The first version, the owner's greeting of migration 0047 (stage 6, part 5l), its short
    // dashes of 0064 (stage 10, part 25) and its plain Kyrgyz of 0068 (part 30).
    expect((await versionsOf('service.greeting')).length).toBe(4);

    // A tab of the panel opened before the release sends no `baseVersion`.
    const old = await edit('service.greeting', { content: 'Привет!' });

    expect(old.statusCode).toBe(201);
    expect(PromptVersionSchema.parse(old.json())).toMatchObject({ version: 5, active: true });
  });
});
