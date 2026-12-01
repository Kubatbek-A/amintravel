import { describe, expect, it } from 'vitest';
import { PackageItemSchema, PaidExtraSchema } from './offer-details.js';

/** The pages of the supplier a manager may open (stage 10, part 45, the review): `https://` only. */
describe('the links of the card of a tour', () => {
  const item = { kind: 'hotel', name: 'Hotel', dateFrom: null, dateTo: null, stopped: false };
  const extra = {
    name: 'Gala',
    price: 1,
    currency: 'USD',
    priceKgs: null,
    required: true,
    dateFrom: null,
    dateTo: null,
  };

  it('takes an https page and no page of another scheme', () => {
    expect(PackageItemSchema.safeParse({ ...item, url: 'https://a.example/x' }).success).toBe(true);
    expect(PackageItemSchema.safeParse({ ...item, url: null }).success).toBe(true);
    for (const url of ['javascript:alert(1)', 'http://a.example/x']) {
      expect(PackageItemSchema.safeParse({ ...item, url }).success).toBe(false);
      expect(PaidExtraSchema.safeParse({ ...extra, url }).success).toBe(false);
    }
  });
});
