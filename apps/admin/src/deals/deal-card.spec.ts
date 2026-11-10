import { describe, expect, it } from 'vitest';
import { dealCard, dealLead, LEAD, LEAD_2 } from '../test/deals.js';
import {
  bookedWithoutBooking,
  detailsChange,
  draftOf,
  hasMoney,
  paidLeadBecomes,
  rebaseDraft,
  reopenStageOf,
  sameDraft,
} from './deal-card.js';

const paidCard = (overrides = {}) =>
  dealCard({ mainLeadId: LEAD, leads: [dealLead({ status: 'paid' })], ...overrides });

describe('what a stage does to a paid main lead (the first table of 5.6)', () => {
  it('takes the payment off on «Заявка» and «Бронь» only', () => {
    expect(paidLeadBecomes(paidCard(), 'lead')).toBe('in_progress');
    expect(paidLeadBecomes(paidCard(), 'booked')).toBe('booked');
    for (const stage of ['new_contact', 'tour_chosen', 'paid', 'in_trip', 'returned'] as const) {
      expect(paidLeadBecomes(paidCard(), stage)).toBeUndefined();
    }
  });

  it('warns about nothing when the main lead is not paid', () => {
    expect(
      paidLeadBecomes(dealCard({ mainLeadId: LEAD, leads: [dealLead()] }), 'lead'),
    ).toBeUndefined();
    expect(paidLeadBecomes(dealCard(), 'booked')).toBeUndefined();
  });

  it('puts the payment on at «Оплата», «В поездке» and «Вернулся»', () => {
    const booked = dealCard({ mainLeadId: LEAD, leads: [dealLead({ status: 'booked' })] });
    for (const stage of ['paid', 'in_trip', 'returned'] as const) {
      expect(paidLeadBecomes(booked, stage)).toBe('paid');
    }
    for (const stage of ['new_contact', 'tour_chosen', 'lead', 'booked'] as const) {
      expect(paidLeadBecomes(booked, stage)).toBeUndefined();
    }
  });

  it('warns about nothing when the deal has no main lead', () => {
    expect(paidLeadBecomes(dealCard(), 'paid')).toBeUndefined();
  });
});

describe('money on a deal, as `confirmPaid` needs it', () => {
  it('is a paid lead, the stage «Оплата» or «В поездке»', () => {
    expect(hasMoney(paidCard({ stage: 'lead' }))).toBe(true);
    expect(hasMoney(dealCard({ stage: 'paid' }))).toBe(true);
    expect(hasMoney(dealCard({ stage: 'in_trip' }))).toBe(true);
    expect(hasMoney(dealCard({ stage: 'booked', leads: [dealLead()] }))).toBe(false);
  });
});

describe('a booking stage with no booking among the leads', () => {
  it('is said only at «Бронь» and only when there are leads', () => {
    const cancelled = [dealLead({ status: 'cancelled' })];
    expect(bookedWithoutBooking(dealCard({ stage: 'booked', leads: cancelled }))).toBe(true);
    expect(bookedWithoutBooking(dealCard({ stage: 'booked', leads: [] }))).toBe(false);
    expect(
      bookedWithoutBooking(
        dealCard({
          stage: 'booked',
          leads: [dealLead({ id: LEAD_2, status: 'booked' }), ...cancelled],
        }),
      ),
    ).toBe(false);
    expect(bookedWithoutBooking(dealCard({ stage: 'lead', leads: cancelled }))).toBe(false);
  });
});

describe('where a closed deal goes back to', () => {
  it('is the stage it was lost from, or the trip for a returned one', () => {
    expect(reopenStageOf(dealCard({ stage: 'lost', lostFromStage: 'booked' }))).toBe('booked');
    expect(reopenStageOf(dealCard({ stage: 'lost', lostFromStage: 'returned' }))).toBe('lead');
    expect(reopenStageOf(dealCard({ stage: 'lost', lostFromStage: null }))).toBe('lead');
    expect(reopenStageOf(dealCard({ stage: 'returned' }))).toBe('in_trip');
  });
});

describe('what the form of a trip sends', () => {
  const base = draftOf(dealCard());

  it('sends only what changed', () => {
    expect(detailsChange(base, { ...base, destination: 'Египет' })).toEqual({
      destination: 'Египет',
    });
    expect(detailsChange(base, base)).toEqual({});
  });

  it('clears with null', () => {
    expect(detailsChange(base, { ...base, destination: ' ' })).toEqual({ destination: null });
    expect(detailsChange(base, { ...base, tripFrom: '' })).toEqual({ tripFrom: null });
  });

  it('sends a sum with its currency, whichever changed', () => {
    expect(detailsChange(base, { ...base, amount: '1 500,5'.replace(' ', '') })).toEqual({
      amount: 1500.5,
      currency: 'USD',
    });
    expect(detailsChange(base, { ...base, currency: 'eur' })).toEqual({
      amount: 1000,
      currency: 'EUR',
    });
    expect(detailsChange(base, { ...base, amount: '', currency: '' })).toEqual({
      amount: null,
      currency: null,
    });
  });

  it('sends not-a-number for a sum that is not one, for the schema to refuse', () => {
    expect(detailsChange(base, { ...base, amount: 'много' })).toEqual({
      amount: Number.NaN,
      currency: 'USD',
    });
  });

  it('compares two drafts', () => {
    expect(sameDraft(base, { ...base })).toBe(true);
    expect(sameDraft(base, { ...base, currency: 'EUR' })).toBe(false);
  });

  it('keeps what was typed and takes the rest from the deal', () => {
    const empty = draftOf(dealCard());
    const typed = { ...empty, destination: 'Анталья' };
    const fresh = { ...empty, amount: '500', currency: 'USD' };
    const next = rebaseDraft(typed, empty, fresh);
    expect(next).toEqual({ ...fresh, destination: 'Анталья' });
    expect(detailsChange(fresh, next)).toEqual({ destination: 'Анталья' });
  });

  it('keeps a sum and its currency together when either was typed', () => {
    const base = draftOf(dealCard());
    const typed = { ...base, amount: '1500' };
    const fresh = { ...base, amount: '900', currency: 'EUR' };
    const next = rebaseDraft(typed, base, fresh);
    expect(next).toEqual({ ...fresh, amount: '1500', currency: 'USD' });
    expect(detailsChange(fresh, next)).toEqual({ amount: 1500, currency: 'USD' });
  });
});
