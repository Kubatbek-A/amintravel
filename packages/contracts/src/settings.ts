import * as z from 'zod';
import { AI_EFFORTS, AI_MODEL_IDS, DEFAULT_AI_MODEL } from './ai-models.js';
import { parseMealRules } from './meal-rules.js';
import { PhoneNumberSchema } from './phone-numbers.js';
import {
  COUNTRY_SUPPLIER_NAME_MAX,
  handoffCaseErrors,
  parseCountryDepartures,
  parseCountrySuppliers,
  parseDirectionNames,
  parseMealWords,
  parseSupplierPages,
} from './setting-lines.js';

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

/** Groups in the order the «Настройки» section shows them. */
export const SETTING_GROUPS = [
  'ai',
  'media',
  'pace',
  'search',
  // Stage 10, part 108: the nightly syncs at the suppliers.
  'suppliers',
  'hotels',
  'business',
  'whatsapp',
  'instagram',
  'watchdog',
  'storage',
  'crm',
] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** What the number of an integer setting counts; the panel names the unit. */
export const SETTING_UNITS = [
  'seconds',
  'minutes',
  'mebibytes',
  'count',
  'dollars',
  'days',
  // Stage 10, part 11: a share, a score out of 100 (80 — 8.0 of 10), an age, the stars of a hotel.
  'percent',
  'tenths',
  'years',
  'stars',
] as const;
export type SettingUnit = (typeof SETTING_UNITS)[number];

/**
 * Currencies a som rate can be set for: US dollars and euros, what the suppliers price tours in
 * (stage 10, part 59 — the owner, 2026-12-07: «оставить валюты только сом, доллар и евро»; 30 days
 * of the server: 59 150 offers in dollars, 4 310 in euros, none in roubles or tenge). A tour in
 * another currency is shown in it, without a som price. Another one is a code change: the rates of
 * a currency outside this list would never be read.
 */
export const KGS_RATE_CURRENCIES = ['USD', 'EUR'] as const;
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
/**
 * The most numbers the exceptions of «Отвечать всем» take (stage 6, part 5): the agency's staff,
 * partners and family — not an address book.
 */
export const EXCLUDED_NUMBERS_MAX = 200;
/**
 * The most numbers of the regular customers the AI does not answer (stage 10, part 20; the
 * agency's task 5): as many as the exceptions.
 */
export const REGULAR_NUMBERS_MAX = 200;

/** Days of the week as ISO numbers: 1 — Monday, …, 7 — Sunday. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
/**
 * When the managers work, by Bishkek time (spec, section 7 «Заявка»: the time a manager answers
 * by): the days, and the hours of each of them, `HH:MM`, the start before the end.
 */
export interface WorkHours {
  readonly days: readonly number[];
  readonly from: string;
  readonly to: string;
}
/** The fields of the reply promise: what the AI says of the manager's answer, by the hours. */
export const REPLY_PROMISE_FIELDS = ['workHours', 'offHours'] as const;
export type ReplyPromiseField = (typeof REPLY_PROMISE_FIELDS)[number];
export type ReplyPromise = Readonly<Record<ReplyPromiseField, string>>;
/** The longest text of one field of the reply promise. */
export const REPLY_PROMISE_MAX = 300;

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
  /** On or off. */
  z.object({ kind: z.literal('switch') }),
  /** One of `options`. */
  z.object({ kind: z.literal('choice'), options: z.array(z.string()) }),
  /** The days and the hours of work (`WorkHours`). */
  z.object({ kind: z.literal('workHours') }),
  /** A text for each of `fields`, each up to `maxLength` characters. */
  z.object({ kind: z.literal('texts'), fields: z.array(z.string()), maxLength: z.int() }),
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

/** On or off. */
function switchSetting(group: SettingGroup, defaultValue: boolean): SettingDefinition<boolean> {
  return { group, schema: z.boolean(), default: defaultValue, input: { kind: 'switch' } };
}

/** One value of a list the code has. */
function choiceSetting<const T extends string>(
  group: SettingGroup,
  options: readonly [T, ...T[]],
  defaultValue: NoInfer<T>,
): SettingDefinition<T> {
  return {
    group,
    schema: z.enum(options),
    default: defaultValue,
    input: { kind: 'choice', options: [...options] },
  };
}

/** True when no day is in the list twice and the days go in their order. */
const ascending = (days: readonly number[]): boolean =>
  days.every((day, index) => index === 0 || day > (days[index - 1] ?? 0));

/** `HH:MM`, from 00:00 to 23:59. */
const TimeOfDaySchema = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);

/**
 * The days and the hours of work; the default — Monday to Saturday, 10:00 to 18:00 (stage 9, part 3:
 * the agency's rules and articles say 10:00).
 */
function workHoursSetting(group: SettingGroup): SettingDefinition<WorkHours> {
  return {
    group,
    schema: z
      .object({
        days: z
          .array(z.int().min(1).max(7))
          .min(1)
          .max(7)
          .refine(ascending, { message: 'Each day once, in their order' }),
        from: TimeOfDaySchema,
        to: TimeOfDaySchema,
      })
      // `HH:MM` compares as text in the order of the day.
      .refine((hours) => hours.from < hours.to, {
        message: 'The work ends after it begins',
        path: ['to'],
      }),
    // Frozen: every reader gets this same object.
    default: Object.freeze({ days: Object.freeze([1, 2, 3, 4, 5, 6]), from: '10:00', to: '18:00' }),
    input: { kind: 'workHours' },
  };
}

/** A text of the reply promise: not empty, at most REPLY_PROMISE_MAX characters. */
const ReplyPromiseTextSchema = z.string().trim().min(1).max(REPLY_PROMISE_MAX);

/**
 * What the AI tells the customer of the manager's answer once a lead is made: in the hours of work,
 * and outside them (the owner's decision, stage 4 plan, question 2).
 */
function replyPromiseSetting(group: SettingGroup): SettingDefinition<ReplyPromise> {
  return {
    group,
    schema: z.object({ workHours: ReplyPromiseTextSchema, offHours: ReplyPromiseTextSchema }),
    default: Object.freeze({
      // Stage 10, part 55 (the owner, 2026-12-07): 15 minutes; outside the hours the code puts the
      // next opening in place of {когда} (work-hours.ts, replyPromiseAt).
      workHours: 'Менеджер свяжется с вами в течение 15 минут.',
      offHours: 'Сейчас нерабочее время: менеджер свяжется с вами {когда}.',
    }),
    input: { kind: 'texts', fields: [...REPLY_PROMISE_FIELDS], maxLength: REPLY_PROMISE_MAX },
  };
}

