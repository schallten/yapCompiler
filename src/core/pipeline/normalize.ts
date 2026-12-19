import type { Clarification, NormalizedInput } from './types';

/** Stage 1 — collapse whitespace, unify line endings, and attach clarification answers. */
export function normalizeInput(input: string, clarifications: Clarification[] = []): NormalizedInput {
  const text = input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
    .trim();

  return {
    text,
    textForStages: text,
    clarifications: clarifications.filter((item) => item.answer.trim().length > 0),
  };
}
