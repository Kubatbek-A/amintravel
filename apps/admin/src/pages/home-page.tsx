import { Center, Loader, Stack, Title } from '@mantine/core';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useCurrentManager } from '../auth/session.js';
import { lazySection } from '../layout/section-boundary.js';

const TodayPage = lazySection(() => import('./today-page.js').then((module) => module.TodayPage));

/**
 * The first page after signing in: the greeting at once, the queue «Сегодня» (stage 8, part 7)
 * under it. The queue is a file of its own: the main file does not grow with it, and the page is
 * not empty while it loads. A file that failed to load is the affair of the boundary of the frame.
 */
export function HomePage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  return (
    <Stack>
      <Title order={2}>{t('home.greeting', { name: me.data?.name ?? '' })}</Title>
      <Suspense
        fallback={
          <Center py="md">
            <Loader aria-label={t('app.loading')} />
          </Center>
        }
      >
        <TodayPage />
      </Suspense>
    </Stack>
  );
}
