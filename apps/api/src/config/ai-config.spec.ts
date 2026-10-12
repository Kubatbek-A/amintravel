import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStandaloneLogger } from '../logging/logger.js';
import { loadConfig, loadConfigOrExit } from './config.js';
import { Secret } from './secret.js';

const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';
/** Made up, in the form of a key of an OpenAI project. */
const KEY = 'sk-proj-TESTONLY0123456789abcdefLEAKCHECK_x-y';

describe('the key of the OpenAI API', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is not needed: unset or empty, the processes start without it', () => {
    expect(loadConfig({ DATABASE_URL }).OPENAI_API_KEY).toBeUndefined();
    expect(loadConfig({ DATABASE_URL, OPENAI_API_KEY: '' }).OPENAI_API_KEY).toBeUndefined();
  });

  it('is held as a secret, which the code reveals only to send it', () => {
    const config = loadConfig({ DATABASE_URL, OPENAI_API_KEY: KEY });

    expect(config.OPENAI_API_KEY).toBeInstanceOf(Secret);
    expect(config.OPENAI_API_KEY?.reveal()).toBe(KEY);
  });

  it('never shows in the configuration printed, serialized or written to the log', () => {
    const config = loadConfig({ DATABASE_URL, OPENAI_API_KEY: KEY });
    const lines: string[] = [];
    // The application's own log setup, writing here instead of to stdout.
    const logger = createStandaloneLogger(config, 'ai-config-test', {
      write: (line: string) => lines.push(line),
    });

    logger.info({ config, key: config.OPENAI_API_KEY }, 'configuration read');

    expect(JSON.stringify(config)).not.toContain('LEAKCHECK');
    expect(inspect(config, { depth: 10 })).not.toContain('LEAKCHECK');
    expect(String(config.OPENAI_API_KEY)).toBe('[redacted]');
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain('LEAKCHECK');
    expect(lines[0]).toContain('[redacted]');
  });

  it('refuses OPENAI_CUSTOM_HEADERS, which the SDK would add to every request, without its value', () => {
    const env = { DATABASE_URL, OPENAI_CUSTOM_HEADERS: 'OpenAI-Project: proj-TESTONLY' };

    expect(() => loadConfig(env)).toThrow(/OPENAI_CUSTOM_HEADERS/);
    expect(() => loadConfig(env)).not.toThrow(/proj-TESTONLY/);
    expect(loadConfig({ DATABASE_URL, OPENAI_CUSTOM_HEADERS: '' }).OPENAI_API_KEY).toBeUndefined();
  });

  it.each([
    ['without its prefix', 'proj-TESTONLY0123456789abcdefLEAKCHECK'],
    ['too short', 'sk-LEAKCHECK'],
    ['with a space', 'sk-proj-TESTONLY0123456789 LEAKCHECK'],
    ['with the word Bearer', 'Bearer sk-proj-TESTONLY0123456789LEAKCHECK'],
  ])('refuses a key %s, naming the variable without its value', (_name, value) => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL, OPENAI_API_KEY: value });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain('OPENAI_API_KEY');
    expect(message).not.toContain('LEAKCHECK');
  });

  it('names a bad key on stderr without its value', () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ DATABASE_URL, OPENAI_API_KEY: 'sk-LEAKCHECK' })).toThrow(
      'process.exit called',
    );

    expect(stderr.mock.calls[0]?.[0]).toMatch(/OPENAI_API_KEY/);
    expect(stderr.mock.calls[0]?.[0]).not.toMatch(/LEAKCHECK/);
  });
});
