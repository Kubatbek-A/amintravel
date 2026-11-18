import * as z from 'zod';

/*
 * The prompts of the AI in the «AI» section (spec, sections 4 «Управление», 7 and 9: `GET
 * /prompts`, `POST /prompts/:key/versions`, `POST /prompts/:key/activate`; stage 4, part 5):
 * administrators only. Every edit is a new version, and going back makes an earlier one active.
 * The rules of prices, leads and safety are code, not a prompt: no edit here can drop them. The
 * keys and the longest text are the API's table's own (a test checks the two agree).
 */

/**
 * The parts of the prompt, in the order the «AI» section lists them: `system.*` go into every
 * request (`system.role`, `system.sales`, `system.handoff` — when a manager answers, stage 10,
 * part 12 —, `system.style`, the conversation's channel's of
 * `system.channel.whatsapp` and `system.channel.instagram`, then `system.agency` — the
 * agency's own rules, a free text of its owner, first in the list so the owner finds it; stage 5,
 * part 1); `service.greeting` into the first turn of a conversation; `service.handoff` is what the
 * customer gets when the AI fails twice; `service.after_lead` tells the AI what to say once a lead
 * is made.
 */
export const PROMPT_KEYS = [
  'system.agency',
  'system.role',
  'system.sales',
  'system.handoff',
  'system.style',
  'system.channel.whatsapp',
  'system.channel.instagram',
  'service.greeting',
  'service.handoff',
  'service.after_lead',
] as const;
export type PromptKey = (typeof PROMPT_KEYS)[number];
/** The largest number of a version: the column is an `integer`. */
export const PROMPT_VERSION_MAX = 2_147_483_647;

/** The longest text of one version, in characters. */
export const PROMPT_CONTENT_MAX = 20_000;
/** Versions of a key on a page of its history. */
export const PROMPT_VERSIONS_PAGE_SIZE = 20;

const Iso = z.iso.datetime({ offset: true });

/** A version as the history of a key lists it: without its text, which may be long. */
export const PromptVersionSummarySchema = z.object({
  version: z.int().min(1),
  active: z.boolean(),
  /** Characters of its text. */
  length: z.int().min(0),
  createdAt: Iso,
  /** The administrator who wrote it; null for the first versions (a migration) or one removed. */
  createdBy: z.string().nullable(),
});
export type PromptVersionSummary = z.infer<typeof PromptVersionSummarySchema>;

/** One version with its text. */
export const PromptVersionSchema = PromptVersionSummarySchema.extend({
  key: z.enum(PROMPT_KEYS),
  content: z.string(),
});
export type PromptVersion = z.infer<typeof PromptVersionSchema>;

/** A key with its active version and how many versions it has. */
export const PromptSummarySchema = z.object({
  key: z.enum(PROMPT_KEYS),
  /** Null only if the database has none (a migration gives every key its first one). */
  active: PromptVersionSchema.nullable(),
  versions: z.int().min(0),
});
export type PromptSummary = z.infer<typeof PromptSummarySchema>;

/** Response of `GET /api/prompts`: every key, in the order of PROMPT_KEYS. */
export const PromptListResponseSchema = z.object({ prompts: z.array(PromptSummarySchema) });
export type PromptListResponse = z.infer<typeof PromptListResponseSchema>;

/** Query of `GET /api/prompts/:key/versions`: newest first, the versions below `before`. */
export const PromptVersionsQuerySchema = z.object({
  before: z.coerce.number().int().min(2).max(PROMPT_VERSION_MAX).optional(),
});
export type PromptVersionsQuery = z.infer<typeof PromptVersionsQuerySchema>;

/** Response of `GET /api/prompts/:key/versions`. */
export const PromptVersionsResponseSchema = z.object({
  versions: z.array(PromptVersionSummarySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: z.int().nullable(),
});
export type PromptVersionsResponse = z.infer<typeof PromptVersionsResponseSchema>;

/**
 * Body of `POST /api/prompts/:key/versions`: the text of the new version, kept as typed, and the
 * version the edit started from (stage 5, part 1). A text the same as the active one adds no
 * version: the answer is the active version itself (200, not 201). An edit started from a version
 * that is no longer the active one — another administrator saved or went back meanwhile — is
 * refused (409 PromptsErrorCode.changed) and writes nothing. `baseVersion` null: the key had no
 * active version; left out (a tab opened before the release): not checked.
 */
export const NewPromptVersionSchema = z.strictObject({
  content: z
    .string()
    .max(PROMPT_CONTENT_MAX)
    .refine((content) => content.trim() !== '', { message: 'Not only spaces' })
    .refine((content) => !content.includes('\u0000'), { message: 'No NUL characters' }),
  baseVersion: z.int().min(1).max(PROMPT_VERSION_MAX).nullable().optional(),
});
export type NewPromptVersion = z.infer<typeof NewPromptVersionSchema>;

/** The codes of the section's refusals, for the panel's messages. */
export const PromptsErrorCode = {
  /** 409: the active version is not the one the edit started from; nothing was written. */
  changed: 'PROMPT_CHANGED',
} as const;

/** Body of `POST /api/prompts/:key/activate`: the version to make the active one. */
export const ActivatePromptSchema = z.strictObject({
  version: z.int().min(1).max(PROMPT_VERSION_MAX),
});
export type ActivatePrompt = z.infer<typeof ActivatePromptSchema>;
