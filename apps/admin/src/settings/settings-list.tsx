import type { SettingKey, SettingView } from '@amin/contracts';
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Modal,
  Stack,
  Switch,
  Table,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { IconPencil } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../format.js';
import { settingsErrorMessage } from './settings-error.js';
import { formatSettingValue, settingHint, settingLabel } from './setting-text.js';
import { useUpdateSetting } from './use-settings.js';

export type KnownSetting = SettingView & { key: SettingKey };

/**
 * The switches that are not flipped in the row: switching them on asks to confirm first (the edit
 * dialog does it). «Отвечать всем» makes the AI answer every chat of the number.
 */
export const CONFIRMED_SWITCHES: ReadonlySet<SettingKey> = new Set(['whatsapp.answerAll']);

/** The mark of a row: changed by whom and when, or a stored value the code no longer accepts. */
function Changed({ setting }: { setting: KnownSetting }) {
  const { t } = useTranslation();
  if (setting.storedValueIgnored) {
    return (
      <Badge color="red" variant="light" title={t('settings.storedValueIgnored')}>
        {t('settings.ignored')}
      </Badge>
    );
  }
  if (!setting.overridden) return null;
  const by =
    setting.updatedAt === null
      ? undefined
      : setting.updatedBy === null
        ? formatDateTime(setting.updatedAt)
        : t('settings.changedBy', {
            date: formatDateTime(setting.updatedAt),
            name: setting.updatedBy,
          });
  return (
    <Tooltip label={by} disabled={by === undefined}>
      <Badge color="blue" variant="light">
        {t('settings.overridden')}
      </Badge>
    </Tooltip>
  );
}

/**
 * The switches whose switching off asks first: the AI stops answering every customer, the voice
 * messages or the photos stop being read.
 */
const CONFIRMED_OFF: ReadonlySet<SettingKey> = new Set([
  'ai.enabled',
  'media.voiceEnabled',
  'media.photoEnabled',
]);

/**
 * A switch flipped in its row: one request, the list reads itself again; a refusal is told under
 * it. Switching off one of CONFIRMED_OFF asks first.
 */
function InlineSwitch({ setting, label }: { setting: KnownSetting; label: string }) {
  const { t } = useTranslation();
  const update = useUpdateSetting();
  const [asking, setAsking] = useState(false);
  const on = update.isPending ? update.variables.value === true : setting.value === true;
  const send = (value: boolean) => update.mutate({ key: setting.key, value });
  return (
    <Stack gap={4}>
      <Switch
        aria-label={label}
        checked={on}
        disabled={update.isPending}
        onChange={(event) => {
          const value = event.currentTarget.checked;
          if (!value && CONFIRMED_OFF.has(setting.key)) setAsking(true);
          else send(value);
        }}
      />
      {update.isError && (
        <Text size="xs" c="red" role="alert">
          {settingsErrorMessage(update.error, t)}
        </Text>
      )}
      <Modal
        opened={asking}
        onClose={() => setAsking(false)}
        title={t('settings.confirmOff.title', { name: label })}
      >
        <Text size="sm">{t('settings.confirmOff.text')}</Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setAsking(false)}>
            {t('settings.confirmOff.cancel')}
          </Button>
          <Button
            color="red"
            onClick={() => {
              setAsking(false);
              send(false);
            }}
          >
            {t('settings.confirmOff.confirm')}
          </Button>
        </Group>
      </Modal>
    </Stack>
  );
}

/**
 * The settings of a group as one table (stage 9, part 2): the name with its explanation under it,
 * the value — a switch flipped in place, unless it asks to confirm —, «изменено» only when the value
 * is not the default (the default is in the tip of the value and in the dialog), and the pencil
 * that opens the dialog of the setting, where it is also reset. `focus` — the row a search of the
 * settings led to, marked.
 */
export function SettingsList({
  settings,
  label,
  onEdit,
  focus,
}: {
  settings: readonly KnownSetting[];
  label: string;
  onEdit: (setting: KnownSetting) => void;
  focus?: string | null;
}) {
  const { t } = useTranslation();
  return (
    <Table aria-label={label} verticalSpacing="sm" highlightOnHover={false}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{t('settings.setting')}</Table.Th>
          <Table.Th w="34%">{t('settings.value')}</Table.Th>
          <Table.Th w={110} />
          <Table.Th w={52}>
            <VisuallyHidden>{t('settings.actions')}</VisuallyHidden>
          </Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {settings.map((setting) => {
          const name = settingLabel(setting.key, t);
          const inline = setting.input.kind === 'switch' && !CONFIRMED_SWITCHES.has(setting.key);
          return (
            <Table.Tr
              key={setting.key}
              id={`setting-${setting.key}`}
              bg={focus === setting.key ? 'var(--mantine-color-yellow-light)' : undefined}
            >
              <Table.Td>
                <Stack gap={2}>
                  <Text size="sm" fw={500}>
                    {name}
                  </Text>
                  <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>
                    {settingHint(setting.key, t)}
                  </Text>
                </Stack>
              </Table.Td>
              <Table.Td
                title={t('settings.defaultIs', {
                  value: formatSettingValue(setting.input, setting.default, t),
                })}
              >
                {inline ? (
                  <InlineSwitch setting={setting} label={name} />
                ) : (
                  <Text size="sm" style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-line' }}>
                    {formatSettingValue(setting.input, setting.value, t)}
                  </Text>
                )}
              </Table.Td>
              <Table.Td>
                <Changed setting={setting} />
              </Table.Td>
              <Table.Td>
                <Group justify="flex-end">
                  <Tooltip label={t('settings.edit.open')}>
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      aria-label={t('settings.edit.open')}
                      onClick={() => onEdit(setting)}
                      data-setting-edit
                    >
                      <IconPencil size={16} aria-hidden />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              </Table.Td>
            </Table.Tr>
          );
        })}
      </Table.Tbody>
    </Table>
  );
}
