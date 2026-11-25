import { describe, expect, it } from 'vitest';
import { STYLE_KYRGYZ } from '../prompt-additions.js';
import { BOOKISH_KYRGYZ, type EvalTurn, kyrgyzViolations } from './eval-checks.js';

/*
 * Plain Kyrgyz in its own alphabet (stage 10, part 30; the owner, 2026-11-25): a letter ң, ө or ү;
 * no Latin but the names the tools and the list gave, links and codes; none of the book words.
 */

const turn = (reply: string, more: Partial<EvalTurn> = {}): EvalTurn => ({
  reply,
  calls: [],
  handoff: false,
  ...more,
});

describe('plain Kyrgyz in its alphabet (stage 10, part 30)', () => {
  it('passes a plain reply with the Kyrgyz letters', () => {
    expect(
      kyrgyzViolations(turn('Саламатсызбы! ☀️\nООба, Түркияга турлар бар.\nКанча киши барасыз?')),
    ).toEqual([]);
  });

  it('catches a reply without ң, ө, ү', () => {
    expect(kyrgyzViolations(turn('Салам!\nТурцияга турлар бар.\nКанча киши барасыз?'))).toEqual([
      'kyrgyz_letters',
    ]);
  });

  it('catches Latin, but not the names of the tools and the list, links, currencies and meals', () => {
    const calls = [
      {
        name: 'search_tours',
        input: {},
        output: { offers: [{ hotel: 'Sea Star Resort', room: 'Standard Room' }] },
      },
    ];
    const named = turn(
      'Sea Star Resort, Standard Room - 1 200 USD, AI.\nКөбүрөөк: https://amin.travel/tour?id=5\nWhatsApp аркылуу жазыңыз.',
      { calls, list: { text: '№1 Lime Beach 4★', offers: [] } as never },
    );
    expect(kyrgyzViolations(named)).toEqual([]);
    expect(
      kyrgyzViolations(turn('Lime Beach жакшы отель, бөлмөсү кенен.', { list: named.list! })),
    ).toEqual([]);
    expect(kyrgyzViolations(turn('Түркияга турлар бар, mega skidka.'))).toEqual(['latin_in_reply']);
  });

  it('catches every book word the style names, in any form', () => {
    const named = /Книжных и канцелярских слов не пиши: (.+)\.$/mu.exec(STYLE_KYRGYZ)![1]!;
    const words = [...named.matchAll(/«([^»]+)»/gu)].map((match) => match[1]!);
    expect(words).toHaveLength(7);
    for (const word of words) {
      expect([word, BOOKISH_KYRGYZ.test(`Түркияга ${word} деп жазышат.`)]).toEqual([word, true]);
    }
    expect(kyrgyzViolations(turn('Түркияга виза талап кылынбайт.'))).toEqual(['bookish_kyrgyz']);
    expect(kyrgyzViolations(turn('Документтерди менеджер өзү тастыктайт.'))).toEqual([
      'bookish_kyrgyz',
    ]);
    expect(kyrgyzViolations(turn('Түркияга виза керек эмес.\nКайда баргыңыз келет?'))).toEqual([]);
  });
});
