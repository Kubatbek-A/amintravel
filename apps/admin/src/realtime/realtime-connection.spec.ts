import { RealtimeCloseCode } from '@amin/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  connectRealtime,
  RECONNECT_FIRST_MS,
  RECONNECT_LONGEST_MS,
} from './realtime-connection.js';

/** A WebSocket the test drives: it opens and drops when told. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.instances.push(this);
  }

  close(): void {}

  open(): void {
    this.onopen?.(new Event('open'));
  }

  drop(code: number): void {
    this.onclose?.({ code } as CloseEvent);
  }
}

const handlers = () => ({
  onEvent: vi.fn(),
  onOpen: vi.fn(),
  onStatus: vi.fn(),
  onEnded: vi.fn(),
  onRetrying: vi.fn(),
});

/** How a tab connects again after the server closed its WebSocket (stage 3, part 7; m3). */
describe('the connection of the live updates', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('tries again after the longest wait when the server had too many tabs of the manager', () => {
    const on = handlers();
    const close = connectRealtime(on);
    FakeSocket.instances[0]!.open();

    FakeSocket.instances[0]!.drop(RealtimeCloseCode.tooManyConnections);

    expect(on.onEnded).not.toHaveBeenCalled();
    expect(on.onStatus).toHaveBeenLastCalledWith('offline');
    vi.advanceTimersByTime(RECONNECT_LONGEST_MS - 1);
    expect(FakeSocket.instances).toHaveLength(1);
    vi.advanceTimersByTime(RECONNECT_FIRST_MS);
    expect(FakeSocket.instances).toHaveLength(2);
    close();
  });

  it('does not connect again once the session ended or a password must be changed', () => {
    for (const code of [RealtimeCloseCode.sessionEnded, RealtimeCloseCode.passwordChangeRequired]) {
      FakeSocket.instances = [];
      const on = handlers();
      const close = connectRealtime(on);

      FakeSocket.instances[0]!.drop(code);
      vi.advanceTimersByTime(10 * RECONNECT_LONGEST_MS);

      expect(FakeSocket.instances).toHaveLength(1);
      expect(on.onEnded).toHaveBeenCalledWith(code);
      close();
    }
  });
});
