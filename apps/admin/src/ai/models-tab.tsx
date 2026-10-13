import { isSettingKey, SETTING_KEYS, type SettingKey, type SettingView } from '@amin/contracts';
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
import { formatDecimal } from '../format.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import { formatSettingValue, settingHint, settingLabel } from '../settings/setting-text.js';
import { useSettings } from '../settings/use-settings.js';
import { useModels } from './use-ai.js';

type KnownSetting = SettingView & { key: SettingKey };

/** The settings this tab changes: those of the groups «AI» and «Темп ответа», in their order. */
const AI_SETTINGS = SETTING_KEYS.filter((key) => key.startsWith('ai.') || key.startsWith('pace.'));

const dollars = (value: number): string => `$${formatDecimal(value, 3)}`;

/** The models of the code with their prices; the one in use is marked. */
function Models({ current }: { current: unknown }) {
  const { t } = useTranslation();
  const models = useModels();
  if (models.data === undefined && !models.isError) {
    return (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (models.data === undefined) {
    return (
      <Alert color="red" role="alert">
        {errorMessage(models.error, t)}
      </Alert>
    );
  }
  return (
    <Table.ScrollContainer minWidth={760}>
      <Table striped aria-label={t('ai.models.table')}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('ai.models.model')}</Table.Th>
            <Table.Th>{t('ai.models.input')}</Table.Th>
            <Table.Th>{t('ai.models.cachedInput')}</Table.Th>
            <Table.Th>{t('ai.models.cacheWrite')}</Table.Th>
            <Table.Th>{t('ai.models.output')}</Table.Th>
            <Table.Th>{t('ai.models.efforts')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {models.data.models.map((model) => (
            <Table.Tr key={model.id}>
              <Table.Td>
                <Group gap={6}>
                  <Text size="sm" fw={600}>
                    {model.name}
                  </Text>
                  {model.id === current && (
                    <Badge size="sm" variant="light" color="green">
                      {t('ai.models.inUse')}
                    </Badge>
                  )}
                  {model.id === models.data.defaultModel && (
                    <Badge size="sm" variant="outline" color="gray">
                      {t('ai.models.default')}
                    </Badge>
                  )}
                </Group>
                <Text size="xs" c="dimmed">
                  {model.id}
                </Text>
              </Table.Td>
              <Table.Td>{dollars(model.prices.input)}</Table.Td>
              <Table.Td>{dollars(model.prices.cachedInput)}</Table.Td>
              <Table.Td>{dollars(model.prices.cacheWrite)}</Table.Td>
              <Table.Td>{dollars(model.prices.output)}</Table.Td>
              <Table.Td>{model.efforts.join(', ')}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

/**
 * The model and the settings of the AI (spec, section 4 «Настройки»: the model is chosen from the
 * list of the code, whose prices the administrator sees; stage 4, part 5): the models with their
 * prices for a million tokens, then the settings of the groups «AI» and «Темп ответа» with the same
 * dialog as in «Настройки», which keep their history there.
 */
export function ModelsTab() {
  const { t } = useTranslation();
  const settings = useSettings();
  const [editing, setEditing] = useState<KnownSetting>();
  const known = (settings.data ?? []).filter(
    (setting): setting is KnownSetting =>
      isSettingKey(setting.key) && AI_SETTINGS.includes(setting.key),
  );
  const model = known.find((setting) => setting.key === 'ai.model')?.value;
  return (
    <Stack>
      <Title order={3}>{t('ai.models.title')}</Title>
      <Text size="sm" c="dimmed">
        {t('ai.models.intro')}
      </Text>
      <Models current={model} />
      <Title order={3}>{t('ai.settings.title')}</Title>
      <Text size="sm" c="dimmed">
        {t('ai.settings.intro')}
      </Text>
      {settings.data === undefined && !settings.isError && (
        <Center py="md">
          <Loader aria-label={t('app.loading')} />
        </Center>
      )}
      {settings.isError && settings.data === undefined && (
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
      )}
      {known.length > 0 && (
        <Table.ScrollContainer minWidth={640}>
          <Table striped aria-label={t('ai.settings.table')}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('settings.setting')}</Table.Th>
                <Table.Th>{t('settings.value')}</Table.Th>
                <Table.Th>{t('settings.actions')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {known.map((setting) => (
                <Table.Tr key={setting.key}>
                  <Table.Td>
                    <Text size="sm">{settingLabel(setting.key, t)}</Text>
                    <Text size="xs" c="dimmed">
                      {settingHint(setting.key, t)}
                    </Text>
                  </Table.Td>
                  <Table.Td>{formatSettingValue(setting.input, setting.value, t)}</Table.Td>
                  <Table.Td>
                    <Button size="xs" variant="subtle" onClick={() => setEditing(setting)}>
                      {t('settings.edit.open')}
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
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
