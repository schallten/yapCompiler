import {
  IR_VERSION,
  parseSpec,
  type Spec,
} from '../ir';
import { EmptyInputError, type Provider } from '../ports';
import { PROMPT_VERSION } from '../prompts';
import { renderSpec, type RenderTarget } from '../render';
import { BASIC_RULES_VERSION } from '../rules/version';
import { verifyRenderedFloor } from '../validate/coverage';
import { classifyStage } from './classify';
import { decomposeStage } from './decompose';
import { deriveStage } from './derive';
import { extractStage } from './extract';
import { normalizeInput } from './normalize';
import type { Clarification, Mode, StageContext } from './types';
import { validateStage } from './validate';

export interface CompileOptions {
  mode: Mode;
  provider?: Provider;
  model?: string;
  signal?: AbortSignal;
  clarifications?: Clarification[];
  /** Short summary of the user's local project folder. */
  repoContext?: string;
  target?: RenderTarget;
  /** Injectable clock and id keep tests and basic-mode output deterministic. */
  now?: Date;
  id?: string;
}

export interface CompileResult {
  spec: Spec;
  rendered: string;
  target: RenderTarget;
}

function simpleHash(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

function buildSpecId(mode: Mode, text: string, clarifications: Clarification[]): string {
  const clarificationKey = clarifications
    .map((item) => `${item.question}=${item.answer}`)
    .join('|');
  return `spec-${mode}-${simpleHash(`${text}::${clarificationKey}`)}`;
}

/** Stages 1–7, one pipeline. Stages 2–5 pick rules or model by mode. */
export async function compile(input: string, options: CompileOptions): Promise<CompileResult> {
  const target = options.target ?? 'markdown';
  const normalized = normalizeInput(input, options.clarifications ?? []);

  if (!normalized.text) {
    throw new EmptyInputError();
  }

  const promptVersion = options.mode === 'basic' ? undefined : PROMPT_VERSION;

  const context: StageContext = {
    mode: options.mode,
    provider: options.provider,
    model: options.model,
    signal: options.signal,
    promptVersion,
    clarifications: normalized.clarifications,
    sourceText: normalized.text,
    repoContext: options.repoContext,
  };

  const intentType = await classifyStage(normalized, context);
  const extraction = await extractStage(normalized, intentType, context);
  const tasks = await decomposeStage(intentType, extraction, context);
  const derivation = await deriveStage(intentType, extraction, tasks, context);

  const source = {
    text: normalized.text,
    mode: options.mode,
    ...(options.mode === 'basic'
      ? { rules_version: BASIC_RULES_VERSION }
      : {
          provider: options.provider?.id,
          model: options.model,
          prompt_version: promptVersion,
        }),
  };

  let spec: Spec = {
    ir_version: IR_VERSION,
    id: options.id ?? buildSpecId(options.mode, normalized.text, normalized.clarifications),
    created_at: (options.now ?? new Date()).toISOString(),
    source,
    goal: extraction.goal,
    intent_type: intentType,
    scope: extraction.scope,
    requirements: extraction.requirements,
    constraints: extraction.constraints,
    non_goals: extraction.non_goals,
    assumptions: extraction.assumptions,
    open_questions: extraction.open_questions,
    tasks,
    acceptance_criteria: derivation.acceptance_criteria,
    risks: derivation.risks,
  };

  spec = validateStage(spec);
  spec = parseSpec(spec);

  const rendered = renderSpec(spec, target);
  if (target !== 'json') {
    verifyRenderedFloor(spec, rendered);
  }

  return { spec, rendered, target };
}
