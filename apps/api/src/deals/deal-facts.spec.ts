import { describe, expect, it } from 'vitest';
import {
  autoMove,
  type DealDetails,
  type DealFacts,
  detailsOf,
  factsSinceOfNew,
  latestConversation,
  movedAtOf,
  readSearch,
  stageBackToAuto,
  stageFromFacts,
} from './deal-facts.js';

const SINCE = new Date('2026-11-01T00:00:00Z');
const at = (minutes: number) => new Date(SINCE.getTime() + minutes * 60_000);
const NONE: DealFacts = {
  customerMessageAt: null,
  replyAt: null,
  offersShownAt: null,
  offerChosenAt: null,
  leadAt: null,
};
const auto = { stage: 'new_contact', stageSource: 'auto', factsSince: SINCE } as const;

describe('the stage of the facts (the spec of the CRM, section 5.2)', () => {
  it.each([
    ['customerMessageAt', 'new_contact', 'customer_message'],
    ['replyAt', 'discovery', 'ai_or_manager_reply'],
    ['offersShownAt', 'offers_shown', 'offers_shown'],
    ['offerChosenAt', 'tour_chosen', 'offer_chosen'],
    ['leadAt', 'lead', 'lead_created'],
  ] as const)('%s gives %s', (field, stage, fact) => {
    expect(stageFromFacts({ ...NONE, [field]: at(5) }, SINCE)).toEqual({
      stage,
      at: at(5),
      fact,
    });
  });

  it('takes the furthest stage, with the time of its own fact', () => {
    expect(
      stageFromFacts(
        { ...NONE, customerMessageAt: at(9), replyAt: at(1), offersShownAt: at(3) },
        SINCE,
      ),
    ).toEqual({ stage: 'offers_shown', at: at(3), fact: 'offers_shown' });
  });

  it('gives nothing without facts', () => {
    expect(stageFromFacts(NONE, SINCE)).toBeNull();
  });

  it('ignores a fact at or before facts_since', () => {
    expect(stageFromFacts({ ...NONE, replyAt: SINCE, leadAt: at(-1) }, SINCE)).toBeNull();
  });
});

describe('moving a deal', () => {
  it('moves forward only', () => {
    expect(
      autoMove({ ...auto, stage: 'discovery' }, { ...NONE, customerMessageAt: at(5) }),
    ).toBeNull();
    expect(autoMove({ ...auto, stage: 'discovery' }, { ...NONE, replyAt: at(5) })).toBeNull();
    expect(autoMove(auto, { ...NONE, replyAt: at(5) })).toMatchObject({ stage: 'discovery' });
  });

  it('never moves a deal to the stage it is at, nor past `lead`', () => {
    expect(autoMove({ ...auto, stage: 'lead' }, { ...NONE, leadAt: at(5) })).toBeNull();
    expect(autoMove(auto, { ...NONE, leadAt: at(5) })).toMatchObject({ stage: 'lead' });
  });

  it.each(['booked', 'paid', 'in_trip', 'returned', 'lost'] as const)(
    'leaves %s alone, whatever the facts',
    (stage) => {
      expect(autoMove({ ...auto, stage }, { ...NONE, leadAt: at(5) })).toBeNull();
    },
  );

  it('leaves a stage of a manager alone', () => {
    expect(autoMove({ ...auto, stageSource: 'manager' }, { ...NONE, leadAt: at(5) })).toBeNull();
  });

  it('dates a move no earlier than the deal', () => {
    expect(movedAtOf(at(1), at(5))).toEqual(at(5));
    expect(movedAtOf(at(9), at(5))).toEqual(at(9));
  });
});

describe('«Вернуть AI» (section 5.4)', () => {
  const manager = { stage: 'discovery', stageSource: 'manager', factsSince: SINCE } as const;

  it('gives the stage back when the conversation went to the AI after the manager acted', () => {
    expect(stageBackToAuto(manager, { mode: 'ai', modeChangedAt: at(1) })).toBe(true);
  });

  it('does not when the AI was on already, or the conversation is the manager’s', () => {
    expect(stageBackToAuto(manager, { mode: 'ai', modeChangedAt: at(-1) })).toBe(false);
    expect(stageBackToAuto(manager, { mode: 'ai', modeChangedAt: null })).toBe(false);
    expect(stageBackToAuto(manager, { mode: 'human', modeChangedAt: at(1) })).toBe(false);
  });

  it('does not touch a deal at `booked` or later, or one already automatic', () => {
    expect(
      stageBackToAuto({ ...manager, stage: 'booked' }, { mode: 'ai', modeChangedAt: at(1) }),
    ).toBe(false);
    expect(
      stageBackToAuto({ ...manager, stageSource: 'auto' }, { mode: 'ai', modeChangedAt: at(1) }),
    ).toBe(false);
  });
});

