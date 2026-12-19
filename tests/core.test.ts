import { describe, expect, test } from 'bun:test';
import { compile } from '../src/core/pipeline';
import { EmptyInputError, ModelOutputError } from '../src/core/ports';
import { parseSpec } from '../src/core/ir';
import { limitOpenQuestions, MAX_OPEN_QUESTIONS } from '../src/core/validate/ambiguity';
import { ensureTaskCoverage } from '../src/core/validate/coverage';

const FIXED_NOW = new Date('2026-01-01T00:00:00.000Z');

describe('M0 basic pipeline', () => {
  test('compiles a feature request into a valid spec and markdown', async () => {
    const result = await compile(
      "Add a dark mode to the settings page. Don't touch the database or add new dependencies.",
      { mode: 'basic', now: FIXED_NOW },
    );

    expect(() => parseSpec(result.spec)).not.toThrow();
    expect(result.spec.intent_type).toBe('feature');
    expect(result.spec.source.mode).toBe('basic');
    expect(result.spec.source.rules_version).toBeTruthy();
    expect(result.spec.constraints.map((item) => item.kind)).toEqual(['must-not', 'must-not']);
    expect(result.spec.constraints.map((item) => item.statement)).toEqual([
      'Do not touch the database',
      'Do not add new dependencies',
    ]);
    expect(result.spec.tasks.length).toBeGreaterThanOrEqual(4);
    expect(result.spec.acceptance_criteria.length).toBeGreaterThanOrEqual(result.spec.tasks.length);
    expect(result.rendered).toContain('# Add a dark mode to the settings page');
    expect(result.rendered).toContain('Do not touch the database');
    expect(result.rendered).toContain('Do not add new dependencies');
  });

  test('basic mode is deterministic for the same input', async () => {
    const input = 'Fix the login button crashing on mobile.';
    const first = await compile(input, { mode: 'basic', now: FIXED_NOW });
    const second = await compile(input, { mode: 'basic', now: FIXED_NOW });

    expect(first.spec).toEqual(second.spec);
    expect(first.rendered).toBe(second.rendered);
  });

  test('intent classification covers the main request types', async () => {
    const cases: Array<[string, string]> = [
      ['Add login with Google', 'feature'],
      ['Fix the crash when uploading a file', 'bugfix'],
      ['Make the dashboard load faster', 'performance'],
      ['Refactor the auth service', 'refactor'],
      ['Redesign the landing page', 'design'],
      ['Set up GitHub Actions deployment', 'infra'],
      ['Add unit tests for the parser', 'test'],
      ['Update the README documentation', 'docs'],
      ['hmm', 'unclear'],
    ];

    for (const [input, expectedIntent] of cases) {
      const result = await compile(input, { mode: 'basic', now: FIXED_NOW });
      expect(result.spec.intent_type).toBe(expectedIntent as typeof result.spec.intent_type);
    }
  });

  test('empty input is rejected', async () => {
    await expect(compile('   \n  ', { mode: 'basic' })).rejects.toBeInstanceOf(EmptyInputError);
  });

  test('unclear requests produce a blocking question', async () => {
    const result = await compile('hmm', { mode: 'basic', now: FIXED_NOW });
    expect(result.spec.intent_type).toBe('unclear');
    expect(result.spec.open_questions.length).toBe(1);
    expect(result.spec.open_questions[0].blocking).toBe(true);
    expect(result.rendered).toContain('Open questions');
  });

  test('clarification answers become requirements and change the spec id', async () => {
    const base = await compile('Add payments', { mode: 'basic', now: FIXED_NOW });
    const clarified = await compile('Add payments', {
      mode: 'basic',
      now: FIXED_NOW,
      clarifications: [{ question: 'Which payment provider?', answer: 'Stripe' }],
    });

    expect(clarified.spec.id).not.toBe(base.spec.id);
    expect(clarified.spec.requirements.some((item) => item.statement.includes('Stripe'))).toBe(true);
  });
});

describe('M0 validation helpers', () => {
  test('caps open questions at three and keeps blocking questions first', async () => {
    const base = await compile('Add dark mode', { mode: 'basic', now: FIXED_NOW });
    const withQuestions = {
      ...base.spec,
      open_questions: [
        { id: 'q-1', question: 'low one', blocking: false },
        { id: 'q-2', question: 'block one', blocking: true },
        { id: 'q-3', question: 'low two', blocking: false },
        { id: 'q-4', question: 'block two', blocking: true },
      ],
    };

    const limited = limitOpenQuestions(withQuestions);
    expect(limited.open_questions.length).toBe(MAX_OPEN_QUESTIONS);
    expect(limited.open_questions.map((item) => item.id)).toEqual(['q-2', 'q-4', 'q-1']);
    expect(limited.assumptions.some((item) => item.needs_confirmation)).toBe(true);
  });

  test('pads acceptance criteria for tasks without one', async () => {
    const base = await compile('Add dark mode', { mode: 'basic', now: FIXED_NOW });
    const uncovered = {
      ...base.spec,
      acceptance_criteria: base.spec.acceptance_criteria.slice(0, 1),
    };

    const covered = ensureTaskCoverage(uncovered);
    expect(covered.acceptance_criteria.length).toBe(covered.tasks.length);
  });

  test('ModelOutputError keeps the raw text for the error screen', () => {
    const error = new ModelOutputError('extract', 'Invalid JSON', 'not json');
    expect(error.rawText).toBe('not json');
    expect(error.stage).toBe('extract');
  });
});
