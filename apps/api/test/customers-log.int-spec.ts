import { CustomerCreateResponseSchema } from '@amin/contracts';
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
    expect(line).toMatchObject({
      managerId: manager.manager.id,
      tags: 1,
      fields: ['tags', 'source', 'sourceNote'],
    });
    expect(capture.text()).not.toContain('секретная');
  });

  it('a change of the profile (stage 10, part 46) names the fields, never their values', async () => {
    const phone = `9969${String(Date.now()).slice(-8)}`;
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/customers/${customerId}`,
      headers: { cookie: manager.cookie },
      payload: {
        name: 'Секретное Имя',
        phones: [`+${phone}`],
        email: 'secret@mail.kg',
        city: 'Секретный город',
        birthday: '1990-01-01',
      },
    });
    expect(response.statusCode).toBe(200);
    const line = capture
      .entries()
      .filter((entry) => entry['msg'] === 'customer changed' && entry['customerId'] === customerId)
      .at(-1);
    expect(line).toMatchObject({
      fields: ['name', 'phones', 'email', 'birthday', 'city'],
      phones: 1,
    });
    const text = capture.text();
    for (const secret of ['Секретное', phone, 'secret@mail', 'Секретный', '1990-01-01']) {
      expect(text).not.toContain(secret);
    }
  });

  it('adding a customer (stage 10, part 46) names the outcome, never the name or the contacts', async () => {
    const phone = `9967${String(Date.now()).slice(-8)}`;
    const response = await app.inject({
      method: 'POST',
      url: '/api/customers',
      headers: { cookie: manager.cookie },
      payload: { name: 'Секретное Имя', phone, instagram: 'secret.name', sourceNote: 'секретная' },
    });
    expect(response.statusCode).toBe(201);
    const id = CustomerCreateResponseSchema.parse(response.json()).customer.customer.id;
    const line = capture
      .entries()
      .find((entry) => entry['msg'] === 'customer added' && entry['customerId'] === id);
    expect(line).toMatchObject({
      managerId: manager.manager.id,
      created: true,
      phone: true,
      instagram: true,
    });
    const text = capture.text();
    expect(text).not.toContain('Секретное');
    expect(text).not.toContain(phone);
    expect(text).not.toContain('secret.name');
    expect(text).not.toContain('секретная');
    await db.delete(customers).where(eq(customers.id, id));
  });
});
