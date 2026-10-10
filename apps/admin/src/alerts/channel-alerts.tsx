import type { Alert as ChannelAlert } from '@amin/contracts';
import { Alert, Anchor, Stack, Text } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { useAlerts } from './use-alerts.js';

const COLOR: Record<ChannelAlert['kind'], string> = {
  waha_unavailable: 'red',
  session_down: 'red',
  session_unpaired: 'red',
  restricted: 'orange',
  restarted: 'yellow',
  watchdog_silent: 'orange',
};

/** The sentence of an alert: what happened and what to do. */
function messageOf(alert: ChannelAlert, t: TFunction): string {
  const text = t(`alerts.kinds.${alert.kind}`);
  if (alert.kind === 'restricted') {
    return `${text} ${alert.until === null ? t('alerts.untilUnknown') : t('alerts.until', { date: formatDateTime(alert.until) })}`;
  }
  if (alert.kind === 'restarted' && alert.reason !== null) {
    return `${text} ${t(`alerts.reasons.${alert.reason}`)}`;
  }
  return text;
}

/**
 * The alerts of the channels above every page (spec, section 8: when WhatsApp does not work, the
 * people answering customers answer from the phone). Nothing while all is well, or while the alerts
 * cannot be read: the page itself is not held up by them. An administrator gets the way to
 * «Каналы».
 */
export function ChannelAlerts() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const alerts = useAlerts(
    me.data !== undefined && me.data !== null && !me.data.mustChangePassword,
  );
  const data = alerts.data;
  if (data === undefined || (data.alerts.length === 0 && data.heldMessages === 0)) return null;
  return (
    <Stack gap="xs" mb="md">
      {data.alerts.map((alert) => (
        <Alert key={alert.kind} color={COLOR[alert.kind]} title={t(`alerts.titles.${alert.kind}`)}>
          <Text size="sm">{messageOf(alert, t)}</Text>
          {alert.since !== null && (
            <Text size="xs" c="dimmed">
              {t('alerts.since', { date: formatDateTime(alert.since) })}
            </Text>
          )}
        </Alert>
      ))}
      {data.heldMessages > 0 && (
        <Text size="sm">{t('alerts.held', { count: data.heldMessages })}</Text>
      )}
      {me.data?.role === 'admin' && data.alerts.length > 0 && (
        <Anchor component={Link} to="/channels" size="sm">
          {t('alerts.openChannels')}
        </Anchor>
      )}
    </Stack>
  );
}
