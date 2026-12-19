import { useState } from 'react';
import {
  DEFAULT_OLLAMA_MODEL,
  getByokPreset,
  type ByokConfig,
  type ByokPresetKey,
  type LocalConfig,
} from '../../adapters/providers/config';
import type { OllamaProbeResult } from '../../adapters/providers/ollamaProbe';
import { cn } from '../lib/cn';
import { ByokSetupPanel } from './ByokSetupPanel';
import { LocalSetupPanel } from './LocalSetupPanel';
import { ModeBadge } from './ModeBadge';
import { Button } from './ui/Button';

interface OnboardingProps {
  ollamaProbe: OllamaProbeResult;
  savedKeyPresets: ByokPresetKey[];
  errorMessage?: string | null;
  onCompleteBasic: () => Promise<void> | void;
  onCompleteLocal: (config: LocalConfig) => Promise<void> | void;
  onCompleteByok: (config: ByokConfig) => Promise<void> | void;
}

type ModeChoice = 'basic' | 'local' | 'byok';

/** First-run onboarding: welcome, choose how it thinks, then straight into Yap. */
export function Onboarding({
  ollamaProbe,
  savedKeyPresets,
  errorMessage,
  onCompleteBasic,
  onCompleteLocal,
  onCompleteByok,
}: OnboardingProps) {
  const [step, setStep] = useState<'welcome' | 'mode'>('welcome');
  const [selected, setSelected] = useState<ModeChoice>('basic');
  const [isSaving, setIsSaving] = useState(false);

  const localReady = ollamaProbe.running && ollamaProbe.models.length > 0;
  const localModel = ollamaProbe.models.includes(DEFAULT_OLLAMA_MODEL)
    ? DEFAULT_OLLAMA_MODEL
    : ollamaProbe.models[0];
  const savedKeyLabels = savedKeyPresets.map((key) => getByokPreset(key).label).join(', ');

  async function chooseBasic() {
    setIsSaving(true);
    try {
      await onCompleteBasic();
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="w-full max-w-4xl">
        <div className="mb-8 flex items-center gap-2">
          <span className="font-display text-3xl font-semibold tracking-tight">YapCompiler</span>
          <span className="h-2.5 w-2.5 rounded-full bg-accent" />
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {errorMessage}
          </div>
        )}

        {step === 'welcome' ? (
          <div className="rounded-3xl border border-line bg-white/55 p-10 shadow-[0_3px_0_0_var(--color-line)]">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">
              Stop prompt engineering. Start yapping.
            </p>
            <h1 className="mt-4 max-w-2xl font-display text-5xl font-medium leading-[1.08] tracking-tight">
              Tell us what you're trying to build. We'll handle the technical language.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-soft">
              Say it in plain words. YapCompiler turns it into a clear, structured spec an AI
              coding agent can follow.
            </p>
            <Button size="lg" className="mt-8" onClick={() => setStep('mode')}>
              Get started →
            </Button>
          </div>
        ) : (
          <div className="rounded-3xl border border-line bg-white/55 p-8 shadow-[0_3px_0_0_var(--color-line)] sm:p-10">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">
              Step 2 of 3
            </p>
            <h1 className="mt-2 font-display text-4xl font-medium tracking-tight">
              Choose how it thinks
            </h1>
            <p className="mt-2 text-sm text-ink-soft">
              You can switch modes later from the mode chip. Basic is ready right now.
            </p>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              <div
                className={cn(
                  'flex flex-col rounded-2xl border-2 bg-paper p-5 transition-colors',
                  selected === 'basic' ? 'border-ink' : 'border-line',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <ModeBadge mode="basic" />
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-accent">
                    Recommended
                  </span>
                </div>
                <h2 className="mt-3 font-display text-xl font-medium">Basic</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  No setup. Offline. Free. Deterministic template specs.
                </p>
                <p className="mt-auto pt-5 font-mono text-[10px] leading-relaxed text-ink-soft">
                  Start now. Upgrade anytime.
                </p>
                <Button className="mt-4" onClick={chooseBasic} disabled={isSaving}>
                  {isSaving ? 'Starting…' : 'Start now →'}
                </Button>
              </div>

              <div
                className={cn(
                  'flex flex-col rounded-2xl border-2 bg-paper p-5 transition-colors',
                  selected === 'local' ? 'border-ink' : 'border-line',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <ModeBadge mode="local" />
                  {localReady && (
                    <span className="rounded-full bg-moss-soft px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-moss">
                      Ready
                    </span>
                  )}
                </div>
                <h2 className="mt-3 font-display text-xl font-medium">Local AI</h2>
                <p className="mt-1 text-sm text-ink-soft">Private · free · Ollama</p>
                <p className="mt-auto pt-5 text-xs leading-relaxed text-ink-soft">
                  {localReady ? (
                    <>
                      Ready — using{' '}
                      <span className="font-mono text-[11px] text-ink">{localModel}</span>
                    </>
                  ) : ollamaProbe.running ? (
                    'Ollama running — pull a model to start.'
                  ) : (
                    'Ollama not detected — we will help you install it.'
                  )}
                </p>
                <Button
                  variant={selected === 'local' ? 'primary' : 'outline'}
                  className="mt-4"
                  onClick={() => setSelected('local')}
                >
                  Set up Local AI →
                </Button>
              </div>

              <div
                className={cn(
                  'flex flex-col rounded-2xl border-2 bg-paper p-5 transition-colors',
                  selected === 'byok' ? 'border-ink' : 'border-line',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <ModeBadge mode="byok" />
                  {savedKeyPresets.length > 0 && (
                    <span className="rounded-full bg-paper-deep px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-soft">
                      Key saved
                    </span>
                  )}
                </div>
                <h2 className="mt-3 font-display text-xl font-medium">Your own API key</h2>
                <p className="mt-1 text-sm text-ink-soft">Use a hosted model with your key</p>
                <p className="mt-auto pt-5 text-xs leading-relaxed text-ink-soft">
                  {savedKeyLabels
                    ? `Saved key found for ${savedKeyLabels}.`
                    : 'OpenAI, Anthropic, Gemini, OpenRouter, or custom.'}
                </p>
                <Button
                  variant={selected === 'byok' ? 'primary' : 'outline'}
                  className="mt-4"
                  onClick={() => setSelected('byok')}
                >
                  Set up BYOK →
                </Button>
              </div>
            </div>

            {selected === 'local' && (
              <div className="mt-4 rounded-2xl border border-ink bg-paper p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ModeBadge mode="local" />
                    <h2 className="font-display text-lg font-medium">Local AI setup</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected('basic')}
                    className="font-mono text-[11px] text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                  >
                    Back to Basic
                  </button>
                </div>
                <div className="mt-4">
                  <LocalSetupPanel
                    initialProbe={ollamaProbe}
                    onConnected={onCompleteLocal}
                  />
                </div>
              </div>
            )}

            {selected === 'byok' && (
              <div className="mt-4 rounded-2xl border border-ink bg-paper p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ModeBadge mode="byok" />
                    <h2 className="font-display text-lg font-medium">Bring your own key</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected('basic')}
                    className="font-mono text-[11px] text-ink-soft underline-offset-2 hover:text-ink hover:underline"
                  >
                    Back to Basic
                  </button>
                </div>
                <p className="mt-2 text-xs text-ink-soft">
                  Any failure leaves the other cards available above.
                </p>
                <div className="mt-4">
                  <ByokSetupPanel
                    savedKeyPresets={savedKeyPresets}
                    onConnected={onCompleteByok}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setStep('welcome')}
              className="mt-6 font-mono text-[11px] text-ink-soft underline-offset-2 hover:text-ink hover:underline"
            >
              ← Back
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
