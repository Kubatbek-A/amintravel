import { CONVERSATION_ATTENTIONS } from '@amin/contracts';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AT,
  conversation,
  ID,
  message,
  signedIn,
  withConversation,
} from '../test/conversations.js';
import { createI18n } from '../i18n/i18n.js';
import { renderApp } from '../test/render-app.js';

/** Why a conversation waits for a manager, said in the conversation itself (stage 4, part 5). */
describe('the mark of a conversation that waits for a manager', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has a sentence for every mark', () => {
    const i18n = createI18n();
    for (const attention of CONVERSATION_ATTENTIONS) {
      expect(i18n.exists(`conversations.conversation.attentionText.${attention}`)).toBe(true);
    }
  });

  it('says why the AI did not answer: the daily limit is spent', async () => {
    const api = signedIn();
    withConversation(api, conversation({ attention: 'ai_budget', attentionAt: AT }), [message()]);
    renderApp(`/conversations/${ID}`);

    expect(
      await screen.findByText(/AI не ответил: дневной предел расхода исчерпан/),
    ).toBeInTheDocument();
    expect(screen.getByText('Ждёт менеджера: дневной предел AI')).toBeInTheDocument();
  });
});
