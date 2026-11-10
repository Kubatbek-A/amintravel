import { describe, expect, it } from 'vitest';
import { customerCard } from '../test/customers.js';
import { draftChange, draftOf, normalTags, rebaseDraft, sameDraft } from './customer-card.js';

const BASE = { source: 'ad', sourceNote: 'реклама', tags: ['vip'] };

describe('the form of a customer', () => {
  it('reads the card, an empty value as nothing', () => {
    expect(draftOf(customerCard({ source: null, sourceNote: null, tags: ['a'] }))).toEqual({
      source: '',
      sourceNote: '',
      tags: ['a'],
    });
  });

  it('lowers the tags, trims them, and takes away repeats', () => {
    expect(normalTags([' VIP ', 'vip', ' ', 'Бали'])).toEqual(['vip', 'бали']);
  });

  it('compares tags without their order', () => {
    expect(sameDraft(BASE, { ...BASE, tags: ['vip'] })).toBe(true);
    expect(sameDraft({ ...BASE, tags: ['a', 'b'] }, { ...BASE, tags: ['b', 'a'] })).toBe(true);
    expect(sameDraft(BASE, { ...BASE, tags: [] })).toBe(false);
  });

  it('sends only what changed, an emptied field as null', () => {
    expect(draftChange(BASE, BASE)).toEqual({});
    expect(draftChange(BASE, { ...BASE, source: '' })).toEqual({ source: null });
    expect(draftChange(BASE, { ...BASE, sourceNote: '  ' })).toEqual({ sourceNote: null });
    expect(draftChange(BASE, { ...BASE, tags: ['a'] })).toEqual({ tags: ['a'] });
  });

  it('takes what a colleague saved into the fields not touched, and keeps what was typed', () => {
    const typed = { ...BASE, sourceNote: 'мой текст' };
    const fresh = { source: 'referral', sourceNote: 'реклама', tags: ['new'] };
    expect(rebaseDraft(typed, BASE, fresh)).toEqual({
      source: 'referral',
      sourceNote: 'мой текст',
      tags: ['new'],
    });
  });
});
