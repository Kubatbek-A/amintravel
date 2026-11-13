import { useTranslation } from 'react-i18next';
import { MessagePage } from '../ui/message-page.js';

/** A section of the administrators, opened by someone else. */
export function ForbiddenPage() {
  const { t } = useTranslation();
  return <MessagePage title={t('errors.forbidden')} text={t('errors.forbiddenHint')} />;
}
