import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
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

/**
 * A page of the panel renders its frame, Mantine and the section's file at once: under the full
 * suite on a shared runner a `findBy`/`waitFor` took over the default 1 s though nothing was wrong.
 * A real failure still fails, only later.
 */
configure({ asyncUtilTimeout: 5000 });
