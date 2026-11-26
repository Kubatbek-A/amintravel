/*
 * The turns of the later pages of the windows of the AI's search by days (stage 10, part 34a: the
 * dialogue of 26.11 — Kompas had 570 offers of Thailand on 07.01 in 6 pages, the search read the
 * first hundred, 9 of the 62 hotels of Phuket on a charter): the second page of every window
 * before the third of any, within the limit of requests — a page waits while what is left could
 * be wanted by the windows that may still ask a lower page.
 */

/**
 * The requests of the limit no later page takes (stage 10, part 34a): the flights of the tour of
 * the list and the near dates are asked after the search within the same limit.
 */
export const LATER_PAGES_KEEP = 2;

/**
 * The share of the search's deadline after which no later page starts (stage 10, part 34a): 15 s of
 * 25 — the first pages of a month (31 days, 8 at a time) have answered by 10 s, and a page asked by
 * 15 s answers by 20 s at Kompas's 1,2–5,4 s.
 */
export const LATER_PAGES_SHARE = 0.6;

/** What the lowest page waiting may do now: be asked, wait (what is left is kept), or give up. */
export type PageLeave = 'go' | 'wait' | 'stop';

/** The later pages of one window, its first page asked. */
export interface PageLane {
  /** Waits for the turn of the next page: true — ask it, then `done`; false — no more pages. */
  turn(): Promise<boolean>;
  /** The page asked has answered. */
  done(): void;
  /** The window reads no more pages: its last read, a page failed or empty, no turn. */
  end(): void;
}

interface Lane {
  /** The last page asked: the first at the start. */
  level: number;
  ended: boolean;
}

interface Waiter {
  lane: Lane;
  page: number;
  at: number;
  start: (asked: boolean) => void;
}

/**
 * The later pages of the windows of one supplier: `most` asked at a time, the lowest page first,
 * then the first come. `leave(lower)` — what the lowest page waiting may do, `lower` the windows
 * not ended that may still want a page lower than it; `take` — it is asked (a request of the limit
 * is taken).
 */
export class PageTurns {
  readonly #lanes: Lane[] = [];
  readonly #waiting: Waiter[] = [];
  #running = 0;
  #arrived = 0;

  constructor(
    private readonly most: number,
    private readonly leave: (lower: number) => PageLeave,
    private readonly take: () => void,
  ) {}

  /** A window whose first page is asked. */
  lane(): PageLane {
    const lane: Lane = { level: 1, ended: false };
    this.#lanes.push(lane);
    return {
      turn: () =>
        new Promise<boolean>((start) => {
          if (lane.ended) {
            start(false);
            return;
          }
          this.#waiting.push({ lane, page: lane.level + 1, at: this.#arrived, start });
          this.#arrived += 1;
          this.pump();
        }),
      done: () => {
        this.#running -= 1;
        this.pump();
      },
      end: () => {
        if (lane.ended) return;
        lane.ended = true;
        this.pump();
      },
    };
  }

  /** Lets the waiting pages go while they may: called whenever a window or the limit changes. */
  pump(): void {
    this.#waiting.sort((one, other) => one.page - other.page || one.at - other.at);
    while (this.#waiting.length > 0) {
      const next = this.#waiting[0]!;
      const lower = this.#lanes.filter((lane) => !lane.ended && lane.level + 1 < next.page).length;
      const leave = this.leave(lower);
      if (leave === 'stop') {
        this.#waiting.shift();
        next.lane.ended = true;
        next.start(false);
        continue;
      }
      if (leave === 'wait' || this.#running >= this.most) return;
      this.#waiting.shift();
      this.take();
      this.#running += 1;
      next.lane.level = next.page;
      next.start(true);
    }
  }
}
