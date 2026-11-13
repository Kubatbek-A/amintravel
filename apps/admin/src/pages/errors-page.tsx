import { Alert, Badge, Button, Center, Loader, Stack, Tabs } from '@mantine/core';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { AiFailuresTab } from '../error-log/ai-failures-tab.js';
import { DeadLetterTab } from '../error-log/dead-letter-tab.js';
import { DeliveryFailuresTab } from '../error-log/delivery-failures-tab.js';
import { SupplierErrorsTab } from '../error-log/supplier-errors-tab.js';
import { useErrorLogSummary } from '../error-log/use-error-log.js';
import { Page } from '../ui/page.js';

type Tab = 'suppliers' | 'jobs' | 'deliveries' | 'ai';
const TABS: readonly Tab[] = ['suppliers', 'jobs', 'deliveries', 'ai'];
/** The address of each tab (stage 9, part 2): `/errors/<slug>`. */
const SLUG: Record<Tab, string> = {
  suppliers: 'suppliers',
  jobs: 'jobs',
  deliveries: 'delivery',
  ai: 'ai',
};

/**
 * The «Ошибки» section: failed requests to suppliers, jobs that failed for good, messages that did
 * not go out and failures of the AI (stage 4, part 5), a tab each — an address each
 * (`/errors/suppliers`, `/jobs`, `/delivery`, `/ai`; stage 9, part 2), with its count. Loaded on first visit (app.tsx):
 * its code is not in the main bundle.
 */
export function ErrorsPage() {
  const { t } = useTranslation();
  const summary = useErrorLogSummary();
  const { tab: slug } = useParams();
  const navigate = useNavigate();
  const tab = TABS.find((item) => SLUG[item] === slug);
  if (tab === undefined) return <Navigate to="/errors/suppliers" replace />;

  // Only a summary that never loaded blocks the page: a failed background refresh keeps it.
  if (summary.data === undefined) {
    return (
      <Page title={t('errorLog.title')} description={t('errorLog.intro')}>
        {summary.isError ? (
          <Stack align="flex-start">
            <Alert color="red" role="alert">
              {errorMessage(summary.error, t)}
            </Alert>
            <Button onClick={() => void summary.refetch()}>{t('errors.retry')}</Button>
          </Stack>
        ) : (
          <Center py="xl">
            <Loader aria-label={t('app.loading')} />
          </Center>
        )}
      </Page>
    );
  }
  const lastDay = summary.data.suppliers.reduce((sum, supplier) => sum + supplier.lastDay, 0);

  return (
    <Page title={t('errorLog.title')} description={t('errorLog.intro')}>
      <Tabs
        value={tab}
        // Each tab is an address of its own: a link to it opens it, the back button returns.
        onChange={(value) =>
          void navigate(`/errors/${SLUG[TABS.find((item) => item === value) ?? 'suppliers']}`)
        }
        // Each list loads when its tab is opened, not all at once.
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab
            value="suppliers"
            rightSection={
              lastDay > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {lastDay}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.suppliers')}
          </Tabs.Tab>
          <Tabs.Tab
            value="jobs"
            rightSection={
              summary.data.jobs.total > 0 ? (
                <Badge size="sm" variant="light" color="red">
                  {summary.data.jobs.total}
                </Badge>
              ) : undefined
            }
          >
            {t('errorLog.tabs.jobs')}
          </Tabs.Tab>
          <Tabs.Tab value="deliveries">{t('errorLog.tabs.deliveries')}</Tabs.Tab>
          <Tabs.Tab value="ai">{t('errorLog.tabs.ai')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="suppliers" pt="md">
          <SupplierErrorsTab suppliers={summary.data.suppliers} />
        </Tabs.Panel>
        <Tabs.Panel value="jobs" pt="md">
          <DeadLetterTab sources={summary.data.jobs.sources} />
        </Tabs.Panel>
        <Tabs.Panel value="deliveries" pt="md">
          <DeliveryFailuresTab />
        </Tabs.Panel>
        <Tabs.Panel value="ai" pt="md">
          <AiFailuresTab />
        </Tabs.Panel>
      </Tabs>
    </Page>
  );
}
