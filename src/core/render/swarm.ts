import type { Spec } from '../ir';

/**
 * Swarm emitter: one shared brief plus independent worker lanes.
 * A coordinator can hand each lane to a parallel subagent without shared-file fights.
 */
export function renderSwarm(spec: Spec): string {
  const lines: string[] = [];

  lines.push(`# Swarm brief: ${spec.goal}`, '');
  lines.push(
    `You are the coordinator for a set of parallel workers. Hand each worker lane below to a separate subagent, give every worker the shared context, and merge their results. Intent type: ${spec.intent_type}.`,
    '',
  );

  lines.push('## Shared context — every worker must follow this');
  if (spec.requirements.length > 0) {
    lines.push('### Requirements');
    for (const requirement of spec.requirements) {
      lines.push(`- (${requirement.priority}) ${requirement.statement}`);
    }
  }
  if (spec.constraints.length > 0) {
    lines.push('### Constraints — do not violate');
    for (const constraint of spec.constraints) {
      const prefix =
        constraint.kind === 'must-not' ? 'MUST NOT' : constraint.kind === 'must' ? 'MUST' : 'PREFER';
      lines.push(`- [${prefix}] ${constraint.statement}`);
    }
  }
  if (spec.scope.include.length > 0 || spec.scope.exclude.length > 0) {
    lines.push('### Scope');
    if (spec.scope.include.length > 0) {
      lines.push(`- Touch: ${spec.scope.include.join(', ')}`);
    }
    if (spec.scope.exclude.length > 0) {
      lines.push(`- Leave alone: ${spec.scope.exclude.join(', ')}`);
    }
  }
  if (spec.non_goals.length > 0) {
    lines.push('### Non-goals');
    for (const nonGoal of spec.non_goals) {
      lines.push(`- ${nonGoal}`);
    }
  }
  if (spec.assumptions.length > 0) {
    lines.push('### Assumptions');
    for (const assumption of spec.assumptions) {
      const flag = assumption.needs_confirmation ? ' (needs confirmation)' : '';
      lines.push(`- ${assumption.statement}${flag}`);
    }
  }
  if (spec.open_questions.length > 0) {
    lines.push('### Open questions — ask the coordinator if blocking');
    for (const question of spec.open_questions) {
      const kind = question.blocking ? 'blocking' : 'non-blocking';
      lines.push(`- (${kind}) ${question.question}`);
    }
  }
  lines.push('');

  lines.push('## Worker lanes — run in parallel');
  lines.push('');
  spec.tasks.forEach((task, index) => {
    lines.push(`### Lane ${index + 1} — ${task.title} [${task.priority}]`);
    lines.push(`- Owns: ${task.id}`);
    if (task.depends_on.length > 0) {
      lines.push(`- Wait for: ${task.depends_on.join(', ')}`);
    } else {
      lines.push('- Wait for: nothing — start now');
    }
    if (task.files_hint && task.files_hint.length > 0) {
      lines.push(`- Files: ${task.files_hint.join(', ')}`);
    }
    if (task.detail) {
      lines.push(`- Task: ${task.detail}`);
    }
    lines.push('- Do not edit files outside this lane. Report a conflict to the coordinator instead.');
    lines.push('');
  });

  if (spec.acceptance_criteria.length > 0) {
    lines.push('## Done when — coordinator checks every lane against these');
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
