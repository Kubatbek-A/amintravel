import {
  EVAL_RUN_DEFAULT_BUDGET_USD,
  EVAL_RUN_MAX_BUDGET_USD,
  EVAL_RUN_POLL_MS,
  EVAL_VIOLATION_CODES,
  type EvalRun,
  EvalRunErrorCode,
  type EvalRunScenario,
  type EvalRunStatus,
  type EvalRunSummary,
} from '@amin/contracts';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  NumberInput,
  Paper,
  Progress,
  ScrollArea,
  SegmentedControl,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiRequestError } from '../api/client.js';
import { errorMessage } from '../api/error-message.js';
import { getEvalRun, listEvalRuns, listEvalScenarios, startEvalRun } from '../api/eval-runs.js';
import { formatDateTime } from '../format.js';
import { dollars } from './ai-text.js';

/** The runs and each run under it: a start refreshes them all. */
export const EVAL_RUNS_KEY = ['eval-runs'] as const;
const EVAL_SCENARIOS_KEY = ['eval-scenarios'] as const;

const unfinished = (run: { status: EvalRunStatus } | undefined): boolean =>
  run !== undefined && (run.status === 'queued' || run.status === 'running');

/** The name of a code of a check in Russian; a code the panel does not know, as it is. */
export function violationName(code: string, t: TFunction): string {
  const known = EVAL_VIOLATION_CODES.find((found) => found === code);
  return known === undefined ? code : `${t(`ai.eval.codes.${known}`)} (${code})`;
}

const STATUS_COLORS: Record<EvalRunStatus, string> = {
  queued: 'gray',
  running: 'blue',
  done: 'green',
  failed: 'red',
  stopped: 'yellow',
};

/** The busy refusal in plain words, any other error as the panel says it. */
function startError(error: unknown, t: TFunction): string {
  return isApiRequestError(error, EvalRunErrorCode.busy)
    ? t('ai.eval.busy')
    : errorMessage(error, t);
}

/**
 * The check of the AI (stage 10, part 10): the test dialogues of `ai-eval` started by a button and
 * run by the worker — the whole set or the chosen ones, under a ceiling of spending; the run under
 * way with its progress (asked again every EVAL_RUN_POLL_MS); the outcome — clean of all, the cost,
 * the violations by code, the dialogues with their failed steps; and the history of the runs, each
 * against the one before.
 */
export function EvalTab() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const runs = useQuery({
    queryKey: EVAL_RUNS_KEY,
    queryFn: ({ signal }) => listEvalRuns(signal),
    refetchInterval: (query) =>
      query.state.data?.runs.some((run) => unfinished(run)) === true ? EVAL_RUN_POLL_MS : false,
  });
  const [chosen, setChosen] = useState<string | undefined>();
  const list = runs.data?.runs ?? [];
  const shown = chosen ?? list[0]?.id;
  return (
    <Stack>
      <StartForm
        busy={list.some((run) => unfinished(run))}
        onStarted={(id) => {
          setChosen(id);
          void client.invalidateQueries({ queryKey: EVAL_RUNS_KEY });
        }}
      />
      {runs.error && (
        <Alert color="red" role="alert">
          {errorMessage(runs.error, t)}
        </Alert>
      )}
      {shown !== undefined && <RunDetail key={shown} id={shown} />}
      {runs.data !== undefined && <History runs={list} shown={shown} onShow={setChosen} />}
    </Stack>
  );
}

