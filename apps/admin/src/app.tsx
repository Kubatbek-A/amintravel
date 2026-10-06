import '@mantine/core/styles.css';
import { MantineProvider, Title } from '@mantine/core';
import type { i18n } from 'i18next';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { theme } from './theme.js';

function Home() {
  const { t } = useTranslation();
  return <Title order={1}>{t('app.name')}</Title>;
}

export interface AppProps {
  i18n: i18n;
}

/** The whole admin panel: providers around the pages. */
export function App({ i18n }: AppProps) {
  return (
    <I18nextProvider i18n={i18n}>
      <MantineProvider theme={theme}>
        <Home />
      </MantineProvider>
    </I18nextProvider>
  );
}
