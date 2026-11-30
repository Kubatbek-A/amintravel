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
}

const tallies = new AsyncLocalStorage<RequestTally>();

/** Runs `work` with `tally` counting the requests it makes, however deep they are made. */
export function tallyRequests<T>(tally: RequestTally, work: () => Promise<T>): Promise<T> {
  return tallies.run(tally, work);
}

/** A request was sent once more; `answered` — its answer was taken. Outside a tally — nothing. */
export function countHedge(answered: boolean): void {
  const tally = tallies.getStore();
  if (tally === undefined) return;
  if (answered) tally.hedgesAnswered += 1;
  else tally.hedges += 1;
}
