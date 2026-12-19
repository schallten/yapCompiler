import type { IntentType } from '../ir';
import {
  buildExtractMessages,
  extractResponseSchema,
  type ExtractResponse,
} from '../prompts';
import { extractWithRules } from '../rules/extractRules';
import { requireStageProvider, runModelStage } from './modelStage';
import type { ExtractionResult, NormalizedInput, StageContext } from './types';

/** Stage 3 — pull goal, requirements, constraints, negations, and scope out of the request. */
export async function extractStage(
  input: NormalizedInput,
  intentType: IntentType,
  context: StageContext,
): Promise<ExtractionResult> {
  if (context.mode === 'basic') {
    return extractWithRules(input, intentType);
  }

  const provider = requireStageProvider(context);
  const response = await runModelStage({
    stage: 'extract',
    provider,
    messages: buildExtractMessages(input.text, input.clarifications, context.repoContext),
    schema: extractResponseSchema,
    maxTokens: 2400,
    signal: context.signal,
  });

  return responseToExtraction(response, intentType);
}

function responseToExtraction(response: ExtractResponse, intentType: IntentType): ExtractionResult {
  return {
    goal: response.goal.trim(),
    intent_type: intentType,
    scope: {
      include: response.scope.include.map((item) => item.trim()).filter(Boolean),
      exclude: response.scope.exclude.map((item) => item.trim()).filter(Boolean),
    },
    requirements: response.requirements.map((item, index) => ({
      id: `req-${index + 1}`,
      statement: item.statement.trim(),
      priority: item.priority,
    })),
    constraints: response.constraints.map((item, index) => ({
      id: `con-${index + 1}`,
      statement: item.statement.trim(),
      kind: item.kind,
    })),
    non_goals: response.non_goals.map((item) => item.trim()).filter(Boolean),
    assumptions: response.assumptions.map((item, index) => ({
      id: `asm-${index + 1}`,
      statement: item.statement.trim(),
      confidence: item.confidence,
      needs_confirmation: item.needs_confirmation,
    })),
    open_questions: response.open_questions.map((item, index) => ({
      id: `q-${index + 1}`,
      question: item.question.trim(),
      blocking: item.blocking,
    })),
  };
}
