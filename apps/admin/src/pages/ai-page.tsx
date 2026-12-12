import { Center, Loader, SegmentedControl } from '@mantine/core';
import { type ReactNode, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { ModelsTab } from '../ai/models-tab.js';
import { PromptsTab } from '../ai/prompts-tab.js';
import { UsageTab } from '../ai/usage-tab.js';
import { lazySection } from '../layout/section-boundary.js';
import { Page } from '../ui/page.js';

/** The knowledge base (stage 5, part 3): its code and its texts load when it first opens. */
const KnowledgeTab = lazySection(() =>
  import('../knowledge/knowledge-tab.js').then((module) => module.KnowledgeTab),
);
/** The agency's hotels (stage 10, part 1): the same, a file of its own. */
const PriorityHotelsTab = lazySection(() =>
  import('../priority-hotels/priority-hotels-tab.js').then((module) => module.PriorityHotelsTab),
);
/** The agency's excursion tours (stage 10, part 97): the same, a file of its own. */
const ExcursionToursTab = lazySection(() =>
  import('../excursions/excursion-tours-tab.js').then((module) => module.ExcursionToursTab),
);
/** The check of the AI (stage 10, part 10): the same, a file of its own. */
const EvalTab = lazySection(() => import('../ai/eval-tab.js').then((module) => module.EvalTab));
/** The test chat (stage 6, part 5b): the same, a file of its own. */
const TestChatTab = lazySection(() =>
  import('../ai/test-chat-tab.js').then((module) => module.TestChatTab),
);

function Loading({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Suspense
      fallback={
        <Center py="md">
          <Loader aria-label={t('app.loading')} />
        </Center>
      }
    >
      {children}
    </Suspense>
  );
}

/*
 * The «AI-ассистент» section (spec, section 9; stage 4, part 5; stage 9, part 2), administrators
 * only: six pages of the menu instead of the tabs of one page — the prompts with their versions,
 * the knowledge base of the agency, its hotels (stage 10, part 1), the test chat, the settings of
 * the AI with the models and their prices, and what it costs. Loaded on first visit (app.tsx);
 * each page loads its data when opened.
 */

export function AiPromptsPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ui.nav.aiPrompts')} description={t('ai.prompts.title')}>
      <PromptsTab />
    </Page>
  );
}

export function AiKnowledgePage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ui.nav.aiKnowledge')}>
      <Loading>
        <KnowledgeTab />
      </Loading>
    </Page>
  );
}

/** The agency's hotels (stage 10, part 1): what the AI advises first, and last. */
export function AiHotelsPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ui.nav.aiHotels')}>
      <Loading>
        <PriorityHotelsTab />
      </Loading>
    </Page>
  );
}

/** The agency's excursion tours (stage 10, part 97): the managers keep them. */
export function AiExcursionsPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ui.nav.aiExcursions')}>
      <Loading>
        <ExcursionToursTab />
      </Loading>
    </Page>
  );
}

/** The test chat is a page of its own height: its messages scroll, the field stays at the bottom. */
export function AiTestChatPage() {
  return (
    <Loading>
      <TestChatTab />
    </Loading>
  );
}

/** The check of the AI on the test dialogues (stage 10, part 10). */
export function AiEvalPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ui.nav.aiEval')} description={t('ai.eval.intro')}>
      <Loading>
        <EvalTab />
      </Loading>
    </Page>
  );
}

export function AiSettingsPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('ai.settings.title')} description={t('ai.settings.intro')}>
      <ModelsTab />
    </Page>
  );
}

/** The periods of the costs by day; 30 is the server's own. */
const PERIODS = ['7', '14', '30'] as const;

export function AiUsagePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const period = PERIODS.find((value) => value === params.get('days')) ?? '30';
  return (
    <Page
      title={t('ai.usage.title')}
      description={t('ai.usage.intro')}
      actions={
        <SegmentedControl
          aria-label={t('ai.usage.period')}
          value={period}
          onChange={(value) => setParams(value === '30' ? {} : { days: value }, { replace: true })}
          data={PERIODS.map((value) => ({ value, label: t(`ai.usage.periods.${value}`) }))}
        />
      }
    >
      <UsageTab days={period === '30' ? undefined : Number(period)} />
    </Page>
  );
}
