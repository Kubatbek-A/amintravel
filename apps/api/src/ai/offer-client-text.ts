import { OFFER_TEXT_MAX, type SearchQuery } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { HotelLinks } from '../hotels/hotel-links.js';
import { LIST_FLIGHTS_WAIT_MS, OfferContents } from '../search/offer-contents.js';
import { SearchStore, type StoredOffer } from '../search/search-store.js';
import { SettingsService } from '../settings/settings.service.js';
import { settingOf } from '../settings/setting-value.js';
import { listAirlines, listPlace, offerFacts } from './ai-tools.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';
import { chargedTotal } from './list-charges.js';
import { type ListTexts, listTextsOf, offerListText } from './offer-list.js';

/*
 * The text of variants for the customer, copied on the «Поиск туров» page (stage 10, part 58 — the
 * owner, 2026-12-07: «в копирование попадает текст, который без изменений можно отправить клиенту.
 * Как мы сейчас отправляем подборку, в таком же стиле»): the very list of the bot (`offerListText`,
 * kind `hotels`) of these variants, with what the bot reads before a list — the flights and the
 * package of each (OfferContents.listFacts: the airline, what is included, the excursions, the
 * required extras and the total), the links of the hotels for the customer (HotelLinks.linksFor),
 * the hotels on request, the texts of the settings —, so the text of the page and the list of the
 * bot never part. In the order of the totals; one variant — without its number «№1». Stage 10,
 * part 73 («Скопировать только отель»): the blocks of the hotels of the same list alone
 * (`hotelsOnly`) — no head, no number; the link of the hotel under its block, once a hotel (stage
 * 10, part 101). The links are rows of the base, read while the flights are: no search of a link.
 */

/** Why the variants make no one text. */
export class OffersDifferError extends Error {
  constructor() {
    super('The variants are of different parties or departures');
  }
}

/** The party of an offer: two variants of one text have the same. */
export const partyOf = (offer: StoredOffer): string =>
  `${offer.adults}|${[...offer.childrenAges].sort((a, b) => a - b).join(',')}`;

@Injectable()
export class OfferClientText {
  constructor(
    @Inject(SearchStore) private readonly store: Pick<SearchStore, 'offersByIds' | 'findSearch'>,
    @Inject(OfferContents) private readonly contents: Pick<OfferContents, 'listFacts'>,
    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  /**
   * The text of the offers `ids`; undefined — one of them is not there. Throws OffersDifferError when
   * they are of different parties or searches of different departures. `hotelsOnly` — the blocks of
   * their hotels alone (stage 10, part 73).
   */
  async text(ids: readonly string[], hotelsOnly = false): Promise<string | undefined> {
    const unique = [...new Set(ids)].slice(0, OFFER_TEXT_MAX);
    const stored = await this.store.offersByIds(unique);
    if (stored.length !== unique.length || stored.length === 0) return undefined;
    if (new Set(stored.map(partyOf)).size > 1) throw new OffersDifferError();
    const searches = await Promise.all(
      [...new Set(stored.map((offer) => offer.searchId))].map((id) => this.store.findSearch(id)),
    );
    const departures = new Set(searches.map((search) => search?.query.departure ?? null));
    if (departures.size > 1) throw new OffersDifferError();
    return this.textOf(stored, searches[0]?.query, hotelsOnly);
  }

  /**
   * The text of stored offers of one party and departure, `query` — the request of their search
   * (stage 10, part 63: the snapshots of saved tours whose search is gone too); `hotelsOnly` — the
   * blocks of their hotels alone (stage 10, part 73): no head, no number; the link of each hotel
   * under its block (stage 10, part 101).
   */
  async textOf(
    stored: readonly StoredOffer[],
    query: SearchQuery | undefined,
    hotelsOnly = false,
  ): Promise<string> {
    // The facts first: the order of the text is by the totals with the required extras.
    const placed = (offers: readonly StoredOffer[]): ShownOffer[] =>
      offers.map((offer, at) => ({
        ...offer,
        number: at + 1,
        list: 1,
        index: at + 1,
        current: true,
      }));
    // The links of the hotels while the flights and the packages are read (stage 10, part 101):
    // rows of the base alone — no `ensure`, no search of a link —, so the answer is not longer.
    const [facts, links] = await Promise.all([
      this.contents.listFacts(placed(stored), LIST_FLIGHTS_WAIT_MS, { ask: true }),
      this.links.linksFor(stored),
    ]);
    const { flightsOf, includes, charges, excursions } = offerFacts(facts);
    const worth = (offer: StoredOffer): number => {
      const total = chargedTotal(offer, charges[offer.id]);
      return offer.priceKgs !== null && offer.price > 0
        ? (offer.priceKgs * total) / offer.price
        : total;
    };
    const listed = placed([...stored].sort((one, other) => worth(one) - worth(other)));
    const airlines = listAirlines(listed, flightsOf);
    const onRequest = new Set(
      listed.filter((offer) => offer.hotelAvailability === 'request').map((offer) => offer.id),
    );
    const text = offerListText({
      kind: 'hotels',
      offers: listed,
      links: new Map(listed.map((offer) => [offer.id, links.get(offer.id)?.hotel ?? null])),
      ...(Object.keys(charges).length === 0 ? {} : { charges }),
      ...(Object.keys(airlines).length === 0 ? {} : { airlines }),
      ...(Object.keys(includes).length === 0 ? {} : { includes }),
      ...(Object.keys(excursions).length === 0 ? {} : { excursions }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
      place: query === undefined ? null : listPlace([], query, listed),
      departure: query?.departure ?? null,
      texts: await this.#texts(),
      language: null,
      hotelsOnly,
    });
    // One variant — without «№1»; the blocks alone have no number at all.
    return listed.length === 1 && !hotelsOnly ? withoutNumber(text) : text;
  }

  /** What of the list of the customer the settings say, as the bot reads them. */
  async #texts(): Promise<ListTexts> {
    const [priceLine, mealWords, ownBedFromAge, directionNames] = await Promise.all([
      settingOf(this.settings, 'ai.listPriceLine'),
      settingOf(this.settings, 'ai.mealWords'),
      settingOf(this.settings, 'search.ownBedFromAge'),
      settingOf(this.settings, 'search.directionNames'),
    ]);
    return listTextsOf({ priceLine, mealWords, ownBedFromAge, directionNames });
  }
}

/** The text of one variant: its line «№1 Отель» without the number. */
export function withoutNumber(text: string): string {
  const label = `${offerLabel(1)} `;
  return text
    .split('\n')
    .map((line) => (line.startsWith(label) ? line.slice(label.length) : line))
    .join('\n');
}
