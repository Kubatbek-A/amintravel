import {
  type BookingLinkChange,
  BookingLinkChangeSchema,
  HotelErrorCode,
  type OfferContentsResponse,
  type OfferDetails,
  type OfferHotelLinks,
  type OfferHotelResponse,
  type RecheckResponse,
  SearchErrorCode,
  type SearchOffersQuery,
  SearchOffersQuerySchema,
  type SearchOffersResponse,
  type SearchQuery,
  SearchQuerySchema,
  type SearchResponse,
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
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { BadBookingUrlError } from '../hotels/booking-url.js';
import { HotelLinks } from '../hotels/hotel-links.js';
import { RequestValidationException } from '../http/request-validation.exception.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { HOTEL_DETAILS_CARD_WAIT_MS, HotelDetails } from './hotel-details.js';
import { OFFER_CONTENTS_CARD_WAIT_MS, OfferContents } from './offer-contents.js';
import { toOfferDetails, toOfferHotel } from './offer-details.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchStore } from './search-store.js';
import { SearchQueryError, SearchService } from './search.service.js';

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
    private readonly links: HotelLinks,
    private readonly contents: OfferContents,
  ) {}

  /**
   * Searches, or answers with the names that would work in place of an unknown one. Takes up to
   * about 30 seconds: the suppliers are asked while the request waits.
   */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  async search(
    @Body(new ZodValidationPipe(SearchQuerySchema)) query: SearchQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SearchResponse> {
    try {
      return await this.searches.search(query, { managerId: auth.manager.id });
    } catch (error) {
      if (error instanceof SearchQueryError) throw new RequestValidationException(error.issues);
      throw error;
    }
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
   * hotel (stage 6, part 5c): the search of a missing one at Booking.com is queued.
   */
  @Get('offers/:id/hotel')
  async offerHotel(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<OfferHotelResponse> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    const [info, links] = await Promise.all([
      this.hotels.forOffer(
        { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
        HOTEL_DETAILS_CARD_WAIT_MS,
        'queue',
      ),
      this.links.linksOf(offer),
    ]);
    return toOfferHotel(info, links);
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
