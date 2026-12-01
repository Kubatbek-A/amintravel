import { CUSTOMER_TAG_MAX } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { normalTags } from './customer-card.js';

describe('the tags of a customer', () => {
  it('lowers the tags, trims them, and takes away repeats', () => {
    expect(normalTags([' VIP ', 'vip', ' ', 'Бали'])).toEqual(['vip', 'бали']);
  });

  it('cuts a pasted tag to the longest the server takes', () => {
    expect(normalTags(['x'.repeat(60)])[0]).toHaveLength(CUSTOMER_TAG_MAX);
  });
});
