import { isSettingKey, SETTING_GROUPS, type SettingKey, type SettingView } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDateTime } from '../format.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import {
  formatSettingValue,
  groupLabel,
  isEditable,
  settingHint,
  settingLabel,
} from '../settings/setting-text.js';
import { settingsErrorMessage } from '../settings/settings-error.js';
import { SettingsHistory } from '../settings/settings-history.js';
import { useResetSetting, useSettings } from '../settings/use-settings.js';

type KnownSetting = SettingView & { key: SettingKey };

/** The settings the panel knows; one the server has and the panel does not waits for a reload. */
const isKnown = (setting: SettingView): setting is KnownSetting => isSettingKey(setting.key);

/** What is stored: changed by whom and when, or a stored value the code no longer accepts. */
function SettingState({ setting }: { setting: KnownSetting }) {
  const { t } = useTranslation();
  if (setting.storedValueIgnored) {
    return (
      <Badge color="red" variant="light">
        {t('settings.storedValueIgnored')}
      </Badge>
    );
  }
  if (!setting.overridden) return <Text c="dimmed">{t('settings.byDefault')}</Text>;
  return (
    <Stack gap={2}>
      <Badge color="blue" variant="light">
        {t('settings.overridden')}
      </Badge>
      {setting.updatedAt !== null && (
        <Text size="xs" c="dimmed">
          {setting.updatedBy === null
            ? formatDateTime(setting.updatedAt)
            : t('settings.changedBy', {
                date: formatDateTime(setting.updatedAt),
                name: setting.updatedBy,
              })}
        </Text>
      )}
    </Stack>
  );
}

/** The «Настройки» section: the settings by group, and the history of their changes. */
export function SettingsPage() {
  const { t } = useTranslation();
  const settings = useSettings();
  const reset = useResetSetting();
  const [editing, setEditing] = useState<KnownSetting>();

  // Only a list that never loaded blocks the page: a failed background refresh keeps it.
  if (settings.data === undefined && !settings.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (settings.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
        <Button onClick={() => void settings.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const known = settings.data.filter(isKnown);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('settings.title')}</Title>
        <Text c="dimmed">{t('settings.intro')}</Text>
      </Stack>
      {reset.error && (
        <Alert color="red" role="alert" withCloseButton onClose={() => reset.reset()}>
          {settingsErrorMessage(reset.error, t)}
        </Alert>
      )}
      {SETTING_GROUPS.map((group) => (
        <Stack key={group} gap="xs">
          <Title order={3}>{groupLabel(group, t)}</Title>
          <Table.ScrollContainer minWidth={720}>
            <Table striped aria-label={groupLabel(group, t)}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('settings.setting')}</Table.Th>
                  <Table.Th>{t('settings.value')}</Table.Th>
                  <Table.Th>{t('settings.default')}</Table.Th>
                  <Table.Th>{t('settings.state')}</Table.Th>
                  <Table.Th>{t('settings.actions')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {known
                  .filter((setting) => setting.group === group)
                  .map((setting) => (
                    <Table.Tr key={setting.key}>
                      <Table.Td>
                        <Text>{settingLabel(setting.key, t)}</Text>
                        <Text size="xs" c="dimmed">
                          {settingHint(setting.key, t)}
                        </Text>
                      </Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.value, t)}</Table.Td>
                      <Table.Td>{formatSettingValue(setting.input, setting.default, t)}</Table.Td>
                      <Table.Td>
                        <SettingState setting={setting} />
                      </Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          {isEditable(setting.input) ? (
                            <Button size="xs" variant="subtle" onClick={() => setEditing(setting)}>
                              {t('settings.edit.open')}
                            </Button>
                          ) : (
                            <Text size="xs" c="dimmed">
                              {t('settings.edit.later')}
                            </Text>
                          )}
                          {(setting.overridden || setting.storedValueIgnored) && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="red"
                              loading={reset.isPending && reset.variables === setting.key}
                              onClick={() => reset.mutate(setting.key)}
                            >
                              {t('settings.reset')}
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Stack>
      ))}
      <SettingsHistory />
      {editing && (
        <EditSettingDialog
          key={editing.key}
          setting={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Stack>
  );
}
