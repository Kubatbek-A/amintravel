import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * The live updates of the panel open a WebSocket (realtime/): in the tests it connects nowhere and
 * never opens — a test of the live updates puts its own in place (`vi.stubGlobal`), and
 * `vi.unstubAllGlobals` brings this one back.
 */
class QuietWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor(readonly url: string) {
    super();
  }
  close(): void {}
  send(): void {}
}
globalThis.WebSocket = QuietWebSocket as unknown as typeof WebSocket;

/**
 * happy-dom has no `document.fonts`; Mantine's growing text field (Textarea `autosize`, the reply
 * of a conversation) listens to it for fonts that load late.
 */
if (!('fonts' in document) || document.fonts === undefined) {
  Object.defineProperty(document, 'fonts', { value: new EventTarget(), configurable: true });
}

afterEach(() => {
  cleanup();
});