/**
 * The fields of what the page of the privacy policy (`/privacy`, stage 6, part 4) says of the
 * agency: its name, its address, a contact for questions about the data.
 */
export const PRIVACY_OPERATOR_FIELDS = ['name', 'address', 'contact'] as const;
export type PrivacyOperatorField = (typeof PRIVACY_OPERATOR_FIELDS)[number];
export type PrivacyOperator = Readonly<Record<PrivacyOperatorField, string>>;
/** The longest text of one field of the agency's details. */
export const PRIVACY_OPERATOR_MAX = 300;

/** A field of the agency's details: trimmed, at most PRIVACY_OPERATOR_MAX characters, empty allowed. */
const PrivacyOperatorTextSchema = z.string().trim().max(PRIVACY_OPERATOR_MAX);

/**
 * The agency's details on the page of the privacy policy, as the owner gives them (the map of
 * stage 6, section 7). Empty fields until then: the page names «турфирма», gives no address, and
 * names this WhatsApp number as the contact — no legal fact is made up.
 */
function privacyOperatorSetting(group: SettingGroup): SettingDefinition<PrivacyOperator> {
  return {
    group,
    schema: z.object({
      name: PrivacyOperatorTextSchema,
      address: PrivacyOperatorTextSchema,
      contact: PrivacyOperatorTextSchema,
    }),
    default: Object.freeze({ name: '', address: '', contact: '' }),
    input: { kind: 'texts', fields: [...PRIVACY_OPERATOR_FIELDS], maxLength: PRIVACY_OPERATOR_MAX },
  };
}

/**
 * The directions the agency does not sell now (stage 6, part 5l; the owner, 2026-11-10): the fields
 * of the setting — `countries`, the names by commas (countries, their other spellings, resorts),
 * and `reason`, one short line the customer may be told. An empty `countries` lifts the stop.
 */
export const STOPPED_DESTINATION_FIELDS = ['countries', 'reason'] as const;
export type StoppedDestinationField = (typeof STOPPED_DESTINATION_FIELDS)[number];
export type StoppedDestinations = Readonly<Record<StoppedDestinationField, string>>;
/** The longest text of one field of the stop-list. */
export const STOPPED_DESTINATIONS_MAX = 300;

/** A field of the stop-list: trimmed, at most STOPPED_DESTINATIONS_MAX characters, empty allowed. */
const StoppedDestinationTextSchema = z.string().trim().max(STOPPED_DESTINATIONS_MAX);

function stoppedDestinationsSetting(group: SettingGroup): SettingDefinition<StoppedDestinations> {
  return {
    group,
    schema: z.object({
      countries: StoppedDestinationTextSchema,
      reason: StoppedDestinationTextSchema,
    }),
    default: Object.freeze({
      countries: 'Египет, Egypt, Мисир, Шарм-эль-Шейх, Хургада',
      reason: 'новые визовые правила и условия въезда',
    }),
    input: {
      kind: 'texts',
      fields: [...STOPPED_DESTINATION_FIELDS],
      maxLength: STOPPED_DESTINATIONS_MAX,
    },
  };
}

/**
 * The departure cities to search from when the customer's does not sell a direction (stage 9,
 * part 3): one field, `cities`, the names by commas (the editor of texts, as the stop-list).
 */
export const FALLBACK_DEPARTURE_FIELDS = ['cities'] as const;
export type FallbackDepartures = Readonly<
  Record<(typeof FALLBACK_DEPARTURE_FIELDS)[number], string>
>;
/** The cities the AI looks at, at most, and the longest text of the field. */
export const FALLBACK_DEPARTURES_MAX = 5;
export const FALLBACK_DEPARTURES_TEXT_MAX = 200;

function fallbackDeparturesSetting(group: SettingGroup): SettingDefinition<FallbackDepartures> {
  return {
    group,
    schema: z.object({
      cities: z
        .string()
        .trim()
        .max(FALLBACK_DEPARTURES_TEXT_MAX)
        .refine((text) => fallbackCities(text).length <= FALLBACK_DEPARTURES_MAX, {
          message: `At most ${FALLBACK_DEPARTURES_MAX} cities`,
        }),
    }),
    default: Object.freeze({ cities: 'Алматы' }),
    input: {
      kind: 'texts',
      fields: [...FALLBACK_DEPARTURE_FIELDS],
      maxLength: FALLBACK_DEPARTURES_TEXT_MAX,
    },
  };
}

/** The cities of the text of `search.fallbackDepartures`: by commas, trimmed, each once. */
export function fallbackCities(text: string): string[] {
  return namesByCommas(text);
}

/**
 * The names of a text by commas, trimmed, each once (without regard to case): the cities of
 * `search.fallbackDepartures`, the countries of `search.noDirectionCountries`.
 */
export function namesByCommas(text: string): string[] {
  const names: string[] = [];
  for (const name of text.split(',').map((one) => one.trim())) {
    if (name !== '' && !names.some((known) => known.toLowerCase() === name.toLowerCase())) {
      names.push(name);
    }
  }
  return names;
}

/**
 * The meal of the AI's list when the customer named none (stage 10, part 4: meal-rules.ts): one
 * field, `rules`, a rule a line — «Страна (направления): питание». A line that cannot be read is
 * refused with its number and why, a message the panel shows as it is (`params.shown`).
 */
export const DEFAULT_MEALS_FIELDS = ['rules'] as const;
export type DefaultMeals = Readonly<Record<(typeof DEFAULT_MEALS_FIELDS)[number], string>>;
/** The longest text of the rules. */
export const DEFAULT_MEALS_MAX = 1_000;

function defaultMealsSetting(group: SettingGroup): SettingDefinition<DefaultMeals> {
  return {
    group,
    schema: z.object({
      rules: z
        .string()
        .trim()
        .max(DEFAULT_MEALS_MAX)
        .superRefine((text, context) => {
          for (const message of parseMealRules(text).errors) {
            context.addIssue({ code: 'custom', message, params: { shown: true } });
          }
        }),
    }),
    // The agency's word of 2026-11-18 and the owner's: the beach of Turkey, all inclusive.
    default: Object.freeze({
      rules: 'Турция (Алания, Анталия, Белек, Кемер, Сиде): всё включено и выше',
    }),
    input: { kind: 'texts', fields: [...DEFAULT_MEALS_FIELDS], maxLength: DEFAULT_MEALS_MAX },
  };
}

