import type { IncomingMessage, ServerResponse } from 'node:http';
import { type SerializedRequest, type SerializedResponse, stdSerializers } from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.js';
import {
  buildLoggerParams,
  createStandaloneLogger,
  isHealthProbe,
  standaloneLoggerOptions,
  MAX_LOGGED_HEADER_LENGTH,
  MAX_LOGGED_URL_LENGTH,
  serializeError,
  serializeRequest,
  serializeResponse,
} from './logger.js';

/** The variables without defaults; the logger reads none of them. */
const ENV = { DATABASE_URL: 'postgres://amin:amin@127.0.0.1:55432/amin' };

describe('isHealthProbe', () => {
  it.each(['/api/health', '/api/health?verbose=1', '/api/health/ready'])(
    'is true for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(true);
    },
  );

  it.each(['/api/healthy', '/api/managers', '/health', '/', undefined])(
    'is false for %s',
    (url) => {
      expect(isHealthProbe(url)).toBe(false);
    },
  );
});

describe('serializeRequest', () => {
  /** A request the way the logging library hands it to a serializer. */
  const request = (raw: object): SerializedRequest => ({
    id: 'req-1',
    method: 'POST',
    url: '/api/leads?token=query-secret',
    query: { token: 'query-secret' },
    params: {},
    headers: {
      host: 'example.test',
      cookie: 'sid=cookie-secret',
      authorization: 'Bearer bearer-secret',
      'x-api-key': 'key-secret',
      'user-agent': 'vitest',
      'content-type': 'application/json',
      'content-length': '17',
    },
    remoteAddress: '172.18.0.5',
    remotePort: 51_234,
    raw: raw as IncomingMessage,
  });

  it('keeps the id, method, path, client address and the listed headers, and nothing else', () => {
    expect(serializeRequest(request({ ip: '203.0.113.7' }))).toEqual({
      id: 'req-1',
      method: 'POST',
      url: '/api/leads',
      ip: '203.0.113.7',
      headers: {
        'user-agent': 'vitest',
        'content-type': 'application/json',
        'content-length': '17',
      },
    });
  });

  it('falls back to the address of the connection when no client address was resolved', () => {
    expect(serializeRequest(request({}))).toMatchObject({ ip: '172.18.0.5' });
  });

  it('cuts a long header value and marks the cut', () => {
    const long = request({});
    long.headers['user-agent'] = 'a'.repeat(10_000);

    const logged = serializeRequest(long) as { headers: Record<string, string> };

    expect(logged.headers['user-agent']).toBe(`${'a'.repeat(MAX_LOGGED_HEADER_LENGTH)}…`);
    expect(logged.headers['content-type']).toBe('application/json');
  });

  it('cuts a long path and marks the cut', () => {
    const path = `/api/${'p'.repeat(10_000)}`;
    const long = { ...request({}), url: `${path}?token=query-secret` };

    expect(serializeRequest(long).url).toBe(`${path.slice(0, MAX_LOGGED_URL_LENGTH)}…`);
  });
});

describe('serializeResponse', () => {
  it('keeps the status and the listed headers, and nothing else', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-length': '15',
        'set-cookie': 'sid=cookie-secret; HttpOnly',
        'x-request-id': 'req-1',
      },
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': '15' },
    });
  });

  it('keeps a header value that is a number as it is', () => {
    const response: SerializedResponse = {
      statusCode: 200,
      // The type says string, but Node.js keeps a header set as a number as a number.
      headers: { 'content-length': 15 } as unknown as Record<string, string>,
      raw: {} as ServerResponse,
    };

    expect(serializeResponse(response)).toEqual({
      statusCode: 200,
      headers: { 'content-length': 15 },
    });
  });
});

