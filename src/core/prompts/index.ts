import { z } from 'zod';
import { IntentTypeSchema } from '../ir';
import type { Message } from '../ports';
import type { Clarification, ExtractionResult } from '../pipeline/types';
import type { Task } from '../ir';

/** Bump whenever any prompt text or stage schema changes (eval fixtures check this). */
export const PROMPT_VERSION = 'prompts-3';

export const classifyResponseSchema = z.object({
  intent_type: IntentTypeSchema,
});

export const extractResponseSchema = z.object({
  goal: z.string(),
  scope: z.object({
    include: z.array(z.string()),
    exclude: z.array(z.string()),
  }),
  requirements: z.array(
    z.object({
      statement: z.string(),
      priority: z.enum(['must', 'should', 'could']),
    }),
  ),
  constraints: z.array(
    z.object({
      statement: z.string(),
      kind: z.enum(['must', 'must-not', 'prefer']),
    }),
  ),
  non_goals: z.array(z.string()),
  assumptions: z.array(
    z.object({
      statement: z.string(),
      confidence: z.number().min(0).max(1),
      needs_confirmation: z.boolean(),
    }),
  ),
  open_questions: z.array(
    z.object({
      question: z.string(),
      blocking: z.boolean(),
    }),
  ),
});

export const decomposeResponseSchema = z.object({
  tasks: z
    .array(
      z.object({
        title: z.string(),
        detail: z.string(),
        priority: z.enum(['high', 'medium', 'low']),
        files_hint: z.array(z.string()).optional(),
      }),
    )
    .min(1),
});

export const deriveResponseSchema = z.object({
  acceptance_criteria: z.array(
    z.object({
      criterion: z.string(),
      verify: z.enum(['manual', 'test', 'command']),
      command: z.string().optional(),
    }),
  ),
  risks: z.array(
    z.object({
      risk: z.string(),
      mitigation: z.string(),
    }),
  ),
});

export type ExtractResponse = z.infer<typeof extractResponseSchema>;
export type DecomposeResponse = z.infer<typeof decomposeResponseSchema>;
export type DeriveResponse = z.infer<typeof deriveResponseSchema>;

const SHARED_JSON_RULE =
  'Return only a single JSON object that matches the provided JSON schema. Do not wrap it in markdown or add commentary.';

function formatClarifications(clarifications: Clarification[] = []): string {
  if (clarifications.length === 0) return '';
  const lines = clarifications.map(
    (item) => `- Question: ${item.question}\n  Answer: ${item.answer}`,
  );
  return `\n\nClarifications already answered by the user:\n${lines.join('\n')}`;
}

function formatRepoContext(repoContext?: string): string {
  const trimmed = repoContext?.trim();
  if (!trimmed) return '';
  return `\n\nRepository context (use real paths and conventions from this context when relevant; do not invent files):\n${trimmed}`;
}

const CLASSIFY_SYSTEM_PROMPT = [
  'You are the classification stage of YapCompiler, a compiler that turns messy human requests into engineering specifications.',
  'Choose exactly one intent_type:',
  '- feature: a new capability or behavior',
  '- bugfix: broken behavior, errors, crashes, or regressions',
  '- refactor: restructuring code without changing behavior',
  '- performance: making something faster or lighter',
  '- design: visual, layout, styling, or UX changes',
  '- infra: deployment, CI, configuration, hosting, or environment work',
  '- test: adding or improving tests',
  '- docs: documentation, README, guides, or comments',
  '- unclear: too vague to tell what kind of request it is',
  SHARED_JSON_RULE,
].join('\n');

const EXTRACT_SYSTEM_PROMPT = [
  'You are the extraction stage of YapCompiler. Turn the user request into structured, implementation-ready fields.',
  'Rules:',
  '- goal: one clear sentence describing the desired outcome.',
  '- requirements: concrete things the implementation must do. Stay grounded in the request; do not invent details.',
  '- constraints: rules and limitations. Negations ("do not", "never", "without", "must not") are first-class constraints and must have kind "must-not". Use "must" for hard requirements and "prefer" for soft preferences.',
  '- scope.include: specific features, screens, components, or file paths mentioned. scope.exclude: things explicitly out of scope.',
  '- non_goals: outcomes the implementation should not pursue.',
  '- assumptions: defaults you had to assume. Give a confidence from 0 to 1. If confidence is below 0.6, either ask an open question or set needs_confirmation to true.',
  '- open_questions: at most 3 high-impact questions. Mark blocking true only when implementing without an answer would likely produce a wrong or risky result. Do not ask about details that are already clear.',
  '- Vague or ambiguous requests (for example "make login faster" with no target, or "clean up the code") must produce an open question or a low-confidence assumption. Never silently guess.',
  '- Contradictions: when the request asks for something and also forbids it (for example "make it faster" and "do not touch the database"), surface the tension as an open question that asks which side takes priority. Never silently pick a side.',
  '- Keep every statement concise and specific so a coding agent can act on it.',
  SHARED_JSON_RULE,
].join('\n');

