import type { ManagerRole } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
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

/** Manager accounts: lookups by email and the writes that touch the password. */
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

  async create(input: NewManagerInput): Promise<Manager> {
    const passwordHash = await hashPassword(input.password);
    try {
      const [manager] = await this.db
        .insert(managers)
        .values({ email: input.email, name: input.name, passwordHash, role: input.role })
        .returning();
      return manager!;
    } catch (error) {
      if (isUniqueViolation(error, EMAIL_UNIQUE_INDEX)) throw new ManagerEmailTakenError();
      throw error;
    }
  }

  /**
   * Stores a password the manager chose: from then on no change is required. Runs on the
   * transaction it is given, so the write commits together with whatever must follow it.
   */
  async setPassword(
    managerId: string,
    password: string,
    executor: Db | Tx = this.db,
  ): Promise<void> {
    const passwordHash = await hashPassword(password);
    await executor
      .update(managers)
      .set({ passwordHash, mustChangePassword: false })
      .where(eq(managers.id, managerId));
  }
}
