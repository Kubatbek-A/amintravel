import { createHmac } from 'node:crypto';
import * as z from 'zod';
import type { Secret } from '../../config/secret.js';
import { SHAPES_MINUTES_DEFAULT, SHAPES_MINUTES_MAX } from './event-shapes.js';
import { WAHA_HMAC_ALGORITHM_HEADER, WAHA_HMAC_HEADER } from './waha-signature.js';

/** Where the web process takes the commands of the capture of shapes (closed to the internet). */
export const SHAPES_PATH = '/api/webhooks/whatsapp/shapes';
/** How long a signed command is good for: one copied from somewhere cannot be played back later. */
export const SHAPE_COMMAND_MAX_AGE_MS = 60_000;

/** What the command line asks the capture to do. */
export type ShapeCommand =
  { command: 'on'; minutes: number } | { command: 'off' } | { command: 'show' };

/** A command as the web process reads it: with the time it was made, in milliseconds. */
export const ShapeCommandSchema = z.discriminatedUnion('command', [
  z.strictObject({
    command: z.literal('on'),
    minutes: z.number().int().min(1).max(SHAPES_MINUTES_MAX),
    at: z.number(),
  }),
  z.strictObject({ command: z.literal('off'), at: z.number() }),
  z.strictObject({ command: z.literal('show'), at: z.number() }),
]);

export const SHAPES_USAGE =
  `usage: node dist/waha-shapes.js on [minutes, 1 to ${SHAPES_MINUTES_MAX}; ` +
  `${SHAPES_MINUTES_DEFAULT} by default] | off | show`;

/** The command the arguments of `waha-shapes.js` name, or the usage. */
export function parseShapeArgs(
  args: readonly string[],
): { ok: true; command: ShapeCommand } | { ok: false; message: string } {
  const [name, minutes, ...rest] = args;
  if (rest.length === 0) {
    if ((name === 'off' || name === 'show') && minutes === undefined) {
      return { ok: true, command: { command: name } };
    }
    if (name === 'on' && minutes === undefined) {
      return { ok: true, command: { command: 'on', minutes: SHAPES_MINUTES_DEFAULT } };
    }
    if (name === 'on' && minutes !== undefined && /^\d{1,2}$/.test(minutes)) {
      const value = Number(minutes);
      if (value >= 1 && value <= SHAPES_MINUTES_MAX) {
        return { ok: true, command: { command: 'on', minutes: value } };
      }
    }
  }
  return { ok: false, message: SHAPES_USAGE };
}

/**
 * The request of a command: JSON with the time it was made, signed with the webhook key as WAHA
 * signs a webhook (HMAC-SHA512 of the body in hex).
 */
export function shapeRequest(
  command: ShapeCommand,
  key: Secret,
  now = Date.now(),
): { body: string; headers: Record<string, string> } {
  const body = JSON.stringify({ ...command, at: now });
  return {
    body,
    headers: {
      'content-type': 'application/json',
      [WAHA_HMAC_HEADER]: createHmac('sha512', key.reveal()).update(body).digest('hex'),
      [WAHA_HMAC_ALGORITHM_HEADER]: 'sha512',
    },
  };
}
