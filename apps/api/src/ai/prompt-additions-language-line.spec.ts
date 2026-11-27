import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STYLE_LANGUAGE_LINE, STYLE_ONCE_MIXED } from './prompt-additions.js';

const MIGRATION_0078 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0078_style_language_line.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the line of the language of the turn in the style (stage 10, part 38)', () => {
  it('is the text of migration 0078, word for word: the line of 0077 replaced in the active style', () => {
    const [was, now] = STYLE_LANGUAGE_LINE;
    expect(quotedIn(MIGRATION_0078)).toEqual([was, now]);
    expect(MIGRATION_0078).toContain(`WHERE "key" = 'system.style' AND "active"`);
    expect(STYLE_ONCE_MIXED.split('\n')).toContain(was);
  });

  it('names the firm line of the turn as the code writes it, the hint as a hint', () => {
    const [was, now] = STYLE_LANGUAGE_LINE;
    expect(was).toContain('только подсказка: язык последнего сообщения клиента главнее');
    expect(now).toContain(
      'Строка хода «Последнее сообщение клиента - на …» - не подсказка: отвечай на этом языке.',
    );
    expect(now).toContain(
      'Строка «Язык клиента, по оценке системы» - подсказка, когда последнее сообщение язык не показало.',
    );
    expect(now).not.toMatch(/[—–\n]/u);
    expect(now.startsWith('- ')).toBe(true);
  });
});
