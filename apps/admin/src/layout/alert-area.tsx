import { Box, Button } from '@mantine/core';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Alerts shown before the rest fold into «Ещё N». */
const SHOWN = 2;

/**
 * The alerts above the page (stage 9, part 2): they do not scroll with it. Each alert of the
 * channels, the platform and the AI marks itself `data-alert-item`; past two, the rest fold into one
 * line «Ещё N» that opens them. The alerts come from three lists that load on their own, so the
 * count is read from the page itself whenever one of them changes.
 */
export function AlertArea({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const root = ref.current;
    if (root === null) return;
    const apply = () => {
      const items = Array.from(root.querySelectorAll<HTMLElement>('[data-alert-item]'));
      items.forEach((item, index) => {
        item.hidden = !open && index >= SHOWN;
      });
      setCount(items.length);
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [open]);

  const hidden = open ? 0 : Math.max(0, count - SHOWN);
  return (
    <Box ref={ref} px="md" pt={count > 0 ? 'sm' : 0} style={{ flex: '0 0 auto' }}>
      {children}
      {count > SHOWN && (
        <Button
          variant="subtle"
          size="compact-sm"
          mb="xs"
          rightSection={
            open ? (
              <IconChevronUp size={14} aria-hidden />
            ) : (
              <IconChevronDown size={14} aria-hidden />
            )
          }
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
        >
          {open ? t('ui.alerts.less') : t('ui.alerts.more', { count: hidden })}
        </Button>
      )}
    </Box>
  );
}
