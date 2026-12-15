import { LEAD_NOTE_MAX, type ExcursionTourDate, type RecheckResponse } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { findPgError, PgErrorCode } from '../db/errors.js';
import {
  conversations,
  customers,
  type LeadRecheckStatus,
  type LeadStatus,
  leadEvents,
  leads,
  messages,
} from '../db/schema.js';
import { openQuestionsOf } from '../conversations/ai-questions.js';
import { aiNoteText, aiQuestionText } from '../conversations/system-notes.js';
import type { ExcursionTourData } from '../excursions/excursion-tours.js';
import { type BotFollowUp, setBotFollowUp } from '../follow-ups/bot-follow-ups.js';
import { OfferRecheck } from '../search/offer-recheck.service.js';
import { toCents } from '../money/money.js';
import type { FinalPrice } from '../search/final-price.js';
import type { OfferCharges } from '../search/offer-charges.js';
import { formatMoney } from './ai-format.js';
import { chargesNote, finalPriceNote, requiredSum } from './list-charges.js';
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
import { channelPhoneOf, keepWrittenPhone, type WrittenPhoneOutcome } from './customer-phone.js';
import { dayOf, fromCity, partyWords, plural } from './offer-list.js';
import { perRoom, type RoomPart, roomsOf, roomsRecheck, sameRoomsOf } from './room-search.js';

/** The line of the note of a lead of Instagram without a phone, asked twice (stage 10, part 55). */
export const PHONE_REFUSED_NOTE = 'Телефон не дал.';
/**
 * A reply of the AI that asks the customer for the phone (stage 10, part 55), as PostgreSQL's `~*`
 * reads it: «номер телефона», «телефон номериңиз», «ваш WhatsApp», «phone number».
 */
export const PHONE_ASKED = 'телефон|whatsapp|ватсап|вотсап|phone';
/** The longest name a lead keeps (`leads_customer_name_check`). */
export const LEAD_NAME_MAX = 200;

/** What the AI asks for: a lead of the offer the conversation was shown under `offer` (`№3`). */
export interface AiLeadRequest {
  conversationId: string;
  offer: string;
  /** The list the number is of (stage 6, part 5d); null or none — the current one. */
  list?: number | null;
  /** As the customer gave it. */
  customerName: string;
  /**
   * The new price the customer agreed to, as `price_changed` wrote it (`1 100 USD`); null when the
   * customer agreed to none.
   */
  acceptedPrice: string | null;
  /**
   * The children's ages the AI took itself, the customer having named none exactly (stage 10,
   * part 22: «до 12 лет» — 11 each); null or none — named, or no children. The lead's note says so.
   */
  assumedChildrenAges?: readonly number[] | null;
  /**
   * The number the customer wrote in the dialogue (stage 10, part 26: Instagram), in the stored form
   * (normalizePhoneNumber); null or none — none. Taken only when the channel names no number.
   */
  phone?: string | null;
  /**
   * The required extras of the offer, of every room (stage 10, part 41): the note of the lead tells
   * the manager the price of the tour, the extras and the total; none — not known.
   */
  charges?: OfferCharges;
  /**
   * The final price of the variant (stage 10, part 41: the draft of the supplier, or the search and
   * the extras, and why): a line of the note; the draft's price is the total of the lead.
   */
  finalPrice?: FinalPrice;
  /**
   * The customer of Instagram gave no phone, asked twice (stage 10, part 55: the owner): the note
   * of the lead tells the manager «Телефон не дал».
   */
  phoneRefused?: boolean;
}

/**
 * What became of it (spec, section 7 «Заявка»): `created` — a lead now, after the recheck (`same`,
 * `changed` with the customer's consent, `unconfirmed`: the supplier did not answer); `exists` — a
 * lead of the conversation and the offer was made before, the same one (nothing is asked again);
 * `price_changed` — the supplier asks another price and the customer has not agreed to it: no
 * lead; `unavailable` — the offer is gone: no lead; `other_currency` — the supplier names the
 * new price in another currency: no lead, a manager tells the price; `unknown_offer` — the conversation was shown
 * no offer by that number.
 */
