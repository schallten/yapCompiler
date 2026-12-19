import type { IntentType, Task } from '../ir';
import { buildDecomposeMessages, decomposeResponseSchema } from '../prompts';
import { INTENT_TEMPLATES } from '../rules/templates';
import { requireStageProvider, runModelStage } from './modelStage';
import type { ExtractionResult, StageContext } from './types';

function looksLikeFilePath(value: string): boolean {
  return !value.includes(' ') && (value.includes('/') || /\.[a-z0-9]{1,5}$/i.test(value));
}

/** Stage 4 — turn requirements into ordered implementation tasks. */
export async function decomposeStage(
  intentType: IntentType,
  extraction: ExtractionResult,
  context: StageContext,
): Promise<Task[]> {
  if (context.mode === 'basic') {
    return decomposeWithRules(intentType, extraction);
  }

  const provider = requireStageProvider(context);
  const response = await runModelStage({
    stage: 'decompose',
    provider,
    messages: buildDecomposeMessages(
      intentType,
      extraction,
      context.sourceText ?? extraction.goal,
      context.clarifications,
      context.repoContext,
    ),
    schema: decomposeResponseSchema,
    maxTokens: 2000,
    signal: context.signal,
  });

  return response.tasks.map((task, index) => {
    const builtTask: Task = {
      id: `task-${index + 1}`,
      title: task.title.trim(),
      detail: task.detail.trim(),
      depends_on: index === 0 ? [] : [`task-${index}`],
      priority: task.priority,
    };

    const cleanedFiles = (task.files_hint ?? []).map((item) => item.trim()).filter(Boolean);
    if (cleanedFiles.length > 0) {
      builtTask.files_hint = cleanedFiles;
    }

    return builtTask;
  });
}

export function decomposeWithRules(intentType: IntentType, extraction: ExtractionResult): Task[] {
  const template = INTENT_TEMPLATES[intentType];
  const goalText = extraction.goal.replace(/[.?!]+$/, '');
  const fileHints = extraction.scope.include.filter(looksLikeFilePath);

  return template.tasks.map((task, index) => {
    const taskId = `task-${index + 1}`;
    const builtTask: Task = {
      id: taskId,
      title: task.title,
      detail: task.detail.replaceAll('{goal}', goalText),
      depends_on: index === 0 ? [] : [`task-${index}`],
      priority: task.priority,
    };

    // Attach file hints to the main implementation task, not every task.
    if (index === 1 && fileHints.length > 0) {
      builtTask.files_hint = fileHints;
    }

    return builtTask;
  });
}
