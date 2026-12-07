import type { SystemAlert } from '@amin/contracts';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../format.js';
import { DEFAULT_LANGUAGE } from '../i18n/i18n.js';
import { alertsSystem } from '../i18n/ru-alerts-system.js';
import { AlertRow } from './alert-row.js';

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

/** The mark of a finding of the second number of WhatsApp in a code (stage 10, part 54). */
const SECOND_NUMBER = 'n2:';

/**
 * Whether the alert is the second number's, and its code as said: without the mark, none when it
 * is only the kind repeated.
 */
function numberOf(alert: SystemAlert): { second: boolean; code: string | null } {
  if (alert.code === null || !alert.code.startsWith(SECOND_NUMBER)) {
    return { second: false, code: alert.code };
  }
  const code = alert.code.slice(SECOND_NUMBER.length);
  return { second: true, code: code === alert.kind ? null : code };
}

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
    <>
      {alerts.map((alert) => {
        const { second, code } = numberOf(alert);
        const title = t(`titles.${alert.kind}`);
        return (
          <AlertRow
            key={alert.kind}
            color={RED.has(alert.kind) ? 'red' : 'orange'}
            title={second ? t('secondNumber', { title }) : title}
            since={
              code === null
                ? t('since', { date: formatDateTime(alert.since) })
                : t('sinceWithCode', { date: formatDateTime(alert.since), code })
            }
          >
            {t(`actions.${alert.kind}`, { value: alert.value ?? 0 })}
          </AlertRow>
        );
      })}
    </>
  );
}
