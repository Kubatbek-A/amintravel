import { describe, expect, it } from 'vitest';
import type { AiContext } from './ai-context.js';
import type { AiRunLog, ToolCallRecord } from './ai-run-log.js';
import type { ToolCallResult, ToolContext } from './ai-tools.js';
import { AiTurn, type AiTurnLogger, filesGoing, REPLY_CHECK } from './ai-turn.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from './scripted-model-client.js';

/*
 * The excursion tours in a pass (stage 10, part 100; the owner, 13.12.2026): the tools are told the
 * dates were asked; a reply that promises a file the pass does not send is written again once.
 */

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d22',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d23',
  channel: 'whatsapp',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Экскурсии' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d24',
  language: 'ru',
  firstReply: false,
  turnSaid: 'Экскурсии',
  offersShown: false,
};

/** A pass of the model's steps; each tool answers `outcomes[name]` (else `{ status: 'ok' }`). */
async function pass(
  context: AiContext,
  steps: ScriptStep[],
  outcomes: Record<string, Partial<ToolCallResult>> = {},
) {
  const model = new ScriptedModelClient(steps);
  const calls: ToolCallRecord[] = [];
  const contexts: ToolContext[] = [];
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d25'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: (call: ToolCallRecord) => {
      calls.push(call);
      return Promise.resolve();
    },
    replied: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  } as unknown as AiRunLog;
  const settings = {
    get: (key: string) =>
      Promise.resolve(
        (
          {
            'ai.model': 'gpt-6-luna',
            'ai.effort': 'low',
            'ai.maxToolSteps': 6,
            'ai.contextMessages': 40,
            'ai.dailyBudgetUsd': 5,
          } as Record<string, unknown>
        )[key],
      ),
  };
  const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
  const tools = {
    definitions: [],
    call: (name: string, args: string, toolContext: ToolContext): Promise<ToolCallResult> => {
      contexts.push(toolContext);
      return Promise.resolve({
        name,
        input: JSON.parse(args || '{}') as Record<string, unknown>,
        output: { status: 'ok' },
        ...outcomes[name],
      });
    },
  };
  const turn = new AiTurn(
    model,
    { build: () => Promise.resolve(context) },
    tools,
    runs,
    settings as never,
    logger,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return { reply, calls, contexts, requests: model.requests };
}

const SEARCH = { country: 'Турция', date_from: null, date_to: null };

describe('the dates of the excursion tours in a pass (stage 10, part 100)', () => {
  it('tells the tools the dates were asked in the dialogue', async () => {
    const asked = await pass({ ...CONTEXT, excursionDatesAsked: true }, [
      modelCall('search_excursion_tours', SEARCH),
      modelText('Это групповые туры с гидом.'),
    ]);
    expect(asked.contexts[0]!.excursionDatesAsked).toBe(true);

    const fresh = await pass(CONTEXT, [
      modelCall('search_excursion_tours', SEARCH),
      modelText('На какие даты вы смотрите?'),
    ]);
    expect(fresh.contexts[0]!.excursionDatesAsked).toBeUndefined();
  });
});

const PDF = {
  kind: 'document',
  url: 'https://amin.example/api/excursion-files/pdf',
  mimeType: 'application/pdf',
  fileName: 'Великолепный век - программа.pdf',
  caption: 'Программа тура «Великолепный век»',
} as const;
const PHOTO = {
  kind: 'image',
  url: 'https://amin.example/api/excursion-files/p',
  mimeType: 'image/jpeg',
  fileName: 'Великолепный век - Январь-март.jpg',
  caption: null,
} as const;

