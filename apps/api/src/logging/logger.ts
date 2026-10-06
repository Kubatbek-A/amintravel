import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DynamicModule } from '@nestjs/common';
import { LoggerModule, type Params } from 'nestjs-pino';
import type {
  DestinationStream,
  SerializedError,
  SerializedRequest,
  SerializedResponse,
} from 'pino';
import type { Options } from 'pino-http';
import type { AppConfig } from '../config/config.js';

/**
 * The log holds only what this file lists. Of a request: its id, method, path, client address
 * and the headers below. No cookie, no authorization or other header, no query string and no
 * body is written, so a credential cannot leak through a header nobody thought of.
 */
export const LOGGED_REQUEST_HEADERS = ['user-agent', 'content-type', 'content-length'];
export const LOGGED_RESPONSE_HEADERS = ['content-type', 'content-length'];

const HEALTH_PATH = '/api/health';

/** Fields the HTTP stack adds to Node's request object before the logging middleware runs. */
type DecoratedRequest = IncomingMessage & { originalUrl?: string; ip?: string };

/** What pino-http is about to write for a request that failed. */
interface FailedRequestFields {
  res: ServerResponse;
  err: Error;
  responseTime: number;
}

/** The path of a URL. The query string is dropped: its values may be secret or personal. */
function pathOf(url: string | undefined): string | undefined {
  return url?.split('?', 1)[0];
}

/** Health probes arrive every few seconds; logging each one would bury real requests. */
export function isHealthProbe(url: string | undefined): boolean {
  const path = pathOf(url);
  return path === HEALTH_PATH || path?.startsWith(`${HEALTH_PATH}/`) === true;
}

/**
 * The logging middleware is mounted under the API prefix, so inside it `req.url` has the
 * prefix cut off (`/health`). `originalUrl` still holds the full path (`/api/health`).
 */
function fullUrl(req: IncomingMessage): string | undefined {
  return (req as DecoratedRequest).originalUrl ?? req.url;
}

function pickHeaders(
  headers: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const name of names) {
    if (headers[name] !== undefined) picked[name] = headers[name];
  }
  return picked;
}

export function serializeRequest(req: SerializedRequest): Record<string, unknown> {
  return {
    id: req.id,
    method: req.method,
    url: pathOf(req.url),
    // The client address as the HTTP stack resolved it: it honours the trusted proxy.
    ip: (req.raw as DecoratedRequest).ip ?? req.remoteAddress,
    headers: pickHeaders(req.headers, LOGGED_REQUEST_HEADERS),
  };
}

export function serializeResponse(res: SerializedResponse): Record<string, unknown> {
  return {
    statusCode: res.statusCode,
    headers: pickHeaders(res.headers, LOGGED_RESPONSE_HEADERS),
  };
}

function isSerializedError(value: unknown): value is SerializedError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { message?: unknown }).message === 'string'
  );
}

/**
 * Of an error the log holds its class, message, stack and code. Libraries attach much more
 * to their errors (request options, SQL parameters, response bodies); none of that is written.
 */
export function serializeError(value: unknown): Record<string, unknown> {
  if (!isSerializedError(value)) return { type: typeof value, message: String(value) };
  const code: unknown = value['code'];
  const nested: unknown = value['aggregateErrors'];
  return {
    type: value.type,
    message: value.message,
    stack: value.stack,
    ...(typeof code === 'string' ? { code } : {}),
    ...(Array.isArray(nested) ? { aggregateErrors: nested.map(serializeError) } : {}),
  };
}

/**
 * @param destination where log lines are written; omit for stdout. Integration tests pass
 *   an in-memory stream to read what was logged.
 */
export function buildLoggerParams(config: AppConfig, destination?: DestinationStream): Params {
  const options: Options = {
    level: config.LOG_LEVEL,
    serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    autoLogging: { ignore: (req) => isHealthProbe(fullUrl(req)) },
    customLogLevel: (_req, res, error) =>
      error !== undefined || res.statusCode >= 500 ? 'error' : 'info',
    // pino-http adds an error it made up ("failed with status code 500") to the line of every
    // 5xx response. The real cause is logged where the exception is handled, so it is left out.
    customErrorObject: (_req, res, _error, fields: FailedRequestFields) =>
      res.statusCode >= 500 ? { res: fields.res, responseTime: fields.responseTime } : fields,
  };
  if (destination) {
    return { pinoHttp: [options, destination] };
  }
  if (config.NODE_ENV === 'development') {
    // Human-readable lines for local development; JSON on stdout everywhere else.
    // pino-pretty is a devDependency and is only loaded when this branch runs.
    options.transport = {
      target: 'pino-pretty',
      options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }
  return { pinoHttp: options };
}

/** One logger setup shared by the web and worker roles. Import it once, in a root module. */
export function loggerModule(config: AppConfig, destination?: DestinationStream): DynamicModule {
  return LoggerModule.forRoot(buildLoggerParams(config, destination));
}
