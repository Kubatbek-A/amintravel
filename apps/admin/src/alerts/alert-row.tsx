import { ActionIcon, Alert, Box, Group, Text } from '@mantine/core';
import {
  IconAlertCircle,
  IconChevronDown,
  IconChevronUp,
  IconInfoCircle,
} from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * One alert above the page, in one line (stage 9, part 2): what happened in bold, what to do cut to
 * the line, and where to go; «Подробнее» opens the whole text and since when. The alert area folds
 * two alerts and more into one line (layout/alert-area.tsx).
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
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const Icon = color === 'red' || color === 'orange' ? IconAlertCircle : IconInfoCircle;
  return (
    <Alert
      data-alert-item
      data-alert-color={color}
      color={color}
      variant="light"
      py={4}
      px="sm"
      mb={6}
      icon={<Icon size={16} aria-hidden />}
      styles={{
        icon: { marginTop: 3, marginRight: 8, width: 16, height: 16 },
        wrapper: { alignItems: 'flex-start' },
        body: { minWidth: 0 },
      }}
    >
      <Group gap={10} wrap="nowrap" align="flex-start">
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Group gap={10} wrap="nowrap" align="baseline">
            {title !== undefined && (
              <Text size="sm" fw={600} c={`${color}.9`} style={{ flexShrink: 0 }}>
                {title}
              </Text>
            )}
            {children !== undefined && (
              <Text
                size="sm"
                component="div"
                style={
                  open
                    ? { flex: 1, minWidth: 0 }
                    : {
                        flex: 1,
                        minWidth: 0,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }
                }
              >
                {children}
              </Text>
            )}
          </Group>
          {open && since !== undefined && (
            <Text size="xs" c="dimmed">
              {since}
            </Text>
          )}
        </Box>
        {action !== undefined && <Box style={{ flexShrink: 0 }}>{action}</Box>}
        {(children !== undefined || since !== undefined) && (
          <ActionIcon
            variant="subtle"
            color={color}
            size="sm"
            aria-label={open ? t('ui.alerts.collapse') : t('ui.alerts.details')}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? (
              <IconChevronUp size={14} aria-hidden />
            ) : (
              <IconChevronDown size={14} aria-hidden />
            )}
          </ActionIcon>
        )}
      </Group>
    </Alert>
  );
}
