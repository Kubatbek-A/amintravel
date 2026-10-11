import { Injectable } from '@nestjs/common';
import type { DropReason } from '../channel-intake.js';

/*
 * The shapes of WAHA's webhooks, for the check on the live number (stage 3, part 4): which fields
 * the events of the engine (GOWS) really have and of what type — the forms the OpenAPI documents
 * are not always the ones the engine sends (`to` is null in GOWS). A shape keeps the names of the
 * fields, the types of their values, the yes/no values, the words of closed sets, and the ids of
 * chats and messages with every digit made `9` and every letter `x` (but `true`/`false` and the server after `@`); never a number, a name, a text, an address or a
 * file.
 *
 * Off unless switched on (`node dist/waha-shapes.js on`), for at most SHAPES_MINUTES_MAX minutes,
 * then off on its own. Kept in the memory of the web process only: a shape is forgotten an hour
 * after it was last seen, every shape when the capture is switched off, and all with the process.
 */

/** How long a capture lasts when the command does not say. */
export const SHAPES_MINUTES_DEFAULT = 15;
/** The longest capture. */
export const SHAPES_MINUTES_MAX = 60;
/** A shape is forgotten this long after it was last seen. */
export const SHAPES_KEPT_MS = 60 * 60_000;
/** How many different shapes are kept; the events of any other are only counted. */
export const SHAPES_MAX = 100;
/** How deep a shape follows nested objects and arrays. */
export const SHAPE_DEPTH_MAX = 8;
/** How many fields of one object a shape names (in order of their names); the rest are counted. */
export const SHAPE_KEYS_MAX = 80;
/** What stands for a body that is not JSON. */
export const NOT_JSON = Symbol('not JSON');

/**
 * Fields whose string is an id of a chat, a message or an account (WAHA's, and GOWS's own in
 * `_data.Info`): kept with every digit made `9` and every letter `x` (maskedId) — the form (`true_…@c.us_…`, `…@lid`) is what the
 * check needs, never the number.
 */
const ID_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'from',
  'to',
  'participant',
  'author',
  'chatId',
  'lid',
  'pn',
  'messageId',
  'messageIds',
  'editedMessageId',
  'revokedMessageId',
  'ID',
  'Chat',
  'Sender',
  'SenderAlt',
  'RecipientAlt',
]);
/** Fields whose string is a word of a closed set: kept as it is, digits made `9`. */
const WORD_FIELDS: ReadonlySet<string> = new Set([
  'event',
  'session',
  'engine',
  'tier',
  'version',
  'source',
  'ackName',
  'mimetype',
  'MediaType',
]);
/** An id: no space, and a digit, `@` or `_` in it — never a word or a name. */
const ID = /^(?=.*[\d@_])[\w.@:+-]{1,200}$/;
/** A word of a closed set: short, no space. */
const WORD = /^[\w./+;=-]{1,60}$/;

const nines = (value: string) => value.replace(/\d/g, '9');

/**
 * An id keeps its form and nothing else: every digit `9`, every letter `x`, except `true`/`false`
 * before its first `_`, the server after `@` (`c.us`, `lid`, `g.us`, `s.whatsapp.net`,
 * `newsletter`, `broadcast`) and `status@broadcast` — so a name or an address that only looks like
 * an id keeps none of its letters.
 */
const ID_MASK =
  /@(?:c\.us|lid|g\.us|s\.whatsapp\.net|newsletter|broadcast)(?![A-Za-z0-9.])|^(?:true|false)(?=_)|^status(?=@broadcast$)|[A-Za-z]/g;
const maskedId = (value: string) =>
  nines(value.replace(ID_MASK, (match) => (match.length > 1 ? match : 'x')));

/**
 * The shape of a value of a webhook (see above). `field` is the name of the field the value is
 * in: it decides whether a string is an id, a word, or only `string`.
 */
