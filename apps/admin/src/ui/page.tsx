import { Anchor, Box, Group, Stack, Text, Title } from '@mantine/core';
import { IconArrowLeft } from '@tabler/icons-react';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router';

/** The widest a page gets: past it, the lines and the tables are no easier to read. */
export const PAGE_MAX_WIDTH = 1280;

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** The actions of the page, on the right: one filled main action at most. */
  actions?: ReactNode;
  /** A link back above the title. */
  back?: { to: string; label: string; onClick?: (event: MouseEvent) => void };
}

/** The title of a page: a link back, the title and a line of what it is, the actions on the right. */
export function PageHeader({ title, description, actions, back }: PageHeaderProps) {
  return (
    <Stack gap={4}>
      {back !== undefined && (
        <Anchor
          component={Link}
          to={back.to}
          onClick={back.onClick}
          size="sm"
          w="fit-content"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
        >
          <IconArrowLeft size={14} aria-hidden />
          {back.label}
        </Anchor>
      )}
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="md">
        <Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
          {typeof title === 'string' ? <Title order={2}>{title}</Title> : title}
          {description !== undefined && (
            <Text size="sm" c="dimmed">
              {description}
            </Text>
          )}
        </Stack>
        {actions !== undefined && (
          <Group gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
            {actions}
          </Group>
        )}
      </Group>
    </Stack>
  );
}

export interface PageProps extends PageHeaderProps {
  children: ReactNode;
  /**
   * The page divides the height of the window itself (a conversation, the test chat): it fills the
   * page area and the area does not scroll; its children are a column whose own part scrolls.
   */
  fill?: boolean;
}

/**
 * An ordinary page (stage 9, part 2): its width limited to 1280 px, the same margins and the same
 * header everywhere. Its content scrolls with the page area of the frame (layout/app-layout.tsx).
 */
export function Page({ children, fill = false, ...header }: PageProps) {
  if (fill) {
    return (
      <Box
        px="md"
        pt="md"
        pb="sm"
        maw={PAGE_MAX_WIDTH}
        mx="auto"
        h="100%"
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--mantine-spacing-sm)' }}
      >
        <PageHeader {...header} />
        <Box style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {children}
        </Box>
      </Box>
    );
  }
  return (
    <Box px="md" py="md" maw={PAGE_MAX_WIDTH} mx="auto">
      <Stack gap="md">
        <PageHeader {...header} />
        {children}
      </Stack>
    </Box>
  );
}

/** A page without the header of `Page`, with the same width and margins (the conversation). */
export function PageFrame({ children, fill = false }: { children: ReactNode; fill?: boolean }) {
  return (
    <Box
      px="md"
      pt="md"
      pb={fill ? 'sm' : 'md'}
      maw={PAGE_MAX_WIDTH}
      mx="auto"
      h={fill ? '100%' : undefined}
      style={fill ? { display: 'flex', flexDirection: 'column' } : undefined}
    >
      {children}
    </Box>
  );
}
