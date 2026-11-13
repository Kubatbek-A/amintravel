import { useParams } from 'react-router';
import { ConversationThread } from '../conversations/conversation-thread.js';
import { PageFrame } from '../ui/page.js';

/**
 * One conversation of the «Диалоги» section, by its address: it fills the page area (the header,
 * the messages that scroll, the reply at the bottom); the way back to the list is in its header.
 */
export function ConversationPage() {
  const { id = '' } = useParams();
  return (
    <PageFrame fill>
      <ConversationThread conversationId={id} />
    </PageFrame>
  );
}
