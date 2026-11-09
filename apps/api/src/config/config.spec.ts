import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigValidationError, loadConfig, loadConfigOrExit } from './config.js';

/** The one variable without a default; every test that expects success sets it. */
const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

describe('loadConfig', () => {
  it('applies defaults when only the required variable is set', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
      WORKER_HEARTBEAT_MS: 15_000,
      DATABASE_URL,
      DATABASE_POOL_MAX: 10,
      AMIN_RELEASE_CHECK: false,
      WAHA_WEBHOOK_URL: 'http://web:3000/api/webhooks/whatsapp',
      INSTAGRAM_ALLOWED_USERNAMES: [],
      INSTAGRAM_POLL_SECONDS: 15,
      suppliers: new Map(),
    });
  });

  it('reads values from the environment and converts numbers', () => {
    const config = loadConfig({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: '8080',
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: '5000',
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: '4',
    });

    expect(config).toEqual({
      NODE_ENV: 'development',
      HOST: '0.0.0.0',
      PORT: 8080,
      LOG_LEVEL: 'debug',
      WORKER_HEARTBEAT_MS: 5000,
      DATABASE_URL: 'postgresql://user:pass@db.internal:5432/amin?sslmode=require',
      DATABASE_POOL_MAX: 4,
      AMIN_RELEASE_CHECK: false,
      WAHA_WEBHOOK_URL: 'http://web:3000/api/webhooks/whatsapp',
      INSTAGRAM_ALLOWED_USERNAMES: [],
      INSTAGRAM_POLL_SECONDS: 15,
      suppliers: new Map(),
    });
  });

  it('reads the release check flag: 1 is on; unset, empty and 0 are off', () => {
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '1' }).AMIN_RELEASE_CHECK).toBe(true);
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '0' }).AMIN_RELEASE_CHECK).toBe(false);
    expect(loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: '' }).AMIN_RELEASE_CHECK).toBe(false);
    expect(loadConfig({ DATABASE_URL }).AMIN_RELEASE_CHECK).toBe(false);
  });

  it.each(['true', 'yes', '2'])('rejects the release check flag %s', (value) => {
    expect(() => loadConfig({ DATABASE_URL, AMIN_RELEASE_CHECK: value })).toThrow(
      /AMIN_RELEASE_CHECK/,
    );
  });

  it('takes the admin bundle directory when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '/srv/admin' })).toMatchObject({
      ADMIN_DIST_DIR: '/srv/admin',
    });
    expect(loadConfig({ DATABASE_URL }).ADMIN_DIST_DIR).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, ADMIN_DIST_DIR: '' })).toThrow(ConfigValidationError);
  });

  it('takes the heartbeat file path when set and rejects an empty one', () => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '/run/amin/alive' })).toMatchObject({
      WORKER_HEARTBEAT_FILE: '/run/amin/alive',
    });
    expect(loadConfig({ DATABASE_URL }).WORKER_HEARTBEAT_FILE).toBeUndefined();
    expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_FILE: '' })).toThrow(
      ConfigValidationError,
    );
  });

  it('ignores variables it does not know and leaves the input untouched', () => {
    const env = {
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_XMLGATE_TOKEN: 'fake-xml',
    };

    const config = loadConfig(env);

    expect(config).not.toHaveProperty('PATH');
    expect(config).not.toHaveProperty('SUPPLIER_1_XMLGATE_TOKEN');
    expect(config.suppliers.size).toBe(0);
    expect(env).toEqual({
      DATABASE_URL,
      PORT: '3001',
      PATH: '/usr/bin',
      SUPPLIER_1_XMLGATE_TOKEN: 'fake-xml',
    });
  });

  it('names every invalid variable in one error', () => {
    const load = () => loadConfig({ NODE_ENV: 'prod', PORT: 'abc', LOG_LEVEL: 'loud' });

    expect(load).toThrow(ConfigValidationError);
    expect(load).toThrow(/NODE_ENV/);
    expect(load).toThrow(/PORT/);
    expect(load).toThrow(/LOG_LEVEL/);
    expect(load).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '65536', '-1', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => loadConfig({ DATABASE_URL, PORT: port })).toThrow(/PORT/);
  });

  it('rejects an empty HOST', () => {
    expect(() => loadConfig({ DATABASE_URL, HOST: '' })).toThrow(/HOST/);
  });

  it.each(['0', '-5', '1.5', 'soon', '', '999', '3600001'])(
    'rejects WORKER_HEARTBEAT_MS=%j',
    (value) => {
      expect(() => loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value })).toThrow(
        /WORKER_HEARTBEAT_MS/,
      );
    },
  );

  it.each([
    ['1000', 1000],
    ['3600000', 3_600_000],
  ])('accepts WORKER_HEARTBEAT_MS=%j, the edge of the allowed range', (value, expected) => {
    expect(loadConfig({ DATABASE_URL, WORKER_HEARTBEAT_MS: value }).WORKER_HEARTBEAT_MS).toBe(
      expected,
    );
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it.each([
    '',
    'amin',
    'mysql://amin@127.0.0.1/amin',
    'postgres://',
    'postgres://with space',
    'postgres://[::1',
  ])('rejects DATABASE_URL=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL: value })).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '101', '2.5', 'many', ''])('rejects DATABASE_POOL_MAX=%j', (value) => {
    expect(() => loadConfig({ DATABASE_URL, DATABASE_POOL_MAX: value })).toThrow(
      /DATABASE_POOL_MAX/,
    );
  });
});

