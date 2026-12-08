import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { SALES_PHOTOS } from './prompt-additions.js';

const MIGRATION_0121 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0121_sales_hotel_photos.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the photos of the hotels and the rooms in the rules of the sales (stage 10, part 71)', () => {
  it('is the text of migration 0121, word for word: the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0121)).toEqual([SALES_PHOTOS, SALES_PHOTOS.split('\n')[0]]);
    expect(MIGRATION_0121).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0121).toContain('char_length("content") > 20000');
  });

  it('names the kinds and the categories, the example told as one, no room of another, only when asked', () => {
    for (const words of [
      'Фото отеля и номеров (дополнение к правилам выше).',
      'только когда клиент сам просит',
      'пляж, бассейн, территория, ресторан и еда, бар, развлечения, для детей, спа и спорт',
      'на одного, двоих, троих, с детьми, с доп. кроватью, смежные',
      'пример номера такой вместимости в этом отеле',
      'а не обязательно номер тура',
      'Другой номер за номер тура не выдавай',
      'example_show',
      'Прислать фото позже не обещай',
    ]) {
      expect([words, SALES_PHOTOS.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_PHOTOS).not.toMatch(/[—–]/u);
    expect(SALES_PHOTOS.length).toBeLessThan(1_000);
  });

  it('keeps the guarantee in the rules of the code: what to pass in show, the example told as one', () => {
    expect(AI_RULES).toContain('Что просят показать, передай в show');
    expect(AI_RULES).toContain(
      'example: true — это пример номера такой вместимости в отеле, а не номер тура: так и скажи',
    );
  });
});
