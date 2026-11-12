import { randomUUID } from 'node:crypto';
import type { TestChatRequest, TestChatShown } from '@amin/contracts';
import { eq, getTableColumns, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { offers, suppliers } from '../../db/schema.js';
import type { StopList } from '../../destinations/stopped-destinations.js';
import type { StoredOffer } from '../../search/search-store.js';
import {
  type AiContext,
  assembleContext,
  type HistoryMessage,
  SHOWN_OFFERS_IN_CONTEXT,
} from '../ai-context.js';
import type { AiLeadOutcome, AiLeadRequest } from '../ai-leads.js';
import {
  currentPlaced,
  findPlaced,
  latestPlaced,
  offerLabel,
  placeOffers,
  type ShownOffer,
} from '../conversation-offers.js';
import type { ActivePrompts } from '../prompts-store.js';

/*
 * The world of a turn of the test chat (stage 6, part 5b), after the world of `ai-eval`
 * (eval-world.ts): the conversation — the history the administrator sent — and the offers it was
 * shown, in memory; the offers themselves are the real rows of `offers` (the search is the real
 * one), a lead is only «made». The turn and its tools are the worker's own (AiTurn, AiTools),
 * given this instead of the conversation's tables: nothing of a customer is read or written.
 */

/** A lead the test «made»: what the report says of it. */
export interface SimulatedLead {
  /** The number of the offer in the test (`№2`). */
  offer: string;
  customerName: string;
}

export interface TestChatWorldOptions {
  /** The active prompts: the same the AI answers customers with. */
  prompts: { active(): Promise<ActivePrompts> };
  /** The page of the privacy policy the turn's message names (stage 6, part 5d); null — none. */
  privacyUrl: string | null;
  now: () => Date;
  /** The directions not sold now (the setting, as in a real turn: stage 6, part 5l). */
  stoppedDestinations?: StopList;
}

/**
 * An offer of the test under its number; its place in its list is computed (placeOffers). Shown in
 * this turn — the order of the showings (stage 6, part 5g: the list shown last is the current one).
 */
type Numbered = StoredOffer & { number: number; shownAt?: Date };

/** The offers by their ids, with their suppliers' codes; those gone (30 days) are left out. */
async function readOffers(db: Db, ids: readonly string[]): Promise<StoredOffer[]> {
  if (ids.length === 0) return [];
  return db
    .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
    .from(offers)
    .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
    .where(inArray(offers.id, [...ids]));
}

/**
 * The services a turn and its tools use, over the test: AiContextBuilder (`build`),
 * ConversationOffers (`number`, `find`) and AiLeads (`create`). The "conversation" is the turn's
 * id. The history comes from the request, a message a second apart, a voice message with its
 * transcript ready; the greeting goes while the history has no reply of the AI; the phone is
 * "known" (the AI never asks a customer of WhatsApp for it). The offers keep the numbers of the
 * test and stand in lists by their searches, as a customer's do (stage 6, part 5d: the list of the
 * highest numbers is the current one — the test has no time of a showing). `create` makes no lead:
 * `created` at the price of the search, the recheck of the supplier is not made (`same`); the same
 * offer asked again in the turn — `exists`.
 */
export class TestChatWorld {
  readonly #history: HistoryMessage[];
  readonly #shown = new Map<number, Numbered>();
  readonly #leads = new Map<string, SimulatedLead & { offerId: string }>();
  /** The showings of this turn: the latest marks its offers' list the current one. */
  #showings = 0;

  private constructor(
    private readonly db: Db,
    readonly turnId: string,
    request: TestChatRequest,
    shown: readonly Numbered[],
    private readonly options: TestChatWorldOptions,
  ) {
    for (const offer of [...shown].sort((a, b) => a.number - b.number)) {
      this.#shown.set(offer.number, offer);
    }
    const start = options.now().getTime() - request.messages.length * 1_000;
    this.#history = request.messages.map((message, index): HistoryMessage => {
      const voice = message.author === 'customer' && message.voice;
      return {
        id: randomUUID(),
        author: message.author,
        type: voice ? 'audio' : 'text',
        text: voice ? null : message.text,
        occurredAt: new Date(start + index * 1_000),
        editedAt: null,
        ...(voice
          ? { voice: { file: 'stored', extract: 'done', text: message.text, error: null } }
          : {}),
      };
    });
  }

  /** The world of the turn `turnId` over `request`: its offers shown are read from the table. */
  static async load(
    db: Db,
    turnId: string,
    request: TestChatRequest,
    options: TestChatWorldOptions,
  ): Promise<TestChatWorld> {
    const rows = await readOffers(
      db,
      request.shown.map((shown) => shown.offerId),
    );
    const byId = new Map(rows.map((row) => [row.id, row]));
    const shown = request.shown.flatMap((item): Numbered[] => {
      const offer = byId.get(item.offerId);
      return offer === undefined ? [] : [{ ...offer, number: item.number }];
    });
    return new TestChatWorld(db, turnId, request, shown, options);
  }

  /** The context of the turn (AiContextBuilder.build); undefined for another "conversation". */
  async build(
    conversationId: string,
    options: { historyMessages: number; now?: Date },
  ): Promise<AiContext | undefined> {
    if (conversationId !== this.turnId) return undefined;
    const prompts = await this.options.prompts.active();
    return assembleContext({
      conversationId,
      customerId: this.turnId,
      channel: 'whatsapp',
      phoneKnown: true,
      language: null,
      consentAt: null,
      aiReplied: this.#history.some((message) => message.author === 'ai'),
      history: this.#history.slice(-options.historyMessages).reverse(),
      prompts,
      offers: latestPlaced(this.#placed(), SHOWN_OFFERS_IN_CONTEXT),
      privacyUrl: this.options.privacyUrl,
      stoppedDestinations: this.options.stoppedDestinations ?? null,
      now: options.now ?? this.options.now(),
    });
  }

  /** The numbers of `offerIds` in the test, giving the next ones to those shown for the first time. */
  async number(_conversationId: string, offerIds: readonly string[]): Promise<Map<string, number>> {
    const numbers = new Map<string, number>();
    for (const [number, offer] of this.#shown) numbers.set(offer.id, number);
    const shownAt = new Date((this.#showings += 1));
    const fresh = [...new Set(offerIds)].filter((id) => !numbers.has(id));
    const rows = await readOffers(this.db, fresh);
    const byId = new Map(rows.map((row) => [row.id, row]));
    let next = Math.max(0, ...this.#shown.keys()) + 1;
    for (const id of fresh) {
      const offer = byId.get(id);
      if (offer === undefined) continue;
      this.#shown.set(next, { ...offer, number: next });
      numbers.set(id, next);
      next += 1;
    }
    for (const id of offerIds) {
      const number = numbers.get(id);
      const offer = number === undefined ? undefined : this.#shown.get(number);
      if (number !== undefined && offer !== undefined) {
        this.#shown.set(number, { ...offer, shownAt });
      }
    }
    return numbers;
  }

  /** The current list of the test (ConversationOffers.current). */
  current(): Promise<ShownOffer[]> {
    return Promise.resolve(currentPlaced(this.#placed()));
  }

  /** The offer of the test under `label` (in `list`, or the current one); undefined for one never shown. */
  find(
    _conversationId: string,
    label: string,
    list: number | null = null,
  ): Promise<ShownOffer | undefined> {
    return Promise.resolve(findPlaced(this.#placed(), label, list));
  }

  /** A lead «made» on an offer of the test (AiLeads.create): nothing is written anywhere. */
  create(request: AiLeadRequest): Promise<AiLeadOutcome> {
    const offer = findPlaced(this.#placed(), request.offer, request.list ?? null);
    if (offer === undefined) return Promise.resolve({ kind: 'unknown_offer' });
    const made = {
      status: 'new' as const,
      recheck: 'same' as const,
      price: offer.price,
      currency: offer.currency,
      priceKgs: offer.priceKgs,
    };
    for (const [leadId, lead] of this.#leads) {
      if (lead.offerId === offer.id) return Promise.resolve({ kind: 'exists', leadId, ...made });
    }
    const leadId = randomUUID();
    this.#leads.set(leadId, {
      offerId: offer.id,
      offer: offerLabel(offer.index),
      customerName: request.customerName,
    });
    return Promise.resolve({ kind: 'created', leadId, ...made });
  }

  /** The lead the test «made» under `leadId`; undefined for another. */
  leadOf(leadId: string): SimulatedLead | undefined {
    const lead = this.#leads.get(leadId);
    return lead === undefined ? undefined : { offer: lead.offer, customerName: lead.customerName };
  }

  /** The offers shown so far, under their numbers: what the panel sends back with the next turn. */
  shownState(): TestChatShown[] {
    return [...this.#shown.values()].map((offer) => ({ number: offer.number, offerId: offer.id }));
  }

  /** The offers shown, placed in their lists by their searches. */
  #placed(): ShownOffer[] {
    return placeOffers([...this.#shown.values()]);
  }
}
