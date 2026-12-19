import type { Spec } from '../ir';
import { fitSpecToBudget, DEFAULT_TOKEN_BUDGET } from './budget';
import { renderClaudeCode } from './claudeCode';
import { renderCodex } from './codex';
import { renderMarkdown } from './markdown';
import { renderSwarm } from './swarm';

export type RenderTarget = 'markdown' | 'claude-code' | 'codex' | 'swarm' | 'json';

/** JSON is the IR verbatim, with no trimming. */
export function renderJson(spec: Spec): string {
  return JSON.stringify(spec, null, 2);
}

/** Stage 7 — pure rendering. Never calls a model. */
export function renderSpec(
  spec: Spec,
  target: RenderTarget = 'markdown',
  maxTokens: number = DEFAULT_TOKEN_BUDGET,
): string {
  if (target === 'json') {
    return renderJson(spec);
  }

  if (target === 'markdown') {
    return fitSpecToBudget(spec, renderMarkdown, maxTokens);
  }
  if (target === 'claude-code') {
    return fitSpecToBudget(spec, renderClaudeCode, maxTokens);
  }
  if (target === 'codex') {
    return fitSpecToBudget(spec, renderCodex, maxTokens);
  }
  if (target === 'swarm') {
    return fitSpecToBudget(spec, renderSwarm, maxTokens);
  }

  throw new Error(`Unsupported export target: ${String(target)}`);
}
