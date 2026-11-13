import { Text } from '@mantine/core';

/**
 * The text of an article as it is: line breaks kept, in full — the dialog around it scrolls, not a
 * box of its own (stage 9, part 2).
 */
export function ArticleText({ content, label }: { content: string; label: string }) {
  return (
    <Text
      component="pre"
      role="region"
      aria-label={label}
      size="sm"
      p="xs"
      bg="var(--mantine-color-default-hover)"
      style={{
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        fontFamily: 'inherit',
        margin: 0,
        borderRadius: 6,
      }}
    >
      {content}
    </Text>
  );
}
