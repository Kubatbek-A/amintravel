import {
  CUSTOMER_TAGS_MAX,
  type CustomerMergeRefusal,
  DEAL_STAGES,
  type DealStage,
} from '@amin/contracts';
import { NOT_CUSTOMER_WORDS } from '../conversations/system-notes.js';
import type { customers } from '../db/schema.js';

/*
 * What a merge of two customers decides (stage 8, part 9; the spec of the CRM, section 11.3), with
 * nothing but values: the preview and the transaction ask the same questions.
 */

/** A customer as the refusals need it. */
export interface MergeSide {
  id: string;
  erasedAt: Date | null;
  phone: string | null;
  /** Of the conversations and of the identities both. */
  channels: readonly string[];
  tags: readonly string[];
}

/** Why these two are not merged; null — they may be. Checked again under the locks. */
export function mergeRefusal(survivor: MergeSide, other: MergeSide): CustomerMergeRefusal | null {
  if (survivor.id === other.id) return 'same';
  if (survivor.erasedAt !== null || other.erasedAt !== null) return 'erased';
  if (survivor.channels.some((channel) => other.channels.includes(channel))) return 'channel';
  if (survivor.phone !== null && other.phone !== null && survivor.phone !== other.phone) {
    return 'phone';
  }
  if (new Set([...survivor.tags, ...other.tags]).size > CUSTOMER_TAGS_MAX) return 'tags';
  return null;
}

/** An open deal as the choice needs it. */
export interface OpenDealRank {
  id: string;
  stage: DealStage;
  createdAt: Date;
}

const rankOf = (stage: DealStage) => DEAL_STAGES.indexOf(stage as (typeof DEAL_STAGES)[number]);

/** The open deal that stays (section 11.3): further along the stages, then older, then by id. */
export function keptDeal<T extends OpenDealRank>(a: T, b: T): T {
  const rank = rankOf(a.stage) - rankOf(b.stage);
  if (rank !== 0) return rank > 0 ? a : b;
  const age = a.createdAt.getTime() - b.createdAt.getTime();
  if (age !== 0) return age < 0 ? a : b;
  return a.id < b.id ? a : b;
}

/** The fields of a record that a merge reads. */
export type MergeProfile = Pick<
  typeof customers.$inferSelect,
  | 'name'
  | 'manualName'
  | 'phone'
  | 'language'
  | 'consentAt'
  | 'contactName'
  | 'whatsappName'
  | 'avatarKey'
  | 'profileCheckedAt'
  | 'source'
  | 'sourceNote'
  | 'aiOff'
  | 'instagram'
  | 'extraPhones'
  | 'email'
  | 'birthday'
  | 'city'
  | 'archivedAt'
  | 'notCustomer'
  | 'notCustomerNote'
  | 'notCustomerAt'
  | 'notCustomerBy'
>;

/** What the record that stays is written with. The picture stays its own (the plan of part 9). */
export type MergedValues = Omit<MergeProfile, 'avatarKey'>;

