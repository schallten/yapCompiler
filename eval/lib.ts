import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { IntentType, Spec } from '../src/core/ir';
import { parseSpec } from '../src/core/ir';
import { compile } from '../src/core/pipeline';
import type { Mode } from '../src/core/pipeline/types';
import { PROMPT_VERSION } from '../src/core/prompts';
import type { CompletionRequest, Provider } from '../src/core/ports';
import { estimateTokens } from '../src/core/render/budget';
import { findMissingRenderedContent } from '../src/core/validate/coverage';
import { MAX_OPEN_QUESTIONS } from '../src/core/validate/ambiguity';

export const TOKEN_BUDGET = 800;
export const INTENT_ACCURACY_GATE = 0.85;
export const CLARIFICATION_PRECISION_GATE = 0.8;

export interface CaseExpectation {
  tags: Array<'basic_ok' | 'requires_ai'>;
  intent_type?: IntentType;
  must_retain?: string[];
  must_ask?: string[];
  max_questions?: number;
  max_tokens?: number;
}

export interface Transcript {
  prompt_version: string;
  provider: string;
  model: string;
  recorded_at: string;
  responses: string[];
}

export interface EvalCase {
  id: string;
  input: string;
  expected: CaseExpectation;
  transcript?: Transcript;
}

export type EvalGate = 'basic' | 'replay';

export interface ClarificationResult {
  applicable: boolean;
  ok: boolean;
  missing: string[];
  questionCount: number;
  tooMany: boolean;
}

export interface CaseResult {
  id: string;
  tags: string[];
  passed: boolean;
  failures: string[];
  schemaValid: boolean;
  intent?: { expected: IntentType; actual: IntentType; ok: boolean };
  retention: { checked: number; ok: boolean; missing: string[] };
  clarification?: ClarificationResult;
  ambiguity: { ok: boolean; missing: string[] };
  length: { tokens: number; budget: number; ok: boolean };
}

export interface GateReport {
  gate: EvalGate;
  results: CaseResult[];
  metrics: {
    cases: number;
    schemaValidity: number;
    intentAccuracy: number;
    retention: number;
    clarificationPrecision: number;
    ambiguity: number;
    length: number;
  };
  failures: string[];
  passed: boolean;
}

export function loadCases(root = path.resolve(import.meta.dir, 'cases')): EvalCase[] {
  if (!existsSync(root)) return [];

  const folders = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  return folders.map((folder) => {
    const caseDir = path.join(root, folder);
    const input = readFileSync(path.join(caseDir, 'input.txt'), 'utf8').trim();
    const expected = JSON.parse(
      readFileSync(path.join(caseDir, 'expected.json'), 'utf8'),
    ) as CaseExpectation;
    const transcriptPath = path.join(caseDir, 'transcript.json');
    const transcript = existsSync(transcriptPath)
      ? (JSON.parse(readFileSync(transcriptPath, 'utf8')) as Transcript)
      : undefined;

    return { id: folder, input, expected, transcript };
  });
}

/** Replays committed model responses in call order. Deterministic, zero cost. */
export function createReplayProvider(responses: string[]): Provider {
  let index = 0;
  return {
    id: 'ollama',
    label: 'Replay fixture',
    async listModels() {
      return [];
    },
    async complete(_request: CompletionRequest) {
      const text = responses[index];
      if (text === undefined) {
        throw new Error(`Replay transcript ran out of responses after ${index} calls.`);
      }
      index += 1;
      return { text };
    },
  };
}

function matchesKeyword(spec: Spec, keyword: string): boolean {
  const needle = keyword.toLowerCase();
  return (
    spec.open_questions.some((question) => question.question.toLowerCase().includes(needle)) ||
    spec.assumptions.some(
      (assumption) =>
        assumption.needs_confirmation && assumption.statement.toLowerCase().includes(needle),
    )
  );
}

