import { once } from 'node:events';
import net from 'node:net';
import { ApiErrorSchema } from '@amin/contracts';
import { Body, Controller, Get, HttpCode, HttpException, Post } from '@nestjs/common';
import { Public } from '../src/auth/auth.decorators.js';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { BODY_LIMIT_BYTES } from '../src/http/create-http-app.js';
import { ZodValidationPipe } from '../src/http/zod-validation.pipe.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture, type LogEntry } from './support/log-capture.js';

const ItemSchema = z.object({
  name: z.string().trim().min(1).max(50),
  quantity: z.number().int().min(1).max(5).default(1),
});
type Item = z.output<typeof ItemSchema>;

/** Lets a test hold a handler until the client has gone, then let it fail. */
let handlerEntered = Promise.withResolvers<void>();
let handlerReleased = Promise.withResolvers<void>();

/** Test-only routes that fail in every way the API has to handle. */
@Controller('probe')
@Public()
class FailureController {
  @Get('slow-boom')
  async slowBoom(): Promise<never> {
    handlerEntered.resolve();
    await handlerReleased.promise;
    throw new Error('db down');
  }

  @Post('items')
  @HttpCode(200)
  createItem(@Body(new ZodValidationPipe(ItemSchema)) item: Item): Item {
    return item;
  }

  @Get('boom')
  boom(): never {
    throw new Error('db password is hunter2');
  }

  @Get('taken')
  taken(): never {
    throw new HttpException('Email is taken', 409, { errorCode: 'EMAIL_TAKEN' });
  }

  @Get('bad-gateway')
  badGateway(): never {
    throw new HttpException('upstream said: internal-detail', 502, {
      cause: new Error('socket hang up'),
    });
  }

  @Get('upstream-401')
  upstream401(): never {
    // What an HTTP client library throws when a supplier answers 401.
    throw Object.assign(new Error('Response status code 401: supplier-detail'), {
      statusCode: 401,
    });
  }
}

