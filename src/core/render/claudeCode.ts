import type { Spec } from '../ir';

/** Claude Code emitter: imperative task brief, file-oriented, session-scoped. */
export function renderClaudeCode(spec: Spec): string {
  const lines: string[] = [];

  lines.push(`# Task brief: ${spec.goal}`, '');
  lines.push(
    `Complete this task in the current repository and session. Intent type: ${spec.intent_type}.`,
    '',
  );

  if (spec.constraints.length > 0) {
    lines.push('## Constraints — follow every rule');
    for (const constraint of spec.constraints) {
      const prefix =
        constraint.kind === 'must-not'
          ? 'MUST NOT'
          : constraint.kind === 'must'
            ? 'MUST'
            : 'PREFER';
      lines.push(`- [${prefix}] ${constraint.statement}`);
    }
    lines.push('');
  }

  if (spec.requirements.length > 0) {
    lines.push('## Do');
    for (const requirement of spec.requirements) {
      lines.push(`- (${requirement.priority}) ${requirement.statement}`);
    }
    lines.push('');
  }

  if (spec.scope.include.length > 0 || spec.scope.exclude.length > 0) {
    lines.push('## Scope');
    if (spec.scope.include.length > 0) {
      lines.push(`- Touch: ${spec.scope.include.join(', ')}`);
    }
    if (spec.scope.exclude.length > 0) {
      lines.push(`- Leave alone: ${spec.scope.exclude.join(', ')}`);
    }
    lines.push('');
  }

  if (spec.non_goals.length > 0) {
    lines.push('## Non-goals');
    for (const nonGoal of spec.non_goals) {
      lines.push(`- ${nonGoal}`);
    }
    lines.push('');
  }

  if (spec.assumptions.length > 0) {
    lines.push('## Assumptions');
    for (const assumption of spec.assumptions) {
      const flag = assumption.needs_confirmation ? ' (needs confirmation)' : '';
      lines.push(`- ${assumption.statement}${flag}`);
    }
    lines.push('');
  }

  if (spec.open_questions.length > 0) {
    lines.push('## Open questions — ask before proceeding if blocking');
    for (const question of spec.open_questions) {
      const kind = question.blocking ? 'blocking' : 'non-blocking';
      lines.push(`- (${kind}) ${question.question}`);
    }
    lines.push('');
  }

  if (spec.tasks.length > 0) {
    lines.push('## Steps');
    spec.tasks.forEach((task, index) => {
      lines.push(`${index + 1}. ${task.title} [${task.priority}]`);
      if (task.files_hint && task.files_hint.length > 0) {
        lines.push(`   - Files: ${task.files_hint.join(', ')}`);
      }
      if (task.detail) {
        lines.push(`   - ${task.detail}`);
      }
    });
    lines.push('');
  }

  if (spec.acceptance_criteria.length > 0) {
    lines.push('## Done when');
    for (const criterion of spec.acceptance_criteria) {
      const command = criterion.command ? ` — run: ${criterion.command}` : '';
      lines.push(`- [${criterion.verify}] ${criterion.criterion}${command}`);
    }
    lines.push('');
  }

  if (spec.risks.length > 0) {
    lines.push('## Watch out');
    for (const risk of spec.risks) {
      lines.push(`- ${risk.risk} — Mitigate: ${risk.mitigation}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
