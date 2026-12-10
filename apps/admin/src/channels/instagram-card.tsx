import {
  ChannelsErrorCode,
  INSTAGRAM_RETURN_PARAM,
  type InstagramAccountState,
  type InstagramChannel,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Stack,
  Switch,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { IconBrandInstagram, IconRefresh } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import {
  useInstagram,
  useInstagramChange,
  useInstagramConnect,
  useInstagramDisconnect,
  useInstagramReturn,
} from './use-instagram.js';

const STATE_COLOR: Record<InstagramAccountState, string> = {
  none: 'gray',
  working: 'green',
  warning: 'yellow',
  reconnect: 'red',
  error: 'red',
  unavailable: 'red',
};

/** The refusals of the section by the API's code (ChannelsErrorCode). */
const ERROR_KEYS = [
  [ChannelsErrorCode.notConfigured, 'notConfigured'],
  [ChannelsErrorCode.unavailable, 'unavailable'],
  [ChannelsErrorCode.noAccount, 'noAccount'],
  [ChannelsErrorCode.alreadyConnected, 'alreadyConnected'],
  [ChannelsErrorCode.connectExpired, 'connectExpired'],
  [ChannelsErrorCode.connectRefused, 'connectRefused'],
] as const;

/** The text for a refused action of Instagram's card. */
export function instagramErrorMessage(error: unknown, t: TFunction): string {
  for (const [code, key] of ERROR_KEYS) {
    if (isApiRequestError(error, code)) return t(`channels.instagram.errors.${key}`);
  }
  return errorMessage(error, t);
}

/**
 * Back from Zernio's page (`/channels?igconnect=…`): the mark and what Zernio added to the address
 * are given to the server once, and the address is cleared — a reload asks nothing again.
 */
function useReturnFromZernio() {
  const [params, setParams] = useSearchParams();
  const finish = useInstagramReturn();
  const sent = useRef(false);
  const mark = params.get(INSTAGRAM_RETURN_PARAM);
  const { mutate } = finish;
  useEffect(() => {
    if (mark === null || sent.current) return;
    sent.current = true;
    const accountId = params.get('accountId');
    const error = params.get('error');
    mutate({
      mark,
      ...(accountId === null ? {} : { accountId }),
      ...(error === null ? {} : { error: error.slice(0, 200) }),
    });
    setParams({}, { replace: true });
  }, [mark, params, setParams, mutate]);
  return finish;
}

/** The disconnection is confirmed first: nothing of Instagram comes in or goes out after it. */
function DisconnectDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const disconnect = useInstagramDisconnect();
  return (
    <Modal opened onClose={onClose} title={t('channels.instagram.disconnect.title')}>
      <Stack>
        <Text>{t('channels.instagram.disconnect.message')}</Text>
        {disconnect.error && (
          <Alert color="red" role="alert">
            {instagramErrorMessage(disconnect.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('channels.instagram.disconnect.cancel')}
          </Button>
          <Button
            color="red"
            loading={disconnect.isPending}
            onClick={() => disconnect.mutate(undefined, { onSuccess: onClose })}
          >
            {t('channels.instagram.disconnect.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * «AI отвечает в Instagram» (stage 10, part 85), as «AI отвечает на этом номере» of WhatsApp: off —
 * the bot does not answer Instagram. Shown with or without an account: the switch is a setting.
 */
function AiSwitch({ channel }: { channel: InstagramChannel }) {
  const { t } = useTranslation();
  const change = useInstagramChange();
  return (
    <Stack gap="xs">
      <Switch
        label={t('channels.instagram.aiEnabled')}
        description={t('channels.instagram.aiEnabledHint')}
        checked={channel.aiEnabled}
        disabled={change.isPending}
        onChange={(event) => change.mutate({ aiEnabled: event.currentTarget.checked })}
      />
      {change.error && (
        <Alert color="red" role="alert">
          {instagramErrorMessage(change.error, t)}
        </Alert>
      )}
    </Stack>
  );
}

/** «Аккаунт @… · подключён … · подключил(а) …». */
function accountLine(channel: InstagramChannel, t: TFunction): string | null {
  if (channel.username === null) return null;
  return [
    t('channels.instagram.account', { username: channel.username }),
    channel.connectedAt === null
      ? null
      : t('channels.instagram.connectedAt', { date: formatDateTime(channel.connectedAt) }),
    channel.connectedBy === null
      ? null
      : t('channels.instagram.connectedBy', { name: channel.connectedBy }),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/**
 * Instagram in «Каналы» (stage 10, part 29), as WhatsApp's card: «Подключить» goes to Instagram's
 * page of consent (through Zernio) and back; the account, who connected it and when, its state and
 * Zernio's reason; «Переподключить» and «Отключить». Without Zernio on the server the card says so
 * and its buttons do nothing.
 */
export function InstagramCard() {
  const { t } = useTranslation();
  const instagram = useInstagram();
  const returned = useReturnFromZernio();
  const connect = useInstagramConnect();
  const [disconnecting, setDisconnecting] = useState(false);
  const channel = instagram.data;
  const go = (reconnect: boolean) =>
    connect.mutate(reconnect, {
      onSuccess: (answer) => {
        if (answer.authUrl !== null) window.location.assign(answer.authUrl);
      },
    });
  const line = channel === undefined ? null : accountLine(channel, t);
  return (
    <Card withBorder padding="lg">
      <Stack gap="md">
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={40} radius="xl" color="pink" variant="light">
            <IconBrandInstagram size={22} aria-hidden />
          </ThemeIcon>
          <Stack gap={2}>
            <Title order={3}>{t('channels.instagram.title')}</Title>
            {line !== null && (
              <Text size="sm" c="dimmed">
                {line}
              </Text>
            )}
          </Stack>
        </Group>
        {returned.isSuccess && (
          <Alert color="green" role="status">
            {t('channels.instagram.connected')}
          </Alert>
        )}
        {returned.error && (
          <Alert color="red" role="alert">
            {instagramErrorMessage(returned.error, t)}
          </Alert>
        )}
        {channel === undefined ? (
          instagram.isError ? (
            <Alert color="red" role="alert">
              {errorMessage(instagram.error, t)}
            </Alert>
          ) : (
            <Loader aria-label={t('app.loading')} />
          )
        ) : (
          <>
            {!channel.configured ? (
              <Alert color="gray">{t('channels.instagram.notConfigured')}</Alert>
            ) : (
              <>
                <Group gap="sm" align="center">
                  <Badge color={STATE_COLOR[channel.state]} variant="light" size="xl" radius="md">
                    {t(`channels.instagram.states.${channel.state}`)}
                  </Badge>
                </Group>
                <Text>{t(`channels.instagram.hints.${channel.state}`)}</Text>
                {channel.reason !== null && (
                  <Text size="sm" c="dimmed">
                    {t('channels.instagram.reason', { reason: channel.reason })}
                  </Text>
                )}
              </>
            )}
            <AiSwitch channel={channel} />
            {connect.error && (
              <Alert color="red" role="alert">
                {instagramErrorMessage(connect.error, t)}
              </Alert>
            )}
            <Group gap="sm">
              {channel.state === 'none' ? (
                <Button
                  disabled={!channel.configured}
                  loading={connect.isPending}
                  onClick={() => go(false)}
                >
                  {t('channels.instagram.actions.connect')}
                </Button>
              ) : (
                <>
                  <Button
                    variant={channel.state === 'reconnect' ? 'filled' : 'default'}
                    leftSection={<IconRefresh size={16} aria-hidden />}
                    loading={connect.isPending}
                    onClick={() => go(true)}
                  >
                    {t('channels.instagram.actions.reconnect')}
                  </Button>
                  <Button color="red" variant="light" onClick={() => setDisconnecting(true)}>
                    {t('channels.instagram.actions.disconnect')}
                  </Button>
                </>
              )}
            </Group>
            {channel.configured && (
              <Text size="sm" c="dimmed">
                {t(
                  channel.state === 'none'
                    ? 'channels.instagram.howTo'
                    : 'channels.instagram.otherAccount',
                )}
              </Text>
            )}
          </>
        )}
      </Stack>
      {disconnecting && <DisconnectDialog onClose={() => setDisconnecting(false)} />}
    </Card>
  );
}
