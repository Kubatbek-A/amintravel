import {
  FAVOURITE_SEARCHES_MAX,
  FAVOURITE_TOUR_KEEP_DAYS,
  FAVOURITE_TOURS_MAX,
  type FavouriteCustomer,
  type FavouriteSearchChange,
  type FavouriteSearchCreate,
  type FavouriteSearchParams,
  type FavouriteSearchView,
  type FavouriteTourChange,
  type FavouriteTourContext,
  type FavouriteTourView,
  type PanelCharges,
  type PanelFlightKind,
  type SearchQuery,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { customers, favouriteSearches, favouriteTours, managers } from '../db/schema.js';
import { toOfferDetails } from '../search/offer-details.js';
import { SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type OfferCardRow, SearchStore } from '../search/search-store.js';

/*
 * «Избранное» (stage 10, part 63 — the task 8): the tours and the searches a manager saved. Every
 * read and write names the manager: what is not theirs is not there (an administrator's too — the
 * owner, 2026-12-07: «у каждого своё»). As the saved filters of the deals (DealFiltersStore): the
 * manager's row is locked while their count is checked, so the limit holds.
 */

/**
 * What a saved tour keeps of its variant: the offer's row with its supplier (OfferCardRow; the time
 * as ISO), the request of its search, what the page knew of it. The offer can be read back from it
 * — the window, the recheck, the supplier's page, the text — when its search is gone.
 */
export interface FavouriteSnapshot {
  offer: Omit<OfferCardRow, 'createdAt'> & { createdAt: string };
  query: SearchQuery | null;
  photo: string | null;
  beachLine: number | null;
  flightKind: PanelFlightKind | null;
  charges: PanelCharges | null;
}

/** The offer of a snapshot as the store reads one. */
export function offerOfSnapshot(snapshot: FavouriteSnapshot): OfferCardRow {
  return { ...snapshot.offer, createdAt: new Date(snapshot.offer.createdAt) };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: SEARCH_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** The day in Bishkek, `YYYY-MM-DD`. */
export const bishkekDay = (at: Date): string => isoDay.format(at);

type Row = typeof favouriteTours.$inferSelect;
type SearchRow = typeof favouriteSearches.$inferSelect;

const customerColumns = {
  customerRowId: customers.id,
  customerName: customers.name,
  customerManualName: customers.manualName,
  customerContactName: customers.contactName,
  customerWhatsappName: customers.whatsappName,
  customerPhone: customers.phone,
};

type CustomerColumns = {
  customerRowId: string | null;
  customerName: string | null;
  customerManualName: string | null;
  customerContactName: string | null;
  customerWhatsappName: string | null;
  customerPhone: string | null;
};

function customerOf(row: CustomerColumns): FavouriteCustomer | null {
  if (row.customerRowId === null) return null;
  return {
    id: row.customerRowId,
    name: row.customerName,
    manualName: row.customerManualName,
    contactName: row.customerContactName,
    whatsappName: row.customerWhatsappName,
    phone: row.customerPhone,
  };
}

/** A saved tour as the API gives it; `offer` — the live one when it is still there. */
export function tourView(
  row: Row,
  customer: FavouriteCustomer | null,
  live?: OfferCardRow,
): FavouriteTourView {
  const snapshot = row.snapshot as unknown as FavouriteSnapshot;
  return {
    id: row.id,
    savedAt: row.createdAt.toISOString(),
    note: row.note,
    customer,
    live: row.offerId !== null,
    offer: toOfferDetails(live ?? offerOfSnapshot(snapshot)),
    query: snapshot.query,
    photo: snapshot.photo,
    beachLine: snapshot.beachLine,
    flightKind: snapshot.flightKind,
    charges: snapshot.charges,
  };
}

function searchView(row: SearchRow, customer: FavouriteCustomer | null): FavouriteSearchView {
  return {
    id: row.id,
    name: row.name,
    note: row.note,
    params: row.params as unknown as FavouriteSearchParams,
    customer,
    savedAt: row.createdAt.toISOString(),
  };
}

/** Why a tour or a search was not saved. */
export type SaveRefusal = 'limit' | 'offer' | 'customer';

@Injectable()
export class FavouritesStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly search: SearchStore,
  ) {}

  /** The manager's row locked: their saves count one after another. */
  async #lockManager(tx: Tx, managerId: string): Promise<void> {
    await tx
      .select({ id: managers.id })
      .from(managers)
      .where(eq(managers.id, managerId))
      .for('no key update');
  }

  /** The customer to link is there and not erased. */
  async #customerExists(tx: Db | Tx, customerId: string): Promise<boolean> {
    const [row] = await tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, customerId), isNull(customers.erasedAt)))
      .limit(1);
    return row !== undefined;
  }

  // ---- tours ----

  /** The manager's saved tours, newest first; of one customer when named. */
  async tours(managerId: string, customerId?: string): Promise<FavouriteTourView[]> {
    const rows = await this.db
      .select({ tour: favouriteTours, ...customerColumns })
      .from(favouriteTours)
      .leftJoin(customers, eq(customers.id, favouriteTours.customerId))
      .where(
        and(
          eq(favouriteTours.managerId, managerId),
          customerId === undefined ? undefined : eq(favouriteTours.customerId, customerId),
        ),
      )
      .orderBy(desc(favouriteTours.createdAt), desc(favouriteTours.id));
    return rows.map((row) => tourView(row.tour, customerOf(row)));
  }

  /** One saved tour of the manager with its customer; the live offer when it is still there. */
  async tour(managerId: string, id: string): Promise<FavouriteTourView | undefined> {
    const found = await this.#tourRow(managerId, id);
    if (found === undefined) return undefined;
    const live =
      found.tour.offerId === null ? undefined : await this.search.findOfferCard(found.tour.offerId);
    return tourView(found.tour, customerOf(found), live);
  }

  async #tourRow(managerId: string, id: string) {
    const [row] = await this.db
      .select({ tour: favouriteTours, ...customerColumns })
      .from(favouriteTours)
      .leftJoin(customers, eq(customers.id, favouriteTours.customerId))
      .where(and(eq(favouriteTours.id, id), eq(favouriteTours.managerId, managerId)))
      .limit(1);
    return row;
  }

  /**
   * The offer of a saved tour as the search reads one: the live row while its search is there (the
   * required extras asked since are in it), else the snapshot. Undefined — not the manager's.
   */
  async offerOf(managerId: string, id: string): Promise<OfferCardRow | undefined> {
    const [row] = await this.db
      .select({ offerId: favouriteTours.offerId, snapshot: favouriteTours.snapshot })
      .from(favouriteTours)
      .where(and(eq(favouriteTours.id, id), eq(favouriteTours.managerId, managerId)))
      .limit(1);
    if (row === undefined) return undefined;
    const live = row.offerId === null ? undefined : await this.search.findOfferCard(row.offerId);
    return live ?? offerOfSnapshot(row.snapshot as unknown as FavouriteSnapshot);
  }

  /** The request of the search of a saved tour, as it was. */
  async queryOf(managerId: string, id: string): Promise<SearchQuery | null | undefined> {
    const [row] = await this.db
      .select({ snapshot: favouriteTours.snapshot })
      .from(favouriteTours)
      .where(and(eq(favouriteTours.id, id), eq(favouriteTours.managerId, managerId)))
      .limit(1);
    return row === undefined ? undefined : (row.snapshot as unknown as FavouriteSnapshot).query;
  }

  /**
   * Saves a variant of a search: its snapshot from the stored offer and its search. Saved before —
   * the one saved (the heart pressed twice in two tabs).
   */
  async saveTour(
    managerId: string,
    input: { offerId: string; customerId?: string | null; note?: string; context?: FavouriteTourContext },
  ): Promise<FavouriteTourView | SaveRefusal> {
    const offer = await this.search.findOfferCard(input.offerId);
    if (offer === undefined) return 'offer';
    const search = await this.search.findSearch(offer.searchId);
    const snapshot: FavouriteSnapshot = {
      offer: { ...offer, createdAt: offer.createdAt.toISOString() },
      query: search?.query ?? null,
      photo: input.context?.photo ?? null,
      beachLine: input.context?.beachLine ?? null,
      flightKind: input.context?.flightKind ?? null,
      charges: input.context?.charges ?? null,
    };
    const saved = await withTransaction(this.pool, async (tx) => {
      await this.#lockManager(tx, managerId);
      const [before] = await tx
        .select({ id: favouriteTours.id })
        .from(favouriteTours)
        .where(and(eq(favouriteTours.managerId, managerId), eq(favouriteTours.offerId, offer.id)))
        .limit(1);
      if (before !== undefined) return before.id;
      const customerId = input.customerId ?? null;
      if (customerId !== null && !(await this.#customerExists(tx, customerId))) return 'customer';
      const [counted] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(favouriteTours)
        .where(eq(favouriteTours.managerId, managerId));
      if ((counted?.count ?? 0) >= FAVOURITE_TOURS_MAX) return 'limit';
      const [row] = await tx
        .insert(favouriteTours)
        .values({
          managerId,
          offerId: offer.id,
          customerId,
          hotelName: offer.hotelName,
          checkIn: offer.checkIn,
          snapshot: snapshot as unknown as Record<string, unknown>,
          note: input.note ?? '',
        })
        .returning({ id: favouriteTours.id });
      return row!.id;
    });
    if (saved === 'customer' || saved === 'limit') return saved;
    return (await this.tour(managerId, saved))!;
  }

  /** Changes the note or the customer of a tour; undefined — not the manager's. */
  async changeTour(
    managerId: string,
    id: string,
    change: FavouriteTourChange,
  ): Promise<FavouriteTourView | 'customer' | undefined> {
    if (
      change.customerId !== undefined &&
      change.customerId !== null &&
      !(await this.#customerExists(this.db, change.customerId))
    ) {
      return 'customer';
    }
    const values = {
      ...(change.note === undefined ? {} : { note: change.note }),
      ...(change.customerId === undefined ? {} : { customerId: change.customerId }),
    };
    if (Object.keys(values).length > 0) {
      await this.db
        .update(favouriteTours)
        .set(values)
        .where(and(eq(favouriteTours.id, id), eq(favouriteTours.managerId, managerId)));
    }
    return this.tour(managerId, id);
  }

  /** Removes a tour of the manager; false — none. */
  async removeTour(managerId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(favouriteTours)
      .where(and(eq(favouriteTours.id, id), eq(favouriteTours.managerId, managerId)))
      .returning({ id: favouriteTours.id });
    return rows.length > 0;
  }

  /** «Удалить все с прошедшей датой»: the tours whose departure is before today in Bishkek. */
  async removePassedTours(managerId: string, now = new Date()): Promise<number> {
    const removed = await this.db
      .delete(favouriteTours)
      .where(
        and(eq(favouriteTours.managerId, managerId), lt(favouriteTours.checkIn, bishkekDay(now))),
      );
    return removed.rowCount ?? 0;
  }

  // ---- searches ----

  async searches(managerId: string, customerId?: string): Promise<FavouriteSearchView[]> {
    const rows = await this.db
      .select({ search: favouriteSearches, ...customerColumns })
      .from(favouriteSearches)
      .leftJoin(customers, eq(customers.id, favouriteSearches.customerId))
      .where(
        and(
          eq(favouriteSearches.managerId, managerId),
          customerId === undefined ? undefined : eq(favouriteSearches.customerId, customerId),
        ),
      )
      .orderBy(desc(favouriteSearches.createdAt), desc(favouriteSearches.id));
    return rows.map((row) => searchView(row.search, customerOf(row)));
  }

  async searchOf(managerId: string, id: string): Promise<FavouriteSearchView | undefined> {
    const [row] = await this.db
      .select({ search: favouriteSearches, ...customerColumns })
      .from(favouriteSearches)
      .leftJoin(customers, eq(customers.id, favouriteSearches.customerId))
      .where(and(eq(favouriteSearches.id, id), eq(favouriteSearches.managerId, managerId)))
      .limit(1);
    return row === undefined ? undefined : searchView(row.search, customerOf(row));
  }

  async saveSearch(
    managerId: string,
    input: FavouriteSearchCreate,
  ): Promise<FavouriteSearchView | Exclude<SaveRefusal, 'offer'>> {
    const saved = await withTransaction(this.pool, async (tx) => {
      await this.#lockManager(tx, managerId);
      const customerId = input.customerId ?? null;
      if (customerId !== null && !(await this.#customerExists(tx, customerId))) return 'customer';
      const [counted] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(favouriteSearches)
        .where(eq(favouriteSearches.managerId, managerId));
      if ((counted?.count ?? 0) >= FAVOURITE_SEARCHES_MAX) return 'limit';
      const [row] = await tx
        .insert(favouriteSearches)
        .values({
          managerId,
          customerId,
          name: input.name,
          params: input.params as unknown as Record<string, unknown>,
          note: input.note ?? '',
        })
        .returning({ id: favouriteSearches.id });
      return row!.id;
    });
    if (saved === 'customer' || saved === 'limit') return saved;
    return (await this.searchOf(managerId, saved))!;
  }

  async changeSearch(
    managerId: string,
    id: string,
    change: FavouriteSearchChange,
  ): Promise<FavouriteSearchView | 'customer' | undefined> {
    if (
      change.customerId !== undefined &&
      change.customerId !== null &&
      !(await this.#customerExists(this.db, change.customerId))
    ) {
      return 'customer';
    }
    const values = {
      ...(change.name === undefined ? {} : { name: change.name }),
      ...(change.note === undefined ? {} : { note: change.note }),
      ...(change.customerId === undefined ? {} : { customerId: change.customerId }),
    };
    if (Object.keys(values).length > 0) {
      await this.db
        .update(favouriteSearches)
        .set(values)
        .where(and(eq(favouriteSearches.id, id), eq(favouriteSearches.managerId, managerId)));
    }
    return this.searchOf(managerId, id);
  }

  async removeSearch(managerId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(favouriteSearches)
      .where(and(eq(favouriteSearches.id, id), eq(favouriteSearches.managerId, managerId)))
      .returning({ id: favouriteSearches.id });
    return rows.length > 0;
  }

  /** «Удалить все с прошедшей датой»: the searches whose last day of departure is before today. */
  async removePassedSearches(managerId: string, now = new Date()): Promise<number> {
    const removed = await this.db
      .delete(favouriteSearches)
      .where(
        and(
          eq(favouriteSearches.managerId, managerId),
          sql`(${favouriteSearches.params}->'checkIn'->>'to') < ${bishkekDay(now)}`,
        ),
      );
    return removed.rowCount ?? 0;
  }
}

/**
 * The cleanup of the favourites (the task, points 9 and 10), every 15 minutes with the others: the
 * tours whose departure passed more than FAVOURITE_TOUR_KEEP_DAYS ago, and every favourite of an
 * account switched off (a deleted one goes by the foreign key).
 */
export async function removeOldFavourites(
  db: Db,
  now: Date,
): Promise<{ favouriteTours: number; favouriteSearches: number }> {
  const before = bishkekDay(new Date(now.getTime() - FAVOURITE_TOUR_KEEP_DAYS * DAY_MS));
  const off = db.select({ id: managers.id }).from(managers).where(eq(managers.active, false));
  const tours = await db
    .delete(favouriteTours)
    .where(sql`${lt(favouriteTours.checkIn, before)} or ${inArray(favouriteTours.managerId, off)}`);
  const searches = await db
    .delete(favouriteSearches)
    .where(inArray(favouriteSearches.managerId, off));
  return { favouriteTours: tours.rowCount ?? 0, favouriteSearches: searches.rowCount ?? 0 };
}
