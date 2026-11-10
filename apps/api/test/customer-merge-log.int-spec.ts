import { CUSTOMER_MERGE_WORD } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  customerMerges,
  customerNotes,
  customers,
  customerIdentities,
  customerTags,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

describe('the log of a merge of customers', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let survivorId: string;
  let otherId: string;

  const post = (id: string, other: string) =>
    app.inject({
      method: 'POST',
      url: `/api/customers/${id}/merge`,
      headers: { cookie: manager.cookie },
      payload: { otherId: other, confirm: CUSTOMER_MERGE_WORD },
    });

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'admin' });
    const [survivor] = await db
      .insert(customers)
      .values({ name: 'секретное-имя-1', phone: '996555987651' })
      .returning({ id: customers.id });
    const [other] = await db
      .insert(customers)
      .values({ name: 'секретное-имя-2', manualName: 'секретное-имя-3' })
      .returning({ id: customers.id });
    survivorId = survivor!.id;
    otherId = other!.id;
    await db.insert(customerTags).values({ customerId: otherId, tag: 'секретная-метка' });
    await db.insert(customerIdentities).values({
      customerId: otherId,
      channel: 'instagram',
      kind: 'instagram',
      externalId: 'zernio:секретный-диалог',
    });
  });

  afterAll(async () => {
    await db.delete(customerNotes).where(eq(customerNotes.customerId, survivorId));
    await db.delete(customerMerges).where(eq(customerMerges.intoCustomerId, survivorId));
    await db.delete(customers).where(inArray(customers.id, [survivorId, otherId]));
    await app.close();
  });

  it('names who, which records and how many rows: never a name, a number or a tag', async () => {
    const response = await post(survivorId, otherId);
    expect(response.statusCode).toBe(200);

    const line = capture.entries().find((entry) => entry['msg'] === 'customers merged');
    expect(line).toMatchObject({
      managerId: manager.manager.id,
      customerId: survivorId,
      mergedCustomerId: otherId,
      tags: 1,
      identities: 1,
    });
    expect(capture.text()).not.toContain('секретн');
    expect(capture.text()).not.toContain('996555987651');
  });

  it('writes a refusal with its code and no data', async () => {
    const response = await post(survivorId, survivorId);
    expect(response.statusCode).toBe(400);
    const line = capture.entries().find((entry) => entry['msg'] === 'customer merge refused');
    expect(line).toMatchObject({ managerId: manager.manager.id, reason: 'same' });
  });
});
