import type { ConversationSummary } from '@amin/contracts';
import { Badge, Group } from '@mantine/core';
import { useTranslation } from 'react-i18next';

/** The badges of a conversation in the list: what a manager must see before opening it. */
export function ConversationBadges({
  conversation,
  hideChannel = false,
}: {
  conversation: ConversationSummary;
  /** The list shows the channel on the avatar instead. */
  hideChannel?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Group gap={6}>
      {!hideChannel && (
        <Badge variant="outline" color={conversation.channel === 'instagram' ? 'pink' : 'green'}>
          {t(`conversations.channels.${conversation.channel}`)}
        </Badge>
      )}
      {/* The number of WhatsApp the customer writes to (stage 10, part 54). */}
      {conversation.whatsappNumber !== null && (
        <Badge variant="light" color="green">
          {t('conversations.number', { name: conversation.whatsappNumber.name })}
        </Badge>
      )}
      <Badge variant="light" color={conversation.mode === 'ai' ? 'violet' : 'blue'}>
        {t(`conversations.modes.${conversation.mode}`)}
      </Badge>
      {conversation.status === 'closed' && (
        <Badge variant="light" color="gray">
          {t('conversations.statuses.closed')}
        </Badge>
      )}
      {conversation.attention !== null && (
        <Badge variant="light" color="orange">
          {t(`conversations.attention.${conversation.attention}`)}
        </Badge>
      )}
      {conversation.assignedManager !== null && (
        <Badge variant="outline" color="gray">
          {t('conversations.assigned', { name: conversation.assignedManager.name })}
        </Badge>
      )}
      {!conversation.listed && (
        <Badge variant="outline" color="red">
          {t('conversations.notListed')}
        </Badge>
      )}
      {conversation.aiOff && (
        <Badge variant="outline" color="teal">
          {t('conversations.regular')}
        </Badge>
      )}
      {/* «Не клиент» with its kind (stage 10, part 106): grey, in the list and the chat. */}
      {conversation.notCustomer != null && (
        <Badge variant="filled" color="gray">
          {t('notCustomer.badge', { kind: t(`notCustomer.kinds.${conversation.notCustomer}`) })}
        </Badge>
      )}
    </Group>
  );
}
