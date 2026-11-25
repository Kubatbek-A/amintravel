import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { handoffText } from './ai-replies.js';
import { REPLY_PROMISE_MARK, SERVICE_HANDOFF } from './prompt-additions.js';

/*
 * The text of `service.handoff` the customer gets when the AI failed twice (stage 10, part 30; the
 * owner, 2026-11-25: the term of the manager's answer by the time now): its mark made the term of
 * `business.replyPromise`; a text without the mark goes as it is.
 */

const { workHours, offHours } = SETTINGS['business.replyPromise'].default;

describe('the text of the handoff after the failures (stage 10, part 30)', () => {
  it('puts the term of the answer in place of the mark of the text of 0068', () => {
    expect(handoffText(SERVICE_HANDOFF[1], workHours)).toBe(
      'Извините, сейчас я не могу ответить.\nВаш вопрос передан менеджеру.\nМенеджер свяжется с вами в течение часа.\nЕсли есть ещё вопросы или пожелания, напишите их здесь - менеджер ответит на всё сразу.',
    );
    expect(handoffText(SERVICE_HANDOFF[1], offHours)).toContain(
      '\nСейчас нерабочее время: менеджер свяжется с вами в ближайший рабочий день после 10:00.\n',
    );
  });

  it('keeps a text without the mark as it is, and puts the term at every mark', () => {
    expect(handoffText(SERVICE_HANDOFF[0], workHours)).toBe(SERVICE_HANDOFF[0]);
    expect(handoffText(`${REPLY_PROMISE_MARK} ${REPLY_PROMISE_MARK}`, 'Скоро.')).toBe(
      'Скоро. Скоро.',
    );
  });

  it('gives Instagram the text without a point of a list at the start of a line (stage 10, part 32b)', () => {
    expect(
      handoffText(`- Ваш вопрос передан менеджеру.\n${REPLY_PROMISE_MARK}`, 'Скоро.', 'instagram'),
    ).toBe('▫️ Ваш вопрос передан менеджеру.\nСкоро.');
    expect(handoffText('- Ваш вопрос передан менеджеру.', 'Скоро.', 'whatsapp')).toBe(
      '- Ваш вопрос передан менеджеру.',
    );
    expect(handoffText(SERVICE_HANDOFF[1], workHours, 'instagram')).toBe(
      handoffText(SERVICE_HANDOFF[1], workHours),
    );
  });
});
