import type { StoredSpec } from '../../adapters/db/specs';
import { cn } from '../lib/cn';
import { ModeBadge } from './ModeBadge';
import { Button } from './ui/Button';

interface HistorySidebarProps {
  specs: StoredSpec[];
  activeId: string | null;
  onSelect: (spec: StoredSpec) => void;
  onNewYap: () => void;
}

function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function HistorySidebar({
  specs,
  activeId,
  onSelect,
  onNewYap,
}: HistorySidebarProps) {
  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-r border-line bg-paper-deep/55">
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
              <li key={spec.id}>
                <button
                  type="button"
                  onClick={() => onSelect(spec)}
                  className={cn(
                    'w-full rounded-lg border px-3 py-2.5 text-left transition-colors',
                    spec.id === activeId
                      ? 'border-accent/50 bg-white/75'
                      : 'border-transparent hover:border-line hover:bg-white/40',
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
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-line px-5 py-3">
        <p className="text-[11px] leading-relaxed text-ink-soft">
          Local-first. Everything stays on this device.
        </p>
      </div>
    </aside>
  );
}
