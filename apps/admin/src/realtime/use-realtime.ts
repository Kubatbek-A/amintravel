import type { RealtimeEvent } from '@amin/contracts';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { AI_TODAY_KEY } from '../ai/use-ai.js';
import { ALERTS_KEY } from '../alerts/use-alerts.js';
import { CURRENT_MANAGER_KEY } from '../auth/session.js';
import {
  CONVERSATIONS_KEY,
  conversationKey,
  conversationListsKey,
  messagesKey,
} from '../conversations/use-conversations.js';
import {
  customerCardKey,
  customerCardsKey,
  customerListsKey,
  DEALS_KEY,
  dealCardKey,
  dealCardsKey,
  dealCountsKey,
  dealListsKey,
  crmRowsKey,
  followUpsKey,
  todayKey,
} from '../deals/deals-keys.js';
import { UNHELD_KEY } from '../customers/responsible.js';
import { LEADS_KEY, leadKey, leadListsKey } from '../leads/use-leads.js';
import { showNotification } from './notifications.js';
import { connectRealtime, type RealtimeStatus } from './realtime-connection.js';
import { createChime } from './sound.js';

/** Everything the live updates keep fresh loads again: after a gap nobody knows what changed. */
function refreshAll(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
  void client.invalidateQueries({ queryKey: ALERTS_KEY });
  void client.invalidateQueries({ queryKey: LEADS_KEY });
  void client.invalidateQueries({ queryKey: DEALS_KEY });
  void client.invalidateQueries({ queryKey: AI_TODAY_KEY });
}

/** Events of one moment are read as one: a burst asks each list once. */
const BATCH_MS = 200;

const DEAL_LISTS = JSON.stringify(dealListsKey());

/**
 * The queue «Сегодня» is read at most this often. `deal.sweep` moves deals one by one for up to
 * 45 s: each move is an event, and each window of 200 ms would ask again; and so would a busy
 * minute of messages. Three seconds are still quite fresh for a list worked from the top down.
 */
const TODAY_GAP_MS = 3_000;
const TODAY = JSON.stringify(todayKey());

function batcher(client: QueryClient) {
  const keys = new Map<string, readonly unknown[]>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let todayTimer: ReturnType<typeof setTimeout> | undefined;
  let todayReadAt = Number.NEGATIVE_INFINITY;
  const readToday = () => {
    todayTimer = undefined;
    // Reading the rows of the CRM page again would cancel a page of «Показать ещё» on its way: the
    // queue waits for it to come, as the list of the deals does (stage 10, part 62).
    if (client.isFetching({ queryKey: crmRowsKey() }) > 0) {
      todayTimer = setTimeout(readToday, BATCH_MS);
      return;
    }
    todayReadAt = Date.now();
    void client.invalidateQueries({ queryKey: todayKey() });
  };
  const add = (queryKey: readonly unknown[]) => {
    const id = JSON.stringify(queryKey);
    if (id === TODAY) {
      todayTimer ??= setTimeout(
        readToday,
        Math.max(BATCH_MS, todayReadAt + TODAY_GAP_MS - Date.now()),
      );
      return;
    }
    keys.set(id, queryKey);
    timer ??= setTimeout(flush, BATCH_MS);
  };
  function flush() {
    timer = undefined;
    const all = [...keys];
    keys.clear();
    for (const [id, queryKey] of all) {
      // Reading a list again cancels what is on its way, the page of «Показать ещё» too: the
      // list of the deals waits for that to come, and a stream of events cannot starve it.
      if (id === DEAL_LISTS && client.isFetching({ queryKey }) > 0) add(queryKey);
      else void client.invalidateQueries({ queryKey });
    }
  }
  return {
    add,
    stop: () => {
      clearTimeout(timer);
      clearTimeout(todayTimer);
    },
  };
}

