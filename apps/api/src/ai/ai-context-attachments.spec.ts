import { describe, expect, it } from 'vitest';
import {
  AI_RULES,
  assembleContext,
  type ContextSource,
  type HistoryMessage,
  historyText,
  UNREAD_LINE,
} from './ai-context.js';
import type { ActivePrompts } from './prompts-store.js';

/*
 * A file the system does not read (stage 10, part 95; the owner, 2026-12-11: «не надо спрашивать
 * что там находится или скрины… вообще к любым вложениям относится»): a number written with the
 * card Instagram adds to it is the number alone; a message of a file alone — its mark and the line
 * of the turn.
 */

/** 12:00 + `minute` in Bishkek on 2026-10-14. */
const at = (minute: number) => new Date(Date.UTC(2026, 9, 14, 6, minute));
const message = (
  id: string,
  author: HistoryMessage['author'],
  type: HistoryMessage['type'],
  text: string | null,
  minute: number,
  more: Partial<HistoryMessage> = {},
): HistoryMessage => ({ id, author, type, text, occurredAt: at(minute), editedAt: null, ...more });

const PROMPTS: ActivePrompts = new Map([['system.role', { version: 1, content: 'Роль' }]]);
const SOURCE: Omit<ContextSource, 'history'> = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'instagram',
  phoneKnown: false,
  language: null,
  consentAt: null,
  aiReplied: true,
  prompts: PROMPTS,
  offers: [],
  now: at(30),
};
/** The turn's message of a context of `history` (newest first). */
const turnOf = (history: HistoryMessage[]) => {
  const content = assembleContext({ ...SOURCE, history }).input.at(-1)!.content;
  if (typeof content !== 'string') throw new Error('the turn is not a text');
  return content;
};

describe('a file the system does not read (stage 10, part 95)', () => {
  it('is the text alone beside a text, its mark alone without one', () => {
    expect(historyText({ type: 'other', text: '0700621009' })).toBe('0700621009');
    expect(historyText({ type: 'video', text: 'Такой отель есть?' })).toBe('Такой отель есть?');
    expect(historyText({ type: 'document', text: ' Вот ' })).toBe('Вот');
    expect(historyText({ type: 'other', text: null })).toBe('[вложение]');
    expect(historyText({ type: 'video', text: '' })).toBe('[видео]');
    expect(historyText({ type: 'document', text: null })).toBe('[файл]');
    // A photo and a voice message keep their marks: the system reads them.
    expect(historyText({ type: 'image', text: 'Хочу сюда' })).toBe('[фото] Хочу сюда');
    expect(historyText({ type: 'audio', text: null })).toBe('[голосовое сообщение]');
  });

  it('tells the turn of a message of it without a text, never of one with a text', () => {
    expect(turnOf([message('m1', 'customer', 'other', null, 1)])).toContain(UNREAD_LINE);
    expect(
      turnOf([
        message('m2', 'customer', 'video', null, 2),
        message('m1', 'ai', 'text', 'Здравствуйте!', 1),
      ]),
    ).toContain(UNREAD_LINE);
    expect(turnOf([message('m1', 'customer', 'other', '0700621009', 1)])).not.toContain(
      UNREAD_LINE,
    );
    expect(turnOf([message('m1', 'customer', 'text', 'Хочу в Турцию', 1)])).not.toContain(
      UNREAD_LINE,
    );
  });

  it('tells it of a voice message without a transcript and a photo without a description, not of those read', () => {
    const state = (extract: 'done' | 'failed', text: string | null) => ({
      file: 'stored' as const,
      extract,
      text,
      error: extract === 'failed' ? 'refused' : null,
    });
    const voice = (extract: 'done' | 'failed', text: string | null) =>
      turnOf([message('m1', 'customer', 'audio', null, 1, { voice: state(extract, text) })]);
    const photo = (extract: 'done' | 'failed', text: string | null) =>
      turnOf([message('m1', 'customer', 'image', null, 1, { photo: state(extract, text) })]);

    expect(voice('failed', null)).toContain(UNREAD_LINE);
    expect(voice('done', 'Хочу в Турцию')).not.toContain(UNREAD_LINE);
    expect(photo('failed', null)).toContain(UNREAD_LINE);
    expect(photo('done', 'Пляж с белым песком')).not.toContain(UNREAD_LINE);
  });

  it('is a rule of the code: the file not talked of, the first message of any kind greeted with the question how to help', () => {
    expect(AI_RULES).toContain('- Вложение, которое система не прочитала (пометки [видео], [файл]');
    expect(AI_RULES).toContain(
      'не пиши, что его не видно, и не проси пересказать его, прислать скриншот, текст или название тура',
    );
    expect(AI_RULES).toContain(
      'не спрашивай, какое объявление его заинтересовало, — поздоровайся, спроси, чем помочь с подбором',
    );
    expect(AI_RULES).not.toContain('попроси коротко написать текстом');
    expect(AI_RULES).not.toContain('что он хотел показать');
  });

  it('tells nothing of a file of a message the AI answered already', () => {
    expect(
      turnOf([
        message('m3', 'customer', 'text', 'На двоих', 3),
        message('m2', 'ai', 'text', 'Сколько вас?', 2),
        message('m1', 'customer', 'other', null, 1),
      ]),
    ).not.toContain(UNREAD_LINE);
  });
});
