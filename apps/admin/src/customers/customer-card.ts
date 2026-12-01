import { CUSTOMER_TAG_MAX } from '@amin/contracts';

/**
 * Tags as the server keeps them: lower case, trimmed, no longer than the limit (a paste goes past
 * the field's own), without repeats, without empties.
 */
export const normalTags = (tags: readonly string[]): string[] => [
  ...new Set(
    tags
      .map((tag) => Array.from(tag.trim().toLowerCase()).slice(0, CUSTOMER_TAG_MAX).join(''))
      .filter((tag) => tag !== ''),
  ),
];
