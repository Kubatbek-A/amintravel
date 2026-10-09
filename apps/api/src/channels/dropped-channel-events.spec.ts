import { afterEach, describe, expect, it, vi } from 'vitest';
import { DROPPED_LOG_INTERVAL_MS, DroppedChannelEvents } from './dropped-channel-events.js';

function recordingLogger() {
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  return {
    lines,
    logger: {
      info: (fields: Record<string, unknown>, message: string) => {
        lines.push({ fields, message });
      },
    },
  };
}

describe('the counts of dropped channel events', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes one line with the counts by channel, event and reason, then starts again', () => {
    const { logger, lines } = recordingLogger();
    const dropped = new DroppedChannelEvents(logger);

    dropped.count('whatsapp', 'message.any', 'not-listed');
    dropped.count('whatsapp', 'message.any', 'not-listed');
    dropped.count('whatsapp', 'message.ack', 'group');
    dropped.flush();
    dropped.flush();
    dropped.count('whatsapp', 'other', 'malformed');
    dropped.flush();

    expect(lines).toEqual([
      {
        message: 'channel events dropped',
        fields: {
          dropped: { 'whatsapp message.ack group': 1, 'whatsapp message.any not-listed': 2 },
          total: 3,
        },
      },
      {
        message: 'channel events dropped',
        fields: { dropped: { 'whatsapp other malformed': 1 }, total: 1 },
      },
    ]);
  });

  it('writes a minute after the start at the latest, and the rest at shutdown', () => {
    vi.useFakeTimers();
    const { logger, lines } = recordingLogger();
    const dropped = new DroppedChannelEvents(logger);
    dropped.onModuleInit();

    dropped.count('whatsapp', 'message.any', 'status');
    vi.advanceTimersByTime(DROPPED_LOG_INTERVAL_MS - 1);
    expect(lines).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(lines).toHaveLength(1);

    vi.advanceTimersByTime(DROPPED_LOG_INTERVAL_MS);
    expect(lines).toHaveLength(1);

    dropped.count('whatsapp', 'message.any', 'group');
    dropped.onApplicationShutdown();
    expect(lines).toHaveLength(2);
    expect(lines[1]!.fields).toEqual({ dropped: { 'whatsapp message.any group': 1 }, total: 1 });
    vi.advanceTimersByTime(DROPPED_LOG_INTERVAL_MS);
    expect(lines).toHaveLength(2);
  });
});
