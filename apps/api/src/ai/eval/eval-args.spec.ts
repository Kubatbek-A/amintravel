import { describe, expect, it } from 'vitest';
import { EVAL_DEFAULT_BUDGET_USD } from './ai-eval.js';
import { parseEvalArgs } from './eval-args.js';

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
