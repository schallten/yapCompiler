import type {
  Assumption,
  Constraint,
  IntentType,
  OpenQuestion,
  Requirement,
} from '../ir';
import type { ExtractionResult, NormalizedInput } from '../pipeline/types';
import {
  MUST_NOT_PATTERNS,
  MUST_PATTERNS,
  PREFER_PATTERNS,
  PRIORITY_COULD_PATTERNS,
  PRIORITY_SHOULD_PATTERNS,
  REQUEST_VERBS,
} from './lexicon';
import { detectRuleQuestions } from './clarifyRules';
import { DEFAULT_ASSUMPTIONS } from './templates';
import {
  capitalizeFirst,
  cleanClause,
  dedupeStrings,
  normalizeStatement,
  splitIntoClauses,
} from './text';

const GENERIC_EXCLUDES = new Set([
  'anything',
  'something',
  'it',
  'them',
  'this',
  'that',
  'stuff',
  'things',
  'others',
  'the rest',
  'anything else',
]);

function cleanScopeItem(item: string, stripArticle = true): string {
  let cleaned = item.replace(/\s+/g, ' ').trim();
  if (stripArticle) {
    cleaned = cleaned.replace(/^(?:the|a|an|some|any|our|my)\s+/i, '');
  }
  cleaned = cleaned.replace(/\s+(?:to|in|on|for|with|using|from|that|which)$/i, '');
  return cleaned.trim();
}

