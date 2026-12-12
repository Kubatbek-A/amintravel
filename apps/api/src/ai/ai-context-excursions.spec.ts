import { describe, expect, it } from 'vitest';
import { AI_RULES, type AiContext, assembleContext, type ContextSource } from './ai-context.js';
import type { ActivePrompts } from './prompts-store.js';

/*
 * The line of the excursion tours in the turn's message (stage 10, part 97; the owner: «Задавать
 * все кто хочет в турцию»): the countries that have tours, the question of the kind of the rest
 * while it is open; the list of the tours counts as offers shown (the check of the consent).
 */

const NOW = new Date('2026-12-12T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([['system.role', { version: 1, content: 'Роль' }]]);
const turnOf = (context: AiContext) => {
  const content = context.input.at(-1)!.content;
  if (typeof content !== 'string') throw new Error('the turn is not a text');
  return content;
};
const message = (author: 'customer' | 'ai', text: string, id: string) => ({
  id,
  author,
  type: 'text' as const,
  text,
  occurredAt: NOW,
  editedAt: null,
});
const SOURCE: ContextSource = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'whatsapp',
  phoneKnown: true,
  language: null,
  consentAt: null,
  aiReplied: false,
  prompts: PROMPTS,
  offers: [],
  now: NOW,
  history: [message('customer', 'Хотим в Турцию 10 января, двое взрослых', 'm1')],
  excursions: [{ country: 'Турция', tours: ['Великолепный век', 'Бест-комби'] }],
};

describe('the excursion tours in the turn (stage 10, part 97)', () => {
  it('names the countries and their tours, asks the kind first while it is open', () => {
    const context = assembleContext(SOURCE);

    expect(turnOf(context)).toContain('Турция - «Великолепный век», «Бест-комби»');
    expect(turnOf(context)).toContain('отдых в отеле на море или экскурсионный тур по городам');
    expect(context.excursionsAsk).toEqual(['Турция']);
    expect(context.instructions).not.toContain('Великолепный век');
  });

  it('asks nothing when the customer said the kind, or the question was asked', () => {
    const said = assembleContext({
      ...SOURCE,
      history: [message('customer', 'Хотим в Турцию на море, отель всё включено', 'm1')],
    });
    const asked = assembleContext({
      ...SOURCE,
      history: [
        message('customer', 'Да, экскурсионный', 'm3'),
        message(
          'ai',
          'Вам интереснее отдых в отеле на море или экскурсионный тур по городам?',
          'm2',
        ),
        message('customer', 'Хотим в Турцию', 'm1'),
      ],
    });

    for (const context of [said, asked]) {
      expect(context.excursionsAsk).toBeUndefined();
      expect(turnOf(context)).toContain('search_excursion_tours');
      expect(turnOf(context)).not.toContain('rest_kind_unknown');
    }
  });

  it('says nothing of a country without tours: as before', () => {
    const context = assembleContext({ ...SOURCE, excursions: [] });
    const none = assembleContext({ ...SOURCE, excursions: null });

    for (const one of [context, none]) {
      expect(turnOf(one)).not.toContain('Экскурсионные туры');
      expect(one.excursionsAsk).toBeUndefined();
    }
  });

  it('counts the list of the tours the customer got as offers shown', () => {
    const context = assembleContext({
      ...SOURCE,
      history: [
        message('customer', 'Беру Великолепный век на 2 января', 'm3'),
        message('ai', '🗺️ Экскурсионные туры: Турция\n💰 Цены от', 'm2'),
        message('customer', 'Экскурсионный', 'm1'),
      ],
    });

    expect(context.offersShown).toBe(true);
    expect(assembleContext(SOURCE).offersShown).toBe(false);
  });

  it('rules the excursion tools in the code: the price from, the fee always, no partner, no files', () => {
    expect(AI_RULES).toContain('search_excursion_tours');
    expect(AI_RULES).toContain('create_excursion_lead');
    expect(AI_RULES).toContain('обязательную доплату по прилёте (arrival_fee)');
    expect(AI_RULES).toContain('Название принимающей компании или партнёра клиенту не называй');
    expect(AI_RULES).toContain('не умножай на число туристов');
  });
});
