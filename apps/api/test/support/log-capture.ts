import type { DestinationStream } from 'pino';

export type LogEntry = Record<string, unknown>;

export interface LogCapture {
  /** Pass this as `logDestination` when creating the application under test. */
  destination: DestinationStream;
  /** Everything written so far, one parsed JSON object per log line. */
  entries: () => LogEntry[];
  /** Everything written so far as raw text. */
  text: () => string;
}

/**
 * In-memory log destination, so a test can assert on what the application logged.
 * Use one capture and one application per test file: the logger is created once per
 * process and keeps the destination of the first application.
 */
export function createLogCapture(): LogCapture {
  const chunks: string[] = [];
  const text = (): string => chunks.join('');
  return {
    destination: {
      write: (chunk: string) => {
        chunks.push(chunk);
      },
    },
    text,
    entries: () =>
      text()
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as LogEntry),
  };
}
