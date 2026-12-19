import type { AcceptanceCriterion, IntentType, Risk, Task } from '../ir';
import { buildDeriveMessages, deriveResponseSchema } from '../prompts';
import { INTENT_TEMPLATES } from '../rules/templates';
import { requireStageProvider, runModelStage } from './modelStage';
import type { ExtractionResult, StageContext } from './types';

export interface DerivationResult {
  acceptance_criteria: AcceptanceCriterion[];
  risks: Risk[];
}

/** Stage 5 — derive acceptance criteria and risks from the intent and constraints. */
export async function deriveStage(
  intentType: IntentType,
  extraction: ExtractionResult,
  tasks: Task[],
  context: StageContext,
): Promise<DerivationResult> {
  if (context.mode === 'basic') {
    return deriveWithRules(intentType, extraction);
  }

  const provider = requireStageProvider(context);
  const response = await runModelStage({
    stage: 'derive',
    provider,
    messages: buildDeriveMessages(
      intentType,
      extraction,
      tasks,
      context.sourceText ?? extraction.goal,
      context.repoContext,
    ),
    schema: deriveResponseSchema,
    maxTokens: 1600,
    signal: context.signal,
  });

  return {
    acceptance_criteria: response.acceptance_criteria.map((item, index) => {
      const criterion: AcceptanceCriterion = {
        id: `ac-${index + 1}`,
        criterion: item.criterion.trim(),
        verify: item.verify,
      };
      if (item.verify === 'command' && item.command?.trim()) {
        criterion.command = item.command.trim();
      }
      return criterion;
    }),
    risks: response.risks.map((item, index) => ({
      id: `risk-${index + 1}`,
      risk: item.risk.trim(),
      mitigation: item.mitigation.trim(),
    })),
  };
}

export function deriveWithRules(intentType: IntentType, extraction: ExtractionResult): DerivationResult {
  const template = INTENT_TEMPLATES[intentType];

  const acceptanceCriteria: AcceptanceCriterion[] = template.tasks.map((task, index) => {
    const criterion: AcceptanceCriterion = {
      id: `ac-${index + 1}`,
      criterion: task.criterion,
      verify: task.verify,
    };
    if (task.command) criterion.command = task.command;
    return criterion;
  });

  if (extraction.constraints.some((constraint) => constraint.kind === 'must-not')) {
    acceptanceCriteria.push({
      id: `ac-${acceptanceCriteria.length + 1}`,
      criterion: 'All must-not constraints are respected.',
      verify: 'manual',
    });
  }

  const risks: Risk[] = template.risks.map((risk, index) => ({
    id: `risk-${index + 1}`,
    risk: risk.risk,
    mitigation: risk.mitigation,
  }));

  if (extraction.constraints.length > 0) {
    risks.push({
      id: `risk-${risks.length + 1}`,
      risk: 'The implementation may violate a stated constraint.',
      mitigation: 'Review every constraint in this spec before and after making changes.',
    });
  }

  return { acceptance_criteria: acceptanceCriteria, risks };
}
