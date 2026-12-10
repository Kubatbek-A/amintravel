import type { HotelFacts } from '../hotels/hotel-facts.js';
import type { HotelLinks } from '../hotels/hotel-links.js';
import type { PriorityHotels } from '../priority-hotels/priority-hotels.js';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import type { OfferContents } from '../search/offer-contents.js';
import type { StoredOffer } from '../search/search-store.js';
import { type OfferSourceData, offerSourceTexts } from './fact-sources.js';
import {
  FACT_FRAGMENTS_MAX_CHARS,
  findFragments,
  type SourceFragment,
  type SourceText,
} from './source-search.js';

/*
 * What `find_facts` reads of a variant, and of every variant of a search (stage 10, part 90): the
 * data the suppliers gave and Booking.com's kept, through the services the other tools use, within
 * their limits — never a page of Booking.com, never the facts read anew.
 */

/** The variants of one question at most (`offers`). */
export const FACTS_OFFERS_MAX = 5;
/** The variants of the last search looked through (`last_search`). */
export const FACTS_SEARCH_OFFERS = 300;
/** The hotels of the last search whose kept descriptions are looked through. */
export const FACTS_SEARCH_HOTELS = 60;
/** The hotels of the last search given back, and the fragments of each. */
export const FACTS_HOTELS_MAX = 8;
export const FACTS_HOTEL_FRAGMENTS = 2;

/** The services `find_facts` reads with, as AiTools has them. */
export interface FactsServices {
  contents: Pick<OfferContents, 'forOffer'>;
  hotels: Pick<HotelDetails, 'forOffer'>;
  links: Partial<Pick<HotelLinks, 'factsFor'>>;
  priority: Pick<PriorityHotels, 'noteFor'> & Partial<Pick<PriorityHotels, 'keptPhotos'>>;
}

/** How long a question waits for what it reads: the contents and the text of the hotel. */
export interface FactsWaits {
  contentsMs: number;
  hotelMs: number;
}

const settled = async <T>(promise: Promise<T> | undefined, none: T): Promise<T> => {
  if (promise === undefined) return none;
  try {
    return await promise;
  } catch {
    return none;
  }
};

/** The texts of the sources of each offer, all read at once: what the supplier gives and what is kept. */
export async function offersTexts(
  services: FactsServices,
  offers: readonly StoredOffer[],
  waits: FactsWaits,
): Promise<Map<string, SourceText[]>> {
  const facts = await settled<Map<string, HotelFacts>>(
    services.links.factsFor?.(offers),
    new Map(),
  );
  const texts = await Promise.all(
    offers.map(async (offer) => {
      const ref = { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId };
      const [contents, hotel, kept, agency] = await Promise.all([
        settled(services.contents.forOffer(offer, waits.contentsMs), null),
        settled<HotelInfo | null>(services.hotels.forOffer(ref, waits.hotelMs, 'read'), null),
        settled(services.priority.keptPhotos?.(offer, { channel: false }), null),
        settled(services.priority.noteFor(offer), null),
      ]);
      const data: OfferSourceData = {
        offer,
        contents,
        hotel,
        facts: facts.get(offer.id) ?? null,
        kept,
        agency,
      };
      return [offer.id, offerSourceTexts(data)] as const;
    }),
  );
  return new Map(texts);
}

/** The key of the hotel of an offer, as the search keys it. */
export const hotelKeyOf = (offer: StoredOffer): string =>
  offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;

/** A hotel of the last search that has the words, with its first variant that has them. */
export interface SearchHotelMatch {
  offer: StoredOffer;
  fragments: SourceFragment[];
}

/**
 * The hotels of the variants of a search that have the words (`last_search`): the words of each
 * variant (its tour, room, meal, notes) and, of the first FACTS_SEARCH_HOTELS hotels, the
 * description kept (`kept`: nothing asked of the supplier; a page of Kompas not read is queued) and
 * the facts of Booking.com kept. The hotels with more of the words first, then by the rank of their
 * first variant; each hotel with its variant that has them (the cheapest of its rank otherwise).
 */
export async function searchMatches(
  services: FactsServices,
  offers: readonly StoredOffer[],
  keywords: readonly string[],
): Promise<{ hotels: number; matches: SearchHotelMatch[] }> {
  const byHotel = new Map<string, StoredOffer[]>();
  for (const offer of [...offers].sort((a, b) => a.rank - b.rank)) {
    const key = hotelKeyOf(offer);
    byHotel.set(key, [...(byHotel.get(key) ?? []), offer]);
  }
  const groups = [...byHotel.values()];
  const firsts = groups.map((group) => group[0]!);
  const described = firsts.slice(0, FACTS_SEARCH_HOTELS);
  const facts = await settled<Map<string, HotelFacts>>(
    services.links.factsFor?.(described),
    new Map(),
  );
  const hotels = new Map(
    await Promise.all(
      described.map(async (offer) => {
        const ref = { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId };
        const [hotel, agency] = await Promise.all([
          settled<HotelInfo | null>(services.hotels.forOffer(ref, 0, 'kept'), null),
          settled(services.priority.noteFor(offer), null),
        ]);
        return [offer.id, { hotel, agency }] as const;
      }),
    ),
  );
  const matches: (SearchHotelMatch & { score: number })[] = [];
  for (const group of groups) {
    const first = group[0]!;
    const about = hotels.get(first.id);
    const texts: SourceText[] = [];
    const seen = new Set<string>();
    for (const offer of group) {
      for (const text of offerSourceTexts({ offer })) {
        const key = `${text.source}:${text.text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        texts.push(text);
      }
    }
    // The hotel's own texts once, of its first variant (the room and the rest are the variants').
    texts.push(
      ...offerSourceTexts({
        offer: { ...first, room: '', meal: '', raw: {} },
        hotel: about?.hotel ?? null,
        facts: facts.get(first.id) ?? null,
        agency: about?.agency ?? null,
      }),
    );
    const fragments = findFragments(texts, keywords, { max: FACTS_HOTEL_FRAGMENTS });
    if (fragments.length === 0) continue;
    // The variant whose own words have them, else the hotel's first.
    const offer =
      group.find(
        (one) => findFragments(offerSourceTexts({ offer: one }), keywords, { max: 1 }).length > 0,
      ) ?? first;
    const score = new Set(fragments.flatMap((fragment) => fragment.matched)).size;
    matches.push({ offer, fragments, score });
  }
  matches.sort((one, other) => other.score - one.score || one.offer.rank - other.offer.rank);
  let chars = 0;
  const out: SearchHotelMatch[] = [];
  for (const { offer, fragments } of matches) {
    if (out.length >= FACTS_HOTELS_MAX) break;
    const size = fragments.reduce((sum, fragment) => sum + fragment.text.length, 0);
    if (chars + size > FACT_FRAGMENTS_MAX_CHARS) break;
    chars += size;
    out.push({ offer, fragments });
  }
  return { hotels: groups.length, matches: out };
}

/** A fragment as the model reads it: the source and when, for the model and the trace, not the customer. */
export function fragmentView(fragment: SourceFragment): Record<string, unknown> {
  return {
    source: fragment.source,
    source_name: fragment.label,
    ...(fragment.asOf === null ? {} : { as_of: fragment.asOf }),
    ...(fragment.url === undefined ? {} : { url: fragment.url }),
    text: fragment.text,
  };
}
