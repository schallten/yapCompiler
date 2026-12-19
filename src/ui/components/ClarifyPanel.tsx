import { useState } from 'react';
import type { OpenQuestion } from '../../core/ir';
import type { Clarification } from '../../core/pipeline/types';
import { Button } from './ui/Button';

interface ClarifyPanelProps {
  questions: OpenQuestion[];
  isCompiling: boolean;
  onSubmitAnswers: (answers: Clarification[]) => void;
  onCompileAnyway: () => void;
}

/** Clarification is a recompile, not a wizard. Answer, recompile, see the diff. */
export function ClarifyPanel({
  questions,
  isCompiling,
  onSubmitAnswers,
  onCompileAnyway,
}: ClarifyPanelProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const blockingCount = questions.filter((question) => question.blocking).length;
  const answered = questions.filter((question) => (answers[question.id] ?? '').trim().length > 0);

  function handleSubmit() {
    if (answered.length === 0 || isCompiling) return;
    onSubmitAnswers(
      answered.map((question) => ({
        question: question.question,
        answer: (answers[question.id] ?? '').trim(),
      })),
    );
  }

  return (
    <section className="mt-6 rounded-2xl border border-accent/40 bg-white/60 px-6 py-5 shadow-[0_2px_0_0_var(--color-line)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-accent">
            Quick questions
          </p>
          <h2 className="mt-1 font-display text-2xl font-medium">A few things are unclear</h2>
        </div>
        <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-accent">
          {blockingCount > 0 ? `${blockingCount} blocking` : 'Optional'}
        </span>
      </div>

      <p className="mt-2 text-sm text-ink-soft">
        Answer what you can. We recompile with your answers and show exactly what changed.
      </p>

      <ul className="mt-4 space-y-4">
        {questions.map((question) => (
          <li key={question.id}>
            <label
              htmlFor={`clarify-${question.id}`}
              className="flex items-start gap-2 text-sm font-medium text-ink"
            >
              <span
                className={
                  question.blocking
                    ? 'mt-0.5 shrink-0 rounded-full bg-danger-soft px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-danger'
                    : 'mt-0.5 shrink-0 rounded-full bg-paper-deep px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-soft'
                }
              >
                {question.blocking ? 'Blocking' : 'Optional'}
              </span>
              <span>{question.question}</span>
            </label>
            <textarea
              id={`clarify-${question.id}`}
              value={answers[question.id] ?? ''}
              onChange={(event) =>
                setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
              }
              rows={2}
              placeholder="Type your answer, or leave it empty."
              className="mt-2 w-full resize-y rounded-lg border border-line bg-paper/70 px-3 py-2 text-sm text-ink placeholder:text-ink-soft/55 focus:border-ink focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={handleSubmit}
          disabled={answered.length === 0 || isCompiling}
          title={
            answered.length === 0
              ? 'Answer at least one question to recompile'
              : 'Recompile with your answers'
          }
        >
          Recompile with answers
        </Button>
        <Button variant="outline" size="sm" onClick={onCompileAnyway} disabled={isCompiling}>
          Compile anyway
        </Button>
        <span className="text-xs text-ink-soft">
          Unanswered questions become flagged assumptions.
        </span>
      </div>
    </section>
  );
}
