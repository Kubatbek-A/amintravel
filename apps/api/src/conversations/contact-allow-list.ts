import { Injectable } from '@nestjs/common';
import type { Db, Tx } from '../db/client.js';
import type { Channel, IdentityKind } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';

/** How a channel names a contact: `{ kind: 'phone', externalId: '996555123456' }`. */
export interface ContactIdentity {
  kind: IdentityKind;
  externalId: string;
}

/**
 * Which contacts the platform deals with at all (stage 3 plan, section 3: the owner's own WhatsApp
 * number is connected for testing). WhatsApp: a contact one of whose identities is a number of the
 * setting `whatsapp.allowedNumbers`; a LID alone is not enough — the channel resolves the LIDs of
 * the listed numbers itself and names both. An empty list admits nobody.
 *
 * The list is the one stored now (SettingsService.current), read for every check: a number taken
 * off it gets nothing more from the next check on, in every process (stage 3, part 3; before, the
 * cache let it through for up to a minute). A database that cannot be read is an error, never the
 * list read before: the caller writes and sends nothing, and its job is retried. A caller inside a
 * transaction passes it (`executor`): the list is read through it, not through a second connection
 * of the pool (SettingsService.current).
 */
@Injectable()
export class ContactAllowList {
  constructor(private readonly settings: SettingsService) {}

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    return (await this.listedNumbers(channel, identities, executor)).length > 0;
  }

  /**
   * The numbers of the contact that are on the list, in the order given: the only ones a message
   * may be sent to (a customer may have another number, not listed). None: the contact is refused.
   */
  async listedNumbers(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<string[]> {
    return listedIn(identities, await this.#list(channel, executor));
  }

  /**
   * Which of several contacts are on the list, by the rule of listedNumbers, the list read once:
   * the keys of `contacts` (the ids of customers, say) with a listed number. The «Диалоги» section
   * tells by it whether a reply can go to a conversation (stage 3, part 7: one rule, one place).
   */
  async listedContacts<K>(
    channel: Channel,
    contacts: ReadonlyMap<K, readonly ContactIdentity[]>,
    executor?: Db | Tx,
  ): Promise<Set<K>> {
    const list = await this.#list(channel, executor);
    return new Set(
      [...contacts]
        .filter(([, identities]) => listedIn(identities, list).length > 0)
        .map(([key]) => key),
    );
  }

  /** The list of the channel as it is stored now. */
  #list(channel: Channel, executor?: Db | Tx): Promise<readonly string[]> {
    switch (channel) {
      case 'whatsapp':
        return this.settings.current('whatsapp.allowedNumbers', executor);
    }
  }
}

/** The numbers among the identities that are on the list, in the order given, once each; no LID. */
function listedIn(identities: readonly ContactIdentity[], list: readonly string[]): string[] {
  return [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'phone')
        .map((identity) => identity.externalId)
        .filter((number) => list.includes(number)),
    ),
  ];
}
