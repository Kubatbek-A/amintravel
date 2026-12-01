import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * What the requests to the suppliers of one piece of work did (stage 10, part 40: the search tells
 * in `search done` how many of its requests SamoTransport sent once more): counted by the transport
 * for whatever work runs them, without passing anything down the adapters.
 */
export interface RequestTally {
  /** Requests sent once more beside one that got no answer in time (SamoTransport's hedge). */
  hedges: number;
  /** Of them, those whose answer was taken. */
  hedgesAnswered: number;
  /**
   * Attempts cut because their answer stopped after its headers, and sent again (stage 10, part
   * 44: SamoTransport) — not repeats of a request without an answer (`hedges`).
   */
  stalls: number;
  /** Attempts sent over a new connection, and over one kept from an earlier request (part 44). */
  newConnections: number;
  reusedConnections: number;
}

const tallies = new AsyncLocalStorage<RequestTally>();

/** Runs `work` with `tally` counting the requests it makes, however deep they are made. */
export function tallyRequests<T>(tally: RequestTally, work: () => Promise<T>): Promise<T> {
  return tallies.run(tally, work);
}

/** An attempt was cut because its answer stopped after its headers. Outside a tally — nothing. */
export function countStall(): void {
  const tally = tallies.getStore();
  if (tally !== undefined) tally.stalls += 1;
}

/** An attempt went over a new connection, or a kept one (`reused`). Outside a tally — nothing. */
export function countConnection(reused: boolean): void {
  const tally = tallies.getStore();
  if (tally === undefined) return;
  if (reused) tally.reusedConnections += 1;
  else tally.newConnections += 1;
}

/** Runs `work` outside any tally: what it sends is not a request of the work that started it. */
export function withoutTally<T>(work: () => T): T {
  return tallies.exit(work);
}

/** A request was sent once more; `answered` — its answer was taken. Outside a tally — nothing. */
export function countHedge(answered: boolean): void {
  const tally = tallies.getStore();
  if (tally === undefined) return;
  if (answered) tally.hedgesAnswered += 1;
  else tally.hedges += 1;
}
