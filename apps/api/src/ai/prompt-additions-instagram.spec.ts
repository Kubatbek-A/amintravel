import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INSTAGRAM_LOOK, INSTAGRAM_LOOK_MARK } from './prompt-additions.js';

const MIGRATION_0070 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0070_instagram_look.sql'),
  'utf8',
);
const MIGRATION_0050 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0050_prompts_by_channel.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the text of the channel of Instagram by the draft of 25.11 (stage 10, part 32b)', () => {
  const [was, now] = INSTAGRAM_LOOK;

  it('is the text of migration 0070 word for word, once: the five lines replaced, else the draft first', () => {
    expect(quotedIn(MIGRATION_0070)).toEqual([was, was, was, now, was, now, INSTAGRAM_LOOK_MARK]);
    expect(MIGRATION_0070).toContain(`WHERE "key" = 'system.channel.instagram' AND "active"`);
    expect(now).toContain(INSTAGRAM_LOOK_MARK);
    expect(was).not.toContain(INSTAGRAM_LOOK_MARK);
  });

  it('replaces the five lines of migration 0050, their dashes made short by 0064', () => {
    expect(MIGRATION_0050.replace(/[—–]/gu, '-')).toContain(`$prompt$${was}$prompt$`);
    expect(was).toContain('короткими пунктами со знаком «- »');
  });

  it('tells no line to begin with «-», a point with an emoji, a blank line between the parts, the question last', () => {
    expect(now.split('\n')).toHaveLength(10);
    expect(now).toContain('Строку не начинай со знака «-»');
    expect(now).toContain('нет подходящего - с «▫️»');
    expect(now).toContain('Между частями сообщения ставь пустую строку');
    expect(now).toContain('Вопрос клиенту пиши последней строкой');
    expect(now).toContain('Сообщение - не длиннее 900 знаков.');
    expect(now).not.toMatch(/^[-•*]\s/mu);
    expect(now).not.toMatch(/[—–]/u);
  });
});
