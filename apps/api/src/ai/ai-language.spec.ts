import { describe, expect, it } from 'vitest';
import {
  AI_RULES,
  askedLanguageOf,
  assembleContext,
  type ContextSource,
  type HistoryMessage,
  languageOf,
  languageOfText,
  languageOfTurn,
  RUSSIAN_MIN_LETTERS,
} from './ai-context.js';
import { STYLE_ADDITION } from './prompt-additions.js';

/** 12:00 + `minute` in Bishkek on 2026-10-15. */
const at = (minute: number) => new Date(Date.UTC(2026, 9, 15, 6, minute));
/** A voice message of the customer, transcribed. */
const said = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'customer',
  type: 'audio',
  text: null,
  occurredAt: at(minute),
  editedAt: null,
  voice: { file: 'stored', extract: 'done', text, error: null },
});
const written = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'customer',
  type: 'text',
  text,
  occurredAt: at(minute),
  editedAt: null,
});
/** A reply of the AI: the customer's messages after it are those of the turn (stage 10, part 38). */
const replied = (id: string, minute: number, text: string): HistoryMessage => ({
  id,
  author: 'ai',
  type: 'text',
  text,
  occurredAt: at(minute),
  editedAt: null,
});

const SOURCE: Omit<ContextSource, 'history'> = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  channel: 'whatsapp',
  phoneKnown: true,
  language: 'ky',
  consentAt: null,
  aiReplied: true,
  prompts: new Map([['system.role', { version: 1, content: 'Роль' }]]),
  offers: [],
  now: at(30),
};

/** The language of the customer's messages, newest first (stage 5, part 6c). */
describe('the language of the customer', () => {
  it('is the language of the newest message that tells one', () => {
    expect(languageOf(['Расскажите, пожалуйста, про туры', 'Түркияга тур канча турат?'])).toBe(
      'ru',
    );
    expect(languageOf(['Хочу в Турцию', 'Түркияга барам'])).toBe('ru');
    expect(languageOf(['Түркияга барам', 'Хочу в Турцию на неделю'])).toBe('ky');
  });

  it('is not told by a short reply or by Latin letters: the message before it decides', () => {
    expect(languageOf(['ок', 'Түркияга тур канча турат?'])).toBe('ky');
    expect(languageOf(['Turkiyaga tur barby', 'Түркияга тур канча турат?'])).toBe('ky');
    expect(languageOf(['3 ночи', '👍', 'Здравствуйте, хочу в Турцию'])).toBe('ru');
    expect(languageOf(['да', 'ok', '👍'])).toBeNull();
    expect(RUSSIAN_MIN_LETTERS).toBe(8);
  });

  it('reads Kyrgyz by its everyday words too, where they have no letter of its own', () => {
    expect(languageOfText('Салам, тур барбы?')).toBe('ky');
    expect(languageOfText('Канча турат?')).toBe('ky');
    expect(languageOfText('Хорошо, спасибо')).toBe('ru');
    // Russian speakers say «рахмат»; «барам» is Russian too.
    expect(languageOfText('Хорошо, рахмат, жду предложений')).toBe('ru');
    expect(languageOfText('Рахмат!')).toBeNull();
    expect(languageOfText('Отель близко к барам?')).toBe('ru');
    expect(languageOfText('Хорошо')).toBeNull();
    // One reply of the AI, as the test dialogues check it: any Russian letter tells Russian.
    expect(languageOfText('Хорошо', 1)).toBe('ru');
  });

  it('reads a short Russian answer with numbers as Russian, a Kyrgyz one as Kyrgyz (stage 10, part 37a)', () => {
    // The dialogue of 26.11: «детям 1, 8, 10» after a Kyrgyz voice message was read as Kyrgyz.
    expect(languageOf(['детям 1, 8, 10', 'Саламатсыздарбы, Хайнанга барабыз'])).toBe('ru');
    expect(languageOfText('детям 1, 8, 10')).toBe('ru');
    expect(languageOfText('Детям 1, 8, 10')).toBe('ru');
    // A short Kyrgyz answer with a number is not Russian (review of part 37).
    for (const text of ['Дубайга 7', 'Санья 10', '15-февраль', '10-январда', 'Нячанг 5']) {
      expect([text, languageOfText(text)]).toEqual([text, null]);
    }
    expect(languageOfText('балдар 1, 8, 10')).toBe('ky');
    expect(languageOfText('3 бала, 11 жашта')).toBe('ky');
    expect(languageOfText('4 чоң киши')).toBe('ky');
    // Still too short to tell: a number with a word of four letters, a word alone.
    expect(languageOfText('3 ночи')).toBeNull();
    expect(languageOfText('Хорошо')).toBeNull();
    expect(languageOf(['спасибо', 'Түркияга тур канча турат?'])).toBe('ky');
  });

  it('reads the five newest messages only', () => {
    expect(languageOf(['ок', 'ок', 'ок', 'ок', 'ок', 'Түркияга барам'])).toBeNull();
  });

  it('is the one the customer asked to be answered in, the newest request, over the letters', () => {
    expect(languageOf(['Түркияга тур канча турат?', 'Отвечайте, пожалуйста, на русском'])).toBe(
      'ru',
    );
    expect(languageOf(['Орусча жазыңызчы', 'Здравствуйте, хочу в Турцию'])).toBe('ru');
    expect(languageOf(['Хочу в Турцию на неделю', 'Пишите мне по-кыргызски'])).toBe('ky');
    expect(languageOf(['Кыргызча жооп бериңиз', 'Отвечайте на русском'])).toBe('ky');
    expect(askedLanguageOf('Можно на русском?')).toBe('ru');
    expect(askedLanguageOf('Напишите по киргизски')).toBe('ky');
  });

  it('takes no question about a language for a request', () => {
    expect(askedLanguageOf('Гид говорит на русском?')).toBeNull();
    expect(askedLanguageOf('Гид орусча сүйлөйбү?')).toBeNull();
    expect(languageOf(['Гид орусча сүйлөйбү?', 'Хочу в Турцию на неделю'])).toBe('ky');
  });

  it('answers in Russian after a Kyrgyz voice message, a Latin transcript and a Russian voice message (2026-10-15)', () => {
    const context = assembleContext({
      ...SOURCE,
      // Newest first, as the database reads them.
      history: [
        said('m3', 3, 'Мне нужен тур в Турцию на неделю'),
        said('m2', 2, 'Turkiyaga tur barby'),
        said('m1', 1, 'Түркияга тур канча турат?'),
      ],
    });

    expect(context.language).toBe('ru');
    expect(context.input.at(-1)!.content).toContain(
      '- Последнее сообщение клиента - на русском (определила система)',
    );
  });

  it('keeps Kyrgyz after a Latin transcript, and keeps the stored language when nothing tells one', () => {
    const latin = assembleContext({
      ...SOURCE,
      language: 'ru',
      history: [said('m2', 2, 'Turkiyaga tur barby'), said('m1', 1, 'Түркияга тур канча турат?')],
    });
    const nothing = assembleContext({ ...SOURCE, history: [written('m1', 1, 'ок')] });

    expect(latin.language).toBe('ky');
    expect(nothing.language).toBe('ky');
  });
});

