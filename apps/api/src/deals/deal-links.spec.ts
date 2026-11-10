import type { DealStage, LeadStatus } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { DealRow } from '../db/schema.js';
import {
  type LeadOfDeal,
  mainLeadStatusFor,
  mainOf,
  planOfLeadStatus,
  recomputedDetails,
  stageForLeadStatus,
} from './deal-links.js';

const lead = (id: string, status: LeadStatus, price = 100): LeadOfDeal => ({
  id,
  status,
  assignedManagerId: null,
  checkIn: '2027-02-01',
  nights: 7,
  resortName: 'Кемер',
  priceAtSearch: price,
  priceAtRecheck: null,
  currency: 'USD',
});

const deal = (values: Partial<DealRow> = {}): DealRow =>
  ({
    destination: null,
    tripFrom: null,
    tripTo: null,
    amount: null,
    currency: null,
    detailsByManager: false,
    ...values,
  }) as DealRow;

describe('the main lead', () => {
  it('is the newest paid, else the newest not cancelled, else none', () => {
    expect(mainOf([lead('c', 'new'), lead('b', 'paid'), lead('a', 'paid')])?.id).toBe('b');
    expect(mainOf([lead('b', 'cancelled'), lead('a', 'new')])?.id).toBe('a');
    expect(mainOf([lead('a', 'cancelled')])).toBeUndefined();
    expect(mainOf([])).toBeUndefined();
  });
});

describe('a stage a manager sets, for the main lead (the first table of 5.6)', () => {
  it.each<[DealStage, LeadStatus, LeadStatus | null]>([
    ['lead', 'booked', 'in_progress'],
    ['lead', 'paid', 'in_progress'],
    ['lead', 'new', null],
    ['lead', 'in_progress', null],
    ['booked', 'new', 'booked'],
    ['booked', 'paid', 'booked'],
    ['booked', 'booked', null],
    ['paid', 'new', 'paid'],
    ['paid', 'paid', null],
    ['in_trip', 'booked', 'paid'],
    ['returned', 'in_progress', 'paid'],
    ['new_contact', 'paid', null],
    ['discovery', 'booked', null],
    ['offers_shown', 'new', null],
    ['tour_chosen', 'in_progress', null],
    ['lost', 'new', null],
  ])('%s over a lead %s makes it %s', (stage, status, expected) => {
    expect(mainLeadStatusFor(stage, status)).toBe(expected);
  });
});

describe('a status a manager sets, for the stage (the second table of 5.6)', () => {
  it.each<[LeadStatus, DealStage, DealStage | null]>([
    ['booked', 'lead', 'booked'],
    ['booked', 'paid', 'booked'],
    ['booked', 'in_trip', 'booked'],
    ['paid', 'lead', 'paid'],
    ['paid', 'booked', 'paid'],
    ['paid', 'in_trip', null],
    ['paid', 'paid', null],
    ['new', 'booked', 'lead'],
    ['new', 'paid', 'lead'],
    ['in_progress', 'paid', 'lead'],
    ['new', 'lead', null],
    ['in_progress', 'in_trip', null],
    ['new', 'discovery', null],
    ['cancelled', 'booked', null],
  ])('%s on a deal at %s moves it to %s', (status, stage, expected) => {
    expect(stageForLeadStatus(status, stage)).toBe(expected);
  });
});

describe('what a change of status does to the deal', () => {
  it('moves the stage when the lead is the main one', () => {
    expect(planOfLeadStatus([lead('a', 'new')], 'a', 'booked', 'lead')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
  });

  it('does nothing for a lead that is not the main one', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'in_progress')], 'a', 'booked', 'lead'),
    ).toEqual({ kind: 'none' });
  });

  it('moves the stage when the payment makes a lead the main one', () => {
    expect(planOfLeadStatus([lead('b', 'new'), lead('a', 'new')], 'a', 'paid', 'lead')).toEqual({
      kind: 'stage',
      stage: 'paid',
    });
  });

  it('follows the new main lead when the main one stops being paid', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'paid')], 'a', 'in_progress', 'paid'),
    ).toEqual({ kind: 'stage', stage: 'lead' });
    expect(planOfLeadStatus([lead('b', 'booked'), lead('a', 'paid')], 'a', 'new', 'paid')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
  });

  it('keeps the deal booked while another lead is still booked', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'booked')], 'b', 'in_progress', 'booked'),
    ).toEqual({ kind: 'none' });
  });

  it('falls from paid to booked, not to lead, while another lead is still booked', () => {
    expect(planOfLeadStatus([lead('b', 'paid'), lead('a', 'booked')], 'b', 'new', 'paid')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
    expect(planOfLeadStatus([lead('b', 'new'), lead('a', 'paid')], 'a', 'booked', 'paid')).toEqual({
      kind: 'stage',
      stage: 'booked',
    });
  });

  it('leaves the stage when another paid lead stays the main one', () => {
    expect(planOfLeadStatus([lead('b', 'paid'), lead('a', 'paid')], 'b', 'new', 'paid')).toEqual({
      kind: 'none',
    });
  });

  it('closes the deal when the last lead is cancelled', () => {
    expect(planOfLeadStatus([lead('a', 'booked')], 'a', 'cancelled', 'booked')).toEqual({
      kind: 'lost',
    });
    expect(
      planOfLeadStatus([lead('b', 'cancelled'), lead('a', 'new')], 'a', 'cancelled', 'lead'),
    ).toEqual({ kind: 'lost' });
  });

  it('keeps the deal when another lead is alive or paid', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'new')], 'b', 'cancelled', 'lead'),
    ).toEqual({ kind: 'none' });
    expect(
      planOfLeadStatus([lead('b', 'paid'), lead('a', 'paid')], 'b', 'cancelled', 'paid'),
    ).toEqual({ kind: 'none' });
  });

  it('does nothing when a lead that is not the main one is cancelled', () => {
    expect(
      planOfLeadStatus([lead('b', 'new'), lead('a', 'new')], 'a', 'cancelled', 'lead'),
    ).toEqual({ kind: 'none' });
  });
});

describe('the sum and the dates again', () => {
  it('come from the main lead', () => {
    expect(recomputedDetails(deal(), [lead('a', 'new', 250)])).toEqual({
      destination: 'Кемер',
      tripFrom: '2027-02-01',
      tripTo: '2027-02-08',
      amount: 250,
      currency: 'USD',
    });
  });

  it('write only what differs, and keep a place already there', () => {
    expect(
      recomputedDetails(
        deal({
          destination: 'Анталья',
          tripFrom: '2027-02-01',
          tripTo: '2027-02-08',
          amount: 100,
          currency: 'USD',
        }),
        [lead('a', 'new', 150)],
      ),
    ).toEqual({ amount: 150 });
  });

  it('never touch what a manager edited, and need a main lead', () => {
    expect(recomputedDetails(deal({ detailsByManager: true }), [lead('a', 'new')])).toEqual({});
    expect(recomputedDetails(deal(), [lead('a', 'cancelled')])).toEqual({});
  });
});
