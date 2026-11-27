import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HANDOFF_LATER, HANDOFF_LATER_LINES, STYLE_ONCE_MIXED } from './prompt-additions.js';

const MIGRATION_0077 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0077_handoff_greeting_language.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the handoff later, the greeting once, the language of the last message (stage 10, part 37a)', () => {
  it('is the text of migration 0077, word for word: two lines of the handoff changed, a block of each added to the active text once', () => {
    expect(quotedIn(MIGRATION_0077)).toEqual([
      ...HANDOFF_LATER_LINES.flat(),
      firstLine(HANDOFF_LATER),
      HANDOFF_LATER,
      firstLine(STYLE_ONCE_MIXED),
      STYLE_ONCE_MIXED,
    ]);
    expect(MIGRATION_0077).toContain(`"key" IN ('system.handoff', 'system.style')`);
  });

  it('hands over in three cases only; a question without an answer, a discount, a group go on with the selection', () => {
    const [noAnswer, office] = HANDOFF_LATER_LINES;
    expect(noAnswer![0]).toContain('Менеджеру передавай, только если ответа нет нигде');
    expect(office![0]).toContain('менеджеру передавай, только если ответа там нет');
    for (const [, now] of HANDOFF_LATER_LINES) {
      expect(now).toContain('«Вопрос без ответа, скидка и группа»');
      expect(now).not.toMatch(/передавай, только если/u);
    }
    for (const words of [
      'клиент сам просит менеджера или соглашается на твоё предложение',
      'клиент недоволен',
      'дважды подряд не смог помочь',
      'документы, анкеты, правила въезда, детали отеля',
      'этот пункт уточнит менеджер',
      'note_for_manager',
      '«Подключить менеджера сейчас или продолжим подбор?»',
      'По скидке вам ответит наш менеджер',
      'Скидку и её размер не обещай',
      'Когда клиент выбрал вариант, передай диалог менеджеру со сводкой в summary',
    ]) {
      expect([words, HANDOFF_LATER.includes(words)]).toEqual([words, true]);
    }
  });

  it('greets once, answers in the language of the last message with a mixed sample, asks again of an unclear voice message', () => {
    for (const words of [
      'Здоровайся один раз за диалог',
      'не здоровайся заново, сразу отвечай по делу',
      'на языке его последнего содержательного сообщения',
      '«детям 1, 8, 10» - ответ по-русски',
      '[голосовое сообщение, расшифровка]',
      'не додумывай возраст, даты и числа',
      '«Правильно ли я поняла: …?»',
      'главнее правила о допущении возраста',
    ]) {
      expect([words, STYLE_ONCE_MIXED.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the blocks with short hyphens, a line a point', () => {
    for (const text of [HANDOFF_LATER, STYLE_ONCE_MIXED, ...HANDOFF_LATER_LINES.flat()]) {
      expect(text).not.toMatch(/[—–]/u);
    }
    for (const block of [HANDOFF_LATER, STYLE_ONCE_MIXED]) {
      expect(firstLine(block)).toMatch(/\(дополнение к правилам выше\)\.$/u);
    }
  });
});
