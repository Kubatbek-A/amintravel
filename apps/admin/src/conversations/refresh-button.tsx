import { ConversationsErrorCode } from '@amin/contracts';
import { Button, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { conversationsErrorMessage } from './conversations-error.js';
import { useConversationsRefresh } from './use-conversations.js';

/** Why a refresh was refused: its own words for the codes a refresh shares with a reply. */
function refusal(error: unknown, t: TFunction): string {
  if (isApiRequestError(error, ConversationsErrorCode.notListed)) {
    return t('conversations.refresh.notListed');
  }
  if (isApiRequestError(error, ConversationsErrorCode.channelNotConfigured)) {
    return t('conversations.refresh.notConfigured');
  }
  return conversationsErrorMessage(error, t);
}

/**
 * «Обновить» (stage 3, part 4c; the owner's words: «кнопку рефреш чтобы все обновить проверить и
 * отобразить»): of the conversation `conversationId`, or of all of them. While it runs the button
 * waits; then the counts — messages added, files fetched — and the section loads again.
 */
export function RefreshButton({ conversationId }: { conversationId?: string }) {
  const { t } = useTranslation();
  const refresh = useConversationsRefresh(conversationId);
  return (
    <Stack gap={4} align="flex-end">
      <Button
        variant="default"
        loading={refresh.running}
        onClick={refresh.start}
        aria-label={t(
          conversationId === undefined ? 'conversations.refresh.all' : 'conversations.refresh.one',
        )}
      >
        {t('conversations.refresh.button')}
      </Button>
      <RefreshStatus refresh={refresh} />
    </Stack>
  );
}

/** What a refresh did or why it failed: the counts, or the reason. */
export function RefreshStatus({
  refresh,
}: {
  refresh: ReturnType<typeof useConversationsRefresh>;
}) {
  const { t } = useTranslation();
  return (
    <>
      {refresh.result !== null && (
        <Text size="sm" c="dimmed" role="status">
          {t('conversations.refresh.done', {
            messages: refresh.result.messages,
            files: refresh.result.files,
          })}
        </Text>
      )}
      {refresh.result !== null && refresh.result.failed > 0 && (
        <Text size="sm" c="orange">
          {t('conversations.refresh.partly', { failed: refresh.result.failed })}
        </Text>
      )}
      {refresh.failed && (
        <Text size="sm" c="red" role="alert">
          {t('conversations.refresh.failed')}
        </Text>
      )}
      {refresh.error !== null && (
        <Text size="sm" c="red" role="alert">
          {refusal(refresh.error, t)}
        </Text>
      )}
    </>
  );
}
