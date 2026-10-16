import type { SystemAlert } from '@amin/contracts';
import { Alert, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../format.js';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { alertsSystem } from '../i18n/ru-alerts-system.js';

/** The i18n namespace of the alerts of the platform: its texts come with this file. */
export const ALERTS_SYSTEM_NS = 'alertsSystem';

/** What stops the answers to customers or loses data: red; the rest orange. */
const RED: ReadonlySet<SystemAlert['kind']> = new Set([
  'whatsapp_down',
  'whatsapp_unpaired',
  'openai_quota',
  'openai_key',
  'queue_stuck',
  'disk_low',
  'backup_stale',
  'public_down',
]);

/** The texts of the alerts of the platform, added to the panel's i18next when first shown. */
function useSystemAlertsTranslation() {
  const { i18n } = useTranslation();
  if (!i18n.hasResourceBundle(DEFAULT_LANGUAGE, ALERTS_SYSTEM_NS)) {
    i18n.addResourceBundle(DEFAULT_LANGUAGE, ALERTS_SYSTEM_NS, alertsSystem);
  }
  return useTranslation(ALERTS_SYSTEM_NS);
}

/** The open alerts of the platform: what happened, what to do, since when (stage 6, part 2). */
export default function SystemAlertList({ alerts }: { alerts: readonly SystemAlert[] }) {
  const { t } = useSystemAlertsTranslation();
  return (
    <Stack gap="xs" mb="md">
      {alerts.map((alert) => (
        <Alert
          key={alert.kind}
          color={RED.has(alert.kind) ? 'red' : 'orange'}
          title={t(`titles.${alert.kind}`)}
        >
          <Text size="sm">{t(`actions.${alert.kind}`, { value: alert.value ?? 0 })}</Text>
          <Text size="xs" c="dimmed">
            {alert.code === null
              ? t('since', { date: formatDateTime(alert.since) })
              : t('sinceWithCode', { date: formatDateTime(alert.since), code: alert.code })}
          </Text>
        </Alert>
      ))}
    </Stack>
  );
}
