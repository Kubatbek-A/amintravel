import { inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';

/** Numbers of their own, so no other file's numbers (9965…, 9966…, 9967…) can meet them. */
const tail = () => String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const numberOf = () => `9968${tail()}`;

async function violation(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    const found = findPgError(error);
    return { code: found?.code, constraint: found?.constraint };
  }
  throw new Error('the database accepted the statement');
}

describe('the WhatsApp tables', () => {
  let pool: pg.Pool;
  let db: Db;
  const numbers: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (numbers.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, numbers));
      numbers.length = 0;
    }
    await db.delete(whatsappSession).where(sql`${whatsappSession.name} like 'test-%'`);
  });

  afterAll(async () => {
    await pool.end();
  });

  const contact = (number = numberOf(), lid: string | null = null) => {
    numbers.push(number);
    return db.insert(whatsappContacts).values({ number, lid }).returning();
  };

  it('keeps a listed number with nothing known of it yet', async () => {
    const [row] = await contact();

    expect(row).toMatchObject({ lid: null, preexisting: null });
    expect(row!.checkedAt).toBeInstanceOf(Date);
  });

  it('takes a number only in the stored form of the allow-list', async () => {
    expect(await violation(contact('+996555123456'))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'whatsapp_contacts_number_check',
    });
  });

  it('takes a LID only as its digits, and gives one LID to one number', async () => {
    const lid = `77${tail()}`;
    await contact(numberOf(), lid);

    expect(await violation(contact(numberOf(), `${lid}@lid`))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'whatsapp_contacts_lid_check',
    });
    expect(await violation(contact(numberOf(), lid))).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'whatsapp_contacts_account_lid_key',
    });
  });

  it('keeps one moment of connection per session', async () => {
    const at = new Date('2026-10-10T08:00:00.000Z');
    await db.insert(whatsappSession).values({ name: 'test-session', connectedAt: at });

    expect(
      await violation(db.insert(whatsappSession).values({ name: 'test-session', connectedAt: at })),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'whatsapp_session_pkey' });
  });

  it('gives an outgoing message no typing, no lease and no reaction until they happen', async () => {
    const columns = await db.execute<{ column_name: string; is_nullable: string }>(
      sql`SELECT column_name, is_nullable FROM information_schema.columns
        WHERE table_name = 'messages'
          AND column_name IN ('typing_until', 'sending_until', 'reaction', 'reacted_at')
        ORDER BY column_name`,
    );

    expect(columns.rows).toEqual([
      { column_name: 'reacted_at', is_nullable: 'YES' },
      { column_name: 'reaction', is_nullable: 'YES' },
      { column_name: 'sending_until', is_nullable: 'YES' },
      { column_name: 'typing_until', is_nullable: 'YES' },
    ]);
  });
});
