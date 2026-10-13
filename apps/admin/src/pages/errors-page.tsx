import { Alert, Badge, Button, Center, Loader, Stack, Tabs, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../api/error-message.js';
import { AiFailuresTab } from '../error-log/ai-failures-tab.js';
import { DeadLetterTab } from '../error-log/dead-letter-tab.js';
import { DeliveryFailuresTab } from '../error-log/delivery-failures-tab.js';
import { SupplierErrorsTab } from '../error-log/supplier-errors-tab.js';
import { useErrorLogSummary } from '../error-log/use-error-log.js';

type Tab = 'suppliers' | 'jobs' | 'deliveries' | 'ai';
const TABS: readonly Tab[] = ['suppliers', 'jobs', 'deliveries', 'ai'];

/**
 * The «Ошибки» section: failed requests to suppliers, jobs that failed for good, messages that did
 * not go out and failures of the AI (stage 4, part 5), a tab each. Loaded on first visit (app.tsx):
 * its code is not in the main bundle.
 */
export function ErrorsPage() {
  const { t } = useTranslation();
  const summary = useErrorLogSummary();
  const [tab, setTab] = useState<Tab>('suppliers');

  // Only a summary that never loaded blocks the page: a failed background refresh keeps it.
  if (summary.data === undefined && !summary.isError) {
    return (
      <Center py="xl">
        <Loader aria-label={t('app.loading')} />
      </Center>
    );
  }
  if (summary.data === undefined) {
    return (
      <Stack align="flex-start">
        <Alert color="red" role="alert">
          {errorMessage(summary.error, t)}
        </Alert>
        <Button onClick={() => void summary.refetch()}>{t('errors.retry')}</Button>
      </Stack>
    );
  }
  const lastDay = summary.data.suppliers.reduce((sum, supplier) => sum + supplier.lastDay, 0);

  return (
    <Stack>
      <Stack gap={4}>
        <Title order={2}>{t('errorLog.title')}</Title>
        <Text c="dimmed">{t('errorLog.intro')}</Text>
      </Stack>
      <Tabs
        value={tab}
        onChange={(value) => setTab(TABS.find((tab) => tab === value) ?? 'suppliers')}
        // Each list loads when its tab is opened, not both at once.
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
    </Stack>
  );
}
