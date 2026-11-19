import { Inject, Injectable, Optional } from '@nestjs/common';
import { type AppConfig, instagramAllowedUsernamesOf } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Db, Tx } from '../db/client.js';
import type { Channel, IdentityKind } from '../db/schema.js';
import { SettingsService } from '../settings/settings.service.js';

/** How a channel names a contact: `{ kind: 'phone', externalId: '996555123456' }`. */
export interface ContactIdentity {
  kind: IdentityKind;
  externalId: string;
}

/**
 * The rule of a channel's contacts, as the settings give it (stage 6, part 5): `list` — only the
 * numbers of `whatsapp.allowedNumbers` («Отвечать всем» off: the owner's personal number, stages
 * 3–6); `all` — every person's chat but the numbers of `whatsapp.excludedNumbers` («Отвечать всем»
 * on: the agency's working number); `usernames` — Instagram's: only the people of the usernames
 * of INSTAGRAM_ALLOWED_USERNAMES (stage 7, the quick test; lower case, without `@`); `everyone` —
 * Instagram's with INSTAGRAM_ALLOWED_USERNAMES=`*`: every person who writes to the account.
 */
export type ContactRule =
  | { kind: 'list'; numbers: readonly string[] }
  | { kind: 'all'; excluded: readonly string[] }
  | InstagramRule;

/** The rule of Instagram's contacts: a list of usernames, or everyone (`*`). */
export type InstagramRule =
  { kind: 'usernames'; usernames: readonly string[] } | { kind: 'everyone' };

/** The rule of WhatsApp's contacts: a list of numbers, or «Отвечать всем». */
export type WhatsAppRule = Exclude<ContactRule, InstagramRule>;

/** Whether the rule has any chat at all: a list with a number or a name in it, or «Отвечать всем». */
export function ruleHasChats(rule: ContactRule): boolean {
  switch (rule.kind) {
    case 'all':
    case 'everyone':
      return true;
    case 'list':
      return rule.numbers.length > 0;
    case 'usernames':
      return rule.usernames.length > 0;
  }
}

/**
 * Whether a person's chat by this number is the platform's: listed, or not excluded. Instagram's
 * rule has no numbers: none is.
 */
export function ruleAdmitsNumber(rule: ContactRule, number: string): boolean {
  switch (rule.kind) {
    case 'list':
      return rule.numbers.includes(number);
    case 'all':
      return !rule.excluded.includes(number);
    case 'usernames':
    case 'everyone':
      return false;
  }
}

/**
 * Where a message to the contact may go, in the order given, once each; none — the contact is
 * refused. The list: its numbers that are listed — never a LID (the channel resolves the LIDs of
 * the listed numbers itself and names both). «Отвечать всем»: its numbers, none of them excluded
 * (one excluded number refuses the contact), or — for a contact known by its LID alone (spec,
 * section 8: a customer without a number) — the chat of its LID as WhatsApp names it (`<lid>@lid`).
 * A contact without any identity has nowhere to go under either rule: an erased customer has none
 * (stage 6, part 4). Instagram's rule: the contact's IGSIDs (`instagram`) when one of its usernames
 * (`instagram_username`) is listed, none otherwise; everyone (`*`): its IGSIDs, whatever its
 * username or without one.
 */
export function ruleAddresses(rule: ContactRule, identities: readonly ContactIdentity[]): string[] {
  if (rule.kind === 'usernames' || rule.kind === 'everyone') {
    const listed =
      rule.kind === 'everyone' ||
      identities.some(
        (identity) =>
          identity.kind === 'instagram_username' && rule.usernames.includes(identity.externalId),
      );
    if (!listed) return [];
    return [
      ...new Set(
        identities
          .filter((identity) => identity.kind === 'instagram')
          .map((identity) => identity.externalId),
      ),
    ];
  }
  const numbers = [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'phone')
        .map((identity) => identity.externalId),
    ),
  ];
  if (rule.kind === 'list') return numbers.filter((number) => rule.numbers.includes(number));
  if (numbers.some((number) => rule.excluded.includes(number))) return [];
  if (numbers.length > 0) return numbers;
  return [
    ...new Set(
      identities
        .filter((identity) => identity.kind === 'lid')
        .map((identity) => `${identity.externalId}@lid`),
    ),
  ];
}

/** Whether the platform deals with the contact at all: it has somewhere to go (ruleAddresses). */
export function ruleAdmits(rule: ContactRule, identities: readonly ContactIdentity[]): boolean {
  return ruleAddresses(rule, identities).length > 0;
}

