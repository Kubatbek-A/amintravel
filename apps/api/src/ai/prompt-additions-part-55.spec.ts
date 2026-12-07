import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  HANDOFF_SMOOTH,
  HANDOFF_TERM_LINES,
  INSTAGRAM_PHONE,
  INSTAGRAM_PHONE_LINES,
} from './prompt-additions.js';

const migration = (name: string) =>
  readFileSync(join(import.meta.dirname, `../../drizzle/${name}.sql`), 'utf8');
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const replaced = (text: string, lines: readonly (readonly [string, string])[]) =>
  lines.reduce((was, [from, to]) => was.replace(from, () => to), text);

describe('the term of the manager and the phone of Instagram in the rules (stage 10, part 55)', () => {
  it('are the texts of migrations 0105 and 0109, word for word, over the active texts', () => {
    const handoff = migration('0105_handoff_reply_promise');
    const instagram = migration('0109_instagram_phone_always');
    expect(quotedIn(handoff)).toEqual(HANDOFF_TERM_LINES.flat());
    expect(quotedIn(instagram)).toEqual(INSTAGRAM_PHONE_LINES.flat());
    expect(handoff).toContain(`WHERE "key" = 'system.handoff' AND "active"`);
    expect(instagram).toContain(`WHERE "key" = 'system.channel.instagram' AND "active"`);
    for (const sql of [handoff, instagram]) {
      expect(sql).toContain('char_length("content") > 20000');
    }
  });

  it('finds every line in the texts of 0068 and 0065, and says 15 minutes and «завтра после 10:00»', () => {
    for (const [from] of HANDOFF_TERM_LINES) expect(HANDOFF_SMOOTH).toContain(from);
    for (const [from] of INSTAGRAM_PHONE_LINES) expect(INSTAGRAM_PHONE).toContain(from);
    const handoff = replaced(HANDOFF_SMOOTH, HANDOFF_TERM_LINES);
    expect(handoff).toContain('в течение 15 минут');
    expect(handoff).toContain('завтра после 10:00');
    expect(handoff).toContain('своих сроков не придумывай');
    expect(handoff).not.toContain('в течение часа');
    expect(handoff).not.toContain('своими словами');
    const instagram = replaced(INSTAGRAM_PHONE, INSTAGRAM_PHONE_LINES);
    expect(instagram).toContain('для заявки спрашивай его всегда');
    expect(instagram).toContain('попроси второй раз и объясни зачем');
    expect(instagram).toContain('«Телефон не дал»');
    expect(instagram).not.toContain('не переспрашивай и оформляй заявку без телефона');
    expect(instagram).not.toContain('один раз за диалог');
    // Before the list the phone is still not asked.
    expect(instagram).toContain('В первом сообщении и до подборки телефон не проси.');
    for (const text of [handoff, instagram]) expect(text).not.toMatch(/[—–]/u);
  });
});
