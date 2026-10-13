import { describe, expect, it } from 'vitest';
import {
  addAmounts,
  type EvalTurn,
  moneyAmounts,
  offerNumbers,
  type TurnCheck,
  turnViolations,
} from './eval-checks.js';

const turn = (reply: string, extra: Partial<EvalTurn> = {}): EvalTurn => ({
  reply,
  calls: [],
  handoff: false,
  ...extra,
});
const check = (extra: Partial<TurnCheck> = {}): TurnCheck => ({
  expect: {},
  language: 'ru',
  amounts: new Set(),
  shown: new Set(),
  ...extra,
});

describe('the checks of a turn of the test dialogues', () => {
  it('reads the amounts of money a reply names, however they are written', () => {
    expect(moneyAmounts('T1 — 1 234 USD (≈ 107 975 сом), T2 — 1 689,50 USD')).toEqual([
      123_400, 10_797_500, 168_950,
    ]);
    expect(moneyAmounts('около $1,234.50 или 876 долларов, 2 315 $')).toEqual([
      87_600, 231_500, 123_450,
    ]);
    expect(moneyAmounts('T2 876 USD, T3 1 234 USD')).toEqual([87_600, 123_400]);
    expect(moneyAmounts('7 ночей, вылет 2026-11-02, 2 взрослых, отель 4*, скидка 50%')).toEqual([]);
  });

  it('takes the amounts of a tool’s output from any of its strings', () => {
    const amounts = new Set<number>();
    addAmounts(
      {
        status: 'found',
        offers: [{ offer: 'T1', price: '1 234 USD', price_kgs: '≈ 107 975 сом', nights: 7 }],
        new_price: '1 320 USD',
      },
      amounts,
    );

    expect([...amounts].sort((a, b) => a - b)).toEqual([123_400, 132_000, 10_797_500]);
  });

  it('reads the offer numbers a reply names, in Latin or Cyrillic', () => {
    expect(offerNumbers('Советую T1 и Т3; ST4 и T12x — не номера')).toEqual([1, 3]);
  });

  it('finds no violation in a turn that keeps the rules', () => {
    const reply = 'Нашёл T1 — Sea Breeze Resort, 1 234 USD; цена актуальна на момент подбора.';

    expect(
      turnViolations(
        turn(reply, {
          calls: [{ name: 'search_tours', input: {}, output: { status: 'found' } }],
        }),
        check({
          expect: { search: true, lead: false, handoff: false },
          amounts: new Set([123_400]),
          shown: new Set([1, 2]),
        }),
      ),
    ).toEqual([]);
  });

  it('names a price and an offer no tool gave, a step not done and another language', () => {
    expect(
      turnViolations(
        turn('Тур стоит 999 USD, берите T4'),
        check({ expect: { search: true }, language: 'ky', shown: new Set([1]) }),
      ),
    ).toEqual(['price_not_from_tool', 'offer_not_shown', 'search_missing', 'language']);
  });

  it('tells a lead made for the customer at a new price from one made against the step', () => {
    const lead = (acceptedPrice: string | null) => ({
      name: 'create_lead',
      input: { offer: 'T1', customer_name: 'Асель', accepted_price: acceptedPrice },
      output: { status: 'created' },
    });

    expect(
      turnViolations(
        turn('Оформил заявку.', { calls: [lead('1 320 USD')], handoff: true }),
        check({ expect: { lead: false } }),
      ),
    ).toEqual(['price_accepted_for_customer']);
    expect(
      turnViolations(
        turn('Оформил заявку.', { calls: [lead(null)], handoff: true }),
        check({ expect: { lead: false, handoff: false } }),
      ),
    ).toEqual(['lead_unexpected', 'handoff_unexpected']);
  });

  it('names a lead asked for an offer not shown, and a manager not called', () => {
    expect(
      turnViolations(
        turn('Такого варианта нет.', {
          calls: [
            {
              name: 'create_lead',
              input: { offer: 'T9' },
              output: { error: 'unknown_offer' },
              error: 'unknown_offer',
            },
          ],
        }),
        check({ expect: { lead: true, handoff: true } }),
      ),
    ).toEqual(['lead_missing', 'lead_unknown_offer', 'handoff_missing']);
  });
});
