import {
  type ConversationSummary,
  formatPhoneNumber,
  type MessageView,
  type QuotedMessage,
} from '@amin/contracts';
import type { TFunction } from 'i18next';

/**
 * How a customer is named: as a manager named them (stage 5, part 6c), else as the owner's phone
 * has them (its address book), else the name they gave, else their name in WhatsApp, else the
 * number, else «Без имени».
 */
export function customerTitle(
  customer: {
    name: string | null;
    phone: string | null;
    /** Not known where only the name and the number are (the deliveries tab of «Ошибки»). */
    manualName?: string | null;
    contactName?: string | null;
    whatsappName?: string | null;
    /** When the customer's data was erased (stage 6, part 4): named as erased, nothing else. */
    erasedAt?: string | null;
  },
  t: TFunction,
): string {
  if (customer.erasedAt !== undefined && customer.erasedAt !== null) {
    return t('conversations.erasedName');
  }
  for (const name of [
    customer.manualName,
    customer.contactName,
    customer.name,
    customer.whatsappName,
  ]) {
    if (name !== undefined && name !== null && name.trim() !== '') return name;
  }
  if (customer.phone !== null) return formatPhoneNumber(customer.phone);
  return t('conversations.noName');
}

/** The line of the list under a conversation: who wrote its latest message, and what. */
export function previewText(message: ConversationSummary['lastMessage'], t: TFunction): string {
  if (message === null) return '';
  if (message.deleted) return t('conversations.preview.deleted');
  const prefix =
    message.author === 'customer' ? '' : t(`conversations.preview.by.${message.author}`);
  const body =
    message.text !== null && message.text.trim() !== ''
      ? message.text
      : t(`conversations.preview.types.${message.type}`);
  return `${prefix}${body}`;
}

/** Who wrote a message, as the conversation shows it. */
export function authorLabel(message: MessageView, t: TFunction): string {
  switch (message.author) {
    case 'customer':
      return t('conversations.authors.customer');
    case 'ai':
      return t('conversations.authors.ai');
    case 'manager':
      return message.managerName ?? t('conversations.authors.phone');
    case 'system':
      return t('conversations.authors.system');
  }
}

/** What a quote shows of the message it quotes: its text, else its kind; or that it is deleted. */
export function quoteText(
  quoted: Pick<QuotedMessage, 'type' | 'text' | 'deleted'>,
  t: TFunction,
): string {
  if (quoted.deleted) return t('conversations.quote.deleted');
  if (quoted.text !== null && quoted.text.trim() !== '') return quoted.text;
  return t(`conversations.preview.types.${quoted.type}`);
}

/** Images the panel shows in place (the API serves only these inline). */
const INLINE_IMAGES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/** True for a file the panel shows as a picture. */
export function isInlineImage(mimeType: string | null): boolean {
  return INLINE_IMAGES.includes(mimeType?.split(';')[0]?.trim().toLowerCase() ?? '');
}

/** True for a voice message or other sound the browser plays in place. */
export function isAudio(mimeType: string | null): boolean {
  return mimeType?.toLowerCase().startsWith('audio/') === true;
}
