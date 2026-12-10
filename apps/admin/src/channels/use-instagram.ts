import type { InstagramChannelChange, InstagramReturnRequest } from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeInstagram,
  connectInstagram,
  disconnectInstagram,
  finishInstagram,
  getInstagram,
} from '../api/channels.js';

export const INSTAGRAM_KEY = ['channels', 'instagram'] as const;

/** The account of Instagram and its health (stage 10, part 29): asked when the page opens. */
export function useInstagram() {
  return useQuery({
    queryKey: INSTAGRAM_KEY,
    queryFn: ({ signal }) => getInstagram(signal),
  });
}

/**
 * «Подключить» / «Переподключить»: the address of Instagram's page of consent (the page goes
 * there), or null — connected at once, and the state is asked again.
 */
export function useInstagramConnect() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reconnect: boolean) => connectInstagram(reconnect),
    onSuccess: (answer) => {
      if (answer.authUrl === null) void client.invalidateQueries({ queryKey: INSTAGRAM_KEY });
    },
  });
}

/** Back from Zernio's page: the mark and what Zernio added, given to the server. */
export function useInstagramReturn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: InstagramReturnRequest) => finishInstagram(request),
    onSuccess: (state) => {
      client.setQueryData(INSTAGRAM_KEY, state);
    },
  });
}

/** «AI отвечает в Instagram» (stage 10, part 85): the state after it. */
export function useInstagramChange() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: InstagramChannelChange) => changeInstagram(change),
    onSuccess: (state) => {
      client.setQueryData(INSTAGRAM_KEY, state);
    },
  });
}

/** «Отключить», after the confirmation. */
export function useInstagramDisconnect() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => disconnectInstagram(),
    onSuccess: (state) => {
      client.setQueryData(INSTAGRAM_KEY, state);
    },
  });
}
