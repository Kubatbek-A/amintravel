import {
  DEAL_OPEN_STAGES,
  type DealStage,
  type DealSummary,
  type DealUpdate,
} from '@amin/contracts';
import { Alert, Badge, Box, Group, Paper, ScrollArea, Stack, Text } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type DragEvent, useState } from 'react';
import { updateDeal } from '../api/deals.js';
import { customerTitle } from '../conversations/conversation-text.js';
import { amountText, NOTHING, STAGE_COLOR, tripDates } from './deal-text.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { dealCardKey, dealCountsKey, dealListsKey } from './deals-keys.js';

/** The stages a drop moves a deal to at once; the others ask more and open the card. */
const MOVED_AT_ONCE: readonly DealStage[] = [
  'new_contact',
  'discovery',
  'offers_shown',
  'tour_chosen',
  'lead',
];

/** The kind of the data a card carries while dragged. */
const DRAGGED = 'application/x-amin-deal';

/**
 * The deals as a board by stage (stage 10, part 46; task 3, item 7): a second view beside the table
 * («Доска»), the same deals under the same filters. A card is dragged to another column to change
 * the stage — at once between the stages up to «Заявка»; «Бронь», «Оплата», «В поездке» ask for a
 * date or a confirmation and change the leads, so a drop to or from them opens the card. A click on a card opens it as in the table.
 * Closed deals are not on the board.
 */
export function DealsBoard({
  deals,
  onSelect,
}: {
  deals: readonly DealSummary[];
  onSelect: (id: string) => void;
}) {
  const { t, common } = useDealsTranslation();
  const client = useQueryClient();
  const [over, setOver] = useState<DealStage | null>(null);
  const move = useMutation({
    mutationFn: ({ id, change }: { id: string; change: DealUpdate }) => updateDeal(id, change),
    onSuccess: (card) => {
      client.setQueryData(dealCardKey(card.id), card);
      void client.invalidateQueries({ queryKey: dealListsKey() });
      void client.invalidateQueries({ queryKey: dealCountsKey() });
    },
  });
  const open = deals.filter((deal) => deal.closedAt === null);

  const onDrop = (stage: (typeof DEAL_OPEN_STAGES)[number]) => (event: DragEvent) => {
    event.preventDefault();
    setOver(null);
    const id = event.dataTransfer.getData(DRAGGED);
    const deal = open.find((item) => item.id === id);
    if (deal === undefined || deal.stage === stage) return;
    // From a booking or a payment the leads change too (section 5.6): the card warns first.
    if (!MOVED_AT_ONCE.includes(stage) || !MOVED_AT_ONCE.includes(deal.stage)) {
      onSelect(deal.id);
      return;
    }
    move.mutate({ id: deal.id, change: { stage } });
  };

  return (
    <Stack gap="xs">
      {move.error !== null && (
        <Alert color="red" role="alert" withCloseButton onClose={() => move.reset()}>
          {dealErrorMessage(move.error, t, common)}
        </Alert>
      )}
      <ScrollArea type="auto" offsetScrollbars>
        <Group align="flex-start" wrap="nowrap" gap="sm" role="list" aria-label={t('board.title')}>
          {DEAL_OPEN_STAGES.map((stage) => {
            const cards = open.filter((deal) => deal.stage === stage);
            return (
              <Paper
                key={stage}
                role="listitem"
                aria-label={t(`stages.${stage}`)}
                withBorder
                p="xs"
                w={240}
                miw={240}
                bg={over === stage ? 'var(--mantine-primary-color-light)' : undefined}
                onDragOver={(event) => {
                  event.preventDefault();
                  setOver(stage);
                }}
                onDragLeave={() => setOver((current) => (current === stage ? null : current))}
                onDrop={onDrop(stage)}
                data-stage={stage}
              >
                <Group justify="space-between" mb="xs" wrap="nowrap">
                  <Badge variant="light" color={STAGE_COLOR[stage]}>
                    {t(`stages.${stage}`)}
                  </Badge>
                  <Text size="xs" c="dimmed">
                    {cards.length}
                  </Text>
                </Group>
                <Stack gap={6} mih={60}>
                  {cards.map((deal) => (
                    <Box
                      key={deal.id}
                      component="button"
                      type="button"
                      draggable
                      data-deal={deal.id}
                      onDragStart={(event: DragEvent) => {
                        event.dataTransfer.setData(DRAGGED, deal.id);
                        event.dataTransfer.effectAllowed = 'move';
                      }}
                      onClick={() => onSelect(deal.id)}
                      p="xs"
                      style={{
                        textAlign: 'left',
                        cursor: 'grab',
                        border: '1px solid var(--mantine-color-default-border)',
                        borderRadius: 'var(--mantine-radius-sm)',
                        background: 'var(--mantine-color-body)',
                        opacity: move.isPending && move.variables?.id === deal.id ? 0.5 : 1,
                      }}
                    >
                      <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                        {customerTitle(deal.customer, common)}
                      </Text>
                      {(deal.destination !== null || deal.tripFrom !== null) && (
                        <Text size="xs" c="dimmed">
                          {[deal.destination, deal.tripFrom === null ? null : tripDates(deal)]
                            .filter((part) => part !== null && part !== NOTHING)
                            .join(', ')}
                        </Text>
                      )}
                      <Group justify="space-between" gap={4} wrap="nowrap">
                        <Text size="xs">
                          {amountText(deal) === NOTHING ? '' : amountText(deal)}
                        </Text>
                        <Text size="xs" c="dimmed">
                          {deal.assignedManager?.name ?? t('nobody')}
                        </Text>
                      </Group>
                    </Box>
                  ))}
                </Stack>
              </Paper>
            );
          })}
        </Group>
      </ScrollArea>
    </Stack>
  );
}
