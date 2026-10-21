import {
  WHATSAPP_ERASE_WORD,
  type WhatsAppChannel,
  type WhatsAppSessionState,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  Center,
  Group,
  Image,
  Loader,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { channelsErrorMessage } from '../channels/channels-error.js';
import {
  useWhatsApp,
  useWhatsAppAction,
  useWhatsAppErase,
  useWhatsAppLosses,
  useWhatsAppQr,
} from '../channels/use-whatsapp.js';
import { formatDateTime } from '../format.js';

const STATE_COLOR: Record<WhatsAppSessionState, string> = {
  none: 'gray',
  unavailable: 'red',
  STOPPED: 'gray',
  STARTING: 'blue',
  SCAN_QR_CODE: 'yellow',
  PASSKEY_REQUIRED: 'yellow',
  PASSKEY_CONFIRMATION_REQUIRED: 'yellow',
  WORKING: 'green',
  FAILED: 'red',
};

/** States from which «Подключить» starts the session (creating it first if WAHA has none). */
const STARTABLE: readonly WhatsAppSessionState[] = ['none', 'STOPPED', 'FAILED'];
/** States of a session WAHA has: it can be restarted and its number unlinked. */
const EXISTING: readonly WhatsAppSessionState[] = [
  'STOPPED',
  'STARTING',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
  'WORKING',
  'FAILED',
];

/** The QR code while the session waits for it, with what to do on the phone. */
function QrCode() {
  const { t } = useTranslation();
  const qr = useWhatsAppQr(true);
  return (
    <Stack gap="xs" align="flex-start">
      <Text>{t('channels.qr.howTo')}</Text>
      {qr.data !== undefined ? (
        <Image src={qr.data.image} alt={t('channels.qr.alt')} w={264} h={264} fit="contain" />
      ) : qr.isError ? (
        <Alert color="red" role="alert">
          {channelsErrorMessage(qr.error, t)}
        </Alert>
      ) : (
        <Loader aria-label={t('app.loading')} />
      )}
      <Text size="sm" c="dimmed">
        {t('channels.qr.refresh')}
      </Text>
    </Stack>
  );
}

/** The unlinking of the number is confirmed first: the phone's own WhatsApp drops the device. */
function UnlinkDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const action = useWhatsAppAction();
  return (
    <Modal opened onClose={onClose} title={t('channels.unlink.title')}>
      <Stack>
        <Text>{t('channels.unlink.message')}</Text>
        {action.error && (
          <Alert color="red" role="alert">
            {channelsErrorMessage(action.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('channels.unlink.cancel')}
          </Button>
          <Button
            color="red"
            loading={action.isPending}
            onClick={() => action.mutate('logout', { onSuccess: onClose })}
          >
            {t('channels.unlink.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * «Отвязать и стереть данные WAHA» (stage 6, part 5) is confirmed by typing the word: WAHA's copy of
 * the number's messages, chats and contacts on the server cannot be brought back. The server checks
 * the word too.
 */
function EraseDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const erase = useWhatsAppErase();
  const [typed, setTyped] = useState('');
  const confirmed = typed.trim().toLowerCase() === WHATSAPP_ERASE_WORD;
  return (
    <Modal opened onClose={onClose} title={t('channels.erase.title')}>
      <Stack>
        <Text>{t('channels.erase.message')}</Text>
        <TextInput
          label={t('channels.erase.confirmLabel', { word: WHATSAPP_ERASE_WORD })}
          value={typed}
          onChange={(event) => setTyped(event.currentTarget.value)}
          data-autofocus
        />
        {erase.error && (
          <Alert color="red" role="alert">
            {channelsErrorMessage(erase.error, t)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('channels.erase.cancel')}
          </Button>
          <Button
            color="red"
            disabled={!confirmed}
            loading={erase.isPending}
            onClick={() => erase.mutate(typed, { onSuccess: onClose })}
          >
            {t('channels.erase.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * Messages of the listed chats lost within the last day (stage 3, part 4c): «Обновить» in the
 * «Диалоги» section brings them back. Nothing while there are none, or the count did not load.
 */
function LostMessagesNotice() {
  const { t } = useTranslation();
  const losses = useWhatsAppLosses();
  const count = losses.data?.lostMessages ?? 0;
  if (count === 0) return null;
  return (
    <Alert color="orange" role="status">
      {t('channels.whatsapp.lostMessages', { count })}
    </Alert>
  );
}

function WhatsAppCard({ channel }: { channel: WhatsAppChannel }) {
  const { t } = useTranslation();
  const action = useWhatsAppAction();
  const [unlinking, setUnlinking] = useState(false);
  const [erasing, setErasing] = useState(false);
  const { session } = channel;
  return (
    <Card withBorder padding="lg">
      <Stack>
        <Group justify="space-between">
          <Title order={3}>{t('channels.whatsapp.title')}</Title>
          {channel.configured && (
            <Badge color={STATE_COLOR[session]} variant="light">
              {t(`channels.states.${session}`)}
            </Badge>
          )}
        </Group>
        {!channel.configured ? (
          <Alert color="gray">{t('channels.whatsapp.notConfigured')}</Alert>
        ) : (
          <>
            <Text>{t(`channels.hints.${session}`)}</Text>
            {channel.connectedAt !== null && (
              <Text size="sm" c="dimmed">
                {t('channels.whatsapp.connectedAt', { date: formatDateTime(channel.connectedAt) })}
              </Text>
            )}
            <LostMessagesNotice />
            {session === 'SCAN_QR_CODE' && <QrCode />}
            {action.error && (
              <Alert color="red" role="alert">
                {channelsErrorMessage(action.error, t)}
              </Alert>
            )}
            <Group>
              {STARTABLE.includes(session) && (
                <Button loading={action.isPending} onClick={() => action.mutate('start')}>
                  {t('channels.actions.start')}
                </Button>
              )}
              {EXISTING.includes(session) && (
                <Button
                  variant="default"
                  loading={action.isPending}
                  onClick={() => action.mutate('restart')}
                >
                  {t('channels.actions.restart')}
                </Button>
              )}
              {EXISTING.includes(session) && (
                <Button color="red" variant="light" onClick={() => setUnlinking(true)}>
                  {t('channels.actions.unlink')}
                </Button>
              )}
              {EXISTING.includes(session) && (
                <Button color="red" variant="outline" onClick={() => setErasing(true)}>
                  {t('channels.actions.erase')}
                </Button>
              )}
            </Group>
          </>
        )}
      </Stack>
      {unlinking && <UnlinkDialog onClose={() => setUnlinking(false)} />}
      {erasing && <EraseDialog onClose={() => setErasing(false)} />}
    </Card>
  );
}

/**
 * The «Каналы» section (spec, section 9): the state of WhatsApp, the QR code to pair the number,
 * restart and unlinking. Administrators only; loaded on first visit (app.tsx). While the session
 * is starting or waits for the QR code the state refreshes itself (useWhatsApp).
 */
export function ChannelsPage() {
  const { t } = useTranslation();
  const whatsapp = useWhatsApp();

  if (whatsapp.data === undefined && !whatsapp.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (whatsapp.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(whatsapp.error, t)}
        </Alert>
        <Button onClick={() => void whatsapp.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('channels.title')}</Title>
        <Text c="dimmed">{t('channels.intro')}</Text>
      </Stack>
      <WhatsAppCard channel={whatsapp.data} />
    </Stack>
  );
}