/**
 * The countries the AI never asks the direction of (stage 10, part 4 — the owner's decision (б) of
 * 2026-11-18: the regions of the catalog of Sri Lanka are its villages, of Kazakhstan its
 * provinces): one field, `countries`, the names by commas (namesByCommas).
 */
export const NO_DIRECTION_FIELDS = ['countries'] as const;
export type NoDirectionCountries = Readonly<Record<(typeof NO_DIRECTION_FIELDS)[number], string>>;
/** The longest text of the countries. */
export const NO_DIRECTION_TEXT_MAX = 300;

function noDirectionCountriesSetting(group: SettingGroup): SettingDefinition<NoDirectionCountries> {
  return {
    group,
    schema: z.object({ countries: z.string().trim().max(NO_DIRECTION_TEXT_MAX) }),
    default: Object.freeze({
      countries:
        'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',
    }),
    input: { kind: 'texts', fields: [...NO_DIRECTION_FIELDS], maxLength: NO_DIRECTION_TEXT_MAX },
  };
}

/**
 * The countries whose hotels of «Отели турфирмы» get their photos from their pages at Booking.com
 * (stage 10, part 69; task 12, item 7 — the owner, 2026-12-08: whole countries, every resort): one
 * field, `countries`, the names by commas (namesByCommas), as the list writes them.
 */
export const BOOKING_PHOTO_COUNTRY_FIELDS = ['countries'] as const;
export type BookingPhotoCountries = Readonly<
  Record<(typeof BOOKING_PHOTO_COUNTRY_FIELDS)[number], string>
>;
/** The longest text of the countries. */
export const BOOKING_PHOTO_COUNTRIES_MAX = 300;

function bookingPhotoCountriesSetting(
  group: SettingGroup,
): SettingDefinition<BookingPhotoCountries> {
  return {
    group,
    schema: z.object({ countries: z.string().trim().max(BOOKING_PHOTO_COUNTRIES_MAX) }),
    default: Object.freeze({ countries: 'Вьетнам, Таиланд, ОАЭ, Турция, Китай, Малайзия' }),
    input: {
      kind: 'texts',
      fields: [...BOOKING_PHOTO_COUNTRY_FIELDS],
      maxLength: BOOKING_PHOTO_COUNTRIES_MAX,
    },
  };
}

/**
 * The main supplier of the AI's search of each country (stage 10, part 31 — the agency, 2026-11-25:
 * «Тайланд компас», «Кристал только по Вьетнаму больше»): `main` — of every country (a supplier's
 * name or code; empty — every supplier switched on, as before), `countries` — the exceptions, a line
 * «Страна: поставщик» (parseCountrySuppliers). The others are asked only when the main one has no
 * offer at all; a supplier switched off or unknown — every supplier, as before.
 */
export const COUNTRY_SUPPLIERS_FIELDS = ['main', 'countries'] as const;
export type CountrySuppliers = Readonly<Record<(typeof COUNTRY_SUPPLIERS_FIELDS)[number], string>>;
/** The longest text of the exceptions. */
export const COUNTRY_SUPPLIERS_TEXT_MAX = 1_000;

function countrySuppliersSetting(group: SettingGroup): SettingDefinition<CountrySuppliers> {
  return {
    group,
    schema: z.object({
      main: z.string().trim().max(COUNTRY_SUPPLIER_NAME_MAX),
      countries: z
        .string()
        .trim()
        .max(COUNTRY_SUPPLIERS_TEXT_MAX)
        .superRefine((text, context) => {
          for (const message of parseCountrySuppliers(text).errors) {
            context.addIssue({ code: 'custom', message, params: { shown: true } });
          }
        }),
    }),
    // The owner's decision of 2026-11-25: Kompas for every country, Crystal Bay for Vietnam.
    default: Object.freeze({ main: 'Kompas', countries: 'Вьетнам: Crystal Bay' }),
    input: {
      kind: 'texts',
      fields: [...COUNTRY_SUPPLIERS_FIELDS],
      maxLength: COUNTRY_SUPPLIERS_TEXT_MAX,
    },
  };
}

/**
 * The agency's notes on the seasons and the flights of the directions (stage 9, part 1): one field,
 * `notes`, the text `suggest_destinations` gives the AI. The default is the agency's words of
 * 2026-11-04 and 2026-11-12.
 */
export const SEASON_NOTES_FIELDS = ['notes'] as const;
export type SeasonNotes = Readonly<Record<(typeof SEASON_NOTES_FIELDS)[number], string>>;
/** The longest text of the notes. */
export const SEASON_NOTES_MAX = 1_500;

function seasonNotesSetting(group: SettingGroup): SettingDefinition<SeasonNotes> {
  return {
    group,
    schema: z.object({ notes: z.string().trim().max(SEASON_NOTES_MAX) }),
    default: Object.freeze({
      // Stage 10, part 25 (the agency's task 5 of 23.11): the lost days of Hainan — when the
      // customer chose it, not in the list of the directions; short hyphens.
      notes: `Ноябрь-апрель: Вьетнам (Фукуок), Китай (Хайнань), ОАЭ, Таиланд.
Март-август: Вьетнам (Нячанг, Дананг).
Весна-осень: Турция.
Осень-весна: Египет - сейчас на стопе из-за визового режима.
Хайнань: из Бишкека прилёт поздно вечером и вылет обратно рано утром - первый и последний дни отдыха теряются. Говори об этом, когда клиент выбрал Хайнань и получает список или подробности варианта; в перечне направлений не говори. Вылет из Алматы (там 8 полноценных дней отдыха) сам первым не предлагай: только если клиент сказал, что такой график не подходит, или спросил сам. Рейсы из Бишкека - с 31 декабря: скажи это, только если поиск на более ранние даты ничего не нашёл.
Таиланд: сейчас сезон, прямые рейсы из Бишкека с 17 ноября.
Клиент не знает, куда хочет, или запрос размытый - в первую очередь предлагай готовые турпакеты на блочных местах.`,
    }),
    input: { kind: 'texts', fields: [...SEASON_NOTES_FIELDS], maxLength: SEASON_NOTES_MAX },
  };
}

/**
 * A text of one field `field` (stage 10, part 11): trimmed, of `min` to `max` characters; `check` —
 * what is wrong in it, messages the panel shows as they are (`params.shown`).
 */
