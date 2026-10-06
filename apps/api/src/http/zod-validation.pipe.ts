import type { ApiErrorIssue } from '@amin/contracts';
import type { PipeTransform } from '@nestjs/common';
import type * as z from 'zod';
import { RequestValidationException } from './request-validation.exception.js';

/**
 * A response lists at most this many issues. A request can be wrong in hundreds of
 * thousands of places (an array of bad values as large as the body limit allows);
 * listing them all would turn a small request into a response of tens of megabytes.
 */
export const MAX_REPORTED_ISSUES = 20;

/**
 * Validates one handler argument with a zod schema:
 *
 *   create(@Body(new ZodValidationPipe(ItemSchema)) item: Item) {}
 *
 * The handler receives the parsed value (trimmed, defaults applied, unknown properties
 * dropped), never the raw input. Invalid input raises RequestValidationException.
 *
 * The schema must be synchronous: validation that needs I/O (is the email taken?) belongs
 * in the service, not in the schema.
 */
export class ZodValidationPipe<TSchema extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<TSchema>
> {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown): z.output<TSchema> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new RequestValidationException(
        toApiIssues(result.error.issues.slice(0, MAX_REPORTED_ISSUES)),
      );
    }
    return result.data;
  }
}

export function toApiIssues(issues: readonly z.core.$ZodIssue[]): ApiErrorIssue[] {
  return issues.map((issue) => ({
    path: issue.path.map((segment) => (typeof segment === 'symbol' ? String(segment) : segment)),
    code: issue.code,
    message: issue.message,
  }));
}
