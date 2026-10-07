/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: part 1 has
 * `listDepartures`, part 2 adds the rest of `reference` and `hotels`, part 4 `search` and
 * `recheck`. `booking` is optional and no adapter of v1 has it: its methods, when they come, are
 * optional members (`createBooking?`), present only on an adapter that declares `booking`.
 */
export const SUPPLIER_CAPABILITIES = [
  'reference',
  'hotels',
  'search',
  'recheck',
  'booking',
] as const;
export type SupplierCapability = (typeof SUPPLIER_CAPABILITIES)[number];

export interface SupplierCallOptions {
  /** Cancels the call: the method rejects with the signal's reason. */
  signal?: AbortSignal;
}

/** A city tours depart from, as the supplier names and numbers it. */
export interface SupplierDeparture {
  /** The supplier's id, as text (SAMO: `TOWNFROMINC`). */
  externalId: string;
  /** The name to show: Russian where the supplier has it. */
  name: string;
  /** The Latin name, when the supplier sends one besides the Russian. */
  latinName?: string;
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * Later parts add methods here, one group per capability; the shape stays.
 */
export interface TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability>;

  /** `reference`: the cities tours depart from. */
  listDepartures(options?: SupplierCallOptions): Promise<SupplierDeparture[]>;
}
