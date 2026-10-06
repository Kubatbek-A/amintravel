import * as z from 'zod';

/** One failed field of a request that did not pass validation. */
export const ApiErrorIssueSchema = z.object({
  /** Location of the offending value, e.g. `["items", 0, "name"]`. Empty for the root. */
  path: z.array(z.union([z.string(), z.number()])),
  /** Zod issue code, e.g. `too_small`, `invalid_type`. */
  code: z.string(),
  message: z.string(),
});
export type ApiErrorIssue = z.infer<typeof ApiErrorIssueSchema>;

/**
 * Body of every failed API response: HTTP errors, validation errors, unknown
 * `/api/*` paths and unexpected server errors all use this one shape.
 */
export const ApiErrorSchema = z.object({
  statusCode: z.number().int(),
  /** Stable machine-readable code in UPPER_SNAKE_CASE, e.g. `VALIDATION_FAILED`, `NOT_FOUND`. */
  code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  /** Human-readable summary in English. Never contains internals for 5xx responses. */
  message: z.string(),
  /** Present only when `code` is `VALIDATION_FAILED`. */
  issues: z.array(ApiErrorIssueSchema).optional(),
  /** Same value as the `x-request-id` response header and `req.id` in the server log. */
  requestId: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
