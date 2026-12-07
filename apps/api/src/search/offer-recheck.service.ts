import type { RecheckResponse, RecheckStatus, SupplierErrorKind } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { kgsPriceOf, kgsRateOf, toCents } from './search-results.js';
import { SearchStore, type StoredOffer } from './search-store.js';

/** Where OfferRecheck writes its lines. PinoLogger fits it. */
export interface RecheckLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/**
 * The recheck of an offer's price (spec, sections 5 and 11): its supplier is asked for it again,
 * never the cache. Nothing is written: the offer stays the snapshot of what was shown, and what the
 * recheck found goes back to the caller (a lead keeps it from stage 4). A supplier that is
 * switched off, not configured or failing gives `unconfirmed`: nothing is known.
 */
@Injectable()
export class OfferRecheck {
  constructor(
    private readonly store: SearchStore,
    private readonly suppliers: SuppliersService,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(OfferRecheck.name) private readonly logger: RecheckLogger,
  ) {}

  /** What the supplier says of the offer now; undefined when there is no such offer. */
  async recheck(offerId: string): Promise<RecheckResponse | undefined> {
    const offer = await this.store.findOffer(offerId);
    if (!offer) return undefined;
    return this.recheckOffer(offer);
  }

  /**
   * What the supplier says of a stored offer now — one of a search, or the snapshot of a saved tour
   * whose search is gone (stage 10, part 63).
   */
  async recheckOffer(offer: StoredOffer): Promise<RecheckResponse> {
    const supplier = await this.suppliers.findById(offer.supplierId);
    const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
    if (!adapter?.capabilities.has('recheck')) {
      return this.#answer(offer, 'unconfirmed', undefined, null);
    }
    try {
      const result = await adapter.recheckOffer({
        externalId: offer.externalOfferId,
        price: offer.price,
        currency: offer.currency,
        request: offer.request,
      });
      return await this.#answer(
        offer,
        result.status,
        result.status === 'unavailable' ? undefined : result.offer,
        null,
      );
    } catch (error) {
      // Only a supplier's failure is "not confirmed"; anything else is ours and fails the request.
      if (!(error instanceof SupplierError)) throw error;
      return this.#answer(offer, 'unconfirmed', undefined, error.code);
    }
  }

  async #answer(
    offer: StoredOffer,
    status: RecheckStatus,
    now: SupplierOffer | undefined,
    error: SupplierErrorKind | null,
  ): Promise<RecheckResponse> {
    const newPrice = now === undefined ? null : toCents(now.price);
    const rate =
      now === undefined
        ? undefined
        : kgsRateOf(now.currency, await this.settings.get('business.kgsRates'));
    this.logger.info(
      { offerId: offer.id, supplier: offer.supplierCode, status, error },
      'offer rechecked',
    );
    return {
      offerId: offer.id,
      status,
      price: offer.price,
      currency: offer.currency,
      newPrice,
      newCurrency: now?.currency ?? null,
      newPriceKgs: newPrice === null || rate === undefined ? null : kgsPriceOf(newPrice, rate),
      kgsRate: newPrice === null ? null : (rate ?? null),
      error,
      checkedAt: new Date().toISOString(),
    };
  }
}