/** What an event makes the panel read again: only the data it names. */
function apply(add: (queryKey: readonly unknown[]) => void, event: RealtimeEvent): void {
  switch (event.type) {
    case 'conversation.updated':
      add(conversationListsKey());
      add(conversationKey(event.conversationId));
      add(customerCardsKey());
      add(customerListsKey());
      add(UNHELD_KEY);
      add(todayKey());
      // The alert of an administrator about the AI (AI_TODAY_KEY) is not read on every message:
      // it is read every few minutes and after a gap (`resync`).
      return;
    case 'conversation.handoff':
      add(conversationListsKey());
      add(conversationKey(event.conversationId));
      add(UNHELD_KEY);
      add(todayKey());
      return;
    case 'lead.created':
    case 'lead.updated':
      add(leadListsKey());
      add(leadKey(event.leadId));
      // A lead may change without its deal moving; an open card shows it.
      add(dealCardsKey());
      add(UNHELD_KEY);
      add(todayKey());
      return;
    case 'message.created':
    case 'message.updated':
      add(messagesKey(event.conversationId));
      return;
    // A reply that did not go brings the customer back to the queue at once.
    case 'message.status':
      add(messagesKey(event.conversationId));
      add(todayKey());
      return;
    // The alerts of the platform come in the same answer (stage 6, part 2; administrators only).
    case 'channel.status':
    case 'system.alerts':
      add(ALERTS_KEY);
      return;
    case 'deal.created':
    case 'deal.updated':
      // A closed deal ends its follow-ups (stage 10, part 107).
      add(followUpsKey());
      add(dealListsKey());
      add(dealCountsKey());
      add(dealCardKey(event.dealId));
      add(customerCardKey(event.customerId));
      add(customerListsKey());
      add(UNHELD_KEY);
      add(todayKey());
      return;
    // The notes, the tags, the source, the name of a customer, or an erasure: every card and list
    // that names the customer.
    case 'customer.updated':
      // The follow-ups of the customer announce themselves so (stage 10, part 107).
      add(followUpsKey());
      add(dealListsKey());
      add(dealCountsKey());
      add(dealCardsKey());
      add(customerCardKey(event.customerId));
      add(customerListsKey());
      add(UNHELD_KEY);
      add(todayKey());
      return;
    case 'resync':
      add(CONVERSATIONS_KEY);
      add(ALERTS_KEY);
      add(LEADS_KEY);
      add(DEALS_KEY);
      add(AI_TODAY_KEY);
      add(UNHELD_KEY);
  }
}

/** What a manager is told of an event, with a sound: a new lead, a conversation handed over. */
function noticeOf(
  event: RealtimeEvent,
  t: TFunction,
): { title: string; body: string; tag: string; to: string } | undefined {
  if (event.type === 'lead.created') {
    return {
      title: t('realtime.lead.title'),
      body: t('realtime.lead.body'),
      tag: `lead-${event.leadId}`,
      to: `/?lead=${event.leadId}&card=tour`,
    };
  }
  // A lead hands its conversation over too: its own notice says it already.
  if (event.type === 'conversation.handoff' && event.reason !== 'lead') {
    return {
      title: t('realtime.handoff.title'),
      body: t(`realtime.handoff.bodies.${event.reason}`),
      tag: `conversation-${event.conversationId}`,
      to: `/conversations/${event.conversationId}`,
    };
  }
  return undefined;
}

/**
 * The live updates of the panel (stage 3, part 6), while `enabled` (a signed-in manager who need
 * not change the password first): one WebSocket for the tab. An event makes the panel read again
 * what it names — the server sends ids only, the data comes through the API as always. After the
 * connection was lost and came back, and on `resync`, everything is read again. A new message of a
 * customer is told by a notification of the browser while the tab is hidden; a new lead and a
 * conversation the AI handed over (stage 4, part 5) by a chime as well, the tab hidden or not —
 * once the manager has clicked or pressed a key in the panel — every manager gets them (the
 * owner's answer 4). A message alone makes no sound: the reconcile may bring many old ones at once
 * (stage 3, m6). The server ending the
 * connection for good (the session is over) makes the panel ask who is signed in. Returns the state
 * of the connection, for the frame to show.
 */
export function useRealtime(enabled: boolean): RealtimeStatus {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  // Read when an event comes, not when the connection opens: a navigation changes them, and must
  // not open the connection again.
  const latest = useRef({ navigate, t });
  useEffect(() => {
    latest.current = { navigate, t };
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const batch = batcher(client);
    const chime = createChime();
    // The first click or key press in the panel lets it sound (the browser's rule).
    window.addEventListener('pointerdown', chime.unlock, { once: true });
    window.addEventListener('keydown', chime.unlock, { once: true });
    const close = connectRealtime({
      onEvent: (event) => {
        apply(batch.add, event);
        const { navigate: go, t: text } = latest.current;
        if (event.type === 'message.created' && event.author === 'customer') {
          showNotification(text('realtime.newMessage.title'), {
            body: text('realtime.newMessage.body'),
            tag: `conversation-${event.conversationId}`,
            onClick: () => void go(`/conversations/${event.conversationId}`),
          });
        }
        const notice = noticeOf(event, text);
        if (notice !== undefined) {
          chime.play();
          showNotification(notice.title, {
            body: notice.body,
            tag: notice.tag,
            onClick: () => void go(notice.to),
          });
        }
      },
      onOpen: (again) => {
        if (again) refreshAll(client);
      },
      onStatus: setStatus,
      onEnded: () => {
        void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      },
      onRetrying: () => {
        void client.invalidateQueries({ queryKey: CURRENT_MANAGER_KEY });
      },
    });
    return () => {
      close();
      batch.stop();
      window.removeEventListener('pointerdown', chime.unlock);
      window.removeEventListener('keydown', chime.unlock);
    };
  }, [enabled, client]);

  return status;
}