/**
 * Which contacts the platform deals with at all — one rule in one place (stage 6, part 5; before,
 * the allow-list of stage 3, `ContactAllowList`): ContactRule. Every place that stores, queues,
 * fetches, transcribes, describes, answers or sends anything of a contact asks it.
 *
 * The rule is the one stored now (SettingsService.current), read for every check: a number taken
 * off the list, an exception added or «Отвечать всем» switched off gets nothing more from the next
 * check on, in every process (stage 3, part 3). A database that cannot be read is an error, never
 * the rule read before: the caller writes and sends nothing, and its job is retried. A caller inside
 * a transaction passes it (`executor`): the rule is read through it, not through a second
 * connection of the pool. «Отвечать всем» is on only when it is stored as `true`.
 *
 * The webhook alone reads the rule from the cache of the settings (`cachedRule`, within the cache
 * period of SettingsService): it answers WAHA at once and must not ask the database per event; the
 * worker checks every event it stores again by the rule stored now.
 *
 * Instagram's rule is not a setting: it is the list of usernames of the environment
 * (INSTAGRAM_ALLOWED_USERNAMES, stage 7, the quick test) — a name taken off it stops everything for
 * that contact from the restart on; `*` admits everyone (`everyone`). Without the configuration (a
 * WhatsApp-only helper builds the policy over the settings alone), or while Instagram is not
 * connected, the list is empty.
 */
@Injectable()
export class ContactPolicy {
  readonly #instagram: InstagramRule;

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(APP_CONFIG) config?: AppConfig,
  ) {
    const usernames = config === undefined ? [] : instagramAllowedUsernamesOf(config);
    this.#instagram = usernames === 'all' ? { kind: 'everyone' } : { kind: 'usernames', usernames };
  }

  /** The rule of the channel as it is stored now. */
  async rule(channel: 'whatsapp', executor?: Db | Tx): Promise<WhatsAppRule>;
  async rule(channel: Channel, executor?: Db | Tx): Promise<ContactRule>;
  async rule(channel: Channel, executor?: Db | Tx): Promise<ContactRule> {
    switch (channel) {
      case 'whatsapp':
        return (await this.settings.current('whatsapp.answerAll', executor)) === true
          ? {
              kind: 'all',
              excluded: await this.settings.current('whatsapp.excludedNumbers', executor),
            }
          : {
              kind: 'list',
              numbers: await this.settings.current('whatsapp.allowedNumbers', executor),
            };
      case 'instagram':
        return this.#instagram;
    }
  }

  /** The rule of the channel as the cache of the settings has it: for the webhook only. */
  async cachedRule(channel: 'whatsapp'): Promise<WhatsAppRule>;
  async cachedRule(channel: Channel): Promise<ContactRule>;
  async cachedRule(channel: Channel): Promise<ContactRule> {
    switch (channel) {
      case 'whatsapp':
        return (await this.settings.get('whatsapp.answerAll')) === true
          ? { kind: 'all', excluded: await this.settings.get('whatsapp.excludedNumbers') }
          : { kind: 'list', numbers: await this.settings.get('whatsapp.allowedNumbers') };
      case 'instagram':
        return this.#instagram;
    }
  }

  /**
   * Whether the contact is one of the agency's regular customers (stage 10, part 20): one of its
   * numbers is in `whatsapp.regularNumbers` as stored now (`current`, as the rule). WhatsApp's
   * only: Instagram names no number — a regular customer there is marked in the card.
   */
  async regular(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    if (channel !== 'whatsapp') return false;
    const numbers = await this.settings.current('whatsapp.regularNumbers', executor);
    return identities.some(
      (identity) => identity.kind === 'phone' && numbers.includes(identity.externalId),
    );
  }

  /** True when the channel may store, queue and answer anything of this contact. */
  async admits(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<boolean> {
    return ruleAdmits(await this.rule(channel, executor), identities);
  }

  /**
   * Where a message to the contact may go (ruleAddresses): its numbers the rule admits — a
   * customer may have another number, not listed — or the chat of its LID for a contact known by
   * its LID alone while «Отвечать всем» is on. None: the contact is refused.
   */
  async listedNumbers(
    channel: Channel,
    identities: readonly ContactIdentity[],
    executor?: Db | Tx,
  ): Promise<string[]> {
    return ruleAddresses(await this.rule(channel, executor), identities);
  }

  /**
   * Which of several contacts the platform deals with, the rule read once: the keys of `contacts`
   * (the ids of customers, say) it admits. The «Диалоги» section tells by it whether a reply can go
   * to a conversation (stage 3, part 7: one rule, one place).
   */
  async listedContacts<K>(
    channel: Channel,
    contacts: ReadonlyMap<K, readonly ContactIdentity[]>,
    executor?: Db | Tx,
  ): Promise<Set<K>> {
    const rule = await this.rule(channel, executor);
    return new Set(
      [...contacts].filter(([, identities]) => ruleAdmits(rule, identities)).map(([key]) => key),
    );
  }
}
