import type { ApiErrorIssue } from '@amin/contracts';
import { HttpException, HttpStatus } from '@nestjs/common';

export const VALIDATION_FAILED = 'VALIDATION_FAILED';

/** A request whose body, query or params did not match its schema. Answered with HTTP 400. */
export class RequestValidationException extends HttpException {
  constructor(readonly issues: ApiErrorIssue[]) {
    super('Request validation failed', HttpStatus.BAD_REQUEST, { errorCode: VALIDATION_FAILED });
  }
}
