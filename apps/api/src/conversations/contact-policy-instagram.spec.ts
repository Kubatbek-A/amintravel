import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  ContactPolicy,
  ruleAddresses,
  ruleHasChats,
  type ContactIdentity,
} from './contact-policy.js';

const INSTAGRAM = {
  DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin',
  INSTAGRAM_APP_SECRET: '0123456789abcdef0123456789abcdef',
  INSTAGRAM_VERIFY_TOKEN: 'verify-token-0123456789abcdef',
  INSTAGRAM_ACCESS_TOKEN: 'IGAAtest-access-token-0123456789abcdef',
  INSTAGRAM_ACCOUNT_ID: '17841400000000000',
};

const settings = () =>
  new SettingsService({ load: () => Promise.resolve([]) }, { warn: () => undefined });

function policyOf(env: Record<string, string>): ContactPolicy {
  return new ContactPolicy(settings(), loadConfig(env));
}

const listedPerson: ContactIdentity[] = [
  { kind: 'instagram', externalId: '1234567890' },
  { kind: 'instagram_username', externalId: 'second.account' },
];

describe('the rule of Instagram contacts', () => {
  it('admits a contact whose username is listed, its addresses being its IGSIDs', async () => {
    const policy = policyOf({ ...INSTAGRAM, INSTAGRAM_ALLOWED_USERNAMES: '@Second.Account' });

    expect(await policy.admits('instagram', listedPerson)).toBe(true);
    expect(await policy.listedNumbers('instagram', listedPerson)).toEqual(['1234567890']);
    expect(await policy.cachedRule('instagram')).toEqual({
      kind: 'usernames',
      usernames: ['second.account'],
    });
  });

  it('refuses a contact whose username is not listed, and one without a username', async () => {
    const policy = policyOf({ ...INSTAGRAM, INSTAGRAM_ALLOWED_USERNAMES: 'someone.else' });

    expect(await policy.admits('instagram', listedPerson)).toBe(false);
    expect(
      await policy.admits('instagram', [{ kind: 'instagram', externalId: '1234567890' }]),
    ).toBe(false);
  });

  it('never takes an IGSID spelled like a listed username', () => {
    expect(
      ruleAddresses({ kind: 'usernames', usernames: ['1234567890'] }, [
        { kind: 'instagram', externalId: '1234567890' },
      ]),
    ).toEqual([]);
  });

  it('admits nobody while the list is empty, or Instagram is not connected', async () => {
    for (const policy of [
      policyOf(INSTAGRAM),
      policyOf({
        DATABASE_URL: INSTAGRAM.DATABASE_URL,
        INSTAGRAM_ALLOWED_USERNAMES: 'second.account',
      }),
      new ContactPolicy(settings()),
    ]) {
      expect(await policy.admits('instagram', listedPerson)).toBe(false);
      expect(ruleHasChats(await policy.rule('instagram'))).toBe(false);
    }
  });

  it('admits everyone with an IGSID with `*`, with or without a username', async () => {
    const policy = policyOf({ ...INSTAGRAM, INSTAGRAM_ALLOWED_USERNAMES: ' * ' });
    const nameless: ContactIdentity[] = [{ kind: 'instagram', externalId: '1234567891' }];

    expect(await policy.rule('instagram')).toEqual({ kind: 'everyone' });
    expect(ruleHasChats(await policy.rule('instagram'))).toBe(true);
    expect(await policy.listedNumbers('instagram', listedPerson)).toEqual(['1234567890']);
    expect(await policy.listedNumbers('instagram', nameless)).toEqual(['1234567891']);
    expect(await policy.admits('instagram', [{ kind: 'phone', externalId: '996555000001' }])).toBe(
      false,
    );
    expect(() =>
      loadConfig({ ...INSTAGRAM, INSTAGRAM_ALLOWED_USERNAMES: 'second.account,*' }),
    ).toThrow(/\* alone/);
  });

  it('does not let a WhatsApp number through the rule of Instagram', async () => {
    const policy = policyOf({ ...INSTAGRAM, INSTAGRAM_ALLOWED_USERNAMES: 'second.account' });

    expect(await policy.admits('instagram', [{ kind: 'phone', externalId: '996555000001' }])).toBe(
      false,
    );
  });
});
