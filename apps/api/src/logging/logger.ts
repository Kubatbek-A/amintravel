import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DynamicModule } from '@nestjs/common';
import { LoggerModule, type Params } from 'nestjs-pino';
import {
  type DestinationStream,
  type Logger,
  type LoggerOptions,
  pino,
  type SerializedError,
  type SerializedRequest,
  type SerializedResponse,
  stdSerializers,
} from 'pino';
import type { Options } from 'pino-http';
import type { AppConfig } from '../config/config.js';

/**
 * The log holds only what this file lists. Of a request: its id, method, path, client address
 * and the headers below. No cookie, no authorization or other header, no query string and no
 * body is written, so a credential cannot leak through a header nobody thought of.
 */
export const LOGGED_REQUEST_HEADERS = Object.freeze([
  'user-agent',
  'content-type',
  'content-length',
] as const);
export const LOGGED_RESPONSE_HEADERS = Object.freeze(['content-type', 'content-length'] as const);
/**
 * Longest header value and path the log keeps, in characters; anything longer is cut. A client
 * controls both, and a 16 KB header must not turn into a 16 KB log line on every request.
 */
export const MAX_LOGGED_HEADER_LENGTH = 256;
export const MAX_LOGGED_URL_LENGTH = 512;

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
 * A channel's webhook (`/api/webhooks/…`): one request per event of every chat of the connected
 * account, the owner's private ones included. A line per request would log when each of them came
 * and how large it was; the intake logs what it stores and counts what it drops (stage 3 plan,
 * section 3: «Отброшенное событие»).
 */
export function isChannelWebhook(url: string | undefined): boolean {
  return pathOf(url)?.startsWith('/api/webhooks/') === true;
}

/**
 * The logging middleware is mounted under the API prefix, so inside it `req.url` has the
 * prefix cut off (`/health`). `originalUrl` still holds the full path (`/api/health`).
 */
function fullUrl(req: IncomingMessage): string | undefined {
  return (req as DecoratedRequest).originalUrl ?? req.url;
}

/** Cuts a string longer than `max` and marks the cut with `…`; other values pass through. */
function clip(value: unknown, max: number): unknown {
  return typeof value === 'string' && value.length > max ? `${value.slice(0, max)}…` : value;
}

function pickHeaders(
  headers: Readonly<Record<string, unknown>>,
  names: readonly string[],
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const name of names) {
    if (headers[name] !== undefined) picked[name] = clip(headers[name], MAX_LOGGED_HEADER_LENGTH);
  }
  return picked;
}

