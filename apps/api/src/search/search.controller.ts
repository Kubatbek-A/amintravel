import {
  type BookingLinkChange,
  BookingLinkChangeSchema,
  HotelErrorCode,
  type OfferContentsResponse,
  type OfferDetails,
  type OfferHotelLinks,
  type OfferHotelResponse,
  type OfferClientTextRequest,
  OfferClientTextRequestSchema,
  type OfferClientTextResponse,
  type PanelChargesRequest,
  PanelChargesRequestSchema,
  type PanelChargesResponse,
  type PanelHotelMoreRequest,
  PanelHotelMoreRequestSchema,
  type PanelHotelOptionsQuery,
  PanelHotelOptionsQuerySchema,
  type PanelHotelOptionsResponse,
  type RecheckResponse,
  SEARCH_PANEL_HOTEL_OPTIONS_MAX,
  SearchErrorCode,
  type SearchOffersQuery,
  SearchOffersQuerySchema,
  type SearchOffersResponse,
  type SearchPanelRequest,
  type SearchQuery,
  SearchPanelRequestSchema,
  type SearchPanelResponse,
  type SearchProgressResponse,
  type SearchResponse,
  type SearchRowsResponse,
  type SupplierLinkResponse,
  parseSupplierPages,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { OfferClientText, OffersDifferError } from '../ai/offer-client-text.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { BadBookingUrlError } from '../hotels/booking-url.js';
import { HotelLinks } from '../hotels/hotel-links.js';
import { RequestValidationException } from '../http/request-validation.exception.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { SettingsService } from '../settings/settings.service.js';
import { settingOf } from '../settings/setting-value.js';
import { HOTEL_DETAILS_CARD_WAIT_MS, HotelDetails } from './hotel-details.js';
import { HotelFinder } from './hotel-finder.js';
import { cardPhotos } from '../priority-hotels/hotel-photo-pick.js';
import { PriorityHotels } from '../priority-hotels/priority-hotels.js';
import { OFFER_CONTENTS_CARD_WAIT_MS, OfferContents } from './offer-contents.js';
import { toOfferDetails, toOfferHotel, withOwnPhotos } from './offer-details.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchPanel } from './search-panel.js';
import { SearchProgress } from './search-progress.js';
import { SearchStore } from './search-store.js';
import { type SearchOptions, SearchQueryError, SearchService } from './search.service.js';
import { supplierLinkOf } from './supplier-link.js';

/**
 * The options of a search of the page (stage 10, part 45): the meal of a class and above, the
 * suppliers ticked, the later pages, who has answered under `progressId`; the hotels named — a
 * search of those hotels only (each supplier asked for its own of them, as a search of one hotel).
 */
export function panelOptionsOf(
  body: SearchPanelRequest,
  progress: Pick<SearchProgress, 'tell'>,
): Omit<SearchOptions, 'managerId'> {
  const { hotels, mealFrom, suppliers, more, progressId: progressOf } = body;
  return {
    panel: {
      ...(mealFrom === undefined ? {} : { mealFrom }),
      ...(suppliers === undefined ? {} : { suppliers }),
      ...(more === true ? { more } : {}),
      ...(progressOf === undefined
        ? {}
        : { onSupplier: (status) => progress.tell(progressOf, status) }),
    },
    ...(hotels === undefined || hotels.length === 0
      ? {}
      : {
          hotel: {
            key: `panel:${[...new Set(hotels.map((hotel) => hotel.key))].sort().join(',')}`,
            at: hotels.flatMap((hotel) => hotel.at),
          },
        }),
  };
}

/** The request of a body of the page: the fields of SearchQuerySchema only. */
function queryOf(body: SearchPanelRequest): SearchQuery {
  return {
    departure: body.departure,
    country: body.country,
    resorts: body.resorts,
    checkIn: body.checkIn,
    nights: body.nights,
    adults: body.adults,
    childrenAges: body.childrenAges,
    meals: body.meals,
    stars: body.stars,
    ...(body.budget === undefined ? {} : { budget: body.budget }),
  };
}

/** An id that is not a UUID is a malformed request (400), not a missing search or offer. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());

const notFound = (message: string, errorCode: string) =>
  new HttpException(message, HttpStatus.NOT_FOUND, { errorCode });

/**
 * The search of tours for the admin panel: every signed-in manager, administrators too (spec,
 * section 9, `POST /search`).
 */
@Controller()
@Roles('manager', 'admin')
export class SearchController {
  constructor(
    private readonly searches: SearchService,
    private readonly rechecks: OfferRecheck,
    private readonly store: SearchStore,
    private readonly hotels: HotelDetails,
    // The agency's own photos of its hotels, first in the card (stage 10, part 61).
    private readonly priority: PriorityHotels,
    private readonly links: HotelLinks,
    private readonly contents: OfferContents,
    private readonly panel: SearchPanel,
    private readonly progress: SearchProgress,
    private readonly finder: HotelFinder,
    private readonly clientText: OfferClientText,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Searches, or answers with the names that would work in place of an unknown one. Takes up to
   * about 30 seconds: the suppliers are asked while the request waits.
   */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  async search(
    @Body(new ZodValidationPipe(SearchPanelRequestSchema)) body: SearchPanelRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SearchResponse> {
    try {
      return await this.searches.search(queryOf(body), {
        managerId: auth.manager.id,
        ...(auth.manager.role === 'admin' ? { withRows: true } : {}),
        ...panelOptionsOf(body, this.progress),
      });
    } catch (error) {
      if (error instanceof SearchQueryError) throw new RequestValidationException(error.issues);
      throw error;
    }
  }

  /** Who has answered the search the page named `id` so far (stage 10, part 45). */
  @Get('search/progress/:id')
  progressOf(@Param('id', new ZodValidationPipe(IdSchema)) id: string): SearchProgressResponse {
    return { suppliers: this.progress.of(id) };
  }

  /** The hotels of a country the form may name, by words of the name (stage 10, part 45). */
  @Get('search/hotels')
  async hotelOptions(
    @Query(new ZodValidationPipe(PanelHotelOptionsQuerySchema)) query: PanelHotelOptionsQuery,
  ): Promise<PanelHotelOptionsResponse> {
    const found = await this.finder.find(
      query.q,
      { country: query.country },
      SEARCH_PANEL_HOTEL_OPTIONS_MAX,
    );
    return {
      hotels: found.map(({ key, name, stars, resort, at }) => ({ key, name, stars, resort, at })),
    };
  }

  /**
   * The offers of a search as the page shows them (stage 10, part 45): every offer with its hotel,
   * flight and the required extras known, the hotels with what is stored of them.
   */
  @Get('searches/:id/panel')
  async searchPanel(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<SearchPanelResponse> {
    const found = await this.panel.panel(id);
    if (!found) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return found;
  }

  /**
   * What each supplier's answers to the search held (stage 10, part 83 — the owner, 2026-12-10: the
   * green rows of Kompas not in «Поиск туров»): the rows that came, those shown, those dropped and
   * why, a sample of the dropped. The administrator's alone; a search of the AI keeps none.
   */
  @Get('searches/:id/rows')
  @Roles('admin')
  async searchRows(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<SearchRowsResponse> {
    const found = await this.panel.rows(id);
    if (!found) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return found;
  }

  /**
   * The required extras of offers of a search (stage 10, part 41), asked of their suppliers: the
   * page asks them of the variants it shows, 20 at a time at most.
   */
  @Post('searches/:id/charges')
  @HttpCode(HttpStatus.OK)
  async charges(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Body(new ZodValidationPipe(PanelChargesRequestSchema)) body: PanelChargesRequest,
  ): Promise<PanelChargesResponse> {
    const found = await this.panel.charges(id, body.offerIds);
    if (!found) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return { charges: Object.fromEntries(found) };
  }

  /**
   * «Найти больше туров» of one hotel of a search (stage 10, part 45): every variant of it, a search
   * of that hotel at each supplier that has it, for the request of the search.
   */
  @Post('searches/:id/hotel-more')
  @HttpCode(HttpStatus.OK)
  async hotelMore(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Body(new ZodValidationPipe(PanelHotelMoreRequestSchema)) body: PanelHotelMoreRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SearchPanelResponse> {
    const hotel = await this.panel.hotelRefs(id, body.hotelKey);
    if (!hotel) throw notFound('No such hotel in the search', SearchErrorCode.hotelNotInSearch);
    let found;
    try {
      found = await this.searches.search(hotel.search.query, {
        managerId: auth.manager.id,
        ...(auth.manager.role === 'admin' ? { withRows: true } : {}),
        hotel: { key: body.hotelKey, at: hotel.at },
        ...(body.fresh === true ? { fresh: true } : {}),
        panel: {
          ...(body.mealFrom === undefined ? {} : { mealFrom: body.mealFrom }),
          ...(body.suppliers === undefined ? {} : { suppliers: body.suppliers }),
        },
      });
    } catch (error) {
      if (error instanceof SearchQueryError) throw new RequestValidationException(error.issues);
      throw error;
    }
    const shown = found.kind === 'results' ? await this.panel.panel(found.searchId) : undefined;
    if (!shown) throw notFound('The hotel cannot be searched', SearchErrorCode.hotelNotInSearch);
    return shown;
  }

  /** A further page of a search's offers. */
  @Get('searches/:id/offers')
  async offers(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Query(new ZodValidationPipe(SearchOffersQuerySchema)) query: SearchOffersQuery,
  ): Promise<SearchOffersResponse> {
    const page = await this.searches.offersPage(id, query.page);
    if (!page) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return page;
  }

  /**
   * The card of a tour (stage 4, part 7): everything stored of the offer. Nothing is asked of the
   * supplier.
   */
  @Get('offers/:id')
  async offer(@Param('id', new ZodValidationPipe(IdSchema)) id: string): Promise<OfferDetails> {
    const offer = await this.store.findOfferCard(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    return toOfferDetails(offer);
  }

  /**
   * The description and the photos of the hotel of an offer (stage 5, part 6): from the table, or
   * the page of the hotel at Kompas queued for the worker (stage 6, part 5c), or asked of the
   * supplier when its descriptions are switched on, waiting 12 s at most. With the links of the
   * hotel (stage 6, part 5c): the search of a missing one at Booking.com is queued. The photos kept
   * of the hotel first (stage 10, part 61; part 71: the general ones of Booking.com, then those of
   * the type of room the room of the tour matches), then the supplier's, then the links. Part 82:
   * the photos of every type of room of Booking.com, the room of the tour first.
   */
  @Get('offers/:id/hotel')
  async offerHotel(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<OfferHotelResponse> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    const [info, links, own] = await Promise.all([
      this.hotels.forOffer(
        { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
        HOTEL_DETAILS_CARD_WAIT_MS,
        'queue',
      ),
      this.links.linksOf(offer),
      this.priority.keptPhotos(offer, { channel: false, facts: true }),
    ]);
    // Part 82: every type of room with photos for the managers, those of the party first.
    const kept = cardPhotos(own, offer.room, {
      adults: offer.adults,
      children: offer.childrenAges.length,
    });
    return withOwnPhotos(toOfferHotel(info, links), kept.photos, kept.tourRoom, kept.rooms);
  }

  /**
   * What the offer is made of (stage 9, part 5): the lines of its package, its flights there and
   * back and its paid extras, asked of its supplier (kept 10 minutes) and waited for 12 s at most.
   */
  @Get('offers/:id/contents')
  async offerContents(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<OfferContentsResponse> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    return this.contents.forOffer(offer, OFFER_CONTENTS_CARD_WAIT_MS);
  }

  /**
   * A manager's link of the hotel at Booking.com (stage 6, part 5c): set (`manual`), or none
   * (`none`: the worker searches no more). The link must be a page of a hotel at Booking.com.
   */
  @Put('offers/:id/booking-link')
  async setBookingLink(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Body(new ZodValidationPipe(BookingLinkChangeSchema)) body: BookingLinkChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<OfferHotelLinks> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    try {
      return await this.links.setBookingUrl(offer, body.url, auth.manager.id);
    } catch (error) {
      if (!(error instanceof BadBookingUrlError)) throw error;
      throw new HttpException(
        'The link is not a page of a hotel at Booking.com',
        HttpStatus.BAD_REQUEST,
        { errorCode: HotelErrorCode.badBookingUrl },
      );
    }
  }

  /**
   * The text of variants for the customer (stage 10, part 58): the very list of the bot of them
   * (OfferClientText), up to about 4 s while their flights and packages are read; `hotelsOnly` —
   * the blocks of their hotels alone (stage 10, part 73: «Скопировать только отель»).
   */
  @Post('offers/client-text')
  @HttpCode(HttpStatus.OK)
  async offerClientText(
    @Body(new ZodValidationPipe(OfferClientTextRequestSchema)) body: OfferClientTextRequest,
  ): Promise<OfferClientTextResponse> {
    let text: string | undefined;
    try {
      text = await this.clientText.text(
        body.offerIds.map((id) => id.toLowerCase()),
        body.hotelsOnly === true,
      );
    } catch (error) {
      if (!(error instanceof OffersDifferError)) throw error;
      throw new HttpException(error.message, HttpStatus.CONFLICT, {
        errorCode: SearchErrorCode.offersDiffer,
      });
    }
    if (text === undefined) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    return { text };
  }

  /**
   * The page of the supplier's own search with the variant filled in (stage 10, part 58): the
   * address by `search.supplierSearchPages` and the ids kept with the offer; nothing is asked.
   */
  @Get('offers/:id/supplier-link')
  async supplierLink(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<SupplierLinkResponse> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    const pages = await settingOf(this.settings, 'search.supplierSearchPages');
    return supplierLinkOf(offer, parseSupplierPages(pages.pages).pages);
  }

  /** Asks the supplier for the offer's price again. */
  @Post('offers/:id/recheck')
  @HttpCode(HttpStatus.OK)
  async recheck(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<RecheckResponse> {
    const result = await this.rechecks.recheck(id);
    if (!result) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    return result;
  }
}
