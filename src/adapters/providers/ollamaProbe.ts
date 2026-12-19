import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isTauriRuntime } from '../env';
import { httpRequest } from '../net/http';
import { DEFAULT_OLLAMA_URL } from './config';

export interface OllamaProbeResult {
  running: boolean;
  models: string[];
}

export interface PullProgress {
  status: string;
  percent: number | null;
}

export async function probeOllama(): Promise<OllamaProbeResult> {
  if (isTauriRuntime()) {
    try {
      return await invoke<OllamaProbeResult>('ollama_probe');
    } catch {
      return { running: false, models: [] };
    }
  }

  try {
    const response = await httpRequest({
      method: 'GET',
      url: `${DEFAULT_OLLAMA_URL}/api/tags`,
      timeoutMs: 800,
    });

    if (response.status < 200 || response.status >= 300) {
      return { running: false, models: [] };
    }

    const parsed = JSON.parse(response.body) as {
      models?: Array<{ name?: string }>;
    };
    const models = (parsed.models ?? [])
      .map((item) => item.name)
      .filter((name): name is string => typeof name === 'string' && name.length > 0);

    return { running: true, models };
  } catch {
    return { running: false, models: [] };
  }
}

export async function pullOllamaModel(
  model: string,
  onProgress: (progress: PullProgress) => void,
): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error('Pulling models is only available in the desktop app.');
  }

  let total = 0;
  let completed = 0;
  let streamError: string | null = null;

  const unlisten = await listen<string>('ollama-pull-progress', (event) => {
    try {
      const line = JSON.parse(event.payload) as {
        status?: string;
        total?: number;
        completed?: number;
        error?: string;
      };

      if (line.error) {
        streamError = line.error;
        onProgress({ status: line.error, percent: null });
        return;
      }

      if (typeof line.total === 'number' && line.total > 0) total = line.total;
      if (typeof line.completed === 'number') completed = line.completed;
      const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : null;
      onProgress({ status: line.status ?? 'pulling', percent });
    } catch {
      onProgress({ status: 'pulling', percent: null });
    }
  });

  try {
    await invoke('ollama_pull', { model });
  } finally {
    unlisten();
  }

  if (streamError) {
    throw new Error(`Ollama pull failed: ${streamError}`);
  }
}
