import { type DealCard, DEAL_REMINDER_MAX } from '@amin/contracts';
import { Alert, Button, Group, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconBell } from '@tabler/icons-react';
import { type FormEvent, useState } from 'react';
import { formatDay } from '../format.js';
import { dealErrorMessage } from './deals-error.js';
import { useDealsTranslation } from './deals-i18n.js';
import { useUpdateDeal } from './use-deal.js';

/** Today in Bishkek, `YYYY-MM-DD`: the day a new reminder is for unless another is chosen. */
const todayInBishkek = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(Date.now());

/**
 * A reminder on the deal (stage 10, part 46; task 3, item 7): the day and the text («перезвонить»);
 * from that day it is in «Сегодня» until «Готово». Set, changed and cleared here; each field's error
 * is under it.
 */
export function DealReminder({ card }: { card: DealCard }) {
  const { t, common } = useDealsTranslation();
  const update = useUpdateDeal(card.id);
  const [editing, setEditing] = useState(false);
  const [on, setOn] = useState(card.reminder?.on ?? todayInBishkek());
  const [text, setText] = useState(card.reminder?.text ?? '');
  const [wrong, setWrong] = useState<readonly ('on' | 'text')[]>([]);
  if (card.customer.erasedAt !== null || card.closedAt !== null) return null;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const problems: ('on' | 'text')[] = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) problems.push('on');
    if (text.trim() === '') problems.push('text');
    setWrong(problems);
    if (problems.length > 0) return;
    update.mutate({ reminder: { on, text: text.trim() } }, { onSuccess: () => setEditing(false) });
  };

  return (
    <Stack gap="xs">
      <Title order={5}>{t('drawer.reminder.title')}</Title>
      {card.reminder !== null && !editing ? (
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <IconBell size={16} aria-hidden />
          <Text size="sm" style={{ flex: 1, overflowWrap: 'anywhere' }}>
            {t('drawer.reminder.value', {
              date: formatDay(card.reminder.on),
              text: card.reminder.text,
            })}
          </Text>
          <Button size="compact-sm" variant="subtle" onClick={() => setEditing(true)}>
            {t('drawer.reminder.edit')}
          </Button>
          <Button
            size="compact-sm"
            variant="light"
            loading={update.isPending}
            onClick={() => update.mutate({ reminder: null })}
          >
            {t('drawer.reminder.done')}
          </Button>
        </Group>
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <Group gap="xs" align="flex-start" wrap="wrap">
            <TextInput
              type="date"
              label={t('drawer.reminder.on')}
              value={on}
              error={wrong.includes('on') ? t('drawer.reminder.invalid.on') : undefined}
              onChange={(event) => setOn(event.currentTarget.value)}
              w={170}
            />
            <TextInput
              label={t('drawer.reminder.text')}
              placeholder={t('drawer.reminder.placeholder')}
              maxLength={DEAL_REMINDER_MAX}
              value={text}
              error={wrong.includes('text') ? t('drawer.reminder.invalid.text') : undefined}
              onChange={(event) => setText(event.currentTarget.value)}
              style={{ flex: '1 1 14rem' }}
            />
          </Group>
          <Group gap="xs" mt="xs">
            <Button type="submit" size="compact-sm" loading={update.isPending}>
              {t('drawer.reminder.set')}
            </Button>
            {editing && (
              <Button size="compact-sm" variant="subtle" onClick={() => setEditing(false)}>
                {t('drawer.reminder.cancel')}
              </Button>
            )}
          </Group>
        </form>
      )}
      {update.error && (
        <Alert color="red" role="alert">
          {dealErrorMessage(update.error, t, common)}
        </Alert>
      )}
    </Stack>
  );
}
