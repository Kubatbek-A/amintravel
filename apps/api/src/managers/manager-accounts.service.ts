import type { ManagerRole } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { generatePassword, hashPassword } from '../auth/password.js';
import { SessionsService } from '../auth/sessions.service.js';
import { type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { customers, type Manager, managers } from '../db/schema.js';
import { isActiveHolder, setHolder } from '../customers/customer-holder.js';
import { type ManagerChange, ManagersService } from './managers.service.js';

/** No account with this id. */
export class ManagerNotFoundError extends Error {
  override readonly name = 'ManagerNotFoundError';
  constructor() {
    super('Manager not found');
  }
}

/** An administrator tried to change their own role or to switch themselves off. */
export class OwnAccessChangeError extends Error {
  override readonly name = 'OwnAccessChangeError';
  constructor() {
    super('You cannot change your own role or switch yourself off');
  }
}

/**
 * A manager switched off holds customers and the administrator did not say whom they go to
 * (stage 10, part 57; task 10, item 8).
 */
export class HoldsCustomersError extends Error {
  override readonly name = 'HoldsCustomersError';
  constructor() {
    super('The manager holds customers: choose whom they go to');
  }
}

/** The account the customers go to is not another active one. */
export class CustomersToUnknownError extends Error {
  override readonly name = 'CustomersToUnknownError';
  constructor() {
    super('The customers can go only to another active account');
  }
}

/** An administrator tried to reset their own password instead of changing it. */
export class OwnPasswordResetError extends Error {
  override readonly name = 'OwnPasswordResetError';
  constructor() {
    super('Change your own password in your profile');
  }
}

/**
 * The administrator lost the role or was switched off after this request passed the guards
 * (another administrator's change committed in between): the request must not finish.
 */
export class ActorNotAdminError extends Error {
  override readonly name = 'ActorNotAdminError';
  constructor() {
    super('This action needs another role');
  }
}

/**
 * Every action of the section takes this lock first and re-reads the administrator under it. So
 * two administrators who demote each other at the same moment are handled one after the other —
 * the second is refused, being no longer an administrator — and an administrator who has just
 * lost the role cannot finish a request already on its way. One lock for all accounts: such
 * actions are rare, and a single lock cannot deadlock.
 */
export const MANAGER_ACCESS_LOCK_KEY_SQL = "hashtextextended('amin:manager-access', 0)";
export const MANAGER_ACCESS_LOCK_SQL = `SELECT pg_advisory_xact_lock(${MANAGER_ACCESS_LOCK_KEY_SQL})`;

/**
 * Runs `work` in a transaction under the access lock, after reading the actor again under it:
 * an actor who is no longer an active administrator (demoted or switched off by a change that
 * committed after the request passed the guards) gets ActorNotAdminError, and `work` does not run.
 * Every change an administrator makes goes through it — accounts, settings, suppliers — so such
 * changes are made one after the other. One lock for all of them: they are rare, and a single lock
 * cannot deadlock.
 */
export async function underAdminAccessLock<T>(
  pool: pg.Pool,
  actorId: string,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTransaction(pool, async (tx) => {
    await tx.execute(sql.raw(MANAGER_ACCESS_LOCK_SQL));
    const [actor] = await tx
      .select({ role: managers.role, active: managers.active })
      .from(managers)
      .where(eq(managers.id, actorId));
    if (actor?.role !== 'admin' || !actor.active) throw new ActorNotAdminError();
    return work(tx);
  });
}

export interface NewAccountInput {
  username: string;
  name: string;
  role: ManagerRole;
}

/**
 * What an administrator does in the «Менеджеры» section, with its rules: only an active
 * administrator acts (checked under the access lock, not just when the request arrived), and
 * nobody changes their own role or switches themselves off — together these keep at least one
 * active administrator at all times. A switched-off account or a reset password ends every session
 * of that manager at once. Each outcome and each refusal is logged with the ids of the
 * administrator and the account — never the username or a password.
 */
@Injectable()
export class ManagerAccountsService {
  constructor(
    private readonly managers: ManagersService,
    private readonly sessions: SessionsService,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(ManagerAccountsService.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * Opens an account with a generated password, returned once; the manager replaces it at first
   * sign-in.
   */
  async create(
    actor: Manager,
    input: NewAccountInput,
  ): Promise<{ manager: Manager; temporaryPassword: string }> {
    const temporaryPassword = generatePassword();
    // Hashed before the transaction: a quarter second of CPU must not hold the lock.
    const passwordHash = await hashPassword(temporaryPassword);
    const manager = await this.underAccessLock(actor, 'create', undefined, (tx) =>
      this.managers.insert({ ...input, passwordHash }, tx),
    );
    this.logger.info(
      { actorId: actor.id, managerId: manager.id, role: manager.role },
      'manager created',
    );
    return { manager, temporaryPassword };
  }

  /**
   * Renames (the name or the username: a new username is for the next sign-in, the sessions go
   * on), changes the role, switches on or off. Switching off or on ends every session of the
   * account in the same transaction (a sign-in that raced the switch-off must not come back with
   * the account); a new role applies from the manager's next request. Stage 10, part 57: switched
   * off, the customers the manager holds go to `customersTo` (null — nobody), in the same
   * transaction, each with an entry of its history; without it a manager who holds any is not
   * switched off.
   */
  async update(
    actor: Manager,
    managerId: string,
    { customersTo, ...change }: ManagerChange & { customersTo?: string | null },
  ): Promise<Manager> {
    const changesAccess = change.role !== undefined || change.active !== undefined;
    if (sameAccount(managerId, actor.id) && changesAccess) {
      const sameRole = change.role === undefined || change.role === actor.role;
      const staysActive = change.active === undefined || change.active;
      if (!sameRole || !staysActive) {
        this.refuse(actor, managerId, new OwnAccessChangeError(), 'update');
      }
    }
    const { manager, revokedSessions } = await this.underAccessLock(
      actor,
      'update',
      managerId,
      async (tx) => {
        const current = await this.managers.findById(managerId, tx);
        if (current === undefined) throw new ManagerNotFoundError();
        if (change.active === false && current.active) {
          await handOverCustomers(tx, managerId, customersTo, actor.id);
        }
        const updated = (await this.managers.update(managerId, change, tx))!;
        const switched = current.active !== updated.active;
        return {
          manager: updated,
          revokedSessions: switched ? await this.sessions.revokeAll(managerId, tx) : 0,
        };
      },
    );
    this.logger.info(
      { actorId: actor.id, managerId, fields: Object.keys(change).sort(), revokedSessions },
      'manager updated',
    );
    return manager;
  }

  /**
   * Issues a new password, returned once: the manager must replace it at the next sign-in, and
   * every session they have ends now. For a manager who forgot the password, or a suspected
   * leak. An administrator changes their own password like everyone else, knowing the current one.
   */
  async resetPassword(actor: Manager, managerId: string): Promise<{ temporaryPassword: string }> {
    if (sameAccount(managerId, actor.id)) {
      this.refuse(actor, managerId, new OwnPasswordResetError(), 'reset_password');
    }
    const temporaryPassword = generatePassword();
    // Hashed before the transaction: a quarter second of CPU must not hold the lock.
    const passwordHash = await hashPassword(temporaryPassword);
    const revokedSessions = await this.underAccessLock(
      actor,
      'reset_password',
      managerId,
      async (tx) => {
        const manager = await this.managers.setIssuedPasswordHash(managerId, passwordHash, tx);
        if (manager === undefined) throw new ManagerNotFoundError();
        return this.sessions.revokeAll(managerId, tx);
      },
    );
    this.logger.info({ actorId: actor.id, managerId, revokedSessions }, 'manager password reset');
    return { temporaryPassword };
  }

  /**
   * Runs `work` under the access lock (underAdminAccessLock). A refusal is logged (who, which
   * account, why) and rethrown.
   */
  private async underAccessLock<T>(
    actor: Manager,
    action: 'create' | 'update' | 'reset_password',
    managerId: string | undefined,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    try {
      return await underAdminAccessLock(this.pool, actor.id, work);
    } catch (error) {
      if (isRefusal(error)) this.logRefusal(actor, managerId, error, action);
      throw error;
    }
  }

  private refuse(actor: Manager, managerId: string, error: Error, action: string): never {
    this.logRefusal(actor, managerId, error, action);
    throw error;
  }

  private logRefusal(
    actor: Manager,
    managerId: string | undefined,
    error: Error,
    action: string,
  ): void {
    this.logger.warn(
      { actorId: actor.id, managerId, action, reason: error.name },
      'manager change refused',
    );
  }
}

/**
 * The customers of a manager switched off go to `to` (null — nobody: the list «Без ответственного»),
 * each with an entry of its history by the administrator; refused when they hold any and `to` was
 * not given, or `to` is not another active account.
 */
async function handOverCustomers(
  tx: Tx,
  managerId: string,
  to: string | null | undefined,
  actorId: string,
): Promise<void> {
  const held = await tx
    .select({ id: customers.id })
    .from(customers)
    .where(eq(customers.managerId, managerId))
    // Locked: a claim of the account switched off waits for this transaction.
    .for('no key update');
  if (held.length === 0) return;
  if (to === undefined) throw new HoldsCustomersError();
  if (to !== null && (sameAccount(to, managerId) || !(await isActiveHolder(tx, to)))) {
    throw new CustomersToUnknownError();
  }
  for (const { id } of held) await setHolder(tx, id, to, actorId);
}

/** Ids compared as UUIDs: case does not matter. */
function sameAccount(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function isRefusal(error: unknown): error is Error {
  return (
    error instanceof ManagerNotFoundError ||
    error instanceof ActorNotAdminError ||
    error instanceof HoldsCustomersError ||
    error instanceof CustomersToUnknownError
  );
}
