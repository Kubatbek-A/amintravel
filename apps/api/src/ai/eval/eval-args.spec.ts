import {
  AI_MODEL_IDS,
  type AiEffort,
  type AiModelId,
  type SettingKey,
  type SettingValue,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SettingsService } from '../../settings/settings.service.js';
import { EVAL_DEFAULT_BUDGET_USD } from './ai-eval.js';
import { evalModelAndEffort, parseEvalArgs } from './eval-args.js';

/** Settings of `ai.model` and `ai.effort` only, as the server keeps them. */
const settingsOf = (model: AiModelId, effort: AiEffort): Pick<SettingsService, 'get'> => ({
  get: <K extends SettingKey>(key: K): Promise<SettingValue<K>> =>
    Promise.resolve((key === 'ai.model' ? model : effort) as SettingValue<K>),
});

describe('the arguments of ai-eval', () => {
  it('runs every dialogue on the settings’ model, within $2, when given nothing', () => {
    expect(parseEvalArgs([])).toEqual({
      ok: true,
      args: {
        model: undefined,
        effort: undefined,
        budgetUsd: EVAL_DEFAULT_BUDGET_USD,
        scenarios: [],
      },
    });
    expect(EVAL_DEFAULT_BUDGET_USD).toBe(2);
  });

  it('takes a model, an effort, a ceiling and dialogues', () => {
    expect(
      parseEvalArgs([
        '--model',
        'gpt-6.1-sol',
        '--effort',
        'medium',
        '--budget',
        '10',
        '--scenario',
        'ru-03-lead',
        '--scenario',
        'ky-02-lead',
      ]),
    ).toEqual({
      ok: true,
      args: {
        model: 'gpt-6.1-sol',
        effort: 'medium',
        budgetUsd: 10,
        scenarios: ['ru-03-lead', 'ky-02-lead'],
      },
    });
  });

  it('takes every model of the code, the new ones too (stage 10, part 48)', () => {
    for (const model of AI_MODEL_IDS) {
      expect(parseEvalArgs(['--model', model])).toMatchObject({ ok: true, args: { model } });
    }
    expect(AI_MODEL_IDS).toContain('gpt-6.2-sol');
  });

  it('runs on the settings’ model and effort when none is asked (stage 10, part 48)', async () => {
    const server = settingsOf('gpt-6.2-sol', 'high');

    expect(await evalModelAndEffort({ model: undefined, effort: undefined }, server)).toEqual({
      modelId: 'gpt-6.2-sol',
      effort: 'high',
    });
    // A flag is above the setting, each on its own.
    expect(await evalModelAndEffort({ model: 'gpt-6.1-terra', effort: undefined }, server)).toEqual(
      { modelId: 'gpt-6.1-terra', effort: 'high' },
    );
    expect(await evalModelAndEffort({ model: undefined, effort: 'medium' }, server)).toEqual({
      modelId: 'gpt-6.2-sol',
      effort: 'medium',
    });
    // The effort a request asks: a Sol has no `none`, Luna has.
    expect(await evalModelAndEffort({ model: undefined, effort: 'none' }, server)).toEqual({
      modelId: 'gpt-6.2-sol',
      effort: 'low',
    });
    expect(
      await evalModelAndEffort(
        { model: undefined, effort: undefined },
        settingsOf('gpt-6-luna', 'none'),
      ),
    ).toEqual({ modelId: 'gpt-6-luna', effort: 'none' });
  });

  it('names the model it asks: one the code no longer has is the default (stage 10, part 48)', async () => {
    const gone = settingsOf('gpt-5-gone' as AiModelId, 'low');

    expect(await evalModelAndEffort({ model: undefined, effort: undefined }, gone)).toEqual({
      modelId: 'gpt-6-luna',
      effort: 'low',
    });
  });

  it('asks for the texts of the turns with a violation, or of every turn (stage 9, part 6b)', () => {
    expect(parseEvalArgs(['--replies'])).toMatchObject({
      ok: true,
      args: { replies: 'violations' },
    });
    expect(
      parseEvalArgs([
        '--replies',
        '--scenario',
        'ru-70-family-child-bed',
        '--scenario',
        'ru-71-family-two-children',
      ]),
    ).toMatchObject({
      ok: true,
      args: {
        replies: 'violations',
        scenarios: ['ru-70-family-child-bed', 'ru-71-family-two-children'],
      },
    });
    expect(
      parseEvalArgs(['--scenario', 'ru-70-family-child-bed', '--replies', 'all']),
    ).toMatchObject({ ok: true, args: { replies: 'all', scenarios: ['ru-70-family-child-bed'] } });
    expect(parseEvalArgs([])).not.toHaveProperty('args.replies');
    // Not a value of --replies: the next flag, which needs one.
    expect(parseEvalArgs(['--replies', 'some']).ok).toBe(false);
  });

  it.each([
    [['--model', 'gpt-4o'], '--model is one of'],
    [['--effort', 'huge'], '--effort is one of'],
    [['--budget', '0'], '--budget is in dollars'],
    [['--budget', '25'], '--budget is in dollars'],
    [['--budget', 'two'], '--budget is in dollars'],
    [['--scenario', 'ru-99-nothing'], '--scenario is one of'],
    [['--budget'], '--budget needs a value'],
    [['--model', '--budget', '1'], '--model needs a value'],
    [['--send', 'yes'], 'unknown argument --send'],
  ])('refuses %j', (argv, message) => {
    const parsed = parseEvalArgs(argv);

    expect(parsed.ok).toBe(false);
    expect(parsed.ok ? '' : parsed.message).toContain(message);
    expect(parsed.ok ? '' : parsed.message).toContain('usage: node dist/ai-eval.js');
  });
});
