import { SearchErrorCode } from '@amin/contracts';
import { ActionIcon, Button, Stack, Text, Tooltip } from '@mantine/core';
import { IconCheck, IconCopy, IconHotelService } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { copyText } from './copy-text.js';
import { useClientText } from './use-search.js';

/**
 * «Скопировать шаблон» (the owner, 2026-12-07): the text the bot would send of this variant, from
 * the server (the same code as the list of the bot), into the clipboard; «Скопировано» after.
 * `hotelsOnly` — «Скопировать только отель» (stage 10, part 69 — the owner, 2026-12-08): the blocks
 * of the hotels alone, without the head of the template; an icon of its own, its own state.
 */
export function CopyTextButton({
  offerIds,
  before,
  label,
  compact = false,
  hotelsOnly = false,
}: {
  offerIds: readonly string[];
  before?: () => Promise<void>;
  label: string;
  compact?: boolean;
  hotelsOnly?: boolean;
}) {
  const { t } = useTranslation();
  const text = useClientText(hotelsOnly);
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [why, setWhy] = useState<string | null>(null);
  const onClick = () => {
    setState('idle');
    setWhy(null);
    const made = (before?.() ?? Promise.resolve())
      .then(() => text.mutateAsync(offerIds))
      .then((answer) => answer.text);
    copyText(made).then(
      () => {
        setState('copied');
        setTimeout(() => setState('idle'), 2500);
      },
      (error: unknown) => {
        setState('failed');
        setWhy(
          isApiRequestError(error, SearchErrorCode.offersDiffer)
            ? t('search.copy.differ')
            : isApiRequestError(error)
              ? errorMessage(error, t)
              : t('search.copy.failed'),
        );
      },
    );
  };
  const shown = state === 'copied' ? t('search.copy.done') : label;
  // The template and the hotel alone side by side: told apart by their icons.
  const Icon = hotelsOnly ? IconHotelService : IconCopy;
  const icon =
    state === 'copied' ? <IconCheck size={16} aria-hidden /> : <Icon size={16} aria-hidden />;
  const button = compact ? (
    <Tooltip label={shown}>
      <ActionIcon
        variant="subtle"
        color={state === 'copied' ? 'teal' : 'gray'}
        aria-label={shown}
        loading={text.isPending}
        onClick={onClick}
      >
        {icon}
      </ActionIcon>
    </Tooltip>
  ) : (
    <Button
      variant="default"
      fullWidth
      leftSection={icon}
      color={state === 'copied' ? 'teal' : undefined}
      loading={text.isPending}
      onClick={onClick}
    >
      {shown}
    </Button>
  );
  return (
    <Stack gap={2}>
      {button}
      {why !== null && (
        <Text size="xs" c="red" role="alert" maw={compact ? 160 : undefined}>
          {why}
        </Text>
      )}
    </Stack>
  );
}
