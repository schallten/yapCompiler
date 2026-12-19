import { useState } from 'react';
import type { StoredSpec } from '../../adapters/db/specs';
import { copyToClipboard } from '../lib/clipboard';
import { ModeBadge } from './ModeBadge';
import { Button } from './ui/Button';

interface OutputPanelProps {
  record: StoredSpec;
  rendered: string;
  aiMode: 'local' | 'byok' | null;
  isCompiling: boolean;
  onRecompileWithAi: () => void;
}

export function OutputPanel({
  record,
  rendered,
  aiMode,
  isCompiling,
  onRecompileWithAi,
}: OutputPanelProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const copiedOk = await copyToClipboard(rendered);
    if (copiedOk) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  }

  const rulesLabel = record.ir.source.rules_version
    ? ` · ${record.ir.source.rules_version}`
    : '';
  const createdLabel = new Date(record.created_at).toLocaleString();
  const aiLabel = aiMode === 'local' ? 'Local AI' : aiMode === 'byok' ? 'BYOK' : 'AI';
  const recompileTitle = aiMode
    ? `Recompile this input with ${aiLabel}`
    : 'Connect a local model or API key from the mode chip first';

  return (
    <section className="mt-8 rounded-2xl border border-line bg-white/55 shadow-[0_2px_0_0_var(--color-line)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
        <div className="flex items-center gap-3">
          <ModeBadge mode={record.mode} />
          <h2 className="font-display text-xl font-medium">Compiled spec</h2>
          <span className="hidden font-mono text-[10px] text-ink-soft sm:inline">{record.id}</span>
        </div>
        <div className="flex items-center gap-2">
          {record.mode === 'basic' && (
            <Button
              variant="outline"
              size="sm"
              onClick={onRecompileWithAi}
              disabled={!aiMode || isCompiling}
              title={recompileTitle}
            >
              Recompile with AI
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={handleCopy}>
            {copied ? 'Copied ✓' : 'Copy'}
          </Button>
        </div>
      </div>

      <div className="px-6 py-5">
        <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-ink">
          {rendered}
        </pre>
      </div>

      <div className="border-t border-line px-6 py-3 font-mono text-[10px] uppercase tracking-wide text-ink-soft">
        Compiled with {record.mode} mode{rulesLabel} · {createdLabel}
        {record.mode === 'basic' && !aiMode && (
          <span> · connect a model from the mode chip to recompile with AI</span>
        )}
      </div>
    </section>
  );
}