describe('the conversation of a deal (section 5.5)', () => {
  const row = (id: string, minutes: number | null) => ({
    id,
    lastCustomerMessageAt: minutes === null ? null : at(minutes),
  });

  it('is the one the customer wrote to last', () => {
    expect(latestConversation([row('a', 1), row('b', 3)], 'a')?.id).toBe('b');
  });

  it('stays when none is newer, or nobody wrote', () => {
    expect(latestConversation([row('a', 3), row('b', 3)], 'b')?.id).toBe('b');
    expect(latestConversation([row('a', null), row('b', null)], 'b')?.id).toBe('b');
  });

  it('is undefined for no rows', () => {
    expect(latestConversation([], 'a')).toBeUndefined();
  });
});

describe('the place, the dates and the sum (section 5.3)', () => {
  const empty: DealDetails = {
    destination: null,
    tripFrom: null,
    tripTo: null,
    amount: null,
    currency: null,
  };
  const search = {
    destination: 'Хайнань',
    tripFrom: '2026-12-01',
    tripTo: '2026-12-31',
  };

  it('reads the destination as named, else the country, in Cyrillic only', () => {
    expect(readSearch({ destination: 'Хайнань', country: 'Китай' }).destination).toBe('Хайнань');
    expect(readSearch({ destination: null, country: 'Турция' }).destination).toBe('Турция');
    expect(readSearch({ destination: 'Hainan', country: 'China' }).destination).toBeNull();
    expect(readSearch({}).destination).toBeNull();
  });

  it('reads a window of dates only when both ends are dates', () => {
    expect(readSearch({ check_in_from: '2026-12-01', check_in_to: '2026-12-31' })).toMatchObject({
      tripFrom: '2026-12-01',
      tripTo: '2026-12-31',
    });
    expect(readSearch({ check_in_from: '2026-12-01' })).toMatchObject({
      tripFrom: null,
      tripTo: null,
    });
    expect(readSearch({ check_in_from: 'tomorrow', check_in_to: '2026-12-31' })).toMatchObject({
      tripFrom: null,
    });
  });

  it('takes the search when there is no lead', () => {
    expect(detailsOf(empty, search, null)).toEqual({ ...empty, ...search });
  });

  it('keeps what a search does not name', () => {
    expect(
      detailsOf({ ...empty, destination: 'Кемер' }, { ...search, destination: null }, null),
    ).toMatchObject({ destination: 'Кемер', tripFrom: '2026-12-01' });
  });

  it('prefers the main lead for the dates and the sum, and keeps the place it had', () => {
    const lead = {
      checkIn: '2026-11-28',
      nights: 7,
      resortName: ' Анталья ',
      price: 1_500,
      currency: 'USD',
    };

    expect(detailsOf(empty, search, lead)).toEqual({
      destination: 'Анталья',
      tripFrom: '2026-11-28',
      tripTo: '2026-12-05',
      amount: 1_500,
      currency: 'USD',
    });
    expect(detailsOf({ ...empty, destination: 'Хайнань' }, search, lead)).toMatchObject({
      destination: 'Хайнань',
    });
  });

  it('keeps what a lead by hand does not say (stage 10, part 46)', () => {
    const deal = {
      destination: 'Турция',
      tripFrom: '2027-06-01',
      tripTo: '2027-06-08',
      amount: 2_000,
      currency: 'EUR',
    };
    expect(
      detailsOf(deal, null, {
        checkIn: null,
        nights: null,
        resortName: '',
        price: null,
        currency: 'USD',
      }),
    ).toEqual(deal);
    expect(
      detailsOf(deal, null, {
        checkIn: '2027-07-01',
        nights: null,
        resortName: 'Кемер',
        price: 2_400,
        currency: 'USD',
      }),
    ).toEqual({ ...deal, tripFrom: '2027-07-01', amount: 2_400, currency: 'USD' });
  });
});

describe('facts_since of a new deal (section 4.3)', () => {
  it('is the closing of the previous deal, when there was one', () => {
    expect(factsSinceOfNew(at(1), at(2), at(3), at(4))).toEqual(at(1));
  });

  it('else the earliest message the job sees', () => {
    expect(factsSinceOfNew(null, at(2), at(3), at(4))).toEqual(at(2));
  });

  it('else the lead that made it', () => {
    expect(factsSinceOfNew(null, null, at(3), at(4))).toEqual(at(3));
  });

  it('else now', () => {
    expect(factsSinceOfNew(null, null, null, at(4))).toEqual(at(4));
  });
});
