import { Controller, Get, Res } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture, type LogEntry } from './support/log-capture.js';

/** Test-only routes: one answers with a Set-Cookie header, the other one fails. */
@Controller('probe')
@Public()
class ProbeController {
  @Get('cookie')
  setCookie(@Res({ passthrough: true }) reply: FastifyReply): { ok: true } {
    reply.header('set-cookie', 'sid=response-secret; HttpOnly');
    return { ok: true };
  }

  @Get('fail')
  fail(): never {
    throw new Error('probe failure');
  }
}

/** What the log says about one finished request. */
interface RequestLine extends LogEntry {
  req: { id: string; url: string; ip: string; headers: Record<string, unknown> };
  res: { statusCode: number; headers: Record<string, unknown> };
}

describe('request logging', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  /** The lines written when a response is finished (they are the ones with `res`). */
  const requestLines = (): RequestLine[] =>
    capture.entries().filter((entry): entry is RequestLine => 'req' in entry && 'res' in entry);

  /** Waits for the line of the request with this id: it is written after the response is sent. */
  const requestLine = (id: string): Promise<RequestLine> =>
    vi.waitFor(() => {
      const found = requestLines().find((line) => line.req.id === id);
      if (!found) throw new Error(`no log line yet for request ${id}`);
      return found;
    });

  beforeAll(async () => {
    app = await createTestApp({
      controllers: [ProbeController],
      logLevel: 'info',
      logDestination: capture.destination,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('writes one JSON line per request, tied to the response by the request id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/cookie',
      headers: { 'x-request-id': 'trace-logging-1' },
    });
    expect(res.statusCode).toBe(200);

    const line = await requestLine('trace-logging-1');

    expect(line).toMatchObject({
      level: 30,
      msg: 'request completed',
      req: { id: 'trace-logging-1', method: 'GET', url: '/api/probe/cookie' },
      res: { statusCode: 200 },
    });
    expect(line.responseTime).toEqual(expect.any(Number));
    expect(res.headers['x-request-id']).toBe('trace-logging-1');
    expect(requestLines().filter((other) => other.req.id === 'trace-logging-1')).toHaveLength(1);
  });

  it('never writes credentials: only the listed headers, and no query string', async () => {
    await app.inject({
      method: 'GET',
      url: '/api/probe/cookie?token=query-secret',
      headers: {
        'x-request-id': 'trace-logging-2',
        cookie: 'sid=cookie-secret',
        authorization: 'Bearer bearer-secret',
        'proxy-authorization': 'Basic proxy-secret',
        'x-api-key': 'key-secret',
        'x-csrf-token': 'csrf-secret',
      },
    });

    const line = await requestLine('trace-logging-2');

    expect(line.req.url).toBe('/api/probe/cookie');
    expect(Object.keys(line.req.headers)).toEqual(['user-agent']);
    expect(Object.keys(line.res.headers).sort()).toEqual(['content-length', 'content-type']);
    // Every credential above, and the cookie the route sets, contains the word "secret".
    expect(capture.text()).not.toContain('secret');
  });

  it('logs the client address reported by a trusted proxy', async () => {
    await app.inject({
      method: 'GET',
      url: '/api/probe/cookie',
      remoteAddress: '172.18.0.5',
      headers: { 'x-request-id': 'trace-logging-3', 'x-forwarded-for': '203.0.113.7' },
    });

    const line = await requestLine('trace-logging-3');

    expect(line.req.ip).toBe('203.0.113.7');
  });

  it('logs a 5xx response at error level, without an invented error object', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/fail',
      headers: { 'x-request-id': 'trace-logging-4' },
    });
    expect(res.statusCode).toBe(500);

    const line = await requestLine('trace-logging-4');

    expect(line).toMatchObject({ level: 50, msg: 'request errored', res: { statusCode: 500 } });
    expect(line).not.toHaveProperty('err');
  });

  it('does not log health probes', async () => {
    await app.inject({ method: 'GET', url: '/api/health' });
    await app.inject({ method: 'GET', url: '/api/health?source=proxy' });
    await app.inject({
      method: 'GET',
      url: '/api/probe/cookie',
      headers: { 'x-request-id': 'trace-logging-5' },
    });

    // The later request is logged, so the earlier probes would have been written by now.
    await requestLine('trace-logging-5');
    const urls = requestLines().map((line) => line.req.url);
    expect(urls.filter((url) => url.startsWith('/api/health'))).toEqual([]);
  });
});
