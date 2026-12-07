import type { RecheckResponse } from '@amin/contracts';
import { createContext, useContext } from 'react';

/** Where the window of a tour asks of its variant: an offer of a search, or a saved tour. */
export type OfferBase = 'offers' | 'favourites/tours';

/**
 * What the window of a tour is opened on (stage 10, part 63): a variant of a search (`/offers/:id/…`
 * by the id of the offer), or a saved tour (`/favourites/tours/:id/…` by the id of the saved tour —
 * the server reads its live offer, or its snapshot when its search is gone). `onRecheck` — told of
 * every recheck of the window (the saved tour shows «тура больше нет» and «Искать похожие»).
 */
export interface OfferSource {
  base: OfferBase;
  /** The id of the saved tour; null — the offer's own. */
  id: string | null;
  onRecheck?: (result: RecheckResponse) => void;
}

export const OfferSourceContext = createContext<OfferSource>({ base: 'offers', id: null });

/** What the window of a tour is opened on. */
export function useOfferSource(): OfferSource {
  return useContext(OfferSourceContext);
}

/** The base and the id the requests of the variant `offerId` go by. */
export function useOfferRef(offerId: string): { base: OfferBase; id: string } {
  const source = useOfferSource();
  return { base: source.base, id: source.id ?? offerId };
}