export type AiLeadOutcome =
  | {
      kind: 'created' | 'exists';
      leadId: string;
      status: LeadStatus;
      recheck: LeadRecheckStatus;
      /** The price of the lead: the recheck's, or the search's when the recheck found none. */
      price: number;
      currency: string;
      /** The same price in som for reference; null without a rate, or for a lead made before. */
      priceKgs: number | null;
      /** The price with the required extras (stage 10, part 41); none — none required or known. */
      total?: number;
    }
  | {
      kind: 'price_changed';
      price: number;
      currency: string;
      newPrice: number;
      newPriceKgs: number | null;
      /**
       * Rooms alike (stage 10, part 18): how many — the prices are of all of them, the customer is
       * told and agrees to the price of one (perRoom); none — the prices are the ones told.
       */
      rooms?: number;
    }
  | { kind: 'unavailable' }
  | { kind: 'other_currency' }
  | { kind: 'unknown_offer' };

/** Where AiLeads writes its lines (ids and codes only). PinoLogger fits it. */
export interface AiLeadsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/** What the lead stores of the recheck. */
interface Checked {
  recheck: LeadRecheckStatus;
  priceAtRecheck: number | null;
  priceKgs: number | null;
}

/**
 * The rooms of a lead of a variant of several rooms, for its manager (stage 10, part 13): the note
 * of the lead — the sum, then a line a room with its party, room, meal and price of the search.
 */
export function roomsNote(
  parts: readonly RoomPart[],
  price: number,
  currency: string,
  changed: boolean,
): string {
  const head = `Номера (${parts.length}), всего ${formatMoney(price, currency)}${changed ? ' (после перепроверки; цены номеров — при подборе)' : ''}:`;
  return [
    head,
    ...parts.map(
      (part, at) =>
        `${at + 1}) ${partyWords(part.adults, part.childrenAges)} — ${[part.room, part.meal].filter((one) => one !== '').join(', ')} — ${formatMoney(part.price, part.currency)}`,
    ),
  ]
    .join('\n')
    .slice(0, LEAD_NOTE_MAX);
}

/**
 * The line of the note of a lead whose children's ages the AI took itself (stage 10, part 22), for
 * its manager: «Возраст детей не уточнён, посчитано как 11 лет.», each age once.
 */
export function assumedAgesNote(ages: readonly number[]): string {
  const each = [...new Set(ages)];
  const last = each.at(-1)!;
  const said = each.length === 1 ? String(last) : `${each.slice(0, -1).join(', ')} и ${last}`;
  return `Возраст детей не уточнён, посчитано как ${said} ${plural(last, 'год', 'года', 'лет')}.`;
}

/**
 * What the AI asks for of an excursion tour of the agency (stage 10, part 97: create_excursion_lead):
 * a lead of the tour and the date the customer chose, of who travels. `phone` and `phoneRefused` —
 * as of AiLeadRequest.
 */
export interface AiExcursionLeadRequest {
  conversationId: string;
  tour: ExcursionTourData;
  date: ExcursionTourDate;
  customerName: string;
  adults: number;
  childrenAges: readonly number[];
  phone?: string | null;
  phoneRefused?: boolean;
}

/**
 * What became of it: `created`, or `exists` — the lead of the conversation, the tour and the date
 * was made before; `erased` — the customer's data were erased meanwhile: no lead.
 */
export type AiExcursionLeadOutcome =
  { kind: 'created' | 'exists'; leadId: string; status: LeadStatus } | { kind: 'erased' };

/** The longest hotel, place and tour of a lead (`leads_manual_check`). */
const LEAD_HOTEL_MAX = 200;
const LEAD_RESORT_MAX = 100;
const LEAD_TOUR_MAX = 500;

/** A text cut to `max` characters, «…» at the cut. */
const cut = (text: string, max: number): string =>
  [...text].length <= max ? text : `${[...text].slice(0, max - 1).join('')}…`;
/** A text of the manager as one line, with its full stop. */
const sentence = (text: string): string => {
  const line = text.replace(/\s+/gu, ' ').trim();
  return /[.!?…]$/u.test(line) ? line : `${line}.`;
};

/**
 * The fields of a lead of an excursion tour (stage 10, part 97), as a manager's lead has them — the
 * queue, the card of the deal and `deal.sweep` read them so: the «hotel» — the tour by its name,
 * the «place» — its route, the date and the nights, who travels; the «tour» — the price from a
 * person and the required fee on arrival; the note — the city, the country, the fees, the
 * receiving company and the managers' note (the customer never told the last two). The price of
 * the search is the price from: no supplier rechecks it, the manager confirms the sum.
 */