export function serializeRequest(req: SerializedRequest): Record<string, unknown> {
  return {
    id: req.id,
    method: req.method,
    url: clip(pathOf(req.url), MAX_LOGGED_URL_LENGTH),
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

/** How many links of a cause chain are written; deeper causes are left out. */
const MAX_CAUSE_DEPTH = 5;

/**
 * Of an error the log holds its class, message, stack and code, and the same for each cause.
 * Libraries attach much more to their errors (request options, SQL parameters, response
 * bodies); none of that is written. Each link keeps its own message and stack: the standard
 * serializer folds the causes into them, which would carry a cause's text past this filter.
 */
/**
 * The frames of a Drizzle query error's stack without its message, which may itself span
 * several lines (multi-line SQL, parameter values) and so cannot be filtered line by line.
 */
function queryErrorFrames(message: unknown, stack: unknown): string | undefined {
  if (typeof stack !== 'string') return undefined;
  const head = typeof message === 'string' ? stack.indexOf(message) : -1;
  const frames = head === -1 ? '' : stack.slice(head + (message as string).length);
  return `DrizzleQueryError: Failed query${frames.startsWith('\n') ? frames : ''}`;
}

export function serializeError(value: unknown, depth = 0): Record<string, unknown> {
  if (!isSerializedError(value)) return { type: typeof value, message: String(value) };
  const raw = value['raw'] instanceof Error ? value['raw'] : undefined;
  const cause: unknown = raw?.cause;
  // Drizzle's query error repeats the SQL and its parameters (emails, password hashes) in its
  // message. The PostgreSQL error underneath says what went wrong without them.
  if (value.type === 'DrizzleQueryError' && cause instanceof Error) {
    return serializeError(stdSerializers.err(cause), depth);
  }
  // Without a cause there is nothing safer to show: drop the message, which embeds the SQL, and
  // the head of the stack, which repeats it. Only the frames after the message stay.
  const isQueryError = value.type === 'DrizzleQueryError';
  const message = isQueryError ? 'Failed query' : (raw?.message ?? value.message);
  const ownStack = raw ? raw.stack : value.stack;
  const stack = isQueryError ? queryErrorFrames(raw?.message ?? value.message, ownStack) : ownStack;
  const code: unknown = value['code'];
  const nested: unknown = value['aggregateErrors'];
  return {
    type: value.type,
    message,
    // Own stack only: the standard serializer appends the causes' stacks to `value.stack`.
    stack,
    ...(typeof code === 'string' ? { code } : {}),
    ...(Array.isArray(nested)
      ? { aggregateErrors: nested.map((entry) => serializeError(entry, depth)) }
      : {}),
    ...(cause instanceof Error && depth < MAX_CAUSE_DEPTH
      ? { cause: serializeError(stdSerializers.err(cause), depth + 1) }
      : {}),
  };
}

/**
 * @param destination where log lines are written; omit for stdout. Integration tests pass
 *   an in-memory stream to read what was logged.
 */
export function buildLoggerParams(config: AppConfig, destination?: DestinationStream): Params {
  const options: Options = {
    ...baseOptions(config, destination === undefined),
    serializers: { req: serializeRequest, res: serializeResponse, err: serializeError },
    autoLogging: { ignore: (req) => isHealthProbe(fullUrl(req)) || isChannelWebhook(fullUrl(req)) },
    customLogLevel: (_req, res, error) =>
      error !== undefined || res.statusCode >= 500 ? 'error' : 'info',
    // pino-http adds an error it made up ("failed with status code 500") to the line of every
    // 5xx response. The real cause is logged where the exception is handled, so it is left out.
    customErrorObject: (_req, res, _error, fields: FailedRequestFields) =>
      res.statusCode >= 500 ? { res: fields.res, responseTime: fields.responseTime } : fields,
  };
  return destination ? { pinoHttp: [options, destination] } : { pinoHttp: options };
}

/** Level and output format: the same for every process of the application. */
function baseOptions(config: AppConfig, toStdout: boolean): LoggerOptions {
  const options: LoggerOptions = { level: config.LOG_LEVEL };
  if (toStdout && config.NODE_ENV === 'development') {
    // Human-readable lines for local development; JSON on stdout everywhere else.
    // pino-pretty is a devDependency and is only loaded when this branch runs.
    options.transport = {
      target: 'pino-pretty',
      options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    };
  }
  return options;
}

/**
 * Options of a logger for a process that does not run NestJS (the migration entrypoint). Same
 * level, format and error fields as the application; `name` tells the processes apart in a
 * shared log stream.
 */
export function standaloneLoggerOptions(
  config: AppConfig,
  name: string,
  toStdout = true,
): LoggerOptions {
  return {
    ...baseOptions(config, toStdout),
    name,
    // Outside pino-http nothing pre-serializes errors, so the standard serializer runs first.
    serializers: { err: stdSerializers.wrapErrorSerializer(serializeError) },
  };
}

/** @param destination where log lines are written; omit for stdout. */
export function createStandaloneLogger(
  config: AppConfig,
  name: string,
  destination?: DestinationStream,
): Logger {
  return destination
    ? pino(standaloneLoggerOptions(config, name, false), destination)
    : pino(standaloneLoggerOptions(config, name));
}

/** One logger setup shared by the web and worker roles. Import it once, in a root module. */
export function loggerModule(config: AppConfig, destination?: DestinationStream): DynamicModule {
  return LoggerModule.forRoot(buildLoggerParams(config, destination));
}
