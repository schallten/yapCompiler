import type { Spec } from '../ir';
import { renderMarkdown } from './markdown';

export type RenderTarget = 'markdown' | 'claude-code' | 'codex' | 'json';

/** Stage 7 — pure rendering. Never calls a model. */
export function renderSpec(spec: Spec, target: RenderTarget = 'markdown'): string {
  if (target === 'markdown') {
    return renderMarkdown(spec);
  }

  throw new Error(`Unsupported export target: ${target}`);
}
