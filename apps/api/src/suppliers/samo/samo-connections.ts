import { Client } from 'undici';

/**
 * How long a connection to a supplier is kept open without a request (stage 10, part 44): long
 * enough to last from one search to the next, so the supplier — not a timer of ours — decides when
 * it ends. Node's own pool keeps one 4 s.
 */
export const KEEP_ALIVE_MS = 10 * 60_000;

/** A connection a request was given. */
export interface ConnectionLease {
  /** Requests on this connection go through it (`fetch(…, { dispatcher })`). */
  readonly dispatcher: Client;
  /** The connection was open and had answered an earlier request, when it was given. */
  readonly reused: boolean;
  /** Its socket was open when it was given: a request on it may find it closed by the supplier. */
  readonly open: boolean;
  /** The request carried a whole large answer on it: it is warm (SamoTransport's warm-up). */
  markWarm(): void;
  /**
   * Its answer was not read to the end (cut, failed, abandoned), so its socket is being closed: it
   * counts as closed at once, before the client says so, and the next request on it opens a new
   * one.
   */
  markClosed(): void;
  /** Done with the connection: it goes back to the pool. Twice — nothing. */
  release(): void;
}

/** A connection of the pool: one HTTP client, one request at a time. */
interface Slot {
  readonly client: Client;
  /** Its socket is open now. */
  connected: boolean;
  /**
   * Its socket answered a request to the end. Not the same as open: undici opens a new socket by
   * itself after it closed one under a request, and such a socket has carried nothing yet.
   */
  used: boolean;
  /** It is given to a request now. */
  leased: boolean;
  /** Its socket carried a whole large answer. */
  warm: boolean;
}

export interface SupplierConnectionsOptions {
  /** How long an unused connection stays open on our side; KEEP_ALIVE_MS when omitted. */
  keepAliveMs?: number;
  /**
   * A connection nobody uses lost its socket (the supplier closed it, or it was cut): told after
   * the pool noted it, never while closing. It must return at once.
   */
  onIdleClosed?: () => void;
}

/**
 * The connections of one supplier (stage 10, part 44 — Crystal Bay, the live requests of
 * 2026-12-01: about every other large answer on a new connection stops after its first 16 KB; on a
 * connection that has answered before, none of 58 did). Each is a client of its own, so a request
 * knows which connection it gets: a warm one first, then one that has answered before, then any
 * other (a new socket, or one undici opened by itself), and a new client when every one is busy. Open connections stay
 * open between searches (KEEP_ALIVE_MS); idle clients beyond `target` (the setting of requests at a
 * time) are closed when they come back.
 */
export class SupplierConnections {
  readonly #origin: string;
  readonly #keepAliveMs: number;
  readonly #onIdleClosed: (() => void) | undefined;
  readonly #slots: Slot[] = [];
  #target = 1;
  #closed = false;

  constructor(origin: string, options: SupplierConnectionsOptions = {}) {
    this.#origin = origin;
    this.#keepAliveMs = options.keepAliveMs ?? KEEP_ALIVE_MS;
    this.#onIdleClosed = options.onIdleClosed;
  }

  /** How many connections are kept: the number of requests at a time. */
  setTarget(target: number): void {
    this.#target = Math.max(1, target);
  }

  /** A connection for a request: the best free one, or a new one. Never waits. */
  lease(): ConnectionLease {
    const free = this.#slots.filter((slot) => !slot.leased);
    const slot =
      free.find((candidate) => candidate.warm) ??
      free.find((candidate) => candidate.used) ??
      free[0] ??
      this.#add();
    return this.#give(slot);
  }

  /**
   * A free connection that is not warm, for a warm-up: undefined when there is none (or the pool
   * is closed). A request coming meanwhile gets another one.
   */
  leaseCold(): ConnectionLease | undefined {
    if (this.#closed) return undefined;
    const slot = this.#slots.find((candidate) => !candidate.leased && !candidate.warm);
    return slot && this.#give(slot);
  }

  /** Closes every connection at once, the ones in use too; the pool gives no more. */
  async close(): Promise<void> {
    this.#closed = true;
    const slots = this.#slots.splice(0);
    await Promise.all(slots.map((slot) => slot.client.destroy().catch(() => undefined)));
  }

  #add(): Slot {
    const client = new Client(this.#origin, {
      pipelining: 1,
      keepAliveTimeout: this.#keepAliveMs,
      keepAliveMaxTimeout: this.#keepAliveMs,
    });
    const slot: Slot = { client, connected: false, used: false, leased: false, warm: false };
    client.on('connect', () => {
      slot.connected = true;
    });
    client.on('disconnect', () => {
      slot.connected = false;
      slot.used = false;
      slot.warm = false;
      if (!slot.leased && !this.#closed) this.#onIdleClosed?.();
    });
    // A connection that does not open: its request fails; the slot stays free and cold.
    client.on('connectionError', () => {
      slot.connected = false;
    });
    // With the pool closed the client is closed too: a request given it fails as unavailable.
    if (this.#closed) void client.destroy().catch(() => undefined);
    else this.#slots.push(slot);
    return slot;
  }

  #give(slot: Slot): ConnectionLease {
    slot.leased = true;
    const open = slot.connected;
    const reused = open && slot.used;
    let given = true;
    let closed = false;
    return {
      dispatcher: slot.client,
      reused,
      open,
      markWarm: () => {
        if (slot.connected) slot.warm = true;
      },
      markClosed: () => {
        closed = true;
        slot.used = false;
        slot.warm = false;
      },
      release: () => {
        if (!given) return;
        given = false;
        slot.leased = false;
        // Its answer came to the end: the socket stays open for the next request.
        if (!closed && slot.connected) slot.used = true;
        this.#trim();
        if (closed && !this.#closed && this.#slots.includes(slot)) this.#onIdleClosed?.();
      },
    };
  }

  /** Free clients beyond the target are closed: those without an open socket first. */
  #trim(): void {
    let extra = this.#slots.length - this.#target;
    if (extra <= 0) return;
    const free = this.#slots
      .filter((slot) => !slot.leased)
      .sort((a, b) => Number(a.used) - Number(b.used) || Number(a.warm) - Number(b.warm));
    for (const slot of free) {
      if (extra <= 0) break;
      extra -= 1;
      this.#slots.splice(this.#slots.indexOf(slot), 1);
      void slot.client.close().catch(() => undefined);
    }
  }
}
