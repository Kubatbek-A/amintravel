import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { noteText } from '../conversations/system-notes.js';
import { AiTools } from './ai-tools.js';
import type { WrittenPhoneOutcome } from './customer-phone.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
const SUMMARY = 'Просит подборку в WhatsApp';
const NOTE = `AI передал диалог менеджеру: другая причина.\nКратко: ${SUMMARY}`;

/** The tools whose store of numbers answers `kept`; the numbers it was asked to keep, kept. */
const toolsKeeping = (asked: string[], kept: WrittenPhoneOutcome = 'kept') =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: unused, current: unused },
    settings,
    {
      create: unused,
      keepPhone: (_conversationId: string, phone: string) => {
        asked.push(phone);
        return Promise.resolve(kept);
      },
    },
    { active: () => Promise.resolve(new Map()) },
  );
const handoff = (phone: string | null) =>
  JSON.stringify({ reason: 'other', summary: SUMMARY, customer_phone: phone });

/**
 * The phone the customer wrote at a handoff to a manager without a lead (stage 10, part 28; the
 * owner, 2026-11-24): to the card as with a lead (part 26), in the stored form; a number the card
 * did not take — to the note of the handoff; what is no number — the handoff goes all the same.
 */
describe('the phone the customer wrote, at a handoff without a lead (stage 10, part 28)', () => {
  it('is kept for the customer in the stored form; the note has no number then', async () => {
    const asked: string[] = [];

    const result = await toolsKeeping(asked).call(
      'handoff_to_human',
      handoff('+996 (555) 12-34-56'),
      context,
    );

    expect(asked).toEqual(['996555123456']);
    expect(result.error).toBeUndefined();
    expect(result.output['status']).toBe('handed_over');
    expect(result.output['phone_ignored']).toBeUndefined();
    expect(JSON.stringify(result.output)).not.toContain('996555123456');
    expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    expect(noteText(result.handoff!, null)).toBe(NOTE);
  });

  it('shows the manager a number the card did not take, in the note of the handoff', async () => {
    const call = (kept: WrittenPhoneOutcome) =>
      toolsKeeping([], kept).call('handoff_to_human', handoff('+996 555 123 456'), context);
    const shared = await call('shared');
    const other = await call('other');
    const erased = await call('erased');

    expect(shared.handoff).toEqual({
      reason: 'asked',
      topic: 'other',
      summary: SUMMARY,
      phone: { number: '996555123456', kept: 'shared' },
    });
    expect(noteText(shared.handoff!, null)).toBe(
      `${NOTE}\nТелефон из диалога: +996555123456 (номер есть у другого клиента, в карточку не записан)`,
    );
    expect(noteText(other.handoff!, null)).toBe(
      `${NOTE}\nТелефон из диалога: +996555123456 (у клиента другой номер, в карточку не записан)`,
    );
    expect(erased.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    for (const result of [shared, other, erased]) {
      expect(result.output['status']).toBe('handed_over');
      expect(JSON.stringify(result.output)).not.toContain('996555123456');
    }
  });

  it('hands over without what is no number, and tells the model so (phone_ignored)', async () => {
    const asked: string[] = [];

    for (const typed of ['0555 123 456', 'не дам', '12345']) {
      const result = await toolsKeeping(asked).call('handoff_to_human', handoff(typed), context);

      expect([typed, result.error]).toEqual([typed, undefined]);
      expect(result.output['status']).toBe('handed_over');
      expect(result.output['phone_ignored']).toContain('не переспрашивай');
      expect(JSON.stringify(result.output)).not.toContain(typed);
      expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    }
    for (const none of [null, '  ']) {
      const result = await toolsKeeping(asked).call('handoff_to_human', handoff(none), context);

      expect(result.output['phone_ignored']).toBeUndefined();
      expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
    }
    expect(asked).toEqual([]);
  });

  it('keeps no number without a store of numbers (the test chat), the handoff the same', async () => {
    const tools = new AiTools(
      { search: unused },
      { options: unused },
      { number: unused, find: unused, current: unused },
      settings,
      { create: unused },
      { active: () => Promise.resolve(new Map()) },
    );

    const result = await tools.call('handoff_to_human', handoff('+996 555 123 456'), context);

    expect(result.handoff).toEqual({ reason: 'asked', topic: 'other', summary: SUMMARY });
  });

  it('is the last field of handoff_to_human; the tool says the number goes there, not in the summary', () => {
    const definition = toolsKeeping([]).definitions.find((one) => one.name === 'handoff_to_human')!;
    const parameters = definition.parameters as {
      properties: Record<string, { description?: string }>;
    };

    expect(Object.keys(parameters.properties)).toEqual(['reason', 'summary', 'customer_phone']);
    expect(parameters.properties['customer_phone']!.description).toContain('с кодом страны');
    expect(definition.description).toContain('передай в customer_phone, а не в summary');
  });
});