describe('error responses', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({
      controllers: [FailureController],
      logLevel: 'error',
      logDestination: capture.destination,
    });
    // One test needs a real connection it can drop; the rest use app.inject().
    await app.listen({ host: '127.0.0.1', port: 0 });
  });

  afterAll(async () => {
    await app.close();
  });

  const postItem = (payload: unknown) =>
    app.inject({ method: 'POST', url: '/api/probe/items', payload: payload as object });

  /** Log lines of the request with this id. The app under test logs errors only. */
  const linesOf = (id: string): LogEntry[] =>
    capture.entries().filter((entry) => (entry.req as { id?: string } | undefined)?.id === id);

  /** Waits for a line with this message: lines are written after the response is sent. */
  const lineOf = (id: string, msg: string): Promise<LogEntry> =>
    vi.waitFor(() => {
      const found = linesOf(id).find((entry) => entry.msg === msg);
      if (!found) throw new Error(`no "${msg}" line yet for request ${id}`);
      return found;
    });

  it('valid input reaches the handler parsed: trimmed, defaults applied, extras dropped', async () => {
    const res = await postItem({ name: '  tea ', admin: true });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ name: 'tea', quantity: 1 });
  });

  it('invalid input -> 400 VALIDATION_FAILED with one issue per field', async () => {
    const res = await postItem({ name: '', quantity: 9 });

    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toContain('application/json');
    const error = ApiErrorSchema.parse(res.json());
    expect(error).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
    });
    expect(error.issues?.map((issue) => [issue.path, issue.code])).toEqual([
      [['name'], 'too_small'],
      [['quantity'], 'too_big'],
    ]);
  });

  it('every error carries the request id of the response header', async () => {
    const res = await postItem({ name: '' });

    expect(ApiErrorSchema.parse(res.json()).requestId).toBe(res.headers['x-request-id']);
  });

  it('malformed JSON -> 400 BAD_REQUEST', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/probe/items',
      headers: { 'content-type': 'application/json' },
      payload: '{"name":',
    });

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('BAD_REQUEST');
  });

  it('a JSON content type with an empty body -> 400 BAD_REQUEST', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/probe/items',
      headers: { 'content-type': 'application/json' },
    });

    expect(res.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('BAD_REQUEST');
  });

  it('a body over the size limit -> 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await postItem({ name: 'x'.repeat(BODY_LIMIT_BYTES) });

    expect(res.statusCode).toBe(413);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('a body that is not JSON -> 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/probe/items',
      headers: { 'content-type': 'application/xml' },
      payload: '<item/>',
    });

    expect(res.statusCode).toBe(415);
    expect(ApiErrorSchema.parse(res.json()).code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('a URL that cannot be decoded -> 400 BAD_REQUEST, without echoing the URL', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/%?token=query-secret' });

    expect(res.statusCode).toBe(400);
    const error = ApiErrorSchema.parse(res.json());
    expect(error).toMatchObject({ statusCode: 400, code: 'BAD_REQUEST', message: 'Malformed URL' });
    expect(error.requestId).toBe(res.headers['x-request-id']);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).not.toContain('query-secret');
  });

  it.each([
    ['GET', '/api/unknown'],
    ['GET', '/unknown'],
    ['POST', '/api/health'],
  ])('%s %s -> 404 NOT_FOUND as JSON', async (method, url) => {
    const res = await app.inject({ method: method as 'GET' | 'POST', url });

    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });

  it('a 404 names the path without its query string', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/unknown?token=query-secret' });

    expect(res.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(res.json()).message).toBe('Cannot GET /api/unknown');
    expect(res.body).not.toContain('query-secret');
  });

  it('an HttpException keeps its status, message and errorCode', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/taken' });

    expect(res.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
      message: 'Email is taken',
    });
  });

  it('a 5xx HttpException does not reveal its message, and is logged with its cause', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/bad-gateway',
      headers: { 'x-request-id': 'trace-errors-2' },
    });

    expect(res.statusCode).toBe(502);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(res.body).not.toContain('internal-detail');

    expect(await lineOf('trace-errors-2', 'Request failed')).toMatchObject({
      level: 50,
      err: {
        type: 'HttpException',
        message: 'upstream said: internal-detail',
        cause: { message: 'socket hang up' },
      },
    });
  });

  it('an error of another library that carries a 4xx status -> 500, not passed on', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/probe/upstream-401' });

    expect(res.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({ code: 'INTERNAL_ERROR' });
    expect(res.body).not.toContain('supplier-detail');
  });

  it('an unexpected error -> 500 without internals, and the real error is logged', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/probe/boom',
      headers: { 'x-request-id': 'trace-errors-1' },
    });

    expect(res.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(res.json())).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId: 'trace-errors-1',
    });
    expect(res.body).not.toContain('hunter2');

    const logged = await lineOf('trace-errors-1', 'Unhandled exception');
    expect(logged).toMatchObject({
      level: 50,
      err: { type: 'Error', message: 'db password is hunter2' },
    });
    expect((logged.err as { stack: string }).stack).toContain('FailureController.boom');
    // The failure is reported once; the line about the response carries no second copy.
    const responseLine = await lineOf('trace-errors-1', 'request errored');
    expect(responseLine).not.toHaveProperty('err');
    expect(linesOf('trace-errors-1')).toHaveLength(2);
  });

  it('a client that drops the connection mid-request is not logged as an error', async () => {
    const server = app.getHttpServer();
    const port = (server.address() as net.AddressInfo).port;
    const accepted = new Promise<net.Socket>((resolve) => {
      server.once('connection', resolve);
    });
    const socket = net.connect({ host: '127.0.0.1', port });
    await once(socket, 'connect');
    socket.write(
      'POST /api/probe/items HTTP/1.1\r\nHost: test\r\nX-Request-Id: trace-errors-5\r\n' +
        'Content-Type: application/json\r\nContent-Length: 1000\r\n\r\n{"name":',
    );
    const serverSide = await accepted;
    await vi.waitFor(() => {
      expect(serverSide.bytesRead).toBeGreaterThan(0); // the server has begun to read it
    });
    const serverSideClosed = new Promise<void>((resolve) => {
      serverSide.once('close', () => {
        resolve();
      });
    });
    socket.destroy();
    await serverSideClosed; // the server has noticed (its parser reports the cut-off request)

    // The later request is logged, so a line about the dropped one would exist by now.
    await app.inject({
      method: 'GET',
      url: '/api/probe/boom',
      headers: { 'x-request-id': 'trace-errors-6' },
    });
    await lineOf('trace-errors-6', 'request errored');
    expect(linesOf('trace-errors-5')).toEqual([]);
  });

  it('a failure after the client gave up on a complete request is still logged', async () => {
    const server = app.getHttpServer();
    const port = (server.address() as net.AddressInfo).port;
    const accepted = new Promise<net.Socket>((resolve) => {
      server.once('connection', resolve);
    });
    handlerEntered = Promise.withResolvers<void>();
    handlerReleased = Promise.withResolvers<void>();
    const socket = net.connect({ host: '127.0.0.1', port });
    await once(socket, 'connect');
    socket.write(
      'GET /api/probe/slow-boom HTTP/1.1\r\nHost: test\r\nX-Request-Id: trace-errors-7\r\n\r\n',
    );
    const serverSide = await accepted;
    await handlerEntered.promise;
    const serverSideClosed = new Promise<void>((resolve) => {
      serverSide.once('close', () => {
        resolve();
      });
    });
    socket.destroy();
    await serverSideClosed; // the client is gone while the handler is still working
    handlerReleased.resolve();

    expect(await lineOf('trace-errors-7', 'Unhandled exception')).toMatchObject({
      level: 50,
      err: { message: 'db down' },
    });
  });

  it('a client error is not logged as an error', async () => {
    await app.inject({
      method: 'GET',
      url: '/api/probe/taken',
      headers: { 'x-request-id': 'trace-errors-3' },
    });
    await app.inject({
      method: 'GET',
      url: '/api/probe/boom',
      headers: { 'x-request-id': 'trace-errors-4' },
    });

    // The later request is logged, so a line about the earlier one would exist by now.
    await lineOf('trace-errors-4', 'request errored');
    expect(linesOf('trace-errors-3')).toEqual([]);
  });
});
