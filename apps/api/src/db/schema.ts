import type {
  EvalRunPrompt,
  EvalRunScenario,
  SearchQuery,
  StoredSupplierStatus,
  TestChatReport,
  TestChatRequest,
  TestChatShown,
} from '@amin/contracts';
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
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
    /**
     * The name to sign in with (stage 10, part 56; there is no email any more): lower case, 3–30 of
     * a-z 0-9 . - _, beginning with a letter or a digit — `UsernameSchema`, and the CHECK below.
     */
    username: text('username').notNull(),
    /** Kept until the next release: the release before reads it while deploying and after a rollback; drop it with a separate migration. Nothing reads or writes it now. */
    email: text('email'),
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
    // Stored lower-cased (the CHECK), so a plain unique index is unique regardless of case.
    uniqueIndex('managers_username_key').on(t.username),
    // Of the release before, kept with the column (several NULLs are allowed).
    uniqueIndex('managers_email_lower_key').on(sql`lower(${t.email})`),
    check('managers_role_check', sql`${t.role} in ('manager', 'admin')`),
    check('managers_username_check', sql`${t.username} ~ '^[a-z0-9][a-z0-9._-]{2,29}$'`),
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
 * Every login attempt, so that the limits (per username, per address, within a window) hold across
 * web processes and restarts. Rows older than the window are useless; a cleanup job (part 4)
 * removes them.
 */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** As typed, trimmed and lower-cased — a username that does not exist is counted too. */
    username: text('username').notNull().default(''),
    /** Kept until the next release (the release before writes it while deploying and after a rollback); drop it with a separate migration. */
    email: text('email'),
    ip: text('ip').notNull(),
    succeeded: boolean('succeeded').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('login_attempts_email_created_at_idx').on(t.email, t.createdAt),
    index('login_attempts_ip_created_at_idx').on(t.ip, t.createdAt),
    index('login_attempts_username_created_at_idx').on(t.username, t.createdAt),
  ],
);

/**
 * How the last catalog sync of a supplier ended (`suppliers.last_sync_outcome`): `ok`, a supplier
 * error code (`SUPPLIER_ERROR_CODES`, suppliers/supplier-error.ts), `internal` (a failure on our
 * side: the database, a bug) or `interrupted` (the job was stopped: worker shutdown, expiry). Kept
 * here as plain strings, so the schema does not depend on the supplier code; a test checks that the
 * two lists agree.
 */
export const CATALOG_SYNC_OUTCOMES = [
  'ok',
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
  'internal',
  'interrupted',
] as const;
export type CatalogSyncOutcome = (typeof CATALOG_SYNC_OUTCOMES)[number];

/** Rows of each kind of a supplier's catalog. */
export interface CatalogCounts {
  departures: number;
  countries: number;
  routes: number;
  resorts: number;
  meals: number;
  hotels: number;
}

/** What the last successful sync saw (`suppliers.last_sync_counts`). */
export interface CatalogSyncSummary extends CatalogCounts {
  /** Rows of the supplier's answers that could not be read and were left out. */
  skipped: { resorts: number; meals: number; hotels: number };
  /**
   * Rows the supplier no longer listed but that stayed active: a shrink too sharp to trust at
   * once. `all` — the whole catalog (departure cities or countries fell by more than half);
   * `countries` — the countries whose resorts or hotels were kept; `departures` — the departure
   * cities whose routes were kept. The next sync that sees the same takes it as real.
   */
  held: {
    all: boolean;
    countries: string[];
    departures: string[];
    routes: number;
    resorts: number;
    hotels: number;
  };
}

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
    /**
     * The descriptions of hotels (SAMO `Hotels_DETAILS`, stage 5, part 6) are asked of this supplier.
     * Off until an administrator switches them on: whether a supplier gives them to our token is
     * known only from the probe (`supplier-probe --details`).
     */
    hotelDetails: boolean('hotel_details').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    // The state of the catalog sync, for the «Поставщики» section (part 5). All empty until the
    // first sync.
    /** When the last successful sync finished: the catalog is as of this moment. */
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    /** When the last sync, successful or not, started. */
    lastSyncAttemptAt: timestamp('last_sync_attempt_at', { withTimezone: true }),
    lastSyncOutcome: text('last_sync_outcome', { enum: CATALOG_SYNC_OUTCOMES }),
    /**
     * The failure of the last sync in a sentence, without the token or the request; on `ok`, what
     * it held back (see `CatalogSyncSummary.held`), or empty.
     */
    lastSyncError: text('last_sync_error'),
    /** What the last successful sync saw; a failed sync leaves it as it was. */
    lastSyncCounts: jsonb('last_sync_counts').$type<CatalogSyncSummary>(),
  },
  (t) => [
    check('suppliers_adapter_check', sql`${t.adapter} in ('samo')`),
    check('suppliers_env_index_check', sql`${t.envIndex} between 1 and 9`),
    check('suppliers_commission_percent_check', sql`${t.commissionPercent} between 0 and 100`),
    check(
      'suppliers_last_sync_outcome_check',
      sql`${t.lastSyncOutcome} in ('ok', 'auth', 'timeout', 'bad_request', 'narrow_range', 'no_results', 'unavailable', 'unknown', 'internal', 'interrupted')`,
    ),
  ],
);

/*
 * The catalog: each supplier's own departure cities, countries, routes, resorts, meal groups and
 * hotels, as its API numbers them (spec, section 4). A row is keyed by the supplier and the
 * supplier's id (`external_id`, text: SAMO's ids are numbers, another API's need not be). The
 * catalog sync (worker, `catalog.sync`) writes it; search and the admin panel read it.
 *
 * Rows are never deleted: a later offer or lead may refer to one. A row the supplier no longer
 * sends is switched off (`active = false`) by the first complete sync that does not see it, and
 * switched back on if it comes back. Which rows a sync saw is kept in the sync's memory (ids only),
 * not in a column: a "seen in sync N" column would rewrite every row on every sync, and an
 * unchanged catalog is meant to cost no writes at all.
 *
 * `name` is what we show (Russian where the supplier has it), `latin_name` the Latin spelling when
 * the supplier sends one besides (SAMO `name` next to `nameAlt`; reference, question 18).
 */
const catalogSupplierId = () =>
  uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'cascade' });
const catalogActive = () => boolean('active').notNull().default(true);

export const supplierDepartures = pgTable(
  'supplier_departures',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `TOWNFROMINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // Also the index of "the departures of a supplier": its leading column is supplier_id.
  (t) => [
    uniqueIndex('supplier_departures_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

export const supplierCountries = pgTable(
  'supplier_countries',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `STATEINC`. */
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_countries_supplier_id_external_id_key').on(t.supplierId, t.externalId),
  ],
);

/** Which countries a supplier sells from which departure city (SAMO: STATES of a TOWNFROMINC). */
export const supplierRoutes = pgTable(
  'supplier_routes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    departureExternalId: text('departure_external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Also the index of "the countries from a departure city".
    uniqueIndex('supplier_routes_supplier_id_departure_country_key').on(
      t.supplierId,
      t.departureExternalId,
      t.countryExternalId,
    ),
    // "Which departure cities sell this country": search picks suppliers by it (part 4).
    index('supplier_routes_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

export const supplierResorts = pgTable(
  'supplier_resorts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO town id, the search filter `TOWNS`. */
    externalId: text('external_id').notNull(),
    countryExternalId: text('country_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    /**
     * The region of the town (SAMO `region`, `regionAlt`, `regionKey`; stage 10, part 3, migration
     * 0054): the direction of the AI's search — a city or a resort, its districts and villages in
     * it. Null: the supplier gives none, or the catalog has not been synced since the migration.
     */
    regionExternalId: text('region_external_id'),
    regionName: text('region_name'),
    regionLatinName: text('region_latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_resorts_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    // The resorts of a country, for the search form and the AI (parts 4 and 5).
    index('supplier_resorts_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
  ],
);

/**
 * Meal groups (`AI`, `BB`, …): SAMO `SearchTour_MEALS` gives the groups, whose ids are what the
 * search filter `MEALS` takes; a price names its meal by another id (`mealKey`).
 */
export const supplierMeals = pgTable(
  'supplier_meals',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('supplier_meals_supplier_id_external_id_key').on(t.supplierId, t.externalId)],
);

/**
 * Hotels, from SAMO `SearchTour_HOTELS`: what search and the AI need to name, place and filter a
 * hotel. Its description and photos are in `supplier_hotel_details`, read when asked for.
 */
export const supplierHotels = pgTable(
  'supplier_hotels',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO hotel id: the search filter `HOTELS` and `hotelKey` of a price. */
    externalId: text('external_id').notNull(),
    /** The country it was listed under: "the hotels of a country" without a join over resorts. */
    countryExternalId: text('country_external_id').notNull(),
    /** SAMO `townKey`. */
    resortExternalId: text('resort_external_id').notNull(),
    name: text('name').notNull(),
    latinName: text('latin_name'),
    /** The category as the supplier writes it (`*****`, `HV-1`, `3+`); empty when it has none. */
    stars: text('stars'),
    /** SAMO `starKey`: the id of that category. */
    starKey: text('star_key'),
    /**
     * SAMO `starGroupList`: the category groups the hotel belongs to, whose ids are what the
     * search filter `STARS` takes (part 4 filters by stars with them).
     */
    starGroupKeys: text('star_group_keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Both or neither: a hotel on the map (the AI's "near the sea", part 4). */
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    active: catalogActive(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('supplier_hotels_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    index('supplier_hotels_supplier_id_country_idx')
      .on(t.supplierId, t.countryExternalId)
      .where(sql`${t.active}`),
    index('supplier_hotels_supplier_id_resort_idx')
      .on(t.supplierId, t.resortExternalId)
      .where(sql`${t.active}`),
    check('supplier_hotels_latitude_check', sql`${t.latitude} between -90 and 90`),
    check('supplier_hotels_longitude_check', sql`${t.longitude} between -180 and 180`),
    check(
      'supplier_hotels_coordinates_check',
      sql`(${t.latitude} is null) = (${t.longitude} is null)`,
    ),
  ],
);

/**
 * Whether the supplier had something to say of a hotel when it was last asked
 * (`supplier_hotel_details.status`): `found` — a text or a photo; `none` — nothing (also an answer:
 * not asked again before the row is old).
 */
export const HOTEL_DETAILS_STATUSES = ['found', 'none'] as const;
export type HotelDetailsStatus = (typeof HOTEL_DETAILS_STATUSES)[number];

/**
 * Where a description came from (`supplier_hotel_details.source`, stage 6, part 5c): the
 * supplier's API (`Hotels_DETAILS`), or the page of the hotel at Kompas (kompastour.com).
 * `HOTEL_DETAILS_SOURCES` of @amin/contracts has the same list.
 */
export const HOTEL_DETAILS_SOURCES = ['supplier', 'page'] as const;
export type HotelDetailsSource = (typeof HOTEL_DETAILS_SOURCES)[number];

/** A room of a hotel as its page at Kompas describes it (stage 6, part 5c). */
export interface StoredHotelRoom {
  name: string;
  /** The size, the view, the beds; absent when the page says nothing. */
  text?: string;
  /** «В номере»; a paid item ends with «(платно)». */
  inRoom: string[];
  /** The photos of this room on the page (stage 6, part 5l); none when the page shows none. */
  photos?: string[];
}

/** A photo of a hotel as kept: an `https://` link to the supplier, and what it shows. */
export interface StoredHotelPhoto {
  url: string;
  note?: string;
}

/**
 * A feature of a hotel as kept (stage 5, part 6b): the supplier's group of it, its name, and what
 * it says beyond "there is" — a number or a short text — when it says more.
 */
export interface StoredHotelAmenity {
  group?: string;
  name: string;
  value?: string;
}

/**
 * The description of a hotel as a supplier gave it (SAMO `Hotels_DETAILS`, stage 5, part 6): its
 * texts without markup and the links to its photos, one row per hotel of a supplier. Written when
 * the AI or a manager asks about the hotel and the row is missing or older than a week
 * (`HotelDetails`); a failed request leaves the row as it was. Keyed by the supplier's id of the
 * hotel, not by `supplier_hotels`: the hotel of an offer need not be in the catalog yet.
 */
export const supplierHotelDetails = pgTable(
  'supplier_hotel_details',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** The supplier's id of the hotel: `hotel_external_id` of an offer. */
    externalId: text('external_id').notNull(),
    status: text('status', { enum: HOTEL_DETAILS_STATUSES }).notNull(),
    /** Plain text, at most 12 000 characters (a page: stage 6, part 5l; the API's: HOTEL_TEXT_MAX). */
    description: text('description'),
    location: text('location'),
    transfer: text('transfer'),
    /** At most 30 (HOTEL_PHOTOS_MAX of the adapter); `https://` only, nothing of the token. */
    photos: jsonb('photos')
      .$type<StoredHotelPhoto[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Its address, one line of at most 300 characters (HOTEL_ADDRESS_MAX of the adapter). */
    address: text('address'),
    /**
     * Its features, at most 60 (HOTEL_AMENITIES_MAX of the adapter). Null: the row was written
     * before migration 0034 kept them — `HotelDetails` takes it as old and asks the supplier again.
     */
    amenities: jsonb('amenities').$type<StoredHotelAmenity[]>(),
    /** When the supplier answered: the row is asked again a week after it (a page: 30 days). */
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
    /** Where the row came from (HOTEL_DETAILS_SOURCES, stage 6, part 5c). */
    source: text('source', { enum: HOTEL_DETAILS_SOURCES }).notNull().default('supplier'),
    /** The rooms as the page describes them, at most 30; empty for a row of the supplier's API. */
    rooms: jsonb('rooms')
      .$type<StoredHotelRoom[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** What the page notes apart (check-in, check-out, a deposit), at most 1 000 characters. */
    notes: text('notes'),
  },
  (t) => [
    uniqueIndex('supplier_hotel_details_supplier_id_external_id_key').on(
      t.supplierId,
      t.externalId,
    ),
    check('supplier_hotel_details_status_check', sql`${t.status} in ('found', 'none')`),
    check(
      'supplier_hotel_details_texts_check',
      sql`char_length(${t.description}) <= 12000 and char_length(${t.location}) <= 3000 and char_length(${t.transfer}) <= 3000`,
    ),
    check(
      'supplier_hotel_details_photos_check',
      sql`jsonb_typeof(${t.photos}) = 'array' and jsonb_array_length(${t.photos}) <= 30`,
    ),
    check('supplier_hotel_details_address_check', sql`char_length(${t.address}) <= 300`),
    check(
      'supplier_hotel_details_amenities_check',
      sql`jsonb_typeof(${t.amenities}) = 'array' and jsonb_array_length(${t.amenities}) <= 60`,
    ),
    check('supplier_hotel_details_source_check', sql`${t.source} in ('supplier', 'page')`),
    check(
      'supplier_hotel_details_rooms_check',
      sql`jsonb_typeof(${t.rooms}) = 'array' and jsonb_array_length(${t.rooms}) <= 30`,
    ),
    check('supplier_hotel_details_notes_check', sql`char_length(${t.notes}) <= 1000`),
    check(
      'supplier_hotel_details_none_check',
      sql`${t.status} = 'found' or (${t.description} is null and ${t.location} is null and ${t.transfer} is null and ${t.photos} = '[]'::jsonb and ${t.address} is null and (${t.amenities} is null or ${t.amenities} = '[]'::jsonb) and ${t.rooms} = '[]'::jsonb and ${t.notes} is null)`,
    ),
  ],
);

/**
 * The settings an administrator changed (spec, section 4 «Настройки»), and only those: a key
 * without a row has the default of its description in code (`SETTINGS`, @amin/contracts). A value
 * is checked against that description whenever it is read, so a row an older release wrote never
 * breaks a newer one: a value that no longer passes falls back to the default.
 */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  /** The administrator who stored the value; empty for a row written outside the admin panel. */
  updatedBy: uuid('updated_by').references(() => managers.id, { onDelete: 'set null' }),
  updatedAt: updatedAt(),
});

/**
 * Every change of a setting: who changed what, from what, to what. Rows are only added. The id is
 * time-ordered (uuidv7) and changes of settings are written one at a time (SettingsStore), so the
 * id gives the order of the changes; the history is read newest first by it.
 */
