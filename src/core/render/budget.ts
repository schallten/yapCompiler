import type { Spec } from '../ir';

/** Default hard ceiling per emitter (~800 tokens). */
export const DEFAULT_TOKEN_BUDGET = 800;

/** Deterministic token estimate: ~4 characters per token. */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.ceil(trimmed.length / 4);
}

/**
 * Render a spec within the token budget.
 * Drop order: risks → non-flagged assumptions → task prose.
 * Never drop constraints, flagged assumptions, or acceptance criteria.
 */
export function fitSpecToBudget(
  spec: Spec,
  render: (spec: Spec) => string,
  maxTokens: number = DEFAULT_TOKEN_BUDGET,
): string {
  let current = spec;
  let output = render(current);
  if (estimateTokens(output) <= maxTokens) return output;

  const tryUpdate = (next: Spec): string | null => {
    current = next;
    output = render(current);
    return estimateTokens(output) <= maxTokens ? output : null;
  };

  if (current.risks.length > 0) {
    const fitted = tryUpdate({ ...current, risks: [] });
    if (fitted !== null) return fitted;
  }

  // Flagged assumptions must stay visible; only confirmed ones can be dropped.
  if (current.assumptions.some((assumption) => !assumption.needs_confirmation)) {
    const fitted = tryUpdate({
      ...current,
      assumptions: current.assumptions.filter((assumption) => assumption.needs_confirmation),
    });
    if (fitted !== null) return fitted;
  }

  if (current.tasks.some((task) => task.detail.length > 0)) {
    const fitted = tryUpdate({
      ...current,
      tasks: current.tasks.map((task) => ({ ...task, detail: '' })),
    });
    if (fitted !== null) return fitted;
  }

  return output;
}
