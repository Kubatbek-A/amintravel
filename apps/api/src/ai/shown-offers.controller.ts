import { SHOWN_OFFERS_MAX, type ShownOffersResponse } from '@amin/contracts';
import { Controller, Get, Param } from '@nestjs/common';
import * as z from 'zod';
import { Roles } from '../auth/auth.decorators.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { toOfferSummary } from '../search/search-store.js';
import { ConversationOffers, offerLabel } from './conversation-offers.js';

/**
 * An id that is not a UUID is a malformed request (400). Exported: ESLint's
 * `no-useless-assignment` does not see a use in the only parameter decorator of a file.
 */
export const ConversationIdSchema = z.uuid().transform((id) => id.toLowerCase());

/**
 * `GET /api/conversations/:id/offers` (stage 4, part 7): the offers the AI showed the conversation,
 * under the numbers the customer knows them by, the latest SHOWN_OFFERS_MAX by number — one read
 * by the index of `conversation_offers`. Every signed-in manager, of either role, as the
 * conversation itself; a conversation shown none (or none at all) has an empty list.
 */
@Controller('conversations')
@Roles('manager', 'admin')
export class ShownOffersController {
  constructor(private readonly shown: ConversationOffers) {}

  @Get(':id/offers')
  async list(
    @Param('id', new ZodValidationPipe(ConversationIdSchema)) id: string,
  ): Promise<ShownOffersResponse> {
    const offers = await this.shown.latest(id, SHOWN_OFFERS_MAX);
    return {
      offers: offers.map((offer) => ({
        label: offerLabel(offer.number),
        offer: toOfferSummary(offer),
      })),
    };
  }
}