export const settingsHistory = pgTable('settings_history', {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  key: text('key').notNull(),
  /** The stored value before the change; NULL: there was none, the default was in force. */
  oldValue: jsonb('old_value'),
  /** The stored value after the change; NULL: it was removed, the default is in force. */
  newValue: jsonb('new_value'),
  managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/**
 * The som rates the worker recorded (stage 10, part 59): a row per currency of KGS_RATE_CURRENCIES —
 * the last rate taken, where from (`kompas`; `manual` — the value set by hand, recorded when the
 * table was made) and when; and the last value refused (with the rate kept then), shown in «Курс
 * сома» and alerted while no rate was taken after it. The rate in force is `business.kgsRates`.
 */
export const kgsRates = pgTable(
  'kgs_rates',
  {
    currency: text('currency', { enum: ['USD', 'EUR'] }).primaryKey(),
    rate: doublePrecision('rate').notNull(),
    derived: boolean('derived').notNull().default(false),
    source: text('source', { enum: ['kompas', 'manual'] }).notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
    refusedRate: doublePrecision('refused_rate'),
    refusedKept: doublePrecision('refused_kept'),
    refusedAt: timestamp('refused_at', { withTimezone: true }),
  },
  (t) => [
    check('kgs_rates_currency_check', sql`${t.currency} in ('USD', 'EUR')`),
    check('kgs_rates_source_check', sql`${t.source} in ('kompas', 'manual')`),
    check('kgs_rates_rate_check', sql`${t.rate} > 0`),
  ],
);

/*
 * Sales (spec, section 4 «Продажа»): every search and every offer it found. An offer is a snapshot
 * of what a supplier answered at that moment — what the manager or the AI showed the customer — and
 * is never updated; a price is never kept as reference data anywhere else. Both are removed 30 days
 * after the search (the cleanup job), except the offers a lead refers to (and their searches):
 * `leads.offer_id` references `offers` with ON DELETE RESTRICT (not CASCADE or SET NULL).
 * `offers.search_id` cascades from `searches`, so only RESTRICT makes a mistaken delete of a lead's
 * offer fail loudly instead of silently taking the offer away.
 */

/**
 * One search: the request as the server read it, what each supplier did, and whether the
 * results are partial. A search whose request was a name no
 * supplier knows is not stored: nobody was asked.
 */
export const searches = pgTable(
  'searches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Who searched in the admin panel; empty for a search of the AI. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    /**
     * The conversation whose AI searched (stage 4); empty for a search in the admin panel. A search
     * the cache gave back belongs to whoever made it first: which offers a conversation was shown
     * is in `conversation_offers`, not here.
     */
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    query: jsonb('query').$type<SearchQuery>().notNull(),
    /**
     * SHA-256 of the normalized request (hex): the cache finds an earlier search of the same request
     * by it (search/search-plan.ts, `queryHash`).
     */
    queryHash: text('query_hash').notNull(),
    /** A supplier did not answer in full (spec, section 11); such results are never reused. */
    partial: boolean('partial').notNull(),
    /** Offers stored with the search. */
    resultCount: integer('result_count').notNull(),
    /**
     * What each supplier did: the `suppliers` of the API's answer; of the page's search, with what
     * its answers held (`rows`, stage 10, part 83), which the answers leave out.
     */
    supplierResults: jsonb('supplier_results').$type<StoredSupplierStatus[]>().notNull(),
    /** From the request to the stored results. */
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The cache: the latest search of a request.
    index('searches_query_hash_created_at_idx').on(t.queryHash, t.createdAt),
    // The cleanup: the oldest searches first.
    index('searches_created_at_idx').on(t.createdAt),
    // The searches of a conversation, newest first (the trace, part 5); also what a conversation's
    // removal clears (`set null`) without reading the table. Searches of the panel have none.
    index('searches_conversation_id_idx')
      .on(t.conversationId, t.createdAt)
      .where(sql`${t.conversationId} is not null`),
    check('searches_result_count_check', sql`${t.resultCount} >= 0`),
  ],
);

/**
 * Places left, as the search reads them: `OFFER_AVAILABILITY` of @amin/contracts (a test checks
 * that the two lists agree).
 */
export const OFFER_AVAILABILITY_VALUES = ['yes', 'few', 'request', 'no', 'unknown'] as const;
/** The same list as SQL, for the CHECK constraints of the columns: `('yes', 'few', …)`. */
const OFFER_AVAILABILITY_SQL = sql.raw(
  `(${OFFER_AVAILABILITY_VALUES.map((value) => `'${value}'`).join(', ')})`,
);

/**
 * An offer a search found, in the common model, in the order of the results (`rank`, from 1:
 * cheapest first). Everything a recheck needs to ask the supplier again is in `request`, in the
 * adapter's own form; `raw` keeps what else the supplier said of the offer that we may show later
 * (tour, placement, return date, special offer).
 */
export const offers = pgTable(
  'offers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    searchId: uuid('search_id')
      .notNull()
      .references(() => searches.id, { onDelete: 'cascade' }),
    rank: integer('rank').notNull(),
    // No cascade: suppliers are never deleted, and an offer a lead refers to must not vanish.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    /** The supplier's id of the offer (SAMO: the `id` of a price, `0x…`). */
    externalOfferId: text('external_offer_id').notNull(),
    request: jsonb('request').$type<Record<string, unknown>>().notNull(),
    hotelExternalId: text('hotel_external_id').notNull(),
    hotelName: text('hotel_name').notNull(),
    resortExternalId: text('resort_external_id').notNull(),
    resortName: text('resort_name').notNull(),
    /** 1 to 5, read from `category`; empty when it has no number. */
    stars: smallint('stars'),
    /** The category as the supplier writes it (`*****`, `HV-1`). */
    category: text('category'),
    room: text('room').notNull(),
    meal: text('meal').notNull(),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    nights: smallint('nights').notNull(),
    adults: smallint('adults').notNull(),
    childrenAges: smallint('children_ages')
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    /** The supplier's price for the whole party, in `currency`. */
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    /**
     * `price` in som by `fx_rate`, for reference; both empty when the currency had no rate. Wide
     * enough for the largest price a supplier's answer is read with (SAMO_MAX_PRICE, under 1e10)
     * at the largest rate (KGS_RATE_MAX, 1e4): under 1e14, so 16 digits with the cents. At that
     * size the som price passes 2^53 cents, so its last cent may not survive a JS number.
     */
    priceKgs: numeric('price_kgs', { precision: 16, scale: 2, mode: 'number' }),
    /** Som per unit of `currency` from the settings at the time of the search. */
    fxRate: numeric('fx_rate', { precision: 12, scale: 4, mode: 'number' }),
    hotelAvailability: text('hotel_availability', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightThere: text('flight_there', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightBack: text('flight_back', { enum: ['yes', 'few', 'request', 'no', 'unknown'] }).notNull(),
    /** Confirmed at once on booking; empty when the supplier did not say. */
    instantConfirmation: boolean('instant_confirmation'),
    raw: jsonb('raw').$type<Record<string, unknown>>().notNull(),
    /**
     * The hotel the offer stands for (stage 6, part 5c): `<supplier_id>:<external_id>` of the
     * hotel itself, or of its twin at Kompas when `hotel_matches` pairs them — the AI gets one
     * offer per key. Empty for an offer stored before the part (its own hotel then).
     */
    hotelKey: text('hotel_key'),
    createdAt: createdAt(),
  },
  (t) => [
    // A page of the results; also "the offers of a search" for the cleanup (leading column).
    uniqueIndex('offers_search_id_rank_key').on(t.searchId, t.rank),
    check('offers_rank_check', sql`${t.rank} >= 1`),
    check('offers_stars_check', sql`${t.stars} between 1 and 5`),
    check('offers_price_check', sql`${t.price} >= 0`),
    check('offers_kgs_check', sql`(${t.priceKgs} is null) = (${t.fxRate} is null)`),
    check(
      'offers_hotel_availability_check',
      sql`${t.hotelAvailability} in ${OFFER_AVAILABILITY_SQL}`,
    ),
    check('offers_flight_there_check', sql`${t.flightThere} in ${OFFER_AVAILABILITY_SQL}`),
    check('offers_flight_back_check', sql`${t.flightBack} in ${OFFER_AVAILABILITY_SQL}`),
  ],
);

/**
 * The supplier error kinds the error log records (`supplier_errors.code`): all but `no_results`,
 * an empty answer. `LOGGED_SUPPLIER_ERROR_CODES` of @amin/contracts (a test checks that the two lists
 * agree).
 */
export const SUPPLIER_ERROR_LOG_CODES = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'unavailable',
  'unknown',
] as const;
const SUPPLIER_ERROR_LOG_CODES_SQL = sql.raw(
  `(${SUPPLIER_ERROR_LOG_CODES.map((code) => `'${code}'`).join(', ')})`,
);

/**
 * Every failed request to a supplier (the «Ошибки» section, spec, section 9): what the supplier's
 * client knew of the failure — never the request, its parameters, the answer's body or the token.
 * Written in batches by `SupplierErrorLog`, never updated; kept 30 days (the cleanup job). Not the
 * spec's `supplier_requests`, the trace of every request of the AI's tools (stages 3–4).
 */
export const supplierErrors = pgTable(
  'supplier_errors',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // Suppliers are never deleted; a test's own supplier takes its errors with it.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    /** The supplier's method (`SearchTour_PRICES`). */
    action: text('action').notNull(),
    code: text('code', { enum: SUPPLIER_ERROR_LOG_CODES }).notNull(),
    /** The supplier's own error number, when it sent one. */
    samoCode: integer('samo_code'),
    httpStatus: smallint('http_status'),
    /** The client's short explanation, without the token (`SupplierError.detail`). */
    detail: text('detail'),
    durationMs: integer('duration_ms').notNull(),
    /** When the request failed; the row is written up to a few seconds later. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    // The list, newest first, and the cleanup, oldest first; `id` breaks ties of the paging.
    index('supplier_errors_occurred_at_idx').on(t.occurredAt, t.id),
    // The list of one supplier, and its count of the last day.
    index('supplier_errors_supplier_id_occurred_at_idx').on(t.supplierId, t.occurredAt, t.id),
    // The list of one code.
    index('supplier_errors_code_occurred_at_idx').on(t.code, t.occurredAt, t.id),
    check('supplier_errors_code_check', sql`${t.code} in ${SUPPLIER_ERROR_LOG_CODES_SQL}`),
    check('supplier_errors_duration_ms_check', sql`${t.durationMs} >= 0`),
  ],
);

/*
 * Conversations (spec, section 4 «Общение»; stage 3 plan, part 1): who wrote, through which channel,
 * the conversation with them and its messages. The channels write here only through
 * `ConversationsStore` (conversations/conversations-store.ts), which refuses a contact the allow-list
 * of the channel does not have (stage 3: the owner's own WhatsApp number is connected for testing).
 *
 * The allowed values of every enumeration are text with a named CHECK, as everywhere: a new channel
 * (Instagram later, or the official WhatsApp API) is a migration that widens the CHECKs, not an
 * ALTER TYPE.
 */

/**
 * The channels the code has: WhatsApp through WAHA (stage 3), and Instagram Direct through the
 * Graph API (stage 7, the quick test: text only, docs/discovery/11-instagram-quick-test.md).
 */
export const CHANNELS = ['whatsapp', 'instagram'] as const;
export type Channel = (typeof CHANNELS)[number];

/**
 * The numbers of WhatsApp the agency connects (stage 10, part 54; the owner's decision of
 * 2026-12-07: two, no more): `whatsapp_accounts.id`. The `account` of a conversation, a message, a
 * channel event and the watch of a channel is one of them for WhatsApp, and 1 for Instagram — it has
 * one account. Every row written before part 54 is the first number's (the column's default).
 */
export const ACCOUNT_IDS = [1, 2] as const;
export type AccountId = (typeof ACCOUNT_IDS)[number];
/** The first number: the one connected before part 54, its WAHA session `default`. */
export const FIRST_ACCOUNT: AccountId = 1;
const accountColumn = () => smallint('account').$type<AccountId>().notNull().default(1);

/**
 * How a channel names a customer: `phone` — the digits of the international number (the stored
 * form of `PhoneNumberSchema`, @amin/contracts); `lid` — WhatsApp's hidden id of the contact
 * (`…@lid`), without the suffix; `instagram` — the Instagram-scoped id of the person (IGSID), the
 * address a reply goes to; `instagram_username` — the person's username in lower case, the name the
 * allow-list of Instagram gives (INSTAGRAM_ALLOWED_USERNAMES).
 */
export const IDENTITY_KINDS = ['phone', 'lid', 'instagram', 'instagram_username'] as const;
export type IdentityKind = (typeof IDENTITY_KINDS)[number];

export const CONVERSATION_MODES = ['ai', 'human'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];
export const CONVERSATION_STATUSES = ['open', 'closed'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];
/**
 * Why a conversation waits for a manager. `late_message` (stage 3, part 5) — a message of the
 * customer came older than `whatsapp.maxReplyAgeMinutes` (the reconcile found it after an outage),
 * or the AI's turn or its reply waited longer than that (stage 4, part 4): the AI does not answer
 * it, a manager does (spec, section 8 «Сверка»). The AI's turn does not start (stage 4, part 4):
 * `ai_no_key` — the worker has no key of the model; `ai_budget` — the AI spent its daily limit;
 * `preexisting` — the contact turned out to have a chat from before the connection after the
 * conversation opened in `ai` (spec, section 8: such a conversation is a manager's). `ai_failed`
 * (stage 4, part 6) — the AI's turn failed (twice in a row, or once after a lead or a request for
 * a manager) and the hand-over to a manager could not be written: the turn is over and nothing
 * would bring the conversation to a manager otherwise. `channel_down` (stage 10, part 29) — the
 * AI's turn does not start: Instagram's account is not connected, or must be connected again.
 */
export const CONVERSATION_ATTENTIONS = [
  'late_message',
  'ai_no_key',
  'ai_budget',
  'preexisting',
  'ai_failed',
  'channel_down',
] as const;
export type ConversationAttention = (typeof CONVERSATION_ATTENTIONS)[number];

export const MESSAGE_DIRECTIONS = ['in', 'out'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
/** Who wrote: the customer (always `in`), the AI, a manager (from the panel or the phone), us. */
export const MESSAGE_AUTHORS = ['customer', 'ai', 'manager', 'system'] as const;
export type MessageAuthor = (typeof MESSAGE_AUTHORS)[number];
/** `other` — a kind we keep but do not show yet (a sticker, a location, a contact card). */
export const MESSAGE_TYPES = ['text', 'image', 'audio', 'video', 'document', 'other'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];
/**
 * `received` — every incoming message, and every note of the system (stage 4, part 3: a change of
 * who answers), which is ours and never goes to the channel; an outgoing message goes `queued` →
 * `sent` → `delivered` → `read`, or ends `failed` (the channel refused it after the retries) or
 * `cancelled` (an AI reply a manager overtook before it was sent: spec, section 11).
 */
export const MESSAGE_STATUSES = [
  'received',
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'cancelled',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];
/** Why an outgoing message was cancelled, past the usual reason (stage 10, part 36). */
export const MESSAGE_CANCEL_REASONS = ['stale'] as const;
export type MessageCancelReason = (typeof MESSAGE_CANCEL_REASONS)[number];
/**
 * An attachment is `pending` until `media.fetch` stores its file, or `failed`; `expired` — its file
 * went (stage 6, part 4): past `storage.attachmentDays`, or with the customer's data erased. The
 * row stays (the message, the cost of its transcription), without the file, its name and its text.
 */
export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired', 'linked'] as const;
export type AttachmentStatus = (typeof ATTACHMENT_STATUSES)[number];
/**
 * What became of the text the AI reads instead of a file (stage 5, part 4: the transcript of a
 * voice message of the customer): `pending` — its job is queued; `done`; `failed` — the recognition
 * failed; `skipped` — it was not sent (switched off, too long, the daily limit spent, …). Empty —
 * nothing to read: a photo (until part 5), a file, a message of the AI or a manager.
 */
export const EXTRACT_STATUSES = ['pending', 'done', 'failed', 'skipped'] as const;
export type ExtractStatus = (typeof EXTRACT_STATUSES)[number];
/** The longest transcript kept: five minutes of speech are about 5 000 characters. */
export const EXTRACT_TEXT_MAX = 10_000;
/** The longest code of a failure kept (`attachments.extract_error`, `media_runs.error`). */
export const EXTRACT_ERROR_MAX = 100;
/** `transcribe` — a voice message to text (part 4); `describe` — a photo (part 5). */
export const MEDIA_RUN_KINDS = ['transcribe', 'describe'] as const;
export type MediaRunKind = (typeof MEDIA_RUN_KINDS)[number];
/** `running` — its cost reserved, the answer awaited; `done` — billed; `failed` — with its code. */
export const MEDIA_RUN_STATUSES = ['running', 'done', 'failed'] as const;
export type MediaRunStatus = (typeof MEDIA_RUN_STATUSES)[number];

/** A list of allowed values as SQL, for a CHECK: `('a', 'b')`. */
const sqlList = (values: readonly string[]) =>
  sql.raw(`(${values.map((value) => `'${value}'`).join(', ')})`);
/** The number of a row of a channel (stage 10, part 54): WhatsApp 1 or 2, Instagram 1. */
const accountRule = (channel: AnyPgColumn, account: AnyPgColumn) =>
  sql`${account} in (1, 2) and (${channel} = 'whatsapp' or ${account} = 1)`;
/** The stored form of a phone number (`PhoneNumberSchema` of @amin/contracts), for a CHECK. */
const PHONE_NUMBER_SQL = sql.raw(`'^[1-9][0-9]{7,14}$'`);

/**
 * The longest name a manager gives a customer (`customers.manual_name`; CUSTOMER_NAME_MAX of
 * @amin/contracts).
 */
export const CUSTOMER_MANUAL_NAME_MAX = 100;

/** Where a customer came from (stage 8): `CUSTOMER_SOURCES` of @amin/contracts (a test checks). */
export const CUSTOMER_SOURCES = [
  'ad',
  'referral',
  'instagram',
  'whatsapp',
  'repeat',
  'other',
  'call',
  'office',
] as const;
export const CUSTOMER_SOURCE_NOTE_MAX = 200;
/**
 * An Instagram username as kept (stage 10, part 46): lower case, without `@`, the letters, digits,
 * dots and underscores Instagram allows, at most 30 (`InstagramUsernameSchema` of @amin/contracts).
 */
const INSTAGRAM_USERNAME_SQL = sql.raw(`'^[a-z0-9._]{1,30}$'`);
/** Who travels (stage 10, part 46): `TOURISTS_ADULTS_MAX`, `TOURISTS_CHILDREN_MAX` of @amin/contracts. */
export const TOURISTS_ADULTS_MAX = 20;
export const TOURISTS_CHILDREN_MAX = 10;
/** The longest e-mail, city of a customer (stage 10, part 46; CUSTOMER_EMAIL_MAX, CUSTOMER_CITY_MAX). */
export const CUSTOMER_EMAIL_MAX = 200;
export const CUSTOMER_CITY_MAX = 100;
/**
 * What the history of a customer records (stage 10, part 46): `CUSTOMER_CHANGE_FIELDS` of
 * @amin/contracts (a test checks).
 */
export const CUSTOMER_CHANGE_FIELDS = [
  'created',
  'name',
  'phones',
  'instagram',
  'email',
  'birthday',
  'city',
  'source',
  'sourceNote',
  'tags',
  'note',
  'archived',
  'aiOff',
  'manager',
  'notCustomer',
] as const;
export type CustomerChangeField = (typeof CUSTOMER_CHANGE_FIELDS)[number];
/**
 * «Не клиент» (stage 10, part 106): the kinds of a contact who is not a customer and the longest
 * words about one — `NOT_CUSTOMER_KINDS`, `NOT_CUSTOMER_NOTE_MAX` of @amin/contracts (a test checks).
 */
export const NOT_CUSTOMER_KINDS = ['partner', 'staff', 'personal', 'spam', 'other'] as const;
export type NotCustomerKind = (typeof NOT_CUSTOMER_KINDS)[number];
export const NOT_CUSTOMER_NOTE_MAX = 200;

/** A customer: one person, whatever channels they wrote through. */
export const customers = pgTable(
  'customers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** As the customer gave it, or as the channel showed it; empty until known. */
    name: text('name'),
    /**
     * The name a manager gave the customer in the panel (stage 5, part 6c: WhatsApp gives no names
     * of the phone's address book); shown before every other; empty — none.
     */
    manualName: text('manual_name'),
    /** Digits of the international number; empty until known (a WhatsApp LID, Instagram). */
    phone: text('phone'),
    language: text('language', { enum: ['ru', 'ky'] }),
    /** When the customer agreed to the processing of their data (spec, question 4). */
    consentAt: timestamp('consent_at', { withTimezone: true }),
    /*
     * The customer's WhatsApp profile (stage 3, live fixes; the owner's decision of 2026-10-12:
     * kept, for the numbers of the allow-list only — whatsapp.contacts asks WAHA about them alone,
     * at most once a day, and never about a number taken off the list).
     */
    /** The name the owner's phone has for the contact (its address book), as WhatsApp gives it. */
    contactName: text('contact_name'),
    /** The name the customer gave themselves in WhatsApp (the push name). */
    whatsappName: text('whatsapp_name'),
    /** The profile picture, a file of our storage; empty when there is none, or it is hidden. */
    avatarKey: text('avatar_key'),
    /** When WhatsApp was last asked about the profile (a failed ask: set so it is asked again in an hour); empty until then. */
    profileCheckedAt: timestamp('profile_checked_at', { withTimezone: true }),
    /**
     * When an administrator erased the customer's data («Удалить данные клиента», stage 6, part 4):
     * the names, the number, the identities, the texts and the files went, the row stays for the
     * conversations and the leads it holds. Empty — never erased.
     */
    erasedAt: timestamp('erased_at', { withTimezone: true }),
    /** Where the customer came from (stage 8); empty — not known. Stays after an erasure. */
    source: text('source', { enum: CUSTOMER_SOURCES }),
    /** A manager's words about the source (which advert): goes with an erasure. */
    sourceNote: text('source_note'),
    /**
     * «AI не отвечает этому клиенту» (stage 10, part 20; the agency's task 5: its regular
     * customers): every conversation of the customer, in any channel, is a manager's — a new one
     * begins so, one of the AI goes to the managers, no turn of the AI starts and «Вернуть AI» is
     * refused. Any manager sets and clears it in the card; a number of `whatsapp.regularNumbers`
     * sets it at the customer's message. Who did it and when — the notes of the system in the
     * conversations. Stays after an erasure; a merge keeps it when either record had it.
     */
    aiOff: boolean('ai_off').notNull().default(false),
    /**
     * «Не клиент» (stage 10, part 106; the owner: «Делай отметку»): the contact is not a customer —
     * a partner or a supplier, an employee, a personal contact, spam, another. Out of the CRM, the
     * queue and «Аналитика» for all time; the bot does not answer them, no deal is opened for them;
     * their conversations stay in «Диалоги». Empty — a customer. A manager or an administrator sets
     * it and takes it away («Это клиент»); the history of the customer and the notes of the
     * conversations tell of both. Stays after an erasure (its words go); a merge keeps it only when
     * both records had it.
     */
    notCustomer: text('not_customer', { enum: NOT_CUSTOMER_KINDS }),
    /** A manager's words about the contact; empty — none. Goes with an erasure. */
    notCustomerNote: text('not_customer_note'),
    /** When it was marked: set with the mark, empty without it. */
    notCustomerAt: timestamp('not_customer_at', { withTimezone: true }),
    /** Who marked; empty — a manager since deleted. */
    notCustomerBy: uuid('not_customer_by').references(() => managers.id, { onDelete: 'set null' }),
    /**
     * The customer's Instagram username as a manager wrote it (stage 10, part 46); empty — none
     * written. A message of Instagram finds the customer by the identity of the kind
     * `instagram_username` added with it. Goes with an erasure.
     */
    instagram: text('instagram'),
    /*
     * The rest of the profile a manager writes (stage 10, part 46; the owner's decision of
     * 2026-12-01: the name, the numbers, Instagram, the e-mail, the birthday, the city — no passport
     * and no copy of a document). All go with an erasure.
     */
    /** The numbers after the first one (`phone`), in the manager's order; each has an identity. */
    extraPhones: text('extra_phones')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    email: text('email'),
    birthday: date('birthday', { mode: 'string' }),
    city: text('city'),
    /**
     * When a manager put the customer into the archive (stage 10, part 46; the owner: no deletion —
     * the customer is hidden from the list and comes back with a button). Empty — not archived.
     * Their messages and deals go on as before.
     */
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    /**
     * The holder of the customer — «Ответственный» (stage 10, part 57; task 10): a manager or an
     * administrator, one for every conversation, lead and deal of the customer, which show it and
     * keep none of their own. Empty — nobody took the customer yet (no queue, no automatic choice:
     * the owner's decision of 2026-12-07). Set by «Взять себе», a reply from the panel, a deal or a
     * lead by hand, a change anywhere; each change is in the history (`customer_changes`, `manager`).
     */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('customers_manager_id_idx').on(t.managerId),
    // Two customers with one number are merged by a manager (spec, section 4): not unique.
    index('customers_phone_idx')
      .on(t.phone)
      .where(sql`${t.phone} is not null`),
    check('customers_phone_check', sql`${t.phone} ~ ${PHONE_NUMBER_SQL}`),
    check('customers_language_check', sql`${t.language} in ('ru', 'ky')`),
    check(
      'customers_manual_name_check',
      sql`char_length(${t.manualName}) between 1 and ${sql.raw(String(CUSTOMER_MANUAL_NAME_MAX))}`,
    ),
    check('customers_source_check', sql`${t.source} in ${sqlList(CUSTOMER_SOURCES)}`),
    check(
      'customers_source_note_check',
      sql`char_length(${t.sourceNote}) between 1 and ${sql.raw(String(CUSTOMER_SOURCE_NOTE_MAX))}`,
    ),
    check('customers_instagram_check', sql`${t.instagram} ~ ${INSTAGRAM_USERNAME_SQL}`),
    check(
      'customers_extra_phones_check',
      sql`cardinality(${t.extraPhones}) = 0 or array_to_string(${t.extraPhones}, ',') ~ '^[1-9][0-9]{7,14}(,[1-9][0-9]{7,14})*$'`,
    ),
    check(
      'customers_email_check',
      sql`char_length(${t.email}) between 3 and ${sql.raw(String(CUSTOMER_EMAIL_MAX))} and ${t.email} ~ '^[^@[:space:]]+@[^@[:space:]]+$'`,
    ),
    check(
      'customers_city_check',
      sql`char_length(${t.city}) between 1 and ${sql.raw(String(CUSTOMER_CITY_MAX))}`,
    ),
    check('customers_not_customer_check', sql`${t.notCustomer} in ${sqlList(NOT_CUSTOMER_KINDS)}`),
    // The kind and its time together; words only with a kind.
    check(
      'customers_not_customer_mark_check',
      sql`(${t.notCustomer} is null) = (${t.notCustomerAt} is null) and (${t.notCustomerNote} is null or ${t.notCustomer} is not null) and char_length(${t.notCustomerNote}) between 1 and ${sql.raw(String(NOT_CUSTOMER_NOTE_MAX))}`,
    ),
  ],
);

/**
 * The history of a customer (stage 10, part 46; task 3, item 4): who changed what and when, with
 * the value before and after as text (the numbers, the tags joined by `, `; a note — its text). Only
 * added to; goes with the customer, moves with a merge, is deleted by an erasure (it holds the
 * customer's data). Never in a log.
 */
export const customerChanges = pgTable(
  'customer_changes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    /** The manager; empty for the system and for a manager since deleted. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    field: text('field', { enum: CUSTOMER_CHANGE_FIELDS }).notNull(),
    before: text('before'),
    after: text('after'),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('customer_changes_customer_id_idx').on(t.customerId, t.at),
    check('customer_changes_field_check', sql`${t.field} in ${sqlList(CUSTOMER_CHANGE_FIELDS)}`),
  ],
);

/**
 * How a channel names a customer. A WhatsApp customer may have two: the number and the LID; a
 * message under either finds the same customer. Rows are only added (and go with the customer).
 */
export const customerIdentities = pgTable(
  'customer_identities',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    kind: text('kind', { enum: IDENTITY_KINDS }).notNull(),
    externalId: text('external_id').notNull(),
    /**
     * Written by a manager in the card (stage 10, part 46: a number, an Instagram username), not
     * seen in a message of the channel. A manager who takes the number or the username away takes
     * such an identity with it; one the channel gave stays (its messages keep finding the customer).
     */
    manual: boolean('manual').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('customer_identities_channel_kind_external_id_key').on(
      t.channel,
      t.kind,
      t.externalId,
    ),
    index('customer_identities_customer_id_idx').on(t.customerId),
    check('customer_identities_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('customer_identities_kind_check', sql`${t.kind} in ${sqlList(IDENTITY_KINDS)}`),
    check(
      'customer_identities_phone_check',
      sql`${t.kind} <> 'phone' or ${t.externalId} ~ ${PHONE_NUMBER_SQL}`,
    ),
  ],
);

/**
 * The conversation with a customer in one channel: one per customer and channel. Closing it is a
 * status; the customer's next message opens it again.
 */
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // No cascade: a customer with conversations is merged, not deleted.
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /**
     * The number of the agency the customer writes to (stage 10, part 54): WhatsApp 1 or 2, 1 for
     * Instagram. One conversation per customer, channel and number: a customer who writes to both
     * numbers has one card and two conversations; a reply goes from the number of its conversation.
     */
    account: accountColumn(),
    /** Who answers: the AI (stage 4) or a manager. */
    mode: text('mode', { enum: CONVERSATION_MODES }).notNull(),
    status: text('status', { enum: CONVERSATION_STATUSES }).notNull().default('open'),
    /** The contact existed in WhatsApp before the number was connected (spec, section 8). */
    preexisting: boolean('preexisting').notNull().default(false),
    /**
     * Not read and not written since stage 10, part 57 (task 10: the holder is the customer's,
     * `customers.manager_id`): kept as history until a later migration drops it.
     */
    formerManagerId: uuid('assigned_manager_id').references(() => managers.id, {
      onDelete: 'set null',
    }),
    /** The time of the latest message either way, as the channel gave it. */
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    /** The time of the customer's latest message. */
    lastCustomerMessageAt: timestamp('last_customer_message_at', { withTimezone: true }),
    /** The customer's messages since a manager last read the conversation; kept, not counted. */
    unreadCount: integer('unread_count').notNull().default(0),
    /**
     * When `mode` last changed: by a manager (now), or by a message from the phone (its time). A
     * message from the phone older than this — the reconcile brings old ones — leaves the mode as it
     * is (stage 3, part 1 «Переносы»). Empty until the first change.
     */
    modeChangedAt: timestamp('mode_changed_at', { withTimezone: true }),
    /** Why the conversation waits for a manager; empty when it does not. */
    attention: text('attention', { enum: CONVERSATION_ATTENTIONS }),
    /** When it began to wait: set with `attention`, cleared with it. */
    attentionAt: timestamp('attention_at', { withTimezone: true }),
    /*
     * The AI's turn (stage 4, part 4). A message of the customer in a conversation of the AI sets
     * when the turn is due: the message's time plus `pace.silenceSeconds`, but no later than the
     * first message of the series plus `pace.seriesMaxSeconds`. The job `ai.reply` that comes
     * earlier puts itself off to that time. Both are cleared when the turn starts.
     */
    /** When the AI's turn is due; empty when none is waiting. */
    aiDueAt: timestamp('ai_due_at', { withTimezone: true }),
    /** The first message of the series the waiting turn answers. */
    aiSeriesStartedAt: timestamp('ai_series_started_at', { withTimezone: true }),
    /** Failed turns in a row: the second hands the conversation to a manager (spec, section 7). */
    aiFailures: smallint('ai_failures').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('conversations_customer_id_channel_account_key').on(
      t.customerId,
      t.channel,
      t.account,
    ),
    // The lists of the «Диалоги» section (part 6), newest first: `last_message_at desc, id desc`
    // — the backward scan of these indexes; `id` breaks ties of the paging. A conversation is
    // stored together with its first message, so the column is set from its first commit on; the
    // lists still skip a row without it (`is not null`), which these indexes serve as well. All
    // conversations; those of one status (open, closed); those assigned to one manager; those that
    // wait for a manager (few at any time).
    index('conversations_last_message_at_idx').on(t.lastMessageAt, t.id),
    index('conversations_status_last_message_at_idx').on(t.status, t.lastMessageAt, t.id),
    index('conversations_assigned_manager_id_idx').on(t.formerManagerId, t.lastMessageAt, t.id),
    index('conversations_attention_idx')
      .on(t.lastMessageAt, t.id)
      .where(sql`${t.attention} is not null`),
    // The badge of «Диалоги» in the menu (stage 5, part 6c): the conversations with messages no
    // manager read — a count reads as many rows as there are such conversations.
    index('conversations_unread_idx')
      .on(t.lastMessageAt)
      .where(sql`${t.unreadCount} > 0`),
    // «Сегодня» (stage 8): the conversations of a manager whose last word is the customer's.
    index('conversations_waiting_idx')
      .on(t.lastCustomerMessageAt)
      .where(
        sql`${t.status} = 'open' and ${t.mode} = 'human' and ${t.lastMessageAt} = ${t.lastCustomerMessageAt}`,
      ),
    check('conversations_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('conversations_account_check', accountRule(t.channel, t.account)),
    check('conversations_mode_check', sql`${t.mode} in ${sqlList(CONVERSATION_MODES)}`),
    check('conversations_status_check', sql`${t.status} in ${sqlList(CONVERSATION_STATUSES)}`),
    check('conversations_unread_count_check', sql`${t.unreadCount} >= 0`),
    check(
      'conversations_attention_check',
      sql`${t.attention} in ${sqlList(CONVERSATION_ATTENTIONS)}`,
    ),
    check(
      'conversations_attention_at_check',
      sql`(${t.attention} is null) = (${t.attentionAt} is null)`,
    ),
    check('conversations_ai_failures_check', sql`${t.aiFailures} >= 0`),
    check(
      'conversations_ai_due_at_check',
      sql`(${t.aiDueAt} is null) = (${t.aiSeriesStartedAt} is null)`,
    ),
  ],
);

