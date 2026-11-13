import { isSettingKey, SETTING_KEYS, type SettingKey } from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Center,
  Group,
  Loader,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { formatDecimal } from '../format.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import { type KnownSetting, SettingsList } from '../settings/settings-list.js';
import { useSettings } from '../settings/use-settings.js';
import { useModels } from './use-ai.js';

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
    <Table.ScrollContainer minWidth={640}>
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

/** The sections of the settings of the AI, each with its keys in order (stage 9, part 2). */
const SECTIONS = [
  {
    key: 'answers',
    keys: [
      'ai.enabled',
      'ai.contextMessages',
      'ai.maxToolSteps',
      'ai.seasonNotes',
      'ai.stoppedDestinations',
    ],
  },
  { key: 'model', keys: ['ai.model', 'ai.effort', 'ai.dailyBudgetUsd'] },
  { key: 'pace', keys: [] },
  { key: 'media', keys: [] },
] as const satisfies readonly { key: string; keys: readonly SettingKey[] }[];
type SectionKey = (typeof SECTIONS)[number]['key'];

/** The section of a setting of the AI: as listed, else by its group. */
function sectionOf(key: SettingKey): SectionKey | undefined {
  const listed = SECTIONS.find((section) => (section.keys as readonly SettingKey[]).includes(key));
  if (listed !== undefined) return listed.key;
  if (key.startsWith('pace.')) return 'pace';
  if (key.startsWith('media.')) return 'media';
  if (key.startsWith('ai.')) return 'answers';
  return undefined;
}

/** The order of a key in its section: as listed, the others after them in the order of the code. */
const rank = (key: SettingKey): number => {
  for (const section of SECTIONS) {
    const index = (section.keys as readonly SettingKey[]).indexOf(key);
    if (index >= 0) return index;
  }
  return 100 + SETTING_KEYS.indexOf(key);
};

/**
 * The settings of the AI in one place (spec, section 4 «Настройки»; stage 9, part 2): every setting
 * of the groups «AI», «Темп ответа» and «Медиа» — in four sections, «Ответы AI», «Модель и расход»
 * with the models of the code and their prices, «Темп ответа», «Голосовые и фото». The page
 * «Настройки» no longer has them; their changes still go to its history.
 */
export function ModelsTab() {
  const { t } = useTranslation();
  const settings = useSettings();
  const [params] = useSearchParams();
  // The setting a search of «Настройки» led to (stage 9, part 2): marked, and scrolled to.
  const focus = params.get('focus');
  useEffect(() => {
    if (focus === null) return;
    document.getElementById(`setting-${focus}`)?.scrollIntoView({ block: 'center' });
  }, [focus, settings.data]);
  const [editing, setEditing] = useState<KnownSetting>();
  const known = (settings.data ?? []).filter(
    (setting): setting is KnownSetting =>
      isSettingKey(setting.key) && sectionOf(setting.key) !== undefined,
  );
  const model = known.find((setting) => setting.key === 'ai.model')?.value;
  if (settings.data === undefined) {
    return settings.isError ? (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
        <Button onClick={() => void settings.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    ) : (
      <Center py="md">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  return (
    <Stack gap="lg">
      {SECTIONS.map((section) => {
        const rows = known
          .filter((setting) => sectionOf(setting.key) === section.key)
          .sort((a, b) => rank(a.key) - rank(b.key));
        const title = t(`ai.settings.sections.${section.key}.title`);
        return (
          <Paper key={section.key} withBorder p="md" component="section" aria-label={title}>
            <Stack gap="sm">
              <Stack gap={2}>
                <Title order={3}>{title}</Title>
                <Text size="sm" c="dimmed">
                  {t(`ai.settings.sections.${section.key}.intro`)}
                </Text>
              </Stack>
              <SettingsList settings={rows} label={title} onEdit={setEditing} focus={focus} />
              {section.key === 'model' && (
                <Stack gap="xs" mt="xs">
                  <Title order={4}>{t('ai.models.title')}</Title>
                  <Text size="sm" c="dimmed">
                    {t('ai.models.intro')}
                  </Text>
                  <Models current={model} />
                </Stack>
              )}
            </Stack>
          </Paper>
        );
      })}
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
