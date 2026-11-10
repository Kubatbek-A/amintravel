import { Anchor, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ConversationThread } from '../conversations/conversation-thread.js';

/** One conversation of the «Диалоги» section, by its address; the way back to the list. */
export function ConversationPage() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  return (
    <Stack>
      <Anchor component={Link} to="/conversations" size="sm">
        {t('conversations.conversation.back')}
      </Anchor>
      <ConversationThread conversationId={id} />
    </Stack>
  );
}
