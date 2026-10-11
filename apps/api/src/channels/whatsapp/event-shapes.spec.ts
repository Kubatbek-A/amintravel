import { describe, expect, it } from 'vitest';
import {
  EventShapes,
  NOT_JSON,
  SHAPE_DEPTH_MAX,
  SHAPE_KEYS_MAX,
  SHAPES_KEPT_MS,
  SHAPES_MAX,
  shapeOf,
} from './event-shapes.js';

/** A message from the phone with a photo, as GOWS delivers it (`to` null), names and all. */
const LIVE = {
  id: 'evt_01k7abcdef0123456789abcdef',
  timestamp: 1_760_000_000_123,
  session: 'default',
  engine: 'GOWS',
  event: 'message.any',
  me: { id: '996700123456@c.us', lid: '12345678901234@lid', pushName: 'Кубат' },
  payload: {
    id: 'true_996555123456@c.us_3EB0C431C2E4D5F6A7B8',
    timestamp: 1_760_000_000,
    from: '996700123456@c.us',
    to: null,
    fromMe: true,
    participant: null,
    source: 'app',
    body: 'Паспорт 996555123456, Иван Петров',
    hasMedia: true,
    media: {
      url: 'http://waha:3000/api/files/default/3EB0C431.jpeg',
      mimetype: 'image/jpeg',
      filename: 'pasport-ivan.jpg',
    },
    _data: {
      Info: {
        Chat: '996555123456@s.whatsapp.net',
        Sender: '12345678901234@lid',
        PushName: 'Иван',
        ID: '3EB0C431C2E4D5F6A7B8',
      },
    },
  },
};

/** A field name of letters only: the shape keeps it as it is. */
const fieldName = (i: number) =>
  `k${String.fromCharCode(97 + Math.floor(i / 26))}${String.fromCharCode(97 + (i % 26))}`;

const T0 = 1_760_000_000_000;
const admitted = { outcome: 'admitted', event: 'message.any' } as const;
const dropped = { outcome: 'dropped', event: 'message.any', reason: 'not-listed' } as const;

describe('the shape of a webhook', () => {
  it('keeps the form of the ids and the types, and nothing of a number, a name, a text or a file', () => {
    expect(shapeOf(LIVE)).toEqual({
      engine: 'GOWS',
      event: 'message.any',
      id: 'xxx_99x9xxxxxx9999999999xxxxxx',
      me: { id: '999999999999@c.us', lid: '99999999999999@lid', pushName: 'string' },
      payload: {
        _data: {
          Info: {
            Chat: '999999999999@s.whatsapp.net',
            ID: '9xx9x999x9x9x9x9x9x9',
            PushName: 'string',
            Sender: '99999999999999@lid',
          },
        },
        body: 'string',
        from: '999999999999@c.us',
        fromMe: true,
        hasMedia: true,
        id: 'true_999999999999@c.us_9xx9x999x9x9x9x9x9x9',
        media: { filename: 'string', mimetype: 'image/jpeg', url: 'string' },
        participant: null,
        source: 'app',
        timestamp: 'number',
        to: null,
      },
      session: 'default',
      timestamp: 'number',
    });
    expect(JSON.stringify(shapeOf(LIVE))).not.toMatch(/[0-8]|Иван|Кубат|Паспорт|pasport|files/);
  });

  it('takes no word, sentence or name for an id', () => {
    expect(shapeOf({ id: 'Ivan', from: 'Иван Петров 996555', to: 'abc def_1', body: '' })).toEqual({
      id: 'string',
      from: 'string',
      to: 'string',
      body: '',
    });
    expect(
      shapeOf({ id: 'Ivan_Petrov', from: 'ivan.petrov@mail.ru', to: 'status@broadcast' }),
    ).toEqual({ id: 'xxxx_xxxxxx', from: 'xxxx.xxxxxx@xxxx.xx', to: 'status@broadcast' });
  });

  it('names an array by its length and its first item, and stops at its limits', () => {
    expect(shapeOf({ messageIds: ['true_996555123456@c.us_3EB0', 'x'], list: [] })).toEqual({
      list: { $array: 0 },
      messageIds: { $array: 2, $first: 'true_999999999999@c.us_9xx9' },
    });

    let deep: unknown = 'bottom';
    for (let i = 0; i < SHAPE_DEPTH_MAX + 4; i += 1) deep = { a: deep };
    let cut: unknown = '…';
    for (let i = 0; i < SHAPE_DEPTH_MAX; i += 1) cut = { a: cut };
    expect(shapeOf(deep)).toEqual(cut);

    const wide = Object.fromEntries(
      Array.from({ length: SHAPE_KEYS_MAX + 5 }, (_, i) => [fieldName(i), true]),
    );
    const shape = shapeOf(wide) as Record<string, unknown>;
    expect(Object.keys(shape)).toHaveLength(SHAPE_KEYS_MAX + 1);
    expect(shape['$more']).toBe(5);
  });

  it('marks a body that is not JSON', () => {
    expect(shapeOf(NOT_JSON)).toBe('not-json');
  });
});

