import * as z from 'zod';
import { PhoneNumberSchema } from './phone-numbers.js';

/*
 * Settings an administrator changes in the «Настройки» section, applied without a release (spec,
 * section 4 «Настройки»). Every setting is described here once, for the API and the admin panel
 * alike: its key, its group, the schema with the allowed range, the default and what the panel
 * needs to draw its input. The database keeps only the values an administrator changed and the
 * log of changes; a key without a stored value has its default.
 *
 * Adding a setting: an entry in SETTINGS built with one of the helpers below (a new group: an
 * entry in SETTING_GROUPS as well), and its label and hint in the admin panel's `ru.ts`
 * (`settings.items`, then `settings.groups` for a new group); a test of the panel checks that
 * every key and group has them. A key removed from SETTINGS leaves its stored value unused:
 * reading ignores keys it does not know.
 */

/** Groups in the order the «Настройки» section shows them. Later stages add theirs (AI, …). */
export const SETTING_GROUPS = ['search', 'business', 'whatsapp', 'watchdog'] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** What the number of an integer setting counts; the panel names the unit. */
export const SETTING_UNITS = ['seconds', 'minutes', 'mebibytes', 'count'] as const;
export type SettingUnit = (typeof SETTING_UNITS)[number];

/**
 * Currencies a som rate can be set for: the ones the suppliers quote prices in (SAMO operators
 * of the region: US dollars, euros, roubles, tenge). Another one is a code change: the rates of
 * a currency outside this list would never be read.
 */
export const KGS_RATE_CURRENCIES = ['USD', 'EUR', 'RUB', 'KZT'] as const;
export type KgsRateCurrency = (typeof KGS_RATE_CURRENCIES)[number];
/** Som for one unit of a currency: from a hundredth of a tiyin to ten thousand som. */
export const KGS_RATE_MIN = 0.0001;
export const KGS_RATE_MAX = 10_000;
/** Decimals a rate may have: a bank publishes the rate of tenge as 0.1727. */
export const KGS_RATE_FRACTION_DIGITS = 4;
/** Som per unit of each currency that has a rate; a currency without one gets no som price. */
export type KgsRates = Partial<Record<KgsRateCurrency, number>>;

/**
 * The most numbers the allow-list of WhatsApp takes: the test numbers of stage 3, not an address
 * book (stage 3 plan, section 3).
 */
export const ALLOWED_NUMBERS_MAX = 20;

/** What the admin panel needs to draw the input of a setting; built together with its schema. */
export const SettingInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('integer'),
    min: z.int(),
    max: z.int(),
    unit: z.enum(SETTING_UNITS),
  }),
  z.object({
    kind: z.literal('rates'),
    currencies: z.array(z.enum(KGS_RATE_CURRENCIES)),
    min: z.number(),
    max: z.number(),
    fractionDigits: z.int(),
  }),
  z.object({
    kind: z.literal('phones'),
    maxItems: z.int(),
  }),
]);
export type SettingInput = z.infer<typeof SettingInputSchema>;

/** One setting: its group, what values it takes, its value until an administrator sets one. */
export interface SettingDefinition<T = unknown> {
  readonly group: SettingGroup;
  readonly schema: z.ZodType<T>;
  readonly default: T;
  readonly input: SettingInput;
}

/** A whole number from `min` to `max`, counting `unit`. */
function integerSetting(
  group: SettingGroup,
  range: { min: number; max: number; unit: SettingUnit },
  defaultValue: number,
): SettingDefinition<number> {
  return {
    group,
    schema: z.int().min(range.min).max(range.max),
    default: defaultValue,
    input: { kind: 'integer', min: range.min, max: range.max, unit: range.unit },
  };
}

/** True when `value` has at most KGS_RATE_FRACTION_DIGITS decimals (87.45 yes, 0.17271 no). */
function hasRateFractionDigits(value: number): boolean {
  return Number(value.toFixed(KGS_RATE_FRACTION_DIGITS)) === value;
}

/** Som per unit of a currency. */
export const KgsRateSchema = z
  .number()
  .min(KGS_RATE_MIN)
  .max(KGS_RATE_MAX)
  .refine(hasRateFractionDigits, {
    message: `At most ${KGS_RATE_FRACTION_DIGITS} decimals`,
  });

/** The som rates: any of KGS_RATE_CURRENCIES, nothing else. */
function kgsRatesSetting(group: SettingGroup): SettingDefinition<KgsRates> {
  return {
    group,
    schema: z.partialRecord(z.enum(KGS_RATE_CURRENCIES), KgsRateSchema),
    // No rate until an administrator sets one: a rate written into the code would go stale
    // without anyone noticing, and a wrong som price is worse than none. Frozen: every reader
    // gets this same object.
    default: Object.freeze({}),
    input: {
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: KGS_RATE_MIN,
      max: KGS_RATE_MAX,
      fractionDigits: KGS_RATE_FRACTION_DIGITS,
    },
  };
}

/** True when no number is in the list twice. */
const distinct = (numbers: readonly string[]): boolean => new Set(numbers).size === numbers.length;

/**
 * A list of phone numbers in the stored form (`PhoneNumberSchema`: digits of the international
 * format), each once, at most `maxItems`. Empty by default.
 */
function phoneListSetting(
  group: SettingGroup,
  maxItems: number,
): SettingDefinition<readonly string[]> {
  return {
    group,
    schema: z
      .array(PhoneNumberSchema)
      .max(maxItems)
      .refine(distinct, { message: 'Each number once' }),
    // Frozen: every reader gets this same list.
    default: Object.freeze([] as string[]),
    input: { kind: 'phones', maxItems },
  };
}

