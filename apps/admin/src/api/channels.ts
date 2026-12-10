import {
  type InstagramChannel,
  type InstagramChannelChange,
  InstagramChannelSchema,
  type InstagramConnect,
  InstagramConnectSchema,
  type InstagramReturnRequest,
  type WhatsAppAccountChange,
  type WhatsAppAccountId,
  type WhatsAppChannel,
  type WhatsAppChannels,
  WhatsAppChannelSchema,
  WhatsAppChannelsSchema,
  type WhatsAppLosses,
  WhatsAppLossesSchema,
  type WhatsAppQr,
  WhatsAppQrSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** What an administrator does to the WhatsApp session. */
export type WhatsAppAction = 'start' | 'restart' | 'logout';

/** Both numbers of WhatsApp (stage 10, part 54), the first first. */
export function getWhatsAppAccounts(signal?: AbortSignal): Promise<WhatsAppChannels> {
  return apiRequest('/channels/whatsapp/accounts', { schema: WhatsAppChannelsSchema, signal });
}

export function getWhatsAppQr(
  account: WhatsAppAccountId,
  signal?: AbortSignal,
): Promise<WhatsAppQr> {
  return apiRequest(`/channels/whatsapp/accounts/${account}/qr`, {
    schema: WhatsAppQrSchema,
    signal,
  });
}

export function actOnWhatsApp(
  account: WhatsAppAccountId,
  action: WhatsAppAction,
): Promise<WhatsAppChannel> {
  return apiRequest(`/channels/whatsapp/accounts/${account}/${action}`, {
    method: 'POST',
    schema: WhatsAppChannelSchema,
  });
}

/** A new name of the number, or «AI отвечает на этом номере» (stage 10, part 54). */
export function changeWhatsAppAccount(
  account: WhatsAppAccountId,
  change: WhatsAppAccountChange,
): Promise<WhatsAppChannel> {
  return apiRequest(`/channels/whatsapp/accounts/${account}`, {
    method: 'PATCH',
    body: change,
    schema: WhatsAppChannelSchema,
  });
}

/**
 * Unlinks the number and erases WAHA's data of it on the server (stage 6, part 5), confirmed by the
 * word typed.
 */
export function eraseWhatsApp(
  account: WhatsAppAccountId,
  confirm: string,
): Promise<WhatsAppChannel> {
  return apiRequest(`/channels/whatsapp/accounts/${account}/erase`, {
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

/** «AI отвечает в Instagram» (stage 10, part 85). */
export function changeInstagram(change: InstagramChannelChange): Promise<InstagramChannel> {
  return apiRequest('/channels/instagram', {
    method: 'PATCH',
    body: change,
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
