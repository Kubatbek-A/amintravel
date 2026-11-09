import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  type ManagerRole,
  REALTIME_PATH,
  RealtimeCloseCode,
  type RealtimeEvent,
} from '@amin/contracts';
import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { fastifyCookie } from '@fastify/cookie';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { WebSocket, WebSocketServer } from 'ws';
import { SESSION_COOKIE } from '../auth/session-cookie.js';
import { SessionsService } from '../auth/sessions.service.js';
import { ChangeListener } from './change-listener.js';
import { comesFromSite } from './request-origin.js';

/** How often each connection is pinged and its session read again. */
export const HEARTBEAT_MS = 30_000;
/** The tabs one manager may have open at once. */
export const MAX_CONNECTIONS_PER_MANAGER = 10;
/** The most a client may send in one message: nothing is read, a close frame fits. */
const MAX_PAYLOAD_BYTES = 1_024;
/** A client that falls this far behind in reading is dropped, not buffered for. */
const MAX_BUFFERED_BYTES = 1_048_576;
/** How long the shutdown waits for clients to answer the close, before it cuts them. */
const CLOSE_WAIT_MS = 1_000;

/**
 * Who receives each kind of event. Every signed-in manager may see the conversations and the
 * alerts of the channels (stage 3, part 6; part 5: the alerts are everyone's), the leads and the
 * conversations the AI hands over (stage 4, part 3: every manager sees every lead, the owner's
 * answer 4): a kind for one role only is listed here with that role.
 */
const AUDIENCE: Record<RealtimeEvent['type'], readonly ManagerRole[]> = {
  'conversation.updated': ['manager', 'admin'],
  'message.created': ['manager', 'admin'],
  'message.updated': ['manager', 'admin'],
  'message.status': ['manager', 'admin'],
  'channel.status': ['manager', 'admin'],
  'lead.created': ['manager', 'admin'],
  'lead.updated': ['manager', 'admin'],
  'conversation.handoff': ['manager', 'admin'],
  // The alerts of the platform are an administrator's (stage 6, part 2).
  'system.alerts': ['admin'],
  // Every manager sees every deal and customer, as the leads (stage 8, part 1).
  'deal.created': ['manager', 'admin'],
  'deal.updated': ['manager', 'admin'],
  'customer.updated': ['manager', 'admin'],
  resync: ['manager', 'admin'],
};

/** A connection and whose it is. */
interface Connection {
  managerId: string;
  role: ManagerRole;
  /** The session token of the cookie it was opened with: its session is read again. */
  token: string;
  /** It answered the last ping. */
  alive: boolean;
}

/** A session as one heartbeat read it; `unknown` — it could not be read (the database is away). */
type SessionReading = { active: Awaited<ReturnType<SessionsService['findActive']>> } | 'unknown';

/**
 * The WebSocket of the admin panel (spec, section 9 «WebSocket»; stage 3, part 6) at REALTIME_PATH
 * of the web role's own HTTP server: the changes the database announces (ChangeListener), passed
 * on to every open tab as they come. The upgrade is refused unless it comes from a page of this
 * site (`Origin`, as SameOriginGuard checks it) with the cookie of an active session whose manager
 * need not change the password first; at most MAX_CONNECTIONS_PER_MANAGER per manager. Every
 * HEARTBEAT_MS each connection is pinged (one that did not answer the last ping is dropped) and its
 * session is read again, once for all the tabs of one session: a session signed out, expired or
 * switched off closes it (4401), and a role changed since applies to what it receives. Nothing a
 * client sends is read: a message closes the connection. Events carry ids only; a panel reads the
 * rows through the API.
 */
