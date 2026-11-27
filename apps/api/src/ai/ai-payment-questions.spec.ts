import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';
import { HANDOFF_PROMPT } from './prompt-additions.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const tools = new AiTools(
  { search: unused },
  { options: unused },
  { number: unused, find: unused, current: unused },
  {} as never,
  { create: unused },
  { active: unused },
);
const definitionOf = (name: string) =>
  JSON.stringify(tools.definitions.find((one) => one.name === name));

/**
 * «Как оплатить», «как забронировать», «где офис»: the AI answers them by the agency's rules and the
 * knowledge base, and hands the conversation over only when neither has the answer, or for what
 * only a manager does (stage 5, part 6c: a voice message with these questions went to a manager).
 */
describe('the questions of payment and booking', () => {
  it('are no reason of handoff_to_human: taking a payment, a discount, documents are', () => {
    const handoff = definitionOf('handoff_to_human');

    expect(handoff).not.toContain('(скидка, оплата');
    // Stage 10, part 37a: what only the agency decides — once the customer chose a variant; one
    // question without an answer is a note, not a handoff.
    expect(handoff).toContain(
      'cannot_help — ты дважды подряд не смог помочь клиенту, или он выбрал вариант, а нужно то, что решает только турфирма (скидка, особые условия, оплата, документы)',
    );
    expect(handoff).toContain('Один вопрос без ответа в базе — не причина');
  });

  it('are answered by the rules of the agency and the knowledge base, the prompt of the handoff says (stage 10, part 12)', () => {
    expect(HANDOFF_PROMPT).toContain(
      '— На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base); менеджеру передавай, только если ответа там нет.',
    );
    expect(definitionOf('get_offer_details')).toContain(
      'как оплатить — в правилах турфирмы и базе знаний',
    );
  });
});
