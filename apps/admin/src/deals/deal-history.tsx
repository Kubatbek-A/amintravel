import type { DealCard, DealEventView } from '@amin/contracts';
import { Paper, Stack, Text, Title } from '@mantine/core';
import type { TFunction } from 'i18next';
import { formatDateTime } from '../format.js';
import { useDealsTranslation } from './deals-i18n.js';

/** A history entry in words. In `assigned`, `manager` is the new holder (empty — taken off). */
function eventText(event: DealEventView, t: TFunction<'deals'>): string {
  const stage = (key: DealEventView['fromStage']) => (key === null ? '—' : t(`stages.${key}`));
  switch (event.kind) {
    case 'created':
      return t('drawer.history.created');
    case 'stage':
      return t('drawer.history.stage', { from: stage(event.fromStage), to: stage(event.toStage) });
    case 'assigned':
      return event.manager === null
        ? t('drawer.history.unassigned')
        : t('drawer.history.assigned', { name: event.manager.name });
    case 'details':
      return t('drawer.history.details');
    case 'lost':
      return t('drawer.history.lost', { from: stage(event.fromStage) });
    case 'reopened':
      return t('drawer.history.reopened', { to: stage(event.toStage) });
    case 'comment':
      return t('drawer.history.comment');
  }
}

/**
 * Who did it. In `assigned` the manager of the entry is the new holder, so only the actor is known
 * (section 5.7); elsewhere the manager is who did it.
 */
function eventAuthor(event: DealEventView, t: TFunction<'deals'>): string {
  if (event.kind !== 'assigned' && event.manager !== null) return event.manager.name;
  return t(`actors.${event.actor}`);
}

/** The history of the deal, newest first; the fact behind an automatic move, in words. */
export function DealHistory({ card }: { card: DealCard }) {
  const { t } = useDealsTranslation();
  const newestFirst = [...card.events].reverse();
  return (
    <Stack gap="xs">
      <Title order={4}>{t('drawer.history.title')}</Title>
      {newestFirst.length === 0 ? (
        <Text c="dimmed">{t('drawer.history.empty')}</Text>
      ) : (
        <Stack gap="xs" component="ol" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {newestFirst.map((event) => (
            <Paper key={event.id} component="li" withBorder p="xs">
              <Text size="xs" c="dimmed">
                {t('drawer.history.by', {
                  who: eventAuthor(event, t),
                  date: formatDateTime(event.at),
                })}
                {event.fact !== null && ` · ${t(`drawer.history.facts.${event.fact}`)}`}
              </Text>
              <Text size="sm">{eventText(event, t)}</Text>
              {event.comment !== null && (
                <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {event.comment}
                </Text>
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
