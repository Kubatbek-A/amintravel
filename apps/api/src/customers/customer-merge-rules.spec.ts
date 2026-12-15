import { CUSTOMER_TAGS_MAX, type DealStage } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  keptDeal,
  mergedCustomerValues,
  mergeNoteText,
  mergeRefusal,
  type MergeProfile,
  type MergeSide,
  notCustomerDropped,
  type OpenDealRank,
} from './customer-merge-rules.js';

const side = (overrides: Partial<MergeSide> = {}): MergeSide => ({
  id: 'a',
  erasedAt: null,
  phone: null,
  channels: [],
  tags: [],
  ...overrides,
});

const profile = (overrides: Partial<MergeProfile> = {}): MergeProfile => ({
  name: null,
  manualName: null,
  phone: null,
  language: null,
  consentAt: null,
  contactName: null,
  whatsappName: null,
  avatarKey: null,
  profileCheckedAt: null,
  source: null,
  sourceNote: null,
  aiOff: false,
  instagram: null,
  extraPhones: [],
  email: null,
  birthday: null,
  city: null,
  archivedAt: null,
  notCustomer: null,
  notCustomerNote: null,
  notCustomerAt: null,
  notCustomerBy: null,
  ...overrides,
});

/** «Не клиент» of a record (stage 10, part 106). */
const marked = (kind: 'partner' | 'spam', at: string) =>
  profile({
    notCustomer: kind,
    notCustomerNote: `слова ${kind}`,
    notCustomerAt: new Date(at),
    notCustomerBy: `manager-${kind}`,
  });

describe('«Не клиент» in a merge', () => {
  it('stays when both records had it: the kind, the words, when and who of the record that stays', () => {
    const survivor = marked('partner', '2026-12-10T00:00:00Z');
    const other = marked('spam', '2026-12-11T00:00:00Z');
    expect(mergedCustomerValues(survivor, other)).toMatchObject({
      notCustomer: 'partner',
      notCustomerNote: 'слова partner',
      notCustomerAt: new Date('2026-12-10T00:00:00Z'),
      notCustomerBy: 'manager-partner',
    });
    expect(notCustomerDropped(survivor, other)).toBe(false);
    expect(mergeNoteText(survivor, other, mergedCustomerValues(survivor, other))).toBeNull();
  });

  it('goes when one of them is a customer, and the note says whose it was', () => {
    const one = marked('spam', '2026-12-10T00:00:00Z');
    for (const [survivor, other, whose] of [
      [one, profile(), 'у другой записи'],
      [profile(), one, 'у этой записи'],
    ] as const) {
      const merged = mergedCustomerValues(survivor, other);
      expect(merged).toMatchObject({
        notCustomer: null,
        notCustomerNote: null,
        notCustomerAt: null,
        notCustomerBy: null,
      });
      expect(notCustomerDropped(survivor, other)).toBe(true);
      expect(mergeNoteText(survivor, other, merged)).toBe(
        `При объединении с другой записью не перенесено: отметка «Не клиент» (спам) — ${whose} её не было.`,
      );
    }
    expect(notCustomerDropped(profile(), profile())).toBe(false);
  });
});

