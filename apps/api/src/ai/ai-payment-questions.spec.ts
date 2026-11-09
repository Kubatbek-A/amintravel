import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';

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
    expect(handoff).toContain(
      'cannot_help — нужно то, чего ты сделать не можешь (принять оплату, дать скидку, оформить документы, особые условия)',
    );
    expect(handoff).toContain('ни в правилах турфирмы, ни в get_hotel_info, ни в базе знаний');
  });

  it('are answered by the rules of the agency and the knowledge base, the rules of the code say', () => {
    expect(AI_RULES).toContain(
      '- На вопросы, как оплатить или забронировать тур, где офис и когда он работает, отвечай по правилам агентства и статьям базы знаний (search_knowledge_base).',
    );
    expect(AI_RULES).toContain('Передавай такой вопрос менеджеру, только если ответа там нет');
    expect(definitionOf('get_offer_details')).toContain(
      'как оплатить — в правилах турфирмы и базе знаний',
    );
  });
});
