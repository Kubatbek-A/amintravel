import * as z from 'zod';

/**
 * Schemas for the values SAMO Online API sends, as `docs/discovery/06-samo-api-reference.md`
 * (section 1) describes them. The same field comes in several forms depending on the method, the
 * SAMO version and its settings, so each schema accepts every documented form and yields one
 * type. Where a value also goes into a request (dates, flags), the schema is a codec:
 * `z.encode(schema, value)` gives the request form.
 */

/**
 * A flag: `true`/`false` (JSON since 2025.11 and in `SearchTour_PRICES_COMPACT`), `1`/`0`
 * (XML), `"1"`/`"0"`/`""` (JSON of the older format, where an empty string means "no").
 * Encoded as `1`/`0`, the form request parameters take (`FREIGHT=1`).
 */
export const samoBoolean = z.codec(
  z.union([z.boolean(), z.literal([1, 0, '1', '0', ''])]),
  z.boolean(),
  {
    decode: (value) => value === true || value === 1 || value === '1',
    encode: (value) => (value ? 1 : 0),
  },
);

/** An integer (ids, counts, nights): a JSON number or a string of digits; safe range only. */
export const samoInteger = z.codec(z.union([z.number(), z.string().regex(/^-?\d+$/)]), z.int(), {
  decode: (value) => Number(value),
  encode: (value) => value,
});

/** A decimal (prices, rates): a JSON number or a string like `601` or `2753.72`. */
export const samoDecimal = z.codec(
  z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]),
  z.number(),
  {
    decode: (value) => Number(value),
    encode: (value) => value,
  },
);

/**
 * A date: `YYYYMMDD` in requests and responses (`20140215`), ISO `YYYY-MM-DD` in our code. The
 * ISO schema rejects a date that is not in the calendar (`20260230`). Encoded back to `YYYYMMDD`.
 */
export const samoDate = z.codec(z.string().regex(/^\d{8}$/), z.iso.date(), {
  decode: (value) => `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`,
  encode: (value) => value.replaceAll('-', ''),
});

/**
 * A field that may be missing: absent, `null` or, for a number or a date, an empty string
 * (`<latitude></latitude>`) all read as `undefined`. A flag is not wrapped in this: its empty
 * string means "no" (`samoOptionalBoolean`).
 */
export function samoOptional<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (value === null || value === '' ? undefined : value),
    schema.optional(),
  );
}

/** A flag that may be missing: absent or `null` is `undefined`; `""` is still `false`. */
export const samoOptionalBoolean = z.preprocess(
  (value) => (value === null ? undefined : value),
  samoBoolean.optional(),
);

/**
 * A list: in JSON a plain array right under the method name
 * (`{"SearchTour_TOWNFROMS":[{…},{…}]}`). XML wraps it in `<items><item>`; whether some JSON
 * answers keep that wrapper is not documented (reference, section 7, question 2): part 7 checks
 * it on the live APIs, and this is the one place to change.
 */
export function samoList<T extends z.ZodType>(item: T) {
  return z.array(item);
}
