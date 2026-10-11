import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import {
  parseShapeArgs,
  SHAPES_USAGE,
  ShapeCommandSchema,
  shapeRequest,
} from './event-shapes-command.js';
import { hasValidWahaSignature } from './waha-signature.js';

const KEY = 'test-webhook-key-0123456789abcdef0123';

describe('the command of the capture of shapes', () => {
  it('reads on with its minutes, off and show', () => {
    expect(parseShapeArgs(['on'])).toEqual({ ok: true, command: { command: 'on', minutes: 15 } });
    expect(parseShapeArgs(['on', '60'])).toEqual({
      ok: true,
      command: { command: 'on', minutes: 60 },
    });
    expect(parseShapeArgs(['off'])).toEqual({ ok: true, command: { command: 'off' } });
    expect(parseShapeArgs(['show'])).toEqual({ ok: true, command: { command: 'show' } });
  });

  it.each([
    [[]],
    [['on', '0']],
    [['on', '61']],
    [['on', '1.5']],
    [['on', 'ten']],
    [['off', '5']],
    [['show', 'all']],
    [['start']],
    [['on', '5', 'more']],
  ])('refuses %j with the usage', (args) => {
    expect(parseShapeArgs(args)).toEqual({ ok: false, message: SHAPES_USAGE });
  });

  it('signs the command with its time, as WAHA signs a webhook', () => {
    const { body, headers } = shapeRequest(
      { command: 'on', minutes: 5 },
      new Secret(KEY),
      1_760_000_000_000,
    );

    expect(JSON.parse(body)).toEqual({ command: 'on', minutes: 5, at: 1_760_000_000_000 });
    expect(ShapeCommandSchema.safeParse(JSON.parse(body)).success).toBe(true);
    expect(headers['content-type']).toBe('application/json');
    expect(
      hasValidWahaSignature(
        Buffer.from(body),
        headers['x-webhook-hmac'],
        headers['x-webhook-hmac-algorithm'],
        new Secret(KEY),
      ),
    ).toBe(true);
  });
});
