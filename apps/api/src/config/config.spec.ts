import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigValidationError, loadConfig, loadConfigOrExit } from './config.js';

describe('loadConfig', () => {
  it('applies defaults when no variable is set', () => {
    expect(loadConfig({})).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
    });
  });

  it('reads values from the environment and converts PORT to a number', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'debug',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 8080,
      LOG_LEVEL: 'debug',
    });
  });

  it('ignores variables it does not know and leaves the input untouched', () => {
    const env = { PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_API_TOKEN: 'secret' };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_API_TOKEN');
    expect(env).toEqual({ PORT: '3001', PATH: '/usr/bin', SUPPLIER_1_API_TOKEN: 'secret' });
  });

  it('names every invalid variable in one error', () => {
    const load = () => loadConfig({ NODE_ENV: 'prod', PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(load).toThrow(ConfigValidationError);
    expect(load).toThrow(/NODE_ENV/);
    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/LOG_LEVEL/);
  });

  it.each(['0', '65536', '-1', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT/);
  });

  it('rejects an empty HOST', () => {
    expect(() => loadConfig({ HOST: '' })).toThrow(/HOST/);
  });
});

describe('loadConfigOrExit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config when the environment is valid', () => {
    expect(loadConfigOrExit({ PORT: '4000' }).PORT).toBe(4000);
  });

  it('prints the problem to stderr and exits with code 1 when it is not', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ PORT: 'abc' })).toThrow('process.exit called');

    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr.mock.calls[0]?.[0]).toMatch(/Invalid environment configuration:[\s\S]*PORT/);
  });
});
