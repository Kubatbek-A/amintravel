import { Alert, Box, Button, Group, Text, UnstyledButton } from '@mantine/core';
import { IconAlertCircle, IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** From this many alerts on they fold into one line «Оповещений: N». */
const FOLD_FROM = 2;

/** The colour of the folded line: the most urgent of the alerts it holds. */
function colorOf(colors: readonly string[]): string {
  if (colors.includes('red')) return 'red';
  if (colors.includes('orange')) return 'orange';
  return colors[0] ?? 'gray';
}

/**
 * The alerts above the page (stage 9, part 2): they do not scroll with it, and each takes one line
 * (alerts/alert-row.tsx). Each alert of the channels, the platform and the AI marks itself
 * `data-alert-item`; two and more fold into one line «Оповещений: N» that opens them, so the page
 * keeps its height. The alerts come from three lists that load on their own, so the count is read
 * from the page itself whenever one of them changes.
 */
export function AlertArea({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [colors, setColors] = useState<readonly string[]>([]);
  const [open, setOpen] = useState(false);
  const count = colors.length;
  const folded = !open && count >= FOLD_FROM;

  useLayoutEffect(() => {
    const root = ref.current;
    if (root === null) return;
    const apply = () => {
      const items = Array.from(root.querySelectorAll<HTMLElement>('[data-alert-item]'));
      for (const item of items) item.hidden = !open && items.length >= FOLD_FROM;
      const next = items.map((item) => item.dataset.alertColor ?? 'red');
      setColors((previous) =>
        previous.length === next.length && previous.every((color, i) => color === next[i])
          ? previous
          : next,
      );
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [open]);

  const color = colorOf(colors);
  return (
    <Box ref={ref} px="md" pt={count > 0 ? 'xs' : 0} style={{ flex: '0 0 auto' }}>
      {folded && (
        <Alert color={color} variant="light" p={0} mb={6} styles={{ body: { minWidth: 0 } }}>
          <UnstyledButton
            w="100%"
            px="sm"
            py={4}
            aria-expanded={false}
            onClick={() => setOpen(true)}
          >
            <Group gap={8} wrap="nowrap">
              <IconAlertCircle size={16} aria-hidden color={`var(--mantine-color-${color}-7)`} />
              <Text size="sm" fw={600} c={`${color}.9`} style={{ flex: 1 }}>
                {t('ui.alerts.count', { count })}
              </Text>
              <IconChevronDown size={14} aria-hidden />
            </Group>
          </UnstyledButton>
        </Alert>
      )}
      {children}
      {open && count >= FOLD_FROM && (
        <Button
          variant="subtle"
          size="compact-sm"
          mb="xs"
          rightSection={<IconChevronUp size={14} aria-hidden />}
          onClick={() => setOpen(false)}
          aria-expanded
        >
          {t('ui.alerts.less')}
        </Button>
      )}
    </Box>
  );
}
