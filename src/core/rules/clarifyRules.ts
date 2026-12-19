import type { Constraint, IntentType, Requirement } from '../ir';
import type { Clarification } from '../pipeline/types';

export interface RuleQuestion {
  question: string;
  blocking: boolean;
}

interface RuleQuestionCandidate extends RuleQuestion {
  /** Also treat a clarification as an answer when its question matches this. */
  answeredPattern: RegExp;
}

const PAYMENT_PROVIDER_PATTERN =
  /\b(?:stripe|paypal|square|adyen|braintree|paddle|lemon\s?squeezy|razorpay|authorize\.?net|mollie|klarna|paystack|flutterwave|mercado\s?pago|apple\s?pay|google\s?pay|shop\s?pay)\b/i;

const MEASURABLE_TARGET_PATTERN =
  /\b\d+(?:\.\d+)?\s*(?:ms|msec|milliseconds?|s|sec|seconds?|%|percent|x|times)\b|\b(?:under|below|less than|at most|within)\s+\d+/i;

const VAGUE_CLEANUP_PATTERN =
  /\b(?:clean\s*up|tidy(?:\s+up)?|simplify|reorgani[sz]e|restructure|improve)\b[^.!?]*\b(?:code|codebase|project|everything|stuff|files?)\b/i;

const CONCRETE_ANCHOR_PATTERN =
  /`[^`]+`|"[^"]+"|\b[\w-]+\.(?:tsx?|jsx?|mjs|cjs|py|rs|go|rb|java|kt|css|scss|html|json|md|sql|ya?ml)\b|\/[\w./-]+/i;

const DB_FORBID_PATTERN = /\b(?:touch|change|modify|alter|edit|update|migrate)\b[^.!?]*\bdatabase\b/i;
const DB_WORK_PATTERN = /\b(?:database|migrations?|schema|columns?|sql|quer(?:y|ies))\b/i;

const DEP_FORBID_PATTERN =
  /\b(?:add|install|introduce|use|include)\b[^.!?]*\b(?:dependenc(?:y|ies)|packages?|librar(?:y|ies))\b/i;
const DEP_WORK_PATTERN =
  /\b(?:use|install|add|introduce|import|switch to|with)\s+(?:a\s+|the\s+|new\s+)?(?:library|package|framework|dependency|plugin|sdk)\b/i;
const KNOWN_LIBRARIES =
  /\b(?:lodash|axios|moment|dayjs|date-fns|react-query|@tanstack\/[\w-]+|zustand|redux|mobx|jquery|express|fastify|prisma|drizzle|mongoose|socket\.io)\b/i;

const UI_FORBID_PATTERN =
  /\b(?:change|touch|modify|alter|redesign|restyle|update)\b[^.!?]*\b(?:ui|design|layout|styles?|styling|css|theme)\b/i;

function findContradiction(
  constraints: Constraint[],
  requirements: Requirement[],
  forbidPattern: RegExp,
  workPattern: RegExp,
): { work: string; forbid: string } | null {
  const forbid = constraints.find(
    (constraint) => constraint.kind === 'must-not' && forbidPattern.test(constraint.statement),
  );
  if (!forbid) return null;

  const work =
    requirements.find((requirement) => workPattern.test(requirement.statement)) ??
    constraints.find(
      (constraint) => constraint.kind !== 'must-not' && workPattern.test(constraint.statement),
    );
  if (!work) return null;

  return { work: work.statement, forbid: forbid.statement };
}

/**
 * Curated basic-mode clarification rules.
 * These only detect patterns a computer can match: missing concrete choices,
 * vague words with nothing to anchor them, and visibly contradictory pairs.
 * Everything that needs real understanding is left to AI mode.
 */
export function detectRuleQuestions(
  text: string,
  intentType: IntentType,
  extraction: { requirements: Requirement[]; constraints: Constraint[] },
  clarifications: Clarification[] = [],
): RuleQuestion[] {
  const candidates: RuleQuestionCandidate[] = [];
  const { requirements, constraints } = extraction;

  if (/\bpayments?\b/i.test(text) && !PAYMENT_PROVIDER_PATTERN.test(text)) {
    candidates.push({
      question:
        'Which payment provider should handle payments (for example Stripe, PayPal, or Paddle)?',
      blocking: true,
      answeredPattern: /\bpayment\b/i,
    });
  }

  if (intentType === 'performance' && !MEASURABLE_TARGET_PATTERN.test(text)) {
    candidates.push({
      question: 'What should get faster, and what target or measurement shows it worked?',
      blocking: false,
      answeredPattern: /\b(?:faster|performance|speed|measur\w*|target)\b/i,
    });
  }

  if (
    intentType === 'refactor' &&
    VAGUE_CLEANUP_PATTERN.test(text) &&
    !CONCRETE_ANCHOR_PATTERN.test(text)
  ) {
    candidates.push({
      question: 'Which files or parts should be changed, and what should be different about them?',
      blocking: false,
      answeredPattern: /\bwhich (?:files|parts)\b/i,
    });
  }

  const dbConflict = findContradiction(constraints, requirements, DB_FORBID_PATTERN, DB_WORK_PATTERN);
  if (dbConflict) {
    candidates.push({
      question: `The request asks for "${dbConflict.work}" but also says "${dbConflict.forbid}". Which takes priority?`,
      blocking: true,
      answeredPattern: /\b(?:database|schema|priority|takes precedence)\b/i,
    });
  }

  const depConflict = findContradiction(
    constraints,
    requirements,
    DEP_FORBID_PATTERN,
    new RegExp(`${DEP_WORK_PATTERN.source}|${KNOWN_LIBRARIES.source}`, 'i'),
  );
  if (depConflict) {
    candidates.push({
      question: `The request asks for "${depConflict.work}" but also says "${depConflict.forbid}". Which takes priority?`,
      blocking: true,
      answeredPattern: /\b(?:dependenc\w*|packages?|librar\w*|priority|takes precedence)\b/i,
    });
  }

  const uiForbid = constraints.find(
    (constraint) => constraint.kind === 'must-not' && UI_FORBID_PATTERN.test(constraint.statement),
  );
  if (uiForbid && intentType === 'design') {
    candidates.push({
      question: `The request is a design change but also says "${uiForbid.statement}". Which takes priority?`,
      blocking: true,
      answeredPattern: /\b(?:ui|design|layout|priority|takes precedence)\b/i,
    });
  }

  const seen = new Set<string>();
  const results: RuleQuestion[] = [];

  for (const candidate of candidates) {
    const key = candidate.question.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const isAnswered = clarifications.some(
      (clarification) =>
        clarification.question.trim() === candidate.question ||
        candidate.answeredPattern.test(clarification.question),
    );
    if (isAnswered) continue;

    results.push({ question: candidate.question, blocking: candidate.blocking });
  }

  return results;
}
