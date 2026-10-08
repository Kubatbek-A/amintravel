import { Alert, Button, Stack } from '@mantine/core';
import { Component, type ComponentType, lazy, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

/**
 * The file of a section could not be loaded. After a deploy the server has only the new build's
 * files, so a tab opened before it asks for files that are gone: the page must be reloaded.
 */
export class SectionLoadError extends Error {
  override readonly name = 'SectionLoadError';
  constructor(cause: unknown) {
    super('A section of the admin panel could not be loaded', { cause });
  }
}

/**
 * A section loaded when first opened, from a file of its own. A failed load becomes a
 * SectionLoadError, so SectionBoundary tells it from a mistake in the section's code.
 */
export function lazySection<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy(async () => {
    try {
      return { default: await load() };
    } catch (error) {
      throw new SectionLoadError(error);
    }
  });
}

const reloadPage = () => {
  window.location.reload();
};

function SectionFailed({ updated, onReload }: { updated: boolean; onReload: () => void }) {
  const { t } = useTranslation();
  return (
    <Stack align="flex-start">
      <Alert color={updated ? 'blue' : 'red'} role="alert">
        {updated ? t('app.updated') : t('app.sectionFailed')}
      </Alert>
      <Button onClick={onReload}>{t('app.reload')}</Button>
    </Stack>
  );
}

interface BoundaryProps {
  children: ReactNode;
  onReload: () => void;
}

class Boundary extends Component<BoundaryProps, { failed: boolean; updated: boolean }> {
  override state = { failed: false, updated: false };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, updated: error instanceof SectionLoadError };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return <SectionFailed updated={this.state.updated} onReload={this.props.onReload} />;
  }
}

/**
 * Around the section of the page (AppLayout): a section that fails to render shows a message in
 * its place, and the menu stays. A file that failed to load (lazySection) says the panel was
 * updated; any other error, a short message. Both offer to reload the page; another address of
 * the menu starts afresh. `onReload` is for tests.
 */
export function SectionBoundary({
  children,
  onReload = reloadPage,
}: {
  children: ReactNode;
  onReload?: () => void;
}) {
  const { pathname } = useLocation();
  return (
    <Boundary key={pathname} onReload={onReload}>
      {children}
    </Boundary>
  );
}
