import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { parse as parseQueryString } from 'node:querystring';
import {
  EXCURSION_PHOTO_TYPES,
  EXCURSION_PROGRAM_MAX_BYTES,
  EXCURSION_PROGRAM_TYPE,
} from '@amin/contracts';
import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import { RequestMethod } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyError, FastifyReply, FastifyRequest, RawServerDefault } from 'fastify';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../config/config.js';
import { WebModule } from '../web.module.js';
import { DEFAULT_ADMIN_DIST_DIR, hasAdminBundle, registerAdminPanel } from './admin-static.js';
import { toApiError } from './all-exceptions.filter.js';

/** Every controller route lives under this prefix: `/api/...`. */
export const API_PREFIX = 'api';
export const REQUEST_ID_HEADER = 'x-request-id';
/** Largest request body the API accepts, in bytes (1 MiB). */
export const BODY_LIMIT_BYTES = 1_048_576;
/** Largest file a route of `upload` takes (stage 10, part 99): the PDF of a program. */
export const UPLOAD_LIMIT_BYTES = EXCURSION_PROGRAM_MAX_BYTES;
/** The kinds of the body of a route of `upload`. */
export const UPLOAD_TYPES: readonly string[] = [...EXCURSION_PHOTO_TYPES, EXCURSION_PROGRAM_TYPE];
/**
 * Longest a client may take to send one whole request, headers and body. A request that
 * has not arrived in full by then is answered 408 and its connection is closed. Node.js
 * checks every 30 seconds, so the cut comes within 30 seconds after the deadline.
 */
export const REQUEST_TIMEOUT_MS = 60_000;
/**
 * Who may tell us the real client address through X-Forwarded-* headers: only peers on
 * loopback or a private network (the reverse proxy on the Docker network). A request that
 * reaches the server straight from a public address cannot spoof its IP. This holds only
 * while the server's port is not published outside that network.
 */
export const TRUSTED_PROXIES = Object.freeze(['loopback', 'uniquelocal'] as const);
/**
 * How long shutdown waits for requests in flight before it cuts their connections. It has to
 * stay below the time a container runtime leaves between SIGTERM and SIGKILL (Docker: ten
 * seconds unless configured otherwise), or the process is killed in the middle of shutdown.
 */
export const SHUTDOWN_GRACE_MS = 8_000;

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * The handler gets the body of a JSON request as the bytes that came, unparsed: a webhook's
     * signature is over those bytes (`@RouteConfig({ rawBody: true })`). Every other route gets
     * the parsed JSON.
     */
    rawBody?: boolean;
    /**
     * The route takes a file as its body (stage 10, part 99: a photo of a poster, the PDF of a
     * program): its bytes as a Buffer, UPLOAD_LIMIT_BYTES at most. No other route reads a body of
     * such a kind (415).
     */
    upload?: boolean;
  }
}

const API_PATH = `/${API_PREFIX}/`;
const SAFE_REQUEST_ID = /^[\w-]{1,128}$/;

