import type { z } from 'zod';
import { toJsonSchema } from '../ir';
import { AbortedError, ModelOutputError, type Message, type Provider } from '../ports';
import type { StageContext } from './types';

export function requireStageProvider(context: StageContext): Provider {
  if (!context.provider) {
    throw new Error('No model provider is configured for this mode.');
  }
  return context.provider;
}

function stripCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

export function parseModelJson<T>(
  schema: z.ZodType<T>,
  rawText: string,
): { ok: true; value: T } | { ok: false; error: string } {
  const cleaned = stripCodeFences(rawText);

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'parse error';
    return { ok: false, error: `invalid JSON (${reason})` };
  }

  const parsed = schema.safeParse(parsedJson);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 4)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    return { ok: false, error: `schema mismatch (${issues})` };
  }

  return { ok: true, value: parsed.data };
}

interface ModelStageOptions<T> {
  stage: string;
  provider: Provider;
  messages: Message[];
  schema: z.ZodType<T>;
  maxTokens: number;
  signal?: AbortSignal;
}

/**
 * Runs one schema-constrained model stage.
 * Bad output gets exactly one repair retry, then throws ModelOutputError with the raw text.
 */
export async function runModelStage<T>(options: ModelStageOptions<T>): Promise<T> {
  const signal = options.signal ?? new AbortController().signal;
  if (signal.aborted) throw new AbortedError();

  const jsonSchema = toJsonSchema(options.schema, options.stage);

  const firstResult = await options.provider.complete({
    messages: options.messages,
    jsonSchema,
    temperature: 0,
    maxTokens: options.maxTokens,
    signal,
  });

  const firstParsed = parseModelJson(options.schema, firstResult.text);
  if (firstParsed.ok) {
    return firstParsed.value;
  }

  if (signal.aborted) throw new AbortedError();

  const repairMessages: Message[] = [
    ...options.messages,
    { role: 'assistant', content: firstResult.text },
    {
      role: 'user',
      content: `Your previous response did not match the required JSON schema (${firstParsed.error}). Return corrected JSON only, matching the schema exactly.`,
    },
  ];

  const secondResult = await options.provider.complete({
    messages: repairMessages,
    jsonSchema,
    temperature: 0,
    maxTokens: options.maxTokens,
    signal,
  });

  const secondParsed = parseModelJson(options.schema, secondResult.text);
  if (secondParsed.ok) {
    return secondParsed.value;
  }

  throw new ModelOutputError(
    options.stage,
    `The model returned invalid output even after one repair retry (${secondParsed.error}).`,
    secondResult.text || firstResult.text,
  );
}
