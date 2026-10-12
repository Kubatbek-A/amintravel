import {
  REALTIME_PATH,
  RealtimeCloseCode,
  type RealtimeEvent,
  RealtimeEventSchema,
} from '@amin/contracts';

/** The first wait before connecting again; it doubles up to the longest. */
export const RECONNECT_FIRST_MS = 1_000;
export const RECONNECT_LONGEST_MS = 30_000;

/** `open` — updates come; `offline` — the connection is lost and is being opened again. */
export type RealtimeStatus = 'connecting' | 'open' | 'offline';

/**
 * Codes after which the server will not take the connection again as it is: the session ended, a
 * password to change. Too many tabs (4429) is not one: a tab closed meanwhile frees a place.
 */
const FINAL: readonly number[] = [
  RealtimeCloseCode.sessionEnded,
  RealtimeCloseCode.passwordChangeRequired,
];

export interface RealtimeHandlers {
  onEvent: (event: RealtimeEvent) => void;
  /** The connection opened; `again` — it was open before and was lost meanwhile. */
  onOpen: (again: boolean) => void;
  onStatus: (status: RealtimeStatus) => void;
  /** The server closed it for good (the session ended, a password to change). */
  onEnded: (code: number) => void;
  /** Three attempts in a row ended before the connection opened (a refusal shows as 1006). */
  onRetrying?: () => void;
}

/**
 * The WebSocket of the panel (`/api/events`, the panel's own origin: the session cookie goes with
 * it). A connection lost is opened again — after 1 s, then twice as long each time, 30 s at most;
 * one the server ended for good is not; one refused for too many tabs of the manager (4429) is
 * opened again after the longest wait. What comes is checked (RealtimeEventSchema): anything else
 * is ignored. Returns the function that closes it for good.
 */
export function connectRealtime(handlers: RealtimeHandlers): () => void {
  const url = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${REALTIME_PATH}`;
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let opened = false;
  let stopped = false;

  const open = () => {
    if (stopped) return;
    const current = new WebSocket(url);
    socket = current;
    current.onopen = () => {
      if (socket !== current) return;
      failures = 0;
      handlers.onStatus('open');
      handlers.onOpen(opened);
      opened = true;
    };
    current.onmessage = (message: MessageEvent) => {
      if (socket !== current || typeof message.data !== 'string') return;
      let data: unknown;
      try {
        data = JSON.parse(message.data);
      } catch {
        return;
      }
      const parsed = RealtimeEventSchema.safeParse(data);
      if (parsed.success) handlers.onEvent(parsed.data);
    };
    current.onclose = (event: CloseEvent) => {
      if (socket !== current || stopped) return;
      socket = undefined;
      handlers.onStatus('offline');
      if (FINAL.includes(event.code)) {
        handlers.onEnded(event.code);
        return;
      }
      if (event.code === RealtimeCloseCode.tooManyConnections) {
        // Too many tabs of the manager: this one asks again, rarely, until another one closes.
        retry = setTimeout(
          open,
          RECONNECT_LONGEST_MS + Math.floor(Math.random() * RECONNECT_FIRST_MS),
        );
        return;
      }
      const wait =
        Math.min(RECONNECT_LONGEST_MS, RECONNECT_FIRST_MS * 2 ** failures) +
        Math.floor(Math.random() * RECONNECT_FIRST_MS);
      failures += 1;
      // Refused before it opened again and again (the session ended meanwhile: HTTP 401, which a
      // browser shows only as 1006): the panel asks who is signed in.
      if (failures === 3) handlers.onRetrying?.();
      retry = setTimeout(open, wait);
    };
  };

  open();
  return () => {
    stopped = true;
    clearTimeout(retry);
    const current = socket;
    socket = undefined;
    current?.close(1000);
  };
}
