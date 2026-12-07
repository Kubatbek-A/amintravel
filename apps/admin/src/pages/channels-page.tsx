import {
  WHATSAPP_ACCOUNT_NAME_MAX,
  WHATSAPP_ERASE_WORD,
  type WhatsAppAccountId,
  type WhatsAppChannel,
  type WhatsAppSessionState,
} from '@amin/contracts';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Center,
  Collapse,
  Group,
  Image,
  Loader,
  Modal,
  Paper,
  Stack,
  Switch,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  UnstyledButton,
} from '@mantine/core';
import {
  IconAlertTriangle,
  IconBrandWhatsapp,
  IconChevronDown,
  IconChevronUp,
  IconRefresh,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { channelsErrorMessage } from '../channels/channels-error.js';
import {
  useWhatsApp,
  useWhatsAppAccountChange,
  useWhatsAppAction,
  useWhatsAppErase,
  useWhatsAppLosses,
  useWhatsAppQr,
} from '../channels/use-whatsapp.js';
import { InstagramCard } from '../channels/instagram-card.js';
import { formatDateTime } from '../format.js';
import { Page } from '../ui/page.js';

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
function QrCode({ account }: { account: WhatsAppAccountId }) {
  const { t } = useTranslation();
  const qr = useWhatsAppQr(account, true);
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
function UnlinkDialog({ account, onClose }: { account: WhatsAppAccountId; onClose: () => void }) {
  const { t } = useTranslation();
  const action = useWhatsAppAction(account);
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
function EraseDialog({ account, onClose }: { account: WhatsAppAccountId; onClose: () => void }) {
  const { t } = useTranslation();
  const erase = useWhatsAppErase(account);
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

/**
 * The name of the number for the managers and «AI отвечает на этом номере» (stage 10, part 54):
 * each saved on its own; an error stays on this card.
 */
function NumberSettings({ channel }: { channel: WhatsAppChannel }) {
  const { t } = useTranslation();
  const change = useWhatsAppAccountChange(channel.account);
  const [name, setName] = useState(channel.name);
  const trimmed = name.trim();
  return (
    <Stack gap="xs">
      <Group gap="sm" align="flex-end" wrap="wrap">
        <TextInput
          label={t('channels.whatsapp.nameLabel')}
          description={t('channels.whatsapp.nameHint')}
          value={name}
          maxLength={WHATSAPP_ACCOUNT_NAME_MAX}
          onChange={(event) => setName(event.currentTarget.value)}
          style={{ flex: '1 1 240px' }}
        />
        <Button
          variant="default"
          disabled={trimmed === '' || trimmed === channel.name}
          loading={change.isPending && change.variables?.name !== undefined}
          onClick={() => change.mutate({ name: trimmed })}
        >
          {t('channels.whatsapp.nameSave')}
        </Button>
      </Group>
      <Switch
        label={t('channels.whatsapp.aiEnabled')}
        description={t('channels.whatsapp.aiEnabledHint')}
        checked={channel.aiEnabled}
        disabled={change.isPending}
        onChange={(event) => change.mutate({ aiEnabled: event.currentTarget.checked })}
      />
      {change.error && (
        <Alert color="red" role="alert">
          {channelsErrorMessage(change.error, t)}
        </Alert>
      )}
    </Stack>
  );
}

function WhatsAppCard({ channel }: { channel: WhatsAppChannel }) {
  const { t } = useTranslation();
  const action = useWhatsAppAction(channel.account);
  const [unlinking, setUnlinking] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [danger, setDanger] = useState(false);
  const { session } = channel;
  const existing = EXISTING.includes(session);
  return (
    <Card withBorder padding="lg">
      <Stack gap="md">
        <Group justify="space-between" align="flex-start" wrap="wrap">
          <Group gap="sm" wrap="nowrap">
            <ThemeIcon size={40} radius="xl" color="green" variant="light">
              <IconBrandWhatsapp size={22} aria-hidden />
            </ThemeIcon>
            <Stack gap={2}>
              <Title order={3}>{t('channels.whatsapp.titleOf', { name: channel.name })}</Title>
              {channel.configured && channel.connectedAt !== null && (
                <Text size="sm" c="dimmed">
                  {t('channels.whatsapp.connectedAt', {
                    date: formatDateTime(channel.connectedAt),
                  })}
                </Text>
              )}
            </Stack>
          </Group>
          <Anchor component={Link} to="/settings/whatsapp" size="sm">
            {t('channels.settingsLink')}
          </Anchor>
        </Group>
        {!channel.configured ? (
          <Alert color="gray">{t('channels.whatsapp.notConfigured')}</Alert>
        ) : (
          <>
            <Group gap="sm" align="center">
              <Badge color={STATE_COLOR[session]} variant="light" size="xl" radius="md">
                {t(`channels.states.${session}`)}
              </Badge>
            </Group>
            <Text>
              {!channel.available
                ? t('channels.whatsapp.secondLater')
                : channel.account !== 1 && session === 'none'
                  ? t('channels.whatsapp.secondNotAdded')
                  : t(`channels.hints.${session}`)}
            </Text>
            {/* The count is of both numbers together: shown once, on the first. */}
            {channel.account === 1 && <LostMessagesNotice />}
            {session === 'SCAN_QR_CODE' && <QrCode account={channel.account} />}
            {action.error && (
              <Alert color="red" role="alert">
                {channelsErrorMessage(action.error, t)}
              </Alert>
            )}
            <Group gap="sm">
              {STARTABLE.includes(session) && (
                // The second number works from the next release (stage 10, part 54).
                <Button
                  loading={action.isPending}
                  disabled={!channel.available}
                  onClick={() => action.mutate('start')}
                >
                  {t('channels.actions.start')}
                </Button>
              )}
              {existing && (
                <Button
                  variant="default"
                  leftSection={<IconRefresh size={16} aria-hidden />}
                  loading={action.isPending}
                  onClick={() => action.mutate('restart')}
                >
                  {t('channels.actions.restart')}
                </Button>
              )}
            </Group>
            <NumberSettings channel={channel} />
            {existing && (
              <Paper withBorder p="sm" bg="var(--mantine-color-red-light)">
                <UnstyledButton
                  w="100%"
                  aria-expanded={danger}
                  onClick={() => setDanger((value) => !value)}
                >
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="xs" wrap="nowrap">
                      <IconAlertTriangle size={18} aria-hidden color="var(--mantine-color-red-6)" />
                      <Text fw={600} c="red.8">
                        {t('channels.danger.title')}
                      </Text>
                    </Group>
                    {danger ? (
                      <IconChevronUp size={18} aria-hidden />
                    ) : (
                      <IconChevronDown size={18} aria-hidden />
                    )}
                  </Group>
                </UnstyledButton>
                <Collapse expanded={danger}>
                  <Stack gap="xs" pt="sm">
                    <Text size="sm">{t('channels.danger.hint')}</Text>
                    <Group gap="sm">
                      <Button color="red" variant="light" onClick={() => setUnlinking(true)}>
                        {t('channels.actions.unlink')}
                      </Button>
                      <Button color="red" variant="outline" onClick={() => setErasing(true)}>
                        {t('channels.actions.erase')}
                      </Button>
                    </Group>
                  </Stack>
                </Collapse>
              </Paper>
            )}
          </>
        )}
      </Stack>
      {unlinking && <UnlinkDialog account={channel.account} onClose={() => setUnlinking(false)} />}
      {erasing && <EraseDialog account={channel.account} onClose={() => setErasing(false)} />}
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

  if (whatsapp.data === undefined) {
    return (
      <Page title={t('channels.title')} description={t('channels.intro')}>
        <Stack gap="lg">
          {whatsapp.isError ? (
            <Stack align="flex-start">
              <Alert color="red" role="alert">
                {errorMessage(whatsapp.error, t)}
              </Alert>
              <Button onClick={() => void whatsapp.refetch()}>{t('errors.retry')}</Button>
            </Stack>
          ) : (
            <Center py="xl">
              <Loader aria-label={t('app.loading')} />
            </Center>
          )}
          {/* Instagram does not wait for WhatsApp: the return from Zernio is taken in at once. */}
          <InstagramCard />
        </Stack>
      </Page>
    );
  }
  return (
    <Page title={t('channels.title')} description={t('channels.intro')}>
      <Stack gap="lg">
        {/* Two numbers (stage 10, part 54): a card each, its own buttons and errors. */}
        {whatsapp.data.accounts.map((channel) => (
          <WhatsAppCard key={channel.account} channel={channel} />
        ))}
        {/* Instagram through Zernio (stage 10, part 29): its own state, its own errors. */}
        <InstagramCard />
      </Stack>
    </Page>
  );
}
