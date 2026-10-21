import type { WhatsAppSessionState } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actOnWhatsApp,
  eraseWhatsApp,
  getWhatsApp,
  getWhatsAppLosses,
  getWhatsAppQr,
  type WhatsAppAction,
} from '../api/channels.js';

export const WHATSAPP_KEY = ['channels', 'whatsapp'] as const;
const QR_KEY = ['channels', 'whatsapp', 'qr'] as const;
const LOSSES_KEY = ['channels', 'whatsapp', 'losses'] as const;
/** The count of lost messages is asked again this often while the page is open. */
export const LOSSES_POLL_MS = 60_000;

/** While the session is on its way (starting, waiting for the QR code), it is asked often. */
export const WHATSAPP_POLL_MS = 3_000;
/**
 * While WAHA does not answer, less often: a gateway that is down stays down for minutes (stage 3,
 * part 3 «Переносы»), and every question to it waits for its timeout.
 */
export const UNAVAILABLE_POLL_MS = 15_000;
/** WhatsApp changes the QR code about every 20 s: a fresh one is asked for sooner. */
export const QR_POLL_MS = 15_000;

/** States that end on their own: the page follows them. */
const MOVING: readonly WhatsAppSessionState[] = [
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
];

/** How often the state is asked again in this state of the session; false: not on its own. */
export function whatsAppPollInterval(session: WhatsAppSessionState | undefined): number | false {
  if (session === 'unavailable') return UNAVAILABLE_POLL_MS;
  return session !== undefined && MOVING.includes(session) ? WHATSAPP_POLL_MS : false;
}

export function useWhatsApp() {
  return useQuery({
    queryKey: WHATSAPP_KEY,
    queryFn: ({ signal }) => getWhatsApp(signal),
    refetchInterval: (query) => whatsAppPollInterval(query.state.data?.session),
  });
}

/** The QR code, only while the session waits for it. */
export function useWhatsAppQr(waiting: boolean) {
  return useQuery({
    queryKey: QR_KEY,
    queryFn: ({ signal }) => getWhatsAppQr(signal),
    enabled: waiting,
    refetchInterval: waiting ? QR_POLL_MS : false,
    // An old QR code no longer pairs: never shown from the cache once the session moved on.
    gcTime: 0,
  });
}

export function useWhatsAppAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: WhatsAppAction) => actOnWhatsApp(action),
    onSuccess: (state) => {
      client.setQueryData(WHATSAPP_KEY, state);
    },
  });
}

/** «Отвязать и стереть данные WAHA» (stage 6, part 5), with the word typed. */
export function useWhatsAppErase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (confirm: string) => eraseWhatsApp(confirm),
    onSuccess: (state) => {
      client.setQueryData(WHATSAPP_KEY, state);
    },
  });
}

/** The messages of the listed chats lost within the last day (stage 3, part 4c). */
export function useWhatsAppLosses() {
  return useQuery({
    queryKey: LOSSES_KEY,
    queryFn: ({ signal }) => getWhatsAppLosses(signal),
    refetchInterval: LOSSES_POLL_MS,
  });
}
