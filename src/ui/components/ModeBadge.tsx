import type { Mode } from '../../core/pipeline/types';
import { cn } from '../lib/cn';

const LABELS: Record<Mode, string> = {
  basic: 'Basic',
  local: 'Local',
  byok: 'BYOK',
};

const STYLES: Record<Mode, string> = {
  basic: 'border-accent/30 bg-accent-soft text-accent',
  local: 'border-moss/30 bg-moss-soft text-moss',
  byok: 'border-ink/25 bg-ink/10 text-ink',
};

export function ModeBadge({ mode, className }: { mode: Mode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider',
        STYLES[mode],
        className,
      )}
    >
      {LABELS[mode]}
    </span>
  );
}
