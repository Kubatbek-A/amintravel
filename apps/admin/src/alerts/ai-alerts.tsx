import { Anchor } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { dollars } from '../ai/ai-text.js';
import { useAiToday } from '../ai/use-ai.js';
import { useCurrentManager } from '../auth/session.js';
import { AlertRow } from './alert-row.js';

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
  const open = (
    <Anchor component={Link} to="/ai/usage" size="sm">
      {t('alerts.ai.open')}
    </Anchor>
  );
  return (
    <>
      {noKey && (
        <AlertRow color="red" title={t('alerts.ai.noKeyTitle')} action={open}>
          {t('alerts.ai.noKey', { count: data.waiting.noKey })}
        </AlertRow>
      )}
      {budget && (
        <AlertRow
          color="orange"
          title={t('alerts.ai.budgetTitle')}
          action={noKey ? undefined : open}
        >
          {t('alerts.ai.budget', {
            spent: dollars(data.spentUsd),
            budget: dollars(data.dailyBudgetUsd),
            count: data.waiting.budget,
          })}
        </AlertRow>
      )}
    </>
  );
}
