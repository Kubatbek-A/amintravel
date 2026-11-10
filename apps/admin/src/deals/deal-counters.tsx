import type { DealCounts, DealStage } from '@amin/contracts';
import { Button, Group } from '@mantine/core';
import { type ChangeAddress, type DealsAddress, stagesOfView } from './deal-address.js';
import { STAGE_COLOR } from './deal-text.js';
import { useDealsTranslation } from './deals-i18n.js';

/**
 * The counters of the stages of the view (the spec of the CRM, section 8.3): each one switches its
 * stage in the filter of the table, «Все» takes the filter off.
 */
export function DealCounters({
  address,
  counts,
  onChange,
}: {
  address: DealsAddress;
  counts: DealCounts;
  onChange: ChangeAddress;
}) {
  const { t } = useDealsTranslation();
  const toggle = (stage: DealStage) =>
    onChange((current) => ({
      ...current,
      stages: current.stages.includes(stage)
        ? current.stages.filter((other) => other !== stage)
        : [...current.stages, stage],
    }));
  return (
    <Group gap="xs" role="group" aria-label={t('counters')}>
      <Button
        size="compact-sm"
        variant={address.stages.length === 0 ? 'filled' : 'default'}
        aria-pressed={address.stages.length === 0}
        onClick={() => onChange((current) => ({ ...current, stages: [] }))}
      >
        {t('total', { value: counts.total })}
      </Button>
      {stagesOfView(address.view).map((stage) => {
        const pressed = address.stages.includes(stage);
        return (
          <Button
            key={stage}
            size="compact-sm"
            color={STAGE_COLOR[stage]}
            variant={pressed ? 'filled' : 'light'}
            aria-pressed={pressed}
            onClick={() => toggle(stage)}
          >
            {t('counter', { stage: t(`stages.${stage}`), value: counts.counts[stage] })}
          </Button>
        );
      })}
    </Group>
  );
}