function evaluateSpec(
  evalCase: EvalCase,
  spec: Spec,
  rendered: string,
): Omit<CaseResult, 'id' | 'tags' | 'passed' | 'failures'> {
  const expected = evalCase.expected;

  let schemaValid = true;
  try {
    parseSpec(spec);
  } catch {
    schemaValid = false;
  }

  const intent = expected.intent_type
    ? {
        expected: expected.intent_type,
        actual: spec.intent_type,
        ok: spec.intent_type === expected.intent_type,
      }
    : undefined;

  const mustRetain = expected.must_retain ?? [];
  const missingRetained = mustRetain.filter((item) => !rendered.includes(item));
  const retention = {
    checked: mustRetain.length,
    ok: missingRetained.length === 0,
    missing: missingRetained,
  };

  const maxQuestions = expected.max_questions ?? MAX_OPEN_QUESTIONS;
  const questionCount = spec.open_questions.length;
  const tooMany = questionCount > maxQuestions;

  const mustAsk = expected.must_ask;
  const applicable = Boolean(mustAsk && mustAsk.length > 0);
  const missingAsked = applicable
    ? (mustAsk ?? []).filter((keyword) => !matchesKeyword(spec, keyword))
    : [];
  const clarification: ClarificationResult = {
    applicable,
    missing: missingAsked,
    questionCount,
    tooMany,
    ok: !applicable || (missingAsked.length === 0 && !tooMany),
  };

  const missingAmbiguity = findMissingRenderedContent(spec, rendered);
  const ambiguity = { ok: missingAmbiguity.length === 0, missing: missingAmbiguity };

  const budget = expected.max_tokens ?? TOKEN_BUDGET;
  const tokens = estimateTokens(rendered);
  const length = { tokens, budget, ok: tokens <= budget };

  return { schemaValid, intent, retention, clarification, ambiguity, length };
}

function collectFailures(evaluated: ReturnType<typeof evaluateSpec>): string[] {
  const failures: string[] = [];
  if (!evaluated.schemaValid) failures.push('spec failed Zod validation');
  for (const item of evaluated.retention.missing) {
    failures.push(`constraint not retained in output: "${item}"`);
  }
  if (evaluated.clarification?.tooMany) {
    failures.push(`asked ${evaluated.clarification.questionCount} questions (cap exceeded)`);
  }
  for (const item of evaluated.ambiguity.missing) {
    failures.push(`required content missing from rendered output: ${item}`);
  }
  if (!evaluated.length.ok) {
    failures.push(`output is ${evaluated.length.tokens} tokens (budget ${evaluated.length.budget})`);
  }
  return failures;
}

export function runSingleCase(evalCase: EvalCase, gate: EvalGate): Promise<CaseResult | null> {
  return (async () => {
    const isBasicOk = evalCase.expected.tags.includes('basic_ok');
    const isRequiresAi = evalCase.expected.tags.includes('requires_ai');

    if (gate === 'basic' && !isBasicOk) {
      return null;
    }

    const base: CaseResult = {
      id: evalCase.id,
      tags: evalCase.expected.tags,
      passed: false,
      failures: [],
      schemaValid: false,
      retention: { checked: 0, ok: false, missing: [] },
      ambiguity: { ok: false, missing: [] },
      length: { tokens: 0, budget: evalCase.expected.max_tokens ?? TOKEN_BUDGET, ok: false },
    };

    let mode: Mode = 'basic';
    let provider: Provider | undefined;

    if (isRequiresAi) {
      if (!evalCase.transcript) {
        return { ...base, failures: ['missing transcript.json for a requires_ai case'] };
      }
      if (evalCase.transcript.prompt_version !== PROMPT_VERSION) {
        return {
          ...base,
          failures: [
            `stale transcript: recorded with ${evalCase.transcript.prompt_version}, current prompts are ${PROMPT_VERSION} (run bun run eval:record)`,
          ],
        };
      }
      mode = 'local';
      provider = createReplayProvider(evalCase.transcript.responses);
    }

    try {
      const result = await compile(evalCase.input, {
        mode,
        provider,
        model: provider ? evalCase.transcript?.model : undefined,
        now: new Date('2026-01-01T00:00:00.000Z'),
        id: `eval-${evalCase.id}`,
      });
      const evaluated = evaluateSpec(evalCase, result.spec, result.rendered);
      const failures = collectFailures(evaluated);

      return {
        ...base,
        ...evaluated,
        failures,
        passed: failures.length === 0,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ...base, failures: [`compile failed: ${message}`] };
    }
  })();
}

