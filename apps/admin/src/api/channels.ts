import {
  type WhatsAppChannel,
  WhatsAppChannelSchema,
  type WhatsAppQr,
  WhatsAppQrSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** What an administrator does to the WhatsApp session. */
export type WhatsAppAction = 'start' | 'restart' | 'logout';

export function getWhatsApp(signal?: AbortSignal): Promise<WhatsAppChannel> {
  return apiRequest('/channels/whatsapp', { schema: WhatsAppChannelSchema, signal });
}

export function getWhatsAppQr(signal?: AbortSignal): Promise<WhatsAppQr> {
  return apiRequest('/channels/whatsapp/qr', { schema: WhatsAppQrSchema, signal });
}

export function actOnWhatsApp(action: WhatsAppAction): Promise<WhatsAppChannel> {
  return apiRequest(`/channels/whatsapp/${action}`, {
    method: 'POST',
    schema: WhatsAppChannelSchema,
  });
}
