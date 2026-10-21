import { describe, expect, it } from 'vitest';
import type { StoredSetting } from '../settings/settings-store.js';
import { SettingsService } from '../settings/settings.service.js';
import { ContactPolicy, type ContactIdentity } from './contact-policy.js';

const LISTED = '996555000001';

/** The allow-list over settings read from `load` (the database, in the application). */
function allowListOver(load: () => Promise<StoredSetting[]>): ContactPolicy {
  return new ContactPolicy(new SettingsService({ load }, { warn: () => undefined }));
}
const listing = (numbers: unknown) =>
  allowListOver(() => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]));

describe('the allow-list of contacts', () => {
  it('admits a WhatsApp contact whose number is on the list, with or without its LID', async () => {
    const allowList = listing([LISTED, '77012345678']);

    expect(await allowList.admits('whatsapp', [{ kind: 'phone', externalId: LISTED }])).toBe(true);
    expect(
      await allowList.admits('whatsapp', [
        { kind: 'lid', externalId: '123456789012345' },
        { kind: 'phone', externalId: '77012345678' },
      ]),
    ).toBe(true);
  });

  it('refuses a number that is not on the list', async () => {
    expect(
      await listing([LISTED]).admits('whatsapp', [{ kind: 'phone', externalId: '996555000002' }]),
    ).toBe(false);
  });

  it('refuses a LID alone, even one spelled like a listed number', async () => {
    expect(await listing([LISTED]).admits('whatsapp', [{ kind: 'lid', externalId: LISTED }])).toBe(
      false,
    );
  });

  it('admits nobody while the list is empty, as it is by default', async () => {
    const contact = [{ kind: 'phone', externalId: LISTED }] as const;

    expect(await listing([]).admits('whatsapp', contact)).toBe(false);
    expect(await allowListOver(() => Promise.resolve([])).admits('whatsapp', contact)).toBe(false);
  });

  it('fails rather than admit when the settings cannot be read', async () => {
    const allowList = allowListOver(() => Promise.reject(new Error('database down')));

    await expect(
      allowList.admits('whatsapp', [{ kind: 'phone', externalId: LISTED }]),
    ).rejects.toThrow('database down');
  });

  it('reads the list stored now for every check: a number taken off it is refused at once', async () => {
    let numbers: string[] = [LISTED];
    const allowList = allowListOver(() =>
      Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]),
    );
    const contact = [{ kind: 'phone', externalId: LISTED }] as const;
    expect(await allowList.admits('whatsapp', contact)).toBe(true);

    numbers = [];

    expect(await allowList.admits('whatsapp', contact)).toBe(false);
  });

  it('names only the listed numbers of a contact, once each, never a LID', async () => {
    const allowList = listing([LISTED, '77012345678']);

    expect(
      await allowList.listedNumbers('whatsapp', [
        { kind: 'phone', externalId: '996555000002' },
        { kind: 'lid', externalId: LISTED },
        { kind: 'phone', externalId: '77012345678' },
        { kind: 'phone', externalId: '77012345678' },
      ]),
    ).toEqual(['77012345678']);
  });

  it('tells which of several contacts are on the list, by the same rule, reading it once', async () => {
    let reads = 0;
    const allowList = allowListOver(() => {
      reads += 1;
      return Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [LISTED] }]);
    });

    const listed = await allowList.listedContacts(
      'whatsapp',
      new Map<string, ContactIdentity[]>([
        ['by number', [{ kind: 'phone', externalId: LISTED }]],
        ['by a LID alone', [{ kind: 'lid', externalId: LISTED }]],
        ['not listed', [{ kind: 'phone', externalId: '996555000002' }]],
        ['nothing known', []],
      ]),
    );

    expect([...listed]).toEqual(['by number']);
    // Once for all the contacts: the switch «Отвечать всем», then the list (stage 6, part 5).
    expect(reads).toBe(2);
  });

  it('admits nobody when the stored list does not pass its schema', async () => {
    expect(
      await listing(['+996555000001']).admits('whatsapp', [{ kind: 'phone', externalId: LISTED }]),
    ).toBe(false);
  });
});
