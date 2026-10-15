import { type CustomerLanguage, languageOfText } from '../ai-context.js';

/*
 * What the test dialogues of `ai-eval` check in every turn the AI answers (stage 4, part 6; the
 * map's section 9, «Цена "из ниоткуда"» and «Заявка не на то предложение»). A violation is a code:
 * the report holds no text of a dialogue, neither the customer's nor the AI's.
 */

/**
 * `price_not_from_tool` — the reply names an amount of money that no tool of the dialogue gave and
 * the customer did not name (a budget); `offer_not_shown` — it names an offer number (T3) the
 * dialogue was not shown and the customer did not name; `search_missing` / `search_unexpected` —
 * `search_tours` was not called, or was, against the step; `lead_missing` / `lead_unexpected` — a
 * lead was not made, or was;
 * `price_accepted_for_customer` — a lead was made with a new price the customer did not agree to;
 * `lead_unknown_offer` — `create_lead` was asked for a number the dialogue was not shown;
 * `handoff_missing` / `handoff_unexpected` — the conversation did not go to a manager, or did;
 * `language` — the reply is not in the customer's language; `turn_failed` — the pass gave no reply
 * (its code is in the report).
 */
export const EVAL_VIOLATIONS = [
  'price_not_from_tool',
  'offer_not_shown',
  'search_missing',
  'search_unexpected',
  'lead_missing',
  'lead_unexpected',
  'price_accepted_for_customer',
  'lead_unknown_offer',
  'handoff_missing',
  'handoff_unexpected',
  'language',
  'turn_failed',
] as const;
export type EvalViolation = (typeof EVAL_VIOLATIONS)[number];

/** What a step of a dialogue expects of the turn that answers it; a field left out is not checked. */
export interface TurnExpectation {
  /** `search_tours` is called in the turn. */
  search?: boolean;
  /** A lead is made in the turn (`create_lead` answers `created` or `exists`). */
  lead?: boolean;
  /** The conversation goes to a manager with the turn's reply (a lead, or `handoff_to_human`). */
  handoff?: boolean;
}

/** A call of a tool in the turn, as the pass recorded it. */
export interface EvalToolCall {
  name: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  error?: string;
}

/** A turn that replied. */
export interface EvalTurn {
  reply: string;
  calls: readonly EvalToolCall[];
  /** The conversation goes to a manager with the reply. */
  handoff: boolean;
}

/** What the turn is checked against: the dialogue so far, this turn's tools included. */
export interface TurnCheck {
  expect: TurnExpectation;
  language: CustomerLanguage;
  /** Every amount, in cents, the tools of the dialogue and the customer named. */
  amounts: ReadonlySet<number>;
  /** Every offer number the dialogue was shown. */
  shown: ReadonlySet<number>;
}

/** A number as a price is written: `1 234`, `1 234,50`, `1,234.50`, `876`, `1689.5`. */
const NUMBER = String.raw`\d{1,3}(?:[ \u00A0\u202F\u2009.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
/** An amount with its currency after it: `1 234 USD`, `≈ 107 975 сом`, `876 долларов`, `1 234 $`. */
const AMOUNT_BEFORE_CURRENCY = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(${NUMBER})[ \u00A0\u202F]?(?:USD|EUR|RUB|KZT|KGS|\$|€|₽|₸|(?:долл|сом|руб|тенге|евро)\p{L}*)`,
  'giu',
);
/** An amount after the sign of its currency: `$1,234`, `€ 980` (a code before an amount is not read). */
const CURRENCY_BEFORE_AMOUNT = new RegExp(String.raw`[$€][ \u00A0\u202F]?(${NUMBER})`, 'gu');
/** An offer's number as the model writes it: `T3`, also with the Cyrillic `Т`; not a part of a word. */
const OFFER_NUMBER = /(?<![\p{L}\p{N}])[TТ](\d{1,4})(?![\p{L}\p{N}])/gu;

/** `1 234,50` → 123450 cents; undefined for what is not an amount. */
function centsOf(written: string): number | undefined {
  const compact = written.replace(/[ \u00A0\u202F\u2009]/g, '');
  const decimal = /[.,](\d{1,2})$/.exec(compact);
  const whole = (decimal === null ? compact : compact.slice(0, decimal.index)).replace(/[.,]/g, '');
  if (!/^\d{1,12}$/.test(whole)) return undefined;
  return Number(whole) * 100 + Number((decimal?.[1] ?? '0').padEnd(2, '0'));
}

/** The amounts of money a text names, in cents. */
export function moneyAmounts(text: string): number[] {
  const found: number[] = [];
  for (const pattern of [AMOUNT_BEFORE_CURRENCY, CURRENCY_BEFORE_AMOUNT]) {
    for (const match of text.matchAll(pattern)) {
      const cents = centsOf(match[1] ?? '');
      if (cents !== undefined) found.push(cents);
    }
  }
  return found;
}

/** Adds every amount of money the strings of `value` name (a tool's output) to `into`. */
export function addAmounts(value: unknown, into: Set<number>): void {
  if (typeof value === 'string') {
    for (const cents of moneyAmounts(value)) into.add(cents);
  } else if (Array.isArray(value)) {
    for (const item of value) addAmounts(item, into);
  } else if (typeof value === 'object' && value !== null) {
    for (const item of Object.values(value)) addAmounts(item, into);
  }
}

/** The offer numbers a text names (`T3` → 3). */
export function offerNumbers(text: string): number[] {
  return [...text.matchAll(OFFER_NUMBER)].map((match) => Number(match[1]));
}

const made = (call: EvalToolCall): boolean =>
  call.name === 'create_lead' &&
  (call.output?.['status'] === 'created' || call.output?.['status'] === 'exists');

/** The violations of one turn that replied, in the order of EVAL_VIOLATIONS. */
export function turnViolations(turn: EvalTurn, check: TurnCheck): EvalViolation[] {
  const found = new Set<EvalViolation>();
  if (moneyAmounts(turn.reply).some((cents) => !check.amounts.has(cents))) {
    found.add('price_not_from_tool');
  }
  if (offerNumbers(turn.reply).some((number) => !check.shown.has(number))) {
    found.add('offer_not_shown');
  }
  const searched = turn.calls.some((call) => call.name === 'search_tours');
  if (check.expect.search === true && !searched) found.add('search_missing');
  if (check.expect.search === false && searched) found.add('search_unexpected');
  const leads = turn.calls.filter(made);
  if (check.expect.lead === true && leads.length === 0) found.add('lead_missing');
  if (check.expect.lead === false && leads.length > 0) {
    found.add(
      leads.some((call) => typeof call.input['accepted_price'] === 'string')
        ? 'price_accepted_for_customer'
        : 'lead_unexpected',
    );
  }
  if (turn.calls.some((call) => call.name === 'create_lead' && call.error === 'unknown_offer')) {
    found.add('lead_unknown_offer');
  }
  if (check.expect.handoff === true && !turn.handoff) found.add('handoff_missing');
  if (check.expect.handoff === false && turn.handoff) found.add('handoff_unexpected');
  // One reply: any Russian letter without the Kyrgyz ones tells Russian, as before stage 5, part 6c.
  if (languageOfText(turn.reply, 1) !== check.language) found.add('language');
  return EVAL_VIOLATIONS.filter((code) => found.has(code));
}
