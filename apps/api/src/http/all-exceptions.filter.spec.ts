import { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { toApiError } from './all-exceptions.filter.js';
import { RequestValidationException } from './request-validation.exception.js';

const REQUEST_ID = 'req-1';

describe('toApiError', () => {
  it.each([
    [400, 'BAD_REQUEST'],
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [405, 'METHOD_NOT_ALLOWED'],
    [409, 'CONFLICT'],
    [413, 'PAYLOAD_TOO_LARGE'],
    [415, 'UNSUPPORTED_MEDIA_TYPE'],
    [422, 'UNPROCESSABLE_ENTITY'],
    [429, 'TOO_MANY_REQUESTS'],
    [418, 'HTTP_ERROR'],
  ])('maps an HttpException with status %i to code %s', (status, code) => {
    expect(toApiError(new HttpException('Nope', status), REQUEST_ID)).toEqual({
      statusCode: status,
      code,
      message: 'Nope',
      requestId: REQUEST_ID,
    });
  });

  it('prefers the errorCode carried by the exception', () => {
    const exception = new HttpException('Email is taken', 409, { errorCode: 'EMAIL_TAKEN' });

    expect(toApiError(exception, REQUEST_ID)).toMatchObject({
      statusCode: 409,
      code: 'EMAIL_TAKEN',
      message: 'Email is taken',
    });
  });

  it('adds the issues of a validation failure', () => {
    const issues = [{ path: ['name'], code: 'too_small', message: 'Too small' }];

    expect(toApiError(new RequestValidationException(issues), REQUEST_ID)).toEqual({
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
      issues,
      requestId: REQUEST_ID,
    });
  });

  it('hides the message of a 5xx HttpException', () => {
    const exception = new HttpException('upstream said: internal-detail', 502);

    expect(toApiError(exception, REQUEST_ID)).toEqual({
      statusCode: 502,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId: REQUEST_ID,
    });
  });

  it.each(['FST_ERR_CTP_BODY_TOO_LARGE', 'FST_REQ_FILE_TOO_LARGE'])(
    'keeps status and message of a client error raised by Fastify or its plugins (%s)',
    (code) => {
      const tooLarge = Object.assign(new Error('Request body is too large'), {
        statusCode: 413,
        code,
      });

      expect(toApiError(tooLarge, REQUEST_ID)).toEqual({
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large',
        requestId: REQUEST_ID,
      });
    },
  );

  it('keeps status and message of a 4xx error that says it may be exposed (http-errors)', () => {
    const notSatisfiable = Object.assign(new Error('Range Not Satisfiable'), {
      statusCode: 416,
      expose: true,
    });

    expect(toApiError(notSatisfiable, REQUEST_ID)).toEqual({
      statusCode: 416,
      code: 'HTTP_ERROR',
      message: 'Range Not Satisfiable',
      requestId: REQUEST_ID,
    });
  });

  it.each([
    ['an Error', new Error('db password is hunter2')],
    [
      'a 4xx error that says it must not be exposed',
      Object.assign(new Error('internal-detail'), { statusCode: 403, expose: false }),
    ],
    [
      'an exposable error with a status outside 4xx',
      Object.assign(new Error('Not Modified'), { statusCode: 304, expose: true }),
    ],
    ['an Error with a 5xx statusCode', Object.assign(new Error('boom'), { statusCode: 503 })],
    [
      'a 4xx error of another library, without a code',
      Object.assign(new Error('Response status code 401'), { statusCode: 401 }),
    ],
    [
      'a 4xx error of another library, with its own code',
      Object.assign(new Error('Not Found'), { statusCode: 404, code: 'UND_ERR_RESPONSE' }),
    ],
    [
      'a Fastify error with a 5xx statusCode',
      Object.assign(new Error('boom'), { statusCode: 500, code: 'FST_ERR_REP_ALREADY_SENT' }),
    ],
    ['a string', 'boom'],
    ['undefined', undefined],
    ['a plain object', { statusCode: 400, message: 'not an Error' }],
  ])('turns %s into a 500 without details', (_label, thrown) => {
    expect(toApiError(thrown, REQUEST_ID)).toEqual({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      requestId: REQUEST_ID,
    });
  });
});
