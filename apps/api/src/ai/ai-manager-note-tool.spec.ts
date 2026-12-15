import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_NOTE_MAX, aiNoteText } from '../conversations/system-notes.js';
import { AI_RULES } from './ai-context.js';
import { AiTools, NOTED_FOR_MANAGER } from './ai-tools.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
const QUESTION = 'Клиент спросил про анкеты для въезда в Китай, ответа в базе нет';

/** The tools whose store of notes keeps them in `notes`; without a store — the test chat. */
const toolsNoting = (notes?: [string, string][]) =>
  new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: unused, current: unused },
    settings,
    notes === undefined
      ? { create: unused }
      : {
          create: unused,
          noteForManager: (conversationId: string, note: string) => {
            notes.push([conversationId, note]);
            return Promise.resolve();
          },
        },
    { active: () => Promise.resolve(new Map()) },
  );
const describedBy = (tools: AiTools, name: string) =>
  JSON.stringify(tools.definitions.find((definition) => definition.name === name));

/*
 * Stage 10, part 37a (the task of 26.11, task 5: one question without an answer handed the
 * conversation over in the middle of the selection; the owner: «может спросить у него, нужен ли
 * менеджер»): the AI leaves the manager a note in the conversation and goes on.
 */
describe('a note for the manager without a handoff (stage 10, part 37a)', () => {
  it('leaves the note in the conversation, hands nothing over and tells the model to go on', async () => {
    const notes: [string, string][] = [];

    const result = await toolsNoting(notes).call(
      'note_for_manager',
      JSON.stringify({ note: `  ${QUESTION}  ` }),
      context,
    );

    expect(result.error).toBeUndefined();
    expect(result.handoff).toBeUndefined();
    expect(result.output).toEqual({ status: 'noted', message: NOTED_FOR_MANAGER });
    expect(NOTED_FOR_MANAGER).toContain('продолжай подбор');
    expect(notes).toEqual([[context.conversationId, QUESTION]]);
  });

  it('asks for the words of an empty note and writes nothing', async () => {
    const notes: [string, string][] = [];

    const result = await toolsNoting(notes).call(
      'note_for_manager',
      JSON.stringify({ note: '   ' }),
      context,
    );

    expect(result.output['status']).toBe('empty');
    expect(result.handoff).toBeUndefined();
    expect(notes).toEqual([]);
  });

  it('writes nothing without a store of notes (the test chat), the model goes on all the same', async () => {
    const result = await toolsNoting().call(
      'note_for_manager',
      JSON.stringify({ note: QUESTION }),
      context,
    );

    expect(result.output).toEqual({ status: 'noted', message: NOTED_FOR_MANAGER });
    expect(result.handoff).toBeUndefined();
  });

  it('is a note of the system the panel shows: the AI goes on, the conversation is not handed over', () => {
    expect(aiNoteText(QUESTION)).toBe(
      `AI оставил пометку для менеджера (диалог не передан): ${QUESTION}`,
    );
    // Stage 10, part 42: two notes of 330 and 360 characters were refused at 300.
    expect(AI_NOTE_MAX).toBe(600);
  });

  it('takes a note of 600 characters (stage 10, part 42)', async () => {
    const result = await toolsNoting().call(
      'note_for_manager',
      JSON.stringify({ note: 'а'.repeat(600) }),
      context,
    );

    expect(result.output['status']).toBe('noted');
  });

  it('comes last but find_facts of part 90 and the excursion tours of part 97: the cache of the prompt resets once each', () => {
    const tools = toolsNoting([]);

    // Stage 10, part 107: set_follow_up last.
    expect(tools.definitions.at(-6)!.name).toBe('note_for_manager');
    expect(describedBy(tools, 'note_for_manager')).toContain('не передавая');
  });

  it('hands over when asked, agreed, displeased or twice not helped; a question without an answer, a discount, a group — a note, and the selection goes on', () => {
    const tools = toolsNoting([]);
    const handoff = describedBy(tools, 'handoff_to_human');

    expect(handoff).toContain('согласился на твоё предложение');
    expect(handoff).toContain('дважды подряд не смог помочь');
    expect(handoff).toContain('note_for_manager');
    expect(handoff).not.toContain('дать скидку');
    expect(describedBy(tools, 'search_knowledge_base')).toContain('note_for_manager');
    expect(describedBy(tools, 'get_hotel_info')).not.toContain('передай менеджеру');
    expect(AI_RULES).not.toContain('нужно то, чего ты сделать не можешь');
    expect(AI_RULES).not.toContain('а если ответа нет и там — вызови handoff_to_human');
    expect(AI_RULES).toContain('оставь пометку note_for_manager');
    expect(AI_RULES).toContain('не додумывай по ней возраст, даты и числа');
  });
});
