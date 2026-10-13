import { Stack, Tabs, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ModelsTab } from '../ai/models-tab.js';
import { PromptsTab } from '../ai/prompts-tab.js';
import { UsageTab } from '../ai/usage-tab.js';

type Tab = 'prompts' | 'models' | 'usage';
const TABS: readonly Tab[] = ['prompts', 'models', 'usage'];

/**
 * The «AI» section (spec, section 9; stage 4, part 5), administrators only: the prompts with their
 * versions, the model with its prices and the settings of the AI, and what it costs. Loaded on
 * first visit (app.tsx): its code is not in the main bundle; each tab loads its data when opened.
 */
export function AiPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('prompts');
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('ai.title')}</Title>
        <Text c="dimmed">{t('ai.intro')}</Text>
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => setTab(TABS.find((item) => item === value) ?? 'prompts')}
        keepMounted={false}
      >
        <Tabs.List>
          {TABS.map((item) => (
            <Tabs.Tab key={item} value={item}>
              {t(`ai.tabs.${item}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        <Tabs.Panel value="prompts" pt="md">
          <PromptsTab />
        </Tabs.Panel>
        <Tabs.Panel value="models" pt="md">
          <ModelsTab />
        </Tabs.Panel>
        <Tabs.Panel value="usage" pt="md">
          <UsageTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
