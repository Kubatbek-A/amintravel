import { Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { useCurrentManager } from '../auth/session.js';

export function HomePage() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  return <Title order={2}>{t('home.greeting', { name: me.data?.name ?? '' })}</Title>;
}
