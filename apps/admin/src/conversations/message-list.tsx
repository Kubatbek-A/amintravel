import type { MessageView } from '@amin/contracts';
import { Box, Button, Group, Stack, Text } from '@mantine/core';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** How close to an edge counts as at it, in pixels: a line of text, give or take. */
export const EDGE_PX = 48;

/** Where the reader was when the earlier messages were asked for, to stay there once they come. */
interface Anchor {
  /** The oldest message shown then: the earlier ones are in once it is no longer the oldest. */
  first: string | undefined;
  height: number;
  top: number;
}

/**
 * The messages of a conversation, oldest at the top, read as in a messenger (the owner's wish,
 * 2026-10-12): the box opens at the latest message; scrolled near its top, it loads the earlier
 * ones (`onEarlier`; the button above them does the same) and keeps the reader on what they were
 * reading; a new message moves the box to it only for a reader at the bottom, or when it is a
 * manager's reply written in the panel — one reading higher up stays put and gets a button back to
 * the latest. `renderMessage` draws one message; `notice` shows above them (an error of a page).
 * The box takes the height its column leaves (stage 9, part 2): it is the only part of the
 * conversation that scrolls; the header above it and the reply under it stay in place.
 */
export function MessageList({
  messages,
  hasEarlier,
  loadingEarlier,
  onEarlier,
  notice,
  renderMessage,
}: {
  messages: readonly MessageView[];
  hasEarlier: boolean;
  loadingEarlier: boolean;
  onEarlier: () => void;
  notice?: ReactNode;
  renderMessage: (message: MessageView) => ReactNode;
}) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  /** The reader is at the bottom: a new message moves the box to it. */
  const stick = useRef(true);
  const anchor = useRef<Anchor | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const first = messages[0]?.id;
  const latest = messages.at(-1);
  const last = latest?.id;
  const ownReply =
    latest?.direction === 'out' && latest.author === 'manager' && latest.managerName !== null;

  const toLatest = () => {
    const element = box.current;
    if (element === null) return;
    element.scrollTop = element.scrollHeight;
    stick.current = true;
    setAtBottom(true);
  };

  const earlier = () => {
    const element = box.current;
    if (element === null || !hasEarlier || loadingEarlier || anchor.current !== null) return;
    anchor.current = { first, height: element.scrollHeight, top: element.scrollTop };
    onEarlier();
  };

  // Before the browser paints: the earlier messages came in above — the reader stays on what they
  // read; otherwise a reader at the bottom (the first load too) follows the latest message, and so
  // does everyone for a reply of the panel.
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    const kept = anchor.current;
    if (kept !== null && kept.first !== first) {
      element.scrollTop = element.scrollHeight - kept.height + kept.top;
      anchor.current = null;
      return;
    }
    if (stick.current || ownReply) {
      element.scrollTop = element.scrollHeight;
      stick.current = true;
    }
  }, [first, last, ownReply]);

  // The log gets shorter (a quote, a longer reply, a line of an error under it) or its content
  // taller (a photo that loaded): a reader at the bottom stays at the latest message.
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = box.current;
    if (element === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (stick.current && anchor.current === null) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    if (content.current !== null) observer.observe(content.current);
    return () => observer.disconnect();
  }, []);

  // The earlier messages did not come (an error): the next scroll up may ask again.
  useEffect(() => {
    if (!loadingEarlier && anchor.current?.first === first) anchor.current = null;
  }, [loadingEarlier, first]);

  const onScroll = () => {
    const element = box.current;
    if (element === null) return;
    const bottom = element.scrollHeight - element.scrollTop - element.clientHeight <= EDGE_PX;
    stick.current = bottom;
    setAtBottom(bottom);
    if (element.scrollTop <= EDGE_PX) earlier();
  };

  return (
    <Box pos="relative" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <Box
        ref={box}
        role="log"
        aria-label={t('conversations.conversation.log')}
        data-scroll="log"
        onScroll={onScroll}
        px="xs"
        py="xs"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain' }}
      >
        <Stack ref={content} gap="xs">
          {hasEarlier && (
            <Group justify="center">
              <Button variant="subtle" loading={loadingEarlier} onClick={earlier}>
                {t('conversations.conversation.earlier')}
              </Button>
            </Group>
          )}
          {notice}
          {messages.length === 0 ? (
            <Text c="dimmed">{t('conversations.conversation.empty')}</Text>
          ) : (
            messages.map(renderMessage)
          )}
        </Stack>
      </Box>
      {!atBottom && (
        <Button size="xs" radius="xl" pos="absolute" bottom={12} right={16} onClick={toLatest}>
          {t('conversations.conversation.toLatest')}
        </Button>
      )}
    </Box>
  );
}