function StartForm({ busy, onStarted }: { busy: boolean; onStarted: (id: string) => void }) {
  const { t } = useTranslation();
  const scenarios = useQuery({
    queryKey: EVAL_SCENARIOS_KEY,
    queryFn: ({ signal }) => listEvalScenarios(signal),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [mode, setMode] = useState<'all' | 'chosen'>('all');
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [budget, setBudget] = useState<number | string>(EVAL_RUN_DEFAULT_BUDGET_USD);
  const start = useMutation({
    mutationFn: startEvalRun,
    onSuccess: (started) => onStarted(started.id),
  });
  const all = scenarios.data?.scenarios ?? [];
  const needle = search.trim().toLocaleLowerCase('ru');
  const found =
    needle === ''
      ? all
      : all.filter(
          (scenario) =>
            scenario.id.toLocaleLowerCase('ru').includes(needle) ||
            scenario.first.toLocaleLowerCase('ru').includes(needle),
        );
  const budgetUsd = typeof budget === 'number' ? budget : Number.NaN;
  const budgetOk =
    Number.isFinite(budgetUsd) && budgetUsd > 0 && budgetUsd <= EVAL_RUN_MAX_BUDGET_USD;
  const canStart = !busy && budgetOk && (mode === 'all' || picked.length > 0);

  return (
    <Paper withBorder p="md">
      <Stack>
        <Text size="sm">{t('ai.eval.hint', { count: all.length })}</Text>
        <SegmentedControl
          aria-label={t('ai.eval.which')}
          value={mode}
          onChange={(value) => setMode(value === 'chosen' ? 'chosen' : 'all')}
          data={[
            { value: 'all', label: t('ai.eval.all', { count: all.length }) },
            { value: 'chosen', label: t('ai.eval.chosen', { count: picked.length }) },
          ]}
        />
        {mode === 'chosen' && (
          <Stack gap="xs">
            <TextInput
              label={t('ai.eval.search')}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
            <ScrollArea.Autosize mah={280}>
              <Stack gap={4}>
                {found.map((scenario) => (
                  <Checkbox
                    key={scenario.id}
                    label={`${scenario.id} — ${scenario.first}`}
                    checked={picked.includes(scenario.id)}
                    onChange={(event) => {
                      const on = event.currentTarget.checked;
                      setPicked((was) =>
                        on ? [...was, scenario.id] : was.filter((id) => id !== scenario.id),
                      );
                    }}
                  />
                ))}
              </Stack>
            </ScrollArea.Autosize>
          </Stack>
        )}
        <NumberInput
          label={t('ai.eval.budget')}
          description={t('ai.eval.budgetHint', { max: EVAL_RUN_MAX_BUDGET_USD })}
          value={budget}
          onChange={setBudget}
          min={0.01}
          max={EVAL_RUN_MAX_BUDGET_USD}
          step={0.5}
          decimalScale={2}
          w={260}
        />
        {busy && (
          <Text size="sm" c="dimmed">
            {t('ai.eval.running')}
          </Text>
        )}
        {start.error && (
          <Alert color="red" role="alert">
            {startError(start.error, t)}
          </Alert>
        )}
        <Group>
          <Button
            onClick={() => start.mutate({ scenarios: mode === 'all' ? [] : picked, budgetUsd })}
            disabled={!canStart}
            loading={start.isPending}
          >
            {t('ai.eval.start')}
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}

/** Who, how and with what a run went. */
function runLine(run: EvalRun, t: TFunction): string {
  return [
    run.startedBy ?? t('ai.eval.nobody'),
    run.scenarioIds.length === 0
      ? t('ai.eval.wholeSet')
      : t('ai.eval.some', { count: run.scenarioIds.length }),
    run.model === null ? null : `${run.model} · ${run.effort ?? ''}`,
    t('ai.eval.ceiling', { budget: dollars(run.budgetUsd) }),
    run.draftKey === null ? null : t('ai.eval.draft', { key: run.draftKey }),
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

function RunDetail({ id }: { id: string }) {
  const { t } = useTranslation();
  const run = useQuery({
    queryKey: [...EVAL_RUNS_KEY, id],
    queryFn: ({ signal }) => getEvalRun(id, signal),
    refetchInterval: (query) => (unfinished(query.state.data) ? EVAL_RUN_POLL_MS : false),
  });
  if (run.error) {
    return (
      <Alert color="red" role="alert">
        {errorMessage(run.error, t)}
      </Alert>
    );
  }
  const data = run.data;
  if (data === undefined) return null;
  return (
    <Paper withBorder p="md">
      <Stack>
        <Group justify="space-between">
          <Title order={3}>{t('ai.eval.runTitle', { at: formatDateTime(data.createdAt) })}</Title>
          <Badge color={STATUS_COLORS[data.status]}>{t(`ai.eval.status.${data.status}`)}</Badge>
        </Group>
        <Text size="sm" c="dimmed">
          {runLine(data, t)}
        </Text>
        {unfinished(data) ? (
          <>
            <Progress
              value={data.total === 0 ? 0 : (100 * data.done) / data.total}
              aria-label={t('ai.eval.progressLabel')}
            />
            <Text>
              {t('ai.eval.progress', {
                done: data.done,
                total: data.total,
                cost: dollars(data.costUsd),
              })}
            </Text>
          </>
        ) : (
          <Outcome run={data} />
        )}
      </Stack>
    </Paper>
  );
}

/** The codes of the dialogues, each counted once a dialogue, most first. */
function violationCounts(results: readonly EvalRunScenario[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const result of results) {
    for (const code of new Set(result.violations)) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts].sort((one, other) => other[1] - one[1]);
}

function Outcome({ run }: { run: EvalRun }) {
  const { t } = useTranslation();
  const counts = violationCounts(run.results);
  const problems = run.results.filter((result) => !result.clean && !result.skipped);
  const skipped = run.results.filter((result) => result.skipped).length;
  return (
    <>
      <Text fw={700} size="lg">
        {t('ai.eval.clean', { clean: run.clean ?? 0, total: run.total })}
      </Text>
      <Text>{t('ai.eval.cost', { cost: dollars(run.costUsd) })}</Text>
      {run.status === 'stopped' && (
        <Alert color="yellow">{t('ai.eval.stopped', { skipped })}</Alert>
      )}
      {run.status === 'failed' && (
        <Alert color="red">{t('ai.eval.failed', { error: run.error ?? '' })}</Alert>
      )}
      {counts.length > 0 && (
        <Table aria-label={t('ai.eval.violations')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('ai.eval.violation')}</Table.Th>
              <Table.Th>{t('ai.eval.dialogues')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {counts.map(([code, dialogues]) => (
              <Table.Tr key={code}>
                <Table.Td>{violationName(code, t)}</Table.Td>
                <Table.Td>{dialogues}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {problems.map((result) => (
        <ScenarioRow key={result.id} result={result} />
      ))}
    </>
  );
}

function ScenarioRow({ result }: { result: EvalRunScenario }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const codes = [...new Set(result.violations)].map((code) => violationName(code, t)).join(', ');
  return (
    <Paper withBorder p="xs">
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm">
          {t('ai.eval.scenario', { id: result.id, codes })}
          {result.failure === null ? '' : ` · ${t('ai.eval.failure', { code: result.failure })}`}
        </Text>
        <Button
          size="xs"
          variant="subtle"
          aria-expanded={open}
          aria-label={t(open ? 'ai.eval.hide' : 'ai.eval.show', { id: result.id })}
          onClick={() => setOpen((was) => !was)}
        >
          {open ? t('ai.eval.hideShort') : t('ai.eval.showShort')}
        </Button>
      </Group>
      {open && (
        <Stack gap="xs" mt="xs">
          {result.steps.length === 0 && (
            <Text size="sm" c="dimmed">
              {t('ai.eval.noSteps')}
            </Text>
          )}
          {result.steps.map((step) => (
            <Stack key={step.step} gap={2}>
              <Text size="sm" fw={600}>
                {t('ai.eval.step', {
                  step: step.step,
                  codes: step.violations.map((code) => violationName(code, t)).join(', '),
                })}
              </Text>
              <Text size="sm">{t('ai.eval.customer', { text: step.customer })}</Text>
              <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                {t('ai.eval.reply', { text: step.reply })}
              </Text>
            </Stack>
          ))}
        </Stack>
      )}
    </Paper>
  );
}

/** A run against the one before it that came to an end: clean of all then. */
function before(runs: readonly EvalRunSummary[], at: number, t: TFunction): string {
  const run = runs[at]!;
  const earlier = runs.slice(at + 1).find((other) => other.clean !== null);
  if (run.clean === null || earlier === undefined || earlier.clean === null) return '—';
  return t('ai.eval.before', { clean: earlier.clean, total: earlier.total });
}

function History({
  runs,
  shown,
  onShow,
}: {
  runs: readonly EvalRunSummary[];
  shown: string | undefined;
  onShow: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (runs.length === 0) return <Text c="dimmed">{t('ai.eval.none')}</Text>;
  return (
    <Stack gap="xs">
      <Title order={3}>{t('ai.eval.history')}</Title>
      <Table.ScrollContainer minWidth={720}>
        <Table aria-label={t('ai.eval.history')}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('ai.eval.when')}</Table.Th>
              <Table.Th>{t('ai.eval.who')}</Table.Th>
              <Table.Th>{t('ai.eval.what')}</Table.Th>
              <Table.Th>{t('ai.eval.outcome')}</Table.Th>
              <Table.Th>{t('ai.eval.compare')}</Table.Th>
              <Table.Th>{t('ai.eval.costColumn')}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {runs.map((run, at) => (
              <Table.Tr
                key={run.id}
                bg={run.id === shown ? 'var(--mantine-color-blue-light)' : undefined}
              >
                <Table.Td>{formatDateTime(run.createdAt)}</Table.Td>
                <Table.Td>{run.startedBy ?? t('ai.eval.nobody')}</Table.Td>
                <Table.Td>
                  {run.scenarioIds.length === 0
                    ? t('ai.eval.wholeSet')
                    : t('ai.eval.some', { count: run.scenarioIds.length })}
                  {run.draftKey === null ? '' : ` · ${t('ai.eval.draft', { key: run.draftKey })}`}
                </Table.Td>
                <Table.Td>
                  {run.clean === null || run.status === 'failed'
                    ? t(`ai.eval.status.${run.status}`)
                    : t('ai.eval.clean', { clean: run.clean, total: run.total })}
                </Table.Td>
                <Table.Td>{before(runs, at, t)}</Table.Td>
                <Table.Td>{dollars(run.costUsd)}</Table.Td>
                <Table.Td>
                  <Button
                    size="xs"
                    variant="subtle"
                    disabled={run.id === shown}
                    aria-label={t('ai.eval.open', { at: formatDateTime(run.createdAt) })}
                    onClick={() => onShow(run.id)}
                  >
                    {t('ai.eval.openShort')}
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}