const TAGS = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${prefix}${index}`);

describe('why two customers are not merged', () => {
  const other = (overrides: Partial<MergeSide>) => side({ id: 'b', ...overrides });

  it('says nothing against two different people in different channels', () => {
    expect(
      mergeRefusal(side({ channels: ['whatsapp'] }), other({ channels: ['instagram'] })),
    ).toBeNull();
  });

  it('refuses one and the same record', () => {
    expect(mergeRefusal(side(), side())).toBe('same');
  });

  it('refuses an erased customer on either side', () => {
    expect(mergeRefusal(side({ erasedAt: new Date() }), other({}))).toBe('erased');
    expect(mergeRefusal(side(), other({ erasedAt: new Date() }))).toBe('erased');
  });

  it('refuses a channel both have', () => {
    expect(
      mergeRefusal(
        side({ channels: ['whatsapp', 'instagram'] }),
        other({ channels: ['instagram'] }),
      ),
    ).toBe('channel');
  });

  it('refuses two different numbers, and takes one number twice', () => {
    expect(mergeRefusal(side({ phone: '1' }), other({ phone: '2' }))).toBe('phone');
    expect(mergeRefusal(side({ phone: '1' }), other({ phone: '1' }))).toBeNull();
    expect(mergeRefusal(side({ phone: '1' }), other({}))).toBeNull();
  });

  it('counts the tags together, each once, against the limit', () => {
    expect(
      mergeRefusal(
        side({ tags: TAGS('a', CUSTOMER_TAGS_MAX) }),
        other({ tags: TAGS('a', CUSTOMER_TAGS_MAX) }),
      ),
    ).toBeNull();
    expect(mergeRefusal(side({ tags: TAGS('a', CUSTOMER_TAGS_MAX) }), other({ tags: ['z'] }))).toBe(
      'tags',
    );
  });
});

describe('which open deal stays', () => {
  const EARLY = new Date('2026-01-01T00:00:00Z');
  const LATE = new Date('2026-02-01T00:00:00Z');
  const deal = (id: string, stage: DealStage, createdAt: Date): OpenDealRank => ({
    id,
    stage,
    createdAt,
  });
  const a = deal('a', 'lead', LATE);

  it('keeps the one further along the stages, either way round', () => {
    const b = deal('b', 'booked', LATE);
    expect(keptDeal(a, b)).toBe(b);
    expect(keptDeal(b, a)).toBe(b);
  });

  it('keeps the older one on the same stage', () => {
    const b = deal('b', 'lead', EARLY);
    expect(keptDeal(a, b)).toBe(b);
    expect(keptDeal(b, a)).toBe(b);
  });

  it('decides by the id when the moments are the same too', () => {
    const b = deal('b', 'lead', LATE);
    expect(keptDeal(a, b)).toBe(a);
    expect(keptDeal(b, a)).toBe(a);
  });
});

describe('the record that stays', () => {
  it('fills what it does not have from the other', () => {
    expect(
      mergedCustomerValues(
        profile({ name: 'Instagram-имя' }),
        profile({
          name: 'WhatsApp-имя',
          manualName: 'Айгуль',
          phone: '996555123456',
          language: 'ky',
          contactName: 'Из книги',
          whatsappName: 'Push',
        }),
      ),
    ).toMatchObject({
      name: 'Instagram-имя',
      manualName: 'Айгуль',
      phone: '996555123456',
      language: 'ky',
      contactName: 'Из книги',
      whatsappName: 'Push',
    });
  });

  it('keeps what it has', () => {
    expect(
      mergedCustomerValues(
        profile({ manualName: 'Своё', language: 'ru', source: 'ad', sourceNote: 'Весна' }),
        profile({ manualName: 'Чужое', language: 'ky', source: 'other', sourceNote: 'Осень' }),
      ),
    ).toMatchObject({ manualName: 'Своё', language: 'ru', source: 'ad', sourceNote: 'Весна' });
  });

  it('takes the words about the source with the source, or when the source is the same', () => {
    expect(
      mergedCustomerValues(profile(), profile({ source: 'ad', sourceNote: 'Весна' })),
    ).toMatchObject({ source: 'ad', sourceNote: 'Весна' });
    expect(
      mergedCustomerValues(
        profile({ source: 'ad' }),
        profile({ source: 'ad', sourceNote: 'Весна' }),
      ),
    ).toMatchObject({ source: 'ad', sourceNote: 'Весна' });
    expect(
      mergedCustomerValues(
        profile({ source: 'ad' }),
        profile({ source: 'referral', sourceNote: 'Сестра' }),
      ),
    ).toMatchObject({ source: 'ad', sourceNote: null });
  });

  it('keeps the earlier consent, and either one alone', () => {
    const early = new Date('2026-01-01T00:00:00Z');
    const late = new Date('2026-02-01T00:00:00Z');
    const consentOf = (a: Date | null, b: Date | null) =>
      mergedCustomerValues(profile({ consentAt: a }), profile({ consentAt: b })).consentAt;
    expect(consentOf(late, early)).toEqual(early);
    expect(consentOf(early, late)).toEqual(early);
    expect(consentOf(null, late)).toEqual(late);
    expect(consentOf(late, null)).toEqual(late);
    expect(consentOf(null, null)).toBeNull();
  });

  it('asks for the picture again only when the other had one and this one has not', () => {
    const checked = new Date('2026-01-01T00:00:00Z');
    expect(
      mergedCustomerValues(
        profile({ profileCheckedAt: checked }),
        profile({ avatarKey: 'whatsapp/avatars/b' }),
      ),
    ).toMatchObject({ profileCheckedAt: null });
    expect(
      mergedCustomerValues(
        profile({ avatarKey: 'whatsapp/avatars/a', profileCheckedAt: checked }),
        profile({ avatarKey: 'whatsapp/avatars/b' }),
      ),
    ).toMatchObject({ profileCheckedAt: checked });
  });

  it('keeps «AI не отвечает этому клиенту» when either record had it (stage 10, part 20)', () => {
    expect(mergedCustomerValues(profile(), profile({ aiOff: true })).aiOff).toBe(true);
    expect(mergedCustomerValues(profile({ aiOff: true }), profile()).aiOff).toBe(true);
    expect(mergedCustomerValues(profile(), profile()).aiOff).toBe(false);
  });
});

describe('the note of what did not move', () => {
  const textOf = (survivor: MergeProfile, other: MergeProfile) =>
    mergeNoteText(survivor, other, mergedCustomerValues(survivor, other));

  it('is not written when nothing is left behind', () => {
    expect(textOf(profile({ name: 'А' }), profile({ name: 'А', phone: '1' }))).toBeNull();
    expect(
      textOf(profile(), profile({ manualName: 'Б', source: 'ad', sourceNote: 'В' })),
    ).toBeNull();
  });

  it('names the names, the source and the words that did not move', () => {
    expect(
      textOf(
        profile({ name: 'А', manualName: 'Б', source: 'ad', sourceNote: 'В' }),
        profile({ name: 'Г', manualName: 'Д', source: 'referral', sourceNote: 'Е' }),
      ),
    ).toBe(
      'При объединении с другой записью не перенесено: имя в панели — Д; имя клиента — Г; источник — Рекомендация; уточнение источника — Е.',
    );
  });

  it('stays within the limit of a note, however long the values are', () => {
    const long = 'я'.repeat(1_000);
    const text = textOf(
      profile({ name: 'А', manualName: 'Б', source: 'ad', sourceNote: 'В' }),
      profile({ name: long, manualName: long, source: 'ad', sourceNote: long }),
    );
    expect(text).not.toBeNull();
    expect(text!.length).toBeLessThanOrEqual(2_000);
  });
});

/** The profile a manager writes (stage 10, part 46). */
describe('the profile of the record that stays', () => {
  it('keeps its own Instagram, e-mail, birthday and city, and fills the rest from the other', () => {
    const merged = mergedCustomerValues(
      profile({ instagram: 'mine', email: null, birthday: '1990-05-01', city: null }),
      profile({ instagram: 'theirs', email: 'a@b.kg', birthday: '1991-01-01', city: 'Ош' }),
    );
    expect(merged).toMatchObject({
      instagram: 'mine',
      email: 'a@b.kg',
      birthday: '1990-05-01',
      city: 'Ош',
    });
  });

  it('keeps every number of both, the main one of the record first and once', () => {
    expect(
      mergedCustomerValues(
        profile({ phone: '996555000001', extraPhones: ['996555000002'] }),
        profile({ phone: '996555000001', extraPhones: ['996555000003', '996555000002'] }),
      ).extraPhones,
    ).toEqual(['996555000002', '996555000003']);
    expect(
      mergedCustomerValues(
        profile(),
        profile({ phone: '996555000009', extraPhones: ['996555000008'] }),
      ).extraPhones,
    ).toEqual(['996555000008']);
  });

  it('stays in the archive only when both records were there', () => {
    const at = new Date('2026-12-01T08:00:00Z');
    expect(
      mergedCustomerValues(profile({ archivedAt: at }), profile({ archivedAt: at })).archivedAt,
    ).toEqual(at);
    expect(mergedCustomerValues(profile({ archivedAt: at }), profile()).archivedAt).toBeNull();
    expect(mergedCustomerValues(profile(), profile({ archivedAt: at })).archivedAt).toBeNull();
  });

  it('names the other Instagram, e-mail, birthday and city the record did not take', () => {
    const survivor = profile({
      instagram: 'mine',
      email: 'me@x.kg',
      birthday: '1990-05-01',
      city: 'Бишкек',
    });
    const other = profile({
      instagram: 'theirs',
      email: 'they@x.kg',
      birthday: '1991-01-01',
      city: 'Ош',
    });
    const text = mergeNoteText(survivor, other, mergedCustomerValues(survivor, other));
    expect(text).toContain('Instagram — theirs');
    expect(text).toContain('почта — they@x.kg');
    expect(text).toContain('день рождения — 1991-01-01');
    expect(text).toContain('город — Ош');
  });
});