/** One previous version of an edited message: its text, and when it was replaced. */
export interface MessageVersion {
  text: string | null;
  replacedAt: string;
}

/**
 * A message of a conversation, either way. `external_id` is the channel's own id of the message
 * (WhatsApp: the id without the chat prefix, since one chat comes now with the number, now with the
 * LID); a message comes in once whatever the channel repeats. An outgoing message may have none
 * until the channel gives one.
 */
export const messages = pgTable(
  'messages',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /**
     * The number of its conversation (stage 10, part 54): the trigger of migration 0100 copies it
     * from the conversation on every insert, whatever the writer gives. The id of a message is
     * unique within one number: two sessions of WAHA may give the same one.
     */
    account: accountColumn(),
    direction: text('direction', { enum: MESSAGE_DIRECTIONS }).notNull(),
    author: text('author', { enum: MESSAGE_AUTHORS }).notNull(),
    /** The manager who wrote it in the panel; empty for one sent from the phone. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    type: text('type', { enum: MESSAGE_TYPES }).notNull(),
    /** The current version: the text, or the caption of an attachment; empty for none. */
    text: text('text'),
    /** The versions before the current one, oldest first. */
    editHistory: jsonb('edit_history')
      .$type<MessageVersion[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** What a voice message says (stage 5). */
    transcript: text('transcript'),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    /** The customer deleted it; the text stays for the manager (spec, section 8). */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    externalId: text('external_id'),
    status: text('status', { enum: MESSAGE_STATUSES }).notNull(),
    /** Why sending failed, without the customer's data (stage 2, part 6: shown in «Ошибки»). */
    error: text('error'),
    /**
     * An outgoing message whose typing began (message.send, part 3): when it goes out — the time
     * the customer sees "typing…" for. Empty until then. A message still `queued` with it counts
     * for the pace as gone out.
     */
    typingUntil: timestamp('typing_until', { withTimezone: true }),
    /**
     * The lease of the attempt that is sending the message now: no other attempt sends it before
     * this time. Cleared when the attempt ends; one left behind after it passed means the attempt
     * ended without saying how (the worker was killed, the database went away), and the message is
     * not sent again blindly (message.send, part 3).
     */
    sendingUntil: timestamp('sending_until', { withTimezone: true }),
    /** The customer's reaction to the message (an emoji); empty when none, or taken back. */
    reaction: text('reaction'),
    /** When the customer last reacted, by the channel's clock: an older reaction changes nothing. */
    reactedAt: timestamp('reacted_at', { withTimezone: true }),
    /**
     * An outgoing message `queued` that waits for the channel (stage 3, part 5): its session does
     * not work, or WhatsApp restricts messages to new contacts and this one goes to a new contact.
     * It has no job meanwhile; the watchdog clears this and queues the job once the channel can take
     * it (spec, section 11: «исходящие ждут в очереди … после нового QR-кода очередь отправляется»).
     */
    heldAt: timestamp('held_at', { withTimezone: true }),
    /** When the message was written, by the channel's clock; the order of the conversation. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    /**
     * The message this one answers, quoted (stage 3, live fixes): one of the same conversation;
     * empty for none, or when the quoted one is not stored (older than the connection).
     */
    replyToId: uuid('reply_to_id').references((): AnyPgColumn => messages.id, {
      onDelete: 'set null',
    }),
    /**
     * The AI's last reply before the conversation goes to a manager (stage 4: after a lead, or
     * `handoff_to_human`): queued in the same transaction that switches the mode to `human`, and
     * still sent in that mode. A manager's reply or «взять» cancels it like any AI reply.
     */
    handoffFinal: boolean('handoff_final').notNull().default(false),
    /**
     * The AI's reply this message goes with (stage 10, part 36): a part of its list or a photo
     * after it, queued in the same turn. The reply and what goes with it are one message of the
     * limit of a contact in an hour (paceWait), and a stale reply is cancelled with them whole
     * (cancelStaleAiReplies). Empty for the reply itself and for every other message. No foreign
     * key: it is read within its conversation only, and goes with it.
     */
    partOf: uuid('part_of'),
    /**
     * A message still to go that waits for the limit of messages to a contact in an hour: when it
     * may go (stage 10, part 36; message.send writes it, the panel shows it). Empty otherwise —
     * cleared when it waits for anything else, is typed or sent.
     */
    deferredUntil: timestamp('deferred_until', { withTimezone: true }),
    /** A cancelled message: why, past the usual reason (stage 10, part 36: `stale`). */
    cancelReason: text('cancel_reason', { enum: MESSAGE_CANCEL_REASONS }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('messages_channel_account_external_id_key').on(t.channel, t.account, t.externalId),
    // The replies to a message: what its removal clears (`set null`) without reading the table.
    index('messages_reply_to_id_idx')
      .on(t.replyToId)
      .where(sql`${t.replyToId} is not null`),
    // A page of a conversation, by time, without OFFSET (part 6); also the pace of one
    // conversation (part 2: its outgoing messages of the last hour, the latest one sent).
    index('messages_conversation_id_occurred_at_idx').on(t.conversationId, t.occurredAt, t.id),
    // The pace of the whole number (part 2): the outgoing messages sent in the last minute.
    index('messages_out_status_occurred_at_idx')
      .on(t.status, t.occurredAt)
      .where(sql`${t.direction} = 'out'`),
    // The messages still to send of a conversation: the AI's replies a manager overtakes
    // (cancelQueuedAiReplies). Few rows at any time, whatever the size of the table.
    index('messages_queued_conversation_id_idx')
      .on(t.conversationId)
      .where(sql`${t.status} = 'queued'`),
    // The messages held for the channel (the watchdog releases them): none at most times.
    index('messages_held_at_idx')
      .on(t.heldAt)
      .where(sql`${t.heldAt} is not null`),
    check('messages_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('messages_account_check', accountRule(t.channel, t.account)),
    check('messages_direction_check', sql`${t.direction} in ${sqlList(MESSAGE_DIRECTIONS)}`),
    check('messages_author_check', sql`${t.author} in ${sqlList(MESSAGE_AUTHORS)}`),
    check('messages_type_check', sql`${t.type} in ${sqlList(MESSAGE_TYPES)}`),
    check('messages_status_check', sql`${t.status} in ${sqlList(MESSAGE_STATUSES)}`),
    // Only the customer writes in, and an incoming message is only ever `received`.
    check(
      'messages_direction_author_check',
      sql`(${t.direction} = 'in') = (${t.author} = 'customer')`,
    ),
    // A note of the system is `received` too: it is never sent (stage 4, part 3).
    check(
      'messages_direction_status_check',
      sql`(${t.direction} = 'in' or ${t.author} = 'system') = (${t.status} = 'received')`,
    ),
    check('messages_manager_id_check', sql`${t.managerId} is null or ${t.author} = 'manager'`),
    // WAHA's reaction is an emoji, at most 100 characters (waha-events.ts reads it so).
    check('messages_reaction_check', sql`char_length(${t.reaction}) <= 100`),
    check('messages_handoff_final_check', sql`not ${t.handoffFinal} or ${t.author} = 'ai'`),
    check(
      'messages_cancel_reason_check',
      sql`${t.cancelReason} in ${sqlList(MESSAGE_CANCEL_REASONS)}`,
    ),
  ],
);

/**
 * A file of a message. The channel keeps it for minutes only, so `media.fetch` (part 2) copies it
 * to our storage at once: `storage_key` is set exactly when it is `stored`. A voice message of the
 * customer then gets its transcript (`extract_*`, stage 5, part 4: `media.transcribe`).
 */
export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id, { onDelete: 'cascade' }),
    /** Its place among the message's files, from 0: a repeated event adds none twice. */
    position: smallint('position').notNull(),
    mimeType: text('mime_type'),
    fileName: text('file_name'),
    /** Bytes; known once stored, or earlier when the channel says. */
    size: bigint('size', { mode: 'number' }),
    /** Seconds, for a voice message or a video. */
    duration: integer('duration'),
    storageKey: text('storage_key'),
    status: text('status', { enum: ATTACHMENT_STATUSES }).notNull().default('pending'),
    /** Why the file could not be fetched, without the customer's data. */
    error: text('error'),
    /**
     * The text the AI reads instead of the file (stage 5, part 4): the transcript of a voice message
     * of the customer, or the description of a photo (part 5). Its state; the text (`done` only); the
     * codes of the languages heard (`ru,ky`; none for a photo); why there is none (a code, never the
     * customer's); when it ended.
     */
    extractStatus: text('extract_status', { enum: EXTRACT_STATUSES }),
    extractedText: text('extracted_text'),
    extractLanguage: text('extract_language'),
    extractError: text('extract_error'),
    extractedAt: timestamp('extracted_at', { withTimezone: true }),
    /**
     * A photo of a hotel sent to the customer (stage 6, part 5c): its public address at
     * kompastour.com, `https://` only; the file is not ours (status `linked`, no `storage_key`):
     * the channel fetches it. Null for every other file.
     */
    sourceUrl: text('source_url'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('attachments_message_id_position_key').on(t.messageId, t.position),
    // The stored files by their age (stage 6, part 4): the cleanup expires those older than
    // `storage.attachmentDays`; the expired ones and those never stored are not in it.
    index('attachments_stored_created_at_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'stored'`),
    check('attachments_status_check', sql`${t.status} in ${sqlList(ATTACHMENT_STATUSES)}`),
    check('attachments_position_check', sql`${t.position} >= 0`),
    check('attachments_size_check', sql`${t.size} >= 0`),
    check('attachments_duration_check', sql`${t.duration} >= 0`),
    check(
      'attachments_storage_key_check',
      sql`(${t.status} = 'stored') = (${t.storageKey} is not null)`,
    ),
    check(
      'attachments_source_url_check',
      sql`(${t.status} = 'linked') = (${t.sourceUrl} is not null)`,
    ),
    check(
      'attachments_source_url_form_check',
      sql`${t.sourceUrl} like 'https://%' and char_length(${t.sourceUrl}) <= 500`,
    ),
    check(
      'attachments_extract_status_check',
      sql`${t.extractStatus} in ${sqlList(EXTRACT_STATUSES)}`,
    ),
    // The text is there exactly when it is done; a state without one is no state.
    check(
      'attachments_extracted_text_check',
      sql`(${t.extractStatus} is not distinct from 'done') = (${t.extractedText} is not null)`,
    ),
    check(
      'attachments_extracted_text_length_check',
      sql`char_length(${t.extractedText}) <= ${sql.raw(String(EXTRACT_TEXT_MAX))}`,
    ),
    check(
      'attachments_extract_error_check',
      sql`char_length(${t.extractError}) between 1 and ${sql.raw(String(EXTRACT_ERROR_MAX))}`,
    ),
    check(
      'attachments_extract_language_check',
      sql`char_length(${t.extractLanguage}) between 1 and 50`,
    ),
    check(
      'attachments_extracted_at_check',
      sql`coalesce(${t.extractStatus} in ('done', 'failed', 'skipped'), false) = (${t.extractedAt} is not null)`,
    ),
  ],
);

/**
 * The files of our storage that no row refers to any more and that are still to remove (stage 6,
 * part 4): what lets a file go (the retention of the attachments, the erasure of a customer) writes
 * its key here in the transaction that changes the row; the file is removed after the commit, then
 * the key. What a failure left between them, the cleanup removes (removeQueuedFiles).
 */
export const fileRemovals = pgTable('file_removals', {
  /** The key of the file (`whatsapp/2026/10/<attachment id>`, `whatsapp/avatars/<customer id>`). */
  storageKey: text('storage_key').primaryKey(),
  createdAt: createdAt(),
});

/**
 * Every event a channel sent us, as it came, of the chats the allow-list has (part 2 writes it
 * together with the job that processes it, part 3 drops every other chat before this). The
 * channel's own id of the event makes a repeated delivery a no-op. Kept 30 days (the cleanup job).
 * `processed_at` is the only column that changes, so there is no `updated_at`.
 */
export const channelEvents = pgTable(
  'channel_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /** The number whose session sent it (stage 10, part 54): WhatsApp 1 or 2, 1 for Instagram. */
    account: accountColumn(),
    /** The channel's id of the event (WAHA: `evt_…`). */
    sourceId: text('source_id').notNull(),
    /** The kind of event (WAHA: `message.any`, `message.ack`, …). */
    event: text('event').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('channel_events_channel_account_source_id_key').on(
      t.channel,
      t.account,
      t.sourceId,
    ),
    // The cleanup, oldest first.
    index('channel_events_received_at_idx').on(t.receivedAt),
    check('channel_events_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('channel_events_account_check', accountRule(t.channel, t.account)),
  ],
);

/**
 * What the platform knows of each number of the WhatsApp allow-list (stage 3, part 3), and only of
 * those: its LID, so a message that names the chat by LID is admitted (the webhook drops every LID
 * not here), and whether the owner's account had a chat with it before it was connected
 * (`preexisting`: a conversation it starts is a manager's). The job `whatsapp.contacts` fills it
 * from WAHA and removes the numbers no longer listed; unlinking the number empties it.
 */
export const whatsappContacts = pgTable(
  'whatsapp_contacts',
  {
    /**
     * The number of the agency whose session WAHA was asked (stage 10, part 54): the LID and the
     * history of a contact are each number's own.
     */
    account: accountColumn(),
    /** Digits of the international number, as the allow-list has it. */
    number: text('number').notNull(),
    /** The digits of the LID (`…@lid` without the suffix); empty until WAHA gives one. */
    lid: text('lid'),
    /** Empty until checked (it needs the moment of connection and a working session). */
    preexisting: boolean('preexisting'),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A contact per number of the agency (migration 0118).
    primaryKey({ name: 'whatsapp_contacts_pkey', columns: [t.account, t.number] }),
    uniqueIndex('whatsapp_contacts_account_lid_key').on(t.account, t.lid),
    check('whatsapp_contacts_account_check', sql`${t.account} in (1, 2)`),
    check('whatsapp_contacts_number_check', sql`${t.number} ~ ${PHONE_NUMBER_SQL}`),
    check('whatsapp_contacts_lid_check', sql`${t.lid} ~ '^[0-9]{1,20}$'`),
  ],
);

/**
 * The WAHA session once it first worked: when (spec, section 8 — messages older than the first
 * connection are never added, and a chat older than it is `preexisting`). One row per session
 * name; unlinking the number removes it, so the next number starts afresh.
 */
export const whatsappSession = pgTable('whatsapp_session', {
  name: text('name').primaryKey(),
  connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
});

/**
 * The numbers of WhatsApp of the agency (stage 10, part 54): two rows, 1 and 2, written by the
 * migration. `session` — the name of its session in WAHA (the first keeps `default`, so the linked
 * number stays linked); `name` — what the managers see («Основной», «Второй»; the administrator
 * changes it in «Каналы»); `ai_enabled` — the AI answers the conversations of this number;
 * `added_at` — the administrator first pressed «Подключить» (the second number is watched only from
 * then; the first always). The number of the phone itself is never stored.
 */
export const whatsappAccounts = pgTable(
  'whatsapp_accounts',
  {
    id: smallint('id').$type<AccountId>().primaryKey(),
    session: text('session').notNull(),
    name: text('name').notNull(),
    aiEnabled: boolean('ai_enabled').notNull().default(true),
    addedAt: timestamp('added_at', { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('whatsapp_accounts_session_key').on(t.session),
    check('whatsapp_accounts_id_check', sql`${t.id} in (1, 2)`),
    check('whatsapp_accounts_session_check', sql`${t.session} ~ '^[a-z0-9_-]{1,40}$'`),
    check('whatsapp_accounts_name_check', sql`char_length(${t.name}) between 1 and 40`),
  ],
);
export type WhatsAppAccountRow = typeof whatsappAccounts.$inferSelect;

/**
 * The Instagram account of Zernio the channel goes through (stage 10, part 29; before,
 * ZERNIO_ACCOUNT_ID): one row, `id` 1, written from «Каналы» → Instagram (InstagramAccountStore).
 * `account_id` null — none is connected. `username` and `platform_user_id` stay after a disconnect:
 * the next account is told apart from the one before by them. `needs_reconnect_since` — Zernio
 * said it must be connected again: the alerts show it, the AI does not answer Instagram meanwhile.
 * Nothing of a customer.
 */
export const instagramAccount = pgTable(
  'instagram_account',
  {
    id: smallint('id').primaryKey().default(1),
    accountId: text('account_id'),
    username: text('username'),
    platformUserId: text('platform_user_id'),
    connectedAt: timestamp('connected_at', { withTimezone: true }),
    connectedBy: uuid('connected_by').references(() => managers.id, { onDelete: 'set null' }),
    needsReconnectSince: timestamp('needs_reconnect_since', { withTimezone: true }),
  },
  (t) => [
    check('instagram_account_id_check', sql`${t.id} = 1`),
    check('instagram_account_account_id_check', sql`char_length(${t.accountId}) between 1 and 100`),
    check('instagram_account_username_check', sql`char_length(${t.username}) between 1 and 100`),
    check(
      'instagram_account_platform_user_id_check',
      sql`char_length(${t.platformUserId}) between 1 and 100`,
    ),
  ],
);
export type InstagramAccountRow = typeof instagramAccount.$inferSelect;

/**
 * The marks of the return from Zernio's page of consent (stage 10, part 29): the SHA-256 of a
 * random mark (never the mark), the administrator who began, the profile of Zernio, 15 minutes,
 * and when it was used — once. Deleted a day after they expire.
 */
export const instagramConnectMarks = pgTable(
  'instagram_connect_marks',
  {
    hash: text('hash').primaryKey(),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    profileId: text('profile_id').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('instagram_connect_marks_expires_at_idx').on(t.expiresAt),
    check('instagram_connect_marks_hash_check', sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
    check(
      'instagram_connect_marks_profile_id_check',
      sql`char_length(${t.profileId}) between 1 and 100`,
    ),
  ],
);

/**
 * The states of a channel's session as the watchdog last saw them (stage 3, part 5): WAHA's own
 * (`SessionInfo.status`), `none` — WAHA has no session, `unavailable` — WAHA did not answer. The
 * same list as WHATSAPP_SESSION_STATES of @amin/contracts (a test checks that they agree).
 */
export const CHANNEL_SESSION_STATES = [
  'none',
  'unavailable',
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
] as const;
export type ChannelSessionState = (typeof CHANNEL_SESSION_STATES)[number];
/**
 * WhatsApp's limits on writing to new contacts (spec, section 8; WAHA `/timelock` — the reachout
 * timelock, error 463; `/capping` — the quota of new chats, error 475).
 */
export const CHANNEL_RESTRICTIONS = ['timelock', 'capping'] as const;
export type ChannelRestriction = (typeof CHANNEL_RESTRICTIONS)[number];
/** Why the watchdog restarted a session (spec, section 8 «Сторож канала»). */
export const RESTART_REASONS = ['session', 'send_failures', 'silence'] as const;
export type RestartReason = (typeof RESTART_REASONS)[number];

/**
 * What the watchdog (`channel.watchdog`, once a minute) last saw of each channel, one row per
 * channel: the state of the session and since when, a restriction of WhatsApp and when it ends,
 * its own last restart, and how far the reconcile got. Nothing of the account or of a chat: the
 * alerts of the admin panel are read from here. `message.send` reads it to hold messages while the
 * channel cannot take them.
 */
export const channelWatch = pgTable(
  'channel_watch',
  {
    channel: text('channel', { enum: CHANNELS }).notNull(),
    /** The number watched (stage 10, part 54): a row per number of WhatsApp. */
    account: accountColumn(),
    session: text('session', { enum: CHANNEL_SESSION_STATES }).notNull(),
    /** When the session was first seen in this state. */
    sessionSince: timestamp('session_since', { withTimezone: true }).notNull(),
    /** A restriction of WhatsApp in force; empty when none. */
    restriction: text('restriction', { enum: CHANNEL_RESTRICTIONS }),
    /** When it ends, as WhatsApp said; empty while unknown (an error 463 before the next check). */
    restrictedUntil: timestamp('restricted_until', { withTimezone: true }),
    /** The watchdog's last restart of the session, and why. */
    restartedAt: timestamp('restarted_at', { withTimezone: true }),
    restartReason: text('restart_reason', { enum: RESTART_REASONS }),
    /** Restarts in a row that did not bring the session back to WORKING; the watchdog stops at RESTARTS_MAX. */
    restartsInRow: integer('restarts_in_row').notNull().default(0),
    /** The end of the window the last complete reconcile read (its start time). */
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    // A row per channel and number (migration 0118).
    primaryKey({ name: 'channel_watch_pkey', columns: [t.channel, t.account] }),
    check('channel_watch_channel_check', sql`${t.channel} in ${sqlList(CHANNELS)}`),
    check('channel_watch_account_check', accountRule(t.channel, t.account)),
    check('channel_watch_session_check', sql`${t.session} in ${sqlList(CHANNEL_SESSION_STATES)}`),
    check(
      'channel_watch_restriction_check',
      sql`${t.restriction} in ${sqlList(CHANNEL_RESTRICTIONS)}`,
    ),
    check(
      'channel_watch_restricted_until_check',
      sql`${t.restrictedUntil} is null or ${t.restriction} is not null`,
    ),
    check(
      'channel_watch_restart_reason_check',
      sql`${t.restartReason} in ${sqlList(RESTART_REASONS)}`,
    ),
    check(
      'channel_watch_restarted_at_check',
      sql`(${t.restartedAt} is null) = (${t.restartReason} is null)`,
    ),
    check('channel_watch_restarts_in_row_check', sql`${t.restartsInRow} >= 0`),
  ],
);

/**
 * The kinds of the alerts of the platform (stage 6, part 2): what `system.watch` checks once a
 * minute, `probe` — the check of the way to the external monitor (`alert-probe`), and those the
 * night of the photos of Booking.com opens and closes (stage 10, part 70). The same list
 * as SYSTEM_ALERT_KINDS of @amin/contracts (a test checks that they agree).
 */
export const SYSTEM_ALERT_KINDS = [
  'whatsapp_down',
  'whatsapp_unpaired',
  'whatsapp_restricted',
  'openai_quota',
  'openai_key',
  'ai_budget',
  'ai_failing',
  'model_rate_limited',
  'supplier_auth',
  'catalog_stale',
  'kgs_rate',
  'queue_stuck',
  'dead_letter',
  'delivery_failed',
  'lost_messages',
  'disk_low',
  'backup_stale',
  'backup_check_stale',
  'public_down',
  'probe',
  'booking_reading_off',
  'booking_browser_down',
  'hotel_photos_folder',
] as const;
export type SystemAlertKind = (typeof SYSTEM_ALERT_KINDS)[number];
/** `open` — in force; `resolved` — over, kept as the history of the alerts. */
export const SYSTEM_ALERT_STATUSES = ['open', 'resolved'] as const;
export type SystemAlertStatus = (typeof SYSTEM_ALERT_STATUSES)[number];
/** The form of a code (SYSTEM_ALERT_CODE_PATTERN of @amin/contracts), for a CHECK. */
const SYSTEM_ALERT_CODE_SQL = sql.raw(`'^[a-z0-9_.:+-]{1,64}$'`);

/**
 * The alerts of the platform (stage 6, part 2): a row per alert from its opening to its end, one
 * open row of a kind at most (the partial unique index); the closed ones are the history.
 * `system.watch` opens a row after two checks in a row found the problem and closes it after three
 * that did not (`public_down`: three and two); the administrators see the open ones above every
 * page, and the external monitor (Healthchecks.io) gets the kind and the code. A kind, a code, a
 * number and times — nothing of a customer.
 */
export const systemAlerts = pgTable(
  'system_alerts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    kind: text('kind', { enum: SYSTEM_ALERT_KINDS }).notNull(),
    status: text('status', { enum: SYSTEM_ALERT_STATUSES }).notNull().default('open'),
    /** What exactly (`quota_exceeded`, `ai.reply`, the code of a failed backup); empty — nothing. */
    code: text('code'),
    /** The number of the rule at the last check: jobs, failures, percent of the disk free. */
    value: integer('value'),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    /** The last check that found it. */
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    /** When it was closed; empty while it is open. */
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    // One open alert of a kind: a second opening finds it (ON CONFLICT DO NOTHING); also the read
    // of the open ones every minute — a few rows, whatever the history.
    uniqueIndex('system_alerts_kind_open_key')
      .on(t.kind)
      .where(sql`${t.status} = 'open'`),
    // The history, newest first.
    index('system_alerts_opened_at_idx').on(t.openedAt),
    check('system_alerts_kind_check', sql`${t.kind} in ${sqlList(SYSTEM_ALERT_KINDS)}`),
    check('system_alerts_status_check', sql`${t.status} in ${sqlList(SYSTEM_ALERT_STATUSES)}`),
    check('system_alerts_code_check', sql`${t.code} ~ ${SYSTEM_ALERT_CODE_SQL}`),
    check(
      'system_alerts_resolved_at_check',
      sql`(${t.status} = 'open') = (${t.resolvedAt} is null)`,
    ),
  ],
);

/*
 * The AI (spec, sections 4 «Работа AI», «Продажа», «Управление» and 7; stage 4 plan, part 1): its
 * prompts, its turns and what each one did, the offers a conversation was shown, and the leads.
 * The model never sees a supplier's address, token or answer as it came: only what our tools give
 * it (the owner's decision, stage 4 plan).
 */

/**
 * The parts of the system prompt an administrator edits (the «AI» section, part 5), in the order
 * the section lists them: `system.*` go into every request (in the order of systemPromptKeys,
 * `ai-context.ts`, of the two `system.channel.*` the conversation's channel's own — stage 9,
 * part 1; `system.agency` — the agency's rules, stage 5, part 1, first in the list so the
 * owner finds it); `service.greeting` into the first turn of a conversation;
 * `service.handoff` is what the customer gets when the AI fails twice; `service.after_lead` tells
 * the AI what to say once a lead is made. The rules of prices, leads and safety are code, not text
 * here.
 */
export const PROMPT_KEYS = [
  'system.agency',
  'system.role',
  'system.sales',
  'system.handoff',
  'system.style',
  'system.channel.whatsapp',
  'system.channel.instagram',
  'service.greeting',
  'service.handoff',
  'service.after_lead',
] as const;
export type PromptKey = (typeof PROMPT_KEYS)[number];
/** The longest text of one version, in characters. */
export const PROMPT_CONTENT_MAX = 20_000;

/**
 * Every version of every prompt. An edit adds a version (the next number) and makes it the active
 * one; going back makes an earlier one active again. One version of a key is active, and the first
 * versions come from migrations 0023 and (`system.agency`) 0029. Rows are never deleted: who wrote
 * what stays.
 */
export const prompts = pgTable(
  'prompts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    key: text('key', { enum: PROMPT_KEYS }).notNull(),
    /** From 1, per key. */
    version: integer('version').notNull(),
    content: text('content').notNull(),
    active: boolean('active').notNull().default(false),
    /** The administrator who wrote it; empty for the first versions (the migration). */
    createdBy: uuid('created_by').references(() => managers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('prompts_key_version_key').on(t.key, t.version),
    // One active version per key; also the read of the active ones (a few rows).
    uniqueIndex('prompts_key_active_key')
      .on(t.key)
      .where(sql`${t.active}`),
    check('prompts_key_check', sql`${t.key} in ${sqlList(PROMPT_KEYS)}`),
    check('prompts_version_check', sql`${t.version} >= 1`),
    check(
      'prompts_content_check',
      sql`char_length(${t.content}) between 1 and ${sql.raw(String(PROMPT_CONTENT_MAX))}`,
    ),
  ],
);

/**
 * `running` — a job holds the turn (its lease); `done` — it ended, with a reply or without one;
 * `interrupted` — the worker stopped under it (the job runs again); `failed` — it failed.
 */
export const AI_TURN_STATUSES = ['running', 'done', 'interrupted', 'failed'] as const;
export type AiTurnStatus = (typeof AI_TURN_STATUSES)[number];

/**
 * One turn of the AI in a conversation (spec, section 7): the job `ai.reply` from the silence to the
 * reply. At most one turn of a conversation runs at a time: its row is `running` (the partial
 * unique index), and its lease says until when; a job that finds a live lease of another puts
 * itself off, one that finds a lease run out takes the turn over. A turn may start over when the
 * customer writes meanwhile: each pass is a row of `ai_runs`.
 */
export const aiTurns = pgTable(
  'ai_turns',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    status: text('status', { enum: AI_TURN_STATUSES }).notNull().default('running'),
    /** No other job takes this turn before this time; the job renews it while it works. */
    leaseUntil: timestamp('lease_until', { withTimezone: true }).notNull(),
    /** Times the turn started over because the customer wrote again (`pace.maxRestarts`). */
    restarts: smallint('restarts').notNull().default(0),
    createdAt: createdAt(),
    /** When it stopped running; empty while it runs. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('ai_turns_running_key')
      .on(t.conversationId)
      .where(sql`${t.status} = 'running'`),
    // The turns of a conversation; also what its removal deletes without reading the table.
    index('ai_turns_conversation_id_idx').on(t.conversationId, t.createdAt),
    // The turns by their age: the cleanup removes those older than 180 days (stage 6, part 3).
    index('ai_turns_created_at_idx').on(t.createdAt),
    check('ai_turns_status_check', sql`${t.status} in ${sqlList(AI_TURN_STATUSES)}`),
    check('ai_turns_restarts_check', sql`${t.restarts} >= 0`),
    check('ai_turns_finished_at_check', sql`(${t.status} = 'running') = (${t.finishedAt} is null)`),
  ],
);

/**
 * Where a pass came from: a conversation of a customer (`chat`), the test chat of the «AI»
 * section (`test_chat`, stage 6, part 5b), the search of the link of a hotel at Booking.com
 * (`hotel_link`, stage 6, part 5c), the read of the facts of a hotel there (`hotel_facts`, stage
 * 10, part 52) or a model's look at a photo of a hotel (`hotel_photo`, part 69) — all but the first
 * without a conversation. `AI_RUN_SOURCES` of @amin/contracts has the same list (a test checks).
 */
export const AI_RUN_SOURCES = [
  'chat',
  'test_chat',
  'hotel_link',
  'hotel_facts',
  'hotel_photo',
  // Stage 10, part 90: the answer of a customer's question about a hotel in the web.
  'hotel_question',
] as const;
export type AiRunSource = (typeof AI_RUN_SOURCES)[number];

/**
 * `running` — the model is being asked; `replied` — its reply is queued; `superseded` — the
 * customer wrote meanwhile and the turn started over without this reply; `failed` — the model or
 * our code failed (`error`); `interrupted` — the worker stopped.
 */
export const AI_RUN_STATUSES = [
  'running',
  'replied',
  'superseded',
  'failed',
  'interrupted',
] as const;
export type AiRunStatus = (typeof AI_RUN_STATUSES)[number];

/**
 * One pass of a turn: the requests to the model and the tools it called, until one reply (spec,
 * section 7, step 5). Counts and codes only: no text of the customer or of the model, so a run is
 * kept for good (the cost by day, the «AI» section); what the tools were given and gave back is in
 * `tool_calls`, kept 90 days. The cost is in US dollars by the prices of `AI_MODELS` at the time.
 */
export const aiRuns = pgTable(
  'ai_runs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /**
     * The turn of the pass; empty once the cleanup removed the turn (older than 180 days, stage 6,
     * part 3): the pass itself — counts, cost, codes — stays for good.
     */
    turnId: uuid('turn_id').references(() => aiTurns.id, { onDelete: 'set null' }),
    /**
     * The conversation of the pass; empty for a pass of the test chat (`source` `test_chat`, stage
     * 6, part 5b): nothing of such a pass is a customer's.
     */
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'cascade',
    }),
    /**
     * The customer's latest message the run saw: the one it answers (the trace). Not what tells a
     * repeated job: an edit after a reply (part 4) starts a turn with the same latest message, so
     * a repeated job is told by `conversations.ai_due_at` (cleared when a turn is taken) and its
     * turn's status.
     */
    triggerMessageId: uuid('trigger_message_id').references(() => messages.id, {
      onDelete: 'set null',
    }),
    /** The AI's reply it queued; empty until then, or when there is none. */
    replyMessageId: uuid('reply_message_id').references(() => messages.id, {
      onDelete: 'set null',
    }),
    /** The model's id (`AI_MODELS`), as the request named it. */
    model: text('model').notNull(),
    /** The reasoning effort of the requests (`reasoning.effort`). */
    effort: text('effort').notNull(),
    /** Where the pass came from (AI_RUN_SOURCES): only `chat` has a conversation. */
    source: text('source', { enum: AI_RUN_SOURCES }).notNull().default('chat'),
    /** The version of each prompt the requests were built from. */
    promptVersions: jsonb('prompt_versions')
      .$type<Partial<Record<PromptKey, number>>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: text('status', { enum: AI_RUN_STATUSES }).notNull().default('running'),
    /** Requests to the model so far. */
    steps: smallint('steps').notNull().default(0),
    /** Tokens of all its requests together: input (the cache's included), then of the cache. */
    inputTokens: integer('input_tokens').notNull().default(0),
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
    /** Output, the reasoning's included; then the reasoning alone. */
    outputTokens: integer('output_tokens').notNull().default(0),
    reasoningTokens: integer('reasoning_tokens').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 12, scale: 8, mode: 'number' }).notNull().default(0),
    /** From its start to its end; empty while it runs. */
    durationMs: integer('duration_ms'),
    /** Why it failed: a code (`model_unavailable`, `incomplete`, …), never a text of the model. */
    error: text('error'),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    // The runs of a conversation, newest first.
    index('ai_runs_conversation_id_created_at_idx').on(t.conversationId, t.createdAt),
    index('ai_runs_turn_id_idx').on(t.turnId),
    // The cost by day (the «AI» section) and the daily limit: the runs of a range of time.
    index('ai_runs_created_at_idx').on(t.createdAt),
    // The failed passes by their time (stage 6, part 3): the «AI» tab of «Ошибки» (a page by the
    // time and the id) and the alert ai_failing read them without the passes that did not fail.
    index('ai_runs_failed_created_at_idx')
      .on(t.createdAt, t.id)
      .where(sql`${t.status} = 'failed'`),
    // The run behind a message: its trace (the reply), or whether it was answered (the trigger);
    // also what a message's removal clears without reading the table.
    index('ai_runs_trigger_message_id_idx')
      .on(t.triggerMessageId)
      .where(sql`${t.triggerMessageId} is not null`),
    uniqueIndex('ai_runs_reply_message_id_key')
      .on(t.replyMessageId)
      .where(sql`${t.replyMessageId} is not null`),
    check('ai_runs_status_check', sql`${t.status} in ${sqlList(AI_RUN_STATUSES)}`),
    check(
      'ai_runs_tokens_check',
      sql`${t.steps} >= 0 and ${t.inputTokens} >= 0 and ${t.cacheReadTokens} >= 0 and ${t.cacheWriteTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.reasoningTokens} >= 0`,
    ),
    check('ai_runs_cost_usd_check', sql`${t.costUsd} >= 0`),
    check('ai_runs_duration_ms_check', sql`${t.durationMs} >= 0`),
    check('ai_runs_error_check', sql`char_length(${t.error}) between 1 and 100`),
    check('ai_runs_finished_at_check', sql`(${t.status} = 'running') = (${t.finishedAt} is null)`),
    check('ai_runs_source_check', sql`${t.source} in ${sqlList(AI_RUN_SOURCES)}`),
    check(
      'ai_runs_source_conversation_check',
      sql`(${t.source} = 'chat') = (${t.conversationId} is not null)`,
    ),
  ],
);

