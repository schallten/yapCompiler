import { Button } from './ui/Button';

interface ErrorPanelProps {
  title: string;
  message: string;
  rawText?: string;
  canFallbackToBasic?: boolean;
  fallbackDisabled?: boolean;
  onFallbackToBasic?: () => void;
}

/** Explicit error surface for failed compiles, with the raw model text and a basic-mode fallback. */
export function ErrorPanel({
  title,
  message,
  rawText,
  canFallbackToBasic = false,
  fallbackDisabled = false,
  onFallbackToBasic,
}: ErrorPanelProps) {
  return (
    <div
      role="alert"
      className="mt-4 rounded-xl border border-danger/30 bg-danger-soft px-4 py-4 text-sm text-danger"
    >
      <p className="font-medium">{title}</p>
      <p className="mt-1 whitespace-pre-wrap text-ink">{message}</p>

      {rawText && (
        <div className="mt-3">
          <p className="font-mono text-[10px] uppercase tracking-wide text-ink-soft">
            Raw model output
          </p>
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-danger/20 bg-paper/70 p-3 font-mono text-xs leading-relaxed text-ink">
            {rawText}
          </pre>
        </div>
      )}

      {canFallbackToBasic && onFallbackToBasic && (
        <div className="mt-3">
          <Button
            variant="outline"
            size="sm"
            onClick={onFallbackToBasic}
            disabled={fallbackDisabled}
          >
            Compile in basic mode
          </Button>
        </div>
      )}
    </div>
  );
}
