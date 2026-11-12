import { Center, Loader, Tabs } from '@mantine/core';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { ModelsTab } from '../ai/models-tab.js';
import { PromptsTab } from '../ai/prompts-tab.js';
import { UsageTab } from '../ai/usage-tab.js';
import { useNavigate, useParams } from 'react-router';
import { lazySection } from '../layout/section-boundary.js';
import { Page } from '../ui/page.js';

/** The knowledge base (stage 5, part 3): its code and its texts load when its tab first opens. */
const KnowledgeTab = lazySection(() =>
  import('../knowledge/knowledge-tab.js').then((module) => module.KnowledgeTab),
);
/** The test chat (stage 6, part 5b): the same, a file of its own. */
const TestChatTab = lazySection(() =>
  import('../ai/test-chat-tab.js').then((module) => module.TestChatTab),
);

type Tab = 'prompts' | 'knowledge' | 'testChat' | 'models' | 'usage';
const TABS: readonly Tab[] = ['prompts', 'knowledge', 'testChat', 'models', 'usage'];
const SLUG: Record<Tab, string> = {
  prompts: 'prompts',
  knowledge: 'knowledge',
  testChat: 'test-chat',
  models: 'settings',
  usage: 'usage',
};

/**
 * The «AI» section (spec, section 9; stage 4, part 5), administrators only: the prompts with their
 * versions, the knowledge base of the agency (stage 5, part 3), the test chat (stage 6, part 5b),
 * the model with its prices and the settings of the AI, and what it costs. Loaded on first visit (app.tsx): its code is not in the
 * main bundle; each tab loads its data when opened.
 */
export function AiPage() {
  const { t } = useTranslation();
  const { section } = useParams();
  const navigate = useNavigate();
  const tab = TABS.find((item) => SLUG[item] === section) ?? 'prompts';
  return (
    <Page title={t('ai.title')} description={t('ai.intro')}>
      <Tabs
        value={tab}
        onChange={(value) =>
          void navigate(`/ai/${SLUG[TABS.find((item) => item === value) ?? 'prompts']}`)
        }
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
        <Tabs.Panel value="knowledge" pt="md">
          <Suspense
            fallback={
              <Center py="md">
                <Loader aria-label={t('app.loading')} />
              </Center>
            }
          >
            <KnowledgeTab />
          </Suspense>
        </Tabs.Panel>
        <Tabs.Panel value="testChat" pt="md">
          <Suspense
            fallback={
              <Center py="md">
                <Loader aria-label={t('app.loading')} />
              </Center>
            }
          >
            <TestChatTab />
          </Suspense>
        </Tabs.Panel>
        <Tabs.Panel value="models" pt="md">
          <ModelsTab />
        </Tabs.Panel>
        <Tabs.Panel value="usage" pt="md">
          <UsageTab />
        </Tabs.Panel>
      </Tabs>
    </Page>
  );
}
