import { useEffect, useState } from 'react';
import {
  getByokPreset,
  type AppModeConfig,
  type ByokConfig,
  type ByokPresetKey,
  type LocalConfig,
} from '../../adapters/providers/config';
import type { OllamaProbeResult } from '../../adapters/providers/ollamaProbe';
import type { Mode } from '../../core/pipeline/types';
import { cn } from '../lib/cn';
import { ByokSetupPanel } from './ByokSetupPanel';
import { LocalSetupPanel } from './LocalSetupPanel';
import { ModeBadge } from './ModeBadge';
import { Button } from './ui/Button';

interface ModeChipProps {
  mode: Mode;
  config: AppModeConfig;
  ollamaProbe: OllamaProbeResult;
  savedKeyPresets: ByokPresetKey[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectMode: (mode: Mode) => void | Promise<void>;
  onLocalConnected: (config: LocalConfig) => void | Promise<void>;
  onByokConnected: (config: ByokConfig) => void | Promise<void>;
}

/** The entire settings surface for AI mode: Basic, Local (Ollama), and BYOK. */
export function ModeChip({
  mode,
  config,
  ollamaProbe,
  savedKeyPresets,
  open,
  onOpenChange,
  onSelectMode,
  onLocalConnected,
  onByokConnected,
}: ModeChipProps) {
  const [editingLocal, setEditingLocal] = useState(false);
  const [editingByok, setEditingByok] = useState(false);

  useEffect(() => {
    if (!open) {
      setEditingLocal(false);
      setEditingByok(false);
    }
  }, [open]);

  const byokPreset = config.byok ? getByokPreset(config.byok.presetKey) : null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-paper px-2.5 py-1 transition-colors hover:border-ink-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <ModeBadge mode={mode} />
        <span className="text-[10px] text-ink-soft">▾</span>
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close mode menu"
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => onOpenChange(false)}
          />
          <div className="absolute right-0 top-full z-20 mt-2 max-h-[75vh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-line bg-paper p-2 shadow-xl">
            <p className="px-2 py-1 font-mono text-[10px] uppercase tracking-widest text-ink-soft">
              Mode
            </p>

            <button
              type="button"
              onClick={() => void onSelectMode('basic')}
              className={cn(
                'w-full rounded-lg px-3 py-2 text-left transition-colors',
                mode === 'basic'
                  ? 'bg-accent-soft/60'
                  : 'bg-paper-deep/70 hover:bg-paper-deep',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ModeBadge mode="basic" />
                  <span className="text-xs text-ink-soft">Default · zero setup</span>
                </div>
                {mode === 'basic' && (
                  <span className="font-mono text-[10px] uppercase tracking-wide text-accent">
                    Active
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-ink-soft">
                Deterministic template spec. Works offline.
              </p>
            </button>

            <div className="mt-2 rounded-lg border border-line bg-paper-deep/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ModeBadge mode="local" />
                  <span className="text-xs text-ink-soft">Ollama</span>
                </div>
                {mode === 'local' && (
                  <span className="font-mono text-[10px] uppercase tracking-wide text-moss">
                    Active
                  </span>
                )}
              </div>

              {config.local ? (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-ink">
                    Connected — <span className="font-mono text-[11px]">{config.local.model}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {mode !== 'local' && (
                      <Button size="sm" variant="outline" onClick={() => void onSelectMode('local')}>
                        Use Local AI
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingLocal((value) => !value)}
                      className="font-mono text-[10px] uppercase tracking-wide text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                    >
                      {editingLocal ? 'Close setup' : 'Change model'}
                    </button>
                  </div>
                  {editingLocal && (
                    <div className="pt-1">
                      <LocalSetupPanel initialProbe={ollamaProbe} onConnected={onLocalConnected} />
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2">
                  <LocalSetupPanel initialProbe={ollamaProbe} onConnected={onLocalConnected} />
                </div>
              )}
            </div>

            <div className="mt-2 rounded-lg border border-line bg-paper-deep/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ModeBadge mode="byok" />
                  <span className="text-xs text-ink-soft">Your API key</span>
                </div>
                {mode === 'byok' && (
                  <span className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
                    Active
                  </span>
                )}
              </div>

              {config.byok ? (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-ink">
                    Connected — {byokPreset?.label} ·{' '}
                    <span className="font-mono text-[11px]">{config.byok.model}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {mode !== 'byok' && (
                      <Button size="sm" variant="outline" onClick={() => void onSelectMode('byok')}>
                        Use BYOK
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingByok((value) => !value)}
                      className="font-mono text-[10px] uppercase tracking-wide text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                    >
                      {editingByok ? 'Close setup' : 'Change key or model'}
                    </button>
                  </div>
                  {editingByok && (
                    <div className="pt-1">
                      <ByokSetupPanel
                        initial={config.byok}
                        savedKeyPresets={savedKeyPresets}
                        onConnected={onByokConnected}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2">
                  <ByokSetupPanel
                    savedKeyPresets={savedKeyPresets}
                    onConnected={onByokConnected}
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