function collectIncludedScope(text: string, goal: string): string[] {
  const found: string[] = [];

  for (const match of text.matchAll(/`([^`]+)`|"([^"]+)"/g)) {
    const value = match[1] ?? match[2];
    if (value) found.push(value);
  }

  for (const match of text.matchAll(
    /\b(?:[\w.-]+\/)+[\w.-]+\b|\b[\w-]+\.(?:ts|tsx|js|jsx|py|rs|go|css|html|json|md|sql|yml|yaml)\b/g,
  )) {
    found.push(match[0]);
  }

  const verbPattern = new RegExp(
    `\\b(?:${REQUEST_VERBS.join('|')})\\s+(?:a\\s+|an\\s+|the\\s+|some\\s+)?([^,.;?]+?)(?=\\s+(?:to|in|on|for|with|using|from|that|which|without|so|when|if)\\b|$)`,
    'gi',
  );
  for (const match of text.matchAll(verbPattern)) {
    found.push(match[1]);
  }

  const targetPattern =
    /\b(?:to|in|on|for|with|using)\s+(?:the\s+|our\s+|my\s+)?([a-zA-Z][\w-]*(?:\s+[a-zA-Z][\w-]*){0,3})(?=\s*(?:[,.;?!]|$))/gi;
  for (const match of text.matchAll(targetPattern)) {
    found.push(match[1]);
  }

  const cleaned = found
    .map((item) => cleanScopeItem(item))
    .filter((item) => item.length >= 2 && item.length <= 60)
    .filter((item) => !/^(?:it|them|me|us|this|that|now|later|soon|today|example)$/i.test(item));

  const unique = dedupeStrings(cleaned).slice(0, 6);
  return unique.length > 0 ? unique : goal ? [goal] : [];
}

function collectExcludedScope(text: string, constraints: Constraint[]): string[] {
  const found: string[] = [];

  for (const match of text.matchAll(/\b(?:except|other than|excluding|but not)\s+([^,.;]+)/gi)) {
    found.push(match[1]);
  }

  const objectPattern =
    /\b(?:touch(?:ing)?|chang(?:e|ing)|modif(?:y|ying)|alter(?:ing)?|remov(?:e|ing)|break(?:ing)?|affect(?:ing)?|delet(?:e|ing)|renam(?:e|ing)|replac(?:e|ing)|edit(?:ing)?)\s+((?:the|any|our|existing|my)?\s*[^,.;]+)/i;

  for (const constraint of constraints) {
    if (constraint.kind !== 'must-not') continue;
    const match = constraint.statement.match(objectPattern);
    if (!match) continue;
    const object = cleanScopeItem(match[1], false);
    if (!GENERIC_EXCLUDES.has(object.toLowerCase())) {
      found.push(object);
    }
  }

  const cleaned = found
    .map((item) => cleanScopeItem(item, false))
    .filter((item) => item.length >= 2 && item.length <= 60)
    .filter((item) => !GENERIC_EXCLUDES.has(item.toLowerCase()));

  return dedupeStrings(cleaned).slice(0, 4);
}

function findRequirementPriority(clause: string): Requirement['priority'] {
  if (PRIORITY_COULD_PATTERNS.some((pattern) => pattern.test(clause))) return 'could';
  if (PRIORITY_SHOULD_PATTERNS.some((pattern) => pattern.test(clause))) return 'should';
  return 'must';
}

export function extractWithRules(input: NormalizedInput, intentType: IntentType): ExtractionResult {
  const clauses = splitIntoClauses(input.text);

  const requirements: Requirement[] = [];
  const constraints: Constraint[] = [];
  const seenConstraints = new Set<string>();

  for (const clause of clauses) {
    const isMustNot = MUST_NOT_PATTERNS.some((pattern) => pattern.test(clause));
    const isPrefer = !isMustNot && PREFER_PATTERNS.some((pattern) => pattern.test(clause));
    const isMust = !isMustNot && !isPrefer && MUST_PATTERNS.some((pattern) => pattern.test(clause));

    if (isMustNot || isPrefer || isMust) {
      const statement = normalizeStatement(clause);
      const kind: Constraint['kind'] = isMustNot ? 'must-not' : isPrefer ? 'prefer' : 'must';
      const key = statement.toLowerCase();

      if (statement && !seenConstraints.has(key)) {
        seenConstraints.add(key);
        constraints.push({
          id: `con-${constraints.length + 1}`,
          statement,
          kind,
        });
      }
      continue;
    }

    const statement = normalizeStatement(clause);
    if (!statement) continue;
    requirements.push({
      id: `req-${requirements.length + 1}`,
      statement,
      priority: findRequirementPriority(clause),
    });
  }

  // Answers to earlier clarification questions become requirements.
  for (const clarification of input.clarifications) {
    const question = clarification.question.replace(/\?+\s*$/, '').trim();
    const answer = clarification.answer.trim();
    if (!answer) continue;
    requirements.push({
      id: `req-${requirements.length + 1}`,
      statement: `Clarification — ${question}: ${answer}`,
      priority: 'must',
    });
  }

  const goal =
    requirements[0]?.statement ||
    constraints[0]?.statement ||
    cleanClause(clauses[0] ?? '') ||
    'Unclear request';

  const excluded = collectExcludedScope(input.text, constraints);
  const scope = {
    include: collectIncludedScope(input.text, goal),
    exclude: excluded,
  };
  const non_goals = excluded.map((item) => `Modify ${item}`);

  const assumptions: Assumption[] = [];
  if (DEFAULT_ASSUMPTIONS[intentType]) {
    const confidence = intentType === 'unclear' ? 0.4 : 0.7;
    assumptions.push({
      id: 'asm-1',
      statement: DEFAULT_ASSUMPTIONS[intentType],
      confidence,
      needs_confirmation: confidence < 0.6,
    });
  }

  const open_questions: OpenQuestion[] = [];
  if (intentType === 'unclear') {
    open_questions.push({
      id: 'q-1',
      question: 'What would you like to build or change? Please describe the outcome you want.',
      blocking: true,
    });
  }

  // Curated pattern questions: missing choices, vague scope, contradictions.
  for (const ruleQuestion of detectRuleQuestions(
    input.text,
    intentType,
    { requirements, constraints },
    input.clarifications,
  )) {
    open_questions.push({
      id: `q-${open_questions.length + 1}`,
      question: ruleQuestion.question,
      blocking: ruleQuestion.blocking,
    });
  }

  if (requirements.length === 0 && constraints.length === 0) {
    return {
      goal: 'Unclear request',
      intent_type: intentType,
      scope: { include: [], exclude: [] },
      requirements: [],
      constraints: [],
      non_goals: [],
      assumptions,
      open_questions,
    };
  }

  return {
    goal: capitalizeFirst(goal),
    intent_type: intentType,
    scope,
    requirements,
    constraints,
    non_goals,
    assumptions,
    open_questions,
  };
}