export async function runGate(cases: EvalCase[], gate: EvalGate): Promise<GateReport> {
  const results: CaseResult[] = [];

  for (const evalCase of cases) {
    const result = await runSingleCase(evalCase, gate);
    if (result) results.push(result);
  }

  const total = results.length;
  const rate = (count: number) => (total === 0 ? 1 : count / total);

  const schemaValidity = rate(results.filter((item) => item.schemaValid).length);
  const intentCases = results.filter((item) => item.intent);
  const intentAccuracy =
    intentCases.length === 0
      ? 1
      : intentCases.filter((item) => item.intent?.ok).length / intentCases.length;
  const retention = rate(results.filter((item) => item.retention.ok).length);
  const ambiguity = rate(results.filter((item) => item.ambiguity.ok).length);
  const length = rate(results.filter((item) => item.length.ok).length);

  const clarificationCases = results.filter(
    (item) => item.clarification?.applicable ?? false,
  );
  const clarificationPrecision =
    clarificationCases.length === 0
      ? 1
      : clarificationCases.filter((item) => item.clarification?.ok).length /
        clarificationCases.length;

  const failures: string[] = [];
  if (schemaValidity < 1) {
    failures.push(`schema validity is ${(schemaValidity * 100).toFixed(0)}% (gate 100%)`);
  }
  if (intentAccuracy < INTENT_ACCURACY_GATE) {
    failures.push(
      `intent accuracy is ${(intentAccuracy * 100).toFixed(0)}% (gate ${INTENT_ACCURACY_GATE * 100}%)`,
    );
  }
  if (retention < 1) {
    failures.push(`constraint retention is ${(retention * 100).toFixed(0)}% (gate 100%)`);
  }
  if (clarificationPrecision < CLARIFICATION_PRECISION_GATE) {
    failures.push(
      `clarification precision is ${(clarificationPrecision * 100).toFixed(0)}% (gate ${CLARIFICATION_PRECISION_GATE * 100}%)`,
    );
  }
  if (ambiguity < 1) {
    failures.push(`ambiguity handling is ${(ambiguity * 100).toFixed(0)}% (gate 100%)`);
  }
  if (length < 1) {
    failures.push(`length budget is ${(length * 100).toFixed(0)}% (gate 100%)`);
  }

  for (const result of results) {
    if (result.failures.length > 0) {
      failures.push(`${result.id}: ${result.failures.join('; ')}`);
    }
  }

  return {
    gate,
    results,
    metrics: {
      cases: total,
      schemaValidity,
      intentAccuracy,
      retention,
      clarificationPrecision,
      ambiguity,
      length,
    },
    failures,
    passed: failures.length === 0,
  };
}

export function printReport(report: GateReport): void {
  const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
  const failedCases = report.results.filter((item) => !item.passed).length;

  console.log(`\nYapCompiler eval — ${report.gate} gate`);
  console.log(`cases: ${report.metrics.cases} (${failedCases} failed hard checks)`);
  console.log(`schema validity:         ${pct(report.metrics.schemaValidity)}  (gate 100%)`);
  console.log(`intent accuracy:         ${pct(report.metrics.intentAccuracy)}  (gate 85%)`);
  console.log(`constraint retention:    ${pct(report.metrics.retention)}  (gate 100%)`);
  console.log(
    `clarification precision: ${pct(report.metrics.clarificationPrecision)}  (gate 80%)`,
  );
  console.log(`ambiguity handling:      ${pct(report.metrics.ambiguity)}  (gate 100%)`);
  console.log(`length budget:           ${pct(report.metrics.length)}  (gate 100%)`);

  if (report.failures.length > 0) {
    console.log('\nFailures:');
    for (const failure of report.failures) {
      console.log(`- ${failure}`);
    }
  }
  console.log(report.passed ? '\nRESULT: PASS' : '\nRESULT: FAIL');
}
