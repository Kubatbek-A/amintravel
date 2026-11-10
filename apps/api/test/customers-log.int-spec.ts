import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { customerNotes, customers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

describe('the log of the card of a customer', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let customerId: string;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    customerId = customer!.id;
  });

  afterAll(async () => {
    await db.delete(customerNotes).where(eq(customerNotes.customerId, customerId));
    await db.delete(customers).where(eq(customers.id, customerId));
    await app.close();
  });

  it('names ids, counts and marks, and never a tag, a note or the words about the source', async () => {
    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/customers/${customerId}`,
      headers: { cookie: manager.cookie },
      payload: { tags: ['секретная-метка'], source: 'ad', sourceNote: 'секретная-реклама' },
    });
    expect(patch.statusCode).toBe(200);
    const note = await app.inject({
      method: 'POST',
      url: `/api/customers/${customerId}/notes`,
      headers: { cookie: manager.cookie },
      payload: { text: 'секретная-заметка' },
    });
    expect(note.statusCode).toBe(201);

    const line = capture
      .entries()
      .find((entry) => entry['msg'] === 'customer changed' && entry['customerId'] === customerId);
    expect(line).toMatchObject({ managerId: manager.manager.id, tags: 1, source: true });
    expect(capture.text()).not.toContain('секретная');
  });
});
