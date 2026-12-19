import { describe, expect, test } from 'bun:test';
import { compile } from '../src/core/pipeline';
import { validateStage } from '../src/core/pipeline/validate';
import {
  convertOpenQuestionsToAssumptions,
  enforceAssumptionConfidence,
  MIN_ASSUMPTION_CONFIDENCE,
} from '../src/core/validate/ambiguity';
import { diffSpecs } from '../src/core/validate/diff';
import { detectRuleQuestions } from '../src/core/rules/clarifyRules';

const FIXED_NOW = new Date('2026-01-01T00:00:00.000Z');

const PAYMENT_QUESTION =
  'Which payment provider should handle payments (for example Stripe, PayPal, or Paddle)?';

describe('M2 basic pattern questions', () => {
  test('missing payment provider asks a blocking question', async () => {
    const result = await compile('Add payments', { mode: 'basic', now: FIXED_NOW });
    const question = result.spec.open_questions.find((item) =>
      item.question.includes('payment provider'),
    );
    expect(question).toBeDefined();
    expect(question?.blocking).toBe(true);
    expect(result.rendered).toContain('Open questions');
    expect(result.rendered).toContain(PAYMENT_QUESTION);
  });

  test('a named payment provider skips the payment question', async () => {
    const result = await compile('Add Stripe payments', { mode: 'basic', now: FIXED_NOW });
    expect(
      result.spec.open_questions.some((item) => item.question.includes('payment provider')),
    ).toBe(false);
  });

  test('vague performance request asks about the target; a measurable one does not', async () => {
    const vague = await compile('Make the login faster', { mode: 'basic', now: FIXED_NOW });
    expect(vague.spec.intent_type).toBe('performance');
    const question = vague.spec.open_questions.find((item) => item.question.includes('get faster'));
    expect(question).toBeDefined();
    expect(question?.blocking).toBe(false);

    const measured = await compile('Make the dashboard load faster under 200ms', {
      mode: 'basic',
      now: FIXED_NOW,
    });
    expect(
      measured.spec.open_questions.some((item) => item.question.includes('get faster')),
    ).toBe(false);
  });

  test('vague cleanup asks which parts; a concrete file skips the question', async () => {
    const vague = await compile('Refactor and clean up the code', {
      mode: 'basic',
      now: FIXED_NOW,
    });
    expect(vague.spec.intent_type).toBe('refactor');
    const question = vague.spec.open_questions.find((item) =>
      item.question.includes('Which files or parts'),
    );
    expect(question).toBeDefined();
    expect(question?.blocking).toBe(false);

    const anchored = await compile('Clean up src/utils.ts', { mode: 'basic', now: FIXED_NOW });
    expect(
      anchored.spec.open_questions.some((item) => item.question.includes('Which files or parts')),
    ).toBe(false);
  });

  test('contradictory constraint and request are surfaced, not resolved', async () => {
    const dbConflict = await compile(
      'Add a database column for user age. Do not touch the database.',
      { mode: 'basic', now: FIXED_NOW },
    );
    const dbQuestion = dbConflict.spec.open_questions.find((item) =>
      item.question.includes('takes priority'),
    );
    expect(dbQuestion).toBeDefined();
    expect(dbQuestion?.question).toContain('Do not touch the database');
    expect(dbQuestion?.blocking).toBe(true);
    expect(dbConflict.spec.constraints.some((item) => item.kind === 'must-not')).toBe(true);

    const depConflict = await compile(
      'Use lodash for the helper functions. Do not add new dependencies.',
      { mode: 'basic', now: FIXED_NOW },
    );
    expect(
      depConflict.spec.open_questions.some((item) => item.question.includes('takes priority')),
    ).toBe(true);
  });

  test('answered questions are not asked again on recompile', async () => {
    const result = await compile('Add payments', {
      mode: 'basic',
      now: FIXED_NOW,
      clarifications: [{ question: PAYMENT_QUESTION, answer: 'Stripe' }],
    });

    expect(
      result.spec.open_questions.some((item) => item.question.includes('payment provider')),
    ).toBe(false);
    expect(
      result.spec.requirements.some((item) => item.statement.includes('Stripe')),
    ).toBe(true);
  });

  test('rule questions never exceed the three-question cap and dedupe', () => {
    const extraction = {
      requirements: [
        { id: 'req-1', statement: 'Add payments', priority: 'must' as const },
        { id: 'req-2', statement: 'Add a database column for orders', priority: 'must' as const },
        { id: 'req-3', statement: 'Use lodash for helpers', priority: 'must' as const },
      ],
      constraints: [
        { id: 'con-1', statement: 'Do not touch the database', kind: 'must-not' as const },
        { id: 'con-2', statement: 'Do not add new dependencies', kind: 'must-not' as const },
      ],
    };

    const questions = detectRuleQuestions('Add payments', 'feature', extraction);
    expect(questions.length).toBe(3);
    expect(new Set(questions.map((item) => item.question)).size).toBe(3);
  });
});

describe('M2 assumptions, skip, and diff', () => {
  test('unanswered questions become flagged assumptions on compile anyway', async () => {
    const result = await compile('Add payments', { mode: 'basic', now: FIXED_NOW });
    const skipped = convertOpenQuestionsToAssumptions(result.spec);

    expect(skipped.open_questions.length).toBe(0);
    const flagged = skipped.assumptions.find((item) =>
      item.statement.includes('payment provider'),
    );
    expect(flagged).toBeDefined();
    expect(flagged?.needs_confirmation).toBe(true);
    expect(flagged?.confidence).toBeLessThan(MIN_ASSUMPTION_CONFIDENCE);
  });

  test('low-confidence assumptions are always flagged in stage 6', async () => {
    const base = await compile('Add dark mode', { mode: 'basic', now: FIXED_NOW });
    const withLowConfidence = {
      ...base.spec,
      assumptions: [
        { id: 'asm-1', statement: 'The theme is stored locally', confidence: 0.4, needs_confirmation: false },
      ],
    };

    const validated = validateStage(withLowConfidence);
    expect(validated.assumptions[0].needs_confirmation).toBe(true);
    expect(enforceAssumptionConfidence(validated)).toEqual(validated);
  });

  test('diff shows added requirements and resolved questions', async () => {
    const before = await compile('Add payments', { mode: 'basic', now: FIXED_NOW });
    const after = await compile('Add payments', {
      mode: 'basic',
      now: FIXED_NOW,
      clarifications: [{ question: PAYMENT_QUESTION, answer: 'Stripe' }],
    });

    const diff = diffSpecs(before.spec, after.spec);
    expect(
      diff.entries.some(
        (entry) =>
          entry.kind === 'added' &&
          entry.section === 'Requirement' &&
          entry.text.includes('Stripe'),
      ),
    ).toBe(true);
    expect(
      diff.entries.some(
        (entry) =>
          entry.kind === 'removed' &&
          entry.section === 'Question answered' &&
          entry.text === PAYMENT_QUESTION,
      ),
    ).toBe(true);
  });
});
