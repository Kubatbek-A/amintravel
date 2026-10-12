import { ActionIcon, Popover, SimpleGrid, UnstyledButton } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The smileys a manager picks from: the ones a travel agency writes with, in one short set — no
 * library (a full picker brings thousands of symbols nobody here uses, and their search, as
 * hundreds of kilobytes). Each is one emoji as WhatsApp shows it.
 */
// prettier-ignore
export const EMOJIS = [
  '😊', '🙂', '😀', '😁', '😂', '🤣', '😉', '😍',
  '🥰', '😘', '🤗', '🤔', '😅', '😌', '😎', '🥳',
  '😢', '😭', '😔', '🙏', '👍', '👎', '👌', '👏',
  '🤝', '💪', '✌️', '👋', '❤️', '🧡', '💛', '💚',
  '💙', '💜', '🔥', '⭐', '✨', '🎉', '🎁', '✅',
  '❌', '❗', '❓', '⏰', '📅', '📞', '💬', '📍',
  '✈️', '🏖️', '🏝️', '🌴', '☀️', '🌊', '🏨', '🛏️',
  '🧳', '🎫', '🛂', '🗺️', '🚗', '🚌', '💰', '💳',
] as const;

/**
 * The button of smileys beside the field of a reply, as in a messenger: it opens the set; a click
 * on one gives it to `onPick` (the field puts it where the cursor was) and leaves the set open for
 * another; a click outside or Escape closes it.
 */
export function EmojiPicker({
  onPick,
  disabled,
}: {
  onPick: (emoji: string) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  return (
    <Popover opened={opened} onChange={setOpened} position="top-start" shadow="md" withArrow>
      <Popover.Target>
        <ActionIcon
          variant="subtle"
          size="lg"
          aria-label={t('conversations.reply.emoji')}
          aria-expanded={opened}
          disabled={disabled}
          onClick={() => setOpened((open) => !open)}
        >
          <span aria-hidden="true" style={{ fontSize: 20 }}>
            😊
          </span>
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown p={6}>
        <SimpleGrid
          cols={8}
          spacing={2}
          verticalSpacing={2}
          role="group"
          aria-label={t('conversations.reply.emojiList')}
        >
          {EMOJIS.map((emoji) => (
            <UnstyledButton
              key={emoji}
              aria-label={emoji}
              onClick={() => onPick(emoji)}
              w={34}
              h={34}
              style={{ fontSize: 22, lineHeight: '34px', textAlign: 'center', borderRadius: 6 }}
            >
              {emoji}
            </UnstyledButton>
          ))}
        </SimpleGrid>
      </Popover.Dropdown>
    </Popover>
  );
}
