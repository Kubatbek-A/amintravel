import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SALES_AGREEMENT_LINES,
  SALES_COMPARE,
  SALES_MANNER,
  SALES_MANNER_LINES,
  SALES_TONE,
} from './prompt-additions.js';

const MIGRATION_0079 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0079_sales_manner.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the manner of the sales: the question, the lead, the advice, the pause (stage 10, part 39)', () => {
  it('is the text of migration 0079, word for word: six lines changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0079)).toEqual([
      ...SALES_MANNER_LINES.flat(),
      firstLine(SALES_MANNER),
      SALES_MANNER,
    ]);
    expect(MIGRATION_0079).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('replaces the lines the earlier migrations wrote', () => {
    const [six, seven, details, photos, fine, instead] = SALES_MANNER_LINES;
    expect(six![0]).toContain('Заканчивай каждое сообщение одним следующим шагом');
    expect(seven![0]).toBe(SALES_AGREEMENT_LINES[0]![1]);
    expect(details![0]).toBe(SALES_AGREEMENT_LINES[2]![1]);
    expect(SALES_TONE.split('\n')).toContain(photos![0]);
    expect(SALES_COMPARE.split('\n')).toContain(fine![0]);
    expect(SALES_TONE.split('\n')).toContain(instead![0]);
    for (const [was, now] of SALES_MANNER_LINES) {
      expect(now).not.toBe(was);
      expect(now.slice(0, 2)).toBe(was.slice(0, 2));
    }
  });

  it('asks at the end only when needed, offers the lead when one variant is chosen, says nothing of photos unasked', () => {
    const [six, seven, details, photos, fine, instead] = SALES_MANNER_LINES.map(([, now]) => now);
    expect(six).toContain('Вопрос в конце - не в каждом сообщении.');
    expect(six).toContain('без «Рассказать подробнее?» и «Продолжим подбор?»');
    expect(seven).toContain('Заявку предлагай, когда клиент остановился на одном варианте');
    expect(seven).not.toContain('предложи следующий шаг одним вопросом');
    expect(details).toContain('заявку сразу не предлагай');
    expect(photos).toContain('а клиент просил фото');
    expect(photos).toContain('об отсутствии фото не пиши');
    expect(fine).toContain('имя не спрашивай и заявку не предлагай');
    expect(instead).toContain('(только когда клиент просил фото)');
  });

  it('tells the pause, the agency’s hotel, the resorts, the ages, the hotel recounted, the dates, the rating, no apology', () => {
    for (const words of [
      '«Клиент вернулся после перерыва» или «Менеджер вернул тебе диалог»',
      'это главнее правила «Здоровайся один раз за диалог»',
      'спроси одним вопросом, чем помочь',
      'это главнее строки роли «довести клиента до заявки»',
      'отель, который советует турфирма (why agency_pick)',
      'главным советом его не называй',
      'price_level middle',
      'resorts_missing',
      'сначала спроси возраст каждого ребёнка',
      'Возраст детей из прежнего запроса другой семьи',
      'find_hotel_tours с ним, теми же датами и новым составом',
      'вылет ближе всего к ней',
      'назови найденную дату каждого отрезка с ценой «от»',
      'high_guest_score: true',
      '«с высокими оценками гостей»',
      'спрашивай один раз за диалог',
      'Не извиняйся за прошлый ответ',
      'Сообщение клиента - ответ на твой последний вопрос («Да», «второй», имя и фамилия) - это продолжение',
      'это главнее строки «Оценку гостей, рейтинг и число отзывов отеля не называй»',
    ]) {
      expect([words, SALES_MANNER.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point', () => {
    for (const text of [SALES_MANNER, ...SALES_MANNER_LINES.flat()]) {
      expect(text).not.toMatch(/[—–]/u);
    }
    expect(firstLine(SALES_MANNER)).toMatch(/\(дополнение к правилам выше\)\.$/u);
  });
});
