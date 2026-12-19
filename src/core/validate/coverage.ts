import type { AcceptanceCriterion, Spec } from '../ir';

/** Every task needs an acceptance criterion; add generic ones for tasks the model left uncovered. */
export function ensureTaskCoverage(spec: Spec): Spec {
  if (spec.acceptance_criteria.length >= spec.tasks.length) {
    return spec;
  }

  const criteria: AcceptanceCriterion[] = [...spec.acceptance_criteria];

  for (let index = criteria.length; index < spec.tasks.length; index += 1) {
    const task = spec.tasks[index];
    criteria.push({
      id: `ac-${criteria.length + 1}`,
      criterion: `Task complete: ${task.title}`,
      verify: 'manual',
    });
  }

  return { ...spec, acceptance_criteria: criteria };
}

/** Returns a list of rendered outputs that dropped something validation promised to keep. */
export function findMissingRenderedContent(spec: Spec, rendered: string): string[] {
  const missing: string[] = [];

  for (const constraint of spec.constraints) {
    if (constraint.kind === 'must-not' && !rendered.includes(constraint.statement)) {
      missing.push(`constraint ${constraint.id}`);
    }
  }

  for (const assumption of spec.assumptions) {
    if (assumption.needs_confirmation && !rendered.includes(assumption.statement)) {
      missing.push(`assumption ${assumption.id}`);
    }
  }

  return missing;
}

/** Stage 6 floor: throw instead of returning a spec whose rendered form lost required content. */
export function verifyRenderedFloor(spec: Spec, rendered: string): void {
  const missing = findMissingRenderedContent(spec, rendered);
  if (missing.length > 0) {
    throw new Error(`Rendered output is missing required content: ${missing.join(', ')}`);
  }
}