function oneTextSetting<const F extends string>(
  group: SettingGroup,
  field: F,
  defaultValue: string,
  limits: { min: number; max: number; check?: (text: string) => readonly string[] },
): SettingDefinition<Readonly<Record<F, string>>> {
  const text = z
    .string()
    .trim()
    .min(limits.min)
    .max(limits.max)
    .superRefine((value, context) => {
      for (const message of limits.check?.(value) ?? []) {
        context.addIssue({ code: 'custom', message, params: { shown: true } });
      }
    });
  return {
    group,
    schema: z.object({ [field]: text } as Record<F, typeof text>) as unknown as z.ZodType<
      Readonly<Record<F, string>>
    >,
    default: Object.freeze({ [field]: defaultValue } as Record<F, string>),
    input: { kind: 'texts', fields: [field], maxLength: limits.max },
  };
}

/** A time of the day of a setting, `HH:MM` (stage 10, part 11). */
const timeOfDayErrors = (text: string): string[] =>
  TimeOfDaySchema.safeParse(text).success ? [] : ['Время в формате ЧЧ:ММ, например 05:00'];

/** A time of the day, `HH:MM`, from 00:00 to 23:59. */
const timeSetting = (group: SettingGroup, defaultValue: string) =>
  oneTextSetting(group, 'time', defaultValue, { min: 5, max: 5, check: timeOfDayErrors });

/** The words of the meal codes, the agency's (the list of the customer since stage 6, part 5g). */
const MEAL_WORDS_DEFAULT = `AI: всё включено
ALL INCLUSIVE: всё включено
UAI: ультра всё включено
ULTRA ALL INCLUSIVE: ультра всё включено
HB: полупансион (завтрак и ужин)
BB: питание на базе завтрака
FB: полный пансион (завтрак, обед и ужин)
RO: без питания
OB: без питания
ROOM ONLY: без питания`;

/** The cases the AI hands to a manager at once (the spec, section 7; AI_RULES before part 11). */
const MANDATORY_HANDOFF_DEFAULT = `нужно больше пяти номеров
составной тур или несколько стран
отдельные авиабилеты
бизнес-класс
отмена, перенос, возврат по уже купленному туру`;

/** A line of the prices needs a word: a mark alone tells the customer nothing. */
const lineErrors = (text: string): string[] =>
  /[\p{L}\p{N}]/u.test(text) ? [] : ['В строке нужны слова, не только значок'];

/**
 * Every setting, by key: `<group>.<name>`; the section shows the groups in the order of
 * SETTING_GROUPS and the settings of a group in this order (the API lists them in this one, the
 * settings of stage 4 last). The defaults of
 * «Поиск» are the starting values of the stage plan (README, section 8) and of the SAMO transport
 * (`SAMO_TRANSPORT_DEFAULTS`): 90 s (stage 10, part 40), 2 requests at a time, 32 MiB, 6 requests
 * per search, 5 minutes of cache; the AI gets the 8 best offers (spec, section 6).
 */
