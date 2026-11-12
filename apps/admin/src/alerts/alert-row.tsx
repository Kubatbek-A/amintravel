import { Alert, Group, Text } from '@mantine/core';
import { IconAlertCircle, IconInfoCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';

/**
 * One alert above the page, in a narrow line (stage 9, part 2): what happened in bold, what to do,
 * since when, and where to go. The alert area folds the lines past two (layout/alert-area.tsx).
 */
export function AlertRow({
  color,
  title,
  children,
  since,
  action,
}: {
  color: string;
  title?: string;
  children?: ReactNode;
  since?: string;
  action?: ReactNode;
}) {
  const Icon = color === 'red' || color === 'orange' ? IconAlertCircle : IconInfoCircle;
  return (
    <Alert
      data-alert-item
      color={color}
      variant="light"
      py={6}
      px="sm"
      mb={6}
      icon={<Icon size={18} aria-hidden />}
      styles={{ icon: { marginTop: 2, marginRight: 8 }, wrapper: { alignItems: 'flex-start' } }}
    >
      <Group gap={4} wrap="wrap" align="baseline" style={{ columnGap: 10 }}>
        {title !== undefined && (
          <Text size="sm" fw={600} c={`${color}.9`}>
            {title}
          </Text>
        )}
        {children !== undefined && (
          <Text size="sm" component="div">
            {children}
          </Text>
        )}
        {since !== undefined && (
          <Text size="xs" c="dimmed">
            {since}
          </Text>
        )}
        {action}
      </Group>
    </Alert>
  );
}
