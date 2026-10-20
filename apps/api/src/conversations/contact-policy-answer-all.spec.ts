import { describe, expect, it } from 'vitest';
import type { StoredSetting } from '../settings/settings-store.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  type ContactIdentity,
  ContactPolicy,
  ruleAddresses,
  ruleAdmits,
  ruleAdmitsNumber,
  ruleHasChats,
} from './contact-policy.js';

const CUSTOMER = '996555000001';
const EXCLUDED = '996555000002';
const LID = '123456789012345';

/** The policy over settings read from `load` (the database, in the application). */
function policyOver(load: () => Promise<StoredSetting[]>): ContactPolicy {
  return new ContactPolicy(new SettingsService({ load }, { warn: () => undefined }));
}
/** «Отвечать всем» on, with these exceptions (and an allow-list that is no longer read). */
const answeringAll = (excluded: string[], allowed: string[] = []) =>
  policyOver(() =>
    Promise.resolve([
      { key: 'whatsapp.answerAll', value: true },
      { key: 'whatsapp.excludedNumbers', value: excluded },
      { key: 'whatsapp.allowedNumbers', value: allowed },
    ]),
  );
const byNumber = (number: string): ContactIdentity[] => [{ kind: 'phone', externalId: number }];

/** «Отвечать всем» (stage 6, part 5): every person's chat but the exceptions. */
describe('the policy of contacts while «Отвечать всем» is on', () => {
  it('admits any contact, by its number or by its LID alone, whatever the allow-list says', async () => {
    const policy = answeringAll([EXCLUDED], [EXCLUDED]);

    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(true);
    expect(await policy.admits('whatsapp', [{ kind: 'lid', externalId: LID }])).toBe(true);
    expect(
      await policy.admits('whatsapp', [
        { kind: 'phone', externalId: CUSTOMER },
        { kind: 'lid', externalId: LID },
      ]),
    ).toBe(true);
  });

  it('refuses an excluded number, also with its LID, and a contact without any identity', async () => {
    const policy = answeringAll([EXCLUDED]);

    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);
    expect(
      await policy.admits('whatsapp', [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: EXCLUDED },
      ]),
    ).toBe(false);
    // An erased customer has no identities (stage 6, part 4): nothing goes to it.
    expect(await policy.admits('whatsapp', [])).toBe(false);
    expect(await policy.listedNumbers('whatsapp', [])).toEqual([]);
  });

  it('sends to the numbers of a contact, or to the chat of its LID when it has no number', async () => {
    const policy = answeringAll([EXCLUDED]);

    expect(
      await policy.listedNumbers('whatsapp', [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: CUSTOMER },
        { kind: 'phone', externalId: CUSTOMER },
      ]),
    ).toEqual([CUSTOMER]);
    expect(await policy.listedNumbers('whatsapp', [{ kind: 'lid', externalId: LID }])).toEqual([
      `${LID}@lid`,
    ]);
    expect(await policy.listedNumbers('whatsapp', byNumber(EXCLUDED))).toEqual([]);
  });

  it('tells which of several contacts it deals with, reading the settings once per key', async () => {
    let reads = 0;
    const policy = policyOver(() => {
      reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]);
    });

    const listed = await policy.listedContacts(
      'whatsapp',
      new Map<string, ContactIdentity[]>([
        ['by number', byNumber(CUSTOMER)],
        ['by a LID alone', [{ kind: 'lid', externalId: LID }]],
        ['excluded', byNumber(EXCLUDED)],
        ['nothing known', []],
      ]),
    );

    expect([...listed]).toEqual(['by number', 'by a LID alone']);
    expect(reads).toBe(2);
  });

  it('reads the rule stored now for every check: switched off, only the allow-list counts', async () => {
    let answerAll = true;
    const policy = policyOver(() =>
      Promise.resolve([
        { key: 'whatsapp.answerAll', value: answerAll },
        { key: 'whatsapp.allowedNumbers', value: [EXCLUDED] },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]),
    );
    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(true);
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);

    answerAll = false;

    expect(await policy.admits('whatsapp', byNumber(CUSTOMER))).toBe(false);
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(true);
    expect(await policy.rule('whatsapp')).toEqual({ kind: 'list', numbers: [EXCLUDED] });
  });

  it('takes «Отвечать всем» as on only when it is stored as true', async () => {
    // A stand-in of the settings that answers every key with a list (tests of earlier stages).
    const policy = new ContactPolicy({
      current: () => Promise.resolve([CUSTOMER]),
    } as unknown as SettingsService);

    expect(await policy.rule('whatsapp')).toEqual({ kind: 'list', numbers: [CUSTOMER] });
    expect(await policy.admits('whatsapp', byNumber(EXCLUDED))).toBe(false);
  });

  it('gives the webhook the same rule from the cache of the settings', async () => {
    let reads = 0;
    const policy = policyOver(() => {
      reads += 1;
      return Promise.resolve([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [EXCLUDED] },
      ]);
    });

    expect(await policy.cachedRule('whatsapp')).toEqual({ kind: 'all', excluded: [EXCLUDED] });
    expect(await policy.cachedRule('whatsapp')).toEqual({ kind: 'all', excluded: [EXCLUDED] });
    expect(reads).toBe(1);
  });
});

describe('the rule of contacts', () => {
  it('admits a number by the list, or unless excluded', () => {
    expect(ruleAdmitsNumber({ kind: 'list', numbers: [CUSTOMER] }, CUSTOMER)).toBe(true);
    expect(ruleAdmitsNumber({ kind: 'list', numbers: [CUSTOMER] }, EXCLUDED)).toBe(false);
    expect(ruleAdmitsNumber({ kind: 'all', excluded: [EXCLUDED] }, CUSTOMER)).toBe(true);
    expect(ruleAdmitsNumber({ kind: 'all', excluded: [EXCLUDED] }, EXCLUDED)).toBe(false);
  });

  it('has chats with a listed number, or answering all, and none with an empty list', () => {
    expect(ruleHasChats({ kind: 'list', numbers: [] })).toBe(false);
    expect(ruleHasChats({ kind: 'list', numbers: [CUSTOMER] })).toBe(true);
    expect(ruleHasChats({ kind: 'all', excluded: [] })).toBe(true);
  });

  it('never names a LID by the list, as before «Отвечать всем»', () => {
    const rule = { kind: 'list', numbers: [CUSTOMER] } as const;

    expect(ruleAdmits(rule, [{ kind: 'lid', externalId: LID }])).toBe(false);
    expect(
      ruleAddresses(rule, [
        { kind: 'lid', externalId: LID },
        { kind: 'phone', externalId: CUSTOMER },
      ]),
    ).toEqual([CUSTOMER]);
  });
});
