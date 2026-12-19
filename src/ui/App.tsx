import { useEffect, useRef, useState } from 'react';
import { listSpecs, saveSpec, type StoredSpec } from '../adapters/db/specs';
import { setSetting } from '../adapters/db/settings';
import { detectEnvironment } from '../adapters/onboarding';
import { createProviderForMode } from '../adapters/providers';
import {
  DEFAULT_MODE_CONFIG,
  resolveAiMode,
  type AppModeConfig,
  type ByokConfig,
  type ByokPresetKey,
  type LocalConfig,
} from '../adapters/providers/config';
import type { OllamaProbeResult } from '../adapters/providers/ollamaProbe';
import type { Spec } from '../core/ir';
import { compile } from '../core/pipeline';
import type { Clarification, Mode } from '../core/pipeline/types';
import { AbortedError, ModelOutputError, type Provider } from '../core/ports';
import { renderSpec, type RenderTarget } from '../core/render';
import { convertOpenQuestionsToAssumptions } from '../core/validate/ambiguity';
import { diffSpecs, type SpecDiff } from '../core/validate/diff';
import { ClarifyPanel } from './components/ClarifyPanel';
import { DiffPanel } from './components/DiffPanel';
import { ErrorPanel } from './components/ErrorPanel';
import { HistorySidebar } from './components/HistorySidebar';
import { ModeChip } from './components/ModeChip';
import { Onboarding } from './components/Onboarding';
import { OutputPanel } from './components/OutputPanel';
import { YapInput } from './components/YapInput';
import { getErrorMessage } from './lib/errors';

type Phase = 'loading' | 'onboarding' | 'app';

interface CompileErrorState {
  title: string;
  message: string;
  rawText?: string;
  canFallbackToBasic: boolean;
}

