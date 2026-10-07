import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Roles are stored as text with a named CHECK constraint, not as a pgEnum: changing the allowed
 * set is then a plain DROP/ADD CONSTRAINT that drizzle-kit generates and that runs inside the
 * usual migration transaction (a pgEnum ADD VALUE cannot be used in the same transaction).
 */
export const MANAGER_ROLES = ['manager', 'admin'] as const;
export type ManagerRole = (typeof MANAGER_ROLES)[number];

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
/**
 * Kept up to date by the BEFORE UPDATE trigger of migration 0001, so every write path (Drizzle,
 * raw SQL, psql) maintains it. Drizzle's `$onUpdate` would cover only Drizzle's own update().
 */
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const managers = pgTable(
  'managers',
  {
    // PostgreSQL 18 generates time-ordered ids natively; Drizzle has no helper for uuidv7().
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    // `enum` narrows the TypeScript type only; the CHECK below is what the database enforces.
    role: text('role', { enum: MANAGER_ROLES }).notNull(),
    active: boolean('active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Case-insensitive uniqueness. A lookup must use lower(email) = lower($1) to hit this index.
    uniqueIndex('managers_email_lower_key').on(sql`lower(${t.email})`),
    check('managers_role_check', sql`${t.role} in ('manager', 'admin')`),
  ],
);

/**
 * No `updated_at` here on purpose: the only columns that change are `last_seen_at` and
 * `expires_at`, and `last_seen_at` already says when the row was last written.
 */
export const managerSessions = pgTable(
  'manager_sessions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    // SHA-256 of the session token, hex. The token itself is never stored.
    tokenHash: text('token_hash').notNull().unique('manager_sessions_token_hash_key'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
  },
  (t) => [
    index('manager_sessions_manager_id_idx').on(t.managerId),
    index('manager_sessions_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * Every login attempt, so that the limits (per email, per address, within a window) hold across
 * web processes and restarts. Rows older than the window are useless; a cleanup job (part 4)
 * removes them.
 */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Lower-cased before insert, so the count per address ignores case like the managers index. */
    email: text('email').notNull(),
    ip: text('ip').notNull(),
    succeeded: boolean('succeeded').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_email_created_at_idx').on(t.email, t.createdAt),
    index('login_attempts_ip_created_at_idx').on(t.ip, t.createdAt),
  ],
);

/** Adapters the code has. A new one is new code plus a migration that widens the CHECK below. */
export const SUPPLIER_ADAPTERS = ['samo'] as const;
export type SupplierAdapter = (typeof SUPPLIER_ADAPTERS)[number];

/**
 * The suppliers we sell from. Rows come from migrations, not from the admin panel: a supplier is
 * adapter code plus a row. Neither its address nor its token is stored here: both live in the
 * environment under `SUPPLIER_<env_index>_*`, so a write to this table can never send the token
 * to another server. What an adapter can do is declared by its code, not stored either.
 */
export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Stable machine name (`kompas`): log lines and settings refer to the supplier by it. */
    code: text('code').notNull().unique('suppliers_code_key'),
    name: text('name').notNull(),
    adapter: text('adapter', { enum: SUPPLIER_ADAPTERS }).notNull(),
    /** `N` of `SUPPLIER_<N>_BASE_URL` and `SUPPLIER_<N>_API_TOKEN`, 1 to 9 (config.ts). */
    envIndex: smallint('env_index').notNull().unique('suppliers_env_index_key'),
    /** Switched off by an administrator: kept in the catalog, left out of searches. */
    enabled: boolean('enabled').notNull().default(true),
    /** Our commission on this supplier's prices, percent; unset until an administrator sets it. */
    commissionPercent: numeric('commission_percent', { precision: 5, scale: 2 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('suppliers_adapter_check', sql`${t.adapter} in ('samo')`),
    check('suppliers_env_index_check', sql`${t.envIndex} between 1 and 9`),
    check('suppliers_commission_percent_check', sql`${t.commissionPercent} between 0 and 100`),
  ],
);

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
