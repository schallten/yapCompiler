import type { Spec } from '../ir';
import { enforceAssumptionConfidence, limitOpenQuestions } from '../validate/ambiguity';
import { ensureTaskCoverage } from '../validate/coverage';

/** Stage 6 — pure validation and floor checks. Same code in every mode. */
export function validateStage(spec: Spec): Spec {
  let checked = limitOpenQuestions(spec);
  checked = enforceAssumptionConfidence(checked);
  checked = ensureTaskCoverage(checked);
  return checked;
}