describe('loadConfig: supplier credentials', () => {
  /** Recognisable in any output it leaks into. */
  const TOKEN = 'fake-token-LEAKCHECK-1';
  const BASE_URL = 'https://samo.example.test/samo';

  /** The message of the ConfigValidationError the environment produces. */
  function failure(env: NodeJS.ProcessEnv): string {
    try {
      loadConfig({ DATABASE_URL, ...env });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      return (error as Error).message;
    }
    throw new Error('the environment was accepted');
  }

  it('takes a supplier whose address and token are both set, by its number', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_2_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
      SUPPLIER_9_BASE_URL: 'https://10.0.0.5:8443',
      SUPPLIER_9_API_TOKEN: 'fake-other-token',
    });

    expect([...config.suppliers.keys()]).toEqual([2, 9]);
    expect(config.suppliers.get(2)?.baseUrl).toBe(BASE_URL);
    expect(config.suppliers.get(2)?.token.reveal()).toBe(TOKEN);
    expect(config.suppliers.get(9)?.baseUrl).toBe('https://10.0.0.5:8443');
  });

  it.each([
    ['https://online.kz.kompastour.com/', 'https://online.kz.kompastour.com'],
    ['https://booking.crystalbay.com', 'https://booking.crystalbay.com'],
    ['HTTPS://Samo.Example.TEST:443/samo//', 'https://samo.example.test/samo'],
    ['http://127.0.0.1:1234/samo', 'http://127.0.0.1:1234/samo'],
    ['http://localhost:1234/', 'http://localhost:1234'],
    ['http://[::1]:1234/samo', 'http://[::1]:1234/samo'],
  ])('keeps the address %j as %j, without the trailing slash', (value, expected) => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: value,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });

    expect(config.suppliers.get(1)?.baseUrl).toBe(expected);
  });

  it('treats an empty variable as unset: the supplier is simply not configured', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_BASE_URL: '', SUPPLIER_1_API_TOKEN: '' });

    expect(config.suppliers.size).toBe(0);
  });

  it('ignores the XML Gate token', () => {
    const config = loadConfig({ DATABASE_URL, SUPPLIER_1_XMLGATE_TOKEN: TOKEN });

    expect(config.suppliers.size).toBe(0);
  });

  it('refuses an address without its token, and a token without its address', () => {
    const message = failure({
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_2_API_TOKEN: TOKEN,
    });

    expect(message).toMatch(
      /must be set together with SUPPLIER_1_BASE_URL[\s\S]*at SUPPLIER_1_API_TOKEN/,
    );
    expect(message).toMatch(
      /must be set together with SUPPLIER_2_API_TOKEN[\s\S]*at SUPPLIER_2_BASE_URL/,
    );
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain('samo.example.test');
  });

  it.each([
    'samo.example.test/samo',
    '/samo',
    'ftp://samo.example.test/samo',
    'http://samo.example.test/LEAKCHECK',
    'http://10.0.0.5:8080/LEAKCHECK',
    'https://user:LEAKCHECK@samo.example.test/samo',
    'https://samo.example.test/samo?LEAKCHECK=1',
    'https://samo.example.test/samo?',
    'https://samo.example.test/samo#LEAKCHECK',
    'https://samo.example.test/LEAK CHECK',
    ' https://samo.example.test/LEAKCHECK',
    'https://',
  ])('refuses the address %j, naming the variable but not the value', (value) => {
    const message = failure({ SUPPLIER_3_BASE_URL: value, SUPPLIER_3_API_TOKEN: TOKEN });

    expect(message).toMatch(
      /must be an https:\/\/ URL \(http:\/\/ only for localhost\) without credentials, query or fragment[\s\S]*at SUPPLIER_3_BASE_URL/,
    );
    expect(message).not.toContain('LEAK');
    expect(message).not.toContain(TOKEN);
  });

  it.each([
    'https://samo.example.test/LEAKCHECK/export/default.php',
    'https://samo.example.test/LEAKCHECK/export/default.php/',
    'https://samo.example.test/LEAKCHECK/Export/Default.PHP',
    'http://127.0.0.1:1234/LEAKCHECK/export/default.php',
  ])('refuses the address %j, which would double the path the client adds', (value) => {
    const message = failure({ SUPPLIER_5_BASE_URL: value, SUPPLIER_5_API_TOKEN: TOKEN });

    expect(message).toMatch(
      /must not end in \/export\/default\.php: the client adds it[\s\S]*at SUPPLIER_5_BASE_URL/,
    );
    expect(message).not.toContain('LEAK');
    expect(message).not.toContain(TOKEN);
  });

  it('keeps an address whose path only mentions export elsewhere', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: 'https://samo.example.test/export/samo',
      SUPPLIER_1_API_TOKEN: TOKEN,
    });

    expect(config.suppliers.get(1)?.baseUrl).toBe('https://samo.example.test/export/samo');
  });

  it.each(['LEAKCHECK token', ' LEAKCHECK', 'LEAKCHECK\n', 'LEAK\tCHECK'])(
    'refuses the token %j, naming the variable but not the value',
    (token) => {
      const message = failure({ SUPPLIER_4_BASE_URL: BASE_URL, SUPPLIER_4_API_TOKEN: token });

      expect(message).toMatch(/must not contain whitespace[\s\S]*at SUPPLIER_4_API_TOKEN/);
      expect(message).not.toContain('LEAK');
    },
  );

  it('reports supplier problems together with the other variables', () => {
    const message = failure({ PORT: 'abc', SUPPLIER_1_API_TOKEN: TOKEN });

    expect(message).toMatch(/PORT/);
    expect(message).toMatch(/SUPPLIER_1_BASE_URL/);
  });

  it('never shows the token when the configuration is printed or serialized', () => {
    const config = loadConfig({
      DATABASE_URL,
      SUPPLIER_1_BASE_URL: BASE_URL,
      SUPPLIER_1_API_TOKEN: TOKEN,
    });
    const credentials = config.suppliers.get(1)!;

    expect(JSON.stringify({ ...credentials })).not.toContain(TOKEN);
    expect(inspect(config, { depth: 10 })).not.toContain(TOKEN);
    expect(String(credentials.token)).toBe('[redacted]');
    expect(JSON.stringify(credentials.token)).toBe('"[redacted]"');
  });
});

describe('loadConfigOrExit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the config when the environment is valid', () => {
    expect(loadConfigOrExit({ DATABASE_URL, PORT: '4000' }).PORT).toBe(4000);
  });

  it('prints the problem to stderr and exits with code 1 when it is not', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => loadConfigOrExit({ DATABASE_URL, PORT: 'abc' })).toThrow('process.exit called');

    expect(exit).toHaveBeenCalledWith(1);
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr.mock.calls[0]?.[0]).toMatch(/Invalid environment configuration:[\s\S]*PORT/);
  });

  it('names a bad supplier variable on stderr without its value', () => {
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() =>
      loadConfigOrExit({
        DATABASE_URL,
        SUPPLIER_1_BASE_URL: 'https://samo.example.test',
        SUPPLIER_1_API_TOKEN: 'fake LEAKCHECK',
      }),
    ).toThrow('process.exit called');

    expect(stderr.mock.calls[0]?.[0]).toMatch(/SUPPLIER_1_API_TOKEN/);
    expect(stderr.mock.calls[0]?.[0]).not.toMatch(/LEAKCHECK/);
  });
});