@Injectable()
export class RealtimeServer implements OnApplicationBootstrap, BeforeApplicationShutdown {
  readonly #server = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
    perMessageDeflate: false,
  });
  readonly #connections = new Map<WebSocket, Connection>();
  #heartbeat: NodeJS.Timeout | undefined;
  #unsubscribe: (() => void) | undefined;
  #http: Server | undefined;
  #closing = false;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly sessions: SessionsService,
    private readonly changes: ChangeListener,
    @InjectPinoLogger(RealtimeServer.name) private readonly logger: PinoLogger,
  ) {}

  onApplicationBootstrap(): void {
    this.#http = this.adapterHost.httpAdapter.getHttpServer() as Server;
    this.#http.on('upgrade', this.#onUpgrade);
    this.#unsubscribe = this.changes.subscribe((event) => this.#broadcast(event));
    this.#heartbeat = setInterval(() => void this.check(), HEARTBEAT_MS);
    this.#heartbeat.unref();
  }

  /** Every tab is told the server goes away (1001) — it connects to the next one — then cut. */
  async beforeApplicationShutdown(): Promise<void> {
    this.#closing = true;
    clearInterval(this.#heartbeat);
    this.#unsubscribe?.();
    this.#http?.off('upgrade', this.#onUpgrade);
    const open = [...this.#connections.keys()];
    for (const socket of open) socket.close(1001, 'server shutting down');
    const deadline = Date.now() + CLOSE_WAIT_MS;
    while (open.some((socket) => socket.readyState !== WebSocket.CLOSED) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    for (const socket of open) socket.terminate();
    this.#server.close();
  }

  /** How many connections are open now. */
  get size(): number {
    return this.#connections.size;
  }

  /**
   * The heartbeat: drops a connection that did not answer the last ping, pings the others, and
   * reads every session again — once for all the tabs of one session (a manager may have ten).
   * Called every HEARTBEAT_MS; a test calls it at once.
   */
  async check(): Promise<void> {
    const readings = new Map<string, Promise<SessionReading>>();
    const readingOf = (token: string): Promise<SessionReading> => {
      let reading = readings.get(token);
      if (reading === undefined) {
        reading = this.sessions.findActive(token).then(
          (active): SessionReading => ({ active }),
          (error: unknown): SessionReading => {
            // The database is away: the connections stay until the next check can tell.
            this.logger.warn({ err: error }, 'realtime session not checked');
            return 'unknown';
          },
        );
        readings.set(token, reading);
      }
      return reading;
    };
    await Promise.all(
      [...this.#connections].map(async ([socket, connection]) => {
        if (!connection.alive) {
          socket.terminate();
          return;
        }
        connection.alive = false;
        socket.ping();
        const reading = await readingOf(connection.token);
        if (reading === 'unknown') return;
        const { active } = reading;
        if (active === undefined) {
          socket.close(RealtimeCloseCode.sessionEnded, 'session ended');
        } else if (active.manager.mustChangePassword) {
          socket.close(RealtimeCloseCode.passwordChangeRequired, 'password change required');
        } else {
          connection.role = active.manager.role;
        }
      }),
    );
  }

  readonly #onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    socket.on('error', () => socket.destroy());
    void this.#upgrade(request, socket, head).catch((error: unknown) => {
      this.logger.warn({ err: error }, 'realtime connection not opened');
      refuse(socket, 503, 'Service Unavailable');
    });
  };

  async #upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    if (request.url?.split('?')[0] !== REALTIME_PATH) return refuse(socket, 404, 'Not Found');
    if (this.#closing) return refuse(socket, 503, 'Service Unavailable');
    if (!comesFromSite(request)) return refuse(socket, 403, 'Forbidden');
    const token = fastifyCookie.parse(request.headers.cookie ?? '')[SESSION_COOKIE];
    if (token === undefined || token === '') return refuse(socket, 401, 'Unauthorized');
    const active = await this.sessions.findActive(token);
    if (active === undefined) return refuse(socket, 401, 'Unauthorized');
    if (active.manager.mustChangePassword) return refuse(socket, 403, 'Forbidden');
    const open = [...this.#connections.values()].filter(
      (connection) => connection.managerId === active.manager.id,
    ).length;
    if (open >= MAX_CONNECTIONS_PER_MANAGER) return refuse(socket, 429, 'Too Many Requests');
    if (socket.destroyed || this.#closing) return;
    this.#server.handleUpgrade(request, socket, head, (ws) => {
      const opened = [...this.#connections.values()].filter(
        (connection) => connection.managerId === active.manager.id,
      ).length;
      if (opened >= MAX_CONNECTIONS_PER_MANAGER) {
        ws.close(RealtimeCloseCode.tooManyConnections, 'too many tabs');
        return;
      }
      const connection: Connection = {
        managerId: active.manager.id,
        role: active.manager.role,
        token,
        alive: true,
      };
      this.#connections.set(ws, connection);
      ws.on('pong', () => {
        connection.alive = true;
      });
      ws.on('message', () => ws.close(1003, 'nothing is read'));
      ws.on('error', () => ws.terminate());
      ws.on('close', () => this.#connections.delete(ws));
      this.logger.debug({ managerId: connection.managerId }, 'realtime connection opened');
    });
  }

  #broadcast(event: RealtimeEvent): void {
    const audience = AUDIENCE[event.type];
    const data = JSON.stringify(event);
    for (const [socket, connection] of this.#connections) {
      if (socket.readyState !== WebSocket.OPEN || !audience.includes(connection.role)) continue;
      if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
        socket.terminate();
        continue;
      }
      socket.send(data);
    }
  }
}

/** Answers an upgrade with a plain HTTP refusal and closes the connection. */
function refuse(socket: Duplex, status: number, text: string): void {
  if (socket.destroyed) return;
  socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
