import { TEST_CHAT_HANDOFF_TOPICS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { HANDOFF_TOPICS } from '../../conversations/system-notes.js';
import { handoffView, reportOf, sentMessages, toolSummary, toolView } from './test-chat-report.js';

const POSTER_PHOTO = {
  kind: 'image',
  url: 'https://amin.example/api/excursion-files/p',
  mimeType: 'image/jpeg',
  fileName: 'Бест-комби - Январь-март.jpg',
  caption: null,
} as const;
const PROGRAM = {
  kind: 'document',
  url: 'https://amin.example/api/excursion-files/pdf',
  mimeType: 'application/pdf',
  fileName: 'Бест-комби - программа.pdf',
  caption: 'Программа тура «Бест-комби»',
} as const;

/** What the panel shows of a turn as the customer gets it in WhatsApp (stage 10, part 100). */
describe('the messages of the test chat as the customer gets them (stage 10, part 100)', () => {
  it('orders the poster, its photo, the reply and the PDF as WhatsApp gets them', () => {
    expect(
      sentMessages({
        text: 'Это групповой тур с гидом.',
        list: {
          kind: 'excursions',
          text: '*БЕСТ КОМБИ*',
          parts: ['*БЕСТ КОМБИ*'],
          count: 1,
          files: [{ after: 1, file: POSTER_PHOTO }],
        },
        files: [PROGRAM],
        photos: null,
      }),
    ).toEqual([
      { kind: 'text', text: '*БЕСТ КОМБИ*' },
      { kind: 'image', url: POSTER_PHOTO.url, fileName: POSTER_PHOTO.fileName },
      { kind: 'text', text: 'Это групповой тур с гидом.' },
      { kind: 'document', url: PROGRAM.url, fileName: PROGRAM.fileName, caption: PROGRAM.caption },
    ]);
  });

  it('shows the photo alone of a poster whose text went, a list of one message, the photos of a hotel after the reply', () => {
    expect(
      sentMessages({
        text: 'Отправляю фото афиши.',
        list: {
          kind: 'excursions',
          text: '',
          parts: [],
          count: 1,
          files: [{ after: 0, file: POSTER_PHOTO }],
        },
        files: null,
        photos: null,
      }),
    ).toEqual([
      { kind: 'image', url: POSTER_PHOTO.url, fileName: POSTER_PHOTO.fileName },
      { kind: 'text', text: 'Отправляю фото афиши.' },
    ]);
    expect(
      sentMessages({
        text: 'Вот фото отеля.',
        list: { kind: 'hotels', text: '№1 Hotel', count: 1 },
        files: null,
        photos: { caption: 'Rixos', urls: ['https://a.example/1.jpg', 'https://a.example/2.jpg'] },
      }),
    ).toEqual([
      { kind: 'text', text: '№1 Hotel' },
      { kind: 'text', text: 'Вот фото отеля.' },
      { kind: 'image', url: 'https://a.example/1.jpg', fileName: 'photo-1.jpg' },
      { kind: 'image', url: 'https://a.example/2.jpg', fileName: 'photo-2.jpg' },
    ]);
  });
});

/** The report of a turn of the test chat (stage 6, part 5b): what the panel shows under a reply. */
describe('the report of the test chat', () => {
  it('sums up every tool by what it answered the model', () => {
    expect(
      toolSummary(
        'search_tours',
        {},
        {
          status: 'found',
          found: 3,
          partial: true,
          offers: [{ offer: '№1' }, { offer: '№2' }, { offer: '№3' }],
        },
      ),
    ).toEqual({ status: 'found', found: 3, partial: true, offers: ['№1', '№2', '№3'] });
    expect(toolSummary('search_tours', {}, { status: 'nothing_found', found: 0 })).toEqual({
      status: 'nothing_found',
      found: 0,
      partial: false,
      offers: [],
    });
    expect(
      toolSummary(
        'get_search_options',
        {},
        { departures: ['Бишкек'], countries: ['Турция', 'Египет'], resorts: [], meals: ['AI'] },
      ),
    ).toEqual({ departures: 1, countries: 2, resorts: 0, meals: 1 });
    expect(
      toolSummary(
        'get_offer_details',
        { offer: '№2', list: null },
        { status: 'found', offer: '№2', hotel: 'Hotel 2', hotel_description: 'На первой линии.' },
      ),
    ).toEqual({ offer: '№2', hotel: 'Hotel 2', described: true });
    expect(
      toolSummary(
        'search_knowledge_base',
        { query: 'виза' },
        { status: 'found', articles: [{ title: 'Виза' }, { title: 'Паспорт' }] },
      ),
    ).toEqual({ status: 'found', titles: ['Виза', 'Паспорт'] });
    expect(toolSummary('search_knowledge_base', {}, { status: 'not_found', articles: [] })).toEqual(
      { status: 'not_found', titles: [] },
    );
    expect(
      toolSummary(
        'create_lead',
        { offer: '№1', customer_name: 'Асан', accepted_price: null },
        { status: 'created', lead_status: 'new', price: '900 USD' },
      ),
    ).toEqual({ simulated: true, status: 'created', offer: '№1', customerName: 'Асан' });
    expect(
      toolSummary(
        'create_lead',
        { offer: '№1', customer_name: 'Асан', accepted_price: null },
        { status: 'price_changed', new_price: '963 USD' },
      ),
    ).toEqual({
      simulated: true,
      status: 'price_changed',
      offer: '№1',
      customerName: 'Асан',
      newPrice: '963 USD',
    });
    expect(
      toolSummary(
        'handoff_to_human',
        { reason: 'complaint', summary: 'x' },
        { status: 'handed_over' },
      ),
    ).toEqual({ simulated: true, topic: 'complaint' });
    expect(toolSummary('get_offer_details', { offer: '№9' }, { error: 'unknown_offer' })).toEqual({
      error: 'unknown_offer',
    });
    expect(
      toolSummary('search_tours', {}, { error: 'bad_request', field: 'check_in_to', message: 'x' }),
    ).toEqual({ error: 'bad_request', field: 'check_in_to' });
    expect(toolSummary('search_tours', {}, null)).toEqual({
      status: 'found',
      found: 0,
      partial: false,
      offers: [],
    });
    expect(toolSummary('unknown_tool', {}, {})).toEqual({});
  });

  it('shows a call as the panel reads it', () => {
    expect(
      toolView({
        aiRunId: 'run',
        step: 2,
        name: 'get_offer_details',
        input: { offer: '№9' },
        output: { error: 'unknown_offer', message: 'x' },
        error: 'unknown_offer',
        durationMs: 12.6,
      }),
    ).toEqual({
      step: 2,
      name: 'get_offer_details',
      status: 'error',
      error: 'unknown_offer',
      durationMs: 13,
      summary: { error: 'unknown_offer' },
    });
  });

  it('tells what the AI would have done with the conversation, and names the same reasons as the API', () => {
    expect([...TEST_CHAT_HANDOFF_TOPICS]).toEqual([...HANDOFF_TOPICS]);
    const leads = new Map([['lead-1', { offer: '№2', customerName: 'Асан' }]]);
    const leadOf = (id: string) => leads.get(id);

    expect(handoffView(null, leadOf)).toBeNull();
    expect(handoffView({ reason: 'lead', leadId: 'lead-1' }, leadOf)).toEqual({
      reason: 'lead',
      offer: '№2',
      customerName: 'Асан',
      again: false,
    });
    expect(handoffView({ reason: 'lead', leadId: 'lead-1', again: true }, leadOf)).toEqual({
      reason: 'lead',
      offer: '№2',
      customerName: 'Асан',
      again: true,
    });
    expect(handoffView({ reason: 'lead', leadId: 'nope' }, leadOf)).toBeNull();
    expect(
      handoffView(
        { reason: 'asked', topic: 'customer_asked', summary: 'Просит менеджера' },
        leadOf,
      ),
    ).toEqual({ reason: 'asked', topic: 'customer_asked', summary: 'Просит менеджера' });
    expect(handoffView({ reason: 'ai_failed' }, leadOf)).toBeNull();
  });

  it('builds the report from the record of the pass, the cost rounded to cents of cents', () => {
    const report = reportOf(
      {
        steps: 2,
        usage: {
          inputTokens: 5_200,
          cacheReadTokens: 4_000,
          cacheWriteTokens: 0,
          outputTokens: 140,
          reasoningTokens: 60,
        },
        costUsd: 0.000589999999,
        calls: [
          {
            aiRunId: 'run',
            step: 1,
            name: 'handoff_to_human',
            input: { reason: 'other', summary: 'x' },
            output: { status: 'handed_over' },
            durationMs: 1,
          },
        ],
      },
      {
        model: 'gpt-6-luna',
        effort: 'low',
        promptVersions: { 'system.role': 2 },
        durationMs: 4_199.6,
        language: 'ky',
        handoff: { reason: 'asked', topic: 'other', summary: 'x' },
      },
    );

    expect(report).toEqual({
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 5_200,
      cacheReadTokens: 4_000,
      cacheWriteTokens: 0,
      outputTokens: 140,
      reasoningTokens: 60,
      costUsd: 0.00059,
      durationMs: 4_200,
      language: 'ky',
      tools: [
        {
          step: 1,
          name: 'handoff_to_human',
          status: 'ok',
          error: null,
          durationMs: 1,
          summary: { simulated: true, topic: 'other' },
        },
      ],
      handoff: { reason: 'asked', topic: 'other', summary: 'x' },
    });
  });
});

describe('the photos of a hotel in the report (stage 6, part 5c)', () => {
  it('says how many variants of the hotel were found and under which numbers (stage 6, part 5e)', () => {
    expect(
      toolSummary(
        'get_hotel_variants',
        { offer: '№1', list: null },
        { status: 'found', found: 3, offers: [{ offer: '№1' }, { offer: '№2' }, { offer: '№3' }] },
      ),
    ).toEqual({ offer: '№1', status: 'found', found: 3, offers: ['№1', '№2', '№3'] });
    expect(
      toolSummary('get_hotel_variants', { offer: '№2', list: 1 }, { status: 'nothing_found' }),
    ).toEqual({ offer: '№2', status: 'nothing_found', found: 0, offers: [] });
  });

  it('says how many photos were queued, or that the links were given', () => {
    expect(
      toolSummary('send_hotel_photos', { offer: '№1' }, { status: 'queued', photos: 3 }),
    ).toEqual({
      offer: '№1',
      status: 'queued',
      photos: 3,
    });
    expect(
      toolSummary(
        'send_hotel_photos',
        { offer: '№2' },
        { status: 'links', photos: ['https://x.example/a.jpg'] },
      ),
    ).toEqual({
      offer: '№2',
      status: 'links',
      photos: 1,
    });
  });
});