/** The model picks the language of its reply; the code's reading is a hint (stage 9, part 1). */
describe('the language of the reply, picked by the model', () => {
  const turnOf = (source: Partial<ContextSource>, history: HistoryMessage[]) =>
    assembleContext({ ...SOURCE, ...source, history }).input.at(-1)!.content as string;

  it('tells the language of the last message firmly, the reading of an earlier one as a hint (stage 10, part 38)', () => {
    expect(turnOf({}, [written('m1', 1, 'Түркияга тур канча турат?')])).toContain(
      '- Последнее сообщение клиента - на кыргызском (определила система): отвечай по-кыргызски, даже если раньше диалог шёл на другом языке.',
    );
    expect(
      turnOf({ language: null }, [written('m1', 1, 'Нужен тур в Турцию на неделю')]),
    ).toContain(
      '- Последнее сообщение клиента - на русском (определила система): отвечай по-русски, даже если раньше диалог шёл на другом языке.',
    );
    // «ок» after the AI's reply tells nothing: the earlier message decides, as a hint.
    expect(
      turnOf({ language: null }, [
        written('m3', 3, 'ок'),
        replied('m2', 2, 'Куда смотрим?'),
        written('m1', 1, 'Нужен тур в Турцию на неделю'),
      ]),
    ).toContain(
      '- Язык клиента, по оценке системы: русский. Это подсказка: отвечай на языке последнего содержательного сообщения клиента.',
    );
    expect(
      turnOf({ language: null }, [written('m1', 1, 'Hello! A tour to Turkey, please')]),
    ).toContain(
      '- Язык клиента система не определила: отвечай на языке последнего содержательного сообщения клиента.',
    );
  });

  it('answers «ребёнку 8» after a Kyrgyz message in Russian, firmly (ai-eval ru-150, 28.11)', () => {
    const turn = turnOf({}, [
      written('m3', 3, 'ребёнку 8'),
      replied('m2', 2, 'Балаңыз нече жашта?'),
      written('m1', 1, 'Саламатсызбы! Түркияга барабыз, эки чоң киши жана бир бала.'),
    ]);

    expect(turn).toContain(
      '- Последнее сообщение клиента - на русском (определила система): отвечай по-русски',
    );
    expect(turn).not.toContain('по оценке системы');
  });

  it('reads the newest message of a series that tells a language: «ок» after «детям 1, 8, 10»', () => {
    const turn = turnOf({}, [
      written('m4', 4, 'ок'),
      written('m3', 3, 'детям 1, 8, 10'),
      replied('m2', 2, 'Балдар нече жашта?'),
      written('m1', 1, 'Хайнанга барабыз, 4 чоң киши'),
    ]);

    expect(turn).toContain('- Последнее сообщение клиента - на русском (определила система)');
  });

  it('keeps an English message after a Kyrgyz one a hint, never an order of Kyrgyz or Russian', () => {
    const turn = turnOf({ language: null }, [
      written('m3', 3, 'Hello, how much is it for two?'),
      replied('m2', 2, 'Кайсы айда барасыз?'),
      written('m1', 1, 'Түркияга тур канча турат?'),
    ]);

    expect(turn).toContain('- Язык клиента, по оценке системы: кыргызский. Это подсказка:');
    expect(turn).not.toContain('Последнее сообщение клиента - на');
  });

  it('tells a language the customer asked for as the customer’s request', () => {
    expect(
      turnOf({}, [
        written('m3', 3, 'ок'),
        replied('m2', 2, 'Кайсы айда барасыз?'),
        written('m1', 1, 'Отвечайте, пожалуйста, на русском'),
      ]),
    ).toContain(
      '- Клиент просил отвечать на русском (определила система): отвечай по-русски, пока он не попросит другой язык.',
    );
  });

  it('reads the language of the turn: the last message, an earlier one or the customer’s request', () => {
    expect(languageOfTurn(['ребёнку 8', 'Саламатсызбы! Түркияга барабыз'], 1)).toEqual({
      language: 'ru',
      by: 'last',
    });
    expect(languageOfTurn(['ок', 'детям 1, 8, 10', 'Түркияга барабыз'], 2)).toEqual({
      language: 'ru',
      by: 'last',
    });
    expect(languageOfTurn(['ок', 'Түркияга барабыз'], 1)).toEqual({
      language: 'ky',
      by: 'earlier',
    });
    // A message edited after the AI's reply: no message after it, the newest is read.
    expect(languageOfTurn(['Түркияга барабыз'], 0)).toEqual({ language: 'ky', by: 'last' });
    expect(languageOfTurn(['ок', 'Отвечайте на русском', 'Түркияга барабыз'], 1)).toEqual({
      language: 'ru',
      by: 'asked',
    });
    expect(languageOfTurn(['да', 'ok'], 2)).toBeNull();
  });

  it('never takes English or another Latin text for the language of the last message', () => {
    for (const text of ['Hello, how much is it for two?', 'Turkiyaga tur barby', 'ok', '👍']) {
      expect([text, languageOfText(text)]).toEqual([text, null]);
      expect([text, languageOfTurn([text, 'Түркияга тур канча турат?'], 1)]).toEqual([
        text,
        { language: 'ky', by: 'earlier' },
      ]);
    }
  });

  it('keeps the language of the customer to Russian, Kyrgyz or none: an English one is none', () => {
    const english = assembleContext({
      ...SOURCE,
      language: null,
      history: [written('m1', 1, 'Hello! A tour to Turkey for two, please')],
    });

    expect(english.language).toBeNull();
  });

  it('tells the model it picks the language, any one the customer writes in (the prompt of the style, stage 10, part 12)', () => {
    expect(STYLE_ADDITION).toContain(
      '— Отвечай на языке последнего содержательного сообщения клиента: русском, кыргызском, английском, казахском, узбекском или другом.',
    );
    expect(STYLE_ADDITION).toContain('Короткие «ок», «да», смайлик язык не меняют.');
    expect(AI_RULES).toContain(
      'Как писать и на каком языке отвечать — по тексту «Стиль ответа» выше',
    );
  });
});