export function excursionLeadFields(
  request: Pick<
    AiExcursionLeadRequest,
    'tour' | 'date' | 'adults' | 'childrenAges' | 'phoneRefused'
  >,
) {
  const { tour, date } = request;
  const price = `Цена от ${formatMoney(date.price, date.currency)} на человека при двухместном размещении`;
  const fee = tour.arrivalFee?.replace(/\s+/gu, ' ').trim();
  const lines = [
    `Экскурсионный тур «${tour.name}» (${tour.country}): ${sentence(tour.route)}`,
    `Вылет ${fromCity(tour.departureCity)} ${dayOf(date.departsOn)}, ${tour.nights} ${plural(tour.nights, 'ночь', 'ночи', 'ночей')}; ${partyWords(request.adults, request.childrenAges)}.`,
    `${price}: точную сумму и места подтвердить у принимающей компании.`,
    fee ? `Обязательная доплата по прилёте: ${sentence(fee)}` : undefined,
    tour.singleFee ? `Доплата за одноместное размещение: ${sentence(tour.singleFee)}` : undefined,
    tour.partner ? `Принимающая компания: ${sentence(tour.partner)}` : undefined,
    tour.note ? `Примечание: ${tour.note.trim()}` : undefined,
    request.phoneRefused === true ? PHONE_REFUSED_NOTE : undefined,
  ].filter((line): line is string => line !== undefined);
  return {
    hotelName: cut(`Экскурсионный тур «${tour.name}»`, LEAD_HOTEL_MAX),
    resortName: cut(tour.route, LEAD_RESORT_MAX),
    checkIn: date.departsOn,
    nights: tour.nights,
    adults: request.adults,
    childrenAges: [...request.childrenAges],
    priceAtSearch: date.price,
    currency: date.currency,
    tour: cut(
      `Экскурсионный тур. ${price}${fee ? `; обязательная доплата по прилёте: ${fee}` : ''}`,
      LEAD_TOUR_MAX,
    ),
    note: lines.join('\n').slice(0, LEAD_NOTE_MAX),
  };
}

/** A price as the customer and the model may write it: no spaces, one case. */
const sameMoney = (a: string, b: string): boolean =>
  a.replace(/\s/g, '').toUpperCase() === b.replace(/\s/g, '').toUpperCase();

/**
 * The leads the AI makes (`create_lead`; spec, section 7 «Заявка»). Only of an offer the
 * conversation was shown, by its number there (ConversationOffers): the model never names an offer
 * by its id. The supplier is asked for the price again (OfferRecheck, never the cache), outside any
 * transaction; the lead and the first event of its history are written in one short transaction.
 * One lead per conversation and offer (`leads_conversation_id_offer_id_key`): a lead made before is
 * given back without asking the supplier, and two calls at once make one lead (`ON CONFLICT DO
 * NOTHING`, then the one that won is read) — the customer's «беру» said twice, a job repeated. The
 * phone is the channel's (the customer's WhatsApp number); without one (Instagram, a LID) — the
 * number the customer wrote, as the model passed it (stage 10, part 26): the lead keeps it, and the
 * customer too unless another customer has it already — no merge, an administrator merges (spec,
 * section 4). The model is never given a number of the channel. The log has ids and codes only: no
 * name, no phone.
 */
