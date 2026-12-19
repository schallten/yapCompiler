import type { IntentType } from '../ir';
import { buildClassifyMessages, classifyResponseSchema } from '../prompts';
import { classifyWithRules } from '../rules/classifyRules';
import { requireStageProvider, runModelStage } from './modelStage';
import type { NormalizedInput, StageContext } from './types';

/** Stage 2 — decide what kind of request this is. */
export async function classifyStage(
  input: NormalizedInput,
  context: StageContext,
): Promise<IntentType> {
  if (context.mode === 'basic') {
    return classifyWithRules(input.textForStages);
  }

  const provider = requireStageProvider(context);
  const response = await runModelStage({
    stage: 'classify',
    provider,
    messages: buildClassifyMessages(input.text, input.clarifications, context.repoContext),
    schema: classifyResponseSchema,
    maxTokens: 300,
    signal: context.signal,
  });

  return response.intent_type;
}