describe('a file the reply promises and the pass does not send (stage 10, part 100)', () => {
  it('asks once to write again «Отправляю … PDF» of a tour without a PDF; the new reply goes', async () => {
    const { reply, calls, requests } = await pass(
      { ...CONTEXT, turnSaid: 'А есть документ?\nС подселением' },
      [
        modelCall('get_excursion_tour', { tour: 'Стамбул - Каппадокия' }),
        modelText('Отправляю подробную программу тура в PDF.\n\nПодселение учла.'),
        modelCall('note_for_manager', { note: 'Клиент просит программу тура файлом' }),
        modelText('Подробную программу файлом пришлёт менеджер.\nПодселение учла.'),
      ],
      { get_excursion_tour: { output: { status: 'found', program_pdf: 'none' } } },
    );

    expect(reply.text).toBe('Подробную программу файлом пришлёт менеджер.\nПодселение учла.');
    expect(reply.files).toBeNull();
    expect(calls.map((call) => call.name)).toEqual([
      'get_excursion_tour',
      REPLY_CHECK,
      'note_for_manager',
    ]);
    expect(calls[1]!.output).toEqual({
      status: 'file_promised',
      file: 'document',
      rewritten: true,
    });
    expect(JSON.stringify(requests[2]!.input)).toContain(
      'подробную программу файлом пришлёт менеджер',
    );
  });

  it('lets the PDF told go with the document of the pass, the photos of a hotel and of a poster with theirs', async () => {
    const sent = await pass(
      CONTEXT,
      [
        modelCall('get_excursion_tour', { tour: 'Великолепный век' }),
        modelText('Отправляю программу тура в PDF.'),
      ],
      {
        get_excursion_tour: { output: { status: 'found', program_pdf: 'sent_now' }, files: [PDF] },
      },
    );
    expect(sent.reply.files).toEqual([PDF]);
    expect(sent.calls.map((call) => call.name)).toEqual(['get_excursion_tour']);

    const hotel = await pass(
      CONTEXT,
      [modelCall('send_hotel_photos', { hotel: 'Rixos' }), modelText('Отправляю фото отеля.')],
      {
        send_hotel_photos: {
          output: { status: 'sent' },
          photos: { caption: 'Rixos', urls: ['https://a.example/1.jpg'] },
        },
      },
    );
    expect(hotel.calls.map((call) => call.name)).toEqual(['send_hotel_photos']);

    const poster = await pass(
      CONTEXT,
      [
        modelCall('get_excursion_tour', { tour: 'Великолепный век', photo: true }),
        modelText('Отправляю фото афиши.'),
      ],
      {
        get_excursion_tour: {
          output: { status: 'found', poster: { sent: 'photos' } },
          list: {
            kind: 'excursions',
            text: '',
            parts: [],
            count: 1,
            files: [{ after: 0, file: PHOTO }],
          },
        },
      },
    );
    expect(poster.calls.map((call) => call.name)).toEqual(['get_excursion_tour']);
  });

  it('lets the reply go as it is the second time, the check recorded', async () => {
    const { reply, calls } = await pass(CONTEXT, [
      modelText('Отправляю фото тура.'),
      modelText('Отправляю фото тура.'),
    ]);
    expect(reply.text).toBe('Отправляю фото тура.');
    expect(calls.map((call) => [call.output?.['file'], call.output?.['rewritten']])).toEqual([
      ['photo', true],
      ['photo', false],
    ]);
  });

  it('counts the files that go: of the reply, of its lists, the photos of a hotel; no document to Instagram', () => {
    const none = { files: [], lists: [], photos: null };
    expect(filesGoing({ ...none, channel: 'whatsapp' })).toEqual({
      document: false,
      photo: false,
    });
    expect(filesGoing({ ...none, files: [PDF], channel: 'whatsapp' })).toEqual({
      document: true,
      photo: false,
    });
    expect(filesGoing({ ...none, files: [PDF], channel: 'instagram' })).toEqual({
      document: false,
      photo: false,
    });
    expect(
      filesGoing({
        ...none,
        lists: [
          { kind: 'excursions', text: 'Афиша', count: 1, files: [{ after: 1, file: PHOTO }] },
        ],
        channel: 'whatsapp',
      }),
    ).toEqual({ document: false, photo: true });
    expect(
      filesGoing({
        ...none,
        photos: { caption: 'Rixos', urls: ['https://a.example/1.jpg'] },
        channel: undefined,
      }),
    ).toEqual({ document: false, photo: true });
  });
});