/**
 * One request about a file of a customer (stage 5, part 4): a transcription of a voice message, and
 * (part 5) a description of a photo. Counts and codes only, never a text: a run is kept for good, as
 * `ai_runs` is, and its cost counts against the daily limit of the AI with theirs. A run is
 * `running` from the moment its cost is reserved — by the seconds read from the file, before the
 * request — until the answer: `done` with the cost billed, or `failed` with a code.
 */
export const mediaRuns = pgTable(
  'media_runs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    attachmentId: uuid('attachment_id')
      .notNull()
      .references(() => attachments.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: MEDIA_RUN_KINDS }).notNull(),
    /** The model's id (`SPEECH_MODELS`; `AI_MODELS` for a photo). */
    model: text('model').notNull(),
    status: text('status', { enum: MEDIA_RUN_STATUSES }).notNull().default('running'),
    /** Seconds of audio: read from the file while it runs, billed once done. */
    audioSeconds: numeric('audio_seconds', { precision: 9, scale: 3, mode: 'number' }),
    /** Tokens of a description (part 5). */
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    /** US dollars: reserved while it runs, billed once done; what a failure may have cost. */
    costUsd: numeric('cost_usd', { precision: 12, scale: 8, mode: 'number' }).notNull().default(0),
    /** How long the request took; empty while it runs. */
    durationMs: integer('duration_ms'),
    /** Why it failed: a code (`stt_rejected`, `interrupted`, …), never a text. */
    error: text('error'),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    // The cost by day (the «AI» section) and the daily limit: the runs of a range of time.
    index('media_runs_created_at_idx').on(t.createdAt),
    // What a removal of an attachment or a conversation takes with it, without reading the table.
    index('media_runs_attachment_id_idx').on(t.attachmentId),
    index('media_runs_conversation_id_idx').on(t.conversationId),
    check('media_runs_kind_check', sql`${t.kind} in ${sqlList(MEDIA_RUN_KINDS)}`),
    check('media_runs_status_check', sql`${t.status} in ${sqlList(MEDIA_RUN_STATUSES)}`),
    check(
      'media_runs_counts_check',
      sql`${t.audioSeconds} >= 0 and ${t.inputTokens} >= 0 and ${t.outputTokens} >= 0 and ${t.costUsd} >= 0 and ${t.durationMs} >= 0`,
    ),
    check(
      'media_runs_error_check',
      sql`char_length(${t.error}) between 1 and ${sql.raw(String(EXTRACT_ERROR_MAX))}`,
    ),
    check(
      'media_runs_finished_at_check',
      sql`(${t.status} = 'running') = (${t.finishedAt} is null)`,
    ),
  ],
);

