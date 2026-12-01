import {
  DEAL_STAGES,
  type DealEventFact,
  type DealStage,
  type DealStageSource,
} from '@amin/contracts';

/*
 * What the job `deal.sweep` makes of the facts (the spec of the CRM, sections 4.3, 5.2–5.5): pure
 * functions, no database. The job reads the facts and writes what these say.
 */

/** The earliest fact of each kind later than `facts_since`; null — none. */
export interface DealFacts {
  customerMessageAt: Date | null;
  replyAt: Date | null;
  offersShownAt: Date | null;
  offerChosenAt: Date | null;
  leadAt: Date | null;
}

export interface FactOfStage {
  stage: DealStage;
  at: Date;
  fact: DealEventFact;
}

/** From the furthest stage the job can set; `booked` and later are a manager's. */
const LADDER: readonly {
  stage: DealStage;
  fact: DealEventFact;
  read: (facts: DealFacts) => Date | null;
}[] = [
  { stage: 'lead', fact: 'lead_created', read: (facts) => facts.leadAt },
  { stage: 'tour_chosen', fact: 'offer_chosen', read: (facts) => facts.offerChosenAt },
  { stage: 'offers_shown', fact: 'offers_shown', read: (facts) => facts.offersShownAt },
  { stage: 'discovery', fact: 'ai_or_manager_reply', read: (facts) => facts.replyAt },
  { stage: 'new_contact', fact: 'customer_message', read: (facts) => facts.customerMessageAt },
];

/** The place of a stage on the way of a deal; -1 for `lost`, outside of it. */
const rank = (stage: DealStage): number => (DEAL_STAGES as readonly DealStage[]).indexOf(stage);
const BOOKED = rank('booked');

/** The furthest stage the facts give (section 5.2); a fact at or before `factsSince` counts for nothing. */
export function stageFromFacts(facts: DealFacts, factsSince: Date): FactOfStage | null {
  for (const step of LADDER) {
    const at = step.read(facts);
    if (at !== null && at.getTime() > factsSince.getTime()) {
      return { stage: step.stage, at, fact: step.fact };
    }
  }
  return null;
}

/**
 * The move the facts make, if any: the job moves a deal only forward, only by its own stages, and
 * never one a manager holds, at `booked` or later, or closed (section 5.4).
 */
export function autoMove(
  deal: { stage: DealStage; stageSource: DealStageSource; factsSince: Date },
  facts: DealFacts,
): FactOfStage | null {
  const current = rank(deal.stage);
  if (deal.stageSource !== 'auto' || current < 0 || current >= BOOKED) return null;
  const target = stageFromFacts(facts, deal.factsSince);
  return target !== null && rank(target.stage) > current ? target : null;
}

/** When a move by a fact happened: never before the deal itself (section 4.2). */
export function movedAtOf(factAt: Date, createdAt: Date): Date {
  return factAt.getTime() > createdAt.getTime() ? factAt : createdAt;
}

/**
 * «Вернуть AI» (section 5.4): the conversation went to the AI after the manager last set the stage.
 * Only a manager moves a conversation to `ai`. Not at `booked` or later: the job leaves those alone.
 */
export function stageBackToAuto(
  deal: { stage: DealStage; stageSource: DealStageSource; factsSince: Date },
  conversation: { mode: 'ai' | 'human'; modeChangedAt: Date | null },
): boolean {
  const current = rank(deal.stage);
  return (
    deal.stageSource === 'manager' &&
    current >= 0 &&
    current < BOOKED &&
    conversation.mode === 'ai' &&
    conversation.modeChangedAt !== null &&
    conversation.modeChangedAt.getTime() > deal.factsSince.getTime()
  );
}

/**
 * The conversation of a deal (section 5.5): the one the customer wrote to last; the current one on
 * a tie and when nobody wrote.
 */
export function latestConversation<T extends { id: string; lastCustomerMessageAt: Date | null }>(
  rows: readonly T[],
  currentId: string | null,
): T | undefined {
  const time = (row: T) => row.lastCustomerMessageAt?.getTime() ?? -Infinity;
  let best = rows.find((row) => row.id === currentId) ?? rows[0];
  for (const row of rows) {
    if (best !== undefined && time(row) > time(best)) best = row;
  }
  return best;
}

export interface SearchDetails {
  destination: string | null;
  tripFrom: string | null;
  tripTo: string | null;
}

/** As `listPlace` of the tools has it: a name in Cyrillic, never free text of the customer. */
const CYRILLIC_PLACE = /^\p{Script=Cyrillic}[\p{Script=Cyrillic}\s-]{0,39}$/u;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function russianPlace(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  return CYRILLIC_PLACE.test(text) ? text : null;
}

function isoDate(value: unknown): string | null {
  return typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

/** The place and the window of dates of a `search_tours` call, from its stored input (section 5.3). */
export function readSearch(input: Record<string, unknown>): SearchDetails {
  const from = isoDate(input['check_in_from']);
  const to = isoDate(input['check_in_to']);
  const whole = from !== null && to !== null;
  return {
    destination: russianPlace(input['destination']) ?? russianPlace(input['country']),
    tripFrom: whole ? from : null,
    tripTo: whole ? to : null,
  };
}

export interface DealDetails {
  destination: string | null;
  tripFrom: string | null;
  tripTo: string | null;
  amount: number | null;
  currency: string | null;
}

/** The main lead as the details need it; a lead by hand may lack the date, the nights, the sum. */
export interface MainLead {
  checkIn: string | null;
  nights: number | null;
  resortName: string;
  price: number | null;
  currency: string;
}

/** The longest `deals.destination`. */
const DESTINATION_MAX = 100;

function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/**
 * What the deal should say (section 5.3): the main lead gives the dates and the sum, and the place
 * if there is none yet; without a lead, the last search gives the place and the dates.
 */
export function detailsOf(
  current: DealDetails,
  search: SearchDetails | null,
  main: MainLead | null,
): DealDetails {
  if (main !== null) {
    const resort = main.resortName.trim().slice(0, DESTINATION_MAX);
    // What a lead by hand does not say stays as the deal has it (stage 10, part 46).
    const dated = main.checkIn !== null && main.nights !== null;
    const priced = main.price !== null;
    return {
      destination: current.destination ?? (resort === '' ? null : resort),
      tripFrom: main.checkIn ?? current.tripFrom,
      tripTo: dated ? addDays(main.checkIn!, main.nights!) : current.tripTo,
      amount: priced ? main.price : current.amount,
      currency: priced ? main.currency : current.currency,
    };
  }
  if (search === null) return current;
  return {
    ...current,
    destination: search.destination ?? current.destination,
    tripFrom: search.tripFrom ?? current.tripFrom,
    tripTo: search.tripTo ?? current.tripTo,
  };
}

/** `facts_since` of a deal the job creates (section 4.3, К3); `now` only as a last resort. */
export function factsSinceOfNew(
  previousClosedAt: Date | null,
  earliestMessageAt: Date | null,
  leadAt: Date | null,
  now: Date,
): Date {
  return previousClosedAt ?? earliestMessageAt ?? leadAt ?? now;
}