describe('serializeError', () => {
  /** The logging library runs its standard error serializer first, then ours. */
  const serialize = (error: Error): unknown => serializeError(stdSerializers.err(error));

  it('keeps the class, message, stack and code of an error', () => {
    const error = Object.assign(new TypeError('boom'), { code: 'E_BOOM' });

    expect(serialize(error)).toEqual({
      type: 'TypeError',
      message: 'boom',
      stack: error.stack,
      code: 'E_BOOM',
    });
  });

  it('drops everything else a library attached to the error', () => {
    const error = Object.assign(new Error('request failed'), {
      config: { headers: { authorization: 'Bearer bearer-secret' } },
      params: ['param-secret'],
      code: 500,
    });

    const logged = serialize(error);

    expect(Object.keys(logged as object).sort()).toEqual(['message', 'stack', 'type']);
    expect(JSON.stringify(logged)).not.toContain('secret');
  });

  it('keeps the chain of causes in the message and the stack', () => {
    const error = new Error('outer', { cause: new TypeError('inner') });

    const logged = serialize(error) as { message: string; stack: string };

    expect(logged.message).toBe('outer: inner');
    expect(logged.stack).toContain('caused by: TypeError: inner');
  });

  it('treats the errors inside an AggregateError the same way', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5432'), {
      code: 'ECONNREFUSED',
      address: '127.0.0.1',
    });

    const logged = serialize(new AggregateError([refused], 'all attempts failed'));

    expect(logged).toMatchObject({ type: 'AggregateError', message: 'all attempts failed' });
    expect((logged as { aggregateErrors: unknown[] }).aggregateErrors).toEqual([
      {
        type: 'Error',
        message: 'connect ECONNREFUSED 127.0.0.1:5432',
        stack: refused.stack,
        code: 'ECONNREFUSED',
      },
    ]);
  });

  it('turns a value that is not an error into its type and text', () => {
    expect(serializeError('timed out')).toEqual({ type: 'string', message: 'timed out' });
  });

  it('does not write the contents of an object that is not an error', () => {
    expect(serializeError({ password: 'body-secret' })).toEqual({
      type: 'object',
      message: '[object Object]',
    });
  });
});

describe('buildLoggerParams', () => {
  it('uses the configured level and the serializers of this module', () => {
    const params = buildLoggerParams(loadConfig({ ...ENV, LOG_LEVEL: 'warn' }));

    expect(params.pinoHttp).toMatchObject({
      level: 'warn',
      serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    });
  });

  it('pretty-prints only in development', () => {
    const development = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }));
    const production = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'production' }));
    const test = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'test' }));

    expect(development.pinoHttp).toHaveProperty('transport.target', 'pino-pretty');
    expect(production.pinoHttp).not.toHaveProperty('transport');
    expect(test.pinoHttp).not.toHaveProperty('transport');
  });

  it('writes to the given destination instead of stdout, without a pretty transport', () => {
    const destination = { write: () => undefined };

    const params = buildLoggerParams(loadConfig({ ...ENV, NODE_ENV: 'development' }), destination);

    expect(Array.isArray(params.pinoHttp)).toBe(true);
    const [options, stream] = params.pinoHttp as [object, unknown];
    expect(stream).toBe(destination);
    expect(options).not.toHaveProperty('transport');
  });
});

describe('createStandaloneLogger', () => {
  it('writes JSON lines with the process name, at the configured level, through the same error serializer', () => {
    const lines: string[] = [];
    const logger = createStandaloneLogger(loadConfig({ ...ENV, LOG_LEVEL: 'warn' }), 'migrate', {
      write: (line: string) => {
        lines.push(line);
      },
    });

    logger.info('not written: below the level');
    logger.error(
      { err: Object.assign(new Error('failed'), { params: ['param-secret'], code: 'E_X' }) },
      'migrations failed',
    );

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>;
    expect(entry).toMatchObject({
      level: 50,
      name: 'migrate',
      msg: 'migrations failed',
      err: { type: 'Error', message: 'failed', code: 'E_X' },
    });
    expect(lines[0]).not.toContain('param-secret');
  });

  it('pretty-prints only in development, and never when writing to a given destination', () => {
    const development = standaloneLoggerOptions(
      loadConfig({ ...ENV, NODE_ENV: 'development' }),
      'x',
    );
    const production = standaloneLoggerOptions(loadConfig({ ...ENV, NODE_ENV: 'production' }), 'x');
    const captured = standaloneLoggerOptions(
      loadConfig({ ...ENV, NODE_ENV: 'development' }),
      'x',
      false,
    );

    expect(development).toHaveProperty('transport.target', 'pino-pretty');
    expect(production).not.toHaveProperty('transport');
    expect(captured).not.toHaveProperty('transport');
  });
});