export function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [modeConfig, setModeConfig] = useState<AppModeConfig>(DEFAULT_MODE_CONFIG);
  const [ollamaProbe, setOllamaProbe] = useState<OllamaProbeResult>({
    running: false,
    models: [],
  });
  const [savedKeyPresets, setSavedKeyPresets] = useState<ByokPresetKey[]>([]);
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [specs, setSpecs] = useState<StoredSpec[]>([]);
  const [activeSpec, setActiveSpec] = useState<StoredSpec | null>(null);
  const [renderedOutput, setRenderedOutput] = useState('');
  const [isCompiling, setIsCompiling] = useState(false);
  const [errorState, setErrorState] = useState<CompileErrorState | null>(null);
  const [upgradeDismissed, setUpgradeDismissed] = useState(false);
  const [diff, setDiff] = useState<SpecDiff | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadInitialState() {
      try {
        const detection = await detectEnvironment();
        if (cancelled) return;

        setModeConfig(detection.modeConfig);
        setOllamaProbe(detection.ollama);
        setSavedKeyPresets(detection.savedKeyPresets);
        setUpgradeDismissed(detection.upgradeDismissed);
        setSpecs(detection.savedSpecs);
        setPhase(detection.onboardingComplete ? 'app' : 'onboarding');
      } catch (error) {
        if (cancelled) return;
        setErrorState({
          title: 'Could not load saved data',
          message: getErrorMessage(error, 'Could not load saved data.'),
          canFallbackToBasic: false,
        });
        setPhase('onboarding');
      }
    }

    void loadInitialState();
    return () => {
      cancelled = true;
    };
  }, []);

  async function saveModeConfig(nextConfig: AppModeConfig): Promise<void> {
    setModeConfig(nextConfig);
    await setSetting('mode_config', JSON.stringify(nextConfig));
  }

  async function finishOnboarding(nextConfig: AppModeConfig): Promise<void> {
    setModeConfig(nextConfig);
    setModeMenuOpen(false);
    await setSetting('mode_config', JSON.stringify(nextConfig));
    await setSetting('onboarding_complete', 'true');
    setPhase('app');
  }

  async function handleBasicOnboardingComplete() {
    try {
      await finishOnboarding({ ...modeConfig, currentMode: 'basic' });
    } catch (error) {
      setErrorState({
        title: 'Could not save onboarding',
        message: getErrorMessage(error, 'Could not save onboarding.'),
        canFallbackToBasic: false,
      });
    }
  }

  async function handleLocalConnected(config: LocalConfig) {
    const nextConfig: AppModeConfig = {
      ...modeConfig,
      currentMode: 'local',
      local: config,
      lastAiMode: 'local',
    };

    try {
      if (phase === 'onboarding') {
        await finishOnboarding(nextConfig);
      } else {
        await saveModeConfig(nextConfig);
        setModeMenuOpen(false);
      }
      setOllamaProbe((current) => ({
        running: true,
        models: current.models.includes(config.model)
          ? current.models
          : [...current.models, config.model],
      }));
      setErrorState(null);
    } catch (error) {
      setErrorState({
        title: 'Could not save AI settings',
        message: getErrorMessage(error, 'Could not save AI settings.'),
        canFallbackToBasic: false,
      });
    }
  }

  async function handleByokConnected(config: ByokConfig) {
    const nextConfig: AppModeConfig = {
      ...modeConfig,
      currentMode: 'byok',
      byok: config,
      lastAiMode: 'byok',
    };

    try {
      if (phase === 'onboarding') {
        await finishOnboarding(nextConfig);
      } else {
        await saveModeConfig(nextConfig);
        setModeMenuOpen(false);
      }
      setSavedKeyPresets((current) =>
        current.includes(config.presetKey) ? current : [...current, config.presetKey],
      );
      setErrorState(null);
    } catch (error) {
      setErrorState({
        title: 'Could not save AI settings',
        message: getErrorMessage(error, 'Could not save AI settings.'),
        canFallbackToBasic: false,
      });
    }
  }

  async function handleSelectMode(nextMode: Mode) {
    if (nextMode === 'local' && !modeConfig.local) {
      setErrorState({
        title: 'Local AI is not set up yet',
        message: 'Connect Ollama in the Local section first.',
        canFallbackToBasic: false,
      });
      return;
    }
    if (nextMode === 'byok' && !modeConfig.byok) {
      setErrorState({
        title: 'BYOK is not set up yet',
        message: 'Add your provider and API key in the BYOK section first.',
        canFallbackToBasic: false,
      });
      return;
    }

    const nextConfig: AppModeConfig = {
      ...modeConfig,
      currentMode: nextMode,
      ...(nextMode === 'basic' ? {} : { lastAiMode: nextMode }),
    };

    try {
      await saveModeConfig(nextConfig);
      setModeMenuOpen(false);
      setErrorState(null);
    } catch (error) {
      setErrorState({
        title: 'Could not save AI settings',
        message: getErrorMessage(error, 'Could not save AI settings.'),
        canFallbackToBasic: false,
      });
    }
  }

  async function runCompile(
    text: string,
    mode: Mode,
    configForRun: AppModeConfig = modeConfig,
    options?: { clarifications?: Clarification[]; previousSpec?: Spec },
  ) {
    if (!text.trim() || isCompiling) return;

    setIsCompiling(true);
    setErrorState(null);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let provider: Provider | undefined;
      let model: string | undefined;

      if (mode !== 'basic') {
        const configured = await createProviderForMode(configForRun, mode);
        if (!configured) {
          throw new Error(
            mode === 'local'
              ? 'No local model is configured. Open the mode chip to connect Ollama.'
              : 'No API key is configured. Open the mode chip to connect your provider.',
          );
        }
        provider = configured.provider;
        model = configured.model;
      }

      const result = await compile(text, {
        mode,
        provider,
        model,
        signal: controller.signal,
        clarifications: options?.clarifications ?? [],
      });

      const record: StoredSpec = {
        id: result.spec.id,
        created_at: result.spec.created_at,
        ir: result.spec,
        input_text: result.spec.source.text,
        mode: result.spec.source.mode,
        provider: result.spec.source.provider,
        model: result.spec.source.model,
        prompt_version: result.spec.source.prompt_version,
        user_edited: false,
        clarifications: options?.clarifications ?? [],
      };

      await saveSpec(record);
      const updatedSpecs = await listSpecs(100);

      setSpecs(updatedSpecs);
      setActiveSpec(record);
      setRenderedOutput(result.rendered);
      setDiff(options?.previousSpec ? diffSpecs(options.previousSpec, result.spec) : null);
    } catch (error) {
      if (error instanceof AbortedError) {
        // The user cancelled; keep the input untouched and show no error.
      } else if (error instanceof ModelOutputError) {
        setErrorState({
          title: 'The model returned invalid output',
          message: error.message,
          rawText: error.rawText,
          canFallbackToBasic: true,
        });
      } else {
        setErrorState({
          title: mode === 'basic' ? 'Compilation failed' : "Couldn't compile with AI",
          message: getErrorMessage(error, 'Compilation failed.'),
          canFallbackToBasic: mode !== 'basic',
        });
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsCompiling(false);
    }
  }

  function handleCompile() {
    void runCompile(inputText, modeConfig.currentMode);
  }

  function handleCancelCompile() {
    abortControllerRef.current?.abort();
  }

  async function handleRecompileWithAi(record: StoredSpec) {
    const aiMode = resolveAiMode(modeConfig);
    if (!aiMode) {
      setErrorState({
        title: 'No AI model connected',
        message: 'Connect a local model or your own API key from the mode chip first.',
        canFallbackToBasic: false,
      });
      setModeMenuOpen(true);
      return;
    }

    const nextConfig: AppModeConfig = {
      ...modeConfig,
      currentMode: aiMode,
      lastAiMode: aiMode,
    };

    setInputText(record.input_text);
    try {
      await saveModeConfig(nextConfig);
    } catch {
      // Compilation can still run with the in-memory config.
    }
    await runCompile(record.input_text, aiMode, nextConfig);
  }

  async function handleFallbackToBasic() {
    const text = inputText.trim() || activeSpec?.input_text || '';
    if (!text) return;

    const previousAiMode = resolveAiMode(modeConfig);
    const nextConfig: AppModeConfig = {
      ...modeConfig,
      currentMode: 'basic',
      ...(previousAiMode ? { lastAiMode: previousAiMode } : {}),
    };

    try {
      await saveModeConfig(nextConfig);
    } catch {
      // Compilation can still run with the in-memory config.
    }
    await runCompile(text, 'basic', nextConfig);
  }

  async function handleClarifyAnswers(answers: Clarification[]) {
    if (!activeSpec || isCompiling) return;
    const combined = [...(activeSpec.clarifications ?? []), ...answers];
    await runCompile(activeSpec.input_text, activeSpec.mode, modeConfig, {
      clarifications: combined,
      previousSpec: activeSpec.ir,
    });
  }

  async function handleCompileAnyway() {
    if (!activeSpec || isCompiling) return;
    const updatedIr = convertOpenQuestionsToAssumptions(activeSpec.ir);
    const updatedRecord: StoredSpec = { ...activeSpec, ir: updatedIr };

    try {
      await saveSpec(updatedRecord);
      const updatedSpecs = await listSpecs(100);
      setSpecs(updatedSpecs);
      setActiveSpec(updatedRecord);
      setRenderedOutput(
        updatedRecord.edited_output ??
          renderSpec(updatedIr, updatedRecord.edited_target ?? 'markdown'),
      );
      setDiff(null);
    } catch (error) {
      setErrorState({
        title: 'Could not save the spec',
        message: getErrorMessage(error, 'Could not save the spec.'),
        canFallbackToBasic: false,
      });
    }
  }

  function handleSelectSpec(spec: StoredSpec) {
    const nextTarget: RenderTarget = spec.edited_target ?? 'markdown';
    setActiveSpec(spec);
    setInputText(spec.input_text);
    setRenderedOutput(spec.edited_output ?? renderSpec(spec.ir, nextTarget));
    setErrorState(null);
    setModeMenuOpen(false);
    setDiff(null);
  }

  function handleNewYap() {
    setInputText('');
    setActiveSpec(null);
    setRenderedOutput('');
    setErrorState(null);
    setModeMenuOpen(false);
    setDiff(null);
  }

  function handleDismissUpgrade() {
    setUpgradeDismissed(true);
    void setSetting('basic_upgrade_dismissed', 'true');
  }

  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="font-mono text-xs uppercase tracking-widest text-ink-soft">Loading…</p>
      </div>
    );
  }

  if (phase === 'onboarding') {
    return (
      <Onboarding
        ollamaProbe={ollamaProbe}
        savedKeyPresets={savedKeyPresets}
        errorMessage={errorState?.message ?? null}
        onCompleteBasic={handleBasicOnboardingComplete}
        onCompleteLocal={handleLocalConnected}
        onCompleteByok={handleByokConnected}
      />
    );
  }

  const activeAiMode = resolveAiMode(modeConfig);
  const activeMode = modeConfig.currentMode;

  return (
    <div className="flex h-screen overflow-hidden">
      <HistorySidebar
        specs={specs}
        activeId={activeSpec?.id ?? null}
        onSelect={handleSelectSpec}
        onNewYap={handleNewYap}
      />

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl px-8 py-10">
          <YapInput
            value={inputText}
            onChange={setInputText}
            onCompile={handleCompile}
            onCancel={handleCancelCompile}
            isCompiling={isCompiling}
            mode={activeMode}
            modeChip={
              <ModeChip
                mode={activeMode}
                config={modeConfig}
                ollamaProbe={ollamaProbe}
                savedKeyPresets={savedKeyPresets}
                open={modeMenuOpen}
                onOpenChange={setModeMenuOpen}
                onSelectMode={handleSelectMode}
                onLocalConnected={handleLocalConnected}
                onByokConnected={handleByokConnected}
              />
            }
            upgradeDismissed={upgradeDismissed}
            onDismissUpgrade={handleDismissUpgrade}
          />

          {errorState && (
            <ErrorPanel
              title={errorState.title}
              message={errorState.message}
              rawText={errorState.rawText}
              canFallbackToBasic={errorState.canFallbackToBasic}
              fallbackDisabled={isCompiling}
              onFallbackToBasic={() => void handleFallbackToBasic()}
            />
          )}

          {activeSpec && activeSpec.ir.open_questions.length > 0 && (
            <ClarifyPanel
              key={activeSpec.id}
              questions={activeSpec.ir.open_questions}
              isCompiling={isCompiling}
              onSubmitAnswers={(answers) => void handleClarifyAnswers(answers)}
              onCompileAnyway={() => void handleCompileAnyway()}
            />
          )}

          {activeSpec && renderedOutput && (
            <OutputPanel
              record={activeSpec}
              rendered={renderedOutput}
              aiMode={activeAiMode}
              isCompiling={isCompiling}
              onRecompileWithAi={() => void handleRecompileWithAi(activeSpec)}
            />
          )}

          {diff && <DiffPanel diff={diff} />}
        </div>
      </main>
    </div>
  );
}
