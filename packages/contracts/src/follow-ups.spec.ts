import { describe, expect, it } from 'vitest';
import {
  FOLLOW_UP_RANGE_MAX,
  FOLLOW_UP_REASONS,
  FOLLOW_UP_SCOPES,
  FollowUpBulkSchema,
  FollowUpCreateSchema,
  FollowUpsQuerySchema,
  FollowUpUpdateSchema,
  followUpToday,
  monthEnd,
  monthStart,
  nextWeekday,
  shiftDay,
  shiftMonths,
  weekdayOf,
  weekStart,
} from './follow-ups.js';
import { daysBetween } from './search.js';
import { TODAY_SCOPES } from './today.js';

const ID = '019244C8-9F2E-7F1A-8A5B-6D6A5E2C7D10';

/** The follow-ups of the calendar (stage 10, part 107). */
describe('the follow-ups', () => {
  it('has the reasons the owner agreed, and the scopes of the queue', () => {
    expect(FOLLOW_UP_REASONS).toEqual(['thinking', 'will_write', 'silent', 'manager']);
    expect([...FOLLOW_UP_SCOPES]).toEqual([...TODAY_SCOPES]);
  });

  it('reads today in Bishkek: the evening in UTC is the next day there', () => {
    expect(followUpToday(new Date('2026-12-15T17:59:00Z'))).toBe('2026-12-15');
    expect(followUpToday(new Date('2026-12-15T18:00:00Z'))).toBe('2026-12-16');
  });

  it('counts the days, the weekdays and the months', () => {
    expect(shiftDay('2026-12-30', 3)).toBe('2027-01-02');
    expect(shiftDay('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2026-12-15', '2027-01-01')).toBe(17);
    expect(daysBetween('2026-12-15', '2026-12-12')).toBe(-3);
    // 15.12.2026 is a Tuesday.
    expect(weekdayOf('2026-12-15')).toBe(2);
    expect(weekdayOf('2026-12-20')).toBe(7);
    expect(nextWeekday('2026-12-15', 1)).toBe('2026-12-21');
    expect(nextWeekday('2026-12-15', 2)).toBe('2026-12-22');
    expect(nextWeekday('2026-12-15', 5)).toBe('2026-12-18');
    expect(weekStart('2026-12-20')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(monthStart('2026-12-15')).toBe('2026-12-01');
    expect(monthEnd('2027-02-10')).toBe('2027-02-28');
    expect(shiftMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(shiftMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('takes a new follow-up: the day, a time, why, the words trimmed, the ids in lower case', () => {
    expect(
      FollowUpCreateSchema.parse({
        customerId: ID,
        dueOn: '2026-12-18',
        dueTime: '15:00',
        reason: 'manager',
        note: '  перезвонить после обеда ',
        assigneeId: ID,
      }),
    ).toEqual({
      customerId: ID.toLowerCase(),
      dueOn: '2026-12-18',
      dueTime: '15:00',
      reason: 'manager',
      note: 'перезвонить после обеда',
      assigneeId: ID.toLowerCase(),
    });
    for (const body of [
      { customerId: ID, dueOn: '18.12.2026', reason: 'manager' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'call' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', dueTime: '24:00' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', note: 'я'.repeat(301) },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', note: '   ' },
      { customerId: ID, dueOn: '2026-12-18', reason: 'manager', extra: 1 },
    ]) {
      expect(FollowUpCreateSchema.safeParse(body).success).toBe(false);
    }
  });

  it('changes at least one thing, and takes the time and the words away by null', () => {
    expect(FollowUpUpdateSchema.safeParse({}).success).toBe(false);
    expect(FollowUpUpdateSchema.parse({ dueTime: null, note: null })).toEqual({
      dueTime: null,
      note: null,
    });
  });

  it('takes a bulk action of up to 200 follow-ups', () => {
    expect(FollowUpBulkSchema.parse({ ids: [ID], action: { kind: 'done' } }).action).toEqual({
      kind: 'done',
      outcome: 'done',
    });
    expect(
      FollowUpBulkSchema.parse({ ids: [ID], action: { kind: 'shift', days: 3 } }).action,
    ).toEqual({ kind: 'shift', days: 3 });
    expect(
      FollowUpBulkSchema.safeParse({ ids: Array(201).fill(ID), action: { kind: 'done' } }).success,
    ).toBe(false);
    expect(
      FollowUpBulkSchema.safeParse({ ids: [ID], action: { kind: 'shift', days: 0 } }).success,
    ).toBe(false);
  });

  it('reads the filters of the calendar, empty ones left out', () => {
    expect(
      FollowUpsQuerySchema.parse({
        from: '2026-12-14',
        to: '2026-12-20',
        reason: '',
        manager: 'none',
      }),
    ).toEqual({
      status: 'open',
      from: '2026-12-14',
      to: '2026-12-20',
      scope: 'mine_or_none',
      manager: 'none',
      limit: 500,
    });
    expect(FollowUpsQuerySchema.safeParse({ overdue: 'yes' }).success).toBe(false);
    // Stage 10, part 109: a week or a month of the grid asks for up to 2 000.
    expect(FollowUpsQuerySchema.parse({ limit: '2000' }).limit).toBe(FOLLOW_UP_RANGE_MAX);
    expect(FollowUpsQuerySchema.safeParse({ limit: '2001' }).success).toBe(false);
  });
});
