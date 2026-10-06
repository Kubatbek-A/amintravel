import type { ManagerRole } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { hashPassword } from '../auth/password.js';
import { type Db, type Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { isUniqueViolation } from '../db/errors.js';
import { type Manager, managers } from '../db/schema.js';

/** The unique index on lower(email): `managers_email_lower_key`. */
const EMAIL_UNIQUE_INDEX = 'managers_email_lower_key';

export class ManagerEmailTakenError extends Error {
  override readonly name = 'ManagerEmailTakenError';
  constructor() {
    super('A manager with this email already exists');
  }
}

export interface NewManagerInput {
  email: string;
  name: string;
  /** The password as issued; stored hashed. The manager must replace it at first login. */
  password: string;
  role: ManagerRole;
}

export interface ManagerChange {
  name?: string;
  role?: ManagerRole;
  active?: boolean;
}

/** Manager accounts: lookups and the writes; the rules of who may change what live in ManagerAccountsService. */
@Injectable()
export class ManagersService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Case-insensitive, through the `lower(email)` index. */
  async findByEmail(email: string): Promise<Manager | undefined> {
    const [manager] = await this.db
      .select()
      .from(managers)
      .where(sql`lower(${managers.email}) = lower(${email})`)
      .limit(1);
    return manager;
  }

  async findById(id: string, executor: Db | Tx = this.db): Promise<Manager | undefined> {
    const [manager] = await executor.select().from(managers).where(eq(managers.id, id)).limit(1);
    return manager;
  }

  /**
   * Every account, active ones first, then by name. The team is a handful of people, so the
   * list is not paged; revisit if it ever grows past a few hundred.
   */
  async list(): Promise<Manager[]> {
    return this.db
      .select()
      .from(managers)
      .orderBy(desc(managers.active), asc(sql`lower(${managers.name})`), asc(managers.id));
  }

  /**
   * Writes the given fields; returns the updated account, or nothing when there is no such id.
   * A change of `role` or `active` goes through ManagerAccountsService only: there it is made
   * under the access lock that keeps an active administrator in place.
   */
  async update(
    managerId: string,
    change: ManagerChange,
    executor: Db | Tx = this.db,
  ): Promise<Manager | undefined> {
    const [manager] = await executor
      .update(managers)
      .set(change)
      .where(eq(managers.id, managerId))
      .returning();
    return manager;
  }

  async create(input: NewManagerInput): Promise<Manager> {
    const passwordHash = await hashPassword(input.password);
    return this.insert({ email: input.email, name: input.name, role: input.role, passwordHash });
  }

  /**
   * Stores a new account whose password is already hashed (hashing takes a quarter second and
   * must not run inside a transaction). The manager must replace the password at first sign-in.
   */
  async insert(
    account: { email: string; name: string; role: ManagerRole; passwordHash: string },
    executor: Db | Tx = this.db,
  ): Promise<Manager> {
    try {
      const [manager] = await executor.insert(managers).values(account).returning();
      return manager!;
    } catch (error) {
      if (isUniqueViolation(error, EMAIL_UNIQUE_INDEX)) throw new ManagerEmailTakenError();
      throw error;
    }
  }

  /**
   * Stores a password the manager chose (already hashed): from then on no change is required.
   * Only if the stored hash is still `expectedHash` — the one the current password was checked
   * against. Returns false when it changed in the meantime (an administrator reset it while the
   * new one was being hashed): that reset must stand. Runs on the transaction it is given, so the
   * write commits together with whatever must follow it.
   */
  async replacePassword(
    managerId: string,
    expectedHash: string,
    passwordHash: string,
    executor: Db | Tx = this.db,
  ): Promise<boolean> {
    const updated = await executor
      .update(managers)
      .set({ passwordHash, mustChangePassword: false })
      .where(and(eq(managers.id, managerId), eq(managers.passwordHash, expectedHash)))
      .returning({ id: managers.id });
    return updated.length === 1;
  }

  /**
   * Stores a password an administrator issued (already hashed: hashing takes a quarter second
   * and must not run inside a transaction): the manager must replace it at the next sign-in.
   * Returns the account, or nothing when there is no such id.
   */
  async setIssuedPasswordHash(
    managerId: string,
    passwordHash: string,
    executor: Db | Tx = this.db,
  ): Promise<Manager | undefined> {
    const [manager] = await executor
      .update(managers)
      .set({ passwordHash, mustChangePassword: true })
      .where(eq(managers.id, managerId))
      .returning();
    return manager;
  }
}
