import { SETTING_KEYS, type SettingGroup, isSettingKey, settingDefinition } from '@amin/contracts';
import {
  Alert,
  Button,
  Center,
  Grid,
  Loader,
  NativeSelect,
  NavLink,
  Paper,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
  useMatches,
} from '@mantine/core';
import { IconHistory, IconSearch } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import {
  Navigate,
  NavLink as RouterNavLink,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router';
import { errorMessage } from '../api/error-message.js';
import { EditSettingDialog } from '../settings/edit-setting-dialog.js';
import { KgsRatesPanel } from '../settings/kgs-rates-panel.js';
import { groupLabel, settingLabel } from '../settings/setting-text.js';
import { type KnownSetting, SettingsList } from '../settings/settings-list.js';
import { SettingsHistory } from '../settings/settings-history.js';
import { useSettings } from '../settings/use-settings.js';
import { Page } from '../ui/page.js';

/**
 * The groups of the page «Настройки», in the order a manager looks for them (stage 9, part 2); the
 * groups of the AI — `ai`, `media`, `pace` — are on «Настройки AI» (/ai/settings).
 */
export const SETTINGS_PAGE_GROUPS = [
  'business',
  'crm',
  'search',
  'suppliers',
  'hotels',
  'whatsapp',
  'instagram',
  'watchdog',
  'storage',
] as const satisfies readonly SettingGroup[];
/** The groups of the settings of the AI: their page is another one. */
const AI_GROUPS: readonly SettingGroup[] = ['ai', 'media', 'pace'];
/** A page of the section: a group, or the history of the changes. */
type SettingsTab = (typeof SETTINGS_PAGE_GROUPS)[number] | 'history';
const TABS: readonly SettingsTab[] = [...SETTINGS_PAGE_GROUPS, 'history'];

/** Most results of the search of the settings shown at once. */
const SEARCH_RESULTS = 8;

/**
 * The search of a setting by its name, over every group — the AI's too (stage 9, part 2): a result
 * leads to its page, the setting marked (`?focus=`).
 */
function SettingSearch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const words = text.trim().toLowerCase();
  const found =
    words.length < 2
      ? []
      : SETTING_KEYS.filter((key) => settingLabel(key, t).toLowerCase().includes(words)).slice(
          0,
          SEARCH_RESULTS,
        );
  const go = (key: (typeof SETTING_KEYS)[number]) => {
    const group = settingDefinition(key).group;
    setText('');
    void navigate(
      AI_GROUPS.includes(group) ? `/ai/settings?focus=${key}` : `/settings/${group}?focus=${key}`,
    );
  };
  return (
    <Stack gap={4}>
      <TextInput
        aria-label={t('settings.search')}
        placeholder={t('settings.searchPlaceholder')}
        leftSection={<IconSearch size={16} aria-hidden />}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      {words.length >= 2 && (
        <Paper withBorder p={4} role="list" aria-label={t('settings.searchResults')}>
          {found.length === 0 ? (
            <Text size="sm" c="dimmed" p="xs">
              {t('settings.searchNothing')}
            </Text>
          ) : (
            found.map((key) => (
              <UnstyledButton
                key={key}
                role="listitem"
                onClick={() => go(key)}
                display="block"
                w="100%"
                px="xs"
                py={6}
                style={{ borderRadius: 6 }}
              >
                <Text size="sm">{settingLabel(key, t)}</Text>
                <Text size="xs" c="dimmed">
                  {AI_GROUPS.includes(settingDefinition(key).group)
                    ? t('settings.inAi')
                    : groupLabel(settingDefinition(key).group, t)}
                </Text>
              </UnstyledButton>
            ))
          )}
        </Paper>
      )}
    </Stack>
  );
}

/** The name of a page of the section in its list. */
function tabLabel(tab: SettingsTab, t: TFunction): string {
  return tab === 'history' ? t('settings.history.title') : groupLabel(tab, t);
}

/**
 * The «Настройки» section (stage 9, part 2): a page per group (`/settings/:group`) — the list of
 * the groups on the left (a list to choose from over the table on a narrower window), the search of
 * a setting over it —, and the history of the changes as a page of its own. A row: the name with
 * its explanation, the value (a switch flipped in place), «изменено», the pencil of its dialog,
 * where it is also reset. The settings of the AI are on «Настройки AI».
 */
export function SettingsPage() {
  const { t } = useTranslation();
  const { group: asked } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const [editing, setEditing] = useState<KnownSetting>();
  const wide = useMatches({ base: false, lg: true });
  const tab = TABS.find((item) => item === asked);
  const focus = params.get('focus');

  useEffect(() => {
    if (focus === null) return;
    document.getElementById(`setting-${focus}`)?.scrollIntoView({ block: 'center' });
  }, [focus, settings.data]);

  if (tab === undefined) {
    // A group of the AI asked by an old link goes to its page; anything else to the first group.
    if (asked !== undefined && AI_GROUPS.some((group) => group === asked)) {
      return <Navigate to="/ai/settings" replace />;
    }
    return <Navigate to="/settings/business" replace />;
  }

  let content;
  if (tab === 'history') {
    content = <SettingsHistory />;
  } else if (settings.data === undefined && !settings.isError) {
    content = (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  } else if (settings.data === undefined) {
    content = (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(settings.error, t)}
        </Alert>
        <Button onClick={() => void settings.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  } else {
    const rows = settings.data.filter(
      (setting): setting is KnownSetting => isSettingKey(setting.key) && setting.group === tab,
    );
    const list = (
      <Paper withBorder p="md">
        <SettingsList
          settings={rows}
          label={groupLabel(tab, t)}
          onEdit={setEditing}
          focus={focus}
        />
      </Paper>
    );
    // The som rates of Kompas over the settings of the business (stage 10, part 59).
    content =
      tab === 'business' ? (
        <Stack gap="md">
          <KgsRatesPanel />
          {list}
        </Stack>
      ) : (
        list
      );
  }

  const groups = wide ? (
    <Stack gap={2} component="nav" aria-label={t('settings.groupsLabel')}>
      {TABS.map((item) => (
        <NavLink
          key={item}
          component={RouterNavLink}
          to={`/settings/${item}`}
          label={tabLabel(item, t)}
          leftSection={item === 'history' ? <IconHistory size={16} aria-hidden /> : undefined}
          style={{ borderRadius: 6 }}
        />
      ))}
    </Stack>
  ) : (
    <NativeSelect
      aria-label={t('settings.groupsLabel')}
      value={tab}
      data={TABS.map((item) => ({ value: item, label: tabLabel(item, t) }))}
      onChange={(event) => void navigate(`/settings/${event.currentTarget.value}`)}
    />
  );

  return (
    <Page title={t('settings.title')} description={t('settings.intro')}>
      {wide ? (
        <Grid gap="lg" align="flex-start">
          <Grid.Col span={3}>
            <Stack gap="sm" pos="sticky" top={0}>
              <SettingSearch />
              {groups}
            </Stack>
          </Grid.Col>
          <Grid.Col span={9}>{content}</Grid.Col>
        </Grid>
      ) : (
        <Stack gap="sm">
          <SettingSearch />
          {groups}
          {content}
        </Stack>
      )}
      {editing && (
        <EditSettingDialog
          key={editing.key}
          setting={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Page>
  );
}
