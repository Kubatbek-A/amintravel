import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import { RequestValidationException } from './request-validation.exception.js';
import { MAX_REPORTED_ISSUES, toApiIssues, ZodValidationPipe } from './zod-validation.pipe.js';

const ItemSchema = z.object({
  name: z.string().trim().min(1).max(50),
  quantity: z.number().int().min(1).max(5).default(1),
});

/** Runs the pipe on invalid input and returns the exception it raises. */
function rejection(pipe: ZodValidationPipe<z.ZodType>, value: unknown): RequestValidationException {
  try {
    pipe.transform(value);
  } catch (error) {
    if (error instanceof RequestValidationException) return error;
    throw error;
  }
  throw new Error('the pipe accepted the value');
}

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(ItemSchema);

  it('returns the parsed value: trimmed, with defaults applied', () => {
    expect(pipe.transform({ name: '  tea ' })).toEqual({ name: 'tea', quantity: 1 });
  });

  it('drops properties the schema does not declare', () => {
    expect(pipe.transform({ name: 'tea', admin: true })).toEqual({ name: 'tea', quantity: 1 });
  });

  it('throws RequestValidationException with one issue per problem', () => {
    const exception = rejection(pipe, { name: '', quantity: 9 });

    expect(exception.getStatus()).toBe(400);
    expect(exception.errorCode).toBe('VALIDATION_FAILED');
    expect(exception.message).toBe('Request validation failed');
    expect(exception.issues.map((issue) => [issue.path, issue.code])).toEqual([
      [['name'], 'too_small'],
      [['quantity'], 'too_big'],
    ]);
  });

  it.each([undefined, null, 'text', 42, []])('rejects a body that is not an object: %j', (body) => {
    expect(rejection(pipe, body)).toBeInstanceOf(RequestValidationException);
  });

  it('reports only the first issues of an input with a huge number of problems', () => {
    const ids = new ZodValidationPipe(z.object({ ids: z.array(z.uuid()) }));
    // As many wrong values as fit into the largest request body the server accepts.
    const manyWrongIds = Array.from({ length: 200_000 }, () => 'x');

    const exception = rejection(ids, { ids: manyWrongIds });

    expect(MAX_REPORTED_ISSUES).toBe(20);
    expect(exception.issues).toHaveLength(MAX_REPORTED_ISSUES);
    expect(exception.issues[0]).toMatchObject({ path: ['ids', 0], code: 'invalid_format' });
  });
});

describe('toApiIssues', () => {
  it('keeps string and number path segments and stringifies symbols', () => {
    const issues = toApiIssues([
      { code: 'custom', message: 'bad', path: ['items', 0, Symbol('s')], input: undefined },
    ]);

    expect(issues).toEqual([{ path: ['items', 0, 'Symbol(s)'], code: 'custom', message: 'bad' }]);
  });
});
