import { type SettingKey, SETTINGS, type SettingValue } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { SAMO_TRANSPORT_DEFAULTS } from './samo/samo-transport.js';
import { supplierLimits } from './suppliers.service.js';

/** Settings with these values stored; the defaults for the rest. */
function settingsWith(stored: Partial<Record<SettingKey, unknown>>) {
  return {
    get: <K extends SettingKey>(key: K): Promise<SettingValue<K>> =>
      Promise.resolve((key in stored ? stored[key] : SETTINGS[key].default) as SettingValue<K>),
  };
}

describe('supplierLimits', () => {
  it('gives the transport its starting values while the settings have their defaults', async () => {
    expect(await supplierLimits(settingsWith({}))).toEqual(SAMO_TRANSPORT_DEFAULTS);
  });

  it('starts the transport from the registry defaults of the settings', () => {
    expect(SAMO_TRANSPORT_DEFAULTS).toEqual({
      timeoutMs: SETTINGS['search.supplierTimeoutSeconds'].default * 1_000,
      maxConcurrency: SETTINGS['search.supplierConcurrency'].default,
      maxResponseBytes: SETTINGS['search.supplierMaxResponseMebibytes'].default * 1_048_576,
      hedgeMs: SETTINGS['search.supplierHedgeSeconds'].default * 1_000,
      stallMs: SETTINGS['search.supplierStallSeconds'].default * 1_000,
      stallRetries: SETTINGS['search.supplierStallRetries'].default,
      warmup: SETTINGS['search.supplierWarmup'].default,
    });
    // Stage 10, part 40: a request is not cut before the search's deadline, a repeat after 7 s.
    expect(SAMO_TRANSPORT_DEFAULTS.timeoutMs).toBe(90_000);
    expect(SAMO_TRANSPORT_DEFAULTS.hedgeMs).toBe(7_000);
    // Stage 10, part 44: an answer silent 3 s after its headers is sent again, up to 4 times.
    expect(SAMO_TRANSPORT_DEFAULTS.stallMs).toBe(3_000);
    expect(SAMO_TRANSPORT_DEFAULTS.stallRetries).toBe(4);
  });

  it('turns the settings into the units of the transport', async () => {
    const limits = await supplierLimits(
      settingsWith({
        'search.supplierTimeoutSeconds': 40,
        'search.supplierConcurrency': 1,
        'search.supplierMaxResponseMebibytes': 4,
        'search.supplierHedgeSeconds': 5,
        'search.supplierStallSeconds': 2,
        'search.supplierStallRetries': 1,
        'search.supplierWarmup': false,
      }),
    );

    expect(limits).toEqual({
      timeoutMs: 40_000,
      maxConcurrency: 1,
      maxResponseBytes: 4_194_304,
      hedgeMs: 5_000,
      stallMs: 2_000,
      stallRetries: 1,
      warmup: false,
    });
  });
});
