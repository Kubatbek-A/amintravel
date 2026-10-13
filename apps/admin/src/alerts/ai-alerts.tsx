import { Alert, Anchor, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { dollars } from '../ai/ai-text.js';
import { useAiToday } from '../ai/use-ai.js';
import { useCurrentManager } from '../auth/session.js';

/**
 * What an administrator must know when the AI stopped answering on its own (stage 4 plan, sections
 * 3 «Ключ OpenAI» and «Расход»; the carry of part 4): the server has no key of the model, or the
 * daily limit is spent — and how many conversations wait for a manager because of it. Above every
 * page, administrators only; nothing while all is well or while it cannot be read.
 */
export function AiAlerts() {
  const { t } = useTranslation();
  const me = useCurrentManager();
  const today = useAiToday(me.data?.role === 'admin' && !me.data.mustChangePassword);
  const data = today.data;
  if (data === undefined) return null;
  const noKey = data.waiting.noKey > 0;
  const budget = data.budgetSpent || data.waiting.budget > 0;
  if (!noKey && !budget) return null;
  return (
    <Stack gap="xs" mb="md">
      {noKey && (
        <Alert color="red" title={t('alerts.ai.noKeyTitle')}>
          <Text size="sm">{t('alerts.ai.noKey', { count: data.waiting.noKey })}</Text>
        </Alert>
      )}
      {budget && (
        <Alert color="orange" title={t('alerts.ai.budgetTitle')}>
          <Text size="sm">
            {t('alerts.ai.budget', {
              spent: dollars(data.spentUsd),
              budget: dollars(data.dailyBudgetUsd),
              count: data.waiting.budget,
            })}
          </Text>
        </Alert>
      )}
      <Anchor component={Link} to="/ai" size="sm">
        {t('alerts.ai.open')}
      </Anchor>
    </Stack>
  );
}
