import type { ManagerRole } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { hashPassword } from '../auth/password.js';
import { type Db, type Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { isUniqueViolation } from '../db/errors.js';
import { type Manager, managers } from '../db/schema.js';

/** The unique index on the username (stored lower-cased): `managers_username_key`. */
const USERNAME_UNIQUE_INDEX = 'managers_username_key';

export class ManagerUsernameTakenError extends Error {
  override readonly name = 'ManagerUsernameTakenError';
  constructor() {
    super('A manager with this username already exists');
  }
}

export interface NewManagerInput {
  /** Lower-cased and held to the rule already (`UsernameSchema`). */
  username: string;
  name: string;
  /** The password as issued; stored hashed. The manager must replace it at first login. */
  password: string;
  role: ManagerRole;
}

export interface ManagerChange {
  username?: string;
  name?: string;
  role?: ManagerRole;
  active?: boolean;
}

/** Manager accounts: lookups and the writes; the rules of who may change what live in ManagerAccountsService. */
@Injectable()
export class ManagersService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Case-insensitive: usernames are stored lower-cased, the one asked is lower-cased here. */
  async findByUsername(username: string): Promise<Manager | undefined> {
    const [manager] = await this.db
      .select()
      .from(managers)
      .where(eq(managers.username, username.toLowerCase()))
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
   * Writes the given fields; returns the updated account, or nothing when there is no such id. A
   * username another account has: ManagerUsernameTakenError.
   * A change of `role` or `active` goes through ManagerAccountsService only: there it is made
   * under the access lock that keeps an active administrator in place.
   */
  async update(
    managerId: string,
    change: ManagerChange,
    executor: Db | Tx = this.db,
  ): Promise<Manager | undefined> {
    try {
      const [manager] = await executor
        .update(managers)
        .set(
          change.username === undefined
            ? change
            : { ...change, username: change.username.toLowerCase() },
        )
        .where(eq(managers.id, managerId))
        .returning();
      return manager;
    } catch (error) {
      if (isUniqueViolation(error, USERNAME_UNIQUE_INDEX)) throw new ManagerUsernameTakenError();
      throw error;
    }
  }

  async create(input: NewManagerInput): Promise<Manager> {
    const passwordHash = await hashPassword(input.password);
    return this.insert({
      username: input.username,
      name: input.name,
      role: input.role,
      passwordHash,
    });
  }

  /**
   * Stores a new account whose password is already hashed (hashing takes a quarter second and
   * must not run inside a transaction). The manager must replace the password at first sign-in.
   */
  async insert(
    account: { username: string; name: string; role: ManagerRole; passwordHash: string },
    executor: Db | Tx = this.db,
  ): Promise<Manager> {
    try {
      // Lower-cased here too: the database refuses an upper-case letter (`managers_username_check`).
      const [manager] = await executor
        .insert(managers)
        .values({ ...account, username: account.username.toLowerCase() })
        .returning();
      return manager!;
    } catch (error) {
      if (isUniqueViolation(error, USERNAME_UNIQUE_INDEX)) throw new ManagerUsernameTakenError();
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
