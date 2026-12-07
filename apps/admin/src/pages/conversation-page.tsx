import { Box, Paper, useMatches } from '@mantine/core';
import { useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { ConversationThread } from '../conversations/conversation-thread.js';
import { useConversation } from '../conversations/use-conversations.js';
import { CARD_TABS, type CardTab } from '../crm/crm-address.js';
import { CustomerDrawer, CustomerPanel } from '../crm/customer-card.js';
import { PageFrame } from '../ui/page.js';

/**
 * One conversation of the «Диалоги» section, by its address: it fills the page area (the header,
 * the messages that scroll, the reply at the bottom); the way back to the list is in its header.
 * Beside it, from 1200 px, the card of the customer as the CRM page has it, without its chat (stage
 * 10, part 62; task 11, item 8): the stage, the leads, the notes, the history. On a narrower window
 * «Карточка клиента» opens it over the conversation (`?customer=`).
 */
export function ConversationPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const wide = useMatches({ base: false, lg: true });
  const conversation = useConversation(id);
  const customerId = conversation.data?.customer.id ?? null;
  const erased = conversation.data?.customer.erasedAt != null;
  const tab: CardTab =
    CARD_TABS.find((value) => value !== 'chat' && value === params.get('card')) ?? 'tour';
  const lead = params.get('lead');
  const write = useCallback(
    (change: (next: URLSearchParams) => void) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          change(next);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  const panel = {
    tab,
    lead,
    besideChat: id,
    onTab: (value: CardTab) =>
      write((next) => {
        next.delete('lead');
        if (value === 'tour') next.delete('card');
        else next.set('card', value);
      }),
    onLead: (value: string | null) =>
      write((next) => {
        next.delete('card');
        if (value === null) next.delete('lead');
        else next.set('lead', value);
      }),
    onMoved: (moved: string) => write((next) => next.set('customer', moved)),
  };
  const side = wide && customerId !== null && !erased;
  return (
    <PageFrame fill>
      <Box style={{ flex: 1, minHeight: 0, display: 'flex', gap: 'var(--mantine-spacing-md)' }}>
        <Box style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <ConversationThread conversationId={id} />
        </Box>
        {side && (
          <Paper
            withBorder
            p="sm"
            w={460}
            style={{ flex: '0 0 460px', display: 'flex', flexDirection: 'column', minHeight: 0 }}
            data-scroll="card"
          >
            <CustomerPanel customerId={customerId} {...panel} />
          </Paper>
        )}
      </Box>
      {!wide && (
        <CustomerDrawer
          customerId={params.get('customer')}
          {...panel}
          onClose={() =>
            write((next) => {
              next.delete('customer');
              next.delete('card');
              next.delete('lead');
            })
          }
        />
      )}
    </PageFrame>
  );
}
