import type { Spec } from '../ir';

export function renderMarkdown(spec: Spec): string {
  const lines: string[] = [];

  lines.push(`# ${spec.goal}`, '');
  lines.push(`**Intent:** ${spec.intent_type}`, '');

  if (spec.requirements.length > 0) {
    lines.push('## Requirements');
    for (const requirement of spec.requirements) {
      lines.push(`- **${requirement.id}** (${requirement.priority}): ${requirement.statement}`);
    }
    lines.push('');
  }

  if (spec.constraints.length > 0) {
    lines.push('## Constraints');
    for (const constraint of spec.constraints) {
      lines.push(`- **${constraint.id}** (${constraint.kind}): ${constraint.statement}`);
    }
    lines.push('');
  }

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

  if (spec.assumptions.length > 0) {
    lines.push('## Assumptions');
    for (const assumption of spec.assumptions) {
      const confidence = assumption.confidence.toFixed(2);
      const flag = assumption.needs_confirmation ? ', needs confirmation' : '';
      lines.push(`- **${assumption.id}** (confidence ${confidence}${flag}): ${assumption.statement}`);
    }
    lines.push('');
  }

  if (spec.open_questions.length > 0) {
    lines.push('## Open questions');
    for (const question of spec.open_questions) {
      const kind = question.blocking ? 'blocking' : 'non-blocking';
      lines.push(`- **${question.id}** (${kind}): ${question.question}`);
    }
    lines.push('');
  }

  if (spec.tasks.length > 0) {
    lines.push('## Tasks');
    spec.tasks.forEach((task, index) => {
      const extra: string[] = [task.priority];
      if (task.depends_on.length > 0) {
        extra.push(`depends on ${task.depends_on.join(', ')}`);
      }
      lines.push(`${index + 1}. **${task.id}** ${task.title} (${extra.join(', ')})`);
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
    lines.push('## Acceptance criteria');
    for (const criterion of spec.acceptance_criteria) {
      const command = criterion.command ? ` [${criterion.command}]` : '';
      lines.push(`- **${criterion.id}** (${criterion.verify}): ${criterion.criterion}${command}`);
    }
    lines.push('');
  }

  if (spec.risks.length > 0) {
    lines.push('## Risks');
    for (const risk of spec.risks) {
      lines.push(`- **${risk.id}**: ${risk.risk} — Mitigation: ${risk.mitigation}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}
