import type {
  WhatsAppAccountChange,
  WhatsAppAccountId,
  WhatsAppChannel,
  WhatsAppChannels,
  WhatsAppSessionState,
} from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  actOnWhatsApp,
  changeWhatsAppAccount,
  eraseWhatsApp,
  getWhatsAppAccounts,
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

/** The state of both numbers (stage 10, part 54); asked again as the busier of them needs. */
export function useWhatsApp() {
  return useQuery({
    queryKey: WHATSAPP_KEY,
    queryFn: ({ signal }) => getWhatsAppAccounts(signal),
    refetchInterval: (query) => {
      const intervals = (query.state.data?.accounts ?? [])
        .map((account) => whatsAppPollInterval(account.session))
        .filter((interval): interval is number => interval !== false);
      return intervals.length === 0 ? false : Math.min(...intervals);
    },
  });
}

/** The QR code of a number, only while its session waits for it. */
export function useWhatsAppQr(account: WhatsAppAccountId, waiting: boolean) {
  return useQuery({
    queryKey: [...QR_KEY, account],
    queryFn: ({ signal }) => getWhatsAppQr(account, signal),
    enabled: waiting,
    refetchInterval: waiting ? QR_POLL_MS : false,
    // An old QR code no longer pairs: never shown from the cache once the session moved on.
    gcTime: 0,
  });
}

/** The state of one number as an action answered it, put in place of the one shown. */
function useReplace() {
  const client = useQueryClient();
  return (state: WhatsAppChannel) => {
    client.setQueryData<WhatsAppChannels>(WHATSAPP_KEY, (before) =>
      before === undefined
        ? before
        : {
            accounts: before.accounts.map((account) =>
              account.account === state.account ? state : account,
            ),
          },
    );
  };
}

export function useWhatsAppAction(account: WhatsAppAccountId) {
  const replace = useReplace();
  return useMutation({
    mutationFn: (action: WhatsAppAction) => actOnWhatsApp(account, action),
    onSuccess: replace,
  });
}

/** A new name of the number, or the AI on or off on it (stage 10, part 54). */
export function useWhatsAppAccountChange(account: WhatsAppAccountId) {
  const replace = useReplace();
  return useMutation({
    mutationFn: (change: WhatsAppAccountChange) => changeWhatsAppAccount(account, change),
    onSuccess: replace,
  });
}

/** «Отвязать и стереть данные WAHA» (stage 6, part 5), with the word typed. */
export function useWhatsAppErase(account: WhatsAppAccountId) {
  const replace = useReplace();
  return useMutation({
    mutationFn: (confirm: string) => eraseWhatsApp(account, confirm),
    onSuccess: replace,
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
