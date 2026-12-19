import { describe, expect, test } from 'bun:test';
import type { Spec } from '../src/core/ir';
import { compile } from '../src/core/pipeline';
import { renderSpec, type RenderTarget } from '../src/core/render';
import { estimateTokens, fitSpecToBudget } from '../src/core/render/budget';
import { findMissingRenderedContent } from '../src/core/validate/coverage';

const FIXED_NOW = new Date('2026-01-01T00:00:00.000Z');

describe('M3 emitters and budget', () => {
  test('every non-JSON emitter keeps constraints, flagged assumptions, and acceptance criteria', async () => {
    const result = await compile(
      "Add a dark mode to the settings page. Don't touch the database or add new dependencies.",
      { mode: 'basic', now: FIXED_NOW },
    );
    const targets: RenderTarget[] = ['markdown', 'claude-code', 'codex'];

    for (const target of targets) {
      const rendered = renderSpec(result.spec, target);
      expect(rendered).toContain('Do not touch the database');
      expect(rendered).toContain('Do not add new dependencies');
      expect(findMissingRenderedContent(result.spec, rendered)).toEqual([]);
      for (const criterion of result.spec.acceptance_criteria) {
        expect(rendered).toContain(criterion.criterion);
      }
    }
  });

  test('claude-code emitter is an imperative task brief; codex emitter is AGENTS.md-shaped', async () => {
    const result = await compile('Add a search bar to the header. Do not change the API.', {
      mode: 'basic',
      now: FIXED_NOW,
    });

    const claude = renderSpec(result.spec, 'claude-code');
    expect(claude).toContain('# Task brief:');
    expect(claude).toContain('MUST NOT');
    expect(claude).toContain('## Done when');

    const codex = renderSpec(result.spec, 'codex');
    expect(codex).toContain('## Conventions');
    expect(codex).toContain('## Task');
    expect(codex).toContain('## Verification');
  });

  test('json target is the IR verbatim', async () => {
    const result = await compile('Add dark mode', { mode: 'basic', now: FIXED_NOW });
    const rendered = renderSpec(result.spec, 'json');
    expect(JSON.parse(rendered)).toEqual(result.spec);
  });

  test('over-budget output drops risks, then assumptions, then task prose', async () => {
    const base = await compile('Add dark mode to settings', { mode: 'basic', now: FIXED_NOW });
    const spec: Spec = {
      ...base.spec,
      risks: [
        { id: 'risk-1', risk: 'A long risk '.repeat(80), mitigation: 'Mitigate it.' },
      ],
      assumptions: [
        { id: 'asm-1', statement: 'Confirmed assumption '.repeat(40), confidence: 0.9, needs_confirmation: false },
        { id: 'asm-2', statement: 'Flagged assumption that must stay.', confidence: 0.3, needs_confirmation: true },
      ],
      tasks: base.spec.tasks.map((task) => ({
        ...task,
        detail: task.detail + ' ' + 'extra task prose '.repeat(40),
      })),
    };

    const render = (value: Spec) =>
      [
        ...value.constraints.map((item) => item.statement),
        ...value.assumptions.map((item) => `${item.statement}${item.needs_confirmation ? ' (needs confirmation)' : ''}`),
        ...value.tasks.map((item) => `${item.title} ${item.detail}`),
        ...value.acceptance_criteria.map((item) => item.criterion),
        ...value.risks.map((item) => `${item.risk} ${item.mitigation}`),
      ].join('\n');

    const trimmed = render({
      ...spec,
      risks: [],
      assumptions: spec.assumptions.filter((item) => item.needs_confirmation),
      tasks: spec.tasks.map((task) => ({ ...task, detail: '' })),
    });
    const budget = estimateTokens(trimmed) + 10;
    const fitted = fitSpecToBudget(spec, render, budget);

    expect(estimateTokens(fitted)).toBeLessThanOrEqual(budget);
    expect(fitted).not.toContain('A long risk');
    expect(fitted).not.toContain('Confirmed assumption');
    expect(fitted).not.toContain('extra task prose');
    expect(fitted).toContain('Flagged assumption that must stay.');
    for (const constraint of spec.constraints) {
      expect(fitted).toContain(constraint.statement);
    }
    for (const criterion of spec.acceptance_criteria) {
      expect(fitted).toContain(criterion.criterion);
    }
  });

  test('renderSpec rejects an unknown target', async () => {
    const result = await compile('Add dark mode', { mode: 'basic', now: FIXED_NOW });
    expect(() => renderSpec(result.spec, 'nope' as RenderTarget)).toThrow(/Unsupported/);
  });
});
