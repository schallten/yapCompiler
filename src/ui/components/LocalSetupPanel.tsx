import { useEffect, useState } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { isTauriRuntime } from '../../adapters/env';
import {
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_OLLAMA_URL,
  SUGGESTED_OLLAMA_MODELS,
  type LocalConfig,
} from '../../adapters/providers/config';
import {
  probeOllama,
  pullOllamaModel,
  type OllamaProbeResult,
} from '../../adapters/providers/ollamaProbe';
import { getErrorMessage } from '../lib/errors';
import { Button } from './ui/Button';

interface LocalSetupPanelProps {
  initialProbe?: OllamaProbeResult;
  initialModel?: string;
  onConnected: (config: LocalConfig) => void | Promise<void>;
}

const DOWNLOAD_URL = 'https://ollama.com/download';

async function openDownloadPage() {
  if (isTauriRuntime()) {
    await openUrl(DOWNLOAD_URL);
  } else {
    window.open(DOWNLOAD_URL, '_blank', 'noopener,noreferrer');
  }
}

export function LocalSetupPanel({
  initialProbe,
  initialModel,
  onConnected,
}: LocalSetupPanelProps) {
  const [probe, setProbe] = useState<OllamaProbeResult | null>(initialProbe ?? null);
  const [isChecking, setIsChecking] = useState(!initialProbe);
  const [selectedModel, setSelectedModel] = useState(initialModel ?? '');
  const [pullModel, setPullModel] = useState(DEFAULT_OLLAMA_MODEL);
  const [isPulling, setIsPulling] = useState(false);
  const [pullStatus, setPullStatus] = useState('');
  const [pullPercent, setPullPercent] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function checkOllama() {
    setIsChecking(true);
    setErrorMessage(null);
    try {
      const nextProbe = await probeOllama();
      setProbe(nextProbe);
    } catch (error) {
      setErrorMessage(getErrorMessage(error, 'Could not check for Ollama.'));
      setProbe({ running: false, models: [] });
    } finally {
      setIsChecking(false);
    }
  }

  useEffect(() => {
    if (!initialProbe) {
      void checkOllama();
    }
    // Only run once on mount; later checks are triggered by the buttons.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!probe?.running || probe.models.length === 0) return;
    setSelectedModel((currentModel) => {
      if (currentModel && probe.models.includes(currentModel)) return currentModel;
      if (probe.models.includes(DEFAULT_OLLAMA_MODEL)) return DEFAULT_OLLAMA_MODEL;
      return probe.models[0];
    });
  }, [probe]);

  async function handlePull() {
    setIsPulling(true);
    setPullPercent(null);
    setPullStatus('starting');
    setErrorMessage(null);
    try {
      await pullOllamaModel(pullModel, (progress) => {
        setPullStatus(progress.status);
        setPullPercent(progress.percent);
      });
      await checkOllama();
    } catch (error) {
      setErrorMessage(getErrorMessage(error, 'Could not pull the model.'));
    } finally {
      setIsPulling(false);
    }
  }

  function handleUseLocal() {
    if (!selectedModel) return;
    void onConnected({ baseUrl: DEFAULT_OLLAMA_URL, model: selectedModel });
  }

  if (isChecking && !probe) {
    return (
      <p className="font-mono text-xs uppercase tracking-wide text-ink-soft">
        Checking for Ollama…
      </p>
    );
  }

  if (!probe?.running) {
    return (
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-ink">
          Ollama isn't running. Install it (or start it if it's already installed), then check
          again. No terminal needed.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void openDownloadPage()}>
            Download Ollama ↗
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void checkOllama()}>
            I've installed it — check again
          </Button>
        </div>
        {errorMessage && <p className="text-sm text-danger">{errorMessage}</p>}
      </div>
    );
  }

  if (probe.models.length === 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm leading-relaxed text-ink">
          Ollama is running, but no model is installed yet. Pull one to get started — about 5
          minutes on a typical connection.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={pullModel}
            onChange={(event) => setPullModel(event.target.value)}
            disabled={isPulling}
            className="h-8 rounded-lg border border-line bg-paper px-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
          >
            {SUGGESTED_OLLAMA_MODELS.map((modelName) => (
              <option key={modelName} value={modelName}>
                {modelName}
              </option>
            ))}
          </select>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handlePull()}
            disabled={isPulling}
          >
            {isPulling ? 'Pulling…' : 'Pull a model'}
          </Button>
        </div>

        {isPulling && (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-paper-deep">
              <div
                className={
                  pullPercent === null
                    ? 'h-full w-1/4 animate-pulse rounded-full bg-accent'
                    : 'h-full rounded-full bg-accent transition-all'
                }
                style={pullPercent === null ? undefined : { width: `${pullPercent}%` }}
              />
            </div>
            <p className="font-mono text-[11px] text-ink-soft">
              {pullStatus}
              {pullPercent !== null ? ` · ${pullPercent}%` : ''}
            </p>
          </div>
        )}

        {errorMessage && <p className="text-sm text-danger">{errorMessage}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink">
        Ollama is running. Ready — using{' '}
        <span className="font-mono text-xs text-ink">{selectedModel || probe.models[0]}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={selectedModel}
          onChange={(event) => setSelectedModel(event.target.value)}
          className="h-8 max-w-[220px] rounded-lg border border-line bg-paper px-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
        >
          {probe.models.map((modelName) => (
            <option key={modelName} value={modelName}>
              {modelName}
            </option>
          ))}
        </select>
        <Button size="sm" onClick={handleUseLocal} disabled={!selectedModel}>
          Use Local AI →
        </Button>
        <button
          type="button"
          onClick={() => void checkOllama()}
          className="font-mono text-[11px] text-ink-soft underline-offset-2 hover:text-ink hover:underline"
        >
          Check again
        </button>
      </div>
      {errorMessage && <p className="text-sm text-danger">{errorMessage}</p>}
    </div>
  );
}
