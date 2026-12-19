import { describe, expect, test } from 'bun:test';
import { runGate, type EvalCase } from '../eval/lib';
import { PROMPT_VERSION } from '../src/core/prompts';

const REPLAY_RESPONSES = [
  JSON.stringify({ intent_type: 'performance' }),
  JSON.stringify({
    goal: 'Make login faster',
    scope: { include: ['login'], exclude: [] },
    requirements: [{ statement: 'Make login faster', priority: 'must' }],
    constraints: [],
    non_goals: [],
    assumptions: [
      { statement: 'Assumed default for: login speed target', confidence: 0.4, needs_confirmation: true },
    ],
    open_questions: [{ question: 'Please clarify: login speed target?', blocking: true }],
  }),
  JSON.stringify({
    tasks: [
      { title: 'Measure login time', detail: 'Record a baseline.', priority: 'high' },
    ],
  }),
  JSON.stringify({
    acceptance_criteria: [{ criterion: 'Login is faster than baseline.', verify: 'manual' }],
    risks: [],
  }),
];

describe('M4 eval harness', () => {
  test('basic gate runs only basic_ok cases and passes a clean case', async () => {
    const cases: EvalCase[] = [
      {
        id: '001-basic',
        input: 'Add dark mode to settings. Do not touch the database.',
        expected: {
          tags: ['basic_ok'],
          intent_type: 'feature',
          must_retain: ['Do not touch the database'],
        },
      },
      {
        id: '002-ai-only',
        input: 'Make login faster',
        expected: { tags: ['requires_ai'], must_ask: ['login speed target'] },
      },
    ];

    const report = await runGate(cases, 'basic');
    expect(report.metrics.cases).toBe(1);
    expect(report.passed).toBe(true);
  });

  test('replay gate runs requires_ai cases from transcripts', async () => {
    const cases: EvalCase[] = [
      {
        id: '002-ai',
        input: 'Make login faster',
        expected: {
          tags: ['requires_ai'],
          intent_type: 'performance',
          must_ask: ['login speed target'],
        },
        transcript: {
          prompt_version: PROMPT_VERSION,
          provider: 'ollama',
          model: 'fixture',
          recorded_at: '2026-01-01T00:00:00.000Z',
          responses: REPLAY_RESPONSES,
        },
      },
    ];

    const report = await runGate(cases, 'replay');
    expect(report.passed).toBe(true);
    expect(report.results[0].clarification?.ok).toBe(true);
  });

  test('stale transcripts and missing constraints fail the gate', async () => {
    const staleCase: EvalCase = {
      id: '003-stale',
      input: 'Make login faster',
      expected: { tags: ['requires_ai'], must_ask: ['login speed target'] },
      transcript: {
        prompt_version: 'prompts-0',
        provider: 'ollama',
        model: 'fixture',
        recorded_at: '2026-01-01T00:00:00.000Z',
        responses: REPLAY_RESPONSES,
      },
    };
    const staleReport = await runGate([staleCase], 'replay');
    expect(staleReport.passed).toBe(false);
    expect(staleReport.failures.join('\n')).toContain('stale transcript');

    const retentionCase: EvalCase = {
      id: '004-retention',
      input: 'Add dark mode. Do not touch the database.',
      expected: {
        tags: ['basic_ok'],
        must_retain: ['Do not delete user accounts'],
      },
    };
    const retentionReport = await runGate([retentionCase], 'basic');
    expect(retentionReport.passed).toBe(false);
    expect(retentionReport.failures.join('\n')).toContain('not retained');
  });
});
