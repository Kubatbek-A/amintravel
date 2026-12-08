import {
  type BookingLinkChange,
  BookingLinkChangeSchema,
  type FavouriteClientTextRequest,
  FavouriteClientTextRequestSchema,
  FavouriteErrorCode,
  type FavouriteSearchChange,
  FavouriteSearchChangeSchema,
  type FavouriteSearchCreate,
  FavouriteSearchCreateSchema,
  type FavouriteSearchesResponse,
  type FavouriteSearchView,
  type FavouritesQuery,
  FavouritesQuerySchema,
  type FavouritesRemoved,
  type FavouriteTourChange,
  FavouriteTourChangeSchema,
  type FavouriteTourCreate,
  FavouriteTourCreateSchema,
  type FavouriteToursResponse,
  type FavouriteTourView,
  HotelErrorCode,
  type OfferClientTextResponse,
  type OfferContentsResponse,
  type OfferHotelLinks,
  type OfferHotelResponse,
  type RecheckResponse,
  SearchErrorCode,
  type SupplierLinkResponse,
  parseSupplierPages,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import { OfferClientText, partyOf } from '../ai/offer-client-text.js';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { BadBookingUrlError } from '../hotels/booking-url.js';
import { HotelLinks } from '../hotels/hotel-links.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { HOTEL_DETAILS_CARD_WAIT_MS, HotelDetails } from '../search/hotel-details.js';
import { OFFER_CONTENTS_CARD_WAIT_MS, OfferContents } from '../search/offer-contents.js';
import { toOfferHotel } from '../search/offer-details.js';
import { OfferRecheck } from '../search/offer-recheck.service.js';
import type { OfferCardRow } from '../search/search-store.js';
import { supplierLinkOf } from '../search/supplier-link.js';
import { SettingsService } from '../settings/settings.service.js';
import { settingOf } from '../settings/setting-value.js';
import { FavouritesStore, type SaveRefusal } from './favourites-store.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const favouriteIdPipe = new ZodValidationPipe(z.uuid().transform((id) => id.toLowerCase()));

const notFound = () =>
  new HttpException('No such saved tour or search', HttpStatus.NOT_FOUND, {
    errorCode: FavouriteErrorCode.notFound,
  });

function refused(why: SaveRefusal, kind: 'tours' | 'searches'): HttpException {
  switch (why) {
    case 'offer':
      return new HttpException('The offer is not there', HttpStatus.NOT_FOUND, {
        errorCode: FavouriteErrorCode.offerNotFound,
      });
    case 'customer':
      return new HttpException('The customer is not there', HttpStatus.NOT_FOUND, {
        errorCode: FavouriteErrorCode.customerNotFound,
      });
    case 'limit':
      return new HttpException('Too many saved', HttpStatus.CONFLICT, {
        errorCode:
          kind === 'tours' ? FavouriteErrorCode.toursLimit : FavouriteErrorCode.searchesLimit,
      });
  }
}

/**
 * «Избранное» (stage 10, part 63 — the task 8): the manager's own saved tours and searches. Every
 * route reads the signed-in manager's only: another's — 404, an administrator's included. The
 * window of a saved tour asks what the window of a variant asks (`/offers/:id/…`) of the tour
 * (`/favourites/tours/:id/…`): of the live offer while its search is there, else of the snapshot.
 */
@Controller('favourites')
@Roles('manager', 'admin')
export class FavouritesController {
  constructor(
    private readonly store: FavouritesStore,
    private readonly rechecks: OfferRecheck,
    private readonly hotels: HotelDetails,
    private readonly links: HotelLinks,
    private readonly contents: OfferContents,
    private readonly clientText: OfferClientText,
    private readonly settings: SettingsService,
  ) {}

  async #offer(auth: AuthContext, id: string): Promise<OfferCardRow> {
    const offer = await this.store.offerOf(auth.manager.id, id);
    if (offer === undefined) throw notFound();
    return offer;
  }

  // ---- tours ----

  @Get('tours')
  async tours(
    @Query(new ZodValidationPipe(FavouritesQuerySchema)) query: FavouritesQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteToursResponse> {
    return { tours: await this.store.tours(auth.manager.id, query.customerId) };
  }

  @Post('tours')
  async saveTour(
    @Body(new ZodValidationPipe(FavouriteTourCreateSchema)) body: FavouriteTourCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteTourView> {
    const saved = await this.store.saveTour(auth.manager.id, body);
    if (typeof saved === 'string') throw refused(saved, 'tours');
    return saved;
  }

  /** «Удалить все с прошедшей датой». */
  @Delete('tours/passed')
  async removePassedTours(@CurrentAuth() auth: AuthContext): Promise<FavouritesRemoved> {
    return { removed: await this.store.removePassedTours(auth.manager.id) };
  }

  /**
   * «Скопировать шаблон» of saved tours: the text of the bot, of their offers or snapshots;
   * `hotelsOnly` — the blocks of their hotels alone (stage 10, part 69).
   */
  @Post('tours/client-text')
  @HttpCode(HttpStatus.OK)
  async tourClientText(
    @Body(new ZodValidationPipe(FavouriteClientTextRequestSchema)) body: FavouriteClientTextRequest,
    @CurrentAuth() auth: AuthContext,
  ): Promise<OfferClientTextResponse> {
    const ids = [...new Set(body.ids)];
    const offers = await Promise.all(ids.map((id) => this.#offer(auth, id)));
    const queries = await Promise.all(ids.map((id) => this.store.queryOf(auth.manager.id, id)));
    const departures = new Set(queries.map((query) => query?.departure ?? null));
    if (new Set(offers.map(partyOf)).size > 1 || departures.size > 1) {
      throw new HttpException('The variants are of different parties or departures', 409, {
        errorCode: SearchErrorCode.offersDiffer,
      });
    }
    const text = await this.clientText.textOf(
      offers,
      queries[0] ?? undefined,
      body.hotelsOnly === true,
    );
    return { text };
  }

  @Get('tours/:id')
  async tour(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteTourView> {
    const found = await this.store.tour(auth.manager.id, id);
    if (found === undefined) throw notFound();
    return found;
  }

  @Patch('tours/:id')
  async changeTour(
    @Param('id', favouriteIdPipe) id: string,
    @Body(new ZodValidationPipe(FavouriteTourChangeSchema)) body: FavouriteTourChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteTourView> {
    const changed = await this.store.changeTour(auth.manager.id, id, body);
    if (changed === 'customer') throw refused('customer', 'tours');
    if (changed === undefined) throw notFound();
    return changed;
  }

  @Delete('tours/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeTour(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<void> {
    if (!(await this.store.removeTour(auth.manager.id, id))) throw notFound();
  }

  /** As `GET /offers/:id/hotel`: the description and the photos of its hotel, its links. */
  @Get('tours/:id/hotel')
  async tourHotel(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<OfferHotelResponse> {
    const offer = await this.#offer(auth, id);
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

  /** As `GET /offers/:id/contents`: the package, the flights and the extras, asked of the supplier. */
  @Get('tours/:id/contents')
  async tourContents(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<OfferContentsResponse> {
    return this.contents.forOffer(await this.#offer(auth, id), OFFER_CONTENTS_CARD_WAIT_MS);
  }

  /** As `PUT /offers/:id/booking-link`. */
  @Put('tours/:id/booking-link')
  async setTourBookingLink(
    @Param('id', favouriteIdPipe) id: string,
    @Body(new ZodValidationPipe(BookingLinkChangeSchema)) body: BookingLinkChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<OfferHotelLinks> {
    const offer = await this.#offer(auth, id);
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

  /** As `GET /offers/:id/supplier-link`, by the ids the snapshot keeps. */
  @Get('tours/:id/supplier-link')
  async tourSupplierLink(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SupplierLinkResponse> {
    const offer = await this.#offer(auth, id);
    const pages = await settingOf(this.settings, 'search.supplierSearchPages');
    return supplierLinkOf(offer, parseSupplierPages(pages.pages).pages);
  }

  /** «Проверить цену сейчас»: the supplier asked of the variant again — same, changed or gone. */
  @Post('tours/:id/recheck')
  @HttpCode(HttpStatus.OK)
  async recheckTour(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<RecheckResponse> {
    return this.rechecks.recheckOffer(await this.#offer(auth, id));
  }

  // ---- searches ----

  @Get('searches')
  async searches(
    @Query(new ZodValidationPipe(FavouritesQuerySchema)) query: FavouritesQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteSearchesResponse> {
    return { searches: await this.store.searches(auth.manager.id, query.customerId) };
  }

  @Post('searches')
  async saveSearch(
    @Body(new ZodValidationPipe(FavouriteSearchCreateSchema)) body: FavouriteSearchCreate,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteSearchView> {
    const saved = await this.store.saveSearch(auth.manager.id, body);
    if (typeof saved === 'string') throw refused(saved, 'searches');
    return saved;
  }

  @Delete('searches/passed')
  async removePassedSearches(@CurrentAuth() auth: AuthContext): Promise<FavouritesRemoved> {
    return { removed: await this.store.removePassedSearches(auth.manager.id) };
  }

  @Get('searches/:id')
  async search(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteSearchView> {
    const found = await this.store.searchOf(auth.manager.id, id);
    if (found === undefined) throw notFound();
    return found;
  }

  @Patch('searches/:id')
  async changeSearch(
    @Param('id', favouriteIdPipe) id: string,
    @Body(new ZodValidationPipe(FavouriteSearchChangeSchema)) body: FavouriteSearchChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<FavouriteSearchView> {
    const changed = await this.store.changeSearch(auth.manager.id, id, body);
    if (changed === 'customer') throw refused('customer', 'searches');
    if (changed === undefined) throw notFound();
    return changed;
  }

  @Delete('searches/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeSearch(
    @Param('id', favouriteIdPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<void> {
    if (!(await this.store.removeSearch(auth.manager.id, id))) throw notFound();
  }
}
