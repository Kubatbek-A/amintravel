import type { DealCard } from '@amin/contracts';
import { Badge, Group, Text } from '@mantine/core';
import { STAGE_COLOR } from './deal-text.js';
import { useDealsTranslation } from './deals-i18n.js';

/** What the deal is at and who holds it; the changes are in the next task of the part. */
export function DealControls({ card }: { card: DealCard }) {
  const { t } = useDealsTranslation();
  return (
    <Group gap="xs">
      <Badge variant="light" color={STAGE_COLOR[card.stage]}>
        {t(`stages.${card.stage}`)}
      </Badge>
      <Text size="sm">{card.assignedManager?.name ?? t('nobody')}</Text>
    </Group>
  );
}
