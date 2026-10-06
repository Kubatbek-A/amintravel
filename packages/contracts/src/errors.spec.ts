import { describe, expect, it } from 'vitest';
import { ApiErrorSchema } from './errors.js';

describe('ApiErrorSchema', () => {
  it('accepts a validation error body with issues', () => {
    const body = {
      statusCode: 400,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
      issues: [{ path: ['items', 0, 'name'], code: 'too_small', message: 'Too small' }],
      requestId: '0f8f2f2e-6f0b-4b7e-9b43-0d5b7b8f0a11',
    };

    expect(ApiErrorSchema.parse(body)).toEqual(body);
  });

  it('accepts the minimal body: statusCode, code and message', () => {
    const body = { statusCode: 404, code: 'NOT_FOUND', message: 'Cannot GET /api/x' };

    expect(ApiErrorSchema.parse(body)).toEqual(body);
  });

  it('rejects a body without a machine-readable code', () => {
    const result = ApiErrorSchema.safeParse({ statusCode: 500, message: 'Internal server error' });

    expect(result.success).toBe(false);
  });

  it('rejects a non-integer status code', () => {
    const result = ApiErrorSchema.safeParse({ statusCode: 400.5, code: 'X', message: 'x' });

    expect(result.success).toBe(false);
  });

  it.each(['not_found', 'NotFound', 'NOT FOUND', '_LEADING', ''])(
    'rejects a code that is not UPPER_SNAKE_CASE: %j',
    (code) => {
      const result = ApiErrorSchema.safeParse({ statusCode: 404, code, message: 'x' });

      expect(result.success).toBe(false);
    },
  );
});
