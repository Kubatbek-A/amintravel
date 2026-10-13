import { type SettingKey, settingDefinition, type SearchOptionsResponse } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/** The tools with the catalog's lists given by the test: nothing else is asked. */
const toolsWith = (options: SearchOptionsResponse) =>
  new AiTools(
    { search: unused },
    { options: () => Promise.resolve(options) },
    { number: unused, find: unused },
    settings,
    { create: unused },
    { active: unused },
  );

describe('the tool get_search_options', () => {
  it('gives the names of the catalog on one line, 100 characters at most', async () => {
    const long = 'Н'.repeat(150);
    const tools = toolsWith({
      departures: ['Бишкек\nи ещё строка'],
      countries: [long, 'Турция'],
      resorts: ['Кемер\u0007'],
      meals: ['  AI  '],
      stars: [4, 5],
      unavailable: null,
    });

    const result = await tools.call(
      'get_search_options',
      JSON.stringify({ departure: null, country: 'Турция' }),
      { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' },
    );

    expect(result.error).toBeUndefined();
    expect(result.output).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
      departures: ['Бишкек и ещё строка'],
      countries: [`${'Н'.repeat(100)}…`, 'Турция'],
      resorts: ['Кемер'],
      meals: ['AI'],
      stars: [4, 5],
    });
  });
});
