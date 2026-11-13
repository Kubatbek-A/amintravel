import { useTranslation } from 'react-i18next';
import { MessagePage } from '../ui/message-page.js';

/** An address the panel does not have. */
export function NotFoundPage() {
  const { t } = useTranslation();
  return <MessagePage title={t('errors.notFound')} />;
}