export function createFastifyAdapter(): FastifyAdapter {
  return new FastifyAdapter({
    // Fastify's type wants a mutable array; it gets a copy of the frozen list.
    trustProxy: [...TRUSTED_PROXIES],
    bodyLimit: BODY_LIMIT_BYTES,
    requestTimeout: REQUEST_TIMEOUT_MS,
    // Node.js applies the smaller of the two limits to the headers and the larger one to
    // the whole request. Equal values make one deadline for everything (measured).
    http: { headersTimeout: REQUEST_TIMEOUT_MS },
    // A request that is still arriving when shutdown begins is served, not answered
    // with 503: the reverse proxy would pass that 503 on to the user.
    return503OnClosing: false,
    // The request id links a response to its log lines. A well-formed id that arrives with
    // the request is kept, so the reverse proxy can stamp requests with its own id. The proxy
    // has to overwrite the header: otherwise any client on the internet chooses the id.
    genReqId: (req: IncomingMessage) => {
      const incoming = req.headers[REQUEST_ID_HEADER];
      return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
    // Fastify rejects a URL it cannot decode (or one with an over-long parameter) before
    // routing: no hook and no exception filter sees such a request. Answer it in the same
    // shape as every other error.
    frameworkErrors: (error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
      const body = toApiError(error, request.id);
      // Fastify's own messages repeat the URL or a part of it; say less. A 5xx already has
      // the generic message.
      if (body.statusCode < 500) body.message = 'Malformed URL';
      reply
        .header(REQUEST_ID_HEADER, request.id)
        .header('cache-control', 'no-store')
        .status(body.statusCode)
        .send(body);
    },
  });
}

export interface HttpAppOptions {
  /** Overrides SHUTDOWN_GRACE_MS. Integration tests use a short period. */
  shutdownGraceMs?: number;
  /** A built admin panel to serve next to the API; omitted, only the API is served. */
  adminDistDir?: string;
}

/**
 * Makes `app.close()` finish promptly without dropping work.
 *
 * Closing the server stops new connections and closes the idle ones, but a kept-alive
 * connection that is busy at that instant stays open after its response and would hold
 * the shutdown until the client lets go of it. So every response sent after shutdown has
 * begun tells the client to drop the connection, and whatever is still busy when the
 * grace period ends is cut.
 *
 * Requests keep arriving and running while NestJS calls `onModuleDestroy` and
 * `beforeApplicationShutdown`; `onApplicationShutdown` is called once the server has drained:
 * every request answered, or cut by the grace period. A provider must therefore release what
 * request handlers use (a database pool, a queue client) in `onApplicationShutdown`, never in
 * the earlier hooks.
 */
function closeConnectionsOnShutdown(app: NestFastifyApplication, graceMs: number): void {
  const fastify = app.getHttpAdapter().getInstance();
  let closing = false;
  let force: NodeJS.Timeout | undefined;

  fastify.addHook('onSend', async (_request, reply) => {
    if (closing) reply.header('connection', 'close');
  });
  fastify.addHook('preClose', (done) => {
    closing = true;
    force = setTimeout(() => {
      fastify.server.closeAllConnections();
    }, graceMs);
    done();
  });
  fastify.addHook('onClose', (_instance, done) => {
    clearTimeout(force);
    done();
  });
}

/**
 * The body parsers NestJS would register, with one difference: a route marked `rawBody` gets the
 * JSON body as a Buffer, not parsed — a webhook is checked against its signature before anything
 * reads it (stage 3, part 2). The limit (BODY_LIMIT_BYTES) and the parsing of every other route
 * stay as they were: Fastify's own JSON parser, and the query-string form for urlencoded bodies.
 */
function registerBodyParsers(app: NestFastifyApplication): void {
  const parseJson = app.getHttpAdapter().getInstance().getDefaultJsonParser('error', 'error');
  app.useBodyParser<RawServerDefault>(
    'application/json',
    { bodyLimit: BODY_LIMIT_BYTES },
    (request, body, done) => {
      if (request.routeOptions.config.rawBody === true) {
        done(null, body);
        return;
      }
      // Fastify's parser answers through `done`; it returns nothing to wait for.
      void parseJson(request, body.toString('utf8'), done);
    },
  );
  app.useBodyParser(
    'application/x-www-form-urlencoded',
    { bodyLimit: BODY_LIMIT_BYTES },
    (_request, body, done) => {
      done(null, parseQueryString(body.toString()));
    },
  );
  // A file as the body (stage 10, part 99): only a route marked `upload` reads it.
  // Only a route marked `upload` takes a body of UPLOAD_LIMIT_BYTES; every other keeps BODY_LIMIT_BYTES.
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRoute', (route) => {
      if (route.config?.upload === true) {
        route.bodyLimit = UPLOAD_LIMIT_BYTES;
      }
    });
  app.useBodyParser<RawServerDefault>(
    [...UPLOAD_TYPES],
    { bodyLimit: BODY_LIMIT_BYTES },
    (request, body, done) => {
      if (request.routeOptions.config.upload === true) {
        done(null, body);
        return;
      }
      // `expose`: a client's error the filter answers as it is (415), not as ours (500).
      const refused = Object.assign(new Error('Unsupported Media Type'), {
        statusCode: 415,
        expose: true,
      });
      done(refused, undefined);
    },
  );
}

/** Setup that must be identical in production and in integration tests. */
export async function configureHttpApp(
  app: NestFastifyApplication,
  options: HttpAppOptions = {},
): Promise<void> {
  // From here on NestJS itself logs through pino too (lines buffered during startup are flushed).
  app.useLogger(app.get(Logger));
  // Every route is under `/api` but the page of the privacy policy (stage 6, part 4): it is the
  // site's own `/privacy`.
  app.setGlobalPrefix(API_PREFIX, {
    exclude: [{ path: 'privacy', method: RequestMethod.GET }],
  });

  registerBodyParsers(app);
  // The photos of the hotels on the «Поиск туров» page are the suppliers' own addresses (stage 10,
  // part 45): any `https:` image, nothing else loosened; no page is told where they are seen from
  // (helmet's `Referrer-Policy: no-referrer`).
  await app.register(fastifyHelmet, {
    contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'https:'] } },
  });
  // Parses the Cookie header into `request.cookies`; the session cookie is not signed: its
  // value is a random token that means nothing outside the sessions table.
  await app.register(fastifyCookie);
  if (options.adminDistDir !== undefined) {
    await registerAdminPanel(app, options.adminDistDir, API_PATH);
  }

  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', async (request, reply) => {
      reply.header(REQUEST_ID_HEADER, request.id);
      // API responses carry personal data and change all the time: nothing may cache them.
      // Set before the handler runs, so a route that needs caching can still override it.
      // Decided by the matched route, not the raw URL: `/%61pi/...` routes to `/api/...` too.
      const path = request.routeOptions.url ?? request.url;
      if (path.startsWith(API_PATH)) reply.header('cache-control', 'no-store');
    });

  closeConnectionsOnShutdown(app, options.shutdownGraceMs ?? SHUTDOWN_GRACE_MS);
}

export async function createHttpApp(config: AppConfig): Promise<NestFastifyApplication> {
  const adminDistDir = config.ADMIN_DIST_DIR ?? DEFAULT_ADMIN_DIST_DIR;
  const serveAdmin = hasAdminBundle(adminDistDir);
  // A deployment that names the directory must have the bundle there; in development the admin
  // panel runs on Vite's own server and the API alone is enough.
  if (!serveAdmin && config.ADMIN_DIST_DIR !== undefined) {
    throw new Error(`ADMIN_DIST_DIR has no index.html: ${config.ADMIN_DIST_DIR}`);
  }
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRoot(config),
    createFastifyAdapter(),
    { bufferLogs: true },
  );
  await configureHttpApp(app, serveAdmin ? { adminDistDir } : {});
  app
    .get(Logger)
    .log(
      serveAdmin ? `admin panel served from ${adminDistDir}` : 'admin panel not built: API only',
    );
  return app;
}
