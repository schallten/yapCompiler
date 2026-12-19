import type { SpecDiff, SpecDiffEntry } from '../../core/validate/diff';
import { cn } from '../lib/cn';

interface DiffPanelProps {
  diff: SpecDiff;
}

const KIND_STYLE: Record<SpecDiffEntry['kind'], { symbol: string; className: string }> = {
  added: { symbol: '+', className: 'text-moss' },
  removed: { symbol: '−', className: 'text-danger' },
  changed: { symbol: '~', className: 'text-accent' },
};

/** Shows exactly what a clarification answer changed in the spec. */
export function DiffPanel({ diff }: DiffPanelProps) {
  return (
    <section className="mt-6 rounded-2xl border border-line bg-white/55 px-6 py-5 shadow-[0_2px_0_0_var(--color-line)]">
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
        Recompile result
      </p>
      <h2 className="mt-1 font-display text-2xl font-medium">What your answer changed</h2>

      {diff.entries.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">
          The spec is the same as before. Try a more specific answer.
        </p>
      ) : (
        <ul className="mt-4 space-y-1.5 font-mono text-[12.5px] leading-relaxed">
          {diff.entries.map((entry, index) => {
            const style = KIND_STYLE[entry.kind];
            return (
              <li key={`${entry.kind}-${entry.section}-${index}`} className="flex gap-2">
                <span className={cn('shrink-0 font-semibold', style.className)}>
                  {style.symbol}
                </span>
                <span className="text-ink">
                  <span className="text-ink-soft">{entry.section}: </span>
                  {entry.text}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
