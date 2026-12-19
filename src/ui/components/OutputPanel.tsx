import { useEffect, useState, type KeyboardEvent } from 'react';
import type { StoredSpec } from '../../adapters/db/specs';
import type { RenderTarget } from '../../core/render';
import { copyToClipboard } from '../lib/clipboard';
import { cn } from '../lib/cn';
import { ModeBadge } from './ModeBadge';
import { Button } from './ui/Button';

const TARGETS: Array<{ id: RenderTarget; label: string }> = [
  { id: 'markdown', label: 'Markdown' },
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
  { id: 'swarm', label: 'Swarm' },
  { id: 'json', label: 'JSON' },
];

interface OutputPanelProps {
  record: StoredSpec;
  rendered: string;
  target: RenderTarget;
  aiMode: 'local' | 'byok' | null;
  isCompiling: boolean;
  onTargetChange: (target: RenderTarget) => void;
  onSaveEdit: (text: string) => void;
  onRecompileWithAi: () => void;
}

export function OutputPanel({
  record,
  rendered,
  target,
  aiMode,
  isCompiling,
  onTargetChange,
  onSaveEdit,
  onRecompileWithAi,
}: OutputPanelProps) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rendered);

  useEffect(() => {
    setEditing(false);
  }, [record.id]);

  useEffect(() => {
    if (!editing) setDraft(rendered);
  }, [rendered, editing]);

  async function handleCopy() {
    const copiedOk = await copyToClipboard(rendered);
    if (copiedOk) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }
  }

  function startEditing() {
    setDraft(rendered);
    setEditing(true);
  }

  function saveEdit() {
    setEditing(false);
    onSaveEdit(draft);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setEditing(false);
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      saveEdit();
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
    <section className="mt-8 rounded-xl border border-line bg-panel">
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Export format">
          {TARGETS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={target === item.id && !editing}
              onClick={() => onTargetChange(item.id)}
              disabled={editing || isCompiling}
              className={cn(
                'rounded-md px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide transition-colors disabled:opacity-50',
                target === item.id && !editing
                  ? 'bg-accent text-white'
                  : 'text-ink-soft hover:bg-paper-deep hover:text-ink',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {editing ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={saveEdit}>
                Save edit
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={startEditing}>
              Edit
            </Button>
          )}
        </div>
      </div>

      <div className="px-6 py-5">
        {editing ? (
          <>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleEditKeyDown}
              className="min-h-[320px] w-full resize-y rounded-lg border border-accent/50 bg-paper p-3 font-mono text-[12.5px] leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-accent/20"
              spellCheck={false}
            />
            <p className="mt-2 font-mono text-[10px] uppercase tracking-wide text-ink-soft">
              Ctrl/⌘ + Enter to save · Esc to cancel
            </p>
          </>
        ) : (
          <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-ink">
            {rendered}
          </pre>
        )}
      </div>

      <div className="border-t border-line px-6 py-3 font-mono text-[10px] uppercase tracking-wide text-ink-soft">
        Compiled with {record.mode} mode{rulesLabel} · {createdLabel}
        {record.user_edited && <span> · edited by you</span>}
        {record.mode === 'basic' && !aiMode && (
          <span> · connect a model from the mode chip to recompile with AI</span>
        )}
      </div>
    </section>
  );
}
