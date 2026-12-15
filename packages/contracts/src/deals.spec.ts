import { describe, expect, it } from 'vitest';
import {
  CUSTOMER_SOURCES,
  DEAL_ALL_LOST_REASONS,
  DEAL_ALL_STAGES,
  DEAL_CLOSED_STAGES,
  DEAL_EVENT_FACTS,
  DEAL_EVENT_KINDS,
  DEAL_LOST_REASONS,
  DEAL_SERVICE_LOST_REASONS,
  DEAL_STAGES,
} from './deals.js';

describe('the values of a deal', () => {
  it('orders the stages, with `lost` outside the order', () => {
    expect(DEAL_STAGES).toEqual([
      'new_contact',
      'discovery',
      'offers_shown',
      'tour_chosen',
      'lead',
      'booked',
      'paid',
      'in_trip',
      'returned',
    ]);
    expect(DEAL_ALL_STAGES).toEqual([...DEAL_STAGES, 'lost']);
    expect(DEAL_CLOSED_STAGES).toEqual(['returned', 'lost']);
  });

  it('offers a manager five reasons; the service ones are apart', () => {
    expect(DEAL_LOST_REASONS).toEqual([
      'expensive',
      'wrong_dates',
      'competitor',
      'silent',
      'other',
    ]);
    expect(DEAL_SERVICE_LOST_REASONS).toEqual(['customer_erased', 'merged', 'not_customer']);
    expect(DEAL_ALL_LOST_REASONS).toEqual([...DEAL_LOST_REASONS, ...DEAL_SERVICE_LOST_REASONS]);
  });

  it('names the events of the history and where a customer came from', () => {
    expect(DEAL_EVENT_KINDS).toEqual([
      'created',
      'stage',
      'assigned',
      'details',
      'lost',
      'reopened',
      'comment',
    ]);
    expect(DEAL_EVENT_FACTS).toContain('migration');
    expect(CUSTOMER_SOURCES).toEqual([
      'ad',
      'referral',
      'instagram',
      'whatsapp',
      'repeat',
      'other',
      'call',
      'office',
    ]);
  });
});
