import { describe, expect, it } from 'vitest';
import { readSamoError, samoReportKind } from './samo-errors.js';

describe('an answer with the supplier’s words under `api` (stage 10, part 41)', () => {
  const OFF = {
    api: {
      error: 0,
      action: 'Booking_Init',
      message: 'Module does not exist or is not enabled: Booking;',
    },
  };

  it('is a failure with those words, of no code', () => {
    const report = readSamoError('Booking_Init', OFF);
    expect(report).toEqual({ message: 'Module does not exist or is not enabled: Booking;' });
    expect(samoReportKind(report!, 200)).toBe('unknown');
  });

  it('is no failure when the answer is under the method', () => {
    expect(readSamoError('Booking_Init', { Booking_Init: { claim_guid: 'A1' }, ...OFF })).toBe(
      undefined,
    );
    expect(readSamoError('Booking_Init', { api: { error: 0, message: '' } })).toBeUndefined();
  });
});