function earlierOf(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b;
  if (b === null) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

/** The numbers after the main one of the record that stays: its own, then the other's. */
function mergedExtraPhones(survivor: MergeProfile, other: MergeProfile): string[] {
  const main = survivor.phone ?? other.phone;
  const all = [
    ...(survivor.phone === null ? [] : [survivor.phone]),
    ...survivor.extraPhones,
    ...(other.phone === null ? [] : [other.phone]),
    ...other.extraPhones,
  ];
  return [...new Set(all)].filter((phone) => phone !== main);
}

/**
 * «Не клиент» of one record, the other a customer (stage 10, part 106): the record that stays is a
 * customer, the mark goes — a contact who is not a customer would get the other's open deal.
 */
export function notCustomerDropped(
  survivor: Pick<MergeProfile, 'notCustomer'>,
  other: Pick<MergeProfile, 'notCustomer'>,
): boolean {
  return (survivor.notCustomer === null) !== (other.notCustomer === null);
}

/** The record that stays: what it has, then what the other has. */
export function mergedCustomerValues(survivor: MergeProfile, other: MergeProfile): MergedValues {
  const sameSource = survivor.source === null || survivor.source === other.source;
  // «Не клиент» (stage 10, part 106): only when both were; then as the record that stays has it.
  const notCustomer = survivor.notCustomer !== null && other.notCustomer !== null;
  return {
    name: survivor.name ?? other.name,
    manualName: survivor.manualName ?? other.manualName,
    phone: survivor.phone ?? other.phone,
    language: survivor.language ?? other.language,
    consentAt: earlierOf(survivor.consentAt, other.consentAt),
    contactName: survivor.contactName ?? other.contactName,
    whatsappName: survivor.whatsappName ?? other.whatsappName,
    // The other's picture is a file under its id: the job asks WhatsApp again for this customer.
    profileCheckedAt:
      survivor.avatarKey === null && other.avatarKey !== null ? null : survivor.profileCheckedAt,
    source: survivor.source ?? other.source,
    sourceNote: sameSource ? (survivor.sourceNote ?? other.sourceNote) : survivor.sourceNote,
    // «AI не отвечает этому клиенту» (stage 10, part 20): a regular customer of either record.
    aiOff: survivor.aiOff || other.aiOff,
    // The profile a manager writes (stage 10, part 46): the record's own, then the other's; every
    // number of both (the main one of the record first); archived only when both were.
    instagram: survivor.instagram ?? other.instagram,
    extraPhones: mergedExtraPhones(survivor, other),
    email: survivor.email ?? other.email,
    birthday: survivor.birthday ?? other.birthday,
    city: survivor.city ?? other.city,
    archivedAt:
      survivor.archivedAt !== null && other.archivedAt !== null ? survivor.archivedAt : null,
    notCustomer: notCustomer ? survivor.notCustomer : null,
    notCustomerNote: notCustomer ? survivor.notCustomerNote : null,
    notCustomerAt: notCustomer ? survivor.notCustomerAt : null,
    notCustomerBy: notCustomer ? survivor.notCustomerBy : null,
  };
}

/** The same words as the panel's. */
const SOURCE_WORDS: Record<NonNullable<MergeProfile['source']>, string> = {
  ad: 'Реклама',
  referral: 'Рекомендация',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  repeat: 'Повторный',
  other: 'Другое',
  call: 'Звонок',
  office: 'Офис',
};

/** Any value of a customer in the note: the note keeps within its own limit of 2 000. */
const NOTE_VALUE_MAX = 300;

const cut = (value: string) => value.slice(0, NOTE_VALUE_MAX);

/**
 * The note of what the merge did not move: a manager's name, a name, a source or its words the
 * other had and the record does not take. Null when nothing is left behind. An erasure removes it
 * with the other notes.
 */
export function mergeNoteText(
  survivor: MergeProfile,
  other: MergeProfile,
  merged: MergedValues,
): string | null {
  const left: string[] = [];
  const differs = (mine: string | null, theirs: string | null): theirs is string =>
    theirs !== null && mine !== theirs;
  if (differs(merged.manualName, other.manualName)) {
    left.push(`имя в панели — ${cut(other.manualName)}`);
  }
  if (differs(merged.name, other.name)) left.push(`имя клиента — ${cut(other.name)}`);
  if (other.source !== null && merged.source !== other.source) {
    left.push(`источник — ${SOURCE_WORDS[other.source]}`);
  }
  if (differs(merged.sourceNote, other.sourceNote)) {
    left.push(`уточнение источника — ${cut(other.sourceNote)}`);
  }
  if (differs(merged.instagram, other.instagram)) left.push(`Instagram — ${cut(other.instagram)}`);
  if (differs(merged.email, other.email)) left.push(`почта — ${cut(other.email)}`);
  if (differs(merged.birthday, other.birthday)) left.push(`день рождения — ${other.birthday}`);
  if (differs(merged.city, other.city)) left.push(`город — ${cut(other.city)}`);
  // «Не клиент» of one record only (stage 10, part 106): the record that stays is a customer.
  const kind = survivor.notCustomer ?? other.notCustomer;
  if (notCustomerDropped(survivor, other) && kind !== null) {
    const whose = survivor.notCustomer === null ? 'у этой записи' : 'у другой записи';
    left.push(`отметка «Не клиент» (${NOT_CUSTOMER_WORDS[kind]}) — ${whose} её не было`);
  }
  return left.length === 0
    ? null
    : `При объединении с другой записью не перенесено: ${left.join('; ')}.`;
}