export const SETTINGS = {
  /**
   * Time for one request to a supplier, the wait for a free slot included. Stage 10, part 40: 90 —
   * no shorter than the deadline of a search (`search.deadlineSeconds`): a request that waited for
   * a slot was cut before the search was (Crystal Bay, 30.11: 15 s, on the server 30).
   */
  'search.supplierTimeoutSeconds': integerSetting(
    'search',
    { min: 3, max: 120, unit: 'seconds' },
    90,
  ),
  /**
   * How long the suppliers of one search are waited for, all together (stage 10, part 40 — the
   * owner, 2026-11-30: «общий предел поиска - 90 секунд»; it was 25 s in the code): what has not
   * answered then is cancelled, the search shows what came. A company in several rooms is a search
   * a room, one after another.
   */
  'search.deadlineSeconds': integerSetting('search', { min: 10, max: 180, unit: 'seconds' }, 90),
  /**
   * A read whose answer has not begun this long is sent once more beside it, the first answer of
   * the two taken (stage 10, part 40: SamoTransport — Crystal Bay leaves about one request of prices
   * in three without an answer, the same one again answers within 1.3 s); 0 — never. 7: well above
   * the slowest usual answer (Kompas, waiting for a slot, 2–3 s), far below the 73 s of a request
   * that hangs.
   */
  'search.supplierHedgeSeconds': integerSetting('search', { min: 0, max: 60, unit: 'seconds' }, 7),
  /**
   * An answer whose headers came and whose body then sends nothing this long is cut and the request
   * sent again (stage 10, part 44 — Crystal Bay, the live requests of 2026-12-01: the first large
   * answer on a new connection stops after 16 KB about every other time, the same request again
   * answers within 0.6 s); 0 — never. Not for a booking.
   */
  'search.supplierStallSeconds': integerSetting('search', { min: 0, max: 30, unit: 'seconds' }, 3),
  /**
   * How many times a request whose answer stopped is sent again (stage 10, part 44: 15 large
   * requests of 2026-12-01 needed at most 5 attempts), within the time of the request.
   */
  'search.supplierStallRetries': integerSetting('search', { min: 0, max: 10, unit: 'count' }, 4),
  /**
   * New connections of a supplier whose answers stop are warmed by a large answer before a search
   * needs them (stage 10, part 44: SamoTransport — after an answer of the supplier stopped, while it
   * was asked within 15 minutes, the request of the last large answer once more); off — never.
   */
  'search.supplierWarmup': switchSetting('search', true),
  /**
   * The final price of a variant the customer chose by the price of a draft of a claim of the
   * supplier (stage 10, part 41: SAMO's `Booking_Init`, `Booking_GetClaimInfo`, `Booking_CalcClaim`
   * — nothing is booked): on — asked in the details of a variant and at the lead; off — the price
   * of the search and the required extras, as for a supplier without it.
   */
  'search.bookingCalc': switchSetting('search', true),
  /**
   * The final price of a tour on a scheduled flight (stage 10, part 60 — the owner, 2026-12-07: a
   * flight of its booking chosen in the draft, `Booking_SetFreight`, then its price): on — asked
   * as `search.bookingCalc` (which it needs on too); off — the price of the search, as part 51.
   * Off until the owner compares the prices with «Пересчитать» on the supplier's site.
   */
  'search.bookingCalcGds': switchSetting('search', false),
  /**
   * Requests to one supplier at a time, per process (web and worker each). Stage 10, part 31: 8 —
   * the AI's search asks a request a day of departure (`search.windowDays`); 31 of them at Kompas,
   * 8 at a time, took 9.9 s on 2026-11-25 (2 at a time would take about 32 s).
   */
  'search.supplierConcurrency': integerSetting('search', { min: 1, max: 10, unit: 'count' }, 8),
  /** The longest answer of a supplier read; a longer one fails. */
  'search.supplierMaxResponseMebibytes': integerSetting(
    'search',
    { min: 1, max: 256, unit: 'mebibytes' },
    32,
  ),
  /**
   * Requests to suppliers one search may make (date windows of every supplier together). Stage 10,
   * part 31: 80 — a month at the main supplier a day a request (31) and its agency's hotels (5), the
   * same once more when another supplier is asked after it, the rest for the repeats and the flights.
   */
  'search.maxRequestsPerSearch': integerSetting('search', { min: 1, max: 150, unit: 'count' }, 80),
  /**
   * The days of departure one request of the AI's search asks (stage 10, part 31): a supplier
   * answers with the prices of the first days of a wider window only (Kompas, 2026-11-25: of 17–31
   * January only the 17th and the 18th); 1 — every date a request of its own, while the limit of
   * requests allows. The panel's search keeps its windows of a week.
   */
  'search.windowDays': integerSetting('search', { min: 1, max: 31, unit: 'days' }, 1),
  /** How long the result of a search is reused for the same request; 0 — not at all. */
  'search.cacheMinutes': integerSetting('search', { min: 0, max: 60, unit: 'minutes' }, 5),
  /**
   * How long the days with departures of a direction of a supplier are kept for the calendar of
   * the «Поиск туров» form (stage 10, part 74): SAMO's `SearchTour_CHECKIN` takes 5–15 s at Kompas,
   * and the days change rarely; 0 — asked each time.
   */
  'search.departureDatesMinutes': integerSetting(
    'search',
    { min: 0, max: 1440, unit: 'minutes' },
    60,
  ),
  /**
   * How long the prices of the days of a month of a supplier are kept for the calendar of the
   * «Поиск туров» form (stage 10, part 80 — the owner, 2026-12-09: «подними кэш до 30 минут»; the
   * requests of the hotels of part 79 gone in part 81): fewer requests to the suppliers,
   * the prices a little less fresh. Apart from `search.cacheMinutes` of the results of a search;
   * 0 — asked each time.
   */
  'search.departurePricesMinutes': integerSetting(
    'search',
    { min: 0, max: 1440, unit: 'minutes' },
    30,
  ),
  /** How many of the best offers of a search the AI gets. */
  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),
  /**
   * Places of the AI's list for the agency's hotels (stage 10, part 1: «AI → Отели турфирмы»), taken
   * first, the cheapest and the rest in the places left; by default every place of a list (stage
   * 10, part 2 — the owner: «если есть из справочника 5 отелей то давай все 5»): as many as
   * `search.offersForAi` can be. 0 — none (those advised last and the hotels for adults only still
   * count).
   */
  'search.priorityPlaces': integerSetting('search', { min: 0, max: 20, unit: 'count' }, 20),
  /**
   * Hotels the AI studies whole for a family (stage 9, part 6): every variant of each hotel of a
   * shortlist on its date and party, to list the one that suits, not the cheapest — a request to
   * the supplier per hotel. 0 — not studied: the cheapest of each hotel, as before.
   */
  'search.studyHotels': integerSetting('search', { min: 0, max: 20, unit: 'count' }, 12),
  /**
   * How long the variants of a hotel studied for a family are reused (stage 10, part 49 — the
   * dialogue of 01.12: the customer asked again 8 minutes later, and the 13 requests of the study
   * went to the supplier again); the price is checked again before a lead anyway. 0 — not reused.
   */
  'search.studyCacheMinutes': integerSetting('search', { min: 0, max: 240, unit: 'minutes' }, 30),
  /**
   * The model chooses the AI's list (stage 9, part 7 — the owner: «код отсеивает, модель
   * выбирает»): the code gives it the hotels of a shortlist of `search.studyHotels` places (a
   * family's studied) with what is known of each, keeps the places of the rules — the cheapest
   * hotel, the agency's hotels, the variant where each child has a bed of its own (no family room
   * since stage 10, part 65) — and the model fills the rest by what the customer said; a choice
   * that breaks them is not taken. One request to the model more a search. Off — the code's list,
   * as before: on or off at once, without a deploy.
   */
  'search.modelPicks': switchSetting('search', false),
  /**
   * The departure cities the AI searches from when the customer's does not sell the direction, or
   * every supplier of it failed (stage 9, part 3: Thailand is sold from Almaty, not Bishkek), or
   * nothing departs from it on the customer's dates (stage 10, part 94 — the owner, 2026-12-11):
   * the names by commas, the first that sells it is taken; FALLBACK_DEPARTURES_MAX at most.
   */
  'search.fallbackDepartures': fallbackDeparturesSetting('search'),
  /**
   * The meal of the AI's list when the customer named none (stage 10, part 4): by default the beach
   * of Turkey is all inclusive and more; none of it — what there is, and the AI says so.
   */
  'search.defaultMeals': defaultMealsSetting('search'),
  /** The countries the AI never asks «куда смотрим?» of (stage 10, part 4): the list of the country. */
  'search.noDirectionCountries': noDirectionCountriesSetting('search'),
  /** The main supplier of each country of the AI's search (stage 10, part 31). */
  'search.countrySuppliers': countrySuppliersSetting('search'),
  /*
   * Stage 10, part 11: the numbers and lists of the search moved from the code; the defaults are the
   * constants they were.
   */
  /** The city of the departure when the customer named none (the owner's answer 9). */
  'search.defaultDeparture': oneTextSetting('search', 'city', 'Бишкек', { min: 1, max: 60 }),
  /** The stars of a search when the customer named none: from this to 5 (part 5i: «сразу от 4*»). */
  'search.defaultStars': integerSetting('search', { min: 1, max: 5, unit: 'stars' }, 4),
  /** The score of the guests, out of 100, of the hotels «лучшие по отзывам» (part 5i: 8.0). */
  'search.preferredScore': integerSetting('search', { min: 50, max: 100, unit: 'tenths' }, 80),
  /** The reviews a rating needs to count (the owner, 2026-11-02). */
  'search.minReviews': integerSetting('search', { min: 0, max: 1000, unit: 'count' }, 20),
  /** Room only goes to the end while a meal costs at most this much more than the cheapest. */
  'search.mealNearPercent': integerSetting('search', { min: 0, max: 100, unit: 'percent' }, 10),
  /** The directions «куда смотрим?» names at most; more — no question (stage 10, part 4). */
  'search.directionsShown': integerSetting('search', { min: 2, max: 20, unit: 'count' }, 8),
  /** The price back before the New Year is told when it is this much cheaper than the list. */
  'search.beforeNewYearPercent': integerSetting('search', { min: 0, max: 90, unit: 'percent' }, 10),
  /**
   * The days before and after a date of departure named exactly whose prices are asked (stage 10,
   * part 15: the agency's task 6); 0 — none.
   */
  'search.nearDatesDays': integerSetting('search', { min: 0, max: 7, unit: 'days' }, 3),
  /** A near date is told when it is this much cheaper than the customer's (stage 10, part 15). */
  'search.nearDatesPercent': integerSetting('search', { min: 1, max: 50, unit: 'percent' }, 5),
  /** A child this old or older needs a bed of its own (stage 9, part 6). */
  'search.ownBedFromAge': integerSetting('search', { min: 0, max: 17, unit: 'years' }, 2),
  /** A flight there before this time is in the deep of the night (stage 9, part 6). */
  'search.nightFlightUntil': timeSetting('search', '05:00'),
  /**
   * The variants of one hotel the AI gets (`get_hotel_variants`, stage 6, part 5e); at most 16: the
   * turn's message lists 24 offers shown, the variants after a list of 8.
   */
  'search.hotelVariants': integerSetting('search', { min: 1, max: 16, unit: 'count' }, 12),
  /** A landing there at this time or later loses the first day of rest (stage 10, part 6). */
  'search.lateArrivalFrom': timeSetting('search', '20:00'),
  /** A take-off back before this time loses the last day of rest (stage 10, part 6). */
  'search.earlyDepartureUntil': timeSetting('search', '10:00'),
  /**
   * The names of the regions and resorts of the suppliers for the customer (stage 10, part 11:
   * «Алания» → «Аланья»): a pair a line, «как у поставщика = как клиенту»; names of suppliers that
   * lead to one name are one direction. Empty — the names of the suppliers.
   */
  /**
   * The pages of the suppliers' own search in the agency's account (stage 10, part 58 — the owner,
   * 2026-12-07: «перейти к поставщику… страницу поиска с уже нашими данными всеми»): a line
   * «код поставщика = адрес»; the button of the window of a tour opens it with the variant filled in.
   */
  'search.supplierSearchPages': oneTextSetting(
    'search',
    'pages',
    'kompas = https://online.kz.kompastour.com/search_tour\ncrystalbay = https://booking.crystalbay.com/search_tour',
    { min: 0, max: 1_000, check: (text) => parseSupplierPages(text).errors },
  ),
  'search.directionNames': oneTextSetting('search', 'names', '', {
    min: 0,
    max: 3_000,
    check: (text) => parseDirectionNames(text).errors,
  }),
  /**
   * The city of the departure by the country when the customer named none (stage 10, part 110 — the
   * owner, 2026-12-19: «Надо им показывать в первую очередь туры из Алматы в Дубай … В приоритете
   * из Алматы»): a line «Страна: город» (parseCountryDepartures). Empty by default — every country
   * from `search.defaultDeparture`; migration 0134 stores «ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы».
   */
  'search.countryDepartures': oneTextSetting('search', 'departures', '', {
    min: 0,
    max: 1_000,
    check: (text) => parseCountryDepartures(text).errors,
  }),
  /**
   * The nightly jobs that ask the suppliers (stage 10, part 108 — the owner, 2026-12-15: «Выключи
   * ночные синхронизации с поставщиками»): the catalogs (`catalog.sync-all`), the site map and the
   * pages of the hotels at Kompas (`hotel.sync`), the calendar of the departures
   * (`destination.sync`). On by default again since part 110 (the owner, 2026-12-19: «включи
   * обратно синхронизацию с поставщиками ночную»; migration 0134 stores it on). Off: the catalogs,
   * the new hotels and the calendar stay as they are, and no catalog is called stale
   * (`catalog_stale`); a sync of a catalog asked in «Поставщики» goes on, and so do the searches at
   * Booking.com and the som rates of Kompas.
   */
  'suppliers.nightlySync': switchSetting('suppliers', true),
  /*
   * The hotels across the suppliers (stage 6, part 5c): the pages of the hotels at Kompas and the
   * links at Booking.com. On by default: the owner asked for exactly this behaviour.
   */
  /**
   * «Запросы к Booking.com»: the switch over every request of the server to Booking.com (stage 10,
   * part 108 — the owner, 2026-12-15: «К букингу тоже все выключи»): the searches and the facts of the pages
   * (`hotels.bookingLinks`), the reading of the pages and their photos (`hotels.bookingPhotos`) work
   * only while it is on. Off by default; what is kept is used as before (booking-requests.ts).
   */
  'hotels.bookingRequests': switchSetting('hotels', false),
  /** The description of a hotel is read from its page at kompastour.com (also for Crystal Bay). */
  'hotels.kompasPages': switchSetting('hotels', true),
  /** The worker looks for the page of a hotel at Booking.com (a web search of OpenAI, once a hotel). */
  'hotels.bookingLinks': switchSetting('hotels', true),
  /**
   * Hotels searched for a page with reviews a day, at most ($0.01 a web search over the tokens); the
   * night's searches (`hotels.bookingNightly`) and those of the hotels of the agency's list (stage
   * 10, part 76) count too. 400 since part 76 (the owner, 2026-12-08: «Да, подними до 400»).
   */
  'hotels.bookingDailyLimit': integerSetting('hotels', { min: 0, max: 1000, unit: 'count' }, 400),
  /**
   * The hotels searched at night (stage 10, part 49; the owner, 2026-12-01: only the hotels really
   * shown): those shown to a customer or opened by a manager in the last 30 days and not searched
   * yet, the most shown first. 0 — none at night: a hotel shown the first time is searched at once.
   */
  'hotels.bookingNightly': integerSetting('hotels', { min: 0, max: 1000, unit: 'count' }, 50),
  /** The AI sends the customer photos of a hotel (up to three, from its page at Kompas), in any channel. */
  'hotels.sendPhotos': switchSetting('hotels', true),
  /*
   * The photos of the hotels of «Отели турфирмы» from their pages at Booking.com (stage 10, part 69;
   * task 12 — the owner, 2026-12-08): read at night, a hotel at a time, in the countries of
   * `hotels.bookingPhotoCountries`; on from the release.
   */
  'hotels.bookingPhotos': switchSetting('hotels', true),
  'hotels.bookingPhotoCountries': bookingPhotoCountriesSetting('hotels'),
  /** The hotels whose page is read a night, at most (item 8). */
  'hotels.bookingPhotoNightly': integerSetting('hotels', { min: 0, max: 1000, unit: 'count' }, 400),
  /** The folder of the photos of the hotels, at most: past it no new file is kept (item 17). */
  'hotels.bookingPhotoFolderMb': integerSetting(
    'hotels',
    { min: 100, max: 50_000, unit: 'mebibytes' },
    6000,
  ),
  /** The share of the folder taken that raises an alert (item 17). */
  'hotels.bookingPhotoAlertPercent': integerSetting(
    'hotels',
    { min: 10, max: 100, unit: 'percent' },
    80,
  ),
  /** Som per unit of a supplier's currency, for the som price shown next to it. */
  'business.kgsRates': kgsRatesSetting('business'),
  /**
   * The som rates are Kompas's (stage 10, part 59): the worker reads them once a day and writes
   * `business.kgsRates`. Off — the rates are set by hand and the worker leaves them as they are.
   */
  'business.kgsRatesFromKompas': switchSetting('business', true),
  /** When the managers work, by Bishkek time. */
  'business.workHours': workHoursSetting('business'),
  /** What the customer is told of the manager's answer after a lead, in and out of those hours. */
  'business.replyPromise': replyPromiseSetting('business'),
  /**
   * The only WhatsApp numbers the platform deals with (stage 3: the owner's own number is
   * connected for testing) while «Отвечать всем» is off. A message from or to any other chat is
   * dropped where it comes in: never stored, never queued, never answered. Empty — no chat at all.
   */
  'whatsapp.allowedNumbers': phoneListSetting('whatsapp', ALLOWED_NUMBERS_MAX),
  /**
   * «Отвечать всем» (stage 6, part 5; spec, section 8): on — every person's chat of the number is
   * the platform's but those of `whatsapp.excludedNumbers`, and the allowed numbers are not read;
   * off — only the allowed numbers. Off until the working number is connected (part 6): an
   * administrator switches it on, confirming it in the panel.
   */
  'whatsapp.answerAll': switchSetting('whatsapp', false),
  /**
   * The numbers «Отвечать всем» leaves out (the agency's staff, partners, family): their chats are
   * dropped where they come in, as a chat off the allowed numbers is — never stored, never
   * answered. Read only while «Отвечать всем» is on.
   */
  'whatsapp.excludedNumbers': phoneListSetting('whatsapp', EXCLUDED_NUMBERS_MAX),
  /**
   * The agency's regular customers (stage 10, part 20; its task 5): a customer who writes from one
   * of these numbers is marked «AI не отвечает этому клиенту» (`customers.ai_off`) at the message —
   * the first, or the next one after the number is added — and their conversations are the
   * managers'. Their chats are stored and shown, unlike the exceptions'; a number that is an
   * exception too is dropped (the exception decides). Read with either rule of the contacts; while
   * «Отвечать всем» is off it holds only for the allowed numbers (the other chats are still not
   * stored).
   */
  'whatsapp.regularNumbers': phoneListSetting('whatsapp', REGULAR_NUMBERS_MAX),
  /**
   * A message of the customer older than this when it is stored — the reconcile found it after an
   * outage, or WAHA delivered it late — is not the AI's to answer: the conversation is marked for a
   * manager (spec, section 8 «Сверка»; stage 3, part 5). WhatsApp's only since stage 9, part 3:
   * Instagram has `instagram.maxReplyAgeMinutes`.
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
  /**
   * The AI's replies to one customer in an hour (stage 10, part 36: a reply with its list and its
   * photos is one; a manager's messages neither count nor wait for it; 60 — the owner's choice).
   */
  'whatsapp.sendsPerContactHour': integerSetting(
    'whatsapp',
    { min: 1, max: 120, unit: 'count' },
    60,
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
   * «AI отвечает в Instagram» (stage 10, part 85 — the owner, 2026-12-10): off — the AI does not
   * answer Instagram, as «AI отвечает на этом номере» of WhatsApp (stage 10, part 54): a new
   * conversation of Instagram is the managers', one of the AI goes to them at the customer's next
   * message, «Вернуть AI» is refused, the AI's replies not sent yet do not go. Switched in «Каналы»
   * → Instagram, or here; read as stored (never the cache). On by default: the release changes
   * nothing.
   */
  'instagram.aiEnabled': switchSetting('instagram', true),
  /**
   * The same as `whatsapp.maxReplyAgeMinutes`, of Instagram (stage 9, part 3; the audit of
   * 2026-11-13: its webhook brought messages up to 52 minutes late, and the AI's 30 minutes left
   * three questions unanswered). Older — the conversation is marked for a manager.
   */
  'instagram.maxReplyAgeMinutes': integerSetting(
    'instagram',
    { min: 5, max: 1440, unit: 'minutes' },
    120,
  ),
  /**
   * How long the channel may stay without an event of a listed chat before the watchdog restarts
   * the session; 0 — never (stage 3: the owner's personal number with a few test numbers is quiet
   * for hours; spec, section 8 «Сторож канала»). While «Отвечать всем» is on, only the time within
   * `business.workHours` counts (stage 6, part 5; 120 on the working number).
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
  /*
   * The AI (stage 4; spec, section 4 «Настройки»). Off until the live check of stage 4: the
   * administrator switches it on once the key of OpenAI is on the server.
   */
  /** The AI answers the customers of the allow-list in the conversations of the AI. */
  'ai.enabled': switchSetting('ai', false),
  /** The model of every request (`AI_MODELS`). */
  'ai.model': choiceSetting('ai', AI_MODEL_IDS, DEFAULT_AI_MODEL),
  /**
   * The reasoning of every request (`reasoning.effort`); a model that does not take it gets the
   * nearest larger one (`effortFor`). Low by default: the turns are short, and reasoning tokens
   * cost as output.
   */
  'ai.effort': choiceSetting('ai', AI_EFFORTS, 'low'),
  /** Requests to the model in one turn (spec, section 7: 6); the last one may call no tool. */
  'ai.maxToolSteps': integerSetting('ai', { min: 1, max: 12, unit: 'count' }, 6),
  /** The latest messages of the conversation the model reads. */
  'ai.contextMessages': integerSetting('ai', { min: 10, max: 100, unit: 'count' }, 40),
  /**
   * What the AI may spend in a day, by the prices of `AI_MODELS`; once it is spent, no turn
   * starts until the next day and the conversations wait for a manager.
   */
  'ai.dailyBudgetUsd': integerSetting('ai', { min: 1, max: 100, unit: 'dollars' }, 5),
  /** The directions not sold now (stage 6, part 5l): the AI does not offer or search them. */
  'ai.stoppedDestinations': stoppedDestinationsSetting('ai'),
  /** The agency's seasons and flights, for the AI's advice where and when to go (stage 9, part 1). */
  'ai.seasonNotes': seasonNotesSetting('ai'),
  /* Stage 10, part 11: the lists and texts of the AI moved from the code. */
  /** The cases the AI hands to a manager at once, a line each; empty — none (the rule is left out). */
  'ai.mandatoryHandoff': oneTextSetting('ai', 'cases', MANDATORY_HANDOFF_DEFAULT, {
    min: 0,
    max: 1_500,
    check: handoffCaseErrors,
  }),
  /** The words of the meal codes, «КОД: слова»: the list of the customer and the rules of the AI. */
  'ai.mealWords': oneTextSetting('ai', 'words', MEAL_WORDS_DEFAULT, {
    min: 1,
    max: 1_500,
    check: (text) => parseMealWords(text).errors,
  }),
  /** Failed turns in a row after which the conversation goes to a manager (spec, sections 7, 10). */
  'ai.failuresBeforeHandoff': integerSetting('ai', { min: 1, max: 10, unit: 'count' }, 2),
  /** The line of the prices of every list, in the owner's words: the AI does not repeat it. */
  'ai.listPriceLine': oneTextSetting('ai', 'line', '💰 цены актуальны на момент просчёта', {
    min: 1,
    max: 150,
    check: lineErrors,
  }),
  // `ai.packageIncludes` is gone (stage 10, part 32a; the owner, 2026-11-25: «строку "в стоимость
  // входит" по умолчанию не отправлять»): what a tour includes is the supplier's package of each
  // offer; a value stored before is skipped as any unknown key.
  /*
   * The pace of the AI's answer (spec, section 7, step 1): a turn starts once the customer has been
   * silent this long, and a series of messages is answered by one turn.
   */
  /** The silence after the customer's latest message before the turn starts. */
  'pace.silenceSeconds': integerSetting('pace', { min: 0, max: 60, unit: 'seconds' }, 8),
  /** The longest wait from the first message of a series; a longer series is answered anyway. */
  'pace.seriesMaxSeconds': integerSetting('pace', { min: 5, max: 300, unit: 'seconds' }, 40),
  /**
   * The silence after a later message of a series, while the turn waits (stage 10, part 49 — the
   * task of 01.12: 7 % of the runs thrown away, the customer wrote again while the AI thought); a
   * first message waits `pace.silenceSeconds`, the longer of the two counts. 0 — as the first.
   */
  'pace.seriesSilenceSeconds': integerSetting('pace', { min: 0, max: 60, unit: 'seconds' }, 15),
  /** Times in a row a turn starts over because the customer wrote meanwhile; then it answers. */
  'pace.maxRestarts': integerSetting('pace', { min: 0, max: 5, unit: 'count' }, 2),
  /*
   * The customers' voice messages (stage 5, part 4): the AI reads their transcripts. The recognition
   * of speech costs against the daily limit of the AI (`ai.dailyBudgetUsd`).
   */
  /** Voice messages of the allow-list go to the recognition of speech; off — none is sent. */
  'media.voiceEnabled': switchSetting('media', true),
  /** A longer voice message is not transcribed: the AI asks the customer to write. */
  'media.maxVoiceSeconds': integerSetting('media', { min: 10, max: 600, unit: 'seconds' }, 300),
  /**
   * How long a due turn waits for a voice message or a photo of its series still fetched,
   * transcribed or described (stage 5, parts 4 and 5); then it answers without it. 0 — it never
   * waits.
   */
  'media.waitSeconds': integerSetting('media', { min: 0, max: 60, unit: 'seconds' }, 20),
  /*
   * The customers' photos (stage 5, part 5): the AI reads a short description of each, made by the
   * model from the picture. It costs against the daily limit of the AI too.
   */
  /** Photos of the allow-list go to the model to be described; off — none is sent. */
  'media.photoEnabled': switchSetting('media', true),
  /**
   * Photos of one series of the customer (since the latest reply to them) that get a description;
   * the rest are marked, not sent: an album of twenty costs and waits as this many.
   */
  'media.photosPerSeries': integerSetting('media', { min: 1, max: 20, unit: 'count' }, 5),
  /*
   * The storage and the privacy of the customers' data (stage 6, part 4; spec, section 4
   * «Хранение»).
   */
  /**
   * Days a file of a message (a voice message, a photo, a document) is kept after it came, with its
   * transcript or description; then the file goes and the message stays. The profile pictures of
   * the customers without a message in that time go too. 0 — kept for good: the default until the
   * owner's word (the removal cannot be undone; the map of stage 6, question 5).
   */
  'storage.attachmentDays': integerSetting('storage', { min: 0, max: 3650, unit: 'days' }, 0),
  /** What the page of the privacy policy says of the agency; an empty field — the page's default. */
  'storage.privacyOperator': privacyOperatorSetting('storage'),
  /*
   * The CRM (stage 8; the spec of the CRM, section 15): the thresholds of the funnel. Read by the
   * job `deal.sweep` (part 2) and the queue «Сегодня» (part 7).
   */
  /** A customer who wrote later than this after their deal closed gets a new one; 0 — any later message. */
  'crm.newDealQuietDays': integerSetting('crm', { min: 0, max: 365, unit: 'days' }, 7),
  /** Without a move this long a deal before a lead is stuck. */
  'crm.stuckDaysEarly': integerSetting('crm', { min: 1, max: 60, unit: 'days' }, 5),
  /** Without a move this long a deal at `lead` or `booked` is stuck. */
  'crm.stuckDaysLate': integerSetting('crm', { min: 1, max: 60, unit: 'days' }, 2),
  /** A booking whose payment is due within this many days is in «Сегодня»; 0 — only on the day. */
  'crm.paymentWarnDays': integerSetting('crm', { min: 0, max: 30, unit: 'days' }, 2),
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
