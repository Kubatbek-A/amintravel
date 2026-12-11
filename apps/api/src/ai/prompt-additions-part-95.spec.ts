import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DIALOGUE_FIXES_LINES, INSTAGRAM_LOOK, INSTAGRAM_PHONE } from './prompt-additions.js';

const MIGRATION_0126 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0126_dialogue_attachments_lead.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the lines of the dialogues of 2026-12-11 in the prompts (stage 10, part 95)', () => {
  it('are the texts of migration 0126, word for word, over the active texts of five prompts', () => {
    expect(quotedIn(MIGRATION_0126)).toEqual(DIALOGUE_FIXES_LINES.flat());
    for (const key of [
      'system.channel.instagram',
      'system.channel.whatsapp',
      'system.style',
      'system.handoff',
      'system.sales',
    ]) {
      expect(MIGRATION_0126).toContain(`'${key}'`);
    }
    expect(MIGRATION_0126).toContain('char_length("content") > 20000');
  });

  it('finds the lines of Instagram in the texts of 0070 and 0065; no new line holds the one it replaces', () => {
    const [video, example, liked, forList] = DIALOGUE_FIXES_LINES as [
      [string, string],
      [string, string],
      [string, string],
      [string, string],
    ];
    expect(INSTAGRAM_LOOK[1]).toContain(video[0]);
    for (const [was] of [example, liked, forList]) expect(INSTAGRAM_PHONE).toContain(was);
    // A run again changes nothing.
    for (const [was, now] of DIALOGUE_FIXES_LINES) expect(now).not.toContain(was);
  });

  it('says nothing of a file not read, the booking as the reason of the phone, one question, the step to the trip; short hyphens, no city', () => {
    const all = DIALOGUE_FIXES_LINES.map(([, now]) => now).join('\n');
    expect(all).toContain('прислать скриншот не проси');
    expect(all).toContain('проверил наличие и цену и оформил бронь');
    expect(all).toContain('проверит наличие и цену и оформит бронь');
    expect(all).not.toContain('подтвердит бронь');
    expect(all).not.toContain('подтвердил бронь');
    expect(all).toContain('выбрал показанный вариант в ответ на вопрос, какой ближе');
    expect(all).toContain('прислать подборку в WhatsApp вместо заявки не предлагай');
    expect(all).toContain('не больше чем одним вопросом');
    expect(all).toContain('«Куда и когда планируете поездку?»');
    expect(all).not.toMatch(/[—–]/u);
    expect(all).not.toMatch(/Бишкек|Алмат/u);
    // The rules of the sales of the server are about 19 950 long after 0125: 10 more fit.
    const [was, now] = DIALOGUE_FIXES_LINES.at(-1)!;
    expect(now.length - was.length).toBeLessThanOrEqual(10);
  });
});
