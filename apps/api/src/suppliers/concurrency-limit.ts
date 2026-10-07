interface Waiter {
  start: () => void;
}

/**
 * At most `max` pieces of work at a time; the rest wait in arrival order. A waiter whose signal
 * aborts leaves the queue at once and rejects with the signal's reason, so a caller that gave up
 * (or ran out of time) never takes a slot later. Counted per process (stage 2 plan, section 7).
 *
 * The limit can change while work runs (`setMax`: a setting an administrator changed): work
 * already running finishes, and waiting callers keep their place and start as soon as fewer than
 * the new limit run.
 */
export class ConcurrencyLimit {
  #max: number;
  #active = 0;
  readonly #queue: Waiter[] = [];

  constructor(max: number) {
    this.#max = checkedMax(max);
  }

  /** Pieces of work allowed at a time. */
  get max(): number {
    return this.#max;
  }

  /** Pieces of work running now; above `max` for a while after the limit was lowered. */
  get active(): number {
    return this.#active;
  }

  /** Callers waiting for a slot. */
  get waiting(): number {
    return this.#queue.length;
  }

  /**
   * Changes the limit from now on. A higher one starts waiting callers at once, in arrival order;
   * a lower one stops nothing that runs, only what would start.
   */
  setMax(max: number): void {
    this.#max = checkedMax(max);
    this.#startWaiting();
  }

  async run<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await this.#acquire(signal);
    try {
      return await work();
    } finally {
      this.#release();
    }
  }

  #acquire(signal: AbortSignal | undefined): Promise<void> {
    signal?.throwIfAborted();
    // Nobody waits while a slot is free (#startWaiting), so a free slot is this caller's.
    if (this.#active < this.#max) {
      this.#active += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const onAbort = (): void => {
        const index = this.#queue.indexOf(waiter);
        if (index !== -1) this.#queue.splice(index, 1);
        reject(signal!.reason as Error);
      };
      const waiter: Waiter = {
        start: () => {
          signal?.removeEventListener('abort', onAbort);
          this.#active += 1;
          resolve();
        },
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.#queue.push(waiter);
    });
  }

  #release(): void {
    this.#active -= 1;
    this.#startWaiting();
  }

  /** Starts waiting callers, first come first, while there are free slots. */
  #startWaiting(): void {
    while (this.#active < this.#max) {
      const next = this.#queue.shift();
      if (next === undefined) return;
      next.start();
    }
  }
}

function checkedMax(max: number): number {
  if (!Number.isSafeInteger(max) || max < 1) {
    throw new RangeError('the concurrency limit must be a positive integer');
  }
  return max;
}
