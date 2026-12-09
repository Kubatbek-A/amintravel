import {
  PRIORITY_HOTELS_PAGE_SIZE,
  type PriorityHotel,
  type PriorityHotelInput,
  type PriorityHotelListQuery,
  type PriorityHotelListResponse,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, eq, ilike, inArray, or, type SQL, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import type { Db } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { isUniqueViolation } from '../db/errors.js';
import {
  type Manager,
  priorityHotels,
  type PriorityHotelRow,
  supplierCountries,
  supplierHotels,
} from '../db/schema.js';
import { cleanLine } from '../knowledge/knowledge-text.js';
import { underAdminAccessLock } from '../managers/manager-accounts.service.js';
import { looseName } from '../search/search-catalog.js';
import { PriorityMatcher } from './priority-match.js';
import { countryNames } from './priority-hotels.js';

/** The country has a row of this name already: nothing is written. */
export class PriorityHotelExistsError extends Error {
  override readonly name = 'PriorityHotelExistsError';
}

/** A name or a country empty once cleaned: nothing is written. */
export class PriorityHotelContentError extends Error {
  override readonly name = 'PriorityHotelContentError';
}

const UNIQUE_NAME = 'priority_hotels_country_name_key';
const likeEscaped = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

/** The order of the list: country, resort (none first), name. */
const ORDER = [
  asc(priorityHotels.country),
  sql`${priorityHotels.resort} nulls first`,
  asc(priorityHotels.name),
  asc(priorityHotels.id),
];

/** A row as the API gives it. */
function hotelOf(row: PriorityHotelRow, found: number): PriorityHotel {
  return {
    id: row.id,
    country: row.country,
    resort: row.resort,
    name: row.name,
    kind: row.kind,
    aliases: row.aliases,
    segment: row.segment,
    first: row.first,
    last: row.last,
    adultsOnlyFrom: row.adultsOnlyFrom,
    beachLine: row.beachLine,
    note: row.note,
    active: row.active,
    found,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The columns of a row as written: the texts cleaned, an empty resort and note none. */
function cleaned(input: PriorityHotelInput) {
  const country = cleanLine(input.country);
  const name = cleanLine(input.name);
  if (country === '' || name === '') throw new PriorityHotelContentError();
  const resort = input.resort === null ? '' : cleanLine(input.resort);
  const note = input.note === null ? '' : cleanLine(input.note);
  const aliases = [
    ...new Set(input.aliases.map(cleanLine).filter((alias) => alias !== '' && alias !== name)),
  ];
  return {
    country,
    resort: resort === '' ? null : resort,
    name,
    kind: input.kind,
    aliases,
    segment: input.segment,
    first: input.first,
    last: input.last,
    adultsOnlyFrom: input.adultsOnlyFrom,
    // A chain has no line of the beach (stage 10, part 7): the contract refuses one.
    beachLine: input.kind === 'hotel' ? input.beachLine : null,
    note: note === '' ? null : note,
    active: input.active,
  };
}

/**
 * The agency's list of hotels in the «AI» section (stage 10, part 1), administrators only: the rows
 * a page at a time by country, resort and name, found by words of a name, another name or the note,
 * by country, mark and state; each with how many hotels of the suppliers' catalogs of its country
 * it matches (PriorityMatcher over every row of the country, switched off or not; a hotel by its
 * name, else by its Latin name; switched-on hotels of the catalog only) — a row of 0 is a name to
 * mend. A write runs under underAdminAccessLock; it is logged by the id of the row, never its texts.
 */
@Injectable()
export class PriorityHotelsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @InjectPinoLogger(PriorityHotelsStore.name) private readonly logger: PinoLogger,
  ) {}

  /**
   * A page of the rows of `query`; `only` — of these ids only (stage 10, part 81: the hotels of a
   * state of the reading of Booking.com; none — no row).
   */
  async list(
    query: PriorityHotelListQuery,
    only?: readonly string[],
  ): Promise<PriorityHotelListResponse> {
    const offset = query.offset ?? 0;
    const words = query.q === undefined ? '' : cleanLine(query.q);
    const pattern = `%${likeEscaped(words)}%`;
    const where = and(
      words === ''
        ? undefined
        : or(
            ilike(priorityHotels.name, pattern),
            ilike(sql`array_to_string(${priorityHotels.aliases}, ' ')`, pattern),
            ilike(priorityHotels.note, pattern),
          ),
      query.country === undefined || cleanLine(query.country) === ''
        ? undefined
        : sql`lower(${priorityHotels.country}) = lower(${cleanLine(query.country)})`,
      markIs(query.mark),
      query.active === undefined ? undefined : eq(priorityHotels.active, query.active),
      only === undefined
        ? undefined
        : only.length === 0
          ? sql`false`
          : inArray(priorityHotels.id, [...only]),
    );
    const [rows, [total], countries] = await Promise.all([
      this.db
        .select()
        .from(priorityHotels)
        .where(where)
        .orderBy(...ORDER)
        .limit(PRIORITY_HOTELS_PAGE_SIZE)
        .offset(offset),
      this.db.select({ value: count() }).from(priorityHotels).where(where),
      this.db
        .selectDistinct({ country: priorityHotels.country })
        .from(priorityHotels)
        .orderBy(asc(priorityHotels.country)),
    ]);
    const found = await this.#found(rows);
    const all = total?.value ?? 0;
    return {
      hotels: rows.map((row) => hotelOf(row, found.get(row.id) ?? 0)),
      total: all,
      nextOffset: offset + rows.length < all ? offset + rows.length : null,
      countries: countries.map((row) => row.country),
    };
  }

  async get(id: string): Promise<PriorityHotel | undefined> {
    const [row] = await this.db.select().from(priorityHotels).where(eq(priorityHotels.id, id));
    if (row === undefined) return undefined;
    return hotelOf(row, (await this.#found([row])).get(row.id) ?? 0);
  }

  async create(actor: Manager, input: PriorityHotelInput): Promise<PriorityHotel> {
    const row = await this.#write(actor, async (tx) => {
      const [made] = await tx.insert(priorityHotels).values(cleaned(input)).returning();
      return made!;
    });
    this.logger.info({ actorId: actor.id, hotelId: row.id }, 'agency hotel created');
    return hotelOf(row, (await this.#found([row])).get(row.id) ?? 0);
  }

  /** The row as `input` says; undefined when there is no such row. */
  async update(
    actor: Manager,
    id: string,
    input: PriorityHotelInput,
  ): Promise<PriorityHotel | undefined> {
    const row = await this.#write(actor, async (tx) => {
      const [changed] = await tx
        .update(priorityHotels)
        .set(cleaned(input))
        .where(eq(priorityHotels.id, id))
        .returning();
      return changed;
    });
    if (row === undefined) return undefined;
    this.logger.info({ actorId: actor.id, hotelId: id, active: row.active }, 'agency hotel edited');
    return hotelOf(row, (await this.#found([row])).get(row.id) ?? 0);
  }

  /** Deletes the row; false when there was none. */
  async remove(actor: Manager, id: string): Promise<boolean> {
    const gone = await this.#write(actor, async (tx) =>
      tx
        .delete(priorityHotels)
        .where(eq(priorityHotels.id, id))
        .returning({ id: priorityHotels.id }),
    );
    if (gone.length === 0) return false;
    this.logger.info({ actorId: actor.id, hotelId: id }, 'agency hotel deleted');
    return true;
  }

  async #write<T>(actor: Manager, work: Parameters<typeof underAdminAccessLock<T>>[2]): Promise<T> {
    try {
      return await underAdminAccessLock(this.pool, actor.id, work);
    } catch (error) {
      if (isUniqueViolation(error, UNIQUE_NAME)) throw new PriorityHotelExistsError();
      throw error;
    }
  }

  /** How many switched-on hotels of the catalogs of its country each of `rows` matches. */
  async #found(rows: readonly PriorityHotelRow[]): Promise<Map<string, number>> {
    const found = new Map(rows.map((row) => [row.id, 0]));
    if (rows.length === 0) return found;
    const [catalog, every] = await Promise.all([
      this.db
        .select({
          supplierId: supplierCountries.supplierId,
          externalId: supplierCountries.externalId,
          name: supplierCountries.name,
          latinName: supplierCountries.latinName,
        })
        .from(supplierCountries)
        .where(sql`${supplierCountries.active}`),
      this.db
        .select()
        .from(priorityHotels)
        .orderBy(...ORDER),
    ]);
    const countries = new Map<string, string>();
    for (const row of rows) countries.set(looseName(row.country), row.country);
    for (const country of countries.values()) {
      const names = countryNames(country, catalog);
      const own = catalog.filter((row) =>
        [row.name, row.latinName].some((name) => name !== null && names.has(looseName(name))),
      );
      if (own.length === 0) continue;
      const hotels = await this.db
        .select({ name: supplierHotels.name, latinName: supplierHotels.latinName })
        .from(supplierHotels)
        .where(
          and(
            sql`${supplierHotels.active}`,
            or(
              ...own.map((row) =>
                and(
                  eq(supplierHotels.supplierId, row.supplierId),
                  eq(supplierHotels.countryExternalId, row.externalId),
                ),
              ),
            ),
          ),
        );
      const matcher = new PriorityMatcher(every.filter((row) => names.has(looseName(row.country))));
      for (const hotel of hotels) {
        const row =
          matcher.match(hotel.name) ??
          (hotel.latinName === null ? undefined : matcher.match(hotel.latinName));
        if (row !== undefined && found.has(row.id)) found.set(row.id, found.get(row.id)! + 1);
      }
    }
    return found;
  }
}

/** The condition of a mark of the filter; none — any. */
function markIs(mark: PriorityHotelListQuery['mark']): SQL | undefined {
  if (mark === 'first') return eq(priorityHotels.first, true);
  if (mark === 'last') return eq(priorityHotels.last, true);
  if (mark === 'listed')
    return and(eq(priorityHotels.first, false), eq(priorityHotels.last, false));
  return undefined;
}
