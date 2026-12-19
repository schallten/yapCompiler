import type { Spec } from '../ir';

export const MAX_OPEN_QUESTIONS = 3;
export const MIN_ASSUMPTION_CONFIDENCE = 0.6;

/**
 * Keep clarification short: never more than 3 questions.
 * Questions that don't fit become flagged assumptions so nothing disappears silently.
 */
export function limitOpenQuestions(spec: Spec): Spec {
  if (spec.open_questions.length <= MAX_OPEN_QUESTIONS) {
    return spec;
  }

  const ordered = [...spec.open_questions].sort(
    (left, right) => Number(right.blocking) - Number(left.blocking),
  );

  const keptQuestions = ordered.slice(0, MAX_OPEN_QUESTIONS);
  const droppedQuestions = ordered.slice(MAX_OPEN_QUESTIONS);
  const assumptions = [...spec.assumptions];

  for (const question of droppedQuestions) {
    assumptions.push({
      id: `asm-${assumptions.length + 1}`,
      statement: `Unanswered question: ${question.question}`,
      confidence: 0.3,
      needs_confirmation: true,
    });
  }

  return {
    ...spec,
    open_questions: keptQuestions,
    assumptions,
  };
}

/** One rule in one place: an assumption below the confidence floor must be flagged. */
export function enforceAssumptionConfidence(spec: Spec): Spec {
  const needsFlag = spec.assumptions.some(
    (assumption) =>
      assumption.confidence < MIN_ASSUMPTION_CONFIDENCE && !assumption.needs_confirmation,
  );
  if (!needsFlag) return spec;

  return {
    ...spec,
    assumptions: spec.assumptions.map((assumption) =>
      assumption.confidence < MIN_ASSUMPTION_CONFIDENCE && !assumption.needs_confirmation
        ? { ...assumption, needs_confirmation: true }
        : assumption,
    ),
  };
}

/**
 * "Compile anyway": unanswered questions become flagged assumptions.
 * Nothing is silently dropped; the user can see what was not answered.
 */
export function convertOpenQuestionsToAssumptions(spec: Spec): Spec {
  if (spec.open_questions.length === 0) return spec;

  const assumptions = [...spec.assumptions];
  for (const question of spec.open_questions) {
    assumptions.push({
      id: `asm-${assumptions.length + 1}`,
      statement: `Unanswered question: ${question.question}`,
      confidence: 0.3,
      needs_confirmation: true,
    });
  }

  return {
    ...spec,
    open_questions: [],
    assumptions,
  };
}
