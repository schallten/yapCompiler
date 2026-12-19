import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

export const IR_VERSION = '1.0' as const;

export const IntentTypeSchema = z.enum([
  'feature',
  'bugfix',
  'refactor',
  'performance',
  'design',
  'infra',
  'test',
  'docs',
  'unclear',
]);
export type IntentType = z.infer<typeof IntentTypeSchema>;

export const RequirementSchema = z.object({
  id: z.string(),
  statement: z.string(),
  priority: z.enum(['must', 'should', 'could']),
});
export type Requirement = z.infer<typeof RequirementSchema>;

export const ConstraintSchema = z.object({
  id: z.string(),
  statement: z.string(),
  kind: z.enum(['must', 'must-not', 'prefer']),
});
export type Constraint = z.infer<typeof ConstraintSchema>;

export const AssumptionSchema = z.object({
  id: z.string(),
  statement: z.string(),
  confidence: z.number().min(0).max(1),
  needs_confirmation: z.boolean(),
});
export type Assumption = z.infer<typeof AssumptionSchema>;

export const OpenQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  blocking: z.boolean(),
});
export type OpenQuestion = z.infer<typeof OpenQuestionSchema>;

export const TaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  depends_on: z.array(z.string()),
  priority: z.enum(['high', 'medium', 'low']),
  files_hint: z.array(z.string()).optional(),
});
export type Task = z.infer<typeof TaskSchema>;

export const AcceptanceCriterionSchema = z.object({
  id: z.string(),
  criterion: z.string(),
  verify: z.enum(['manual', 'test', 'command']),
  command: z.string().optional(),
});
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;

export const RiskSchema = z.object({
  id: z.string(),
  risk: z.string(),
  mitigation: z.string(),
});
export type Risk = z.infer<typeof RiskSchema>;

export const ScopeSchema = z.object({
  include: z.array(z.string()),
  exclude: z.array(z.string()),
});
export type Scope = z.infer<typeof ScopeSchema>;

export const SourceSchema = z.object({
  text: z.string(),
  mode: z.enum(['basic', 'local', 'byok']),
  provider: z.string().optional(),
  model: z.string().optional(),
  prompt_version: z.string().optional(),
  rules_version: z.string().optional(),
});
export type Source = z.infer<typeof SourceSchema>;

export const SpecSchema = z.object({
  ir_version: z.literal(IR_VERSION),
  id: z.string(),
  created_at: z.string(),

  source: SourceSchema,

  goal: z.string(),
  intent_type: IntentTypeSchema,

  scope: ScopeSchema,

  requirements: z.array(RequirementSchema),
  constraints: z.array(ConstraintSchema),
  non_goals: z.array(z.string()),

  assumptions: z.array(AssumptionSchema),
  open_questions: z.array(OpenQuestionSchema),

  tasks: z.array(TaskSchema),
  acceptance_criteria: z.array(AcceptanceCriterionSchema),
  risks: z.array(RiskSchema),
});
export type Spec = z.infer<typeof SpecSchema>;

/** Parse and validate something that should be a Spec. Throws a ZodError on bad data. */
export function parseSpec(value: unknown): Spec {
  return SpecSchema.parse(value);
}

/** Generate a JSON Schema from a Zod schema (used for structured model output). */
export function toJsonSchema(schema: z.ZodTypeAny, name = 'Response'): Record<string, unknown> {
  const result = zodToJsonSchema(schema, {
    name,
    $refStrategy: 'none',
  });

  if (typeof result === 'object' && result !== null) {
    // Some providers reject the $schema keyword; it adds nothing for structured output.
    const cleaned = { ...(result as Record<string, unknown>) };
    delete cleaned.$schema;
    return cleaned;
  }

  return {};
}