/** How a call of a tool ended: with its answer, or with an error code. */
export const TOOL_CALL_STATUSES = ['ok', 'error'] as const;
export type ToolCallStatus = (typeof TOOL_CALL_STATUSES)[number];

/**
 * Every call of a tool of a run, with what it was given and what it gave back as the model saw
 * them. `create_lead` is given the customer's name, so these rows are kept 90 days (the cleanup
 * job), the run itself for good (the owner's decision, stage 4 plan, question 6).
 */
export const toolCalls = pgTable(
  'tool_calls',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    aiRunId: uuid('ai_run_id')
      .notNull()
      .references(() => aiRuns.id, { onDelete: 'cascade' }),
    /** The request to the model that asked for it, from 1. */
    step: smallint('step').notNull(),
    name: text('name').notNull(),
    input: jsonb('input').$type<Record<string, unknown>>().notNull(),
    /** Its answer; empty when it failed before it had one. */
    output: jsonb('output').$type<Record<string, unknown>>(),
    status: text('status', { enum: TOOL_CALL_STATUSES }).notNull(),
    /** Why it failed: a code (`supplier_unavailable`, `bad_request: <field>`), no supplier's text. */
    error: text('error'),
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The steps of a run, in order (the trace).
    index('tool_calls_ai_run_id_idx').on(t.aiRunId, t.step),
    // The cleanup, oldest first.
    index('tool_calls_created_at_idx').on(t.createdAt),
    // The failures, newest first (the «Ошибки» section): few at any time.
    index('tool_calls_error_created_at_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'error'`),
    check('tool_calls_status_check', sql`${t.status} in ${sqlList(TOOL_CALL_STATUSES)}`),
    check('tool_calls_step_check', sql`${t.step} >= 1`),
    check('tool_calls_name_check', sql`char_length(${t.name}) between 1 and 64`),
    check('tool_calls_error_check', sql`char_length(${t.error}) between 1 and 200`),
    check('tool_calls_duration_ms_check', sql`${t.durationMs} >= 0`),
  ],
);

/**
 * The trace of every call of a tool of a run without the customer's data (stage 10, part 49 — the
 * task of 01.12: «нечем разбирать ошибки», every live conversation of the 14 days erased with its
 * calls; the owner, 2026-12-01: 30 days, without the name, the phone and the text of the
 * messages, and it stays when the customer is erased): the tool, the parameters of the search
 * (TRACE_PARAMS of ai/tool-trace.ts), what came back (the status, the codes, the numbers, the
 * lengths of the lists), how long. Of the test chat too. Kept 30 days (the cleanup job); the run
 * itself (`ai_runs`) stays for good.
 */
export const aiToolTraces = pgTable(
  'ai_tool_traces',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    aiRunId: uuid('ai_run_id')
      .notNull()
      .references(() => aiRuns.id, { onDelete: 'cascade' }),
    /** The request to the model that asked for it, from 1. */
    step: smallint('step').notNull(),
    name: text('name').notNull(),
    /** The parameters of the search the model gave (traceParams). */
    params: jsonb('params').$type<Record<string, unknown>>().notNull(),
    /** What the answer was (traceResult): no text. */
    result: jsonb('result').$type<Record<string, unknown>>().notNull(),
    status: text('status', { enum: TOOL_CALL_STATUSES }).notNull(),
    /** The code of a failure, as `tool_calls.error`. */
    error: text('error'),
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The steps of a run, in order.
    index('ai_tool_traces_ai_run_id_idx').on(t.aiRunId, t.step),
    // The cleanup, oldest first; the reports of a range of days.
    index('ai_tool_traces_created_at_idx').on(t.createdAt),
    check('ai_tool_traces_status_check', sql`${t.status} in ${sqlList(TOOL_CALL_STATUSES)}`),
    check('ai_tool_traces_step_check', sql`${t.step} >= 1`),
    check('ai_tool_traces_name_check', sql`char_length(${t.name}) between 1 and 64`),
    check('ai_tool_traces_error_check', sql`char_length(${t.error}) between 1 and 200`),
    check('ai_tool_traces_duration_ms_check', sql`${t.durationMs} >= 0`),
  ],
);

/** The way of a turn of the test chat: TEST_CHAT_TURN_STATUSES of @amin/contracts (a test checks). */
export const TEST_CHAT_TURN_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type TestChatTurnStatus = (typeof TEST_CHAT_TURN_STATUSES)[number];

/**
 * One turn of the test chat of the «AI» section (stage 6, part 5b): what the administrator sent (the
 * whole history of the test and the offers it was shown), then the reply, the report and the offers
 * shown after it, or the code of a failure. The pass of the turn is a row of `ai_runs` (`source`
 * `test_chat`), kept for good with its cost; this row holds the texts of the administrator's test
 * and goes in a day (the cleanup). `queued` → `running` (the worker took it) → `done` or `failed`.
 */
