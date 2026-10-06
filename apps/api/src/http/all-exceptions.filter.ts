import type { ApiError } from '@amin/contracts';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { RequestValidationException } from './request-validation.exception.js';

const INTERNAL_ERROR = 'INTERNAL_ERROR';
const INTERNAL_ERROR_MESSAGE = 'Internal server error';
/** Used for a 4xx status that has no entry in CODE_BY_STATUS. */
const HTTP_ERROR = 'HTTP_ERROR';

const CODE_BY_STATUS: Readonly<Record<number, string>> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
};

/**
 * The HTTP layer rejects some requests before a handler runs (malformed JSON, body too
 * large, unsupported content type, an unsatisfiable Range on a static file). Such errors
 * carry a 4xx `statusCode` and say that the caller may see them: Fastify and its plugins
 * through a `code` that starts with `FST_`, the `http-errors` family through `expose: true`.
 *
 * Errors of other libraries may carry a `statusCode` too: an HTTP client whose call to a
 * supplier was answered with 401, for example. That is our failure, not the caller's, so
 * such an error stays a 500 and its message is not passed on.
 */
function isClientError(error: unknown): error is Error & { statusCode: number } {
  if (!(error instanceof Error) || !('statusCode' in error)) return false;
  const { statusCode } = error;
  if (typeof statusCode !== 'number' || statusCode < 400 || statusCode >= 500) return false;
  const code: unknown = 'code' in error ? error.code : undefined;
  const expose: unknown = 'expose' in error ? error.expose : undefined;
  return (typeof code === 'string' && code.startsWith('FST_')) || expose === true;
}

/** The caller dropped the connection before its request had fully arrived. */
function requestAborted(requestId: string): ApiError {
  return { statusCode: 400, code: 'BAD_REQUEST', message: 'Request aborted', requestId };
}

/** Maps anything that was thrown to the one error body the API returns. */
export function toApiError(exception: unknown, requestId: string): ApiError {
  if (exception instanceof HttpException) {
    const statusCode = exception.getStatus();
    if (statusCode >= 500) {
      // A 5xx may carry internal details in its message: never echo it.
      return { statusCode, code: INTERNAL_ERROR, message: INTERNAL_ERROR_MESSAGE, requestId };
    }
    return {
      statusCode,
      code: exception.errorCode ?? CODE_BY_STATUS[statusCode] ?? HTTP_ERROR,
      // NestJS builds the message of an unmatched route from the raw URL
      // (`Cannot GET /api/x?token=...`): keep the path, drop the query string.
      message: statusCode === 404 ? exception.message.replace(/\?.*/s, '') : exception.message,
      ...(exception instanceof RequestValidationException && { issues: exception.issues }),
      requestId,
    };
  }
  if (isClientError(exception)) {
    return {
      statusCode: exception.statusCode,
      code: CODE_BY_STATUS[exception.statusCode] ?? HTTP_ERROR,
      message: exception.message,
      requestId,
    };
  }
  return {
    statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
    code: INTERNAL_ERROR,
    message: INTERNAL_ERROR_MESSAGE,
    requestId,
  };
}

/** Catches every exception of the web role and answers in the ApiError shape. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@InjectPinoLogger(AllExceptionsFilter.name) private readonly logger: PinoLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    // A client that goes away before its request has fully arrived makes the body stream
    // fail; that is not our error. A client that leaves while a complete request is being
    // handled is different: whatever failed then is still ours to log.
    const body =
      request.raw.readableAborted && !request.raw.complete
        ? requestAborted(request.id)
        : toApiError(exception, request.id);
    if (body.statusCode >= 500) {
      // The client gets no details, so the log is the only place where the cause is recorded.
      // An HttpException was thrown on purpose (a dependency failed); anything else is a bug.
      const message = exception instanceof HttpException ? 'Request failed' : 'Unhandled exception';
      this.logger.error({ err: exception }, message);
    }
    reply.status(body.statusCode).send(body);
  }
}
