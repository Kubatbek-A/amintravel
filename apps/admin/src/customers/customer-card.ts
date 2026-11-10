import type { CustomerCard, CustomerUpdate } from '@amin/contracts';

/** The form of a customer: what the manager types, before it is a request. */
export interface CustomerDraft {
  /** An empty string is no source. */
  source: string;
  sourceNote: string;
  tags: readonly string[];
}

export const draftOf = (card: CustomerCard): CustomerDraft => ({
  source: card.source ?? '',
  sourceNote: card.sourceNote ?? '',
  tags: card.tags,
});

/** As the server keeps them: lower case, trimmed, without repeats, without empties. */
export const normalTags = (tags: readonly string[]): string[] => [
  ...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter((tag) => tag !== '')),
];

const sameTags = (a: readonly string[], b: readonly string[]): boolean =>
  [...a].sort().join('\n') === [...b].sort().join('\n');

export const sameDraft = (a: CustomerDraft, b: CustomerDraft): boolean =>
  a.source === b.source && a.sourceNote === b.sourceNote && sameTags(a.tags, b.tags);

/** What a colleague saved goes into the fields the manager did not touch. */
export function rebaseDraft(
  draft: CustomerDraft,
  base: CustomerDraft,
  fresh: CustomerDraft,
): CustomerDraft {
  return {
    source: draft.source === base.source ? fresh.source : draft.source,
    sourceNote: draft.sourceNote === base.sourceNote ? fresh.sourceNote : draft.sourceNote,
    tags: sameTags(draft.tags, base.tags) ? fresh.tags : draft.tags,
  };
}

/** The request: only what differs; an emptied field is null. */
export function draftChange(base: CustomerDraft, draft: CustomerDraft): CustomerUpdate {
  const change: CustomerUpdate = {};
  if (draft.source !== base.source) {
    change.source =
      draft.source === '' ? null : (draft.source as NonNullable<CustomerCard['source']>);
  }
  const note = draft.sourceNote.trim();
  if (note !== base.sourceNote) change.sourceNote = note === '' ? null : note;
  if (!sameTags(draft.tags, base.tags)) change.tags = [...draft.tags];
  return change;
}
