import type { Alert as ChannelAlert } from '@amin/contracts';
import { Anchor } from '@mantine/core';
import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useCurrentManager } from '../auth/session.js';
import { formatDateTime } from '../format.js';
import { showNotification } from '../realtime/notifications.js';
import { AlertRow } from './alert-row.js';
import { useAlerts } from './use-alerts.js';

const COLOR: Record<ChannelAlert['kind'], string> = {
  waha_unavailable: 'red',
  session_down: 'red',
  session_unpaired: 'red',
  restricted: 'orange',
  restarted: 'yellow',
  watchdog_silent: 'orange',
  instagram_unpaired: 'red',
  instagram_reconnect: 'red',
};

/** The title of an alert; with two numbers of WhatsApp — the number's name first (part 54). */
function titleOf(alert: ChannelAlert, t: TFunction): string {
  const title = t(`alerts.titles.${alert.kind}`);
  return alert.number === undefined
    ? title
    : t('alerts.ofNumber', { name: alert.number.name, title });
}

/** One alert of one number: its kind and the number it is about. */
const keyOf = (alert: ChannelAlert) => `${alert.kind}:${alert.number?.id ?? 0}`;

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
 * A notification of the browser for each alert that appears while the tab is hidden (spec, section
 * 9: a failure of a channel is told by the browser too). Not for the alerts in force when the
 * panel opens: the page shows those.
 */
function useAlertNotifications(alerts: readonly ChannelAlert[] | undefined) {
  const { t } = useTranslation();
  const known = useRef<ReadonlySet<string> | undefined>(undefined);
  useEffect(() => {
    if (alerts === undefined) return;
    const kinds = new Set(alerts.map(keyOf));
    if (known.current !== undefined) {
      for (const alert of alerts) {
        if (known.current.has(keyOf(alert))) continue;
        showNotification(titleOf(alert, t), {
          body: t('realtime.alertBody'),
          tag: `alert-${keyOf(alert)}`,
        });
      }
    }
    known.current = kinds;
  }, [alerts, t]);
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
  useAlertNotifications(data?.alerts);
  if (data === undefined || (data.alerts.length === 0 && data.heldMessages === 0)) return null;
  const admin = me.data?.role === 'admin';
  return (
    <>
      {data.alerts.map((alert, index) => (
        <AlertRow
          key={keyOf(alert)}
          color={COLOR[alert.kind]}
          title={titleOf(alert, t)}
          since={
            alert.since === null
              ? undefined
              : t('alerts.since', { date: formatDateTime(alert.since) })
          }
          action={
            admin && index === 0 ? (
              <Anchor component={Link} to="/channels" size="sm">
                {t('alerts.openChannels')}
              </Anchor>
            ) : undefined
          }
        >
          {messageOf(alert, t)}
        </AlertRow>
      ))}
      {data.heldMessages > 0 && (
        <AlertRow color="gray">{t('alerts.held', { count: data.heldMessages })}</AlertRow>
      )}
    </>
  );
}
