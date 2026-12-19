import type { KeyboardEvent, ReactNode } from 'react';
import type { ByokConfig } from '../../adapters/providers/config';
import type { Mode } from '../../core/pipeline/types';
import { Button } from './ui/Button';
import { VoiceInput } from './VoiceInput';

interface YapInputProps {
  value: string;
  onChange: (value: string) => void;
  onCompile: () => void;
  onCancel: () => void;
  isCompiling: boolean;
  mode: Mode;
  byok?: ByokConfig;
  modeChip: ReactNode;
  upgradeDismissed: boolean;
  onDismissUpgrade: () => void;
}

export function YapInput({
  value,
  onChange,
  onCompile,
  onCancel,
  isCompiling,
  mode,
  byok,
  modeChip,
  upgradeDismissed,
  onDismissUpgrade,
}: YapInputProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (value.trim() && !isCompiling) {
        onCompile();
      }
    }
  }

  return (
    <section className="rounded-xl border border-line bg-panel p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
            The yap
          </p>
          <h1 className="mt-1 font-display text-3xl font-medium leading-tight tracking-tight">
            What are you trying to build?
          </h1>
        </div>
        {modeChip}
      </div>

      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Type it like you'd say it out loud. e.g. Add a dark mode to the settings page, but don't touch the database."
        className="mt-4 min-h-[170px] w-full resize-y rounded-xl border border-line bg-paper p-4 text-[16px] leading-relaxed text-ink placeholder:text-ink-soft/55 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        spellCheck
      />

      {mode === 'basic' && !upgradeDismissed && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-accent-soft/60 px-3 py-2 text-xs text-ink">
          <span>Want sharper specs? Connect a local model or your own key from the mode chip.</span>
          <button
            type="button"
            onClick={onDismissUpgrade}
            className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-ink-soft underline-offset-2 hover:text-ink hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <p className="font-mono text-[11px] text-ink-soft">
          {isCompiling ? 'Working… you can cancel anytime.' : 'Ctrl/⌘ + Enter to compile'}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <VoiceInput
            value={value}
            onChange={onChange}
            disabled={isCompiling}
            byok={byok}
          />
          {isCompiling ? (
            <Button variant="outline" size="lg" onClick={onCancel} className="min-w-[132px]">
              Cancel
            </Button>
          ) : (
            <Button
              size="lg"
              onClick={onCompile}
              disabled={!value.trim()}
              className="min-w-[132px]"
            >
              Compile →
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
