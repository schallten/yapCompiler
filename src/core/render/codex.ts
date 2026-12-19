import type { Spec } from '../ir';

/** Codex emitter: AGENTS.md-shaped, repo-scoped conventions then task then verification. */
export function renderCodex(spec: Spec): string {
  const lines: string[] = [];

  lines.push(`# Task: ${spec.goal}`, '');
  lines.push(`Intent type: ${spec.intent_type}`, '');

  lines.push('## Conventions');
  lines.push('- Follow the repository conventions and reuse the existing stack.');
  lines.push('- Keep the change focused on the task below.');
  for (const constraint of spec.constraints) {
    const prefix = constraint.kind === 'must-not' ? 'Do not violate' : constraint.kind.toUpperCase();
    lines.push(`- [${prefix}] ${constraint.statement}`);
  }
  lines.push('');

  lines.push('## Task');
  if (spec.requirements.length > 0) {
    for (const requirement of spec.requirements) {
      lines.push(`- (${requirement.priority}) ${requirement.statement}`);
    }
  } else {
    lines.push(`- ${spec.goal}`);
  }
  lines.push('');

  if (spec.scope.include.length > 0 || spec.scope.exclude.length > 0) {
    lines.push('## Scope');
    if (spec.scope.include.length > 0) {
      lines.push(`- Include: ${spec.scope.include.join(', ')}`);
    }
    if (spec.scope.exclude.length > 0) {
      lines.push(`- Exclude: ${spec.scope.exclude.join(', ')}`);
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

  if (spec.open_questions.length > 0) {
    lines.push('## Open questions');
    for (const question of spec.open_questions) {
      const kind = question.blocking ? 'blocking' : 'non-blocking';
      lines.push(`- (${kind}) ${question.question}`);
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

  if (spec.tasks.length > 0) {
    lines.push('## Plan');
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
    lines.push('## Verification');
    for (const criterion of spec.acceptance_criteria) {
      const command = criterion.command ? ` — command: \`${criterion.command}\`` : '';
      lines.push(`- [${criterion.verify}] ${criterion.criterion}${command}`);
    }
    lines.push('');
  }

  if (spec.risks.length > 0) {
    lines.push('## Risks');
    for (const risk of spec.risks) {
      lines.push(`- ${risk.risk} — Mitigation: ${risk.mitigation}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