const DECOMPOSE_SYSTEM_PROMPT = [
  'You are the decomposition stage of YapCompiler. Break the request into 4 to 7 ordered implementation tasks.',
  'Rules:',
  '- Titles are short imperative phrases.',
  '- Details explain what to do and reference the request and constraints.',
  '- priority: high for the core change, medium for supporting work, low for final checks.',
  '- files_hint: include only file paths explicitly mentioned in the request. Omit the field when there are none.',
  '- Order tasks so earlier tasks enable later ones.',
  SHARED_JSON_RULE,
].join('\n');

const DERIVE_SYSTEM_PROMPT = [
  'You are the derivation stage of YapCompiler. Produce acceptance criteria and risks for the spec.',
  'Rules:',
  '- acceptance_criteria: concrete, checkable criteria covering every task (at least one per task) and every must-not constraint.',
  '- verify: "manual" for human checks, "test" for automated tests, "command" only when a specific command is stated or obvious from the request (include command in that case).',
  '- risks: 1 to 3 real risks, each with a practical mitigation.',
  '- Never drop or weaken a constraint from the request.',
  SHARED_JSON_RULE,
].join('\n');

export function buildClassifyMessages(
  text: string,
  clarifications: Clarification[] = [],
  repoContext?: string,
): Message[] {
  return [
    { role: 'system', content: CLASSIFY_SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Request:\n${text}${formatClarifications(clarifications)}${formatRepoContext(repoContext)}`,
    },
  ];
}

export function buildExtractMessages(
  text: string,
  clarifications: Clarification[] = [],
  repoContext?: string,
): Message[] {
  return [
    { role: 'system', content: EXTRACT_SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Request:\n${text}${formatClarifications(clarifications)}${formatRepoContext(repoContext)}`,
    },
  ];
}

export function buildDecomposeMessages(
  intentType: string,
  extraction: ExtractionResult,
  text: string,
  clarifications: Clarification[] = [],
  repoContext?: string,
): Message[] {
  const requirements = extraction.requirements.map((item) => `- ${item.statement}`).join('\n');
  const constraints = extraction.constraints
    .map((item) => `- [${item.kind}] ${item.statement}`)
    .join('\n');

  const userContent = [
    `Original request:\n${text}${formatClarifications(clarifications)}`,
    `Intent type: ${intentType}`,
    `Goal: ${extraction.goal}`,
    requirements ? `Requirements:\n${requirements}` : '',
    constraints ? `Constraints:\n${constraints}` : '',
    extraction.scope.include.length > 0
      ? `In scope: ${extraction.scope.include.join(', ')}`
      : '',
    extraction.scope.exclude.length > 0
      ? `Out of scope: ${extraction.scope.exclude.join(', ')}`
      : '',
    formatRepoContext(repoContext).trim(),
  ]
    .filter(Boolean)
    .join('\n\n');

  return [
    { role: 'system', content: DECOMPOSE_SYSTEM_PROMPT },
    { role: 'user', content: userContent },
  ];
}

export function buildDeriveMessages(
  intentType: string,
  extraction: ExtractionResult,
  tasks: Task[],
  text: string,
  repoContext?: string,
): Message[] {
  const taskLines = tasks
    .map((task, index) => `${index + 1}. ${task.title} — ${task.detail}`)
    .join('\n');
  const constraints = extraction.constraints
    .map((item) => `- [${item.kind}] ${item.statement}`)
    .join('\n');

  const userContent = [
    `Original request:\n${text}`,
    `Intent type: ${intentType}`,
    `Goal: ${extraction.goal}`,
    `Tasks:\n${taskLines}`,
    constraints ? `Constraints:\n${constraints}` : '',
    formatRepoContext(repoContext).trim(),
  ]
    .filter(Boolean)
    .join('\n\n');

  return [
    { role: 'system', content: DERIVE_SYSTEM_PROMPT },
    { role: 'user', content: userContent },
  ];
}