/**
 * Every setting, by key: `<group>.<name>`, in the order the section shows them. The defaults of
 * «Поиск» are the starting values of the stage plan (README, section 8) and of the SAMO transport
 * (`SAMO_TRANSPORT_DEFAULTS`): 15 s, 2 requests at a time, 32 MiB, 6 requests per search, 5
 * minutes of cache; the AI gets the 8 best offers (spec, section 6).
 */
export const SETTINGS = {
  /** Time for one request to a supplier, the wait for a free slot included. */
  'search.supplierTimeoutSeconds': integerSetting(
    'search',
    { min: 3, max: 120, unit: 'seconds' },
    15,
  ),
  /** Requests to one supplier at a time, per process (web and worker each). */
  'search.supplierConcurrency': integerSetting('search', { min: 1, max: 10, unit: 'count' }, 2),
  /** The longest answer of a supplier read; a longer one fails. */
  'search.supplierMaxResponseMebibytes': integerSetting(
    'search',
    { min: 1, max: 256, unit: 'mebibytes' },
    32,
  ),
  /** Requests to suppliers one search may make (date windows of every supplier together). */
  'search.maxRequestsPerSearch': integerSetting('search', { min: 1, max: 30, unit: 'count' }, 6),
  /** How long the result of a search is reused for the same request; 0 — not at all. */
  'search.cacheMinutes': integerSetting('search', { min: 0, max: 60, unit: 'minutes' }, 5),
  /** How many of the best offers of a search the AI gets. */
  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),
  /** Som per unit of a supplier's currency, for the som price shown next to it. */
  'business.kgsRates': kgsRatesSetting('business'),
  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing). A message from or to any other chat is dropped where it comes in:
   * never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
  /**
   * A message of the customer older than this when it is stored — the reconcile found it after an
   * outage, or WAHA delivered it late — is not the AI's to answer: the conversation is marked for a
   * manager (spec, section 8 «Сверка»; stage 3, part 5).
   */
  'whatsapp.maxReplyAgeMinutes': integerSetting(
    'whatsapp',
    { min: 1, max: 1440, unit: 'minutes' },
    30,
  ),
  /*
   * The pace of the number (spec, section 8 «Общее» and question 7; stage 3 plan, section 7
   * «Темп»): read by message.send for every message. The defaults are the cautious starting values
   * of part 2 (SEND_PACE); WAHA advises 30–60 s between the first and the second message and no
   * more than 4 an hour to a contact who answered. A message over a limit waits, it is never lost.
   */
  /** Outgoing messages of the number in a minute, to all customers together. */
  'whatsapp.sendsPerMinute': integerSetting('whatsapp', { min: 1, max: 30, unit: 'count' }, 6),
  /** Outgoing messages to one customer in an hour. */
  'whatsapp.sendsPerContactHour': integerSetting(
    'whatsapp',
    { min: 1, max: 120, unit: 'count' },
    20,
  ),
  /** The shortest pause between two outgoing messages of one conversation. */
  'whatsapp.pauseSeconds': integerSetting('whatsapp', { min: 0, max: 600, unit: 'seconds' }, 5),
  /** Up to this much is added to the pause at random. */
  'whatsapp.pauseJitterSeconds': integerSetting(
    'whatsapp',
    { min: 0, max: 600, unit: 'seconds' },
    5,
  ),
  /** The shortest time the customer sees "typing…" before a reply. */
  'whatsapp.typingMinSeconds': integerSetting('whatsapp', { min: 0, max: 30, unit: 'seconds' }, 2),
  /** The longest; a longer reply types this long. 0 — replies go at once, without typing. */
  'whatsapp.typingMaxSeconds': integerSetting('whatsapp', { min: 0, max: 60, unit: 'seconds' }, 8),
  /**
   * How long the channel may stay without an event of a listed chat before the watchdog restarts
   * the session; 0 — never (stage 3: the owner's personal number with a few test numbers is quiet
   * for hours; spec, section 8 «Сторож канала»).
   */
  'watchdog.silenceMinutes': integerSetting('watchdog', { min: 0, max: 1440, unit: 'minutes' }, 0),
  /** How often the reconcile reads the latest messages of the listed chats. */
  'watchdog.reconcileMinutes': integerSetting('watchdog', { min: 1, max: 60, unit: 'minutes' }, 5),
  /**
   * Failures of the channel in a row, since the last message it took, after which the watchdog
   * restarts the session (never while WhatsApp restricts the number).
   */
  'watchdog.sendFailuresBeforeRestart': integerSetting(
    'watchdog',
    { min: 1, max: 20, unit: 'count' },
    3,
  ),
} as const;

export type SettingKey = keyof typeof SETTINGS;
/** The value of a setting, as its schema gives it. */
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K]['default'];

/** Every key, in the order of SETTINGS; frozen, as every reader shares it. */
export const SETTING_KEYS: readonly SettingKey[] = Object.freeze(
  Object.keys(SETTINGS) as SettingKey[],
);

/** True for a key of SETTINGS; never for a key every object has (`toString`, `__proto__`). */
export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key);
}

/** The description of a setting, read through its key as a plain string. */
export function settingDefinition(key: SettingKey): SettingDefinition {
  return SETTINGS[key];
}
