import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

const DRAFTS = ['reply-draft'] as const;
const draftKey = (conversationId: string) => [...DRAFTS, conversationId] as const;

/**
 * The text of a reply being written, per conversation (stage 8, part 9): it outlives the form,
 * which the tabs of the card of a deal and a second conversation of the customer create anew. The
 * form's own state answers each key at once; the cache of the queries only keeps the text while
 * there is no form, and signing out drops it with everything else.
 */
export function useReplyDraft(conversationId: string): [string, (text: string) => void] {
  const client = useQueryClient();
  const stored = () => client.getQueryData<string>(draftKey(conversationId)) ?? '';
  const [draft, setDraft] = useState(() => ({ conversationId, text: stored() }));
  const current =
    draft.conversationId === conversationId ? draft : { conversationId, text: stored() };
  if (current !== draft) setDraft(current);
  const setText = (text: string) => {
    setDraft({ conversationId, text });
    if (text === '') {
      client.removeQueries({ queryKey: draftKey(conversationId), exact: true });
      return;
    }
    // A query nobody watches would be collected in minutes; a draft waits as long as it takes.
    client.setQueryDefaults(DRAFTS, { gcTime: Number.POSITIVE_INFINITY });
    client.setQueryData(draftKey(conversationId), text);
  };
  return [current.text, setText];
}
