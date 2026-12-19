import type { Spec } from '../ir';

export interface SpecDiffEntry {
  kind: 'added' | 'removed' | 'changed';
  section: string;
  text: string;
}

export interface SpecDiff {
  entries: SpecDiffEntry[];
}

function diffStatements(
  entries: SpecDiffEntry[],
  section: string,
  before: string[],
  after: string[],
): void {
  const beforeSet = new Set(before);
  const afterSet = new Set(after);

  for (const item of after) {
    if (!beforeSet.has(item)) {
      entries.push({ kind: 'added', section, text: item });
    }
  }
  for (const item of before) {
    if (!afterSet.has(item)) {
      entries.push({ kind: 'removed', section, text: item });
    }
  }
}

/** Pure comparison of two specs, used to show what a clarification answer changed. */
export function diffSpecs(previous: Spec, next: Spec): SpecDiff {
  const entries: SpecDiffEntry[] = [];

  if (previous.goal !== next.goal) {
    entries.push({
      kind: 'changed',
      section: 'Goal',
      text: `${previous.goal} → ${next.goal}`,
    });
  }

  diffStatements(
    entries,
    'Requirement',
    previous.requirements.map((item) => item.statement),
    next.requirements.map((item) => item.statement),
  );

  diffStatements(
    entries,
    'Constraint',
    previous.constraints.map((item) => `[${item.kind}] ${item.statement}`),
    next.constraints.map((item) => `[${item.kind}] ${item.statement}`),
  );

  diffStatements(
    entries,
    'Assumption',
    previous.assumptions.map((item) => item.statement),
    next.assumptions.map((item) => item.statement),
  );

  const beforeQuestions = previous.open_questions.map((item) => item.question);
  const afterQuestions = next.open_questions.map((item) => item.question);
  const afterQuestionSet = new Set(afterQuestions);

  for (const question of beforeQuestions) {
    if (!afterQuestionSet.has(question)) {
      entries.push({ kind: 'removed', section: 'Question answered', text: question });
    }
  }
  diffStatements(entries, 'Question', beforeQuestions, afterQuestions);

  diffStatements(
    entries,
    'Task',
    previous.tasks.map((item) => item.title),
    next.tasks.map((item) => item.title),
  );

  return { entries };
}