@Injectable()
export class AiLeads {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly shown: ConversationOffers,
    @Inject(OfferRecheck) private readonly offers: Pick<OfferRecheck, 'recheck'>,
    @InjectPinoLogger(AiLeads.name) private readonly logger: AiLeadsLogger,
  ) {}

  async create(request: AiLeadRequest): Promise<AiLeadOutcome> {
    const offer = await this.shown.find(
      request.conversationId,
      request.offer,
      request.list ?? null,
    );
    if (offer === undefined) return { kind: 'unknown_offer' };
    const before = await this.#existing(request.conversationId, offer.id);
    if (before !== undefined) return before;

    // A variant of several rooms (stage 10, part 13): each room's offer is rechecked.
    const parts = roomsOf(offer.raw);
    const answer =
      parts === undefined
        ? await this.offers.recheck(offer.id)
        : await this.#recheckRooms(offer, parts);
    const checked = answer === undefined ? undefined : this.#checked(offer, answer, request);
    if (checked === undefined || checked === 'unavailable') {
      this.logger.info(
        { conversationId: request.conversationId, offerId: offer.id, recheck: 'unavailable' },
        'lead not made: the offer is gone',
      );
      return { kind: 'unavailable' };
    }
    if (checked === 'other_currency') {
      this.logger.info(
        { conversationId: request.conversationId, offerId: offer.id, recheck: 'changed' },
        'lead not made: the price came in another currency',
      );
      return { kind: 'other_currency' };
    }
    if ('newPrice' in checked) return checked;
    try {
      const rooms =
        parts === undefined
          ? undefined
          : roomsNote(
              parts,
              checked.priceAtRecheck ?? offer.price,
              offer.currency,
              checked.recheck === 'changed',
            );
      // The ages the AI took itself first (stage 10, part 22): the rooms' lines may be long.
      const assumed = request.assumedChildrenAges ?? [];
      // The price of the tour, the required extras and the total, apart (stage 10, part 41).
      const tourPrice = checked.priceAtRecheck ?? offer.price;
      const charged =
        request.charges === undefined
          ? undefined
          : chargesNote(request.charges, tourPrice, offer.currency);
      const lines = [
        // Stage 10, part 55: asked twice in Instagram, no number.
        request.phoneRefused === true ? PHONE_REFUSED_NOTE : undefined,
        assumed.length === 0 ? undefined : assumedAgesNote(assumed),
        rooms,
        charged,
        request.finalPrice === undefined ? undefined : finalPriceNote(request.finalPrice),
      ].filter((line): line is string => line !== undefined);
      const note = lines.length === 0 ? undefined : lines.join('\n').slice(0, LEAD_NOTE_MAX);
      const stored = await this.#store(request, offer, checked, note);
      const extra = requiredSum(request.charges);
      // The draft of the supplier, when it priced every room, is the total (stage 10, part 41).
      const drafted = request.finalPrice?.source === 'calc' ? request.finalPrice.total : undefined;
      const outcome =
        stored.kind === 'created' && (drafted !== undefined || extra > 0)
          ? { ...stored, total: drafted ?? toCents(stored.price + extra) }
          : stored;
      if (outcome.kind === 'created') {
        this.logger.info(
          {
            conversationId: request.conversationId,
            leadId: outcome.leadId,
            offerId: offer.id,
            recheck: outcome.recheck,
          },
          'lead created',
        );
      }
      return outcome;
    } catch (error) {
      // The offer went with its search (the cleanup of 30 days) since it was found: it is gone.
      if (findPgError(error)?.code !== PgErrorCode.foreignKeyViolation) throw error;
      return { kind: 'unavailable' };
    }
  }

  /**
   * A lead of an excursion tour of the agency (stage 10, part 97): no offer, no supplier asked —
   * its tour and date in the fields of the lead (excursionLeadFields), the source `excursion`, the
   * price «from» unconfirmed. In one short transaction holding the customer's row, as a lead of an
   * offer (#store): an erased customer gets none; the phone — the channel's, else the number the
   * customer wrote (#phoneOf). One per conversation, tour and date (`leads_excursion_key`): a lead
   * made before is given back, two calls at once make one. The log has ids only.
   */
  async createExcursion(request: AiExcursionLeadRequest): Promise<AiExcursionLeadOutcome> {
    const fields = excursionLeadFields(request);
    const outcome = await withTransaction(
      this.pool,
      async (tx): Promise<AiExcursionLeadOutcome> => {
        const [conversation] = await tx
          .select({
            customerId: conversations.customerId,
            channel: conversations.channel,
            phone: customers.phone,
            erasedAt: customers.erasedAt,
          })
          .from(conversations)
          .innerJoin(customers, eq(customers.id, conversations.customerId))
          .where(eq(conversations.id, request.conversationId))
          .for(request.phone == null ? 'share' : 'no key update', { of: customers });
        if (conversation === undefined) throw new Error('the conversation of a lead is gone');
        if (conversation.erasedAt !== null) return { kind: 'erased' };
        const channelPhone = await channelPhoneOf(
          tx,
          conversation.customerId,
          conversation.channel,
        );
        const phone = await this.#phoneOf(tx, conversation, channelPhone, request.phone);
        const [lead] = await tx
          .insert(leads)
          .values({
            conversationId: request.conversationId,
            customerId: conversation.customerId,
            source: 'excursion',
            recheckStatus: 'unconfirmed',
            customerName: request.customerName.trim().slice(0, LEAD_NAME_MAX),
            phone,
            ...fields,
          })
          .onConflictDoNothing({
            target: [leads.conversationId, leads.hotelName, leads.checkIn],
            where: sql`"source" = 'excursion'`,
          })
          .returning({ id: leads.id, status: leads.status });
        if (lead === undefined) {
          const [before] = await tx
            .select({ id: leads.id, status: leads.status })
            .from(leads)
            .where(
              and(
                eq(leads.conversationId, request.conversationId),
                eq(leads.source, 'excursion'),
                eq(leads.hotelName, fields.hotelName),
                eq(leads.checkIn, fields.checkIn),
              ),
            );
          return { kind: 'exists', leadId: before!.id, status: before!.status };
        }
        await tx.insert(leadEvents).values({ leadId: lead.id, toStatus: lead.status });
        return { kind: 'created', leadId: lead.id, status: lead.status };
      },
    );
    if (outcome.kind === 'created') {
      this.logger.info(
        { conversationId: request.conversationId, leadId: outcome.leadId, tourId: request.tour.id },
        'excursion lead created',
      );
    }
    return outcome;
  }

  /** Each room's offer of a variant of several rooms rechecked once, as one answer (roomsRecheck). */
  async #recheckRooms(
    offer: ShownOffer,
    parts: readonly RoomPart[],
  ): Promise<RecheckResponse | undefined> {
    const ids = [...new Set(parts.map((part) => part.offerId))];
    const answers = await Promise.all(ids.map((id) => this.offers.recheck(id)));
    return roomsRecheck(
      offer.id,
      parts,
      new Map(ids.map((id, at) => [id, answers[at]])),
      offer.price,
      offer.currency,
    );
  }

  /** What the lead keeps of the recheck; `unavailable`, or the new price the customer must agree to. */
  #checked(
    offer: ShownOffer,
    answer: RecheckResponse,
    request: AiLeadRequest,
  ):
    Checked | 'unavailable' | 'other_currency' | Extract<AiLeadOutcome, { kind: 'price_changed' }> {
    switch (answer.status) {
      case 'unavailable':
        return 'unavailable';
      case 'same':
        return {
          recheck: 'same',
          priceAtRecheck: answer.newPrice ?? offer.price,
          priceKgs: answer.newPriceKgs ?? offer.priceKgs,
        };
      case 'unconfirmed':
        return { recheck: 'unconfirmed', priceAtRecheck: null, priceKgs: offer.priceKgs };
      case 'changed': {
        if (answer.newPrice === null) {
          return { recheck: 'unconfirmed', priceAtRecheck: null, priceKgs: offer.priceKgs };
        }
        // Another currency: the customer cannot agree to it here — a manager tells the price.
        if (answer.newCurrency !== offer.currency) return 'other_currency';
        // Rooms alike (stage 10, part 18): the customer is told the new price of a room.
        const same = sameRoomsOf(offer.raw);
        const told = same === undefined ? answer.newPrice : perRoom(answer.newPrice, same.count);
        // The sum of all the rooms agrees as well: it is the price of a room times their number.
        const agreed =
          request.acceptedPrice !== null &&
          (sameMoney(request.acceptedPrice, formatMoney(told, offer.currency)) ||
            (same !== undefined &&
              sameMoney(request.acceptedPrice, formatMoney(answer.newPrice, offer.currency))));
        if (agreed) {
          return {
            recheck: 'changed',
            priceAtRecheck: answer.newPrice,
            priceKgs: answer.newPriceKgs,
          };
        }
        return {
          kind: 'price_changed',
          price: offer.price,
          currency: offer.currency,
          newPrice: answer.newPrice,
          newPriceKgs: answer.newPriceKgs,
          ...(same === undefined ? {} : { rooms: same.count }),
        };
      }
    }
  }

  /** The lead of the conversation and the offer made before; undefined when there is none. */
  async #existing(
    conversationId: string,
    offerId: string,
    executor: Db | Tx = this.db,
  ): Promise<AiLeadOutcome | undefined> {
    const [lead] = await executor
      .select({
        id: leads.id,
        status: leads.status,
        recheck: leads.recheckStatus,
        priceAtSearch: leads.priceAtSearch,
        priceAtRecheck: leads.priceAtRecheck,
        currency: leads.currency,
      })
      .from(leads)
      .where(and(eq(leads.conversationId, conversationId), eq(leads.offerId, offerId)));
    if (lead === undefined) return undefined;
    return {
      kind: 'exists',
      leadId: lead.id,
      status: lead.status,
      recheck: lead.recheck,
      price: lead.priceAtRecheck ?? lead.priceAtSearch,
      currency: lead.currency,
      priceKgs: null,
    };
  }

  /**
   * The lead and its first event, in one transaction; the one made meanwhile, if another won.
   * `note` — the rooms of a variant of several rooms (stage 10, part 13); none — no note.
   */
  async #store(
    request: AiLeadRequest,
    offer: ShownOffer,
    checked: Checked,
    note: string | undefined,
  ): Promise<AiLeadOutcome> {
    return withTransaction(this.pool, async (tx) => {
      const [conversation] = await tx
        .select({
          customerId: conversations.customerId,
          channel: conversations.channel,
          phone: customers.phone,
          erasedAt: customers.erasedAt,
        })
        .from(conversations)
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .where(eq(conversations.id, request.conversationId))
        // A number to write to the customer (stage 10, part 26): the row is written, so locked so.
        .for(request.phone == null ? 'share' : 'no key update', { of: customers });
      if (conversation === undefined) throw new Error('the conversation of a shown offer is gone');
      // An administrator erased the customer's data while the offer was rechecked (stage 6,
      // part 4; the erasure holds the customer's row `FOR UPDATE`, so this waited for it): no
      // lead keeps a name of theirs again.
      if (conversation.erasedAt !== null) return { kind: 'unavailable' };
      const channelPhone = await channelPhoneOf(tx, conversation.customerId, conversation.channel);
      const phone = await this.#phoneOf(tx, conversation, channelPhone, request.phone);
      const [lead] = await tx
        .insert(leads)
        .values({
          conversationId: request.conversationId,
          customerId: conversation.customerId,
          offerId: offer.id,
          source: 'ai',
          priceAtSearch: offer.price,
          priceAtRecheck: checked.priceAtRecheck,
          recheckStatus: checked.recheck,
          currency: offer.currency,
          customerName: request.customerName.trim().slice(0, LEAD_NAME_MAX),
          phone,
          ...(note === undefined ? {} : { note }),
        })
        .onConflictDoNothing({ target: [leads.conversationId, leads.offerId] })
        .returning({ id: leads.id, status: leads.status });
      if (lead === undefined) {
        return (await this.#existing(request.conversationId, offer.id, tx))!;
      }
      await tx.insert(leadEvents).values({ leadId: lead.id, toStatus: lead.status });
      return {
        kind: 'created',
        leadId: lead.id,
        status: lead.status,
        recheck: checked.recheck,
        price: checked.priceAtRecheck ?? offer.price,
        currency: offer.currency,
        priceKgs: checked.priceKgs,
      };
    });
  }

  /**
   * The phone of the lead: the channel's; without one — the number the customer wrote (stage 10,
   * part 26), kept by the customer too unless another customer has it already (their number, or a
   * WhatsApp number of theirs): then the lead alone keeps it, and an administrator merges the two if
   * they are one person (spec, section 4: never merged by the code). A number the customer has is
   * never replaced.
   */
  async #phoneOf(
    tx: Tx,
    conversation: { customerId: string; phone: string | null },
    channel: string | null,
    written: string | null | undefined,
  ): Promise<string | null> {
    const known = channel ?? conversation.phone;
    if (known !== null || written == null) return known;
    await keepWrittenPhone(tx, conversation.customerId, written);
    return written;
  }

  /**
   * The number the customer wrote at a handoff to a manager without a lead (stage 10, part 28; the
   * owner, 2026-11-24), kept as the number of a lead is (#phoneOf): written to the customer who has
   * no number unless another customer has it; the number of the channel, or one kept before, is
   * never replaced. One short transaction holding the customer's row (the erasure holds it
   * `FOR UPDATE`: an erased customer gets no number). `phone` — the stored form. No log: the number
   * goes nowhere else.
   */
  async keepPhone(conversationId: string, phone: string): Promise<WrittenPhoneOutcome> {
    return withTransaction(this.pool, async (tx) => {
      const [conversation] = await tx
        .select({
          customerId: conversations.customerId,
          channel: conversations.channel,
          phone: customers.phone,
          erasedAt: customers.erasedAt,
        })
        .from(conversations)
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .where(eq(conversations.id, conversationId))
        .for('no key update', { of: customers });
      if (conversation === undefined || conversation.erasedAt !== null) return 'erased';
      const known =
        (await channelPhoneOf(tx, conversation.customerId, conversation.channel)) ??
        conversation.phone;
      if (known !== null) return known === phone ? 'kept' : 'other';
      return keepWrittenPhone(tx, conversation.customerId, phone);
    });
  }

  /**
   * The follow-up the AI sets (stage 10, part 107): «подумаю», «напишу через три дня» — a day of the
   * calendar on which a manager writes to the customer. The AI never writes first.
   */
  async followUp(conversationId: string, input: BotFollowUp): Promise<void> {
    await setBotFollowUp(this.db, conversationId, input);
  }

  /**
   * The note the AI leaves the manager without a handoff (stage 10, part 37a): a note of the system
   * in the conversation (`received`, never sent, not read by the AI), as a note of a change of the
   * mode is (addModeNote); the same words a second time — nothing. The mode is not touched: the AI
   * goes on. No log: the note has the customer's question.
   */
  async noteForManager(conversationId: string, note: string): Promise<void> {
    await this.noteForManagerText(conversationId, aiNoteText(note));
  }

  /** A note of the system for the manager, in these words; the same words a second time — nothing. */
  private async noteForManagerText(conversationId: string, text: string): Promise<void> {
    const [before] = await this.db
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.author, 'system'),
          eq(messages.text, text),
        ),
      )
      .limit(1);
    if (before !== undefined) return;
    await this.insertNote(conversationId, text);
  }

  /** A note of the system for the manager in the conversation, as it is. */
  private async insertNote(conversationId: string, text: string): Promise<void> {
    await this.db.insert(messages).values({
      conversationId,
      channel: sql`(select ${conversations.channel} from ${conversations} where ${conversations.id} = ${conversationId})`,
      direction: 'out',
      author: 'system',
      type: 'text',
      text,
      status: 'received',
      occurredAt: sql`now()`,
    });
  }

  /**
   * A question of the customer nothing in the sources answers (stage 10, part 90 — the owner,
   * 2026-12-10: «Фактически вопросы клиента повисли»): the questions open before it (OPEN_QUESTION:
   * since a manager last answered or the mode changed), then its note of the system — the panel
   * shows it, the queue «Сегодня» shows the conversation as a customer who waits (AiQuestionSource).
   * The same words open already — no second note, and it is no earlier question than itself;
   * asked again after a manager answered — a new note. No log: the note has the customer's question.
   */
  async questionForManager(conversationId: string, question: string): Promise<{ before: number }> {
    const text = aiQuestionText(question);
    const result = await this.db.execute<{ open: number; same: number }>(
      sql`select ${openQuestionsOf(conversationId)} as open, ${openQuestionsOf(conversationId, text)} as same`,
    );
    const open = Number(result.rows[0]?.open ?? 0);
    const same = Number(result.rows[0]?.same ?? 0);
    // The same question open already: no second note, and it is no earlier question than itself;
    // asked again after a manager answered — a new note (the queue shows it again).
    if (same === 0) await this.insertNote(conversationId, text);
    return { before: open - same };
  }

  /**
   * The phone of the conversation's customer for a lead of Instagram (stage 10, part 55; the owner,
   * 2026-12-07: «телефон в инстаграм спрашивать всегда»): `known` — the customer, the channel or a
   * lead of the conversation has a number (as «Сведения хода» say); `asks` — how many replies of
   * the AI in the conversation asked for it (PHONE_ASKED), gone or going, the lists not counted.
   */
  async phoneAsks(conversationId: string): Promise<{ known: boolean; asks: number }> {
    const result = await this.db.execute<{ known: boolean; asks: number }>(sql`
      SELECT (cu.phone IS NOT NULL
          OR EXISTS (SELECT 1 FROM customer_identities ci WHERE ci.customer_id = c.customer_id
            AND ci.channel = c.channel AND ci.kind = 'phone')
          OR EXISTS (SELECT 1 FROM leads l WHERE l.conversation_id = c.id AND l.phone IS NOT NULL)) AS known,
        (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.author = 'ai'
          AND m.direction = 'out' AND m.type = 'text' AND m.part_of IS NULL
          AND m.status IN ('queued', 'sent', 'delivered', 'read')
          AND m.text ~* ${PHONE_ASKED}) AS asks
      FROM conversations c JOIN customers cu ON cu.id = c.customer_id
      WHERE c.id = ${conversationId}`);
    const [row] = result.rows;
    return { known: row?.known ?? false, asks: row?.asks ?? 0 };
  }
}
