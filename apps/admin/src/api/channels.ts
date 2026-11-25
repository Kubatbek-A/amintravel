import {
  type InstagramChannel,
  InstagramChannelSchema,
  type InstagramConnect,
  InstagramConnectSchema,
  type InstagramReturnRequest,
  type WhatsAppChannel,
  WhatsAppChannelSchema,
  type WhatsAppLosses,
  WhatsAppLossesSchema,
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

/**
 * Unlinks the number and erases WAHA's data of it on the server (stage 6, part 5), confirmed by the
 * word typed.
 */
export function eraseWhatsApp(confirm: string): Promise<WhatsAppChannel> {
  return apiRequest('/channels/whatsapp/erase', {
    method: 'POST',
    body: { confirm },
    schema: WhatsAppChannelSchema,
  });
}

/** How many messages of the listed chats were lost within the last day. */
export function getWhatsAppLosses(signal?: AbortSignal): Promise<WhatsAppLosses> {
  return apiRequest('/channels/whatsapp/losses', { schema: WhatsAppLossesSchema, signal });
}

/** The account of Instagram through Zernio and its health (stage 10, part 29). */
export function getInstagram(signal?: AbortSignal): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram', { schema: InstagramChannelSchema, signal });
}

/** Where to go to connect an account (`reconnect`: the connected one again); null — connected. */
export function connectInstagram(reconnect: boolean): Promise<InstagramConnect> {
  return apiRequest(`/channels/instagram/${reconnect ? 'reconnect' : 'connect'}`, {
    method: 'POST',
    schema: InstagramConnectSchema,
  });
}

/** Back from Zernio's page: the mark of the return and what Zernio added to the address. */
export function finishInstagram(request: InstagramReturnRequest): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram/return', {
    method: 'POST',
    body: request,
    schema: InstagramChannelSchema,
  });
}

/** The account disconnected in Zernio and forgotten. */
export function disconnectInstagram(): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram/disconnect', {
    method: 'POST',
    schema: InstagramChannelSchema,
  });
}