export const aiTestTurns = pgTable(
  'ai_test_turns',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    status: text('status', { enum: TEST_CHAT_TURN_STATUSES }).notNull().default('queued'),
    /** The history of the test and the offers it was shown, as the panel sent them. */
    request: jsonb('request').$type<TestChatRequest>().notNull(),
    /** The pass of the turn; empty until it started, or once the pass was removed. */
    aiRunId: uuid('ai_run_id').references(() => aiRuns.id, { onDelete: 'set null' }),
    reply: text('reply'),
    report: jsonb('report').$type<TestChatReport>(),
    /** Why it failed: the code of the pass (`model_unavailable`, `budget`), never a text. */
    error: text('error'),
    /** The offers shown after the turn, under their numbers: what the panel sends back next. */
    shown: jsonb('shown')
      .$type<TestChatShown[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
    /** When it ended; empty while it is queued or runs. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    // The cleanup, oldest first.
    index('ai_test_turns_created_at_idx').on(t.createdAt),
    // The one unfinished turn of an administrator (a few rows at any time).
    index('ai_test_turns_pending_idx')
      .on(t.managerId)
      .where(sql`${t.status} in ('queued', 'running')`),
    check('ai_test_turns_status_check', sql`${t.status} in ${sqlList(TEST_CHAT_TURN_STATUSES)}`),
    check('ai_test_turns_error_check', sql`char_length(${t.error}) between 1 and 100`),
    check(
      'ai_test_turns_finished_at_check',
      sql`(${t.status} in ('queued', 'running')) = (${t.finishedAt} is null)`,
    ),
  ],
);

/** The way of a run of the check (stage 10, part 10): EVAL_RUN_STATUSES of @amin/contracts. */
export const EVAL_RUN_STATUSES = ['queued', 'running', 'done', 'failed', 'stopped'] as const;

/**
 * The runs of the test dialogues of the AI from the panel (stage 10, part 10; migration 0057): who
 * asked, the dialogues and the ceiling, the draft of a prompt, the progress and the outcome by
 * dialogue — codes, numbers and, of a step with a violation, the short texts of the made-up
 * dialogue; nothing of a customer. The newest EVAL_RUNS_KEPT stay (EvalRuns.start removes the rest).
 */
export const aiEvalRuns = pgTable(
  'ai_eval_runs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Who started it; empty once the account is gone. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    status: text('status', { enum: EVAL_RUN_STATUSES }).notNull().default('queued'),
    /** The dialogues asked for; empty — the whole set. */
    scenarioIds: jsonb('scenario_ids')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    budgetUsd: numeric('budget_usd', { precision: 10, scale: 4, mode: 'number' }).notNull(),
    /** The draft of a prompt the run goes with in place of its active text; empty — none. */
    prompt: jsonb('prompt').$type<EvalRunPrompt>(),
    /** The model and the effort of the run, once it started. */
    model: text('model'),
    effort: text('effort'),
    total: integer('total').notNull().default(0),
    done: integer('done').notNull().default(0),
    /** The clean dialogues, once it is over. */
    clean: integer('clean'),
    costUsd: numeric('cost_usd', { precision: 12, scale: 8, mode: 'number' }).notNull().default(0),
    results: jsonb('results')
      .$type<EvalRunScenario[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /** Why it failed: a code (`internal`, `cancelled`), never a text. */
    error: text('error'),
    createdAt: createdAt(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    /** When it ended; empty while it is queued or runs. */
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    // The list, newest first, and the removal of the oldest.
    index('ai_eval_runs_created_at_idx').on(t.createdAt),
    check('ai_eval_runs_status_check', sql`${t.status} in ${sqlList(EVAL_RUN_STATUSES)}`),
    check('ai_eval_runs_budget_check', sql`${t.budgetUsd} > 0 and ${t.budgetUsd} <= 10`),
    check('ai_eval_runs_error_check', sql`char_length(${t.error}) between 1 and 100`),
    check(
      'ai_eval_runs_finished_at_check',
      sql`(${t.status} in ('queued', 'running')) = (${t.finishedAt} is null)`,
    ),
  ],
);

/**
 * The offers the AI showed a conversation, under short numbers of that conversation (unique;
 * the customer and the model see an offer's place in its list, `№1`, `№2`, … — stage 6, part 5d;
 * the model never sees an offer's id). A lead is made only by a number shown to its own
 * conversation; the search itself may be another's (the cache). Goes with the offer (30 days).
 */
export const conversationOffers = pgTable(
  'conversation_offers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    /** The number the model sees, from 1, per conversation. */
    number: integer('number').notNull(),
    offerId: uuid('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    shownAt: timestamp('shown_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('conversation_offers_conversation_id_number_key').on(t.conversationId, t.number),
    uniqueIndex('conversation_offers_conversation_id_offer_id_key').on(t.conversationId, t.offerId),
    // What the cleanup of offers removes with them, without reading the table.
    index('conversation_offers_offer_id_idx').on(t.offerId),
    check('conversation_offers_number_check', sql`${t.number} >= 1`),
  ],
);

/**
 * Whether the only child of a party needs a bed of its own (stage 10, part 92 — the owner,
 * 2026-12-10: «если всего 1 ребенок то лучше уточнять нужна отдельная кровать или нет. и показывать
 * потом подходящие»): what the AI asked and what the customer said, one row per conversation —
 * of the party it was asked of (`party`: adults and the ages, ai/child-bed-asks.ts). `asked` — the
 * question went, no answer yet; `needed` — a bed of its own; `not_needed` — the child may sleep with
 * the parents; `any` — asked, no answer: not asked again. A new party asks again.
 */
export const CHILD_BED_STATES = ['asked', 'needed', 'not_needed', 'any'] as const;
export type ChildBedState = (typeof CHILD_BED_STATES)[number];

export const conversationChildBeds = pgTable(
  'conversation_child_beds',
  {
    conversationId: uuid('conversation_id')
      .primaryKey()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    party: text('party').notNull(),
    state: text('state', { enum: CHILD_BED_STATES }).notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('conversation_child_beds_state_check', sql`${t.state} in ${sqlList(CHILD_BED_STATES)}`),
    check('conversation_child_beds_party_check', sql`char_length(${t.party}) between 1 and 60`),
  ],
);

/** The way of a lead (spec, section 4 «Продажа»). */
export const LEAD_STATUSES = ['new', 'in_progress', 'booked', 'paid', 'cancelled'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
/** What the recheck of the price found: `RECHECK_STATUSES` of @amin/contracts (a test checks). */
export const LEAD_RECHECK_STATUSES = ['same', 'changed', 'unavailable', 'unconfirmed'] as const;
export type LeadRecheckStatus = (typeof LEAD_RECHECK_STATUSES)[number];
/** Who made the lead: the AI (`create_lead`), or a manager by hand. */
/** Stage 10, part 97: `excursion` — a lead of an excursion tour of the agency, by the AI. */
export const LEAD_SOURCES = ['ai', 'manager', 'excursion'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/**
 * A lead: a customer chose an offer (spec, section 7 «Заявка»). One per conversation and offer: the
 * AI asking again gives the same lead. The offer stays as long as the lead does (RESTRICT, and the
 * cleanup of searches leaves the searches of leads alone). The phone is the channel's, never the
 * model's.
 */
export const leads = pgTable(
  'leads',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /*
     * No cascade: a conversation and a customer are never deleted while they have leads. A lead a
     * manager writes by hand (stage 10, part 46: from the card of a customer or of a deal) has no
     * conversation and no offer: its hotel, dates and sum are its own columns below.
     */
    conversationId: uuid('conversation_id').references(() => conversations.id),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    offerId: uuid('offer_id').references(() => offers.id, { onDelete: 'restrict' }),
    source: text('source', { enum: LEAD_SOURCES }).notNull(),
    status: text('status', { enum: LEAD_STATUSES }).notNull().default('new'),
    /** The price of the offer when it was found, in `currency`. */
    priceAtSearch: numeric('price_at_search', {
      precision: 12,
      scale: 2,
      mode: 'number',
    }).notNull(),
    /** The price the recheck found: with `same` and `changed`, empty otherwise. */
    priceAtRecheck: numeric('price_at_recheck', { precision: 12, scale: 2, mode: 'number' }),
    recheckStatus: text('recheck_status', { enum: LEAD_RECHECK_STATUSES }).notNull(),
    currency: text('currency').notNull(),
    /** As the customer gave it. */
    customerName: text('customer_name').notNull(),
    /** Digits of the international number, from the channel; empty when the channel has none. */
    phone: text('phone'),
    /** The supplier's number of the booking, once a manager made it. */
    supplierBookingRef: text('supplier_booking_ref'),
    /** Our commission on the lead, in `currency`; empty until known. */
    commissionAmount: numeric('commission_amount', { precision: 12, scale: 2, mode: 'number' }),
    /** Not read and not written since stage 10, part 57: as `conversations.assigned_manager_id`. */
    formerManagerId: uuid('assigned_manager_id').references(() => managers.id, {
      onDelete: 'set null',
    }),
    note: text('note'),
    /*
     * What a manager writes in the lead (stage 10, part 46; task 3, item 6), over what the offer
     * says: the hotel, the place, the date and the nights, who travels, the sum (in `currency`),
     * the date payment is due, the tour (room, meal, operator). Empty — as the offer has it; a lead
     * by hand has only these.
     */
    hotelName: text('hotel_name'),
    resortName: text('resort_name'),
    checkIn: date('check_in', { mode: 'string' }),
    nights: smallint('nights'),
    adults: smallint('adults'),
    childrenAges: smallint('children_ages').array(),
    amount: numeric('amount', { precision: 12, scale: 2, mode: 'number' }),
    paymentDueOn: date('payment_due_on', { mode: 'string' }),
    tour: text('tour'),
    /**
     * The deal of the lead (stage 8). Empty until `deal.sweep` links it, within a minute: a lead is
     * made on the AI's way, where the CRM writes nothing. Empty for good when the customer's data
     * were erased before it was linked.
     */
    dealId: uuid('deal_id').references((): AnyPgColumn => deals.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('leads_conversation_id_offer_id_key').on(t.conversationId, t.offerId),
    index('leads_deal_id_idx')
      .on(t.dealId)
      .where(sql`${t.dealId} is not null`),
    index('leads_unlinked_idx')
      .on(t.createdAt)
      .where(sql`${t.dealId} is null`),
    // RESTRICT is checked by it when the cleanup removes offers.
    index('leads_offer_id_idx').on(t.offerId),
    index('leads_customer_id_idx').on(t.customerId),
    // The «Заявки» section, newest first: all, or of one status; `id` breaks ties of the paging.
    index('leads_created_at_idx').on(t.createdAt, t.id),
    index('leads_status_created_at_idx').on(t.status, t.createdAt, t.id),
    check('leads_source_check', sql`${t.source} in ${sqlList(LEAD_SOURCES)}`),
    check('leads_status_check', sql`${t.status} in ${sqlList(LEAD_STATUSES)}`),
    check(
      'leads_recheck_status_check',
      sql`${t.recheckStatus} in ${sqlList(LEAD_RECHECK_STATUSES)}`,
    ),
    check(
      'leads_price_at_recheck_check',
      sql`(${t.recheckStatus} in ('same', 'changed')) = (${t.priceAtRecheck} is not null)`,
    ),
    check(
      'leads_prices_check',
      sql`${t.priceAtSearch} >= 0 and ${t.priceAtRecheck} >= 0 and ${t.commissionAmount} >= 0`,
    ),
    check('leads_customer_name_check', sql`char_length(${t.customerName}) between 1 and 200`),
    check('leads_phone_check', sql`${t.phone} ~ ${PHONE_NUMBER_SQL}`),
    // Stage 10, part 97: a lead of an excursion tour has no offer either — its fields say it.
    check(
      'leads_manual_check',
      sql`(${t.offerId} is not null or ${t.source} in ('manager', 'excursion')) and char_length(${t.hotelName}) between 1 and 200 and char_length(${t.resortName}) between 1 and 100 and char_length(${t.tour}) between 1 and 500 and ${t.nights} between 1 and 60 and ${t.amount} >= 0 and ${t.adults} between 1 and ${sql.raw(String(TOURISTS_ADULTS_MAX))} and cardinality(${t.childrenAges}) <= ${sql.raw(String(TOURISTS_CHILDREN_MAX))} and 0 <= all(${t.childrenAges}) and 17 >= all(${t.childrenAges})`,
    ),
    // A lead of an excursion tour: never of an offer, always of its tour and its date.
    check(
      'leads_excursion_check',
      sql`${t.source} <> 'excursion' or (${t.offerId} is null and ${t.hotelName} is not null and ${t.checkIn} is not null)`,
    ),
    // One lead of a conversation, a tour and a date: the customer's «беру» twice is one lead.
    uniqueIndex('leads_excursion_key')
      .on(t.conversationId, t.hotelName, t.checkIn)
      .where(sql`${t.source} = 'excursion'`),
  ],
);

/** Every change of a lead's status, and every comment on it (spec, section 4 «Продажа»). */
export const leadEvents = pgTable(
  'lead_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    /** The manager; empty for the AI and the system. */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    /** Empty for the lead's creation. */
    fromStatus: text('from_status', { enum: LEAD_STATUSES }),
    toStatus: text('to_status', { enum: LEAD_STATUSES }).notNull(),
    comment: text('comment'),
    createdAt: createdAt(),
  },
  (t) => [
    index('lead_events_lead_id_idx').on(t.leadId, t.createdAt),
    check('lead_events_from_status_check', sql`${t.fromStatus} in ${sqlList(LEAD_STATUSES)}`),
    check('lead_events_to_status_check', sql`${t.toStatus} in ${sqlList(LEAD_STATUSES)}`),
  ],
);

/*
 * The CRM (stage 8; the spec of the CRM, section 4). The lists are those of @amin/contracts (a test
 * checks that they agree).
 */
export const DEAL_STAGES = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
  'booked',
  'paid',
  'in_trip',
  'returned',
] as const;
export const DEAL_ALL_STAGES = [...DEAL_STAGES, 'lost'] as const;
export const DEAL_STAGE_SOURCES = ['auto', 'manager'] as const;
export const DEAL_ALL_LOST_REASONS = [
  'expensive',
  'wrong_dates',
  'competitor',
  'silent',
  'other',
  'customer_erased',
  'merged',
  // Stage 10, part 106: the contact was marked «Не клиент».
  'not_customer',
] as const;
export const DEAL_EVENT_KINDS = [
  'created',
  'stage',
  'assigned',
  'details',
  'lost',
  'reopened',
  'comment',
] as const;
export const DEAL_EVENT_ACTORS = ['auto', 'manager'] as const;
export const DEAL_EVENT_FACTS = [
  'customer_message',
  'ai_or_manager_reply',
  'offers_shown',
  'offer_chosen',
  'lead_created',
  'lead_status',
  'migration',
] as const;

/**
 * One way of a customer from the first message to the trip. At most one open deal per customer
 * (`deals_open_customer_key`); a lead is an account of one tour, the deal is the way. No
 * `updated_at`: `synced_at` changes every minute.
 */
export const deals = pgTable(
  'deals',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    // No cascade: a customer or a conversation with deals is never deleted.
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    /**
     * The conversation the customer wrote to last. Empty for a deal a manager opened for a customer
     * who has not written (stage 10, part 46: one who phoned or came in); `deal.sweep` fills it
     * when the customer writes.
     */
    conversationId: uuid('conversation_id').references(() => conversations.id),
    /** The deal before this one, of a customer who came back. */
    previousDealId: uuid('previous_deal_id').references((): AnyPgColumn => deals.id),
    stage: text('stage', { enum: DEAL_ALL_STAGES }).notNull(),
    /** `manager` — the job leaves the stage alone. */
    stageSource: text('stage_source', { enum: DEAL_STAGE_SOURCES }).notNull().default('auto'),
    stageChangedAt: timestamp('stage_changed_at', { withTimezone: true }).notNull().defaultNow(),
    /** Facts older than this do not move the stage. */
    factsSince: timestamp('facts_since', { withTimezone: true }).notNull(),
    /** Not read and not written since stage 10, part 57: as `conversations.assigned_manager_id`. */
    formerManagerId: uuid('assigned_manager_id').references(() => managers.id, {
      onDelete: 'set null',
    }),
    destination: text('destination'),
    tripFrom: date('trip_from', { mode: 'string' }),
    tripTo: date('trip_to', { mode: 'string' }),
    amount: numeric('amount', { precision: 12, scale: 2, mode: 'number' }),
    currency: text('currency'),
    /** A manager edited the place, the dates or the sum: the job no longer writes them. */
    detailsByManager: boolean('details_by_manager').notNull().default(false),
    paymentDueOn: date('payment_due_on', { mode: 'string' }),
    /**
     * Who travels, as a manager wrote it (stage 10, part 46): the adults and the age of each child;
     * empty — not known.
     */
    adults: smallint('adults'),
    childrenAges: smallint('children_ages').array(),
    /**
     * A manager's reminder on the deal (stage 10, part 46: «перезвонить»): the day it is due and its
     * text. Both or neither. Not read and not written since stage 10, part 107: migration 0133 made
     * each a manager's follow-up (`follow_ups`); a later part drops the columns.
     */
    reminderOn: date('reminder_on', { mode: 'string' }),
    reminderText: text('reminder_text'),
    lostReason: text('lost_reason', { enum: DEAL_ALL_LOST_REASONS }),
    lostComment: text('lost_comment'),
    lostFromStage: text('lost_from_stage', { enum: DEAL_STAGES }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    /** The last action of a manager on the deal. */
    touchedAt: timestamp('touched_at', { withTimezone: true }).notNull().defaultNow(),
    /** When the job last read the facts; empty — not yet. */
    syncedAt: timestamp('synced_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('deals_open_customer_key')
      .on(t.customerId)
      .where(sql`${t.stage} not in ('returned', 'lost')`),
    index('deals_open_stage_idx')
      .on(t.stage, t.stageChangedAt, t.id)
      .where(sql`${t.stage} not in ('returned', 'lost')`),
    index('deals_open_assigned_idx')
      .on(t.formerManagerId, t.stageChangedAt, t.id)
      .where(sql`${t.stage} not in ('returned', 'lost')`),
    index('deals_closed_idx')
      .on(t.closedAt, t.id)
      .where(sql`${t.stage} in ('returned', 'lost')`),
    index('deals_customer_id_idx').on(t.customerId, t.createdAt),
    index('deals_conversation_id_idx').on(t.conversationId),
    index('deals_payment_due_idx')
      .on(t.paymentDueOn)
      .where(sql`${t.stage} = 'booked'`),
    index('deals_reminder_idx')
      .on(t.reminderOn)
      .where(sql`${t.reminderOn} is not null and ${t.stage} not in ('returned', 'lost')`),
    check(
      'deals_reminder_check',
      sql`(${t.reminderOn} is null) = (${t.reminderText} is null) and char_length(${t.reminderText}) between 1 and 200`,
    ),
    check('deals_stage_check', sql`${t.stage} in ${sqlList(DEAL_ALL_STAGES)}`),
    check('deals_stage_source_check', sql`${t.stageSource} in ${sqlList(DEAL_STAGE_SOURCES)}`),
    check('deals_destination_check', sql`char_length(${t.destination}) between 1 and 100`),
    check(
      'deals_tourists_check',
      sql`${t.adults} between 1 and ${sql.raw(String(TOURISTS_ADULTS_MAX))} and cardinality(${t.childrenAges}) <= ${sql.raw(String(TOURISTS_CHILDREN_MAX))} and 0 <= all(${t.childrenAges}) and 17 >= all(${t.childrenAges})`,
    ),
    check(
      'deals_amount_check',
      sql`(${t.amount} is null) = (${t.currency} is null) and ${t.amount} >= 0`,
    ),
    check(
      'deals_lost_check',
      sql`(${t.stage} = 'lost') = (${t.lostReason} is not null) and (${t.stage} = 'lost') = (${t.lostFromStage} is not null) and (${t.lostComment} is null or ${t.stage} = 'lost')`,
    ),
    check('deals_lost_reason_check', sql`${t.lostReason} in ${sqlList(DEAL_ALL_LOST_REASONS)}`),
    check('deals_lost_from_stage_check', sql`${t.lostFromStage} in ${sqlList(DEAL_STAGES)}`),
    check('deals_lost_comment_check', sql`char_length(${t.lostComment}) between 1 and 2000`),
    check(
      'deals_closed_check',
      sql`(${t.closedAt} is not null) = (${t.stage} in ('returned', 'lost'))`,
    ),
  ],
);
export type DealRow = typeof deals.$inferSelect;
export type NewDeal = typeof deals.$inferInsert;

/** The condition of an open deal, as the partial indexes have it. */
export const DEAL_IS_OPEN = sql`${deals.stage} not in ('returned', 'lost')`;

/** The history of a deal: only added to. `fact` is a code, never a text of the customer. */
export const dealEvents = pgTable(
  'deal_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    dealId: uuid('deal_id')
      .notNull()
      .references(() => deals.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    kind: text('kind', { enum: DEAL_EVENT_KINDS }).notNull(),
    actor: text('actor', { enum: DEAL_EVENT_ACTORS }).notNull(),
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    fromStage: text('from_stage', { enum: DEAL_ALL_STAGES }),
    toStage: text('to_stage', { enum: DEAL_ALL_STAGES }),
    fact: text('fact', { enum: DEAL_EVENT_FACTS }),
    comment: text('comment'),
  },
  (t) => [
    index('deal_events_deal_id_idx').on(t.dealId, t.at),
    check('deal_events_kind_check', sql`${t.kind} in ${sqlList(DEAL_EVENT_KINDS)}`),
    check('deal_events_actor_check', sql`${t.actor} in ${sqlList(DEAL_EVENT_ACTORS)}`),
    check('deal_events_from_stage_check', sql`${t.fromStage} in ${sqlList(DEAL_ALL_STAGES)}`),
    check('deal_events_to_stage_check', sql`${t.toStage} in ${sqlList(DEAL_ALL_STAGES)}`),
    check('deal_events_fact_check', sql`${t.fact} in ${sqlList(DEAL_EVENT_FACTS)}`),
    check('deal_events_comment_check', sql`char_length(${t.comment}) between 1 and 2000`),
  ],
);

/*
 * The calendar of the follow-ups (stage 10, part 107 — the owner: «что у нас происходит с
 * клиентами которые говорят я подумаю, или перестают отвечать … мне бы добавить календарь»): the
 * day a manager writes to a customer. The lists are those of @amin/contracts (a test checks).
 */
export const FOLLOW_UP_REASONS = ['thinking', 'will_write', 'silent', 'manager'] as const;
export type FollowUpReason = (typeof FOLLOW_UP_REASONS)[number];
export const FOLLOW_UP_AUTHORS = ['bot', 'manager'] as const;
export const FOLLOW_UP_OUTCOMES = [
  'done',
  'wrote',
  'answered',
  'not_relevant',
  'customer_wrote',
  'deal_closed',
] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];
export const FOLLOW_UP_EVENT_KINDS = ['created', 'changed', 'done', 'deleted'] as const;
export const FOLLOW_UP_ACTORS = ['bot', 'manager', 'system'] as const;
export const FOLLOW_UP_NOTE_MAX = 300;

/**
 * A follow-up of a customer: the day in Bishkek (`due_on`) and a time if any, why, «примерно», a
 * few words, who set it (`author`: the bot — and the code — or a manager; a manager's change makes
 * it a manager's), who writes (`assignee_id`; empty — the customer's holder), since when
 * (`since_at`: the customer said it, the offer went unanswered), and how it ended. `deal_id` — the
 * open deal of the customer when it was set: its close ends it. Several open ones per customer.
 */
export const followUps = pgTable(
  'follow_ups',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    dealId: uuid('deal_id').references(() => deals.id, { onDelete: 'set null' }),
    dueOn: date('due_on', { mode: 'string' }).notNull(),
    /** `HH:MM`; empty — any time of the day. */
    dueTime: text('due_time'),
    reason: text('reason', { enum: FOLLOW_UP_REASONS }).notNull(),
    approx: boolean('approx').notNull().default(false),
    note: text('note'),
    author: text('author', { enum: FOLLOW_UP_AUTHORS }).notNull(),
    /** The manager who set it; empty for the bot, the code and the transfer of 0133. */
    createdBy: uuid('created_by').references(() => managers.id, { onDelete: 'set null' }),
    assigneeId: uuid('assignee_id').references(() => managers.id, { onDelete: 'set null' }),
    sinceAt: timestamp('since_at', { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp('done_at', { withTimezone: true }),
    outcome: text('outcome', { enum: FOLLOW_UP_OUTCOMES }),
    doneBy: uuid('done_by').references(() => managers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('follow_ups_open_due_idx')
      .on(t.dueOn, t.id)
      .where(sql`${t.doneAt} is null`),
    index('follow_ups_open_customer_idx')
      .on(t.customerId)
      .where(sql`${t.doneAt} is null`),
    index('follow_ups_customer_id_idx').on(t.customerId, t.createdAt),
    index('follow_ups_deal_id_idx').on(t.dealId),
    index('follow_ups_done_idx')
      .on(t.doneAt, t.id)
      .where(sql`${t.doneAt} is not null`),
    check('follow_ups_reason_check', sql`${t.reason} in ${sqlList(FOLLOW_UP_REASONS)}`),
    check('follow_ups_author_check', sql`${t.author} in ${sqlList(FOLLOW_UP_AUTHORS)}`),
    check('follow_ups_outcome_check', sql`${t.outcome} in ${sqlList(FOLLOW_UP_OUTCOMES)}`),
    check(
      'follow_ups_done_check',
      sql`(${t.doneAt} is null) = (${t.outcome} is null) and (${t.doneBy} is null or ${t.doneAt} is not null)`,
    ),
    check(
      'follow_ups_note_check',
      sql`char_length(${t.note}) between 1 and ${sql.raw(String(FOLLOW_UP_NOTE_MAX))}`,
    ),
    check('follow_ups_due_time_check', sql`${t.dueTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
  ],
);
export type FollowUpRowOfDb = typeof followUps.$inferSelect;

/**
 * The history of the follow-ups of a customer: only added to. `due_on` — the day after the event,
 * `from_due_on` — the day before it when it moved. A deleted follow-up keeps its entries.
 */
export const followUpEvents = pgTable(
  'follow_up_events',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    followUpId: uuid('follow_up_id').references(() => followUps.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    kind: text('kind', { enum: FOLLOW_UP_EVENT_KINDS }).notNull(),
    actor: text('actor', { enum: FOLLOW_UP_ACTORS }).notNull(),
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    reason: text('reason', { enum: FOLLOW_UP_REASONS }),
    dueOn: date('due_on', { mode: 'string' }),
    fromDueOn: date('from_due_on', { mode: 'string' }),
    outcome: text('outcome', { enum: FOLLOW_UP_OUTCOMES }),
  },
  (t) => [
    index('follow_up_events_customer_id_idx').on(t.customerId, t.at),
    index('follow_up_events_follow_up_id_idx').on(t.followUpId),
    check('follow_up_events_kind_check', sql`${t.kind} in ${sqlList(FOLLOW_UP_EVENT_KINDS)}`),
    check('follow_up_events_actor_check', sql`${t.actor} in ${sqlList(FOLLOW_UP_ACTORS)}`),
    check('follow_up_events_reason_check', sql`${t.reason} in ${sqlList(FOLLOW_UP_REASONS)}`),
    check('follow_up_events_outcome_check', sql`${t.outcome} in ${sqlList(FOLLOW_UP_OUTCOMES)}`),
  ],
);

/** A manager's note of a customer; written in a deal's card it remembers the deal. */
export const customerNotes = pgTable(
  'customer_notes',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    dealId: uuid('deal_id').references(() => deals.id),
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    text: text('text').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('customer_notes_customer_id_idx').on(t.customerId, t.createdAt),
    index('customer_notes_deal_id_idx').on(t.dealId),
    check('customer_notes_text_check', sql`char_length(${t.text}) between 1 and 2000`),
  ],
);

/** The tags of a customer: lower case, at most 20 per customer (the API checks the number). */
export const customerTags = pgTable(
  'customer_tags',
  {
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
  },
  (t) => [
    primaryKey({ name: 'customer_tags_pkey', columns: [t.customerId, t.tag] }),
    index('customer_tags_tag_idx').on(t.tag),
    check(
      'customer_tags_tag_check',
      sql`char_length(${t.tag}) between 1 and 40 and ${t.tag} = lower(${t.tag})`,
    ),
  ],
);

/**
 * What a merge of two customers left (stage 8, part 9): the record that went, the one that stayed,
 * who did it, how many rows moved. Ids and numbers only. The two ids have no foreign key: the row
 * of the first is gone, and the second may go in a merge after this one.
 */
export const customerMerges = pgTable('customer_merges', {
  mergedCustomerId: uuid('merged_customer_id').primaryKey(),
  intoCustomerId: uuid('into_customer_id').notNull(),
  managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
  counts: jsonb('counts').$type<Record<string, number>>().notNull(),
  createdAt: createdAt(),
});

/** A manager's saved filters of the deals. Never the search text: it may hold a name or a number. */
export const savedDealFilters = pgTable(
  'saved_deal_filters',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    filter: jsonb('filter').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('saved_deal_filters_manager_id_name_key').on(t.managerId, t.name),
    check('saved_deal_filters_name_check', sql`char_length(${t.name}) between 1 and 60`),
  ],
);

/**
 * A tour a manager saved to «Избранное» (stage 10, part 63): their own, nobody else's. `snapshot` —
 * the offer's row with its supplier's code and name (OfferCardRow, `createdAt` as ISO), the request
 * of its search and what the page knew of it (`FavouriteSnapshot` of favourites-store.ts): it stays
 * when the cleanup removes the search, and `offer_id` becomes empty. Only a link to the customer;
 * an erasure empties it, the tour stays.
 */
export const favouriteTours = pgTable(
  'favourite_tours',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    offerId: uuid('offer_id').references(() => offers.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    hotelName: text('hotel_name').notNull(),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    note: text('note').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [
    index('favourite_tours_manager_id_idx').on(t.managerId, t.createdAt),
    uniqueIndex('favourite_tours_manager_id_offer_id_key').on(t.managerId, t.offerId),
    // The removal of offers by the cleanup sets the link empty: found by this index.
    index('favourite_tours_offer_id_idx').on(t.offerId),
    index('favourite_tours_customer_id_idx').on(t.customerId),
    check('favourite_tours_note_check', sql`char_length(${t.note}) <= 200`),
  ],
);

/**
 * A search a manager saved to «Избранное» (stage 10, part 63): the body of the search
 * (FavouriteSearchParams), never its results. Only a link to the customer.
 */
export const favouriteSearches = pgTable(
  'favourite_searches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    managerId: uuid('manager_id')
      .notNull()
      .references(() => managers.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    params: jsonb('params').$type<Record<string, unknown>>().notNull(),
    note: text('note').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [
    index('favourite_searches_manager_id_idx').on(t.managerId, t.createdAt),
    index('favourite_searches_customer_id_idx').on(t.customerId),
    check('favourite_searches_name_check', sql`char_length(${t.name}) between 1 and 80`),
    check('favourite_searches_note_check', sql`char_length(${t.note}) <= 200`),
  ],
);

/*
 * The knowledge base of the AI (spec, section 4 «Управление»: `knowledge_articles`; stage 5,
 * part 2): the agency's own answers an administrator writes — visas, documents, payment,
 * services. The tool `search_knowledge_base` gives them to the model as data, never as
 * instructions.
 */

/** The language of an article: the search gives the customer's first. */
export const KNOWLEDGE_LANGUAGES = ['ru', 'ky'] as const;
export type KnowledgeLanguage = (typeof KNOWLEDGE_LANGUAGES)[number];
/** The longest title and text of an article, in characters, and its tags at most. */
export const KNOWLEDGE_TITLE_MAX = 200;
export const KNOWLEDGE_CONTENT_MAX = 10_000;
export const KNOWLEDGE_TAGS_MAX = 20;

/** PostgreSQL's `tsvector`: the knowledge store writes it with the text, nothing reads it back. */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

/**
 * An article as it is now: a copy of its current version (`version`), whether the AI finds it
 * (`active`: removing an article switches it off, its versions stay) and what the search reads,
 * written by the knowledge store with the text in the same statement. `search` — the words of the
 * title and the tags (weight A) and of the text (B, and C as they are), stemmed by the Russian
 * dictionary and as they are (`simple`: Kyrgyz words, names, tags), for the full-text search by
 * its GIN index; `keywords` — the title and the tags in lower case, for the search by trigrams
 * (`pg_trgm`: a typo) and the filter of the list, by its GIN index. Not generated columns: the tags
 * are joined by `array_to_string`, which is not immutable, and a generated column takes only
 * immutable expressions.
 */
export const knowledgeArticles = pgTable(
  'knowledge_articles',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    active: boolean('active').notNull().default(true),
    language: text('language', { enum: KNOWLEDGE_LANGUAGES }).notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    title: text('title').notNull(),
    content: text('content').notNull(),
    /** The number of the current version, from 1. */
    version: integer('version').notNull(),
    search: tsvector('search').notNull(),
    keywords: text('keywords').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('knowledge_articles_search_idx').using('gin', t.search),
    index('knowledge_articles_keywords_idx').using('gin', t.keywords.op('gin_trgm_ops')),
    check(
      'knowledge_articles_language_check',
      sql`${t.language} in ${sqlList(KNOWLEDGE_LANGUAGES)}`,
    ),
    check(
      'knowledge_articles_title_check',
      sql`char_length(${t.title}) between 1 and ${sql.raw(String(KNOWLEDGE_TITLE_MAX))}`,
    ),
    check(
      'knowledge_articles_content_check',
      sql`char_length(${t.content}) between 1 and ${sql.raw(String(KNOWLEDGE_CONTENT_MAX))}`,
    ),
    check(
      'knowledge_articles_tags_check',
      sql`cardinality(${t.tags}) <= ${sql.raw(String(KNOWLEDGE_TAGS_MAX))}`,
    ),
    check('knowledge_articles_version_check', sql`${t.version} >= 1`),
  ],
);

/**
 * Every version of every article: an edit adds the next one and copies it into the article; going
 * back copies an earlier one as the next (`restored_from` — which). A version is never changed or
 * deleted while its article is there: who wrote what stays.
 */
export const knowledgeArticleVersions = pgTable(
  'knowledge_article_versions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    articleId: uuid('article_id')
      .notNull()
      .references(() => knowledgeArticles.id, { onDelete: 'cascade' }),
    /** From 1, per article. */
    version: integer('version').notNull(),
    language: text('language', { enum: KNOWLEDGE_LANGUAGES }).notNull(),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    title: text('title').notNull(),
    content: text('content').notNull(),
    /** The version this one copies (going back); empty for an edit. */
    restoredFrom: integer('restored_from'),
    /** The administrator who wrote it; empty once the account is removed. */
    createdBy: uuid('created_by').references(() => managers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('knowledge_article_versions_article_id_version_key').on(t.articleId, t.version),
    check(
      'knowledge_article_versions_language_check',
      sql`${t.language} in ${sqlList(KNOWLEDGE_LANGUAGES)}`,
    ),
    check(
      'knowledge_article_versions_title_check',
      sql`char_length(${t.title}) between 1 and ${sql.raw(String(KNOWLEDGE_TITLE_MAX))}`,
    ),
    check(
      'knowledge_article_versions_content_check',
      sql`char_length(${t.content}) between 1 and ${sql.raw(String(KNOWLEDGE_CONTENT_MAX))}`,
    ),
    check(
      'knowledge_article_versions_tags_check',
      sql`cardinality(${t.tags}) <= ${sql.raw(String(KNOWLEDGE_TAGS_MAX))}`,
    ),
    check(
      'knowledge_article_versions_version_check',
      sql`${t.version} >= 1 and (${t.restoredFrom} is null or ${t.restoredFrom} between 1 and ${t.version} - 1)`,
    ),
  ],
);

export type Manager = typeof managers.$inferSelect;
export type NewManager = typeof managers.$inferInsert;
export type ManagerSession = typeof managerSessions.$inferSelect;
export type NewManagerSession = typeof managerSessions.$inferInsert;
export type LoginAttempt = typeof loginAttempts.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type SupplierDepartureRow = typeof supplierDepartures.$inferSelect;
export type SupplierCountryRow = typeof supplierCountries.$inferSelect;
export type SupplierRouteRow = typeof supplierRoutes.$inferSelect;
export type SupplierResortRow = typeof supplierResorts.$inferSelect;
export type SupplierMealRow = typeof supplierMeals.$inferSelect;
export type SupplierHotelRow = typeof supplierHotels.$inferSelect;
export type SupplierHotelDetailsRow = typeof supplierHotelDetails.$inferSelect;
export type Search = typeof searches.$inferSelect;
export type NewSearch = typeof searches.$inferInsert;
export type Offer = typeof offers.$inferSelect;
export type NewOffer = typeof offers.$inferInsert;
export type SupplierErrorRow = typeof supplierErrors.$inferSelect;
export type NewSupplierErrorRow = typeof supplierErrors.$inferInsert;
export type Customer = typeof customers.$inferSelect;
export type CustomerIdentity = typeof customerIdentities.$inferSelect;
export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;
export type Attachment = typeof attachments.$inferSelect;
export type ChannelEvent = typeof channelEvents.$inferSelect;
export type WhatsappContact = typeof whatsappContacts.$inferSelect;
export type ChannelWatchRow = typeof channelWatch.$inferSelect;
export type PromptRow = typeof prompts.$inferSelect;
export type AiTurn = typeof aiTurns.$inferSelect;
export type AiRun = typeof aiRuns.$inferSelect;
export type NewAiRun = typeof aiRuns.$inferInsert;
export type AiTestTurn = typeof aiTestTurns.$inferSelect;
export type AiEvalRun = typeof aiEvalRuns.$inferSelect;
export type NewAiTestTurn = typeof aiTestTurns.$inferInsert;
export type ToolCall = typeof toolCalls.$inferSelect;
export type NewToolCall = typeof toolCalls.$inferInsert;
export type ConversationOffer = typeof conversationOffers.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type LeadEvent = typeof leadEvents.$inferSelect;
export type KnowledgeArticleRow = typeof knowledgeArticles.$inferSelect;
export type KnowledgeArticleVersionRow = typeof knowledgeArticleVersions.$inferSelect;
export type MediaRun = typeof mediaRuns.$inferSelect;
export type SystemAlertRow = typeof systemAlerts.$inferSelect;

/*
 * The hotels across the suppliers (stage 6, part 5c; the owner's decisions of 2026-10-27). Nearly
 * every hotel is sold by both suppliers: `hotel_matches` pairs a hotel of one supplier with the
 * same hotel at the supplier whose site has the pages of the hotels (Kompas: `HOTEL_PAGES_SUPPLIER`
 * of hotels/kompas-pages.ts), once, by the names, the stars, the country, the resort and the
 * coordinates of the catalogs (`hotel.sync`); `hotel_links` keeps, by the hotel that stands for
 * the pair (the twin at Kompas, else the hotel itself), the page of the hotel at Kompas and its
 * page at Booking.com — found once by the worker or set by a manager. Reference data: nothing of a
 * customer is here.
 */

/** The statuses of the link of a hotel at Booking.com; `BOOKING_LINK_STATUSES` of @amin/contracts has the same list. */
export const BOOKING_LINK_STATUSES = ['pending', 'found', 'rejected', 'none', 'manual'] as const;
export type BookingLinkStatus = (typeof BOOKING_LINK_STATUSES)[number];
/** Where the page of a hotel at Kompas was learnt. */
export const HOTEL_PAGE_SOURCES = ['offer', 'sitemap'] as const;
export type HotelPageSource = (typeof HOTEL_PAGE_SOURCES)[number];

export const hotelMatches = pgTable(
  'hotel_matches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /**
     * The hotel of a supplier without pages (Crystal Bay), by the supplier's id of it — or a copy
     * of a hotel at Kompas (the same hotel listed twice, stage 6, part 5f).
     */
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    /** The same hotel at the supplier with the pages (Kompas): the representative of its copies. */
    twinSupplierId: uuid('twin_supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    twinExternalId: text('twin_external_id').notNull(),
    /** How sure the match is, 0 to 1 (`matchHotels` of hotels/hotel-matching.ts). */
    score: numeric('score', { precision: 3, scale: 2, mode: 'number' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('hotel_matches_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    // The hotels paired with a twin: which hotels share its description and its links.
    index('hotel_matches_twin_idx').on(t.twinSupplierId, t.twinExternalId),
    // A copy stands under its representative at the same supplier (part 5f); nothing under itself.
    check(
      'hotel_matches_self_check',
      sql`not (${t.supplierId} = ${t.twinSupplierId} and ${t.externalId} = ${t.twinExternalId})`,
    ),
    check('hotel_matches_score_check', sql`${t.score} between 0 and 1`),
  ],
);
export type HotelMatch = typeof hotelMatches.$inferSelect;
export type NewHotelMatch = typeof hotelMatches.$inferInsert;

export const hotelLinks = pgTable(
  'hotel_links',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** The hotel that stands for the pair (the twin at Kompas, else the hotel itself). */
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    /** The hotel as it was seen in an offer: what the search of the link goes by when the catalog has no row. */
    name: text('name'),
    country: text('country'),
    resort: text('resort'),
    stars: smallint('stars'),
    /** The page of the hotel at Kompas, `https://` only, and where it was learnt; both or neither. */
    pageUrl: text('page_url'),
    pageSource: text('page_source', { enum: HOTEL_PAGE_SOURCES }),
    /**
     * The page with reviews at Booking.com (`BOOKING_HOTEL_URL_PREFIX`), normalized; with `found` and
     * `manual` only (Trip.com of part 5h is gone since part 5i: the owner — only Booking.com).
     */
    bookingUrl: text('booking_url'),
    bookingStatus: text('booking_status', { enum: BOOKING_LINK_STATUSES })
      .notNull()
      .default('pending'),
    /** When the worker searched, or a manager set the link. */
    bookingCheckedAt: timestamp('booking_checked_at', { withTimezone: true }),
    /** The manager who set or cleared the link; empty for the worker's. */
    bookingSetBy: uuid('booking_set_by').references(() => managers.id, { onDelete: 'set null' }),
    /**
     * The rating of the guests on the page of `booking_url`, in tenths of a point out of 10 (93 —
     * 9.3), as the search engine keeps it (stage 6, part 5i); empty when it said none or a manager
     * set the page.
     */
    reviewScore: smallint('review_score'),
    /** How many reviews the rating is of; empty when not said. */
    reviewCount: integer('review_count'),
    /**
     * The page of the site map refused when it was read (stage 10, part 23; the agency's task 1 of
     * 23.11): its heading named another hotel — the address, the name on the page, when; all or
     * none. The site map does not give that address again; a page of a price of Kompas is taken,
     * and a page of the hotel read well clears them (KompasPages). The card of a tour shows «страница
     * не подошла по названию».
     */
    pageRejectedUrl: text('page_rejected_url'),
    pageRejectedName: text('page_rejected_name'),
    pageRejectedAt: timestamp('page_rejected_at', { withTimezone: true }),
    /**
     * When the hotel was last shown to a customer or opened by a manager (stage 10, part 49: the
     * night searches the links of the hotels of the last 30 days only), and how many times; empty
     * and 0 — never since the part (0090 marks those the conversations were shown).
     */
    shownAt: timestamp('shown_at', { withTimezone: true }),
    shownCount: integer('shown_count').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('hotel_links_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    check('hotel_links_shown_count_check', sql`${t.shownCount} >= 0`),
    check(
      'hotel_links_texts_check',
      sql`char_length(${t.name}) <= 200 and char_length(${t.country}) <= 100 and char_length(${t.resort}) <= 100`,
    ),
    check('hotel_links_stars_check', sql`${t.stars} between 1 and 5`),
    check(
      'hotel_links_review_check',
      sql`${t.reviewScore} between 0 and 100 and ${t.reviewCount} >= 0 and (${t.reviewCount} is null or ${t.reviewScore} is not null)`,
    ),
    check(
      'hotel_links_page_url_check',
      sql`(${t.pageUrl} like 'https://%' or ${t.pageUrl} like 'http://127.0.0.1:%') and char_length(${t.pageUrl}) <= 500`,
    ),
    check('hotel_links_page_source_check', sql`${t.pageSource} in ('offer', 'sitemap')`),
    check('hotel_links_page_check', sql`(${t.pageUrl} is null) = (${t.pageSource} is null)`),
    check(
      'hotel_links_page_rejected_check',
      sql`char_length(${t.pageRejectedUrl}) <= 500 and char_length(${t.pageRejectedName}) <= 200 and (${t.pageRejectedUrl} is null) = (${t.pageRejectedName} is null) and (${t.pageRejectedUrl} is null) = (${t.pageRejectedAt} is null)`,
    ),
    check(
      'hotel_links_booking_url_check',
      sql`${t.bookingUrl} like 'https://www.booking.com/hotel/%' and char_length(${t.bookingUrl}) <= 500`,
    ),
    check(
      'hotel_links_booking_status_check',
      sql`${t.bookingStatus} in ('pending', 'found', 'rejected', 'none', 'manual')`,
    ),
    check(
      'hotel_links_booking_check',
      sql`(${t.bookingStatus} in ('found', 'manual')) = (${t.bookingUrl} is not null)`,
    ),
  ],
);
export type HotelLink = typeof hotelLinks.$inferSelect;
export type NewHotelLink = typeof hotelLinks.$inferInsert;

/** Where the facts of a hotel come from (stage 10, part 52): its page at Booking.com. */
export const HOTEL_FACTS_SOURCES = ['booking'] as const;
/**
 * What a read of the facts found: `found` — facts the page says; `empty` — the page, none of the
 * answer on it; `rejected` — the search gave no page of this hotel (checkFacts).
 */
export const HOTEL_FACTS_STATUSES = ['found', 'empty', 'rejected'] as const;
/** What the search saw at a read of the facts: the results, and the pieces of the page by the facts taken. */
export interface HotelFactsSeen {
  results: { url: string; title: string | null; own: boolean }[];
  evidence: { fact: string; text: string }[];
}

/**
 * The facts of a hotel read at Booking.com (stage 10, part 52; the owner, 2026-12-01: «на такие
 * вопросы пусть ищет инфо из букинга»): one row a hotel — the row of `hotel_links` of the hotel
 * that stands for the pair — and a source, apart from the supplier's description
 * (`supplier_hotel_details`), which nothing here changes. `page_url` — the page read (the link of
 * the hotel then: another link, and these are not its facts); `facts` — what the code took of the
 * answer (HotelFacts of hotels/hotel-facts.ts), `answer` — the answer of the model as it was,
 * `seen` — what the search saw (HotelFactsSeen); `read_at` — read again after 90 days (`found`)
 * or 14 (else). Nothing here is a customer's.
 */
export const hotelFacts = pgTable(
  'hotel_facts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    hotelLinkId: uuid('hotel_link_id')
      .notNull()
      .references(() => hotelLinks.id, { onDelete: 'cascade' }),
    source: text('source', { enum: HOTEL_FACTS_SOURCES }).notNull(),
    status: text('status', { enum: HOTEL_FACTS_STATUSES }).notNull(),
    pageUrl: text('page_url').notNull(),
    facts: jsonb('facts').notNull(),
    answer: text('answer'),
    seen: jsonb('seen').$type<HotelFactsSeen>().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('hotel_facts_hotel_link_id_source_key').on(t.hotelLinkId, t.source),
    check('hotel_facts_source_check', sql`${t.source} in ${sqlList(HOTEL_FACTS_SOURCES)}`),
    check('hotel_facts_status_check', sql`${t.status} in ${sqlList(HOTEL_FACTS_STATUSES)}`),
    check(
      'hotel_facts_page_url_check',
      sql`${t.pageUrl} like 'https://www.booking.com/hotel/%' and char_length(${t.pageUrl}) <= 500`,
    ),
    check('hotel_facts_answer_check', sql`char_length(${t.answer}) <= 20000`),
  ],
);
export type HotelFactsRow = typeof hotelFacts.$inferSelect;

/**
 * What a direction — a departure city and a country of a supplier — sells and when (stage 6, part
 * 5k; the travel agent of the owner, 2026-11-04: «чтобы бот сначала мог посмотреть какие страны в
 * общем доступны… на какой месяц… ориентировался… на готовые турпакеты с блочными местами»). The
 * worker writes it every night (`destination.sync`) from SAMO's tours (`SearchTour_TOURS`) and
 * days of departure (`SearchTour_CHECKIN`); a direction it could not read keeps its row of the
 * night before. Supplier data only: nothing of a customer.
 */
/** A tour of a direction as the night's calendar keeps it (stage 10, part 34b): SAMO's id and name. */
export interface CalendarTour {
  id: string;
  name: string;
}

export const destinationCalendar = pgTable(
  'destination_calendar',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    supplierId: catalogSupplierId(),
    /** SAMO `TOWNFROMINC`. */
    departureExternalId: text('departure_external_id').notNull(),
    /** SAMO `STATEINC`. */
    countryExternalId: text('country_external_id').notNull(),
    /** The names of the tours on a block of seats of the operator («… (BLOCK: SCAT)»). */
    blockTours: text('block_tours')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The names of the other tours (scheduled flights, «GDS»). */
    otherTours: text('other_tours')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The days of departure of the tours on a block of seats. */
    blockDates: date('block_dates', { mode: 'string' })
      .array()
      .notNull()
      .default(sql`'{}'::date[]`),
    /** The days of departure of any tour of the direction. */
    dates: date('dates', { mode: 'string' })
      .array()
      .notNull()
      .default(sql`'{}'::date[]`),
    /**
     * The tours of the direction, SAMO's ids and names (stage 10, part 34b): the AI's search asks
     * the supplier for the tours of a charter or of an airline by them (`TOURS`).
     */
    tours: jsonb('tours')
      .$type<CalendarTour[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('destination_calendar_direction_key').on(
      t.supplierId,
      t.departureExternalId,
      t.countryExternalId,
    ),
  ],
);
export type DestinationCalendarRow = typeof destinationCalendar.$inferSelect;

/**
 * The agency's hotels (stage 10, part 1): `PRIORITY_HOTEL_KINDS`, `PRIORITY_HOTEL_SEGMENTS` and the
 * limits of @amin/contracts (a test checks they agree).
 */
export const PRIORITY_HOTEL_KINDS = ['hotel', 'chain'] as const;
export const PRIORITY_HOTEL_SEGMENTS = ['budget', 'middle', 'premium', 'lux'] as const;
export const PRIORITY_HOTEL_COUNTRY_MAX = 60;
export const PRIORITY_HOTEL_RESORT_MAX = 100;
export const PRIORITY_HOTEL_NAME_MAX = 150;
export const PRIORITY_HOTEL_NOTE_MAX = 200;
export const PRIORITY_HOTEL_ALIASES_MAX = 5;
/** The lines of the beach (stage 10, part 7): `PRIORITY_HOTEL_BEACH_LINES` of @amin/contracts. */
export const PRIORITY_HOTEL_BEACH_LINES = [1, 2, 3] as const;

/**
 * The hotels and the chains the agency's managers advise first, and those they advise last (stage
 * 10, part 1; the owner's lists of 2026-11-17, the first rows of migration 0053). The search
 * matches the names of its hotels with them within the country (`PriorityMatcher`), never by the
 * resort: `resort` is for the list of the «AI» section only. One row per name in a country.
 */
export const priorityHotels = pgTable(
  'priority_hotels',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** As the suppliers' catalogs name it («Турция», «ОАЭ»): matched by those names. */
    country: text('country').notNull(),
    resort: text('resort'),
    name: text('name').notNull(),
    kind: text('kind', { enum: PRIORITY_HOTEL_KINDS }).notNull().default('hotel'),
    /** Other names («ex. …»): matched as the name is. */
    aliases: text('aliases')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    segment: text('segment', { enum: PRIORITY_HOTEL_SEGMENTS }),
    /** Advised first (⭐, ✔️). */
    first: boolean('first').notNull().default(false),
    /** Advised last: old, or the last resort. */
    last: boolean('last').notNull().default(false),
    /** Adults only, from this age. */
    adultsOnlyFrom: smallint('adults_only_from'),
    /**
     * The line of the beach of a hotel (stage 10, part 7, migration 0055): 1 — the first, 2 — the
     * second, 3 — the third and farther; null — not known. Never of a chain.
     */
    beachLine: smallint('beach_line'),
    note: text('note'),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('priority_hotels_country_name_key').on(
      sql`lower(${t.country})`,
      sql`lower(${t.name})`,
    ),
    check('priority_hotels_kind_check', sql`${t.kind} in ('hotel', 'chain')`),
    check(
      'priority_hotels_segment_check',
      sql`${t.segment} in ('budget', 'middle', 'premium', 'lux')`,
    ),
    check('priority_hotels_mark_check', sql`not (${t.first} and ${t.last})`),
    check('priority_hotels_age_check', sql`${t.adultsOnlyFrom} between 1 and 21`),
    check(
      'priority_hotels_beach_line_check',
      sql`${t.beachLine} is null or (${t.beachLine} between 1 and 3 and ${t.kind} = 'hotel')`,
    ),
    check(
      'priority_hotels_texts_check',
      sql`char_length(${t.country}) between 1 and 60 and char_length(${t.name}) between 1 and 150 and char_length(${t.resort}) <= 100 and char_length(${t.note}) <= 200`,
    ),
    check('priority_hotels_aliases_check', sql`cardinality(${t.aliases}) <= 5`),
  ],
);
export type PriorityHotelRow = typeof priorityHotels.$inferSelect;

/**
 * The photos of a hotel of the agency's list (stage 10, part 61; part 69 — task 12, items 13–16):
 * `HOTEL_PHOTO_KINDS`, `HOTEL_PHOTO_SOURCES` and the limits of @amin/contracts (a test checks they
 * agree).
 */
export const HOTEL_PHOTO_KINDS = [
  'hotel',
  'beach',
  'pool',
  'territory',
  'food',
  'bar',
  'fun',
  'kids',
  'spa',
  'room',
] as const;
export const HOTEL_PHOTO_SOURCES = ['booking', 'operator', 'own'] as const;
export const HOTEL_PHOTO_CAPTION_MAX = 150;
/** What a read of the page of a hotel at Booking.com came to (task 12, items 9 and 10). */
export const BOOKING_READ_OUTCOMES = ['ok', 'failed', 'check', 'unknown'] as const;
export type BookingReadOutcome = (typeof BOOKING_READ_OUTCOMES)[number];

/** A way the beds of a type of room are set (`BookingPageBed` of the reader of the page). */
export type HotelRoomBeds = { kind: string; count: number }[][];

/**
 * The types of rooms of a hotel of the agency's list as its page at Booking.com shows them (stage
 * 10, part 69; task 12, item 11 — the owner: «брать то, что там и так есть — типы номеров»): every
 * type the page has, by Booking's id of the room; a type gone from the page is deleted with its
 * photos (their files are removed by the store). Nothing of a customer.
 */
export const priorityHotelRooms = pgTable(
  'priority_hotel_rooms',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    hotelId: uuid('hotel_id')
      .notNull()
      .references(() => priorityHotels.id, { onDelete: 'cascade' }),
    /** Booking's id of the room of this hotel. */
    bookingId: bigint('booking_id', { mode: 'number' }).notNull(),
    /** The name without the advertising tail in brackets, and as the page has it. */
    name: text('name').notNull(),
    fullName: text('full_name').notNull(),
    /** Booking's general type («Двухместный с 1 кроватью», «Семейный»). */
    typeName: text('type_name'),
    description: text('description'),
    /** The most adults, children and guests in all; null — the page does not say. */
    adults: smallint('adults'),
    children: smallint('children'),
    guests: smallint('guests'),
    /** Square metres. */
    area: doublePrecision('area'),
    /** The ways the beds are set, each a list of beds; empty — the page does not say. */
    beds: jsonb('beds')
      .$type<HotelRoomBeds>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    extraBeds: smallint('extra_beds'),
    cots: smallint('cots'),
    /** Its place in Booking's order: 0 — the first. */
    position: smallint('position').notNull().default(0),
    /** When the page that said it was read. */
    readAt: timestamp('read_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('priority_hotel_rooms_hotel_id_booking_id_key').on(t.hotelId, t.bookingId),
    check(
      'priority_hotel_rooms_texts_check',
      sql`char_length(${t.name}) between 1 and 300 and char_length(${t.fullName}) between 1 and 500 and char_length(${t.typeName}) <= 200 and char_length(${t.description}) <= 5000`,
    ),
    check(
      'priority_hotel_rooms_counts_check',
      sql`${t.adults} >= 0 and ${t.children} >= 0 and ${t.guests} >= 0 and ${t.extraBeds} >= 0 and ${t.cots} >= 0 and ${t.area} > 0`,
    ),
    check('priority_hotel_rooms_position_check', sql`${t.position} between 0 and 999`),
  ],
);
export type PriorityHotelRoomRow = typeof priorityHotelRooms.$inferSelect;

/**
 * The photos of a hotel of the agency's list (stage 10, part 61; part 69): a JPEG file of the
 * storage of the files of messages (`hotels/<hotel id>/<random id>`, the volume `media`), what it
 * shows, a caption, its place in its group — the general photos of the hotel, or those of its type
 * of room —, where it came from (`booking` — the page of the hotel at Booking.com read at night;
 * `own` — the agency's, part 61), hidden by a manager or not. Booking's id of the photo, its address
 * and its caption are kept as the source only: never sent to a customer. The bot sends the general
 * ones first, before the photos of the page of the hotel at Kompas; the card of a tour shows them
 * first too. A row of the list deleted takes its photos with it (the files are removed by the store).
 */
export const priorityHotelPhotos = pgTable(
  'priority_hotel_photos',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    hotelId: uuid('hotel_id')
      .notNull()
      .references(() => priorityHotels.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: HOTEL_PHOTO_KINDS }).notNull(),
    caption: text('caption'),
    position: smallint('position').notNull().default(0),
    storageKey: text('storage_key').notNull(),
    /** The bytes of the file. */
    size: integer('size').notNull(),
    /** Where it came from; `own` — the rows of before part 69. */
    source: text('source', { enum: HOTEL_PHOTO_SOURCES }).notNull().default('own'),
    /** The type of room it is of; null — a general photo of the hotel. */
    roomId: uuid('room_id').references(() => priorityHotelRooms.id, { onDelete: 'cascade' }),
    /** Hidden by a manager: never sent; a read of the page again neither deletes nor makes it anew. */
    hidden: boolean('hidden').notNull().default(false),
    /** Booking's id of the photo: a read again does not fetch it again. */
    bookingPhotoId: bigint('booking_photo_id', { mode: 'number' }),
    /** The address it was fetched from, as the source only. */
    sourceUrl: text('source_url'),
    /** What the source said of it: Booking's caption, or the model's of a photo without one. */
    sourceCaption: text('source_caption'),
    /** When it was fetched. */
    fetchedAt: timestamp('fetched_at', { withTimezone: true }),
    /**
     * When a manager last changed it (stage 10, part 72): what it shows, its caption, its place, its
     * type of room, hidden or not; null — as read. A read of the page again leaves it as it is.
     */
    editedAt: timestamp('edited_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('priority_hotel_photos_hotel_idx').on(t.hotelId, t.position),
    index('priority_hotel_photos_room_idx').on(t.roomId),
    uniqueIndex('priority_hotel_photos_storage_key_key').on(t.storageKey),
    check('priority_hotel_photos_kind_check', sql`${t.kind} in ${sqlList(HOTEL_PHOTO_KINDS)}`),
    check(
      'priority_hotel_photos_source_check',
      sql`${t.source} in ${sqlList(HOTEL_PHOTO_SOURCES)}`,
    ),
    check('priority_hotel_photos_room_check', sql`${t.roomId} is null or ${t.kind} = 'room'`),
    check('priority_hotel_photos_caption_check', sql`char_length(${t.caption}) <= 150`),
    check(
      'priority_hotel_photos_source_texts_check',
      sql`char_length(${t.sourceUrl}) <= 1000 and char_length(${t.sourceCaption}) <= 300`,
    ),
    check('priority_hotel_photos_position_check', sql`${t.position} between 0 and 999`),
    check('priority_hotel_photos_size_check', sql`${t.size} > 0`),
  ],
);
export type PriorityHotelPhotoRow = typeof priorityHotelPhotos.$inferSelect;

/**
 * The reads of the page of a hotel of the agency's list at Booking.com (stage 10, part 69; task
 * 12, item 9): one row a hotel — the page, what the last attempt came to, when it was, when the
 * page was last read well, and when it is read again (90 days after a read, 7 after a failure).
 */
export const priorityHotelReads = pgTable(
  'priority_hotel_reads',
  {
    hotelId: uuid('hotel_id')
      .primaryKey()
      .references(() => priorityHotels.id, { onDelete: 'cascade' }),
    /** The Russian page read (`https://www.booking.com/hotel/<cc>/<slug>.ru.html`). */
    pageUrl: text('page_url').notNull(),
    outcome: text('outcome', { enum: BOOKING_READ_OUTCOMES }).notNull(),
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull(),
    /** When the page was last read well; null — never. */
    readAt: timestamp('read_at', { withTimezone: true }),
    nextAt: timestamp('next_at', { withTimezone: true }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('priority_hotel_reads_next_at_idx').on(t.nextAt),
    check(
      'priority_hotel_reads_outcome_check',
      sql`${t.outcome} in ${sqlList(BOOKING_READ_OUTCOMES)}`,
    ),
    check(
      'priority_hotel_reads_page_url_check',
      sql`${t.pageUrl} like 'https://www.booking.com/hotel/%' and char_length(${t.pageUrl}) <= 500`,
    ),
  ],
);

/** What a night of the photos of Booking.com came to (stage 10, part 70; task 12, item 9). */
export const BOOKING_NIGHT_VERDICTS = ['good', 'bad', 'idle', 'no_browser'] as const;
export type BookingNightVerdict = (typeof BOOKING_NIGHT_VERDICTS)[number];
/** Why a night stopped before its last hotel: a check «не робот», its time, the browser gone. */
export const BOOKING_NIGHT_STOPS = ['check', 'time', 'browser'] as const;
export type BookingNightStop = (typeof BOOKING_NIGHT_STOPS)[number];

/**
 * The nights of the photos of Booking.com (stage 10, part 70; task 12, items 9, 17 and 28): a row
 * per run of the job `booking.photos` that had a browser to ask — its verdict (`good`; `bad` — a
 * check «не робот», or more than half of the pages opened gave nothing; `idle` — nothing to read;
 * `no_browser` — the browser did not answer), why it stopped early, whether it switched the reading
 * off (the third bad night in a row; the bad nights are counted from the row after it), and its
 * numbers for the report: hotels due, opened, read well, not opened, not read, checks, types of
 * rooms, photos by kind, files fetched, photos shown to the model, the folder. Numbers only.
 */
export const bookingPhotoNights = pgTable(
  'booking_photo_nights',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }).notNull(),
    verdict: text('verdict', { enum: BOOKING_NIGHT_VERDICTS }).notNull(),
    stopped: text('stopped', { enum: BOOKING_NIGHT_STOPS }),
    switchedOff: boolean('switched_off').notNull().default(false),
    queued: integer('queued').notNull().default(0),
    opened: integer('opened').notNull().default(0),
    ok: integer('ok').notNull().default(0),
    failed: integer('failed').notNull().default(0),
    unknown: integer('unknown').notNull().default(0),
    checks: integer('checks').notNull().default(0),
    rooms: integer('rooms').notNull().default(0),
    roomPhotos: integer('room_photos').notNull().default(0),
    /** The general photos kept by kind (BookingPhotoKind → count). */
    kinds: jsonb('kinds').$type<Record<string, number>>().notNull().default({}),
    fetched: integer('fetched').notNull().default(0),
    asked: integer('asked').notNull().default(0),
    usedBytes: bigint('used_bytes', { mode: 'number' }).notNull().default(0),
    limitBytes: bigint('limit_bytes', { mode: 'number' }).notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('booking_photo_nights_started_at_idx').on(t.startedAt),
    check(
      'booking_photo_nights_verdict_check',
      sql`${t.verdict} in ${sqlList(BOOKING_NIGHT_VERDICTS)}`,
    ),
    check(
      'booking_photo_nights_stopped_check',
      sql`${t.stopped} in ${sqlList(BOOKING_NIGHT_STOPS)}`,
    ),
    check(
      'booking_photo_nights_counts_check',
      sql`${t.queued} >= 0 and ${t.opened} >= 0 and ${t.ok} >= 0 and ${t.failed} >= 0 and ${t.unknown} >= 0 and ${t.checks} >= 0 and ${t.rooms} >= 0 and ${t.roomPhotos} >= 0 and ${t.fetched} >= 0 and ${t.asked} >= 0 and ${t.usedBytes} >= 0 and ${t.limitBytes} >= 0`,
    ),
  ],
);
export type BookingPhotoNightRow = typeof bookingPhotoNights.$inferSelect;

/** The currencies of a price of an excursion tour: `EXCURSION_CURRENCIES` of @amin/contracts. */
export const EXCURSION_CURRENCIES = ['KGS', 'USD', 'EUR'] as const;

/**
 * The agency's excursion tours (stage 10, part 97; the owner, 2026-12-12: «давай сделаем отдельный
 * раздел»): group tours by the cities of a country that no supplier sells by an API, kept by the
 * managers in the section «Экскурсионные туры»; the AI reads those switched on with dates after
 * today. `country` — as the search names it («Турция»), compared without case; `partner` — the
 * receiving company, never told the customer (the owner: «Партнеров не называть»); `note` — for
 * the managers. One name per country. Nothing of a customer.
 */
export const excursionTours = pgTable(
  'excursion_tours',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    name: text('name').notNull(),
    country: text('country').notNull(),
    /** The cities of the tour as the partner writes them: «Стамбул - Троя - … - Анталия». */
    route: text('route').notNull(),
    departureCity: text('departure_city').notNull(),
    nights: smallint('nights').notNull(),
    /** What the price includes, as the manager writes it. */
    includes: text('includes'),
    /** The required extra paid on arrival (tickets, dinners); none — there is none. */
    arrivalFee: text('arrival_fee'),
    /** The extra of a single room; none — not known. */
    singleFee: text('single_fee'),
    /** The program day by day (a PDF of the partner, 15–23 thousand characters). */
    program: text('program'),
    partner: text('partner'),
    note: text('note'),
    /**
     * «Важно знать» (stage 10, part 99; the owner: «Чтобы бот знал все это»): the facts the AI
     * answers by — the group, the travel between the cities, the fees and their rules.
     */
    facts: text('facts'),
    active: boolean('active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('excursion_tours_country_name_key').on(
      sql`lower(${t.country})`,
      sql`lower(${t.name})`,
    ),
    check('excursion_tours_nights_check', sql`${t.nights} between 1 and 60`),
    check(
      'excursion_tours_texts_check',
      sql`char_length(${t.name}) between 1 and 200 and char_length(${t.country}) between 1 and 60 and char_length(${t.route}) between 1 and 100 and char_length(${t.departureCity}) between 1 and 60 and char_length(${t.includes}) <= 4000 and char_length(${t.arrivalFee}) <= 500 and char_length(${t.singleFee}) <= 500 and char_length(${t.program}) <= 60000 and char_length(${t.partner}) <= 200 and char_length(${t.note}) <= 2000 and char_length(${t.facts}) <= 4000`,
    ),
  ],
);
export type ExcursionTourRow = typeof excursionTours.$inferSelect;

/**
 * The dates of an excursion tour (stage 10, part 97): the day of the departure and the price of a
 * person in a double room, as the partner's schedule has it. Deleted with the tour.
 */
export const excursionTourDates = pgTable(
  'excursion_tour_dates',
  {
    tourId: uuid('tour_id')
      .notNull()
      .references(() => excursionTours.id, { onDelete: 'cascade' }),
    departsOn: date('departs_on', { mode: 'string' }).notNull(),
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('USD'),
  },
  (t) => [
    primaryKey({ columns: [t.tourId, t.departsOn] }),
    // The AI reads the dates after today of every tour.
    index('excursion_tour_dates_departs_on_idx').on(t.departsOn),
    check('excursion_tour_dates_price_check', sql`${t.price} > 0`),
    check(
      'excursion_tour_dates_currency_check',
      sql`${t.currency} in ${sqlList(EXCURSION_CURRENCIES)}`,
    ),
  ],
);
export type ExcursionTourDateRow = typeof excursionTourDates.$inferSelect;

/**
 * The posters of an excursion tour (stage 10, part 99; the owner: «Клиенту нужно отправлять такие
 * шаблоны»; «новогодняя» and «январь–март» are two of one tour): the title for the managers, the
 * text the customer gets as it is, what the AI knows of it (`facts`: the airline), the period of the
 * dates it is of, both days included — a date of the tour is the poster's whose period holds it;
 * the periods of a tour never overlap (the store refuses). Deleted with the tour.
 */
export const excursionPosters = pgTable(
  'excursion_posters',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    tourId: uuid('tour_id')
      .notNull()
      .references(() => excursionTours.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    text: text('text').notNull(),
    facts: text('facts'),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    endsOn: date('ends_on', { mode: 'string' }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('excursion_posters_tour_id_idx').on(t.tourId, t.startsOn),
    check('excursion_posters_period_check', sql`${t.startsOn} <= ${t.endsOn}`),
    check(
      'excursion_posters_texts_check',
      sql`char_length(${t.title}) between 1 and 100 and char_length(${t.text}) between 1 and 3000 and char_length(${t.facts}) <= 1000`,
    ),
  ],
);
export type ExcursionPosterRow = typeof excursionPosters.$inferSelect;

/** The kinds of a file of an excursion tour: `EXCURSION_FILE_KINDS` of @amin/contracts. */
export const EXCURSION_FILE_KINDS = ['photo', 'program'] as const;

/**
 * The files of an excursion tour (stage 10, part 99; the owner: «нужно отправлять фото нужного
 * тура… и также отправить документ pdf»), in the file storage (`excursions/<tour>/<file>`): the
 * photos of a poster (JPEG, PNG, WebP) and the one PDF of the program of the tour. `file_name` —
 * as uploaded, for the managers; the customer gets a name of the tour's. Deleted with the tour or
 * the poster: the store queues their files for removal first.
 */
export const excursionFiles = pgTable(
  'excursion_files',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    tourId: uuid('tour_id')
      .notNull()
      .references(() => excursionTours.id, { onDelete: 'cascade' }),
    posterId: uuid('poster_id').references(() => excursionPosters.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: EXCURSION_FILE_KINDS }).notNull(),
    storageKey: text('storage_key').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    size: integer('size').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('excursion_files_storage_key_key').on(t.storageKey),
    // One program a tour: a new one replaces it.
    uniqueIndex('excursion_files_program_key')
      .on(t.tourId)
      .where(sql`${t.kind} = 'program'`),
    index('excursion_files_tour_id_idx').on(t.tourId),
    index('excursion_files_poster_id_idx').on(t.posterId),
    check(
      'excursion_files_kind_check',
      sql`(${t.kind} = 'photo' and ${t.posterId} is not null and ${t.mimeType} in ('image/jpeg', 'image/png', 'image/webp')) or (${t.kind} = 'program' and ${t.posterId} is null and ${t.mimeType} = 'application/pdf')`,
    ),
    check(
      'excursion_files_texts_check',
      sql`char_length(${t.fileName}) between 1 and 120 and ${t.size} > 0`,
    ),
  ],
);
export type ExcursionFileRow = typeof excursionFiles.$inferSelect;
