import { Text } from '@mantine/core';

/**
 * The text of an article as it is: line breaks kept, a long one scrolls — and, scrolling, takes
 * the keyboard's focus, so it can be read without a mouse.
 */
export function ArticleText({ content, label }: { content: string; label: string }) {
  return (
    <Text
      component="pre"
      role="region"
      aria-label={label}
      tabIndex={0}
      size="sm"
      mah={320}
      p="xs"
      bg="var(--mantine-color-default-hover)"
      style={{
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        overflowY: 'auto',
        fontFamily: 'inherit',
        margin: 0,
      }}
    >
      {content}
    </Text>
  );
}
