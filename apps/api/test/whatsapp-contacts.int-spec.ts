import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { lidKey, WhatsAppContacts } from '../src/channels/whatsapp/whatsapp-contacts.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';

const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;
const lidOf = () => `66${tail()}${tail()}`.slice(0, 15);

describe('what the platform knows of the listed WhatsApp numbers', () => {
  let pool: pg.Pool;
  let db: Db;
  let contacts: WhatsAppContacts;
  const numbers: string[] = [];
  const number = () => {
    const created = numberOf();
    numbers.push(created);
    return created;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    contacts = new WhatsAppContacts(db);
  });

  afterEach(async () => {
    await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
    numbers.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps the LID and the mark of a number, and finds the number by its LID', async () => {
    const [phone, lid] = [number(), lidOf()];

    await contacts.save({ number: phone, lid, preexisting: true });

    expect(await contacts.contactOf(phone)).toEqual({ lid, preexisting: true });
    expect(await contacts.numberOfLid(lid)).toBe(phone);
    expect((await contacts.lids()).get(lidKey(1, lid))).toBe(phone);
    expect(await contacts.numberOfLid(lidOf())).toBeUndefined();
  });

  it('gives a LID to the number WAHA named last, taking it from the one before', async () => {
    const [first, second, lid] = [number(), number(), lidOf()];
    await contacts.save({ number: first, lid, preexisting: false });

    await contacts.save({ number: second, lid, preexisting: null });

    expect(await contacts.numberOfLid(lid)).toBe(second);
    expect(await contacts.contactOf(first)).toEqual({ lid: undefined, preexisting: false });
  });

  it('forgets the numbers the allow-list no longer has', async () => {
    const [kept, dropped] = [number(), number()];
    await contacts.save({ number: kept, lid: null, preexisting: null });
    await contacts.save({ number: dropped, lid: lidOf(), preexisting: null });

    await contacts.keepOnly([kept]);

    expect((await contacts.all()).map((row) => row.number)).toContain(kept);
    expect(await contacts.contactOf(dropped)).toBeUndefined();
  });

  it('keeps the first moment the session worked, and forgets everything once unlinked', async () => {
    const phone = number();
    await contacts.save({ number: phone, lid: lidOf(), preexisting: true });
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));
    await contacts.markConnected(new Date('2026-10-11T08:00:00Z'));

    expect(await contacts.connectedAt()).toEqual(new Date('2026-10-10T08:00:00Z'));

    await contacts.forget();

    expect(await contacts.connectedAt()).toBeUndefined();
    expect(await contacts.contactOf(phone)).toBeUndefined();
  });

  it('forgets what was learnt before the session waited for a QR code, and keeps what came after', async () => {
    const [before, after] = [number(), number()];
    const unpairedAt = new Date('2026-10-10T09:00:00Z');
    await contacts.markConnected(new Date('2026-10-10T08:00:00Z'));
    await contacts.save({ number: before, lid: lidOf(), preexisting: true });
    await contacts.save({ number: after, lid: lidOf(), preexisting: false });
    // When each was learnt, around the moment the session waited for a QR code.
    const learnt = (phone: string, at: string) =>
      db
        .update(whatsappContacts)
        .set({ checkedAt: new Date(at) })
        .where(eq(whatsappContacts.number, phone));
    await learnt(before, '2026-10-10T08:30:00Z');
    await learnt(after, '2026-10-10T09:00:01Z');

    await contacts.forgetBefore(unpairedAt);

    expect(await contacts.connectedAt()).toBeUndefined();
    expect(await contacts.contactOf(before)).toBeUndefined();
    expect(await contacts.contactOf(after)).toMatchObject({ preexisting: false });

    // A pairing after the moment is kept.
    await contacts.markConnected(new Date('2026-10-10T09:00:05Z'));
    await contacts.forgetBefore(unpairedAt);
    expect(await contacts.connectedAt()).toEqual(new Date('2026-10-10T09:00:05Z'));
  });
});