describe('the capture of shapes', () => {
  it('keeps nothing until switched on, and stops on its own', () => {
    const shapes = new EventShapes();
    shapes.record(LIVE, admitted, T0);
    expect(shapes.report(T0)).toEqual({
      capturing: false,
      secondsLeft: 0,
      overflow: 0,
      shapes: [],
    });

    shapes.start(15, T0);
    shapes.record(LIVE, admitted, T0 + 1_000);
    shapes.record(LIVE, admitted, T0 + 15 * 60_000);

    expect(shapes.report(T0 + 1_000)).toMatchObject({
      capturing: true,
      secondsLeft: 899,
      shapes: [{ event: 'message.any', outcome: 'admitted', count: 1 }],
    });
    expect(shapes.report(T0 + 15 * 60_000)).toMatchObject({
      capturing: false,
      secondsLeft: 0,
      shapes: [{ count: 1 }],
    });
  });

  it('counts the events of one shape and outcome together, the most frequent first', () => {
    const shapes = new EventShapes();
    shapes.start(5, T0);

    shapes.record(LIVE, dropped, T0);
    shapes.record(LIVE, admitted, T0);
    shapes.record(LIVE, admitted, T0);

    const { shapes: kept } = shapes.report(T0);
    expect(kept.map(({ outcome, reason, count }) => ({ outcome, reason, count }))).toEqual([
      { outcome: 'admitted', reason: undefined, count: 2 },
      { outcome: 'dropped', reason: 'not-listed', count: 1 },
    ]);
    expect(kept[0]).not.toHaveProperty('reason');
    expect(kept[0]!.shape).toEqual(shapeOf(LIVE));
  });

  it('forgets a shape an hour after it was last seen, and every shape when switched off', () => {
    const shapes = new EventShapes();
    shapes.start(60, T0);
    shapes.record(LIVE, admitted, T0);
    shapes.record({ other: true }, admitted, T0 + 30 * 60_000);

    expect(shapes.report(T0 + SHAPES_KEPT_MS).shapes.map((kept) => kept.shape)).toEqual([
      { other: true },
    ]);

    shapes.stop();
    expect(shapes.report(T0 + SHAPES_KEPT_MS)).toEqual({
      capturing: false,
      secondsLeft: 0,
      overflow: 0,
      shapes: [],
    });
  });

  it('keeps SHAPES_MAX shapes at most and counts the events of the others', () => {
    const shapes = new EventShapes();
    shapes.start(60, T0);

    for (let i = 0; i < SHAPES_MAX + 3; i += 1) {
      shapes.record({ [fieldName(i)]: true }, admitted, T0);
    }

    expect(shapes.report(T0)).toMatchObject({ overflow: 3 });
    expect(shapes.report(T0).shapes).toHaveLength(SHAPES_MAX);
  });

  it('lasts 1 to 60 whole minutes', () => {
    const shapes = new EventShapes();

    for (const minutes of [0, 61, 1.5, -1]) {
      expect(() => shapes.start(minutes, T0)).toThrow(RangeError);
    }
    shapes.start(60, T0);
    expect(shapes.report(T0)).toMatchObject({ capturing: true, secondsLeft: 3600 });
  });
});