export function shapeOf(value: unknown, field?: string, depth = 0): unknown {
  if (value === NOT_JSON) return 'not-json';
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return 'number';
  if (typeof value === 'string') return stringShape(value, field);
  if (typeof value !== 'object') return typeof value;
  if (depth >= SHAPE_DEPTH_MAX) return '…';
  if (Array.isArray(value)) {
    return value.length === 0
      ? { $array: 0 }
      : { $array: value.length, $first: shapeOf(value[0], field, depth + 1) };
  }
  const names = Object.keys(value).sort();
  const shape: Record<string, unknown> = {};
  for (const name of names.slice(0, SHAPE_KEYS_MAX)) {
    shape[(name.includes('@') ? maskedId(name) : nines(name)).slice(0, 60)] = shapeOf(
      (value as Record<string, unknown>)[name],
      name,
      depth + 1,
    );
  }
  if (names.length > SHAPE_KEYS_MAX) shape['$more'] = names.length - SHAPE_KEYS_MAX;
  return shape;
}

function stringShape(value: string, field: string | undefined): string {
  if (value === '') return '';
  if (field !== undefined && ID_FIELDS.has(field) && ID.test(value)) return maskedId(value);
  if (field !== undefined && WORD_FIELDS.has(field) && WORD.test(value)) return nines(value);
  return 'string';
}

/** What became of an event whose shape is kept: as the intake decided. */
export type ShapeOutcome =
  | { outcome: 'admitted'; event: string }
  | { outcome: 'dropped'; event: string; reason: DropReason };

/** One shape: of which kind of event, what became of it, how many events had it. */
export interface CapturedShape {
  event: string;
  outcome: 'admitted' | 'dropped';
  reason?: DropReason;
  count: number;
  shape: unknown;
}

/** What the capture holds now. */
export interface ShapeReport {
  capturing: boolean;
  /** Seconds until the capture ends on its own; 0 when it is off. */
  secondsLeft: number;
  /** Events of a shape that was not kept: SHAPES_MAX others were kept already. */
  overflow: number;
  /** The most frequent first. */
  shapes: CapturedShape[];
}

/**
 * The capture of the shapes of WAHA's webhooks in the web process (see above). One per process:
 * the intake records into it, the command of the server (EventShapesController) switches it and
 * reads it.
 */
@Injectable()
export class EventShapes {
  #until = 0;
  #overflow = 0;
  readonly #kept = new Map<string, { shape: CapturedShape; seenAt: number }>();

  /** Captures for `minutes` from `now` (again from `now` when it already does). */
  start(minutes: number, now = Date.now()): void {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > SHAPES_MINUTES_MAX) {
      throw new RangeError(`a capture lasts 1 to ${SHAPES_MINUTES_MAX} minutes`);
    }
    this.#until = now + minutes * 60_000;
  }

  /** Stops capturing and forgets every shape. */
  stop(): void {
    this.#until = 0;
    this.#overflow = 0;
    this.#kept.clear();
  }

  capturing(now = Date.now()): boolean {
    return now < this.#until;
  }

  /** Keeps the shape of a webhook's body while capturing; does nothing at all otherwise. */
  record(body: unknown, outcome: ShapeOutcome, now = Date.now()): void {
    if (!this.capturing(now)) return;
    this.#forget(now);
    const shape = shapeOf(body);
    const reason = outcome.outcome === 'dropped' ? outcome.reason : undefined;
    const signature = JSON.stringify([outcome.event, outcome.outcome, reason ?? null, shape]);
    const kept = this.#kept.get(signature);
    if (kept !== undefined) {
      kept.shape.count += 1;
      kept.seenAt = now;
      return;
    }
    if (this.#kept.size >= SHAPES_MAX) {
      this.#overflow += 1;
      return;
    }
    this.#kept.set(signature, {
      shape: {
        event: outcome.event,
        outcome: outcome.outcome,
        ...(reason === undefined ? {} : { reason }),
        count: 1,
        shape,
      },
      seenAt: now,
    });
  }

  report(now = Date.now()): ShapeReport {
    this.#forget(now);
    return {
      capturing: this.capturing(now),
      secondsLeft: Math.max(0, Math.ceil((this.#until - now) / 1000)),
      overflow: this.#overflow,
      shapes: [...this.#kept.values()]
        .map((kept) => ({ ...kept.shape }))
        .sort((a, b) => b.count - a.count),
    };
  }

  #forget(now: number): void {
    for (const [signature, kept] of this.#kept) {
      if (now - kept.seenAt >= SHAPES_KEPT_MS) this.#kept.delete(signature);
    }
  }
}
