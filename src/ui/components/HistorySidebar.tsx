import { useState } from 'react';
import type { StoredSpec } from '../../adapters/db/specs';
import { cn } from '../lib/cn';
import { ModeBadge } from './ModeBadge';
import { Button } from './ui/Button';

interface HistorySidebarProps {
  specs: StoredSpec[];
  specCount: number;
  activeId: string | null;
  isBusy: boolean;
  onSelect: (spec: StoredSpec) => void;
  onNewYap: () => void;
  onDelete: (spec: StoredSpec) => void | Promise<void>;
  onExportAll: () => void | Promise<void>;
  onImport: () => void | Promise<void>;
  onPrune: () => void | Promise<void>;
}

const STORAGE_WARNING_AT = 500;
const PRUNE_KEEP = 400;

function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function HistorySidebar({
  specs,
  specCount,
  activeId,
  isBusy,
  onSelect,
  onNewYap,
  onDelete,
  onExportAll,
  onImport,
  onPrune,
}: HistorySidebarProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  async function handleConfirmDelete(spec: StoredSpec) {
    setConfirmingId(null);
    await onDelete(spec);
  }

  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-r border-line bg-paper-deep">
      <div className="border-b border-line px-5 py-5">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-2xl font-semibold tracking-tight">YapCompiler</span>
          <span className="h-2 w-2 rounded-full bg-accent" />
        </div>
        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
          intent → engineering spec
        </p>
        <Button variant="outline" size="sm" className="mt-4 w-full" onClick={onNewYap}>
          + New yap
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-2 font-mono text-[10px] uppercase tracking-widest text-ink-soft">
          History
        </p>

        {specs.length === 0 ? (
          <p className="mt-3 px-2 text-sm leading-relaxed text-ink-soft">
            Nothing here yet. Compile your first request and it will show up here.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {specs.map((spec) => (
              <li key={spec.id} className="group relative">
                {confirmingId === spec.id ? (
                  <div className="rounded-lg border border-danger/40 bg-danger-soft px-3 py-2.5">
                    <p className="text-xs text-ink">Delete this spec?</p>
                    <div className="mt-2 flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="border-danger/50 text-danger"
                        onClick={() => void handleConfirmDelete(spec)}
                        disabled={isBusy}
                      >
                        Delete
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirmingId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelect(spec)}
                      className={cn(
                        'w-full rounded-lg border px-3 py-2.5 pr-8 text-left transition-colors',
                        spec.id === activeId
                          ? 'border-accent/60 bg-accent-soft'
                          : 'border-transparent hover:border-line hover:bg-panel',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <ModeBadge mode={spec.mode} />
                        <span className="font-mono text-[10px] text-ink-soft">
                          {formatShortDate(spec.created_at)}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-ink">
                        {spec.ir.goal}
                      </p>
                      {spec.user_edited && (
                        <p className="mt-1 font-mono text-[10px] text-ink-soft">edited</p>
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete spec"
                      title="Delete spec"
                      onClick={() => setConfirmingId(spec.id)}
                      className="absolute right-1.5 top-1.5 rounded-md p-1 text-xs leading-none text-ink-soft opacity-0 transition-opacity hover:bg-danger-soft hover:text-danger focus:opacity-100 group-hover:opacity-100"
                    >
                      ✕
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-3 border-t border-line px-5 py-4">
        {specCount >= STORAGE_WARNING_AT && (
          <div className="rounded-lg border border-accent/30 bg-accent-soft/60 px-3 py-2 text-[11px] leading-relaxed text-ink">
            <p>
              You have {specCount} specs. Export a backup, then prune the oldest to keep the app
              fast. Nothing is deleted without your click.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => void onPrune()}
              disabled={isBusy}
            >
              Prune to newest {PRUNE_KEEP}
            </Button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => void onExportAll()}
            disabled={isBusy || specCount === 0}
          >
            Export all
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => void onImport()}
            disabled={isBusy}
          >
            Import
          </Button>
        </div>
        <p className="text-[11px] leading-relaxed text-ink-soft">
          Local-first. Everything stays on this device.
        </p>
      </div>
    </aside>
  );
}
